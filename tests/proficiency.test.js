import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  assessSkill, normalizeLegacySkillLevels, normalizeSkillLevel, presentMaterial, presentSkill,
  PROFICIENCY_LEVELS, PROFICIENCY_VALUES, publicProficiency, skillPresentation, skillViews,
} from '../lib/proficiency.js'
import { saveSkill } from '../lib/editing.js'
import { buildAgentPrompt, RULESET_VERSION } from '../lib/rules.js'

const INDEX = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.js')).href
const tick = () => new Promise(resolve => setImmediate(resolve))
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')

function fixture() {
  return {
    schemaVersion: 2, revision: 1, sources: {},
    skills: [
      { id: 'skill-aware', name: '了解技能', category: '其他', level: '了解', evidenceIds: [], aliases: [], status: 'confirmed' },
      { id: 'skill-familiar', name: '熟悉技能', category: '其他', level: '熟悉', evidenceIds: [], aliases: [], status: 'confirmed' },
      { id: 'skill-strong-gap', name: '缺证据的熟练', category: '其他', level: '熟练', evidenceIds: [], aliases: [], status: 'confirmed' },
      { id: 'skill-strong-ok', name: '有证据的熟练', category: '其他', level: '熟练', evidenceIds: ['fact-active'], aliases: [], status: 'confirmed' },
      { id: 'skill-expert-ok', name: '有证据的精通', category: '其他', level: '精通', evidenceIds: ['fact-active', 'fact-active', 'fact-resolved'], aliases: [], status: 'confirmed' },
      { id: 'skill-expert-pending', name: '待确认事实', category: '其他', level: '精通', evidenceIds: ['fact-pending'], aliases: [], status: 'confirmed' },
      { id: 'skill-expert-old-owner', name: '停用项目事实', category: '其他', level: '精通', evidenceIds: ['fact-old-owner'], aliases: [], status: 'confirmed' },
      { id: 'skill-expert-archived-fact', name: '停用事实', category: '其他', level: '精通', evidenceIds: ['fact-archived'], aliases: [], status: 'confirmed' },
      { id: 'skill-expert-disputed', name: '未决冲突事实', category: '其他', level: '精通', evidenceIds: ['fact-disputed'], aliases: [], status: 'confirmed' },
      { id: 'skill-unknown', name: '旧标签', category: '其他', level: '掌握', evidenceIds: ['fact-active'], aliases: [], status: 'confirmed' },
      { id: 'skill-open-conflict', name: '待确认等级', category: '其他', level: '熟悉', evidenceIds: [], aliases: [], status: 'confirmed' },
      { id: 'skill-archived', name: '已停用技能', category: '其他', level: '熟练', evidenceIds: ['fact-active'], aliases: [], status: 'confirmed', archivedAt: '2026-01-01T00:00:00.000Z' },
    ],
    abilities: [], experiences: [], conflicts: [
      { id: 'conflict-skill', type: 'skill-level', targetId: 'skill-open-conflict', status: 'open', options: [] },
      { id: 'conflict-fact', type: 'fact-choice', targetIds: ['fact-disputed'], status: 'open', options: [] },
      { id: 'conflict-resolved', type: 'fact-choice', targetIds: ['fact-resolved'], status: 'resolved', options: [] },
    ],
    projects: [{
      id: 'project-active', title: '项目', facts: [
        { id: 'fact-active', text: '真实使用并交付。', status: 'confirmed' },
        { id: 'fact-resolved', text: '已确认采用的事实。', status: 'confirmed' },
        { id: 'fact-pending', text: '仍待确认。', status: 'pending' },
        { id: 'fact-disputed', text: '尚未决定采用。', status: 'confirmed' },
        { id: 'fact-archived', text: '已停用。', status: 'confirmed', archivedAt: '2026-01-01T00:00:00.000Z' },
      ], perspectives: [],
    }],
  }
}

test('熟练度规范只有四阶与明确未评级，旧写法精确归一，含义不明不猜测', () => {
  const rubric = publicProficiency()
  assert.equal(rubric.policyVersion, '1.0.0')
  assert.deepEqual(rubric.levels.map(item => item.value), ['了解', '熟悉', '熟练', '精通'])
  assert.deepEqual(rubric.levels.map(item => item.rank), [1, 2, 3, 4])
  assert.deepEqual(rubric.levels.map(item => item.evidenceRequired), [false, false, true, true])
  assert.deepEqual(PROFICIENCY_VALUES, ['了解', '熟悉', '熟练', '精通'])
  assert.equal(rubric.unrated.value, '未评级')
  assert.equal(PROFICIENCY_LEVELS.some(item => item.value === '未评级'), false)
  assert.equal(normalizeSkillLevel(''), '未评级')
  assert.equal(normalizeSkillLevel(undefined), '未评级')
  assert.equal(normalizeSkillLevel('未注明'), '未评级')
  assert.equal(normalizeSkillLevel('了解基础'), '了解')
  assert.equal(normalizeSkillLevel(' 熟悉 '), '熟悉')
  assert.equal(normalizeSkillLevel('待确认'), null)
  assert.equal(normalizeSkillLevel('待确认', { legacy: true }), '未评级')
  for (const unknown of ['掌握', '良好', '入门', '会一点', 3, {}]) assert.equal(normalizeSkillLevel(unknown), null)
})

