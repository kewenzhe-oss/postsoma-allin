<template>
  <div class="hand-history-panel">
    <!-- Header with live status and Jump-to-Live prompt -->
    <div v-if="showHeader" class="panel-header" :class="{ 'is-compact': hideTitle }">
      <div class="header-title-row">
        <h4 v-if="!hideTitle">{{ isZh ? '牌局记录' : 'Hand History' }}</h4>
        <span v-else class="history-count">
          {{ isZh ? `共 ${onlineStore.allHands.length} 手` : `${onlineStore.allHands.length} ${onlineStore.allHands.length === 1 ? 'hand' : 'hands'}` }}
        </span>
        <span v-if="onlineStore.activeHand?.status === 'active'" class="live-indicator">
          <span class="pulse-dot"></span> {{ isZh ? '进行中' : 'LIVE' }}
        </span>
      </div>

      <!-- Review Lock Notice & Jump-to-Live Button -->
      <transition name="slide-fade">
        <div v-if="onlineStore.isReviewingPastHand" class="review-lock-banner">
          <span class="review-text">
            {{ isZh ? `正在回看 #${onlineStore.userReviewHandNumber} · 当前 #${onlineStore.activeHandNumber} 进行中` : `Reviewing #${onlineStore.userReviewHandNumber} • Hand #${onlineStore.activeHandNumber} is live` }}
          </span>
          <button type="button" class="jump-live-btn" @click="handleJumpToLive">
            {{ isZh ? '回到当前手牌' : 'Jump to Live' }} &rarr;
          </button>
        </div>
      </transition>
    </div>

    <!-- Hand History List (Accordion) -->
    <div class="history-content" ref="historyContainer">
      <el-collapse
        v-model="activeNames"
        class="premium-collapse"
        accordion
        @change="handleCollapseChange"
      >
        <el-collapse-item
          v-for="hand in onlineStore.allHands"
          :key="hand.hand_number"
          :name="hand.hand_number.toString()"
          :class="{ 'is-active-hand': hand.status === 'active' }"
        >
          <template #title>
            <div class="hand-title">
              <span
                class="hand-badge"
                :class="{ 'badge-active': hand.status === 'active' }"
              >
                {{ isZh ? `第 #${hand.hand_number} 手` : `HAND #${hand.hand_number}` }}
              </span>
              <span class="hand-summary">
                <span v-if="hand.status === 'active'" class="log-live-badge">{{ isZh ? '当前进行中' : 'Live in progress' }}</span>
                <template v-else-if="hand.result_summary?.winners?.length">
                  <b>{{ hand.result_summary.winners[0].name }}</b>
                  {{ isZh ? '赢得' : 'wins' }}
                  <span class="log-success">+{{ hand.result_summary.winners[0].amount }}</span>
                </template>
                <span v-else class="log-muted small">{{ isZh ? '已结束' : 'Finished' }}</span>
              </span>
            </div>
          </template>

          <div class="hand-details">
            <div
              v-for="street in hand.streets"
              :key="street.name"
              class="street-group"
            >
              <div class="street-header">
                <span class="street-name">{{ formatStreetName(street.name) }}</span>
                <span v-if="street.cards?.length" class="street-cards">
                  <span
                    v-for="(card, cardIdx) in street.cards"
                    :key="cardIdx"
                    class="card-pill"
                    :class="card.red ? 'card-red' : 'card-black'"
                  >{{ card.rank }}{{ card.suit }}</span>
                </span>
              </div>
              <div class="street-actions">
                <div
                  v-for="(action, idx) in street.actions"
                  :key="idx"
                  class="action-line"
                  :class="{
                    'is-ai': action.isAi,
                    'is-wager': action.isWager
                  }"
                >
                  <template v-if="action.kind === 'blind'">
                    <b>{{ action.actorName }}</b>
                    {{ isZh ? (action.blind === 'small' ? '下小盲' : '下大盲') : (action.blind === 'small' ? 'posts small blind' : 'posts big blind') }}
                    <span class="log-pot">{{ action.amount }}</span>
                  </template>
                  <template v-else-if="action.kind === 'result'">
                    <div v-for="winner in action.winners" :key="winner.playerId">
                      <b>{{ winner.name }}</b> {{ isZh ? '赢得' : 'wins' }}
                      <span class="log-success">+{{ winner.amount }}</span>
                    </div>
                    <span v-if="endedByLabel(action.endedBy)" class="log-muted small">{{ endedByLabel(action.endedBy) }}</span>
                    <div v-if="action.winningReason" class="log-accent small">
                      {{ isZh ? '获胜牌型：' : 'Winning hand: ' }}{{ isZh && action.winningReasonZh ? action.winningReasonZh : action.winningReason }}<template v-if="action.winningCards.length"> [{{ action.winningCards.join(' ') }}]</template>
                    </div>
                  </template>
                  <template v-else>
                    <b>{{ action.actorName }}</b>
                    {{ actionVerb(action) }}
                    <span v-if="action.amount !== null" class="log-pot">{{ action.amount }}</span>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </el-collapse-item>
      </el-collapse>

      <div v-if="onlineStore.allHands.length === 0" class="empty-history">
        <span class="empty-icon" aria-hidden="true">&#9824;</span>
        <p>{{ isZh ? '等待第一手发牌…' : 'Waiting for the first hand…' }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { ElCollapse, ElCollapseItem } from 'element-plus'
import { useOnlineStore } from '@/stores/online'
import { isZh } from '@/i18n/locale.js'

const props = defineProps({
  hideTitle: { type: Boolean, default: false }
})

const onlineStore = useOnlineStore()
const activeNames = ref('')
const historyContainer = ref(null)

const showHeader = computed(() => (
  !props.hideTitle ||
  onlineStore.activeHand?.status === 'active' ||
  onlineStore.isReviewingPastHand ||
  onlineStore.allHands.length > 0
))

// Auto-focus logic:
// When activeHandNumber changes and user is NOT reviewing a past hand,
// automatically expand the newest active hand.
watch(
  () => onlineStore.activeHandNumber,
  (newHandNum) => {
    if (newHandNum && !onlineStore.isReviewingPastHand) {
      activeNames.value = newHandNum.toString()
      nextTick(() => {
        if (historyContainer.value) {
          historyContainer.value.scrollTop = 0
        }
      })
    }
  },
  { immediate: true }
)

// Also ensure that if allHands becomes populated initially, expand the top hand
watch(
  () => onlineStore.allHands.length,
  (len) => {
    if (len > 0 && !activeNames.value && !onlineStore.isReviewingPastHand) {
      activeNames.value = onlineStore.allHands[0].hand_number.toString()
    }
  },
  { immediate: true }
)

function handleCollapseChange(val) {
  // If user opened an accordion item
  if (val) {
    const selectedNum = parseInt(val, 10)
    if (selectedNum && selectedNum !== onlineStore.activeHandNumber) {
      onlineStore.lockReviewHand(selectedNum)
    } else {
      onlineStore.returnToLiveHand()
    }
  }
}

function handleJumpToLive() {
  onlineStore.returnToLiveHand()
  if (onlineStore.activeHandNumber) {
    activeNames.value = onlineStore.activeHandNumber.toString()
  }
  nextTick(() => {
    if (historyContainer.value) {
      historyContainer.value.scrollTop = 0
    }
  })
}

function endedByLabel(endedBy) {
  if (endedBy === 'fold') return isZh.value ? '（弃牌获胜）' : '(by fold)'
  if (endedBy === 'showdown') return isZh.value ? '（摊牌）' : '(at showdown)'
  return ''
}

function actionVerb(action) {
  const zh = {
    fold: '弃牌', check: '过牌', call: '跟注', bet: '下注', raise: '加注',
    raise_to: '加注到', all_in: '全下'
  }
  const en = {
    fold: 'folds', check: 'checks', call: 'calls', bet: 'bets', raise: 'raises',
    raise_to: 'raises to', all_in: 'goes all-in for'
  }
  if (action.verb === 'other') return action.otherVerb || ''
  return (isZh.value ? zh : en)[action.verb] || ''
}

function formatStreetName(name) {
  if (!isZh.value) return name
  const map = {
    Preflop: '翻前',
    Flop: '翻牌',
    Turn: '转牌',
    River: '河牌',
    Showdown: '摊牌',
    Result: '结算'
  }
  return map[name] || name
}
</script>

<style scoped>
.hand-history-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  color: var(--text-primary);
  font-family: inherit;
}

