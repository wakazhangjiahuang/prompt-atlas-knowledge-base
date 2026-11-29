# GitHub 仓库与在线网页

完整上传、发布和故障处理步骤统一放在根目录 [DEPLOY.md](../DEPLOY.md)，避免维护两套冲突的操作说明。

本包的预配置目标是 `wakazhangjiahuang/prompt-atlas-knowledge-base`，尚未代用户创建或发布。源码地址用于维护，Pages 地址用于打开网页，MCP 地址属于独立运行的后端服务，三者不能互相替代。

## 构建与路径

- `.github/workflows/pages.yml` 从 GitHub 的实际仓库信息和 Pages 配置读取目标地址。
- `scripts/configure_repository.py` 更新同一份知识数据中的链接；不登录、不联网、不创建仓库。
- `scripts/build.py` 生成 `dist-static/index.html`，同时更新根目录 `index.html` 与离线副本。
- 样式、脚本、知识数据及 3 张 PNG 内嵌在 HTML 中；条目使用 hash 链接，支持项目子路径刷新。
- 网页中复制条目链接优先使用当前 HTTP/HTTPS 地址；离线打开时使用预配置在线地址。预配置地址只有完成发布后才可访问。

## MCP

GitHub Pages 仅托管静态页面。本仓库同时提供 Python stdio 和 Worker HTTP MCP 源码，启动与权限要求见 [MCP.md](MCP.md)。公开页面不会自动获得私人服务的访问权限。

官方依据：[GitHub Pages 发布来源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。
