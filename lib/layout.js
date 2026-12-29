/**
 * 简历工作台 v3 · 磁盘布局。
 *
 * 插件包只提供程序与模板；用户资料不再由 import.meta.url 推导。
 * v3 的根目录是「我的简历工作台」；v2 只读兼容到用户主动迁移为止。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'

export const APP_NAME = '简历工作台'
export const DEFAULT_ROOT_NAME = '我的简历工作台'
export const LEGACY_ROOT_NAME = '简历夹'
export const LEGACY_DIR_NAME = '简历工作台'
export const LAYOUT_VERSION = 3
export const TEMPLATE_VERSION = 1
export const STATE_SCHEMA_VERSION = 1

export const isDirectory = target => { try { return fs.statSync(target).isDirectory() } catch { return false } }
export const isFile = target => { try { return fs.statSync(target).isFile() } catch { return false } }
export function canonicalPath(target) { try { return fs.realpathSync.native(target) } catch { return path.resolve(target) } }
export function pathKey(target) { return canonicalPath(target).replace(/\//g, '\\').replace(/\\+$/g, '').toLowerCase() }
export function nowIso() { return new Date().toISOString() }
export function hashFile(file) { return createHash('sha256').update(fs.readFileSync(file)).digest('hex') }

/**
 * 桌面的真实位置。OneDrive 接管“桌面”后，%USERPROFILE%\Desktop 可能不是用户看到的桌面，
 * 所以先问 Windows Shell 的已知文件夹，查询不可用时才回退到约定路径。
 */
