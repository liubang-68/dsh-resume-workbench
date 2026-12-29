/**
 * PDF 导出与核验的独立执行层。
 *
 * 内容审查由 Host 先完成；这里只做 PDF 交付。环境缺失或启动失败属于
 * PdfEnvironmentError，可由用户补环境后重试；页数/文字不合格属于内容问题。
 * 新布局始终写隐藏候选文件，只有完整通过核验才原子改名为正式 resume.pdf。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync as nodeSpawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { validatePdfWithBuiltin } from './pdf-validator.js'

export const PDF_ENVIRONMENT_CODE = 'RW_PDF_ENVIRONMENT'

export class PdfEnvironmentError extends Error {
  constructor(reason, message) {
    super(message)
    this.name = 'PdfEnvironmentError'
    this.code = PDF_ENVIRONMENT_CODE
    this.reason = reason
  }
}

export const PDF_VALIDATOR_CODE = [
  'import sys',
  'import pymupdf',
  'd = pymupdf.open(sys.argv[1])',
  'print(len(d))',
  't = "".join(p.get_text("text") for p in d)',
  'print(len(t.strip()))',
  'd.close()',
].join('\n')

export function runEdgeExport({ executable, htmlPath, draftPdf, profileDir, spawn = nodeSpawnSync, timeout = 90000 } = {}) {
  return spawn(executable, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profileDir}`, '--no-pdf-header-footer', '--virtual-time-budget=4000', `--print-to-pdf=${draftPdf}`, pathToFileURL(htmlPath).href,
  ], { encoding: 'utf8', timeout, windowsHide: true })
}

export function runValidator({ executable, prefixArgs = [], filePath, spawn = nodeSpawnSync, timeout = 30000 } = {}) {
  return spawn(executable, [...prefixArgs, '-c', PDF_VALIDATOR_CODE, filePath], { encoding: 'utf8', timeout })
}

function rendererDescription(validatorLabel) {
  return `本机 Edge 无头导出（插件 Host；校验：${validatorLabel}）`
}

/** 导出、核验并原子交付。调用前须已保存通过内容检查的 HTML。 */
export async function deliverPdf({ mode, taskDir, htmlPath, outputPath, edge, validator, spawn = nodeSpawnSync, edgeTimeout = 90000, validatorTimeout = 30000 } = {}) {
  if (!edge || edge.status !== 'ready' || !edge.executable) throw new PdfEnvironmentError('edge-missing', '插件 Host 没有找到本机 Microsoft Edge，无法导出 PDF。')
  const builtin = validator && validator.engine === 'builtin'
  if (!validator || validator.status !== 'ready' || (!builtin && !validator.executable)) throw new PdfEnvironmentError('validator-missing', '内置 PDF 校验器与后备 Python/PyMuPDF 均不可用，无法核验 PDF。')
  const modern = mode === 'v3'
  const draftPdf = modern ? path.join(taskDir, `.resume.candidate-${randomUUID()}.pdf`) : path.join(taskDir, 'resume.pdf')
  if (!modern && fs.existsSync(draftPdf)) fs.rmSync(draftPdf, { force: true })
  const edgeProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-workbench-edge-'))
  let render
  try {
    try {
      render = runEdgeExport({ executable: edge.executable, htmlPath, draftPdf, profileDir: edgeProfile, spawn, timeout: edgeTimeout })
    } catch (error) {
      throw new PdfEnvironmentError('edge-failed', `Edge 无法启动：${error.message}`)
    } finally {
      try { fs.rmSync(edgeProfile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 }) } catch { /* OS temp cleanup */ }
    }
    if (!render || render.error || render.status !== 0 || !fs.existsSync(draftPdf) || fs.statSync(draftPdf).size === 0) {
      const detail = `${render?.error?.message || ''} ${render?.stderr || ''} ${render?.stdout || ''}`.replace(/\s+/g, ' ').trim().slice(-500)
      throw new PdfEnvironmentError('edge-failed', `Edge 没有导出 PDF。${detail || '请确认 Microsoft Edge 可以正常启动后重试。'}`)
    }
    let pages, chars, validatorLabel
    if (builtin) {
      try {
        const checked = await validatePdfWithBuiltin(draftPdf)
        pages = checked.pages; chars = checked.chars; validatorLabel = checked.validator || '内置 PDF.js'
      } catch (error) {
        throw new PdfEnvironmentError('validator-failed', `内置 PDF 校验器无法验证 PDF：${error.message}`)
      }
    } else {
      let verify
      try {
        verify = runValidator({ executable: validator.executable, prefixArgs: validator.prefixArgs || [], filePath: draftPdf, spawn, timeout: validatorTimeout })
      } catch (error) {
        throw new PdfEnvironmentError('validator-failed', `无法启动 Python/PyMuPDF 核验 PDF：${error.message}`)
      }
      if (!verify || verify.error || verify.status !== 0) {
        const raw = verify?.error?.message || verify?.stderr || verify?.stdout || 'PDF 解析失败'
        const detail = String(raw).trim().slice(-500)
        throw new PdfEnvironmentError('validator-failed', `无法验证 PDF：${detail}`)
      }
      const lines = String(verify.stdout || '').trim().split(/\r?\n/)
      pages = Number(lines[lines.length - 2])
      chars = Number(lines[lines.length - 1])
      if (!Number.isFinite(pages) || !Number.isFinite(chars)) throw new PdfEnvironmentError('validator-failed', '无法读取 PDF 的页数或文本。')
      validatorLabel = validator.label || 'Python/PyMuPDF'
    }
    if (pages !== 1) throw new Error(`导出的 PDF 当前是 ${pages} 页；必须修改 HTML 压缩成单页 A4 后再次提交。`)
    if (chars < 120) throw new Error('导出的 PDF 提取到的文字过少，可能为空页、乱码或字体未渲染；请检查 HTML 后再交付。')
    if (modern) {
      fs.renameSync(draftPdf, path.join(taskDir, 'resume.pdf'))
    } else {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true }); fs.copyFileSync(draftPdf, outputPath)
    }
    return { pages, chars, renderer: rendererDescription(validatorLabel), validator: validatorLabel }
  } catch (error) {
    if (modern && fs.existsSync(draftPdf)) { try { fs.rmSync(draftPdf, { force: true }) } catch { /* best effort */ } }
    throw error
  }
}
