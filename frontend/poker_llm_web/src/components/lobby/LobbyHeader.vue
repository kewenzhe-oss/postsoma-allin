<template>
  <div class="header-section">
    <div class="brand-header-badge">
      <img
        src="/favicon.svg?v=2"
        alt="POSTSOMA · ALLIN"
        class="brand-header-logo"
        width="44"
        height="44"
      />
      <div class="brand-signature" translate="no">POSTSOMA-2050</div>
    </div>
    <div class="eyebrow">{{ headerContent.eyebrow }}</div>
    <h1 class="main-title">{{ headerContent.title }}</h1>
    <p class="subtitle">{{ headerContent.subtitle }}</p>
    
    <!-- Primary learning CTA -->
    <div class="gto-entry-wrapper" v-if="currentMode === 'select'">
      <button type="button" class="gto-entry-btn" @click="$emit('open-ranges')">
        <svg class="gto-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
        {{ copy.primaryCta }}
      </button>
      <button type="button" class="play-jump-btn" @click="$emit('jump-play')">
        {{ copy.jumpPlayCta }}
      </button>
    </div>

    <transition name="fade">
      <div v-if="currentMode !== 'select'" class="mode-navigation">
        <button
          type="button"
          class="back-btn"
          @click="$emit('back')"
        >
          <svg class="back-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
          {{ copy.back }}
        </button>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { isZh } from '@/i18n/locale.js'

const props = defineProps({
  currentMode: {
    type: String,
    required: true
  }
})

defineEmits(['back', 'open-ranges', 'jump-play'])

const copy = computed(() => isZh.value
  ? {
      primaryCta: '查看五问流程',
      jumpPlayCta: '自由对局（好友 / AI）',
      back: '返回首页'
    }
  : {
      primaryCta: 'Explore the five-question flow',
      jumpPlayCta: 'Free play (Friend / AI)',
      back: 'Back to home'
    })

const headerContent = computed(() => {
  if (props.currentMode === 'hvh') {
    return isZh.value
      ? {
          eyebrow: '应用 · 私人房间',
          title: '和朋友对局',
          subtitle: '把五问带进私人单挑牌桌。这里是自由对局，不提供已验证的训练评分。'
        }
      : {
          eyebrow: 'APPLY · PRIVATE ROOM',
          title: 'Play with a Friend',
          subtitle: 'Take the five questions to a private heads-up table. This is free play with no verified training score.'
        }
  }

  if (props.currentMode === 'hva') {
    return isZh.value
      ? {
          eyebrow: '应用 · BYOK AI',
          title: '和自己的 AI 练习',
          subtitle: '使用自己的 API Key 在 LLM 牌桌中自由实验。AI 不是范围或数学真值的裁判。'
        }
      : {
          eyebrow: 'APPLY · BYOK AI',
          title: 'Practice with your AI',
          subtitle: 'Experiment at an LLM-powered table with your own key. AI does not define range or math truth.'
        }
  }

  return isZh.value
      ? {
        eyebrow: 'ALLIN · 扑克决策思考工具',
        title: '先看懂局面，再寻找答案。',
        subtitle: '围绕手牌、局面、范围、价格、风险五个问题，建立每次决策前的思考习惯。'
      }
      : {
        eyebrow: 'ALLIN · DECISION THINKING TOOL',
        title: 'Understand the spot before searching for an answer.',
        subtitle: 'Use Hand, Context, Range, Price, and Risk to build a repeatable thinking habit before every poker decision.'
      }
})
</script>

<style scoped>
.header-section {
  text-align: center;
  margin: 0 auto clamp(1.35rem, 3vw, 2rem);
  position: relative;
  max-width: 920px;
  z-index: 1;
}

.brand-header-badge {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  margin: 0 auto 0.45rem;
}

.brand-header-logo {
  width: 44px;
  height: 44px;
  object-fit: contain;
  filter: drop-shadow(0 0 14px rgba(212, 165, 74, 0.45));
  transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), filter 0.3s ease;
}

