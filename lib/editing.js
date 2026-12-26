/**
 * 结构化编辑的领域逻辑。
 *
 * 这里只处理“用户明确填写的资料”，不生成简历、不猜熟练度、不编造事实。
 * index.js 负责读写文件、备份与版本号；本模块负责把表单输入规范成现有 v2 资料结构。
 */
import { randomBytes } from 'node:crypto'
import { normalizeSkillLevel, PROFICIENCY_VALUES, UNRATED_LEVEL } from './proficiency.js'

export const PROFILE_SECTIONS = ['education', 'credentials', 'honors']
export const MATERIAL_ENTITIES = ['skills', 'abilities', 'projects', 'experiences']
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const PHOTO_EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }

function fail(message) { throw new Error(message) }
function isObject(value) { return Boolean(value) && typeof value === 'object' && !Array.isArray(value) }
function isProvided(value) { return value !== undefined && value !== null }

export function cleanText(value, label, max = 200, { required = false } = {}) {
  if (!isProvided(value)) value = ''
  if (typeof value !== 'string') fail(`${label}必须是文字。`)
  const text = value.trim()
  if (required && !text) fail(`请填写${label}。`)
  if (text.length > max) fail(`${label}不能超过 ${max} 个字。`)
  return text
}

export function stringList(value, label, { maxItems = 30, maxLength = 40 } = {}) {
  if (!isProvided(value)) return []
  if (!Array.isArray(value)) fail(`${label}格式不正确，请刷新后重试。`)
  const result = []
  for (const item of value) {
    if (typeof item !== 'string') fail(`${label}只能填写文字。`)
    const text = item.trim()
    if (!text) continue
    if (text.length > maxLength) fail(`${label}中的“${text.slice(0, 12)}…”不能超过 ${maxLength} 个字。`)
    if (!result.includes(text)) result.push(text)
    if (result.length > maxItems) fail(`${label}最多填写 ${maxItems} 项。`)
  }
  return result
}

