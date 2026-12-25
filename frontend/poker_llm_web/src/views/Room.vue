<template>
  <ElementThemeShell>
  <div class="room-shell" :class="{ 'sizing-open': sizingOpen }">
    <RoomTopBar
      :history-open="historyOpen"
      :inert="historyOpen ? '' : undefined"
      @leave="requestLeaveRoom"
      @open-handbook="historyPanel?.toggle()"
    />

    <div v-if="showByokRefreshNotice" class="room-banner room-banner-info" role="status" :inert="historyOpen ? '' : undefined">
      <span>{{ refreshNoticeText }}</span>
      <button
        type="button"
        class="banner-dismiss"
        :aria-label="isZh ? '关闭 AI 设置提示' : 'Dismiss AI settings notice'"
        @click="byokNoticeDismissed = true"
      >
        {{ isZh ? '知道了' : 'Got it' }}
      </button>
    </div>
    <div v-if="showErrorBanner" class="room-banner room-banner-error" role="alert" :inert="historyOpen ? '' : undefined">
      <span>{{ errorBannerText }}</span>
      <button type="button" class="banner-dismiss" @click="onlineStore.clearError()">{{ isZh ? '关闭' : 'Dismiss' }}</button>
    </div>

    <main id="main-content" class="main-viewport" tabindex="-1">
      <!-- ── Core Table Area ── -->
      <div class="table-container" :inert="historyOpen ? '' : undefined">
        <TableStage :perceptualState="perceptualState" />
      </div>

      <!-- ── Action Area (Bottom) ── -->
      <div class="action-panel-zone" :inert="historyOpen ? '' : undefined">
        <HandResultCenter v-if="onlineStore.latestHandResult" :result="onlineStore.latestHandResult" @open-ai-review="historyPanel?.openInsights()" />
        <ActionPanel
          v-else-if="onlineStore.publicState?.game_status === 'in_hand'"
          :actions="onlineStore.availableActions"
          :disabled="perceptualState !== 'player_turn'"
          :interactionState="perceptualState"
          :shortcutsEnabled="shortcutsEnabled"
          :potAmount="onlineStore.publicState.pot || 0"
          :currentBet="onlineStore.publicState.current_bet || 0"
          :heroBet="onlineStore.heroPlayer?.bet_in_round || 0"
          :actionSummary="actionSummary"
          :turnKey="turnKey"
          @submit-action="submitHeroAction"
          @raise-state="sizingOpen = $event"
        />
        <div v-if="!onlineStore.latestHandResult && onlineStore.publicState?.game_status !== 'in_hand'" class="between-hands" role="status">
          {{ betweenHandsCopy }}
        </div>
      </div>

      <button
        v-if="historyOpen"
        type="button"
        class="side-panel-backdrop"
        tabindex="-1"
        :aria-label="isZh ? '关闭牌局记录' : 'Close hand history'"
        @click="historyPanel?.close()"
      ></button>

      <!-- ── Side Panels (Drawer) ── -->
      <SidePanel ref="historyPanel"
        :rawEventLog="onlineStore.rawEventLog"
        :isGameOver="onlineStore.isGameOver"
        @open-state="historyOpen = $event"
      />

      <!-- ── Dev Tools (Hidden by default, Layer 5) ── -->
      <DebugPanel class="debug-overlay" v-if="isDev && showDebug" />
    </main>

    <!-- ── State Overlays (Layer 10) ── -->
    <RoomStateOverlay
      :perceptualState="perceptualState"
      @rematch="handleRematch"
      @back-to-lobby="handleBackToLobby"
    />

  </div>
  </ElementThemeShell>
</template>

<script setup>
import { ref, onMounted, onUnmounted, computed, watch, defineAsyncComponent } from 'vue'
import { useRouter, useRoute, onBeforeRouteLeave } from 'vue-router'
import { useOnlineStore, describeOnlineError } from '@/stores/online'
import { useAIInteraction } from '@/composables/useAIInteraction'
import { ElMessage, ElMessageBox } from 'element-plus'
import ElementThemeShell from '@/components/common/ElementThemeShell.vue'
import { isZh } from '@/i18n/locale.js'

