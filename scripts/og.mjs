// 分享卡片：把博客的每个页面画成一张 1200×630 的图，转发到聊天群时显示的就是它。
//
// 构建时自动生成，不需要手动操作：新写一篇文章、新加一个分类或标签，下次构建就有对应的图。
// 文字和版式交给 satori 排成 SVG（文字会转成路径，所以不依赖机器上装的字体），
// 背景的网格和光晕直接写成 SVG 垫在下面，最后用 sharp 转成 PNG。
//
// 版式和主站保持一致（主站仓库 backend/src/services/og/og-cards.ts），改版式时两边一起改。
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import sharp from 'sharp';

const CARD_W = 1200;
const CARD_H = 630;
const SQUARE = 630;
// 版式有改动时把这个数加一：所有图片地址里的版本号会跟着变，各平台会重新来取图
const TEMPLATE_VERSION = 1;

const SANS = 'Noto Sans SC';
const MONO = 'JetBrains Mono';
const INK = '#f4f5f7';
const SUB = '#a3a9b8';
const LINE = 'rgba(255,255,255,0.13)';
const PANEL = 'rgba(255,255,255,0.04)';
const GREEN = '#34d399';
const SKY = '#38bdf8';

/* ---------- 文字处理 ---------- */

// 去掉表情和控制字符：字体里没有这些字形，画出来会是方块
const cleanText = (value) =>
  String(value ?? '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// 估算一个字符的宽度（单位：字号的倍数）。只用来挑字号和断行位置，真正的排版由 satori 完成
const charEm = (ch) => {
  if (ch.codePointAt(0) >= 0x2e80) return 1;
  if (ch === ' ') return 0.22;
  if ("iljI.,:;'!|".includes(ch)) return 0.29;
  if ('ftr()[]-/'.includes(ch)) return 0.37;
  if ('mwMW@%'.includes(ch)) return 0.86;
  if (ch >= 'A' && ch <= 'Z') return 0.64;
  if (ch >= '0' && ch <= '9') return 0.55;
  return 0.56;
};
export const textEm = (text) => [...text].reduce((sum, ch) => sum + charEm(ch), 0);

// 超出宽度时截断并加省略号
const fitText = (value, maxEm) => {
  const text = cleanText(value);
  if (textEm(text) <= maxEm) return text;
  let out = '';
  let width = 0;
  for (const ch of text) {
    width += charEm(ch);
    if (width > maxEm - 1) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
};

const TITLE_W = 1000;
const BREAK_AFTER = /[，：；！？、。】）\s]/;

// 可以断行的位置。只在词与词之间断，不把一个词拆成两行
const breakPoints = (text) => {
  const points = [];
  for (const part of new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)) {
    if (part.index > 0) points.push({ index: part.index, afterPunctuation: BREAK_AFTER.test(text[part.index - 1]) });
  }
  return points;
};

// 标题排版：
// 一行放得下就放一行（84px 起，最小缩到 56px）；
// 放不下就折成两行，断在最靠近中间的词边界上，标点后面优先；
// 两行也放不下时用 50px，交给排版引擎自己折，最多三行。
export const layoutTitle = (value, maxWidth = TITLE_W) => {
  const text = cleanText(value) || '来塔API';
  const em = textEm(text);
  const oneLine = Math.floor(maxWidth / em);
  if (oneLine >= 56) return { size: Math.min(84, oneLine), lines: [text] };

  const size = em * 58 <= maxWidth * 1.9 ? 58 : 50;
  const total = em * size;
  let best = null;
  for (const point of breakPoints(text)) {
    const a = text.slice(0, point.index).trim();
    const b = text.slice(point.index).trim();
    if (!a || !b) continue;
    const widthA = textEm(a) * size;
    if (widthA > maxWidth || textEm(b) * size > maxWidth) continue;
    const score = Math.abs(widthA - total / 2) + (point.afterPunctuation ? 0 : total * 0.12);
    if (!best || score < best.score) best = { a, b, score };
  }
  return best ? { size, lines: [best.a, best.b] } : { size: 50, lines: [text], wrap: true };
};

/* ---------- satori 节点 ---------- */

// satori 要求有多个子节点的容器显式声明 flex，所以这里统一默认 flex
const el = (style, ...children) => ({
  type: 'div',
  props: {
    style: { display: 'flex', boxSizing: 'border-box', ...style },
    children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false && child !== ''),
  },
});
const img = (src, size, radius) => ({ type: 'img', props: { src, width: size, height: size, style: { borderRadius: radius } } });
const dot = (color, size = 11, radius = 3) => el({ width: size, height: size, borderRadius: radius, backgroundColor: color, flexShrink: 0 });
const gradientText = (from, to) => ({ backgroundImage: `linear-gradient(90deg, ${from}, ${to})`, backgroundClip: 'text', color: 'transparent' });
const subline = (text) => el({ display: 'block', textWrap: 'balance', marginTop: 20, fontSize: 29, lineHeight: 1.5, color: SUB, maxWidth: 980 }, text);

