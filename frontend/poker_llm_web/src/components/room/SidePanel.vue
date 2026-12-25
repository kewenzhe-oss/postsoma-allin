<template>
  <aside
    id="room-side-panel"
    ref="panelRoot"
    class="side-panel-container"
    :class="{ 'is-open': isOpen }"
    :aria-hidden="!isOpen"
    :inert="!isOpen"
    :role="isOpen ? 'dialog' : undefined"
    :aria-modal="isOpen ? 'true' : undefined"
    :aria-label="isZh ? '牌局记录与 AI 观察' : 'Hand history and AI notes'"
    tabindex="-1"
    @keydown="handlePanelKeydown"
  >
    <div class="panel-content">
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="drawer-header">
        <div
          v-if="showAiTab"
          class="drawer-segmented"
          role="tablist"
          :aria-label="isZh ? '切换面板视图' : 'Switch panel view'"
          @keydown="handleTabKeydown"
        >
          <button
            id="side-tab-history"
            ref="historyTabBtn"
            type="button"
            role="tab"
            class="drawer-segment-btn"
            :class="{ 'is-active': activeTab === 'history' }"
            :aria-selected="activeTab === 'history'"
            aria-controls="side-panel-history"
            :tabindex="activeTab === 'history' ? 0 : -1"
            @click="activeTab = 'history'"
          >
            {{ isZh ? '牌局记录' : 'Hand History' }}
          </button>
          <button
            id="side-tab-insights"
            ref="insightsTabBtn"
            type="button"
            role="tab"
            class="drawer-segment-btn"
            :class="{ 'is-active': activeTab === 'insights' }"
            :aria-selected="activeTab === 'insights'"
            aria-controls="side-panel-insights"
            :tabindex="activeTab === 'insights' ? 0 : -1"
            @click="activeTab = 'insights'"
          >
            {{ isZh ? 'AI 观察' : 'AI Notes' }}
          </button>
        </div>
        <h3 v-else class="drawer-single-title">
          {{ isZh ? '牌局记录' : 'Hand History' }}
        </h3>
        <button
          type="button"
          class="drawer-close"
          :aria-label="isZh ? '关闭牌局记录' : 'Close hand history'"
          @click="closePanel"
        >
          <el-icon aria-hidden="true"><Close /></el-icon>
        </button>
      </div>
      <div class="drawer-body">
        <div
          v-if="activeTab === 'history' || !showAiTab"
          id="side-panel-history"
          role="tabpanel"
          :aria-labelledby="showAiTab ? 'side-tab-history' : undefined"
          class="history-scroll-area"
        >
          <HandHistoryPanel :hide-title="true" />
        </div>
        <div
          v-else-if="showAiTab && activeTab === 'insights'"
          id="side-panel-insights"
          role="tabpanel"
          aria-labelledby="side-tab-insights"
          class="insights-scroll-area"
        >
          <p class="insights-boundary">
            {{ isZh ? '每手结束后查看 AI 的行动与判断；当前手的判断会在结束后公开。' : 'Review the AI’s actions and reasoning after each hand. The current hand stays private until it ends.' }}
          </p>
          <div v-if="isHandInProgress" class="insight-card is-locked-card">
            <div class="insight-header">
              <span class="action-badge locked-badge">
                {{ isZh ? `第 #${currentHandNumber} 手 · 暗牌保护中` : `Hand #${currentHandNumber} · Sealed in Play` }}
              </span>
            </div>
            <div class="insight-body">
              {{ isZh ? '本手结束后即可查看 AI 的判断；之前的复盘仍可查看。' : 'This hand’s notes will appear when it ends. Earlier reviews remain available.' }}
            </div>
          </div>
          <div v-if="aiReasonings.length === 0" class="empty-state" :class="{ 'has-card': isHandInProgress }">
            {{ isHandInProgress
              ? (isZh ? '尚无已完成手牌的 AI 复盘。' : 'No completed hand reviews yet.')
              : (isZh ? 'AI 行动的复盘会在本手结束后显示。' : 'AI decision reviews appear after the hand ends.') }}
          </div>
          <div v-if="aiReasonings.length > 0" class="reasoning-list">
            <div v-for="(item, idx) in aiReasonings" :key="idx" class="insight-card">
              <div class="insight-header">
                <span class="action-badge">
                  <template v-if="item.handNumber">#{{ item.handNumber }} · </template>
                  <template v-if="item.stage">{{ item.stage }} · </template>
                  {{ item.action }}
                </span>
                <div class="insight-meta">
                  <span v-if="item.isFallback" class="quality-badge fallback-badge">
                    {{ isZh ? '安全备用行动' : 'Safe fallback' }}
                  </span>
                  <span v-else-if="item.confidencePercent !== null" class="quality-badge">
                    {{ isZh ? `AI 信心 ${item.confidencePercent}%` : `AI confidence ${item.confidencePercent}%` }}
                  </span>
                  <span class="reveal-source-tag">
                    {{ isZh ? '本手复盘' : 'Hand review' }}
                  </span>
                </div>
              </div>
              <div class="insight-body">{{ item.displayReasoning }}</div>
              <div v-if="item.tags && item.tags.length" class="insight-tags">
                <span v-for="tag in item.tags" :key="tag" class="insight-tag">{{ tag }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { isZh } from '@/i18n/locale.js'
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useOnlineStore } from '@/stores/online'
import { ElIcon } from 'element-plus'
import { Close } from '@element-plus/icons-vue'
import HandHistoryPanel from '@/components/online/HandHistoryPanel.vue'

