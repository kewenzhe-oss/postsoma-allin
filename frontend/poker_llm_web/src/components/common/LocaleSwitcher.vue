<template>
  <button
    type="button"
    class="locale-switcher"
    :aria-label="copy.ariaLabel"
    :title="copy.ariaLabel"
    @click="toggleLocale"
  >
    <svg
      class="locale-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a13.5 13.5 0 0 1 3.6 9 13.5 13.5 0 0 1-3.6 9 13.5 13.5 0 0 1-3.6-9A13.5 13.5 0 0 1 12 3Z" />
    </svg>
    <span class="locale-label" translate="no">{{ copy.label }}</span>
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { isZh, setLocale } from '@/i18n/locale.js'

const copy = computed(() => isZh.value
  ? {
      label: 'EN',
      ariaLabel: 'Switch to English'
    }
  : {
      label: '中文',
      ariaLabel: '切换到简体中文'
    })

const toggleLocale = () => {
  setLocale(isZh.value ? 'en' : 'zh-CN')
}
</script>

<style scoped>
.locale-switcher {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-width: 44px;
  min-height: 44px;
  padding: 0 0.72rem;
  color: var(--text-primary);
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid var(--hairline-border);
  border-radius: var(--radius-pill);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.03em;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.14s var(--ease-apple);
}

.locale-icon {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  color: var(--accent-primary);
}

.locale-label {
  line-height: 1;
}

.locale-switcher:active {
  transform: scale(0.96);
}

@media (hover: hover) {
  .locale-switcher:hover {
    border-color: var(--border-strong);
    background: rgba(255, 255, 255, 0.09);
  }
}

.locale-switcher:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .locale-switcher {
    transition: none;
  }
}
</style>
