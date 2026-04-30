# PageOS

PageOS 是一个运行在浏览器里的云桌面系统。它使用 React + TypeScript + Vite 构建前端，通过 Pages Functions 和 KV 存储提供登录、文件系统、设置同步、AI 代理等后端能力，适合部署成个人云桌面、在线办公演示站或轻量级 Web OS 项目。

> B 站作者主页：https://space.bilibili.com/305679133

## 功能特性

- 桌面、开始菜单、任务栏、窗口管理、系统托盘。
- 登录鉴权、首次运行设置密码、修改密码、会话管理。
- 云文件系统：桌面、文档、图片、音乐、视频、下载、回收站。
- 文件管理器：新建、上传、复制、剪切、粘贴、重命名、删除、拖拽移动。
- 我的电脑：KV 云盘容量统计、KV 键查看与管理。
- WPS 文字：富文本编辑、云端保存、导入文档、导出 docx、打印。
- WPS 表格：单元格编辑、公式、样式、复制粘贴、多选批量格式设置、xlsx 导入导出。
- VS Code 风格编辑器：文件树、代码编辑、文件交互。
- 云笔记、云音乐、图片查看器、记事本、计算器、终端、AI 助手、浏览器。
- 独立网页应用：街机游戏厅、CS1.6、星际猎手。

## 技术栈

- 前端：React 19、TypeScript、Vite 8、TailwindCSS 4。
- 状态管理：Zustand。
- 图标：lucide-react。
- 编辑器：Monaco Editor。
- Office 能力：xlsx、mammoth、html-docx-js。
- 后端：Pages Functions。
- 存储：KV，绑定变量名为 `PAGE_OS_KV`。

## 项目结构

```text
pageos/
├── functions/              # Pages Functions API
│   └── api/
│       ├── ai/             # AI 流式代理
│       ├── auth/           # 登录、登出、设置密码、验证
│       ├── fs/             # 云文件系统 CRUD / KV 管理
│       └── settings/       # 系统设置
├── public/                 # 静态资源
├── src/
│   ├── api/                # 前端 API 封装
│   ├── apps/               # 桌面应用
│   ├── components/         # 桌面、窗口、任务栏、开始菜单等组件
│   ├── hooks/              # 通用 hooks
│   ├── lib/                # 文件、同步、剪贴板等工具
│   ├── store/              # Zustand stores
│   └── types/              # 类型声明
├── DEPLOY.md               # EdgeOne Pages 部署补充说明
├── package.json
├── vite.config.ts
└── wrangler.toml
```

## 本地开发

### 环境要求

- Node.js 18 或更高版本。
- npm。

### 安装依赖

```bash
npm install
```

### 启动开发服务器

```bash
npm run dev
```

默认访问地址为 `http://localhost:5173/`。

### 生产构建

```bash
npm run build
```

构建产物会输出到 `dist/`。

### 预览构建产物

```bash
npm run preview
```

### 代码检查

```bash
npm run lint
```

## 部署到腾讯 EdgeOne Pages

PageOS 推荐部署到腾讯 EdgeOne Pages，并绑定 EdgeOne KV 作为云文件系统和登录数据存储。

### 1. 准备代码仓库

将项目推送到 GitHub、GitLab、Gitee 或其他 EdgeOne Pages 支持的 Git 仓库。

```bash
git clone <your-repo-url>
cd pageos
npm install
npm run build
```

确认本地构建成功后再部署。

### 2. 创建 EdgeOne Pages 应用

1. 登录腾讯云 EdgeOne 控制台。
2. 进入 Pages，创建新应用。
3. 选择连接 Git 仓库。
4. 使用以下构建配置：

| 配置项 | 值 |
| --- | --- |
| 构建命令 | `npm run build` |
| 输出目录 | `dist` |
| Node.js 版本 | `18` 或更高 |

EdgeOne Pages 会自动识别 `functions/` 目录，并把其中的接口部署为 Pages Functions。

### 3. 创建 KV 命名空间

1. 在 EdgeOne 控制台进入 KV 存储。
2. 新建一个 KV 命名空间。
3. 命名可以自定义，例如 `PAGE_OS_KV`。
4. 记录命名空间信息，稍后绑定到 Pages 应用。

### 4. 绑定 KV 到 Pages Functions

进入 Pages 应用设置，找到函数或环境变量相关配置，添加 KV 绑定：

| Binding 变量名 | KV 命名空间 |
| --- | --- |
| `PAGE_OS_KV` | 选择刚创建的 KV 命名空间 |

变量名必须是 `PAGE_OS_KV`，代码会通过这个绑定读取和写入系统数据。

保存配置后重新部署应用。

### 5. 首次访问并设置密码

部署完成后打开 Pages 域名：

1. 进入 PageOS 启动画面。
2. 系统检测到 KV 中没有密码时，会进入首次设置密码流程。
3. 设置密码后即可登录桌面。

密码哈希、会话、文件、设置都会保存在 KV 中。

### 6. 配置 AI 助手

登录后打开设置里的 AI 设置，根据你的模型服务填写参数：

| 提供商 | 需要配置 |
| --- | --- |
| OpenAI 兼容接口 | Base URL、API Key、模型名 |
| OpenAI 官方 | API Key、模型名 |
| Cloudflare AI | API Token、Account ID、模型名 |
| Google Gemini | API Key、模型名 |

AI 配置保存在 KV 中，不需要写入前端源码。

## 使用 wrangler 部署到 Cloudflare Pages

项目也保留了 `wrangler.toml`，如果你希望部署到 Cloudflare Pages，可以参考下面流程：

1. 创建 Cloudflare KV 命名空间。
2. 将命名空间 ID 填入 `wrangler.toml`：

```toml
[[kv_namespaces]]
binding = "PAGE_OS_KV"
id = "YOUR_KV_NAMESPACE_ID"
preview_id = "YOUR_KV_PREVIEW_NAMESPACE_ID"
```

3. 构建项目：

```bash
npm run build
```

4. 部署 `dist/`，并确保 Pages Functions 可以绑定 `PAGE_OS_KV`。

不同平台的 Pages Functions 配置界面可能略有差异，核心要求都是：输出目录为 `dist`，函数目录为 `functions`，KV Binding 名为 `PAGE_OS_KV`。

## 常见问题

### 登录页提示 KV 未绑定

检查 Pages 项目的 KV 绑定变量名是否为 `PAGE_OS_KV`。修改后需要重新部署。

### 忘记登录密码怎么办

进入 KV 控制台，删除 `auth:password_hash`，然后刷新站点重新设置密码。也可以删除 `auth:session:*` 清理旧会话。

### 文件或设置没有保存

确认 KV 命名空间已绑定，并且 Functions 接口没有返回 401、500 或绑定缺失错误。

### WPS 文字保存后再次打开为空

云端保存使用 PageOS 内部 `.wpsdoc` 格式保存正文；需要外部 Word 文件时请使用“导出 docx”。旧版本生成的 docx 如果重新解析为空，可以复制内容后重新保存为 `.wpsdoc`。

### AI 助手没有响应

检查设置里的 API Key、Base URL、模型名是否正确，并确认你的模型服务允许从 Pages Functions 访问。

## 开源说明

欢迎 fork、二次开发和提交 Pull Request。建议提交前运行：

```bash
npm run build
```

如果你计划公开部署，请不要把任何真实 API Key、KV ID、密码或私有配置提交到仓库。

## License

当前仓库未附带许可证文件。开源前建议根据你的发布意图添加合适的许可证，例如 MIT、Apache-2.0 或 GPL 系列。