export function normalizeName(value) { return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ') }

function makeId(prefix, used) {
  let id
  do {
    id = `${prefix}-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`
  } while (used.has(id))
  used.add(id)
  return id
}

function allIds(material) {
  const ids = new Set()
  for (const key of ['skills', 'abilities', 'projects', 'experiences']) {
    for (const item of material[key] || []) {
      if (item?.id) ids.add(item.id)
      if (key === 'projects' || key === 'experiences') {
        for (const fact of item.facts || []) if (fact?.id) ids.add(fact.id)
        for (const view of item.perspectives || []) if (view?.id) ids.add(view.id)
      }
    }
  }
  return ids
}

export function isManualOnlyFact(fact) {
  const sources = Array.isArray(fact?.sources) ? fact.sources : []
  return sources.length > 0 && sources.every(source => source === 'manual')
}

function withManualSource(sources) {
  const list = Array.isArray(sources) && sources.length ? [...sources] : ['manual']
  if (!list.includes('manual')) list.push('manual')
  return list
}

/** project/experience 的候选证据必须是未停用父项下的已确认事实。 */
export function activeFactMap(material) {
  const map = new Map()
  for (const entity of ['projects', 'experiences']) {
    for (const owner of material[entity] || []) {
      if (owner.archivedAt) continue
      for (const fact of owner.facts || []) {
        if (fact.status === 'confirmed' && !fact.archivedAt) map.set(fact.id, { fact, owner, entity })
      }
    }
  }
  return map
}

function checkEvidence(material, ids, { required = false, label = '关联证据' } = {}) {
  const list = stringList(ids, label, { maxItems: 80, maxLength: 120 })
  if (required && !list.length) fail('能力至少需要关联一条已确认的事实作为证据。')
  const active = activeFactMap(material)
  for (const id of list) {
    if (!active.has(id)) fail('有条证据事实不存在、尚未确认或已停用，不能作为证据。请重新选择已确认的事实。')
  }
  return list
}

function normalizeLinks(value, current = []) {
  if (value === undefined) return Array.isArray(current) ? current : []
  if (!Array.isArray(value)) fail('链接格式不正确，请刷新后重试。')
  const links = []
  for (const raw of value) {
    if (!isObject(raw)) fail('链接格式不正确。')
    const url = cleanText(raw.url, '链接地址', 500)
    const label = cleanText(raw.label, '链接名称', 60)
    if (!url && !label) continue
    if (!url) fail('填写了链接名称时，也需要填写链接地址。')
    if (!/^https?:\/\//i.test(url)) fail('链接地址需要以 http:// 或 https:// 开头。')
    links.push({ label: label || url.replace(/^https?:\/\//i, '').slice(0, 60), url, text: cleanText(raw.text, '链接显示文字', 120) || url.replace(/^https?:\/\//i, '').slice(0, 120) })
    if (links.length > 8) fail('最多填写 8 个链接。')
  }
  return links
}

// ---------------------------------------------------------------------------
// 个人信息
// ---------------------------------------------------------------------------

const BASIC_TEXT = { name: ['姓名', 50], phone: ['电话', 30], email: ['邮箱', 120], birth: ['出生年月', 20], gender: ['性别', 20], hometown: ['籍贯', 40] }
const BASIC_PLAIN = { maritalStatus: ['婚姻状况', 20], politicalStatus: ['政治面貌', 30] }

export function applyBasics(profile, input, now) {
  if (!isObject(input)) fail('基本资料格式不正确。')
  const basics = { ...(profile.basics || {}) }
  for (const [key, [label, max]] of Object.entries(BASIC_TEXT)) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) continue
    const raw = input[key]
    const previous = isObject(basics[key]) ? basics[key] : { value: '', show: true, sources: ['manual'] }
    let value, show
    if (isObject(raw)) {
      value = cleanText(raw.value, label, max)
      show = raw.show === undefined ? previous.show !== false : raw.show
    } else {
      value = cleanText(raw, label, max)
      show = previous.show !== false
    }
    if (typeof show !== 'boolean') fail(`${label}的展示开关格式不正确。`)
    basics[key] = { ...previous, value, show, sources: withManualSource(previous.sources) }
  }
  for (const [key, [label, max]] of Object.entries(BASIC_PLAIN)) {
    if (Object.prototype.hasOwnProperty.call(input, key)) basics[key] = cleanText(input[key], label, max)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'showPhoto')) {
    if (typeof input.showPhoto !== 'boolean') fail('证件照展示开关格式不正确。')
    basics.showPhoto = input.showPhoto
  }
  profile.basics = basics
  profile.updatedAt = now
  return profile
}

const PROFILE_FIELDS = {
  education: {
    school: ['学校', 80, true], college: ['学院', 80], major: ['专业', 60, true], degree: ['学历', 20], mode: ['学习形式', 20], location: ['所在地', 50], start: ['开始时间', 20], end: ['结束时间', 20], rank: ['排名或成绩', 100], courseNote: ['课程说明', 300],
  },
  credentials: { name: ['证书名称', 80, true], type: ['证书类型', 20, true], level: ['级别', 30], date: ['取得时间', 30] },
  honors: { name: ['荣誉名称', 100, true], level: ['级别', 30], duration: ['获得情况', 30], note: ['备注', 500] },
}
const CREDENTIAL_TYPES = new Set(['language', 'certificate', 'license', 'other'])

export function saveProfileEntry(profile, section, input, now) {
  if (!PROFILE_SECTIONS.includes(section)) fail('未知的个人信息分类。')
  if (!isObject(input)) fail('资料格式不正确。')
  profile[section] = Array.isArray(profile[section]) ? profile[section] : []
  const list = profile[section]
  const existing = input.id ? list.find(item => item.id === input.id) : null
  if (input.id && !existing) fail('找不到要修改的条目，可能已在别处删除，请刷新后重试。')
  if (existing && (existing.status === 'archived' || existing.archivedAt)) fail('这条资料已停用，请先从“已停用”中恢复，再修改。')
  const item = existing ? { ...existing } : { id: makeId({ education: 'edu-manual', credentials: 'cred-manual', honors: 'honor-manual' }[section], allIdsFromProfile(profile)), sources: ['manual'], status: 'confirmed' }
  for (const [key, [label, max, required]] of Object.entries(PROFILE_FIELDS[section])) {
    const supplied = Object.prototype.hasOwnProperty.call(input, key) || !existing
    if (!supplied) continue
    item[key] = cleanText(input[key] ?? existing?.[key] ?? '', label, max, { required: Boolean(required) })
  }
  if (section === 'education') item.courses = stringList(input.courses !== undefined ? input.courses : existing?.courses, '主修课程', { maxItems: 40, maxLength: 50 })
  if (section === 'credentials' && !CREDENTIAL_TYPES.has(item.type)) fail('请选择正确的证书类型。')
  item.sources = withManualSource(existing?.sources)
  item.status = 'confirmed'
  delete item.archivedAt
  delete item.archivedFromStatus
  item.updatedAt = now
  if (existing) {
    const index = list.findIndex(entry => entry.id === existing.id)
    list[index] = item
  } else {
    list.push(item)
  }
  profile.updatedAt = now
  return { profile, item, created: !existing }
}

function allIdsFromProfile(profile) {
  const ids = new Set()
  for (const section of PROFILE_SECTIONS) for (const item of profile[section] || []) if (item?.id) ids.add(item.id)
  return ids
}

export function setProfileEntryArchived(profile, section, id, archived, now) {
  if (!PROFILE_SECTIONS.includes(section)) fail('未知的个人信息分类。')
  const list = Array.isArray(profile[section]) ? profile[section] : []
  const item = list.find(entry => entry.id === id)
  if (!item) fail('找不到要操作的条目，请刷新后重试。')
  if (archived) {
    if (item.status === 'archived') return { profile, item, changed: false }
    item.archivedFromStatus = item.status || 'confirmed'
    item.status = 'archived'; item.archivedAt = now; item.updatedAt = now
  } else {
    if (item.status !== 'archived' && !item.archivedAt) return { profile, item, changed: false }
    item.status = item.archivedFromStatus || 'confirmed'
    delete item.archivedAt; delete item.archivedFromStatus; item.updatedAt = now
  }
  profile.updatedAt = now
  return { profile, item, changed: true }
}

export function decodePhotoDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') fail('没有收到图片数据。')
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(dataUrl)
  if (!match) fail('证件照只支持 JPG、PNG 或 WebP 图片。')
  const mime = match[1].toLowerCase()
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
  if (!buffer.length) fail('图片内容为空，请重新选择证件照。')
  if (buffer.length > PHOTO_MAX_BYTES) fail(`证件照不能超过 ${Math.round(PHOTO_MAX_BYTES / 1024 / 1024)} MB，请换一张或先压缩。`)
  const validMagic = mime === 'image/jpeg'
    ? buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    : mime === 'image/png'
      ? buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!validMagic) fail('图片内容和扩展格式不一致，无法保存。请选择真实的 JPG、PNG 或 WebP 图片。')
  return { buffer, mime, ext: PHOTO_EXTENSIONS[mime] }
}

