<template>
  <div class="hand-result-center">
    <div class="result-live" role="status" aria-live="polite" aria-atomic="true">
      <div class="headline-row">
        <span class="winner-title">{{ summary }}</span>
        <span v-if="winningReason" class="winning-reason">· {{ winningReason }}</span>
      </div>

      <div v-if="result.ended_by === 'showdown'" class="result-comparison">
        <div v-for="player in result.showdown_info?.players || []" :key="player.player_id" class="result-player">
          <strong>{{ player.display_name || player.player_id }}</strong>
          <span>{{ isZh ? (player.hand_description_zh || player.hand_name_zh || player.hand_description) : (player.hand_description || player.hand_name) }}</span>
        </div>
      </div>
      <div class="amounts-row" v-if="amounts">
        <span class="amounts-tag">{{ amounts }}</span>
      </div>
    </div>

    <div v-if="hasAiReview || canStartNextHand" class="subline-row result-actions">
      <button v-if="hasAiReview" type="button" class="next-hand-btn review-btn" @click="$emit('open-ai-review')">
        {{ isZh ? '查看 AI 判断' : 'Review AI decision' }}
      </button>
      <span v-if="canStartNextHand && !isStartingNextHand && !nextHandTimedOut" class="auto-next-note">
        {{ isZh ? '数秒后自动发牌' : 'Auto-deals in a few seconds' }}
      </span>
      <span v-else-if="nextHandTimedOut" class="auto-next-note is-error" role="status">
        {{ isZh ? '尚未收到发牌确认，可以重试。' : 'No deal confirmation arrived. You can retry.' }}
      </span>
      <button
        v-if="canStartNextHand"
        type="button"
        class="next-hand-btn next-hand-primary"
        :disabled="isStartingNextHand"
        @click="startNextHand"
      >
        {{ isStartingNextHand
          ? (isZh ? '正在发牌…' : 'Dealing…')
          : nextHandTimedOut
            ? (isZh ? '重试下一手 →' : 'Retry next hand →')
            : (isZh ? '立即下一手 →' : 'Next hand now →') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { isZh } from '@/i18n/locale.js'
import { useOnlineStore } from '@/stores/online'

const props = defineProps({
  result: { type: Object, required: true }
})

const onlineStore = useOnlineStore()
defineEmits(['open-ai-review'])
const isStartingNextHand = ref(false)
const nextHandTimedOut = ref(false)
let nextHandResetTimer = null
const hasAiReview = computed(() => onlineStore.rawEventLog.some(event => event.type === 'ai_thought' && event.payload?.hand_number === props.result.hand_number))
const canStartNextHand = computed(() => (
  !onlineStore.isGameOver &&
  !!onlineStore.publicState?.can_start_next_hand
))

const summary = computed(() => {
  const winners = props.result.winners || []
  if (winners.length > 1) return isZh.value ? '分池' : 'Split pot'
  const name = winners[0]?.display_name || winners[0]?.player_id || ''
  return `${name} ${isZh.value ? '获胜' : 'wins'}`
})

const zhHandNames = {
  'High Card': '高牌',
  'One Pair': '一对',
  'Pair': '一对',
  'Two Pair': '两对',
  'Three of a Kind': '三条',
  'Straight': '顺子',
  'Flush': '同花',
  'Full House': '葫芦',
  'Four of a Kind': '四条',
  'Straight Flush': '同花顺',
  'Royal Flush': '皇家同花顺'
}

const winningReason = computed(() => {
  const res = props.result
  if (!res) return ''

  if (res.ended_by === 'fold') {
    const heroWon = (res.winners || []).some(w => w.player_id === onlineStore.playerId)
    if (heroWon) return isZh.value ? '对手弃牌' : 'Opponent folded'
    return isZh.value ? '你弃牌' : 'You folded'
  }

  const sInfo = res.showdown_info
  if (!sInfo) return ''

  if (isZh.value) {
    if (sInfo.winning_hand_desc_zh) return sInfo.winning_hand_desc_zh
    const firstWinnerId = res.winners?.[0]?.player_id
    const winnerPlayer = sInfo.players?.find(p => p.player_id === firstWinnerId)
    if (winnerPlayer) {
      if (winnerPlayer.hand_description_zh) return winnerPlayer.hand_description_zh
      if (winnerPlayer.hand_name_zh) return winnerPlayer.hand_name_zh
      if (winnerPlayer.hand_name && zhHandNames[winnerPlayer.hand_name]) return zhHandNames[winnerPlayer.hand_name]
      if (winnerPlayer.hand_description) return winnerPlayer.hand_description
    }
    if (sInfo.winning_hand_desc) return sInfo.winning_hand_desc
  } else {
    if (sInfo.winning_hand_desc) return sInfo.winning_hand_desc
    const firstWinnerId = res.winners?.[0]?.player_id
    const winnerPlayer = sInfo.players?.find(p => p.player_id === firstWinnerId)
    if (winnerPlayer?.hand_description) return winnerPlayer.hand_description
    if (winnerPlayer?.hand_name) return winnerPlayer.hand_name
  }

  return ''
})

const amounts = computed(() =>
  (props.result.winners || []).map(w => {
    const net = props.result.settlements?.find(p => p.player_id === w.player_id)?.net_change
    const received = `${w.display_name || w.player_id} ${isZh.value ? '获发' : 'awarded'} ${w.amount}`
    return net == null ? received : `${received} · ${isZh.value ? '本手净变化' : 'net'} ${net > 0 ? '+' : ''}${net}`
  }).join(' · ')
)

function startNextHand() {
  if (isStartingNextHand.value) return
  nextHandTimedOut.value = false
  isStartingNextHand.value = true
  if (!onlineStore.startNextHand()) {
    isStartingNextHand.value = false
    return
  }
  nextHandResetTimer = window.setTimeout(() => {
    isStartingNextHand.value = false
    nextHandTimedOut.value = true
    nextHandResetTimer = null
  }, 5000)
}

onBeforeUnmount(() => {
  if (nextHandResetTimer) window.clearTimeout(nextHandResetTimer)
})
</script>

<style scoped>
.hand-result-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  color: var(--accent-primary);
  text-align: center;
  font-size: var(--text-base);
  line-height: 1.35;
  background: rgba(14, 19, 24, 0.92);
  border: 1px solid rgba(217, 173, 88, 0.4);
  border-radius: var(--radius-md);
  padding: 0.45rem 1.15rem;
  backdrop-filter: blur(10px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5);
  width:min(680px,100%);
  white-space:normal;
  overflow-wrap:anywhere;
}

.result-live { width:100%; display:flex; flex-direction:column; align-items:center; gap:.25rem; }
.result-comparison { width:100%; display:grid; gap:.35rem; margin:.4rem 0; }
.result-player { display:flex; justify-content:space-between; gap:.65rem; color:var(--text-secondary); font-size:var(--text-sm); text-align:left; }
.result-player strong { flex-shrink:0; color:var(--text-primary); }

.headline-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.winner-title {
  font-weight: 700;
  color: var(--accent-turn);
  letter-spacing: 0.02em;
}

.winning-reason {
  color: #fff;
  font-weight: 700;
  background: rgba(217, 173, 88, 0.2);
  border: 1px solid rgba(217, 173, 88, 0.35);
  padding: 0.08rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: var(--text-sm);
}

.amounts-row,
.subline-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  font-size: var(--text-sm);
}

.result-actions { margin-top: 0.2rem; }
.auto-next-note { color: var(--text-tertiary); font-size: var(--text-xs); font-weight: 600; }
.auto-next-note.is-error { color: var(--warning); }

.amounts-tag {
  color: var(--text-secondary);
  font-weight: 700;
}

.next-hand-btn {
  min-height: 44px;
  pointer-events: auto;
  padding: 0.18rem 0.68rem;
  border-radius: var(--radius-pill);
  background: transparent;
  border: 1px solid rgba(217, 173, 88, 0.42);
  color: var(--accent-primary-strong);
  font-size: var(--text-sm);
  font-weight: 700;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}

.review-btn {
  background: rgba(217, 173, 88, 0.12);
}

.review-btn:hover {
  background: rgba(217, 173, 88, 0.22);
}

.next-hand-primary {
  background: var(--accent-primary);
  color: var(--text-inverse);
}

.next-hand-primary:hover {
  background: var(--accent-primary);
  filter: brightness(1.08);
}

.next-hand-btn:disabled {
  cursor: wait;
  opacity: 0.66;
}

.next-hand-btn:focus-visible {
  outline: 2px solid var(--accent-turn);
  outline-offset: 2px;
}
</style>