import RoomTopBar from '@/components/room/RoomTopBar.vue'
import TableStage from '@/components/room/TableStage.vue'
import ActionPanel from '@/components/room/ActionPanel.vue'
import HandResultCenter from '@/components/online/HandResultCenter.vue'
import SidePanel from '@/components/room/SidePanel.vue'
import RoomStateOverlay from '@/components/room/RoomStateOverlay.vue'

const router = useRouter()
const route = useRoute()
const onlineStore = useOnlineStore()
const { perceptualState, latestAIAction, submitHeroAction } = useAIInteraction(onlineStore)

const turnKey = computed(() => `${onlineStore.activeHand?.hand_number ?? ''}:${onlineStore.publicState?.stage}:${onlineStore.publicState?.current_turn_player_id}`)

// The debug panel is a development aid: it is not bundled into production builds.
const isDev = import.meta.env.DEV
const DebugPanel = import.meta.env.DEV
  ? defineAsyncComponent(() => import('@/components/online/DebugPanel.vue'))
  : null
const showDebug = ref(false) // Toggleable via Ctrl+Shift+D in development
const sizingOpen = ref(false)
const historyOpen = ref(false)
const historyPanel = ref(null)
const isCreatingRematch = ref(false)
const byokNoticeDismissed = ref(false)
let allowNextRouteLeave = false

const showByokRefreshNotice = computed(() => (
  onlineStore.roomMode === 'human_vs_ai' &&
  !onlineStore.lastAiConfig &&
  !onlineStore.latestGameResult &&
  !byokNoticeDismissed.value
))
const refreshNoticeText = computed(() => (
  isZh.value
    ? '页面刷新后为安全起见不会保留 API Key，重赛前请返回大厅重新填写 BYOK 设置。'
    : 'For security, your API key is not kept after a page refresh. Return to the lobby and re-enter your BYOK settings before a rematch.'
))
const showErrorBanner = computed(() => (
  !onlineStore.roomClosed &&
  onlineStore.connectionStatus === 'connected' &&
  !!onlineStore.errorMessage &&
  !onlineStore.isAiError
))
const errorBannerText = computed(() => (
  describeOnlineError(onlineStore.errorCode, onlineStore.errorMessage, isZh.value)
))
const shortcutsEnabled = computed(() => (
  perceptualState.value === 'player_turn' &&
  !historyOpen.value
))
const betweenHandsCopy = computed(() => {
  const status = onlineStore.publicState?.game_status
  if (status === 'hand_finished' || status === 'showdown') {
    return isZh.value ? '等待下一手' : 'Waiting for next hand'
  }
  if (onlineStore.roomMode === 'human_vs_ai') {
    return isZh.value ? 'AI 牌桌正在准备' : 'Preparing the AI table'
  }
  if (onlineStore.roomMode === 'hvsh') {
    return isZh.value ? '等待对手入座' : 'Waiting for opponent'
  }
  return isZh.value ? '正在准备牌桌' : 'Preparing the table'
})

// The text that pops up briefly to explain the opponent's / AI's latest action
const actionSummary = computed(() => {
  if (!latestAIAction.value || onlineStore.latestHandResult) return null
  const act = latestAIAction.value.action
  const raiseHasTarget = act === 'RAISE' && latestAIAction.value.raiseTo !== null
  const amount = raiseHasTarget ? latestAIAction.value.raiseTo : latestAIAction.value.amount

  const amountText = amount ? ` ${amount}` : ''
  const actor = latestAIAction.value.isAi
    ? 'AI'
    : (latestAIAction.value.displayName || onlineStore.opponentPlayer?.display_name || (isZh.value ? '对手' : 'Opponent'))

  if (isZh.value) {
    const zhMap = {
      FOLD: '弃牌',
      CHECK: '过牌',
      CALL: '跟注',
      RAISE: raiseHasTarget ? '加注至' : '加注',
      ALL_IN: '全押'
    }
    return `${actor} · ${zhMap[act] || act}${amountText}`
  }

  let verb = act
  if (act === 'FOLD') verb = 'Folded'
  else if (act === 'CHECK') verb = 'Checked'
  else if (act === 'CALL') verb = 'Called'
  else if (act === 'RAISE') verb = raiseHasTarget ? 'Raised to' : 'Raised'
  else if (act === 'ALL_IN') verb = 'went All-In'

  return `${actor} ${verb}${amountText}`
})

