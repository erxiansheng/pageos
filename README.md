# PageOS

PageOS 是一个在浏览器中运行的本地桌面。打开即可使用文件管理、Office、代码编辑器和办公工具。文件保存在当前站点的 IndexedDB 中，系统偏好保存在浏览器中。在应用库或设置中登录后，可选择跨设备同步 PageOS 文件与系统偏好。

## 在本机运行

需要 Node.js 24、npm、Git 和 curl。首轮构建会从锁定的上游版本获取编辑器和语音模型。后续构建可复用已下载的资源。

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

访问终端显示的本机地址。执行 `npm run dev` 可一次完成构建和本机预览。`npm run dev:desktop` 提供桌面壳热更新。完整工具和离线行为请在生产构建预览中验证。

桌面原型地址为 `/design/pageos-desktop.html`，与正式桌面使用同一套组件和本机数据。Dock 的放大曲线来自 [ThanasOS](https://github.com/Thanas-R/Thanas-OS/tree/5a430db1abf4c4545c88c717b9eaebb1d789a0ae)，许可随站点发布。

## 应用与文件

- 开始菜单按图像、文档、音频、视频、开发、实用工具列出 `dasb-tools` 的 29 项工具。Office 在文档组提供文字和表格两个独立入口，使用站内打包的 ONLYOFFICE 编辑器。原有 `.wpsdoc`、`.wpsxls` 和旧版内部序列化文件可继续打开。
- 桌面默认采用 macOS 风格。通过「设置 → 外观 → 桌面风格」可切换到 Windows。两种桌面都可选择深色或浅色主题。macOS 风格的天气卡片仅在手动更新时联网，随后可离线查看本机缓存。照片卡片使用 PageOS 图片文件夹。
- 代码工作台使用 VS Code 同源的 Monaco 编辑核心，支持本机文件夹、多标签、补全和语法高亮。JavaScript、TypeScript、HTML、CSS 和 JSON 的语言服务随站点部署，JavaScript 和 Python 文件可在浏览器内直接运行。Python 使用站内打包的 Pyodide，可离线使用随附标准库以及 NumPy、pandas、SQLite 和 LZMA。
- 在 Office 中点击「保存到 PageOS 文档」可把当前文件放入 PageOS 的「文档」目录。其它工具可以使用各自的项目保存和导出功能，导出的文件可从文件管理器导入 PageOS。
- 应用图标与原始来源见 [应用图标及许可](public/app-icons/README.md)。Office、PDF 和其余第三方组件的许可及对应源码入口随构建发布在 `/source.html`。
- 星际猎手、街机游戏厅和 CS1.6 在桌面及应用库中保留在线入口。浏览器、接口调试、远程终端和第三方 AI 根据用户操作联网。
- AI 助手可使用现有第三方 API，也可点击「使用内置」按需下载 MiniCPM5-1B。浏览器缓存 66 个分片（每片最多 10 MiB，共约 656 MiB），下载完可在支持 WebAssembly JSPI 的浏览器离线推理。有兼容 GPU 时优先使用 WebGPU，否则以 CPU 运行。点击桌面右侧图标可展开助手。明确的打开应用指令会直接执行，生成的 Python 或 JavaScript 经确认后在代码工作台运行，输出回传到对话。

## 离线与同步

使用本机地址时，关闭互联网连接也能从本机服务打开完整工具。线上首次访问后，Service Worker 会缓存桌面和已加载的资源。可在工具窗口点击「缓存离线资源」预先下载相应的编辑器、模型或字体。语音识别和摘要模型随构建同源交付，体积较大。

文件、工具工作区和应用偏好绑定到站点地址及浏览器配置。请使用工具的项目导出或 PageOS 文件下载功能备份重要数据。登录后的同步范围是 PageOS 文件系统和系统偏好。各工具自己的工作区、备份与 AI 密钥仍保存在该浏览器，导入 PageOS 文件系统的文件可加入同步。文件超过云端单条记录限制时仍可保存在本机。同步检测到版本分歧时会保留本机编辑并提示。

现有同步密码继续适用。新部署可以按 [部署说明](DEPLOY.md) 设置云端同步。静态预览和未绑定后端的部署会正常提供本地桌面。

## 源码

`vendor/dasb-tools` 包含在 PageOS 中构建使用的工具源码，基线为 `dc68abefb9ece81eb2e6e57f6e8817209cbd76ae`。构建脚本保留其上游版本锁和依赖许可。本仓库不提交生成的编辑器产物或模型权重。
