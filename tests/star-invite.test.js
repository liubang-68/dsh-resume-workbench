import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const clientPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js')
const source = fs.readFileSync(clientPath, 'utf8')

function loadHelpers(localStorage) {
  let definition
  const window = {
    __ModuleLoader__: { load(value) { definition = value } },
    localStorage: localStorage || { getItem() { return null }, setItem() {} },
  }
  vm.runInNewContext(source, { window, TextEncoder, btoa, setTimeout, clearTimeout })
  assert.equal(definition.id, '@liubang-68/dsh-resume-workbench')
  const reactStub = { createElement() {}, useState() {}, useEffect() {}, useRef() {} }
  const plugin = definition.factory(name => {
    if (name === 'react') return reactStub
    throw new Error(`unexpected client dependency: ${name}`)
  })
  return plugin.__test
}

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null },
    setItem(key, value) { values.set(key, String(value)) },
  }
}

test('Star 邀请指向公开仓库，使用独立的本机偏好键', () => {
  const helpers = loadHelpers()
  assert.equal(helpers.REPO_URL, 'https://github.com/liubang-68/dsh-resume-workbench')
  assert.equal(helpers.STAR_INVITE_KEY, 'rw.githubStar.v1')
  assert.notEqual(helpers.STAR_INVITE_KEY, 'rw.lastSessionId')
})

test('首次使用显示邀请，已访问或已隐藏的状态可以被记住', () => {
  const storage = createStorage()
  const helpers = loadHelpers(storage)
  assert.equal(helpers.readStarInviteState(), 'invite')
  assert.equal(helpers.writeStarInviteState('compact'), true)
  assert.equal(storage.values.get(helpers.STAR_INVITE_KEY), 'compact')
  assert.equal(helpers.readStarInviteState(), 'compact')
  assert.equal(helpers.writeStarInviteState('hidden'), true)
  assert.equal(storage.values.get(helpers.STAR_INVITE_KEY), 'hidden')
  assert.equal(helpers.readStarInviteState(), 'hidden')
})

test('未知或损坏的偏好值不会隐藏邀请，也不会写入非法状态', () => {
  const storage = createStorage({ 'rw.githubStar.v1': 'surprise' })
  const helpers = loadHelpers(storage)
  assert.equal(helpers.readStarInviteState(), 'invite')
  assert.equal(helpers.writeStarInviteState('visible'), false)
  assert.equal(storage.values.get(helpers.STAR_INVITE_KEY), 'surprise')
})

test('本机存储不可用时仍可显示邀请，关闭或点击不会影响核心功能', () => {
  const throwing = { getItem() { throw new Error('storage blocked') }, setItem() { throw new Error('quota exceeded') } }
  const helpers = loadHelpers(throwing)
  assert.equal(helpers.readStarInviteState(), 'invite')
  assert.equal(helpers.writeStarInviteState('hidden'), false)
})

test('Star 邀请是可访问的外链和独立按钮，不调用 GitHub API 或自动点星', () => {
  for (const marker of [
    "const REPO_URL = 'https://github.com/liubang-68/dsh-resume-workbench'",
    "const STAR_INVITE_KEY = 'rw.githubStar.v1'",
    "className: 'rw-star-invite'", "className: 'rw-star-link'", "onClick: onVisit",
    "target: '_blank', rel: 'noopener noreferrer'",
    "'aria-label': '去 GitHub 为简历工作台点 Star（在新窗口打开）'",
    "className: 'rw-star-dismiss'", "onClick: onDismiss",
    "'aria-label': '不再显示 GitHub Star 邀请'",
    "className: 'rw-star-compact'", "'aria-label': '隐藏 GitHub 链接'",
    "onVisit: () => updateStarInvite('compact')", "onDismiss: () => updateStarInvite('hidden')",
    'useState(readStarInviteState)', 'writeStarInviteState(value)',
  ]) assert.ok(source.includes(marker), `缺少 Star 邀请标记：${marker}`)
  assert.equal((source.match(/target: '_blank', rel: 'noopener noreferrer'/g) || []).length, 2, '普通邀请和收起后的链接都应安全地在新窗口打开')
  assert.equal(source.includes('api.github.com'), false, '不应读取或修改 GitHub 账号数据')
  assert.equal(/fetch\(|XMLHttpRequest|navigator\.sendBeacon/.test(source), false, '邀请不应额外发起网络请求')
})
