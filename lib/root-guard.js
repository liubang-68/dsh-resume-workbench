/**
 * 工作台数据根目录的归属与选择。
 *
 * 桌面上名字相同的文件夹不一定属于工作台。只有带有本插件标识（或旧 v3
 * 版本留下的合法状态）的目录才允许写入；其余已有目录进入冲突状态，在任何
 * 用户决定之前保持只读。新目录先在兄弟暂存目录完整生成，再原子改名。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  DEFAULT_ROOT_NAME, LEGACY_ROOT_NAME, bootstrapV3, canonicalPath, createLayout,
  isDirectory, isFile, isLegacyWorkspace, nowIso, readState, writeJsonAtomic,
} from './layout.js'

export const ROOT_MARKER_KIND = 'dsh-resume-workbench-root'
export const ROOT_MARKER_VERSION = 1
export const ROOT_LOCATION_KIND = 'dsh-resume-workbench-location'
export const ROOT_LOCATION_VERSION = 1
export const ROOT_CONFLICT_CODE = 'RW_ROOT_CONFLICT'

export function entryExists(target) {
  try { fs.lstatSync(target); return true } catch (error) { if (error && error.code === 'ENOENT') return false; throw error }
}

/** 位置偏好属于 DSH，不属于任何待确认的桌面目录。 */
export function rootConfigFile({ env = process.env } = {}) {
  if (typeof env.RESUME_WORKBENCH_TEST_HOME === 'string' && env.RESUME_WORKBENCH_TEST_HOME.trim()) return path.join(path.resolve(env.RESUME_WORKBENCH_TEST_HOME), 'resume-workbench', 'root-location.json')
  const dshHome = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() ? path.resolve(env.DSH_HOME) : path.join(env.USERPROFILE || os.homedir(), '.dsh')
  return path.join(dshHome, 'resume-workbench', 'root-location.json')
}

export function readRootLocation(file) {
  if (!entryExists(file)) return null
  let value
  try { value = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) { throw new Error(`工作台位置配置无法读取：${file}。${error.message}`) }
  if (!value || value.schemaVersion !== ROOT_LOCATION_VERSION || value.kind !== ROOT_LOCATION_KIND || typeof value.root !== 'string' || !value.root.trim() || !path.isAbsolute(value.root)) throw new Error(`工作台位置配置格式不正确：${file}。没有改动任何资料。`)
  return { root: path.resolve(value.root), updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '' }
}

export function writeRootLocation(file, root) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new Error('工作台的新位置必须是绝对路径。')
  writeJsonAtomic(file, { schemaVersion: ROOT_LOCATION_VERSION, kind: ROOT_LOCATION_KIND, root: path.resolve(root), updatedAt: nowIso() })
  return path.resolve(root)
}

export function readRootMarker(layout) {
  if (layout.mode !== 'v3') throw new Error('只有 v3 工作台有归属标识。')
  if (!entryExists(layout.markerPath)) return null
  if (!isFile(layout.markerPath)) throw new Error('工作台归属标识不是文件。')
  let value
  try { value = JSON.parse(fs.readFileSync(layout.markerPath, 'utf8')) } catch (error) { throw new Error(`工作台归属标识无法读取：${error.message}`) }
  if (!value || value.schemaVersion !== ROOT_MARKER_VERSION || value.kind !== ROOT_MARKER_KIND || typeof value.rootId !== 'string' || !/^[0-9a-f-]{16,64}$/i.test(value.rootId)) throw new Error('工作台归属标识格式不正确。')
  return value
}

/** 只读检查已有路径；绝不创建、打标记或修正其中任何内容。 */
export function inspectRoot(root) {
  let stat
  try { stat = fs.statSync(root) } catch (error) {
    if (error && error.code === 'ENOENT' && !entryExists(root)) return { kind: 'absent', root }
    return { kind: 'conflict', root, reason: 'not-directory', detail: error.message }
  }
  if (!stat.isDirectory()) return { kind: 'conflict', root, reason: 'not-directory', detail: '这个位置是一个文件，不是文件夹。' }
  const canonicalRoot = canonicalPath(root)
  const layout = createLayout(canonicalRoot, 'v3')
  let marker = null
  try { marker = readRootMarker(layout) } catch (error) { return { kind: 'conflict', root: canonicalRoot, reason: 'marker-invalid', detail: error.message } }
  let state = null
  if (entryExists(layout.statePath)) {
    if (!isFile(layout.statePath)) return { kind: 'conflict', root: canonicalRoot, reason: 'state-invalid', detail: '工作台状态位置不是文件。' }
    try { state = readState(layout) } catch (error) { return { kind: 'conflict', root: canonicalRoot, reason: marker ? 'managed-incomplete' : 'state-invalid', detail: error.message } }
  }
  if (marker && !state) return { kind: 'conflict', root: canonicalRoot, reason: 'managed-incomplete', detail: '归属标识存在，但工作台状态文件缺失。' }
  if (state) return { kind: 'managed', root: canonicalRoot, marker, needsMarker: !marker }
  let entries = []
  try { entries = fs.readdirSync(canonicalRoot) } catch (error) { return { kind: 'conflict', root: canonicalRoot, reason: 'unreadable', detail: error.message } }
  return { kind: 'conflict', root: canonicalRoot, reason: entries.length ? 'unmanaged' : 'unmanaged-empty', detail: entries.length ? '目录里已有文件，但没有工作台归属标识。' : '目录已存在，但没有工作台归属标识。' }
}