test('旧资料迁移只改已知标签，保留原始对象、时间、归档与含义不明的值', () => {
  const material = {
    schemaVersion: 2, revision: 7,
    skills: [
      { id: 'one', name: 'Python 基础', level: '了解基础', evidenceIds: ['fact-1'], updatedAt: 't1', archivedAt: 'a1' },
      { id: 'two', name: '未注明项', level: '未注明', evidenceIds: ['fact-2'], updatedAt: 't2' },
      { id: 'three', name: '待确认项', level: '待确认', evidenceIds: [], updatedAt: 't3' },
      { id: 'four', name: '熟悉项', level: '熟悉', evidenceIds: ['fact-4'], updatedAt: 't4' },
      { id: 'five', name: '含义不明项', level: '掌握', evidenceIds: ['fact-5'], updatedAt: 't5' },
      { id: 'six', name: '空值项', level: '', evidenceIds: [], updatedAt: 't6' },
    ],
    abilities: [], projects: [], experiences: [],
  }
  const original = JSON.stringify(material)
  const result = normalizeLegacySkillLevels(material)
  assert.equal(JSON.stringify(material), original, '函数不能直接改动传入的旧资料')
  const byId = Object.fromEntries(result.material.skills.map(skill => [skill.id, skill]))
  assert.equal(byId.one.level, '了解'); assert.equal(byId.one.updatedAt, 't1'); assert.equal(byId.one.archivedAt, 'a1'); assert.deepEqual(byId.one.evidenceIds, ['fact-1'])
  assert.equal(byId.two.level, '未评级'); assert.equal(byId.three.level, '未评级'); assert.equal(byId.four.level, '熟悉'); assert.equal(byId.six.level, '未评级')
  assert.equal(byId.five.level, '掌握'); assert.deepEqual(byId.five.evidenceIds, ['fact-5'])
  assert.deepEqual(result.unknown, [{ id: 'five', name: '含义不明项', level: '掌握' }])
  assert.deepEqual(result.changes.map(item => [item.id, item.from, item.to]), [
    ['one', '了解基础', '了解'], ['two', '未注明', '未评级'], ['three', '待确认', '未评级'], ['six', '', '未评级'],
  ])
  const again = normalizeLegacySkillLevels(result.material)
  assert.equal(again.changes.length, 0)
  assert.deepEqual(again.unknown, result.unknown)
  assert.equal(result.material.revision, 7)
})

test('证据门槛只卡熟练与精通，投影不落盘，冲突、停用与未校准都不放行', () => {
  const material = fixture()
  const byId = Object.fromEntries(material.skills.map(skill => [skill.id, skill]))
  const assess = id => assessSkill(byId[id], material)
  assert.deepEqual(
    (({ level, resumeLevel, evidenceRequired, evidenceGap, evidenceCount }) => ({ level, resumeLevel, evidenceRequired, evidenceGap, evidenceCount }))(assess('skill-aware')),
    { level: '了解', resumeLevel: '了解', evidenceRequired: false, evidenceGap: false, evidenceCount: 0 },
  )
  assert.equal(assess('skill-familiar').resumeLevel, '熟悉')
  assert.deepEqual(
    (({ resumeLevel, evidenceGap, evidenceCount }) => ({ resumeLevel, evidenceGap, evidenceCount }))(assess('skill-strong-gap')),
    { resumeLevel: null, evidenceGap: true, evidenceCount: 0 },
  )
  assert.equal(assess('skill-strong-ok').resumeLevel, '熟练')
  assert.equal(assess('skill-strong-ok').evidenceGap, false)
  assert.equal(assess('skill-expert-ok').resumeLevel, '精通')
  assert.equal(assess('skill-expert-ok').evidenceCount, 2, '去重后只计有效事实')
  for (const id of ['skill-expert-pending', 'skill-expert-old-owner', 'skill-expert-archived-fact', 'skill-expert-disputed']) {
    assert.equal(assess(id).resumeLevel, null, `${id} 不能凭无效证据放行`)
    assert.equal(assess(id).evidenceGap, true)
    assert.equal(assess(id).evidenceCount, 0)
  }
  assert.equal(assess('skill-unknown').needsCalibration, true)
  assert.equal(assess('skill-unknown').level, null)
  assert.equal(assess('skill-unknown').resumeLevel, null)
  assert.equal(assess('skill-unknown').evidenceRequired, false)
  assert.equal(assess('skill-open-conflict').hasOpenConflict, true)
  assert.equal(assess('skill-open-conflict').resumeLevel, null)
  assert.equal(assess('skill-archived').resumeLevel, null)
  assert.equal(assess('skill-archived').level, '熟练')

  const snapshot = JSON.stringify(material)
  const present = presentSkill(byId['skill-strong-gap'], material)
  assert.equal(present.level, '熟练'); assert.equal(present.resumeLevel, null); assert.equal(present.evidenceGap, true); assert.equal(present.needsCalibration, false)
  const presented = presentMaterial(material)
  assert.equal(presented.skills.find(skill => skill.id === 'skill-strong-gap').resumeLevel, null)
  assert.equal(JSON.stringify(material), snapshot, '读取投影不能给原始资料补字段')
  assert.equal('resumeLevel' in byId['skill-strong-gap'], false)
  assert.equal(skillViews(material)['skill-expert-ok'].resumeLevel, '精通')
  assert.deepEqual(skillPresentation(['skill-familiar', 'skill-strong-gap', 'skill-strong-ok'], material), [
    { id: 'skill-familiar', name: '熟悉技能', selfLevel: '熟悉', resumeLevel: '熟悉' },
    { id: 'skill-strong-gap', name: '缺证据的熟练', selfLevel: '熟练', resumeLevel: null },
    { id: 'skill-strong-ok', name: '有证据的熟练', selfLevel: '熟练', resumeLevel: '熟练' },
  ])
})

