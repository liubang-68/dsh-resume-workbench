import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const clientPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js')
const source = fs.readFileSync(clientPath, 'utf8')
const cssStart = source.indexOf('const CSS = `')
const cssEnd = source.indexOf('    return {', cssStart)
const css = source.slice(cssStart, cssEnd)

test('暖纸档案使用固定的暖色纸面与已安装的开源中文字体', () => {
  assert.ok(cssStart > 0 && cssEnd > cssStart, '应找得到唯一的主样式表')
  for (const token of [
    '--rw-paper: #FAF9F5', '--rw-sheet: #FFFDF9', '--rw-panel: #F5F0E8', '--rw-ink: #141413',
    '--rw-muted: #6C6A64', '--rw-coral: #CC785C', '--rw-accent: #A14E34',
    '--rw-success: #3F6B5C', '--rw-warning: #8A5A20', '--rw-error: #9A3E2E',
  ]) assert.ok(css.includes(token), `缺少设计变量 ${token}`)
  assert.match(css, /color-scheme:\s*light/)
  assert.match(css, /"Noto Serif SC"/)
  assert.match(css, /"Noto Sans SC"/)
  assert.doesNotMatch(css, /@font-face|@import|fonts\.googleapis|--dsw-alias-/)
  assert.equal(source.includes('CSS + EXTRA'), false, '不应把旧样式作为后置补丁留在新设计里')
  assert.equal(source.includes('const EXTRA'), false)
})

test('主样式表括号配对，包含装订栏、纸页、抽屉和减少动效的规则', () => {
  let balance = 0
  let minimum = 0
  for (const char of css) {
    if (char === '{') balance += 1
    if (char === '}') { balance -= 1; minimum = Math.min(minimum, balance) }
  }
  assert.equal(balance, 0)
  assert.equal(minimum, 0)
  for (const selector of [
    '.rw-stage', '.rw-binder', '.rw-brand', '.rw-workspace', '.rw-cover-card', '.rw-basic-fields',
    '.rw-skill-groups', '.rw-skill-group', '.rw-fact-more', '.rw-editor-panel',
    '.rw-editor-actions', '.rw-toast', '.rw-level-option', '.rw-level-requirement', '.rw-level-check',
    '.rw-level-guide', '.rw-level-guide-item', '.rw-level-gap', '.rw-level.is-unrated',
  ]) assert.ok(css.includes(selector), `缺少样式 ${selector}`)
  assert.match(css, /@container rw-stage \(max-width: 980px\)/)
  assert.match(css, /@container rw-stage \(max-width: 720px\)/)
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/)
  assert.match(css, /\.rw-editor-head\s*\{[^}]*var\(--dsh-frame-top-clearance, 0px\)/)
})

test('新布局保留三个栏目、抽屉语义及原有关键操作入口', () => {
  for (const marker of [
    "const header = h('header', { className: 'rw-brand' }", "className: 'rw-binder'",
    "className: 'rw-stage'", "className: 'rw-workspace'", "rw-form-card rw-cover-card", "className: 'rw-skill-groups'",
    "'aria-label': '简历工作台功能'", "'aria-current':", "'aria-expanded': Boolean(expandedFacts[factKey])",
    "setExpandedFacts(prev => ({ ...prev, [factKey]: !prev[factKey] }))",
    'save_basics', 'save_profile_entry', 'save_photo', 'edit_material',
    'archive_entity', 'restore_entity', 'archive_fact', 'restore_fact', 'add_correction',
    '高级：整份 JSON', '保存修改', '添加更正事实', '已停用的教育经历',
  ]) {
    assert.ok(source.includes(marker), `界面标记或原有入口丢失：${marker}`)
  }
})

test('展开事实只改变当前显示，不写入或升级任何持久化数据', () => {
  assert.match(source, /const \[expandedFacts, setExpandedFacts\] = useState\(\{\}\)/)
  assert.match(source, /const showAllFacts = Boolean\(query\.trim\(\)\) \|\| Boolean\(expandedFacts\[factKey\]\)/)
  assert.match(source, /const shownFacts = showAllFacts \? facts : facts\.slice\(0, 3\)/)
  for (const forbidden of ['save_expanded', 'factExpansion']) {
    assert.equal(source.includes(forbidden), false, `显示状态不应进入持久化：${forbidden}`)
  }
})

