<script setup>
import PokerMascot from '@/components/common/PokerMascot.vue'
import { computed } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { useRoute } from 'vue-router'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import { isZh, locale } from '@/i18n/locale.js'
import { getPageSeo } from '@/seo/siteMetadata.js'
import { usePageSeo } from '@/composables/usePageSeo.js'

const route = useRoute()
const showAppLocaleSwitcher = computed(() => route.name !== 'Room')
const pageSeo = computed(() => getPageSeo({ routeName: route.name, locale: locale.value }))
const utilityLink = computed(() => route.name === 'About'
  ? { to: '/', label: isZh.value ? '首页' : 'Home' }
  : { to: '/about', label: isZh.value ? '方法与边界' : 'Method & limits' })

usePageSeo(pageSeo)
</script>

<template>
  <div class="app-container">
    <a class="skip-link" href="#main-content">
      {{ isZh ? '跳至主内容' : 'Skip to main content' }}
    </a>
    <nav v-if="showAppLocaleSwitcher" class="app-top-bar" :aria-label="isZh ? '主导航' : 'Primary navigation'">
      <div class="app-top-bar-inner">
        <RouterLink class="app-brand-pill" to="/" translate="no">
          <img src="/favicon.svg?v=2" width="22" height="22" alt="" aria-hidden="true" />
          <span>POSTSOMA · ALLIN</span>
        </RouterLink>
        <div class="app-nav-actions">
          <RouterLink class="app-utility-link" :to="utilityLink.to">
            {{ utilityLink.label }}
          </RouterLink>
          <LocaleSwitcher />
        </div>
      </div>
    </nav>
    <RouterView />
    <PokerMascot v-if="route.name === 'Home'" />
  </div>
</template>

<style>
.app-container {
  min-height: 100vh;
  overflow-x: hidden;
}

.app-top-bar {
  position: fixed;
  top: 0;
  inset-inline: 0;
  z-index: var(--z-nav);
  padding: env(safe-area-inset-top) max(16px, env(safe-area-inset-right)) 0 max(16px, env(safe-area-inset-left));
  background: var(--material-bar);
  backdrop-filter: var(--blur-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  border-bottom: 1px solid var(--hairline-border);
  box-shadow: var(--specular-top);
}

.app-top-bar-inner {
  max-width: 1080px;
  margin: 0 auto;
  min-height: 54px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.app-brand-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 44px;
  color: var(--text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-caps);
  text-decoration: none;
  white-space: nowrap;
}

.app-brand-pill img {
  width: 22px;
  height: 22px;
  object-fit: contain;
}

.app-nav-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.app-utility-link {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  padding: 0 0.78rem;
  color: var(--text-secondary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  text-decoration: none;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid var(--hairline-border);
  border-radius: var(--radius-pill);
  white-space: nowrap;
}

.app-utility-link:hover {
  color: var(--accent-primary-strong);
  border-color: var(--border-strong);
}

.app-utility-link:focus-visible,
.app-brand-pill:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 3px;
}

@media (max-width: 520px) {
  .app-top-bar {
    padding-inline: max(10px, env(safe-area-inset-right)) max(10px, env(safe-area-inset-left));
  }
  .app-brand-pill span {
    display: none;
  }
  .app-utility-link {
    padding: 0 0.65rem;
    font-size: var(--text-xs);
  }
}

/* 全局过渡动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 页面切换动画 */
.page-enter-active,
.page-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.page-enter-from {
  opacity: 0;
  transform: translateX(30px);
}

.page-leave-to {
  opacity: 0;
  transform: translateX(-30px);
}

@media (prefers-reduced-motion: reduce) {
  .fade-enter-active,
  .fade-leave-active,
  .page-enter-active,
  .page-leave-active {
    transition: none;
  }

  .page-enter-from,
  .page-leave-to {
    transform: none;
  }
}

/* Element Plus 样式优化 */
.el-message {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15) !important;
}






/* 优化滑块样式 */
.el-slider__runway {
  background-color: rgba(255, 255, 255, 0.14) !important;
}

.el-slider__bar {
  background: linear-gradient(90deg, var(--accent-primary-strong) 0%, var(--accent-primary) 100%) !important;
}

.el-slider__button {
  border: 2px solid var(--accent-primary) !important;
}

/* 优化折叠面板样式 */
.el-collapse {
  border: none !important;
}

.el-collapse-item__header {
  font-weight: 500 !important;
}



</style>