const titleBlock = (value) => {
  const { size, lines, wrap } = layoutTitle(value);
  const base = { fontSize: size, fontWeight: 700, lineHeight: 1.24 };
  if (lines.length > 1) return el({ ...base, flexDirection: 'column' }, lines.map((line) => el({ whiteSpace: 'nowrap' }, line)));
  if (wrap) return el({ ...base, display: 'block', lineClamp: 3, textWrap: 'balance', maxWidth: 1010 }, lines[0]);
  return el({ ...base, whiteSpace: 'nowrap' }, lines[0]);
};

const frame = ({ site, accent, tag, main, footLeft, footRight, logo }) =>
  el(
    { width: CARD_W, height: CARD_H, flexDirection: 'column', padding: '52px 64px 58px', color: INK, fontFamily: SANS },
    el(
      { alignItems: 'center', justifyContent: 'space-between', height: 56 },
      el({ alignItems: 'center', fontSize: 32, fontWeight: 700 }, img(logo, 54, 13), el({ marginLeft: 16 }, site)),
      el(
        { alignItems: 'center', fontSize: 25, color: '#d6dae4', padding: '7px 20px 8px 16px', border: `1.5px solid ${LINE}`, borderRadius: 99, backgroundColor: PANEL },
        dot(accent, 12, 6),
        el({ marginLeft: 12 }, fitText(tag, 16)),
      ),
    ),
    el({ flex: 1, alignItems: 'center' }, el({ flexDirection: 'column', flex: 1 }, main)),
    el(
      { alignItems: 'flex-end', justifyContent: 'space-between', fontSize: 25, color: SUB, height: 34 },
      el({}, footLeft || ''),
      el({ fontFamily: MONO, color: '#dfe3ec' }, footRight),
    ),
  );

const chip = (label, color) =>
  el(
    { alignItems: 'center', height: 52, padding: '0 22px', marginRight: 12, marginTop: 12, fontSize: 26, border: `1.5px solid ${LINE}`, borderRadius: 99, backgroundColor: PANEL },
    color ? dot(color, 11, 6) : null,
    el({ marginLeft: color ? 11 : 0 }, fitText(label, 8)),
  );

/* ---------- 各种卡片 ----------
 * 卡片数据都带这几项：site 站点名、blog 博客名、host 右下角显示的网址。
 *   home     博客首页：{ desc, chips: [{ label, color }] }
 *   section  分类、标签、归档等列表页：{ heading, desc, color? }
 *   post     文章：{ title, category, color, date, minutes }
 *   square   微信、QQ 用的方形小图：{ tagline }
 */
const TEMPLATES = {
  home: (card, assets) => ({
    ac: GREEN, ac2: SKY,
    node: frame({
      site: card.site, accent: GREEN, tag: card.blog, logo: assets.logoSmall, footRight: card.host,
      main: [
        el({ fontSize: 80, fontWeight: 700, lineHeight: 1.15, alignItems: 'baseline' }, card.site, el({ marginLeft: 22, ...gradientText(GREEN, SKY) }, card.blog)),
        card.desc ? subline(fitText(card.desc, 62)) : null,
        card.chips?.length ? el({ flexWrap: 'wrap', marginTop: 18 }, card.chips.slice(0, 6).map((item) => chip(item.label, item.color))) : null,
      ],
    }),
  }),

  section: (card, assets) => ({
    ac: card.color || GREEN, ac2: card.color === SKY ? GREEN : SKY,
    node: frame({
      site: card.site, accent: card.color || GREEN, tag: card.blog, logo: assets.logoSmall, footRight: card.host,
      main: [titleBlock(card.heading), card.desc ? subline(fitText(card.desc, 62)) : null],
    }),
  }),

  post: (card, assets) => ({
    ac: card.color || GREEN, ac2: card.color === SKY ? GREEN : SKY,
    node: frame({
      site: card.site, accent: card.color || GREEN, tag: card.category ? `${card.blog} · ${card.category}` : card.blog, logo: assets.logoSmall,
      footLeft: [card.date, card.minutes ? `约 ${card.minutes} 分钟读完` : ''].filter(Boolean).join(' · '),
      footRight: card.host,
      main: [titleBlock(card.title)],
    }),
  }),

  square: (card, assets) => ({
    ac: GREEN, ac2: SKY, width: SQUARE,
    node: el(
      { width: SQUARE, height: SQUARE, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: INK, fontFamily: SANS },
      img(assets.logoLarge, 250, 56),
      el({ marginTop: 38, fontSize: 88, fontWeight: 700, lineHeight: 1.1 }, card.site),
      card.tagline ? el({ marginTop: 12, fontSize: 36, color: SUB }, fitText(card.tagline, 15)) : null,
    ),
  }),
};