// ---------------------------------------------------------------------------
// 技能、能力
// ---------------------------------------------------------------------------

function findActiveEntity(material, entity, id) {
  const list = material[entity] || []
  const item = list.find(entry => entry.id === id)
  if (!item) fail('找不到要修改的条目，可能已被停用或删除，请刷新后重试。')
  if (item.archivedAt) fail('这条资料已停用，请先从“已停用”中恢复，再修改。')
  return item
}

export function saveSkill(material, input, now) {
  if (!isObject(input)) fail('技能资料格式不正确。')
  material.skills = Array.isArray(material.skills) ? material.skills : []
  const existing = input.id ? findActiveEntity(material, 'skills', input.id) : null
  const name = cleanText(input.name ?? existing?.name, '技能名称', 60, { required: true })
  const category = cleanText(input.category ?? existing?.category, '技能分类', 30, { required: true })
  const rawLevel = input.level ?? existing?.level ?? UNRATED_LEVEL
  const level = normalizeSkillLevel(rawLevel)
  if (level === null) fail(`熟练度只能选择${PROFICIENCY_VALUES.join('、')}或${UNRATED_LEVEL}；请重新选择。`)
  const aliases = input.aliases !== undefined ? stringList(input.aliases, '别名', { maxItems: 20, maxLength: 40 }) : (existing?.aliases || [])
  const evidenceIds = input.evidenceIds !== undefined
    ? checkEvidence(material, input.evidenceIds, { label: '技能关联事实' })
    : checkEvidence(material, existing?.evidenceIds || [], { label: '技能关联事实' })
  const duplicate = material.skills.find(other => other !== existing && !other.archivedAt && normalizeName(other.name) === normalizeName(name))
  if (duplicate) fail(`已有一项同名技能“${duplicate.name}”，请直接编辑已有技能，不要重复添加。`)
  const used = allIds(material)
  const item = {
    ...(existing || {}), id: existing?.id || makeId('skill-manual', used), name, category, level, aliases, evidenceIds,
    status: 'confirmed', sources: withManualSource(existing?.sources), updatedAt: now,
  }
  if (!existing) item.createdAt = now
  delete item.archivedAt; delete item.archivedReason
  if (existing) material.skills[material.skills.indexOf(existing)] = item
  else material.skills.push(item)
  material.updatedAt = now
  return { material, item, created: !existing }
}