test('熟练度编辑器用四阶加未评级，说明随选择展开，证据状态与卡片徽标可读且不混入待确认', () => {
  for (const marker of [
    "const choices = [unrated, ...levels]", "type: 'radio', name: 'rw-skill-level'", 'className: `rw-level-option',
    '面试中常被问到：', '待补证据', '已保存自评', '暂不评级', '旧标签待校准', '待补证据：关联能直接支撑',
    '熟练度怎么选？', '展开标准', '收起标准', "className: 'rw-level-choice-detail'", 'className: `rw-level-check', "h(SkillLevelBadge, { skill: s, view:",
  ]) assert.ok(source.includes(marker), `熟练度界面标记丢失：${marker}`)
  assert.ok(source.includes('proficiency: state.proficiency') && source.includes('(state.skillViews || {})[editor.item.id]'))
  assert.doesNotMatch(source, /'了解基础'|熟练度未注明|不要为了好看抬高熟练度/)
  assert.match(css, /\.rw-level-option:has\(input:focus-visible\)\s*\{[^}]*outline:/)
  assert.match(css, /\.rw-level-check\.is-warn\s*\{[^}]*var\(--rw-warning-soft\)/)
  assert.match(css, /\.rw-level-guide summary\s*\{[^}]*cursor:\s*pointer/)
})

test('保存回执是短时可关闭的提示，且层级低于编辑抽屉和高级 JSON 弹窗', () => {
  const zIndex = selector => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = css.match(new RegExp(`${escaped}\\s*\\{[^}]*z-index:\\s*(\\d+)`))
    assert.ok(match, `应找得到 ${selector} 的 z-index`)
    return Number(match[1])
  }
  assert.ok(zIndex('.rw-toast') < zIndex('.rw-modal-mask'))
  assert.ok(zIndex('.rw-toast') < zIndex('.rw-editor-mask'))
  assert.match(css, /\.rw-toast\s*\{[^}]*pointer-events:\s*none/)
  assert.match(css, /\.rw-toast-close\s*\{[^}]*pointer-events:\s*auto/)
  assert.match(css, /\.rw-page-notice\s*\{/)
  assert.match(css, /\.rw-notice-close\s*\{/)
  assert.equal(css.includes('.rw-toast.is-error'), false, '页面级错误改用正文提示，不再做成悬浮 toast')

  for (const marker of [
    'const TOAST_SHORT_MS = 4000', 'const TOAST_LONG_MS = 5000', 'function createNoticeTimer(',
    'toastTimerRef.current.arm(id, successNoticeMs(message))', 'toastTimerRef.current.dispose()',
    'toast && !editor && !modal', 'onClick: closeToast', "'aria-label': '关闭提示'",
    "toastTimerRef.current.pause('focus')", "toastTimerRef.current.resume('focus')",
    "toastTimerRef.current.pause('hover')", "toastTimerRef.current.resume('hover')",
    'dismissToast(); setEditor(', 'function openJson(title, object, action, entity) { dismissToast();',
    'if (options.durable) setGuidance(', 'h(PageNotice,', 'loadError && state ? h(PageNotice,',
    '{ durable: evidenceMissing }', "{ durable: entity !== 'skills' }", "{ durable: true }",
  ]) assert.ok(source.includes(marker), `缺少通知生命周期或遮挡保护：${marker}`)
  assert.doesNotMatch(source, /setNotice\(/)
  assert.doesNotMatch(source, /const refresh = useCallback/)
})

test('Star 邀请是装订栏底部的暖纸书签，不悬浮、不抢占主操作', () => {
  for (const selector of [
    '.rw-binder-bottom', '.rw-star-invite', '.rw-star-mark', '.rw-star-title', '.rw-star-text',
    '.rw-star-link', '.rw-star-dismiss', '.rw-star-compact', '.rw-star-compact-link', '.rw-star-compact-close',
  ]) assert.ok(css.includes(selector), `缺少 Star 邀请样式 ${selector}`)
  assert.match(css, /\.rw-binder-bottom\s*\{[^}]*margin-top:\s*auto/)
  assert.match(css, /\.rw-star-invite\s*\{[^}]*position:\s*relative/)
  assert.doesNotMatch(css, /\.rw-star-invite\s*\{[^}]*(position:\s*(fixed|absolute)|z-index)/, '邀请应随装订栏排版，不做悬浮层')
  assert.match(css, /\.rw-star-link\s*\{[^}]*min-height:\s*36px/)
  assert.match(css, /\.rw-star-dismiss\s*\{[^}]*width:\s*36px[^}]*height:\s*36px/)
  assert.match(css, /\.rw-star-compact-link\s*\{[^}]*min-height:\s*36px/)
  assert.match(css, /\.rw-star-compact-close\s*\{[^}]*width:\s*36px[^}]*height:\s*36px/)

  const wideStart = css.indexOf('@container rw-stage (max-width: 980px)')
  const narrowStart = css.indexOf('@container rw-stage (max-width: 720px)')
  const smallStart = css.indexOf('@container rw-stage (max-width: 420px)')
  assert.ok(wideStart > 0 && narrowStart > wideStart && smallStart > narrowStart)
  const wide = css.slice(wideStart, narrowStart)
  const narrow = css.slice(narrowStart, smallStart)
  assert.match(wide, /\.rw-star-invite\s*\{[^}]*flex-direction:\s*row/)
  assert.match(narrow, /\.rw-star-text\s*\{[^}]*order:\s*3[^}]*flex:\s*1 1 100%/)
  assert.match(narrow, /\.rw-star-link\s*\{[^}]*order:\s*4[^}]*flex:\s*1 1 100%/)
  assert.ok(source.includes("h('div', { className: 'rw-binder-bottom' }, starInvite, binderFoot)"))
  assert.ok(source.includes("className: 'rw-star-text' }, '让更多求职者发现它。'"))
})

