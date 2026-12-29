import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createLayout, bootstrapV3, canonicalPath, readState } from '../lib/layout.js'
import {
  ROOT_CONFLICT_CODE, ROOT_LOCATION_KIND, RootConflictError, createManagedRoot, ensureRootMarker,
  inspectRoot, readRootLocation, resolveInitialRoot, rootConfigFile, suggestedRootPath,
} from '../lib/root-guard.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATES = path.join(ROOT, 'templates')
const host = await import(pathToFileURL(path.join(ROOT, 'index.js')).href)
const tick = () => new Promise(resolve => setImmediate(resolve))
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')

function scratch(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-root-guard-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  return base
}

function testEnvironment(t) {
  const base = scratch(t), desktop = path.join(base, '桌面'), home = path.join(base, 'dsh-home')
  fs.mkdirSync(desktop); fs.mkdirSync(home)
  const oldDesktop = process.env.RESUME_WORKBENCH_TEST_DESKTOP, oldHome = process.env.RESUME_WORKBENCH_TEST_HOME
  process.env.RESUME_WORKBENCH_TEST_DESKTOP = desktop; process.env.RESUME_WORKBENCH_TEST_HOME = home
  t.after(() => {
    if (oldDesktop === undefined) delete process.env.RESUME_WORKBENCH_TEST_DESKTOP; else process.env.RESUME_WORKBENCH_TEST_DESKTOP = oldDesktop
    if (oldHome === undefined) delete process.env.RESUME_WORKBENCH_TEST_HOME; else process.env.RESUME_WORKBENCH_TEST_HOME = oldHome
  })
  return { base, desktop, home, configFile: path.join(home, 'resume-workbench', 'root-location.json') }
}

class FakeRegistry {
  constructor() { this.items = new Map(); this.seq = 0; this.createCalls = [] }
  create(input, title) {
    this.createCalls.push({ path: input, title })
    const real = canonicalPath(input), found = this.resolveByPath(real)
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
    rawCmd(action, payload = {}, agent = {}) { return commands.get('resume-workbench').handler({ rawInput: `${action} ${encode(payload)}`, agent }) },
    async cmd(action, payload = {}, agent = {}) { const r = await this.rawCmd(action, payload, agent); assert.equal(r.kind, 'success', r.text); return JSON.parse(r.text) },
    tool(name, args) { return tools.get(name).execute(args) },
    async state() { return this.cmd('state') },
  }
}

function hash(file) { return createHash('sha256').update(fs.readFileSync(file)).digest('hex') }

function snapshot(root) {
  const result = []
  function walk(dir, prefix = '') {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name), rel = prefix ? `${prefix}/${name}` : name, stat = fs.lstatSync(full)
      if (stat.isDirectory()) { result.push(`D|${rel}`); walk(full, rel) } else result.push(`F|${rel}|${stat.size}|${stat.mtimeMs}|${hash(full)}`)
    }
  }
  walk(root)
  return result
}

