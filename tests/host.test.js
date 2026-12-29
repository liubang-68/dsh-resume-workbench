import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { canonicalPath, resolveDesktopDir } from '../lib/layout.js'
import { inspectRoot } from '../lib/root-guard.js'

const INDEX = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.js')).href
const host = await import(INDEX)
const tick = () => new Promise(resolve => setImmediate(resolve))
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

class FakeRegistry {
  constructor() { this.items = new Map(); this.seq = 0; this.createCalls = []; this.failNext = 0 }
  create(input, title) {
    this.createCalls.push({ path: input, title })
    if (this.failNext > 0) { this.failNext -= 1; throw new Error('模拟登记服务不可用') }
    const real = canonicalPath(input); const found = this.resolveByPath(real)
    if (found) return found
    const ws = { id: `ws-${++this.seq}`, path: real, title: title || path.basename(real), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), sessionIds: [] }
    this.items.set(ws.id, ws); return ws
  }
  get(id) { return this.items.get(id) }
  list() { return [...this.items.values()] }
  resolveByPath(input) { const real = canonicalPath(input); return [...this.items.values()].find(ws => ws.path === real) }
  delete(id) { return this.items.delete(id) }
}

function harness(registry) {
  const commands = new Map(), tools = new Map()
  const ctx = {
    effect(fn) { return fn() },
    commands: { register(def) { commands.set(def.name, def); return () => { commands.delete(def.name) } } },
    tools: { register(def) { tools.set(def.name, def); return () => { tools.delete(def.name) } } },
    get(name) { return name === 'workspaceRegistry' ? registry : undefined }, inject() {},
  }
  return {
    ctx, commands, tools,
    async cmd(action, payload = {}, agent = {}) { const r = await commands.get('resume-workbench').handler({ rawInput: `${action} ${encode(payload)}`, agent }); assert.equal(r.kind, 'success', r.text); return JSON.parse(r.text) },
    async tool(name, args) { return tools.get(name).execute(args) },
  }
}

