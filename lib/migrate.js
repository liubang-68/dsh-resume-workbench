/**
 * v2「桌面/简历夹」→ v3「桌面/我的简历工作台」的一次性显式迁移。
 *
 * 旧根目录始终只读；先在新根旁的暂存目录里完整备份、复制、重写并校验，
 * 全部成功后才原子改名成新根。工作区登记的切换由 index.js 负责。
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import {
  DEFAULT_ROOT_NAME, LAYOUT_VERSION, STATE_SCHEMA_VERSION, TEMPLATE_VERSION,
  bootstrapV3, canonicalPath, createLayout, hashFile, isDirectory, isFile, nowIso, writeJsonAtomic,
} from './layout.js'
import { makeRecordFolderName } from './naming.js'
import { ensureRootMarker } from './root-guard.js'

// 当前 v2 插件随工作区生成时的已知 AGENTS.md；用户改过就不再按“已知生成物”处理。
export const KNOWN_V2_AGENTS_SHA256 = '38d0a7388cffdf1dab99b8147740a767fadbdaF8698e4921ededd776314fde65'.toLowerCase()

function readJson(file, label) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch (error) { throw new Error(`${label}无法读取或不是合法 JSON：${error.message}`) }
}

/**
 * 自己递归复制，不用 fs.cpSync：当前 Windows 版 Node 在含中文的路径上递归 cpSync 会原生崩溃。
 * 只往全新的暂存目录写，文件用 COPYFILE_EXCL，绝不覆盖旧数据。
 */
function copyRecursive(source, target) {
  const stat = fs.lstatSync(source)
  if (stat.isDirectory()) {
    fs.mkdirSync(target, { recursive: true })
    for (const entry of fs.readdirSync(source)) copyRecursive(path.join(source, entry), path.join(target, entry))
    return
  }
  fs.mkdirSync(path.dirname(target), { recursive: true })
  if (stat.isSymbolicLink()) { fs.symlinkSync(fs.readlinkSync(source), target); return }
  if (stat.isFile()) { fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL); return }
  throw new Error(`不支持复制的文件类型：${source}`)
}

function copyIfExists(source, target) {
  if (!fs.existsSync(source)) return false
  copyRecursive(source, target)
  return true
}

function copyContents(sourceDir, targetDir) {
  if (!isDirectory(sourceDir)) return 0
  fs.mkdirSync(targetDir, { recursive: true })
  let count = 0
  for (const entry of fs.readdirSync(sourceDir)) {
    copyRecursive(path.join(sourceDir, entry), path.join(targetDir, entry))
    count += 1
  }
  return count
}

/**
 * 只迁移文件与生成 v3 状态，不接触工作区服务。
 */
