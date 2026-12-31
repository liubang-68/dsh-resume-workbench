import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

// The packed program, license notices, documentation and blank templates are
// deliberately enumerated. A new runtime asset must be added here and reviewed.
const EXPECTED_PACKED_FILES = [
  'LICENSE',
  'README.md',
  'client.js',
  'cordis.patch.yml',
  'docs/DETAIL.md',
  'docs/PROFICIENCY.md',
  'icon.svg',
  'index.js',
  'lib/capabilities.js',
  'lib/editing.js',
  'lib/layout.js',
  'lib/migrate.js',
  'lib/naming.js',
  'lib/pdf-delivery.js',
  'lib/pdf-validator.js',
  'lib/proficiency.js',
  'lib/root-guard.js',
  'lib/rules.js',
  'lib/vendor/pdfjs/LICENSE',
  'lib/vendor/pdfjs/README.md',
  'lib/vendor/pdfjs/pdf.min.mjs',
  'lib/vendor/pdfjs/pdf.worker.min.mjs',
  'locale/en.json',
  'locale/zh.json',
  'package.json',
  'templates/material.blank.json',
  'templates/profile.blank.json',
  'templates/使用说明.md',
].sort()

assert.equal(pkg.name, '@liubang-68/dsh-resume-workbench', 'npm 发布身份必须是公开且唯一的 scope 包名')
assert.match(pkg.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?$/, '版本应为合法的稳定或预发布 semver')
assert.equal(pkg.private, undefined, '私有包不能发布')
assert.deepEqual(pkg.publishConfig, { access: 'public' }, 'scoped 包必须显式公开发布')
assert.equal(pkg.license, 'MIT')
assert.deepEqual(pkg.os, ['win32'], '正式包仍只支持 Windows')
assert.equal(pkg.engines?.dsh, '^0.3.0-rc.5', '不得静默改变 DSH 兼容范围')
assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
assert.deepEqual(Object.keys(pkg.exports || {}).sort(), ['.', './client', './icon', './locale/*.json'].sort())

for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
  assert.ok(!pkg[field] || Object.keys(pkg[field]).length === 0, `${field} 不得增加运行时依赖`)
}
for (const name of Object.keys(pkg.scripts || {})) {
  assert.ok(!/^(pre|post)?(install|prepare|publish|pack|version)$/.test(name), `包生命周期脚本需要单独安全评审：${name}`)
}

const patch = fs.readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8')
assert.match(patch, /^\s*-\s+id:\s+resume-workbench\s*$/m, '稳定插件行 id 不得随包名变化')
assert.match(patch, /^\s*name:\s+'@liubang-68\/dsh-resume-workbench'\s*$/m, '补丁必须引用公开包名')

const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
assert.match(client, /^\s*id:\s+'@liubang-68\/dsh-resume-workbench'/m, '客户端模块身份必须与公开包名一致')
for (const [file, token] of [
  ['lib/root-guard.js', "'dsh-resume-workbench-root'"],
  ['lib/root-guard.js', "'dsh-resume-workbench-location'"],
  ['lib/capabilities.js', "'dsh-resume-workbench-compat'"],
]) {
  assert.ok(fs.readFileSync(path.join(ROOT, file), 'utf8').includes(token), `数据归属标识不得随包名变化：${token}`)
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const packed = spawnSync(npm, ['pack', '--dry-run', '--json', '--ignore-scripts'], {
  cwd: ROOT,
  encoding: 'utf8',
  shell: process.platform === 'win32',
  env: { ...process.env, npm_config_ignore_scripts: 'true' },
})
assert.equal(packed.status, 0, `npm pack 试算失败：${packed.stderr || packed.error?.message || '未知错误'}`)
let report
try {
  report = JSON.parse(packed.stdout)[0]
} catch {
  throw new Error(`npm pack 没有返回可解析的 JSON：${packed.stdout.slice(0, 300)}`)
}

assert.equal(report.name, pkg.name)
assert.equal(report.version, pkg.version)
const actual = report.files.map(file => file.path).sort()
assert.deepEqual(actual, EXPECTED_PACKED_FILES, '实际打包内容与已评审的白名单不一致')
assert.ok(report.size > 0 && report.unpackedSize >= report.size, '打包体积统计异常')
for (const file of actual) {
  assert.ok(!/(^|\/)(?:tests|scripts|release|node_modules|\.github|\.git)(\/|$)|\.tgz$/i.test(file), `禁止入包的文件：${file}`)
}

console.log(`npm 包校验通过：${report.name}@${report.version}，${report.entryCount} 个文件，压缩 ${report.size} 字节，解压 ${report.unpackedSize} 字节。`)