function writeFixture(dir, name, text) { const file = path.join(dir, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file }

function legacyFixture(desktop) {
  const oldRoot = path.join(desktop, '简历夹'), oldWork = path.join(oldRoot, '简历工作台')
  fs.mkdirSync(oldWork, { recursive: true })
  const profile = JSON.stringify({ schemaVersion: 2, basics: { name: { value: '旧用户', show: true } }, education: [], credentials: [], honors: [], conflicts: [], revision: 5 })
  const material = JSON.stringify({ schemaVersion: 2, sources: {}, skills: [], abilities: [], projects: [], experiences: [], conflicts: [], revision: 6 })
  fs.writeFileSync(path.join(oldWork, '个人信息.json'), profile); fs.writeFileSync(path.join(oldWork, '职业素材库.json'), material)
  return { oldRoot, oldWork }
}

test('归属识别：不存在、陌生目录、同名文件、损坏状态与合法旧 v3 都不误判', t => {
  const base = scratch(t), absent = path.join(base, '没有这个目录')
  assert.deepEqual(inspectRoot(absent), { kind: 'absent', root: absent })

  const foreign = path.join(base, '陌生文件夹'); fs.mkdirSync(foreign); writeFixture(foreign, '我的照片说明.txt', '不要动我')
  assert.equal(inspectRoot(foreign).reason, 'unmanaged')
  const empty = path.join(base, '空文件夹'); fs.mkdirSync(empty)
  assert.equal(inspectRoot(empty).reason, 'unmanaged-empty')
  const file = writeFixture(base, '同名文件', '原文件')
  assert.equal(inspectRoot(file).reason, 'not-directory')

  const old = path.join(base, '旧版工作台'); fs.mkdirSync(old); const oldLayout = createLayout(old, 'v3'); bootstrapV3(oldLayout, TEMPLATES)
  assert.equal(fs.existsSync(oldLayout.markerPath), false, '单纯 bootstrap 不自行声称归属')
  const recognized = inspectRoot(old)
  assert.equal(recognized.kind, 'managed'); assert.equal(recognized.needsMarker, true)
  const marker = ensureRootMarker(oldLayout)
  assert.equal(readState(oldLayout).layoutVersion, 3)
  assert.equal(inspectRoot(old).kind, 'managed'); assert.equal(JSON.parse(fs.readFileSync(oldLayout.markerPath, 'utf8')).rootId, marker.rootId)

  fs.writeFileSync(oldLayout.statePath, '{损坏')
  const damaged = inspectRoot(old)
  assert.equal(damaged.kind, 'conflict'); assert.equal(damaged.reason, 'managed-incomplete')
})

test('新根在同一磁盘暂存完整创建后改名，不留下初始化目录；缺模板时正式位置保持不存在', t => {
  const base = scratch(t), parent = path.join(base, '项目'), root = path.join(parent, '我的简历工作台')
  fs.mkdirSync(parent)
  const made = createManagedRoot(root, TEMPLATES)
  assert.equal(made.layout.root, canonicalPath(root)); assert.equal(made.initialized, true)
  assert.equal(inspectRoot(root).kind, 'managed'); assert.equal(readState(made.layout).workspaceId, null)
  assert.deepEqual(fs.readdirSync(parent), ['我的简历工作台'])
  for (const name of ['资料库', '投递记录', '工作台数据']) assert.equal(fs.existsSync(path.join(root, name)), true)
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, '工作台数据', '归属标识.json'), 'utf8')).kind, 'dsh-resume-workbench-root')

  const failed = path.join(parent, '初始化失败'); fs.mkdirSync(path.join(base, 'bad-templates'))
  assert.throws(() => createManagedRoot(failed, path.join(base, 'missing-templates')), /ENOENT|不存在/)
  assert.equal(fs.existsSync(failed), false)
  assert.equal(fs.readdirSync(parent).some(name => name.includes('初始化中')), false)
})

test('改名前的并发抢占：另一个目录先出现时保留它、报冲突并清理自己的工作目录', t => {
  const base = scratch(t), parent = path.join(base, '桌面'), root = path.join(parent, '我的简历工作台'), original = fs.renameSync
  fs.mkdirSync(parent)
  fs.renameSync = function (from, to) {
    if (path.resolve(to) === path.resolve(root) && String(path.basename(from)).startsWith('.我的简历工作台.初始化中-')) {
      fs.mkdirSync(to); fs.writeFileSync(path.join(to, '抢占者.txt'), '已经存在')
      const error = new Error('模拟目录被并发占用'); error.code = 'EPERM'; throw error
    }
    return original.call(fs, from, to)
  }
  try {
    assert.throws(() => createManagedRoot(root, TEMPLATES), error => error instanceof RootConflictError && error.code === ROOT_CONFLICT_CODE && error.conflict.reason === 'unmanaged')
  } finally { fs.renameSync = original }
  assert.deepEqual(fs.readdirSync(root), ['抢占者.txt'])
  assert.equal(fs.readFileSync(path.join(root, '抢占者.txt'), 'utf8'), '已经存在')
  assert.deepEqual(fs.readdirSync(parent), ['我的简历工作台'])
})

test('建议名称和位置配置：优先 -DSH，遇到占用递增；配置损坏明确报错', t => {
  const base = scratch(t), first = path.join(base, '我的简历工作台'); fs.mkdirSync(first)
  const suggested = suggestedRootPath(first)
  assert.equal(suggested, path.join(base, '我的简历工作台-DSH')); assert.equal(fs.existsSync(suggested), false, '建议不能提前创建')
  fs.mkdirSync(suggested)
  assert.equal(suggestedRootPath(first), path.join(base, '我的简历工作台-DSH-2'))
  fs.writeFileSync(path.join(base, '我的简历工作台-DSH-2'), '占位')
  assert.equal(suggestedRootPath(first), path.join(base, '我的简历工作台-DSH-3'))

  const file = path.join(base, 'home', 'resume-workbench', 'root-location.json')
  assert.equal(readRootLocation(file), null)
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{坏配置')
  assert.throws(() => readRootLocation(file), /位置配置无法读取/)
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, kind: ROOT_LOCATION_KIND, root: 'relative/path' }))
  assert.throws(() => readRootLocation(file), /位置配置格式不正确/)
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, kind: ROOT_LOCATION_KIND, root: path.join(base, 'x') }))
  assert.equal(readRootLocation(file).root, path.join(base, 'x'))
})

