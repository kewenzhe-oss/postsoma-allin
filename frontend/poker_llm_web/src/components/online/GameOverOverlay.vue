<template>
  <!--
    GameOverOverlay.vue
    Shown when game_status === "game_over" or latestGameResult is set.
    Covers the table surface (not the header or debug panel).
  -->
  <div
    ref="dialogRoot"
    class="game-over-overlay"
    role="dialog"
    aria-modal="true"
    aria-labelledby="game-over-title"
    tabindex="-1"
    @keydown="handleDialogKeydown"
  >
    <div class="game-over-card">
      <!-- Title -->
      <div class="go-header">
        <h2 id="game-over-title" class="go-title">{{ isZh ? '本场对局结束' : 'Game over' }}</h2>
      </div>

      <!-- Match winner -->
      <div class="match-winner" v-if="result.winner">
        <span class="winner-label">{{ isZh ? '对局获胜者' : 'Match winner' }}</span>
        <div class="winner-row">
          <span class="winner-name">{{ result.winner.display_name || result.winner.player_id }}</span>
          <span class="winner-chips">{{ result.winner.chips }} {{ isZh ? '筹码' : 'chips' }}</span>
        </div>
      </div>

      <section v-if="result.player_statistics" class="match-review">
        <p class="sr-only" role="status" aria-live="polite">{{ reviewAnnouncement }}</p>
        <div class="review-header">
          <div>
            <h3>{{ isZh ? 'AI 对局复盘' : 'AI Match Review' }}</h3>
            <p class="review-sample">{{ isZh ? `样本：${result.player_statistics.hands} 手` : `Sample: ${result.player_statistics.hands} hands` }}</p>
          </div>
          <span v-if="structuredReview?.style_label" class="style-badge">{{ structuredReview.style_label }}</span>
        </div>

        <div class="review-stats">
          <div class="stat-tile">
            <span>{{ isZh ? '入池率' : 'VPIP' }}</span>
            <strong class="num">{{ rate(result.player_statistics.vpip_count, result.player_statistics.hands) }}</strong>
            <small class="num">{{ result.player_statistics.vpip_count }}/{{ result.player_statistics.hands }}</small>
          </div>
          <div class="stat-tile">
            <span>{{ isZh ? '翻前加注' : 'PFR' }}</span>
            <strong class="num">{{ rate(result.player_statistics.pfr_count, result.player_statistics.hands) }}</strong>
            <small class="num">{{ result.player_statistics.pfr_count }}/{{ result.player_statistics.hands }}</small>
          </div>
          <div class="stat-tile">
            <span>{{ isZh ? '受压弃牌' : 'Fold vs Raise' }}</span>
            <strong class="num">{{ rate(result.player_statistics.fold_to_pressure_count, result.player_statistics.pressure_opportunities) }}</strong>
            <small class="num">{{ result.player_statistics.fold_to_pressure_count }}/{{ result.player_statistics.pressure_opportunities }}</small>
          </div>
          <div class="stat-tile">
            <span>{{ isZh ? '摊牌胜率' : 'Showdown Win' }}</span>
            <strong class="num">{{ rate(result.player_statistics.showdown_wins, result.player_statistics.showdowns) }}</strong>
            <small class="num">{{ result.player_statistics.showdown_wins }}/{{ result.player_statistics.showdowns }}</small>
          </div>
          <div class="stat-tile">
            <span>{{ isZh ? '河牌施压' : 'River Pressure' }}</span>
            <strong class="num">{{ result.player_statistics.river_aggression_count ?? 0 }}</strong>
            <small>{{ isZh ? '次激进行动' : 'aggressive' }}</small>
          </div>
          <div class="stat-tile">
            <span>{{ isZh ? '全下次数' : 'All-ins' }}</span>
            <strong class="num">{{ result.player_statistics.all_in_count ?? 0 }}</strong>
            <small>{{ isZh ? '总加注' : 'raises' }}: {{ result.player_statistics.raise_count ?? 0 }}</small>
          </div>
        </div>

        <div v-if="structuredReview" class="review-sections">
          <div v-if="structuredReview.style_verdict" class="review-block review-block-accent">
            <div class="review-block-label">{{ isZh ? '01 · 整体风格判断' : '01 · Overall Style' }}</div>
            <p class="review-text">{{ structuredReview.style_verdict }}</p>
          </div>

          <div v-if="structuredReview.play_pattern" class="review-block">
            <div class="review-block-label">{{ isZh ? '02 · 牌路与打法特征' : '02 · Play Pattern' }}</div>
            <p class="review-text">{{ structuredReview.play_pattern }}</p>
          </div>

          <div v-if="structuredReview.data_summary" class="review-block">
            <div class="review-block-label">{{ isZh ? '03 · 数据解读' : '03 · Data Summary' }}</div>
            <p class="review-text">{{ structuredReview.data_summary }}</p>
          </div>

          <div v-if="structuredReview.improvements?.length" class="review-block">
            <div class="review-block-label">{{ isZh ? '04 · 改进建议' : '04 · How to Improve' }}</div>
            <ol class="improvement-list">
              <li v-for="(tip, tipIndex) in structuredReview.improvements" :key="tipIndex" class="improvement-item">
                <span class="improvement-num num">{{ String(tipIndex + 1).padStart(2, '0') }}</span>
                <span class="improvement-copy">{{ tip }}</span>
              </li>
            </ol>
          </div>
        </div>
        <div v-else-if="plainReviewText" class="review-block">
          <div class="review-block-label">{{ isZh ? 'AI 的观察' : 'AI Observations' }}</div>
          <p class="review-text">{{ plainReviewText }}</p>
        </div>
        <div v-else-if="reviewConnectionFailed" class="review-fallback-row">
          <p class="review-status-note">
            {{ isZh ? '牌桌连接已中断，重新连接后才能重试 AI 复盘。' : 'The table connection was lost. Reconnect before retrying the AI review.' }}
          </p>
          <button
            type="button"
            class="btn-retry-review"
            @click="onlineStore.connectWebSocket()"
          >
            {{ isZh ? '重新连接' : 'Reconnect' }}
          </button>
        </div>
        <div v-else-if="reviewRetryTimedOut" class="review-fallback-row">
          <p class="review-status-note">
            {{ isZh ? 'AI 复盘超过预期时间仍未完成，你仍可查看上方本场统计并重试。' : 'The AI review is taking longer than expected. Your match statistics remain available, and you can retry.' }}
          </p>
          <button
            type="button"
            class="btn-retry-review"
            @click="retryReview"
          >
            {{ isZh ? '重试生成' : 'Retry Review' }}
          </button>
        </div>
        <p v-else-if="result.review?.status === 'pending'" class="review-status-note">
          {{ isZh ? 'AI 正在结合全场牌局整理深度复盘…' : 'AI is analyzing your hands for a full match review…' }}
        </p>
        <div v-else class="review-fallback-row">
          <p class="review-status-note">{{ reviewErrorMessage }}</p>
          <button
            v-if="reviewCanRetry"
            type="button"
            class="btn-retry-review"
            @click="retryReview"
          >
            {{ isZh ? '重试生成' : 'Retry Review' }}
          </button>
        </div>
      </section>

      <!-- Deciding Hand Recap -->
      <div class="deciding-hand-recap" v-if="result.deciding_hand">
        <div class="recap-header">
          <span class="recap-badge">{{ isZh ? '决定胜负的一手' : 'DECIDING HAND' }} #{{ result.deciding_hand.hand_number }}</span>
          <span class="recap-ended-by">{{ result.deciding_hand.ended_by === 'showdown' ? (isZh ? '摊牌' : 'Showdown') : (isZh ? '弃牌结束' : 'Fold') }}</span>
        </div>

        <div class="recap-winning-reason" v-if="result.deciding_hand.winning_reason || result.deciding_hand.ended_by === 'fold'">
          {{ result.deciding_hand.ended_by === 'fold' ? foldEndCopy : (isZh ? (result.deciding_hand.winning_reason_zh || result.deciding_hand.showdown_info?.winning_reason_zh || result.deciding_hand.winning_reason) : result.deciding_hand.winning_reason) }}
        </div>

        <!-- Community Cards -->
        <div class="recap-board" v-if="result.deciding_hand.community_cards && result.deciding_hand.community_cards.length > 0">
          <div class="recap-label">{{ isZh ? '公共牌' : 'BOARD' }}</div>
          <div class="recap-cards-row">
            <CardView
              v-for="(card, cIdx) in result.deciding_hand.community_cards"
              :key="cIdx"
              :cardStr="card"
              :visible="true"
              :highlighted="isDecidingWinningCard(card)"
              class="recap-card"
            />
          </div>
        </div>

        <!-- Showdown Players Comparison -->
        <div class="recap-players-grid" v-if="result.deciding_hand.showdown_info?.players">
          <div
            v-for="p in result.deciding_hand.showdown_info.players"
            :key="p.player_id"
            class="recap-player-card"
            :class="{ 'is-winner': isDecidingPlayerWinner(p.player_id) }"
          >
            <div class="recap-player-name">
              <span>{{ p.display_name }}</span>
              <span v-if="isDecidingPlayerWinner(p.player_id)" class="recap-winner-tag">{{ result.deciding_hand?.winners?.length > 1 ? (isZh ? '分池' : 'Split') : (isZh ? '获胜' : 'Winner') }}</span>
            </div>
            <div class="recap-hole-cards">
              <CardView
                v-for="(card, cIdx) in p.hole_cards"
                :key="cIdx"
                :cardStr="card"
                :visible="true"
                :highlighted="isDecidingWinningCard(card)"
                class="recap-mini-card"
              />
            </div>
            <div class="recap-player-desc">{{ isZh ? (p.hand_description_zh || p.hand_name_zh || p.hand_description) : (p.hand_description || p.hand_name) }}</div>
          </div>
        </div>
      </div>

      <div v-if="result.deciding_hand?.settlements?.length" class="final-stacks">
        <div v-for="settlement in result.deciding_hand.settlements" :key="settlement.player_id" class="stack-row settlement-row">
          <span class="stack-name">{{ settlement.display_name }}</span>
          <span class="settlement-detail num">{{ formatSettlement(settlement) }}</span>
        </div>
      </div>
      <!-- Final stacks -->
      <div class="final-stacks" v-if="result.final_stacks && result.final_stacks.length">
        <div class="stacks-label">{{ isZh ? '最终筹码' : 'Final stacks' }}</div>
        <div
          v-for="(player, idx) in result.final_stacks"
          :key="idx"
          class="stack-row"
          :class="{ 'is-winner': result.winner && player.player_id === result.winner.player_id, 'is-bust': player.chips <= 0 }"
        >
          <span class="stack-name">{{ player.display_name || player.player_id }}</span>
          <span class="stack-chips">{{ player.chips }}</span>
        </div>
      </div>

      <!-- Action buttons -->
      <p v-if="requiresAiSetup" class="rematch-setup-note">
        {{ isZh ? '刷新页面后 API Key 不会保留。开始新一局前需要重新填写 AI 设置。' : 'Your API key is not kept after a page refresh. Re-enter the AI settings before starting another match.' }}
      </p>
      <div class="go-actions">
        <button type="button" class="btn-rematch" @click="emit('rematch')">
          {{ rematchLabel }}
        </button>
        <button type="button" class="btn-lobby" @click="emit('back-to-lobby')">
          {{ isZh ? '返回大厅' : 'Back to Lobby' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isZh } from '@/i18n/locale.js'
import CardView from './CardView.vue'
import { normalizeCard } from '@/utils/cardFormat'
import { describeOnlineError, useOnlineStore } from '@/stores/online'

const onlineStore = useOnlineStore()
const dialogRoot = ref(null)
const reviewRetryTimedOut = ref(false)
let returnFocusElement = null
let reviewStatusTimer = null

onMounted(() => {
  returnFocusElement = document.activeElement instanceof HTMLElement ? document.activeElement : null
  nextTick(() => dialogRoot.value?.focus())
})

onBeforeUnmount(() => {
  if (reviewStatusTimer) window.clearTimeout(reviewStatusTimer)
  nextTick(() => {
    if (returnFocusElement?.isConnected) returnFocusElement.focus()
  })
})

function handleDialogKeydown(event) {
  if (event.key !== 'Tab' || !dialogRoot.value) return
  const focusable = [...dialogRoot.value.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )]
  if (!focusable.length) return

  const first = focusable[0]
  const last = focusable.at(-1)
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRoot.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

const props = defineProps({
  /**
   * latestGameResult from online.js store:
   * {
   *   winner: { player_id, display_name, chips } | null,
   *   final_stacks: [{ player_id, display_name, chips }],
   *   deciding_hand: { ... } | null
   * }
   */
  result: {
    type: Object,
    required: true
  }
})

const emit = defineEmits(['rematch', 'back-to-lobby'])

const rate = (count, total) => total > 0 ? `${Math.round(count / total * 100)}%` : '—'

const activeReviewLocale = computed(() => {
  if (props.result?.review?.status !== 'ready') return null
  return isZh.value ? props.result.review.zh : props.result.review.en
})

const structuredReview = computed(() => {
  const val = activeReviewLocale.value
  return val && typeof val === 'object' ? val : null
})

const plainReviewText = computed(() => {
  const val = activeReviewLocale.value
  return typeof val === 'string' ? val : ''
})
const reviewConnectionFailed = computed(() => (
  onlineStore.errorCode === 'CONNECTION_LOST' &&
  onlineStore.connectionStatus !== 'connected'
))
const reviewErrorCode = computed(() => (
  String(props.result?.review?.error_code || '').trim().toUpperCase()
))
const reviewRetryUnavailable = computed(() => (
  reviewErrorCode.value === 'REVIEW_RETRY_EXPIRED' ||
  reviewErrorCode.value === 'REVIEW_RETRY_LIMIT'
))
const reviewCanRetry = computed(() => (
  props.result.review?.status === 'error' &&
  !reviewRetryUnavailable.value
))
const reviewErrorMessage = computed(() => {
  const fallback = isZh.value
    ? 'AI 复盘暂时无法生成，你仍可查看上方本场统计。'
    : 'AI review is unavailable. Your match statistics are shown above.'
  return reviewErrorCode.value
    ? describeOnlineError(reviewErrorCode.value, fallback, isZh.value)
    : fallback
})

function scheduleReviewTimeout(status) {
  if (reviewStatusTimer) {
    window.clearTimeout(reviewStatusTimer)
    reviewStatusTimer = null
  }
  reviewRetryTimedOut.value = false
  if (status !== 'pending') return
  reviewStatusTimer = window.setTimeout(() => {
    reviewRetryTimedOut.value = true
    reviewStatusTimer = null
  }, 75000)
}

function retryReview() {
  if (!onlineStore.retryMatchReview()) return
  scheduleReviewTimeout('pending')
}

watch(
  () => props.result.review?.status,
  scheduleReviewTimeout,
  { immediate: true }
)

const reviewAnnouncement = computed(() => {
  if (reviewConnectionFailed.value) {
    return isZh.value ? 'AI 复盘连接中断，请重新连接。' : 'The AI review connection was lost. Reconnect to continue.'
  }
  if (structuredReview.value || plainReviewText.value) {
    return isZh.value ? 'AI 对局复盘已完成。' : 'The AI match review is ready.'
  }
  if (reviewRetryTimedOut.value) {
    return isZh.value ? 'AI 复盘生成超时，可以重试。' : 'The AI review timed out and can be retried.'
  }
  if (props.result.review?.status === 'pending') {
    return isZh.value ? 'AI 正在生成对局复盘。' : 'The AI is generating the match review.'
  }
  if (props.result.review?.status === 'error') {
    if (reviewRetryUnavailable.value) return reviewErrorMessage.value
    return isZh.value ? 'AI 复盘生成失败，可以重试。' : 'The AI review failed and can be retried.'
  }
  return ''
})

const foldEndCopy = computed(() => {
  const heroWon = (props.result.deciding_hand?.winners || [])
    .some(w => w.player_id === onlineStore.playerId)
  if (heroWon) {
    return isZh.value ? '对手弃牌，未摊牌' : 'Opponent folded; no showdown'
  }
  return isZh.value ? '你弃牌，未摊牌' : 'You folded; no showdown'
})

const requiresAiSetup = computed(() => (
  onlineStore.roomMode === 'human_vs_ai' &&
  (!onlineStore.lastAiConfig ||
    !onlineStore.lastAiConfig.provider_name ||
    !onlineStore.lastAiConfig.model ||
    !onlineStore.lastAiConfig.api_key)
))
const rematchLabel = computed(() => {
  if (requiresAiSetup.value) {
    return isZh.value ? '重新填写 AI 设置' : 'Enter AI settings'
  }
  return isZh.value ? '再来一场' : 'Rematch'
})

const formatSettlement = (settlement) => {
  const net = `${settlement.net_change > 0 ? '+' : ''}${settlement.net_change}`
  if (isZh.value) {
    return `获得 ${settlement.received} · 退回 ${settlement.returned} · 净变化 ${net}`
  }
  return `Won ${settlement.received} · Returned ${settlement.returned} · Net ${net}`
}

const isDecidingWinningCard = (cardStr) => {
  const winningCards = props.result.deciding_hand?.winning_cards
  if (!winningCards || winningCards.length === 0 || !cardStr) return false
  const norm = normalizeCard(cardStr)
  if (!norm.valid) return false
  return winningCards.some(wc => {
    const wNorm = normalizeCard(wc)
    return wNorm.valid && wNorm.code === norm.code
  })
}

const isDecidingPlayerWinner = (playerId) => {
  const winners = props.result.deciding_hand?.winners || []
  return winners.some(w => w.player_id === playerId)
}
</script>

<style scoped>
.match-review {
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1rem;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.match-review h3, .match-review p { margin: 0; }
.review-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.review-header h3 {
  color: var(--text-primary);
  font-size: var(--text-base);
  font-weight: 700;
}
.review-sample {
  color: var(--text-tertiary);
  font-size: var(--text-xs);
  margin-top: 0.15rem;
}
.style-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.25rem 0.65rem;
  border-radius: var(--radius-pill);
  background: rgba(217, 173, 88, 0.14);
  border: 1px solid rgba(217, 173, 88, 0.35);
  color: var(--accent-primary-strong);
  font-size: var(--text-xs);
  font-weight: 700;
}
.review-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}
.stat-tile {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.55rem 0.65rem;
  border-radius: var(--radius-sm);
  background: rgba(0, 0, 0, 0.22);
  border: 1px solid var(--border-subtle);
  min-width: 0;
}
.stat-tile span, .stat-tile small {
  color: var(--text-tertiary);
  font-size: var(--text-xs);
  line-height: 1.3;
}
.stat-tile strong {
  color: var(--accent-turn);
  font-size: var(--text-base);
  font-weight: 700;
}
.review-sections {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}
.review-block {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.75rem 0.85rem;
  border-radius: var(--radius-sm);
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid var(--border-subtle);
}
.review-block-accent {
  background: rgba(217, 173, 88, 0.06);
  border-color: rgba(217, 173, 88, 0.25);
}
.review-block-label {
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--accent-primary-strong);
  text-transform: uppercase;
}
.review-text {
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.review-status-note {
  color: var(--text-tertiary);
  font-size: var(--text-sm);
  line-height: 1.5;
}
.review-fallback-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.btn-retry-review {
  min-height: 44px;
  padding: 0.35rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(217, 173, 88, 0.38);
  background: rgba(217, 173, 88, 0.12);
  color: var(--accent-primary-strong);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}
.btn-retry-review:hover {
  background: rgba(217, 173, 88, 0.22);
}
.improvement-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.improvement-item {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
}
.improvement-num {
  flex-shrink: 0;
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--text-inverse);
  background: var(--accent-primary);
  border-radius: 6px;
  padding: 0.12rem 0.4rem;
  margin-top: 0.15rem;
}
.improvement-copy {
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.55;
  overflow-wrap: anywhere;
}
/* ── Overlay: covers table area, not header ──────── */
.game-over-overlay {
  overscroll-behavior: contain;
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  overflow-y: auto;
  padding: max(0.75rem, env(safe-area-inset-top)) 0.75rem max(0.75rem, env(safe-area-inset-bottom));
  background: var(--material-backdrop);
  backdrop-filter: var(--blur-backdrop);
  -webkit-backdrop-filter: var(--blur-backdrop);
  z-index: var(--z-overlay);
  /* Prevent overlay bleeding into header via pointer-events */
  pointer-events: all;
  outline: none;
}