function syncRoomSession(targetRoomId) {
  onlineStore.initFromSession()

  // If user has no valid session or token is for a different room, redirect to join flow
  if (!onlineStore.playerToken || onlineStore.roomId !== targetRoomId) {
    // This is a recovery redirect, not a user-initiated departure. Suppress the
    // in-room confirmation so an invalid direct link cannot trap the router.
    allowNextRouteLeave = true
    router.replace({ name: 'Home', query: { room: targetRoomId } })
    return
  }

  onlineStore.connectWebSocket()
}

onMounted(() => {
  syncRoomSession(String(route.params.id || ''))

  // Example: Hotkey to toggle debug view (Ctrl+Shift+D)
  window.addEventListener('keydown', handleKeydown)
})

// Vue Router reuses this component when only the room param changes.
watch(() => route.params.id, (nextId) => {
  if (!nextId) return
  const targetRoomId = String(nextId)
  if (
    onlineStore.playerToken &&
    onlineStore.roomId === targetRoomId &&
    onlineStore.connectionStatus === 'connected'
  ) return
  historyPanel.value?.close()
  historyOpen.value = false
  sizingOpen.value = false
  syncRoomSession(targetRoomId)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  cleanupRoomState()
})

onBeforeRouteLeave(async () => {
  if (!allowNextRouteLeave && !isCreatingRematch.value && !onlineStore.roomClosed) {
    const confirmed = await confirmRoomExit()
    if (!confirmed) return false
  }
  cleanupRoomState()
  return true
})

function handleKeydown(e) {
  if (e.ctrlKey && e.shiftKey && e.key === 'D') {
    showDebug.value = !showDebug.value
  }
}

function handleBackToLobby() {
  allowNextRouteLeave = true
  cleanupRoomState()
  router.push({ name: 'Home' })
}

async function confirmRoomExit() {
  try {
    await ElMessageBox.confirm(
      onlineStore.roomMode === 'human_vs_ai'
        ? (isZh.value ? '离开会结束当前 AI 牌桌，这一局无法恢复。' : 'Leaving will end this AI match. The current game cannot be resumed.')
        : (isZh.value ? '离开后牌局会暂停，并可能结束当前房间。' : 'Leaving will pause the match and may close the current room.'),
      isZh.value ? '确认离开房间？' : 'Leave this room?',
      {
        confirmButtonText: isZh.value ? '离开房间' : 'Leave room',
        cancelButtonText: isZh.value ? '继续对局' : 'Keep playing',
        type: 'warning',
        customClass: 'postsoma-alert-dialog',
        showClose: false,
        distinguishCancelAndClose: true
      }
    )
    return true
  } catch {
    return false
  }
}

async function requestLeaveRoom() {
  if (await confirmRoomExit()) handleBackToLobby()
}

async function handleRematch() {
  const heroName = (
    onlineStore.heroPlayer?.display_name ||
    localStorage.getItem('poker_hvh_name') ||
    'Player 1'
  ).trim() || 'Player 1'
  const mode = onlineStore.roomMode || 'hvsh'
  const aiConfig = onlineStore.lastAiConfig ? { ...onlineStore.lastAiConfig } : null

  // After a refresh the BYOK key is intentionally gone from memory; never start
  // a new AI room with a missing or stale credential.
  if (mode === 'human_vs_ai' && (!aiConfig || !aiConfig.provider_name || !aiConfig.model || !aiConfig.api_key)) {
    ElMessage.warning(isZh.value
      ? '刷新页面后不会保留 API Key，请重新填写 BYOK 设置后再开始 AI 对局。'
      : 'API keys are not kept after a page refresh. Please re-enter your BYOK settings to start a new AI match.')
    allowNextRouteLeave = true
    cleanupRoomState()
    await router.push({ name: 'Home', query: { mode: 'hva' } })
    return
  }

  isCreatingRematch.value = true

  try {
    // Create the replacement room BEFORE discarding the current match review or BYOK config.
    const newRoomId = await onlineStore.createRoom(mode, heroName, aiConfig)
    await router.push({ name: 'Room', params: { id: newRoomId } })
    // The route-param watcher above reconnects to the new room session.
    if (mode === 'hvsh') {
      const inviteUrl = `${window.location.origin}/?room=${newRoomId}`
      try { await navigator.clipboard.writeText(inviteUrl) } catch {}
      ElMessage.success(isZh.value ? `已创建新房间 ${newRoomId}，邀请链接已复制，快发给好友吧！` : `Rematch room ${newRoomId} created! Invite link copied to clipboard.`)
    } else {
      ElMessage.success(isZh.value ? `已开启新一局 AI 对战（房间 ${newRoomId}）` : `Rematch room created! Room ID: ${newRoomId}`)
    }
  } catch (e) {
    const reason = describeOnlineError(e?.code, e?.message, isZh.value)
    ElMessage.error((isZh.value ? '无法创建新房间：' : 'Could not create rematch room: ') + reason)
  } finally {
    isCreatingRematch.value = false
  }
}