const props = defineProps({
  rawEventLog: { type: Array, default: () => [] },
  isGameOver: { type: Boolean, default: false }
})

const emit = defineEmits(['open-state'])
const onlineStore = useOnlineStore()
const isOpen = ref(false)
const activeTab = ref('history')
const panelRoot = ref(null)
const historyTabBtn = ref(null)
const insightsTabBtn = ref(null)
let returnFocusElement = null

function handleTabKeydown(event) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  let nextTab = activeTab.value
  if (event.key === 'Home') nextTab = 'history'
  else if (event.key === 'End') nextTab = 'insights'
  else nextTab = activeTab.value === 'history' ? 'insights' : 'history'
  activeTab.value = nextTab
  nextTick(() => {
    const target = nextTab === 'history' ? historyTabBtn.value : insightsTabBtn.value
    target?.focus?.()
  })
}

function openPanel(tab = 'history') {
  returnFocusElement = document.activeElement instanceof HTMLElement ? document.activeElement : null
  activeTab.value = tab
  isOpen.value = true
  emit('open-state', true)
  nextTick(() => panelRoot.value?.focus())
}

function closePanel() {
  if (!isOpen.value) return
  isOpen.value = false
  emit('open-state', false)
  nextTick(() => returnFocusElement?.focus?.())
}

function togglePanel() {
  if (isOpen.value) closePanel()
  else openPanel()
}

function handleEscape(event) {
  if (event.key === 'Escape' && isOpen.value) {
    event.preventDefault()
    closePanel()
  }
}

function handlePanelKeydown(event) {
  if (event.key === 'Escape') {
    handleEscape(event)
    return
  }
  if (event.key !== 'Tab' || !panelRoot.value) return

  const focusable = [...panelRoot.value.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter(element => element.offsetParent !== null)
  if (!focusable.length) {
    event.preventDefault()
    panelRoot.value.focus()
    return
  }

  const first = focusable[0]
  const last = focusable.at(-1)
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRoot.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panelRoot.value)) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(() => window.addEventListener('keydown', handleEscape))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
  if (isOpen.value) emit('open-state', false)
})

defineExpose({
  toggle: togglePanel,
  close: closePanel,
  openInsights: () => openPanel('insights')
})

const showAiTab = computed(() => {
  return onlineStore.roomMode === 'human_vs_ai' ||
    onlineStore.opponentPlayer?.player_id?.startsWith('ai') ||
    aiReasonings.value.length > 0
})

const currentHandNumber = computed(() => onlineStore.activeHand?.hand_number || onlineStore.publicState?.hand_number || 1)
const isHandInProgress = computed(() =>
  onlineStore.publicState?.game_status === 'in_hand' &&
  !onlineStore.latestHandResult &&
  !props.isGameOver
)

