import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { canonicalPath } from '../lib/layout.js'
import { PdfEnvironmentError } from '../lib/pdf-delivery.js'

const INDEX = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.js')).href
const host = await import(INDEX)
const originalHooks = { ...host.capabilityHooks }
const tick = () => new Promise(resolve => setImmediate(resolve))
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const JD = '岗位职责：负责后端服务开发、数据库设计与接口联调；任职要求：熟悉 Java、SQL 与常用数据结构，有良好沟通能力。'
const HTML = '<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:12mm}body{font-family:"Microsoft YaHei"}</style></head><body><h1>合成测试简历，仅用于自动化测试</h1><p>' + '负责后端服务与数据库设计，使用 Java 与 SQL 完成接口联调。'.repeat(8) + '</p></body></html>'

class FakeRegistry {
  constructor() { this.items = new Map(); this.seq = 0 }
  create(input, title) {
    const real = canonicalPath(input); const found = this.resolveByPath(real); if (found) return found
    const ws = { id: `ws-${++this.seq}`, path: real, title: title || path.basename(real), sessionIds: [] }; this.items.set(ws.id, ws); return ws
  }
  get(id) { return this.items.get(id) }
  delete(id) { return this.items.delete(id) }
  resolveByPath(input) { const real = canonicalPath(input); return [...this.items.values()].find(ws => ws.path === real) }
}

function localCapabilities({ edge = 'ready', validator = 'ready' } = {}) {
  return {
    edge: edge === 'ready'
      ? { status: 'ready', executable: 'X:\\Fake\\msedge.exe', configured: false, label: 'Microsoft Edge（测试替身）' }
      : { status: 'missing', reason: edge, configured: false, detail: '没有安装 Microsoft Edge（测试替身缺失）。' },
    validator: validator === 'ready'
      ? { status: 'ready', executable: 'X:\\Fake\\python.exe', prefixArgs: [], configured: false, label: 'python（测试替身）', pythonVersion: '3.12.0', pymupdfVersion: '1.24.0', attempts: [] }
      : { status: 'missing', reason: validator, configured: false, attempts: [{ label: 'python', status: 'missing', reason: validator, detail: '' }], detail: validator === 'pymupdf-missing' ? 'Python 3 可以使用，但还没有安装 PyMuPDF。' : '没有找到可运行的 Python 3。' },
  }
}

