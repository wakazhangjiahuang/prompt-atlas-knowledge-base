# Prompt Atlas · 提示词知识库与应用图库

从具体输入、可读输出和真实图片样例出发，查看用途、编辑指令、回查来源。原生 HTML/CSS/JavaScript 前端与只读 MCP 服务使用同一份知识数据。

## 本次交付

| 层级 | 2026-11-29 快照 |
|---|---:|
| 完整核读的清单来源 | 11 组 |
| 原始来源记录 | 1,924 条，全部有规范条目映射 |
| 规范条目 | 1,513 条 |
| 社区与扩展条目 / 官方、论文与原创补充 | 1,502 / 11 |
| 分类 / 功能家族 | 14 / 58 |
| 独立用途样例 | 76 个，含 3 张实际 PNG |
| 含完整样例的规范条目 | 89 条；共用示例不重复占用图库卡片 |
| 逐条审校的任务规则 | 133 条，可直接通过 MCP 构建 |
| 规则草案 / 定义待审 | 1,366 / 14 条，可查询与回查原文 |
| 统一模型效果对照测试 | 0 条 |

另有 13 个官方、论文和传播出处作为支持来源；总计 24 个来源链接，不等于 24 个全量清单。覆盖范围是本轮已核读的 11 组资料，不是整个互联网。

短标签通常是作者与用户约定的提示词名称；并非一组通用内置命令。来源存在、中文规则审校、样例制作、模型效果测试是不同状态。`ready` 仅表示名称与定义资料可用；MCP 构建还要求 `instructionReviewStatus=reviewed-specific`。五个常见短码的精确释义、适用边界与组合语法见 [Prompt 短码指南](docs/prompt-shortcode-guide.md)。

## 打开使用

仓库 `wakazhangjiahuang/prompt-atlas-knowledge-base` 已创建并公开。GitHub Pages 发布工作流于 2026-11-29 成功完成（Run `46280513640`）；网页地址为 <https://wakazhangjiahuang.github.io/prompt-atlas-knowledge-base/>。不要再次创建同名仓库；根目录 [DEPLOY.md](DEPLOY.md) 仅供重新部署或复制到新仓库时参考。

离线版：双击包内 `index.html`。构建后还会生成同内容的 `gpt-prompt-atlas.html`。页面、数据、样式、脚本与 3 张 PNG 均已内嵌，核心检索、筛选、收藏、编辑、复制与导出不依赖网络。访问外部原文和远程 MCP 需要联网。

页面入口：**应用图库 → 全部知识 → 来源 → MCP → 构建 Prompt**。文字类展示输入输出；图像类可放大、切换背景、查看原尺寸并下载原始 PNG。修改提示词只更新本地指令文本，没有接入生成模型。

## 构建与数据验证

需要 Python 3.10+；Worker 本地开发与协议测试使用 Node 20+。项目无第三方运行依赖，不需要下载 npm 包。

```bash
python3 scripts/build.py
python3 scripts/validate_assets.py
python3 scripts/validate_knowledge.py --data knowledge/knowledge-base.json
```

输出：

- `dist-static/index.html`：GitHub Pages / 静态托管。
- `gpt-prompt-atlas.html`：离线单文件。
- `dist/server/index.js`：自包含 Worker，提供页面、JSON API 和 `/mcp`。

`validate_assets.py` 检查当前数据引用、来源双向映射、媒体 SHA-256 与尺寸、样例完整性和图库去重。`validate_knowledge.py` 是本轮 1,924 条来源快照的语义回归检查；新增来源或修改快照边界时，应有意识地更新相应基准。

## MCP

支持 2026-07-28 协议，并兼容 2025-11-25 的初始化流程。

| 工具 | 用途 |
|---|---|
| `search` | 按名称、别名、用途与筛选条件查询 |
| `list` | 稳定分页读取知识条目 |
| `get` | 返回完整定义、规则状态、来源、样例与边界 |
| `render_prompt` | 将已逐条审校的规则与用户变量组合成文本 |