export function saveAbility(material, input, now) {
  if (!isObject(input)) fail('能力资料格式不正确。')
  material.abilities = Array.isArray(material.abilities) ? material.abilities : []
  const existing = input.id ? findActiveEntity(material, 'abilities', input.id) : null
  const name = cleanText(input.name ?? existing?.name, '能力名称', 80, { required: true })
  const category = cleanText(input.category ?? existing?.category, '能力分类', 40, { required: true })
  const summary = cleanText(input.summary ?? existing?.summary, '能力说明', 1000, { required: true })
  const tags = input.tags !== undefined ? stringList(input.tags, '能力标签', { maxItems: 20, maxLength: 30 }) : (existing?.tags || [])
  const evidenceIds = input.evidenceIds !== undefined ? checkEvidence(material, input.evidenceIds, { required: true, label: '证据' }) : checkEvidence(material, existing?.evidenceIds || [], { required: true, label: '证据' })
  const duplicate = material.abilities.find(other => other !== existing && !other.archivedAt && normalizeName(other.name) === normalizeName(name))
  if (duplicate) fail(`已有一项同名能力“${duplicate.name}”，请直接编辑已有能力。`)
  const used = allIds(material)
  const item = {
    ...(existing || {}), id: existing?.id || makeId('ability-manual', used), name, category, summary, tags, evidenceIds,
    status: 'confirmed', sources: withManualSource(existing?.sources), updatedAt: now,
  }
  if (!existing) item.createdAt = now
  delete item.archivedAt; delete item.archivedReason
  if (existing) material.abilities[material.abilities.indexOf(existing)] = item
  else material.abilities.push(item)
  material.updatedAt = now
  return { material, item, created: !existing }
}

// ---------------------------------------------------------------------------
// 项目与工作经历：元数据、事实、角色视角
// ---------------------------------------------------------------------------

function isArchivedFact(fact) { return fact.status === 'archived' || Boolean(fact.archivedAt) }

