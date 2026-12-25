import { h } from 'vue'
import BlogTheme from '@sugarat/theme'
import type {EnhanceAppContext} from 'vitepress'
import XmindViewer from './components/XmindViewer.vue'
import UserThemeToggle from './components/UserThemeToggle.vue'
import "vitepress-markdown-timeline/dist/theme/index.css";

// 自定义样式重载
import './style.scss'

// 自定义主题色与正文样式重载（淡蓝柔和主题，浅色/深色两套配色）
// 全部规则挂在 html.user-theme 下，由导航栏按钮整体启停
import './user-theme.scss'

export default {
  ...BlogTheme,
  // 在黑白模式切换按钮旁注入「切换主题」按钮
  Layout: () =>
    h(BlogTheme.Layout!, null, {
      'nav-bar-content-after': () => h(UserThemeToggle)
    }),
  enhanceApp(ctx: EnhanceAppContext) {
    // 保留主题自带的 enhanceApp 逻辑（注册 UserWorksPage、ProductCard 等）
    BlogTheme.enhanceApp?.(ctx)
    // 注册 XMind 思维导图嵌入组件，文章中通过 <XmindViewer url="..." /> 使用
    ctx.app.component('XmindViewer', XmindViewer)
    // 注册 <img-auto-parallax> WebComponent，仅客户端加载（define 内部依赖 HTMLElement，SSR 下会报错）
    if (typeof window !== 'undefined') {
      import('img-auto-parallax/define')
    }
  },
}