/* ── Card ─────────────────────────────────────────── */
.game-over-card {
  background: var(--material-sheet);
  border: 1px solid var(--border-strong);
  border-radius: 22px;
  padding:clamp(1rem,3vw,2rem);
  min-width:0;
  max-height:none;
  margin:auto;
  max-width: 520px;
  width: min(520px, 100%);
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  box-shadow: var(--specular-top), var(--shadow-lg);
  text-align: center;
}

/* ── Header ──────────────────────────────────────── */
.go-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}

.go-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0;
  color: var(--text-primary);
  text-transform: none;
}

/* ── Match winner ────────────────────────────────── */
.match-winner {
  background-color: rgba(121, 216, 144, 0.09);
  border: 1px solid rgba(121, 216, 144, 0.24);
  border-radius: var(--radius-md);
  padding: 1rem 1.5rem;
}

.winner-label {
  display: block;
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  color: var(--success);
  margin-bottom: 0.6rem;
}

.winner-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.winner-name {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-primary);
}

.winner-chips {
  font-size: 14px;
  font-weight: 600;
  color: var(--accent-turn);
  background-color: rgba(241, 199, 106, 0.12);
  padding: 2px 10px;
  border-radius: 12px;
}

/* ── Final stacks ────────────────────────────────── */
.final-stacks {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.stacks-label {
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  color: var(--text-tertiary);
  margin-bottom: 4px;
}

.stack-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  background-color: rgba(255, 255, 255, 0.04);
  border: 1px solid var(--border-subtle);
}