/** 结构化表单保存一个项目/经历：事实可带着临时键提交，Host 生成正式 ID 后自动替换视角引用。 */
export function saveActivity(material, entity, input, now) {
  if (entity !== 'projects' && entity !== 'experiences') fail('这里只能保存项目或工作经历。')
  if (!isObject(input)) fail('项目资料格式不正确。')
  material[entity] = Array.isArray(material[entity]) ? material[entity] : []
  const list = material[entity]
  const existing = input.id ? list.find(entry => entry.id === input.id) : null
  if (input.id && !existing) fail('找不到要修改的项目或经历，请刷新后重试。')
  if (existing && existing.archivedAt) fail('这条资料已停用，请先从“已停用”中恢复，再修改。')
  const used = allIds(material)
  const isExp = entity === 'experiences'
  const readMeta = (key, label, max, required = false, fallback = '') => cleanText(input[key] !== undefined ? input[key] : (existing ? existing[key] : fallback), label, max, { required })
  const title = readMeta('title', isExp ? '经历名称' : '项目名称', 100, true)
  const period = readMeta('period', '时间', 50)
  const organization = readMeta('organization', isExp ? '单位或组织' : '所属组织', 100)
  const location = readMeta('location', '地点', 60)
  let roleDefault = readMeta('roleDefault', '你的角色', 60, true)
  const aliases = input.aliases !== undefined ? stringList(input.aliases, '别名', { maxItems: 20, maxLength: 60 }) : (existing?.aliases || [])
  const stack = input.stack !== undefined ? stringList(input.stack, '技术栈', { maxItems: 30, maxLength: 40 }) : (existing?.stack || [])
  const links = normalizeLinks(input.links, existing?.links || [])
  const tags = isExp ? (input.tags !== undefined ? stringList(input.tags, '经历标签', { maxItems: 20, maxLength: 30 }) : (existing?.tags || [])) : []

  const finalFacts = existing ? JSON.parse(JSON.stringify(existing.facts || [])) : []
  const refMap = new Map()
  if (input.facts !== undefined) {
    if (!Array.isArray(input.facts)) fail('事实清单格式不正确。')
    const byId = new Map(finalFacts.map(fact => [fact.id, fact]))
    const seenExisting = new Set()
    for (const raw of input.facts) {
      if (!isObject(raw)) fail('事实内容格式不正确。')
      const rawId = typeof raw.id === 'string' ? raw.id.trim() : ''
      const tempId = rawId.startsWith('tmp:') ? rawId : ''
      const current = rawId && !tempId ? byId.get(rawId) : null
      if (rawId && !tempId && !current) fail(`找不到事实“${rawId}”，请刷新后重试。`)
      if (current) {
        if (seenExisting.has(current.id)) fail('同一条事实不能重复提交。')
        seenExisting.add(current.id)
        const key = typeof raw.key === 'string' && raw.key ? raw.key : current.id
        if (refMap.has(key) && refMap.get(key) !== current.id) fail('事实引用标识重复。')
        refMap.set(key, current.id); refMap.set(current.id, current.id)
        if (isManualOnlyFact(current)) {
          if (isArchivedFact(current)) {
            if (raw.status !== 'archived') fail('这条事实已停用，请先恢复后再修改。')
            continue
          }
          if (raw.status === 'archived') {
            current.status = 'archived'; current.archivedAt = now; current.updatedAt = now
            continue
          }
          current.text = cleanText(raw.text !== undefined ? raw.text : current.text, '事实内容', 2000, { required: true })
          current.tags = raw.tags !== undefined ? stringList(raw.tags, '事实标签', { maxItems: 12, maxLength: 24 }) : (current.tags || [])
          current.status = 'confirmed'; delete current.archivedAt; current.updatedAt = now
        } else if (typeof raw.text === 'string' && raw.text.trim() !== current.text) {
          fail('这条事实来自原始材料，不能直接改写原文。请关闭编辑，用该事实旁的“添加更正事实”。')
        }
      } else {
        const key = typeof raw.key === 'string' && raw.key ? raw.key : tempId
        if (!key) fail('新增事实缺少临时标识，请关闭后重新打开编辑。')
        if (refMap.has(key)) fail('新增事实的临时标识重复，请关闭后重新打开编辑。')
        const id = makeId('fact-manual', used)
        const fact = {
          id, text: cleanText(raw.text, '事实内容', 2000, { required: true }),
          tags: raw.tags !== undefined ? stringList(raw.tags, '事实标签', { maxItems: 12, maxLength: 24 }) : [],
          status: 'confirmed', sources: ['manual'], createdAt: now, updatedAt: now,
        }
        finalFacts.push(fact); byId.set(id, fact); refMap.set(key, id); refMap.set(id, id); seenExisting.add(id)
      }
    }
    // 手动新增的事实如果从表单里删掉，只做可恢复停用；带出处的原始事实不会因未提交而消失。
    const omittedManual = finalFacts.filter(fact => !seenExisting.has(fact.id) && isManualOnlyFact(fact) && !isArchivedFact(fact))
    if (omittedManual.length) {
      const impact = evidenceImpact(material, omittedManual.map(fact => fact.id))
      if ((impact.skills.length || impact.abilities.length) && input.forceFactArchive !== true) {
        const names = [...impact.skills, ...impact.abilities].map(entry => entry.name).slice(0, 6).join('、')
        fail(`从事实清单移除这些内容，会影响 ${impact.skills.length + impact.abilities.length} 项技能或能力的证据关联（如：${names}）。请确认同时移除关联，或先在卡片上调整证据。`)
      }
      dropEvidence(material, omittedManual.map(fact => fact.id), now)
      for (const fact of omittedManual) { fact.status = 'archived'; fact.archivedAt = now; fact.updatedAt = now }
    }
  }
  for (const fact of finalFacts) {
    if (!refMap.has(fact.id)) refMap.set(fact.id, fact.id)
  }

  let finalViews = existing ? JSON.parse(JSON.stringify(existing.perspectives || [])) : []
  if (input.perspectives !== undefined) {
    if (!Array.isArray(input.perspectives)) fail('角色视角格式不正确。')
    const viewById = new Map(finalViews.map(view => [view.id, view]))
    const seenViews = new Set()
    for (const raw of input.perspectives) {
      if (!isObject(raw)) fail('角色视角格式不正确。')
      const rawId = typeof raw.id === 'string' ? raw.id.trim() : ''
      const tempId = rawId.startsWith('tmp:') ? rawId : ''
      const current = rawId && !tempId ? viewById.get(rawId) : null
      if (rawId && !tempId && !current) fail(`找不到角色视角“${rawId}”，请刷新后重试。`)
      if (current && seenViews.has(current.id)) fail('同一个角色视角不能重复提交。')
      let factIds
      if (raw.factIds !== undefined) {
        if (!Array.isArray(raw.factIds)) fail('角色视角引用的事实格式不正确。')
        factIds = []
        for (const key of raw.factIds) {
          if (typeof key !== 'string' || !key) continue
          const resolved = refMap.get(key) || (finalFacts.some(fact => fact.id === key) ? key : '')
          if (!resolved) fail('角色视角引用了一条不存在的事实，请重新勾选。')
          if (!factIds.includes(resolved)) factIds.push(resolved)
        }
      }
      if (current) {
        seenViews.add(current.id)
        current.label = cleanText(raw.label !== undefined ? raw.label : current.label, '视角名称', 60, { required: true })
        current.role = cleanText(raw.role !== undefined ? raw.role : current.role, '角色称谓', 60, { required: true })
        current.focus = raw.focus !== undefined ? stringList(raw.focus, '视角重点', { maxItems: 12, maxLength: 24 }) : (current.focus || [])
        current.forRoles = raw.forRoles !== undefined ? stringList(raw.forRoles, '适合岗位', { maxItems: 20, maxLength: 30 }) : (current.forRoles || [])
        if (factIds !== undefined) current.factIds = factIds
        current.sources = withManualSource(current.sources)
      } else {
        const role = cleanText(raw.role ?? raw.label ?? roleDefault ?? '项目成员', '角色称谓', 60, { required: true })
        const view = {
          id: makeId('view-manual', used), label: cleanText(raw.label ?? role, '视角名称', 60, { required: true }), role,
          focus: raw.focus !== undefined ? stringList(raw.focus, '视角重点', { maxItems: 12, maxLength: 24 }) : [],
          factIds: factIds || [], forRoles: raw.forRoles !== undefined ? stringList(raw.forRoles, '适合岗位', { maxItems: 20, maxLength: 30 }) : [],
          sources: ['manual'],
        }
        finalViews.push(view); viewById.set(view.id, view); seenViews.add(view.id)
      }
    }
  }
  if (!finalViews.length) {
    const role = roleDefault || '项目成员'
    finalViews = [{
      id: makeId('view-manual', used), label: role, role, focus: [], forRoles: [], sources: ['manual'],
      factIds: finalFacts.filter(fact => fact.status === 'confirmed' && !fact.archivedAt).map(fact => fact.id),
    }]
  }
  if (!roleDefault) roleDefault = finalViews[0].role || '项目成员'

  const item = {
    ...(existing || {}), id: existing?.id || makeId(isExp ? 'experience-manual' : 'project-manual', used),
    title, period, organization, location, roleDefault, aliases, links, stack, tags, status: 'confirmed',
    facts: finalFacts, perspectives: finalViews, updatedAt: now,
  }
  if (!existing) item.createdAt = now
  if (!isExp) delete item.tags
  if (isExp && !item.kind) item.kind = 'work'
  delete item.archivedAt; delete item.archivedReason
  if (existing) list[list.indexOf(existing)] = item
  else list.push(item)
  material.updatedAt = now
  return { material, item, created: !existing }
}