test('保存技能只接受规范值，默认未评级，改等级保留证据，旧含义不明值必须明确重选', () => {
  const material = fixture()
  const now = '2026-12-26T10:00:00.000Z'
  let result = saveSkill(material, { name: 'TypeScript', category: '编程语言' }, now)
  assert.equal(result.item.level, '未评级'); assert.equal(result.item.evidenceIds.length, 0)
  result = saveSkill(material, { name: '旧写法一', category: '其他', level: '未注明' }, now)
  assert.equal(result.item.level, '未评级')
  result = saveSkill(material, { name: '旧写法二', category: '其他', level: '了解基础' }, now)
  assert.equal(result.item.level, '了解')
  for (const bad of ['待确认', '掌握', '良好']) {
    assert.throws(() => saveSkill(material, { name: `非法-${bad}`, category: '其他', level: bad }, now), /熟练度只能选择/)
  }
  assert.throws(() => saveSkill(material, { id: 'skill-unknown', category: '其他' }, now), /熟练度只能选择/)
  assert.equal(material.skills.find(skill => skill.id === 'skill-unknown').level, '掌握')
  result = saveSkill(material, { id: 'skill-strong-ok', level: '精通' }, now)
  assert.equal(result.item.level, '精通'); assert.deepEqual(result.item.evidenceIds, ['fact-active'])
  result = saveSkill(material, { id: 'skill-strong-ok', name: '只修改名称仍然精通' }, now)
  assert.equal(result.item.level, '精通'); assert.deepEqual(result.item.evidenceIds, ['fact-active'])
})

test('生成规则 4.1 只认 resumeLevel，禁止把内部状态、自评等级或同义词写进简历', () => {
  assert.equal(RULESET_VERSION, '4.1.0')
  const prompt = buildAgentPrompt({ id: 'rw-test', role: '后端工程师', company: '示例公司', jd: '熟悉 Java 与 SQL。' }, {
    profilePath: 'P', materialPath: 'M', htmlPath: 'H', selectionPath: 'S', outputPath: 'O',
  })
  assert.match(prompt, /规则版本：4\.1\.0/)
  for (const required of [
    '只读字段 resumeLevel', 'resumeLevel 为 null', '只能列技能名称，不能写任何等级或替代评价',
    'level 只是本人自评', 'evidenceGap、needsCalibration、待补证据等内部状态不得出现在简历正文',
    'Java（熟悉）', '不得把等级换成', '不能写任何等级或替代评价',
  ]) assert.ok(prompt.includes(required), `缺少生成约束：${required}`)
  assert.doesNotMatch(prompt, /待确认\/未注明/)
})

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
    ctx,
    async cmd(action, payload = {}) { const r = await commands.get('resume-workbench').handler({ rawInput: `${action} ${encode(payload)}`, agent: {} }); assert.equal(r.kind, 'success', r.text); return JSON.parse(r.text) },
    async tool(name, args) { return tools.get(name).execute(args) },
  }
}