function setup(t, { local = localCapabilities(), catalog, delivery, builtin = 'missing' } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-compat-host-')))
  const desktop = path.join(base, '桌面'), testHome = path.join(base, 'dsh-home'); fs.mkdirSync(desktop); fs.mkdirSync(testHome)
  const oldDesktop = process.env.RESUME_WORKBENCH_TEST_DESKTOP, oldHome = process.env.RESUME_WORKBENCH_TEST_HOME
  process.env.RESUME_WORKBENCH_TEST_DESKTOP = desktop; process.env.RESUME_WORKBENCH_TEST_HOME = testHome
  let localState = local
  let builtinState = builtin
  let catalogState = catalog === undefined ? { default: { provider: 'test', model: 'test-model' }, routableProviders: ['test'], groups: [{ id: 'test', name: '测试提供方', models: [{ id: 'test-model', name: '测试模型' }] }], failures: [] } : catalog
  let present = true, deliveryHandler = delivery || (options => { fs.writeFileSync(options.outputPath, '%PDF-1.7 synthetic'); return { pages: 1, chars: 420, renderer: '测试替身' } })
  const calls = { delivery: [], local: [], catalog: 0 }
  host.capabilityHooks.detectLocal = options => { calls.local.push(options); return JSON.parse(JSON.stringify(localState)) }
  host.capabilityHooks.detectBuiltin = () => builtinState === 'ready'
    ? { status: 'ready', engine: 'builtin', label: '内置 PDF.js', version: '6.5.438', detail: '随插件分发，无需额外安装 Python 或 PyMuPDF。' }
    : { status: 'missing', engine: 'builtin', reason: 'builtin-assets-missing', label: '内置 PDF.js', detail: '内置校验文件不完整（测试替身）。' }
  host.capabilityHooks.deliverPdf = options => { calls.delivery.push(options); return deliveryHandler(options) }
  t.after(() => {
    Object.assign(host.capabilityHooks, originalHooks)
    if (oldDesktop === undefined) delete process.env.RESUME_WORKBENCH_TEST_DESKTOP; else process.env.RESUME_WORKBENCH_TEST_DESKTOP = oldDesktop
    if (oldHome === undefined) delete process.env.RESUME_WORKBENCH_TEST_HOME; else process.env.RESUME_WORKBENCH_TEST_HOME = oldHome
    fs.rmSync(base, { recursive: true, force: true })
  })
  const registry = new FakeRegistry(), commands = new Map(), tools = new Map()
  const ctx = {
    effect(fn) { return fn() },
    commands: { register(def) { commands.set(def.name, def); return () => { commands.delete(def.name) } } },
    tools: { register(def) { tools.set(def.name, def); return () => { tools.delete(def.name) } } },
    get(name) {
      if (name === 'workspaceRegistry') return registry
      if (name === 'modelController' && present && catalogState !== null) return { async catalog() { calls.catalog += 1; if (catalogState instanceof Error) throw catalogState; return catalogState } }
      return undefined
    },
    inject() {},
  }
  host.apply(ctx); tick()
  const root = path.join(desktop, '我的简历工作台')
  return {
    base, desktop, testHome, root, ctx, calls,
    setLocal(next) { localState = next },
    setBuiltin(next) { builtinState = next },
    setCatalog(next) { catalogState = next },
    setPresent(next) { present = next },
    setDelivery(next) { deliveryHandler = next },
    async restart() { host.apply(ctx); await tick() },
    async cmd(action, payload = {}, agent = {}) { const result = await commands.get('resume-workbench').handler({ rawInput: `${action} ${encode(payload)}`, agent }); assert.equal(result.kind, 'success', result.text); return JSON.parse(result.text) },
    async rawCmd(action, payload = {}, agent = {}) { return commands.get('resume-workbench').handler({ rawInput: `${action} ${encode(payload)}`, agent }) },
    async tool(name, args) { return tools.get(name).execute(args) },
  }
}

async function createQueued(h, role = '后端工程师') {
  const state = await h.cmd('state')
  if (!state.profile.basics.name || !state.profile.basics.name.value) {
    const profile = state.profile; profile.basics.name.value = '合成测试用户'
    await h.cmd('save_profile', { profile })
  }
  const agent = { followups: [], followup(message) { this.followups.push(message) } }
  const generated = await h.cmd('generate', { role, company: '示例公司', jd: JD }, agent)
  const dir = path.join(h.root, '投递记录', generated.job.recordFolder)
  return { agent, job: generated.job, dir }
}
function writeDraft(dir, html = HTML) {
  fs.writeFileSync(path.join(dir, 'resume.html'), html)
  fs.writeFileSync(path.join(dir, 'selection.json'), JSON.stringify({ requirements: [], projects: [], skills: [] }))
  return path.join(dir, 'resume.html')
}

