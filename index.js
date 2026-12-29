/**
 * 简历工作台 v3 · Host half.
 *
 * 插件包只提供程序与模板；用户数据默认位于桌面「我的简历工作台」。
 * 唯一事实来源是 资料库/个人信息.json 与 资料库/职业素材库.json；
 * 每次投递的 JD、选材、HTML、PDF 都留在 投递记录 的同一个目录里。
 * 生成规则随插件版本发布（lib/rules.js），不从工作区 AGENTS.md 读取。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import {
  APP_NAME, DEFAULT_ROOT_NAME, LAYOUT_VERSION, canonicalPath, pathKey, isDirectory, isFile,
  resolveDesktopDir, createLayout, bootstrapV3, ensureRuntimeDirs,
  readState, updateState, nowIso, writeJsonAtomic,
} from './lib/layout.js'
import { RULESET_VERSION, LIBRARY_TOOL_DESCRIPTION, JOB_TOOL_DESCRIPTION, buildAgentPrompt } from './lib/rules.js'
import { sanitizeNamePart, makeRecordFolderName, buildOutputName, basicValue } from './lib/naming.js'
import { migrateLegacyFiles } from './lib/migrate.js'
import {
  capabilityConfigFile, chooseCapabilityMode, detectLocalCapabilities, readCapabilityConfig,
  summarizeModelCatalog, validatorInstallHint, writeCapabilityConfig,
} from './lib/capabilities.js'
import { PdfEnvironmentError, deliverPdf } from './lib/pdf-delivery.js'
import { detectBuiltinPdfValidator } from './lib/pdf-validator.js'
import {
  RootConflictError, createManagedRoot, ensureRootMarker, entryExists, inspectRoot, resolveInitialRoot,
  rootConfigFile, suggestedRootPath, writeRootLocation,
} from './lib/root-guard.js'
import {
  applyBasics, saveProfileEntry, setProfileEntryArchived, decodePhotoDataUrl, PHOTO_EXTENSIONS,
  saveMaterialEntity, setEntityArchived, setFactArchived, addCorrection,
  saveSkill, saveAbility, activeFactMap, PROFILE_SECTIONS,
} from './lib/editing.js'
import {
  assessSkill, normalizeSkillLevel, presentMaterial, presentSkill, publicProficiency, skillPresentation, skillViews,
  PROFICIENCY_POLICY_VERSION, PROFICIENCY_VALUES, UNRATED_LEVEL,
} from './lib/proficiency.js'

export const name = 'resume-workbench'
export const inject = ['commands', 'tools']

const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url))
const TEMPLATES_DIR = path.join(PLUGIN_DIR, 'templates')
const ENTITIES = ['skills', 'abilities', 'projects', 'experiences']
const ENTITY_LABEL = { skills: '技能', abilities: '能力', projects: '项目', experiences: '经历' }

let runtime = null

/** 自动化测试唯一替换执行器的接缝；生产环境始终使用真实探测与交付实现。 */
export const capabilityHooks = {
  detectLocal: options => detectLocalCapabilities(options),
  detectBuiltin: () => detectBuiltinPdfValidator(),
  summarizeModel: catalog => summarizeModelCatalog(catalog),
  deliverPdf: options => deliverPdf(options),
}

function attachCapabilitySettings(rt) {
  rt.capabilityConfigFile = capabilityConfigFile()
  const loaded = readCapabilityConfig(rt.capabilityConfigFile)
  rt.capabilitySettings = loaded.values
  rt.capabilityConfigWarning = loaded.warning
  rt.capabilities = null
  rt.capabilityRuntimeFailure = null
  return rt
}

async function probeModel(rt) {
  let controller
  try {
    controller = typeof rt.ctx?.get === 'function' ? rt.ctx.get('modelController') : rt.ctx?.modelController
  } catch { controller = undefined }
  if (!controller || typeof controller.catalog !== 'function') {
    return { status: 'unknown', reason: 'model-service-unavailable', configuredCount: 0, detail: '当前 DSH 没有提供可读取的模型目录；可以尝试生成，若模型调用失败请检查 DSH 设置。' }
  }
  try {
    const summary = capabilityHooks.summarizeModel(await controller.catalog())
    if (summary.status === 'missing') return { ...summary, detail: 'DSH 没有报告可路由的模型。请先在 DSH 的模型设置中配置提供方和模型，再回来重新检测。' }
    if (summary.status === 'configured') return { ...summary, detail: 'DSH 已配置可路由模型；这不代表余额、网络或上游服务一定可用。' }
    return { ...summary, detail: '模型目录格式无法识别，可以尝试生成；若失败请查看 DSH 会话错误。' }
  } catch {
    return { status: 'unknown', reason: 'catalog-unavailable', configuredCount: 0, detail: '暂时无法读取 DSH 模型目录，可以尝试生成；若失败请查看 DSH 会话错误。' }
  }
}

async function probeCapabilities(rt, { force = false } = {}) {
  if (!force && rt.capabilities) return rt.capabilities
  if (force) rt.capabilityRuntimeFailure = null
  let local
  try {
    local = capabilityHooks.detectLocal({ values: rt.capabilitySettings || {} })
  } catch {
    local = {
      edge: { status: 'missing', reason: 'detection-failed', configured: false, detail: '自动检测 Edge 时发生错误，请检查安装或在高级设置中指定程序路径。' },
      validator: { status: 'missing', reason: 'detection-failed', configured: false, attempts: [], detail: '自动检测 Python/PyMuPDF 时发生错误，请检查安装或在高级设置中指定解释器路径。' },
    }
  }
  let builtin
  try { builtin = capabilityHooks.detectBuiltin() } catch { builtin = { status: 'missing', engine: 'builtin', reason: 'builtin-assets-missing', label: '内置 PDF.js', detail: '内置 PDF 校验文件无法读取，请重新安装插件，或配置 Python/PyMuPDF 作为后备。' } }
  const pythonOptional = local.validator
  let validator
  if (builtin.status === 'ready') validator = builtin
  else if (pythonOptional && pythonOptional.status === 'ready') validator = { ...pythonOptional, label: 'Python/PyMuPDF（后备）', fallback: true, detail: `${builtin.detail || '内置校验器不可用。'} 已找到可用的 Python/PyMuPDF 后备。` }
  else validator = { status: 'missing', engine: 'none', reason: pythonOptional?.reason || builtin.reason || 'validator-missing', attempts: pythonOptional?.attempts || [], detail: `${builtin.detail || '内置 PDF 校验器不可用。'} ${pythonOptional?.detail || ''}`.trim() }
  if (rt.capabilityRuntimeFailure) {
    const failure = rt.capabilityRuntimeFailure
    if (failure.component === 'edge') local.edge = { status: 'missing', reason: failure.code, runtimeFailure: true, configured: Boolean(local.edge?.configured), detail: failure.message }
    if (failure.component === 'validator') validator = { status: 'missing', reason: failure.code, runtimeFailure: true, engine: validator?.engine || 'none', configured: Boolean(validator?.configured || validator?.fallback), attempts: [], detail: failure.message }
  }
  const model = await probeModel(rt)
  const result = { version: 1, checkedAt: nowIso(), model, edge: local.edge, validator, pythonOptional, builtinValidator: builtin, settings: { edgePath: rt.capabilitySettings?.edgePath || '', pythonPath: rt.capabilitySettings?.pythonPath || '' } }
  result.validator.installHint = validatorInstallHint(result.validator)
  Object.assign(result, chooseCapabilityMode(result))
  if (rt.capabilityConfigWarning) result.configWarning = rt.capabilityConfigWarning
  rt.capabilities = result
  return result
}

function requireRuntime() {
  if (!runtime) throw new Error('简历工作台还没有初始化。')
  if (runtime.fatal) throw runtime.fatal instanceof Error ? runtime.fatal : new Error(String(runtime.fatal))
  if (runtime.mode === 'conflict') throw new Error(`发现已有文件夹不是由简历工作台创建的：${runtime.conflict.candidate}。为保护原文件，没有向它写入任何内容。请先在工作台里选择其他位置。`)
  if (!runtime.layout) throw new Error('简历工作台没有可用的数据目录。')
  return runtime
}
function currentLayout() { return requireRuntime().layout }
function clone(value) { return JSON.parse(JSON.stringify(value)) }
function cleanText(value, field, max = 20000) {
  if (typeof value !== 'string') throw new Error(`${field} 必须是字符串。`)
  const text = value.trim()
  if (text.length > max) throw new Error(`${field} 超过长度限制（${max} 字）。`)
  return text
}

// ---------------------------------------------------------------------------
// 启动、目录与工作区登记
// ---------------------------------------------------------------------------

