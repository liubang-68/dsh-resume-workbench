import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  capabilityConfigFile, chooseCapabilityMode, detectEdge, detectLocalCapabilities, detectValidator,
  parseRegDefaultPath, readCapabilityConfig, summarizeModelCatalog, validatorInstallHint, writeCapabilityConfig,
} from '../lib/capabilities.js'

const READY_STDOUT = 'RW_PY_OK|3.12.4|1.24.11\n'

test('兼容性设置属于 DSH：默认、隔离目录、往返读写与损坏降级', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cap-config-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  assert.equal(capabilityConfigFile({ env: { DSH_HOME: path.join(base, 'dsh-home') } }), path.join(base, 'dsh-home', 'resume-workbench', 'capabilities.json'))
  assert.equal(capabilityConfigFile({ env: { RESUME_WORKBENCH_TEST_HOME: path.join(base, 'test-home'), DSH_HOME: path.join(base, 'ignored') } }), path.join(base, 'test-home', 'resume-workbench', 'capabilities.json'))
  const file = capabilityConfigFile({ env: { DSH_HOME: path.join(base, 'dsh-home') } })
  assert.deepEqual(readCapabilityConfig(file), { values: { edgePath: '', pythonPath: '' }, warning: '' })
  const edge = path.join(base, 'Edge', 'msedge.exe'), python = path.join(base, 'Python312', 'python.exe')
  writeCapabilityConfig(file, { edgePath: edge, pythonPath: python })
  assert.deepEqual(readCapabilityConfig(file).values, { edgePath: edge, pythonPath: python })
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(stored.kind, 'dsh-resume-workbench-compat'); assert.equal(stored.schemaVersion, 1); assert.equal(stored.updatedAt.length > 0, true)
  assert.equal(JSON.stringify(stored).toLowerCase().includes('apikey'), false)
  fs.writeFileSync(file, '{ not valid json')
  const damaged = readCapabilityConfig(file)
  assert.deepEqual(damaged.values, { edgePath: '', pythonPath: '' })
  assert.match(damaged.warning, /格式不正确/)
  assert.throws(() => writeCapabilityConfig(file, { edgePath: 'relative\\msedge.exe', pythonPath: '' }), /绝对路径/)
  const wrongKind = path.join(base, 'wrong.json')
  fs.writeFileSync(wrongKind, JSON.stringify({ schemaVersion: 1, kind: 'something-else', edgePath: '', pythonPath: '' }))
  assert.match(readCapabilityConfig(wrongKind).warning, /格式不正确/)
})

