<template>
  <div class="action-panel-container">
    <div
      class="action-card"
      :class="{ 'is-disabled': disabled, 'is-passive': showPassiveState }"
    >
      <transition name="toast-fade">
        <div
          v-if="actionSummary"
          class="action-summary-banner"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {{ actionSummary }}
        </div>
      </transition>

      <!-- Stage 1: Primary Actions -->
      <transition name="fade-slide" mode="out-in">
        <div
          v-if="showPassiveState"
          class="passive-state"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          key="passive"
        >
          <span class="passive-pulse" aria-hidden="true"></span>
          <div class="passive-copy">
            <strong>{{ passiveCopy.title }}</strong>
            <span>{{ passiveCopy.detail }}</span>
          </div>
        </div>

        <div v-else-if="!isRaising" class="primary-actions" key="primary">
          <div class="turn-header" v-if="!disabled || allInAction">
            <div class="turn-prompt" v-if="!disabled">{{ isZh ? '轮到你行动' : 'Your move' }}</div>
            <el-button
              v-if="allInAction"
              size="small"
              class="allin-btn"
              :disabled="disabled"
              @click="submit('ALL_IN')"
            >
              {{ isZh ? '全押' : 'All-in' }} {{ allInAmount }}
            </el-button>
          </div>

          <div
            v-if="actionButtonCount"
            class="action-buttons"
            :style="{ '--action-columns': Math.max(1, Math.min(3, actionButtonCount)) }"
          >
            <el-button
              v-for="act in primaryActions"
              :key="act.action"
              size="large"
              class="act-btn"
              :class="actionClass(act.action)"
              :disabled="disabled"
              :aria-keyshortcuts="shortcutKey(act.action) || undefined"
              @click="submit(act.action)"
            >
              <span>{{ actionLabel(act.action, act.amount) }}</span>
              <kbd v-if="shortcutKey(act.action)" class="hotkey-hint" aria-hidden="true">{{ shortcutKey(act.action) }}</kbd>
            </el-button>

            <!-- The Raise button transitions to Stage 2 -->
            <el-button
              v-if="raiseAction"
              ref="raiseButton"
              size="large"
              class="act-btn raise-btn"
              :disabled="disabled"
              aria-keyshortcuts="R"
              @click="openRaisePanel(true)"
            >
              <span>{{ currentBet ? (isZh ? '加注' : 'Raise') : (isZh ? '下注' : 'Bet') }}</span>
              <kbd class="hotkey-hint" aria-hidden="true">R</kbd>
            </el-button>
          </div>
        </div>

        <!-- Stage 2: Raise Control Panel -->
        <div v-else-if="raiseAction && !disabled" class="raise-stage" key="raise">
          <RaiseControl
            ref="raiseControl"
            :minRaise="raiseAction.min_amount ?? 0"
            :maxRaise="raiseAction.max_amount ?? 0"
            :potAmount="potAmount"
            :currentBet="currentBet"
            :heroBet="heroBet"
            @cancel="closeRaisePanel(true)"
            @confirm="(amt) => submit('RAISE', amt)"
          />
        </div>
      </transition>

    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { isZh } from '@/i18n/locale.js'
import { useOnlineStore } from '@/stores/online'
import { ElButton } from 'element-plus'
import RaiseControl from './RaiseControl.vue'

const onlineStore = useOnlineStore()

const props = defineProps({
  turnKey: { type:String, default:'' },
  interactionState: { type:String, default:'' },
  currentBet: { type:Number, default:0 },
  heroBet: { type:Number, default:0 },
  actions: {
    type: Array,
    default: () => []
  },
  disabled: {
    type: Boolean,
    default: false
  },
  shortcutsEnabled: {
    type: Boolean,
    default: true
  },
  potAmount: {
    type: Number,
    default: 0
  },
  actionSummary: {
    type: String,
    default: null
  }
})

const emit = defineEmits(['submit-action', 'raise-state'])