function refreshRecordIndex(rt) {
  rt.recordIndex = new Map()
  if (rt.layout.mode !== 'v3' || !isDirectory(rt.layout.recordsDir)) return
  for (const entry of fs.readdirSync(rt.layout.recordsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    try {
      const task = JSON.parse(fs.readFileSync(path.join(rt.layout.recordsDir, entry.name, 'task.json'), 'utf8'))
      if (typeof task.id === 'string') rt.recordIndex.set(task.id, entry.name)
    } catch { /* 未完成或无关目录不进入索引 */ }
  }
}

function runtimeFromManagedRoot(root, { desktopDir, configFile, configured = false, initialized = false, seeded = [] }) {
  const base = createLayout(root, 'v3')
  const boot = bootstrapV3(base, TEMPLATES_DIR)
  ensureRootMarker(base)
  const canonicalRoot = canonicalPath(base.root)
  const layout = createLayout(canonicalRoot, 'v3')
  const rt = {
    mode: 'v3', root: canonicalRoot, layout, desktopDir, templatesDir: TEMPLATES_DIR, configFile, configured,
    workspace: { status: 'pending', id: null, title: layout.title, error: '' }, recordIndex: new Map(),
    seeded: initialized ? seeded : boot.seeded, initialized: Boolean(initialized || boot.initialized), workspaceService: undefined, ctx: undefined,
  }
  refreshRecordIndex(rt)
  return attachCapabilitySettings(rt)
}

function conflictRuntime({ finding, desktopDir, configFile }) {
  const candidate = finding.root || finding.candidate
  const info = {
    candidate, reason: finding.reason || 'unmanaged', detail: finding.detail || '',
    configured: Boolean(finding.configured), legacyFound: finding.legacyFound || '',
    suggestedRoot: finding.suggestedRoot || suggestedRootPath(candidate),
  }
  return attachCapabilitySettings({
    mode: 'conflict', root: '', layout: null, desktopDir, configFile, conflict: info,
    workspace: { status: 'conflict', id: null, title: '简历工作台', error: '' }, recordIndex: new Map(),
    seeded: [], initialized: false, workspaceService: undefined, ctx: undefined,
  })
}

function prepareRuntime() {
  const desktopDir = resolveDesktopDir()
  const configFile = rootConfigFile()
  const startup = resolveInitialRoot({ desktopDir, configFile })
  if (startup.kind === 'conflict') return conflictRuntime({ finding: startup, desktopDir, configFile })
  if (startup.kind === 'existing') return runtimeFromManagedRoot(startup.root, { desktopDir, configFile, configured: startup.configured })
  if (startup.kind === 'new') {
    try {
      const created = createManagedRoot(startup.root, TEMPLATES_DIR)
      return runtimeFromManagedRoot(created.layout.root, { desktopDir, configFile, configured: startup.configured, initialized: created.initialized, seeded: created.seeded })
    } catch (error) {
      if (error instanceof RootConflictError) return conflictRuntime({ finding: { ...error.conflict, reason: error.conflict.reason || 'appeared', configured: startup.configured, legacyFound: startup.legacyFound }, desktopDir, configFile })
      throw error
    }
  }
  if (startup.kind === 'legacy') {
    const base = createLayout(startup.root, 'v2')
    const rt = {
      mode: 'v2', root: base.root, layout: base, desktopDir, templatesDir: TEMPLATES_DIR, configFile, configured: false,
      workspace: { status: 'pending', id: null, title: base.title, error: '' }, recordIndex: new Map(),
      seeded: [], initialized: false, workspaceService: undefined, ctx: undefined,
    }
    refreshRecordIndex(rt)
    return attachCapabilitySettings(rt)
  }
  throw new Error('无法确定工作台的数据位置。')
}

function registryFromContext(ctx) {
  if (!ctx) return undefined
  try { return typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : ctx.workspaceRegistry } catch { return undefined }
}

function setWorkspace(rt, patch) { rt.workspace = { ...rt.workspace, ...patch } }

async function registerWorkspace(rt, registry) {
  const layout = rt.layout
  setWorkspace(rt, { status: 'registering', title: layout.title, error: '' })
  try {
    const workspace = await registry.create(layout.root, layout.title)
    if (runtime !== rt) return
    let state = null
    if (layout.mode === 'v3') state = updateState(layout, { workspaceId: workspace.id, workspaceTitle: workspace.title || layout.title })
    setWorkspace(rt, { status: 'registered', id: workspace.id, title: workspace.title || layout.title, error: '' })
    // 旧布局的登记只在新登记成功后移除；先完成这一步再清理旧记录。
    if (layout.mode === 'v3' && state && state.migration && state.migration.fromRoot) {
      try {
        const old = await registry.resolveByPath(state.migration.fromRoot)
        if (old && old.id !== workspace.id) {
          await registry.delete(old.id)
          if (runtime === rt) updateState(layout, { migration: { ...state.migration, oldWorkspaceRemoved: true } })
        }
      } catch (error) {
        if (runtime === rt) rt.migrationWarnings = [...(rt.migrationWarnings || []), `旧工作区登记未自动移除：${error.message}`]
      }
    }
  } catch (error) {
    if (runtime !== rt) return
    setWorkspace(rt, { status: 'failed', id: null, error: `工作区登记失败：${error.message}` })
  }
}

async function reconcileWorkspace(rt, registry, { allowRegister = false } = {}) {
  if (!registry || runtime !== rt) return
  rt.workspaceService = registry
  if (rt.mode === 'v2') {
    let existing
    try { existing = await registry.resolveByPath(rt.root) } catch (error) { if (runtime === rt) setWorkspace(rt, { status: 'failed', error: `查看工作区登记失败：${error.message}` }); return }
    if (existing) { if (runtime === rt) setWorkspace(rt, { status: 'registered', id: existing.id, title: existing.title || path.basename(rt.root), error: '' }); return }
    if (allowRegister) { await registerWorkspace(rt, registry); return }
    setWorkspace(rt, { status: 'legacy-unregistered', id: null, title: path.basename(rt.root), error: '' })
    return
  }
  let state
  try { state = readState(rt.layout) } catch (error) { setWorkspace(rt, { status: 'failed', error: error.message }); return }
  if (!state.workspaceId || allowRegister) {
    // 已有登记且只是手动要求确认时，不重复创建。登记被删后 allowRegister 才会真的重建。
    if (state.workspaceId && !state.workspaceTitle) state.workspaceTitle = rt.layout.title
    await registerWorkspace(rt, registry)
    return
  }
  const existing = registry.get(state.workspaceId)
  if (existing) {
    setWorkspace(rt, { status: 'registered', id: existing.id, title: existing.title || state.workspaceTitle || rt.layout.title, error: '' })
    return
  }
  setWorkspace(rt, { status: 'removed', id: state.workspaceId, title: state.workspaceTitle || rt.layout.title, error: '这个工作区之前登记过，但已从 DSH 工作区列表移除。插件不会自动加回；需要时点“重新添加到工作区”。' })
}

function attachWorkspace(ctx, rt) {
  const registry = registryFromContext(ctx)
  if (registry) { reconcileWorkspace(rt, registry).catch(error => { if (runtime === rt) setWorkspace(rt, { status: 'failed', error: `工作区登记失败：${error.message}` }) }); return }
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['workspaceRegistry'], scoped => {
        reconcileWorkspace(rt, scoped.workspaceRegistry).catch(error => { if (runtime === rt) setWorkspace(rt, { status: 'failed', error: `工作区登记失败：${error.message}` }) })
      })
    } catch (error) { setWorkspace(rt, { status: 'unavailable', error: `工作区服务暂不可用：${error.message}` }) }
  } else setWorkspace(rt, { status: 'unavailable', error: '这个 DSH profile 没有提供工作区服务。' })
}

async function ensureWorkspaceNow(rt) {
  const registry = rt.workspaceService || registryFromContext(rt.ctx)
  if (!registry) throw new Error('工作区服务还没有就绪，暂时不能登记；你的资料不会受影响。请稍后重试。')
  await reconcileWorkspace(rt, registry, { allowRegister: true })
  if (rt.workspace.status !== 'registered') throw new Error(rt.workspace.error || '工作区登记没有成功。')
  return rt.workspace
}

async function migrateRuntime(rt) {
  if (rt.mode !== 'v2') throw new Error('当前已经是新布局，不需要迁移。')
  const result = migrateLegacyFiles({ legacyLayout: rt.layout, templatesDir: rt.templatesDir })
  rt.mode = 'v3'; rt.layout = result.layout; rt.root = result.layout.root
  rt.migration = result.summary
  refreshRecordIndex(rt)
  const registry = rt.workspaceService || registryFromContext(rt.ctx)
  if (registry) await reconcileWorkspace(rt, registry, { allowRegister: true })
  else setWorkspace(rt, { status: 'pending', id: null, title: rt.layout.title, error: '' })
  return { migrated: true, root: rt.root, summary: result.summary, workspace: rt.workspace }
}