export function migrateLegacyFiles({ legacyLayout, templatesDir, targetRoot }) {
  if (!legacyLayout || legacyLayout.mode !== 'v2') throw new Error('只有旧版 v2 工作台可以迁移。')
  const oldRoot = legacyLayout.root
  if (!isDirectory(oldRoot)) throw new Error(`找不到旧工作台目录：${oldRoot}`)
  const finalRoot = targetRoot ? path.resolve(targetRoot) : path.join(path.dirname(oldRoot), DEFAULT_ROOT_NAME)
  const parent = path.dirname(finalRoot)
  if (!isDirectory(parent)) throw new Error(`迁移目标所在的父目录不存在或不是文件夹：${parent}。旧数据未改动。`)
  if (fs.existsSync(finalRoot)) throw new Error(`目标目录已经存在：${finalRoot}。没有移动或覆盖任何文件。`)
  const profile = readJson(legacyLayout.profilePath, '旧版个人信息')
  const material = readJson(legacyLayout.materialPath, '旧版职业素材库')
  if (profile.schemaVersion !== 2 || !profile.basics || !Array.isArray(profile.education) || !Array.isArray(profile.credentials) || !Array.isArray(profile.honors)) throw new Error('旧版个人信息不是可迁移的 schemaVersion=2 结构；未做任何改动。')
  if (material.schemaVersion !== 2 || !Array.isArray(material.skills) || !Array.isArray(material.abilities) || !Array.isArray(material.projects) || !Array.isArray(material.experiences)) throw new Error('旧版职业素材库不是可迁移的 schemaVersion=2 结构；未做任何改动。')
  const oldProfileHash = hashFile(legacyLayout.profilePath)
  const oldMaterialHash = hashFile(legacyLayout.materialPath)
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')
  const stagingRoot = path.join(parent, `.${DEFAULT_ROOT_NAME}.迁移中-${stamp}-${randomBytes(3).toString('hex')}`)
  const warnings = []
  let layout
  try {
    fs.mkdirSync(stagingRoot, { recursive: false })
    layout = createLayout(stagingRoot, 'v3')
    for (const dir of [layout.libraryDir, layout.recordsDir, layout.workbenchDataDir, layout.backupsDir, layout.backupLibraryDir, layout.migrationsDir]) fs.mkdirSync(dir, { recursive: true })

    // 1. 旧根完整备份：任何搬运或改写前先留一份原样副本；锁文件等失败直接中止。
    const backupRoot = path.join(layout.migrationsDir, `v2-${stamp}`)
    try { copyRecursive(oldRoot, backupRoot) }
    catch (error) { throw new Error(`迁移前完整备份失败（可能有文件正被 Office 等程序占用）：${error.message}。旧数据未改动。`) }

    // 2. 唯一事实源原样复制，不做任何内容改写。
    fs.copyFileSync(legacyLayout.profilePath, layout.profilePath, fs.constants.COPYFILE_EXCL)
    fs.copyFileSync(legacyLayout.materialPath, layout.materialPath, fs.constants.COPYFILE_EXCL)
    if (isDirectory(legacyLayout.photoDir)) copyIfExists(legacyLayout.photoDir, layout.photoDir)
    const backupCount = copyContents(legacyLayout.backupsDir, layout.backupLibraryDir)

    // 3. 任务与成品进入各自的投递记录。
    const used = new Set()
    const matchedOutputs = new Set()
    const archiveLegacy = path.join(layout.archiveDir, '旧版资料')
    let taskCount = 0
    if (isDirectory(legacyLayout.tasksDir)) {
      for (const entry of fs.readdirSync(legacyLayout.tasksDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const oldTaskDir = path.join(legacyLayout.tasksDir, entry.name)
        let task
        try { task = JSON.parse(fs.readFileSync(path.join(oldTaskDir, 'task.json'), 'utf8')) }
        catch { copyIfExists(oldTaskDir, path.join(archiveLegacy, '无法读取的生成任务', entry.name)); warnings.push(`无法读取旧任务 ${entry.name}，已归入旧版资料存档。`); continue }
        const id = typeof task.id === 'string' ? task.id : entry.name
        const recordFolder = makeRecordFolderName({ createdAt: task.createdAt, id, company: task.company || '未知公司', role: task.role || '未知岗位' }, used)
        const newTaskDir = path.join(layout.recordsDir, recordFolder)
        fs.mkdirSync(newTaskDir, { recursive: true })
        for (const file of ['selection.json', 'resume.html']) if (isFile(path.join(oldTaskDir, file))) fs.copyFileSync(path.join(oldTaskDir, file), path.join(newTaskDir, file))
        let hasFinal = false
        if (task.status === 'done') {
          const oldFinal = task.outputName ? path.join(legacyLayout.outputDir, path.basename(String(task.outputName))) : ''
          const sourcePdf = oldFinal && isFile(oldFinal) ? oldFinal : (isFile(path.join(oldTaskDir, 'resume.pdf')) ? path.join(oldTaskDir, 'resume.pdf') : '')
          if (sourcePdf) {
            fs.copyFileSync(sourcePdf, path.join(newTaskDir, 'resume.pdf'))
            hasFinal = true
            if (oldFinal && sourcePdf === oldFinal) matchedOutputs.add(path.basename(oldFinal).toLowerCase())
          } else warnings.push(`旧任务 ${id} 标记为已完成，但没有找到对应 PDF；选材与 HTML 已保留。`)
        }
        const next = { ...task, id, layoutVersion: LAYOUT_VERSION, recordFolder, outputFile: 'resume.pdf', migratedFrom: 'v2', migratedAt: nowIso(), profileRevision: profile.revision ?? 0, materialRevision: material.revision ?? 0 }
        delete next.profilePath; delete next.materialPath; delete next.outputPath; delete next.backupPath; delete next.outputDir
        next.hasOutput = hasFinal
        writeJsonAtomic(path.join(newTaskDir, 'task.json'), next)
        taskCount += 1
      }
    }

    // 4. 历史资料只归档，不作为新工作区的事实或生成输入。
    for (const name of ['原简历夹', '简历word版', '面试准备']) copyIfExists(path.join(oldRoot, name), path.join(archiveLegacy, name))
    let archivedOutputs = 0
    if (isDirectory(legacyLayout.outputDir)) {
      for (const entry of fs.readdirSync(legacyLayout.outputDir, { withFileTypes: true })) {
        if (entry.isFile() && matchedOutputs.has(entry.name.toLowerCase())) continue
        fs.mkdirSync(path.join(archiveLegacy, '修改后简历夹'), { recursive: true })
        copyRecursive(path.join(legacyLayout.outputDir, entry.name), path.join(archiveLegacy, '修改后简历夹', entry.name))
        archivedOutputs += 1
      }
    }
    let modifiedAgents = false
    const oldAgents = path.join(oldRoot, 'AGENTS.md')
    if (isFile(oldAgents)) {
      const known = hashFile(oldAgents) === KNOWN_V2_AGENTS_SHA256
      modifiedAgents = !known
      fs.mkdirSync(layout.archiveDir, { recursive: true })
      const target = path.join(layout.archiveDir, known ? '旧版-AGENTS.md' : '旧版-AGENTS-用户修改版.md')
      fs.copyFileSync(oldAgents, target)
      if (!known) warnings.push('旧版 AGENTS.md 与插件生成时的内容不同：原文已存入归档，新工作区不加载；如它是你的个人写作偏好，可自行放到新根目录。')
    }
    if (isFile(legacyLayout.guidePath)) { fs.mkdirSync(archiveLegacy, { recursive: true }); fs.copyFileSync(legacyLayout.guidePath, path.join(archiveLegacy, '使用说明-v2.md')) }
    bootstrapV3(layout, templatesDir) // 只补使用说明；两份事实源已经存在，不会写模板

    // 5. 校验后再写状态，最后一次性改名成正式根目录。
    if (hashFile(layout.profilePath) !== oldProfileHash || hashFile(layout.materialPath) !== oldMaterialHash) throw new Error('迁移校验失败：复制后的事实库哈希与原文件不一致。')
    readJson(layout.profilePath, '迁移后的个人信息'); readJson(layout.materialPath, '迁移后的职业素材库')
    const now = nowIso()
    let state = fs.existsSync(layout.statePath) ? JSON.parse(fs.readFileSync(layout.statePath, 'utf8')) : { schemaVersion: STATE_SCHEMA_VERSION, layoutVersion: LAYOUT_VERSION, templateVersion: TEMPLATE_VERSION, title: layout.title, workspaceId: null, workspaceTitle: layout.title }
    state = {
      ...state, schemaVersion: STATE_SCHEMA_VERSION, layoutVersion: LAYOUT_VERSION, templateVersion: TEMPLATE_VERSION,
      initializedAt: state.initializedAt || now, updatedAt: now, workspaceId: null, workspaceTitle: layout.title,
      migration: { fromRoot: oldRoot, fromLayout: 2, migratedAt: now, backupRelative: path.relative(layout.root, backupRoot), taskCount, backupEntries: backupCount, archivedOutputs, modifiedAgents, profileRevision: profile.revision ?? 0, materialRevision: material.revision ?? 0, warnings },
    }
    writeJsonAtomic(layout.statePath, state)
    ensureRootMarker(layout)
    fs.renameSync(stagingRoot, finalRoot)
    const canonicalRoot = canonicalPath(finalRoot)
    return { layout: createLayout(canonicalRoot, 'v3'), state: { ...state, migration: { ...state.migration, fromRoot: canonicalPath(oldRoot) } }, oldRoot: canonicalPath(oldRoot), summary: { taskCount, backupEntries: backupCount, archivedOutputs, modifiedAgents, warnings } }
  } catch (error) {
    if (layout && fs.existsSync(stagingRoot)) { try { fs.rmSync(stagingRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }) } catch { /* 暂存目录留给人工检查，不影响旧数据 */ } }
    throw error
  }
}
