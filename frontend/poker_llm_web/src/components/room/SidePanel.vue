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
    <button
      type="button"
      class="toggle-tab"
      :aria-expanded="isOpen"
      :aria-label="isZh ? '切换牌局记录' : 'Toggle hand history'"
      @click="togglePanel"
    >
      <el-icon><ArrowLeft v-if="!isOpen" /><ArrowRight v-else /></el-icon>
      <span class="tab-text">{{ isZh ? '牌局记录' : 'History' }}</span>
    </button>

    <div class="panel-content">
      <button
        type="button"
        class="drawer-close"
        :aria-label="isZh ? '关闭牌局记录' : 'Close hand history'"
        @click="closePanel"
      >
        <el-icon><Close /></el-icon>
      </button>
      <el-tabs v-model="activeTab" class="side-tabs">
        <el-tab-pane :label="isZh ? '牌局记录' : 'Hand History'" name="history">
          <div class="history-scroll-area">
            <HandHistoryPanel />
          </div>
        </el-tab-pane>
        <el-tab-pane v-if="showAiTab" :label="isZh ? 'AI 观察' : 'AI Notes'" name="insights">
          <div class="insights-scroll-area">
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
            <div v-if="aiReasonings.length === 0 && !isHandInProgress" class="empty-state">
              {{ isZh ? 'AI 行动的复盘会在本手结束后显示。' : 'AI decision reviews appear after the hand ends.' }}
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
        </el-tab-pane>
      </el-tabs>
    </div>
  </aside>
</template>

<script setup>
import { isZh } from '@/i18n/locale.js'
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useOnlineStore } from '@/stores/online'
import { ArrowLeft, ArrowRight, Close } from '@element-plus/icons-vue'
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
let returnFocusElement = null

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
  background-color: rgba(13, 19, 24, 0.94);
  border-left: 1px solid var(--border-subtle);
  box-shadow: -5px 0 25px rgba(0,0,0,0.5);
  backdrop-filter: blur(10px);
  transition: right 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  z-index: 100;
  display: flex;
  flex-direction: column;
}

.side-panel-container.is-open {
  right: 0;
}

.toggle-tab {
  position: absolute;
  top: 100px;
  left: -40px;
  width: 40px;
  height: 140px;
  background-color: rgba(18, 27, 33, 0.95);
  border: 1px solid var(--border-subtle);
  border-right: none;
  border-radius: 8px 0 0 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  cursor: pointer;
  color: var(--text-secondary);
  box-shadow: -5px 0 10px rgba(0,0,0,0.2);
  transition: color 0.2s, background 0.2s;
  font: inherit;
}

.toggle-tab:hover {
  color: var(--text-primary);
  background-color: var(--bg-panel-raised);
}

.toggle-tab:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.tab-text {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-size: 0.82rem;
  font-weight: 850;
  letter-spacing: 0.02em;
}

.panel-content {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 1rem;
  overflow: hidden;
}

.drawer-close {
  position: absolute;
  top: 0.55rem;
  right: 0.65rem;
  z-index: 4;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-pill);
  background: var(--bg-panel-raised);
  color: var(--text-secondary);
  cursor: pointer;
}

.drawer-close:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.drawer-close:focus-visible {
  color: var(--text-primary);
  border-color: var(--border-strong);
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

:deep(.el-tabs__header) {
  padding-right: 3.1rem;
}

.side-tabs {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

:deep(.el-tabs__content) {
  flex: 1;
  overflow: hidden;
  position: relative;
}

:deep(.el-tab-pane) {
  height: 100%;
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}

.history-scroll-area, .insights-scroll-area {
  height: 100%;
  overflow-y: auto;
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
  font-size: 0.9rem;
}

.reasoning-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-bottom: 2rem;
}

.insight-card {
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 1rem;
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
  font-size: 0.75rem;
  font-weight: 850;
  background: rgba(217, 173, 88, 0.13);
  color: var(--accent-primary);
  padding: 0.2rem 0.5rem;
  border-radius: var(--radius-pill);
}

.reveal-source-tag {
  font-size: 0.68rem;
  font-weight: 750;
  color: var(--text-tertiary);
  padding: 0.14rem 0.42rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
}

.quality-badge {
  font-size: 0.66rem;
  font-weight: 750;
  color: var(--text-secondary);
  padding: 0.14rem 0.42rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: rgba(255, 255, 255, 0.04);
}

.fallback-badge {
  color: var(--warning);
  border-color: rgba(241, 199, 106, 0.3);
  background: rgba(241, 199, 106, 0.08);
}

.is-locked-card {
  margin-bottom: 0.85rem;
  border-color: rgba(241, 199, 106, 0.32);
  background: rgba(241, 199, 106, 0.06);
}

.locked-badge {
  background: rgba(241, 199, 106, 0.18);
  color: var(--accent-turn);
}

.insight-body {
  font-size: 0.85rem;
  color: var(--text-secondary);
  line-height: 1.5;
}

.insights-boundary {
  margin: 0 0 0.85rem;
  padding: 0.65rem 0.75rem;
  font-size: 0.76rem;
  line-height: 1.45;
  color: var(--text-secondary);
  background: rgba(217, 173, 88, 0.08);
  border: 1px solid rgba(217, 173, 88, 0.22);
  border-radius: var(--radius-sm);
}

.insight-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.6rem;
}

.insight-tag {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.14rem 0.45rem;
  border-radius: var(--radius-pill);
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--border-subtle);
}

/* Desktop: single entry point like mobile — the top-bar 记录 button toggles
   the drawer; the floating edge tab is hidden. */
@media (min-width: 721px) {
  .toggle-tab { display:none; }
  .side-panel-container { position:fixed; top:58px; height:calc(100% - 58px); height:calc(100dvh - 58px); }
}

@media (max-width: 720px) {
  .side-panel-container { position:fixed !important; }
  .side-panel-container {
    top: auto;
    left: 0;
    right: 0;
    bottom: -58%;
    width: 100%;
    height: 58%;
    border-left: none;
    border-top: 1px solid var(--border-subtle);
    border-radius: 18px 18px 0 0;
    transition: bottom 0.3s ease;
    overscroll-behavior: contain;
  }

  .side-panel-container.is-open {
    right: 0;
    bottom: 0;
  }

  .toggle-tab {
    display:none;
    top: -38px;
    left: 50%;
    width: auto;
    height: 38px;
    padding: 0 0.85rem;
    transform: translateX(-50%);
    flex-direction: row;
    border-radius: var(--radius-pill) var(--radius-pill) 0 0;
    border-right: 1px solid var(--border-subtle);
    border-bottom: none;
  }

  .tab-text {
    writing-mode: horizontal-tb;
    transform: none;
  }
}
</style>