export function saveMaterialEntity(material, entity, input, now) {
  if (entity === 'skills') return saveSkill(material, input, now)
  if (entity === 'abilities') return saveAbility(material, input, now)
  if (entity === 'projects' || entity === 'experiences') return saveActivity(material, entity, input, now)
  fail('未知的素材类型。')
}

/** 供界面提前提示、Host 强制保护使用的证据引用影响。 */
export function evidenceImpact(material, factIds) {
  const removed = new Set(factIds)
  const skills = (material.skills || []).filter(skill => !skill.archivedAt && (skill.evidenceIds || []).some(id => removed.has(id)))
  const abilities = (material.abilities || []).filter(ability => !ability.archivedAt && (ability.evidenceIds || []).some(id => removed.has(id)))
  return { skills: skills.map(item => ({ id: item.id, name: item.name })), abilities: abilities.map(item => ({ id: item.id, name: item.name })) }
}

function dropEvidence(material, removedIds, now) {
  const removed = new Set(removedIds)
  let skills = 0, abilities = 0
  for (const skill of material.skills || []) {
    if (!Array.isArray(skill.evidenceIds) || !skill.evidenceIds.some(id => removed.has(id))) continue
    skill.evidenceIds = skill.evidenceIds.filter(id => !removed.has(id)); skill.updatedAt = now; skills += 1
  }
  for (const ability of material.abilities || []) {
    if (ability.archivedAt || !Array.isArray(ability.evidenceIds) || !ability.evidenceIds.some(id => removed.has(id))) continue
    ability.evidenceIds = ability.evidenceIds.filter(id => !removed.has(id)); ability.updatedAt = now
    if (!ability.evidenceIds.length) { ability.archivedAt = now; ability.archivedReason = '关联的证据事实已停用'; ability.status = 'pending'; abilities += 1 }
  }
  return { skillsAdjusted: skills, abilitiesArchived: abilities }
}