.panel-header {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--hairline-border);
  background: rgba(255, 255, 255, 0.03);
}

.panel-header.is-compact {
  padding: 0.65rem 0.15rem;
  background: transparent;
}

.header-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.header-title-row h4 {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.history-count {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.live-indicator {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--text-xs);
  font-weight: 700;
  color: #34d399;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.28);
  padding: 2px 7px;
  border-radius: var(--radius-pill);
  letter-spacing: 0.05em;
}

.pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
  animation: pulse-dot-anim 1.5s infinite;
}

@keyframes pulse-dot-anim {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.7); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(52, 211, 153, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); }
}

.review-lock-banner {
  margin-top: 0.55rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.5rem 0.65rem;
  background: rgba(217, 173, 88, 0.08);
  border: 1px solid rgba(217, 173, 88, 0.26);
  border-radius: 12px;
}

.review-text {
  font-size: var(--text-xs);
  color: var(--accent-primary);
  font-weight: 500;
}

.jump-live-btn {
  min-height: 44px;
  background: var(--accent-primary);
  color: #14100b;
  border: none;
  font-size: var(--text-xs);
  font-weight: 700;
  padding: 0.35rem 0.75rem;
  border-radius: 10px;
  cursor: pointer;
  transition: background-color 0.2s ease, transform 0.14s var(--ease-apple);
}