.settlement-detail {
  font-size: var(--text-sm);
  color: var(--text-secondary);
}

.stack-row.is-winner {
  background-color: rgba(121, 216, 144, 0.08);
  border-color: rgba(121, 216, 144, 0.22);
}

.stack-row.is-bust {
  opacity: 0.5;
}

.stack-name {
  color: var(--text-primary);
  font-weight: 600;
  font-size: 14px;
}

.stack-chips {
  font-variant-numeric: tabular-nums;
  font-size: 15px;
  font-weight: 700;
  color: var(--accent-turn);
}

.stack-row.is-bust .stack-chips {
  color: var(--text-tertiary);
}

/* ── Action buttons ──────────────────────────────── */
.go-actions {
  display: flex;
  gap: 1rem;
  margin-top: 0.5rem;
}

.btn-rematch,
.btn-lobby {
  flex: 1;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-md);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  letter-spacing: 0;
  border: none;
  transition: opacity 0.15s ease, transform 0.1s ease;
}

.btn-rematch:hover,
.btn-lobby:hover {
  opacity: 0.85;
  transform: translateY(-1px);
}
.btn-rematch:active,
.btn-lobby:active {
  transform: translateY(0);
}

.btn-rematch {
  background: linear-gradient(180deg, var(--accent-primary-strong), var(--accent-primary));
  color: var(--text-inverse);
}

