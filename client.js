window.__ModuleLoader__.load({
  id: '@liubang-68/dsh-resume-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect } = React
    const PANEL_ID = 'resume-workbench'
    const STORE_KEY = 'rw.lastSessionId'
    const REPO_URL = 'https://github.com/liubang-68/dsh-resume-workbench'
    const STAR_INVITE_KEY = 'rw.githubStar.v1'
    let lastSessionId
    try { lastSessionId = window.localStorage.getItem(STORE_KEY) || undefined } catch { lastSessionId = undefined }
    function readStarInviteState() {
      try {
        const value = window.localStorage.getItem(STAR_INVITE_KEY)
        return value === 'compact' || value === 'hidden' ? value : 'invite'
      } catch { return 'invite' }
    }
    function writeStarInviteState(value) {
      if (value !== 'compact' && value !== 'hidden') return false
      try { window.localStorage.setItem(STAR_INVITE_KEY, value); return true } catch { return false }
    }

    function toBase64Url(text) {
      const bytes = new TextEncoder().encode(text)
      let binary = ''
      for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
    }
    async function callHost(ctx, sessionId, action, payload) {
      if (!sessionId) throw new Error('还没有可用的 DSH 会话。请先回到对话，再重新打开简历工作台。')
      const line = `/resume-workbench ${action} ${toBase64Url(JSON.stringify(payload || {}))}`
      const result = await ctx.remote.commands.execute(sessionId, line, [])
      if (!result || result.ok !== true) throw new Error(result && result.error ? result.error.message || 'DSH 没有接受这个工作台操作。' : 'DSH 没有回应这个工作台操作。')
      const execution = result.value
      if (!execution) throw new Error('工作台命令没有被识别。请确认插件已经加载。')
      const value = execution.result || execution
      if (value.kind !== 'success') throw new Error(value.text || '工作台操作失败。')
      try { return JSON.parse(value.text || '{}') } catch { throw new Error('工作台返回的数据无法解析。') }
    }
    function normalizePath(value) { return String(value || '').replace(/\//g, '\\').replace(/\\+$/g, '').toLowerCase() }
    function shortTime(value) { if (!value) return ''; const date = new Date(value); if (Number.isNaN(date.getTime())) return value; return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(date) }
    function Icon({ name, size = 18 }) {
      const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
      if (name === 'search') return h('svg', common, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'm20 20-4-4' }))
      if (name === 'refresh') return h('svg', common, h('path', { d: 'M20 7v5h-5' }), h('path', { d: 'M4 17v-5h5' }), h('path', { d: 'M6.1 8a7 7 0 0 1 11.5-1L20 12M4 12l2.4 5a7 7 0 0 0 11.5-1' }))
      if (name === 'arrow') return h('svg', common, h('path', { d: 'M5 12h14M13 6l6 6-6 6' }))
      if (name === 'folder') return h('svg', common, h('path', { d: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z' }))
      if (name === 'book') return h('svg', common, h('path', { d: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2Z' }), h('path', { d: 'M4 19a2 2 0 0 1 2-2h13M8 7h7M8 11h5' }))
      if (name === 'spark') return h('svg', common, h('path', { d: 'm12 3 1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z' }))
      if (name === 'doc') return h('svg', common, h('path', { d: 'M6 3h8l4 4v14H6Z' }), h('path', { d: 'M14 3v5h4M9 12h6M9 16h6' }))
      if (name === 'warning') return h('svg', common, h('path', { d: 'M12 3 2.5 20h19ZM12 9v5M12 17h.01' }))
      if (name === 'check') return h('svg', common, h('path', { d: 'm5 12 4 4L19 6' }))
      if (name === 'star') return h('svg', common, h('path', { d: 'm12 3.2 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z', fill: 'currentColor', strokeWidth: 1.2 }))
      if (name === 'user') return h('svg', common, h('circle', { cx: 12, cy: 8, r: 4 }), h('path', { d: 'M4 21a8 8 0 0 1 16 0' }))
      if (name === 'edit') return h('svg', common, h('path', { d: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4' }))
      if (name === 'plus') return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
      return null
    }
    function SidebarIcon() { return h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('rect', { x: 4, y: 4, width: 16, height: 17, rx: 3 }), h('path', { d: 'M8 9h8M8 13h5M8 17h3' }), h('path', { d: 'm17.5 2 .7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z' })) }
    function sourceText(ids, sources) { return (ids || []).map(id => (sources || {})[id]?.label || id).join('、') }
    function capabilitySummary(caps) {
      if (!caps) return '暂时没有读取到生成条件，请稍后重新检测。'
      if (caps.mode === 'edit-only') return '当前只能维护资料：尚未检测到 DSH 可用模型。配置模型并重新检测后即可生成。'
      if (caps.mode === 'draft') return '当前可以生成简历草稿，但还不能自动交付 PDF。补齐本机工具后无需重新生成即可重试导出。'
      if (caps.model && caps.model.status === 'unknown') return 'PDF 工具已就绪，但模型状态暂时无法判断。可以尝试生成，若失败请检查 DSH 设置或会话错误。'
      return '模型、Edge 与 PDF 校验条件均已就绪，可以生成并交付经过核验的单页 PDF。'
    }
    function isManualFact(fact) { const list = Array.isArray(fact?.sources) ? fact.sources : []; return list.length > 0 && list.every(source => source === 'manual') }
    function evidenceImpactLocal(material, factIds) {
      const removed = new Set(factIds || [])
      return {
        skills: (material.skills || []).filter(item => !item.archivedAt && (item.evidenceIds || []).some(id => removed.has(id))),
        abilities: (material.abilities || []).filter(item => !item.archivedAt && (item.evidenceIds || []).some(id => removed.has(id))),
      }
    }
    function impactSentence(impact) {
      const parts = []
      if (impact.skills.length) parts.push(`${impact.skills.length} 项技能将移除这些证据关联`)
      if (impact.abilities.length) parts.push(`${impact.abilities.length} 项能力将失去证据并停用`)
      const names = [...impact.skills, ...impact.abilities].slice(0, 5).map(item => item.name).join('、')
      return parts.join('，') + (names ? `（${names}${impact.skills.length + impact.abilities.length > 5 ? ' 等' : ''}）` : '')
    }
    const TOAST_SHORT_MS = 4000
    const TOAST_LONG_MS = 5000
    const TOAST_LONG_CHARS = 60
    function successNoticeMs(message) {
      return Array.from(String(message || '')).length > TOAST_LONG_CHARS ? TOAST_LONG_MS : TOAST_SHORT_MS
    }
    function createNoticeTimer({ now = () => Date.now(), schedule = (fn, ms) => setTimeout(fn, ms), cancel = id => clearTimeout(id), onExpire = () => {} } = {}) {
      let pendingId = null
      let handle = null
      let remaining = 0
      let startedAt = 0
      const holds = new Set()
      function stop() {
        if (handle !== null) { cancel(handle); handle = null }
      }
      function start() {
        if (pendingId === null || handle !== null || holds.size) return
        const id = pendingId
        startedAt = now()
        handle = schedule(() => {
          if (pendingId !== id) return
          handle = null; pendingId = null; remaining = 0; holds.clear()
          onExpire(id)
        }, remaining)
      }
      function arm(id, duration) {
        stop(); pendingId = id; remaining = Math.max(0, Number(duration) || 0); holds.clear()
        start()
      }
      function pause(reason = 'manual') {
        if (pendingId === null || holds.has(reason)) return
        if (handle !== null) {
          remaining = Math.max(0, remaining - Math.max(0, now() - startedAt))
          stop()
        }
        holds.add(reason)
      }
      function resume(reason = 'manual') {
        if (holds.delete(reason)) start()
      }
      function clear() {
        stop(); pendingId = null; remaining = 0; holds.clear()
      }
      return { arm, pause, resume, clear, dispose: clear }
    }

    function Toggle({ checked, onChange, label, disabled = false, ariaLabel = '' }) {
      return h('label', { className: 'rw-toggle' },
        h('input', { type: 'checkbox', checked: Boolean(checked), disabled, 'aria-label': ariaLabel || label || '切换', onChange: e => onChange(e.target.checked) }),
        h('span', { className: 'rw-toggle-track', 'aria-hidden': true }),
        label ? h('span', { className: 'rw-toggle-text' }, label) : null)
    }
    function EditField({ label, required, hint, children, className = '', htmlFor = '' }) {
      return h('div', { className: `rw-edit-field${className ? ' ' + className : ''}` },
        htmlFor ? h('label', { className: 'rw-edit-label', htmlFor }, label, required ? h('span', { className: 'rw-required' }, ' *') : null)
          : h('div', { className: 'rw-edit-label' }, label, required ? h('span', { className: 'rw-required' }, ' *') : null),
        children,
        hint ? h('div', { className: 'rw-edit-hint' }, hint) : null)
    }
    function TagInput({ value, onChange, placeholder = '输入后按回车添加', disabled = false, ariaLabel = '' }) {
      const [draft, setDraft] = useState('')
      function commit() {
        const parts = draft.split(/[,，\n]/).map(part => part.trim()).filter(Boolean)
        if (!parts.length) { setDraft(''); return }
        const next = [...(value || [])]
        for (const part of parts) if (!next.includes(part)) next.push(part)
        onChange(next); setDraft('')
      }
      return h('div', { className: `rw-tag-input${disabled ? ' is-disabled' : ''}` },
        (value || []).map((item, index) => h('span', { key: `${item}-${index}`, className: 'rw-tag-pill' }, item, h('button', { type: 'button', disabled, 'aria-label': `删除 ${item}`, onClick: () => onChange(value.filter((_, at) => at !== index)) }, '×'))),
        h('input', { type: 'text', value: draft, disabled, placeholder, 'aria-label': ariaLabel || placeholder, onChange: e => setDraft(e.target.value), onKeyDown: e => { if (e.key === 'Enter' || e.key === ',' || e.key === '，') { e.preventDefault(); commit() } }, onBlur: commit }))
    }
    function EditorActions({ busy, onClose, onSave, saveLabel = '保存修改', disabled = false }) {
      return h('div', { className: 'rw-editor-actions' },
        h('button', { type: 'button', className: 'rw-secondary', onClick: onClose, disabled: busy }, '取消'),
        h('button', { type: 'button', className: 'rw-primary rw-editor-save', onClick: onSave, disabled: busy || disabled }, busy ? '正在保存…' : saveLabel))
    }

    function PageNotice({ tone = 'info', message, onClose }) {
      const isError = tone === 'error'
      return h('div', { className: `rw-alert rw-page-notice${isError ? ' is-error' : ''}` },
        h(Icon, { name: isError ? 'warning' : 'book', size: 17 }),
        h('div', { className: 'rw-page-notice-text', role: isError ? 'alert' : 'status', 'aria-live': isError ? 'assertive' : 'polite', 'aria-atomic': true }, message),
        h('button', { type: 'button', className: 'rw-notice-close', onClick: onClose, 'aria-label': '关闭提示', title: '关闭提示' }, '×'))
    }

    function StarInvite({ state, onVisit, onDismiss }) {
      if (state === 'compact') return h('div', { className: 'rw-star-compact' },
        h('a', { className: 'rw-star-compact-link', href: REPO_URL, target: '_blank', rel: 'noopener noreferrer', 'aria-label': '在 GitHub 打开简历工作台仓库（在新窗口打开）' }, h(Icon, { name: 'star', size: 13 }), 'GitHub', h('span', { className: 'rw-star-arrow', 'aria-hidden': true }, '↗')),
        h('button', { type: 'button', className: 'rw-star-compact-close', onClick: onDismiss, 'aria-label': '隐藏 GitHub 链接', title: '隐藏 GitHub 链接' }, '×'))
      return h('section', { className: 'rw-star-invite', 'aria-label': '喜欢这份工作台？' },
        h('span', { className: 'rw-star-mark', 'aria-hidden': true }, h(Icon, { name: 'star', size: 15 })),
        h('strong', { className: 'rw-star-title' }, '喜欢这份工作台？'),
        h('p', { className: 'rw-star-text' }, '让更多求职者发现它。'),
        h('a', { className: 'rw-star-link', href: REPO_URL, target: '_blank', rel: 'noopener noreferrer', onClick: onVisit, 'aria-label': '去 GitHub 为简历工作台点 Star（在新窗口打开）' }, '去 GitHub 点 Star ', h('span', { className: 'rw-star-arrow', 'aria-hidden': true }, '↗')),
        h('button', { type: 'button', className: 'rw-star-dismiss', onClick: onDismiss, 'aria-label': '不再显示 GitHub Star 邀请', title: '不再显示' }, '×'))
    }

    function EvidencePicker({ material, selected, onChange, disabled = false }) {
      const [search, setSearch] = useState('')
      const chosen = new Set(selected || [])
      const groups = []
      for (const [entity, label] of [['projects', '项目'], ['experiences', '工作经历']]) {
        for (const owner of material[entity] || []) {
          if (owner.archivedAt) continue
          const facts = (owner.facts || []).filter(fact => fact.status === 'confirmed' && !fact.archivedAt && (!search.trim() || fact.text.toLowerCase().includes(search.trim().toLowerCase()) || owner.title.toLowerCase().includes(search.trim().toLowerCase())))
          if (facts.length) groups.push({ id: owner.id, title: owner.title, kind: label, facts })
        }
      }
      return h('div', { className: 'rw-evidence-picker' },
        h('div', { className: 'rw-evidence-picker-head' }, h('strong', null, '选择能直接证明这条内容的事实'), h('span', null, `已选 ${chosen.size} 条`)),
        h('input', { type: 'search', className: 'rw-input rw-evidence-search', value: search, disabled, 'aria-label': '搜索可用于证明的事实', placeholder: '搜索项目名或事实原文…', onChange: e => setSearch(e.target.value) }),
        groups.length ? h('div', { className: 'rw-evidence-groups' }, groups.map(group => h('div', { key: group.id, className: 'rw-evidence-group' },
          h('div', { className: 'rw-evidence-group-title' }, h('span', null, group.title), h('em', null, group.kind)),
          group.facts.map(fact => h('label', { key: fact.id, className: `rw-evidence-option${chosen.has(fact.id) ? ' is-selected' : ''}` },
            h('input', { type: 'checkbox', checked: chosen.has(fact.id), disabled, onChange: e => { const next = new Set(chosen); if (e.target.checked) next.add(fact.id); else next.delete(fact.id); onChange([...next]) } }),
            h('span', null, h('span', { className: 'rw-evidence-text' }, fact.text), h('small', null, sourceText(fact.sources, material.sources) || '本人补充'))))))) : h('div', { className: 'rw-empty-mini' }, search.trim() ? '没有匹配的已确认事实。' : '还没有已确认的事实。请先在项目或工作经历中添加事实。'))
    }

    function BasicEditor({ profile, busy, onSave, onClose, onDirty }) {
      const basics = profile.basics || {}
      const fields = [['name', '姓名'], ['phone', '电话'], ['email', '邮箱'], ['birth', '出生年月'], ['gender', '性别'], ['hometown', '籍贯']]
      const [values, setValues] = useState(() => Object.fromEntries(fields.map(([key]) => [key, basics[key]?.value || '']).concat([['maritalStatus', basics.maritalStatus || ''], ['politicalStatus', basics.politicalStatus || '']])))
      const [shows, setShows] = useState(() => Object.fromEntries(fields.map(([key]) => [key, basics[key]?.show !== false])))
      const [showPhoto, setShowPhoto] = useState(basics.showPhoto === true)
      const change = (key, value) => { setValues(prev => ({ ...prev, [key]: value })); onDirty() }
      async function save() {
        const payload = { showPhoto }
        for (const [key] of fields) payload[key] = { value: values[key], show: shows[key] }
        payload.maritalStatus = values.maritalStatus; payload.politicalStatus = values.politicalStatus
        try { await onSave('save_basics', { expectedRevision: profile.revision ?? 0, basics: payload }, '基本资料已保存，上一版已备份。') } catch { /* Host 的错误显示在编辑器顶部 */ }
      }
      return h(React.Fragment, null,
        h('p', { className: 'rw-editor-lead' }, '只填写你确认过的真实信息。带“显示”开关的字段关闭后仍会保存，但不会写进新简历；婚姻状况和政治面貌为选填文字。'),
        h('div', { className: 'rw-edit-grid' }, fields.map(([key, label]) => h(EditField, { key, label, required: key === 'name', htmlFor: `rw-basic-${key}` },
          h('div', { className: 'rw-input-with-toggle' },
            h('input', { id: `rw-basic-${key}`, className: 'rw-input', type: key === 'email' ? 'email' : 'text', value: values[key], disabled: busy, onChange: e => change(key, e.target.value) }),
            h(Toggle, { checked: shows[key], disabled: busy, label: '显示', ariaLabel: `${label}在生成的简历中显示`, onChange: value => { setShows(prev => ({ ...prev, [key]: value })); onDirty() } })))),
        h(EditField, { label: '婚姻状况', htmlFor: 'rw-basic-marital' }, h('input', { id: 'rw-basic-marital', className: 'rw-input', type: 'text', value: values.maritalStatus, disabled: busy, placeholder: '选填', onChange: e => change('maritalStatus', e.target.value) })),
        h(EditField, { label: '政治面貌', htmlFor: 'rw-basic-political' }, h('input', { id: 'rw-basic-political', className: 'rw-input', type: 'text', value: values.politicalStatus, disabled: busy, placeholder: '选填', onChange: e => change('politicalStatus', e.target.value) }))),
        h('div', { className: 'rw-editor-switch-row' }, h(Toggle, { checked: showPhoto, disabled: busy, label: '生成的简历中显示证件照', onChange: value => { setShowPhoto(value); onDirty() } }), h('span', { className: 'rw-edit-hint' }, '需先上传有效照片；更换照片请回个人信息页点证件照下方的按钮。')),
        h(EditorActions, { busy, onClose, onSave: save }))
    }

    function ProfileEntryEditor({ section, item, profile, busy, onSave, onClose, onDirty }) {
      const labels = { education: '教育经历', credentials: '证书执照', honors: '荣誉奖项' }
      const blank = section === 'education' ? { school: '', college: '', major: '', degree: '本科', mode: '全日制', location: '', start: '', end: '', rank: '', courseNote: '' }
        : section === 'credentials' ? { name: '', type: 'certificate', level: '', date: '' } : { name: '', level: '', duration: '', note: '' }
      const [values, setValues] = useState(() => { const next = { ...blank }; for (const key of Object.keys(blank)) if (item && item[key] !== undefined) next[key] = item[key] || ''; return next })
      const [courses, setCourses] = useState(item?.courses || [])
      const change = (key, value) => { setValues(prev => ({ ...prev, [key]: value })); onDirty() }
      async function save() {
        const value = { ...values }; if (section === 'education') value.courses = courses; if (item?.id) value.id = item.id
        try { await onSave('save_profile_entry', { expectedRevision: profile.revision ?? 0, section, value }, `${item?.id ? '修改' : '新增'}的${labels[section]}已保存，上一版已备份。`) } catch { /* shown above */ }
      }
      const textField = (key, label, options = {}) => { const id = `rw-entry-${section}-${key}`; return h(EditField, { key, label, required: options.required, hint: options.hint, htmlFor: id },
        options.textarea ? h('textarea', { id, className: 'rw-textarea', rows: options.rows || 3, value: values[key], disabled: busy, placeholder: options.placeholder || '', onChange: e => change(key, e.target.value) })
          : options.select ? h('select', { id, className: 'rw-select', value: values[key], disabled: busy, onChange: e => change(key, e.target.value) }, [...new Set([values[key], ...options.select].filter(Boolean))].map(option => h('option', { key: option, value: option }, option)))
            : h('input', { id, className: 'rw-input', type: 'text', value: values[key], disabled: busy, placeholder: options.placeholder || '', onChange: e => change(key, e.target.value) })) }
      let content
      if (section === 'education') content = [
        textField('school', '学校', { required: true, placeholder: '例如：中国民用航空飞行学院' }), textField('college', '学院 / 院系', { placeholder: '选填' }),
        textField('major', '专业', { required: true }), h(EditField, { key: 'degree', label: '学历', htmlFor: 'rw-entry-education-degree' }, h('select', { id: 'rw-entry-education-degree', className: 'rw-select', value: values.degree, disabled: busy, onChange: e => change('degree', e.target.value) }, [...new Set([values.degree, '本科', '硕士', '博士', '专科', '其他'].filter(Boolean))].map(value => h('option', { key: value, value }, value)))),
        textField('mode', '学习形式', { select: ['全日制', '非全日制', '其他'] }), textField('location', '所在地', { placeholder: '选填' }),
        textField('start', '开始时间', { placeholder: '例如：2023.09' }), textField('end', '结束或预计毕业时间', { placeholder: '例如：2027.06' }),
        textField('rank', '排名或成绩', { placeholder: '选填，例如：专业排名前 10%' }),
        h('div', { className: 'rw-edit-field rw-span-2' }, h('div', { className: 'rw-edit-label' }, '主修课程'), h(TagInput, { value: courses, disabled: busy, ariaLabel: '主修课程', placeholder: '输入课程名后按回车添加', onChange: list => { setCourses(list); onDirty() } }), h('div', { className: 'rw-edit-hint' }, '只列与目标岗位相关或你希望展示的课程即可。')),
        h(EditField, { label: '课程说明', className: 'rw-span-2', htmlFor: 'rw-entry-education-courseNote' }, h('textarea', { id: 'rw-entry-education-courseNote', className: 'rw-textarea', rows: 2, value: values.courseNote, disabled: busy, placeholder: '选填', onChange: e => change('courseNote', e.target.value) })),
      ]
      else if (section === 'credentials') content = [
        textField('name', '证书 / 执照名称', { required: true, placeholder: '例如：大学英语四级（CET-4）' }),
        h(EditField, { key: 'type', label: '类型', required: true, htmlFor: 'rw-entry-credentials-type' }, h('select', { id: 'rw-entry-credentials-type', className: 'rw-select', value: values.type, disabled: busy, onChange: e => change('type', e.target.value) }, [['language', '语言能力'], ['certificate', '资格证书'], ['license', '执照'], ['other', '其他']].map(([value, label]) => h('option', { key: value, value }, label)))),
        textField('level', '级别', { placeholder: '选填，例如：高级、CET-4' }), textField('date', '取得时间', { placeholder: '选填，例如：2025.06' }),
      ]
      else content = [
        textField('name', '荣誉名称', { required: true, placeholder: '例如：国家励志奖学金' }), textField('level', '级别', { placeholder: '选填，例如：国家级' }),
        textField('duration', '获得情况', { placeholder: '选填，例如：连续三年；不确定就留空' }), textField('note', '备注', { textarea: true, rows: 3, placeholder: '选填' }),
      ]
      return h(React.Fragment, null,
        h('p', { className: 'rw-editor-lead' }, `这里编辑${labels[section]}。只填确认属实的内容；不确定的内容宁可不写或留空。`),
        h('div', { className: 'rw-edit-grid' }, content),
        h(EditorActions, { busy, onClose, onSave: save, saveLabel: item?.id ? '保存修改' : `新增${labels[section]}` }))
    }

    function preparePhoto(file) {
      return new Promise((resolve, reject) => {
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return reject(new Error('只支持 JPG、PNG 或 WebP 格式的图片。'))
        if (file.size > 20 * 1024 * 1024) return reject(new Error('原图超过 20 MB，请先换一张更小的证件照。'))
        const objectUrl = URL.createObjectURL(file), image = new Image()
        image.onload = () => {
          try {
            const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
            const width = Math.max(1, Math.round(image.naturalWidth * scale)), height = Math.max(1, Math.round(image.naturalHeight * scale))
            const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
            const context = canvas.getContext('2d'); context.fillStyle = '#ffffff'; context.fillRect(0, 0, width, height); context.drawImage(image, 0, 0, width, height)
            URL.revokeObjectURL(objectUrl)
            resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.9), width, height, originalName: file.name || '证件照.jpg' })
          } catch (error) { URL.revokeObjectURL(objectUrl); reject(new Error(`图片处理失败：${error.message || error}`)) }
        }
        image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('图片无法读取，可能已损坏或不是真正的图片。')) }
        image.src = objectUrl
      })
    }
    function PhotoEditor({ profile, photoDataUrl, busy, onSave, onClose, onDirty }) {
      const [prepared, setPrepared] = useState(null), [localError, setLocalError] = useState(''), [reading, setReading] = useState(false)
      async function choose(event) {
        setLocalError(''); const file = event.target.files && event.target.files[0]; if (!file) return
        setReading(true)
        try { const next = await preparePhoto(file); setPrepared(next); onDirty() } catch (error) { setLocalError(error instanceof Error ? error.message : String(error)) } finally { setReading(false) }
      }
      async function save() { if (!prepared) return; try { await onSave('save_photo', { expectedRevision: profile.revision ?? 0, ...prepared }, '证件照已保存并启用，上一版已自动备份。') } catch { /* shown above */ } }
      return h(React.Fragment, null,
        h('p', { className: 'rw-editor-lead' }, '选择一张清晰的正面证件照。为了生成稳定，图片会统一压缩为 JPG（长边最多 1600 像素，透明底填充白色）。原照片不会被修改。'),
        h('div', { className: 'rw-photo-editor' },
          h('div', { className: 'rw-photo-preview-box' }, h('span', null, prepared ? '待保存预览' : '当前证件照'), (prepared?.dataUrl || photoDataUrl) ? h('img', { src: prepared?.dataUrl || photoDataUrl, alt: '证件照预览' }) : h('div', { className: 'rw-photo-empty' }, '尚未上传')),
          h('div', { className: 'rw-photo-uploader' },
            h('label', { className: `rw-secondary rw-file-button${reading || busy ? ' is-disabled' : ''}` }, reading ? '正在处理图片…' : (photoDataUrl ? '重新选择照片' : '选择证件照'), h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', disabled: reading || busy, onChange: choose })),
            h('div', { className: 'rw-edit-hint' }, '支持 JPG / PNG / WebP。上传后默认在简历中显示，可在“编辑基本资料”里关闭。'),
            prepared ? h('div', { className: 'rw-photo-ready' }, `已准备好：${prepared.originalName}（${prepared.width} × ${prepared.height}）`) : null,
            localError ? h('div', { className: 'rw-inline-error' }, localError) : null)),
        h(EditorActions, { busy: busy || reading, onClose, onSave: save, saveLabel: prepared ? '保存这张证件照' : '请先选择照片', disabled: !prepared }))
    }

    function usableFactIds(material) {
      const ids = new Set()
      for (const entity of ['projects', 'experiences']) for (const owner of material[entity] || []) {
        if (owner.archivedAt) continue
        for (const fact of owner.facts || []) if (fact.status === 'confirmed' && !fact.archivedAt) ids.add(fact.id)
      }
      return ids
    }
    function SkillLevelBadge({ skill, view }) {
      if (!view) return skill.level ? h('span', { className: 'rw-level' }, skill.level) : null
      if (view.needsCalibration) return h('span', { className: 'rw-status rw-status-amber', title: '旧标签不在新规范内，请编辑技能并明确重选' }, '旧标签待校准')
      if (view.hasOpenConflict && !skill.archivedAt) return h('span', { className: 'rw-status rw-status-amber' }, '熟练度待确认')
      if (view.level === '未评级' || !view.level) return h('span', { className: 'rw-level is-unrated', title: '暂不自评；简历只列技能名称，不出现任何等级' }, '未评级')
      return h('span', { className: 'rw-level', title: view.resumeLevel ? `可用于简历的规范标签：${view.resumeLevel}` : `自评等级；${view.evidenceGap ? '尚缺支撑事实，简历暂不标等级' : '简历暂不标等级'}` }, view.level)
    }
    function SkillEditor({ item, material, proficiency, view, busy, onSave, onClose, onDirty }) {
      const [name, setName] = useState(item?.name || ''), [category, setCategory] = useState(item?.category || '编程语言')
      const [level, setLevel] = useState(() => view ? (view.level || '') : (item?.level || '未评级'))
      const [needsCalibration, setNeedsCalibration] = useState(Boolean(view?.needsCalibration))
      const [localError, setLocalError] = useState('')
      const [aliases, setAliases] = useState(item?.aliases || [])
      const [evidenceIds, setEvidenceIds] = useState(() => { const usable = usableFactIds(material); return (item?.evidenceIds || []).filter(id => usable.has(id)) })
      const categories = [...new Set(['编程语言', 'AI 应用', '后端框架', '前端基础', '数据库', '开发工具', '测试与协作', '其他', ...(material.skills || []).map(skill => skill.category).filter(Boolean)])]
      const levels = proficiency?.levels || []
      const unrated = proficiency?.unrated || { value: '未评级', summary: '暂不自评，简历只列技能名称。', standard: '这不是第五级，也不代表不会。只是不对外声称熟练度。', evidenceRequired: false }
      const choices = [unrated, ...levels]
      const requiresEvidence = Boolean(levels.find(option => option.value === level)?.evidenceRequired)
      const evidenceMissing = requiresEvidence && evidenceIds.length === 0
      function choose(value) {
        setLevel(value); setNeedsCalibration(false); setLocalError(''); onDirty()
      }
      async function save() {
        if (!level) { setLocalError('原来的等级不在新规范内。请先明确选择一项熟练度，或选“暂不评级”。'); return }
        setLocalError('')
        const doneText = evidenceMissing
          ? `已保存自评。尚未关联能支撑“${level}”的事实，新简历只列技能名称，不会标注该等级。上一版已备份。`
          : `${item?.id ? '技能修改' : '新技能'}已保存，上一版已备份。`
        try { await onSave('edit_material', { expectedRevision: material.revision ?? 0, op: 'save_entity', entity: 'skills', value: { ...(item?.id ? { id: item.id } : {}), name, category, level, aliases, evidenceIds } }, doneText, { durable: evidenceMissing }) } catch { /* Host 错误显示在顶部 */ }
      }
      return h(React.Fragment, null,
        h('p', { className: 'rw-editor-lead' }, '只写你确实掌握的技能。按真实做到过的行为选择，拿不准就降一级或暂不评级；这里的等级是自评，不是系统认证。'),
        h('div', { className: 'rw-edit-grid' },
          h(EditField, { label: '技能名称', required: true, htmlFor: 'rw-skill-name' }, h('input', { id: 'rw-skill-name', className: 'rw-input', type: 'text', value: name, disabled: busy, placeholder: '例如：Python、Java、数据分析', onChange: e => { setName(e.target.value); onDirty() } })),
          h(EditField, { label: '分类', required: true, htmlFor: 'rw-skill-category' }, h('input', { id: 'rw-skill-category', className: 'rw-input', type: 'text', list: 'rw-skill-category-options', value: category, disabled: busy, onChange: e => { setCategory(e.target.value); onDirty() } }), h('datalist', { id: 'rw-skill-category-options' }, categories.map(value => h('option', { key: value, value })))),
          h(EditField, { label: '别名（选填）' }, h(TagInput, { value: aliases, disabled: busy, ariaLabel: '技能别名', placeholder: '输入别名后按回车', onChange: list => { setAliases(list); onDirty() } }))),
        h('fieldset', { className: 'rw-proficiency-fieldset', disabled: busy },
          h('legend', { className: 'rw-edit-label' }, '熟练度'),
          h('p', { className: 'rw-proficiency-lead' }, '选近期能稳定做到、且能举例说明的最低符合项。等级不看年资、证书数量或自信。'),
          needsCalibration ? h('div', { className: 'rw-alert is-warn rw-inline-warn rw-level-calibration', role: 'status' }, h(Icon, { name: 'warning', size: 15 }), h('span', null, `原标签“${item?.level || '空'}”不在新规范内，不能猜测它的含义。请明确选择一项，确认前简历不会用这个等级。`)) : null,
          h('div', { className: 'rw-level-options' }, choices.map(option => {
            const checked = level === option.value
            return h('label', { key: option.value, className: `rw-level-option${checked ? ' is-selected' : ''}${option.evidenceRequired ? ' is-strong' : ''}` },
              h('input', { type: 'radio', name: 'rw-skill-level', value: option.value, checked, disabled: busy, onChange: () => choose(option.value) }),
              h('span', { className: 'rw-level-choice-body' },
                h('span', { className: 'rw-level-choice-head' }, h('strong', null, option.value), h('span', { className: 'rw-level-choice-summary' }, option.summary), option.evidenceRequired ? h('span', { className: 'rw-level-requirement' }, '强声明 · 需关联事实') : null),
                checked ? h('span', { className: 'rw-level-choice-detail' },
                  h('span', { className: 'rw-level-standard' }, option.standard),
                  option.interview ? h('span', { className: 'rw-level-interview' }, `面试中常被问到：${option.interview}`) : null) : null))
          })),
          h('div', { className: `rw-level-check${evidenceMissing ? ' is-warn' : requiresEvidence ? ' is-ready' : ''}`, role: 'status' },
            evidenceMissing ? h(React.Fragment, null, h(Icon, { name: 'warning', size: 16 }), h('div', null, h('strong', null, '待补证据'), h('span', null, `“${level}”是强声明：可以先保存自评，但还没有关联能支撑它的事实。补证前生成简历只列技能名称，不标注该等级。`)))
              : requiresEvidence ? h(React.Fragment, null, h(Icon, { name: 'check', size: 16 }), h('div', null, h('strong', null, `已关联 ${evidenceIds.length} 条有效事实`), h('span', null, `请确认这些事实直接支撑“${level}”。系统只检查关联是否有效，不替你判断证据够不够硬。`)))
                : level === unrated.value ? h('span', null, '暂不自评：在简历里只列技能名称，不出现等级，也不会显示成“未评级”。')
                  : h('span', null, `${level || '这一等级'}不强制关联事实；能补上真实、相关的事实，面试时更有说服力。`)),
          localError ? h('div', { className: 'rw-inline-error', role: 'alert' }, localError) : null),
        h('div', { className: 'rw-edit-field' }, h('div', { className: 'rw-edit-label' }, '关联事实（选填）', h('span', { className: 'rw-label-note' }, '只选能直接支撑该等级的事实')), h(EvidencePicker, { material, selected: evidenceIds, disabled: busy, onChange: list => { setEvidenceIds(list); onDirty() } })),
        h(EditorActions, { busy, onClose, onSave: save, saveLabel: item?.id ? '保存技能修改' : '新增技能' }))
    }

    function AbilityEditor({ item, material, busy, onSave, onClose, onDirty }) {
      const [name, setName] = useState(item?.name || ''), [category, setCategory] = useState(item?.category || ''), [summary, setSummary] = useState(item?.summary || ''), [tags, setTags] = useState(item?.tags || [])
      const [evidenceIds, setEvidenceIds] = useState(() => { const usable = usableFactIds(material); return (item?.evidenceIds || []).filter(id => usable.has(id)) })
      async function save() {
        if (!evidenceIds.length) { try { await onSave('edit_material', { expectedRevision: material.revision ?? 0, op: 'save_entity', entity: 'abilities', value: { ...(item?.id ? { id: item.id } : {}), name, category, summary, tags, evidenceIds } }, '') } catch { /* Host 返回“至少需要关联一条证据” */ } return }
        try { await onSave('edit_material', { expectedRevision: material.revision ?? 0, op: 'save_entity', entity: 'abilities', value: { ...(item?.id ? { id: item.id } : {}), name, category, summary, tags, evidenceIds } }, `${item?.id ? '能力修改' : '新能力'}已保存，上一版已备份。`) } catch { /* Host 错误显示在顶部 */ }
      }
      return h(React.Fragment, null,
        h('p', { className: 'rw-editor-lead' }, '能力是把事实归纳成可迁移的本领，不能凭空新增。请用下方已确认的事实作为证据，至少选一条。'),
        h('div', { className: 'rw-edit-grid' },
          h(EditField, { label: '能力名称', required: true, htmlFor: 'rw-ability-name' }, h('input', { id: 'rw-ability-name', className: 'rw-input', type: 'text', value: name, disabled: busy, placeholder: '例如：需求分析与测试验证', onChange: e => { setName(e.target.value); onDirty() } })),
          h(EditField, { label: '分类', required: true, htmlFor: 'rw-ability-category' }, h('input', { id: 'rw-ability-category', className: 'rw-input', type: 'text', value: category, disabled: busy, placeholder: '例如：AI 应用、后端开发、团队协作', onChange: e => { setCategory(e.target.value); onDirty() } })),
          h(EditField, { label: '能力说明', required: true, className: 'rw-span-2', htmlFor: 'rw-ability-summary' }, h('textarea', { id: 'rw-ability-summary', className: 'rw-textarea', rows: 3, value: summary, disabled: busy, placeholder: '用一两句话说明这项能力，内容必须能被所选事实直接支持。', onChange: e => { setSummary(e.target.value); onDirty() } })),
          h(EditField, { label: '标签（选填）', className: 'rw-span-2' }, h(TagInput, { value: tags, disabled: busy, ariaLabel: '能力标签', placeholder: '输入标签后按回车', onChange: list => { setTags(list); onDirty() } }))),
        h('div', { className: 'rw-edit-field' }, h('div', { className: 'rw-edit-label' }, '证据事实', h('span', { className: 'rw-required' }, ' *')), h(EvidencePicker, { material, selected: evidenceIds, disabled: busy, onChange: list => { setEvidenceIds(list); onDirty() } })),
        h(EditorActions, { busy, onClose, onSave: save, saveLabel: item?.id ? '保存能力修改' : '新增能力' }))
    }

    function ActivityEditor({ entity, item, material, busy, onSave, onClose, onDirty }) {
      const isExp = entity === 'experiences'
      const [step, setStep] = useState(0)
      const [meta, setMeta] = useState(() => ({ title: item?.title || '', period: item?.period || '', organization: item?.organization || '', location: item?.location || '', roleDefault: item?.roleDefault || item?.perspectives?.[0]?.role || '', stack: item?.stack || [], tags: item?.tags || [] }))
      const [facts, setFacts] = useState(() => (item?.facts || []).filter(fact => fact.status !== 'archived' && !fact.archivedAt).map(fact => ({ id: fact.id, key: fact.id, text: fact.text, manual: isManualFact(fact), status: fact.status, sources: fact.sources || [] })))
      const [views, setViews] = useState(() => (item?.perspectives || []).map(view => ({ id: view.id, key: view.id, label: view.label || view.role || '', role: view.role || '', focus: view.focus || [], forRoles: view.forRoles || [], factIds: (view.factIds || []).filter(id => (item.facts || []).some(fact => fact.id === id && fact.status !== 'archived' && !fact.archivedAt)) })))
      const [forceFactArchive, setForceFactArchive] = useState(false)
      const patchMeta = (key, value) => { setMeta(prev => ({ ...prev, [key]: value })); onDirty() }
      function addFact() { const key = `tmp:new-${Date.now()}-${facts.length}-${Math.random().toString(36).slice(2, 6)}`; setFacts(prev => [...prev, { key, text: '', manual: true, status: 'confirmed', sources: ['manual'] }]); onDirty() }
      function updateFact(key, text) { setFacts(prev => prev.map(fact => fact.key === key ? { ...fact, text } : fact)); onDirty() }
      function removeFact(key) {
        const fact = facts.find(entry => entry.key === key); if (!fact) return
        if (fact.id) {
          const impact = evidenceImpactLocal(material, [fact.id])
          if (impact.skills.length || impact.abilities.length) {
            if (!window.confirm(`移除这条事实会影响关联证据：${impactSentence(impact)}。\n\n确定同时移除这些证据关联吗？被停用的能力可在保存后重新关联证据并恢复。`)) return
            setForceFactArchive(true)
          }
        }
        setFacts(prev => prev.filter(entry => entry.key !== key)); setViews(prev => prev.map(view => ({ ...view, factIds: view.factIds.filter(id => id !== key) }))); onDirty()
      }
      function addView() { const key = `tmp:view-${Date.now()}-${views.length}`; setViews(prev => [...prev, { key, label: meta.roleDefault || '', role: meta.roleDefault || '', focus: [], forRoles: [], factIds: facts.filter(fact => fact.status === 'confirmed').map(fact => fact.key) }]); onDirty() }
      function updateView(key, patch) { setViews(prev => prev.map(view => view.key === key ? { ...view, ...patch } : view)); onDirty() }
      async function save() {
        const value = { ...(item?.id ? { id: item.id } : {}), title: meta.title, period: meta.period, organization: meta.organization, location: meta.location, roleDefault: meta.roleDefault, stack: meta.stack, ...(isExp ? { tags: meta.tags } : {}), facts: facts.map(fact => ({ ...(fact.id ? { id: fact.id } : {}), key: fact.key, text: fact.text })) }
        if (forceFactArchive) value.forceFactArchive = true
        if (views.length) value.perspectives = views.map(view => ({ ...(view.id ? { id: view.id } : {}), label: view.label, role: view.role, focus: view.focus, forRoles: view.forRoles, factIds: view.factIds }))
        const removedExisting = (item?.facts || []).some(fact => fact.status !== 'archived' && !fact.archivedAt && isManualFact(fact) && !facts.some(entry => entry.id === fact.id))
        const removedNote = removedExisting ? ' 被移除的事实已停用，可在该卡片下方的“已停用的事实”中恢复。' : ''
        const impactNote = forceFactArchive ? ' 相关技能或能力的证据关联已按确认同步调整；被停用的能力需重新关联证据后恢复。' : ''
        try { await onSave('edit_material', { expectedRevision: material.revision ?? 0, op: 'save_entity', entity, value }, `${isExp ? '工作经历' : '项目'}已保存，上一版已备份。${removedNote}${impactNote}`, { durable: Boolean(removedNote || impactNote) }) } catch { /* Host 错误显示在顶部 */ }
      }
      const stepLabels = ['基本信息', '事实清单', '角色视角']
      const stepBar = h('div', { className: 'rw-wizard-steps', role: 'group', 'aria-label': '编辑步骤' }, stepLabels.map((label, index) => h('button', { key: label, type: 'button', className: `rw-wizard-step${index === step ? ' is-active' : ''}${index < step ? ' is-done' : ''}`, disabled: busy, 'aria-current': index === step ? 'step' : undefined, onClick: () => setStep(index) }, h('span', null, index + 1), label)))
      let content
      if (step === 0) {
        content = h(React.Fragment, null,
          h('p', { className: 'rw-editor-lead' }, '先填基本信息。时间、组织、地点等没有把握的字段可以留空，不要猜。'),
          h('div', { className: 'rw-edit-grid' },
            h(EditField, { label: isExp ? '经历名称 / 岗位' : '项目名称', required: true, className: 'rw-span-2', htmlFor: 'rw-activity-title' }, h('input', { id: 'rw-activity-title', className: 'rw-input', type: 'text', value: meta.title, disabled: busy, placeholder: isExp ? '例如：后端开发实习生' : '例如：校园二手交易平台', onChange: e => patchMeta('title', e.target.value) })),
            h(EditField, { label: '时间', hint: '例如：2026.03–2026.06；不明确可留空', htmlFor: 'rw-activity-period' }, h('input', { id: 'rw-activity-period', className: 'rw-input', type: 'text', value: meta.period, disabled: busy, onChange: e => patchMeta('period', e.target.value) })),
            h(EditField, { label: isExp ? '单位 / 组织' : '所属组织（选填）', htmlFor: 'rw-activity-org' }, h('input', { id: 'rw-activity-org', className: 'rw-input', type: 'text', value: meta.organization, disabled: busy, onChange: e => patchMeta('organization', e.target.value) })),
            h(EditField, { label: '地点（选填）', htmlFor: 'rw-activity-location' }, h('input', { id: 'rw-activity-location', className: 'rw-input', type: 'text', value: meta.location, disabled: busy, placeholder: '例如：成都、远程', onChange: e => patchMeta('location', e.target.value) })),
            h(EditField, { label: '你的角色', required: true, hint: '只填真实角色，不要为了某个岗位临时升级称谓。', htmlFor: 'rw-activity-role' }, h('input', { id: 'rw-activity-role', className: 'rw-input', type: 'text', value: meta.roleDefault, disabled: busy, placeholder: isExp ? '例如：后端开发实习生' : '例如：独立开发、项目组长 + 后端开发', onChange: e => patchMeta('roleDefault', e.target.value) })),
            h(EditField, { label: '技术栈 / 使用工具（选填）', className: 'rw-span-2' }, h(TagInput, { value: meta.stack, disabled: busy, ariaLabel: '技术栈或使用工具', placeholder: '例如：Python，输入后按回车添加', onChange: list => patchMeta('stack', list) })),
            isExp ? h(EditField, { label: '经历标签（选填）', className: 'rw-span-2' }, h(TagInput, { value: meta.tags, disabled: busy, ariaLabel: '经历标签', placeholder: '例如：后端开发，输入后按回车', onChange: list => patchMeta('tags', list) })) : null))
      } else if (step === 1) {
        content = h(React.Fragment, null,
          h('p', { className: 'rw-editor-lead' }, '一条事实只写一件真实、可核对的事。数字、工具、角色必须确实发生过；不确定的不要写。'),
          h('div', { className: 'rw-fact-editor-list' }, facts.length ? facts.map((fact, index) => h('div', { key: fact.key, className: `rw-fact-editor${fact.manual ? ' is-manual' : ' is-locked'}` },
            h('div', { className: 'rw-fact-editor-head' }, h('span', { className: 'rw-fact-number' }, `事实 ${index + 1}`), h('span', { className: `rw-origin-badge${fact.manual ? ' is-manual' : ''}` }, fact.manual ? '本人补充 · 可编辑' : `原始出处 · ${sourceText(fact.sources, material.sources) || '只读'}`), fact.manual ? h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => removeFact(fact.key) }, '移除') : null),
            fact.manual ? h('textarea', { className: 'rw-textarea rw-fact-textarea', rows: 3, value: fact.text, disabled: busy, 'aria-label': `事实 ${index + 1} 的内容`, placeholder: '例如：独立实现 3 个核心接口，并完成接口自测。', onChange: e => updateFact(fact.key, e.target.value) })
              : h('div', { className: 'rw-locked-fact' }, fact.text, h('div', { className: 'rw-edit-hint' }, fact.status === 'pending' ? '这条事实仍在等待冲突确认。' : '为避免改写来源凭证，原文在此只读。如需纠错，请保存后在该事实卡片旁点“添加更正事实”。'))))
          : h('div', { className: 'rw-empty-mini' }, '还没有事实。点下面按钮，用一句朴素的话写下第一件真实做过的事。')),
          h('button', { type: 'button', className: 'rw-secondary rw-add-fact', disabled: busy, onClick: addFact }, h(Icon, { name: 'plus', size: 15 }), '添加一条事实'),
          h('div', { className: 'rw-edit-hint rw-fact-tip' }, '这里只写你亲自做过、能说清楚的真实内容。保存后，被移除的本人补充事实会进入“已停用”，可以恢复，不会永久删除。'))
      } else {
        content = h(React.Fragment, null,
          h('p', { className: 'rw-editor-lead' }, `角色视角决定某一份简历用哪个身份讲述${isExp ? '这段经历' : '这个项目'}。同一${isExp ? '经历' : '项目'}可以保留多个视角，但每份简历只会选一个。不熟悉可以先不设置，系统会自动生成默认视角。`),
          views.length ? views.map((view, index) => h('div', { key: view.key, className: 'rw-view-card' },
            h('div', { className: 'rw-view-head' }, h('strong', null, `视角 ${index + 1}`), view.id ? null : h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => { setViews(prev => prev.filter(entry => entry.key !== view.key)); onDirty() } }, '取消这个新视角')),
            h('div', { className: 'rw-edit-grid' },
              h(EditField, { label: '视角名称', required: true, htmlFor: `rw-view-label-${index}` }, h('input', { id: `rw-view-label-${index}`, className: 'rw-input', type: 'text', value: view.label, disabled: busy, placeholder: '例如：后端开发', onChange: e => updateView(view.key, { label: e.target.value }) })),
              h(EditField, { label: '这个视角下的角色称谓', required: true, htmlFor: `rw-view-role-${index}` }, h('input', { id: `rw-view-role-${index}`, className: 'rw-input', type: 'text', value: view.role, disabled: busy, placeholder: '例如：后端开发', onChange: e => updateView(view.key, { role: e.target.value }) })),
              h(EditField, { label: '视角重点（选填）' }, h(TagInput, { value: view.focus, disabled: busy, ariaLabel: `视角 ${index + 1} 的重点`, placeholder: '例如：接口开发，按回车添加', onChange: list => updateView(view.key, { focus: list }) })),
              h(EditField, { label: '适合岗位（选填）' }, h(TagInput, { value: view.forRoles, disabled: busy, ariaLabel: `视角 ${index + 1} 适合的岗位`, placeholder: '例如：Java 后端，按回车添加', onChange: list => updateView(view.key, { forRoles: list }) }))),
            h('div', { className: 'rw-view-facts' }, h('div', { className: 'rw-edit-label' }, '这个视角可以引用哪些事实', h('span', { className: 'rw-label-note' }, `已勾选 ${view.factIds.length} 条`)),
              facts.length ? facts.map(fact => h('label', { key: fact.key, className: `rw-view-fact${view.factIds.includes(fact.key) ? ' is-selected' : ''}` }, h('input', { type: 'checkbox', checked: view.factIds.includes(fact.key), disabled: busy, onChange: e => { const next = e.target.checked ? [...view.factIds, fact.key] : view.factIds.filter(id => id !== fact.key); updateView(view.key, { factIds: [...new Set(next)] }) } }), h('span', null, fact.text || '（新事实尚未填写内容）'))) : h('div', { className: 'rw-empty-mini' }, '先在“事实清单”添加事实，再回来选择。')))) : h('div', { className: 'rw-auto-view-note' }, h(Icon, { name: 'spark', size: 16 }), h('div', null, h('strong', null, '将自动创建默认视角'), h('p', null, `保存时会用你的角色“${meta.roleDefault || '项目成员'}”作为视角名称，并自动纳入所有已确认的本人事实。也可以点下方按钮，现在就为不同岗位设置多个视角。`) )),
          h('button', { type: 'button', className: 'rw-secondary rw-add-fact', disabled: busy, onClick: addView }, h(Icon, { name: 'plus', size: 15 }), '添加一个角色视角'))
      }
      return h(React.Fragment, null, stepBar, content,
        h('div', { className: 'rw-editor-actions rw-wizard-actions' },
          h('button', { type: 'button', className: 'rw-secondary', onClick: onClose, disabled: busy }, '取消'),
          h('div', { className: 'rw-wizard-nav' }, step > 0 ? h('button', { type: 'button', className: 'rw-secondary', onClick: () => setStep(step - 1), disabled: busy }, '上一步') : null,
            step < 2 ? h('button', { type: 'button', className: 'rw-primary rw-editor-save', onClick: () => setStep(step + 1), disabled: busy }, '下一步') : h('button', { type: 'button', className: 'rw-primary rw-editor-save', onClick: save, disabled: busy }, busy ? '正在保存…' : (isExp ? '保存工作经历' : '保存项目')))))
    }

    function CorrectionEditor({ fact, busy, onSave, onClose, onDirty }) {
      const [text, setText] = useState(fact?.text || '')
      async function save() { try { await onSave('edit_material', { expectedRevision: fact.materialRevision ?? 0, op: 'add_correction', entityId: fact.entityId, factId: fact.factId, text }, '已新增更正事实并替代旧事实；原事实已保留并停用。') } catch { /* shown above */ } }
      return h(React.Fragment, null,
        h('div', { className: 'rw-original-quote' }, h('strong', null, '原始出处的内容（只读保留）'), h('p', null, fact?.text || '')),
        h('p', { className: 'rw-editor-lead' }, '请把原文改成你确认准确的表述。保存后会新建一条“本人补充”的事实，自动替代旧事实，并继承原来的角色视角与技能、能力证据关联；原始记录不会删除。'),
        h(EditField, { label: '更正后的事实内容', required: true, htmlFor: 'rw-correction-text' }, h('textarea', { id: 'rw-correction-text', className: 'rw-textarea rw-fact-textarea', rows: 5, value: text, disabled: busy, onChange: e => { setText(e.target.value); onDirty() } })),
        h(EditorActions, { busy, onClose, onSave: save, saveLabel: '保存更正事实' }))
    }

    function Workbench(props) {
      const ctx = props.ctx
      const [tab, setTab] = useState('personal')
      const [mview, setMview] = useState('projects')
      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState('')
      const [toast, setToast] = useState(null)
      const [guidance, setGuidance] = useState(null)
      const [actionError, setActionError] = useState('')
      const [reload, setReload] = useState(0)
      const [perspective, setPerspective] = useState({})
        const [expandedFacts, setExpandedFacts] = useState({})
      const [query, setQuery] = useState('')
      const [modal, setModal] = useState(null)
      const [modalText, setModalText] = useState('')
      const [modalError, setModalError] = useState('')
      const [editor, setEditor] = useState(null)
      const [editorError, setEditorError] = useState('')
      const [editorDirty, setEditorDirty] = useState(false)
      const [showArchived, setShowArchived] = useState(false)
      const [busy, setBusy] = useState(false)
      const [form, setForm] = useState({ role: '', company: '', jd: '' })
      const [submitError, setSubmitError] = useState('')
      const [opening, setOpening] = useState('')
      const [starInviteState, setStarInviteState] = useState(readStarInviteState)
      const [rootPathDraft, setRootPathDraft] = useState('')
      const [rootAction, setRootAction] = useState('')
      const [compatBusy, setCompatBusy] = useState('')
      const [compatAdvanced, setCompatAdvanced] = useState(false)
      const [edgePathDraft, setEdgePathDraft] = useState('')
      const [pythonPathDraft, setPythonPathDraft] = useState('')
      const [jobActionBusy, setJobActionBusy] = useState('')
      const sid = lastSessionId
      const editorPanelRef = React.useRef(null)
      const editorReturnFocusRef = React.useRef(null)
      const closeEditorRef = React.useRef(null)
      const noticeSeqRef = React.useRef(0)
      const toastTimerRef = React.useRef(null)
      const toastRef = React.useRef(null)
      const toastFocusOriginRef = React.useRef(null)
      if (!toastTimerRef.current) toastTimerRef.current = createNoticeTimer({ onExpire: id => setToast(current => current && current.id === id ? null : current) })

      function dismissToast() {
        toastTimerRef.current.clear()
        toastFocusOriginRef.current = null
        setToast(null)
      }
      function showToast(message) {
        const id = ++noticeSeqRef.current
        toastFocusOriginRef.current = null
        toastTimerRef.current.arm(id, successNoticeMs(message))
        setToast({ id, message })
      }
      function showSuccess(message, options = {}) {
        if (!message) return
        if (options.durable) setGuidance({ id: ++noticeSeqRef.current, message })
        else showToast(message)
      }
      function closeToast() {
        const origin = toastFocusOriginRef.current
        const hadFocus = Boolean(toastRef.current && document.activeElement && toastRef.current.contains(document.activeElement))
        dismissToast()
        if (hadFocus && origin && origin.isConnected && typeof origin.focus === 'function') { try { origin.focus({ preventScroll: true }) } catch { /* focus best effort */ } }
      }
      function trackToastPointer(event) {
        if (!toast || !toastRef.current) return
        const rect = toastRef.current.getBoundingClientRect()
        const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
        if (inside) toastTimerRef.current.pause('hover')
        else toastTimerRef.current.resume('hover')
      }

      useEffect(() => {
        let cancelled = false
        if (!sid) { setLoading(false); setLoadError('还没有找到可以接活儿的 DSH 会话。请先回对话页停留一下，再从左侧进入简历工作台。'); return () => { cancelled = true } }
        setLoading(true); setLoadError('')
        callHost(ctx, sid, 'state', {}).then(value => { if (!cancelled) setState(value) }).catch(error => { if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error)) }).finally(() => { if (!cancelled) setLoading(false) })
        return () => { cancelled = true }
      }, [sid, reload])
      useEffect(() => () => { toastTimerRef.current.dispose() }, [])
      useEffect(() => {
        const settings = state && state.capabilities && state.capabilities.settings
        if (!settings) return
        setEdgePathDraft(settings.edgePath || '')
        setPythonPathDraft(settings.pythonPath || '')
      }, [state && state.capabilities && state.capabilities.settings && state.capabilities.settings.edgePath, state && state.capabilities && state.capabilities.settings && state.capabilities.settings.pythonPath])
      useEffect(() => {
        if (!editor) return undefined
        const panel = editorPanelRef.current
        editorReturnFocusRef.current = document.activeElement
        const first = panel && (panel.querySelector('input:not([type="file"]):not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled])') || panel.querySelector('button:not([disabled])'))
        if (first) { try { first.focus({ preventScroll: true }) } catch { /* focus best effort */ } }
        const focusables = () => panel ? [...panel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(node => node.offsetParent !== null) : []
        function handleKey(event) {
          if (event.key === 'Escape') { event.preventDefault(); if (closeEditorRef.current) closeEditorRef.current(); return }
          if (event.key !== 'Tab') return
          const nodes = focusables(); if (!nodes.length) { event.preventDefault(); return }
          const at = nodes.indexOf(document.activeElement)
          if (event.shiftKey && at <= 0) { event.preventDefault(); nodes[nodes.length - 1].focus() }
          else if (!event.shiftKey && at === nodes.length - 1) { event.preventDefault(); nodes[0].focus() }
        }
        document.addEventListener('keydown', handleKey)
        return () => {
          document.removeEventListener('keydown', handleKey)
          const previous = editorReturnFocusRef.current
          if (previous && typeof previous.focus === 'function') { try { previous.focus({ preventScroll: true }) } catch { /* focus best effort */ } }
        }
      }, [editor && editor.key])

      let sessionSummary
      try { const list = ctx.sessions && ctx.sessions.list && ctx.sessions.list.getSnapshot(); sessionSummary = sid && list && list.byId ? list.byId[sid] : undefined } catch { sessionSummary = undefined }
      const workspaceOk = Boolean(state && sessionSummary && normalizePath(sessionSummary.cwd) === normalizePath(state.root))
      const sessionName = sessionSummary ? (sessionSummary.displayTitle || sessionSummary.title || '当前会话') : '未找到上次会话'
      const workspaceName = state && state.root ? state.root.split(/[\\/]/).filter(Boolean).pop() : '未读取'
      function refresh() { dismissToast(); setActionError(''); setReload(n => n + 1) }
      function updateStarInvite(value) { setStarInviteState(value); writeStarInviteState(value) }
      const updateForm = (field, value) => setForm(prev => ({ ...prev, [field]: value }))

      async function act(action, payload, okText, okOptions = {}) {
        setBusy(true); dismissToast(); setActionError(''); setLoadError('')
        try { const result = await callHost(ctx, sid, action, payload); showSuccess(okText, okOptions); setReload(n => n + 1); return result }
        catch (error) { const message = error instanceof Error ? error.message : String(error); if (editor) setEditorError(message); else if (modal) setModalError(message); else setActionError(message); throw error }
        finally { setBusy(false) }
      }
      function openEditor(kind, title, subtitle, extra = {}) { dismissToast(); setEditor({ kind, title, subtitle: subtitle || '', ...extra, key: `${Date.now()}-${Math.random()}` }); setEditorError(''); setEditorDirty(false) }
      function closeEditor() {
        if (busy) return
        if (editorDirty && !window.confirm('还有未保存的修改，确定放弃吗？')) return
        setEditor(null); setEditorError(''); setEditorDirty(false)
      }
      closeEditorRef.current = closeEditor
      async function submitEditor(action, payload, okText, okOptions = {}) {
        setBusy(true); setEditorError(''); dismissToast(); setActionError(''); setLoadError('')
        try {
          const result = await callHost(ctx, sid, action, payload)
          showSuccess(okText, okOptions)
          setEditorDirty(false); setEditor(null); setReload(n => n + 1); return result
        } catch (error) { setEditorError(error instanceof Error ? error.message : String(error)); throw error }
        finally { setBusy(false) }
      }
      async function discardDraftAndReload() {
        if (busy) return
        if (!window.confirm('将放弃当前抽屉里尚未保存的修改，并载入磁盘上的最新资料。这个操作不能撤销，确定继续吗？')) return
        setBusy(true); dismissToast(); setActionError('')
        try {
          const value = await callHost(ctx, sid, 'state', {})
          setState(value); setEditor(null); setEditorError(''); setEditorDirty(false); setLoadError(''); setGuidance({ id: ++noticeSeqRef.current, message: '已载入最新资料，请重新打开刚才的条目再修改。' })
        } catch (error) { setEditorError(error instanceof Error ? error.message : String(error)) }
        finally { setBusy(false) }
      }
      function openJson(title, object, action, entity) { dismissToast(); setModal({ title, action, entity }); setModalText(JSON.stringify(object, null, 2)); setModalError('') }
      async function saveModal() {
        setModalError(''); let value
        try { value = JSON.parse(modalText) } catch (error) { setModalError(`JSON 格式有误：${error.message}`); return }
        try {
          if (modal.action === 'save_profile') await act('save_profile', { profile: value }, '个人信息已保存，上一版已备份。')
          else if (modal.action === 'save_material') await act('save_material', { material: value }, '职业素材库已保存，上一版已备份。')
          else await act('upsert_entity', { entity: modal.entity, value }, '条目已保存，上一版已备份。')
          setModal(null)
        } catch { /* message is shown in the modal */ }
      }
      async function resolve(scope, id, choice) { try { await act('resolve_conflict', { scope, id, choice }, '已记录你的选择，相关事实现在可以在生成时使用。') } catch { /* shown above */ } }
      async function archiveProfileItem(section, item) {
        const title = item.name || item.school || '这条资料'
        if (!window.confirm(`确定停用“${title}”吗？停用后不会用于新简历，但可以在“查看已停用”中恢复。`)) return
        try { await act('archive_profile_entry', { expectedRevision: state.profile.revision ?? 0, section, id: item.id }, `“${title}”已停用，可在已停用列表中恢复。`) } catch { /* shown above */ }
      }
      async function restoreProfileItem(section, item) {
        const title = item.name || item.school || '这条资料'
        try { await act('restore_profile_entry', { expectedRevision: state.profile.revision ?? 0, section, id: item.id }, `“${title}”已恢复。`) } catch { /* shown above */ }
      }
      async function archiveMaterialItem(entity, item) {
        const label = entity === 'skills' || entity === 'abilities' ? item.name : item.title
        let force = false, extra = ''
        if (entity === 'projects' || entity === 'experiences') {
          const ids = (item.facts || []).filter(fact => fact.status === 'confirmed' && !fact.archivedAt).map(fact => fact.id)
          const impact = evidenceImpactLocal(state.material, ids)
          if (impact.skills.length || impact.abilities.length) { force = true; extra = `\n\n注意：停用后还会${impactSentence(impact)}。被停用的能力需要重新关联证据后才能恢复使用。` }
        }
        if (!window.confirm(`确定停用“${label}”吗？它不会用于新简历，可以在“查看已停用”中恢复。${extra}`)) return
        try { await act('edit_material', { expectedRevision: state.material.revision ?? 0, op: 'archive_entity', entity, id: item.id, force }, `“${label}”已停用，可在已停用列表中恢复。`) } catch { /* shown above */ }
      }
      async function restoreMaterialItem(entity, item) {
        const label = entity === 'skills' || entity === 'abilities' ? item.name : item.title
        const note = entity === 'projects' || entity === 'experiences'
          ? `“${label}”本身已恢复，后续新简历可重新选用。停用时移除的证据关联不会自动回滚；请检查相关技能和能力，必要时重新关联证据并保存。`
          : entity === 'abilities' ? `“${label}”已恢复；如果仍显示“待核实”，请点“编辑”补充证据并保存。` : `“${label}”已恢复，后续新简历可重新选用。`
        try { await act('edit_material', { expectedRevision: state.material.revision ?? 0, op: 'restore_entity', entity, id: item.id }, note, { durable: entity !== 'skills' }) } catch { /* shown above */ }
      }
      async function archiveFact(owner, entity, fact) {
        const impact = evidenceImpactLocal(state.material, [fact.id])
        let extra = ''
        if (impact.skills.length || impact.abilities.length) extra = `\n\n注意：停用这条事实会${impactSentence(impact)}。被停用的能力需要重新关联证据后才能恢复使用。`
        if (!window.confirm(`确定停用这条事实吗？可在项目的“已停用事实”中恢复。${extra}`)) return
        try { await act('edit_material', { expectedRevision: state.material.revision ?? 0, op: 'archive_fact', entityId: owner.id, entity, factId: fact.id, force: impact.skills.length + impact.abilities.length > 0 }, '事实已停用；如有引用，相关关联已按确认同步处理。', { durable: true }) } catch { /* shown above */ }
      }
      async function restoreFact(owner, entity, fact) {
        try { await act('edit_material', { expectedRevision: state.material.revision ?? 0, op: 'restore_fact', entityId: owner.id, entity, factId: fact.id }, '事实已恢复，后续新简历可以重新选用。停用时移除的证据关联不会自动恢复，请在相关技能或能力中重新关联并保存。', { durable: true }) } catch { /* shown above */ }
      }
      function openCorrection(owner, entity, fact) { openEditor('correction', '添加更正事实', `原事实属于“${owner.title}”。原始内容保留，只新增一条本人更正的表述。`, { fact: { text: fact.text, factId: fact.id, entityId: owner.id, entity, materialRevision: state.material.revision ?? 0 } }) }
      async function submitGenerate() {
        setSubmitError(''); if (!form.role.trim() || !form.company.trim()) return setSubmitError('请填写目标岗位和公司名。'); if (form.jd.trim().length < 20) return setSubmitError('请粘贴完整的 JD（至少 20 个字符）。'); if (!sid || !sessionSummary) return setSubmitError('没有可用的 DSH 会话，请先回对话页。'); if (!workspaceOk) return setSubmitError(`当前会话没有绑定到“${state?.workspace?.title || state?.title || '我的简历工作台'}”工作区，请先打开该工作区里的一个会话。`)
        if (state && state.capabilities && state.capabilities.model && state.capabilities.model.status === 'missing') return setSubmitError('当前 DSH 还没有已配置的模型。请先在 DSH 模型设置中配置，再回到这里点击“重新检测”。你的资料和表单内容都还在。')
        setBusy(true)
        try { const result = await callHost(ctx, sid, 'generate', form); setState(prev => prev ? { ...prev, jobs: [result.job, ...(prev.jobs || []).filter(j => j.id !== result.job.id)] } : prev); setForm(prev => ({ ...prev, jd: '' })); ctx.layout.selectPanel('conversation') }
        catch (error) { setSubmitError(error instanceof Error ? error.message : String(error)) } finally { setBusy(false) }
      }
      async function openOutput(job) { setSubmitError(''); setOpening(job.id); try { await callHost(ctx, sid, 'open', { id: job.id }) } catch (error) { setSubmitError(error instanceof Error ? error.message : String(error)) } finally { setOpening('') } }
      async function refreshCapabilities() {
        if (busy || compatBusy) return
        setCompatBusy('refresh'); setActionError(''); dismissToast()
        try {
          const result = await callHost(ctx, sid, 'refresh_capabilities', {})
          setState(prev => prev ? { ...prev, capabilities: result.capabilities } : prev)
          setGuidance({ id: ++noticeSeqRef.current, message: capabilitySummary(result.capabilities) })
        } catch (error) { setActionError(error instanceof Error ? error.message : String(error)) }
        finally { setCompatBusy('') }
      }
      async function saveCapabilityPath(tool) {
        if (busy || compatBusy) return
        const path = tool === 'edge' ? edgePathDraft.trim() : pythonPathDraft.trim()
        setCompatBusy(tool); setActionError(''); dismissToast()
        try {
          const result = await callHost(ctx, sid, 'set_capability_path', { tool, path })
          setState(prev => prev ? { ...prev, capabilities: result.capabilities } : prev)
          setGuidance({ id: ++noticeSeqRef.current, message: `${path ? '自定义路径已保存。' : '已清除自定义路径，恢复自动检测。'}${capabilitySummary(result.capabilities)}` })
        } catch (error) { setActionError(error instanceof Error ? error.message : String(error)) }
        finally { setCompatBusy('') }
      }
      async function copyFixCommand(text) {
        try {
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('当前界面不提供剪贴板写入')
          await navigator.clipboard.writeText(text)
          showSuccess('命令已复制，请在终端中自行运行；插件不会替你执行安装。')
        } catch { setActionError('没有复制成功。请手动选中命令文本复制，并确认终端使用的是同一套 Python。') }
      }
      async function handleJobAction(action, job) {
        if (busy || compatBusy || jobActionBusy) return
        if (action === 'cancel_job' && !window.confirm('取消这份等待中的任务吗？插件会拒绝它之后提交的生成或交付更新；如果 DSH 正在回复，请另外停止该会话。已生成的文件不会被删除。')) return
        setJobActionBusy(`${action}:${job.id}`); setActionError(''); dismissToast()
        try {
          const result = await callHost(ctx, sid, action, { id: job.id })
          setState(prev => prev ? { ...prev, jobs: (prev.jobs || []).map(item => item.id === result.job.id ? result.job : item), ...(result.capabilities ? { capabilities: result.capabilities } : {}) } : prev)
          if (action === 'retry_export') {
            if (result.exported) showSuccess('PDF 已重新导出并通过单页与文字核验，可以打开成品了。', { durable: true })
            else setGuidance({ id: ++noticeSeqRef.current, message: result.job.note || '仍未满足导出条件，请查看生成条件并补齐环境。' })
          } else showSuccess('任务已取消；插件不会再接受这份任务的后续更新。已保存的文件不会被删除。')
          setReload(n => n + 1)
        } catch (error) { setActionError(error instanceof Error ? error.message : String(error)); setReload(n => n + 1) }
        finally { setJobActionBusy('') }
      }
      async function reRegisterWorkspace() { try { await act('ensure_workspace', {}, '已重新添加到 DSH 工作区。') } catch { /* shown above */ } }
      async function chooseRoot(payload, actionKey) {
        if (busy) return
        setBusy(true); setRootAction(actionKey); setActionError(''); setGuidance(null); dismissToast()
        try {
          const result = await callHost(ctx, sid, 'choose_root', payload)
          const message = result.migration && result.migration.migrated
            ? `旧版资料已完整备份、校验并迁移到：${result.root}。旧“简历夹”没有改动；请从左侧打开新工作区里的会话。`
            : `工作台现在使用：${result.root}。原文件夹保持原样；请从左侧打开对应工作区里的会话。`
          setGuidance({ id: ++noticeSeqRef.current, message }); setRootPathDraft(''); setReload(n => n + 1)
        } catch (error) { setActionError(error instanceof Error ? error.message : String(error)) }
        finally { setBusy(false); setRootAction('') }
      }
      async function migrateLegacy() { if (!window.confirm('将把事实库、照片和投递记录迁移到桌面的“我的简历工作台”。会先在新区完整备份旧资料，旧目录不会改动；完成后请在新工作区打开一个会话。确定迁移吗？')) return; try { await act('migrate_v2', {}, '已迁移到“我的简历工作台”。旧资料已备份保留，请从左侧打开新工作区中的一个会话。', { durable: true }) } catch { /* shown above */ } }

      const header = h('header', { className: 'rw-brand' },
        h('span', { className: 'rw-brand-mark', 'aria-hidden': true }, h(Icon, { name: 'book', size: 18 })),
        h('div', { className: 'rw-brand-eyebrow' }, '个人职业档案'),
        h('h1', { className: 'rw-brand-title' }, '简历工作台'),
        h('p', { className: 'rw-brand-subtitle' }, '把真实经历，整理成一份有分量的简历。'))
      const binderFoot = h('div', { className: 'rw-binder-foot' },
        h('span', { className: 'rw-local-badge' }, h('span', { className: 'rw-pulse' }), '事实库 · DSH 生成'),
        h('button', { type: 'button', className: 'rw-icon-button', onClick: refresh, disabled: loading, title: '重新读取资料库和任务状态', 'aria-label': '刷新工作台' }, h(Icon, { name: 'refresh', size: 15 }), h('span', null, '刷新')))
      const isConflict = Boolean(state && state.rootState === 'conflict')
      const starInvite = isConflict ? null : h(StarInvite, { state: starInviteState, onVisit: () => updateStarInvite('compact'), onDismiss: () => updateStarInvite('hidden') })
      const tabs = isConflict ? null : h('nav', { className: 'rw-tabs', 'aria-label': '简历工作台功能' },
        h('button', { type: 'button', className: `rw-tab${tab === 'personal' ? ' is-active' : ''}`, onClick: () => setTab('personal'), 'aria-current': tab === 'personal' ? 'page' : undefined }, h(Icon, { name: 'user', size: 17 }), '个人信息'),
        h('button', { type: 'button', className: `rw-tab${tab === 'material' ? ' is-active' : ''}`, onClick: () => setTab('material'), 'aria-current': tab === 'material' ? 'page' : undefined }, h(Icon, { name: 'book', size: 17 }), '职业素材库', h('span', { className: 'rw-tab-count' }, state && state.material ? ['skills', 'abilities', 'projects', 'experiences'].reduce((total, key) => total + state.material[key].filter(item => !item.archivedAt).length, 0) : 0)),
        h('button', { type: 'button', className: `rw-tab${tab === 'generate' ? ' is-active' : ''}`, onClick: () => setTab('generate'), 'aria-current': tab === 'generate' ? 'page' : undefined }, h(Icon, { name: 'spark', size: 17 }), '生成简历', h('span', { className: 'rw-tab-dot' }, 'DSH')))

      let body
      if (loading && !state) body = h('div', { className: 'rw-loading' }, h('span', { className: 'rw-spinner' }), '正在读取个人资料库…')
      else if (loadError && !state) body = h('div', { className: 'rw-alert is-error' }, h(Icon, { name: 'warning', size: 18 }), h('div', null, h('strong', null, '工作台暂时读不到数据'), h('p', null, loadError), h('button', { type: 'button', className: 'rw-button is-small', onClick: refresh }, '再试一次')))
      else if (isConflict) {
        const conflict = state.conflict, legacy = Boolean(conflict.legacyFound)
        const suggestion = conflict.suggestedRoot, draft = rootPathDraft.trim()
        const choiceButton = (key, payload, label, className = 'rw-primary') => h('button', { type: 'button', className, disabled: busy || (key.startsWith('custom') && !draft), onClick: () => chooseRoot(payload, key) }, rootAction === key ? '正在处理…' : label)
        body = h('div', { className: 'rw-panel rw-root-conflict' },
          h('section', { className: 'rw-form-card rw-root-guard' },
            h('div', { className: 'rw-card-kicker' }, '数据位置保护'),
            h('h2', null, '先确认工作台放在哪里'),
            h('div', { className: 'rw-alert is-warn', role: 'alert' }, h(Icon, { name: 'warning', size: 18 }), h('div', null, h('strong', null, '工作台没有向这个已有位置写入任何内容'), h('p', null, conflict.message))),
            h('p', { className: 'rw-field-help' }, '工作台不会删除、重命名或自动合并这个文件夹。请保留它，在下面选一个新位置；新资料会保存到那里，原文件夹保持原样。'),
            legacy ? h('div', { className: 'rw-alert' }, h(Icon, { name: 'book', size: 17 }), h('div', null, h('strong', null, '同时发现了旧版“简历夹”里的资料'), h('p', null, '建议将旧版事实库、照片和投递记录完整备份并迁移到新位置。旧“简历夹”和当前同名文件夹都不会被改动。'))) : null,
            h('div', { className: 'rw-root-choice' },
              h('h3', null, legacy ? '方案一：把旧版资料迁到建议的新位置' : '方案一：使用建议的新位置'),
              h('code', { className: 'rw-root-path' }, suggestion),
              h('div', { className: 'rw-root-actions' },
                legacy
                  ? h(React.Fragment, null, choiceButton('suggested-migrate', { mode: 'suggested', migrateLegacy: true }, '迁移旧版资料到建议位置'), choiceButton('suggested-new', { mode: 'suggested' }, '跳过旧资料，新建空白工作台', 'rw-secondary'))
                  : choiceButton('suggested-new', { mode: 'suggested' }, '在这里新建空白工作台'))),
            h('div', { className: 'rw-root-choice' },
              h('h3', null, '方案二：由我指定一个绝对路径'),
              h('label', { className: 'rw-field' }, h('span', { className: 'rw-label' }, '新位置'), h('input', { type: 'text', className: 'rw-input', value: rootPathDraft, disabled: busy, spellCheck: false, placeholder: '例如 D:\\个人资料\\我的简历工作台', 'aria-label': '工作台的新位置', onChange: e => setRootPathDraft(e.target.value) })),
              h('p', { className: 'rw-field-help' }, '位置必须尚不存在（父文件夹要已经存在），或者已经是本工作台管理的目录。不会接管其他已有文件夹。'),
              h('div', { className: 'rw-root-actions' },
                legacy
                  ? h(React.Fragment, null, choiceButton('custom-migrate', { mode: 'custom', path: draft, migrateLegacy: true }, '将旧版资料迁移到这个位置'), choiceButton('custom-new', { mode: 'custom', path: draft }, '不迁移旧资料，在这里新建空白工作台', 'rw-secondary'))
                  : choiceButton('custom-new', { mode: 'custom', path: draft }, '使用我填写的新位置', 'rw-secondary'))),
            h('p', { className: 'rw-field-help' }, '原文件夹叫什么、在哪里，都可以原样保留。如果它其实是你以前的工作台，请先不要改动或删除；可以先完整备份，再联系维护者处理恢复。')))
      }
      else if (state && tab === 'personal') {
        const p = state.profile, basics = p.basics || {}, open = (p.conflicts || []).filter(c => c.status === 'open')
        const basicKeys = [['name', '姓名'], ['phone', '电话'], ['email', '邮箱'], ['birth', '出生年月'], ['gender', '性别'], ['hometown', '籍贯']]
        const isArchived = entry => entry.status === 'archived' || Boolean(entry.archivedAt)
        const selectEntries = list => (list || []).filter(entry => showArchived ? isArchived(entry) : !isArchived(entry))
        const edu = selectEntries(p.education), creds = selectEntries(p.credentials), honors = selectEntries(p.honors)
        const archivedCount = [...(p.education || []), ...(p.credentials || []), ...(p.honors || [])].filter(isArchived).length
        const intro = h('section', { className: 'rw-intro' },
          h('div', null, h('h2', null, '个人信息'), h('p', null, '像填表一样维护你的身份、教育和证书荣誉。目标岗位与城市不写在这里；简历中的每项内容可以用“显示”开关控制。')),
          h('div', { className: 'rw-intro-actions' },
            h('button', { type: 'button', className: 'rw-secondary', onClick: () => setShowArchived(value => !value), disabled: busy || (!archivedCount && !showArchived) }, showArchived ? '返回当前资料' : `查看已停用（${archivedCount}）`),
            h('button', { type: 'button', className: 'rw-secondary', onClick: () => openJson('高级：编辑 / 导入个人信息 JSON', p, 'save_profile'), disabled: busy }, h(Icon, { name: 'edit', size: 15 }), '高级：整份 JSON')))
        const warning = open.length ? h('div', { className: 'rw-alert is-warn' }, h(Icon, { name: 'warning', size: 18 }), h('div', null, h('strong', null, `有 ${open.length} 项个人信息待你确认`), h('p', null, '未确认的冲突不会写入简历。例如奖学金年数未定前，只会写奖项名称，不会写连续几年。'))) : null
        const basicCard = h('section', { className: 'rw-form-card rw-cover-card' },
          h('div', { className: 'rw-card-head' },
            h('div', { className: 'rw-card-kicker' }, '基本资料'),
            h('button', { type: 'button', className: 'rw-primary rw-cover-edit', disabled: busy, onClick: () => openEditor('basic', '编辑基本资料', '修改身份和联系方式；带“显示”开关的字段可以单独关闭简历展示。') }, h(Icon, { name: 'edit', size: 14 }), '编辑基本资料')),
          h('div', { className: 'rw-basic-grid' },
            h('div', { className: 'rw-photo-cell' }, h('span', { className: 'rw-basic-label' }, '证件照'), state.photoDataUrl ? h('img', { className: 'rw-photo-thumb', src: state.photoDataUrl, alt: '证件照' }) : h('strong', null, basics.photo ? '文件未找到' : '未上传'), basics.photo ? h('span', { className: 'rw-photo-note' }, basics.showPhoto ? '已启用：生成时使用' : '已暂停展示：生成时不使用') : null,
              h('button', { type: 'button', className: 'rw-secondary rw-photo-edit-button', disabled: busy, onClick: () => openEditor('photo', state.photoDataUrl ? '更换证件照' : '上传证件照', '点选照片后可以先预览，再保存到个人资料。') }, h(Icon, { name: 'edit', size: 13 }), state.photoDataUrl ? '更换照片' : '上传照片')),
            h('div', { className: 'rw-basic-fields' }, basicKeys.map(([key, label]) => h('div', { key, className: 'rw-basic-cell' }, h('span', { className: 'rw-basic-label' }, label, basics[key]?.show === false ? '（不显示）' : ''), h('strong', null, basics[key]?.value || '—'))))),
          h('p', { className: 'rw-field-help' }, '点“编辑基本资料”可修改字段、展示开关和照片是否显示。日常编辑不需要打开 JSON。'))
        const conflictNodes = open.map(c => h('section', { key: c.id, className: 'rw-conflict-card' },
          h('div', { className: 'rw-conflict-head' }, h('span', { className: 'rw-status rw-status-amber' }, h('span', { className: 'rw-status-dot' }), '待确认'), h('h3', null, c.title)),
          h('p', null, c.question || c.note),
          h('div', { className: 'rw-option-row' }, c.options.map(o => h('button', { key: o.value, type: 'button', className: 'rw-option', disabled: busy, onClick: () => resolve('personal', c.id, o.value) }, h('strong', null, o.label), o.sources ? h('span', null, sourceText(o.sources, state.material.sources)) : null))),
          c.note ? h('p', { className: 'rw-field-help' }, c.note) : null))
        const eduCard = h('section', { className: 'rw-form-card' },
          h('div', { className: 'rw-card-head' }, h('div', { className: 'rw-card-kicker' }, showArchived ? '已停用的教育经历' : '教育经历'), showArchived ? null : h('button', { type: 'button', className: 'rw-secondary', disabled: busy, onClick: () => openEditor('profile-entry', '新增教育经历', '只填你确认过的真实教育信息。', { section: 'education', item: null }) }, h(Icon, { name: 'plus', size: 14 }), '新增教育')),
          edu.length ? edu.map(e => h('div', { key: e.id, className: `rw-entity-block${isArchived(e) ? ' is-archived' : ''}` },
            h('div', { className: 'rw-entity-head' }, h('div', null, h('h3', null, e.school), h('p', { className: 'rw-entity-sub' }, [e.major, e.degree, e.college, e.mode].filter(Boolean).join(' · ')), h('p', { className: 'rw-meta-line' }, [e.start && e.end ? `${e.start} – ${e.end}` : '', e.location, e.rank].filter(Boolean).map((text, index) => h('span', { key: index }, text))), (e.courses || []).length ? h('div', { className: 'rw-tags' }, e.courses.map(c => h('span', { key: c, className: 'rw-tag' }, c))) : null),
              h('div', { className: 'rw-card-actions' }, isArchived(e) ? h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => restoreProfileItem('education', e) }, '恢复') : h(React.Fragment, null, h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => openEditor('profile-entry', '编辑教育经历', '修改后会更新个人信息，旧版本自动备份。', { section: 'education', item: e }) }, h(Icon, { name: 'edit', size: 14 }), '编辑'), h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => archiveProfileItem('education', e) }, '停用'))))) ) : h('p', { className: 'rw-field-help' }, showArchived ? '没有已停用的教育经历。' : '还没有教育经历，点“新增教育”开始填写。'))
        const rowActions = (section, item, label) => h('div', { className: 'rw-card-actions' }, isArchived(item) ? h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => restoreProfileItem(section, item) }, '恢复') : h(React.Fragment, null, h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => openEditor('profile-entry', `编辑${label}`, '修改后会更新个人信息，旧版本自动备份。', { section, item }) }, '编辑'), h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => archiveProfileItem(section, item) }, '停用')))
        const credsCard = h('section', { className: 'rw-form-card' },
          h('div', { className: 'rw-card-head' }, h('div', { className: 'rw-card-kicker' }, showArchived ? '已停用的证书与执照' : '证书与执照'), showArchived ? null : h('button', { type: 'button', className: 'rw-secondary', disabled: busy, onClick: () => openEditor('profile-entry', '新增证书或执照', '只记录真实取得或确认拥有的证书。', { section: 'credentials', item: null }) }, h(Icon, { name: 'plus', size: 14 }), '新增证书')),
          creds.length ? creds.map(c => h('div', { key: c.id, className: `rw-simple-row rw-manage-row${isArchived(c) ? ' is-archived' : ''}` }, h(Icon, { name: 'check', size: 14 }), h('span', { className: 'rw-manage-text' }, c.name, c.level ? ` · ${c.level}` : '', c.date ? ` · ${c.date}` : ''), rowActions('credentials', c, '证书')) ) : h('p', { className: 'rw-field-help' }, showArchived ? '没有已停用的证书或执照。' : '暂无证书或执照。'))
        const honorsCard = h('section', { className: 'rw-form-card rw-mt' },
          h('div', { className: 'rw-card-head' }, h('div', { className: 'rw-card-kicker' }, showArchived ? '已停用的荣誉奖项' : '荣誉奖项'), showArchived ? null : h('button', { type: 'button', className: 'rw-secondary', disabled: busy, onClick: () => openEditor('profile-entry', '新增荣誉奖项', '不确定的获得年数可以先留空，不要猜。', { section: 'honors', item: null }) }, h(Icon, { name: 'plus', size: 14 }), '新增荣誉')),
          honors.length ? honors.map(c => h('div', { key: c.id, className: `rw-simple-row rw-manage-row${isArchived(c) ? ' is-archived' : ''}` }, h(Icon, { name: 'check', size: 14 }), h('span', { className: 'rw-manage-text' }, c.name, c.level ? ` · ${c.level}` : '', c.duration ? ` · ${c.duration}` : ''), rowActions('honors', c, '荣誉')) ) : h('p', { className: 'rw-field-help' }, showArchived ? '没有已停用的荣誉奖项。' : '暂无荣誉奖项。'))
        body = h('div', { className: 'rw-panel' }, intro, warning, basicCard, conflictNodes, h('div', { className: 'rw-profile-grid' }, eduCard, h('div', null, credsCard, honorsCard)))
      } else if (state && tab === 'material') {
        const m = state.material, conflicts = (m.conflicts || []).filter(c => c.status === 'open'), sources = m.sources || {}
        const activeCount = list => (list || []).filter(item => !item.archivedAt).length
        const archivedCount = ['projects', 'experiences', 'skills', 'abilities'].reduce((total, key) => total + (m[key] || []).filter(item => Boolean(item.archivedAt)).length, 0)
        const sub = [['projects', '项目', activeCount(m.projects)], ['experiences', '工作经历', activeCount(m.experiences)], ['skills', '技能', activeCount(m.skills)], ['abilities', '能力与证据', activeCount(m.abilities)]]
        const conflictBlock = conflicts.length ? h('details', { className: 'rw-conflict-wrap' },
          h('summary', { className: 'rw-conflict-summary' }, h('span', { className: 'rw-status rw-status-amber' }, h('span', { className: 'rw-status-dot' }), `${conflicts.length} 项待确认`), h('strong', null, '先确认，再让 DSH 用于简历'), h('span', { className: 'rw-conflict-hint' }, '点击展开 / 收起')),
          conflicts.map(c => h('div', { key: c.id, className: 'rw-conflict-card is-compact' }, h('h3', null, c.title), h('p', null, c.question || c.note), h('div', { className: 'rw-option-row' }, c.options.map(o => h('button', { key: o.value, type: 'button', className: 'rw-option', disabled: busy, onClick: () => resolve('material', c.id, o.value) }, h('strong', null, o.label), o.sources ? h('span', null, sourceText(o.sources, sources)) : null))), c.note ? h('p', { className: 'rw-field-help' }, c.note) : null))) : null
        const toolbar = h('div', { className: 'rw-toolbar rw-material-toolbar' }, h('div', { className: 'rw-mini-tabs' }, sub.map(([key, label, count]) => h('button', { key, type: 'button', className: `rw-mini-tab${mview === key ? ' is-active' : ''}`, onClick: () => setMview(key) }, label, h('span', null, count)))), h('div', { className: 'rw-toolbar-actions' }, h('label', { className: 'rw-search rw-search-inline' }, h(Icon, { name: 'search', size: 16 }), h('input', { type: 'search', value: query, onChange: e => setQuery(e.target.value), placeholder: '搜索素材…', 'aria-label': '搜索素材' })), h('button', { type: 'button', className: 'rw-secondary', onClick: () => openJson('高级：编辑 / 导入职业素材库 JSON', m, 'save_material'), disabled: busy }, h(Icon, { name: 'edit', size: 15 }), '高级：整份 JSON')))
        const intro = h('section', { className: 'rw-intro' }, h('div', null, h('h2', null, '职业素材库'), h('p', null, '在这里直接维护你做过的事和掌握的本领。点击卡片上的按钮即可编辑；原始出处的事实文字只读，要纠正请用“添加更正事实”。每次保存会自动备份上一版。')), h('div', { className: 'rw-intro-actions' }, h('button', { type: 'button', className: 'rw-secondary', onClick: () => setShowArchived(value => !value), disabled: busy || (!archivedCount && !showArchived) }, showArchived ? '返回当前素材' : `查看已停用（${archivedCount}）`)))
        let content
        if (mview === 'projects' || mview === 'experiences') {
          const listName = mview, list = m[listName] || [], label = mview === 'projects' ? '项目' : '工作经历'
          const filtered = list.filter(e => (showArchived ? Boolean(e.archivedAt) : !e.archivedAt) && (!query.trim() || JSON.stringify(e).toLowerCase().includes(query.trim().toLowerCase())))
          const cards = filtered.map(e => {
            const pid = perspective[e.id] && e.perspectives.some(p => p.id === perspective[e.id]) ? perspective[e.id] : (e.perspectives[0]?.id || '')
            const active = e.perspectives.find(p => p.id === pid), allowed = new Set(active?.factIds || [])
            const facts = e.facts.filter(f => allowed.has(f.id) && f.status === 'confirmed' && !f.archivedAt)
            const pendingFacts = e.facts.filter(f => allowed.has(f.id) && f.status === 'pending')
            const archivedFacts = e.facts.filter(f => f.status === 'archived' && f.archivedAt)
            const factKey = `${listName}:${e.id}:${pid}`
            const showAllFacts = Boolean(query.trim()) || Boolean(expandedFacts[factKey])
            const shownFacts = showAllFacts ? facts : facts.slice(0, 3)
            const hiddenFactCount = facts.length - shownFacts.length
            return h('article', { key: e.id, className: `rw-project-card${e.archivedAt ? ' is-archived' : ''}` },
              h('div', { className: 'rw-project-head' }, h('div', null, h('div', { className: 'rw-item-topline' }, h('span', { className: 'rw-kind' }, label), e.archivedAt ? h('span', { className: 'rw-archived-badge' }, '已停用 · 不用于新简历') : null), h('h2', { className: 'rw-project-title' }, e.title), e.organization ? h('div', { className: 'rw-meta-line' }, h('span', null, e.organization)) : null, h('div', { className: 'rw-meta-line' }, [e.period, e.location].filter(Boolean).map((text, index) => h('span', { key: index }, text)), h('span', null, `${e.facts.length} 条事实`)), h('div', { className: 'rw-meta-line' }, h('span', null, `角色：${e.roleDefault || active?.role || '未注明'}`))),
                h('div', { className: 'rw-card-actions' }, e.archivedAt ? h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => restoreMaterialItem(listName, e) }, '恢复') : h(React.Fragment, null, h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => openEditor('activity', `编辑${label}：${e.title}`, '按“基本信息 → 事实清单 → 角色视角”三步修改，最后统一保存。', { entity: listName, item: e }) }, h(Icon, { name: 'edit', size: 14 }), '编辑'), h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => archiveMaterialItem(listName, e) }, '停用')))),
              e.stack && e.stack.length ? h('div', { className: 'rw-stack' }, e.stack.map(s => h('span', { key: s, className: 'rw-chip' }, s))) : null,
              e.perspectives.length ? h('div', { className: 'rw-perspective-label' }, e.perspectives.length > 1 ? '这个项目有不同的角色视角，点选查看（不影响已保存内容）' : '角色视角') : null,
              e.perspectives.length ? h('div', { className: 'rw-perspective-row' }, e.perspectives.map(pv => h('button', { key: pv.id, type: 'button', className: `rw-perspective${pv.id === pid ? ' is-active' : ''}`, onClick: () => setPerspective(prev => ({ ...prev, [e.id]: pv.id })) }, h('strong', null, pv.label), h('span', null, pv.role))), active && ((active.focus || []).length || (active.forRoles || []).length) ? h('p', { className: 'rw-perspective-focus' }, (active.focus || []).length ? h(React.Fragment, null, h('b', null, '这个视角突出：'), active.focus.join(' · ')) : null, (active.forRoles || []).length ? h('span', { className: 'rw-focus-roles' }, `适合：${active.forRoles.join(' / ')}`) : null) : null) : null,
              facts.length ? h(React.Fragment, null, h('div', { className: 'rw-fact-list' }, shownFacts.map(f => h('div', { key: f.id, className: 'rw-fact' }, h('span', { className: 'rw-fact-dot' }), h('div', { className: 'rw-fact-body' }, h('p', null, f.text), h('div', { className: 'rw-fact-meta' }, (f.tags || []).map(t => h('span', { key: t, className: 'rw-tag' }, t)), f.sources ? h('span', { className: 'rw-origin-badge' }, sourceText(f.sources, sources) || '本人补充') : null, !e.archivedAt ? h('span', { className: 'rw-fact-actions' }, !isManualFact(f) ? h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => openCorrection(e, listName, f) }, '添加更正事实') : null, h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => archiveFact(e, listName, f) }, '停用')) : null))))) , facts.length > 3 && !query.trim() ? h('button', { type: 'button', className: 'rw-text-button rw-fact-more', 'aria-expanded': Boolean(expandedFacts[factKey]), onClick: () => setExpandedFacts(prev => ({ ...prev, [factKey]: !prev[factKey] })) }, expandedFacts[factKey] ? '收起多余事实' : `展开其余 ${hiddenFactCount} 条事实`) : null) : h('p', { className: 'rw-field-help rw-fact-empty' }, e.archivedAt ? '这条项目已停用，恢复后才会进入新简历。' : '这个视角还没有可选择的事实。点“编辑”进入事实清单添加。'),
              pendingFacts.length ? h('div', { className: 'rw-alert is-warn rw-inline-warn' }, h(Icon, { name: 'warning', size: 15 }), h('span', null, `本视角有 ${pendingFacts.length} 条事实正在等待冲突确认，确认前不会用于生成。`)) : null,
              archivedFacts.length && !e.archivedAt ? h('details', { className: 'rw-archived-facts' }, h('summary', null, `已停用的事实（${archivedFacts.length}）`), archivedFacts.map(f => h('div', { key: f.id, className: 'rw-archived-fact' }, h('span', null, f.text), f.supersededBy ? h('span', { className: 'rw-origin-badge' }, '已由更正事实替代') : h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => restoreFact(e, listName, f) }, '恢复')))) : null)
          })
          content = h('div', null, h('div', { className: 'rw-list-head' }, h('span', { className: 'rw-result-count' }, showArchived ? `已停用的${label} · ${filtered.length} 条` : `${label} · ${filtered.length} 条`), showArchived ? null : h('button', { type: 'button', className: 'rw-secondary', disabled: busy, onClick: () => openEditor('activity', `新增${label}`, '按“基本信息 → 事实清单 → 角色视角”三步填写，最后统一保存。', { entity: listName, item: null }) }, h(Icon, { name: 'plus', size: 15 }), `新增${label}`)), cards.length ? cards : h('div', { className: 'rw-empty' }, h('div', { className: 'rw-empty-title' }, showArchived ? `没有已停用的${label}` : query.trim() ? '没有匹配的素材' : `还没有${label}`), h('p', { className: 'rw-empty-text' }, showArchived ? '停用后的项目会出现在这里，可以恢复。' : query.trim() ? '换个关键词，或清除搜索。' : `点右上角“新增${label}”开始填写。`)))
        } else if (mview === 'skills') {
          const items = m.skills.filter(s => (showArchived ? Boolean(s.archivedAt) : !s.archivedAt) && (!query.trim() || JSON.stringify(s).toLowerCase().includes(query.trim().toLowerCase())))
          const skillGroups = []
          items.forEach(s => {
            const name = s.category || '未分类'
            let group = skillGroups.find(g => g.name === name)
            if (!group) { group = { name, items: [] }; skillGroups.push(group) }
            group.items.push(s)
          })
          const rubric = state.proficiency
          const levelGuide = rubric && !showArchived ? h('details', { className: 'rw-level-guide' },
            h('summary', null, h('span', null, '熟练度怎么选？'), h('strong', null, '了解 → 熟悉 → 熟练 → 精通'), h('span', { className: 'rw-level-guide-more' }, h('span', { className: 'rw-when-closed' }, '展开标准'), h('span', { className: 'rw-when-open' }, '收起标准'))),
            h('div', { className: 'rw-level-guide-body' },
              h('p', { className: 'rw-level-guide-lead' }, '选近期能稳定做到、且能举例说明的最低符合项。年资、证书数量和自信都不能代替行为标准。'),
              h('div', { className: 'rw-level-guide-list' }, rubric.levels.map(option => h('div', { key: option.value, className: 'rw-level-guide-item' },
                h('div', { className: 'rw-level-guide-title' }, h('strong', null, option.value), h('span', null, option.summary), option.evidenceRequired ? h('em', null, '需关联事实') : null),
                h('p', null, option.standard)))),
              h('p', { className: 'rw-level-guide-foot' }, `暂不评级不是第五级，也不代表不会：简历只列技能名称，不出现任何等级或“${rubric.unrated.value}”。熟练或精通未关联支撑事实时，自评可以保存，但新简历不会标出该等级。`))) : null
          content = h('div', null,
            h('div', { className: 'rw-list-head' },
              h('span', { className: 'rw-result-count' }, showArchived ? `已停用的技能 · ${items.length} 项` : `${items.length} 项技能 · 同名技能只保留一条`),
              showArchived ? null : h('button', { type: 'button', className: 'rw-secondary', disabled: busy, onClick: () => openEditor('skill', '新增技能', '只写真实掌握的技能；熟练度拿不准就选“暂不评级”。', { item: null }) }, h(Icon, { name: 'plus', size: 15 }), '新增技能')),
            levelGuide,
            items.length ? h('div', { className: 'rw-skill-groups' }, skillGroups.map(group => h('section', { key: group.name, className: 'rw-skill-group' },
              h('h3', { className: 'rw-skill-group-title' }, group.name),
              h('div', { className: 'rw-skill-grid' }, group.items.map(s => h('article', { key: s.id, className: `rw-skill-card${s.archivedAt ? ' is-archived' : ''}` },
                h('div', { className: 'rw-skill-head' }, h('h3', null, s.name), h(SkillLevelBadge, { skill: s, view: (state.skillViews || {})[s.id] })),
                h('div', { className: 'rw-category' }, s.category),
                s.status === 'pending' ? h('div', { className: 'rw-pending-note' }, '待核实：补充证据并保存后才可用') : null,
                h('div', { className: 'rw-fact-meta' }, h('span', null, s.evidenceIds && s.evidenceIds.length ? `关联 ${s.evidenceIds.length} 条事实` : '未关联事实'), s.sources ? h('span', null, sourceText(s.sources, sources)) : null),
                (state.skillViews || {})[s.id]?.evidenceGap && !s.archivedAt ? h('div', { className: 'rw-level-gap' }, h(Icon, { name: 'warning', size: 14 }), h('span', null, `待补证据：关联能直接支撑“${(state.skillViews || {})[s.id].level}”的事实后，简历才标注该等级。现在只列技能名称。`)) : null,
                h('div', { className: 'rw-card-actions is-bottom' }, s.archivedAt ? h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => restoreMaterialItem('skills', s) }, '恢复') : h(React.Fragment, null, h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => openEditor('skill', `编辑技能：${s.name}`, '修改名称、熟练度、分类或关联事实。', { item: s }) }, h(Icon, { name: 'edit', size: 14 }), '编辑'), h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => archiveMaterialItem('skills', s) }, '停用'))))))))) : h('div', { className: 'rw-empty' }, h('div', { className: 'rw-empty-title' }, showArchived ? '没有已停用的技能' : '还没有技能'), h('p', { className: 'rw-empty-text' }, showArchived ? '停用的技能会出现在这里，可以恢复。' : '点“新增技能”开始填写。')))
        } else {
          const items = m.abilities.filter(a => (showArchived ? Boolean(a.archivedAt) : !a.archivedAt) && (!query.trim() || JSON.stringify(a).toLowerCase().includes(query.trim().toLowerCase())))
          const head = h('div', { className: 'rw-list-head' }, h('span', { className: 'rw-result-count' }, showArchived ? `已停用的能力 · ${items.length} 项` : `${items.length} 项能力 · 每项都必须有证据`), showArchived ? null : h('button', { type: 'button', className: 'rw-secondary', disabled: busy, onClick: () => openEditor('ability', '新增能力', '从已确认的事实中勾选证据；至少关联一条才能保存。', { item: null }) }, h(Icon, { name: 'plus', size: 15 }), '新增能力'))
          const abilityCards = items.map(a => h('article', { key: a.id, className: `rw-item rw-tint-violet rw-ability-card${a.archivedAt ? ' is-archived' : ''}` }, h('div', { className: 'rw-item-main' },
            h('div', { className: 'rw-item-topline' }, h('span', { className: 'rw-kind' }, '能力'), h('span', { className: 'rw-category' }, a.category), h('span', { className: 'rw-source-count' }, `${(a.evidenceIds || []).length} 条证据`), a.status === 'pending' ? h('span', { className: 'rw-status rw-status-amber' }, '待核实') : null),
            h('h3', { className: 'rw-item-title' }, a.name), h('p', { className: 'rw-summary' }, a.summary),
            (a.tags || []).length ? h('div', { className: 'rw-tags' }, a.tags.map(t => h('span', { key: t, className: 'rw-tag' }, t))) : null,
            a.archivedReason ? h('div', { className: 'rw-field-help' }, a.archivedReason) : null,
            h('div', { className: 'rw-card-actions is-bottom' }, a.archivedAt ? h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => restoreMaterialItem('abilities', a) }, '恢复') : h(React.Fragment, null, h('button', { type: 'button', className: 'rw-text-button', disabled: busy, onClick: () => openEditor('ability', `编辑能力：${a.name}`, '修改描述或重新选择能直接证明它的已确认事实。', { item: a }) }, h(Icon, { name: 'edit', size: 14 }), '编辑'), h('button', { type: 'button', className: 'rw-text-button is-danger', disabled: busy, onClick: () => archiveMaterialItem('abilities', a) }, '停用'))))))
          content = h('div', null, head, items.length ? h('div', { className: 'rw-list' }, abilityCards) : h('div', { className: 'rw-empty' }, h('div', { className: 'rw-empty-title' }, showArchived ? '没有已停用的能力' : '还没有能力'), h('p', { className: 'rw-empty-text' }, showArchived ? '停用的能力会出现在这里，可以恢复。' : '点“新增能力”，再从真实事实中选证据。')))
        }
        body = h('div', { className: 'rw-panel' }, intro, conflictBlock, toolbar, content)
      } else if (state && tab === 'generate') {
        const caps = state.capabilities || null, mode = caps ? caps.mode : 'unknown', jobs = state.jobs || []
        const canSubmit = !busy && Boolean(sid) && workspaceOk && (!caps || caps.canGenerateContent !== false)
        const statusMap = { queued: { label: '已排入 DSH', tint: 'blue' }, running: { label: 'DSH 正在处理', tint: 'amber' }, draft_ready: { label: '草稿待导出', tint: 'amber' }, needs_revision: { label: '需调整内容', tint: 'red' }, done: { label: '已核验交付 PDF', tint: 'green' }, failed: { label: '需要处理', tint: 'red' }, cancelled: { label: '已取消', tint: 'amber' } }
        const sessionCard = h('section', { className: `rw-side-card rw-session${workspaceOk ? ' is-ok' : ' is-warn'}` }, h('div', { className: 'rw-card-kicker' }, '接手本次任务的 DSH 会话'), h('div', { className: 'rw-session-title' }, h('span', { className: 'rw-pulse' }), sessionName), h('div', { className: 'rw-session-path' }, workspaceOk ? `工作区：${workspaceName}` : sessionSummary ? `当前绑定：${sessionSummary.cwd || '未知工作区'}` : '没有可用的会话'), h('p', { className: 'rw-session-help' }, workspaceOk ? '点击生成后任务会进入这个会话并切回对话。DSH 会先读个人信息与职业素材，做匹配后再写简历。' : `请先在左侧打开“${state?.workspace?.title || state?.title || '我的简历工作台'}”工作区中的一个会话，再从这里生成。`))
        const flowCard = h('section', { className: 'rw-side-card' }, h('div', { className: 'rw-card-kicker' }, '直接基于事实库生成'), h('ol', { className: 'rw-steps' }, h('li', null, h('b', null, '不再选择原始简历'), ' 你只提供 JD 与目标岗位。'), h('li', null, h('b', null, '匹配已确认素材'), ' DSH 为每项要求选事实与角色视角，缺证据只记缺口。'), h('li', null, h('b', null, '按需组装成单页'), ' 可取舍内容，但不能新增、升级或改写事实。')))
        const compatRow = (key, name, label, tone, detail) => h('div', { key, className: `rw-compat-row is-${tone}` },
          h('div', { className: 'rw-compat-row-head' }, h('span', { className: 'rw-compat-name' }, name), h('span', { className: `rw-compat-state is-${tone}` }, h('span', { className: 'rw-status-dot' }), label)),
          detail ? h('p', { className: 'rw-compat-detail' }, detail) : null)
        const modelTone = !caps ? 'unknown' : caps.model.status === 'configured' ? 'ok' : caps.model.status === 'missing' ? 'bad' : 'unknown'
        const modelLabel = !caps ? '检测中' : caps.model.status === 'configured' ? '已配置' : caps.model.status === 'missing' ? '未配置' : '无法判断'
        const edgeTone = caps && caps.edge.status === 'ready' ? 'ok' : 'bad'
        const validatorTone = caps && caps.validator.status === 'ready' ? 'ok' : 'bad'
        const compatTitle = !caps ? '正在检测生成条件' : mode === 'edit-only' ? '当前只能维护资料' : mode === 'draft' ? '可以先生成内容，暂不能交付 PDF' : caps.model.status === 'unknown' ? 'PDF 条件已就绪，模型状态无法判断' : '可以生成完整简历'
        const fixHint = caps && caps.validator.installHint
        const compatCard = h('section', { className: `rw-compat rw-compat-${mode}`, 'aria-label': '生成条件与本机工具检测' },
          h('div', { className: 'rw-compat-head' },
            h('div', { className: 'rw-compat-copy' }, h('div', { className: 'rw-card-kicker' }, '生成条件 · 本机自动检测'), h('h3', null, compatTitle), h('p', null, capabilitySummary(caps))),
            h('button', { type: 'button', className: 'rw-secondary rw-compat-refresh', onClick: refreshCapabilities, disabled: Boolean(busy || compatBusy) }, h(Icon, { name: 'refresh', size: 15 }), compatBusy === 'refresh' ? '正在检测…' : '重新检测')),
          !caps ? null : h(React.Fragment, null,
            h('div', { className: 'rw-compat-rows' },
              compatRow('model', '对话模型', modelLabel, modelTone, caps.model.detail),
              compatRow('edge', 'PDF 导出 · Microsoft Edge', caps.edge.status === 'ready' ? '已找到' : caps.edge.runtimeFailure ? '启动失败' : '未找到', edgeTone, caps.edge.status === 'ready' ? `${caps.edge.label || 'Microsoft Edge'}。导出时才会实际启动；若失败会保留草稿并说明原因。` : caps.edge.detail),
              compatRow('validator', 'PDF 校验 · 内置引擎', caps.validator.status === 'ready' ? '可用' : caps.validator.runtimeFailure ? '校验失败' : '不可用', validatorTone, caps.validator.status === 'ready' ? caps.validator.engine === 'builtin' ? `${caps.validator.label || '内置 PDF.js'} ${caps.validator.version || ''}。随插件离线运行，用于核对页数和可提取文字，不需要安装 Python。` : `${caps.validator.label || 'Python/PyMuPDF'} · Python ${caps.validator.pythonVersion || '未知版本'} · PyMuPDF ${caps.validator.pymupdfVersion || '未知版本'}。内置校验不可用时的后备引擎，同样核对页数和可提取文字。` : caps.validator.detail)),
            caps.model.status === 'missing' ? h('div', { className: 'rw-compat-help' }, h('strong', null, '怎么补齐模型'), h('p', null, '打开 DSH 的模型设置，配置可用的提供方与模型；插件不读取或保存密钥，也不会替你做收费测试。配置后回到这里点击“重新检测”。资料编辑与保存始终不受影响。')) : null,
            caps.model.status === 'unknown' ? h('div', { className: 'rw-compat-help is-neutral' }, h('strong', null, '模型状态暂时无法判断'), h('p', null, '可以尝试生成；如果会话报模型、余额或网络错误，请按 DSH 的提示处理。等待中的任务可以在这里取消，不会删除已保存资料。')) : null,
            caps.edge.status !== 'ready' ? h('div', { className: 'rw-compat-help' }, h('strong', null, '怎么补齐 Edge'), h('p', null, caps.edge.runtimeFailure ? '上次找到的 Edge 没有成功导出或启动。请确认它能正常打开，或修复后重新检测；也可以点击“重试导出”再次尝试，已有草稿不会丢。' : '安装或修复 Microsoft Edge。若 Edge 安装在非标准位置，可在下方高级设置中指定 msedge.exe。插件不会自动下载、安装或改动系统设置。')) : null,
            caps.validator.status !== 'ready' ? h('div', { className: 'rw-compat-help' }, h('strong', null, '怎么补齐 PDF 校验'), h('p', null, fixHint ? '这个 Python 可以使用，但还没有安装 PyMuPDF。请在终端自行运行下面的命令；如果 DSH 没有读取到它，可在高级设置中指定 python.exe 的绝对路径。' : caps.validator.reason === 'python-not-found' || caps.validator.reason === 'custom-python-missing' ? '安装 Python 3（建议使用官方安装包并勾选 py launcher），完成后重新启动 DSH 并重新检测。已经安装但仍找不到时，可在高级设置中指定 python.exe；插件不会自动安装软件。' : 'Python 环境暂时不能正常加载 PyMuPDF。请检查安装或自定义解释器路径；如果使用 py -3，请确认该解释器里已安装 PyMuPDF，然后重新检测。'), fixHint ? h('div', { className: 'rw-compat-command' }, h('code', null, fixHint), h('button', { type: 'button', className: 'rw-text-button', onClick: () => copyFixCommand(fixHint) }, '复制命令')) : null) : null,
            caps.configWarning ? h('div', { className: 'rw-alert is-warn rw-compat-warning', role: 'status' }, h(Icon, { name: 'warning', size: 16 }), h('div', null, h('strong', null, '自定义设置未生效'), h('p', null, `${caps.configWarning} 在下方重新保存或留空保存即可覆盖。`))) : null,
            h('button', { type: 'button', className: 'rw-text-button rw-compat-toggle', 'aria-expanded': compatAdvanced, onClick: () => setCompatAdvanced(value => !value) }, compatAdvanced ? '收起高级路径设置' : '高级：自定义 Edge 路径或配置 Python 后备（通常不需要）'),
            compatAdvanced ? h('div', { className: 'rw-compat-advanced' },
              h('div', { className: 'rw-compat-form' }, h('label', { className: 'rw-compat-label', htmlFor: 'rw-edge-path' }, 'Microsoft Edge 程序路径'), h('div', { className: 'rw-compat-input-row' }, h('input', { id: 'rw-edge-path', type: 'text', value: edgePathDraft, onChange: e => setEdgePathDraft(e.target.value), placeholder: '留空自动检测，例如 C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', spellCheck: false, disabled: Boolean(busy || compatBusy) }), h('button', { type: 'button', className: 'rw-secondary', disabled: Boolean(busy || compatBusy), onClick: () => saveCapabilityPath('edge') }, compatBusy === 'edge' ? '保存中…' : edgePathDraft.trim() ? '保存并检测' : '恢复自动检测')), h('p', { className: 'rw-field-help' }, '只接受本机 msedge.exe 的绝对路径；设置保存在 DSH 数据目录，不会写入简历资料。')),
              h('div', { className: 'rw-compat-form' }, h('label', { className: 'rw-compat-label', htmlFor: 'rw-python-path' }, 'Python 后备解释器路径（可选）'), h('div', { className: 'rw-compat-input-row' }, h('input', { id: 'rw-python-path', type: 'text', value: pythonPathDraft, onChange: e => setPythonPathDraft(e.target.value), placeholder: '留空自动检测，例如 C:\\Users\\你\\AppData\\Local\\Programs\\Python\\Python312\\python.exe', spellCheck: false, disabled: Boolean(busy || compatBusy) }), h('button', { type: 'button', className: 'rw-secondary', disabled: Boolean(busy || compatBusy), onClick: () => saveCapabilityPath('python') }, compatBusy === 'python' ? '保存中…' : pythonPathDraft.trim() ? '保存并检测' : '恢复自动检测')), h('p', { className: 'rw-field-help' }, '只接受本机 python.exe 的绝对路径；必须能 import pymupdf。只在插件内置校验不可用时作为后备，不是普通用户的安装前提；每次保存都会重新探测，不会执行安装或修改 PATH。'), h('p', { className: 'rw-compat-optional' }, caps.pythonOptional && caps.pythonOptional.status === 'ready' ? `可选后备状态：已检测到 ${caps.pythonOptional.label}（Python ${caps.pythonOptional.pythonVersion || '未知版本'}，PyMuPDF ${caps.pythonOptional.pymupdfVersion || '未知版本'}）。当前${caps.validator.engine === 'builtin' ? '仍优先使用内置校验器，不需要它也能交付' : '内置校验不可用，正在使用这个后备'}。` : '可选后备状态：未检测到可用的 Python/PyMuPDF。内置校验正常时不安装它也能交付最终 PDF。'))) : null))
        const jobList = h('section', { className: 'rw-side-card rw-jobs' },
          h('div', { className: 'rw-jobs-head' }, h('div', { className: 'rw-card-kicker' }, '最近投递'), h('button', { type: 'button', className: 'rw-text-button', onClick: refresh, disabled: loading }, '刷新状态')),
          jobs.length ? jobs.map(job => {
            const st = statusMap[job.status] || { label: job.status, tint: 'amber' }
            const isDraft = job.status === 'draft_ready', canCancel = job.status === 'queued' || job.status === 'running'
            const retryKey = 'retry_export:' + job.id, cancelKey = 'cancel_job:' + job.id
            const hasProblem = job.status === 'failed' || job.status === 'needs_revision'
            return h('div', { key: job.id, className: 'rw-job' },
              h('div', { className: 'rw-job-top' }, h('span', { className: 'rw-status rw-status-' + st.tint }, h('span', { className: 'rw-status-dot' }), st.label), h('span', { className: 'rw-job-time' }, shortTime(job.createdAt))),
              h('div', { className: 'rw-job-title' }, job.role + ' · ' + job.company),
              h('div', { className: 'rw-job-meta' }, job.legacy ? '旧版任务 · 按原始简历基线' : job.migratedFrom ? '旧版迁移 · 从个人资料库提取' : '从个人资料库提取'),
              job.status === 'done' ? h('div', { className: 'rw-job-result' }, h('code', { title: job.outputPath }, job.outputName), h('button', { type: 'button', className: 'rw-text-button', onClick: () => openOutput(job), disabled: opening === job.id }, h(Icon, { name: 'folder', size: 14 }), opening === job.id ? '打开中…' : '打开所在文件夹')) : null,
              job.note && job.status !== 'done' ? h('div', { className: 'rw-job-note' + (hasProblem ? ' is-error' : isDraft ? ' is-draft' : '') }, job.note) : null,
              job.status === 'done' && job.validation ? h('div', { className: 'rw-job-ok' }, h(Icon, { name: 'check', size: 13 }), '已核对：' + job.validation.pages + ' 页 · ' + job.validation.chars + ' 个文字') : null,
              isDraft ? h('div', { className: 'rw-job-actions' }, h('button', { type: 'button', className: 'rw-secondary rw-job-retry', onClick: () => handleJobAction('retry_export', job), disabled: Boolean(busy || compatBusy || jobActionBusy) }, jobActionBusy === retryKey ? '正在重新导出…' : '重试导出 PDF')) : null,
              canCancel ? h('div', { className: 'rw-job-actions' }, h('button', { type: 'button', className: 'rw-text-button is-danger', onClick: () => handleJobAction('cancel_job', job), disabled: Boolean(busy || compatBusy || jobActionBusy) }, jobActionBusy === cancelKey ? '正在取消…' : '取消等待中的任务')) : null,
              job.status === 'running' ? h('div', { className: 'rw-progress' }, h('span', null)) : null,
              job.selection && job.selection.projects && job.selection.projects.length ? h('div', { className: 'rw-selected-line' }, '本次选材：' + job.selection.projects.map(x => x.id).join('、')) : null)
          }) : h('div', { className: 'rw-no-jobs' }, '还没有生成任务。把你的目标岗位和 JD 交给 DSH 吧。'))
        body = h('div', { className: 'rw-panel rw-generate' }, compatCard, h('div', { className: 'rw-generate-grid' }, h('section', { className: 'rw-form-card' }, h('div', { className: 'rw-form-head' }, h('div', null, h('h2', null, '把这份 JD 交给 DSH'), h('p', null, '不再选择旧简历。DSH 直接在你的个人信息与职业素材中找证据，组装最相关的一版。')), h('span', { className: 'rw-form-badge' }, h(Icon, { name: 'arrow', size: 15 }), '事实库 v2')), h('div', { className: 'rw-form-row' }, h('label', { className: 'rw-field' }, h('span', { className: 'rw-label' }, '目标岗位'), h('input', { type: 'text', value: form.role, onChange: e => updateForm('role', e.target.value), placeholder: '如：软件研发工程师', maxLength: 80, disabled: busy })), h('label', { className: 'rw-field' }, h('span', { className: 'rw-label' }, '公司名'), h('input', { type: 'text', value: form.company, onChange: e => updateForm('company', e.target.value), placeholder: '如：某科技有限公司', maxLength: 80, disabled: busy }))), h('label', { className: 'rw-field' }, h('span', { className: 'rw-label' }, '岗位描述（JD）', h('span', { className: 'rw-label-hint' }, `${form.jd.length} 字`)), h('textarea', { value: form.jd, onChange: e => updateForm('jd', e.target.value), rows: 13, placeholder: '把招聘页面上的岗位职责、任职要求粘贴到这里…\n\nDSH 会先拆解要求，再从职业素材库中选择已确认的事实与角色视角。', maxLength: 30000, disabled: busy })), h('div', { className: 'rw-field-help' }, '目标城市从本次 JD 获取，不再沿用某份旧简历的意向城市。资料库中未确认的冲突不会进入成品。'), submitError ? h('div', { className: 'rw-alert is-error rw-form-alert' }, h(Icon, { name: 'warning', size: 17 }), h('div', null, submitError)) : null, h('div', { className: 'rw-submit-row' }, h('div', { className: 'rw-submit-note' }, !workspaceOk ? h(React.Fragment, null, h(Icon, { name: 'warning', size: 15 }), '先切到简历工作区的会话') : mode === 'edit-only' ? h(React.Fragment, null, h(Icon, { name: 'warning', size: 15 }), '资料仍可维护；先配置模型再生成') : mode === 'draft' ? h(React.Fragment, null, h(Icon, { name: 'warning', size: 15 }), 'PDF 工具未齐：只保存草稿，不交付最终 PDF') : h(React.Fragment, null, h(Icon, { name: 'check', size: 15 }), mode === 'ready' ? '收件会话与 PDF 条件已就绪' : '收件会话已就绪')), h('button', { type: 'button', className: 'rw-primary', onClick: submitGenerate, disabled: !canSubmit }, busy ? h('span', { className: 'rw-spinner is-light' }) : h(Icon, { name: 'spark', size: 17 }), busy ? '正在交给 DSH…' : mode === 'edit-only' ? '先配置 DSH 模型' : mode === 'draft' ? '生成简历草稿（暂不能导出 PDF）' : '交给 DSH 生成', !busy ? h(Icon, { name: 'arrow', size: 17 }) : null))), h('aside', { className: 'rw-side' }, sessionCard, flowCard, jobList)), h('p', { className: 'rw-footnote' }, 'v2：每次生成都从事实库重新选材。结果可只保留与 JD 相关的经历；未确认冲突、手工新增的未验证内容不会被自动当成事实。旧任务保留为历史。'))
      }

      const modalNode = modal ? h('div', { className: 'rw-modal-mask', role: 'dialog', 'aria-modal': true, 'aria-label': modal.title, onMouseDown: e => { if (e.target === e.currentTarget && !busy) setModal(null) } },
        h('div', { className: 'rw-modal' }, h('div', { className: 'rw-modal-head' }, h('div', null, h('h3', null, modal.title), h('p', null, '直接编辑并保存即可导入。结构必须合法；无法确认的字段建议先保持待确认，不要猜。')), h('button', { type: 'button', className: 'rw-modal-close', onClick: () => setModal(null), disabled: busy, 'aria-label': '关闭' }, '×')), modalError ? h('div', { className: 'rw-alert is-error' }, h(Icon, { name: 'warning', size: 16 }), h('span', null, modalError)) : null, h('textarea', { className: 'rw-code-editor', spellCheck: false, value: modalText, onChange: e => setModalText(e.target.value), rows: 25 }), h('div', { className: 'rw-modal-actions' }, h('button', { type: 'button', className: 'rw-button', onClick: () => setModal(null), disabled: busy }, '取消'), h('button', { type: 'button', className: 'rw-primary', onClick: saveModal, disabled: busy }, busy ? '正在保存…' : '保存这一版')))) : null

      let editorForm = null
      if (editor) {
        const common = { busy, onClose: closeEditor, onDirty: () => setEditorDirty(true), onSave: submitEditor }
        if (editor.kind === 'basic') editorForm = h(BasicEditor, { ...common, profile: state.profile })
        else if (editor.kind === 'profile-entry') editorForm = h(ProfileEntryEditor, { ...common, section: editor.section, item: editor.item, profile: state.profile })
        else if (editor.kind === 'photo') editorForm = h(PhotoEditor, { ...common, profile: state.profile, photoDataUrl: state.photoDataUrl })
        else if (editor.kind === 'skill') editorForm = h(SkillEditor, { ...common, item: editor.item, material: state.material, proficiency: state.proficiency, view: editor.item ? (state.skillViews || {})[editor.item.id] : null })
        else if (editor.kind === 'ability') editorForm = h(AbilityEditor, { ...common, item: editor.item, material: state.material })
        else if (editor.kind === 'activity') editorForm = h(ActivityEditor, { ...common, entity: editor.entity, item: editor.item, material: state.material })
        else if (editor.kind === 'correction') editorForm = h(CorrectionEditor, { ...common, fact: editor.fact })
      }
      const editorNode = editor ? h('div', { className: 'rw-editor-mask', role: 'dialog', 'aria-modal': true, 'aria-label': editor.title, onMouseDown: e => { if (e.target === e.currentTarget) closeEditor() } },
        h('aside', { className: 'rw-editor-panel', key: editor.key, ref: editorPanelRef },
          h('header', { className: 'rw-editor-head' }, h('div', null, h('div', { className: 'rw-editor-eyebrow' }, '结构化编辑 · 自动备份'), h('h3', null, editor.title), editor.subtitle ? h('p', null, editor.subtitle) : null), h('button', { type: 'button', className: 'rw-modal-close', onClick: closeEditor, disabled: busy, 'aria-label': '关闭编辑器' }, '×')),
          editorError ? h('div', { className: 'rw-alert is-error rw-editor-error', role: 'alert' }, h(Icon, { name: 'warning', size: 16 }), h('div', null, h('strong', null, '这次没有保存'), h('p', null, editorError),
            (editorError.includes('已经在别处更新') || editorError.includes('携带当前版本号')) ? h('button', { type: 'button', className: 'rw-secondary rw-conflict-retry', disabled: busy, onClick: discardDraftAndReload }, '放弃本次草稿并载入最新资料') : null)) : null,
          h('div', { className: 'rw-editor-body' }, editorForm))) : null

      let statusBanner = null
      if (state && state.migration && state.migration.available) {
        statusBanner = h('div', { className: 'rw-alert is-warn' }, h(Icon, { name: 'warning', size: 17 }), h('div', null,
          h('strong', null, '当前使用旧版“简历夹”目录，仍可正常使用'),
          h('p', null, `旧版数据保留在原处。迁移会在桌面新建“${state.workspace?.suggestedTitle || '我的简历工作台'}”，先完整备份到新目录，再把事实库、照片和投递记录复制并校验到新布局；旧目录不会被改动。已有会话仍绑定旧目录，迁移后请在新工作区打开一个会话。`),
          h('div', { className: 'rw-submit-row' }, h('button', { type: 'button', className: 'rw-primary', onClick: migrateLegacy, disabled: busy }, busy ? '正在处理…' : '迁移到新布局'))))
      } else if (state && state.workspace && ['failed', 'removed', 'unavailable'].includes(state.workspace.status)) {
        const ws = state.workspace
        statusBanner = h('div', { className: `rw-alert ${ws.status === 'removed' ? 'is-warn' : 'is-error'}` }, h(Icon, { name: 'warning', size: 17 }), h('div', null,
          h('strong', null, ws.status === 'removed' ? '工作区登记已被移除' : ws.status === 'unavailable' ? '工作区服务暂不可用' : '工作区登记未完成'),
          h('p', null, ws.error || '资料仍然安全保存在本地；可以重新尝试登记。'),
          h('div', { className: 'rw-submit-row' }, h('button', { type: 'button', className: 'rw-secondary', onClick: reRegisterWorkspace, disabled: busy }, '重新添加到工作区'))))
      }
      const pageNotices = h(React.Fragment, null,
        guidance ? h(PageNotice, { key: `guidance-${guidance.id}`, message: guidance.message, onClose: () => setGuidance(null) }) : null,
        actionError ? h(PageNotice, { key: 'action-error', tone: 'error', message: actionError, onClose: () => setActionError('') }) : null,
        loadError && state ? h(PageNotice, { key: 'refresh-error', tone: 'error', message: loadError, onClose: () => setLoadError('') }) : null)
      return h('div', { className: 'rw-root', onMouseMove: trackToastPointer, onMouseLeave: () => toastTimerRef.current.resume('hover') }, h('style', null, CSS), h('div', { className: 'rw-stage' }, h('div', { className: 'rw-shell' }, h('aside', { className: 'rw-binder' }, header, tabs, h('div', { className: 'rw-binder-bottom' }, starInvite, binderFoot)), h('main', { className: 'rw-workspace' }, statusBanner, pageNotices, body))), modalNode, editorNode,
        toast && !editor && !modal ? h('div', {
          key: toast.id, ref: toastRef, className: 'rw-alert rw-alert-ok rw-toast',
          onFocus: e => { toastFocusOriginRef.current = e.relatedTarget; toastTimerRef.current.pause('focus') },
          onBlur: e => { if (!e.currentTarget.contains(e.relatedTarget)) toastTimerRef.current.resume('focus') },
        }, h(Icon, { name: 'check', size: 17 }), h('div', { className: 'rw-toast-text', role: 'status', 'aria-live': 'polite', 'aria-atomic': true }, toast.message), h('button', { type: 'button', className: 'rw-notice-close rw-toast-close', onClick: closeToast, 'aria-label': '关闭提示', title: '关闭提示' }, '×')) : null)
    }

    const CSS = `
      /* ── 暖纸档案：只作用于插件内部的一套固定视觉系统 ───────────────── */
      .rw-root {
        --rw-paper: #FAF9F5;
        --rw-sheet: #FFFDF9;
        --rw-panel: #F5F0E8;
        --rw-rail: #F3EBDD;
        --rw-ink: #141413;
        --rw-ink-soft: #2D2722;
        --rw-muted: #6C6A64;
        --rw-line: #E6DFD8;
        --rw-line-strong: #D8CBBD;
        --rw-control: #9B8B7B;
        --rw-coral: #CC785C;
        --rw-coral-soft: #F3D8CA;
        --rw-accent: #A14E34;
        --rw-accent-hover: #8F432D;
        --rw-accent-soft: #F7E9E1;
        --rw-success: #3F6B5C;
        --rw-success-soft: #E8F0EB;
        --rw-warning: #8A5A20;
        --rw-warning-soft: #F8EDDC;
        --rw-error: #9A3E2E;
        --rw-error-soft: #FAE9E3;
        --rw-serif: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif;
        --rw-sans: "Noto Sans SC", "Microsoft YaHei UI", "Microsoft YaHei", -apple-system, "Segoe UI", sans-serif;
        --rw-mono: "Cascadia Mono", "SFMono-Regular", Consolas, "Noto Sans SC", monospace;
        --rw-shadow-sheet: 0 1px 2px rgba(69, 47, 27, .04), 0 10px 28px rgba(72, 49, 27, .045);
        --rw-shadow-lift: 0 2px 4px rgba(69, 47, 27, .05), 0 14px 34px rgba(72, 49, 27, .07);
        height: 100%;
        overflow-y: auto;
        color-scheme: light;
        color: var(--rw-ink);
        background: var(--rw-paper);
        font-family: var(--rw-sans);
        font-size: 15px;
        line-height: 1.65;
        -webkit-font-smoothing: antialiased;
        text-rendering: optimizeLegibility;
        scrollbar-color: #C7B19E transparent;
        scrollbar-width: thin;
      }
      .rw-root *, .rw-root *::before, .rw-root *::after { box-sizing: border-box; }
      .rw-root ::selection { color: #2A1C15; background: #F0D3C1; }
      .rw-root button, .rw-root input, .rw-root textarea, .rw-root select { font-family: inherit; }
      .rw-root button:focus-visible, .rw-root summary:focus-visible, .rw-root a:focus-visible, .rw-root [tabindex]:focus-visible { outline: 2px solid var(--rw-accent); outline-offset: 2px; }
      .rw-root input:not([type="checkbox"]):not([type="radio"]):focus-visible, .rw-root textarea:focus-visible, .rw-root select:focus-visible { outline: none; }
      .rw-root button:disabled { opacity: .46; cursor: not-allowed; }
      .rw-root summary { color: var(--rw-ink); }
      .rw-root p { overflow-wrap: anywhere; }
      .rw-root p, .rw-root .rw-steps li, .rw-root .rw-manage-text, .rw-root .rw-job-title, .rw-root .rw-skill-card .rw-fact-meta > span:nth-child(2) { text-wrap: pretty; }

      /* ── 外壳：装订栏 + 一张舒展的主纸页 ────────────────────────────── */
      .rw-stage { width: 100%; container-type: inline-size; container-name: rw-stage; }
      .rw-shell { width: 100%; max-width: 1280px; margin: 0 auto; padding: calc(var(--dsh-frame-top-clearance, 0px) + 24px) 26px 60px; display: grid; grid-template-columns: 188px minmax(0, 1fr); gap: 26px; align-items: start; }
      .rw-binder { position: sticky; top: calc(var(--dsh-frame-top-clearance, 0px) + 24px); display: flex; flex-direction: column; min-height: calc(100vh - var(--dsh-frame-top-clearance, 0px) - 88px); padding: 26px 14px 16px; background: var(--rw-rail); border: 1px solid #E8DBCB; border-radius: 16px; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .48); }
      .rw-brand { padding: 0 10px 22px; }
      .rw-brand-mark { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; margin-bottom: 15px; color: var(--rw-accent); background: rgba(255, 253, 249, .72); border: 1px solid #E3CDBD; border-radius: 10px; }
      .rw-brand-eyebrow { margin-bottom: 6px; color: var(--rw-accent); font-size: 12px; line-height: 1.5; font-weight: 600; letter-spacing: .1em; }
      .rw-brand-title { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 27px; line-height: 1.35; font-weight: 600; letter-spacing: -.02em; }
      .rw-brand-subtitle { margin: 12px 0 0; color: var(--rw-muted); font-size: 12.5px; line-height: 1.8; }
      .rw-tabs { display: flex; flex-direction: column; gap: 4px; margin: 4px 0 0; }
      .rw-tab { position: relative; display: flex; align-items: center; gap: 9px; width: 100%; min-height: 42px; padding: 0 11px; border: 0; border-radius: 9px; background: transparent; color: #605B55; font: inherit; font-size: 14px; line-height: 1.5; font-weight: 500; text-align: left; cursor: pointer; transition: color .16s ease, background .16s ease; }
      .rw-tab > svg { flex: none; opacity: .78; }
      .rw-tab:hover { color: var(--rw-ink); background: rgba(255, 253, 249, .52); }
      .rw-tab.is-active { color: var(--rw-accent); background: var(--rw-sheet); font-weight: 600; box-shadow: 0 1px 2px rgba(78, 52, 31, .06), inset 0 0 0 1px rgba(203, 164, 142, .34); }
      .rw-tab.is-active > svg { opacity: 1; }
      .rw-tab.is-active::before { content: ''; position: absolute; left: 0; top: 12px; bottom: 12px; width: 3px; border-radius: 0 3px 3px 0; background: var(--rw-coral); }
      .rw-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 23px; height: 20px; margin-left: auto; padding: 0 6px; border-radius: 999px; color: var(--rw-muted); background: rgba(122, 95, 68, .09); font-size: 12px; line-height: 1; font-variant-numeric: tabular-nums; }
      .rw-tab.is-active .rw-tab-count { color: var(--rw-accent); background: var(--rw-accent-soft); }
      .rw-tab-dot { margin-left: auto; padding: 1px 5px; border: 1px solid #CFB09F; border-radius: 999px; color: var(--rw-accent); font-size: 11px; line-height: 1.5; font-weight: 600; letter-spacing: .02em; }
      .rw-binder-bottom { display: flex; flex-direction: column; gap: 12px; margin-top: auto; padding-top: 16px; border-top: 1px solid rgba(155, 125, 100, .18); }
      .rw-binder-foot { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 0 4px; }
      .rw-star-invite { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 8px; min-width: 0; padding: 12px 10px 11px; border: 1px solid #E5CFB4; border-radius: 11px; background: #FFF9EE; color: #4A3B30; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .72); }
      .rw-star-mark { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 26px; height: 26px; border: 1px solid #E9D2A6; border-radius: 8px; background: #FAEBCB; color: #A36A16; }
      .rw-star-title { color: var(--rw-ink); font-family: var(--rw-serif); font-size: 15px; line-height: 1.5; font-weight: 600; letter-spacing: -.01em; }
      .rw-star-text { margin: 0; color: #64574D; font-size: 11.8px; line-height: 1.75; }
      .rw-star-link { display: inline-flex; align-items: center; justify-content: center; gap: 3px; width: 100%; min-height: 36px; padding: 7px 6px; border: 1px solid #D9B7A1; border-radius: 8px; background: var(--rw-sheet); color: var(--rw-accent); font-size: 12px; line-height: 1.45; font-weight: 600; text-align: center; text-decoration: none; transition: background .16s ease, border-color .16s ease, color .16s ease; }
      .rw-star-link:hover { color: var(--rw-accent-hover); border-color: #CC9D83; background: #FBF0E8; }
      .rw-star-arrow { flex: none; font-size: 12px; line-height: 1; }
      .rw-star-dismiss { position: absolute; top: 3px; right: 3px; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 1px solid transparent; border-radius: 8px; background: transparent; color: #756557; font-family: var(--rw-sans); font-size: 21px; line-height: 1; cursor: pointer; opacity: .78; }
      .rw-star-dismiss:hover { color: var(--rw-ink); background: rgba(155, 125, 100, .1); border-color: rgba(203, 174, 151, .45); opacity: 1; }
      .rw-star-compact { display: flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 4px; color: var(--rw-muted); }
      .rw-star-compact-link { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; border-radius: 6px; color: #695747; font-size: 12px; line-height: 1.5; text-decoration: underline; text-decoration-color: #D5B39F; text-underline-offset: 3px; }
      .rw-star-compact-link > svg { color: #A36A16; }
      .rw-star-compact-link:hover { color: var(--rw-accent); text-decoration-color: currentColor; }
      .rw-star-compact-close { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; margin-left: auto; padding: 0; border: 0; border-radius: 8px; background: transparent; color: #756557; font-family: var(--rw-sans); font-size: 20px; line-height: 1; cursor: pointer; }
      .rw-star-compact-close:hover { color: var(--rw-ink); background: rgba(155, 125, 100, .1); }
      .rw-local-badge { display: inline-flex; align-items: center; gap: 8px; padding: 0 7px; color: #62584E; font-size: 12px; line-height: 1.8; }
      .rw-pulse { display: inline-block; flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--rw-success); box-shadow: 0 0 0 3px rgba(63, 107, 92, .13); }
      .rw-icon-button { display: inline-flex; align-items: center; gap: 7px; align-self: flex-start; min-height: 34px; padding: 0 7px; border: 0; border-radius: 8px; background: transparent; color: var(--rw-muted); font: inherit; font-size: 12.5px; cursor: pointer; }
      .rw-icon-button:hover { color: var(--rw-accent); background: rgba(255, 253, 249, .55); }
      .rw-icon-button:disabled { cursor: default; }
      .rw-workspace { min-width: 0; padding-top: 6px; }

      /* ── 通用文字、按钮、状态与空态 ─────────────────────────────────── */
      .rw-primary { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 42px; padding: 0 19px; border: 1px solid var(--rw-accent); border-radius: 8px; background: var(--rw-accent); color: #FFFFFF; font: inherit; font-size: 13.5px; line-height: 1; font-weight: 600; letter-spacing: .01em; white-space: nowrap; cursor: pointer; box-shadow: 0 5px 14px rgba(143, 67, 45, .16); transition: background .16s ease, border-color .16s ease, box-shadow .16s ease, transform .16s ease; }
      .rw-primary:hover:not(:disabled) { background: var(--rw-accent-hover); border-color: var(--rw-accent-hover); box-shadow: 0 7px 18px rgba(143, 67, 45, .2); transform: translateY(-1px); }
      .rw-primary:active:not(:disabled) { transform: translateY(0); box-shadow: 0 3px 10px rgba(143, 67, 45, .16); }
      .rw-primary svg { flex: none; }
      .rw-secondary { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; height: auto; padding: 0 13px; border: 1px solid var(--rw-line-strong); border-radius: 8px; background: rgba(255, 253, 249, .7); color: var(--rw-ink-soft); font: inherit; font-size: 12.8px; line-height: 1.2; font-weight: 500; white-space: nowrap; cursor: pointer; transition: color .16s ease, border-color .16s ease, background .16s ease; }
      .rw-secondary:hover:not(:disabled) { color: var(--rw-accent); border-color: #C09680; background: var(--rw-sheet); }
      .rw-secondary svg { flex: none; }
      .rw-button { display: inline-flex; align-items: center; justify-content: center; min-height: 38px; padding: 0 15px; border: 1px solid var(--rw-line-strong); border-radius: 8px; background: var(--rw-sheet); color: var(--rw-ink); font: inherit; font-size: 13.5px; font-weight: 500; cursor: pointer; }
      .rw-button:hover:not(:disabled) { border-color: #C09680; color: var(--rw-accent); }
      .rw-button.is-small { min-height: 32px; padding: 0 11px; margin-top: 8px; font-size: 12.5px; }
      .rw-text-button { display: inline-flex; align-items: center; gap: 5px; min-height: 32px; padding: 4px 6px; border: 0; border-radius: 6px; background: transparent; color: #6D6055; font: inherit; font-size: 13px; line-height: 1.4; cursor: pointer; transition: color .15s ease, background .15s ease; }
      .rw-text-button:hover:not(:disabled) { color: var(--rw-accent); background: rgba(206, 168, 144, .14); }
      .rw-text-button.is-danger { color: var(--rw-error); }
      .rw-text-button.is-danger:hover:not(:disabled) { color: #7D2F22; background: var(--rw-error-soft); }
      .rw-alert { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border: 1px solid var(--rw-line); border-radius: 10px; color: var(--rw-ink-soft); background: var(--rw-panel); font-size: 13px; line-height: 1.75; margin-bottom: 14px; }
      .rw-alert > svg { flex: none; margin-top: 3px; }
      .rw-alert strong { font-weight: 600; color: inherit; }
      .rw-alert p { margin: 2px 0 0; }
      .rw-alert.is-warn { color: #6E491B; background: var(--rw-warning-soft); border-color: #E6CEAA; }
      .rw-alert.is-error { color: #803125; background: var(--rw-error-soft); border-color: #E9C0B4; }
      .rw-alert.rw-alert-ok { color: #2E574A; background: var(--rw-success-soft); border-color: #C7D8CF; }
      .rw-field-help { margin: 0; color: var(--rw-muted); font-size: 12.8px; line-height: 1.75; }
      .rw-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 200px; padding: 42px 24px; border: 1px dashed #D1BEAC; border-radius: 12px; background: rgba(245, 240, 232, .42); text-align: center; }
      .rw-empty-title { color: var(--rw-ink); font-family: var(--rw-serif); font-size: 19px; line-height: 1.5; font-weight: 500; }
      .rw-empty-text { margin: 7px 0 0; color: var(--rw-muted); font-size: 13px; line-height: 1.75; }
      .rw-loading { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 300px; color: var(--rw-muted); font-size: 13.5px; }
      .rw-spinner { display: inline-block; width: 15px; height: 15px; border: 2px solid rgba(161, 78, 52, .18); border-top-color: var(--rw-accent); border-radius: 50%; animation: rw-spin .8s linear infinite; }
      .rw-spinner.is-light { width: 14px; height: 14px; border-color: rgba(255, 255, 255, .38); border-top-color: #FFFFFF; }
      @keyframes rw-spin { to { transform: rotate(360deg); } }
      .rw-status { display: inline-flex; align-items: center; gap: 6px; color: var(--rw-muted); font-size: 12px; line-height: 1.5; font-weight: 500; white-space: nowrap; }
      .rw-status-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }
      .rw-status-blue { color: var(--rw-accent); }
      .rw-status-amber { color: var(--rw-warning); }
      .rw-status-green { color: var(--rw-success); }
      .rw-status-red { color: var(--rw-error); }
      .rw-tag { display: inline-flex; align-items: center; color: var(--rw-muted); font-size: 12.5px; line-height: 1.65; }
      .rw-tag::before { content: '#'; margin-right: 1px; color: #B49B86; opacity: .9; }
      .rw-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 10px; margin-top: 10px; }
      .rw-option-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 11px 0 3px; }
      .rw-option { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 9px 13px; border: 1px solid var(--rw-line-strong); border-radius: 8px; background: var(--rw-sheet); color: var(--rw-ink); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
      .rw-option:hover:not(:disabled) { border-color: #C09680; background: #FFF8F2; }
      .rw-option strong { font-weight: 600; }
      .rw-option span { color: var(--rw-muted); font-size: 12px; line-height: 1.6; }

      /* ── 栏目开场：宋体大标题、安静的说明、右侧次要操作 ─────────────── */
      .rw-panel { padding-top: 0; }
      .rw-intro { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin: 0 0 24px; }
      .rw-intro > div:first-child { min-width: 0; }
      .rw-intro h2 { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 34px; line-height: 1.3; font-weight: 600; letter-spacing: -.02em; }
      .rw-intro p { max-width: 720px; margin: 9px 0 0; color: var(--rw-muted); font-size: 14px; line-height: 1.85; }
      .rw-intro-actions { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; padding-top: 5px; }
      .rw-profile-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; margin-top: 20px; }
      .rw-profile-grid > div { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; align-items: start; min-width: 0; }
      .rw-profile-grid > div > .rw-form-card { margin-top: 0; }
      .rw-mt { margin-top: 20px; }
      .rw-form-card { padding: 26px 28px; border: 1px solid var(--rw-line); border-radius: 14px; background: var(--rw-sheet); box-shadow: var(--rw-shadow-sheet); }
      .rw-card-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 18px; }
      .rw-form-card > .rw-card-head .rw-card-kicker { margin-bottom: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 21px; line-height: 1.45; font-weight: 600; letter-spacing: -.01em; white-space: nowrap; }
      .rw-card-kicker { margin-bottom: 10px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.6; font-weight: 600; letter-spacing: .08em; }
      .rw-card-actions { display: flex; flex: none; align-items: center; gap: 3px; }
      .rw-card-actions.is-bottom { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--rw-line); }
      .rw-entity-block + .rw-entity-block { margin-top: 18px; padding-top: 18px; border-top: 1px solid var(--rw-line); }
      .rw-entity-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
      .rw-entity-head > div:first-child { min-width: 0; }
      .rw-entity-block h3 { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 19px; line-height: 1.55; font-weight: 600; }
      .rw-entity-sub { margin: 5px 0 0; color: #4E4640; font-size: 13.5px; line-height: 1.75; }
      .rw-meta-line { display: flex; flex-wrap: wrap; gap: 4px 15px; margin-top: 7px; color: var(--rw-muted); font-size: 12.8px; line-height: 1.7; }
      .rw-meta-line span + span { position: relative; }
      .rw-meta-line span + span::before { content: '·'; position: absolute; left: -9px; opacity: .56; }
      .rw-simple-row { display: flex; align-items: flex-start; gap: 9px; padding: 10px 0; color: var(--rw-ink-soft); font-size: 13.8px; line-height: 1.75; }
      .rw-simple-row + .rw-simple-row { border-top: 1px solid rgba(230, 223, 216, .72); }
      .rw-simple-row > svg { flex: none; margin-top: 4px; color: var(--rw-success); }
      .rw-manage-row { align-items: center; }
      .rw-manage-row > svg { margin-top: 0; }
      .rw-manage-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .rw-manage-row .rw-card-actions { margin-top: 0; }
      .rw-card-actions .rw-text-button { min-height: 34px; padding: 5px 8px; font-size: 13px; }
      .rw-card-actions .rw-text-button:not(.is-danger) { color: var(--rw-accent); }
      .rw-entity-head .rw-card-actions .rw-text-button, .rw-manage-row .rw-card-actions .rw-text-button { min-height: 34px; padding: 5px 8px; font-size: 13px; }
      .rw-archived-badge { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; background: var(--rw-warning-soft); color: #744A19; font-size: 11.5px; line-height: 1.65; font-weight: 500; }
      .rw-project-card.is-archived, .rw-ability-card.is-archived { background: #FBF7F1; box-shadow: none; }
      .rw-project-card.is-archived .rw-project-title, .rw-ability-card.is-archived .rw-item-title, .rw-entity-block.is-archived h3, .rw-skill-card.is-archived h3, .rw-manage-row.is-archived .rw-manage-text { color: var(--rw-muted); }
      .rw-field-help { margin-top: 0; }
      .rw-mt > .rw-field-help { margin-top: 0; }

      /* ── 个人信息：证件照是一张有衬纸的小相片，姓名是扉页标题 ────────── */
      .rw-cover-card { padding: 26px 28px 22px; background: linear-gradient(135deg, #FFFDF9 0%, #FFFBF5 100%); }
      .rw-cover-card .rw-card-head { margin-bottom: 20px; }
      .rw-cover-edit { min-height: 38px; padding: 0 15px; font-size: 13px; box-shadow: none; }
      .rw-basic-grid { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 28px; align-items: start; }
      .rw-basic-fields { display: grid; grid-template-columns: minmax(0, .78fr) minmax(0, .98fr) minmax(0, 1.64fr); gap: 22px 24px; align-content: start; min-width: 0; }
      .rw-basic-cell { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
      .rw-basic-label { color: var(--rw-muted); font-size: 12px; line-height: 1.55; letter-spacing: .03em; }
      .rw-basic-cell strong { color: var(--rw-ink); font-size: 14.5px; line-height: 1.65; font-weight: 500; overflow-wrap: anywhere; }
      .rw-basic-cell:first-child strong { font-family: var(--rw-serif); font-size: 30px; line-height: 1.3; font-weight: 600; letter-spacing: .01em; }
      .rw-basic-cell:nth-child(3) strong { font-size: 13.7px; letter-spacing: -.005em; }
      .rw-photo-cell { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 11px 11px 13px; background: #F5EDE2; border: 1px solid #E9DCCC; border-radius: 10px; }
      .rw-photo-cell > .rw-basic-label { display: none; }
      .rw-photo-thumb { display: block; width: 100%; height: auto; aspect-ratio: 5 / 6.6; object-fit: cover; object-position: center top; background: #EEE4D7; border: 1px solid #DDCDBB; border-radius: 4px; box-shadow: 0 4px 12px rgba(86, 58, 35, .1); }
      .rw-photo-cell > strong { color: var(--rw-muted); font-size: 12.5px; font-weight: 500; }
      .rw-photo-note { color: #526359; font-size: 11.5px; line-height: 1.6; }
      .rw-photo-edit-button { width: 100%; min-height: 31px; margin-top: 1px; padding: 0 8px; font-size: 12px; }
      .rw-cover-card > .rw-field-help { margin-top: 18px; padding-top: 15px; border-top: 1px solid var(--rw-line); }
      .rw-conflict-card { margin: 14px 0; padding: 18px 20px; border: 1px solid #E7CEAA; border-radius: 12px; background: #FEF8ED; }
      .rw-conflict-card.is-compact { margin: 12px 0 0; background: rgba(255, 253, 249, .72); border-color: #E6D6C3; }
      .rw-conflict-wrap { margin-bottom: 18px; padding: 15px 18px; border: 1px solid #E7CEAA; border-radius: 12px; background: var(--rw-warning-soft); }
      .rw-conflict-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; padding: 0; cursor: pointer; list-style: none; }
      .rw-conflict-summary::-webkit-details-marker { display: none; }
      .rw-conflict-summary strong { color: var(--rw-ink); font-size: 13.5px; font-weight: 600; }
      .rw-conflict-hint { margin-left: auto; color: var(--rw-warning); font-size: 12px; }
      .rw-conflict-wrap[open] .rw-conflict-summary { padding-bottom: 6px; }
      .rw-conflict-head { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; }
      .rw-conflict-head h3 { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 19px; line-height: 1.5; font-weight: 600; }
      .rw-conflict-card p { margin: 7px 0 0; color: var(--rw-ink-soft); font-size: 13px; line-height: 1.78; }

      /* ── 职业素材库：索引、文章式项目纸页、安静的技术与来源信息 ─────── */
      .rw-toolbar { display: flex; align-items: center; gap: 14px; }
      .rw-material-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 18px; margin: 0 0 22px; }
      .rw-mini-tabs { display: inline-flex; flex-wrap: wrap; gap: 2px 24px; border-bottom: 1px solid var(--rw-line); }
      .rw-mini-tab { position: relative; display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 2px 1px 9px; border: 0; border-radius: 0; background: transparent; color: var(--rw-muted); font: inherit; font-size: 14px; line-height: 1.5; cursor: pointer; white-space: nowrap; transition: color .16s ease; }
      .rw-mini-tab > span { color: var(--rw-muted); font-family: var(--rw-serif); font-size: 12.5px; font-variant-numeric: tabular-nums; }
      .rw-mini-tab:hover { color: var(--rw-ink); }
      .rw-mini-tab.is-active { color: var(--rw-accent); background: transparent; font-weight: 600; box-shadow: none; }
      .rw-mini-tab.is-active > span { color: var(--rw-accent); }
      .rw-mini-tab.is-active::after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; border-radius: 2px 2px 0 0; background: var(--rw-coral); }
      .rw-toolbar-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; }
      .rw-search { display: flex; flex: 1; align-items: center; gap: 8px; height: 40px; max-width: 470px; padding: 0 12px; border: 1px solid var(--rw-control); border-radius: 8px; background: var(--rw-sheet); color: var(--rw-muted); transition: border-color .16s ease, box-shadow .16s ease; }
      .rw-search:focus-within { border-color: var(--rw-accent); box-shadow: 0 0 0 3px rgba(161, 78, 52, .11); }
      .rw-search input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: transparent; color: var(--rw-ink); font: inherit; font-size: 13.5px; }
      .rw-search input::placeholder { color: var(--rw-muted); opacity: 1; }
      .rw-search input::-webkit-search-cancel-button { display: none; }
      .rw-search-inline { flex: none; width: 226px; height: 38px; }
      .rw-list-head { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 15px; }
      .rw-result-count { color: var(--rw-muted); font-size: 12.8px; line-height: 1.6; white-space: normal; }
      .rw-list-head .rw-secondary { min-height: 40px; padding: 0 16px; border-color: var(--rw-accent); background: var(--rw-accent); color: #FFFFFF; font-size: 13px; font-weight: 600; box-shadow: 0 5px 14px rgba(143, 67, 45, .14); }
      .rw-list-head .rw-secondary:hover:not(:disabled) { border-color: var(--rw-accent-hover); background: var(--rw-accent-hover); color: #FFFFFF; }
      .rw-project-card { position: relative; margin-bottom: 18px; padding: 28px 30px 24px; border: 1px solid #E9DFD3; border-radius: 12px; background: var(--rw-sheet); box-shadow: var(--rw-shadow-sheet); }
      .rw-project-card::before { content: ''; position: absolute; top: 0; left: 30px; width: 34px; height: 3px; border-radius: 0 0 3px 3px; background: var(--rw-coral); opacity: .8; }
      .rw-project-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; }
      .rw-project-head > div:first-child { min-width: 0; }
      .rw-item-topline { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
      .rw-kind { display: inline-flex; align-items: center; color: var(--rw-accent); background: transparent; font-size: 12px; line-height: 1.5; font-weight: 600; letter-spacing: .06em; }
      .rw-kind::after { content: ''; display: inline-block; width: 16px; height: 1px; margin-left: 8px; background: #D9B09C; }
      .rw-category { color: var(--rw-muted); font-size: 12.8px; line-height: 1.65; }
      .rw-project-title { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 24px; line-height: 1.48; font-weight: 600; letter-spacing: -.01em; overflow-wrap: anywhere; }
      .rw-project-card .rw-meta-line { margin-top: 8px; }
      .rw-project-card .rw-source-count { margin-left: 0; }
      .rw-project-card .rw-card-actions { padding-top: 1px; }
      .rw-stack { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 0; margin-top: 13px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.75; }
      .rw-chip { padding: 0; border-radius: 0; background: transparent; color: var(--rw-muted); font-size: 12.5px; line-height: 1.75; }
      .rw-stack .rw-chip:not(:last-child)::after { content: '·'; margin: 0 8px; color: #B9A696; }
      .rw-perspective-label { margin-top: 19px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.7; }
      .rw-perspective-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 9px; }
      .rw-perspective { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 13px; border: 1px solid transparent; border-radius: 8px; background: #F6F0E7; color: #544C45; font: inherit; text-align: left; cursor: pointer; transition: background .16s ease, border-color .16s ease, color .16s ease; }
      .rw-perspective strong { color: inherit; font-size: 13px; line-height: 1.55; font-weight: 600; }
      .rw-perspective span { color: var(--rw-muted); font-size: 12px; line-height: 1.55; }
      .rw-perspective:hover { border-color: #D8C2B1; background: #FBF6EF; }
      .rw-perspective.is-active { border-color: #D9B7A5; background: #FFFBF7; box-shadow: 0 1px 2px rgba(97, 64, 40, .05); }
      .rw-perspective.is-active strong { color: var(--rw-accent); }
      .rw-perspective-focus { flex-basis: 100%; margin: 5px 0 0; padding: 0 2px; color: var(--rw-muted); font-size: 12.8px; line-height: 1.8; }
      .rw-perspective-focus b { color: #544A41; font-weight: 600; }
      .rw-focus-roles { position: relative; display: block; margin-top: 5px; padding-left: 13px; }
      .rw-focus-roles::before { content: ''; position: absolute; top: 6px; bottom: 6px; left: 0; width: 2px; border-radius: 2px; background: #DDC4B2; }
      .rw-fact-list { display: flex; flex-direction: column; gap: 14px; margin-top: 20px; padding-top: 19px; border-top: 1px solid var(--rw-line); }
      .rw-fact { display: flex; align-items: flex-start; gap: 12px; }
      .rw-fact-dot { flex: none; width: 5px; height: 5px; margin-top: 10px; border-radius: 50%; background: var(--rw-coral); box-shadow: 0 0 0 3px rgba(204, 120, 92, .11); }
      .rw-fact > div, .rw-fact-body { flex: 1; min-width: 0; }
      .rw-fact-body p { margin: 0; color: var(--rw-ink-soft); font-size: 14.5px; line-height: 1.9; overflow-wrap: anywhere; }
      .rw-fact-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 10px; margin-top: 6px; color: var(--rw-muted); font-size: 12.3px; line-height: 1.7; }
      .rw-fact-meta code, .rw-evidence-row code { padding: 1px 4px; border-radius: 4px; background: var(--rw-panel); color: var(--rw-muted); font-family: var(--rw-mono); font-size: 11.5px; }
      .rw-origin-badge { display: inline-flex; align-items: center; max-width: 100%; padding: 0; border: 0; border-radius: 0; background: transparent; color: #7A6B5E; font-size: 12px; line-height: 1.7; white-space: normal; overflow-wrap: anywhere; }
      .rw-origin-badge::before { content: '来源 · '; margin-right: 2px; color: var(--rw-muted); }
      .rw-origin-badge.is-manual { color: var(--rw-accent); border: 0; background: transparent; }
      .rw-fact-actions { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; }
      .rw-fact-actions .rw-text-button { min-height: 32px; padding: 4px 7px; border-radius: 6px; font-size: 12.5px; }
      .rw-fact-actions .rw-text-button:not(.is-danger) { color: var(--rw-accent); }
      .rw-fact-more { align-self: flex-start; min-height: 32px; margin-top: -4px; padding: 4px 2px; color: var(--rw-accent); font-size: 12.8px; font-weight: 500; text-decoration: underline; text-decoration-color: #D8B19F; text-underline-offset: 3px; }
      .rw-fact-more:hover:not(:disabled) { color: var(--rw-accent-hover); background: transparent; }
      .rw-fact-empty { margin: 14px 0 0; }
      .rw-inline-warn { margin: 14px 0 0; padding: 10px 12px; font-size: 12.5px; }
      .rw-archived-facts { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--rw-line); }
      .rw-archived-facts summary { color: var(--rw-muted); font-size: 12.5px; line-height: 1.8; cursor: pointer; }
      .rw-archived-fact { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 8px 0 2px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.78; }
      .rw-archived-fact > span:first-child { min-width: 0; overflow-wrap: anywhere; color: var(--rw-muted); text-decoration: line-through; text-decoration-color: #C6B3A2; }
      .rw-archived-fact .rw-text-button { flex: none; color: var(--rw-accent); }
      .rw-archived-fact .rw-origin-badge { flex: none; }
      .rw-archived-fact .rw-origin-badge::before { content: ''; margin: 0; }

      /* 技能按类别放进少量纸页中，每项是一条易扫读的记录而不是一张小盒子 */
      .rw-skill-groups { display: flex; flex-direction: column; gap: 16px; }
      .rw-skill-group { padding: 20px 26px 8px; border: 1px solid #E9DFD3; border-radius: 12px; background: var(--rw-sheet); box-shadow: var(--rw-shadow-sheet); }
      .rw-skill-group-title { display: flex; align-items: center; gap: 9px; margin: 0 0 7px; color: #67574C; font-size: 12.5px; line-height: 1.7; font-weight: 600; letter-spacing: .09em; }
      .rw-skill-group-title::before { content: ''; width: 16px; height: 2px; border-radius: 2px; background: var(--rw-coral); opacity: .85; }
      .rw-skill-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 30px; }
      .rw-skill-card { display: flex; flex-direction: column; min-width: 0; padding: 14px 0 11px; border: 0; border-bottom: 1px solid rgba(230, 223, 216, .78); border-radius: 0; background: transparent; }
      .rw-skill-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
      .rw-skill-head h3 { margin: 0; color: var(--rw-ink); font-size: 15px; line-height: 1.6; font-weight: 600; overflow-wrap: anywhere; }
      .rw-skill-card .rw-category { display: none; }
      .rw-level { flex: none; padding: 0; border-radius: 0; background: transparent; color: #61574F; font-size: 12.8px; line-height: 1.65; font-weight: 600; white-space: nowrap; }
      .rw-level.is-unrated { color: var(--rw-muted); font-weight: 500; }
      .rw-level-gap { display: flex; align-items: flex-start; gap: 6px; margin-top: 6px; color: #744916; font-size: 12.2px; line-height: 1.72; }
      .rw-level-gap > svg { flex: none; margin-top: 3px; }
      .rw-level-guide { margin: 0 0 16px; border: 1px solid #E3D5C5; border-radius: 11px; background: #FBF6EE; }
      .rw-level-guide summary { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 9px; padding: 10px 14px; color: var(--rw-ink-soft); font-size: 12.8px; line-height: 1.7; cursor: pointer; list-style: none; }
      .rw-level-guide summary::-webkit-details-marker { display: none; }
      .rw-level-guide summary::before { content: '+'; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border: 1px solid #D5C2AE; border-radius: 50%; color: var(--rw-accent); font-size: 14px; line-height: 1; font-weight: 500; }
      .rw-level-guide[open] summary::before { content: '−'; }
      .rw-level-guide summary strong { color: #6B4A34; font-weight: 600; letter-spacing: .02em; }
      .rw-level-guide-more { margin-left: auto; color: var(--rw-accent); font-size: 12px; }
      .rw-level-guide .rw-when-open { display: none; }
      .rw-level-guide[open] .rw-when-closed { display: none; }
      .rw-level-guide[open] .rw-when-open { display: inline; }
      .rw-level-guide[open] summary { border-bottom: 1px solid #EADFD2; }
      .rw-level-guide-body { padding: 12px 15px 14px; }
      .rw-level-guide-lead { margin: 0 0 7px; color: var(--rw-ink-soft); font-size: 12.8px; line-height: 1.8; }
      .rw-level-guide-list { display: flex; flex-direction: column; }
      .rw-level-guide-item { padding: 9px 0; border-top: 1px dashed #E6D6C6; }
      .rw-level-guide-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 9px; }
      .rw-level-guide-title strong { color: var(--rw-ink); font-family: var(--rw-serif); font-size: 15.5px; line-height: 1.6; font-weight: 600; }
      .rw-level-guide-title span { color: #5D4637; font-size: 12.8px; line-height: 1.7; font-weight: 500; }
      .rw-level-guide-title em { margin-left: auto; padding: 1px 7px; border-radius: 999px; background: var(--rw-warning-soft); color: #744A19; font-style: normal; font-size: 11.5px; line-height: 1.65; white-space: nowrap; }
      .rw-level-guide-item p { margin: 3px 0 0; color: var(--rw-muted); font-size: 12.6px; line-height: 1.8; }
      .rw-level-guide-foot { margin: 4px 0 0; padding: 9px 11px; border-radius: 8px; background: #F4ECE1; color: #5F554D; font-size: 12.3px; line-height: 1.78; }
      .rw-skill-card .rw-fact-meta { gap: 2px 10px; margin-top: 5px; font-size: 12.2px; }
      .rw-skill-card .rw-fact-meta > span:nth-child(2) { flex-basis: 100%; font-size: 12.1px; }
      .rw-skill-card .rw-card-actions.is-bottom { margin-top: auto; padding-top: 4px; border-top: 0; }
      .rw-skill-card .rw-text-button { min-height: 32px; padding: 4px 6px; font-size: 12.5px; }
      .rw-pending-note { margin-top: 6px; color: var(--rw-warning); font-size: 12.3px; line-height: 1.7; }
      .rw-ability-card { margin: 0; padding: 24px 28px 18px; }

      /* ── 能力与证据：保留一层纸面，不再使用左侧彩条和内层盒子 ──────── */
      .rw-list { display: flex; flex-direction: column; gap: 16px; }
      .rw-item { position: relative; display: flex; gap: 12px; margin: 0; border: 1px solid #E9DFD3; border-radius: 12px; background: var(--rw-sheet); box-shadow: var(--rw-shadow-sheet); overflow: hidden; }
      .rw-item::before { display: none; }
      .rw-item:hover { border-color: #E0D1C2; }
      .rw-item-main { flex: 1; min-width: 0; }
      .rw-ability-card .rw-item-topline { margin-bottom: 7px; }
      .rw-ability-card .rw-source-count { margin-left: 0; color: var(--rw-muted); font-size: 12px; }
      .rw-ability-card .rw-item-title { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 21px; line-height: 1.55; font-weight: 600; letter-spacing: -.005em; overflow-wrap: anywhere; }
      .rw-summary { margin: 9px 0 0; color: var(--rw-ink-soft); font-size: 14.2px; line-height: 1.86; overflow-wrap: anywhere; }
      .rw-ability-card .rw-tags { margin-top: 11px; }
      .rw-ability-card .rw-field-help { margin-top: 8px; }
      .rw-tint-blue { --rw-tint: var(--rw-coral); }
      .rw-tint-violet { --rw-tint: var(--rw-coral); }
      .rw-tint-green { --rw-tint: var(--rw-success); }
      .rw-tint-amber { --rw-tint: var(--rw-warning); }

      /* ── 生成简历：左侧信纸，右侧同属一张纸的页边注记 ───────────────── */
      .rw-generate-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(286px, .82fr); gap: 20px; align-items: start; }
      .rw-generate .rw-form-card { padding: 28px 26px 26px; }
      .rw-form-head { display: flex; flex-direction: column; align-items: flex-start; gap: 9px; margin-bottom: 21px; }
      .rw-form-head > div { min-width: 0; }
      .rw-form-head h2 { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 27px; line-height: 1.4; font-weight: 600; letter-spacing: -.015em; }
      .rw-form-head p { margin: 8px 0 0; color: var(--rw-muted); font-size: 13.8px; line-height: 1.85; }
      .rw-form-badge { display: inline-flex; order: -1; flex: none; align-items: center; gap: 5px; padding: 3px 8px; border: 1px solid #DCC8B7; border-radius: 999px; color: #715D50; background: #FAF4EB; font-size: 12px; line-height: 1.5; white-space: nowrap; }
      .rw-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
      .rw-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; margin-bottom: 18px; }
      .rw-label { display: flex; align-items: center; gap: 8px; color: var(--rw-ink-soft); font-size: 13px; line-height: 1.6; font-weight: 600; }
      .rw-label-hint { margin-left: auto; color: var(--rw-muted); font-size: 12px; font-weight: 400; }
      .rw-field input, .rw-field select, .rw-field textarea { width: 100%; color: var(--rw-ink); background: #FEFCF7; border: 1px solid var(--rw-control); border-radius: 8px; outline: none; font: inherit; transition: border-color .16s ease, box-shadow .16s ease, background .16s ease; }
      .rw-field input, .rw-field select { height: 43px; padding: 0 13px; font-size: 14px; }
      .rw-field select { cursor: pointer; }
      .rw-field textarea { min-height: 200px; padding: 14px 15px; resize: vertical; font-size: 14.3px; line-height: 1.85; }
      .rw-generate .rw-field textarea { height: 208px; min-height: 160px; }
      .rw-field input::placeholder, .rw-field textarea::placeholder { color: var(--rw-muted); opacity: 1; }
      .rw-field input:hover, .rw-field select:hover, .rw-field textarea:hover { border-color: #AA8C78; }
      .rw-field input:focus, .rw-field select:focus, .rw-field textarea:focus { border-color: var(--rw-accent); background: #FFFDF9; box-shadow: 0 0 0 3px rgba(161, 78, 52, .12); }
      .rw-form-alert { margin-bottom: 14px; }
      .rw-submit-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 22px; padding-top: 21px; border-top: 1px solid var(--rw-line); }
      .rw-submit-note { display: flex; align-items: center; gap: 6px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.6; }
      .rw-submit-note svg { flex: none; color: var(--rw-success); }
      .rw-generate .rw-primary { min-height: 46px; padding: 0 20px; font-size: 14px; }
      .rw-footnote { max-width: 900px; margin: 18px 0 0; color: var(--rw-muted); font-size: 12.3px; line-height: 1.85; }
      .rw-side { display: flex; flex-direction: column; gap: 0; min-width: 0; padding: 0 24px; border: 1px solid #E9DFD3; border-radius: 12px; background: var(--rw-sheet); box-shadow: var(--rw-shadow-sheet); }
      .rw-side-card { padding: 22px 0; border: 0; border-radius: 0; background: transparent; }
      .rw-side > .rw-side-card + .rw-side-card { border-top: 1px solid var(--rw-line); }
      .rw-side .rw-card-kicker { margin-bottom: 10px; color: #796A5D; font-size: 11.8px; line-height: 1.6; font-weight: 600; letter-spacing: .1em; }
      .rw-session { position: relative; margin: 0 -24px; padding: 24px 24px 22px; border-radius: 12px 12px 0 0; background: linear-gradient(180deg, #F8EFE5 0%, rgba(255, 253, 249, 0) 100%); overflow: visible; }
      .rw-session.is-ok { background: linear-gradient(180deg, #F8EFE5 0%, rgba(255, 253, 249, 0) 100%); }
      .rw-session.is-warn { background: var(--rw-warning-soft); }
      .rw-session-title { display: flex; align-items: flex-start; gap: 9px; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 18px; line-height: 1.6; font-weight: 600; overflow-wrap: anywhere; }
      .rw-session-title .rw-pulse { margin-top: 8px; }
      .rw-session.is-warn .rw-pulse { background: var(--rw-warning); box-shadow: 0 0 0 3px rgba(138, 90, 32, .13); }
      .rw-session-path { margin-top: 6px; color: var(--rw-muted); font-size: 12.2px; line-height: 1.7; overflow-wrap: anywhere; }
      .rw-session-help { margin: 11px 0 0; color: #554B43; font-size: 13px; line-height: 1.82; }
      .rw-steps { display: flex; flex-direction: column; gap: 11px; margin: 0; padding: 0; list-style: none; counter-reset: rwstep; }
      .rw-steps li { position: relative; padding-left: 29px; color: var(--rw-muted); font-size: 13px; line-height: 1.8; counter-increment: rwstep; }
      .rw-steps li::before { content: counter(rwstep); position: absolute; top: 2px; left: 0; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--rw-panel); color: #725D4D; font-family: var(--rw-serif); font-size: 11.5px; font-weight: 600; }
      .rw-steps b { display: block; margin-bottom: 1px; color: #403832; font-weight: 600; }
      .rw-jobs-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 4px; }
      .rw-jobs-head .rw-card-kicker { margin-bottom: 0; }
      .rw-job { padding: 15px 0 5px; border-top: 1px solid var(--rw-line); }
      .rw-jobs-head + .rw-job { padding-top: 10px; border-top: 0; }
      .rw-job-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .rw-job-time { color: var(--rw-muted); font-size: 12px; line-height: 1.6; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .rw-job-title { margin-top: 7px; color: var(--rw-ink); font-size: 14px; line-height: 1.72; font-weight: 600; overflow-wrap: anywhere; }
      .rw-job-meta { margin-top: 2px; color: var(--rw-muted); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
      .rw-job-result { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; margin-top: 8px; }
      .rw-job-result code { max-width: 100%; padding: 3px 6px; border-radius: 4px; background: var(--rw-panel); color: #5D5148; font-family: var(--rw-mono); font-size: 11.5px; line-height: 1.65; overflow-wrap: anywhere; }
      .rw-job-result .rw-text-button { color: var(--rw-accent); }
      .rw-job-note { margin-top: 8px; padding: 8px 10px; border-radius: 6px; background: var(--rw-panel); color: var(--rw-muted); font-size: 12.3px; line-height: 1.75; overflow-wrap: anywhere; }
      .rw-job-note.is-error { color: var(--rw-error); background: var(--rw-error-soft); }
      .rw-job-ok { display: flex; align-items: flex-start; gap: 5px; margin-top: 7px; color: var(--rw-success); font-size: 12px; line-height: 1.7; }
      .rw-job-ok svg { flex: none; margin-top: 3px; }
      .rw-progress { height: 3px; margin-top: 11px; border-radius: 3px; overflow: hidden; background: var(--rw-panel); }
      .rw-progress span { display: block; width: 38%; height: 100%; border-radius: inherit; background: var(--rw-coral); animation: rw-indeterminate 1.5s ease-in-out infinite; }
      @keyframes rw-indeterminate { 0% { transform: translateX(-120%); } 100% { transform: translateX(300%); } }
      .rw-no-jobs { padding: 4px 0 6px; color: var(--rw-muted); font-size: 13px; line-height: 1.8; }
      .rw-selected-line { margin-top: 5px; color: var(--rw-muted); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }

      /* ── 生成条件：先讲清能力边界，再引导补齐；不阻断资料维护 ───────── */
      .rw-compat { margin: 0 0 18px; padding: 20px 22px; border: 1px solid #E2D3C2; border-radius: 12px; background: linear-gradient(135deg, #FFF9F2 0%, #FAF4EA 100%); box-shadow: var(--rw-shadow-sheet); }
      .rw-compat-ready { border-color: #C9D9CF; background: linear-gradient(135deg, #F7FBF7 0%, #F6F3EA 100%); }
      .rw-compat-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; }
      .rw-compat-copy { min-width: 0; }
      .rw-compat .rw-card-kicker { margin-bottom: 4px; color: #7A604C; font-size: 11.5px; line-height: 1.6; font-weight: 600; letter-spacing: .1em; }
      .rw-compat h3 { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 21px; line-height: 1.5; font-weight: 600; letter-spacing: -.01em; }
      .rw-compat-copy p { margin: 5px 0 0; color: #62564C; font-size: 13px; line-height: 1.8; }
      .rw-compat-refresh { flex: none; min-height: 38px; background: rgba(255, 253, 249, .82); }
      .rw-compat-refresh svg { flex: none; }
      .rw-compat-rows { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 15px; }
      .rw-compat-row { min-width: 0; padding: 11px 12px; border: 1px solid #E9DDD0; border-radius: 9px; background: rgba(255, 253, 249, .76); }
      .rw-compat-row.is-bad { border-color: #ECD0C4; background: #FFF9F5; }
      .rw-compat-row.is-unknown { border-color: #E7D4B6; background: #FFFCF5; }
      .rw-compat-row-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }
      .rw-compat-name { color: var(--rw-ink-soft); font-size: 12.5px; line-height: 1.6; font-weight: 600; }
      .rw-compat-state { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; font-size: 11.8px; line-height: 1.6; font-weight: 600; white-space: nowrap; }
      .rw-compat-state.is-ok { color: var(--rw-success); }
      .rw-compat-state.is-bad { color: var(--rw-error); }
      .rw-compat-state.is-unknown { color: var(--rw-warning); }
      .rw-compat-detail { margin: 5px 0 0; color: var(--rw-muted); font-size: 12px; line-height: 1.75; overflow-wrap: anywhere; }
      .rw-compat-help { margin-top: 11px; padding: 10px 13px; border-left: 3px solid #D6A58C; border-radius: 0 8px 8px 0; background: #FFFAF3; color: #615044; font-size: 12.5px; line-height: 1.78; }
      .rw-compat-help.is-neutral { border-left-color: #D7B77D; background: #FFFBF1; }
      .rw-compat-help strong { display: block; margin-bottom: 2px; color: var(--rw-ink-soft); font-weight: 600; }
      .rw-compat-help p { margin: 0; }
      .rw-compat-command { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
      .rw-compat-command code { max-width: 100%; padding: 5px 9px; border: 1px solid #E5D6C8; border-radius: 6px; background: var(--rw-sheet); color: #4E392D; font-family: var(--rw-mono); font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; user-select: all; }
      .rw-compat-command .rw-text-button { color: var(--rw-accent); font-size: 12.5px; }
      .rw-compat-warning { margin: 12px 0 0; }
      .rw-compat-toggle { margin-top: 9px; padding-left: 0; color: #716151; font-size: 12.3px; line-height: 1.7; text-align: left; white-space: normal; }
      .rw-compat-advanced { display: flex; flex-direction: column; gap: 13px; margin-top: 10px; padding-top: 14px; border-top: 1px dashed #DFCCB9; }
      .rw-compat-form { min-width: 0; }
      .rw-compat-label { display: block; margin-bottom: 6px; color: var(--rw-ink-soft); font-size: 12.5px; line-height: 1.6; font-weight: 600; }
      .rw-compat-input-row { display: flex; align-items: stretch; gap: 8px; }
      .rw-compat-input-row input { flex: 1; min-width: 0; height: 38px; padding: 0 11px; border: 1px solid var(--rw-control); border-radius: 8px; outline: none; background: #FEFCF7; color: var(--rw-ink); font: inherit; font-size: 12.5px; transition: border-color .16s ease, box-shadow .16s ease; }
      .rw-compat-input-row input:focus { border-color: var(--rw-accent); box-shadow: 0 0 0 3px rgba(161, 78, 52, .12); }
      .rw-compat-input-row input::placeholder { color: var(--rw-muted); opacity: 1; }
      .rw-compat-input-row .rw-secondary { flex: none; min-height: 38px; padding: 6px 12px; background: var(--rw-sheet); white-space: normal; }
      .rw-compat-form .rw-field-help { margin-top: 6px; font-size: 12px; line-height: 1.7; }
      .rw-compat-optional { margin: 10px 0 0; padding: 9px 11px; border-radius: 7px; background: rgba(255, 253, 249, .72); color: var(--rw-muted); font-size: 12px; line-height: 1.75; }
      .rw-job-note.is-draft { border: 1px solid #EAD3B3; color: #6E491B; background: var(--rw-warning-soft); }
      .rw-job-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 9px; }
      .rw-job-actions .rw-secondary { min-height: 34px; padding: 5px 11px; background: var(--rw-sheet); white-space: normal; }
      .rw-job-actions .rw-text-button { padding-left: 2px; }

      /* ── 编辑抽屉：一张从右侧滑入的整高暖纸 ───────────────────────── */
      .rw-editor-mask { position: fixed; inset: 0; z-index: 10000; display: flex; justify-content: flex-end; background: rgba(42, 30, 21, .44); animation: rw-veil-in .18s ease both; }
      .rw-editor-panel { display: flex; flex-direction: column; width: min(620px, 96vw); height: 100%; max-height: 100vh; color: var(--rw-ink); background: #FAF8F3; border-left: 1px solid #E2D4C4; box-shadow: -24px 0 64px rgba(55, 36, 20, .18); animation: rw-drawer-in .22s cubic-bezier(.22, .8, .3, 1) both; }
      .rw-editor-head { display: flex; flex: none; align-items: flex-start; justify-content: space-between; gap: 18px; padding: calc(24px + var(--dsh-frame-top-clearance, 0px)) 30px 20px; border-bottom: 1px solid var(--rw-line); background: #FBF6EF; }
      .rw-editor-head > div { min-width: 0; }
      .rw-editor-eyebrow { margin-bottom: 7px; color: var(--rw-accent); font-size: 12px; line-height: 1.5; font-weight: 600; letter-spacing: .08em; }
      .rw-editor-head h3 { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 26px; line-height: 1.45; font-weight: 600; letter-spacing: -.015em; overflow-wrap: anywhere; }
      .rw-editor-head p { margin: 7px 0 0; color: var(--rw-muted); font-size: 13px; line-height: 1.8; }
      .rw-modal-close { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--rw-muted); font-family: var(--rw-sans); font-size: 24px; line-height: 1; font-weight: 300; cursor: pointer; }
      .rw-modal-close:hover:not(:disabled) { color: var(--rw-ink); background: #F1E9DE; border-color: #E7DCCF; }
      .rw-editor-body { flex: 1; min-height: 0; padding: 24px 30px 28px; overflow-y: auto; overscroll-behavior: contain; scrollbar-color: #C7B19E transparent; scrollbar-width: thin; }
      .rw-editor-error { flex: none; margin: 16px 30px 0; }
      .rw-editor-error strong { font-weight: 600; }
      .rw-editor-error .rw-conflict-retry { min-height: 36px; margin-top: 9px; color: var(--rw-accent); border-color: #D8B29E; background: var(--rw-sheet); }
      .rw-editor-actions { position: sticky; bottom: -29px; z-index: 5; display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin: 27px -30px -29px; padding: 15px 30px 18px; border-top: 1px solid #E4D8CB; background: rgba(250, 248, 243, .95); backdrop-filter: blur(10px); }
      .rw-editor-actions .rw-secondary { min-height: 42px; padding: 0 17px; font-size: 13.5px; background: var(--rw-sheet); }
      .rw-editor-save { min-height: 42px; padding: 0 20px; border-radius: 8px; font-size: 13.5px; box-shadow: none; }
      .rw-editor-panel .rw-primary.rw-editor-save { width: auto; }
      .rw-editor-lead { margin: 0 0 20px; color: var(--rw-muted); font-size: 13px; line-height: 1.85; }
      .rw-edit-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 17px; align-items: start; }
      .rw-edit-field { display: flex; flex-direction: column; gap: 7px; min-width: 0; margin-bottom: 17px; }
      .rw-edit-grid .rw-edit-field { margin-bottom: 0; }
      .rw-edit-label { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 7px; min-height: 20px; color: var(--rw-ink-soft); font-size: 13px; line-height: 1.55; font-weight: 600; }
      .rw-required { color: var(--rw-error); }
      .rw-label-note { margin-left: auto; color: var(--rw-muted); font-size: 12px; font-weight: 400; }
      .rw-input, .rw-select, .rw-textarea { width: 100%; min-width: 0; color: var(--rw-ink); background: var(--rw-sheet); border: 1px solid var(--rw-control); border-radius: 8px; outline: none; font: inherit; transition: border-color .16s ease, box-shadow .16s ease; }
      .rw-input, .rw-select { height: 42px; padding: 0 11px; font-size: 13.5px; }
      .rw-select { cursor: pointer; }
      .rw-textarea { min-height: 86px; padding: 11px 12px; resize: vertical; font-size: 13.5px; line-height: 1.8; }
      .rw-input::placeholder, .rw-textarea::placeholder { color: var(--rw-muted); opacity: 1; }
      .rw-input:hover:not(:disabled), .rw-select:hover:not(:disabled), .rw-textarea:hover:not(:disabled) { border-color: #AA8C78; }
      .rw-input:focus, .rw-select:focus, .rw-textarea:focus { border-color: var(--rw-accent); box-shadow: 0 0 0 3px rgba(161, 78, 52, .12); }
      .rw-input:disabled, .rw-select:disabled, .rw-textarea:disabled { color: #766D65; background: #F3EEE7; opacity: .8; cursor: not-allowed; }
      .rw-edit-hint { color: var(--rw-muted); font-size: 12.3px; line-height: 1.75; }
      .rw-proficiency-fieldset { min-width: 0; margin: 19px 0 18px; padding: 0; border: 0; }
      .rw-proficiency-fieldset > legend { padding: 0; margin-bottom: 7px; }
      .rw-proficiency-lead { margin: 0; color: var(--rw-muted); font-size: 12.6px; line-height: 1.8; }
      .rw-level-options { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
      .rw-level-option { display: flex; align-items: flex-start; gap: 10px; min-width: 0; padding: 11px 12px; border: 1px solid #E1D5C7; border-radius: 10px; background: var(--rw-sheet); cursor: pointer; transition: border-color .16s ease, background .16s ease, box-shadow .16s ease; }
      .rw-level-option:hover { border-color: #C5A18B; background: #FFFCF7; }
      .rw-level-option.is-selected { border-color: #B97A61; background: #FFF9F3; box-shadow: 0 0 0 1px rgba(161, 78, 52, .14); }
      .rw-level-option:has(input:focus-visible) { outline: 2px solid var(--rw-accent); outline-offset: 2px; }
      .rw-proficiency-fieldset:disabled .rw-level-option { opacity: .68; cursor: not-allowed; }
      .rw-level-option input { flex: none; width: 16px; height: 16px; margin: 3px 0 0; accent-color: var(--rw-accent); cursor: pointer; }
      .rw-level-choice-body { display: flex; flex: 1; flex-direction: column; min-width: 0; }
      .rw-level-choice-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 9px; }
      .rw-level-choice-head strong { color: var(--rw-ink); font-family: var(--rw-serif); font-size: 15px; line-height: 1.6; font-weight: 600; }
      .rw-level-choice-summary { color: var(--rw-ink-soft); font-size: 13px; line-height: 1.7; }
      .rw-level-requirement { margin-left: auto; padding: 1px 7px; border-radius: 999px; background: var(--rw-warning-soft); color: #744A19; font-size: 11.5px; line-height: 1.65; white-space: nowrap; }
      .rw-level-choice-detail { display: flex; flex-direction: column; gap: 5px; margin-top: 8px; padding-top: 8px; border-top: 1px dashed #E3D1C1; }
      .rw-level-standard { display: block; color: #493C33; font-size: 12.8px; line-height: 1.82; }
      .rw-level-interview { display: block; color: #6A5141; font-size: 12.3px; line-height: 1.76; }
      .rw-level-check { display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; padding: 9px 11px; border: 1px solid transparent; border-radius: 8px; background: var(--rw-panel); color: #5F554D; font-size: 12.4px; line-height: 1.78; }
      .rw-level-check > svg { flex: none; margin-top: 3px; }
      .rw-level-check strong { margin-right: 5px; font-weight: 600; }
      .rw-level-check.is-warn { background: var(--rw-warning-soft); border-color: #E6CEAA; color: #6E491B; }
      .rw-level-check.is-ready { background: var(--rw-success-soft); border-color: #C7D8CF; color: #2E574A; }
      .rw-level-calibration { margin-top: 10px; }
      .rw-proficiency-fieldset .rw-inline-error { margin-top: 9px; }
      .rw-span-2 { grid-column: 1 / -1; }
      .rw-input-with-toggle { display: flex; align-items: center; gap: 10px; }
      .rw-input-with-toggle .rw-input { flex: 1; }
      .rw-toggle { position: relative; display: inline-flex; flex: none; align-items: center; gap: 7px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.6; white-space: nowrap; cursor: pointer; user-select: none; }
      .rw-toggle-text { overflow-wrap: anywhere; }
      .rw-toggle input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
      .rw-toggle-track { position: relative; flex: none; width: 34px; height: 20px; border-radius: 999px; border: 1px solid #B6A696; background: #EDE4D8; transition: background .16s ease, border-color .16s ease; }
      .rw-toggle-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #FFFDF9; box-shadow: 0 1px 2px rgba(65, 43, 25, .22); transition: transform .16s ease; }
      .rw-toggle input:checked + .rw-toggle-track { background: var(--rw-accent); border-color: var(--rw-accent); }
      .rw-toggle input:checked + .rw-toggle-track::after { left: 2px; background: #FFFFFF; transform: translateX(14px); }
      .rw-toggle input:focus-visible + .rw-toggle-track { outline: 2px solid var(--rw-accent); outline-offset: 2px; }
      .rw-toggle:has(input:disabled) { opacity: .55; cursor: not-allowed; }
      .rw-editor-switch-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 2px 0; padding: 12px 14px; border-radius: 10px; background: var(--rw-panel); }
      .rw-editor-switch-row .rw-toggle { color: var(--rw-ink-soft); font-size: 13px; font-weight: 500; }
      .rw-tag-input { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 42px; padding: 5px 8px; border: 1px solid var(--rw-control); border-radius: 8px; background: var(--rw-sheet); transition: border-color .16s ease, box-shadow .16s ease; }
      .rw-tag-input:focus-within { border-color: var(--rw-accent); box-shadow: 0 0 0 3px rgba(161, 78, 52, .12); }
      .rw-tag-input.is-disabled { opacity: .65; }
      .rw-tag-input input { flex: 1; min-width: 125px; height: 30px; padding: 0 4px; border: 0; outline: 0; background: transparent; color: var(--rw-ink); font: inherit; font-size: 13.5px; }
      .rw-tag-input input::placeholder { color: var(--rw-muted); opacity: 1; }
      .rw-tag-pill { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; padding: 2px 4px 2px 9px; border-radius: 999px; background: #F0E7DB; color: #493C33; font-size: 12.5px; line-height: 1.65; overflow-wrap: anywhere; }
      .rw-tag-pill button { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #796B5F; font-size: 14px; line-height: 1; cursor: pointer; }
      .rw-tag-pill button:hover:not(:disabled) { background: #E4D5C4; color: var(--rw-ink); }
      .rw-photo-editor { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 24px; padding: 3px 0 10px; }
      .rw-photo-preview-box { display: flex; flex-direction: column; align-items: center; gap: 9px; width: 164px; padding: 14px 12px; border: 1px solid #E4D6C6; border-radius: 12px; background: var(--rw-panel); color: var(--rw-muted); font-size: 12px; line-height: 1.6; }
      .rw-photo-preview-box img { display: block; width: 126px; height: 162px; object-fit: cover; object-position: center top; border: 4px solid #FFFDF9; border-radius: 4px; background: var(--rw-sheet); box-shadow: 0 3px 10px rgba(72, 47, 27, .13); }
      .rw-photo-empty { display: flex; align-items: center; justify-content: center; width: 126px; height: 162px; border: 1px dashed #C4AF9C; border-radius: 4px; color: var(--rw-muted); background: var(--rw-sheet); font-size: 12.5px; }
      .rw-photo-uploader { display: flex; flex: 1; flex-direction: column; align-items: flex-start; gap: 11px; min-width: 230px; }
      .rw-file-button { position: relative; overflow: hidden; cursor: pointer; }
      .rw-file-button input[type="file"] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
      .rw-file-button.is-disabled { opacity: .55; cursor: wait; }
      .rw-file-button:focus-within { outline: 2px solid var(--rw-accent); outline-offset: 3px; }
      .rw-photo-ready { padding: 8px 11px; border-radius: 8px; background: var(--rw-success-soft); color: var(--rw-success); font-size: 12.5px; line-height: 1.7; }
      .rw-inline-error { padding: 8px 11px; border-radius: 8px; background: var(--rw-error-soft); color: var(--rw-error); font-size: 12.5px; line-height: 1.7; }
      .rw-evidence-picker { padding: 14px; border: 1px solid #E4D8CA; border-radius: 10px; background: #FBF6EE; }
      .rw-evidence-picker-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.7; }
      .rw-evidence-picker-head strong { color: var(--rw-ink-soft); font-size: 13px; font-weight: 600; }
      .rw-evidence-picker .rw-search { height: 38px; max-width: none; }
      .rw-evidence-search { height: 36px; font-size: 13px; }
      .rw-evidence-group { min-width: 0; }
      .rw-evidence-groups { display: flex; flex-direction: column; gap: 10px; max-height: 260px; margin-top: 10px; padding-right: 5px; overflow-y: auto; scrollbar-color: #C7B19E transparent; scrollbar-width: thin; }
      .rw-evidence-group-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 5px; color: #67584D; font-size: 12px; line-height: 1.6; font-weight: 600; }
      .rw-evidence-group-title span { overflow-wrap: anywhere; }
      .rw-evidence-group-title em { flex: none; padding: 1px 6px; border-radius: 999px; background: #EFE5D8; color: #695B50; font-style: normal; font-size: 11.5px; font-weight: 400; }
      .rw-evidence-option { display: flex; align-items: flex-start; gap: 8px; padding: 7px 8px; margin: 3px 0; border: 1px solid transparent; border-radius: 8px; cursor: pointer; }
      .rw-evidence-option:hover { background: rgba(238, 226, 210, .55); }
      .rw-evidence-option.is-selected { border-color: #D9B9A6; background: #FFFBF7; }
      .rw-evidence-option input, .rw-view-fact input { flex: none; margin: 4px 0 0; accent-color: var(--rw-accent); }
      .rw-evidence-option > span { min-width: 0; }
      .rw-evidence-text { display: block; color: var(--rw-ink-soft); font-size: 13px; line-height: 1.75; }
      .rw-evidence-option small { display: block; margin-top: 2px; color: var(--rw-muted); font-size: 11.8px; line-height: 1.6; }
      .rw-empty-mini { padding: 16px 13px; border: 1px dashed #CDB9A6; border-radius: 8px; color: var(--rw-muted); font-size: 12.5px; line-height: 1.75; text-align: center; }
      .rw-evidence-picker .rw-empty-mini { margin-top: 9px; }
      .rw-wizard-steps { display: flex; gap: 6px; margin-bottom: 20px; padding: 5px; border-radius: 11px; background: var(--rw-panel); }
      .rw-wizard-step { display: inline-flex; flex: 1; align-items: center; justify-content: center; gap: 7px; min-height: 38px; padding: 6px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--rw-muted); font: inherit; font-size: 12.5px; line-height: 1.5; font-weight: 500; white-space: nowrap; cursor: pointer; }
      .rw-wizard-step > span { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: rgba(255, 253, 249, .86); color: #746355; font-family: var(--rw-serif); font-size: 11px; font-weight: 600; }
      .rw-wizard-step.is-done { color: var(--rw-success); }
      .rw-wizard-step.is-done > span { color: var(--rw-success); background: var(--rw-success-soft); }
      .rw-wizard-step.is-active { background: var(--rw-sheet); color: var(--rw-accent); font-weight: 600; box-shadow: 0 1px 3px rgba(73, 48, 29, .09); }
      .rw-wizard-step.is-active > span { background: var(--rw-accent); color: #FFFFFF; }
      .rw-wizard-actions { justify-content: space-between; }
      .rw-wizard-nav { display: flex; align-items: center; gap: 8px; margin-left: auto; }
      .rw-fact-editor-list { display: flex; flex-direction: column; gap: 11px; }
      .rw-fact-editor { padding: 13px 14px; border: 1px solid #E3D7CA; border-radius: 10px; background: var(--rw-sheet); }
      .rw-fact-editor.is-locked { background: var(--rw-panel); border-color: #E6DCCF; }
      .rw-fact-editor-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: 8px; }
      .rw-fact-number { color: #76685D; font-family: var(--rw-serif); font-size: 12.5px; line-height: 1.6; font-weight: 600; }
      .rw-fact-editor-head .rw-text-button { margin-left: auto; }
      .rw-textarea.rw-fact-textarea { min-height: 78px; }
      .rw-locked-fact { color: var(--rw-ink-soft); font-size: 13.2px; line-height: 1.82; overflow-wrap: anywhere; }
      .rw-add-fact { margin-top: 11px; }
      .rw-fact-tip { margin-top: 9px; }
      .rw-view-card { margin-bottom: 11px; padding: 15px 14px; border: 1px solid #E3D7CA; border-radius: 10px; background: var(--rw-sheet); }
      .rw-view-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 11px; color: var(--rw-ink-soft); font-size: 13px; line-height: 1.6; font-weight: 600; }
      .rw-view-card .rw-edit-grid { gap: 11px 13px; }
      .rw-view-facts { display: flex; flex-direction: column; gap: 3px; margin-top: 12px; padding-top: 11px; border-top: 1px solid var(--rw-line); }
      .rw-view-facts > .rw-edit-label { margin-bottom: 4px; }
      .rw-view-fact { display: flex; align-items: flex-start; gap: 8px; padding: 6px 7px; border: 1px solid transparent; border-radius: 7px; color: var(--rw-ink-soft); font-size: 13px; line-height: 1.75; cursor: pointer; }
      .rw-view-fact:hover { background: #F8F1E8; }
      .rw-view-fact.is-selected { background: #FAEFE7; }
      .rw-view-fact > span { min-width: 0; overflow-wrap: anywhere; }
      .rw-auto-view-note { display: flex; align-items: flex-start; gap: 10px; padding: 13px 14px; border: 1px solid #E5CDBB; border-radius: 10px; background: #FBF1E8; color: var(--rw-muted); font-size: 13px; line-height: 1.8; }
      .rw-auto-view-note > svg { flex: none; margin-top: 4px; color: var(--rw-accent); }
      .rw-auto-view-note strong { display: block; margin-bottom: 2px; color: var(--rw-ink-soft); font-weight: 600; }
      .rw-auto-view-note p { margin: 0; }
      .rw-original-quote { margin-bottom: 16px; padding: 12px 15px; border-left: 3px solid var(--rw-coral); border-radius: 0 8px 8px 0; background: var(--rw-panel); }
      .rw-original-quote strong { color: #746458; font-size: 12px; line-height: 1.6; font-weight: 600; }
      .rw-original-quote p { margin: 5px 0 0; color: var(--rw-ink-soft); font-size: 13.5px; line-height: 1.85; overflow-wrap: anywhere; }
      .rw-fact-body { flex: 1; min-width: 0; }

      /* ── 高级 JSON 与纸面提示：仍然暖、仍然清楚 ───────────────────── */
      .rw-modal-mask { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 28px; background: rgba(42, 30, 21, .44); animation: rw-veil-in .16s ease both; }
      .rw-modal { display: flex; flex-direction: column; gap: 14px; width: min(870px, 94vw); max-height: 92vh; padding: 24px; color: var(--rw-ink); background: #FAF8F3; border: 1px solid #E0D2C2; border-radius: 16px; box-shadow: 0 24px 70px rgba(54, 35, 19, .24); }
      .rw-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
      .rw-modal-head h3 { margin: 0; color: var(--rw-ink); font-family: var(--rw-serif); font-size: 25px; line-height: 1.45; font-weight: 600; }
      .rw-modal-head p { margin: 6px 0 0; color: var(--rw-muted); font-size: 13px; line-height: 1.75; }
      .rw-code-editor { flex: 1; width: 100%; min-height: 300px; padding: 15px 17px; resize: vertical; border: 1px solid var(--rw-control); border-radius: 10px; outline: none; background: #F5EFE5; color: #342C26; font-family: var(--rw-mono); font-size: 12.5px; line-height: 1.75; tab-size: 2; white-space: pre; scrollbar-color: #C7B19E transparent; scrollbar-width: thin; }
      .rw-code-editor:focus { border-color: var(--rw-accent); box-shadow: 0 0 0 3px rgba(161, 78, 52, .12); outline: none; }
      .rw-modal-actions { display: flex; justify-content: flex-end; gap: 10px; }
      .rw-modal .rw-button { height: 40px; padding: 0 16px; }
      .rw-modal .rw-primary { min-height: 40px; }
      .rw-page-notice { align-items: flex-start; }
      .rw-page-notice:not(.is-error) > svg { color: var(--rw-accent); }
      .rw-page-notice-text, .rw-toast-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .rw-notice-close { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; margin: -3px -5px -3px 0; padding: 0; border: 1px solid transparent; border-radius: 7px; background: transparent; color: inherit; font-family: var(--rw-sans); font-size: 21px; line-height: 1; cursor: pointer; opacity: .72; }
      .rw-notice-close:hover { opacity: 1; background: rgba(108, 106, 100, .1); }
      .rw-toast { position: fixed; right: 28px; bottom: max(24px, env(safe-area-inset-bottom)); z-index: 9000; max-width: min(470px, calc(100vw - 36px)); margin: 0; padding: 14px 12px 14px 17px; border: 1px solid #C8D8CF; border-left: 3px solid var(--rw-success); border-radius: 10px; background: #FFFCF7; color: #2C5145; box-shadow: 0 16px 42px rgba(58, 39, 23, .18); animation: rw-note-in .2s ease both; pointer-events: none; }
      .rw-toast.rw-alert-ok { background: #FFFCF7; color: #2C5145; border-color: #C8D8CF; border-left-color: var(--rw-success); }
      .rw-toast-close { pointer-events: auto; }
      @keyframes rw-veil-in { from { opacity: 0; } to { opacity: 1; } }
      @keyframes rw-drawer-in { from { opacity: .7; transform: translateX(26px); } to { opacity: 1; transform: translateX(0); } }
      @keyframes rw-note-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

      /* ── 较窄窗口：装订栏变成一页横向书签，正文和抽屉仍保持从容 ─────── */
      @container rw-stage (max-width: 980px) {
        .rw-shell { max-width: 920px; grid-template-columns: minmax(0, 1fr); gap: 18px; padding-top: calc(var(--dsh-frame-top-clearance, 0px) + 18px); }
        .rw-binder { position: static; min-height: 0; padding: 19px 20px 15px; border-radius: 15px; }
        .rw-brand { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 0 0 14px; }
        .rw-brand-mark { width: 30px; height: 30px; margin: 0; border-radius: 9px; }
        .rw-brand-eyebrow { display: none; }
        .rw-brand-title { font-size: 25px; }
        .rw-brand-subtitle { flex-basis: 100%; margin: 1px 0 0 42px; font-size: 12.5px; }
        .rw-tabs { flex-direction: row; flex-wrap: wrap; gap: 5px; margin: 0; }
        .rw-tab { width: auto; min-height: 38px; padding: 0 12px; }
        .rw-tab.is-active::before { display: none; }
        .rw-binder-bottom { gap: 8px; margin-top: 13px; padding-top: 11px; }
        .rw-binder-foot { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; }
        .rw-star-invite { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 10px 12px; }
        .rw-star-title { flex: none; font-size: 14px; white-space: nowrap; }
        .rw-star-text { flex: 1 1 190px; min-width: 0; font-size: 12px; }
        .rw-star-link { flex: none; width: auto; padding: 7px 11px; }
        .rw-star-dismiss { position: static; flex: none; margin: 0; }
        .rw-star-compact { padding: 0 2px; }
        .rw-local-badge { padding: 0 2px; }
        .rw-icon-button { align-self: auto; min-height: 30px; }
        .rw-workspace { padding-top: 0; }
        .rw-profile-grid { grid-template-columns: 1fr; }
        .rw-form-card { padding: 24px; }
        .rw-generate-grid { grid-template-columns: 1fr; }
        .rw-side { display: grid; grid-template-columns: 1fr 1fr; padding: 0 24px; }
        .rw-side > .rw-side-card { padding: 22px 0; }
        .rw-side > .rw-side-card + .rw-side-card { border-top: 0; border-left: 1px solid var(--rw-line); padding-left: 24px; margin-left: -24px; }
        .rw-side > .rw-session { margin: 0; padding: 24px 24px 22px 0; background: transparent; }
        .rw-side > .rw-session.is-warn { background: transparent; }
        .rw-side > .rw-jobs { grid-column: 1 / -1; margin-left: 0; padding-left: 0; padding-top: 22px; border-top: 1px solid var(--rw-line); border-left: 0; }
      }
      @container rw-stage (max-width: 720px) {
        .rw-shell { padding: calc(var(--dsh-frame-top-clearance, 0px) + 14px) 16px 44px; gap: 15px; }
        .rw-binder { padding: 17px 16px 13px; border-radius: 13px; }
        .rw-brand-subtitle { margin-left: 0; }
        .rw-tabs { flex-wrap: nowrap; margin: 0 -4px; padding: 0 4px 3px; overflow-x: auto; scrollbar-width: none; }
        .rw-tabs::-webkit-scrollbar { display: none; }
        .rw-tab { min-height: 38px; padding: 0 10px; font-size: 13.5px; }
        .rw-star-invite { gap: 8px 10px; padding: 11px 10px 10px; }
        .rw-star-title { flex: 1 1 auto; font-size: 14.5px; white-space: normal; }
        .rw-star-dismiss { order: 2; }
        .rw-star-text { order: 3; flex: 1 1 100%; }
        .rw-star-link { order: 4; flex: 1 1 100%; width: 100%; }
        .rw-intro { flex-direction: column; gap: 13px; margin-bottom: 19px; }
        .rw-intro h2 { font-size: 29px; }
        .rw-intro p { font-size: 13.5px; }
        .rw-intro-actions { justify-content: flex-start; padding-top: 0; }
        .rw-form-card { padding: 21px 18px; border-radius: 12px; }
        .rw-form-card > .rw-card-head .rw-card-kicker { font-size: 20px; }
        .rw-card-head { flex-wrap: wrap; align-items: flex-start; gap: 10px; }
        .rw-basic-grid { grid-template-columns: 1fr; gap: 21px; }
        .rw-basic-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 18px; }
        .rw-basic-cell:first-child, .rw-basic-cell:nth-child(3) { grid-column: 1 / -1; }
        .rw-basic-cell:first-child strong { font-size: 28px; }
        .rw-photo-cell { width: 148px; }
        .rw-entity-head { flex-direction: column; gap: 6px; }
        .rw-profile-grid > div { grid-template-columns: 1fr; gap: 16px; }
        .rw-profile-grid > div > .rw-form-card + .rw-form-card { margin-top: 0; }
        .rw-mt { margin-top: 16px; }
        .rw-mini-tabs { width: 100%; gap: 2px 19px; }
        .rw-toolbar-actions { width: 100%; }
        .rw-search-inline { flex: 1; width: auto; min-width: 0; }
        .rw-project-card { padding: 23px 19px 19px; }
        .rw-project-card::before { left: 19px; }
        .rw-project-head { flex-direction: column; gap: 7px; }
        .rw-project-title { font-size: 22px; }
        .rw-project-head > .rw-card-actions { margin-left: -5px; }
        .rw-card-actions.is-bottom { flex-wrap: wrap; }
        .rw-perspective-focus { line-height: 1.85; }
        .rw-fact { gap: 10px; }
        .rw-fact-body p { font-size: 14px; line-height: 1.9; }
        .rw-fact-meta { gap: 4px 8px; }
        .rw-fact-actions { flex-basis: 100%; margin-left: 0; }
        .rw-skill-group { padding: 18px 19px 5px; }
        .rw-skill-grid { grid-template-columns: 1fr; }
        .rw-ability-card { padding: 21px 19px 16px; }
        .rw-ability-card .rw-item-title { font-size: 20px; }
        .rw-compat { padding: 18px 17px; }
        .rw-compat-head { flex-direction: column; gap: 10px; }
        .rw-compat-rows { grid-template-columns: 1fr; }
        .rw-compat-input-row { flex-direction: column; }
        .rw-compat-input-row .rw-secondary { width: 100%; }
        .rw-generate .rw-form-card { padding: 23px 19px 21px; }
        .rw-form-head { flex-wrap: wrap; gap: 10px; }
        .rw-form-head h2 { font-size: 24px; }
        .rw-form-row { grid-template-columns: 1fr; gap: 0; }
        .rw-generate .rw-field textarea { height: 190px; min-height: 150px; }
        .rw-submit-row { flex-direction: column; align-items: stretch; gap: 13px; }
        .rw-generate .rw-primary { width: 100%; }
        .rw-side { display: flex; padding: 0 21px; }
        .rw-jobs-head .rw-text-button { min-height: 34px; }
      }
      @container rw-stage (max-width: 420px) {
        .rw-basic-fields { grid-template-columns: 1fr; }
        .rw-basic-cell:nth-child(3) { grid-column: auto; }
        .rw-mini-tabs { gap: 2px 15px; }
        .rw-mini-tab { font-size: 13.5px; }
        .rw-toolbar-actions { align-items: stretch; }
        .rw-search-inline { flex-basis: 100%; }
        .rw-list-head { flex-wrap: wrap; align-items: flex-start; }
      }
      /* 编辑抽屉、JSON 对话框与提示挂在容器外，按真实窗口宽度自适应。 */
      @media (max-width: 720px) {
        .rw-editor-panel { width: 100vw; border-left: 0; }
        .rw-editor-head { padding: calc(18px + var(--dsh-frame-top-clearance, 0px)) 19px 16px; gap: 12px; }
        .rw-editor-head h3 { font-size: 23px; }
        .rw-editor-body { padding: 19px 19px 24px; }
        .rw-editor-error { margin: 12px 19px 0; }
        .rw-editor-actions { bottom: -25px; margin: 24px -19px -25px; padding: 13px 19px 17px; }
        .rw-edit-grid { grid-template-columns: 1fr; }
        .rw-span-2 { grid-column: auto; }
        .rw-toggle { white-space: normal; }
        .rw-input-with-toggle { align-items: flex-start; flex-wrap: wrap; }
        .rw-input-with-toggle .rw-input { flex-basis: 100%; }
        .rw-wizard-steps { flex-direction: column; }
        .rw-wizard-step { gap: 4px; justify-content: flex-start; padding: 6px 4px; font-size: 12px; }
        .rw-wizard-nav { flex-wrap: wrap; justify-content: flex-end; }
        .rw-modal-mask { padding: 14px; }
        .rw-modal { width: 100%; max-height: 94vh; padding: 19px 17px; gap: 12px; border-radius: 13px; }
        .rw-modal-head h3 { font-size: 22px; }
        .rw-modal-actions { flex-wrap: wrap; }
        .rw-toast { right: 16px; bottom: max(16px, env(safe-area-inset-bottom)); max-width: calc(100vw - 32px); }
      }
      .rw-root-conflict { max-width: 920px; margin: 0 auto; }
      .rw-root-guard h2 { margin: 4px 0 14px; font: 600 28px/1.35 var(--rw-serif); color: var(--rw-ink); }
      .rw-root-guard .rw-alert { margin: 12px 0; }
      .rw-root-guard .rw-alert p { margin: 4px 0 0; }
      .rw-root-choice { margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--rw-line); }
      .rw-root-choice h3 { margin: 0 0 10px; font: 600 18px/1.45 var(--rw-serif); color: var(--rw-ink); }
      .rw-root-path { display: block; margin: 8px 0 12px; padding: 10px 12px; overflow-wrap: anywhere; border: 1px solid var(--rw-line); border-radius: 8px; background: var(--rw-panel); color: var(--rw-ink-soft); font: 13px/1.6 var(--rw-mono); }
      .rw-root-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 10px; }
      .rw-root-choice .rw-field { max-width: 680px; }
      @media (prefers-reduced-motion: reduce) {
        .rw-root *, .rw-root *::before, .rw-root *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
      }
    `

    return {
      inject: ['slots', 'layout', 'remote', 'remote.commands', 'sessions', 'uiSession'],
      __test: { createNoticeTimer, successNoticeMs, TOAST_SHORT_MS, TOAST_LONG_MS, REPO_URL, STAR_INVITE_KEY, readStarInviteState, writeStarInviteState },
      apply(ctx) {
        ctx.effect(() => {
          const source = ctx.uiSession && ctx.uiSession.adapter && ctx.uiSession.adapter.current
          if (!source) return undefined
          const remember = () => { try { const value = source.getSnapshot ? source.getSnapshot() : source.value; const key = value && value.value ? value.value.key : value && value.key; if (key) { lastSessionId = key; try { window.localStorage.setItem(STORE_KEY, key) } catch { /* storage may be unavailable */ } } } catch { /* disposed binding */ } }
          remember(); return source.subscribe ? source.subscribe(remember) : undefined
        }, 'resume-workbench: remember last DSH session')
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: '简历工作台' }, SidebarIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, props => h(Workbench, { ...props, ctx })))
      },
    }
  },
})
