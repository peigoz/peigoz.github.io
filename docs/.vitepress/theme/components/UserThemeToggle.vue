<template>
  <!-- 外层容器对应导航栏的「一栏」，分隔竖线画在它的 ::before 上；首页不显示 -->
  <div v-if="isArticle" class="user-theme-nav">
    <button
      class="user-theme-toggle"
      :class="{ 'is-on': enabled }"
      type="button"
      :title="enabled ? '切换为默认主题' : '切换为彩虹主题'"
      :aria-label="enabled ? '切换为默认主题' : '切换为彩虹主题'"
      :aria-pressed="enabled"
      @click="toggle"
    >
      <!-- Material Design palette 图标（Apache 2.0） -->
      <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
        <path
          d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"
        />
      </svg>
    </button>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useData } from 'vitepress'

// user-theme.scss 的全部规则挂在 html.user-theme 下，
// 首屏状态由 config.mts 的 head 内联脚本恢复，这里只负责切换与持久化
const enabled = ref(
  typeof document !== 'undefined' && document.documentElement.classList.contains('user-theme')
)

// 只在文章阅读页显示（首页 layout: home，文章页无 layout 键）
const { frontmatter } = useData()
const isArticle = computed(() => frontmatter.value.layout !== 'home')

function toggle() {
  enabled.value = !enabled.value
  document.documentElement.classList.toggle('user-theme', enabled.value)
  localStorage.setItem('user-theme', enabled.value ? 'on' : 'off')
}
</script>

<style scoped>
/* 栏目容器：复刻 VPNavBar 里 .translations + .appearance::before 的分隔竖线节奏 */
.user-theme-nav {
  display: flex;
  align-items: center;
}

.user-theme-nav::before {
  margin-left: 8px;
  margin-right: 8px;
  width: 1px;
  height: 24px;
  background-color: var(--vp-c-divider);
  content: '';
}

.user-theme-toggle {
  border-radius: 50%;
  border: 1px solid var(--vp-input-border-color);
  transition: color 0.5s, border-color 0.25s;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  background: transparent;
  color: var(--vp-c-text-2);
  cursor: pointer;
}

.user-theme-toggle:hover {
  transition: color 0.25s, border-color 0.25s;
  color: var(--vp-c-text-1);
  border-color: var(--vp-c-brand-1);
}

/* 开启时 brand-1 一定是本文件覆盖后的可读淡蓝 */
.user-theme-toggle.is-on {
  color: var(--vp-c-brand-1);
}
</style>
