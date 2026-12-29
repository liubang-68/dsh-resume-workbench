# PDF.js（随插件分发的内置 PDF 校验器）

- 上游：`pdfjs-dist@6.5.438`，Mozilla PDF.js，Apache License 2.0（见同目录 `LICENSE`）。
- 文件：`legacy/build/pdf.min.mjs` 与 `legacy/build/pdf.worker.min.mjs`，从 npm 发布包原样复制，未修改。
- 用途：在 DSH 插件进程内离线读取 Edge 导出的候选 PDF，仅核对页数和可提取文字长度；不渲染页面、不访问网络、不加载远程脚本。
- 不携带 npm 的可选原生依赖 `@napi-rs/canvas`；文字提取不需要 canvas，Host 不会调用绘图接口。
- 升级时必须重新运行真实 Edge 中文 PDF 的页数/文字提取与异常清理回归，并更新本目录文件及本说明。