.jump-live-btn:active {
  transform: scale(0.975);
}

@media (hover: hover) {
  .jump-live-btn:hover {
    background: var(--accent-primary-strong);
  }
}

.history-content {
  flex: 1;
  overflow-y: auto;
  padding: 0.75rem 0.1rem 0.5rem;
}

:deep(.premium-collapse) {
  border: none !important;
  background: transparent !important;
  --el-collapse-border-color: transparent;
  --el-collapse-header-bg-color: transparent;
  --el-collapse-content-bg-color: transparent;
}

:deep(.el-collapse-item__header) {
  background: rgba(255, 255, 255, 0.035) !important;
  border: 1px solid var(--hairline-border) !important;
  border-radius: 12px;
  margin-bottom: 0.45rem;
  padding: 0.6rem 0.75rem;
  height: auto;
  min-height: 44px;
  color: var(--text-primary) !important;
  transition: background-color 0.2s ease, border-color 0.2s ease;
}

@media (hover: hover) {
  :deep(.el-collapse-item__header:hover) {
    background: rgba(255, 255, 255, 0.06) !important;
    border-color: var(--border-strong) !important;
  }
}

:deep(.el-collapse-item.is-active .el-collapse-item__header) {
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  margin-bottom: 0;
}

:deep(.el-collapse-item.is-active-hand .el-collapse-item__header) {
  border-color: rgba(52, 211, 153, 0.38) !important;
  background: rgba(16, 185, 129, 0.07) !important;
}

:deep(.el-collapse-item__wrap) {
  background: rgba(7, 5, 4, 0.42) !important;
  border: 1px solid var(--hairline-border) !important;
  border-top: none !important;
  border-radius: 0 0 12px 12px;
  margin-bottom: 0.55rem;
}

:deep(.el-collapse-item__content) {
  padding: 0.75rem;
  color: var(--text-secondary);
}

.hand-title {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  overflow: hidden;
  font-size: var(--text-sm);
}

.hand-badge {
  font-variant-numeric: tabular-nums;
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 2px 7px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-secondary);
  letter-spacing: 0.04em;
  flex-shrink: 0;
}

.badge-active {
  background: rgba(16, 185, 129, 0.16);
  color: #34d399;
}

.hand-summary {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--text-sm);
  color: var(--text-secondary);
}

:deep(.log-live-badge) {
  color: #34d399;
  font-weight: 600;
  letter-spacing: 0.03em;
}

:deep(.log-pot) {
  color: var(--accent-primary);
  font-weight: 600;
}

:deep(.log-success) {
  color: #34d399;
  font-weight: 600;
}

:deep(.log-accent) {
  color: var(--accent-primary-strong);
  font-weight: 600;
}

:deep(.log-muted) {
  color: var(--text-tertiary);
}

:deep(.small) {
  font-size: var(--text-xs);
}

:deep(.ai-thought-text) {
  color: var(--text-secondary);
  font-style: italic;
}

:deep(.card-pill) {
  display: inline-block;
  padding: 0 4px;
  border-radius: 3px;
  font-size: var(--text-xs);
  font-weight: 700;
  margin: 0 2px;
  background: #f7f3eb;
}

:deep(.card-red) {
  color: #dc2626;
}

:deep(.card-black) {
  color: #181410;
}

.street-group {
  margin-bottom: 0.6rem;
  border-left: 2px solid var(--hairline-border);
  padding-left: 0.6rem;
}

.street-group:last-child {
  margin-bottom: 0;
}

.street-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.35rem;
}

.street-name {
  font-size: var(--text-xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-tertiary);
}

.street-actions {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.action-line {
  font-size: var(--text-sm);
  line-height: 1.45;
  color: var(--text-primary);
}

.action-line.is-ai {
  background: rgba(217, 173, 88, 0.08);
  border: 1px solid rgba(217, 173, 88, 0.24);
  padding: 3px 7px;
  border-radius: 8px;
  margin: 2px 0;
}

.empty-history {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem 1rem;
  color: var(--text-tertiary);
  text-align: center;
}

.empty-icon {
  font-size: 2rem;
  margin-bottom: 0.5rem;
  opacity: 0.45;
}

.empty-history p {
  margin: 0;
  font-size: var(--text-sm);
}

.slide-fade-enter-active,
.slide-fade-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.slide-fade-enter-from,
.slide-fade-leave-to {
  transform: translateY(-6px);
  opacity: 0;
}
</style>
