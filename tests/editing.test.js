import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const INDEX = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.js')).href
const host = await import(INDEX)
const tick = () => new Promise(resolve => setImmediate(resolve))
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')

class FakeRegistry {
  constructor() { this.items = new Map(); this.seq = 0 }
  create(input, title) {
    const ws = { id: `ws-${++this.seq}`, path: input, title: title || path.basename(input), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), sessionIds: [] }
    this.items.set(ws.id, ws); return ws
  }
  get(id) { return this.items.get(id) }
  list() { return [...this.items.values()] }
  resolveByPath(input) { return [...this.items.values()].find(ws => ws.path === input) }
  delete(id) { return this.items.delete(id) }
}

function harness() {
  const commands = new Map(), tools = new Map()
  const ctx = {
    effect(fn) { return fn() },
    commands: { register(def) { commands.set(def.name, def); return () => commands.delete(def.name) } },
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name) } },
    get(name) { return name === 'workspaceRegistry' ? new FakeRegistry() : undefined }, inject() {},
  }
  return {
    ctx, commands, tools,
    async cmd(action, payload = {}, agent = {}) { const r = await commands.get('resume-workbench').handler({ rawInput: `${action} ${encode(payload)}`, agent }); assert.equal(r.kind, 'success', r.text); return JSON.parse(r.text) },
    async tool(name, args) { return tools.get(name).execute(args) },
  }
}

async function setup(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-editing-'))), desktop = path.join(base, '桌面'); fs.mkdirSync(desktop)
  const oldEnv = process.env.RESUME_WORKBENCH_TEST_DESKTOP
  process.env.RESUME_WORKBENCH_TEST_DESKTOP = desktop
  t.after(() => { if (oldEnv === undefined) delete process.env.RESUME_WORKBENCH_TEST_DESKTOP; else process.env.RESUME_WORKBENCH_TEST_DESKTOP = oldEnv; fs.rmSync(base, { recursive: true, force: true }) })
  const h = harness(); host.apply(h.ctx); await tick(); await tick()
  const root = path.join(desktop, '我的简历工作台')
  return { h, root, base }
}

test('个人资料表单：基本资料、教育证书荣誉、软停用恢复、照片上传与版本冲突', async t => {
  const { h, root } = await setup(t)
  let state = await h.cmd('state')
  assert.equal(state.profile.revision, 0)
  let saved = await h.cmd('save_basics', { expectedRevision: 0, basics: {
    name: { value: '测试用户', show: true }, phone: { value: '13800000000', show: false }, email: { value: 'test@example.com' },
    birth: '2005-01', gender: '女', hometown: '湖南', maritalStatus: '', politicalStatus: '', showPhoto: false,
  } })
  assert.equal(saved.profile.revision, 1)
  assert.equal(saved.profile.basics.phone.value, '13800000000')
  assert.equal(saved.profile.basics.phone.show, false)
  assert.deepEqual(saved.profile.basics.phone.sources, ['manual'])
  assert.equal(saved.profile.basics.maritalStatus, '')
  await assert.rejects(() => h.cmd('save_basics', { expectedRevision: 0, basics: { name: '冲突修改' } }), /已经在别处更新/)
  assert.equal((await h.tool('resume_library', { action: 'get', kind: 'personal' })).profile.basics.name.value, '测试用户')

  let result = await h.cmd('save_profile_entry', { expectedRevision: 1, section: 'education', value: { school: '示例大学', college: '计算机学院', major: '计算机科学', degree: '本科', mode: '全日制', start: '2024.09', end: '2028.06', rank: '前 10%', courses: ['Python', '机器学习'] } })
  assert.equal(result.created, true); assert.match(result.item.id, /^edu-manual-/); assert.deepEqual(result.item.courses, ['Python', '机器学习'])
  const eduId = result.item.id
  result = await h.cmd('save_profile_entry', { expectedRevision: 2, section: 'education', value: { id: eduId, rank: '前 5%' } })
  assert.equal(result.item.school, '示例大学'); assert.equal(result.item.rank, '前 5%')
  result = await h.cmd('save_profile_entry', { expectedRevision: 3, section: 'credentials', value: { name: '大学英语四级', type: 'language', level: '', date: '2025.06' } })
  assert.match(result.item.id, /^cred-manual-/); assert.equal(result.item.status, 'confirmed')
  result = await h.cmd('save_profile_entry', { expectedRevision: 4, section: 'honors', value: { name: '国家励志奖学金', level: '国家级', duration: '连续两年', note: '' } })
  const honorId = result.item.id; assert.match(honorId, /^honor-manual-/); assert.equal(result.profile.revision, 5)
  await assert.rejects(() => h.cmd('save_profile_entry', { expectedRevision: 5, section: 'credentials', value: { name: '未知类型证书', type: 'unknown' } }), /正确的证书类型/)
  result = await h.cmd('archive_profile_entry', { expectedRevision: 5, section: 'honors', id: honorId })
  assert.equal(result.item.status, 'archived'); assert.equal(result.profile.revision, 6)
  let profile = (await h.tool('resume_library', { action: 'get', kind: 'personal' })).profile
  assert.equal(profile.honors.find(item => item.id === honorId).status, 'archived')
  result = await h.cmd('restore_profile_entry', { expectedRevision: 6, section: 'honors', id: honorId })
  assert.equal(result.item.status, 'confirmed'); assert.equal('archivedFromStatus' in result.item, false)

  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9])
  const uploaded = await h.cmd('save_photo', { expectedRevision: 7, dataUrl: `data:image/jpeg;base64,${jpeg.toString('base64')}`, originalName: '../../我的证件照.jpg', width: 100, height: 120 })
  assert.equal(uploaded.profile.revision, 8)
  assert.equal(uploaded.profile.basics.photo, '资料库/照片/证件照.jpg')
  assert.equal(uploaded.profile.basics.showPhoto, true)
  assert.equal(uploaded.profile.basics.photoMeta.originalName, '我的证件照.jpg')
  assert.equal(uploaded.profile.basics.photoMeta.width, 100)
  const target = path.join(root, '资料库', '照片', '证件照.jpg')
  assert.deepEqual(fs.readFileSync(target), jpeg)
  state = await h.cmd('state')
  assert.match(state.photoDataUrl, /^data:image\/jpeg;base64,/)
  await assert.rejects(() => h.cmd('save_photo', { expectedRevision: 8, dataUrl: `data:image/png;base64,${jpeg.toString('base64')}`, originalName: '伪装.png', width: 100, height: 120 }), /内容和扩展格式不一致/)
  assert.deepEqual(fs.readFileSync(target), jpeg)
  saved = await h.cmd('save_basics', { expectedRevision: 8, basics: { showPhoto: false } })
  assert.equal(saved.profile.basics.showPhoto, false)
  assert.equal((await h.cmd('state')).profile.basics.photo, '资料库/照片/证件照.jpg')
})

