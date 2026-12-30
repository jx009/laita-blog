# 来塔API 博客

文章用 Markdown 写，放在 `posts/` 目录。push 到 `main` 后，GitHub Action 会自动生成静态页面并上传到主站服务器的 `/blog` 目录，一两分钟后生效。

这个仓库和主站代码仓库完全独立，在这里提交不会触发主站的发布。

## 发一篇文章

1. 新建文章文件：

   ```bash
   npm run new -- claude-code-setup "Claude Code 接入教程"
   ```

   会生成 `posts/日期-claude-code-setup.md`。也可以直接手动新建文件，文件名格式是 `2026-12-29-英文短名.md`，英文短名就是文章网址的最后一段。

2. 写正文，填好文件头部的信息（见下表）。

3. 本地预览（可选）：

   ```bash
   npm install
   npm run dev
   ```

   打开 <http://localhost:4173/blog/>。预览时会包含草稿。

4. 把头部的 `draft: true` 删掉，提交并 push：

   ```bash
   git add .
   git commit -m "新文章：Claude Code 接入教程"
   git push
   ```

## 文章头部字段

```yaml
---
title: 文章标题
description: 一两句话的摘要，显示在列表、搜索结果和搜索引擎里
date: 2026-12-29
category: 教程
tags: [Claude Code, API Key]
---
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 是 | 文章标题 |
| `date` | 是 | 发布日期，格式 `2026-12-29`。文件名带日期时可以省略 |
| `category` | 是 | 必须是 `blog.config.mjs` 里定义的分类之一：公告、教程、模型动态、使用技巧 |
| `description` | 建议填 | 摘要。不填会自动截取正文开头 |
| `tags` | 否 | 标签列表，每个标签有自己的页面 |
| `cover` | 否 | 题图，如 `assets/my-cover.png`。显示在文章页标题下方，也用作分享卡片的图片；列表里不显示图片 |
| `pinned` | 否 | `true` 时排在列表最前面，并带“置顶”标记。可以同时置顶多篇 |
| `recommended` | 否 | `true` 时出现在侧栏“推荐阅读”里 |
| `updated` | 否 | 最后更新日期 |
| `draft` | 否 | `true` 时不发布，只在本地预览里出现 |
| `slug` | 否 | 自定义网址短名，默认取文件名 |

## 图片

图片放在 `posts/assets/` 下，在文章里这样引用：

```markdown
![图片说明](assets/screenshot.png)
```

## 分享卡片

把博客链接发到聊天群时显示的那张图是构建时自动画的，不用手动做。每篇文章一张（标题、分类、日期），首页、分类页、标签页和归档页也各有一张。新写文章或新加分类后，下次发布就有对应的图。

文章头部写了 `cover` 的，用 `cover` 那张图，不用自动画的。

图片生成在 `/blog/og/` 下。版式在 `scripts/og.mjs` 里，和主站的分享卡片保持一致；改了版式要把文件里的 `TEMPLATE_VERSION` 加一，各平台才会重新取图。

## 目录

| 路径 | 作用 |
| --- | --- |
| `posts/` | 文章和图片 |
| `blog.config.mjs` | 站点名、域名、分类、导航、每页文章数 |
| `theme/` | 样式、脚本和 logo |
| `scripts/build.mjs` | 生成脚本 |
| `scripts/og.mjs`、`scripts/og-assets/` | 分享卡片的画图代码，以及用到的字体和 Logo |
| `.github/workflows/deploy.yml` | 自动发布 |

生成的页面：首页和分页、分类页、标签页、归档页、文章页，以及搜索索引、RSS、sitemap 和每个页面的分享卡片。

## 开启和关闭博客

博客能不能被访客看到，由主站后台的开关决定：用超级管理员账号登录主站，打开后台的「系统配置」页面，在「系统配置」标签里找到「博客」，切换后立即生效，不需要重新发布。

- **开启**：所有人都能看到博客，主站顶部导航和首页底部会出现“博客”入口。
- **关闭**（默认）：入口对普通访客隐藏，访客直接打开博客网址会被带回主站首页；管理员登录主站后仍然可以正常查看，页面顶部会有一条“博客当前未公开”的提示。

需要知道的两点：

- 开关是页面里的脚本去问主站接口实现的，博客文件本身仍然放在服务器上。不运行脚本的访问方式（比如部分搜索引擎的抓取程序、直接下载网页源码）在关闭期间仍然能读到内容。如果需要彻底拦住，要在 nginx 里对 `/blog/` 单独设置拦截。
- 主站还没更新到带这个开关的版本时，博客按“开启”处理。

不想用这个开关的话，把 `blog.config.mjs` 里的 `accessApi` 留空即可。

## 首次部署要做的事

1. 在 GitHub 新建一个仓库，把本目录推上去（分支名 `main`）。

2. 在仓库 Settings → Secrets and variables → Actions 里添加三个 Secrets，值和主站仓库里的同名 Secrets 一样：

   - `HK_SERVER_HOST`
   - `HK_SERVER_USER`
   - `HK_SERVER_SSH_KEY`

3. 按需添加 Variables（不加就用默认值）：

   | 名称 | 默认值 | 说明 |
   | --- | --- | --- |
   | `SITE_URL` | `https://callyouai.com` | 主站域名，用于生成完整网址 |
   | `SITE_ROOT` | `/www/wwwroot/api.letaicode.cn` | 主站在服务器上的目录，博客上传到它下面的 `blog` 子目录 |
   | `HK_SERVER_PORT` | `22` | SSH 端口 |

4. 确认 nginx 能直接返回 `/blog/` 下的静态文件。主站是单页应用，通常已有这样的配置，此时不用改：

   ```nginx
   location / {
       try_files $uri $uri/ /index.html;
   }
   ```

   如果 `/blog/` 打开后显示的是主站页面，在主站的 server 块里加上：

   ```nginx
   location /blog/ {
       try_files $uri $uri/index.html =404;
   }
   ```

5. 可选：在百度搜索资源平台拿到推送 token 后，添加 Secret `BAIDU_PUSH_TOKEN`，每次发布会自动把文章网址推送给百度。sitemap 地址是 `https://你的域名/blog/sitemap.xml`。

## 注意

- 每次发布会先清空服务器上的 `blog` 目录再上传，所以不要手动往那个目录里放文件。
- 改分类名会改变分类页网址，改 `slug` 或文件名会改变文章网址，已被搜索引擎收录的旧网址会失效。