const isRaising = ref(false)
const raiseControl = ref(null)
const raiseButton = ref(null)
let focusRaiseOnMount = false
let restoreRaiseFocusOnMount = false
watch(isRaising, value=>emit('raise-state',value))
watch(raiseControl, component => {
  if (!component || !focusRaiseOnMount) return
  focusRaiseOnMount = false
  component.focusFirst()
})
watch(raiseButton, button => {
  if (!button || !restoreRaiseFocusOnMount) return
  restoreRaiseFocusOnMount = false
  const element = button?.$el || button
  element?.focus?.()
})

watch(() => props.turnKey, () => { isRaising.value = false })

const raiseAction = computed(() => props.actions.find(a => a.action === 'RAISE'))
const allInAction = computed(() => props.actions.find(a => a.action === 'ALL_IN'))
const primaryActions = computed(() => props.actions.filter(a => a.action !== 'RAISE' && a.action !== 'ALL_IN'))
const actionButtonCount = computed(() => primaryActions.value.length + (raiseAction.value ? 1 : 0))
const isAiRoom = computed(() => onlineStore.roomMode === 'human_vs_ai')
const showPassiveState = computed(() => props.disabled && !!props.interactionState)

const passiveCopy = computed(() => {
  const zh = isZh.value
  if (props.interactionState === 'submitting_action') {
    return {
      title: zh ? '正在确认行动' : 'Confirming your move',
      detail: zh ? '牌桌正在同步这次操作。' : 'The table is syncing your action.'
    }
  }
  if (props.interactionState === 'ai_thinking') {
    return {
      title: zh ? 'AI 行动中' : 'AI is acting',
      detail: zh ? 'AI 完成后，你的操作按钮会自动解锁。' : 'Your controls unlock when the AI finishes.'
    }
  }
  if (props.interactionState === 'waiting_for_ai') {
    return isAiRoom.value
      ? {
          title: zh ? '等待 AI 行动' : 'Waiting for the AI',
          detail: zh ? '局面同步后，你的操作会自动开启。' : 'Your controls unlock when the table is ready.'
        }
      : {
          title: zh ? '等待对手行动' : 'Waiting for your opponent',
          detail: zh ? '对手行动后，你的操作会自动开启。' : 'Your controls unlock after your opponent acts.'
        }
  }
  return {
    title: zh ? '正在同步牌桌' : 'Syncing the table',
    detail: zh ? '请稍候，操作会在轮到你时开启。' : 'Your controls unlock when it is your turn.'
  }
})

const allInAmount = computed(() => {
  const value = allInAction.value?.amount || raiseAction.value?.max_amount || ''
  return value ? `${value}` : ''
})

// Equivalent state broadcasts must not close a player's amount selection.
watch(() => [props.disabled, !!raiseAction.value, props.currentBet, props.heroBet],
  ([disabled, canRaise, currentBet, heroBet], previous) => {
    if (disabled || !canRaise || (previous && (currentBet !== previous[2] || heroBet !== previous[3]))) {
      isRaising.value = false
    }
  })

const actionClass = (action) => {
  if (action === 'FOLD') return 'secondary-btn'
  if (action === 'CHECK' || action === 'CALL') return 'primary-btn'
  return 'utility-btn'
}

const actionLabel = (action, amount) => {
  if (action === 'FOLD') return isZh.value ? '弃牌' : 'Fold'
  if (action === 'CHECK') return isZh.value ? '过牌' : 'Check'
  if (action === 'CALL') return (isZh.value ? '跟注' : 'Call') + (amount ? ` ${amount}` : '')
  return action.replace('_', ' ')
}

const shortcutKey = (action) => {
  if (action === 'FOLD') return 'F'
  if (action === 'CHECK' || action === 'CALL') return 'C'
  return ''
}

const submit = (action, amount = null) => {
  if (props.disabled) return
  if (action === 'RAISE' && (!raiseAction.value || !Number.isInteger(amount) ||
      amount < raiseAction.value.min_amount || amount > raiseAction.value.max_amount)) return
  isRaising.value = false
  emit('submit-action', action, amount)
}