test('素材表单：技能去重、证据必填、项目自动视角、引用保护和恢复', async t => {
  const { h } = await setup(t)
  let result = await h.cmd('edit_material', { expectedRevision: 0, op: 'save_entity', entity: 'skills', value: { name: 'TypeScript', category: '编程语言', level: '未评级', aliases: ['TS'], evidenceIds: [] } })
  const skillId = result.item.id
  assert.match(skillId, /^skill-manual-/); assert.equal(result.item.status, 'confirmed'); assert.deepEqual(result.item.sources, ['manual']); assert.equal(result.item.createdAt.length > 0, true)
  await assert.rejects(() => h.cmd('edit_material', { expectedRevision: 1, op: 'save_entity', entity: 'skills', value: { name: ' typescript ', category: '其他' } }), /同名技能/)
  await assert.rejects(() => h.cmd('edit_material', { expectedRevision: 1, op: 'save_entity', entity: 'abilities', value: { name: '无证据能力', category: '测试', summary: '不应保存', evidenceIds: [] } }), /至少需要关联一条/)
  await assert.rejects(() => h.cmd('edit_material', { expectedRevision: 0, op: 'save_entity', entity: 'skills', value: { name: '旧版本技能', category: '其他' } }), /已经在别处更新/)

  result = await h.cmd('edit_material', { expectedRevision: 1, op: 'save_entity', entity: 'projects', value: {
    title: '课程实践项目', period: '2026.01–2026.03', roleDefault: '独立开发', stack: ['Java'],
    facts: [{ key: 'tmp:one', text: '独立实现命令行工具。', tags: ['工具'] }, { key: 'tmp:two', text: '为工具补充单元测试。', tags: ['测试'] }],
  } })
  const project = result.item, fact1 = project.facts[0].id, fact2 = project.facts[1].id
  assert.match(project.id, /^project-manual-/); assert.match(fact1, /^fact-manual-/); assert.deepEqual(project.facts.map(fact => fact.sources), [['manual'], ['manual']])
  assert.equal(project.perspectives.length, 1); assert.equal(project.perspectives[0].role, '独立开发'); assert.deepEqual(project.perspectives[0].factIds, [fact1, fact2])
  const projectRev = result.material.revision
  result = await h.cmd('edit_material', { expectedRevision: projectRev, op: 'save_entity', entity: 'skills', value: { id: skillId, evidenceIds: [fact1] } })
  assert.deepEqual(result.item.evidenceIds, [fact1])
  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'save_entity', entity: 'abilities', value: { name: '命令行工具开发', category: '软件开发', summary: '能独立实现并测试命令行工具。', tags: ['Java'], evidenceIds: [fact1] } })
  const abilityId = result.item.id; assert.match(abilityId, /^ability-manual-/); assert.deepEqual(result.item.evidenceIds, [fact1])
  await assert.rejects(() => h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'archive_fact', entityId: project.id, factId: fact1 }), /正在引用这条事实/)
  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'archive_fact', entityId: project.id, factId: fact1, force: true })
  assert.deepEqual(result.adjusted, { skillsAdjusted: 1, abilitiesArchived: 1 })
  assert.equal(result.item.status, 'archived')
  let material = (await h.tool('resume_library', { action: 'get', kind: 'material' })).material
  assert.deepEqual(material.skills.find(skill => skill.id === skillId).evidenceIds, [])
  assert.equal(material.abilities.find(ability => ability.id === abilityId).archivedAt.length > 0, true)
  assert.equal(material.abilities.find(ability => ability.id === abilityId).status, 'pending')
  assert.equal(material.projects.find(item => item.id === project.id).perspectives[0].factIds.includes(fact1), true)

  result = await h.cmd('edit_material', { expectedRevision: material.revision, op: 'restore_fact', entityId: project.id, factId: fact1 })
  assert.equal(result.item.status, 'confirmed')
  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'restore_entity', entity: 'abilities', id: abilityId })
  assert.equal(result.item.status, 'pending'); assert.equal('archivedAt' in result.item, false)
  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'save_entity', entity: 'abilities', value: { id: abilityId, evidenceIds: [fact1] } })
  assert.equal(result.item.status, 'confirmed'); assert.deepEqual(result.item.evidenceIds, [fact1])
  await assert.rejects(() => h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'save_entity', entity: 'projects', value: { id: project.id, facts: [{ id: fact2, key: fact2, text: '为工具补充单元测试。' }] } }), /证据关联/)
  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'save_entity', entity: 'projects', value: { id: project.id, facts: [{ id: fact2, key: fact2, text: '为工具补充单元测试。' }], forceFactArchive: true } })
  assert.equal(result.item.facts.find(fact => fact.id === fact1).status, 'archived')
  assert.equal(result.material.abilities.find(ability => ability.id === abilityId).status, 'pending')
  assert.equal(result.material.abilities.find(ability => ability.id === abilityId).archivedAt.length > 0, true)

  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'archive_entity', entity: 'skills', id: skillId })
  assert.equal(result.item.archivedAt.length > 0, true)
  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'restore_entity', entity: 'skills', id: skillId })
  assert.equal('archivedAt' in result.item, false)
})