function rootConflictMessage(conflict) {
  const where = conflict.candidate
  if (conflict.reason === 'not-directory') return `发现一个与工作台同名的文件：${where}。它不是文件夹，工作台不会覆盖或移动它。请选择其他位置；如果需要使用这个名称，请先自行备份并重命名该文件。`
  if (conflict.reason === 'unmanaged-empty') return `发现已存在的空文件夹：${where}。它没有工作台归属标识，工作台不会默认占用。已保留原文件夹，请选择其他位置。`
  if (conflict.reason === 'unmanaged' || conflict.reason === 'appeared') return `发现已有文件夹：${where}。它不是由本工作台创建的（缺少工作台归属标识），里面可能有你的其他文件。为保护原文件，工作台没有向它写入任何内容。请保留它并选择其他位置。`
  if (conflict.reason === 'managed-incomplete' || conflict.reason === 'marker-invalid' || conflict.reason === 'state-invalid') return `发现已有文件夹：${where}，其中的工作台标识或状态不完整、已损坏或来自不兼容的版本。工作台没有改写或重新初始化它，也不会用空白模板覆盖。请先完整备份，再选择其他位置。`
  return `无法确认已有位置 ${where} 是否属于本工作台。为保护里面的文件，工作台没有向它写入任何内容。请先备份，再选择其他位置。`
}

function conflictState(rt) {
  const conflict = rt.conflict
  return {
    rootState: 'conflict', pathMode: 'conflict', layoutVersion: LAYOUT_VERSION, title: '简历工作台',
    root: '', jobs: [], proficiency: publicProficiency(), workspace: { status: 'conflict', id: null, title: '简历工作台', error: '' },
    conflict: { ...conflict, message: rootConflictMessage(conflict) },
  }
}

async function chooseRootLocation(rt, payload) {
  if (rt.mode !== 'conflict') throw new Error('当前没有待处理的工作台位置冲突。')
  const mode = payload?.mode
  if (!['suggested', 'custom'].includes(mode)) throw new Error('请选择建议的新位置，或填写一个绝对路径。')
  const target = mode === 'suggested' ? rt.conflict.suggestedRoot : path.resolve(cleanText(payload?.path, '工作台位置', 1000))
  if (mode === 'custom' && !path.isAbsolute(String(payload?.path || '').trim())) throw new Error('工作台的新位置必须是绝对路径，例如 D:\\个人资料\\我的简历工作台。')
  if (path.dirname(target) === target) throw new Error('不能把磁盘根目录用作工作台位置。')
  if (path.resolve(target).toLowerCase() === path.resolve(rt.desktopDir).toLowerCase()) throw new Error('不能把整个桌面用作工作台位置。请选择一个子文件夹。')
  if (payload?.migrateLegacy === true) {
    if (!rt.conflict.legacyFound) throw new Error('没有找到可迁移的旧版“简历夹”资料。')
    if (entryExists(target)) throw new Error(`迁移目标已经存在：${target}。没有移动或覆盖任何文件。请改选一个尚不存在的位置。`)
    const legacyLayout = createLayout(rt.conflict.legacyFound, 'v2')
    const result = migrateLegacyFiles({ legacyLayout, templatesDir: TEMPLATES_DIR, targetRoot: target })
    writeRootLocation(rt.configFile, result.layout.root)
    const next = runtimeFromManagedRoot(result.layout.root, { desktopDir: rt.desktopDir, configFile: rt.configFile, configured: true })
    next.ctx = rt.ctx
    runtime = next
    const registry = registryFromContext(next.ctx)
    if (registry) { next.workspaceService = registry; await reconcileWorkspace(next, registry) } else attachWorkspace(next.ctx, next)
    return { root: next.root, rootState: 'managed', workspace: workspaceSnapshot(next), migration: { migrated: true, summary: result.summary } }
  }
  const inspected = inspectRoot(target)
  let next
  if (inspected.kind === 'absent') {
    try {
      const created = createManagedRoot(target, TEMPLATES_DIR)
      next = runtimeFromManagedRoot(created.layout.root, { desktopDir: rt.desktopDir, configFile: rt.configFile, configured: true, initialized: created.initialized, seeded: created.seeded })
    } catch (error) {
      if (error instanceof RootConflictError) throw new Error(`新位置在初始化前发生了变化：${error.message} 已保留那个位置，请重新选择。`)
      throw error
    }
  } else if (inspected.kind === 'managed') {
    next = runtimeFromManagedRoot(inspected.root, { desktopDir: rt.desktopDir, configFile: rt.configFile, configured: true })
  } else {
    throw new Error(`这个位置已存在，且不能确认是本工作台的数据目录：${target}。没有向它写入任何内容，请换一个位置。`)
  }
  writeRootLocation(rt.configFile, next.root)
  next.ctx = rt.ctx
  runtime = next
  const registry = registryFromContext(next.ctx)
  if (registry) { next.workspaceService = registry; await reconcileWorkspace(next, registry) } else attachWorkspace(next.ctx, next)
  return { root: next.root, rootState: 'managed', workspace: workspaceSnapshot(next), migration: null }
}

async function configureCapability(rt, payload) {
  requireRuntime()
  const tool = payload?.tool
  if (!['edge', 'python'].includes(tool)) throw new Error('要配置的工具必须是 edge 或 python。')
  const raw = typeof payload?.path === 'string' ? payload.path.trim() : ''
  if (raw) {
    if (!path.isAbsolute(raw)) throw new Error('自定义工具路径必须是绝对路径；留空可恢复自动检测。')
    const resolved = path.resolve(raw)
    if (!isFile(resolved)) throw new Error(`指定的路径不存在或不是文件：${resolved}。没有保存设置。`)
    if (tool === 'edge' && path.basename(resolved).toLowerCase() !== 'msedge.exe') throw new Error('Edge 自定义路径必须指向 Microsoft Edge 的 msedge.exe。没有保存设置。')
    if (tool === 'python' && !/^python(?:\d+(?:\.\d+)?)?\.exe$/i.test(path.basename(resolved))) throw new Error('Python 自定义路径必须指向 python.exe（不支持 pythonw.exe 或启动器）。没有保存设置。')
  }
  const next = { ...(rt.capabilitySettings || {}) }
  if (tool === 'edge') next.edgePath = raw ? path.resolve(raw) : ''
  else next.pythonPath = raw ? path.resolve(raw) : ''
  rt.capabilitySettings = writeCapabilityConfig(rt.capabilityConfigFile, next)
  rt.capabilityConfigWarning = ''
  rt.capabilities = null
  return { saved: true, capabilities: await probeCapabilities(rt, { force: true }) }
}

// ---------------------------------------------------------------------------
// 事实库：只读写已解析布局下的唯一事实源
// ---------------------------------------------------------------------------

function readProfile() {
  const layout = currentLayout()
  try {
    const profile = JSON.parse(fs.readFileSync(layout.profilePath, 'utf8'))
    if (profile.schemaVersion !== 2 || !profile.basics) throw new Error('需要 schemaVersion=2 和 basics')
    return profile
  } catch (error) { throw new Error(`读取个人信息库失败：${error.message}`) }
}
function readMaterial() {
  const layout = currentLayout()
  try {
    const material = JSON.parse(fs.readFileSync(layout.materialPath, 'utf8'))
    if (material.schemaVersion !== 2 || !Array.isArray(material.skills)) throw new Error('需要 schemaVersion=2 和 skills')
    for (const key of ENTITIES) if (!Array.isArray(material[key])) throw new Error(`${key} 必须是数组`)
    return material
  } catch (error) { throw new Error(`读取职业素材库失败：${error.message}`) }
}
function backupFile(source, target) {
  const layout = currentLayout()
  fs.mkdirSync(path.dirname(target), { recursive: true })
  if (fs.existsSync(source)) fs.copyFileSync(source, target)
  return layout
}
function saveProfile(next) {
  if (!next || next.schemaVersion !== 2 || !next.basics || !Array.isArray(next.education) || !Array.isArray(next.credentials) || !Array.isArray(next.honors)) throw new Error('个人信息必须保留 schemaVersion=2 及 basics/education/credentials/honors 结构。')
  const layout = currentLayout()
  const current = readProfile()
  backupFile(layout.profilePath, layout.backupProfilePath)
  next.revision = Number(current.revision || 0) + 1; next.updatedAt = nowIso()
  writeJsonAtomic(layout.profilePath, next)
  return next
}
function saveMaterial(next, backup = true) {
  if (!next || next.schemaVersion !== 2) throw new Error('职业素材库需要 schemaVersion=2。')
  for (const key of ENTITIES) if (!Array.isArray(next[key])) throw new Error(`${key} 必须是数组。`)
  for (const entity of [...next.projects, ...next.experiences]) if (!entity.id || !Array.isArray(entity.facts) || !Array.isArray(entity.perspectives)) throw new Error('项目/经历需要 id、facts、perspectives。')
  for (const skill of next.skills) {
    if (!skill || typeof skill !== 'object' || Array.isArray(skill)) throw new Error('技能条目格式不正确。')
    const level = normalizeSkillLevel(skill.level)
    if (level === null) throw new Error(`技能“${skill.name || skill.id || '未命名'}”的熟练度只能是${PROFICIENCY_VALUES.join('、')}或${UNRATED_LEVEL}，请先校准再保存。`)
    skill.level = level
    // 这些是给界面和生成器读取的投影，不是用户资料；旧客户端或手工 JSON 带回来时清掉。
    delete skill.resumeLevel; delete skill.evidenceGap; delete skill.needsCalibration
  }
  const layout = currentLayout()
  const current = readMaterial()
  if (backup) backupFile(layout.materialPath, layout.backupMaterialPath)
  next.revision = Number(current.revision || 0) + 1; next.updatedAt = nowIso()
  writeJsonAtomic(layout.materialPath, next)
  return next
}