export function setEntityArchived(material, entity, id, archived, force, now) {
  if (!MATERIAL_ENTITIES.includes(entity)) fail('未知的素材类型。')
  const list = material[entity] || []
  const item = list.find(entry => entry.id === id)
  if (!item) fail('找不到要操作的条目，可能已在别处删除，请刷新后重试。')
  if (archived) {
    if (item.archivedAt) return { material, item, changed: false, adjusted: { skillsAdjusted: 0, abilitiesArchived: 0 } }
    let removedFacts = []
    if (entity === 'projects' || entity === 'experiences') removedFacts = (item.facts || []).filter(fact => fact.status === 'confirmed' && !fact.archivedAt).map(fact => fact.id)
    const impact = evidenceImpact(material, removedFacts)
    if ((impact.skills.length || impact.abilities.length) && !force) {
      const names = [...impact.skills, ...impact.abilities].map(entry => entry.name).slice(0, 6).join('、')
      fail(`有 ${impact.skills.length + impact.abilities.length} 项技能或能力正在引用该资料的事实（如：${names}）。请先调整证据关联，或确认同时移除这些关联后再停用。`)
    }
    const adjusted = removedFacts.length ? dropEvidence(material, removedFacts, now) : { skillsAdjusted: 0, abilitiesArchived: 0 }
    item.archivedAt = now; item.updatedAt = now
    material.updatedAt = now
    return { material, item, changed: true, adjusted }
  }
  if (!item.archivedAt) return { material, item, changed: false }
  delete item.archivedAt; delete item.archivedReason; item.updatedAt = now; material.updatedAt = now
  return { material, item, changed: true }
}

