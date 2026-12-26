/** 可读的记录目录名与导出显示名；不把任何人的姓名、电话写进代码。 */
export function sanitizeNamePart(value, label = '名称', max = 60) {
  const cleaned = String(value ?? '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '')
  if (!cleaned) throw new Error(`${label}不能为空。`)
  return Array.from(cleaned).slice(0, max).join('')
}

function localDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '未载日期'
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

/**
 * 目录名：日期_公司_岗位_短任务 ID。不含手机号；短 ID 保证同一岗位再次投递也不覆盖。
 */
export function makeRecordFolderName({ createdAt, id, company, role }, used = new Set()) {
  const shortId = String(id || '').split('-').pop().slice(0, 8) || 'job'
  const base = [localDate(createdAt), sanitizeNamePart(company, '公司名', 24), sanitizeNamePart(role, '目标岗位', 30), shortId]
    .join('_').replace(/[. ]+$/g, '')
  let name = base
  let n = 2
  while (used.has(name.toLowerCase())) { name = `${base}_${n}`; n += 1 }
  used.add(name.toLowerCase())
  return name
}

export function basicValue(profile, key) {
  const raw = profile && profile.basics ? profile.basics[key] : ''
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.value : raw
  return typeof value === 'string' ? value.trim() : String(value ?? '').trim()
}

/**
 * 导出/面板上显示的逻辑文件名。来自当前用户已确认字段，不再写死任何人的姓名或号码。
 * v3 的磁盘文件仍固定叫 resume.pdf，避免号码出现在目录名里。
 */
export function buildOutputName(profile, role, company) {
  const name = basicValue(profile, 'name')
  if (!name) throw new Error('请先在个人信息中填写姓名，再生成简历。')
  const phone = basicValue(profile, 'phone')
  const parts = [name, sanitizeNamePart(role, '目标岗位', 50)]
  if (phone) parts.push(phone.replace(/[^0-9+\-]/g, ''))
  parts.push(sanitizeNamePart(company, '公司名', 50))
  return `${parts.filter(Boolean).join('_')}.pdf`
}