function photoDataUrl(profile) {
  const layout = currentLayout()
  const photo = profile?.basics?.photo
  if (!photo || typeof photo !== 'string') return ''
  const absolute = path.isAbsolute(photo) ? path.resolve(photo) : path.resolve(layout.root, photo)
  const relative = path.relative(layout.photoAllowedDir, absolute)
  if (relative.startsWith('..') || path.isAbsolute(relative)) return ''
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) return ''
  const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(absolute).toLowerCase()]
  if (!mime || fs.statSync(absolute).size > 5 * 1024 * 1024) return ''
  return `data:${mime};base64,${fs.readFileSync(absolute).toString('base64')}`
}

function findFlat(material) {
  const records = []
  for (const entity of ENTITIES) for (const item of material[entity] || []) records.push({ entity, id: item.id, title: item.title || item.name || '', archived: Boolean(item.archivedAt), record: item })
  return records
}
function resolveConflict(scope, id, choice) {
  if (!['personal', 'material'].includes(scope)) throw new Error('scope 必须是 personal 或 material。')
  const doc = scope === 'personal' ? readProfile() : readMaterial()
  const conflict = (doc.conflicts || []).find(c => c.id === id)
  if (!conflict) throw new Error(`找不到冲突 ${id}。`)
  if (!conflict.options.some(o => o.value === choice)) throw new Error('choice 不在该冲突的候选项中。')
  if (conflict.type === 'honor-duration') {
    const honor = doc.honors.find(h => h.id === conflict.targetId); if (!honor) throw new Error('找不到荣誉条目。'); honor.duration = choice; honor.status = 'confirmed'; honor.note = ''
  } else if (conflict.type === 'skill-level') {
    const skill = doc.skills.find(s => s.id === conflict.targetId); if (!skill) throw new Error('找不到技能条目。')
    const level = normalizeSkillLevel(choice)
    if (level === null) throw new Error(`熟练度只能选择${PROFICIENCY_VALUES.join('、')}或${UNRATED_LEVEL}；请重新选择。`)
    skill.level = level
  } else if (conflict.type === 'fact-choice') {
    for (const fact of [...doc.projects.flatMap(p => p.facts), ...doc.experiences.flatMap(e => e.facts)]) if (conflict.targetIds.includes(fact.id)) fact.status = fact.id === choice ? 'confirmed' : 'archived'
    for (const entity of [...doc.projects, ...doc.experiences]) {
      const chosenFact = entity.facts.find(f => f.id === choice)
      if (!chosenFact) continue
      for (const perspective of entity.perspectives) if ((perspective.sources || []).some(s => (chosenFact.sources || []).includes(s)) && !perspective.factIds.includes(choice)) perspective.factIds.push(choice)
    }
  } else throw new Error(`暂不支持解决该冲突类型：${conflict.type}`)
  conflict.status = 'resolved'; conflict.resolution = choice; conflict.resolvedAt = nowIso()
  if (scope === 'personal') saveProfile(doc); else saveMaterial(doc)
  return conflict
}

function upsertMaterial(entity, value) {
  if (!ENTITIES.includes(entity)) throw new Error(`entity 必须是 ${ENTITIES.join('、')}。`)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('value 必须是要保存的完整条目对象。')
  if (entity === 'skills' || entity === 'abilities') {
    const material = readMaterial(), now = nowIso()
    const result = entity === 'skills' ? saveSkill(material, value, now) : saveAbility(material, value, now)
    saveMaterial(material)
    return { entity, item: entity === 'skills' ? presentSkill(result.item, material) : result.item, created: result.created }
  }
  const material = readMaterial(); const list = material[entity]; const incoming = clone(value)
  let index = list.findIndex(x => x.id === incoming.id)
  if (!incoming.id) {
    const title = incoming.title || incoming.name || ''
    if (!title.trim()) throw new Error('新增条目需要 title 或 name。')
    incoming.id = `manual-${entity.slice(0, -1)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`; index = -1
  }
  incoming.updatedAt = nowIso()
  if (index >= 0) { incoming.createdAt = list[index].createdAt || list[index].updatedAt || nowIso(); list[index] = incoming }
  else { incoming.createdAt = nowIso(); if (!Array.isArray(incoming.sources) || !incoming.sources.length) incoming.sources = ['manual']; list.push(incoming) }
  if (entity === 'skills' || entity === 'abilities') {
    if (!(incoming.name || '').trim() || !(incoming.category || '').trim()) throw new Error('技能/能力需要 name 和 category。')
    if (!Array.isArray(incoming.aliases)) incoming.aliases = []
    if (!Array.isArray(incoming.evidenceIds)) incoming.evidenceIds = []
    incoming.status = incoming.status || 'confirmed'
    if (entity === 'abilities' && !(incoming.summary || '').trim()) throw new Error('能力需要 summary。')
    if (entity === 'abilities' && !incoming.evidenceIds.length) throw new Error('能力至少需要关联一条证据 ID。')
    if (entity === 'skills') {
      const level = normalizeSkillLevel(incoming.level)
      if (level === null) throw new Error(`熟练度只能是${PROFICIENCY_VALUES.join('、')}或${UNRATED_LEVEL}。`)
      incoming.level = level
    }
  }
  if (entity === 'projects') { if (!(incoming.title || '').trim()) throw new Error('项目需要 title。'); incoming.status = incoming.status || 'confirmed'; if (!Array.isArray(incoming.aliases)) incoming.aliases = [] }
  if (entity === 'experiences') { if (!(incoming.title || '').trim()) throw new Error('经历需要 title。'); incoming.status = incoming.status || 'confirmed' }
  saveMaterial(material); return { entity, item: incoming, created: index < 0 }
}
function archiveMaterial(entity, id) {
  if (!ENTITIES.includes(entity)) throw new Error('未知的实体类型。')
  const material = readMaterial(); const item = material[entity].find(x => x.id === id)
  if (!item) throw new Error(`找不到 ${entity}/${id}。`)
  item.archivedAt = nowIso(); saveMaterial(material); return { entity, id, archived: true }
}
function updatePersonal(value) { return saveProfile(clone(value)) }

// ---------------------------------------------------------------------------
// 结构化编辑：Host 校验、版本保护、照片写入；与 DSH 共用同一份事实文件
// ---------------------------------------------------------------------------

function assertRevision(document, expected, label) {
  const actual = Number(document.revision || 0)
  if (expected === undefined || expected === null || expected === '') throw new Error(`保存${label}前需要携带当前版本号，请刷新工作台后重试。`)
  if (Number(expected) !== actual) throw new Error(`${label}已经在别处更新（当前第 ${actual} 版），请刷新后重新编辑，本次没有保存。`)
}

function storeUploadedPhoto(profile, payload) {
  const layout = currentLayout()
  const decoded = decodePhotoDataUrl(payload?.dataUrl)
  const rawName = path.posix.basename(String(payload?.originalName || '证件照').replace(/\\/g, '/'))
  const originalName = cleanText(rawName || '证件照', '照片文件名', 120)
  const width = Number(payload?.width), height = Number(payload?.height)
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 20000 || height > 20000) throw new Error('照片尺寸信息不正确，请重新选择图片。')
  fs.mkdirSync(layout.photoDir, { recursive: true })
  const target = path.join(layout.photoDir, `证件照${decoded.ext}`)
  const relativeToAllowed = path.relative(layout.photoAllowedDir, target)
  if (relativeToAllowed.startsWith('..') || path.isAbsolute(relativeToAllowed)) throw new Error('照片只能保存在资料库的照片目录中。')
  if (fs.existsSync(target)) {
    const backupDir = path.join(layout.backupLibraryDir, '照片')
    fs.mkdirSync(backupDir, { recursive: true })
    fs.copyFileSync(target, path.join(backupDir, `${stampForFile()}-${randomUUID().slice(0, 4)}__${path.basename(target)}`))
  }
  const temp = path.join(layout.photoDir, `.photo-${randomUUID()}.tmp`)
  const now = nowIso()
  try {
    fs.writeFileSync(temp, decoded.buffer)
    fs.copyFileSync(temp, target)
  } finally {
    try { fs.rmSync(temp, { force: true }) } catch { /* best effort */ }
  }
  profile.basics = profile.basics && typeof profile.basics === 'object' ? profile.basics : {}
  profile.basics.photo = path.relative(layout.root, target).replace(/\\/g, '/')
  profile.basics.showPhoto = true
  profile.basics.photoMeta = {
    originalName, width, height, sha256: createHash('sha256').update(decoded.buffer).digest('hex'),
    sources: ['manual'], updatedAt: now,
  }
  profile.updatedAt = now
  return { profile, bytes: decoded.buffer.length, mime: decoded.mime }
}