test('新安装 Host：桌面初始化、自动登记、只写事实源、任务落在独立投递目录、移除后可显式重登记', async t => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-host-'))); const desktop = path.join(base, '桌面'); fs.mkdirSync(desktop)
  const oldEnv = process.env.RESUME_WORKBENCH_TEST_DESKTOP
  process.env.RESUME_WORKBENCH_TEST_DESKTOP = desktop
  t.after(() => { if (oldEnv === undefined) delete process.env.RESUME_WORKBENCH_TEST_DESKTOP; else process.env.RESUME_WORKBENCH_TEST_DESKTOP = oldEnv; fs.rmSync(base, { recursive: true, force: true }) })
  assert.equal(resolveDesktopDir(), canonicalPath(desktop))
  const registry = new FakeRegistry(); const h = harness(registry)
  host.apply(h.ctx); await tick()
  const root = path.join(desktop, '我的简历工作台')
  const state = await h.cmd('state')
  assert.equal(state.pathMode, 'v3'); assert.equal(state.layoutVersion, 3); assert.equal(state.title, '我的简历工作台'); assert.equal(state.root, canonicalPath(root)); assert.equal(state.workspace.status, 'registered'); assert.equal(state.workspace.title, '我的简历工作台')
  assert.equal(state.rootState, 'managed'); assert.equal(inspectRoot(root).kind, 'managed'); assert.equal(fs.existsSync(path.join(root, '工作台数据', '归属标识.json')), true)
  assert.equal(registry.createCalls.length, 1); assert.equal(registry.createCalls[0].path, canonicalPath(root)); assert.equal(registry.createCalls[0].title, '我的简历工作台')
  assert.equal(state.migration.available, false); assert.equal(state.jobs.length, 0); assert.equal(state.profile.basics.name.value, ''); assert.equal(state.material.skills.length, 0)
  for (const rel of ['资料库/个人信息.json', '资料库/职业素材库.json', '工作台数据/状态.json', '使用说明.md']) assert.equal(fs.existsSync(path.join(root, rel)), true, rel)
  for (const rel of ['AGENTS.md', '原简历夹', '修改后简历夹', '资料库/照片']) assert.equal(fs.existsSync(path.join(root, rel)), false, rel)

  const library = await h.tool('resume_library', { action: 'get' })
  assert.equal(library.profile.schemaVersion, 2); assert.equal(library.material.schemaVersion, 2)
  const profile = library.profile; profile.basics.name.value = '测试用户'; profile.basics.phone.value = '13800000000'
  const saved = await h.cmd('save_profile', { profile })
  assert.equal(saved.profile.revision, 1)
  const backup = path.join(root, '工作台数据', '备份', '资料库', '个人信息.上一版.json')
  assert.equal(fs.existsSync(backup), true); assert.equal(JSON.parse(fs.readFileSync(backup, 'utf8')).revision, 0)
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, '资料库', '个人信息.json'), 'utf8')).basics.name.value, '测试用户')

  const agent = { followups: [], followup(message) { this.followups.push(message) } }
  const jd = '岗位职责：负责后端服务开发、数据库设计与接口联调；任职要求：熟悉 Java、SQL 与常用数据结构，有良好沟通能力。'
  const generated = await h.cmd('generate', { role: '后端工程师', company: '示例公司', jd }, agent)
  assert.equal(generated.job.status, 'queued'); assert.equal(agent.followups.length, 1)
  const prompt = agent.followups[0].content[0].text
  assert.match(prompt, /规则版本：4\.1\.0/); assert.ok(prompt.includes('只读字段 resumeLevel')); assert.ok(prompt.includes('resumeLevel 为 null')); assert.ok(prompt.includes('job.status="draft_ready"')); assert.ok(prompt.includes('只有 Host 返回 job.status="done" 才可以说最终 PDF 已交付')); assert.equal(/AGENTS\.md/i.test(prompt), false); assert.equal(prompt.includes(profile.basics.phone.value), false); assert.equal(prompt.includes(profile.basics.name.value), false)
  assert.equal(/简历夹/.test(prompt), false)
  const taskDir = path.join(root, '投递记录', generated.job.recordFolder); const diskTask = JSON.parse(fs.readFileSync(path.join(taskDir, 'task.json'), 'utf8'))
  assert.match(generated.job.recordFolder, /^\d{4}-\d\d-\d\d_示例公司_后端工程师_[a-z0-9]+$/); assert.equal(generated.job.recordFolder.includes('13800000000'), false)
  assert.equal(generated.job.outputName, '测试用户_后端工程师_13800000000_示例公司.pdf'); assert.equal(generated.job.outputPath, path.join(taskDir, 'resume.pdf'))
  assert.equal(diskTask.recordFolder, generated.job.recordFolder); assert.equal(diskTask.layoutVersion, 3); assert.equal(diskTask.rulesetVersion, '4.1.0'); assert.equal(diskTask.profileRevision, 1)
  for (const key of ['profilePath', 'materialPath', 'outputPath']) assert.equal(key in diskTask, false)
  assert.equal(JSON.stringify(diskTask).includes(base.replace(/\\/g, '\\\\')), false); assert.equal(generated.job.hasOutput, false)
  const jobGet = await h.tool('resume_job', { action: 'get', id: generated.job.id })
  assert.equal(jobGet.taskDir, taskDir); assert.equal(jobGet.selectionPath, path.join(taskDir, 'selection.json')); assert.equal(jobGet.outputPath, path.join(taskDir, 'resume.pdf')); assert.equal(jobGet.profilePath, path.join(root, '资料库', '个人信息.json'))
  assert.equal((await h.tool('resume_job', { action: 'list' })).jobs.length, 1)

  // 再次启用：不覆盖已保存资料，不重复登记。
  host.apply(h.ctx); await tick()
  const again = await h.cmd('state'); assert.equal(again.profile.basics.name.value, '测试用户'); assert.equal(registry.createCalls.length, 1); assert.equal(again.workspace.status, 'registered')

  // 用户手动移除工作区登记：重启不自动复活，显式操作才重新添加。
  const firstId = again.workspace.id; assert.equal(registry.delete(firstId), true)
  host.apply(h.ctx); await tick()
  const removed = await h.cmd('state'); assert.equal(removed.workspace.status, 'removed'); assert.equal(registry.createCalls.length, 1); assert.equal(registry.items.size, 0)
  const readded = await h.cmd('ensure_workspace'); assert.equal(readded.workspace.status, 'registered'); assert.notEqual(readded.workspace.id, firstId); assert.equal(registry.createCalls.length, 2); assert.equal(registry.items.size, 1)
})

