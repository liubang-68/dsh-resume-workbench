import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PdfEnvironmentError, deliverPdf } from '../lib/pdf-delivery.js'

const EDGE = { status: 'ready', executable: 'C:\\Fake\\msedge.exe', label: 'Fake Edge' }
const VALIDATOR = { status: 'ready', executable: 'C:\\Fake\\python.exe', prefixArgs: [], label: 'python', pythonVersion: '3.12', pymupdfVersion: '1.24' }
function fixture(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-delivery-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const taskDir = path.join(base, '投递记录', 'task'); fs.mkdirSync(taskDir, { recursive: true })
  const htmlPath = path.join(taskDir, 'resume.html')
  fs.writeFileSync(htmlPath, '<!doctype html><html><body><h1>合成测试简历</h1><p>' + '可提取的测试文字'.repeat(40) + '</p></body></html>')
  return { base, taskDir, htmlPath, outputPath: path.join(taskDir, 'resume.pdf') }
}
function fakeSpawn({ pages = 1, chars = 360, edgeError = null, edgeStatus = 0, validatorError = null, validatorStatus = 0, onEdge, onValidator } = {}) {
  const calls = []
  const spawn = (executable, args, options) => {
    calls.push({ executable, args, options })
    if (executable === EDGE.executable) {
      const draft = args.find(arg => arg.startsWith('--print-to-pdf=')).slice('--print-to-pdf='.length)
      if (onEdge) return onEdge({ executable, args, options, draft })
      if (edgeError) return { error: Object.assign(new Error(edgeError), { code: 'ENOENT' }) }
      fs.writeFileSync(draft, '%PDF-1.7 synthetic')
      return { status: edgeStatus, stdout: '', stderr: edgeStatus ? 'Edge crashed' : '' }
    }
    if (executable === VALIDATOR.executable) {
      if (onValidator) return onValidator({ executable, args, options })
      if (validatorError) return { error: new Error(validatorError) }
      if (validatorStatus) return { status: validatorStatus, stderr: 'mupdf failure', stdout: '' }
      return { status: 0, stdout: `${pages}\n${chars}\n` }
    }
    throw new Error(`unexpected executable ${executable}`)
  }
  return { spawn, calls }
}

test('PDF 交付：候选文件经 Edge 导出和校验后才原子成为正式成品', async t => {
  const f = fixture(t); const { spawn, calls } = fakeSpawn()
  const result = await deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: EDGE, validator: VALIDATOR, spawn })
  assert.equal(result.pages, 1); assert.equal(result.chars, 360); assert.match(result.renderer, /Edge.*python/)
  assert.equal(fs.existsSync(f.outputPath), true)
  assert.equal(fs.readdirSync(f.taskDir).some(name => name.includes('.candidate-')), false)
  assert.equal(calls.length, 2); assert.equal(calls[0].executable, EDGE.executable); assert.equal(calls[1].executable, VALIDATOR.executable)
  assert.ok(calls[0].args.includes('--headless=new')); assert.ok(calls[0].args.includes('--no-pdf-header-footer'))
  const profileArg = calls[0].args.find(arg => arg.startsWith('--user-data-dir=')).slice('--user-data-dir='.length)
  assert.equal(fs.existsSync(profileArg), false, '临时 Edge 配置应在导出后清理')
  assert.ok(calls[0].args.some(arg => arg.startsWith('file:///') && arg.toLowerCase().endsWith('/resume.html')))
  assert.ok(calls[1].args.some(arg => arg.includes('import pymupdf')))
  assert.ok(calls[1].args.at(-1).startsWith(f.taskDir) && calls[1].args.at(-1).includes('.resume.candidate-') && calls[1].args.at(-1).endsWith('.pdf'))
})

test('PDF 交付：缺前置能力时不启动任何子进程，也不写成品', async t => {
  const f = fixture(t); const { spawn, calls } = fakeSpawn()
  await assert.rejects(deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: { status: 'missing' }, validator: VALIDATOR, spawn }), error => error instanceof PdfEnvironmentError && error.reason === 'edge-missing')
  await assert.rejects(deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: EDGE, validator: { status: 'missing' }, spawn }), error => error instanceof PdfEnvironmentError && error.reason === 'validator-missing')
  assert.equal(calls.length, 0); assert.equal(fs.existsSync(f.outputPath), false)
})

