<template>
  <div class="overlay-container" v-if="isVisible">
    <!-- Game Over State: only show after isGameOverPending completes -->
    <GameOverOverlay
      v-if="showGameOver"
      :result="onlineStore.latestGameResult"
      @rematch="$emit('rematch')"
      @back-to-lobby="$emit('back-to-lobby')"
    />

    <!-- Terminal: the server closed the room normally or the credential/room is gone -->
    <div v-else-if="onlineStore.roomClosed" class="blocking-state error" role="alert">
      <h3>{{ closedCopy.title }}</h3>
      <p class="blocking-detail">{{ closedCopy.detail }}</p>
      <div class="blocking-actions">
        <button type="button" class="primary-blocking-btn" @click="$emit('back-to-lobby')">{{ isZh ? '返回大厅' : 'Back to lobby' }}</button>
      </div>
    </div>

    <div v-else-if="onlineStore.isAiError" class="blocking-state error" role="alert">
      <h3>{{ aiErrorCopy }}</h3>
      <div class="blocking-actions">
        <button type="button" class="primary-blocking-btn" @click="onlineStore.retryAiTurn()">{{ isZh ? '重试 AI 回合' : 'Retry AI turn' }}</button>
        <button type="button" class="secondary-blocking-btn" @click="$emit('back-to-lobby')">{{ isZh ? '返回检查 AI 设置' : 'Back to AI setup' }}</button>
      </div>
    </div>
    <div v-else-if="Object.keys(onlineStore.absentPlayers).length" class="blocking-state" role="status">
      <h3>{{ Object.values(onlineStore.absentPlayers).includes('left') ? (isZh ? '对手已离开房间' : 'Opponent left the room') : (isZh ? '对手连接中断' : 'Opponent disconnected') }}</h3>
      <p>{{ isZh ? (Object.values(onlineStore.absentPlayers).includes('left') ? '牌局已暂停。' : '牌局已暂停，等待对手重新连接。') : 'Play is paused.' }}</p>
      <button type="button" @click="$emit('back-to-lobby')">{{ isZh ? '返回大厅' : 'Back to lobby' }}</button>
    </div>
    <!-- Waiting for Opponent State -->
    <div
      v-else-if="perceptualState === 'waiting_for_ai' && !onlineStore.publicState?.stage"
      class="blocking-state"
      role="status"
      aria-live="polite"
    >
      <div class="spinner"></div>
      <h3>{{ isAiRoom ? (isZh ? '正在准备 AI 牌桌…' : 'Preparing the AI table…') : (isZh ? '等待对手入座…' : 'Waiting for opponent to sit down') }}</h3>
    </div>

    <!-- Reconnecting State -->
    <div v-else-if="onlineStore.connectionStatus !== 'connected'" class="blocking-state error" role="alert">
      <div class="spinner"></div>
      <h3>{{ connectionLostCopy }}</h3>
      <button v-if="onlineStore.connectionStatus !== 'connecting'" type="button" @click="onlineStore.connectWebSocket()">{{ isZh ? '重新连接' : 'Reconnect' }}</button>
    </div>
  </div>
</template>

<script setup>
import { isZh } from '@/i18n/locale.js'
import { computed } from 'vue'
import { useOnlineStore, describeOnlineError } from '@/stores/online'
import GameOverOverlay from '@/components/online/GameOverOverlay.vue'

const props = defineProps({
  perceptualState: { type: String, required: true }
})

defineEmits(['rematch', 'back-to-lobby'])

const onlineStore = useOnlineStore()
const isAiRoom = computed(() => onlineStore.roomMode === 'human_vs_ai')

const showGameOver = computed(() => (
  onlineStore.isGameOver &&
  !onlineStore.isGameOverPending &&
  !!onlineStore.latestGameResult
))

const aiErrorCopy = computed(() => (
  describeOnlineError(onlineStore.errorCode, onlineStore.errorMessage, isZh.value)
))