test('同名目录冲突使用独立只读面板，必须由用户点击才另选位置或迁移', () => {
  for (const marker of [
    "state.rootState === 'conflict'", '工作台没有向这个已有位置写入任何内容', "'rw-panel rw-root-conflict'",
    "className: 'rw-root-path'", "callHost(ctx, sid, 'choose_root', payload)", "migrateLegacy: true",
    '原文件夹保持原样',
  ]) assert.ok(source.includes(marker), `缺少目录保护界面：${marker}`)
  assert.match(source, /const tabs = isConflict \? null : h\('nav'/)
  assert.ok(source.includes('conflict.suggestedRoot'))
  assert.ok(source.includes("mode: 'custom'"))
  assert.doesNotMatch(source, /setRootPathDraft\([^\n]*conflict\.candidate/, '不得预填写或触碰原目录')
})

test('生成条件用暖纸常驻面板说明能力边界，缺工具仍可维护和重试导出', () => {
  for (const marker of [
    "'aria-label': '生成条件与本机工具检测'", '生成条件 · 本机自动检测', '当前只能维护资料',
    '可以先生成内容，暂不能交付 PDF', '可以生成完整简历', 'PDF 导出 · Microsoft Edge',
    'PDF 校验 · 内置引擎', '随插件离线运行，用于核对页数和可提取文字，不需要安装 Python',
    'Python 后备解释器路径（可选）', '可选后备状态', '对话模型', '未配置', '无法判断', '已找到', '可用',
    '生成简历草稿（暂不能导出 PDF）', '重试导出 PDF', '取消等待中的任务',
    '草稿待导出', '需调整内容', '已核验交付 PDF', '已取消',
    '高级：自定义 Edge 路径或配置 Python 后备（通常不需要）', '恢复自动检测', '复制命令',
    '不会自动下载、安装或改动系统设置', '插件不读取或保存密钥', '不会替你做收费测试',
  ]) assert.ok(source.includes(marker), `缺少兼容性引导界面标记：${marker}`)
  assert.match(source, /callHost\(ctx, sid, 'refresh_capabilities', \{\}\)/)
  assert.match(source, /callHost\(ctx, sid, 'set_capability_path', \{ tool, path \}\)/)
  assert.match(source, /callHost\(ctx, sid, action, \{ id: job\.id \}\)/)
  assert.match(source, /if \(action === 'retry_export'\)/)
  assert.match(source, /if \(action === 'cancel_job'/)
  assert.equal(source.includes("type: 'password'"), false, '插件不应索要或收集模型密钥')
  assert.match(css, /\.rw-compat\s*\{/)
  assert.match(css, /\.rw-compat-ready\s*\{/)
  assert.match(css, /\.rw-compat-rows\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/)
  assert.match(css, /\.rw-job-note\.is-draft\s*\{[^}]*var\(--rw-warning-soft\)/)
  assert.match(css, /\.rw-job-actions\s*\{/)
  assert.match(css, /\.rw-compat-optional\s*\{/)
  const narrowStart = css.indexOf('@container rw-stage (max-width: 720px)')
  const smallStart = css.indexOf('@container rw-stage (max-width: 420px)')
  const narrow = css.slice(narrowStart, smallStart)
  assert.match(narrow, /\.rw-compat-rows\s*\{[^}]*grid-template-columns:\s*1fr/)
  assert.match(narrow, /\.rw-compat-input-row\s*\{[^}]*flex-direction:\s*column/)
})
