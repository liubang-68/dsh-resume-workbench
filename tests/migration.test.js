import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_ROOT_NAME, createLayout, isDirectory, hashFile, readState, locateStartup } from '../lib/layout.js'
import { migrateLegacyFiles } from '../lib/migrate.js'

const TEMPLATES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates')
// Resolve Windows 8.3 aliases so expected paths are comparable with canonical runtime paths.
function tempDir(t) { const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-migrate-'))); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }
function writeJson(file, value) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`) }

function fixture(t) {
  const desktop = tempDir(t); const oldRoot = path.join(desktop, '简历夹'); const oldWork = path.join(oldRoot, '简历工作台')
  const profile = { schemaVersion: 2, title: '个人信息', basics: { name: { value: '测试用户', show: true, sources: ['manual'] }, phone: { value: '13800000000', show: true, sources: ['manual'] }, photo: '简历工作台/照片/证件照.jpg', showPhoto: true }, education: [], credentials: [], honors: [], conflicts: [], revision: 7, updatedAt: '2026-12-25T00:00:00.000Z' }
  const material = { schemaVersion: 2, title: '职业素材库', revision: 9, updatedAt: '2026-12-25T00:00:00.000Z', sources: {}, skills: [], abilities: [], projects: [], experiences: [], conflicts: [] }
  writeJson(path.join(oldWork, '个人信息.json'), profile); writeJson(path.join(oldWork, '职业素材库.json'), material)
  fs.mkdirSync(path.join(oldWork, '照片'), { recursive: true }); fs.writeFileSync(path.join(oldWork, '照片', '证件照.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
  fs.mkdirSync(path.join(oldWork, '备份'), { recursive: true }); fs.writeFileSync(path.join(oldWork, '备份', '职业素材库.上一版.json'), '{"old":true}\n')
  fs.writeFileSync(path.join(oldWork, '使用说明.md'), '# 旧说明\n')
  fs.writeFileSync(path.join(oldRoot, 'AGENTS.md'), '# 用户改过的旧规则\n')
  fs.mkdirSync(path.join(oldRoot, '原简历夹'), { recursive: true }); fs.writeFileSync(path.join(oldRoot, '原简历夹', '旧简历.pdf'), 'old-source')
  fs.mkdirSync(path.join(oldRoot, '修改后简历夹'), { recursive: true }); fs.writeFileSync(path.join(oldRoot, '修改后简历夹', '手工旧成品.md'), 'old-done')
  const doneId = 'rw-20261225-120000-abcd', failedId = 'rw-20261225-130000-beef'
  const doneDir = path.join(oldWork, '生成任务', doneId); const failedDir = path.join(oldWork, '生成任务', failedId)
  const doneName = '测试用户_后端工程师_13800000000_示例公司.pdf'; const doneOut = path.join(oldRoot, '修改后简历夹', doneName)
  fs.writeFileSync(doneOut, 'FINAL-PDF-BYTES')
  const done = { schemaVersion: 2, id: doneId, createdAt: '2026-12-25T04:00:00.000Z', updatedAt: '2026-12-25T04:10:00.000Z', status: 'done', role: '后端工程师', company: '示例公司', jd: '负责服务端开发与测试，要求熟悉数据结构与数据库。', profilePath: path.join(oldWork, '个人信息.json'), materialPath: path.join(oldWork, '职业素材库.json'), outputName: doneName, outputPath: doneOut, backupPath: '', note: 'done', validation: { pages: 1, chars: 300 }, selection: { requirements: [], projects: [], skills: [] }, completedAt: '2026-12-25T04:10:00.000Z', events: [] }
  writeJson(path.join(doneDir, 'task.json'), done); fs.writeFileSync(path.join(doneDir, 'resume.html'), '<html>done</html>'); writeJson(path.join(doneDir, 'selection.json'), done.selection); fs.writeFileSync(path.join(doneDir, 'resume.pdf'), 'FINAL-PDF-BYTES')
  const failed = { ...done, id: failedId, createdAt: '2026-12-25T05:00:00.000Z', status: 'failed', role: '测试岗位', company: '另一公司', outputName: '另一名字.pdf', outputPath: path.join(oldRoot, '修改后简历夹', '另一名字.pdf'), note: '页数超限', selection: null, validation: null }
  writeJson(path.join(failedDir, 'task.json'), failed); fs.writeFileSync(path.join(failedDir, 'resume.html'), '<html>draft</html>'); fs.writeFileSync(path.join(failedDir, 'resume.pdf'), 'DRAFT-NOT-DELIVERED')
  return { desktop, oldRoot, oldWork, profile, material, doneId, failedId, doneOut, oldProfileHash: hashFile(path.join(oldWork, '个人信息.json')), oldMaterialHash: hashFile(path.join(oldWork, '职业素材库.json')), doneHash: hashFile(doneOut) }
}

test('v2 显式迁移：事实原样、成品归位、历史归档、旧根不改、失败不搬半成品', t => {
  const f = fixture(t); const legacyLayout = createLayout(f.oldRoot, 'v2')
  assert.equal(locateStartup({ desktopDir: f.desktop }).mode, 'v2')
  const result = migrateLegacyFiles({ legacyLayout, templatesDir: TEMPLATES })
  const newRoot = path.join(f.desktop, DEFAULT_ROOT_NAME); const layout = result.layout
  assert.equal(layout.root, fs.realpathSync.native(newRoot)); assert.equal(isDirectory(newRoot), true)
  assert.equal(fs.existsSync(f.oldRoot), true); assert.equal(hashFile(path.join(f.oldWork, '个人信息.json')), f.oldProfileHash); assert.equal(fs.existsSync(f.doneOut), true)
  assert.equal(hashFile(layout.profilePath), f.oldProfileHash); assert.equal(hashFile(layout.materialPath), f.oldMaterialHash)
  assert.equal(fs.readFileSync(path.join(layout.photoDir, '证件照.jpg')).length, 4)
  assert.equal(fs.existsSync(path.join(layout.backupLibraryDir, '职业素材库.上一版.json')), true)
  for (const name of ['AGENTS.md', '修改后简历夹', '原简历夹']) assert.equal(fs.existsSync(path.join(newRoot, name)), false)
  assert.equal(fs.existsSync(path.join(newRoot, '简历工作台')), false)
  assert.equal(fs.readFileSync(layout.guidePath, 'utf8').includes('生成规则随插件发布'), true)
  const state = readState(layout)
  assert.equal(state.layoutVersion, 3); assert.equal(state.workspaceId, null); assert.equal(state.migration.fromLayout, 2); assert.equal(state.migration.modifiedAgents, true)
  assert.equal(state.migration.warnings.some(w => w.includes('AGENTS.md')), true); assert.equal(state.migration.taskCount, 2)
  const backupEntries = fs.readdirSync(path.join(layout.backupsDir, '迁移')); assert.equal(backupEntries.length, 1)
  const backupRoot = path.join(layout.backupsDir, '迁移', backupEntries[0])
  assert.equal(fs.readFileSync(path.join(backupRoot, '简历工作台', '个人信息.json'), 'utf8'), fs.readFileSync(path.join(f.oldWork, '个人信息.json'), 'utf8'))
  assert.equal(fs.readFileSync(path.join(backupRoot, 'AGENTS.md'), 'utf8'), '# 用户改过的旧规则\n')
  const records = fs.readdirSync(layout.recordsDir); assert.equal(records.length, 2)
  let doneFolder; let failedFolder
  for (const folder of records) { const task = JSON.parse(fs.readFileSync(path.join(layout.recordsDir, folder, 'task.json'), 'utf8')); if (task.id === f.doneId) doneFolder = folder; if (task.id === f.failedId) failedFolder = folder }
  assert.match(doneFolder, /^2026-12-25_示例公司_后端工程师_[a-z0-9]+$/); assert.equal(doneFolder.includes('13800000000'), false)
  const doneDir = path.join(layout.recordsDir, doneFolder); const doneTask = JSON.parse(fs.readFileSync(path.join(doneDir, 'task.json'), 'utf8'))
  assert.equal(hashFile(path.join(doneDir, 'resume.pdf')), f.doneHash); assert.equal(doneTask.migratedFrom, 'v2'); assert.equal(doneTask.layoutVersion, 3); assert.equal(doneTask.id, f.doneId); assert.equal(doneTask.outputName, '测试用户_后端工程师_13800000000_示例公司.pdf')
  for (const key of ['profilePath', 'materialPath', 'outputPath', 'backupPath', 'outputDir']) assert.equal(key in doneTask, false)
  assert.equal(fs.existsSync(path.join(doneDir, 'selection.json')), true); assert.equal(fs.existsSync(path.join(doneDir, 'resume.html')), true)
  const failedTask = JSON.parse(fs.readFileSync(path.join(layout.recordsDir, failedFolder, 'task.json'), 'utf8')); assert.equal(failedTask.status, 'failed'); assert.equal(failedTask.hasOutput, false)
  assert.equal(fs.existsSync(path.join(layout.recordsDir, failedFolder, 'resume.pdf')), false)
  const archive = path.join(layout.archiveDir, '旧版资料')
  assert.equal(fs.readFileSync(path.join(archive, '修改后简历夹', '手工旧成品.md'), 'utf8'), 'old-done')
  assert.equal(fs.existsSync(path.join(archive, '修改后简历夹', '测试用户_后端工程师_13800000000_示例公司.pdf')), false)
  assert.equal(fs.readFileSync(path.join(archive, '原简历夹', '旧简历.pdf'), 'utf8'), 'old-source')
  assert.equal(fs.existsSync(path.join(layout.archiveDir, '旧版-AGENTS-用户修改版.md')), true)
  assert.equal(fs.existsSync(path.join(archive, '使用说明-v2.md')), true)
  assert.equal(fs.readdirSync(f.desktop).some(name => name.includes('迁移中')), false)
  assert.equal(locateStartup({ desktopDir: f.desktop }).mode, 'v3')
  assert.throws(() => migrateLegacyFiles({ legacyLayout, templatesDir: TEMPLATES }), /目标目录已经存在/)
})

test('旧事实库不合法或目标已存在时中止且不改动旧数据', t => {
  const f = fixture(t); const legacyLayout = createLayout(f.oldRoot, 'v2')
  fs.writeFileSync(legacyLayout.profilePath, '{ broken json')
  const before = fs.readFileSync(legacyLayout.profilePath, 'utf8')
  assert.throws(() => migrateLegacyFiles({ legacyLayout, templatesDir: TEMPLATES }), /旧版个人信息无法读取/)
  assert.equal(fs.readFileSync(legacyLayout.profilePath, 'utf8'), before)
  assert.equal(fs.existsSync(path.join(f.desktop, DEFAULT_ROOT_NAME)), false)
  assert.equal(fs.readdirSync(f.desktop).some(name => name.includes('迁移中')), false)
})