export function resolveDesktopDir({ platform = process.platform, spawn = spawnSync, env = process.env } = {}) {
  if (platform !== 'win32') throw new Error('简历工作台目前只支持 Windows：需要本机 Edge 和 Windows 桌面。')
  // 自动化测试的显式接缝：只接受已存在的绝对目录，生产环境不设置这个变量。
  if (typeof env.RESUME_WORKBENCH_TEST_DESKTOP === 'string' && env.RESUME_WORKBENCH_TEST_DESKTOP) {
    const testDir = env.RESUME_WORKBENCH_TEST_DESKTOP
    if (!path.isAbsolute(testDir) || !isDirectory(testDir)) throw new Error(`RESUME_WORKBENCH_TEST_DESKTOP 不是已存在的绝对目录：${testDir}`)
    return canonicalPath(testDir)
  }
  const script = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; [Environment]::GetFolderPath('Desktop')"
  try {
    const result = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', timeout: 15000, windowsHide: true, env })
    if (!result.error && result.status === 0) {
      const lines = String(result.stdout || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      const candidate = lines[lines.length - 1]
      if (candidate && path.isAbsolute(candidate) && isDirectory(candidate)) return canonicalPath(candidate)
    }
  } catch { /* 回退到约定 Desktop；仍必须真实存在 */ }
  const home = env.USERPROFILE || env.HOME || os.homedir()
  const fallback = path.join(home, 'Desktop')
  if (isDirectory(fallback)) return canonicalPath(fallback)
  throw new Error('无法找到当前用户的桌面文件夹。请确认桌面目录存在，或检查系统是否禁止了程序访问桌面。')
}

export function isLegacyWorkspace(root) {
  const dir = path.join(root, LEGACY_DIR_NAME)
  return isFile(path.join(dir, '个人信息.json')) || isFile(path.join(dir, '职业素材库.json'))
}

/**
 * 启动时选择布局。已有 v3 根优先；没有 v3 但桌面有 v2 简历夹时保持旧布局，等用户明确迁移；
 * 其余情况才是全新安装，目标为桌面/我的简历工作台。
 */
export function locateStartup({ desktopDir }) {
  if (!desktopDir || !path.isAbsolute(desktopDir)) throw new Error('桌面路径不是绝对路径。')
  const modernRoot = path.join(desktopDir, DEFAULT_ROOT_NAME)
  const legacyRoot = path.join(desktopDir, LEGACY_ROOT_NAME)
  if (fs.existsSync(modernRoot)) {
    if (!isDirectory(modernRoot)) throw new Error(`桌面上的“${DEFAULT_ROOT_NAME}”不是文件夹：${modernRoot}。请先处理这个同名文件。`)
    return { mode: 'v3', root: canonicalPath(modernRoot), existing: true, legacyRoot }
  }
  if (isLegacyWorkspace(legacyRoot)) return { mode: 'v2', root: canonicalPath(legacyRoot), existing: true, legacyRoot: canonicalPath(legacyRoot) }
  return { mode: 'v3', root: modernRoot, existing: false, legacyRoot }
}

/** 所有用户数据路径只在这里定义；index.js 不拼路径。 */
export function createLayout(root, mode = 'v3') {
  const absoluteRoot = path.resolve(root)
  if (mode === 'v2') {
    const workbenchDir = path.join(absoluteRoot, LEGACY_DIR_NAME)
    const backupsDir = path.join(workbenchDir, '备份')
    return Object.freeze({
      mode: 'v2', layoutVersion: 2, root: absoluteRoot, title: LEGACY_ROOT_NAME,
      libraryDir: workbenchDir, workbenchDir, photoDir: path.join(workbenchDir, '照片'), photoAllowedDir: workbenchDir,
      profilePath: path.join(workbenchDir, '个人信息.json'), materialPath: path.join(workbenchDir, '职业素材库.json'),
      backupsDir, backupLibraryDir: backupsDir, backupProfilePath: path.join(backupsDir, '个人信息.上一版.json'), backupMaterialPath: path.join(backupsDir, '职业素材库.上一版.json'),
      tasksDir: path.join(workbenchDir, '生成任务'), recordsDir: null, outputDir: path.join(absoluteRoot, '修改后简历夹'),
      originalDir: path.join(absoluteRoot, '原简历夹'), archiveDir: path.join(absoluteRoot, '归档'), guidePath: path.join(workbenchDir, '使用说明.md'),
      workbenchDataDir: null, statePath: null, markerPath: null, migrationsDir: null,
    })
  }
  if (mode !== 'v3') throw new Error(`未知的工作台布局：${mode}`)
  const libraryDir = path.join(absoluteRoot, '资料库')
  const workbenchDataDir = path.join(absoluteRoot, '工作台数据')
  const backupsDir = path.join(workbenchDataDir, '备份')
  const backupLibraryDir = path.join(backupsDir, '资料库')
  const recordsDir = path.join(absoluteRoot, '投递记录')
  return Object.freeze({
    mode: 'v3', layoutVersion: LAYOUT_VERSION, root: absoluteRoot, title: DEFAULT_ROOT_NAME,
    libraryDir, workbenchDir: workbenchDataDir, workbenchDataDir, photoDir: path.join(libraryDir, '照片'), photoAllowedDir: libraryDir,
    profilePath: path.join(libraryDir, '个人信息.json'), materialPath: path.join(libraryDir, '职业素材库.json'),
    backupsDir, backupLibraryDir, backupProfilePath: path.join(backupLibraryDir, '个人信息.上一版.json'), backupMaterialPath: path.join(backupLibraryDir, '职业素材库.上一版.json'),
    tasksDir: recordsDir, recordsDir, outputDir: null, originalDir: null, archiveDir: path.join(absoluteRoot, '归档'), guidePath: path.join(absoluteRoot, '使用说明.md'),
    workbenchDataDir, statePath: path.join(workbenchDataDir, '状态.json'), markerPath: path.join(workbenchDataDir, '归属标识.json'), migrationsDir: path.join(backupsDir, '迁移'),
  })
}

export function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.${randomBytes(3).toString('hex')}.tmp`
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, file)
  } finally {
    if (fs.existsSync(tmp)) { try { fs.rmSync(tmp, { force: true }) } catch { /* best effort */ } }
  }
}

function copyTemplateExclusive(target, source) {
  if (fs.existsSync(target)) return false
  fs.mkdirSync(path.dirname(target), { recursive: true })
  try { fs.writeFileSync(target, fs.readFileSync(source), { flag: 'wx' }); return true }
  catch (error) { if (error && error.code === 'EEXIST') return false; throw new Error(`写入模板失败（${target}）：${error.message}`) }
}

export function readState(layout) {
  if (!layout.statePath || !fs.existsSync(layout.statePath)) return null
  let state
  try { state = JSON.parse(fs.readFileSync(layout.statePath, 'utf8')) }
  catch (error) { throw new Error(`工作台状态文件损坏：${layout.statePath}。${error.message}`) }
  if (!state || state.schemaVersion !== STATE_SCHEMA_VERSION || state.layoutVersion !== LAYOUT_VERSION) throw new Error(`工作台状态文件版本不兼容：${layout.statePath}。`)
  return state
}

export function updateState(layout, patch) {
  if (layout.mode !== 'v3') throw new Error('旧布局没有 v3 状态文件。')
  const current = readState(layout)
  if (!current) throw new Error(`还没有初始化状态文件：${layout.statePath}。`)
  const next = { ...current, ...patch, updatedAt: nowIso() }
  writeJsonAtomic(layout.statePath, next)
  return next
}

/**
 * v3 首次初始化只补缺，不覆盖。只有状态文件此前不存在时才会写入空白事实库模板；
 * 已经初始化过的工作台哪怕被用户删掉某个 JSON，也绝不再悄悄灌入空白版本。
 */
export function bootstrapV3(layout, templatesDir) {
  if (layout.mode !== 'v3') throw new Error('bootstrapV3 只用于 v3 布局。')
  if (fs.existsSync(layout.root) && !isDirectory(layout.root)) throw new Error(`目标位置不是文件夹：${layout.root}`)
  fs.mkdirSync(layout.root, { recursive: true })
  for (const dir of [layout.libraryDir, layout.recordsDir, layout.workbenchDataDir, layout.backupsDir, layout.backupLibraryDir]) fs.mkdirSync(dir, { recursive: true })
  const hadState = isFile(layout.statePath)
  const seeded = []
  if (!hadState) {
    for (const [target, template] of [[layout.profilePath, 'profile.blank.json'], [layout.materialPath, 'material.blank.json']]) {
      if (copyTemplateExclusive(target, path.join(templatesDir, template))) seeded.push(path.basename(target))
    }
  }
  if (copyTemplateExclusive(layout.guidePath, path.join(templatesDir, '使用说明.md'))) seeded.push('使用说明.md')
  if (!hadState) {
    const now = nowIso()
    writeJsonAtomic(layout.statePath, {
      schemaVersion: STATE_SCHEMA_VERSION, layoutVersion: LAYOUT_VERSION, templateVersion: TEMPLATE_VERSION,
      title: layout.title, initializedAt: now, updatedAt: now, workspaceId: null, workspaceTitle: layout.title,
      migration: null,
    })
  } else readState(layout)
  return { initialized: !hadState, seeded }
}

export function ensureRuntimeDirs(layout) {
  if (layout.mode === 'v3') {
    for (const dir of [layout.libraryDir, layout.recordsDir, layout.workbenchDataDir, layout.backupsDir, layout.backupLibraryDir]) fs.mkdirSync(dir, { recursive: true })
  } else {
    for (const dir of [layout.backupsDir, layout.tasksDir, layout.originalDir, layout.outputDir]) fs.mkdirSync(dir, { recursive: true })
  }
}