function editMaterialGuided(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('缺少素材编辑参数。')
  const material = readMaterial()
  assertRevision(material, payload.expectedRevision, '职业素材库')
  const now = nowIso()
  let result
  switch (payload.op) {
    case 'save_entity': result = saveMaterialEntity(material, payload.entity, payload.value, now); break
    case 'archive_entity': result = setEntityArchived(material, payload.entity, payload.id, true, payload.force === true, now); break
    case 'restore_entity': result = setEntityArchived(material, payload.entity, payload.id, false, false, now); break
    case 'archive_fact': result = setFactArchived(material, payload.entityId, payload.factId, true, payload.force === true, now, payload.entity); break
    case 'restore_fact': result = setFactArchived(material, payload.entityId, payload.factId, false, false, now, payload.entity); break
    case 'add_correction': result = addCorrection(material, payload.entityId, payload.factId, payload.text, now); break
    default: throw new Error('未知的素材编辑操作。')
  }
  const saved = saveMaterial(material)
  return { material: saved, item: result.item || result.fact, created: result.created, changed: result.changed, adjusted: result.adjusted, newFactId: result.newFactId }
}

function searchLibrary(args) {
  const profile = readProfile(), material = readMaterial()
  const kind = args.kind || 'all', query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '', id = typeof args.id === 'string' ? args.id.trim() : ''
  const includeArchived = args.includeArchived === true
  const items = []
  if (kind === 'all' || kind === 'personal') {
    items.push({ entity: 'personal', id: 'profile-basics', title: '基本个人信息', data: profile.basics })
    for (const key of ['education', 'credentials', 'honors']) for (const entry of profile[key] || []) items.push({ entity: 'personal', id: entry.id, title: entry.name || entry.school || '', data: entry })
    for (const c of profile.conflicts || []) items.push({ entity: 'conflict', id: c.id, title: c.title, data: c })
  }
  if (kind === 'conflict') for (const c of material.conflicts || []) items.push({ entity: 'conflict', id: c.id, title: c.title, data: c })
  else for (const { entity, id: itemId, title, archived, record } of findFlat(material)) {
    if (kind !== 'all' && kind !== entity) continue
    if (!includeArchived && archived) continue
    items.push({ entity, id: itemId, title, data: entity === 'skills' ? presentSkill(record, material) : record })
  }
  if (kind === 'all' || kind === 'conflict') if (kind === 'all') for (const c of material.conflicts || []) items.push({ entity: 'conflict', id: c.id, title: c.title, data: c })
  const tokens = query.split(/\s+/).filter(Boolean)
  const filtered = items.filter(item => (!id || item.id === id) && (!tokens.length || tokens.every(t => JSON.stringify(item.data).toLowerCase().includes(t))))
  return { total: filtered.length, items: filtered.slice(0, 60), proficiency: publicProficiency() }
}

// ---------------------------------------------------------------------------
// 投递记录与生成
// ---------------------------------------------------------------------------

function taskDirOf(taskOrId, recordFolder) {
  const layout = currentLayout()
  const id = typeof taskOrId === 'string' ? taskOrId : taskOrId.id
  if (layout.mode === 'v2') return path.join(layout.tasksDir, id)
  const folder = typeof taskOrId === 'object' ? taskOrId.recordFolder : (recordFolder || (runtime.recordIndex.get(id)))
  if (!folder || typeof folder !== 'string' || path.basename(folder) !== folder) throw new Error(`找不到任务 ${id} 的投递记录目录。`)
  return path.join(layout.recordsDir, folder)
}
function taskOutputPath(task) {
  const layout = currentLayout()
  if (layout.mode === 'v3') return path.join(taskDirOf(task), 'resume.pdf')
  return task.outputPath || path.join(layout.outputDir, path.basename(String(task.outputName || 'resume.pdf')))
}
function taskPaths(task) {
  const layout = currentLayout()
  const taskDir = taskDirOf(task)
  return { profilePath: layout.profilePath, materialPath: layout.materialPath, taskDir, htmlPath: path.join(taskDir, 'resume.html'), selectionPath: path.join(taskDir, 'selection.json'), outputPath: taskOutputPath(task) }
}
function readTask(id) {
  if (typeof id !== 'string' || !/^rw-[0-9a-z-]+$/i.test(id)) throw new Error('任务 ID 格式不正确。')
  const rt = requireRuntime(), layout = rt.layout
  if (layout.mode === 'v3' && !rt.recordIndex.has(id)) refreshRecordIndex(rt)
  const dir = layout.mode === 'v3' ? taskDirOf(id, rt.recordIndex.get(id)) : path.join(layout.tasksDir, id)
  const file = path.join(dir, 'task.json')
  if (!fs.existsSync(file)) throw new Error(`找不到任务 ${id}。`)
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) { throw new Error(`任务 ${id} 的记录损坏：${error.message}`) }
}
function saveTask(task) {
  const dir = taskDirOf(task)
  if (runtime.layout.mode === 'v3') runtime.recordIndex.set(task.id, task.recordFolder)
  task.updatedAt = nowIso()
  writeJsonAtomic(path.join(dir, 'task.json'), task)
}
const exportLocks = new Set()
function publicJob(task) {
  const layout = currentLayout()
  return {
    id: task.id, schemaVersion: task.schemaVersion || 1, legacy: (task.schemaVersion || 1) < 2, status: task.status,
    createdAt: task.createdAt, updatedAt: task.updatedAt, role: task.role, company: task.company, baseline: task.baseline?.relative || '',
    outputName: task.outputName || 'resume.pdf', outputPath: task.status === 'done' || layout.mode === 'v3' ? taskOutputPath(task) : '',
    backupPath: task.backupPath || '', note: task.note || '', validation: task.validation || null, selection: task.selection || null,
    layoutVersion: layout.layoutVersion, recordFolder: task.recordFolder || '', migratedFrom: task.migratedFrom || '',
    rulesetVersion: task.rulesetVersion || (task.migratedFrom ? 'legacy-v2' : ''), hasOutput: Boolean(task.hasOutput ?? (task.status === 'done' && fs.existsSync(taskOutputPath(task)))),
    blockers: Array.isArray(task.blockers) ? task.blockers : [], contentReadyAt: task.contentReadyAt || '',
    lastExportAttemptAt: task.lastExportAttemptAt || '', completedAt: task.completedAt || '',
  }
}
function listJobs() {
  const layout = currentLayout(); const jobs = []
  if (layout.mode === 'v3') {
    if (isDirectory(layout.recordsDir)) for (const entry of fs.readdirSync(layout.recordsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      try { const task = JSON.parse(fs.readFileSync(path.join(layout.recordsDir, entry.name, 'task.json'), 'utf8')); if (task.id) jobs.push(publicJob(task)) } catch { /* partial */ }
    }
  } else if (fs.existsSync(layout.tasksDir)) {
    for (const entry of fs.readdirSync(layout.tasksDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      try { jobs.push(publicJob(readTask(entry.name))) } catch { /* unrelated */ }
    }
  }
  return jobs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 30)
}
function stampForFile(date = new Date()) {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
}

async function createJob(agent, input) {
  const rt = requireRuntime(), layout = rt.layout
  if (!input || typeof input !== 'object') throw new Error('缺少生成参数。')
  const rawRole = cleanText(input.role, '目标岗位', 80), rawCompany = cleanText(input.company, '公司名', 80), jd = cleanText(input.jd, 'JD', 30000)
  if (!rawRole || !rawCompany) throw new Error('目标岗位和公司名都不能为空。')
  if (jd.length < 20) throw new Error('JD 内容太短，请粘贴完整的岗位描述。')
  const capabilities = await probeCapabilities(rt, { force: true })
  if (capabilities.model.status === 'missing') throw new Error('当前 DSH 会话还没有可用模型，不能开始生成简历。你的资料没有被改动，填写内容也仍保留在界面。请先在 DSH 的模型设置中配置提供方和模型，再回到工作台点击“重新检测”。')
  ensureRuntimeDirs(layout)
  const profile = readProfile(); const material = readMaterial()
  const role = sanitizeNamePart(rawRole, '目标岗位', 50), company = sanitizeNamePart(rawCompany, '公司名', 50)
  const outputName = buildOutputName(profile, role, company)
  const date = new Date(), p = n => String(n).padStart(2, '0')
  const id = `rw-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}-${randomUUID().slice(0, 4)}`
  const now = nowIso()
  let task
  if (layout.mode === 'v3') {
    const used = new Set(rt.recordIndex.values())
    const recordFolder = makeRecordFolderName({ createdAt: now, id, company, role }, new Set([...used].map(v => String(v).toLowerCase())))
    fs.mkdirSync(path.join(layout.recordsDir, recordFolder), { recursive: true })
    task = {
      schemaVersion: 3, layoutVersion: LAYOUT_VERSION, rulesetVersion: RULESET_VERSION, id, createdAt: now, updatedAt: now, status: 'queued',
      role, company, jd, profileRevision: profile.revision ?? 0, materialRevision: material.revision ?? 0,
      recordFolder, outputFile: 'resume.pdf', outputName, note: '', blockers: [], events: [{ at: now, status: 'queued', note: '工作台已保存任务，准备交给当前 DSH 会话。' }],
    }
    rt.recordIndex.set(id, recordFolder)
  } else {
    const outputPath = path.join(layout.outputDir, outputName); let backupPath = ''
    if (fs.existsSync(outputPath)) {
      const dir = path.join(layout.backupsDir, '成品'); fs.mkdirSync(dir, { recursive: true })
      backupPath = path.join(dir, `${stampForFile()}__${outputName}`); fs.copyFileSync(outputPath, backupPath)
    }
    task = {
      schemaVersion: 2, rulesetVersion: RULESET_VERSION, id, createdAt: now, updatedAt: now, status: 'queued', role, company, jd,
      profilePath: layout.profilePath, materialPath: layout.materialPath, outputName, outputPath, backupPath, note: '', blockers: [],
      events: [{ at: now, status: 'queued', note: '工作台已保存任务，准备交给当前 DSH 会话。' }],
    }
  }
  const paths = taskPaths(task)
  try {
    agent.followup({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: buildAgentPrompt(task, paths) }], source: { kind: 'user' } })
  } catch (error) {
    task.status = 'failed'; task.note = `交给 DSH 失败：${error.message}`
    task.events.push({ at: nowIso(), status: 'failed', note: task.note }); saveTask(task); throw new Error(task.note)
  }
  task.enqueuedAt = nowIso(); task.events.push({ at: task.enqueuedAt, status: 'queued', note: '已排入当前 DSH 会话。' }); saveTask(task)
  return task
}

