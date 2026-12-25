<template>
  <div class="community-area" role="group" :aria-label="communityAriaLabel">
    <!-- Stage label -->
    <div
      class="stage-label"
      v-if="stage"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {{ stageLabel }}
    </div>

    <!-- Pot display -->
    <div class="pot-container">
      <div class="pot-label">{{ isZh ? '底池' : 'POT' }}</div>
      <div class="pot-value">
        <span class="chip-dot">●</span>
        {{ pot }}
      </div>
    </div>

    <!-- 5 community card slots -->
    <div class="cards-row" role="group" :aria-label="dealtCardsLabel">
      <template v-for="i in 5" :key="i">
        <CardView
          v-if="cards[i - 1]"
          :cardStr="cards[i - 1]"
          :visible="true"
          :highlighted="isCardHighlighted(cards[i - 1])"
          class="community-card"
        />
        <div v-else class="card-placeholder" aria-hidden="true"></div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { isZh } from '@/i18n/locale.js'
import CardView from './CardView.vue'
import { normalizeCard } from '@/utils/cardFormat'

const props = defineProps({
  cards: {
    type: Array,
    default: () => []
  },
  pot: {
    type: Number,
    default: 0
  },
  stage: {
    type: String,
    default: null
  },
  /** Last awarded pot from hand_finished event — shown after pot resets to 0 */
  awardedPot: {
    type: Number,
    default: null
  },
  /** Cards to highlight as part of winning combination */
  highlightCards: {
    type: Array,
    default: () => []
  }
})

const isCardHighlighted = (cardStr) => {
  if (!props.highlightCards || props.highlightCards.length === 0 || !cardStr) return false
  const norm = normalizeCard(cardStr)
  if (!norm.valid) return false
  return props.highlightCards.some(hc => {
    const hNorm = normalizeCard(hc)
    return hNorm.valid && hNorm.code === norm.code
  })
}

const stageLabel = computed(() => {
  if (!props.stage) return ''
  const labels = {preflop:'翻前',flop:'翻牌',turn:'转牌',river:'河牌',showdown:'摊牌'}
  return isZh.value ? (labels[props.stage] || props.stage) : props.stage.charAt(0).toUpperCase() + props.stage.slice(1)
})

const dealtCount = computed(() => Math.min(5, Array.isArray(props.cards) ? props.cards.length : 0))
const communityAriaLabel = computed(() => (
  isZh.value ? '公共牌区域' : 'Community cards'
))
const dealtCardsLabel = computed(() => (
  isZh.value
    ? `已发出的公共牌 ${dealtCount.value} 张，共 5 个位置`
    : `${dealtCount.value} community cards dealt out of 5`
))
</script>

<style scoped>
.community-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.8rem;
}

.stage-label {
  font-size: var(--font-size-meta);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  color: var(--text-secondary);
  background-color: rgba(0, 0, 0, 0.28);
  padding: 0.22rem 0.7rem;
  border-radius: var(--radius-pill);
}

.pot-container {
  background-color: rgba(0, 0, 0, 0.34);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  padding: 0.45rem 1.25rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  backdrop-filter: blur(4px);
}

.pot-label {
  font-size: var(--text-xs);
  color: var(--text-secondary);
  letter-spacing: var(--tracking-caps);
  font-weight: 600;
}

.pot-value {
  color: var(--accent-turn);
  font-size: clamp(1.15rem, 2.5vw, 1.45rem);
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 5px;
}

.chip-dot {
  font-size: var(--text-xs);
}

/* 5-card row */
.cards-row {
  display: flex;
  gap: clamp(5px, 1vw, 10px);
  align-items: center;
}

.card-placeholder {
  width: clamp(46px, 7vw, 62px);
  aspect-ratio: 5 / 7;
  border-radius: clamp(6px, 1vw, 9px);
  border: 1px dashed rgba(246, 240, 228, 0.2);
  background-color: rgba(0, 0, 0, 0.15);
}
</style>
