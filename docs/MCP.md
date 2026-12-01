# GPT Prompt Atlas：只读 MCP 接入

这套服务让支持 MCP 的客户端查找知识库条目、按审核状态筛选、读取来源与限制，并把已审核的定义或指定的 `curatedTemplates` 拼成可复制的提示词。四个工具均只读：`search`、`list`、`get`、`render_prompt`。它不调用语言模型，不把社区标签解释成隐藏开关，不执行用户输入中的代码或命令，也不访问条目中的外部链接。

## 三种使用方式

| 入口 | 能做什么 | 运行条件 |
| --- | --- | --- |
| HTML / GitHub Pages | 浏览、筛选、编辑变量、预览与复制文本 | 浏览器。Pages 托管静态文件；不会在 Pages 上启动 MCP 服务。 |
| 本地 stdio MCP | 让本机支持 MCP 的客户端读取同一份 JSON | Python 3.10 或更新版本，标准库即可，无需安装 Python 包。 |
| Sites / Worker HTTP MCP | 在线工具调用、同源 `/api/knowledge` 和页面 | Cloudflare Worker 运行环境；Sites 部署及访问权限由站点所有者管理。 |

HTML 的本地提示词预览与 `render_prompt` 都属于文本拼装。真正的模型回答需要在用户选择的模型产品中执行；本项目没有把拼装结果伪装成模型运行结果。

## 文件与数据合同

```text
mcp/stdio_server.py       Python stdio 服务
mcp/worker-runtime.mjs    Worker 查询核心与 HTTP 传输
scripts/build_mcp.py      把同一 JSON 和自包含 HTML 编入单一 Worker
scripts/smoke_mcp.py      对最终真实数据运行两种传输的完整分页烟测
tests/test_protocol.py   stdio / 真实本地 HTTP 协议测试
tests/http_bridge.mjs    仅供本地测试的 Node HTTP 桥接器
```

知识库文件的顶层结构：

```json
{
  "meta": {"version": "版本号", "updatedAt": "日期"},
  "categories": [],
  "families": [],
  "sources": [],
  "items": [],
  "sourceRecords": [],
  "coverage": {},
  "dedupe": {}
}
```

`items` 是工具的唯一条目数据源。每条必须有唯一、稳定的 `id`，使用字母、数字、点、下划线或连字符，长度不超过 128。查询保留原始 `sourceIds`、证据与审核字段，不把同名异义条目混为一条。

渲染默认优先使用 `prompt`，否则使用 `instruction`；调用方可用精确 `templateId` 选择条目 `curatedTemplates` 中的模板。摘要优先使用 `meaning`，否则使用 `summary`；实现类型优先使用 `implementationType`，否则使用 `kind`。`acceptance` 和 `limitation` / `limitations` 同时支持字符串或字符串数组。

渲染采用两个独立门槛，不能把“定义已核对”等同于“执行规则已逐条审校”：

1. `reviewStatus` 必须为 `ready`，且执行规则非空。定义未完备、缺少审核状态或未知值只供检索与读取，调用 `render_prompt` 返回 `ENTRY_NOT_READY`。
2. 若条目存在 `instructionReviewStatus`，其值必须为 `reviewed-specific`。`draft`、`unresolved`、空值和其他值均拒绝渲染，返回 `RULE_NOT_REVIEWED`，提示“规则仍是草案，可用get读取定义与出处；逐条校正后再构建”。只有完全没有该字段的旧数据保持原有兼容行为；响应中标为 `legacy-unspecified`，不会伪称已逐条审校。

完整新知识库应为每项提供 `instructionReviewStatus`；不能通过省略字段把新草案伪装成旧数据。`search`、`list`、`get` 仍可读取草案及其原始定义和出处，响应同时显示两种审核状态和实际的 `canRender`。规则为家族模板时，即使原作者定义已经核读，也不能据此设置为 `reviewed-specific`。