function resolveHtmlForDelivery(task, htmlArg) {
  const layout = currentLayout()
  const taskDir = taskDirOf(task)
  const htmlPath = htmlArg ? (path.isAbsolute(htmlArg) ? path.resolve(htmlArg) : path.resolve(layout.root, htmlArg)) : path.join(taskDir, 'resume.html')
  if (path.dirname(htmlPath).toLowerCase() !== path.resolve(taskDir).toLowerCase() || !htmlPath.toLowerCase().endsWith('.html')) throw new Error(`请把最终 HTML 写到本次投递记录目录中：${path.join(taskDir, 'resume.html')}`)
  if (!fs.existsSync(htmlPath)) throw new Error(`还没有找到简历 HTML：${htmlPath}`)
  const stat = fs.statSync(htmlPath)
  if (stat.size < 100) throw new Error('简历 HTML 内容过少，无法导出。')
  if (stat.size > 3 * 1024 * 1024) throw new Error('简历 HTML 超过 3 MB，请去掉无关的大资源后重试。')
  return htmlPath
}

function blockersForSnapshot(caps) {
  const blockers = []
  if (caps.edge.status !== 'ready') blockers.push({ code: caps.edge.reason || 'edge-missing', component: 'edge', message: caps.edge.detail || '没有找到可用的 Microsoft Edge，PDF 尚不能导出。' })
  if (caps.validator.status !== 'ready') blockers.push({ code: caps.validator.reason || 'validator-missing', component: 'validator', message: caps.validator.detail || '没有找到可用的 Python 与 PyMuPDF，PDF 尚不能核验。' })
  return blockers
}

function blockersForEnvironmentError(error) {
  const component = String(error.reason || '').startsWith('edge') ? 'edge' : 'validator'
  return [{ code: error.reason || `${component}-failed`, component, message: String(error.message || 'PDF 环境暂时不可用。').slice(0, 700) }]
}

function draftReadyNote(blockers) {
  return `简历草稿已保存并通过内容检查；目前还不能交付最终 PDF。${blockers.map(item => item.message).join(' ')} 环境补齐后请点击“重新检测”，再点击“重试导出”，不需要重新生成简历。`
}

function markDraftReady(task, blockers) {
  const now = nowIso()
  task.status = 'draft_ready'; task.note = draftReadyNote(blockers); task.blockers = blockers
  task.validation = null; task.hasOutput = false; task.lastExportAttemptAt = now
  if (!Array.isArray(task.events)) task.events = []
  task.events.push({ at: now, status: 'draft_ready', note: task.note })
  saveTask(task)
}

function performDelivery(task, caps) {
  const taskDir = taskDirOf(task)
  return capabilityHooks.deliverPdf({
    mode: runtime.layout.mode, taskDir,
    htmlPath: path.join(taskDir, task.htmlFile || 'resume.html'),
    outputPath: taskOutputPath(task), edge: caps.edge, validator: caps.validator,
  })
}

function noteRuntimeCapabilityFailure(rt, error) {
  rt.capabilityRuntimeFailure = blockersForEnvironmentError(error)[0]
  rt.capabilities = null
}

function markCompleted(task, validation, note) {
  task.status = 'done'; task.completedAt = nowIso(); task.validation = validation
  task.blockers = []; task.hasOutput = true; task.note = note
  if (runtime.layout.mode === 'v3') task.outputFile = 'resume.pdf'
  if (!Array.isArray(task.events)) task.events = []
  task.events.push({ at: task.completedAt, status: 'done', note })
}

