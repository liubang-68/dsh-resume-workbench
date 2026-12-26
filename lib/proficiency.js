/**
 * 技能熟练度的唯一规范。
 *
 * 四个等级是自评；未评级只是一个明确的不自评状态。熟练、精通还要经过
 * 证据关联门槛，才允许在简历里显示等级。这里不判断事实文字是否真的足够
 * 支撑某一级，更不会根据事实数量或 JD 自动抬级。
 */

export const PROFICIENCY_POLICY_VERSION = '1.0.0'
export const UNRATED_LEVEL = '未评级'

export const PROFICIENCY_LEVELS = Object.freeze([
  Object.freeze({
    value: '了解',
    rank: 1,
    summary: '知道是什么，能讲清概念。',
    standard: '理解用途、核心术语和典型流程，能看懂示例，在教程或他人指导下完成简单操作；还不能独立写出正常使用的结果。',
    interview: '基础概念和常见场景，不要求独立项目深度。',
    evidenceRequired: false,
  }),
  Object.freeze({
    value: '熟悉',
    rank: 2,
    summary: '能正常写、正常用。',
    standard: '任务明确、有文档或示例可参考时，能独立写出可运行的结果，会用常见写法，常规报错能查资料处理；复杂排错或独立交付还不是常态。',
    interview: '常见用法、基本原理和做过的小练习，能解释自己写过的内容。',
    evidenceRequired: false,
  }),
  Object.freeze({
    value: '熟练',
    rank: 3,
    summary: '能在项目里独立落地。',
    standard: '在真实项目（实习、工作或实际交付的项目，不是只跟做教程）中至少独立负责过一块交付；会做常规取舍，能定位并解决这个范围内的常见问题，说得出为什么这样选。',
    interview: '具体项目、方案取舍、踩过的坑和如何定位问题；可能现场追问细节。',
    evidenceRequired: true,
  }),
  Object.freeze({
    value: '精通',
    rank: 4,
    summary: '能解难题、定标准、带别人。',
    standard: '在熟练的基础上，解决过别人卡住的复杂问题，形成被团队或组织采用的规范、方案或可复用做法，并能带教他人做到；影响超出自己的任务。',
    interview: '深度原理、疑难案例、方案边界和替代方案，可能受到有挑战性的追问。',
    evidenceRequired: true,
  }),
])

export const UNRATED_DEFINITION = Object.freeze({
  value: UNRATED_LEVEL,
  summary: '暂不自评，简历只列技能名称。',
  standard: '这不是第五级，也不代表不会。只是不对外声称熟练度；拿不准时，可以少说而不是抬高。',
  evidenceRequired: false,
})

export const PROFICIENCY_VALUES = Object.freeze(PROFICIENCY_LEVELS.map(item => item.value))
const CANONICAL_VALUES = new Set([...PROFICIENCY_VALUES, UNRATED_LEVEL])
const STRONG_VALUES = new Set(PROFICIENCY_LEVELS.filter(item => item.evidenceRequired).map(item => item.value))
const LEGACY_ALIASES = new Map([
  ['', UNRATED_LEVEL],
  ['未注明', UNRATED_LEVEL],
  ['了解基础', '了解'],
])

/** 生成器、界面和文档读取同一份公开规范，不暴露内部集合。 */
export function publicProficiency() {
  return {
    policyVersion: PROFICIENCY_POLICY_VERSION,
    levels: PROFICIENCY_LEVELS.map(item => ({ ...item })),
    unrated: { ...UNRATED_DEFINITION },
  }
}

/**
 * 精确归一已知写法，返回规范等级或 null（含义不明，不猜测）。
 * legacy=true 只用于读取旧资料和一次迁移：历史“待确认”是工作流状态，
 * 归为未评级。新的表单、库工具和 JSON 写入不接受它作为等级。
 */
export function normalizeSkillLevel(value, { legacy = false } = {}) {
  if (value === null || value === undefined) return UNRATED_LEVEL
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (CANONICAL_VALUES.has(raw)) return raw
  if (LEGACY_ALIASES.has(raw)) return LEGACY_ALIASES.get(raw)
  if (legacy && raw === '待确认') return UNRATED_LEVEL
  return null
}