/* ---------- 背景 ---------- */

const backdrop = ({ ac, ac2, width = CARD_W }) => {
  const h = CARD_H;
  const glow = (id, cx, cy, rx, ry, color, opacity) =>
    `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${rx}" gradientTransform="translate(0 ${cy}) scale(1 ${(ry / rx).toFixed(4)}) translate(0 ${-cy})">` +
    `<stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="0.7" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  return (
    `<defs>` +
    `<pattern id="og-grid" width="60" height="60" patternUnits="userSpaceOnUse" x="-1" y="29"><path d="M60 0.5H0.5V60" fill="none" stroke="#ffffff" stroke-opacity="0.04" stroke-width="1"/></pattern>` +
    `<radialGradient id="og-fade" gradientUnits="userSpaceOnUse" cx="${width * 0.78}" cy="189" r="900" gradientTransform="translate(0 189) scale(1 0.5778) translate(0 -189)">` +
    `<stop offset="0.2" stop-color="#fff" stop-opacity="1"/><stop offset="0.75" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
    `<mask id="og-mask"><rect width="${width}" height="${h}" fill="url(#og-fade)"/></mask>` +
    glow('og-glow1', width * 0.88, 38, 560, 380, ac, 0.22) +
    glow('og-glow2', width * 0.04, 655, 460, 320, ac2, 0.13) +
    `<linearGradient id="og-bar" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${ac}"/><stop offset="1" stop-color="${ac2}"/></linearGradient>` +
    `</defs>` +
    `<rect width="${width}" height="${h}" fill="#0b0c10"/>` +
    `<rect width="${width}" height="${h}" fill="url(#og-grid)" mask="url(#og-mask)"/>` +
    `<rect width="${width}" height="${h}" fill="url(#og-glow1)"/>` +
    `<rect width="${width}" height="${h}" fill="url(#og-glow2)"/>` +
    `<rect x="0" y="${h - 10}" width="${width}" height="10" fill="url(#og-bar)"/>`
  );
};

/* ---------- 输出 ---------- */

const ASSET_DIR = fileURLToPath(new URL('./og-assets/', import.meta.url));
let assets = null;
const loadAssets = () => {
  if (assets) return assets;
  const read = (name) => readFileSync(path.join(ASSET_DIR, name));
  const font = (file, name, weight) => ({ name, weight, style: 'normal', data: read(file) });
  assets = {
    fonts: [
      font('noto-sans-sc-400.woff', SANS, 400),
      font('noto-sans-sc-700.woff', SANS, 700),
      font('jetbrains-mono-400.woff', MONO, 400),
    ],
    logoSmall: `data:image/png;base64,${read('logo-108.png').toString('base64')}`,
    logoLarge: `data:image/jpeg;base64,${read('logo-500.jpg').toString('base64')}`,
  };
  return assets;
};

// 卡片内容的指纹：内容或版式一变就变，放在图片地址后面当版本号
export const cardVersion = (card) => createHash('sha1').update(`${TEMPLATE_VERSION}:${JSON.stringify(card)}`).digest('hex').slice(0, 10);

export async function renderCard(card) {
  const template = TEMPLATES[card.kind];
  if (!template) throw new Error(`没有「${card.kind}」这种分享卡片`);
  const { node, width = CARD_W, ...look } = template(card, loadAssets());
  const svg = await satori(node, { width, height: CARD_H, fonts: loadAssets().fonts });
  return sharp(Buffer.from(svg.replace(/^(<svg[^>]*>)/, `$1${backdrop({ ...look, width })}`))).png({ compressionLevel: 9 }).toBuffer();
}

/**
 * 把一批卡片画成图片文件。
 * @param jobs     Map：文件名（不带扩展名）→ 卡片数据
 * @param outDir   输出目录
 * @param cacheDir 画过的图存在这里，内容没变的下次直接用，不重画
 */
export async function writeCards(jobs, outDir, cacheDir) {
  await mkdir(outDir, { recursive: true });
  await mkdir(cacheDir, { recursive: true });
  const queue = [...jobs.entries()];
  let drawn = 0;
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [name, card] = job;
      const cached = path.join(cacheDir, `${cardVersion(card)}.png`);
      let png = await readFile(cached).catch(() => null);
      if (!png) {
        png = await renderCard(card);
        await writeFile(cached, png);
        drawn += 1;
      }
      await writeFile(path.join(outDir, `${name}.png`), png);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return { total: jobs.size, drawn };
}