function openRaisePanel(moveFocus = false) {
  focusRaiseOnMount = moveFocus
  restoreRaiseFocusOnMount = false
  isRaising.value = true
}

function closeRaisePanel(restoreFocus = false) {
  focusRaiseOnMount = false
  restoreRaiseFocusOnMount = restoreFocus
  isRaising.value = false
}

const handleHotkeys = (event) => {
  if (!props.shortcutsEnabled || props.disabled || event.repeat || event.defaultPrevented ||
      event.ctrlKey || event.metaKey || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 'escape' && isRaising.value) {
    event.preventDefault()
    closeRaisePanel(true)
    return
  }

  const active = document.activeElement
  const interactiveSelector = [
    'input',
    'textarea',
    'select',
    'button',
    'a[href]',
    '[contenteditable="true"]',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[role="textbox"]',
    '[role="dialog"]',
    '[role="alertdialog"]',
    '.el-overlay',
    '.el-message-box'
  ].join(', ')
  if (
    active?.closest?.(interactiveSelector) ||
    event.target?.closest?.(interactiveSelector)
  ) return
  if (isRaising.value) return

  if (key === 'f') {
    const fold = primaryActions.value.find(a => a.action === 'FOLD')
    if (fold) {
      event.preventDefault()
      submit('FOLD')
    }
  } else if (key === 'c') {
    const callOrCheck = primaryActions.value.find(a => a.action === 'CHECK' || a.action === 'CALL')
    if (callOrCheck) {
      event.preventDefault()
      submit(callOrCheck.action)
    }
  } else if (key === 'r' && raiseAction.value) {
    event.preventDefault()
    openRaisePanel(true)
  }
}

onMounted(() => window.addEventListener('keydown', handleHotkeys))
onUnmounted(() => window.removeEventListener('keydown', handleHotkeys))
</script>

<style scoped>
.action-panel-container {
  display: flex;
  justify-content: center;
  padding: 1rem;
  width: 100%;
  position: relative;
}

.action-card {
  background:
    linear-gradient(180deg, rgba(217, 173, 88, 0.065), rgba(0, 0, 0, 0.08)),
    var(--material-panel);
  border: 1px solid var(--hairline-border);
  border-radius: 20px;
  padding: 1rem;
  box-shadow: var(--specular-top), var(--shadow-md);
  backdrop-filter: var(--blur-sheet);
  -webkit-backdrop-filter: var(--blur-sheet);
  width: min(680px, 100%);
  min-width: 0;
  transition: opacity 0.3s, transform 0.3s var(--ease-apple);
  position: relative;
}

.action-card.is-disabled {
  border-color: rgba(255, 255, 255, 0.08);
}

.action-card.is-passive {
  width: min(560px, 100%);
  padding: 0.72rem 0.9rem;
}

.passive-state {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 44px;
}

.passive-pulse {
  width: 10px;
  height: 10px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--accent-turn);
  box-shadow: 0 0 0 0 rgba(241, 199, 106, 0.32);
  animation: passive-pulse 1.6s ease-out infinite;
}

.passive-copy {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  min-width: 0;
  text-align: left;
}

.passive-copy strong {
  color: var(--text-primary);
  font-size: var(--text-sm);
  font-weight: 700;
}