test('缺校验器仍保存草稿；重启后补环境可重试导出，不重新调用模型，哈希防篡改', async t => {
  const h = setup(t, { local: localCapabilities({ validator: 'pymupdf-missing' }) })
  const state = await h.cmd('state')
  assert.equal(state.capabilities.model.status, 'configured'); assert.equal(state.capabilities.mode, 'draft'); assert.equal(state.capabilities.canDeliverPdf, false)
  assert.equal(state.capabilities.validator.reason, 'pymupdf-missing'); assert.equal(state.capabilities.validator.installHint, 'python -m pip install pymupdf')
  const { agent, job, dir } = await createQueued(h)
  assert.equal(job.status, 'queued'); assert.equal(agent.followups.length, 1)
  const htmlPath = writeDraft(dir)
  const running = await h.tool('resume_job', { action: 'update', id: job.id, status: 'running' }); assert.equal(running.job.status, 'running')
  const result = await h.tool('resume_job', { action: 'update', id: job.id, status: 'done', htmlPath })
  assert.equal(result.draft, true); assert.equal(result.job.status, 'draft_ready'); assert.equal(result.job.validation, null); assert.equal(result.job.hasOutput, false)
  assert.equal(result.job.blockers[0].code, 'pymupdf-missing'); assert.match(result.job.note, /草稿已保存/); assert.match(result.job.note, /不需要重新生成/)
  assert.equal(h.calls.delivery.length, 0, '缺校验器时不应启动半套导出流程')
  assert.equal(fs.existsSync(path.join(dir, 'resume.pdf')), false)
  assert.equal(fs.existsSync(htmlPath), true); assert.equal(fs.existsSync(path.join(dir, 'selection.json')), true)
  const disk = JSON.parse(fs.readFileSync(path.join(dir, 'task.json'), 'utf8'))
  assert.equal(disk.status, 'draft_ready'); assert.equal(disk.contentReadyAt.length > 0, true); assert.equal(disk.htmlSha256.length, 64); assert.equal(disk.events.at(-1).status, 'draft_ready')
  await assert.rejects(() => h.tool('resume_job', { action: 'update', id: job.id, status: 'failed', note: '环境缺失不应由模型标记为失败' }), /不能改标为失败/)
  assert.equal((await h.cmd('retry_export', { id: job.id })).exported, false)
  assert.equal(agent.followups.length, 1); assert.equal(h.calls.delivery.length, 0)

  h.setLocal(localCapabilities())
  await h.restart()
  const restarted = await h.cmd('state')
  assert.equal(restarted.capabilities.mode, 'ready'); assert.equal(restarted.jobs[0].status, 'draft_ready')
  const original = fs.readFileSync(htmlPath, 'utf8'); fs.appendFileSync(htmlPath, '\n<!-- tampered -->')
  await assert.rejects(() => h.cmd('retry_export', { id: job.id }), /内容检查后被修改/)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'task.json'), 'utf8')).status, 'draft_ready')
  fs.writeFileSync(htmlPath, original)
  const exported = await h.cmd('retry_export', { id: job.id })
  assert.equal(exported.exported, true); assert.equal(exported.job.status, 'done'); assert.equal(exported.job.hasOutput, true); assert.equal(exported.job.validation.pages, 1); assert.equal(exported.job.validation.chars, 420)
  assert.deepEqual(exported.job.blockers, []); assert.equal(fs.existsSync(path.join(dir, 'resume.pdf')), true)
  assert.equal(agent.followups.length, 1, '重试导出不能重新向模型发送生成请求')
  assert.equal(h.calls.delivery.length, 1); assert.equal(h.calls.delivery[0].htmlPath, htmlPath); assert.equal(h.calls.delivery[0].outputPath, path.join(dir, 'resume.pdf'))
  const doneDisk = JSON.parse(fs.readFileSync(path.join(dir, 'task.json'), 'utf8'))
  assert.equal(doneDisk.status, 'done'); assert.equal(doneDisk.validation.pages, 1); assert.equal(doneDisk.selection.projects.length, 0)
  await assert.rejects(() => h.cmd('retry_export', { id: job.id }), /已经交付/)
  await assert.rejects(() => h.tool('resume_job', { action: 'update', id: job.id, status: 'failed', note: '不应覆盖成品' }), /不能再改状态/)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'task.json'), 'utf8')).status, 'done')
})

