# 上传 GitHub 并发布网页

当前仓库 **wakazhangjiahuang/prompt-atlas-knowledge-base 已创建**，GitHub Pages 工作流已于 2026-11-29 成功发布（Run `46280513640`）。源码、知识数据、3 张 PNG、MCP 实现和 Pages 工作流均已在仓库中。

**本文件现作为重新部署、从完整包恢复或复制到另一个仓库的操作说明。** 如果你继续使用现有仓库，不要再次创建同名仓库；从第 2 步检查或更新文件开始即可。GitHub Pages 只负责静态网页，远程 MCP 仍需独立部署 Worker。

## 推荐：上传完整目录，用 GitHub Actions 自动构建

### 1. 创建仓库（仅在复制到新仓库时）

如果只是更新现有仓库，跳过本节。只有准备复制到另一个仓库时，才打开 <https://github.com/new> 并确认 Owner。

- Repository name：`prompt-atlas-knowledge-base`
- Visibility：建议 `Public`，便于直接使用 GitHub Pages。
- 可以勾选添加 README，让仓库先产生 `main` 分支；后续上传用包内 README 替换。
- 点击 **Create repository**。

这是独立新仓库，不需要修改参考项目 video-shotcraft。

### 2. 解压并上传

解压 ZIP，进入能看到 `index.html`、`README.md`、`knowledge`、`web` 的这一层。仓库页面选择 **Add file → Upload files**，将这一层中的文件与文件夹上传并提交到 `main`。

**上传的是解压后的内容，不是 ZIP 文件本身；`index.html` 必须直接位于仓库根目录。** 不要额外套一层 `prompt-atlas-knowledge-base/` 文件夹。

请确认这些目录都保留：`assets`、`docs`、`knowledge`、`mcp`、`research`、`scripts`、`tests`、`web`、`.github`。

`.github` 是隐藏目录，网页上传时容易漏选。macOS 可用 `Command + Shift + .` 显示隐藏文件；Windows 可开启资源管理器的“显示隐藏的项目”。上传后在 GitHub 检查 `.github/workflows/pages.yml` 确实存在。`.nojekyll` 和 `.gitignore` 也已随包提供。

若 `.github` 未上传成功，可在仓库 **Add file → Create new file** 中输入 `.github/workflows/pages.yml`，将本地同名文件的完整内容粘贴进去，再提交。不要在根目录创建一个叫 `pages.yml` 的替代文件。

### 3. 开启 Pages

进入 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。包内已带工作流，无需再套用其他网页模板。

### 4. 运行发布

进入 **Actions → Publish prompt atlas to GitHub Pages → Run workflow**，选择 `main`，再次点击 **Run workflow**。

首次上传发生在启用 Pages 之前时，自动运行可能失败；先完成第 3 步，再手动运行即可。不要通过修改知识数据或删除检查来处理这个配置问题。

工作流会读取当前仓库与实际 Pages 地址，构建网页、核验知识数据和素材，然后发布 `dist-static`。后续提交到 `main` 会自动更新网页。

### 5. 打开结果

等发布任务显示绿色成功，回到 **Settings → Pages**，点击 GitHub 给出的 **Visit site**。

如果沿用建议名称且未配置自定义域名，预期地址为：

- 源码仓库：<https://github.com/wakazhangjiahuang/prompt-atlas-knowledge-base>
- 在线网页：<https://wakazhangjiahuang.github.io/prompt-atlas-knowledge-base/>

网页应显示 **76 个独立用途样例、1,513 条规范知识**；图像筛选应出现 **3 张图片**。再打开一个详情、复制链接并刷新，检查是否仍留在你的 Pages 地址和同一条目。

## 备用：直接发布已经构建的首页

如果只想立即上线已有页面，可以使用根目录的预构建 `index.html`：

1. 上传完整包后，先在 **Actions** 中打开本包工作流，使用右上角菜单 **Disable workflow**，避免两条发布流程并存。
2. 在 **Settings → Pages → Source** 选择 **Deploy from a branch**。
3. 选择 **main** 和 **/(root)**，点击 **Save**。

此方式发布已打包的静态页面，不会重新读取 JSON 来生成首页。以后修改知识数据、样例或网页源码后，需要在本地运行 `python3 scripts/build.py` 并上传更新后的 `index.html`；或者切回推荐的 Actions 方式。

## 如果仓库名称不同

推荐的 Actions 流程会自动使用实际仓库名和 Pages 地址，不需要修改 JavaScript。网页在 HTTP/HTTPS 下复制条目链接时使用当前页面地址，因此支持仓库子路径和自定义域名。

如果采用备用的预构建首页方式，并改了仓库名，请先在本地运行：

```bash
python3 scripts/configure_repository.py --repository wakazhangjiahuang/你的仓库名
python3 scripts/build.py
```

如有自定义域名，再加 `--pages-url https://你的域名/`。这个脚本只更新链接，不创建仓库、不登录、不执行部署。

## MCP 如何使用

GitHub Pages 负责网页。MCP 源码和知识数据已完整提供，但 **GitHub Pages 不会启动 MCP 后端**。

本机支持 MCP 的客户端可以直接启动 `mcp/stdio_server.py`；远程调用需要另行部署包内 Worker 服务。四个只读工具是 `search`、`list`、`get`、`render_prompt`。详细配置和验证方法见 [MCP 接入说明](docs/MCP.md)。

在网页 MCP 页填入服务地址后，需要“检查连接”实际成功才可调用。无需为了部署静态网页申请模型 API Key。

## 常见问题

| 现象 | 检查与处理 |
|---|---|
| 只能看到 ZIP 下载，不能打开网站 | 需要解压上传里面的文件，ZIP 不会自动变成网站。 |
| Actions 找不到发布工作流 | 检查 `.github/workflows/pages.yml` 是否位于正确目录。 |
| 首次工作流提示 Pages 尚未启用 | 在 Settings → Pages 选择 GitHub Actions，然后重新运行。 |
| 页面 404 | 先看工作流是否成功；网址保留仓库名子路径；若选分支发布，确认根目录有 index.html。 |
| 修改 JSON 后网页没有变化 | Actions 方式需等新运行成功；分支方式需重新构建并上传 index.html。 |
| 图片不显示 | 本包首页已内嵌图片，先确认上传的是完整 index.html；构建时素材校验会拒绝缺图。 |
| MCP 没有连接 | Pages 不能运行后端；配置本地 MCP 或独立远程服务，不能用 Pages URL 加 /mcp 冒充服务。 |

官方说明：[上传文件](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)、[设置 Pages 发布来源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。核对日期：2026-11-29。