const aiReasonings = computed(() => {
  const activeHn = isHandInProgress.value ? currentHandNumber.value : null
  return props.rawEventLog
    .filter(e => (
      ((e.type === 'ai_thought' && e.payload?.thought_summary) ||
       (e.event_type === 'player_action' && e.player_id?.startsWith('ai') && e.reasoning)) &&
      (props.isGameOver || !activeHn || e.payload?.hand_number !== activeHn)
    ))
    .map(e => ({
      handNumber: e.payload?.hand_number || null,
      stage: stageLabel(e.payload?.stage),
      action: actionLabel(
        e.payload?.action || e.action_type,
        e.payload?.amount ?? e.amount
      ),
      amount: e.payload?.amount || e.amount,
      reasoning: e.payload?.thought_summary || e.reasoning,
      tags: Array.isArray(e.payload?.strategy_tags) ? e.payload.strategy_tags : [],
      isFallback: e.payload?.parse_status === 'emergency_fallback',
      confidencePercent: e.payload?.confidence_reported === true &&
        e.payload?.confidence != null &&
        Number.isFinite(Number(e.payload.confidence))
        ? Math.round(Number(e.payload.confidence) * 100)
        : null
    }))
    .map(item => ({
      ...item,
      displayReasoning: item.isFallback
        ? (isZh.value
            ? 'AI 回覆未形成合法行动，系统已采用安全备用行动以维持牌局。'
            : 'The AI response did not contain a legal action, so a safe fallback action kept the hand moving.')
        : cleanReasoningText(item.reasoning)
    }))
    .reverse() // Newest first
})

// Clean up technical jargon from reasoning
const cleanReasoningText = (text) => {
  if (!text) return ''
  let cleaned = text.replace(/\(Confidence:\s*\d+%\)/gi, '')
  cleaned = cleaned.replace(/\[Confidence:\s*[^\]]+\]/gi, '')
  cleaned = cleaned.replace(/Reasoning:/gi, '')
  cleaned = cleaned.replace(/\b(regex|fallback|parse_status|confidence)\b:?/gi, '')
  cleaned = cleaned.replace(/\[[^\]]*%[^\]]*\]/g, '')

  return cleaned.trim()
}

const actionLabel = (action, amount) => {
  if (!action) return isZh.value ? 'AI 笔记' : 'AI note'
  const normalizedAction = String(action).toUpperCase()
  const labels = isZh.value
    ? { FOLD: '弃牌', CHECK: '过牌', CALL: '跟注', RAISE: '加注', ALL_IN: '全押' }
    : { FOLD: 'Fold', CHECK: 'Check', CALL: 'Call', RAISE: 'Raise', ALL_IN: 'All-in' }
  const label = labels[normalizedAction] || String(action).replace('_', ' ')
  const numericAmount = Number(amount)
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) return label
  if (normalizedAction === 'RAISE') return `${label} ${isZh.value ? '至' : 'to'} ${numericAmount}`
  if (normalizedAction === 'CALL' || normalizedAction === 'ALL_IN') return `${label} ${numericAmount}`
  return label
}

const stageLabel = (stage) => {
  if (!stage) return ''
  const key = String(stage).toLowerCase()
  const labels = isZh.value
    ? { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌', showdown: '摊牌' }
    : { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River', showdown: 'Showdown' }
  return labels[key] || stage
}
</script>

<style scoped>
.side-panel-container {
  position: absolute;
  top: 0;
  right: -340px;
  width: 340px;
  height: 100%;
  background: var(--material-sheet);
  border-left: 1px solid var(--hairline-border);
  box-shadow: var(--specular-top), -8px 0 32px rgba(0, 0, 0, 0.52);
  backdrop-filter: var(--blur-sheet);
  -webkit-backdrop-filter: var(--blur-sheet);
  transition: right 0.3s var(--ease-apple);
  z-index: var(--z-drawer);
  display: flex;
  flex-direction: column;
}

.side-panel-container.is-open {
  right: 0;
}

.sheet-grabber {
  display: none;
}

.panel-content {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 0.9rem 1rem 0;
  overflow: hidden;
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  padding-bottom: 0.85rem;
  border-bottom: 1px solid var(--hairline-border);
  flex-shrink: 0;
}

.drawer-segmented {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
  padding: 3px;
  border-radius: 12px;
  background: rgba(7, 5, 4, 0.6);
  border: 1px solid var(--hairline-border);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35);
}

.drawer-segment-btn {
  min-height: 38px;
  padding: 0 0.6rem;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-tertiary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.18s ease, background-color 0.18s ease, transform 0.14s var(--ease-apple);
}

.drawer-segment-btn:active {
  transform: scale(0.975);
}

.drawer-segment-btn.is-active {
  color: var(--text-primary);
  background: var(--bg-panel-raised);
  box-shadow: var(--specular-top), var(--shadow-sm);
}

.drawer-segment-btn:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

@media (hover: hover) {
  .drawer-segment-btn:not(.is-active):hover {
    color: var(--text-secondary);
  }
}

.drawer-single-title {
  margin: 0;
  padding-left: 0.15rem;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: 0.01em;
}

.drawer-close {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--hairline-border);
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-secondary);
  cursor: pointer;
  transition: color 0.18s ease, border-color 0.18s ease, background-color 0.18s ease, transform 0.14s var(--ease-apple);
}