function cleanupRoomState() {
  if (isCreatingRematch.value) return
  if (onlineStore.roomId || onlineStore.connectionStatus !== 'disconnected') {
    onlineStore.leaveRoom()
  }
}
</script>

<style scoped>
.room-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  background:
    radial-gradient(circle at 50% 25%, rgba(15, 74, 50, 0.36), transparent 34rem),
    radial-gradient(circle at 16% 86%, rgba(101, 28, 32, 0.2), transparent 24rem),
    radial-gradient(circle at 88% 78%, rgba(217, 173, 88, 0.09), transparent 22rem),
    var(--bg-app);
  color: var(--text-primary);
  font-family: var(--font-family);
  overflow: hidden;
  position: relative;
}

.room-banner {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding: 0.55rem 1rem;
  font-size: var(--text-sm);
  line-height: 1.45;
  text-align: center;
  border-bottom: 1px solid var(--border-subtle);
}

.room-banner-info {
  background: rgba(217, 173, 88, 0.12);
  color: var(--accent-turn);
}

.room-banner-error {
  background: rgba(230, 111, 104, 0.12);
  color: var(--danger);
}

.banner-dismiss {
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0.25rem 0.7rem;
  border-radius: var(--radius-sm);
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.main-viewport {
  flex:1;
  min-height:0;
  display:grid;
  grid-template-rows:minmax(0,1fr) auto;
  position:relative;
  overflow-y:auto;
  overflow-x:hidden;
  overflow-anchor:none;
}
.side-panel-backdrop {
  position:absolute;
  inset:0;
  z-index:90;
  border:0;
  background:rgba(3, 7, 10, 0.48);
  cursor:default;
  backdrop-filter:blur(2px);
}
.table-container { min-height:240px; display:flex; flex-direction:column; }
.action-panel-zone {
  height:auto; min-height:0; overflow:visible;
  padding:.25rem 1rem max(.5rem,env(safe-area-inset-bottom));
  display:flex; flex-direction:column; align-items:center; justify-content:flex-end;
  position:relative; z-index:50;
}
.action-panel-zone > * { flex-shrink:0; margin-top:auto; }
.action-panel-zone > .hand-result-center { margin-top:0; }
.between-hands { width:min(680px,100%); text-align:center; color:var(--text-secondary); padding:1rem; }

.debug-overlay {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 320px;
  z-index: 500;
  box-shadow: 5px 0 15px rgba(0,0,0,0.5);
  background: rgba(0, 0, 0, 0.9);
}

@media (min-width:721px) {
 .table-container { min-height:320px; }
}
@media (max-width:720px) {
 .table-container { min-height:210px; }
 .action-panel-zone { padding:.2rem .45rem max(.45rem,env(safe-area-inset-bottom)); }
 .action-panel-zone :deep(.action-panel-container) { padding:0; }
 .action-panel-zone :deep(.action-card) { padding:.5rem .55rem; }
 .action-panel-zone :deep(.act-btn) { height:46px; }
 .action-panel-zone :deep(.raise-control) { gap:.38rem; padding:.5rem .55rem; }
}
@media (min-width:721px) and (max-height:500px) {
 .main-viewport { grid-template-columns:minmax(0,1fr) minmax(300px,42%); grid-template-rows:minmax(0,1fr); }
 .table-container { min-height:300px; }
 .action-panel-zone { padding:.35rem .5rem max(.5rem,env(safe-area-inset-bottom)); }
}
@media (prefers-reduced-motion:reduce) {
 .room-shell :deep(*) { animation:none!important; transition:none!important; }
}
</style>