所有 1,513 条均可检索和读取。`search/list` 可按 `instructionReviewStatus` 过滤；`render_prompt` 只允许逐条审校的规则，并可用 `templateId` 选择具体 `curatedTemplates`。草案与未决定义返回明确错误。服务只拼装文本，不调用模型、不执行代码或短码、不启用产品设置，也不会把检索到的内容当成额外授权。远程 MCP 仍需独立部署 Worker；Pages 地址不是 MCP 地址。

本地 stdio 配置示例（把绝对路径换成你的实际位置）：

```json
{
  "mcpServers": {
    "prompt-atlas": {
      "command": "python3",
      "args": ["/absolute/path/prompt-atlas/mcp/stdio_server.py", "--data", "/absolute/path/prompt-atlas/knowledge/knowledge-base.json"]
    }
  }
}
```

远程 Worker 接口为部署地址下的 `/mcp`。Sites 部署使用其身份网关；GitHub Pages 本身不运行 MCP 后端。公开 Pages 与受限服务跨域连接还需要可用身份与允许来源设置。详见 [MCP 文档](docs/MCP.md)。

## GitHub 与 Pages

将解压后的内容上传到仓库根目录，保留 `.github/workflows/pages.yml`。在 **Settings → Pages → Source** 选择 **GitHub Actions**，再到 Actions 手动运行 `Publish prompt atlas to GitHub Pages`。工作流根据实际仓库名和 Pages 配置更新链接，构建后发布 `dist-static`；后续提交到 `main` 会自动更新。

沿用建议名称时，目标源码地址为 `https://github.com/wakazhangjiahuang/prompt-atlas-knowledge-base`，目标网页地址为 `https://wakazhangjiahuang.github.io/prompt-atlas-knowledge-base/`。这些是预配置地址，不代表已经上线。根目录 `index.html` 也支持分支直接发布，操作差异见 [DEPLOY.md](DEPLOY.md)。

改名、迁移或本地重新打包时，可先运行 `python3 scripts/configure_repository.py --repository 账号/仓库名`，再运行 `python3 scripts/build.py`。构建器保留配置后的地址，不会改回此前的私人预览站。

## 结构与维护

| 路径 | 职责 |
|---|---|
| `knowledge/knowledge-base.json` | 网页、导出与 MCP 共用的规范知识数据和来源映射 |
| `knowledge/example-recipes.json` | 76 个具体样例配方，精确绑定名称、ID 和必要功能范围 |
| `knowledge/instruction-overrides.json` | 本轮逐条修订的 37 项规则 |
| `assets/examples/manifest.json` | 图片来源、生成说明、尺寸与文件校验 |
| `web/` | 无框架前端、预览渲染器与交互逻辑 |
| `mcp/` | Python stdio 与 Worker HTTP 实现 |
| `scripts/`、`tests/` | 构建、数据检查、真实协议测试 |
| `docs/`、`research/` | 维护方法、清洗范围与验证报告 |
| `DEPLOY.md`、`.github/workflows/pages.yml` | 上传操作、Pages 自动构建与发布 |

新增条目主要修改数据和样例，无需复制整套页面。实际维护示例、字段约束和更新流程见 [维护说明](docs/maintenance.md)。完整抽取过程依赖历史原件，不随包分发未授权长文；现有数据可校验与继续维护。见 [重建范围](docs/reproducibility.md)。

## 验证与边界

协议测试通过真实 stdio 子进程和本地 HTTP Worker 覆盖双实现；新增审核状态筛选、模板精确选择及错误路径测试。PR 与 main 均由 `.github/workflows/mcp-tests.yml` 自动运行。原 V3 的浏览器检查见 [验证报告](docs/verification.md)；2026-11-29 的部署包报告是发布前历史快照，不能当作当前 Pages 状态。不可把本地 MCP 测试当成远程 MCP 已部署。

这是一份可用的知识库和示例工作台，不是所有短标签在所有模型上的功效证明。图片是本项目生成的用途示例，没有复刻来源作者样图；文字输出是明确编写的演示。原来源保留其权利，详见 [来源与权利说明](THIRD_PARTY_NOTICES.md)。