.drawer-close:active {
  transform: scale(0.94);
}

@media (hover: hover) {
  .drawer-close:hover {
    color: var(--text-primary);
    border-color: var(--border-strong);
    background: rgba(255, 255, 255, 0.08);
  }
}

.drawer-close:focus-visible {
  color: var(--text-primary);
  border-color: var(--border-strong);
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.drawer-body {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

.history-scroll-area,
.insights-scroll-area {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-bottom: max(1.25rem, env(safe-area-inset-bottom));
}

.insights-scroll-area {
  padding-top: 0.9rem;
}

.insights-scroll-area::-webkit-scrollbar {
  width: 6px;
}
.insights-scroll-area::-webkit-scrollbar-thumb {
  background-color: rgba(255, 255, 255, 0.2);
  border-radius: 3px;
}

.empty-state {
  color: var(--text-tertiary);
  text-align: center;
  margin-top: 2rem;
  font-size: var(--text-xs);
  line-height: 1.55;
}

.empty-state.has-card {
  margin-top: 1.25rem;
  padding: 1.75rem 0.75rem;
  border-top: 1px solid var(--hairline-border);
}

.reasoning-list {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  padding-bottom: 1.5rem;
}

.insight-card {
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid var(--hairline-border);
  border-radius: 16px;
  box-shadow: var(--specular-top);
  padding: 0.95rem 1rem;
}

.insight-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.5rem;
}

.insight-meta {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.action-badge {
  font-size: var(--text-xs);
  font-weight: 600;
  background: rgba(217, 173, 88, 0.13);
  color: var(--accent-primary);
  padding: 0.2rem 0.55rem;
  border-radius: var(--radius-pill);
}

.reveal-source-tag {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-tertiary);
  padding: 0.14rem 0.42rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--hairline-border);
}

.quality-badge {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-secondary);
  padding: 0.14rem 0.42rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--hairline-border);
  background: rgba(255, 255, 255, 0.04);
}

.fallback-badge {
  color: var(--warning);
  border-color: rgba(241, 199, 106, 0.3);
  background: rgba(241, 199, 106, 0.08);
}

.is-locked-card {
  margin-bottom: 0.9rem;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(217, 173, 88, 0.24);
}

.locked-badge {
  background: rgba(217, 173, 88, 0.14);
  color: var(--accent-primary);
}

.insight-body {
  font-size: var(--text-sm);
  color: var(--text-secondary);
  line-height: 1.55;
}

.insights-boundary {
  margin: 0 0 0.9rem;
  padding: 0 0.15rem;
  font-size: var(--text-xs);
  line-height: 1.55;
  color: var(--text-tertiary);
}

.insight-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.6rem;
}

.insight-tag {
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 0.14rem 0.45rem;
  border-radius: var(--radius-pill);
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--hairline-border);
}

/* Desktop: single entry point like mobile — the top-bar 记录 button toggles the drawer. */
@media (min-width: 721px) {
  .side-panel-container { position:fixed; top:58px; height:calc(100% - 58px); height:calc(100dvh - 58px); }
}

@media (max-width: 720px) {
  .sheet-grabber {
    display: block;
    width: 36px;
    height: 4px;
    margin: 0 auto 0.65rem;
    border-radius: var(--radius-pill);
    background: rgba(247, 234, 211, 0.24);
    flex-shrink: 0;
  }

  .drawer-segment-btn {
    min-height: 44px;
  }

  .side-panel-container {
    position: fixed !important;
    top: auto;
    left: 0;
    right: 0;
    bottom: -60%;
    width: 100%;
    height: 60%;
    border-left: none;
    border-top: 1px solid var(--border-strong);
    border-radius: 22px 22px 0 0;
    transition: bottom 0.3s var(--ease-apple);
    overscroll-behavior: contain;
  }

  .side-panel-container.is-open {
    right: 0;
    bottom: 0;
  }
}
</style>
