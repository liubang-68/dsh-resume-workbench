import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8')

test('npm 包使用公开 scope 身份，保留既有运行入口和平台边界', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@liubang-68/dsh-resume-workbench')
  assert.equal(pkg.private, undefined)
  assert.deepEqual(pkg.publishConfig, { access: 'public' })
  assert.equal(pkg.license, 'MIT')
  assert.deepEqual(pkg.os, ['win32'])
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.5')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.optionalDependencies, undefined)
  assert.equal(pkg.peerDependencies, undefined)
  for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/zh.json', 'locale/en.json', 'templates/profile.blank.json', 'templates/material.blank.json', 'lib/vendor/pdfjs/pdf.min.mjs', 'lib/vendor/pdfjs/pdf.worker.min.mjs']) {
    assert.equal(fs.existsSync(path.join(ROOT, entry)), true, `缺少运行入口或资源：${entry}`)
  }
  for (const name of Object.keys(pkg.scripts)) {
    assert.ok(!/^(pre|post)?(install|prepare|publish|pack|version)$/.test(name))
  }
})

test('包名、补丁名和客户端模块名一致；内部插件与数据身份保持稳定', () => {
  const pkg = JSON.parse(read('package.json'))
  const patch = read('cordis.patch.yml')
  assert.match(patch, /^\s*-\s+id:\s+resume-workbench\s*$/m)
  assert.ok(patch.includes(`name: '${pkg.name}'`))
  const client = read('client.js')
  assert.ok(client.includes(`id: '${pkg.name}'`))
  assert.match(read('index.js'), /export const name = 'resume-workbench'/)
  assert.match(read('index.js'), /name: 'resume-workbench', description: '简历工作台/)
  assert.match(client, /const PANEL_ID = 'resume-workbench'/)
  assert.match(client, /const STORE_KEY = 'rw\.lastSessionId'/)
  assert.match(client, /const STAR_INVITE_KEY = 'rw\.githubStar\.v1'/)
})

test('资料归属与位置配置标识不随 npm 包名改变', () => {
  const guard = read('lib/root-guard.js')
  assert.match(guard, /ROOT_MARKER_KIND = 'dsh-resume-workbench-root'/)
  assert.match(guard, /ROOT_LOCATION_KIND = 'dsh-resume-workbench-location'/)
  assert.ok(guard.includes("'root-location.json'"))
  const capabilities = read('lib/capabilities.js')
  assert.match(capabilities, /CAPABILITY_CONFIG_KIND = 'dsh-resume-workbench-compat'/)
  assert.ok(capabilities.includes("'capabilities.json'"))
  assert.ok(read('lib/layout.js').includes("'归属标识.json'"))
  assert.ok(read('README.md').includes('不会删除桌面上的简历资料'))
})

test('发布说明解释 npm 主分发、旧包替换与个人资料边界', () => {
  const readme = read('README.md')
  assert.ok(readme.includes('https://www.npmjs.com/package/@liubang-68/dsh-resume-workbench'))
  assert.ok(readme.includes('@liubang-68/dsh-resume-workbench'))
  assert.ok(readme.includes('@local/dsh-resume-workbench'))
  assert.ok(readme.includes('不要同时启用旧、新包名'))
  assert.ok(readme.includes('npm run verify:package'))
  assert.equal(fs.existsSync(path.join(ROOT, 'docs/RELEASING.md')), true)
})
