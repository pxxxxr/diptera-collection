# GitHub Pages + Supabase 部署

这套方案不使用 Vercel。

## 1. 创建 Supabase 项目

1. 登录 Supabase。
2. 新建 PostgreSQL 项目。
3. 打开 SQL Editor。
4. 执行 `supabase/schema.sql`。
5. 在 Project Settings → API 中取得：

```text
Project URL
anon public key
```

`anon` key 本身可以公开，真正的写权限由登录和 Row Level Security 控制。

## 2. 设置登录权限

在 Supabase Authentication 中：

1. 启用 Email/Password 登录。
2. 关闭公开 Signup，网站不允许访客自行注册。
3. 在 Authentication → Users 中点击 Invite user，填写对方邮箱。
4. 在 Authentication → URL Configuration 中把 Site URL 设为公开网站地址。
5. 受邀者打开邀请邮件中的链接，网站会要求设置登录密码。

当前 RLS 规则允许：

- 匿名用户读取全部数据
- 被邀请并已设置密码的用户新增和修改整份状态
- 未登录用户不能写入

如果需要更细的管理员/编辑者权限，可以继续增加 `allowed_editors` 表。

## 3. 配置 GitHub Actions

在 GitHub 仓库中进入 Settings → Secrets and variables → Actions → Variables，添加：

```text
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_STATE_ID=main
```

前两个变量必须配置，第三个可省略。

工作流 `.github/workflows/pages.yml` 会在推送到 `main` 时：

1. 生成 `public/config.js`
2. 上传 `public/`
3. 部署到 GitHub Pages

## 4. 启用 GitHub Pages

仓库 Settings → Pages：

```text
Source: GitHub Actions
```

公开网址通常是：

```text
https://USERNAME.github.io/REPOSITORY/
```

## 5. 导入现有数据

1. 在 Supabase Authentication → Users 中邀请实验室编辑账号。
2. 打开 GitHub Pages 网站。
3. 受邀者打开邀请邮件，设置密码；以后在“数据与设置”中登录。
4. 导入本地导出的 JSON。
5. 刷新页面并确认数据已保存。
6. 退出登录，确认匿名状态只能查看，不能修改。

## 6. 数据安全

- 本地 `data/*.json` 不会进入 GitHub。
- Supabase `anon` key 可以出现在网页中，但不能替代登录权限。
- 不要把 `service_role` key 写入网页或 GitHub。
- 定期在 Supabase 创建数据库备份。
- GitHub Pages 和 Supabase 在中国大陆的访问速度需要实际测试。

## 7. 防止免费项目休眠

Supabase 免费项目连续约 7 天没有 API 活动时可能自动休眠。仓库中的
`.github/workflows/supabase-keepalive.yml` 每两天自动访问一次公开读取接口，
不需要管理员每天登录网站。

如果项目已经休眠，需要先在 Supabase 控制台点击恢复，再让定时任务继续保活。
升级为 Supabase Pro 后项目不会自动休眠。
