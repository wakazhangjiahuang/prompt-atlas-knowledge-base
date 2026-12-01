# 独立 GitHub 部署包检查

> **历史快照说明：** 本文记录 2026-11-29 发布前的离线部署包检查，不代表当前 GitHub 仓库或 Pages 的实时状态。仓库后来已创建，Pages 工作流已成功运行；当前状态以 README 和最新 Actions 记录为准。

日期：2026-11-29。目标账号：`wakazhangjiahuang`。建议仓库名：`prompt-atlas-knowledge-base`。

本次在原 V3 的独立源码包上修订部署部分，没有扩增知识条目或新增样例。

## 已修正

- 构建样例时保留已配置的 `meta.liveUrl`，不再硬写此前私人预览地址。
- 线上复制条目链接使用当前页面的地址，保留仓库子路径；离线使用预配置地址。
- Actions 从实际仓库与 Pages 配置更新链接，支持不同仓库名。
- MCP 文档统一使用实际的 `knowledge/knowledge-base.json` 路径，补上首次构建前提。
- 提供根目录 `DEPLOY.md`，说明解压上传、隐藏工作流目录、首次启用 Pages 和两种发布方式。

## 验证范围

本包完成构建、数据与素材验证、脚本语法检查、真实 MCP 数据遍历、ZIP 解压后独立重建以及链接配置检查。具体机器结果与文件哈希见 `research/package-verification.json`。

原 V3 的浏览器交互记录保留在 `docs/verification.md`。本次没有把相同页面的每项交互重新全量测试，也没有代用户执行 GitHub 云端工作流；仓库、Pages 发布结果和远程 MCP 接入仍需在实际目标环境确认。

`index.html` 是可直接打开的完整自包含页面；源码、知识数据和 3 张 PNG 均随包提供。GitHub Pages 只能发布静态网页，不能启动包内 MCP 后端。
