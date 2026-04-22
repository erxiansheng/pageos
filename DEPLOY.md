# PageOS 腾讯云 EdgeOne Pages 部署指南

## 前置要求

- 腾讯云账号（已完成实名认证）
- Node.js 18+
- 项目已构建完成：`npm run build`

---

## 第一步：构建项目

```bash
cd pageos
npm run build
# 产物在 dist/ 目录
```

---

## 第二步：在 EdgeOne 控制台创建 Pages 项目

1. 登录 [腾讯云 EdgeOne 控制台](https://console.cloud.tencent.com/edgeone)
2. 左侧菜单 → **Pages** → **新建应用**
3. 选择部署方式：
   - **方式 A（推荐）**：连接 Git 仓库（GitHub/GitLab/Gitee），自动构建
   - **方式 B**：直接上传 `dist/` 目录（手动部署）

### 方式 A：Git 连接（推荐）

| 配置项 | 填写内容 |
|--------|----------|
| 构建命令 | `npm run build` |
| 输出目录 | `dist` |
| Node.js 版本 | `18` |

### 方式 B：手动上传

```bash
# 将 dist/ 目录打包上传
```

---

## 第三步：创建 KV 命名空间

1. EdgeOne 控制台 → **边缘函数** → **KV 存储** → **新建命名空间**
2. 命名空间名称填写：`PAGE_OS_KV`（或任意名称，记住即可）
3. 创建完成后，记录命名空间的 **ID**

---

## 第四步：绑定 KV 到 Pages 项目

1. 进入你刚创建的 Pages 项目设置
2. 找到 **"函数"** 或 **"边缘函数配置"** → **"KV 绑定"**
3. 添加绑定：

| 变量名（Binding） | 命名空间 |
|------------------|---------|
| `PAGE_OS_KV` | 选择第三步创建的命名空间 |

> ⚠️ **变量名必须是 `PAGE_OS_KV`**，与代码中 `env.PAGE_OS_KV` 对应，不能修改。

4. 保存并重新部署

---

## 第五步：设置首次登录密码

Pages 部署完成后，访问你的域名，**会自动进入首次运行设置密码流程**：

1. 开机动画结束
2. 自动检测到 KV 中没有密码 → 显示「请设置密码」界面
3. 输入密码（≥4位）→ 确认 → 完成

> 之后每次访问输入这个密码即可登录。

---

## 第六步（可选）：配置 AI 功能

登录系统后：
1. 桌面右键 → 打开**设置** → **AI 设置**
2. 填写 API Key 和模型信息：

| 提供商 | 需要填写 |
|--------|---------|
| OpenAI | API Key + 模型名（如 `gpt-4o-mini`） |
| Cloudflare AI | API Token + Account ID + 模型名 |
| Google Gemini | API Key + 模型名（如 `gemini-1.5-flash`） |
| 自定义 | Base URL + API Key + 模型名 |

---

## 目录结构说明

```
pageos/
├── dist/                 ← 前端构建产物（上传/部署这个）
├── functions/            ← 边缘函数（Pages Functions）
│   └── api/
│       ├── auth/         ← 登录/登出/验证/改密码
│       ├── fs/           ← 文件系统 CRUD
│       ├── settings/     ← 系统设置
│       └── ai/           ← AI 代理（SSE 流式）
├── src/                  ← 前端源码
└── wrangler.toml         ← 部署配置
```

EdgeOne Pages 会自动识别 `functions/` 目录并部署为边缘函数，无需额外配置。

---

## 常见问题

### Q: 页面显示 404
确认输出目录是 `dist`，且 `index.html` 在 `dist/` 根目录下。

### Q: 登录后报 API 错误
检查 KV 绑定的变量名是否正确为 `PAGE_OS_KV`，然后重新部署触发函数更新。

### Q: AI 功能不工作
Settings → AI 设置中检查 API Key 是否填写。API Key 保存在 KV 中，不会泄露到前端。

### Q: 忘记密码
在 EdgeOne 控制台 → KV 存储 → 找到命名空间 → 删除 key `auth:password_hash`，刷新页面即可重新设置密码。
