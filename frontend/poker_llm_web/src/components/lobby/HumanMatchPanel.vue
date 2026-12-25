<template>
  <ElementThemeShell>
  <div class="panel-container">
    <div class="panel-card">
      <div
        class="lobby-segmented"
        role="tablist"
        :aria-label="isZh ? '创建或加入房间' : 'Host or join a room'"
        @keydown="handleTabKeydown"
      >
        <button
          id="hvh-tab-host"
          ref="hostTabBtn"
          type="button"
          role="tab"
          class="lobby-segment-btn"
          :class="{ 'is-active': activeTab === 'host' }"
          :aria-selected="activeTab === 'host'"
          aria-controls="hvh-panel-host"
          :tabindex="activeTab === 'host' ? 0 : -1"
          @click="activeTab = 'host'"
        >
          {{ copy.hostTab }}
        </button>
        <button
          id="hvh-tab-join"
          ref="joinTabBtn"
          type="button"
          role="tab"
          class="lobby-segment-btn"
          :class="{ 'is-active': activeTab === 'join' }"
          :aria-selected="activeTab === 'join'"
          aria-controls="hvh-panel-join"
          :tabindex="activeTab === 'join' ? 0 : -1"
          @click="activeTab = 'join'"
        >
          {{ copy.joinTab }}
        </button>
      </div>

      <div
        v-if="activeTab === 'host'"
        id="hvh-panel-host"
        role="tabpanel"
        aria-labelledby="hvh-tab-host"
        class="tab-content"
      >
        <div class="form-group">
          <label for="hvh-host-name">{{ copy.displayName }}</label>
          <el-input id="hvh-host-name" v-model="displayName" name="display-name" autocomplete="nickname" spellcheck="false" :placeholder="copy.namePlaceholder" class="panel-input" />
        </div>
        <div class="action-wrapper">
          <el-button type="primary" class="panel-btn submit-btn" @click="handleCreate" :loading="loading">
            {{ copy.createRoom }}
          </el-button>
        </div>
      </div>

      <div
        v-else
        id="hvh-panel-join"
        role="tabpanel"
        aria-labelledby="hvh-tab-join"
        class="tab-content"
      >
        <div v-if="props.prefilledRoomId" class="invite-banner">
          <div class="invite-badge">{{ copy.invitedBadge }}</div>
          <div class="invite-desc">{{ copy.invitedDesc }}: <code>{{ props.prefilledRoomId }}</code></div>
        </div>

        <div class="form-group">
          <label for="hvh-join-name">{{ copy.displayName }}</label>
          <el-input
            id="hvh-join-name"
            v-model="joinDisplayName"
            name="join-display-name"
            autocomplete="nickname"
            spellcheck="false"
            :placeholder="copy.namePlaceholder"
            class="panel-input"
            @keyup.enter="handleJoin"
          />
        </div>
        <div class="form-group">
          <label for="hvh-room-id">Room ID</label>
          <el-input
            id="hvh-room-id"
            v-model="joinRoomId"
            name="room-id"
            autocomplete="off"
            spellcheck="false"
            :placeholder="copy.roomPlaceholder"
            class="panel-input"
            :disabled="Boolean(props.prefilledRoomId)"
            @keyup.enter="handleJoin"
          />
        </div>
        <div class="action-wrapper">
          <el-button class="panel-btn join-btn" @click="handleJoin" :loading="loading" :disabled="!joinRoomId">
            {{ props.prefilledRoomId ? copy.joinInvitedRoom : copy.joinRoom }}
          </el-button>
        </div>
      </div>
    </div>
  </div>
  </ElementThemeShell>
</template>

