# GitHub 与 Vercel 部署

## 架构

- GitHub 保存网页、Serverless API 和导入工具。
- Vercel 托管 `public/` 静态网页和 `api/state.js`。
- Neon PostgreSQL 保存共享数据。
- `EDIT_TOKEN` 是编辑口令。公开访客可以查看，只有输入口令的浏览器可以保存修改。

本地 `data/*.json` 已加入 `.gitignore`，不会上传到 GitHub。

## 1. 创建 GitHub 仓库

建议仓库名：

```text
diptera-collection
```

将当前目录推送到仓库：

```bash
git init -b main
git add .
git commit -m "Initial Diptera collection system"
git remote add origin https://github.com/USERNAME/diptera-collection.git
git push -u origin main
```

如果仓库设为公开，确认 `data/` 目录没有出现在 GitHub 页面中。

## 2. 在 Vercel 导入项目

1. 登录 Vercel。
2. 选择 `Add New Project`。
3. 导入 `diptera-collection` 仓库。
4. Framework Preset 选择 `Other`。
5. Output Directory 设置为 `public`。
6. 先完成首次部署。

## 3. 添加 Neon PostgreSQL

在 Vercel 项目的 Storage/Marketplace 中添加 Neon PostgreSQL。

把数据库连接字符串配置为环境变量：

```text
DATABASE_URL
```

新增编辑口令：

```text
EDIT_TOKEN
```

口令应使用足够长的随机字符串，不要写入 GitHub。

重新部署项目。

## 4. 导入现有数据

1. 在本地网页的“数据与设置”中导出 JSON。
2. 打开 Vercel 生成的公开网址。
3. 在“数据与设置”的“云端编辑口令”中填写 `EDIT_TOKEN`。
4. 导入刚才的 JSON。
5. 刷新页面，确认原瓶、分瓶和存放位置已经保存到云端。

## 5. 权限说明

当前方式适合实验室内部使用：

- 查看：公开
- 修改：需要实验室编辑口令
- 数据库：保存在 Neon，不依赖个人电脑

如果数据不能公开查看，应进一步启用 Vercel Authentication、实验室 VPN 或接入学校统一身份认证。