.btn-lobby {
  background-color: rgba(255, 255, 255, 0.08);
  color: var(--text-primary);
  border: 1px solid var(--border-strong);
}

/* ── Deciding hand recap ─────────────────────────── */
.deciding-hand-recap {
  background-color: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(241, 199, 106, 0.2);
  border-radius: var(--radius-md);
  padding: 1rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  text-align: left;
}

.recap-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.recap-badge {
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--accent-turn);
}

.recap-ended-by {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-tertiary);
  text-transform: uppercase;
}

.recap-winning-reason {
  font-size: 13px;
  font-weight: 700;
  color: #79d890;
  background-color: rgba(121, 216, 144, 0.08);
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(121, 216, 144, 0.18);
}

.recap-board {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.recap-label {
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: var(--tracking-caps);
  color: var(--text-tertiary);
}

.recap-cards-row {
  display: flex;
  gap: 6px;
  justify-content: center;
  margin: 4px 0;
}

.recap-card {
  width: 44px !important;
}

.recap-players-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 4px;
}

.recap-player-card {
  background-color: rgba(0, 0, 0, 0.25);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.recap-player-card.is-winner {
  border-color: rgba(121, 216, 144, 0.35);
  background-color: rgba(121, 216, 144, 0.06);
}

.recap-player-name {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-primary);
}

