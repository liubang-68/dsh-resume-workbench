# 发布说明

本说明面向维护者，不随 npm 包分发给用户。正式包名是 `@liubang-68/dsh-resume-workbench`；无作用域的 `dsh-resume-workbench` 是另一位作者的插件，禁止发布到该名称。

## 发布边界

- npm 是主要安装来源，GitHub Releases 保存源码版本、更新说明和同一版本的直装镜像。历史 `v0.6.1–v0.9.0` 标签与附件保持不变。
- 只能从公开源码仓库的干净检出发布。个人简历、投递记录、照片、模型日志和本机 profile 不属于包内容，也不能进入构建日志。
- 只改包身份，不改产品、插件行或数据身份。`@liubang-68/dsh-resume-workbench` 出现在 `package.json`、`cordis.patch.yml` 和 `client.js`；`resume-workbench`、`dsh-resume-workbench-root`、`dsh-resume-workbench-location`、`dsh-resume-workbench-compat`、桌面资料布局及存储键不是包名，禁止批量替换。
- 不增加安装脚本、运行时依赖或构建步骤。`files` 是白名单；`npm run verify:package` 会列出实际打包内容并与人工审核的清单比较。新增运行资源时同时更新白名单与校验脚本，再单独评审隐私影响。

## 版本与标签

版本遵循语义化版本。仅分发、文档和打包变化使用 patch；兼容的功能使用 minor；明确破坏插件行为或兼容范围时才使用 major。预发布使用明确的 semver 后缀和 `next` 等非默认标签，不让 `latest` 指向预发布。

发布提交之后创建带注释标签 `v<package.json 的 version>`。标签、npm 版本和包内版本必须一致。已经发布的版本和标签不覆盖、不移动。

## 已发布版本的自动发布

仓库的 `.github/workflows/publish-npm.yml` 由版本标签触发，在 GitHub 托管的 Windows runner 上先测试和核对实际打包内容，再通过 npm Trusted Publishing（GitHub OIDC）发布并生成 provenance。工作流不读取长期 `NPM_TOKEN`，权限只有读取仓库内容和签发 OIDC 身份。npm 上的可信发布关系必须绑定：

- 仓库：`liubang-68/dsh-resume-workbench`
- 工作流文件：`publish-npm.yml`
- 能力：允许发布

若 registry 已有该版本，脚本会跳过发布，不覆盖已有产物；标签与版本不一致则直接失败。

后续版本流程：

1. 同步并检查 `main` 干净，运行 `node --version` 应为 Node 22，按变更范围更新版本和必要的说明。
2. 运行 `npm test`、`npm run verify:package`；需要时完成真实 Windows DSH 的隔离加载验收。
3. 审阅 `git diff` 和待发布文件，提交版本改动，通过正常流程推送到 `main`。
4. 推送与版本匹配的标签，例如 `v0.9.2`，观察 Publish to npm 工作流成功。
5. 用 `npm view @liubang-68/dsh-resume-workbench@<version> version dist.integrity dist.attestations` 核对公开结果；在 registry 下载实际附件复验。
6. 创建 GitHub Release，写入用户可见的变更说明，并附同一版本已构建的 `.tgz` 作为直装镜像。官方目录会从 registry 自动发现 npm 映射，不要每版向目录手写字段或另建卡片。

GitHub Actions 自带的 npm 旧版本可能不支持可信发布。工作流安装 npm 11 系列；npm 官方要求 npm CLI 至少 11.5.1、Node 至少 22.14，并且只支持 GitHub 托管的 runner 与公开仓库。若官方要求变化，以发布前核验的版本为准并固定到已测试的精确版本。

## 首次建包与可信发布绑定

Trusted Publishing 只能绑定已经存在的 npm 包。因此新包名的首个版本需要在配置好 2FA 的本机交互式发布一次，不能把这次操作自动化成长效 token。`0.9.1` 是此公开包名的首次发布：它用于建立 registry 记录，首发本身没有 CI provenance。后续版本才由可信发布工作流产生 provenance。

绑定由已登录且有包管理权限的维护者执行。使用支持 `npm trust` 的新版 npm，从本机发起并完成 2FA；它只创建 npm 托管的关系，不在仓库中产生密钥。核验 npm 包的 Settings → Trusted publishing 已列出上述仓库和工作流后才算完成。若绑定失败，不要退回长期令牌，先核对包名、仓库大小写、工作流文件名和权限。不得在终端记录、工单、聊天或提交中透露一次性验证码或认证 token。

## 官方市场映射

按上游 2026-12-31 的投稿说明，npm 映射不需要作者通知，也不得在条目 YAML 中手写 `npm:` 字段。目录维护者会从 registry 自动探测，并同时校验：默认分支的 `package.json` 名称指向已发布包，且**已发布版本**的 `repository` 字段指回目录收录的仓库。

因此公开版本的 `package.json` 必须合并到默认分支 `main`，且新版本的 registry 元数据中 `repository.url` 仍指向 `https://github.com/liubang-68/dsh-resume-workbench.git`。发布后先核验 registry 版本和 tarball 已可取，再让默认分支指向该版本。目录的夜间全量探测或定向刷新取得映射后，公开目录中的 `npm` 应为正式包名、`version` 应为 npm 最新稳定版、下载字段来自 npm；再在 DSH 市场刷新查看版本。是否何时完成依赖上游采集，不由本项目直接触发或控制。

不要在目录中新增重复条目，不要手改生成的 `plugins.json`，也不要在映射生效前声称市场卡片已显示新版本。npm 下载量不是活跃用户数，也不会把历史 GitHub 附件下载计入 npm。

## 回退与事故处理

- 原生安装验收失败：不把正式 profile 切到新版本，也不让市场条目继续推荐该版本；npm 包可弃用并发布修复 patch。
- 发布内容错误或含敏感信息：立即停止后续发布步骤，按 npm 安全流程弃用或申请撤销并轮换可能暴露的凭证；不要假设撤销能收回缓存或已安装副本。不得用相同版本重发。
- 上传成功但后续步骤超时：先查询 registry 确认版本是否已存在，再只补做未完成步骤，不重复发布。
- 个人 profile 切换后异常：恢复原来的 profile 配置与 v0.9.0 本地链接并重启；桌面资料不随之回滚，因为发布和安装本来就不会改写资料。
