# 大聪明办公站 · 浏览器本地办公工具

[English](README.en.md)

首页按**图、文、音、视、开发、其他**分类，每类 5 款，共 30 款开源工具。Office 的 Word、Excel 使用等大的并列入口，分别进入独立编辑页面。界面支持简体中文与 English，语言偏好保存在浏览器中；用户正文、JSON 数据、文件名、图层名和字幕内容保持原样。

工具接入与测试见 [30 款工具说明](docs/17-community-tools.md)，语言策略与校对见 [中英双语适配](docs/18-bilingual-interface.md)。

域名：**dasb.cn**　｜　目标部署：**腾讯云 EdgeOne Pages / GitHub 自动部署**　｜　设计版本：V2 · 2026-11-10

本仓库已接入真实编辑引擎：思维导图、Word、Excel、PDF、图像编辑，以及 Markdown、JSON、API。运行 `npm ci`、`npm run dev` 查看应用；`npm test` 运行单元测试，`npm run build` 生成静态产物。功能与限制见 [开发状态](docs/implementation-status.md)，复现见 [测试说明](docs/11-engine-testing.md)。完整客户端1:1仍在推进，design/保留界面设计基线。

2026-11-12：默认入口已换用完整 SimpleMindMap web、ONLYOFFICE 本地版、BentoPDF、Pikado、Vditor、vanilla-jsoneditor 和 Hoppscotch 访客版。固定版本、构建流程、AGPL/MIT 许可、缓存与测试证据见 [完整开源应用替换记录](docs/15-complete-upstream-editors.md)。建议 Node 24；首次构建会下载和构建多个上游工程，请预留网络、时间、内存和磁盘空间。只部署 `dist`，不使用 Edge CLI。

## 先看什么

本轮 Word 排版、PDF 对象编辑、图层功能与截图验证见 [进阶编辑回归](docs/13-advanced-editing.md)。

1. 打开 [UI 原型](design/index.html)，无需安装依赖。首页以彩色卡片进入八个独立工具页；工具页铺满窗口，可点击「全屏」进入浏览器全屏。右上角「i / 设计说明」介绍原型可操作范围。
2. 查看 [设计图画廊](design/gallery.html)、[13 张设计截图目录](design/screens/README.md) 与 [视觉规范](docs/02-design-system.md)。
3. 阅读 [产品规格](docs/01-product-spec.md) 与 [格式兼容矩阵](docs/04-compatibility.md)，理解“复刻体验”和格式保真的验收边界。
4. 将 [开发总提示词](prompts/00-start-here.md) 交给 GPT‑6.1 Sol；每个阶段使用 [分阶段提示词](prompts/01-phased-prompts.md)。

## 文件目录

| 文件 | 用途 |
| --- | --- |
| `docs/01-product-spec.md` | 八类工具、工作台、流程、快捷键、范围 |
| `docs/02-design-system.md` | 视觉、布局、组件、响应式与状态 |
| `docs/03-architecture.md` | 浏览器架构、引擎候选、接口契约、安全与性能 |
| `docs/04-compatibility.md` | 文件输入输出与高保真技术验证关卡 |
| `docs/05-local-persistence.md` | 自动保存、崩溃恢复、多标签冲突、备份 |
| `docs/06-roadmap-acceptance.md` | 开发阶段与逐项验收案例 |
| `docs/07-edgeone-deployment.md` | GitHub 自动部署与域名、更新、回滚 |
| `docs/08-research-sources.md` | 一手资料、已核实约束、选型待验证项 |
| `docs/10-open-source-parity.md` | 开源复用、完整功能对标与 SVG 图标要求 |
| `docs/09-design-review.md` | 设计原型验证记录与交付边界 |
| `prompts/00-start-here.md` | 完整开发启动提示词 |
| `prompts/01-phased-prompts.md` | 各阶段可单独复制的任务提示词 |
| `prompts/02-ui-and-review.md` | UI 实现与防止虚假完成的复核提示词 |
| `design/` | 鲜艳首页、八份独立工具页、全屏交互、设计令牌、逐屏 PNG |

## 预览

真实工具的本地预览：`npm run build` 后执行 `npm run preview:local`，访问 http://127.0.0.1:4173/ 。`npm run package:local` 可生成自带编辑器资源和预览服务器的 ZIP，解压后安装 Node.js 即可启动，无需安装 npm 依赖。详见 [本地预览说明](docs/16-local-preview-and-markdown.md)。

直接双击 `design/index.html` 即可查看。也可以在仓库运行 `python -m http.server 4173 --bind 127.0.0.1`，访问 `http://127.0.0.1:4173/design/`。这只是设计预览，不会上传文件，不会发送接口请求，也不会保存真实业务文档。

## 本次关键决策

- UI 采用 V2 鲜艳配色；首页是入口，每个工具独立页面、独立 URL，没有全站编辑侧栏，支持真正的浏览器全屏。
- 八类工具均免登录，文件导入、编辑、导出由浏览器执行；界面使用「打开文件」而非「上传」。
- API 调试是主动联网功能：请求仅发送到用户填写的目标地址；不增加绕过 CORS 的服务器代理。
- 本地保存使用 IndexedDB + OPFS 候选方案，配合修订日志、恢复点和可下载备份；不是只写 localStorage。
- XMind / Office / WPS / Photoshop 作为操作体验对标，品牌、图标与界面资产使用原创设计。原生格式兼容需要真实文件往返测试，不能由“能显示”推导出“能无损编辑”。
- 所有复杂格式先进行纯浏览器技术验证；无法完整保留的内容需提供兼容报告及保留原文件，不能静默丢失。
- 不使用 Edge CLI。将源码推送 GitHub 后，由已关联的 EdgeOne Pages 项目构建 `dist`；推送成功不等于已验证线上部署。
