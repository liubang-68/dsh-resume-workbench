/**
 * 运行环境能力：只读探测、明确的缺失原因、不静默安装或修改系统。
 *
 * 资料维护从不依赖本模块。模型、Edge、PDF 校验器分别报告自己的状态，
 * 由 Host 决定生成内容与导出 PDF 是否可以继续。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync as nodeSpawnSync } from 'node:child_process'
import { isFile, nowIso, writeJsonAtomic } from './layout.js'

export const CAPABILITY_CONFIG_KIND = 'dsh-resume-workbench-compat'
export const CAPABILITY_CONFIG_VERSION = 1
export const PYTHON_PROBE_TIMEOUT_MS = 10000
export const EDGE_PROBE_TIMEOUT_MS = 5000

export function capabilityConfigFile({ env = process.env } = {}) {
  if (typeof env.RESUME_WORKBENCH_TEST_HOME === 'string' && env.RESUME_WORKBENCH_TEST_HOME.trim()) {
    return path.join(path.resolve(env.RESUME_WORKBENCH_TEST_HOME), 'resume-workbench', 'capabilities.json')
  }
  const dshHome = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim()
    ? path.resolve(env.DSH_HOME) : path.join(env.USERPROFILE || os.homedir(), '.dsh')
  return path.join(dshHome, 'resume-workbench', 'capabilities.json')
}

function normalizeConfiguredPath(value) {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string' || !value.trim()) throw new Error('自定义工具路径必须是非空字符串或留空。')
  const raw = value.trim()
  if (raw.includes('\0')) throw new Error('自定义工具路径包含无效字符。')
  if (!path.isAbsolute(raw)) throw new Error('自定义工具路径必须是绝对路径，例如 C:\\Program Files\\Python311\\python.exe。')
  return path.resolve(raw)
}

/**
 * 兼容性设置只是可选的本机提示。文件损坏时继续自动检测，不让整个工作台失效；
 * 只有用户显式保存新设置时才覆盖它。
 */
export function readCapabilityConfig(file) {
  const empty = { edgePath: '', pythonPath: '' }
  if (!fs.existsSync(file)) return { values: empty, warning: '' }
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!value || value.schemaVersion !== CAPABILITY_CONFIG_VERSION || value.kind !== CAPABILITY_CONFIG_KIND) throw new Error('版本或类型不匹配')
    return { values: { edgePath: normalizeConfiguredPath(value.edgePath), pythonPath: normalizeConfiguredPath(value.pythonPath) }, warning: '' }
  } catch (error) {
    return { values: empty, warning: `兼容性设置文件格式不正确，已忽略并按自动检测继续：${error.message}` }
  }
}

export function writeCapabilityConfig(file, values) {
  const next = {
    schemaVersion: CAPABILITY_CONFIG_VERSION, kind: CAPABILITY_CONFIG_KIND,
    edgePath: normalizeConfiguredPath(values?.edgePath), pythonPath: normalizeConfiguredPath(values?.pythonPath), updatedAt: nowIso(),
  }
  writeJsonAtomic(file, next)
  return { edgePath: next.edgePath, pythonPath: next.pythonPath }
}

export function parseRegDefaultPath(output) {
  const matches = [...String(output || '').matchAll(/^\s*(?:\(Default\)|Default)?\s*(?:REG_(?:EXPAND_)?SZ)\s+(.+?)\s*$/gim)]
  if (!matches.length) return ''
  const value = matches[matches.length - 1][1].trim().replace(/^"(.*)"$/, '$1')
  return value && path.isAbsolute(value) ? path.normalize(value) : ''
}

function expandEnvPath(value, env) {
  return String(value || '').replace(/%([^%]+)%/g, (whole, name) => env[name] || env[name.toUpperCase()] || whole)
}

function registryEdgePaths(env, spawn) {
  if (process.platform !== 'win32') return []
  const keys = [
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe',
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe',
    'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe',
  ]
  const found = []
  for (const key of keys) {
    try {
      const result = spawn('reg.exe', ['query', key, '/ve'], { encoding: 'latin1', timeout: EDGE_PROBE_TIMEOUT_MS, windowsHide: true, env })
      if (result && !result.error && result.status === 0) {
        const target = parseRegDefaultPath(Buffer.from(String(result.stdout || ''), 'latin1').toString('utf8'))
        // 仅接受仍在标准程序目录下的注册表结果，不把任意默认浏览器命令当作 Edge。
        if (target && /\\microsoft\\edge\\application\\msedge\.exe$/i.test(target)) found.push(expandEnvPath(target, env))
      }
    } catch { /* 注册表只读查询失败时继续其他位置 */ }
  }
  return found
}

