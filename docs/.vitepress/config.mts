import { defineConfig } from 'vitepress'
// 导入主题的配置
import { blogTheme } from './blog-theme.ts'
import { nav } from './configs/nav.ts'
import { sidebar } from './configs/sidebar.ts'
import { BLOG_ASSET_BASE } from './configs/constants.ts'
import { fmTitlePlugin } from 'vitepress-plugin-frontmatter'
import timeline from "vitepress-markdown-timeline";
import llmstxt from 'vitepress-plugin-llms'
import timeline from 'element-plus/es/components/timeline/index.mjs'
// 如果使用 GitHub/Gitee Pages 等公共平台部署
// 通常需要修改 base 路径，通常为“/仓库名/”
// 如果项目名已经为 name.github.io 域名，则不需要修改！
// const base = process.env.GITHUB_ACTIONS === 'true'
//   ? '/vitepress-blog-sugar-template/'
//   : '/'

// Vitepress 默认配置
// 详见文档：https://vitepress.dev/reference/site-config
export default defineConfig({
  // 继承博客主题(@sugarat/theme)
  extends: blogTheme,
  // base,
  lang: 'zh-cn',
  title: '别来无恙',
  lastUpdated: true,
  // 详见：https://vitepress.dev/zh/reference/site-config#head
  head: [
    // 配置网站的图标（显示在浏览器的 tab 上）
    // ['link', { rel: 'icon', href: `${base}favicon.ico` }], // 修改了 base 这里也需要同步修改
    ['link', { rel: 'icon', href: '/favicon.ico' }],
    [
      'meta', // 移动端禁止用户缩放
      {
        name: 'viewport',
        content:
          'width=device-width,width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no',
      },
    ],
    // 首屏前恢复「淡蓝主题」开关状态（user-theme.scss 全部规则挂在 html.user-theme 下），避免闪烁
    [
      'script',
      {},
      `document.documentElement.classList.toggle('user-theme', localStorage.getItem('user-theme') !== 'off')`,
    ],
    // 百度 sitemap
    [ 'meta', {name: 'baidu-site-verification', content: 'codeva-6sNx91wnES'} ],
    // 搜狗 sitemap
    [ 'meta', {name: 'sogou_site_verification', content: '7a7hhbJpbn'} ],
    // 必应 sitemap
    [ 'meta', {name: 'msvalidate.01', content: '4B1EB3F2DD17ED61B1C728C09A1FBD06'} ],
    ['script', { charset: 'utf-8', src: '/js/disable-user-zoom.js' }], // 移动端,禁止用户缩放,引入你写的js
  ],
  sitemap: {
    hostname: 'https://peigoz.cn',
  },
  // vitepress-plugin-llms: 构建时生成 llms.txt / llms-full.txt,供 LLM 高效读取站点内容
  vite: {
    plugins: [llmstxt()],
    // Vite 5 默认走 Sass legacy JS API，Dart Sass 2.0 将移除，切到 modern-compiler，待 VitePress 2.0 版本移除
    css: {
      preprocessorOptions: {
        scss: { api: 'modern-compiler' },
      },
    },
    // img-auto-parallax 用 new URL('../models/xxx.onnx', import.meta.url) 找模型。
    // 预构建后 import.meta.url 指向 .vitepress/cache/deps，dev 下模型路径 404 回退成
    // index.html（`<!DO` 开头），ONNX 解析报 magic word 错误。排除预构建即可按真实路径解析。
    optimizeDeps: {
      exclude: ['img-auto-parallax', 'img-auto-parallax/define'],
    },
    server:{
      allowedHosts: [".peigoz.cn"]
    }
  },
  themeConfig: {
    // 展示 2,3 级标题在目录中
    outline: {
      level: [2, 3],
      label: '目录',
    },
    // 默认文案修改
    // 黑白模式切换按钮的悬停提示（默认英文 Switch to light/dark theme）
    lightModeSwitchTitle: '切换到浅色模式',
    darkModeSwitchTitle: '切换到深色模式',
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '相关文章',
    lastUpdatedText: '上次更新于',
    docFooter: {
      prev: '上一页',
      next: '下一页',
    },
    // 设置logo
    logo: `${BLOG_ASSET_BASE}/favicon.ico`,

    // editLink: {
    //   pattern:
    //     'https://github.com/ATQQ/sugar-blog/tree/master/packages/blogpress/:path',
    //   text: '去 GitHub 上编辑内容'
    // },
    nav,
    sidebar,
    socialLinks: [
      {
        icon: 'github',
        link: 'https://github.com/peigoz',
      },
    ],
  },
  markdown: {
    // 注意：VitePress 的 extends 合并对函数键是直接覆盖（mergeConfig 中
    // markdown.config 命中 merged[key] = value），自己的 config 会整体顶掉
    // 主题生成的 config（内含 mermaid、tabs、timeline、group-icons 等插件）。
    // 因此必须先手动调用主题的 config，再挂载自有插件。
    config: (...args) => {
      blogTheme.markdown?.config?.(...args)
      args[0].use(fmTitlePlugin)
      args[0].use(timeline)
    },
  },
})