test('PDF 交付：Edge 启动失败或没有产物属于可重试环境问题，清理候选并保留旧成品', async t => {
  const f = fixture(t); fs.writeFileSync(f.outputPath, 'OLD-VERIFIED')
  let run = fakeSpawn({ edgeError: 'spawn msedge ENOENT' })
  await assert.rejects(deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: EDGE, validator: VALIDATOR, spawn: run.spawn }), error => error instanceof PdfEnvironmentError && error.reason === 'edge-failed' && /无法启动|Edge/.test(error.message))
  assert.equal(fs.readFileSync(f.outputPath, 'utf8'), 'OLD-VERIFIED'); assert.equal(fs.readdirSync(f.taskDir).some(name => name.includes('.candidate-')), false); assert.equal(run.calls.length, 1)
  run = fakeSpawn({ edgeStatus: 1, onEdge: () => ({ status: 1, stderr: 'simulated crash' }) })
  await assert.rejects(deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: EDGE, validator: VALIDATOR, spawn: run.spawn }), error => error instanceof PdfEnvironmentError && error.reason === 'edge-failed')
  assert.equal(fs.readFileSync(f.outputPath, 'utf8'), 'OLD-VERIFIED'); assert.equal(fs.readdirSync(f.taskDir).some(name => name.includes('.candidate-')), false)
})

test('PDF 交付：校验器启动或解析失败属于环境问题，不留下候选 PDF', async t => {
  const f = fixture(t)
  let run = fakeSpawn({ validatorError: 'spawn python ENOENT' })
  await assert.rejects(deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: EDGE, validator: VALIDATOR, spawn: run.spawn }), error => error instanceof PdfEnvironmentError && error.reason === 'validator-failed')
  assert.equal(fs.existsSync(f.outputPath), false); assert.equal(fs.readdirSync(f.taskDir).some(name => name.includes('.candidate-')), false)
  run = fakeSpawn({ validatorStatus: 1 })
  await assert.rejects(deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: EDGE, validator: VALIDATOR, spawn: run.spawn }), error => error instanceof PdfEnvironmentError && error.reason === 'validator-failed' && /mupdf failure/.test(error.message))
  assert.equal(fs.existsSync(f.outputPath), false); assert.equal(fs.readdirSync(f.taskDir).some(name => name.includes('.candidate-')), false)
})

test('PDF 交付：多页或文字不足是内容问题，不能标记完成，也不留下正式 PDF', async t => {
  for (const scenario of [{ pages: 2, chars: 360, match: /2 页/ }, { pages: 1, chars: 40, match: /文字过少/ }]) {
    const f = fixture(t); const run = fakeSpawn(scenario)
    await assert.rejects(deliverPdf({ mode: 'v3', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath: f.outputPath, edge: EDGE, validator: VALIDATOR, spawn: run.spawn }), error => !(error instanceof PdfEnvironmentError) && scenario.match.test(error.message))
    assert.equal(fs.existsSync(f.outputPath), false)
    assert.equal(fs.readdirSync(f.taskDir).some(name => name.includes('.candidate-')), false)
  }
})

test('PDF 交付：校验器收到自定义前缀参数；旧 v2 布局仍复制到用户可见成品路径', async t => {
  const f = fixture(t); const outputPath = path.join(f.base, '修改后简历夹', '旧任务.pdf')
  const validator = { ...VALIDATOR, executable: 'py', prefixArgs: ['-3'], label: 'py -3' }
  const run = fakeSpawn({ onValidator: ({ args }) => { assert.deepEqual(args.slice(0, 2), ['-3', '-c']); return { status: 0, stdout: '1\n240\n' } } })
  // 只把 fakeSpawn 的校验器分支命中也用于 py 前缀调用。
  const spawn = (executable, args, options) => run.spawn(executable === 'py' ? VALIDATOR.executable : executable, args, options)
  const result = await deliverPdf({ mode: 'v2', taskDir: f.taskDir, htmlPath: f.htmlPath, outputPath, edge: EDGE, validator, spawn })
  assert.equal(result.pages, 1); assert.equal(fs.existsSync(outputPath), true); assert.equal(fs.existsSync(path.join(f.taskDir, 'resume.pdf')), true)
  assert.match(result.renderer, /py -3/)
})