test('陌生同名文件夹：冲突时仅允许读状态，所有业务命令与工具零写入，另选位置后重启仍使用它', async t => {
  const env = testEnvironment(t), registry = new FakeRegistry(), h = harness(registry)
  const foreign = path.join(env.desktop, '我的简历工作台'), note = '{"这不是工作台":true}\n'
  writeFixture(foreign, '我的笔记.txt', note); writeFixture(foreign, path.join('其他项目', '计划.txt'), '原有内容')
  const before = snapshot(foreign)

  host.apply(h.ctx); await tick(); await tick()
  const state = await h.state()
  assert.equal(state.rootState, 'conflict'); assert.equal(state.conflict.candidate, canonicalPath(foreign)); assert.equal(state.conflict.reason, 'unmanaged')
  assert.equal(state.conflict.suggestedRoot, path.join(env.desktop, '我的简历工作台-DSH')); assert.match(state.conflict.message, /没有向它写入任何内容/)
  assert.equal('profile' in state, false); assert.equal('material' in state, false)
  assert.equal(registry.createCalls.length, 0, '不得把陌生目录登记为工作区')
  assert.equal(fs.existsSync(env.configFile), false)
  assert.deepEqual(snapshot(foreign), before)

  const blocked = [
    ['generate', { role: '工程师', company: '示例', jd: '至少二十个字的要求说明用于测试保护边界。' }],
    ['save_profile', { profile: {} }], ['save_material', { material: {} }], ['ensure_workspace', {}], ['migrate_v2', {}], ['edit_material', {}],
  ]
  for (const [action, payload] of blocked) { const r = await h.rawCmd(action, payload, { followup() { throw new Error('不应入队') } }); assert.equal(r.kind, 'error', action); assert.match(r.text, /保护原文件|选择其他位置/) }
  for (const [name, args] of [['resume_library', { action: 'get' }], ['resume_library', { action: 'update_personal', value: {} }], ['resume_job', { action: 'list' }]]) {
    await assert.rejects(() => h.tool(name, args), /保护原文件|选择其他位置/)
  }
  assert.deepEqual(snapshot(foreign), before, '失败的读取、保存、生成和登记都不能留下文件')

  const chosen = await h.cmd('choose_root', { mode: 'suggested' })
  const target = path.join(env.desktop, '我的简历工作台-DSH')
  assert.equal(chosen.root, canonicalPath(target)); assert.equal(chosen.rootState, 'managed'); assert.equal(chosen.migration, null)
  assert.equal(inspectRoot(target).kind, 'managed')
  assert.ok(readRootLocation(env.configFile)); assert.equal(readRootLocation(env.configFile).root, canonicalPath(target))
  assert.equal(registry.createCalls.length, 1); assert.equal(registry.createCalls[0].path, canonicalPath(target))
  assert.deepEqual(snapshot(foreign), before, '另建位置不能改动原目录')

  const after = await h.state(); assert.equal(after.rootState, 'managed'); assert.equal(after.root, canonicalPath(target)); assert.equal(after.profile.basics.name.value, ''); assert.deepEqual(after.jobs, [])
  const saved = await h.cmd('save_profile', { profile: { ...after.profile, basics: { ...after.profile.basics, name: { value: '新位置用户', show: true } } } })
  assert.equal(saved.profile.basics.name.value, '新位置用户')
  assert.equal(fs.existsSync(path.join(target, '资料库', '个人信息.json')), true)

  host.apply(h.ctx); await tick(); await tick()
  const restarted = await h.state()
  assert.equal(restarted.root, canonicalPath(target)); assert.equal(restarted.profile.basics.name.value, '新位置用户')
  assert.equal(registry.createCalls.length, 1, '重启复用保存的位置，不重复登记')
  assert.deepEqual(snapshot(foreign), before)
})