<script setup>
import { computed, nextTick, ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { useOnlineStore } from '@/stores/online'
import { ElButton, ElInput, ElMessage } from 'element-plus'
import ElementThemeShell from '@/components/common/ElementThemeShell.vue'
import { isZh } from '@/i18n/locale.js'

const props = defineProps({
  prefilledRoomId: {
    type: String,
    default: ''
  }
})

const router = useRouter()
const onlineStore = useOnlineStore()

const activeTab = ref('host')
const loading = ref(false)
const hostTabBtn = ref(null)
const joinTabBtn = ref(null)

const handleTabKeydown = (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  let nextTab = activeTab.value
  if (event.key === 'Home') nextTab = 'host'
  else if (event.key === 'End') nextTab = 'join'
  else nextTab = activeTab.value === 'host' ? 'join' : 'host'
  activeTab.value = nextTab
  nextTick(() => {
    const target = nextTab === 'host' ? hostTabBtn.value : joinTabBtn.value
    target?.focus?.()
  })
}

const displayName = ref(localStorage.getItem('poker_hvh_name') || 'Player 1')
const joinDisplayName = ref(localStorage.getItem('poker_hvh_name') || 'Player 2')
const joinRoomId = ref('')

// When an invite link provides a room ID, switch to Join tab and pre-fill it
watchEffect(() => {
  if (props.prefilledRoomId) {
    joinRoomId.value = props.prefilledRoomId
    activeTab.value = 'join'
  }
})

const copy = computed(() => isZh.value
  ? {
      hostTab: '创建房间',
      joinTab: '加入房间',
      displayName: '显示名称',
      namePlaceholder: '输入你的名称',
      roomPlaceholder: '输入房间 ID',
      createRoom: '创建房间',
      joinRoom: '加入房间',
      joinInvitedRoom: '立即进入房间',
      invitedBadge: '邀请函',
      invitedDesc: '受邀加入对局房间',
      nameRequired: '请输入显示名称。',
      createFailed: '创建房间失败。',
      joinRequired: '请输入名称和 Room ID。',
      joinFailed: '加入房间失败。',
      roomNotFound: '房间不存在或已过期解散。',
      roomFull: '房间已满（仅限 2 人 Heads-Up）。'
    }
  : {
      hostTab: 'Host a Game',
      joinTab: 'Join a Game',
      displayName: 'Display Name',
      namePlaceholder: 'Enter your name',
      roomPlaceholder: 'Enter room ID',
      createRoom: 'Create Room',
      joinRoom: 'Join Room',
      joinInvitedRoom: 'Join Match Now',
      invitedBadge: 'Invite',
      invitedDesc: 'Invited to match room',
      nameRequired: 'Display name is required.',
      createFailed: 'Failed to create room.',
      joinRequired: 'Name and Room ID are required.',
      joinFailed: 'Failed to join room.',
      roomNotFound: 'Room not found or expired.',
      roomFull: 'Room is full (2 players max).'
    })

const handleCreate = async () => {
  const cleanName = displayName.value.trim()
  if (!cleanName) return ElMessage.warning(copy.value.nameRequired)
  localStorage.setItem('poker_hvh_name', cleanName)
  
  loading.value = true
  try {
    const roomId = await onlineStore.createRoom('hvsh', cleanName)
    router.replace(`/room/${encodeURIComponent(roomId)}`)
  } catch (err) {
    ElMessage.error(err.message || copy.value.createFailed)
  } finally {
    loading.value = false
  }
}

const handleJoin = async () => {
  const cleanName = joinDisplayName.value.trim()
  const cleanRoomId = joinRoomId.value.trim()
  if (!cleanName || !cleanRoomId) return ElMessage.warning(copy.value.joinRequired)
  localStorage.setItem('poker_hvh_name', cleanName)
  
  loading.value = true
  try {
    await onlineStore.joinRoom(cleanRoomId, cleanName)
    router.replace(`/room/${encodeURIComponent(cleanRoomId)}`)
  } catch (err) {
    let msg = err.message || copy.value.joinFailed
    if (msg.includes('Room not found')) {
      msg = copy.value.roomNotFound
    } else if (msg.includes('Room is full')) {
      msg = copy.value.roomFull
    }
    ElMessage.error(msg)
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.panel-container {
  display: flex;
  justify-content: center;
  width: 100%;
  min-width: 0;
}

.panel-card {
  width: 100%;
  max-width: 440px;
  min-width: 0;
  overflow-x: clip;
  background: var(--bg-panel);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: 1.5rem 2rem 2.5rem;
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(18px);
}

.tab-content {
  margin-top: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.invite-banner {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  background: rgba(217, 173, 88, 0.12);
  border: 1px solid rgba(217, 173, 88, 0.35);
  border-radius: var(--radius-md);
}

.invite-badge {
  font-size: var(--text-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 0.2rem 0.5rem;
  background: var(--accent-primary);
  color: var(--text-inverse);
  border-radius: var(--radius-pill);
  white-space: nowrap;
}

.invite-desc {
  font-size: var(--text-sm);
  color: var(--text-primary);
  font-weight: 600;
}

.invite-desc code {
  color: var(--accent-primary-strong);
  font-weight: 700;
  padding: 0.15rem 0.35rem;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 4px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.form-group label {
  font-size: var(--text-sm);
  color: var(--text-secondary);
  font-weight: 600;
}

.panel-input {
  /* Inner styles inherit from element-plus but can be overridden globally if needed */
}

.action-wrapper {
  margin-top: 1rem;
}

.panel-btn {
  width: 100%;
  height: 48px;
  font-size: var(--text-base);
  font-weight: 700;
  border-radius: var(--radius-md);
  letter-spacing: 0;
  margin-left: 0;
}

.submit-btn {
  background-color: var(--accent-friend);
  border-color: var(--accent-friend);
  color: var(--text-primary);
}
.submit-btn:hover {
  background-color: var(--burgundy-rich);
  border-color: var(--burgundy-rich);
}

.join-btn {
  background-color: var(--accent-primary) !important;
  border-color: var(--accent-primary) !important;
  color: var(--text-inverse) !important;
}
.join-btn:hover:not(:disabled):not(.is-disabled) {
  background-color: var(--accent-primary-strong) !important;
  border-color: var(--accent-primary-strong) !important;
}
.join-btn:disabled,
.join-btn.is-disabled {
  background-color: rgba(255, 255, 255, 0.04) !important;
  border-color: var(--hairline-border) !important;
  color: var(--text-tertiary) !important;
}

.lobby-segmented {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(7, 5, 4, 0.6);
  border: 1px solid var(--hairline-border);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35);
}

.lobby-segment-btn {
  min-height: 44px;
  padding: 0 0.9rem;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-tertiary);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  transition: color 0.18s ease, background-color 0.18s ease, transform 0.14s var(--ease-apple);
}

.lobby-segment-btn:active {
  transform: scale(0.97);
}

.lobby-segment-btn.is-active {
  color: var(--text-primary);
  background: var(--bg-panel-raised);
  box-shadow: var(--specular-top), var(--shadow-sm);
}

.lobby-segment-btn:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

@media (hover: hover) {
  .lobby-segment-btn:not(.is-active):hover {
    color: var(--text-secondary);
  }
}

@media (max-width: 560px) {
  .panel-card {
    padding: 1.25rem 1rem 1.5rem;
  }
}
</style>