function validateSelection(task) {
  if ((task.schemaVersion || 1) < 2) return null
  const layout = currentLayout()
  const p = path.join(taskDirOf(task), 'selection.json')
  if (!fs.existsSync(p)) throw new Error(`交付前还缺少选材清单：${p}。请按任务说明先写 selection.json，再调用 done。`)
  let selection
  try { selection = JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { throw new Error(`selection.json 不是合法 JSON：${e.message}`) }
  const material = readMaterial(), profile = readProfile()
  const activeFactIds = new Set([...material.projects, ...material.experiences].filter(e => !e.archivedAt).flatMap(e => e.facts.filter(f => f.status === 'confirmed' && !f.archivedAt).map(f => f.id)))
  const activeSkillIds = new Set(material.skills.filter(s => s.status === 'confirmed' && !s.archivedAt && !assessSkill(s, material).hasOpenConflict).map(s => s.id))
  const activeAbilities = new Set(material.abilities.filter(a => a.status === 'confirmed' && !a.archivedAt).map(a => a.id))
  if (!Array.isArray(selection.requirements) || !Array.isArray(selection.projects) || !Array.isArray(selection.skills)) throw new Error('selection.json 需要 requirements、projects、skills 三个数组。')
  for (const req of selection.requirements) {
    if (!Array.isArray(req.factIds)) throw new Error('每条 requirement 需要 factIds 数组（可为空表示 gap）。')
    for (const id of req.factIds) if (!activeFactIds.has(id) && !activeAbilities.has(id)) throw new Error(`选材清单引用了不可用事实/能力：${id}`)
  }
  for (const project of [...material.projects, ...material.experiences]) {
    const chosen = (selection.projects || []).filter(item => item.id === project.id)
    for (const item of chosen) {
      const perspective = (project.perspectives || []).find(x => x.id === item.perspectiveId)
      if (!perspective) throw new Error(`项目 ${project.id} 没有视角 ${item.perspectiveId}。`)
      for (const id of item.factIds || []) if (!perspective.factIds.includes(id) || !activeFactIds.has(id)) throw new Error(`视角 ${item.perspectiveId} 不可引用事实 ${id}。`)
    }
  }
  for (const item of selection.projects) {
    const project = material.projects.find(x => x.id === item.id) || material.experiences.find(x => x.id === item.id)
    if (!project) throw new Error(`选材清单引用了不存在的项目/经历：${item.id}`)
    if (!(project.perspectives || []).some(pv => pv.id === item.perspectiveId)) throw new Error(`项目 ${item.id} 没有视角 ${item.perspectiveId}。`)
  }
  for (const id of selection.skills) if (!activeSkillIds.has(id)) throw new Error(`选材清单引用了不可用技能：${id}`)
  const gaps = selection.requirements.filter(r => !r.factIds || r.factIds.length === 0).map(r => r.gap || r.requirement).filter(Boolean)
  const selectedSkills = skillPresentation(selection.skills, material)
  return {
    requirements: selection.requirements.map(r => ({ requirement: r.requirement || '', factIds: r.factIds || [], gap: r.gap || '' })),
    projects: selection.projects, skills: selection.skills, skillPresentation: selectedSkills, gaps,
    checks: { profileRevision: profile.revision ?? 0, materialRevision: material.revision ?? 0, rulesetVersion: RULESET_VERSION, proficiencyPolicyVersion: PROFICIENCY_POLICY_VERSION },
  }
}

async function updateJob(args) {
  const task = readTask(args?.id), layout = currentLayout(), status = args?.status
  if (!['running', 'done', 'failed'].includes(status)) throw new Error('status 必须是 running、done 或 failed。')
  if (task.status === 'cancelled') throw new Error('任务已由用户取消，不再接受任何处理或交付更新。')
  if (task.status === 'done' && status !== 'done') throw new Error('已完成并核验交付的任务不能再改状态。')
  let note = typeof args.note === 'string' ? args.note.trim().slice(0, 2000) : ''
  if (status === 'running') {
    if (['done', 'draft_ready'].includes(task.status)) throw new Error('这份简历内容已经通过检查，不能再改回 running。')
    task.status = 'running'; task.note = note; task.validation = task.validation || null
    if (!Array.isArray(task.events)) task.events = []
    task.events.push({ at: nowIso(), status: 'running', note }); saveTask(task)
    return { action: 'update', job: publicJob(task) }
  }
  if (status === 'failed') {
    if (task.status === 'draft_ready') throw new Error('稿件已通过内容检查并保存为待导出草稿，不能改标为失败。请等待用户补齐环境后重试导出。')
    if (!note) throw new Error('标记 failed 时必须说明 note。')
    task.status = 'failed'; task.note = note; task.blockers = []
    if (!Array.isArray(task.events)) task.events = []
    task.events.push({ at: nowIso(), status: 'failed', note }); saveTask(task)
    return { action: 'update', job: publicJob(task) }
  }
  if (task.status === 'done') throw new Error('这份简历已经完成并通过 PDF 核验，不能重复交付。')
  if (exportLocks.has(task.id)) throw new Error('这份简历正在导出 PDF，请稍候再试。')
  if (args.outputPath !== undefined) {
    const requested = cleanText(args.outputPath, 'outputPath', 400)
    const supplied = path.isAbsolute(requested) ? path.resolve(requested) : path.resolve(layout.root, requested)
    if (supplied.toLowerCase() !== path.resolve(taskOutputPath(task)).toLowerCase()) throw new Error(`输出路径由任务固定为 ${taskOutputPath(task)}；请只提交 htmlPath，由插件导出。`)
  }
  const selection = validateSelection(task)
  const htmlPath = resolveHtmlForDelivery(task, typeof args.htmlPath === 'string' ? args.htmlPath.trim() : '')
  exportLocks.add(task.id)
  try {
    // 先把内容层已通过检查的稿件落盘。即使导出进程失败或中断，也无需重新调用模型。
    task.selection = selection; task.contentReadyAt = nowIso(); task.htmlFile = path.basename(htmlPath)
    task.htmlSha256 = createHash('sha256').update(fs.readFileSync(htmlPath)).digest('hex')
    task.status = 'draft_ready'; task.note = '简历稿件已通过内容检查，正在导出并核验 PDF。'; task.blockers = []; task.validation = null; task.hasOutput = false
    saveTask(task)
    const caps = await probeCapabilities(runtime)
    if (!caps.canDeliverPdf) {
      markDraftReady(task, blockersForSnapshot(caps))
      return { action: 'update', draft: true, job: publicJob(task) }
    }
    let validation
    try {
      validation = await performDelivery(task, caps)
    } catch (error) {
      if (error instanceof PdfEnvironmentError) {
        noteRuntimeCapabilityFailure(runtime, error)
        markDraftReady(task, blockersForEnvironmentError(error))
        return { action: 'update', draft: true, job: publicJob(task) }
      }
      task.status = 'needs_revision'; task.note = error.message; task.blockers = []; task.validation = null
      if (!Array.isArray(task.events)) task.events = []
      task.events.push({ at: nowIso(), status: 'needs_revision', note: task.note }); saveTask(task)
      throw error
    }
    if (!note) note = (task.schemaVersion || 1) < 2 ? '已从任务 HTML 导出并核对单页 PDF。' : '已从 HTML 导出并核对单页 PDF；选材清单引用均有效。'
    markCompleted(task, validation, note)
    saveTask(task)
    return { action: 'update', draft: false, job: publicJob(task) }
  } finally {
    exportLocks.delete(task.id)
  }
}

async function retryExport(id) {
  const rt = requireRuntime(), layout = rt.layout
  const task = readTask(id)
  if (task.status !== 'draft_ready') throw new Error(task.status === 'done' ? '这份简历已经交付并通过核验，无需重复导出。' : task.status === 'needs_revision' ? '这份草稿需要先调整内容或版式，不能仅靠重试导出完成。' : '只有已保存并通过内容检查的草稿可以重试导出。')
  if (exportLocks.has(task.id)) throw new Error('这份简历正在导出 PDF，请稍候再试。')
  exportLocks.add(task.id)
  try {
    const taskDir = taskDirOf(task)
    const htmlFile = path.basename(String(task.htmlFile || 'resume.html'))
    const htmlPath = path.join(taskDir, htmlFile)
    if (!fs.existsSync(htmlPath)) throw new Error(`找不到已保存的简历草稿：${htmlPath}。请重新生成。`)
    if (task.htmlSha256) {
      const actual = createHash('sha256').update(fs.readFileSync(htmlPath)).digest('hex')
      if (actual !== task.htmlSha256) throw new Error('草稿 HTML 在内容检查后被修改，工作台不能把它当作已检查的同一份稿件。请重新提交或重新生成。')
    }
    const caps = await probeCapabilities(rt, { force: true })
    if (!caps.canDeliverPdf) {
      markDraftReady(task, blockersForSnapshot(caps))
      return { job: publicJob(task), exported: false, capabilities: caps }
    }
    task.lastExportAttemptAt = nowIso(); task.blockers = []
    let validation
    try {
      validation = await performDelivery(task, caps)
    } catch (error) {
      if (error instanceof PdfEnvironmentError) {
        noteRuntimeCapabilityFailure(rt, error)
        markDraftReady(task, blockersForEnvironmentError(error))
        return { job: publicJob(task), exported: false, capabilities: await probeCapabilities(rt) }
      }
      task.status = 'needs_revision'; task.note = error.message; task.blockers = []; task.validation = null
      if (!Array.isArray(task.events)) task.events = []
      task.events.push({ at: nowIso(), status: 'needs_revision', note: task.note }); saveTask(task)
      throw error
    }
    const defaultNote = (task.schemaVersion || 1) < 2 ? '已重新导出并核对单页 PDF。' : '已重新导出并核对单页 PDF；选材清单引用均有效。'
    markCompleted(task, validation, defaultNote)
    saveTask(task)
    return { job: publicJob(task), exported: true, capabilities: caps }
  } finally {
    exportLocks.delete(task.id)
  }
}

async function cancelJob(id, note) {
  requireRuntime()
  const task = readTask(id)
  if (!['queued', 'running'].includes(task.status)) throw new Error(task.status === 'draft_ready' ? '草稿已经保存，不需要取消；可以在环境补齐后重试导出。' : '这个任务已经结束，不能再取消。')
  const text = typeof note === 'string' && note.trim() ? note.trim().slice(0, 500) : '用户取消了等待中的任务。插件不会继续接受这份任务的生成或交付更新。'
  task.status = 'cancelled'; task.note = text; task.blockers = []; task.cancelledAt = nowIso()
  if (!Array.isArray(task.events)) task.events = []
  task.events.push({ at: task.cancelledAt, status: 'cancelled', note: text }); saveTask(task)
  return { job: publicJob(task) }
}

// ---------------------------------------------------------------------------
// 工具与命令
// ---------------------------------------------------------------------------

function libraryToolDefinition() {
  return {
    name: 'resume_library', description: LIBRARY_TOOL_DESCRIPTION,
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['get', 'search', 'upsert', 'archive', 'resolve_conflict', 'update_personal'] }, kind: { type: 'string', enum: ['all', 'personal', 'conflict', ...ENTITIES] }, query: { type: 'string' }, id: { type: 'string' }, entity: { type: 'string', enum: ENTITIES }, value: { type: 'object', additionalProperties: true }, scope: { type: 'string', enum: ['personal', 'material'] }, choice: { type: 'string' }, includeArchived: { type: 'boolean' } }, required: ['action'], additionalProperties: false },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args) {
      requireRuntime()
      switch (args.action) {
        case 'get': {
          const proficiency = publicProficiency()
          if (args.kind === 'personal') return { profile: readProfile(), proficiency }
          const material = readMaterial()
          if (args.kind === 'material') return { material: presentMaterial(material), proficiency }
          return { profile: readProfile(), material: presentMaterial(material), proficiency }
        }
        case 'search': return searchLibrary(args)
        case 'upsert': return upsertMaterial(args.entity, args.value)
        case 'archive': return archiveMaterial(args.entity, args.id)
        case 'resolve_conflict': { const value = resolveConflict(args.scope, args.id, args.choice); return { resolved: true, conflict: value } }
        case 'update_personal': { const profile = updatePersonal(args.value); return { ok: true, revision: profile.revision } }
        default: throw new Error('未知的 resume_library.action。')
      }
    },
  }
}