test('实际 Edge 启动失败：已通过内容检查的稿件转为待导出，环境恢复后重试成功', async t => {
  const h = setup(t, { delivery: () => { throw new PdfEnvironmentError('edge-failed', 'Edge 无法启动：模拟的本机导出错误') } })
  const { agent, job, dir } = await createQueued(h); const htmlPath = writeDraft(dir)
  const result = await h.tool('resume_job', { action: 'update', id: job.id, status: 'done', htmlPath })
  assert.equal(result.draft, true); assert.equal(result.job.status, 'draft_ready'); assert.equal(result.job.blockers[0].code, 'edge-failed'); assert.match(result.job.note, /Edge 无法启动/)
  assert.equal(fs.existsSync(path.join(dir, 'resume.pdf')), false)
  const afterFailure = await h.cmd('state')
  assert.equal(afterFailure.capabilities.edge.status, 'missing'); assert.equal(afterFailure.capabilities.edge.runtimeFailure, true); assert.equal(afterFailure.capabilities.mode, 'draft')
  h.setDelivery(options => { fs.writeFileSync(options.outputPath, '%PDF-1.7 synthetic'); return { pages: 1, chars: 500, renderer: '测试替身' } })
  const retried = await h.cmd('retry_export', { id: job.id })
  assert.equal(retried.exported, true); assert.equal(retried.job.status, 'done'); assert.equal(agent.followups.length, 1); assert.equal(h.calls.delivery.length, 2)
  const state = await h.cmd('state'); assert.equal(state.capabilities.mode, 'ready'); assert.equal(state.capabilities.edge.runtimeFailure || false, false)
})

test('排版内容问题独立于环境：返回给模型修正，不标记完成；修正后可正常交付', async t => {
  let fail = true
  const h = setup(t, { delivery: options => {
    if (fail) throw new Error('导出的 PDF 当前是 2 页；必须修改 HTML 压缩成单页 A4 后再次提交。')
    fs.writeFileSync(options.outputPath, '%PDF-1.7 synthetic'); return { pages: 1, chars: 480, renderer: '测试替身' }
  } })
  const { agent, job, dir } = await createQueued(h); const htmlPath = writeDraft(dir)
  await assert.rejects(() => h.tool('resume_job', { action: 'update', id: job.id, status: 'done', htmlPath }), /当前是 2 页/)
  const disk = JSON.parse(fs.readFileSync(path.join(dir, 'task.json'), 'utf8'))
  assert.equal(disk.status, 'needs_revision'); assert.match(disk.note, /2 页/); assert.equal(disk.validation, null); assert.equal(fs.existsSync(path.join(dir, 'resume.pdf')), false)
  const state = await h.cmd('state'); assert.equal(state.capabilities.mode, 'ready'); assert.equal(state.jobs[0].status, 'needs_revision')
  await assert.rejects(() => h.cmd('retry_export', { id: job.id }), /需要先调整内容或版式/)
  fs.appendFileSync(htmlPath, '<!-- 压缩后的新版式，重新提交 -->')
  fail = false
  const fixed = await h.tool('resume_job', { action: 'update', id: job.id, status: 'done', htmlPath })
  assert.equal(fixed.job.status, 'done'); assert.equal(fixed.job.hasOutput, true); assert.equal(agent.followups.length, 1); assert.equal(fs.existsSync(path.join(dir, 'resume.pdf')), true)
})

test('没有已配置模型时编辑保存不受影响，生成在创建任务前被拒绝；重新配置后可恢复', async t => {
  const empty = { default: { provider: 'test', model: 'test-model' }, routableProviders: [], groups: [], failures: [{ id: 'test', name: '测试', message: '未配置' }] }
  const h = setup(t, { catalog: empty })
  const before = await h.cmd('state')
  assert.equal(before.capabilities.model.status, 'missing'); assert.equal(before.capabilities.mode, 'edit-only'); assert.equal(before.capabilities.canGenerateContent, false)
  const profile = before.profile; profile.basics.name.value = '合成测试用户'
  const saved = await h.cmd('save_profile', { profile }); assert.equal(saved.profile.basics.name.value, '合成测试用户')
  const agent = { followups: [], followup(message) { this.followups.push(message) } }
  await assert.rejects(() => h.cmd('generate', { role: '后端工程师', company: '示例公司', jd: JD }, agent), /还没有可用模型/)
  assert.equal(agent.followups.length, 0); assert.deepEqual((await h.cmd('state')).jobs, [])
  const records = path.join(h.root, '投递记录'); assert.equal(!fs.existsSync(records) || fs.readdirSync(records).length === 0, true)
  h.setCatalog({ default: { provider: 'test', model: 'test-model' }, routableProviders: ['test'], groups: [{ id: 'test', models: [{ id: 'test-model' }] }], failures: [] })
  const refreshed = await h.cmd('refresh_capabilities'); assert.equal(refreshed.capabilities.model.status, 'configured'); assert.equal(refreshed.capabilities.mode, 'ready')
  const generated = await h.cmd('generate', { role: '后端工程师', company: '示例公司', jd: JD }, agent)
  assert.equal(generated.job.status, 'queued'); assert.equal(agent.followups.length, 1)
})

