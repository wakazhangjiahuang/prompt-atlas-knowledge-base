# 维护与扩展

## 先区分四个状态

`reviewStatus` 是名称和定义资料状态，`instructionReviewStatus` 是规则审校状态，`exampleStatus` 是样例完整性，`effectStatus` / `exampleTestStatus` 是模型效果实测状态。互不替代。

新增来源可以先进入完整索引；没有样例不进入图库。`draft` 规则可以检索、查看和手动编辑，不能经 MCP 直接构建。只在实际逐条核对后改成 `reviewed-specific`。不能为了让按钮通过而改状态。

## 真实维护例：水彩表现

本项目条目 ID 为 `kb-watercolor-427a4f`，名称 `/watercolor`，分类 `art`，家族 `artstyle`。来源记录保留原名、定位和规范 ID。

1. 在 `knowledge/knowledge-base.json` 定位这个 ID，核对用途、来源和边界。
2. 在 `knowledge/instruction-overrides.json` 修改对应执行规则；该文件保存已逐条校正的规则，不动来源作者定义。
3. 在 `knowledge/example-recipes.json` 找到 `codes` 包含 `/watercolor` 的配方。实际输入说明小兔、工作台、雏菊与水彩表现，`exampleMedia.images[0].assetId` 为 `watercolor-rabbit`。
4. 原图位于 `assets/examples/watercolor-rabbit.png`。更换时同步更新 `manifest.json` 的路径、PNG 宽高、字节数、SHA-256、制作方式与说明。不要换成与任务无关的通用图片。
5. 运行 `python3 scripts/build.py`。脚本精确绑定配方、按实际输入输出去掉重复图库卡片、检查所有引用，并生成网页和 Worker。
6. 打开实际页面，检查图片、尺寸、放大、背景切换、下载与详情；修改输入字段并核对复制内容。网页成功不代表图像提示词效果已经实测。

## 新增规范条目

沿用现有条目结构，赋予稳定且唯一的 ID。填写 `code`、`title`、`category`、`family`、`implementationType`、`meaning`、`instruction`、`acceptance`、`limitation`、`sourceIds`、`sourceLocations`、`sourceRecordIds`、`aliases`、审核状态与日期。

新公开来源还需加入 `sources` 与 `sourceRecords`，维护 `canonicalId` 与条目的 `sourceRecordIds` 双向关系。不要仅按字符串合并；例如 `/wireframe` 的三维线框与网页布局、`PATTERN` 的数据模式与布料图案不得混用。

已有快照的元数据统计保留其研究范围；扩大来源范围时应同步更新 `meta`、`coverage` 与每个来源的计数，并记录新核读日期。`validate_assets.py` 检查通用完整性；`validate_knowledge.py` 保留本次快照和已知语义区分的回归约束，增补新来源后要相应更新有证据支持的基准。

## 新增样例

使用 `codes` 加 `itemIds` 或 `familyMatch` 精确匹配。样例类型为 `text`、`table`、`comparison`、`checklist`、`code`、`image`。必须填写具体输入与输出，不能只填指令说明。

表格或比较格式：`exampleOutput: {columns: [...], rows: [[...]]}`；清单为 `{items: [...]}`；图片通过资产 ID 关联 manifest。`exampleProvenance=constructed` 表示编写或制作的用途示例。只有真实模型调用及记录完整时才使用相应运行结果状态。

不要把未知事实写进结果。若示例需要假设数据，在输入中直接写明“示例条件”或“假设记录”。共享同一具体样例的规范条目仍分别保留来源、实现方式与边界；图库只展示其中一个主项，不重复计数。

## 验证与发布

```bash
python3 scripts/build.py
python3 scripts/validate_knowledge.py --data knowledge/knowledge-base.json
python3 tests/test_protocol.py
python3 scripts/smoke_mcp.py --data knowledge/knowledge-base.json --html dist-static/index.html --report research/mcp-full-data-report.json
```

协议测试报告记录真实运行范围；最终数据变更会改变 SHA-256，重新烟测才能把报告对应到新快照。浏览器至少抽查每种预览、一次组合筛选、一次修改后复制、一次刷新恢复和窄屏。

Pages 发布 `dist-static`；支持 Worker 的托管发布 `dist/server/index.js`。MCP 与静态页面是不同运行环境。源码包不包含原项目 `.openai/hosting.json` 的身份信息；创建新托管项目时使用自己的配置。
