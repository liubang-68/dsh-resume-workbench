/**
 * 内置 PDF 校验器：随插件分发的 Mozilla PDF.js（固定版本，Apache-2.0）。
 *
 * 只做文本层的页数与可提取文字长度核对，不渲染页面、不联网。普通用户不再
 * 需要安装 Python/PyMuPDF；原 Python 探测保留为可选后备与诊断信息。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isFile } from './layout.js'

export const BUILTIN_PDF_VALIDATOR_VERSION = '6.5.438'
const VENDOR_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vendor', 'pdfjs')
export const BUILTIN_PDF_ENTRY = path.join(VENDOR_DIR, 'pdf.min.mjs')
export const BUILTIN_PDF_WORKER = path.join(VENDOR_DIR, 'pdf.worker.min.mjs')

export function detectBuiltinPdfValidator({ exists = isFile } = {}) {
  if (!exists(BUILTIN_PDF_ENTRY) || !exists(BUILTIN_PDF_WORKER)) {
    return { status: 'missing', engine: 'builtin', reason: 'builtin-assets-missing', label: '内置 PDF.js', detail: '插件安装包中的内置 PDF 校验文件不完整，请重新安装插件，或配置可用的 Python/PyMuPDF 作为后备。' }
  }
  return { status: 'ready', engine: 'builtin', label: '内置 PDF.js', version: BUILTIN_PDF_VALIDATOR_VERSION, detail: '随插件分发，无需额外安装 Python 或 PyMuPDF。' }
}

let loaderPromise = null

async function loadPdfJs() {
  if (!loaderPromise) {
    loaderPromise = (async () => {
      const originalWarn = console.warn
      // Text extraction does not use canvas or font rendering. PDF.js emits optional
      // rendering-polyfill warnings on import in plain Node; keep real warnings.
      console.warn = (...args) => {
        const text = args.map(String).join(' ')
        if (/@napi-rs\/canvas|Cannot polyfill `(?:DOMMatrix|Path2D)`/.test(text)) return
        originalWarn.apply(console, args)
      }
      try {
        const pdfjs = await import(pathToFileURL(BUILTIN_PDF_ENTRY).href)
        if (!pdfjs || typeof pdfjs.getDocument !== 'function' || !pdfjs.GlobalWorkerOptions) throw new Error('PDF.js 模块缺少必要接口。')
        pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(BUILTIN_PDF_WORKER).href
        return pdfjs
      } catch (error) {
        loaderPromise = null
        throw new Error(`内置 PDF.js 无法加载：${error.message}`)
      } finally {
        console.warn = originalWarn
      }
    })()
  }
  return loaderPromise
}

/**
 * 返回 { pages, chars }。读取失败抛错，由交付层归为校验器运行问题而不是内容通过。
 * chars 与旧校验保持同一含义：各页 getTextContent 的文本去掉首尾空白后的字符数合计。
 */
export async function validatePdfWithBuiltin(filePath) {
  if (!isFile(filePath)) throw new Error('候选 PDF 文件不存在或不是文件。')
  const pdfjs = await loadPdfJs()
  const data = new Uint8Array(fs.readFileSync(filePath))
  let loadingTask
  try {
    loadingTask = pdfjs.getDocument({
      data, isEvalSupported: false, useSystemFonts: false, disableFontFace: true,
      useWorkerFetch: false, verbosity: 0,
    })
    const document = await loadingTask.promise
    const pages = document.numPages
    if (!Number.isInteger(pages) || pages < 1) throw new Error('无法读取 PDF 的页数。')
    let chars = 0
    for (let number = 1; number <= pages; number += 1) {
      const page = await document.getPage(number)
      const content = await page.getTextContent()
      const text = (content.items || []).map(item => item && typeof item.str === 'string' ? item.str : '').join('')
      chars += text.trim().length
    }
    return { pages, chars, validator: '内置 PDF.js', engine: 'builtin' }
  } finally {
    if (loadingTask) {
      try { await loadingTask.destroy() } catch { /* best-effort worker cleanup */ }
    }
  }
}
