// 博客的全部可调配置都在这里
export default {
  // 网站主域名（不带结尾斜杠）。用于 canonical、sitemap、RSS 里的完整网址。
  // 也可以在 GitHub 仓库的 Variables 里设置 SITE_URL 覆盖。
  siteUrl: process.env.SITE_URL || 'https://callyouai.com',
  // 博客挂在主站的哪个路径下
  basePath: '/blog',

  siteName: '来塔API',
  blogTitle: '博客',
  blogDescription: '来塔API 的产品公告、接入教程和模型动态。',
  // 一句话介绍，显示在微信、QQ 分享用的方形小图上
  siteTagline: '统一大模型 API 服务',
  footerText: '© {year} 来塔API（原 LetAiCode）',

  // 列表每页文章数
  pageSize: 10,

  // 顶部导航（指向主站的页面）
  nav: [
    { label: '首页', href: '/' },
    { label: '模型与定价', href: '/model-pricing' },
    { label: '使用文档', href: '/docs' },
  ],
  loginUrl: '/login',
  registerUrl: '/register',

  // 侧栏和文末的注册入口
  cta: {
    title: '开始使用来塔API',
    text: '注册账号，创建 API Key，按文档配置好就能用。',
    button: '免费注册',
  },

  // 分类：文章头部的 category 必须是这里的 name 之一。
  // slug 用在网址里，tint 是这个分类的颜色。
  // icon 是左栏里的图标，可选 megaphone、book、cpu、bulb、folder，不写就用 folder。
  categories: [
    { name: '公告', slug: 'announcements', icon: 'megaphone', tint: '#34d399', description: '产品更新、规则调整和重要通知。' },
    { name: '教程', slug: 'tutorials', icon: 'book', tint: '#38bdf8', description: '各类工具的接入方法和功能用法。' },
    { name: '模型动态', slug: 'models', icon: 'cpu', tint: '#fbbf24', description: '新模型上线、价格变化和选型建议。' },
    { name: '使用技巧', slug: 'tips', icon: 'bulb', tint: '#a5b4fc', description: '省用量、提效率的实用经验。' },
  ],

  // 博客开关：主站后台「系统配置 → 博客」可以随时开启或关闭博客。
  // 页面打开时会问主站这个接口；博客关闭时把普通访客带回主站首页，管理员登录后仍可查看。
  // 留空则不做检查，博客始终对所有人可见。
  accessApi: '/api/notifications/blog-access',
  // 主站保存登录信息的 localStorage 键，用来让主站识别管理员
  mainSiteAuthKey: 'letaicode_token',

  // 访客没选过主题时显示哪一种：'light' 浅色或 'dark' 深色
  defaultTheme: 'light',
  // 主站保存主题（深色/浅色）的 localStorage 键。访客在主站选过主题的话，博客跟随它
  mainSiteThemeKey: 'letaicode_sidebar_collapsed',
};