.brand-header-logo:hover {
  transform: scale(1.08) translateY(-1px);
  filter: drop-shadow(0 0 20px rgba(240, 205, 122, 0.65));
}

.brand-signature {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: fit-content;
  margin: 0 auto 0.55rem;
  color: #D4A54A;
  font-family: var(--font-family-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-caps);
  line-height: 1.2;
  text-transform: uppercase;
  white-space: nowrap;
}

.brand-signature::after {
  content: '';
  width: 48px;
  height: 1px;
  margin-top: 0.5rem;
  background: #F0CD7A;
}

.eyebrow {
  color: var(--accent-primary);
  font-size: max(var(--font-size-meta), 11px);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  text-transform: uppercase;
  margin-bottom: 0.7rem;
}

.main-title {
  font-size: var(--text-display);
  color: var(--text-primary);
  margin-bottom: 0.9rem;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.18;
  text-wrap: balance;
}

.subtitle {
  color: var(--text-secondary);
  font-size: clamp(0.95rem, 1.5vw, 1.0625rem);
  line-height: 1.75;
  max-width: 38rem;
  margin: 0 auto;
  text-wrap: pretty;
}

.mode-navigation {
  height: 40px;
  display: flex;
  justify-content: center;
  margin-top: 1rem;
}

@media (max-width: 520px) {
  .main-title {
    font-size: clamp(2rem, 12vw, 3rem);
  }

  .subtitle {
    font-size: var(--text-base);
  }
}

@media (prefers-reduced-motion: reduce) {
  .gto-entry-btn,
  .gto-icon,
  .fade-enter-active,
  .fade-leave-active {
    transition: none;
  }

  .gto-entry-btn:hover,
  .gto-entry-btn:active,
  .gto-entry-btn:hover .gto-icon {
    transform: none;
  }
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0 0.9rem;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--text-secondary);
  font-weight: 700;
  font-size: var(--text-sm);
  min-height: 44px;
  cursor: pointer;
}
.back-icon {
  width: 16px;
  height: 16px;
}
.back-btn:hover {
  color: var(--text-primary);
  background-color: var(--bg-muted);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Primary learning CTA */
.gto-entry-wrapper {
  margin-top: 1.4rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  justify-content: center;
}

.play-jump-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.7rem 1.2rem;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid var(--border-strong);
  color: var(--text-primary);
  font-weight: 700;
  font-size: var(--text-sm);
  letter-spacing: 0.04em;
  transition: transform 0.25s ease, opacity 0.25s ease, background-color 0.25s ease, border-color 0.25s ease, color 0.25s ease, box-shadow 0.25s ease;
}

.play-jump-btn:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary-strong);
  background: rgba(217, 173, 88, 0.1);
  transform: translateY(-2px);
}

.gto-entry-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  background: linear-gradient(180deg, var(--accent-primary-strong), var(--accent-primary));
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: var(--text-inverse);
  font-weight: 700;
  font-size: var(--text-sm);
  padding: 0.7rem 1.25rem;
  min-height: 48px;
  border-radius: var(--radius-pill);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), opacity 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), background-color 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), border-color 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), color 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), box-shadow 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  touch-action: manipulation;
}

.gto-entry-btn:hover {
  background: linear-gradient(180deg, var(--accent-primary-strong), var(--accent-primary));
  border-color: var(--accent-primary);
  transform: translateY(-2px);
  box-shadow: 
    0 8px 24px rgba(0, 0, 0, 0.4),
    0 0 16px rgba(217, 173, 88, 0.16);
  color: var(--text-inverse);
}

.gto-entry-btn:active {
  transform: translateY(-0.5px);
  filter: brightness(0.96);
}

.gto-entry-btn:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: 3px;
}

.gto-icon {
  width: 14px;
  height: 14px;
  opacity: 0.8;
  transition: transform 0.2s ease;
}

.gto-entry-btn:hover .gto-icon {
  opacity: 1;
  transform: rotate(15deg) scale(1.08);
}
</style>