export function detectEdge({ values = {}, env = process.env, exists = isFile, spawn = nodeSpawnSync } = {}) {
  const configured = values.edgePath || ''
  if (configured) {
    if (!exists(configured)) return { status: 'missing', reason: 'custom-edge-missing', configured: true, detail: '自定义路径下没有找到 Microsoft Edge，可清除自定义路径后重新自动检测。' }
    return { status: 'ready', executable: configured, configured: true, label: 'Microsoft Edge（自定义路径）' }
  }
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]
  const candidates = []
  for (const root of roots) if (root) candidates.push(path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
  candidates.push('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe')
  candidates.push(...registryEdgePaths(env, spawn))
  const seen = new Set()
  for (const candidate of candidates) {
    const key = path.resolve(candidate).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    if (exists(candidate)) return { status: 'ready', executable: path.resolve(candidate), configured: false, label: 'Microsoft Edge' }
  }
  return { status: 'missing', reason: 'edge-not-found', configured: false, detail: '没有在标准安装位置找到 Microsoft Edge，可安装或修复 Edge，或在高级设置中指定 msedge.exe。' }
}

export const PYTHON_PROBE_CODE = [
  'import sys',
  'try:',
  '    import pymupdf',
  '    print("RW_PY_OK|" + sys.version.split()[0] + "|" + str(getattr(pymupdf, "__version__", "")))',
  'except ModuleNotFoundError as exc:',
  '    print("RW_PY_MISSING|" + str(exc.name), file=sys.stderr)',
  '    sys.exit(23)',
].join('\n')

function pythonCandidates(values, platform) {
  if (values.pythonPath) return [{ executable: values.pythonPath, prefixArgs: [], label: path.basename(values.pythonPath), configured: true }]
  const list = []
  if (platform === 'win32') list.push({ executable: 'py', prefixArgs: ['-3'], label: 'py -3', configured: false })
  list.push({ executable: 'python', prefixArgs: [], label: 'python', configured: false })
  list.push({ executable: 'python3', prefixArgs: [], label: 'python3', configured: false })
  return list
}