.recap-winner-tag {
  font-size: var(--text-xs);
  font-weight: 700;
  color: #79d890;
  background-color: rgba(121, 216, 144, 0.15);
  padding: 1px 6px;
  border-radius: 4px;
}

.recap-hole-cards {
  display: flex;
  gap: 4px;
  justify-content: center;
}

.recap-mini-card {
  width: 38px !important;
}

.recap-player-desc {
  font-size: var(--text-xs);
  color: var(--text-secondary);
  text-align: center;
  line-height: 1.25;
}
.go-actions button { min-height:44px; }
.go-actions {
  position:sticky;
  bottom:0;
  z-index:2;
  background:var(--bg-panel-solid);
  padding:.5rem 0;
}
.go-actions button:focus-visible,
.btn-retry-review:focus-visible {
  outline: 2px solid var(--accent-turn);
  outline-offset: 2px;
}
.rematch-setup-note {
  margin: -0.35rem 0 0;
  padding: 0.65rem 0.8rem;
  border: 1px solid rgba(217, 173, 88, 0.28);
  border-radius: var(--radius-sm);
  background: rgba(217, 173, 88, 0.08);
  color: var(--text-secondary);
  font-size: var(--text-sm);
  line-height: 1.5;
}

@media (max-width: 480px) {
  .game-over-card {
    gap: 1.15rem;
  }
  .review-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
