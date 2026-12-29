import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { detectEdge } from '../lib/capabilities.js'
import { runEdgeExport } from '../lib/pdf-delivery.js'
import { BUILTIN_PDF_VALIDATOR_VERSION, detectBuiltinPdfValidator, validatePdfWithBuiltin } from '../lib/pdf-validator.js'

test('内置校验器文件随包分发，缺少任一文件时明确报告安装不完整', () => {
  const ready = detectBuiltinPdfValidator()
  assert.equal(ready.status, 'ready'); assert.equal(ready.engine, 'builtin'); assert.equal(ready.label, '内置 PDF.js'); assert.equal(ready.version, BUILTIN_PDF_VALIDATOR_VERSION)
  const missing = detectBuiltinPdfValidator({ exists: candidate => !candidate.endsWith('pdf.worker.min.mjs') })
  assert.equal(missing.status, 'missing'); assert.equal(missing.reason, 'builtin-assets-missing'); assert.match(missing.detail, /重新安装/)
  assert.equal(BUILTIN_PDF_VALIDATOR_VERSION, '6.5.438')
})

test('内置校验器在真实 Edge 导出的中文单页 PDF 上核对页数与文字，不需要 Python', async t => {
  const edge = detectEdge({ env: process.env })
  if (edge.status !== 'ready') { t.skip('当前机器没有可用的 Microsoft Edge，真实导出校验留到具备 Edge 的 Windows 环境'); return }
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-builtin-pdf-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const htmlPath = path.join(base, 'resume.html'), draftPdf = path.join(base, 'candidate.pdf'), profileDir = path.join(base, 'edge-profile'); fs.mkdirSync(profileDir)
  fs.writeFileSync(htmlPath, '<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font-family:"Microsoft YaHei";color:#222}h1{font-size:24px}p{font-size:14px;line-height:1.8}</style></head><body><h1>合成测试简历</h1><p>' + '负责后端服务与数据库设计，使用 Java 与 SQL 完成接口联调。独立测试仅含虚构内容。'.repeat(6) + '</p></body></html>')
  const render = runEdgeExport({ executable: edge.executable, htmlPath, draftPdf, profileDir })
  assert.equal(render.status, 0, String(render.stderr || render.error?.message || '')); assert.equal(fs.existsSync(draftPdf), true)
  const result = await validatePdfWithBuiltin(draftPdf)
  assert.equal(result.pages, 1); assert.ok(result.chars >= 120, `中文文字提取不足：${result.chars}`); assert.equal(result.engine, 'builtin'); assert.equal(result.validator, '内置 PDF.js')
  const broken = path.join(base, 'broken.pdf'); fs.writeFileSync(broken, 'not a pdf')
  await assert.rejects(() => validatePdfWithBuiltin(broken))
  await assert.rejects(() => validatePdfWithBuiltin(path.join(base, 'missing.pdf')), /不存在/)
})