test('空同名文件夹与同名文件同样不自动占用；用户可指定父目录下不存在的新位置', async t => {
  const env = testEnvironment(t), registry = new FakeRegistry(), h = harness(registry)
  const empty = path.join(env.desktop, '我的简历工作台'); fs.mkdirSync(empty)
  host.apply(h.ctx); await tick()
  let state = await h.state(); assert.equal(state.rootState, 'conflict'); assert.equal(state.conflict.reason, 'unmanaged-empty'); assert.deepEqual(fs.readdirSync(empty), [])

  const occupied = path.join(env.base, '已占用的位置'); fs.mkdirSync(occupied); writeFixture(occupied, '我的设计稿.txt', '不能覆盖')
  const occupiedBefore = snapshot(occupied)
  let r = await h.rawCmd('choose_root', { mode: 'custom', path: occupied }); assert.equal(r.kind, 'error'); assert.match(r.text, /不能确认|已存在/)
  assert.deepEqual(snapshot(occupied), occupiedBefore)
  r = await h.rawCmd('choose_root', { mode: 'custom', path: '相对路径\\工作台' }); assert.equal(r.kind, 'error'); assert.match(r.text, /绝对路径/)
  assert.equal((await h.state()).rootState, 'conflict', '失败的选项不改变状态')

  const parent = path.join(env.base, 'D盘资料'); fs.mkdirSync(parent); const target = path.join(parent, '新的简历库')
  const chosen = await h.cmd('choose_root', { mode: 'custom', path: target })
  assert.equal(chosen.root, canonicalPath(target)); assert.equal(inspectRoot(target).kind, 'managed')
  assert.equal(fs.existsSync(path.join(env.desktop, '我的简历工作台-DSH')), false, '自定义位置时不额外创建建议目录')
  assert.deepEqual(fs.readdirSync(empty), []); assert.equal(readRootLocation(env.configFile).root, canonicalPath(target))
  state = await h.state(); assert.equal(state.root, canonicalPath(target)); assert.equal(registry.createCalls.length, 1)

  host.apply(h.ctx); await tick(); await tick(); assert.equal((await h.state()).root, canonicalPath(target)); assert.deepEqual(fs.readdirSync(empty), [])
})

test('旧版 v3 合法状态自动沿用并补写归属标识，个人与素材字节不变', async t => {
  const env = testEnvironment(t), registry = new FakeRegistry(), h = harness(registry), root = path.join(env.desktop, '我的简历工作台')
  fs.mkdirSync(root, { recursive: true }); const layout = createLayout(root, 'v3'); bootstrapV3(layout, TEMPLATES)
  fs.writeFileSync(layout.profilePath, JSON.stringify({ ...JSON.parse(fs.readFileSync(layout.profilePath, 'utf8')), basics: { ...JSON.parse(fs.readFileSync(layout.profilePath, 'utf8')).basics, name: { value: '旧版已保存的用户', show: true } } }))
  const profileHash = hash(layout.profilePath), materialHash = hash(layout.materialPath)
  host.apply(h.ctx); await tick(); await tick()
  const state = await h.state(); assert.equal(state.rootState, 'managed'); assert.equal(state.root, canonicalPath(root)); assert.equal(state.profile.basics.name.value, '旧版已保存的用户')
  assert.equal(hash(layout.profilePath), profileHash); assert.equal(hash(layout.materialPath), materialHash)
  assert.equal(inspectRoot(root).kind, 'managed'); assert.equal(inspectRoot(root).needsMarker, false); assert.equal(fs.existsSync(layout.markerPath), true)
})

test('损坏的归属标识或损坏的 v3 状态：只读冲突，不覆盖、不清空、不补模板', async t => {
  const env = testEnvironment(t), root = path.join(env.desktop, '我的简历工作台')
  const made = createManagedRoot(root, TEMPLATES), layout = made.layout
  const original = JSON.stringify({ schemaVersion: 2, basics: { name: { value: '绝不能丢', show: true } }, education: [], credentials: [], honors: [], conflicts: [], revision: 9 })
  fs.writeFileSync(layout.profilePath, original); fs.writeFileSync(layout.statePath, '{状态坏了')
  const before = snapshot(root), h = harness(new FakeRegistry())
  host.apply(h.ctx); await tick()
  const state = await h.state(); assert.equal(state.rootState, 'conflict'); assert.match(state.conflict.message, /不完整|损坏|不兼容/)
  assert.deepEqual(snapshot(root), before); assert.equal(hash(layout.profilePath), hash(writeFixture(scratch(t), 'expected.json', original)))
})