.passive-copy span {
  color: var(--text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.4;
}

@keyframes passive-pulse {
  0% { box-shadow: 0 0 0 0 rgba(241, 199, 106, 0.3); }
  70% { box-shadow: 0 0 0 9px rgba(241, 199, 106, 0); }
  100% { box-shadow: 0 0 0 0 rgba(241, 199, 106, 0); }
}

.primary-actions {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.turn-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-height: 28px;
}

.turn-prompt {
  color: var(--accent-turn);
  font-weight: 700;
  letter-spacing: 0.02em;
  font-size: var(--text-sm);
  text-shadow: 0 0 10px rgba(241, 199, 106, 0.22);
  animation: pulse-text 2s infinite alternate;
}

@keyframes pulse-text {
  from { opacity: 0.7; }
  to { opacity: 1; text-shadow: 0 0 15px rgba(241, 199, 106, 0.44); }
}

.action-buttons {
  display: grid;
  grid-template-columns: repeat(var(--action-columns, 3), minmax(0, 1fr));
  gap: 0.65rem;
  justify-content: center;
}

.act-btn {
  flex: 1;
  font-weight: 700;
  letter-spacing: 0;
  height: 56px;
  font-size: var(--text-base);
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  margin: 0 !important;
  color: var(--text-inverse);
}

.hotkey-hint {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: 0.4rem;
  padding: 0.08rem 0.34rem;
  font-family: var(--font-family-mono);
  font-size: var(--text-xs);
  font-weight: 700;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.18);
  opacity: 0.78;
}
.primary-btn {
  background: linear-gradient(180deg, var(--accent-primary-strong), var(--accent-primary));
  border-color: rgba(255, 255, 255, 0.14);
}

.secondary-btn {
  color: var(--text-primary);
  background: rgba(255, 255, 255, 0.07);
  border-color: var(--border-subtle);
}

@media (hover: hover) and (pointer: fine) {
  .primary-btn:hover:not(:disabled) {
    filter: brightness(1.06);
    transform: translateY(-1px);
  }
  .secondary-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.12);
    border-color: var(--border-strong);
  }
}

.act-btn:active:not(:disabled),
.allin-btn:active:not(:disabled) {
  transform: scale(0.97);
  filter: brightness(0.94);
}

.raise-btn {
  color: var(--text-primary);
  background: linear-gradient(180deg, var(--burgundy-rich), var(--accent-friend));
  border-color: rgba(255, 255, 255, 0.18);
}

.allin-btn {
  font-size: var(--text-sm) !important;
  font-weight: 700;
  letter-spacing: 0;
  opacity: 0.95;
  min-height: 44px;
  padding: 0 0.75rem !important;
  border-radius: var(--radius-pill);
  color: #ffe7dd;
  background: rgba(180, 69, 63, 0.2);
  border: 1px solid rgba(180, 69, 63, 0.48);
  margin: 0 0 0 auto !important;
}
.allin-btn:hover {
  opacity: 1;
  color: #fff7f5;
  background: rgba(180, 69, 63, 0.32);
  border-color: rgba(217, 173, 88, 0.4);
}

.raise-stage {
  width: 100%;
}

.action-summary-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  margin-bottom: 0.45rem;
  padding: 0.4rem 0.8rem;
  border: 1px solid rgba(241, 199, 106, 0.34);
  border-radius: var(--radius-sm);
  background: rgba(217, 173, 88, 0.12);
  color: var(--accent-turn);
  font-weight: 700;
  font-size: var(--text-sm);
  line-height: 1.35;
  text-align: center;
  pointer-events: none;
  overflow-wrap: anywhere;
}

/* Transitions */
.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.fade-slide-enter-from { opacity: 0; transform: translateY(10px); }
.fade-slide-leave-to { opacity: 0; transform: translateY(-10px); }

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 0.26s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}
.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

@media (max-width: 620px) {
  .action-panel-container {
    padding: 0;
  }

  .action-card {
    padding: 0.85rem;
  }

  .act-btn {
    height: 52px;
    font-size: var(--text-base);
  }
}
/* Desktop: same structure as mobile — prompt, main actions, then All-in
   kept apart below a divider; only sizes are a touch larger. */
@media (min-width:721px) {
 .action-panel-container { padding:0; }
 .action-card { padding:.75rem .85rem; }
 .act-btn { height:50px; }
}
@media (hover: none) and (pointer: coarse) {
  .hotkey-hint { display: none; }
}
@media (max-width:720px) {
 .action-card { padding:.55rem .65rem; }
 .action-card.is-passive { padding:.55rem .7rem; }
 .primary-actions { gap:.4rem; }
 .act-btn { height:48px; font-size:var(--text-base); }
 .action-buttons { gap:.4rem; }
 .hotkey-hint { display:none; }
}
</style>