test('模型目录不可读时如实报告无法判断，不读取密钥也不阻止尝试生成', async t => {
  const h = setup(t, { catalog: new Error('provider catalog unavailable') })
  const state = await h.cmd('state')
  assert.equal(state.capabilities.model.status, 'unknown'); assert.equal(state.capabilities.model.reason, 'catalog-unavailable'); assert.equal(state.capabilities.mode, 'ready'); assert.equal(state.capabilities.canGenerateContent, true)
  const { agent, job } = await createQueued(h)
  assert.equal(job.status, 'queued'); assert.equal(agent.followups.length, 1)
  h.setPresent(false); await h.restart()
  const withoutService = await h.cmd('state'); assert.equal(withoutService.capabilities.model.status, 'unknown'); assert.equal(withoutService.capabilities.model.reason, 'model-service-unavailable')
})

test('等待中的生成任务可以显式取消，迟到更新不能把取消任务变为完成或失败', async t => {
  const h = setup(t)
  const first = await createQueued(h, '测试工程师')
  const cancelled = await h.cmd('cancel_job', { id: first.job.id }); assert.equal(cancelled.job.status, 'cancelled'); assert.match(cancelled.job.note, /取消/)
  await assert.rejects(() => h.tool('resume_job', { action: 'update', id: first.job.id, status: 'running' }), /已由用户取消/)
  writeDraft(first.dir, HTML)
  await assert.rejects(() => h.tool('resume_job', { action: 'update', id: first.job.id, status: 'done', htmlPath: path.join(first.dir, 'resume.html') }), /已由用户取消/)
  await assert.rejects(() => h.cmd('cancel_job', { id: first.job.id }), /已经结束/)
  const second = await createQueued(h, '另一工程师')
  await h.tool('resume_job', { action: 'update', id: second.job.id, status: 'running' })
  assert.equal((await h.cmd('cancel_job', { id: second.job.id })).job.status, 'cancelled')
  await assert.rejects(() => h.tool('resume_job', { action: 'update', id: second.job.id, status: 'failed', note: '迟到失败' }), /已由用户取消/)
  assert.equal(fs.existsSync(path.join(first.dir, 'resume.pdf')), false); assert.equal(fs.existsSync(path.join(second.dir, 'resume.pdf')), false)
  const jobs = (await h.cmd('state')).jobs; assert.equal(jobs.find(job => job.id === first.job.id).status, 'cancelled'); assert.equal(jobs.find(job => job.id === second.job.id).status, 'cancelled')
})