async function setup(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-proficiency-'))), desktop = path.join(base, '桌面'); fs.mkdirSync(desktop)
  const oldEnv = process.env.RESUME_WORKBENCH_TEST_DESKTOP
  process.env.RESUME_WORKBENCH_TEST_DESKTOP = desktop
  t.after(() => { if (oldEnv === undefined) delete process.env.RESUME_WORKBENCH_TEST_DESKTOP; else process.env.RESUME_WORKBENCH_TEST_DESKTOP = oldEnv; fs.rmSync(base, { recursive: true, force: true }) })
  const h = harness(); const host = await import(INDEX); host.apply(h.ctx); await tick(); await tick()
  return { h, root: path.join(desktop, '我的简历工作台') }
}

test('Host 状态、库工具与保存入口共用投影；只读字段不落盘，高级 JSON 也不能绕过规范', async t => {
  const { h, root } = await setup(t)
  const initial = await h.cmd('state')
  assert.equal(initial.proficiency.policyVersion, '1.0.0')
  assert.deepEqual(initial.proficiency.levels.map(item => item.value), ['了解', '熟悉', '熟练', '精通'])
  assert.deepEqual(initial.skillViews, {})
  const seed = initial.material
  seed.skills.push({ id: 'skill-java', name: 'Java', category: '编程语言', level: '熟练', aliases: [], evidenceIds: [], status: 'confirmed', sources: ['manual'] })
  seed.projects.push({
    id: 'project-demo', title: '演示项目', period: '', roleDefault: '开发', organization: '', location: '', aliases: [], links: [], stack: [], status: 'confirmed',
    facts: [{ id: 'fact-demo', text: '在真实项目中独立交付 Java 模块并解决常见问题。', tags: ['Java'], status: 'confirmed', sources: ['manual'] }],
    perspectives: [{ id: 'view-demo', label: '开发', role: '开发', focus: [], forRoles: [], sources: ['manual'], factIds: ['fact-demo'] }],
  })
  await h.cmd('save_material', { material: seed })
  const materialPath = path.join(root, '资料库', '职业素材库.json')
  let state = await h.cmd('state')
  assert.deepEqual(
    (({ level, resumeLevel, evidenceGap, needsCalibration }) => ({ level, resumeLevel, evidenceGap, needsCalibration }))(state.skillViews['skill-java']),
    { level: '熟练', resumeLevel: null, evidenceGap: true, needsCalibration: false },
  )
  let raw = JSON.parse(fs.readFileSync(materialPath, 'utf8')).skills.find(skill => skill.id === 'skill-java')
  for (const derived of ['resumeLevel', 'evidenceGap', 'needsCalibration']) assert.equal(derived in raw, false)
  let library = await h.tool('resume_library', { action: 'get', kind: 'material' })
  let shown = library.material.skills.find(skill => skill.id === 'skill-java')
  assert.equal(shown.level, '熟练'); assert.equal(shown.resumeLevel, null); assert.equal(shown.evidenceGap, true)
  assert.equal(library.proficiency.unrated.value, '未评级')
  let search = await h.tool('resume_library', { action: 'search', kind: 'skills', query: 'Java' })
  assert.equal(search.items.find(item => item.id === 'skill-java').data.resumeLevel, null)

  await h.cmd('edit_material', { expectedRevision: state.material.revision, op: 'save_entity', entity: 'skills', value: { id: 'skill-java', evidenceIds: ['fact-demo'] } })
  state = await h.cmd('state')
  assert.equal(state.skillViews['skill-java'].resumeLevel, '熟练')
  assert.equal(state.skillViews['skill-java'].evidenceGap, false)
  raw = JSON.parse(fs.readFileSync(materialPath, 'utf8')).skills.find(skill => skill.id === 'skill-java')
  assert.equal(raw.level, '熟练'); assert.deepEqual(raw.evidenceIds, ['fact-demo']); assert.equal('resumeLevel' in raw, false)
  library = await h.tool('resume_library', { action: 'get', kind: 'material' })
  assert.equal(library.material.skills.find(skill => skill.id === 'skill-java').resumeLevel, '熟练')

  const before = fs.readFileSync(materialPath, 'utf8')
  const bad = JSON.parse(JSON.stringify(state.material)); bad.skills[0].level = '掌握'; bad.skills[0].resumeLevel = '精通'
  await assert.rejects(() => h.cmd('save_material', { material: bad }), /熟练度只能是/)
  assert.equal(fs.readFileSync(materialPath, 'utf8'), before, '非法等级不能落盘，也不能因为待清理的投影字段而放行')
  const legacy = JSON.parse(before); legacy.skills[0].level = '未注明'; legacy.skills[0].resumeLevel = '伪造'
  const saved = await h.cmd('save_material', { material: legacy })
  assert.equal(saved.material.skills[0].level, '未评级'); assert.equal('resumeLevel' in saved.material.skills[0], false)
  state = await h.cmd('state')
  assert.equal(state.skillViews['skill-java'].resumeLevel, null)
})
