/**
 * 生成规则唯一来源。规则随插件版本发布，不写进用户工作区，不从 AGENTS.md 读取。
 * 提示词负责把规则交给 DSH；Host 的选材校验、导出校验是独立兜底。
 */
export const RULESET_VERSION = '4.1.0'

export const LIBRARY_TOOL_DESCRIPTION = '读取和维护简历工作台的唯一事实来源：个人信息.json 管身份、教育、证书荣誉；职业素材库.json 管技能、能力、项目、经历。search/get 用于读取；upsert 用完整对象新增或修改一个技能/能力/项目/经历（保留 id 才是修改）；resolve_conflict 必须由用户明确选择；update_personal 保存完整个人信息。技能 level 只能是了解、熟悉、熟练、精通或未评级；它只是本人自评，不能替用户上调或猜测。生成简历时只以只读投影 resumeLevel 作为可对外等级，resumeLevel 为 null 时只列技能名。批量合并/改写前先向用户展示方案并得到同意。add 的事实来源会记 manual，绝不可把推测或 JD 要求写成用户经历。'

export const JOB_TOOL_DESCRIPTION = '读取并处理简历工作台生成任务。先 action="get"；开始处理用 update status="running"。只从已确认的个人信息与职业素材生成。把最终 HTML 写到任务目录并写好 selection.json 后，用 update status="done"、htmlPath 交给 Host；Host 核对选材与 HTML，再尝试导出并检查单页 PDF。若 Host 成功返回 job.status="draft_ready"，表示稿件已保存待导出，只是本机缺少环境，不是你失败：不要改为 failed、不要反复提交或自行安装软件，如实告知用户草稿待导出。只有 Host 抛出选材、页数或文字错误时才修改内容并按指示重试。只有 job.status="done" 才表示最终 PDF 已核验交付。模型调用失败才用 status="failed"、note。不要自己调用 Edge、浏览器或 Python 打印，也不要伪造 done。'

const lines = (...items) => items.join('\n')

/**
 * 每次点击生成的完整任务说明。这里不依赖任何工作区说明文件，也不读取旧成品当基线。
 */
export function buildAgentPrompt(task, paths) {
  return lines(
    `【简历工作台任务 ${task.id}】`, '这是用户点击“交给 DSH 生成”后发出的真实生成任务，不是测试或设想。',
    `规则版本：${RULESET_VERSION}。请先调用 resume_job，action="get"、id="${task.id}" 读取完整任务；开始处理时用 action="update"、status="running" 标记。`, '',
    '生成规则（唯一来源是个人事实库，没有原始简历基线）：',
    `1. 可用生成来源只有 ${paths.profilePath}（个人信息）与 ${paths.materialPath}（职业素材）。用 resume_library action="get" 或 "search" 读取。不要读取或改写归档、旧成品或任何历史 PDF 作为输入；它们只是来源凭证。`,
    '2. 个人信息只取 status=confirmed 且 show!==false 的字段；目标岗位与公司来自任务，工作地点只在本次 JD 明确或用户输入时使用，不能沿用旧简历的意向城市。证书荣誉只取 confirmed；未解决冲突不得带入，例如奖学金年数未确认时只可写奖项名称，不得写连续几年。若 basics.photo 有文件路径且 basics.showPhoto===true，可按任务返回的照片数据嵌入右上角；showPhoto!==true 或没有照片时不得放入照片。',
    '3. 先用 resume_library 检索并做 JD 语义匹配。只采用 status=confirmed、未停用且没有未决冲突的技能、能力、项目/经历事实。项目先选一个最适合该 JD 的角色视角，再从该视角 factIds 引用事实；同一项目不要叠加互相冲突的角色称谓。允许按相关性取舍，不必把整个素材库塞入简历；但成稿每条职责、数字、工具、角色必须由所引用事实直接支持。技能的可对外熟练度只认 resume_library 返回的只读字段 resumeLevel：对与本次 JD 相关且被选中的技能，resumeLevel 为“了解／熟悉／熟练／精通”之一时，才可原样标成该等级，例如 Java（熟悉）；resumeLevel 为 null（包括未评级、旧标签待校准、熟练/精通缺支撑证据或有未决冲突）时，只能列技能名称，不能写任何等级或替代评价。level 只是本人自评，不能在 resumeLevel 为 null 时拿来补写；evidenceGap、needsCalibration、待补证据等内部状态不得出现在简历正文。能力的 evidenceIds 必须指向存在且已确认的事实，不能因为摘要合适就升级为事实。',
    '4. 禁止把 JD 里出现但素材没有的框架、语言、工具、职责、指标写进简历；缺少证据的要求只记入缺口。不得编造或上调数字、熟练度、时间、角色。不得把等级换成“精通／擅长／掌握／会一点／熟练操作”等近义或更强说法，也不得因学校项目、工作年限、JD 难度或项目看起来深入而升级；项目事实可以如实写“使用过什么、做了什么”，但不得给未获准显示的技能补一个等级。摘要/自我评价只能归纳已选事实，不能添加新能力。',
    `5. 先写选材清单 ${paths.selectionPath}：JSON 对象 {"requirements":[{"requirement":"JD 要求","factIds":["采用的事实 ID"],"gap":"缺少证据时说明，否则为空"}],"projects":[{"id":"项目 ID","perspectiveId":"采用的视角 ID"}],"skills":["采用的技能 ID"]}。所有引用 ID 必须真实存在于素材库且可用；不得引用待确认、已停用或未决冲突的条目。`,
    `6. 从全新的自包含 HTML（Microsoft YaHei、样式内联、不引外部资源）排版成整洁的单页 A4，写到 ${paths.htmlPath}。公司名只用于文件名或任务需要的位置，不要硬塞进正文。不要自己调用 Edge、浏览器或 Python 打印 PDF，Host 会导出并核对。`,
    `7. HTML 和 selection.json 都写好后，调用 resume_job action="update"、status="done"、id="${task.id}"、htmlPath="${paths.htmlPath}"，把内容和 PDF 交付交给 Host。若返回 job.status="draft_ready"，说明草稿已保存但本机暂缺 Edge 或 PDF 校验器：这不是内容失败，不要改为 failed、不要重复生成、不要尝试安装软件，告诉用户草稿待导出及界面给出的补环境方法即可。若 Host 返回选材无效、页数超限或文字不足，按错误修正后重试；确实无法完成才 status="failed" 写明 note。只有 Host 返回 job.status="done" 才可以说最终 PDF 已交付到 ${paths.outputPath}。`,
    '8. 都成功后如实简短说明选了哪些项目/视角与能力证据，以及 JD 中资料库暂无证据的缺口；草稿待导出时同样说明已保存什么、还没有最终 PDF。不要声称做了未验证的测试，也不要把草稿说成已交付。', '',
    `本次目标岗位：${task.role}`, `本次公司：${task.company}`, `本次 JD（任务 ID ${task.id}）：`, task.jd,
  )
}