test('旧版运行时不创建新目录；工作区登记失败不阻塞资料，稍后可重试', async t => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-host-legacy-'))); const desktop = path.join(base, '桌面'); fs.mkdirSync(desktop)
  const oldRoot = path.join(desktop, '简历夹'); const oldWork = path.join(oldRoot, '简历工作台'); fs.mkdirSync(oldWork, { recursive: true })
  fs.writeFileSync(path.join(oldWork, '个人信息.json'), JSON.stringify({ schemaVersion: 2, basics: { name: { value: '旧用户' } }, education: [], credentials: [], honors: [], conflicts: [], revision: 3 }))
  fs.writeFileSync(path.join(oldWork, '职业素材库.json'), JSON.stringify({ schemaVersion: 2, sources: {}, skills: [], abilities: [], projects: [], experiences: [], conflicts: [], revision: 4 }))
  const oldEnv = process.env.RESUME_WORKBENCH_TEST_DESKTOP; process.env.RESUME_WORKBENCH_TEST_DESKTOP = desktop
  t.after(() => { if (oldEnv === undefined) delete process.env.RESUME_WORKBENCH_TEST_DESKTOP; else process.env.RESUME_WORKBENCH_TEST_DESKTOP = oldEnv; fs.rmSync(base, { recursive: true, force: true }) })
  const registry = new FakeRegistry(); const h = harness(registry)
  host.apply(h.ctx); await tick()
  const state = await h.cmd('state')
  assert.equal(state.pathMode, 'v2'); assert.equal(state.layoutVersion, 2); assert.equal(state.root, canonicalPath(oldRoot)); assert.equal(fs.existsSync(path.join(desktop, '我的简历工作台')), false)
  assert.equal(state.migration.available, true); assert.equal(state.migration.target, path.join(desktop, '我的简历工作台')); assert.equal(state.workspace.suggestedTitle, '我的简历工作台'); assert.equal(state.workspace.status, 'legacy-unregistered')
  assert.equal(await h.tool('resume_library', { action: 'get', kind: 'personal' }).then(x => x.profile.basics.name.value), '旧用户')
  // 旧版没有登记：显式登记走 registry.create；下一次失败后仍可重试。
  registry.failNext = 1
  await assert.rejects(() => h.cmd('ensure_workspace'), /模拟登记服务不可用/)
  const retried = await h.cmd('ensure_workspace'); assert.equal(retried.workspace.status, 'registered'); assert.equal(retried.workspace.title, '简历夹')
  assert.equal(JSON.parse(fs.readFileSync(path.join(oldWork, '职业素材库.json'), 'utf8')).revision, 4)
})

test('显式迁移 Host：新根登记成功后才移除旧登记，运行时切到 v3 且事实不变', async t => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-host-switch-'))); const desktop = path.join(base, '桌面'); fs.mkdirSync(desktop)
  const oldRoot = path.join(desktop, '简历夹'); const oldWork = path.join(oldRoot, '简历工作台'); fs.mkdirSync(oldWork, { recursive: true })
  const profileText = JSON.stringify({ schemaVersion: 2, basics: { name: { value: '迁移用户' } }, education: [], credentials: [], honors: [], conflicts: [], revision: 5 })
  const materialText = JSON.stringify({ schemaVersion: 2, sources: {}, skills: [], abilities: [], projects: [], experiences: [], conflicts: [], revision: 6 })
  fs.writeFileSync(path.join(oldWork, '个人信息.json'), profileText); fs.writeFileSync(path.join(oldWork, '职业素材库.json'), materialText)
  const oldEnv = process.env.RESUME_WORKBENCH_TEST_DESKTOP; process.env.RESUME_WORKBENCH_TEST_DESKTOP = desktop
  t.after(() => { if (oldEnv === undefined) delete process.env.RESUME_WORKBENCH_TEST_DESKTOP; else process.env.RESUME_WORKBENCH_TEST_DESKTOP = oldEnv; fs.rmSync(base, { recursive: true, force: true }) })
  const registry = new FakeRegistry(); const oldWs = registry.create(canonicalPath(oldRoot), '简历夹'); const h = harness(registry)
  host.apply(h.ctx); await tick()
  const before = await h.cmd('state'); assert.equal(before.workspace.status, 'registered'); assert.equal(before.workspace.id, oldWs.id); assert.equal(registry.createCalls.length, 1)
  const migrated = await h.cmd('migrate_v2')
  const newRoot = path.join(desktop, '我的简历工作台')
  assert.equal(migrated.migrated, true); assert.equal(migrated.root, canonicalPath(newRoot)); assert.equal(migrated.summary.taskCount, 0); assert.equal(migrated.workspace.status, 'registered'); assert.notEqual(migrated.workspace.id, oldWs.id); assert.equal(migrated.workspace.title, '我的简历工作台')
  assert.equal(registry.createCalls.length, 2); assert.equal(registry.items.has(oldWs.id), false); assert.equal(registry.items.size, 1)
  const after = await h.cmd('state'); assert.equal(after.pathMode, 'v3'); assert.equal(after.layoutVersion, 3); assert.equal(after.root, canonicalPath(newRoot)); assert.equal(after.profile.basics.name.value, '迁移用户'); assert.equal(after.material.revision, 6); assert.equal(after.migration.completed, true); assert.equal(after.workspace.status, 'registered')
  assert.equal(inspectRoot(newRoot).kind, 'managed'); assert.equal(inspectRoot(newRoot).needsMarker, false)
  assert.equal(fs.readFileSync(path.join(oldWork, '个人信息.json'), 'utf8'), profileText); assert.equal(fs.readFileSync(path.join(oldWork, '职业素材库.json'), 'utf8'), materialText)
  assert.equal(fs.readFileSync(path.join(newRoot, '资料库', '个人信息.json'), 'utf8'), profileText)
  assert.equal(fs.existsSync(path.join(newRoot, 'AGENTS.md')), false); assert.equal(fs.existsSync(path.join(newRoot, '归档')), false)
  await assert.rejects(() => h.cmd('migrate_v2'), /当前已经是新布局/)
})