const closedCopy = computed(() => {
  const zh = isZh.value
  const code = onlineStore.errorCode || ''
  const titles = {
    ROOM_NOT_FOUND: zh ? '房间不存在或已关闭' : 'Room not found',
    ROOM_EXPIRED: zh ? '房间已过期关闭' : 'Room expired',
    INVALID_TOKEN: zh ? '房间凭证已失效' : 'Room credential expired'
  }
  const details = {
    ROOM_CLOSED: zh ? '本局已结束，服务器已正常关闭房间。' : 'This match has ended and the server closed the room.',
    ROOM_NOT_FOUND: zh ? '房间可能已过期或已被关闭，请返回大厅开始新的对局。' : 'The room may have expired or been closed. Return to the lobby to start a new match.',
    ROOM_EXPIRED: zh ? '房间长时间无活动或连接超时，已自动关闭。' : 'The room was closed after inactivity or a connection timeout.',
    INVALID_TOKEN: zh ? '请返回大厅重新加入房间。' : 'Return to the lobby and join the room again.'
  }
  return {
    title: titles[code] || (zh ? '房间已关闭' : 'Room closed'),
    detail: details[code] || describeOnlineError(code || 'ROOM_CLOSED', onlineStore.errorMessage, zh)
  }
})

const connectionLostCopy = computed(() => {
  if (onlineStore.connectionStatus === 'connecting') {
    return isZh.value ? '正在连接牌桌' : 'Connecting to the table'
  }
  if (onlineStore.errorCode === 'CONNECTION_REPLACED') {
    return isZh.value ? '连接已在其他页面接管' : 'Connection taken over in another tab'
  }
  return isZh.value ? '与牌桌的连接已中断' : 'Connection lost'
})

const isVisible = computed(() => {
  if (showGameOver.value) return true
  if (onlineStore.roomClosed) return true
  if (onlineStore.isAiError) return true
  if (Object.keys(onlineStore.absentPlayers).length) return true
  if (onlineStore.connectionStatus !== 'connected') return true
  // Initial loading before stage is set
  if (props.perceptualState === 'waiting_for_ai' && !onlineStore.publicState?.stage) return true
  return false
})
</script>

<style scoped>
.overlay-container {
  overscroll-behavior: contain;
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: var(--z-overlay);
  pointer-events: all;
  background: var(--material-backdrop);
  backdrop-filter: var(--blur-backdrop);
  -webkit-backdrop-filter: var(--blur-backdrop);
  display: flex;
  align-items: center;
  justify-content: center;
}

.blocking-state {
  max-width:calc(100% - 2rem);
  max-height:calc(100% - 2rem);
  overflow:auto;
  text-align:center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
  background: var(--material-sheet);
  padding: clamp(1rem, 4vw, 3rem);
  border-radius: 22px;
  border: 1px solid var(--border-strong);
  box-shadow: var(--specular-top), var(--shadow-lg);
}

.blocking-state button { min-height:44px; padding:.5rem 1rem; cursor:pointer; }
.blocking-actions { display:flex; flex-wrap:wrap; gap:.75rem; justify-content:center; }
.blocking-state button {
  border-radius: var(--radius-md);
  background: var(--bg-panel-raised);
  border: 1px solid var(--border-strong);
  color: var(--text-primary);
  font-weight: 600;
}
.blocking-state button.primary-blocking-btn {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  color: var(--text-inverse);
}

.blocking-state h3 {
  margin: 0;
  color: var(--text-secondary);
  font-weight: 600;
  letter-spacing: 0;
}

.blocking-state.error {
  border-color: rgba(230, 111, 104, 0.34);
}

.blocking-state.error h3 {
  color: var(--danger);
}

.blocking-detail {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(217, 173, 88, 0.2);
  border-top-color: var(--accent-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.blocking-state.error .spinner {
  border: 3px solid rgba(230, 111, 104, 0.2);
  border-top-color: var(--danger);
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