两种审核都不表示模型效果测试通过。示例的演示性质由数据中的 `exampleKind` 等字段说明，服务不会擅自把它改成实测结果。

`get` 返回条目原字段及展开后的来源。运行时不会去读取 `sourceRecords` 中的私人研究缓存；应传入经过清洗、适合站点当前访问范围的公开或共享数据文件。HTTP `/api/knowledge` 会返回传入的完整 JSON，因此不要把私人缓存或凭据混入该文件。

## 本地 stdio 启动

```bash
python3 /absolute/path/prompt-atlas-knowledge-base/mcp/stdio_server.py --data /absolute/path/prompt-atlas-knowledge-base/knowledge/knowledge-base.json
```

程序从 stdin 读取逐行 JSON-RPC，向 stdout 只输出协议响应；加载错误写 stderr。关闭 stdin 会退出。工具调用不能改变 `--data` 指定的文件路径，也不能读取其他本地文件。

支持采用下述配置结构的客户端，可以加入类似配置；具体配置文件位置由客户端决定：

```json
{
  "mcpServers": {
    "gpt-prompt-atlas": {
      "command": "python3",
      "args": [
        "/absolute/path/prompt-atlas-knowledge-base/mcp/stdio_server.py",
        "--data",
        "/absolute/path/prompt-atlas-knowledge-base/knowledge/knowledge-base.json"
      ]
    }
  }
}
```

这段是本地客户端示例，不是 ChatGPT 内安装 Sites 插件的流程。已部署的 Sites MCP 应使用该 Site 发布时生成的插件连接。

## 构建在线 Worker

以下命令从仓库根目录执行。首次使用先运行 `python3 scripts/build.py`，生成文中引用的 `dist-static/index.html` 和 Worker；只需标准库，不下载依赖。解压包已附的 `index.html` 也可用作 `--html` 输入。

```bash
python3 scripts/build_mcp.py \
  --data knowledge/knowledge-base.json \
  --html dist-static/index.html \
  --output dist/server/index.js
```

构建器只读取参数指定的资料，把数据、页面和原创运行时代码编入一个 ES module。没有第三方运行时依赖，不需要安装包、数据库、对象存储或模型 API key。

生成的 Worker 默认导出 `fetch` 处理器，提供：

| 路径 | 方法 | 返回 |
| --- | --- | --- |
| `/`、`/index.html` | GET / HEAD | 构建时嵌入的自包含 HTML |
| `/api/knowledge` | GET / HEAD | 同一份完整知识库 JSON |
| `/mcp` | POST | MCP JSON-RPC 响应 |
| `/mcp` | OPTIONS | 满足 Origin 白名单的预检响应 |

`/mcp` 的 GET 和 DELETE 返回 405；此服务不提供服务端推送流、会话保存或资源订阅。它选择 JSON 响应，属于 Streamable HTTP 允许的响应方式。

从静态 Sites 改为 Worker 时，由根项目集成：保留现有 `.openai/hosting.json` 的 `project_id`、访问范围和其他配置；去掉 `static`，在 `capabilities` 加入 `mcp`，保留部署产物 `dist/server/index.js`。本构建器不会自行修改站点配置、创建 Site 或发布。平台所需打包与部署步骤仍由 Sites 工作流处理。

## 权限与跨域

部署在 Sites 时，访问权限由 Sites 网关根据该 Site 的可见范围校验。这个实现不另建 OAuth 或会话系统。默认不要求身份头，是因为站点的既有访问边界也可能接受平台认可的服务访问；不要把“自行添加一个身份头”当成获得 Sites 权限的方法。

如果把 Worker 代码部署到其他平台，必须在该平台配置相应访问策略；本代码本身不提供独立的身份认证。`Origin` 校验防止未许可网页发起浏览器请求，它不等同于访问认证。

默认只允许同源浏览器请求及不带 Origin 的正常 MCP 客户端请求。需要让另一个站点发起浏览器检查时，可以在构建时显式加入单个来源：