test('陌生同名目录与旧版“简历夹”并存：不清空任何一方，显式把 v2 完整备份并迁移到建议位置', async t => {
  const env = testEnvironment(t), registry = new FakeRegistry(), h = harness(registry)
  const foreign = path.join(env.desktop, '我的简历工作台'); writeFixture(foreign, '用户的另一份文件.txt', '保持原样')
  const legacy = legacyFixture(env.desktop), oldProfile = path.join(legacy.oldWork, '个人信息.json'), oldMaterial = path.join(legacy.oldWork, '职业素材库.json')
  const oldProfileText = fs.readFileSync(oldProfile, 'utf8'), oldMaterialText = fs.readFileSync(oldMaterial, 'utf8')
  const foreignBefore = snapshot(foreign), legacyBefore = snapshot(legacy.oldRoot)

  host.apply(h.ctx); await tick(); await tick()
  let state = await h.state(); assert.equal(state.rootState, 'conflict'); assert.equal(state.conflict.legacyFound, canonicalPath(legacy.oldRoot))
  assert.deepEqual(snapshot(foreign), foreignBefore); assert.deepEqual(snapshot(legacy.oldRoot), legacyBefore); assert.equal(registry.createCalls.length, 0)

  const result = await h.cmd('choose_root', { mode: 'suggested', migrateLegacy: true })
  const target = path.join(env.desktop, '我的简历工作台-DSH')
  assert.equal(result.root, canonicalPath(target)); assert.equal(result.migration.migrated, true); assert.equal(result.migration.summary.taskCount, 0)
  assert.deepEqual(snapshot(foreign), foreignBefore); assert.deepEqual(snapshot(legacy.oldRoot), legacyBefore)
  assert.equal(fs.readFileSync(oldProfile, 'utf8'), oldProfileText); assert.equal(fs.readFileSync(oldMaterial, 'utf8'), oldMaterialText)
  state = await h.state(); assert.equal(state.rootState, 'managed'); assert.equal(state.root, canonicalPath(target)); assert.equal(state.profile.basics.name.value, '旧用户'); assert.equal(state.material.revision, 6)
  assert.equal(fs.existsSync(path.join(target, '资料库', '个人信息.json')), true); assert.equal(readRootLocation(env.configFile).root, canonicalPath(target))
  const backups = path.join(target, '工作台数据', '备份', '迁移'); assert.equal(fs.readdirSync(backups).length, 1)
  assert.equal(registry.createCalls.length, 1); assert.equal(registry.createCalls[0].path, canonicalPath(target))
})

test('同名的是文件而不是文件夹：原文件不覆盖，给出明确说明，仍可另选位置', async t => {
  const env = testEnvironment(t), h = harness(new FakeRegistry()), original = path.join(env.desktop, '我的简历工作台')
  fs.writeFileSync(original, '这是用户原文件，不是工作台')
  host.apply(h.ctx); await tick()
  const state = await h.state()
  assert.equal(state.rootState, 'conflict'); assert.equal(state.conflict.reason, 'not-directory'); assert.match(state.conflict.message, /同名.*文件|不是文件夹/)
  assert.equal(fs.readFileSync(original, 'utf8'), '这是用户原文件，不是工作台')
  await h.cmd('choose_root', { mode: 'suggested' })
  assert.equal(fs.readFileSync(original, 'utf8'), '这是用户原文件，不是工作台')
  assert.equal(inspectRoot(path.join(env.desktop, '我的简历工作台-DSH')).kind, 'managed')
})

test('位置配置损坏时启动明确失败，不改写配置也不触碰桌面路径', async t => {
  const env = testEnvironment(t), h = harness(new FakeRegistry()), foreign = path.join(env.desktop, '我的简历工作台')
  writeFixture(foreign, '其他资料.txt', '保持原样'); const before = snapshot(foreign)
  fs.mkdirSync(path.dirname(env.configFile), { recursive: true }); fs.writeFileSync(env.configFile, '{损坏的位置配置')
  host.apply(h.ctx); await tick()
  const r = await h.rawCmd('state'); assert.equal(r.kind, 'error'); assert.match(r.text, /位置配置无法读取/)
  assert.equal(fs.readFileSync(env.configFile, 'utf8'), '{损坏的位置配置'); assert.deepEqual(snapshot(foreign), before)
  await assert.rejects(() => h.tool('resume_library', { action: 'get' }), /位置配置无法读取/)
})