test('原始出处事实只读：拒改原文、更正继承视角与证据、旧事实不可误恢复', async t => {
  const { h } = await setup(t)
  const state = await h.cmd('state')
  const material = JSON.parse(JSON.stringify(state.material))
  material.projects.push({
    id: 'project-imported', title: '导入项目', period: '2025.01–2025.06', roleDefault: '开发', organization: '', location: '', aliases: [], links: [], stack: [], status: 'confirmed',
    facts: [{ id: 'imported-fact', text: '来自原始材料的原文。', tags: ['AI'], status: 'confirmed', sources: ['ai'] }],
    perspectives: [{ id: 'view-imported', label: '开发', role: '开发', focus: [], forRoles: [], sources: ['ai'], factIds: ['imported-fact'] }],
  })
  await h.cmd('save_material', { material })
  let result = await h.cmd('edit_material', { expectedRevision: 1, op: 'save_entity', entity: 'abilities', value: { name: '原始材料能力', category: 'AI', summary: '以原始事实为依据。', evidenceIds: ['imported-fact'] } })
  const abilityId = result.item.id
  await assert.rejects(() => h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'save_entity', entity: 'projects', value: { id: 'project-imported', facts: [{ id: 'imported-fact', key: 'imported-fact', text: '被悄悄改写的原文。' }] } }), /不能直接改写原文/)
  result = await h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'add_correction', entityId: 'project-imported', factId: 'imported-fact', text: '经本人更正后的真实事实。' })
  const newId = result.newFactId
  assert.match(newId, /^fact-manual-/)
  const project = result.material.projects.find(item => item.id === 'project-imported'), oldFact = project.facts.find(item => item.id === 'imported-fact'), newFact = project.facts.find(item => item.id === newId)
  assert.equal(oldFact.status, 'archived'); assert.equal(oldFact.supersededBy, newId)
  assert.equal(newFact.sources[0], 'manual'); assert.equal(newFact.replaces, 'imported-fact')
  assert.deepEqual(project.perspectives[0].factIds.slice(0, 2), ['imported-fact', newId])
  assert.deepEqual(result.material.abilities.find(item => item.id === abilityId).evidenceIds, [newId])
  await assert.rejects(() => h.cmd('edit_material', { expectedRevision: result.material.revision, op: 'restore_fact', entityId: 'project-imported', factId: 'imported-fact' }), /更正后的新事实替代/)
})