```bash
python3 scripts/build_mcp.py \
  --data knowledge/knowledge-base.json \
  --html dist-static/index.html \
  --output dist/server/index.js \
  --allow-origin https://owner.github.io
```

这只增加 CORS 来源许可，不改变站点可见范围或解决第三方 Cookie / 登录限制。私有 Site 的在线 MCP 优先通过其已授权插件调用。GitHub Pages 上填写远程地址后，界面必须先做真实连接检查，不能据此假定服务可用。

## 协议版本

服务支持两个明确版本：

- `2026-07-28`：每次请求提供 `_meta` 中的协议版本和客户端能力；发现使用 `server/discover`。成功响应包含 `resultType: "complete"`，适用列表及资源读取返回 `ttlMs: 0`、`cacheScope: "private"`。
- `2025-11-25`：保留旧版 `initialize` → `notifications/initialized` 流程。stdio 在旧客户端完成初始化后接受普通调用；HTTP 采用不创建会话 ID 的方式处理请求，后续请求必须携带旧版协议头。

新版无需先发发现请求才能调用工具。下面是完整的在线发现请求：

```http
POST /mcp
Content-Type: application/json
Accept: application/json, text/event-stream
MCP-Protocol-Version: 2026-07-28
Mcp-Method: server/discover

{"jsonrpc":"2.0","id":"probe","method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"atlas-web","version":"3.0.0"},"io.modelcontextprotocol/clientCapabilities":{}}}}
```

调用工具时把 method 改为 `tools/call`，增加 `Mcp-Name` 工具名头，以及 `params.name`、`params.arguments`。读取资源时，`Mcp-Name` 必须与 `params.uri` 一致。头部与请求正文不匹配会返回 HTTP 400 和 `-32020`。

## 四个工具

| 工具 | 参数 | 返回核心字段 |
| --- | --- | --- |
| `search` | `query` 必填；可选 `category/family/sourceId/kind/reviewStatus/instructionReviewStatus/limit/cursor` | `items/total/nextCursor/datasetVersion` |
| `list` | 与 search 相同的筛选和分页参数，不含 query | 同上 |
| `get` | `id` 必填 | `entry/sources/limitations/canRender/reviewStatus/instructionReviewStatus/datasetVersion` |
| `render_prompt` | `id` 必填；可选 `task/material/variables/mode/templateId` | `prompt/templateId/templateTitle/unresolvedVariables/acceptance/limitations/sources/execution/modelInvoked` |

`limit` 默认为 20，最大 50。`instructionReviewStatus` 可直接筛选 `reviewed-specific`、`draft`、`unresolved` 或兼容旧数据状态。搜索是确定性的关键词匹配，多个空白分隔的词都需命中；代码精确匹配优先，不是语义向量搜索或网络搜索。游标与数据指纹、工具、筛选条件、页大小绑定；改条件或数据更新后，应从不带 cursor 的请求重新开始。

`render_prompt` 的 `variables` 是最多 32 项的字符串映射。可选 `templateId` 必须与 `curatedTemplates[].id` 精确匹配；不匹配时返回 `TEMPLATE_NOT_FOUND`，不会猜测或自动选择模板。未提供 `templateId` 时保持旧行为，使用条目默认 `prompt` 或 `instruction`。规则中的 `{{变量名}}` 只做一次字面替换；值中的代码、命令或嵌套 `{{...}}` 不会求值。`task` 同时可填充 `{{任务}}` / `{{task}}`，`material` 可填充 `{{材料}}` / `{{素材}}` / `{{material}}`，显式 variables 优先。未填变量保留在文本中，并列于 `unresolvedVariables`。`mode` 可取 `standard` 或 `brief`。模板选择只负责拼装文本，不会执行短码、调用模型或证明模型效果。社区短标签的定义与使用边界见 [Prompt 短码与控制头规范](prompt-shortcode-guide.md)。

