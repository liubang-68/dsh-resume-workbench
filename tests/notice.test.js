import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const clientPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js')
const source = fs.readFileSync(clientPath, 'utf8')

function loadTestHelpers() {
  let definition
  const window = {
    __ModuleLoader__: { load(value) { definition = value } },
    localStorage: { getItem() { return null }, setItem() {} },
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

function createClock() {
  let current = 0
  let nextId = 1
  const tasks = new Map()
  return {
    now: () => current,
    schedule(fn, delay) {
      const id = nextId++
      tasks.set(id, { at: current + delay, fn })
      return id
    },
    cancel(id) { tasks.delete(id) },
    advance(ms) {
      const target = current + ms
      while (true) {
        let chosenId = null
        let chosen = null
        for (const [id, task] of tasks) {
          if (task.at <= target && (!chosen || task.at < chosen.at || (task.at === chosen.at && id < chosenId))) { chosenId = id; chosen = task }
        }
        if (!chosen) break
        tasks.delete(chosenId)
        current = chosen.at
        chosen.fn()
      }
      current = target
    },
    pending: () => tasks.size,
  }
}

function createTimer() {
  const { createNoticeTimer } = loadTestHelpers()
  const clock = createClock()
  const expired = []
  const timer = createNoticeTimer({
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    onExpire: id => expired.push(id),
  })
  return { timer, clock, expired }
}

test('成功回执按文案长度使用 4 秒或 5 秒时限', () => {
  const { successNoticeMs, TOAST_SHORT_MS, TOAST_LONG_MS } = loadTestHelpers()
  assert.equal(TOAST_SHORT_MS, 4000)
  assert.equal(TOAST_LONG_MS, 5000)
  assert.equal(successNoticeMs('技能修改已保存，上一版已备份。'), 4000)
  assert.equal(successNoticeMs('好'.repeat(60)), 4000)
  assert.equal(successNoticeMs('好'.repeat(61)), 5000)
  assert.equal(successNoticeMs('😀'.repeat(61)), 5000, '按字符而不是 UTF-16 码元计数')
})

test('回执到时只清除自己，清除后不会再触发', () => {
  const { timer, clock, expired } = createTimer()
  timer.arm(1, 4000)
  clock.advance(3999)
  assert.deepEqual(expired, [])
  assert.equal(clock.pending(), 1)
  clock.advance(1)
  assert.deepEqual(expired, [1])
  assert.equal(clock.pending(), 0)
  clock.advance(10000)
  assert.deepEqual(expired, [1], '旧回执的计时器不得重复触发')
})

test('新回执替换旧回执并重新计时，旧计时器不能清除新回执', () => {
  const { timer, clock, expired } = createTimer()
  timer.arm(1, 4000)
  clock.advance(3000)
  timer.arm(2, 5000)
  clock.advance(4000)
  assert.deepEqual(expired, [], '旧回执的剩余时间不应影响新回执')
  assert.equal(clock.pending(), 1)
  clock.advance(999)
  assert.deepEqual(expired, [])
  clock.advance(1)
  assert.deepEqual(expired, [2])
})

test('手动关闭或清空后不再触发，新回执仍可正常计时', () => {
  const { timer, clock, expired } = createTimer()
  timer.arm(1, 4000)
  clock.advance(1000)
  timer.clear()
  clock.advance(10000)
  assert.deepEqual(expired, [])
  assert.equal(clock.pending(), 0)
  timer.arm(2, 5000)
  clock.advance(5000)
  assert.deepEqual(expired, [2])
  timer.arm(3, 5000)
  timer.dispose()
  clock.advance(5000)
  assert.deepEqual(expired, [2])
})

test('悬停或聚焦时暂停倒计时，离开后只走剩余时间', () => {
  const { timer, clock, expired } = createTimer()
  timer.arm(1, 4000)
  clock.advance(1000)
  timer.pause('hover')
  clock.advance(10000)
  assert.deepEqual(expired, [])
  timer.resume('hover')
  clock.advance(2999)
  assert.deepEqual(expired, [])
  clock.advance(1)
  assert.deepEqual(expired, [1])

  timer.arm(2, 5000)
  clock.advance(1500)
  timer.pause('focus')
  timer.pause('hover')
  timer.resume('hover')
  clock.advance(10000)
  assert.deepEqual(expired, [1], '仍被键盘焦点停住时，鼠标离开不能恢复计时')
  timer.resume('focus')
  clock.advance(3499)
  assert.deepEqual(expired, [1])
  clock.advance(1)
  assert.deepEqual(expired, [1, 2])
})

test('新回执会重置旧的暂停状态', () => {
  const { timer, clock, expired } = createTimer()
  timer.arm(1, 4000)
  clock.advance(2000)
  timer.pause('hover')
  timer.arm(2, 4000)
  clock.advance(4000)
  assert.deepEqual(expired, [2])
})
