// 主题独有配置
import { getThemeConfig } from '@sugarat/theme/node'
import { BLOG_ASSET_BASE } from './configs/constants.ts'

// 开启RSS支持（RSS配置）
// import type { Theme } from '@sugarat/theme'

// 所有配置项，详见文档: https://theme.sugarat.top/
const blogTheme = getThemeConfig({
  // 开启RSS支持
  // RSS,

  // markdown 图表支持（会增加一定的构建耗时）
  mermaid: true,

  home: {
    name: "别来无恙",
    motto: "每天更新自己，慢慢理解世界",
    analysis: {
      articles: {
        title: ['博客文章'],
      },
    },
  },
  article: {
    /**
     * 是否展示文章的预计阅读时间
     */
    readingTime: true,
    /**
     * 阅读时间分析展示位置
     */
    readingTimePosition: 'inline',
    hiddenCover: true,
    // [TODO]: 动态展示隐藏内容
    analyzeTitles: {},
  },
  imageStyle: {
    coverPreview: {
      rule: BLOG_ASSET_BASE,
      // 七牛云图片处理：已压缩的 -to.webp 换成更小的 -to240.webp；原图（jpg/png/webp）直接追加 -to240.webp
      replace: (url) => {
        return url.replace(/-to\.webp$/, '').replace(/(\.(jpg|jpeg|png|webp))(\?.*)?$/, '$1-to240.webp$3')
      }
    }
  },
  coverRule: [
    { element: 'img-auto-parallax', attr: 'src' }
  ],
  // 主题色修改
  themeColor: 'el-blue',

  // 文章默认作者
  author: 'peigoz',
  recommend: false,
  buttonAfterArticle: {
    openTitle: '赞赏',
    closeTitle: '下次一定',
    content: `<img src="${BLOG_ASSET_BASE}/qrcode-wechat.png-to.webp">`,
    icon: 'wechatPay',
  },
  authorList: [
    {
      nickname: 'peigoz',
      url: '/about.html',
      des: '每天更新自己，慢慢理解世界',
    },
  ],

  // 评论系统配置
  comment: {
    type: 'giscus',
    options: {
      repo: 'peigoz/peigoz.github.io',
      repoId: 'MDEwOlJlcG9zaXRvcnkzMzAyMzI2NTQ=',
      category: 'Announcements',
      categoryId: 'DIC_kwDOE67zTs4Cge7H',
      inputPosition: 'top',
      loading: 'lazy',
    },
    mobileMinify: true,
  },

  // 友链
  friend: [
    // {
    //   nickname: '粥里有勺糖',
    //   des: '你的指尖用于改变世界的力量',
    //   avatar:
    //     'https://img.cdn.sugarat.top/mdImg/MTY3NDk5NTE2NzAzMA==674995167030',
    //   url: 'https://sugarat.top',
    // },
  ],

  // 页脚
  footer: {
    version: false,
    icpRecord: {
      name: '粤ICP备19037674号',
      link: 'https://beian.miit.gov.cn/',
    },
    // securityRecord: {
    //   name: '公网安备xxxxx',
    //   link: 'https://www.beian.gov.cn/portal/index.do'
    // },
  },

  // 公告
  // popover: {
  //   title: '公告',
  //   body: [
  //     {
  //       type: 'title',
  //       content: '如果你也喜欢前端',
  //       style: 'text-align: center;',
  //     },
  //     {
  //       type: 'title',
  //       content: '欢迎加入QQ交流群 🎉🎉🎉',
  //       style: 'text-align: center;',
  //     },
  //     {
  //       type: 'text',
  //       content: 'QQ 群 ：512250251',
  //       style: 'text-align: center;',
  //     },
  //   ],
  //   duration: 0,
  //   twinkle: false,
  // },
})

export { blogTheme }
