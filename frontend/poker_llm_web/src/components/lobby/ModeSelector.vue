<template>
  <div class="mode-selector" :class="{ compact }">
    <button type="button" class="mode-card hvh-card" :aria-label="copy.friendAria" @click="$emit('select-mode', 'hvh')">
      <div class="card-content">
        <div class="icon-wrapper">
          <span class="mode-icon">2P</span>
        </div>
        <span class="mode-kicker">{{ copy.friendKicker }}</span>
        <span class="mode-title" role="heading" :aria-level="headingLevel">{{ copy.friendTitle }}</span>
        <p>{{ copy.friendDetail }}</p>
        <span class="mode-cta">{{ copy.friendCta }}</span>
      </div>
    </button>

    <button type="button" class="mode-card ai-card" :aria-label="copy.aiAria" @click="$emit('select-mode', 'hva')">
      <div class="card-content">
        <div class="icon-wrapper ai-icon">
          <span class="mode-icon">AI</span>
        </div>
        <span class="mode-kicker">{{ copy.aiKicker }}</span>
        <span class="mode-title" role="heading" :aria-level="headingLevel">{{ copy.aiTitle }} <span class="beta-badge">BYOK</span></span>
        <p>{{ copy.aiDetail }}</p>
        <span class="mode-cta">{{ copy.aiCta }}</span>
      </div>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { isZh } from '@/i18n/locale.js'

defineProps({
  compact: {
    type: Boolean,
    default: false
  },
  headingLevel: {
    type: Number,
    default: 3,
    validator: (value) => [3, 4, 5].includes(value)
  }
})

defineEmits(['select-mode'])

const copy = computed(() => isZh.value
  ? {
      friendAria: '打开私人房间设置',
      friendKicker: '私人双人桌',
      friendTitle: '和朋友对局',
      friendDetail: '创建房间分享链接，在真实牌局中演练五问思考。',
      friendCta: '创建或加入房间',
      aiAria: '打开自带 API 密钥（BYOK）AI 对局设置',
      aiKicker: '自备 API 密钥',
      aiTitle: '和自己的 AI 对局',
      aiDetail: '填入端点与模型密钥，随时单挑实验并复盘 AI 思路。',
      aiCta: '配置并开始'
    }
  : {
      friendAria: 'Open private room setup',
      friendKicker: 'PRIVATE 1V1 TABLE',
      friendTitle: 'Play with a Friend',
      friendDetail: 'Create a private room, share the link, and practice the five questions live.',
      friendCta: 'Host or join',
      aiAria: 'Open Bring Your Own API Key (BYOK) AI match setup',
      aiKicker: 'BRING YOUR OWN KEY',
      aiTitle: 'Practice with your AI',
      aiDetail: 'Connect your own endpoint and model key to play heads-up and review AI notes.',
      aiCta: 'Set up AI match'
    })
</script>

<style scoped>
.mode-selector {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  justify-content: center;
  gap: clamp(1rem, 3vw, 1.25rem);
  max-width: 920px;
  margin: 0 auto;
  width: 100%;
}

.mode-card {
  min-height: 220px;
  background:
    linear-gradient(180deg, rgba(217, 173, 88, 0.08), rgba(255, 255, 255, 0.018)),
    var(--bg-panel-solid);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-xl);
  padding: clamp(1.2rem, 3vw, 1.6rem);
  cursor: pointer;
  transition: transform 0.2s var(--ease-apple), border-color 0.2s ease, box-shadow 0.2s ease;
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  position: relative;
  overflow: hidden;
  color: inherit;
  touch-action: manipulation;
}

.mode-card::before {
  content: '';
  position: absolute;
  inset: auto -20% -55% -20%;
  height: 70%;
  background: radial-gradient(ellipse at center, rgba(217, 173, 88, 0.16), transparent 62%);
  transition: transform 0.35s ease, opacity 0.35s ease;
  opacity: 0.75;
}

.mode-card:active:not(:disabled) {
  transform: scale(0.985);
}

@media (hover: hover) and (pointer: fine) {
  .mode-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--specular-top), var(--shadow-lg);
    border-color: var(--border-strong);
  }

  .mode-card:hover::before {
    transform: translateY(-4px);
    opacity: 1;
  }

  .hvh-card:hover {
    border-color: rgba(180, 69, 63, 0.42);
  }

  .ai-card:hover {
    border-color: rgba(217, 173, 88, 0.42);
  }
}

.hvh-card::before {
  background: radial-gradient(ellipse at center, rgba(101, 28, 32, 0.3), transparent 62%);
}

.ai-card::before {
  background: radial-gradient(ellipse at center, rgba(217, 173, 88, 0.2), transparent 62%);
}

.card-content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  min-height: 100%;
  width: 100%;
  flex: 1;
}

.icon-wrapper {
  width: 52px;
  height: 52px;
  background: rgba(255, 255, 255, 0.07);
  border-radius: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 0 1rem;
  border: 1px solid var(--border-subtle);
  transition: transform 0.3s ease;
}

.mode-card:hover .icon-wrapper {
  transform: translateY(-2px) rotate(-2deg);
  background: rgba(255, 255, 255, 0.1);
}

.mode-icon {
  color: var(--text-primary);
  font-size: var(--text-lg);
  font-weight: 700;
  letter-spacing: 0.04em;
}

.mode-kicker {
  color: var(--text-tertiary);
  font-size: var(--font-size-meta);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: var(--tracking-caps);
  margin-bottom: 0.45rem;
}

.mode-title {
  font-size: clamp(1.45rem, 3vw, 1.75rem);
  color: var(--text-primary);
  margin: 0 0 0.85rem 0;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.5rem;
  flex-wrap: wrap;
}

p {
  color: var(--text-secondary);
  line-height: 1.6;
  margin: 0;
  font-size: var(--text-base);
  max-width: 30ch;
}

.beta-badge {
  font-size: var(--text-xs);
  background: rgba(217, 173, 88, 0.12);
  color: var(--accent-turn);
  padding: 0.22rem 0.5rem;
  border-radius: var(--radius-pill);
  font-weight: 700;
  vertical-align: middle;
  border: 1px solid rgba(217, 173, 88, 0.26);
}

.mode-cta {
  margin-top: auto;
  color: var(--text-primary);
  font-size: var(--text-base);
  font-weight: 700;
  padding-top: 1.35rem;
}

.mode-selector.compact .mode-card {
  min-height: 188px;
  padding: 1rem;
}

.mode-selector.compact .icon-wrapper {
  width: 44px;
  height: 44px;
  margin-bottom: 0.75rem;
  border-radius: 12px;
}

.mode-selector.compact .mode-icon {
  font-size: var(--text-base);
}

.mode-selector.compact .mode-title {
  margin-bottom: 0.6rem;
  font-size: var(--text-lg);
}

.mode-selector.compact p {
  max-width: none;
  font-size: var(--text-sm);
  line-height: 1.5;
}

.mode-selector.compact .mode-cta {
  padding-top: 0.9rem;
  font-size: var(--text-sm);
}

@media (max-width: 760px) {
  .mode-selector {
    grid-template-columns: 1fr;
  }

  .mode-card {
    min-height: 200px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mode-card,
  .mode-card::before,
  .icon-wrapper {
    transition: none;
  }

  .mode-card:hover,
  .mode-card:hover::before,
  .mode-card:hover .icon-wrapper {
    transform: none;
  }
}
</style>