test('Edge 检测：环境标准目录、注册表路径、自定义路径与缺失原因', () => {
  const env = { ProgramFiles: 'X:\\Programs', LOCALAPPDATA: 'X:\\Users\\me\\AppData\\Local' }
  const expected = path.join(env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  const found = detectEdge({ env, exists: candidate => path.resolve(candidate).toLowerCase() === path.resolve(expected).toLowerCase(), spawn: () => ({ status: 1 }) })
  assert.equal(found.status, 'ready'); assert.equal(found.executable, expected); assert.equal(found.configured, false)
  const custom = 'D:\\Apps\\Edge\\msedge.exe'
  assert.equal(detectEdge({ values: { edgePath: custom }, exists: candidate => candidate === custom, spawn: () => ({ status: 1 }) }).status, 'ready')
  const missingCustom = detectEdge({ values: { edgePath: custom }, exists: () => false, spawn: () => ({ status: 1 }) })
  assert.equal(missingCustom.status, 'missing'); assert.equal(missingCustom.reason, 'custom-edge-missing')
  const missing = detectEdge({ env, exists: () => false, spawn: () => ({ status: 1 }) })
  assert.equal(missing.status, 'missing'); assert.equal(missing.reason, 'edge-not-found')
  const registryTarget = 'E:\\Microsoft\\Edge\\Application\\msedge.exe'
  const fromRegistry = detectEdge({ env: { ProgramFiles: 'X:\\None' }, exists: candidate => candidate.toLowerCase() === registryTarget.toLowerCase(), spawn: (command, args) => args.includes('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe') ? { status: 0, stdout: `    (Default)    REG_EXPAND_SZ    ${registryTarget}\r\n` } : { status: 1 } })
  assert.equal(fromRegistry.status, 'ready'); assert.equal(fromRegistry.executable, registryTarget)
  assert.equal(parseRegDefaultPath('    (Default)    REG_SZ    D:\\My Apps\\Microsoft\\Edge\\Application\\msedge.exe\r\n'), 'D:\\My Apps\\Microsoft\\Edge\\Application\\msedge.exe')
  assert.equal(parseRegDefaultPath('no path here'), '')
})

test('Python 检测：逐个实际探测候选，选择能导入 PyMuPDF 的解释器', () => {
  const calls = []
  const spawn = (executable, args) => {
    calls.push({ executable, args })
    if (executable === 'py') return { status: 23, stderr: "ModuleNotFoundError: No module named 'pymupdf'\n" }
    if (executable === 'python') return { status: 0, stdout: READY_STDOUT }
    return { error: Object.assign(new Error('spawn python3 ENOENT'), { code: 'ENOENT' }) }
  }
  const result = detectValidator({ values: {}, platform: 'win32', spawn })
  assert.equal(result.status, 'ready'); assert.equal(result.executable, 'python'); assert.equal(result.pythonVersion, '3.12.4'); assert.equal(result.pymupdfVersion, '1.24.11')
  assert.deepEqual(calls.map(call => call.executable), ['py', 'python', 'python3'])
  assert.deepEqual(calls[0].args.slice(0, 2), ['-3', '-c'])
  assert.equal(calls.every(call => call.args.includes('import pymupdf') || call.args.some(arg => arg.includes('import pymupdf'))), true)
  const onlyMissing = detectValidator({ values: {}, platform: 'win32', spawn })
  const withoutPython = detectValidator({ values: {}, platform: 'win32', spawn: executable => executable === 'py' ? { status: 23, stderr: "ModuleNotFoundError: No module named 'pymupdf'\n" } : { error: Object.assign(new Error('missing'), { code: 'ENOENT' }) } })
  assert.equal(withoutPython.status, 'missing'); assert.equal(withoutPython.reason, 'pymupdf-missing')
  assert.deepEqual(withoutPython.attempts.map(item => item.reason), ['pymupdf-missing', 'not-found', 'not-found'])
  assert.equal(validatorInstallHint(withoutPython), 'py -3 -m pip install pymupdf')
  assert.equal(validatorInstallHint({ status: 'ready' }), '')
  assert.equal(onlyMissing.status, 'ready')
})

test('Python 检测：未安装、超时、非 Python 输出和自定义路径均给出可行动原因', () => {
  const enoent = () => ({ error: Object.assign(new Error('not found'), { code: 'ENOENT' }) })
  const none = detectValidator({ values: {}, platform: 'win32', spawn: enoent })
  assert.equal(none.status, 'missing'); assert.equal(none.reason, 'python-not-found'); assert.equal(none.attempts.length, 3)
  assert.equal(detectValidator({ values: {}, platform: 'win32', spawn: () => ({ error: Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }) }) }).reason, 'timeout')
  assert.equal(detectValidator({ values: {}, platform: 'win32', spawn: () => ({ status: 0, stdout: 'not python output\n' }) }).reason, 'interpreter-failed')
  const custom = 'D:\\MyPython\\python.exe'
  const ready = detectValidator({ values: { pythonPath: custom }, platform: 'win32', spawn: (executable, args) => { assert.equal(executable, custom); assert.deepEqual(args.slice(0, 1), ['-c']); return { status: 0, stdout: READY_STDOUT } } })
  assert.equal(ready.status, 'ready'); assert.equal(ready.configured, true); assert.equal(ready.executable, custom)
  const missing = detectValidator({ values: { pythonPath: custom }, platform: 'win32', spawn: enoent })
  assert.equal(missing.reason, 'custom-python-missing'); assert.equal(missing.attempts.length, 1)
})

test('模型目录只报告结构性配置，能力模式区分资料、草稿和完整交付', () => {
  assert.equal(summarizeModelCatalog({ default: { provider: 'p', model: 'm' }, routableProviders: ['p'], groups: [{ id: 'p', models: [{ id: 'm' }] }], failures: [] }).status, 'configured')
  assert.equal(summarizeModelCatalog({ default: { provider: 'p', model: 'm' }, routableProviders: [], groups: [], failures: [{ message: 'bad key' }] }).status, 'missing')
  assert.equal(summarizeModelCatalog({ groups: [] }).status, 'missing')
  assert.equal(summarizeModelCatalog(null).status, 'unknown')
  const readyLocal = { edge: { status: 'ready' }, validator: { status: 'ready' } }
  const missingPdf = { edge: { status: 'missing' }, validator: { status: 'ready' } }
  assert.deepEqual(chooseCapabilityMode({ model: { status: 'configured' }, ...readyLocal }), { canGenerateContent: true, canDeliverPdf: true, mode: 'ready' })
  assert.deepEqual(chooseCapabilityMode({ model: { status: 'configured' }, ...missingPdf }), { canGenerateContent: true, canDeliverPdf: false, mode: 'draft' })
  assert.deepEqual(chooseCapabilityMode({ model: { status: 'missing' }, ...readyLocal }), { canGenerateContent: false, canDeliverPdf: true, mode: 'edit-only' })
  assert.equal(chooseCapabilityMode({ model: { status: 'unknown' }, ...readyLocal }).mode, 'ready')
  const local = detectLocalCapabilities({ values: {}, env: {}, platform: 'win32', spawn: () => ({ error: Object.assign(new Error('missing'), { code: 'ENOENT' }) }), exists: () => false })
  assert.equal(local.edge.status, 'missing'); assert.equal(local.validator.status, 'missing')
})