/** 仅对已经验证归属的 v3 根补写标识；旧版本留下的合法状态仍归本插件所有。 */
export function ensureRootMarker(layout) {
  if (layout.mode !== 'v3') throw new Error('只有 v3 工作台需要归属标识。')
  const existing = readRootMarker(layout)
  if (existing) return existing
  readState(layout)
  const marker = { schemaVersion: ROOT_MARKER_VERSION, kind: ROOT_MARKER_KIND, rootId: randomUUID(), createdAt: nowIso() }
  writeJsonAtomic(layout.markerPath, marker)
  return marker
}

export class RootConflictError extends Error {
  constructor(conflict) {
    super(conflict.message || '发现已有文件夹不是由简历工作台创建的。为保护原文件，工作台没有向它写入任何内容。')
    this.name = 'RootConflictError'
    this.code = ROOT_CONFLICT_CODE
    this.conflict = conflict
  }
}

/** 暂存目录与目标父目录同盘，完整写好状态与标识后再改名。 */
export function createManagedRoot(root, templatesDir) {
  const finalRoot = path.resolve(root)
  const parent = path.dirname(finalRoot)
  if (!isDirectory(parent)) throw new Error(`无法在新位置创建工作台：父目录不存在或不是文件夹：${parent}`)
  if (entryExists(finalRoot)) {
    const found = inspectRoot(finalRoot)
    throw new RootConflictError(found.kind === 'conflict' ? found : { root: finalRoot, reason: 'appeared', detail: '初始化前这个位置已经存在。' })
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')
  const stagingRoot = path.join(parent, `.${path.basename(finalRoot)}.初始化中-${stamp}-${randomBytes(4).toString('hex')}`)
  let renamed = false
  try {
    fs.mkdirSync(stagingRoot, { recursive: false })
    const stagingLayout = createLayout(stagingRoot, 'v3')
    const boot = bootstrapV3(stagingLayout, templatesDir)
    const marker = ensureRootMarker(stagingLayout)
    if (entryExists(finalRoot)) {
      const found = inspectRoot(finalRoot)
      throw new RootConflictError(found.kind === 'conflict' ? found : { root: finalRoot, reason: 'appeared', detail: '初始化期间这个位置已经存在。' })
    }
    fs.renameSync(stagingRoot, finalRoot)
    renamed = true
    return { layout: createLayout(canonicalPath(finalRoot), 'v3'), initialized: boot.initialized, seeded: boot.seeded, marker }
  } catch (error) {
    if (entryExists(finalRoot)) {
      const found = inspectRoot(finalRoot)
      if (found.kind === 'conflict') throw new RootConflictError(found)
      throw new RootConflictError({ root: found.root, reason: 'appeared', detail: '初始化期间这个位置已经出现。' })
    }
    throw error
  } finally {
    if (!renamed && entryExists(stagingRoot)) { try { fs.rmSync(stagingRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }) } catch { /* 留给人工检查，不进入正式路径 */ } }
  }
}

/** 给出一个同父目录下尚不存在的建议名称；只检查，不创建。 */
export function suggestedRootPath(conflictRoot) {
  const resolved = path.resolve(conflictRoot)
  const parent = path.dirname(resolved)
  const base = path.basename(resolved)
  let stem = `${base.replace(/-DSH(?:-\d+)?$/i, '')}-DSH`
  let candidate = path.join(parent, stem)
  let suffix = 2
  while (entryExists(candidate)) { candidate = path.join(parent, `${stem}-${suffix}`); suffix += 1 }
  return candidate
}

export function resolveInitialRoot({ desktopDir, configFile }) {
  const config = readRootLocation(configFile)
  const configured = Boolean(config)
  const modernRoot = path.join(desktopDir, DEFAULT_ROOT_NAME)
  const candidate = configured ? config.root : modernRoot
  const inspected = inspectRoot(candidate)
  const legacyPath = path.join(desktopDir, LEGACY_ROOT_NAME)
  const legacyFound = isLegacyWorkspace(legacyPath) ? canonicalPath(legacyPath) : ''
  if (inspected.kind === 'managed') return { kind: 'existing', root: inspected.root, configured, needsMarker: inspected.needsMarker, legacyFound: '' }
  if (inspected.kind === 'conflict') return { kind: 'conflict', candidate: inspected.root || candidate, reason: inspected.reason, detail: inspected.detail || '', configured, legacyFound, suggestedRoot: suggestedRootPath(inspected.root || candidate) }
  if (!configured && legacyFound) return { kind: 'legacy', root: legacyFound, legacyFound }
  return { kind: 'new', root: candidate, configured, legacyFound: '' }
}
