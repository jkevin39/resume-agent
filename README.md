# Resume Agent

一个本地优先、受事实约束的 JD 简历编排工具。默认生成中文 A4；当 JD 以英文为主或用户明确选择双语时，同时生成国际英文 A4。

## 当前能力

- 在浏览器中保存个人资料、结构化履历事实和投递记录，不依赖 SQLite。
- 本地读取 PDF、TXT、Markdown、JSON；PDF 文本解析不会经过服务器。
- 按 JD 识别关键词、关联已确认事实、显示覆盖与缺口。
- 可选调用 OpenAI-compatible 云模型提取材料或编排简历。
- AI 提取的经历一律标为“待确认”；未确认内容不会进入匹配、预览或导出。
- AI 改写必须引用已有 fact ID；新数字和未确认技能会在服务端被过滤，草稿还需用户确认后才能用于导出。
- 一页选择层按 JD 相关性、证据密度、类别上限和行数预算从完整履历库中挑选子集；未入选事实仍保留在库中。
- 浏览器直接打印一页 A4 PDF，并可下载中文/英文 `.tex`。
- 使用本地 JSON 维护投递状态，可导出 CSV 和完整 JSON 备份。

## 为什么线上用户不需要安装 LaTeX

公开部署的默认 PDF 路径是浏览器 A4 打印，因此 Cloudflare 和访问者电脑都不需要 TeX。LaTeX 是可下载的高级输出格式，不是运行依赖：

1. 点击“打印 / 存为 PDF”可立即获得 A4 PDF。
2. 点击“导出 LaTeX”可下载 `.tex`，再交给本机 TeX、Overleaf 或其他编译环境。
3. 浏览器内 WebAssembly LaTeX 属于后续可选增强，会延迟加载，不阻塞主应用。

中文模板使用 `ctexart`，建议 XeLaTeX 或 Tectonic；英文模板使用标准 `article`。

## 真实性边界

真实性不是权重，而是硬门槛。只有 `verification: "confirmed"` 的事实能参与生成。JD 要求没有证据时，系统应：

- 标记为缺口；
- 询问候选人是否有遗漏证据；
- 给出学习或补项目建议；
- 不把建议写成已经发生的履历。

所谓排序“权重”只解决 A4 一页放不下时谁先出现，不代表录取概率或页面占比。当前本地快速排序将 JD 关键词命中作为主信号，量化证据作为次信号，并给实习/项目轻微优先级；AI 版本仍受同一事实门槛约束。

## 本地运行

需要 Node.js 20+ 与 pnpm。

```bash
pnpm install
pnpm dev
```

包含 Cloudflare Worker API 的本地环境：

```bash
cp .dev.vars.example .dev.vars
pnpm dev:cloudflare
```

应用默认采用 BYOK：模型名称在设置页填写，API Key 只保存在当前标签页的 `sessionStorage`。点击“AI 深度编排”会发送 JD 与已确认事实；点击某份材料的“AI 提取”会发送该份材料的文本。

## Cloudflare 部署

项目使用一个 Worker 同时托管静态资源与 `/api/*`：

```bash
pnpm build
pnpm deploy
```

默认模型接口是 `https://api.openai.com/v1/chat/completions`。如需其他 OpenAI-compatible 服务，在 Cloudflare 环境变量中设置 `MODEL_BASE_URL`。公开站点建议保持 `ALLOW_SHARED_MODEL_KEY=false`，让每位用户使用自己的临时 API Key；若启用站点共用 Key，应另外增加认证、限流和预算控制。

## 数据与隐私

- 浏览器工作区：`localStorage`
- 临时 API Key：`sessionStorage`
- 本地原始材料：`sources/`（已被 Git 忽略）
- 可迁移备份：设置页导出的 JSON
- 投递表：同一 JSON 工作区，可单独导出 CSV

仓库只包含虚构演示数据，不应提交真实候选人资料、API Key、`.dev.vars` 或 `sources/` 内容。

## 验证

```bash
pnpm test
pnpm build
pnpm sample:latex
```

`examples/` 中保留可提交到 LaTeX 环境的演示源文件。生成的 PDF 与临时构建产物不会提交。

## 下一步

- 从招聘网站链接提取 JD，并针对不同站点处理反爬与登录边界。
- 增加结构化事实的完整编辑、批量确认与版本历史。
- 增加基于实际渲染结果的一页溢出反馈和更精细的内容压缩策略。
- 可选接入延迟加载的浏览器 LaTeX WebAssembly 编译器。