function jobToolDefinition() {
  return {
    name: 'resume_job', description: JOB_TOOL_DESCRIPTION,
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['get', 'list', 'update'] }, id: { type: 'string' }, status: { type: 'string', enum: ['running', 'done', 'failed'] }, htmlPath: { type: 'string', description: '最终简历 HTML；默认投递记录目录中的 resume.html。' }, outputPath: { type: 'string', description: '兼容参数，只能等于任务已定输出路径。' }, note: { type: 'string' } }, required: ['action'], additionalProperties: false },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args) {
      const rt = requireRuntime()
      if (args.action === 'get') {
        const task = readTask(args.id), paths = taskPaths(task)
        const activeHtmlPath = task.htmlFile ? path.join(paths.taskDir, path.basename(String(task.htmlFile))) : paths.htmlPath
        let photoDataUrl = ''
        try { const profile = readProfile(); if (profile?.basics?.showPhoto === true) photoDataUrl = photoDataUrlOf(profile) } catch { /* task still readable */ }
        return { action: 'get', job: { ...task, ...paths, htmlPath: activeHtmlPath }, profilePath: paths.profilePath, materialPath: paths.materialPath, taskDir: paths.taskDir, htmlPath: activeHtmlPath, selectionPath: paths.selectionPath, outputPath: paths.outputPath, photoDataUrl, rulesetVersion: task.rulesetVersion || RULESET_VERSION }
      }
      if (args.action === 'list') return { action: 'list', jobs: listJobs() }
      if (args.action === 'update') return updateJob(args)
      throw new Error('resume_job.action 必须是 get、list 或 update。')
    },
  }
}
function photoDataUrlOf(profile) { try { return photoDataUrl(profile) } catch { return '' } }

const COMMAND_ACTIONS = [
  'state', 'choose_root', 'generate', 'open', 'save_profile', 'save_material', 'resolve_conflict', 'upsert_entity', 'archive_entity', 'ensure_workspace', 'migrate_v2',
  'refresh_capabilities', 'set_capability_path', 'retry_export', 'cancel_job',
  'save_basics', 'save_profile_entry', 'archive_profile_entry', 'restore_profile_entry', 'save_photo', 'edit_material',
]
function parseCommandInput(rawInput) {
  const parts = String(rawInput || '').trim().split(/\s+/), action = parts[0], encoded = parts[1]
  if (!COMMAND_ACTIONS.includes(action) || !encoded) throw new Error('工作台命令格式不正确。')
  let payload
  try { payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8') || '{}') } catch { throw new Error('工作台命令参数无法解析。') }
  return { action, payload }
}

function workspaceSnapshot(rt) {
  if (rt.mode === 'v2') return { ...rt.workspace, title: rt.workspace.title || path.basename(rt.root), suggestedTitle: DEFAULT_ROOT_NAME }
  return { ...rt.workspace, suggestedTitle: rt.layout.title }
}

async function commandResult(action, payload, agent) {
  if (action === 'choose_root') {
    if (!runtime) throw new Error('简历工作台还没有初始化。')
    return await chooseRootLocation(runtime, payload)
  }
  const rt = action === 'state' && runtime && runtime.mode === 'conflict' ? runtime : requireRuntime()
  if (action === 'state') {
    if (rt.mode === 'conflict') return conflictState(rt)
    const layout = rt.layout
    const profile = readProfile(), material = readMaterial()
    const migration = rt.mode === 'v2' ? { available: true, target: path.join(rt.desktopDir, DEFAULT_ROOT_NAME), from: rt.root } : rt.migration ? { available: false, completed: true, ...rt.migration } : { available: false }
    return { rootState: 'managed', profile, material, skillViews: skillViews(material), proficiency: publicProficiency(), jobs: listJobs(), root: rt.root, photoDataUrl: photoDataUrl(profile), workspace: workspaceSnapshot(rt), pathMode: rt.mode, layoutVersion: layout.layoutVersion, title: layout.title, migration, capabilities: await probeCapabilities(rt) }
  }
  const layout = rt.layout
  if (action === 'refresh_capabilities') return { capabilities: await probeCapabilities(rt, { force: true }) }
  if (action === 'set_capability_path') return await configureCapability(rt, payload)
  if (action === 'retry_export') return await retryExport(payload?.id)
  if (action === 'cancel_job') return await cancelJob(payload?.id, payload?.note)
  if (action === 'generate') return { job: publicJob(await createJob(agent, payload)) }
  if (action === 'open') {
    const task = readTask(payload?.id)
    const output = taskOutputPath(task)
    if (task.status !== 'done' || !fs.existsSync(output)) throw new Error('任务还没有可打开的成品。')
    const child = spawn('explorer.exe', ['/select,', output], { detached: true, stdio: 'ignore' }); child.unref()
    return { opened: output }
  }
  if (action === 'save_profile') return { profile: saveProfile(clone(payload?.profile)) }
  if (action === 'save_material') return { material: saveMaterial(clone(payload?.material)) }
  if (action === 'save_basics') {
    const profile = readProfile(); assertRevision(profile, payload?.expectedRevision, '个人信息')
    applyBasics(profile, payload?.basics ?? payload?.value ?? payload, nowIso())
    return { profile: saveProfile(profile) }
  }
  if (action === 'save_profile_entry') {
    const profile = readProfile(); assertRevision(profile, payload?.expectedRevision, '个人信息')
    const result = saveProfileEntry(profile, payload?.section, payload?.value, nowIso())
    const saved = saveProfile(profile)
    return { profile: saved, item: result.item, created: result.created }
  }
  if (action === 'archive_profile_entry' || action === 'restore_profile_entry') {
    const profile = readProfile(); assertRevision(profile, payload?.expectedRevision, '个人信息')
    if (!PROFILE_SECTIONS.includes(payload?.section) || typeof payload?.id !== 'string') throw new Error('缺少要操作的个人信息条目。')
    const result = setProfileEntryArchived(profile, payload.section, payload.id, action === 'archive_profile_entry', nowIso())
    const saved = saveProfile(profile)
    return { profile: saved, item: result.item, changed: result.changed }
  }
  if (action === 'save_photo') {
    const profile = readProfile(); assertRevision(profile, payload?.expectedRevision, '个人信息')
    const result = storeUploadedPhoto(profile, payload)
    const saved = saveProfile(profile)
    return { profile: saved, bytes: result.bytes, mime: result.mime }
  }
  if (action === 'edit_material') return editMaterialGuided(payload)
  if (action === 'resolve_conflict') return { conflict: resolveConflict(payload?.scope, payload?.id, payload?.choice) }
  if (action === 'upsert_entity') return upsertMaterial(payload?.entity, payload?.value)
  if (action === 'archive_entity') return archiveMaterial(payload?.entity, payload?.id)
  if (action === 'ensure_workspace') return { workspace: await ensureWorkspaceNow(rt) }
  if (action === 'migrate_v2') return await migrateRuntime(rt)
  throw new Error('未知的工作台操作。')
}

export function apply(ctx) {
  try {
    runtime = prepareRuntime()
    runtime.ctx = ctx
    if (runtime.mode === 'conflict') {
      runtime.workspace = { status: 'conflict', id: null, title: '简历工作台', error: '' }
    } else attachWorkspace(ctx, runtime)
  } catch (error) {
    runtime = { fatal: error instanceof Error ? error : new Error(String(error)), layout: null, mode: 'error', root: '', recordIndex: new Map(), workspace: { status: 'failed', id: null, title: APP_NAME, error: '' }, migrationWarnings: [] }
  }
  ctx.effect(() => ctx.commands.register({
    name: 'resume-workbench', description: '简历工作台：读取资料库与投递记录，保存手工编辑，或把 JD 交给当前 DSH 生成简历。', recordInput: false,
    async handler(invocation) {
      try {
        const { action, payload } = parseCommandInput(invocation.rawInput)
        return { kind: 'success', text: JSON.stringify(await commandResult(action, payload, invocation.agent)) }
      } catch (error) { return { kind: 'error', text: error instanceof Error ? error.message : String(error) } }
    },
  }), 'resume-workbench: human command')
  ctx.effect(() => ctx.tools.register(libraryToolDefinition()), 'resume-workbench: library tool')
  ctx.effect(() => ctx.tools.register(jobToolDefinition()), 'resume-workbench: job tool')
}
