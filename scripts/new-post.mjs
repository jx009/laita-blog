// 新建一篇文章：npm run new -- <英文短名> "文章标题"
// 例：npm run new -- claude-code-setup "Claude Code 接入教程"
import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../blog.config.mjs';

const [slug, title] = process.argv.slice(2);
if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
  console.error('用法：npm run new -- <英文短名> "文章标题"\n英文短名只能用小写字母、数字和连字符，它会出现在文章网址里。');
  process.exit(1);
}
const now = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10); // 北京时间
const file = path.join(fileURLToPath(new URL('../posts', import.meta.url)), `${now}-${slug}.md`);
if (existsSync(file)) {
  console.error(`文件已存在：${file}`);
  process.exit(1);
}
await writeFile(file, `---
title: ${title || '文章标题'}
description: 一两句话的摘要，会显示在列表和搜索结果里。
date: ${now}
category: ${config.categories[1]?.name || config.categories[0].name}
tags: []
draft: true
---

正文从这里开始。
`);
console.log(`已创建 ${path.relative(process.cwd(), file)}\n写完后把 draft: true 删掉再提交。`);
