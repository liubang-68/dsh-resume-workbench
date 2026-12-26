import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_ROOT_NAME, LAYOUT_VERSION, resolveDesktopDir, locateStartup, createLayout,
  bootstrapV3, readState, updateState, isLegacyWorkspace,
} from '../lib/layout.js'
import { buildOutputName, makeRecordFolderName, basicValue } from '../lib/naming.js'

const TEMPLATES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates')
// Resolve Windows 8.3 aliases such as RUNNER~1 so expectations match production's canonical paths.
function tempDir(t) { const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-layout-'))); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }

test('桌面解析使用 Windows 已知文件夹并接受中文重定向路径', t => {
  const base = tempDir(t); const desktop = path.join(base, 'OneDrive', '桌面 中文'); fs.mkdirSync(desktop, { recursive: true })
  const spawn = () => ({ status: 0, stdout: `\uFEFF${desktop}\r\n` })
  assert.equal(resolveDesktopDir({ platform: 'win32', spawn, env: {} }), fs.realpathSync.native(desktop))
  assert.throws(() => resolveDesktopDir({ platform: 'linux', env: {} }), /只支持 Windows/)
})

test('全新安装定位到桌面的我的简历工作台，不落到插件包目录', t => {
  const desktop = tempDir(t)
  const located = locateStartup({ desktopDir: desktop })
  assert.equal(located.mode, 'v3'); assert.equal(located.existing, false)
  assert.equal(located.root, path.join(desktop, DEFAULT_ROOT_NAME))
})

test('已有旧版简历夹时保持 v2，不擅自创建新根；新旧并存时选 v3', t => {
  const desktop = tempDir(t); const legacy = path.join(desktop, '简历夹'); fs.mkdirSync(path.join(legacy, '简历工作台'), { recursive: true })
  fs.writeFileSync(path.join(legacy, '简历工作台', '个人信息.json'), '{}')
  const found = locateStartup({ desktopDir: desktop })
  assert.equal(found.mode, 'v2'); assert.equal(found.root, legacy)
  assert.equal(fs.existsSync(path.join(desktop, DEFAULT_ROOT_NAME)), false)
  assert.equal(isLegacyWorkspace(legacy), true)
  fs.mkdirSync(path.join(desktop, DEFAULT_ROOT_NAME))
  assert.equal(locateStartup({ desktopDir: desktop }).mode, 'v3')
})

test('bootstrapV3 只补缺、模板合法且不生成 AGENTS.md 或个人数据', t => {
  const desktop = tempDir(t); const root = path.join(desktop, DEFAULT_ROOT_NAME); const layout = createLayout(root, 'v3')
  const first = bootstrapV3(layout, TEMPLATES)
  assert.equal(first.initialized, true)
  assert.deepEqual(new Set(first.seeded), new Set(['个人信息.json', '职业素材库.json', '使用说明.md']))
  for (const dir of [layout.root, layout.libraryDir, layout.recordsDir, layout.workbenchDir, layout.backupsDir, layout.backupLibraryDir]) assert.equal(fs.statSync(dir).isDirectory(), true)
  assert.equal(fs.existsSync(layout.photoDir), false)
  for (const forbidden of ['AGENTS.md', '原简历夹', '修改后简历夹']) assert.equal(fs.existsSync(path.join(root, forbidden)), false)
  const profile = JSON.parse(fs.readFileSync(layout.profilePath, 'utf8')); const material = JSON.parse(fs.readFileSync(layout.materialPath, 'utf8'))
  assert.equal(profile.schemaVersion, 2); assert.deepEqual(profile.education, []); assert.deepEqual(profile.credentials, []); assert.deepEqual(profile.honors, []); assert.equal(profile.basics.showPhoto, false); assert.equal(basicValue(profile, 'name'), '')
  assert.equal(material.schemaVersion, 2); assert.deepEqual(material.skills, []); assert.deepEqual(material.abilities, []); assert.deepEqual(material.projects, []); assert.deepEqual(material.experiences, [])
  const state = readState(layout); assert.equal(state.layoutVersion, LAYOUT_VERSION); assert.equal(state.workspaceId, null); assert.equal(state.title, DEFAULT_ROOT_NAME)
  const mark = JSON.stringify(profile); fs.writeFileSync(layout.profilePath, mark)
  const second = bootstrapV3(layout, TEMPLATES)
  assert.equal(second.initialized, false); assert.equal(fs.readFileSync(layout.profilePath, 'utf8'), mark)
  fs.rmSync(layout.profilePath)
  bootstrapV3(layout, TEMPLATES)
  assert.equal(fs.existsSync(layout.profilePath), false, '已初始化后删除 JSON 不得自动灌入空白模板')
  const next = updateState(layout, { workspaceId: 'ws-test' }); assert.equal(next.workspaceId, 'ws-test'); assert.equal(readState(layout).workspaceId, 'ws-test')
})

test('输出显示名和记录目录名来自当前输入，均不含写死的个人身份', t => {
  const profile = { basics: { name: { value: '测试用户', show: true }, phone: { value: '13800000000', show: true } } }
  assert.equal(buildOutputName(profile, '软件工程师', '示例公司'), '测试用户_软件工程师_13800000000_示例公司.pdf')
  assert.throws(() => buildOutputName({ basics: { name: { value: '' } } }, '岗位', '公司'), /填写姓名/)
  const used = new Set(); const folder = makeRecordFolderName({ createdAt: '2026-12-25T12:30:00.000Z', id: 'rw-20261225-203000-abcd', company: '示例/公司', role: '后端:工程师', }, used)
  assert.match(folder, /^2026-12-25_示例_公司_后端_工程师_[a-z0-9]+$/i)
  assert.equal(folder.includes('13800000000'), false)
  assert.notEqual(makeRecordFolderName({ createdAt: '2026-12-25T12:30:00.000Z', id: 'rw-20261225-203000-abcd', company: '示例/公司', role: '后端:工程师' }, used), folder)
})