function probePython(candidate, { spawn, timeout, env }) {
  let result
  try {
    result = spawn(candidate.executable, [...candidate.prefixArgs, '-c', PYTHON_PROBE_CODE], {
      encoding: 'utf8', timeout, windowsHide: true, env, maxBuffer: 1024 * 1024,
    })
  } catch (error) {
    return { ...candidate, status: 'missing', reason: 'interpreter-failed', detail: error.message }
  }
  if (!result) return { ...candidate, status: 'missing', reason: 'interpreter-failed', detail: '解释器没有返回结果。' }
  if (result.error) {
    const code = result.error.code
    const reason = code === 'ETIMEDOUT' || code === 'ENOENT' ? (code === 'ETIMEDOUT' ? 'timeout' : 'not-found') : 'interpreter-failed'
    return { ...candidate, status: 'missing', reason, detail: result.error.message }
  }
  const stderr = String(result.stderr || '')
  if (result.status === 23 || /No module named ['"]?pymupdf/i.test(stderr)) return { ...candidate, status: 'missing', reason: 'pymupdf-missing', detail: '这个 Python 可以运行，但没有安装 PyMuPDF。' }
  if (result.status !== 0) return { ...candidate, status: 'missing', reason: result.status === null ? 'timeout' : 'interpreter-failed', detail: (stderr || String(result.stdout || '') || '解释器退出异常。').trim().split(/\r?\n/).slice(-1)[0].slice(0, 240) }
  const ok = String(result.stdout || '').split(/\r?\n/).find(line => line.startsWith('RW_PY_OK|'))
  if (!ok) return { ...candidate, status: 'missing', reason: 'interpreter-failed', detail: '解释器输出不符合预期，可能不是 Python。' }
  const [, pythonVersion = '', pymupdfVersion = ''] = ok.split('|')
  return { ...candidate, status: 'ready', pythonVersion, pymupdfVersion: pymupdfVersion || '未知版本' }
}

export function detectValidator({ values = {}, platform = process.platform, spawn = nodeSpawnSync, timeout = PYTHON_PROBE_TIMEOUT_MS, env = process.env } = {}) {
  if (values.pythonPath && platform !== 'win32') return { status: 'missing', reason: 'unsupported-platform', configured: true, attempts: [], detail: '当前插件只支持 Windows 桌面。' }
  const candidates = pythonCandidates(values, platform)
  const attempts = candidates.map(candidate => probePython(candidate, { spawn, timeout, env }))
  const ready = attempts.find(item => item.status === 'ready')
  if (ready) {
    return {
      status: 'ready', engine: 'python', configured: ready.configured, executable: ready.executable, prefixArgs: ready.prefixArgs || [],
      pythonVersion: ready.pythonVersion, pymupdfVersion: ready.pymupdfVersion, label: ready.label, attempts: attempts.map(publicAttempt),
    }
  }
  const custom = Boolean(values.pythonPath)
  let reason = 'python-not-found'
  if (custom) reason = attempts[0].reason === 'not-found' ? 'custom-python-missing' : attempts[0].reason
  else if (attempts.some(item => item.reason === 'pymupdf-missing')) reason = 'pymupdf-missing'
  else if (attempts.some(item => item.reason === 'timeout')) reason = 'timeout'
  else if (attempts.some(item => item.reason === 'interpreter-failed')) reason = 'interpreter-failed'
  return { status: 'missing', engine: 'python', configured: custom, reason, attempts: attempts.map(publicAttempt), detail: missingValidatorDetail(reason) }
}

function publicAttempt(item) {
  return { label: item.label, status: item.status, reason: item.reason || 'ready', detail: item.detail || '' }
}

function missingValidatorDetail(reason) {
  if (reason === 'python-not-found' || reason === 'custom-python-missing') return '没有找到可运行的 Python 3。'
  if (reason === 'pymupdf-missing') return 'Python 3 可以使用，但还没有安装 PyMuPDF。'
  if (reason === 'timeout') return '检测解释器超时，请检查 Python 环境是否正常启动。'
  return 'Python 环境未能成功加载 PyMuPDF，需要修复解释器或依赖。'
}

export function validatorInstallHint(validator) {
  if (!validator || validator.status === 'ready') return ''
  if (validator.reason === 'pymupdf-missing') {
    const attempt = (validator.attempts || []).find(item => item.reason === 'pymupdf-missing')
    const prefix = attempt && attempt.label === 'py -3' ? 'py -3' : 'python'
    return `${prefix} -m pip install pymupdf`
  }
  return ''
}

export function detectLocalCapabilities({ values = {}, env = process.env, platform = process.platform, spawn = nodeSpawnSync, exists = isFile, timeout = PYTHON_PROBE_TIMEOUT_MS } = {}) {
  return { edge: detectEdge({ values, env, exists, spawn }), validator: detectValidator({ values, platform, spawn, timeout, env }) }
}

/** 只把结构性配置状态报告给用户，不发起收费模型调用，也不宣称上游一定可用。 */
export function summarizeModelCatalog(catalog) {
  if (!catalog || typeof catalog !== 'object') return { status: 'unknown', reason: 'catalog-invalid', configuredCount: 0 }
  const groups = Array.isArray(catalog.groups) ? catalog.groups : []
  const configuredCount = groups.reduce((sum, group) => sum + (Array.isArray(group?.models) ? group.models.length : 0), 0)
  const routable = Array.isArray(catalog.routableProviders) ? catalog.routableProviders.length : 0
  if (!configuredCount && !routable) return { status: 'missing', reason: 'no-routable-models', configuredCount: 0, failureCount: Array.isArray(catalog.failures) ? catalog.failures.length : 0 }
  const selection = catalog.default && typeof catalog.default === 'object'
    ? { provider: String(catalog.default.provider || ''), model: String(catalog.default.model || '') } : null
  return { status: 'configured', reason: 'models-routable', configuredCount, default: selection && selection.provider && selection.model ? selection : null }
}

export function chooseCapabilityMode(capabilities) {
  const canGenerateContent = Boolean(capabilities && capabilities.model.status !== 'missing')
  const canDeliverPdf = Boolean(capabilities && capabilities.edge.status === 'ready' && capabilities.validator.status === 'ready')
  return { canGenerateContent, canDeliverPdf, mode: !canGenerateContent ? 'edit-only' : canDeliverPdf ? 'ready' : 'draft' }
}