每次工具调用成功或可修正的业务失败，都返回文本 content 和相同内容的 `structuredContent`。调用端必须读取 `isError`；HTTP 200 不能代替工具执行成功判断。

## 资源和分页

`resources/list` 每页最多 50 项，存在后续页时返回 `nextCursor`。`resources/templates/list` 提供 `atlas://entries/{id}` 模板。可读资源：

- `atlas://meta`：版本与当前记录数。
- `atlas://categories`、`atlas://families`：分类表。
- `atlas://sources`：来源元数据。
- `atlas://coverage`：来源覆盖与审核统计。
- `atlas://entries/{id}`：完整条目、来源和边界。

不接受 `file://` 或外部 URL 作为读取目标。空页不会返回伪造的后续游标；客户端以 `nextCursor` 缺失判断结束，不自行解析游标。

## 运行验证

```bash
python3 tests/test_protocol.py
```

测试仅依赖 Python 标准库及已安装的 Node 运行时。它实际启动 Python 子进程、构建 Worker，并通过 Node 本地 HTTP 桥接器发送真实请求，逐项比对两个实现。桥接器只用于本地验证，不是生产部署依赖。

当前测试覆盖旧版初始化、新版发现、四个工具、资源读取、跨页完整性、无效游标、输入类型与范围错误、定义未完善拒绝、定义 ready 但规则仍为 draft/unresolved 时的拒绝与可读性、旧数据兼容、只替换不执行、HTTP 头部校验、Origin、通知无响应体、错误 JSON、请求体上限，以及页面和 JSON 路由。

通过本地测试说明代码与这些协议交互实际运行正常，不等于完成生产发布、Sites 网关端到端测试或官方兼容认证。部署后仍应从真实插件调用一次 `search` 和 `get`，并记录返回版本。

最终知识库完成后，先运行 `python3 scripts/build.py`，再用真实数据运行一次整合验证：

```bash
python3 scripts/smoke_mcp.py \
  --data knowledge/knowledge-base.json \
  --html dist-static/index.html \
  --report research/mcp-data-smoke-report.json
```

此脚本在两个实际传输中遍历全部条目与资源页，检查 ID 无遗漏、无重复；读取来源，检索真实名称，对一个满足双重门槛的样例构建文本，并分别拒绝一个定义待审样例和一个规则草案（如果存在）。报告分别记录定义 ready 数量与实际可构建数量，以及数据文件 SHA-256，因此后续更新数据后可以明确识别旧验证的覆盖范围。它仍然不替代生产插件验证或模型效果测试。

## 官方依据

核验日期：2026-11-29。以下均为协议或托管服务的官方文档：

1. [MCP 版本与兼容](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)：新版每请求元数据、旧版初始化兼容。
2. [MCP 基础协议](https://modelcontextprotocol.io/specification/2026-07-28/basic/index)：`_meta`、`resultType` 和协议错误。
3. [MCP server/discover](https://modelcontextprotocol.io/specification/2026-07-28/server/discover)：版本、能力和身份发现。
4. [MCP Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)：POST、Accept、Origin、方法及名称头部校验。
5. [MCP stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio)：逐行 JSON-RPC、stdout/stderr 分离。
6. [MCP tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)：工具定义、结构化结果与 `isError`。
7. [MCP resources](https://modelcontextprotocol.io/specification/2026-07-28/server/resources)：资源列表、模板与读取。
8. [MCP pagination](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/pagination)：不透明游标与结束判断。
9. [MCP 旧版生命周期](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)：兼容层握手规则。
10. [GitHub Pages 是什么](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)：Pages 的静态托管范围。

Sites 集成另遵循当前工作区提供的 `sites` 技能之 `references/site-mcp-server.md` 与 `references/identity-and-secrets.md`；这些是部署工作流材料，不伪装成公开 MCP 标准。
