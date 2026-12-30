// 把 posts/*.md 生成为 dist/blog 下的静态页面
// 用法：node scripts/build.mjs [--drafts]
import { readdir, readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { Marked } from 'marked';
import hljs from 'highlight.js';
import config from '../blog.config.mjs';
import { cardVersion, writeCards } from './og.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'dist', config.basePath.replace(/^\/+/, ''));
const BASE = config.basePath.replace(/\/+$/, '');
const SITE = config.siteUrl.replace(/\/+$/, '');
const WITH_DRAFTS = process.argv.includes('--drafts');
const RESERVED = new Set(['page', 'category', 'tag', 'tags', 'archive', 'assets', 'og']);

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const abs = (url) => SITE + encodeURI(url);
const fail = (msg) => { console.error(`\n构建失败：${msg}\n`); process.exit(1); };
const catByName = new Map(config.categories.map((c) => [c.name, c]));

// ---------- 读取文章 ----------
const fmtDate = (d) => {
  if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  const m = String(d ?? '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
};
const headingId = (text, used) => {
  const base = text.replace(/<[^>]+>/g, '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';
  let id = base; let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
};
const resolveAsset = (href) => {
  if (!href || /^(https?:)?\/\//.test(href) || href.startsWith('/') || href.startsWith('data:')) return href;
  const clean = href.replace(/^\.\//, '').replace(/^assets\//, '');
  return `${BASE}/assets/img/${clean}`;
};

function renderMarkdown(src) {
  const toc = [];
  const used = new Set();
  const md = new Marked({ gfm: true });
  md.use({
    renderer: {
      heading(text, level) {
        if (level === 1) level = 2; // 页面只有一个 h1，就是文章标题
        const id = headingId(text, used);
        if (level === 2 || level === 3) toc.push({ id, level, text: text.replace(/<[^>]+>/g, '') });
        return `<h${level} id="${id}">${text}</h${level}>\n`;
      },
      code(code, info) {
        const lang = (info || '').trim().split(/\s+/)[0];
        const html = lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : esc(code);
        return `<div class="codebox"><header><span>${esc(lang || '代码')}</span><button type="button" data-copy>复制</button></header><pre><code>${html}</code></pre></div>\n`;
      },
      image(href, title, text) {
        const img = `<img src="${esc(resolveAsset(href))}" alt="${esc(text)}" loading="lazy" decoding="async">`;
        return title ? `<figure>${img}<figcaption>${esc(title)}</figcaption></figure>` : img;
      },
      link(href, title, text) {
        const external = /^https?:\/\//.test(href) && !href.startsWith(SITE);
        const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}${attrs}>${text}</a>`;
      },
    },
  });
  const html = md.parse(src).replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
  return { html, toc };
}

async function loadPosts() {
  const dir = path.join(ROOT, 'posts');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
  const posts = [];
  const slugs = new Set();
  for (const file of files) {
    const { data, content } = matter(await readFile(path.join(dir, file), 'utf8'));
    if (data.draft && !WITH_DRAFTS) continue;
    const fromName = file.replace(/\.md$/, '').match(/^(\d{4}-\d{2}-\d{2})-(.+)$/);
    const slug = String(data.slug || (fromName ? fromName[2] : file.replace(/\.md$/, ''))).trim();
    const date = fmtDate(data.date) || (fromName ? fromName[1] : '');
    if (!data.title) fail(`${file} 缺少 title`);
    if (!date) fail(`${file} 缺少 date（格式 2026-12-29），或把文件名写成 2026-12-29-xxx.md`);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) fail(`${file} 的 slug「${slug}」只能用小写字母、数字和连字符`);
    if (RESERVED.has(slug)) fail(`${file} 的 slug「${slug}」是保留字，请换一个`);
    if (slugs.has(slug)) fail(`slug「${slug}」重复了（${file}）`);
    slugs.add(slug);
    const category = catByName.get(data.category);
    if (!category) fail(`${file} 的 category「${data.category}」不在 blog.config.mjs 的分类里（可选：${[...catByName.keys()].join('、')}）`);
    const tags = (Array.isArray(data.tags) ? data.tags : data.tags ? [data.tags] : []).map((t) => String(t).trim()).filter(Boolean);
    const { html, toc } = renderMarkdown(content);
    const plain = html.replace(/<[^>]+>/g, ' ');
    const cjk = (plain.match(/[\u4e00-\u9fff]/g) || []).length;
    const words = (plain.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
    const description = String(data.description || plain.replace(/\s+/g, ' ').trim().slice(0, 110)).trim();
    posts.push({
      slug, date, html, toc, tags, category, description,
      title: String(data.title).trim(),
      updated: fmtDate(data.updated) || date,
      cover: data.cover ? resolveAsset(String(data.cover)) : '',
      pinned: Boolean(data.pinned),
      recommended: Boolean(data.recommended),
      draft: Boolean(data.draft),
      minutes: Math.max(1, Math.ceil(cjk / 400 + words / 200)),
      url: `${BASE}/${slug}/`,
    });
  }
  posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));
  return posts;
}

// ---------- 页面片段 ----------
let assetVer = '';
const asset = (name) => `${BASE}/assets/${name}?v=${assetVer}`;

// ---------- 分享卡片 ----------
// 每个页面在生成时登记一张卡片（文件名 → 卡片内容），全部页面生成完后统一画图，见 og.mjs。
// 图片地址后面的 v 是卡片内容的指纹：标题、分类一改，地址就变，各平台会重新取图。
const ogJobs = new Map();
const OG_COMMON = { site: config.siteName, blog: config.blogTitle, host: `${SITE.replace(/^https?:\/\//, '')}${BASE}` };
const ogCard = (name, card) => {
  const full = { ...card, ...OG_COMMON };
  ogJobs.set(name, full);
  return `${BASE}/og/${name}.png?v=${cardVersion(full)}`;
};
const ogSquare = () => ogCard('square', { kind: 'square', tagline: config.siteTagline || '' });

const catUrl = (c) => `${BASE}/category/${c.slug}/`;
const tagUrl = (t) => `${BASE}/tag/${encodeURIComponent(t)}/`;
const svg = (d, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>', 18),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>', 18),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  filter: svg('<path d="M4 5h16l-6 8v6l-4-2v-4z"/>'),
  grid: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>'),
  tag: svg('<path d="M3.5 12.5V5a1.5 1.5 0 0 1 1.5-1.5h7.5l8 8-9 9z"/><circle cx="8.5" cy="8.5" r="1.2"/>'),
  archive: svg('<rect x="3.5" y="4" width="17" height="5" rx="1.5"/><path d="M5.5 9v9.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9M10 13.5h4"/>'),
  rss: svg('<path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><circle cx="6" cy="18" r="1.4"/>'),
  back: svg('<path d="M15 6l-6 6 6 6"/>'),
  pin: svg('<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>', 12),
  calendar: svg('<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>', 14),
  clock: svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>', 14),
  trend: svg('<path d="M3 16l5.5-5.5 4 4L20 7"/><path d="M15 7h5v5"/>'),
  hash: svg('<path d="M9 4 7 20M17 4l-2 16M4.5 9h16M3.5 15h16"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
  related: svg('<path d="M6 4h9l4 4v12H6z"/><path d="M14 4v5h5M9.5 13h6M9.5 16.5h4"/>'),
};
// 分类图标：在 blog.config.mjs 的分类里用 icon 指定，不写就用文件夹
const CAT_ICON = {
  megaphone: svg('<path d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1z"/><path d="M16.5 9.5a4 4 0 0 1 0 5M19 7a8 8 0 0 1 0 10"/>'),
  book: svg('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15.5H5.5A1.5 1.5 0 0 0 4 21zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15.5h5.5A1.5 1.5 0 0 1 20 21z"/>'),
  cpu: svg('<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4" rx=".5"/><path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3"/>'),
  bulb: svg('<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>'),
  folder: svg('<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>'),
};
const catIcon = (c) => CAT_ICON[c.icon] || CAT_ICON.folder;

function layout({ title, description, url, body, type = 'website', image, og, jsonLd = [], keywords = '', noindex = false }) {
  // 分享图：文章自己指定了封面就用封面，否则用自动生成的卡片
  const shareImage = image ? (image.startsWith('http') ? image : abs(image)) : abs(og || `${BASE}/assets/og.jpg`);
  const shareSize = !image && og ? '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n' : '';
  const navLinks = config.nav.map((n) => `<a href="${esc(n.href)}">${esc(n.label)}</a>`).join('');
  const menuLinks = [...config.nav, { label: config.blogTitle, href: `${BASE}/` }, { label: '登录', href: config.loginUrl }]
    .map((n) => `<li><a href="${esc(n.href)}">${esc(n.label)}</a></li>`).join('');
  const themeInit = `(function(){try{var t=localStorage.getItem('blog_theme');if(!t){var s=JSON.parse(localStorage.getItem(${JSON.stringify(config.mainSiteThemeKey)})||'{}');t=s.state&&s.state.theme}if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}})()`;
  // 博客开关检查。上一次查到“已关闭”时先不显示内容，等主站答复后再决定；
  // 主站没有这个接口或暂时连不上时，除非上一次是关闭，否则照常显示。
  const gate = config.accessApi
    ? `<script>(function(){var r=document.documentElement,K='blog_access',c=null,t='';try{c=localStorage.getItem(K);t=(JSON.parse(localStorage.getItem(${JSON.stringify(config.mainSiteAuthKey || '')})||'{}').state||{}).token||''}catch(e){}if(c==='closed')r.classList.add('gate-wait');var leave=function(){location.replace('/')},show=function(){r.classList.remove('gate-wait')},fallback=function(){c==='closed'?leave():show()};fetch(${JSON.stringify(config.accessApi)},{headers:t?{Authorization:'Bearer '+t}:{},cache:'no-store'}).then(function(x){return x.json()}).then(function(x){var d=x&&x.data;if(!d||typeof d.visible!=='boolean'){fallback();return}try{localStorage.setItem(K,d.enabled?'open':'closed')}catch(e){}if(!d.visible){leave();return}if(!d.enabled)r.classList.add('gate-admin');show()}).catch(fallback)})()</script>\n`
    : '';
  const footer = config.footerText.replace('{year}', String(new Date().getFullYear()));
  return `<!doctype html>
<html lang="zh-CN" data-theme="${config.defaultTheme === 'dark' ? 'dark' : 'light'}" data-base="${BASE}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${keywords ? `<meta name="keywords" content="${esc(keywords)}">\n` : ''}${noindex ? '<meta name="robots" content="noindex,follow">\n' : ''}<link rel="canonical" href="${abs(url)}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(config.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(url)}">
<meta property="og:image" content="${shareImage}">
${shareSize}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${shareImage}">
<meta itemprop="name" content="${esc(title)}">
<meta itemprop="description" content="${esc(description)}">
<meta itemprop="image" content="${abs(ogSquare())}">
<link rel="icon" href="${asset('logo.png')}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.siteName)} ${esc(config.blogTitle)}" href="${BASE}/rss.xml">
<script>${themeInit}</script>
${gate}<link rel="stylesheet" href="${asset('blog.css')}">
${jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
${config.accessApi ? '<p class="gate-note">博客当前未公开，只有管理员能看到。在主站后台「系统配置 → 博客」开启后，所有人可见。</p>\n' : ''}<header class="site-head">
  <div class="wrap">
    <a class="brand" href="/"><img src="${asset('logo.png')}" alt="" width="30" height="30">${esc(config.siteName)}</a>
    <nav class="nav" aria-label="主导航">${navLinks}<a href="${BASE}/" aria-current="page">${esc(config.blogTitle)}</a></nav>
    <div class="head-actions">
      <button class="icon-btn" id="theme" type="button" aria-label="切换深色或浅色">${ICON.sun}</button>
      <a class="login" href="${esc(config.loginUrl)}">登录</a>
      <a class="btn" href="${esc(config.registerUrl)}">注册</a>
      <details class="menu">
        <summary class="icon-btn" aria-label="菜单">${ICON.menu}</summary>
        <ul>${menuLinks}</ul>
      </details>
    </div>
  </div>
</header>
<main class="wrap">
${body}
</main>
<footer class="site-foot">
  <div class="wrap">
    <span>${esc(footer)}</span>
    <nav>${navLinks}<a href="${BASE}/archive/">文章归档</a><a href="${BASE}/rss.xml">RSS</a></nav>
  </div>
</footer>
<script src="${asset('blog.js')}" defer></script>
</body>
</html>
`;
}

const crumb = (items) => `<nav class="crumb" aria-label="面包屑">${items.map((it) => (it.href ? `<a href="${it.href}">${esc(it.label)}</a>` : `<span aria-current="page">${esc(it.label)}</span>`)).join('<i>/</i>')}</nav>`;
const HOME = { label: '首页', href: '/' };
const BLOG = () => ({ label: config.blogTitle, href: `${BASE}/` });

// 页头：面包屑 + 标题 + 右侧三个数字
function masthead({ title, accent = '', description, crumbs, ctx }) {
  const stat = (n, label) => `<div><b>${n}</b><span>${label}</span></div>`;
  return `${crumb(crumbs)}
<section class="mast">
  <div>
    <h1>${esc(title)}${accent ? `<em>${esc(accent)}</em>` : ''}</h1>
    <p>${esc(description)}</p>
  </div>
  <div class="stats" aria-label="博客概况">${stat(ctx.total, '文章')}${stat(config.categories.length, '分类')}${stat(ctx.tagTotal, '标签')}</div>
</section>`;
}

// 左栏：分类和文章数。current 取 'all'、分类 slug、'tags'、'archive' 或 null
function rail(current, ctx) {
  const item = (href, inner, on) => `<a href="${href}"${on ? ' aria-current="page"' : ''}>${inner}</a>`;
  const cats = config.categories.map((c) => item(catUrl(c), `<i style="--tint:${c.tint}">${catIcon(c)}</i><span>${esc(c.name)}</span><small>${ctx.catCounts.get(c) || 0}</small>`, current === c.slug));
  return `<nav class="rail panel" id="rail" aria-label="文章分类">
    <h2>${ICON.filter}文章分类</h2>
    ${item(`${BASE}/`, `${ICON.grid}<span>全部文章</span><small>${ctx.total}</small>`, current === 'all')}
    ${cats.join('\n    ')}
    <hr>
    ${item(`${BASE}/tags/`, `${ICON.tag}<span>全部标签</span><small>${ctx.tagTotal}</small>`, current === 'tags')}
    ${item(`${BASE}/archive/`, `${ICON.archive}<span>文章归档</span>`, current === 'archive')}
    ${item(`${BASE}/rss.xml`, `${ICON.rss}<span>RSS 订阅</span>`, false)}
  </nav>`;
}

// 列表里的一张文章卡片
const pcard = (p) => `<article class="pcard panel">
  <h3>${p.pinned ? `<span class="pin">${ICON.pin}置顶</span>` : ''}<a href="${p.url}">${esc(p.title)}</a></h3>
  <p>${esc(p.description)}</p>
  <footer>
    <a class="chip" style="--tint:${p.category.tint}" href="${catUrl(p.category)}">${esc(p.category.name)}</a>
    <span class="hash">${p.tags.slice(0, 4).map((t) => `<a href="${tagUrl(t)}">${esc(t)}</a>`).join('')}</span>
    <span class="when"><span>${ICON.calendar}<time datetime="${p.date}">${p.date}</time></span><span>${ICON.clock}${p.minutes} 分钟</span></span>
  </footer>
</article>`;

const mini = (list) => `<ul class="mini">${list.map((p) => `<li><a href="${p.url}">${esc(p.title)}</a><span>${esc(p.category.name)} · <time datetime="${p.date}">${p.date}</time></span></li>`).join('')}</ul>`;
const ctaPanel = () => `<section class="cta"><h2>${esc(config.cta.title)}</h2><p>${esc(config.cta.text)}</p><a class="btn" href="${esc(config.registerUrl)}">${esc(config.cta.button)}</a></section>`;

// 右栏：推荐阅读、热门标签、注册入口
function sidebar(ctx) {
  const rec = ctx.recommended.length ? `<section class="panel"><h2><i class="c1">${ICON.trend}</i>推荐阅读</h2>${mini(ctx.recommended)}</section>` : '';
  const tags = ctx.topTags.length
    ? `<section class="panel"><h2><i class="c2">${ICON.hash}</i>热门标签</h2><div class="tags">${ctx.topTags.map(([t]) => `<a href="${tagUrl(t)}">${esc(t)}</a>`).join('')}</div></section>`
    : '';
  return `<aside class="side">
    ${rec}
    ${tags}
    ${ctaPanel()}
  </aside>`;
}

// 三栏骨架：左分类、中间搜索加内容、右侧栏
function board({ current, ctx, main }) {
  return `<div class="board" id="board">
  ${rail(current, ctx)}
  <div class="searchbox panel">
    <form class="search" role="search" onsubmit="return false">
      ${ICON.search}
      <input id="q" type="search" placeholder="搜索标题、摘要或标签" aria-label="搜索文章" autocomplete="off">
    </form>
    <button class="icon-btn" id="filter" type="button" aria-label="文章分类" aria-controls="rail" aria-expanded="false">${ICON.filter}</button>
  </div>
  <div class="main">
    <div id="results" hidden></div>
    <div id="listing">
${main}
    </div>
  </div>
  ${sidebar(ctx)}
</div>`;
}

function listMain({ posts, total, page, pages, pagerHtml, emptyText }) {
  if (!posts.length) return `<p class="quiet panel">${esc(emptyText)}</p>`;
  return `<p class="count"><span><b>${total}</b>篇文章</span>${pages > 1 ? `<span>第 ${page} / ${pages} 页</span>` : ''}</p>
<div class="feed">
${posts.map(pcard).join('\n')}
</div>
${pagerHtml}`;
}

function postBody(p, { prev, next, related }) {
  const toc = p.toc.length >= 2
    ? `<section class="panel toc" aria-label="本文目录"><h2><i class="c1">${ICON.list}</i>本文目录</h2>${p.toc.map((h) => `<a href="#${esc(h.id)}"${h.level === 3 ? ' class="sub"' : ''}>${esc(h.text)}</a>`).join('')}</section>`
    : '';
  const near = prev || next
    ? `<nav class="neighbors" aria-label="上一篇和下一篇">${prev ? `<a href="${prev.url}"><small>上一篇</small>${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="${next.url}"><small>下一篇</small>${esc(next.title)}</a>` : '<span></span>'}</nav>`
    : '';
  const rel = related.length
    ? `<section class="related"><h2><i class="c1">${ICON.related}</i>相关文章</h2><div>${related.map((r) => `<a href="${r.url}"><b>${esc(r.title)}</b><span>${esc(r.category.name)} · <time datetime="${r.date}">${r.date}</time></span></a>`).join('')}</div></section>`
    : '';
  return `${crumb([HOME, BLOG(), { label: p.category.name, href: catUrl(p.category) }])}
<div class="post-board">
  <article class="post panel">
    <header>
      <h1>${esc(p.title)}</h1>
      <div class="chips"><a class="cat" style="--tint:${p.category.tint}" href="${catUrl(p.category)}">${esc(p.category.name)}</a>${p.tags.map((t) => `<a href="${tagUrl(t)}">${esc(t)}</a>`).join('')}</div>
      <div class="meta"><span>${ICON.calendar}<time datetime="${p.date}">${p.date}</time></span>${p.updated !== p.date ? `<span>更新于 ${p.updated}</span>` : ''}<span>${ICON.clock}阅读约 ${p.minutes} 分钟</span></div>
    </header>
    ${p.cover ? `<img class="post-img" src="${esc(p.cover)}" alt="" decoding="async">` : ''}
    <div class="prose">
${p.html}
    </div>
    <footer class="post-foot">
      ${ctaPanel()}
      ${near}
      ${rel}
    </footer>
  </article>
  <aside class="side follow">
    ${toc}
    <a class="back panel" href="${BASE}/">${ICON.back}返回博客列表</a>
  </aside>
</div>`;
}

function pager(current, total, urlOf) {
  if (total <= 1) return '';
  const nums = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total));
  const list = [...nums].sort((a, b) => a - b);
  let html = current > 1 ? `<a href="${urlOf(current - 1)}" rel="prev">上一页</a>` : '';
  list.forEach((n, i) => {
    if (i && n - list[i - 1] > 1) html += '<span class="gap">…</span>';
    html += n === current ? `<span aria-current="page">${n}</span>` : `<a href="${urlOf(n)}">${n}</a>`;
  });
  if (current < total) html += `<a href="${urlOf(current + 1)}" rel="next">下一页</a>`;
  return `<nav class="pager" aria-label="分页">${html}</nav>`;
}

// ---------- 生成 ----------
const written = [];
async function emit(rel, content) {
  const file = path.join(OUT, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
  written.push(rel);
}
const chunk = (arr, size) => { const out = []; for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size)); return out; };

// 置顶文章排在列表最前面
const pinFirst = (list) => [...list.filter((p) => p.pinned), ...list.filter((p) => !p.pinned)];

async function emitList({ baseUrl, posts, title, heading, accent, description, current, crumbs, ctx, emptyText, sitemap, og }) {
  const ordered = pinFirst(posts);
  const pages = chunk(ordered, config.pageSize);
  if (!pages.length) pages.push([]);
  const urlOf = (n) => (n === 1 ? baseUrl : `${baseUrl}page/${n}/`);
  for (let i = 0; i < pages.length; i++) {
    const n = i + 1;
    const url = urlOf(n);
    const main = listMain({
      posts: pages[i], total: ordered.length, page: n, pages: pages.length, emptyText,
      pagerHtml: pager(n, pages.length, urlOf),
    });
    await emit(path.join(url.slice(BASE.length + 1), 'index.html'), layout({
      title: n === 1 ? title : `${title} - 第 ${n} 页`,
      description, url, og,
      body: `${masthead({ title: heading, accent, description, crumbs, ctx })}\n${board({ current, ctx, main })}`,
    }));
    sitemap.push({ url });
  }
}

async function main() {
  const posts = await loadPosts();
  if (!posts.length) fail('posts/ 目录下没有可发布的文章');

  await rm(OUT, { recursive: true, force: true });
  await mkdir(path.join(OUT, 'assets'), { recursive: true });

  // 静态资源
  const hash = createHash('sha1');
  for (const f of (await readdir(path.join(ROOT, 'theme'))).sort()) {
    hash.update(await readFile(path.join(ROOT, 'theme', f)));
    await cp(path.join(ROOT, 'theme', f), path.join(OUT, 'assets', f));
  }
  assetVer = hash.digest('hex').slice(0, 8);
  const imgDir = path.join(ROOT, 'posts', 'assets');
  if (existsSync(imgDir)) await cp(imgDir, path.join(OUT, 'assets', 'img'), { recursive: true });

  // 汇总数据
  const tagCount = new Map();
  posts.forEach((p) => p.tags.forEach((t) => tagCount.set(t, (tagCount.get(t) || 0) + 1)));
  const allTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
  const catCounts = new Map();
  posts.forEach((p) => catCounts.set(p.category, (catCounts.get(p.category) || 0) + 1));
  const ctx = {
    total: posts.length, catCounts, tagTotal: allTags.length,
    recommended: posts.filter((p) => p.recommended).slice(0, 5), topTags: allTags.slice(0, 12),
  };
  const sitemap = [];
  const blogName = `${config.blogTitle} - ${config.siteName}`;

  // 首页
  await emitList({
    baseUrl: `${BASE}/`, posts, ctx, sitemap,
    title: blogName, heading: config.siteName, accent: config.blogTitle, description: config.blogDescription,
    current: 'all', crumbs: [HOME, { label: config.blogTitle }], emptyText: '文章正在准备中。',
    og: ogCard('index', { kind: 'home', desc: config.blogDescription, chips: config.categories.map((c) => ({ label: c.name, color: c.tint })) }),
  });

  // 分类页
  for (const c of config.categories) {
    await emitList({
      baseUrl: catUrl(c), posts: posts.filter((p) => p.category === c), ctx, sitemap,
      title: `${c.name} - ${blogName}`, heading: c.name, description: c.description || config.blogDescription,
      current: c.slug, crumbs: [HOME, BLOG(), { label: c.name }], emptyText: '这个分类下还没有文章。',
      og: ogCard(`category-${c.slug}`, { kind: 'section', heading: c.name, desc: c.description || config.blogDescription, color: c.tint }),
    });
  }

  // 标签页
  for (const [t] of allTags) {
    await emitList({
      baseUrl: `${BASE}/tag/${t}/`, posts: posts.filter((p) => p.tags.includes(t)), ctx, sitemap,
      title: `${t} - ${blogName}`, heading: `标签：${t}`, description: `所有带「${t}」标签的文章。`,
      current: null, crumbs: [HOME, BLOG(), { label: '标签', href: `${BASE}/tags/` }, { label: t }], emptyText: '',
      // 标签可能是中文，文件名用它的指纹
      og: ogCard(`tag-${createHash('sha1').update(t).digest('hex').slice(0, 10)}`, { kind: 'section', heading: `标签：${t}`, desc: `所有带「${t}」标签的文章。` }),
    });
  }
  await emit('tags/index.html', layout({
    title: `全部标签 - ${blogName}`, description: '按标签浏览全部文章。', url: `${BASE}/tags/`,
    og: ogCard('tags', { kind: 'section', heading: '全部标签', desc: '按标签浏览全部文章。' }),
    body: `${masthead({ title: '全部标签', description: '按标签浏览全部文章。', crumbs: [HOME, BLOG(), { label: '标签' }], ctx })}\n${board({
      current: 'tags', ctx,
      main: `<div class="panel box"><div class="tags big">${allTags.map(([t, n]) => `<a href="${tagUrl(t)}">${esc(t)}<small>${n}</small></a>`).join('')}</div></div>`,
    })}`,
  }));
  sitemap.push({ url: `${BASE}/tags/` });

  // 归档页
  const years = new Map();
  posts.forEach((p) => { const y = p.date.slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(p); });
  const archive = [...years.entries()].map(([y, list]) => `<section class="year"><h2>${y}<small>${list.length} 篇</small></h2><ul>${list.map((p) => `<li><time datetime="${p.date}">${p.date.slice(5)}</time><a href="${p.url}">${esc(p.title)}</a><a class="cat" href="${catUrl(p.category)}">${esc(p.category.name)}</a></li>`).join('')}</ul></section>`).join('\n');
  await emit('archive/index.html', layout({
    title: `文章归档 - ${blogName}`, description: `${config.siteName}博客的全部文章，共 ${posts.length} 篇。`, url: `${BASE}/archive/`,
    og: ogCard('archive', { kind: 'section', heading: '文章归档', desc: `全部文章，共 ${posts.length} 篇。` }),
    body: `${masthead({ title: '文章归档', description: `全部文章，共 ${posts.length} 篇。`, crumbs: [HOME, BLOG(), { label: '归档' }], ctx })}\n${board({
      current: 'archive', ctx,
      main: `<div class="panel box archive">${archive}</div>`,
    })}`,
  }));
  sitemap.push({ url: `${BASE}/archive/` });

  // 文章页
  const org = { '@type': 'Organization', name: config.siteName, url: SITE, logo: { '@type': 'ImageObject', url: abs(`${BASE}/assets/logo.png`) } };
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    const related = posts
      .filter((o) => o !== p)
      .map((o) => ({ o, score: o.tags.filter((t) => p.tags.includes(t)).length * 2 + (o.category === p.category ? 1 : 0) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (a.o.date < b.o.date ? 1 : -1))
      .slice(0, 4)
      .map((x) => x.o);
    const og = ogCard(`post-${p.slug}`, { kind: 'post', title: p.title, category: p.category.name, color: p.category.tint, date: p.date, minutes: p.minutes });
    const jsonLd = [
      {
        '@context': 'https://schema.org', '@type': 'BlogPosting',
        headline: p.title, description: p.description, datePublished: p.date, dateModified: p.updated,
        mainEntityOfPage: abs(p.url), author: org, publisher: org, keywords: p.tags.join(','),
        image: p.cover ? (p.cover.startsWith('http') ? p.cover : abs(p.cover)) : abs(og),
      },
      {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: config.blogTitle, item: abs(`${BASE}/`) },
          { '@type': 'ListItem', position: 2, name: p.category.name, item: abs(catUrl(p.category)) },
          { '@type': 'ListItem', position: 3, name: p.title, item: abs(p.url) },
        ],
      },
    ];
    await emit(`${p.slug}/index.html`, layout({
      title: `${p.title} - ${config.siteName}${config.blogTitle}`, description: p.description, url: p.url,
      type: 'article', image: p.cover, og, jsonLd, keywords: p.tags.join(','), noindex: p.draft,
      body: postBody(p, { prev: posts[i + 1], next: posts[i - 1], related }),
    }));
    if (!p.draft) sitemap.push({ url: p.url, lastmod: p.updated });
  }

  // 搜索索引
  await emit('search.json', JSON.stringify(posts.map((p) => ({
    u: p.url, t: p.title, d: p.description, date: p.date, m: p.minutes,
    c: p.category.name, cu: catUrl(p.category), tint: p.category.tint,
    tags: p.tags,
  }))));

  // RSS
  const rssItems = posts.filter((p) => !p.draft).slice(0, 30).map((p) => `<item><title>${esc(p.title)}</title><link>${abs(p.url)}</link><guid>${abs(p.url)}</guid><pubDate>${new Date(`${p.date}T08:00:00+08:00`).toUTCString()}</pubDate><category>${esc(p.category.name)}</category><description>${esc(p.description)}</description></item>`).join('\n');
  await emit('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(config.siteName)} ${esc(config.blogTitle)}</title><link>${abs(`${BASE}/`)}</link><description>${esc(config.blogDescription)}</description><language>zh-CN</language>\n${rssItems}\n</channel></rss>\n`);

  // sitemap 和百度推送用的网址清单
  await emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((s) => `<url><loc>${abs(s.url)}</loc>${s.lastmod ? `<lastmod>${s.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  await writeFile(path.join(ROOT, 'dist', 'urls.txt'), `${[abs(`${BASE}/`), ...posts.filter((p) => !p.draft).map((p) => abs(p.url))].join('\n')}\n`);

  // 分享卡片。画过的图存在 node_modules/.cache 里，内容没变的不重画
  const cards = await writeCards(ogJobs, path.join(OUT, 'og'), path.join(ROOT, 'node_modules', '.cache', 'og-cards'));
  console.log(`已生成 ${cards.total} 张分享卡片（新画 ${cards.drawn} 张）`);

  console.log(`已生成 ${posts.length} 篇文章、${written.length} 个文件 → ${path.relative(ROOT, OUT)}（站点 ${SITE}）`);
}

main().catch((e) => fail(e.stack || e.message));