function findOwnedFact(material, entityId, factId, entity) {
  const owners = entity ? [entity] : ['projects', 'experiences']
  for (const key of owners) {
    const owner = (material[key] || []).find(entry => entry.id === entityId)
    if (!owner) continue
    if (owner.archivedAt) fail('所属项目或经历已停用，请先恢复它，再操作其中事实。')
    const index = (owner.facts || []).findIndex(entry => entry.id === factId)
    if (index >= 0) return { owner, fact: owner.facts[index], index, entity: key }
    fail('在这条项目或经历中找不到该事实，请刷新后重试。')
  }
  fail('找不到所属项目或经历，请刷新后重试。')
}

export function setFactArchived(material, entityId, factId, archived, force, now, entity) {
  const { owner, fact } = findOwnedFact(material, entityId, factId, entity)
  if (archived) {
    if (isArchivedFact(fact)) return { material, owner, fact, changed: false, adjusted: { skillsAdjusted: 0, abilitiesArchived: 0 } }
    if (fact.status !== 'confirmed') fail('这条事实尚未确认，不需要停用；请先在待确认卡片中处理。')
    const impact = evidenceImpact(material, [fact.id])
    if ((impact.skills.length || impact.abilities.length) && !force) {
      const names = [...impact.skills, ...impact.abilities].map(entry => entry.name).slice(0, 6).join('、')
      fail(`有 ${impact.skills.length + impact.abilities.length} 项技能或能力正在引用这条事实（如：${names}）。请先调整证据关联，或确认同时移除这些关联后再停用。`)
    }
    const adjusted = dropEvidence(material, [fact.id], now)
    fact.status = 'archived'; fact.archivedAt = now; fact.updatedAt = now; material.updatedAt = now
    return { material, owner, fact, changed: true, adjusted }
  }
  if (!fact.archivedAt) fail('这条事实不是通过工作台停用的，不能在这里恢复。')
  if (fact.supersededBy) fail('这条事实已经由更正后的新事实替代，无需恢复。')
  if (fact.status !== 'archived') fail('这条事实当前没有停用。')
  fact.status = 'confirmed'; delete fact.archivedAt; delete fact.archivedReason; fact.updatedAt = now; material.updatedAt = now
  return { material, owner, fact, changed: true }
}

/** 带出处的原始事实不改原文：新增一条本人更正的 manual 事实，替代旧事实并继承角色引用与证据关联。 */
export function addCorrection(material, entityId, factId, textValue, now) {
  const { owner, fact, index } = findOwnedFact(material, entityId, factId, null)
  if (isManualOnlyFact(fact)) fail('本人补充的事实可以直接编辑，不需要新增更正。')
  if (fact.status !== 'confirmed') fail('只有已确认的原始事实才可以用“添加更正事实”替代。')
  const text = cleanText(textValue, '更正后的事实内容', 2000, { required: true })
  if (text === fact.text) fail('更正后的内容和原文相同，不需要新增一条事实。')
  const id = makeId('fact-manual', allIds(material))
  const corrected = {
    id, text, tags: Array.isArray(fact.tags) ? [...fact.tags] : [], status: 'confirmed', sources: ['manual'], replaces: fact.id,
    createdAt: now, updatedAt: now,
  }
  owner.facts.splice(index + 1, 0, corrected)
  for (const view of owner.perspectives || []) {
    const at = Array.isArray(view.factIds) ? view.factIds.indexOf(fact.id) : -1
    if (at >= 0 && !view.factIds.includes(id)) view.factIds.splice(at + 1, 0, id)
  }
  fact.status = 'archived'; fact.archivedAt = now; fact.supersededBy = id; fact.updatedAt = now
  for (const key of ['skills', 'abilities']) {
    for (const item of material[key] || []) {
      if (!Array.isArray(item.evidenceIds) || !item.evidenceIds.includes(fact.id)) continue
      const replaced = item.evidenceIds.map(evidenceId => evidenceId === fact.id ? id : evidenceId)
      item.evidenceIds = [...new Set(replaced)]; item.updatedAt = now
    }
  }
  material.updatedAt = now
  return { material, owner, fact: corrected, newFactId: id }
}

export function restoreMaterialEntityRaw(material, entity, id, now) {
  return setEntityArchived(material, entity, id, false, false, now)
}