/**
 * 只用于旧资料的标签归一。不更新时间戳、证据、等级顺序或停用状态。
 * 含义不明的旧标签保留原值，交给用户校准；它们不会被当成任何等级。
 */
export function normalizeLegacySkillLevels(material) {
  const next = JSON.parse(JSON.stringify(material))
  const changes = []
  const unknown = []
  for (const skill of Array.isArray(next.skills) ? next.skills : []) {
    const before = skill.level
    const normalized = normalizeSkillLevel(before, { legacy: true })
    if (normalized === null) {
      unknown.push({ id: skill.id, name: skill.name || '', level: before ?? null })
      continue
    }
    if (normalized !== before) {
      skill.level = normalized
      changes.push({ id: skill.id, name: skill.name || '', from: before ?? null, to: normalized })
    }
  }
  return { material: next, changes, unknown }
}

function activeEvidence(material) {
  const ids = new Set()
  const disputed = new Set()
  for (const conflict of material.conflicts || []) {
    if (conflict.status === 'resolved') continue
    for (const id of conflict.targetIds || []) if (typeof id === 'string') disputed.add(id)
  }
  for (const entity of ['projects', 'experiences']) {
    for (const owner of material[entity] || []) {
      if (owner.archivedAt) continue
      for (const fact of owner.facts || []) {
        if (fact.status === 'confirmed' && !fact.archivedAt && !disputed.has(fact.id)) ids.add(fact.id)
      }
    }
  }
  return ids
}

/**
 * 计算一项技能的展示投影。resumeLevel 是唯一允许生成器用于技能评价的字段。
 * level 为 null 表示旧标签含义不明、待校准；未评级则是明确的规范化选择。
 */
export function assessSkill(skill, material) {
  const normalized = normalizeSkillLevel(skill?.level, { legacy: true })
  const needsCalibration = normalized === null
  const level = normalized
  const evidenceRequired = Boolean(level && STRONG_VALUES.has(level))
  const active = activeEvidence(material || {})
  const linked = Array.isArray(skill?.evidenceIds) ? skill.evidenceIds : []
  let evidenceCount = 0
  const counted = new Set()
  for (const id of linked) {
    if (!counted.has(id) && active.has(id)) { counted.add(id); evidenceCount += 1 }
  }
  const evidenceGap = evidenceRequired && evidenceCount === 0
  const hasOpenConflict = Boolean(skill?.id) && (material?.conflicts || []).some(conflict =>
    conflict.status !== 'resolved' && conflict.type === 'skill-level' && conflict.targetId === skill.id)
  const resumeLevel = Boolean(level) && level !== UNRATED_LEVEL && !skill?.archivedAt && !hasOpenConflict && !evidenceGap
    ? level
    : null
  return { level, resumeLevel, evidenceRequired, evidenceGap, evidenceCount, needsCalibration, hasOpenConflict }
}

/** 供库工具等只读出口使用的投影；这些派生字段绝不写回资料文件。 */
export function presentSkill(skill, material) {
  const view = assessSkill(skill, material)
  return {
    ...skill,
    ...(view.level === null ? {} : { level: view.level }),
    resumeLevel: view.resumeLevel,
    evidenceGap: view.evidenceGap,
    needsCalibration: view.needsCalibration,
  }
}

export function presentMaterial(material) {
  return {
    ...material,
    skills: (material?.skills || []).map(skill => presentSkill(skill, material)),
  }
}

/** 工作台状态用独立映射，避免把只读派生字段混进高级 JSON 的原始资料。 */
export function skillViews(material) {
  const views = {}
  for (const skill of material?.skills || []) if (skill?.id) views[skill.id] = assessSkill(skill, material)
  return views
}

/** 任务完成时记录本次选中技能的允许展示标签，不改写原资料或历史任务。 */
export function skillPresentation(skillIds, material) {
  const byId = new Map((material?.skills || []).map(skill => [skill.id, skill]))
  return (skillIds || []).map(id => {
    const skill = byId.get(id)
    const view = assessSkill(skill, material)
    return { id, name: skill?.name || '', selfLevel: view.level, resumeLevel: view.resumeLevel }
  })
}