test('自定义工具路径只保存本机非敏感路径，严格校验；损坏配置不阻断核心并可被显式覆盖', async t => {
  const h = setup(t)
  const toolsDir = path.join(h.base, 'tools'); fs.mkdirSync(toolsDir)
  const edge = path.join(toolsDir, 'msedge.exe'), python = path.join(toolsDir, 'python.exe'), other = path.join(toolsDir, 'other.exe')
  for (const file of [edge, python, other]) fs.writeFileSync(file, 'fake')
  await assert.rejects(() => h.cmd('set_capability_path', { tool: 'edge', path: 'relative\\msedge.exe' }), /绝对路径/)
  await assert.rejects(() => h.cmd('set_capability_path', { tool: 'edge', path: path.join(toolsDir, 'missing.exe') }), /不存在或不是文件/)
  await assert.rejects(() => h.cmd('set_capability_path', { tool: 'edge', path: other }), /msedge\.exe/)
  await assert.rejects(() => h.cmd('set_capability_path', { tool: 'python', path: other }), /python\.exe/)
  await assert.rejects(() => h.cmd('set_capability_path', { tool: 'other', path: edge }), /edge 或 python/)
  const savedEdge = await h.cmd('set_capability_path', { tool: 'edge', path: edge }); assert.equal(savedEdge.saved, true); assert.equal(savedEdge.capabilities.settings.edgePath, path.resolve(edge))
  const savedPython = await h.cmd('set_capability_path', { tool: 'python', path: python }); assert.equal(savedPython.capabilities.settings.pythonPath, path.resolve(python)); assert.equal(savedPython.capabilities.settings.edgePath, path.resolve(edge))
  const configFile = path.join(h.testHome, 'resume-workbench', 'capabilities.json'); const disk = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(disk.kind, 'dsh-resume-workbench-compat'); assert.deepEqual(Object.keys(disk).sort(), ['edgePath', 'kind', 'pythonPath', 'schemaVersion', 'updatedAt'])
  assert.equal(JSON.stringify(disk).toLowerCase().includes('apikey'), false); assert.equal(JSON.stringify(disk).toLowerCase().includes('password'), false)
  await h.restart()
  const afterRestart = await h.cmd('state'); assert.equal(afterRestart.capabilities.settings.edgePath, path.resolve(edge)); assert.equal(afterRestart.capabilities.settings.pythonPath, path.resolve(python))
  assert.equal(h.calls.local.at(-1).values.pythonPath, path.resolve(python))
  const cleared = await h.cmd('set_capability_path', { tool: 'edge', path: '' }); assert.equal(cleared.capabilities.settings.edgePath, ''); assert.equal(cleared.capabilities.settings.pythonPath, path.resolve(python))
  fs.writeFileSync(configFile, '{ damaged')
  await h.restart()
  const damaged = await h.cmd('state'); assert.match(damaged.capabilities.configWarning, /格式不正确/); assert.equal(damaged.capabilities.mode, 'ready')
  const profile = damaged.profile; profile.basics.name.value = '损坏配置下仍可保存'; assert.equal((await h.cmd('save_profile', { profile })).profile.basics.name.value, '损坏配置下仍可保存')
  const repaired = await h.cmd('set_capability_path', { tool: 'python', path: '' }); assert.equal(repaired.capabilities.configWarning || '', ''); assert.equal(JSON.parse(fs.readFileSync(configFile, 'utf8')).pythonPath, '')
})

test('内置 PDF.js 是默认校验引擎：没有 Python/PyMuPDF 也能完整生成并保存可选诊断', async t => {
  const h = setup(t, { builtin: 'ready', local: localCapabilities({ validator: 'python-not-found' }) })
  const state = await h.cmd('state')
  assert.equal(state.capabilities.mode, 'ready'); assert.equal(state.capabilities.canDeliverPdf, true)
  assert.equal(state.capabilities.validator.status, 'ready'); assert.equal(state.capabilities.validator.engine, 'builtin'); assert.equal(state.capabilities.validator.version, '6.5.438')
  assert.equal(state.capabilities.validator.installHint || '', '')
  assert.equal(state.capabilities.pythonOptional.status, 'missing'); assert.equal(state.capabilities.pythonOptional.reason, 'python-not-found')
  assert.equal(state.capabilities.builtinValidator.status, 'ready')
  const { agent, job, dir } = await createQueued(h); const htmlPath = writeDraft(dir)
  const result = await h.tool('resume_job', { action: 'update', id: job.id, status: 'done', htmlPath })
  assert.equal(result.draft, false); assert.equal(result.job.status, 'done'); assert.equal(result.job.hasOutput, true); assert.equal(agent.followups.length, 1)
  assert.equal(h.calls.delivery.length, 1); assert.equal(h.calls.delivery[0].validator.engine, 'builtin')
  assert.equal(fs.existsSync(path.join(dir, 'resume.pdf')), true)
  assert.deepEqual(result.job.blockers, [])
})
