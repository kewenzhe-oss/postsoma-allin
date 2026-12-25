<template>
  <!-- Outer wrapper — establishes a stacking context for z-index -->
  <div
    class="seat-wrapper"
    :class="{
      'is-active-turn': isCurrentTurn,
      'is-folded': player.folded,
      'is-opponent': isOpponent,
      'is-revealed': isOpponent && holeCards && holeCards.length > 0
    }"
    role="group"
    :aria-label="seatAriaLabel"
    :aria-current="isCurrentTurn ? 'true' : undefined"
  >
    <!-- ── Cards area ──────────────────────────────── -->
    <!--
      For the HERO (bottom): cards render ABOVE the info-card.
      For the OPPONENT (top): cards render BELOW the info-card.
      z-index is always higher than the info-card panel.
    -->
    <div class="cards-area" v-if="shouldShowCards">
      <!-- Show actual face cards if holeCards provided (hero private OR showdown reveal) -->
      <template v-if="holeCards && holeCards.length > 0">
        <CardView
          v-for="(card, idx) in holeCards"
          :key="idx"
          :cardStr="card"
          :visible="true"
          :highlighted="isCardHighlighted(card)"
          class="hole-card"
          :class="`card-slot-${idx}`"
        />
      </template>
      <!-- Card backs: opponent pre-showdown OR waiting for deal -->
      <template v-else>
        <CardView :visible="false" class="hole-card card-slot-0" />
        <CardView :visible="false" class="hole-card card-slot-1" />
      </template>
    </div>

    <!-- ── Info panel ──────────────────────────────── -->
    <div class="info-card">
      <div class="name-row">
        <span class="dealer-btn" v-if="isDealer" title="Dealer (Button)">D</span>
        <span class="blind-tag" :class="isDealer ? 'is-sb' : 'is-bb'" :title="isDealer ? 'Small Blind' : 'Big Blind'">
          {{ isDealer ? 'SB' : 'BB' }}
        </span>
        <span class="ai-badge" v-if="player.player_id?.startsWith('ai')" title="AI Opponent">AI</span>
        <span class="name">{{ player.display_name }}</span>
      </div>
      <div class="chips-row">
        <span class="chip-icon">●</span>
        <span class="chips">{{ player.chips }}</span>
      </div>

      <!-- Status badges -->
      <div v-if="resultLabel" class="result-tag">{{ resultLabel }}</div>
      <div class="status-tag folded-tag" v-else-if="player.folded">{{ isZh ? '已弃牌' : 'Folded' }}</div>
      <div class="status-tag allin-tag" v-else-if="player.all_in">{{ isZh ? '全押' : 'All-in' }}</div>
      <div class="status-tag reveal-tag" v-else-if="isOpponent && holeCards && holeCards.length > 0">{{ isZh ? '亮牌' : 'Shown' }}</div>
      <div class="status-tag turn-tag" v-else-if="isCurrentTurn">{{ isOpponent ? (isZh ? '行动中' : 'Acting') : (isZh ? '轮到你' : 'Your turn') }}</div>
    </div>

    <!-- ── Current round bet chip ─────────────────── -->
    <div class="bet-chip" v-if="player.bet_in_round > 0">
      <span>{{ player.bet_in_round }}</span>
    </div>
  </div>
</template>

<script setup>
import { isZh } from '@/i18n/locale.js'
import { computed } from 'vue'
import CardView from './CardView.vue'
import { normalizeCard } from '@/utils/cardFormat'

const props = defineProps({
  resultLabel: {type:String, default:''},
  player: {
    type: Object,
    required: true
  },
  isCurrentTurn: {
    type: Boolean,
    default: false
  },
  isDealer: {
    type: Boolean,
    default: false
  },
  /**
   * Hero's private hole cards array (e.g. ["♥A", "♣K"]).
   * Empty for opponent seats — will show card backs instead.
   */
  holeCards: {
    type: Array,
    default: () => []
  },
  /**
   * Whether this seat belongs to the local player (hero).
   */
  isOpponent: {
    type: Boolean,
    default: false
  },
  /**
   * Cards to highlight if they form part of winning combination
   */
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

const seatAriaLabel = computed(() => {
  const parts = []
  const name = props.player.display_name || props.player.player_id
  parts.push(isZh.value ? `${name}，${props.player.chips} 筹码` : `${name}, ${props.player.chips} chips`)

  if (String(props.player.player_id || '').startsWith('ai')) {
    parts.push(isZh.value ? 'AI 对手' : 'AI opponent')
  }
  parts.push(props.isDealer
    ? (isZh.value ? '庄家兼小盲' : 'dealer and small blind')
    : (isZh.value ? '大盲' : 'big blind'))
  if (props.player.bet_in_round > 0) {
    parts.push(isZh.value ? `本轮已投入 ${props.player.bet_in_round}` : `${props.player.bet_in_round} bet this round`)
  }

  if (props.resultLabel) {
    parts.push(props.resultLabel)
  } else if (props.player.folded) {
    parts.push(isZh.value ? '已弃牌' : 'folded')
  } else if (props.player.all_in) {
    parts.push(isZh.value ? '全押' : 'all in')
  } else if (props.isOpponent && props.holeCards?.length) {
    parts.push(isZh.value ? '已亮牌' : 'cards revealed')
  } else if (props.isCurrentTurn) {
    parts.push(props.isOpponent
      ? (isZh.value ? '正在行动' : 'acting')
      : (isZh.value ? '轮到你行动' : 'your turn'))
  }

  return parts.join(isZh.value ? '，' : ', ')
})

// Always show card area — folded seats show greyed-out backs still
const shouldShowCards = computed(() => true)
</script>

<style scoped>
.result-tag { position:absolute; right:.3rem; top:-.65rem; padding:.1rem .35rem; border-radius:6px; background:var(--bg-panel-solid); color:var(--accent-primary); font-size:var(--text-sm); font-weight:700; }
/* ── Wrapper: stacking context ────────────────────── */
.seat-wrapper {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  /* Important: establish stacking context so z-index children work correctly */
}

/* ── Cards area ───────────────────────────────────── */
.cards-area {
  display: flex;
  gap: 7px;
  position: relative;
  z-index: 10; /* ABOVE info-card's z-index */
}

/* Hero (bottom seat): cards above the info panel — gap so name/chips visible */
.seat-wrapper:not(.is-opponent) .cards-area {
  order: -1; /* render first in DOM flow = visually above */
  margin-bottom: 8px; /* clear gap between cards and info panel top */
}

/* Opponent (top seat): cards below the info panel — gap so name/chips visible */
.seat-wrapper.is-opponent .cards-area {
  order: 1; /* render after info panel = visually below */
  margin-top: 8px; /* clear gap between info panel bottom and cards */
}

/* Slight fan effect */
.hole-card.card-slot-0 {
  transform: rotate(-4deg) translateY(2px);
  transform-origin: bottom center;
}
.hole-card.card-slot-1 {
  transform: rotate(4deg) translateY(2px);
  transform-origin: bottom center;
}

/* ── Info panel ───────────────────────────────────── */
.info-card {
  background:
    linear-gradient(180deg, rgba(217, 173, 88, 0.075), rgba(255, 255, 255, 0.02)),
    rgba(18, 27, 33, 0.92);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 0.68rem 1.05rem;
  min-width: 144px;
  text-align: center;
  box-shadow: var(--shadow-sm);
  position: relative;
  z-index: 5; /* lower than cards-area */
  transition: border-color 0.25s ease, box-shadow 0.25s ease;
}

.is-active-turn .info-card {
  border-color: rgba(241, 199, 106, 0.55);
  box-shadow: 0 0 0 1px rgba(241, 199, 106, 0.18), 0 0 22px rgba(241, 199, 106, 0.2);
}

.is-folded .info-card {
  opacity: 0.55;
}

.name-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-bottom: 4px;
}

.dealer-btn {
  background-color: var(--text-primary);
  color: var(--bg-panel-solid);
  font-weight: 700;
  font-size: var(--text-xs);
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.blind-tag {
  font-weight: 700;
  font-size: var(--text-xs);
  padding: 1px 5px;
  border-radius: 4px;
  letter-spacing: 0.04em;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.blind-tag.is-sb {
  background: rgba(245, 158, 11, 0.18);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.35);
}

.blind-tag.is-bb {
  background: rgba(96, 165, 250, 0.18);
  color: #93c5fd;
  border: 1px solid rgba(96, 165, 250, 0.35);
}

.ai-badge {
  background-color: rgba(31, 122, 79, 0.26);
  color: #a8d7b7;
  font-weight: 700;
  font-size: var(--text-xs);
  padding: 2px 6px;
  border-radius: var(--radius-pill);
  border: 1px solid rgba(217, 173, 88, 0.25);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-right: 2px;
}

.name {
  color: var(--text-primary);
  font-weight: 700;
  font-size: 14px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100px;
}

.chips-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: var(--accent-turn);
  font-size: 15px;
  font-weight: 700;
}

.chip-icon {
  font-size: var(--text-xs);
  color: var(--accent-turn);
}

/* Status badges */
.status-tag {
  font-size: var(--text-xs);
  font-weight: 700;
  border-radius: var(--radius-pill);
  padding: 2px 7px;
  margin-top: 6px;
  display: inline-block;
  letter-spacing: 0;
  text-transform: none;
}

.folded-tag {
  background-color: rgba(255, 255, 255, 0.06);
  color: var(--text-tertiary);
}

.allin-tag {
  background-color: rgba(230, 111, 104, 0.14);
  color: #f1aaa5;
}

.turn-tag {
  background-color: rgba(241, 199, 106, 0.16);
  color: var(--accent-turn);
  border: 1px solid rgba(241, 199, 106, 0.34);
}

.reveal-tag {
  background-color: rgba(217, 173, 88, 0.13);
  color: var(--accent-turn);
  border: 1px solid rgba(217, 173, 88, 0.28);
}

/* Showdown reveal: amber glow on opponent's info-card */
.is-revealed .info-card {
  border-color: rgba(217, 173, 88, 0.4);
  box-shadow: 0 0 18px rgba(217, 173, 88, 0.14);
}


/* ── Bet chip ─────────────────────────────────────── */
.bet-chip {
  position: absolute;
  background-color: var(--bg-app);
  border: 2px solid var(--accent-turn);
  border-radius: 50%;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-turn);
  font-weight: 700;
  font-size: var(--text-xs);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
  z-index: 15;
  white-space: nowrap;
}

@media (max-width: 720px) {
  .info-card {
    min-width: 120px;
    padding: 0.4rem 0.7rem;
  }

  .name {
    max-width: 86px;
  }
}

/* Bet chip position: hero side = towards center (top), opponent side = towards center (bottom) */
.seat-wrapper:not(.is-opponent) .bet-chip {
  top: calc(100% - 18px);  /* below seat near table center */
  right: -12px;
}

.seat-wrapper.is-opponent .bet-chip {
  bottom: calc(100% - 18px);
  right: -12px;
}

/* Desktop: cards sit beside the info card so each seat costs one card-height */
@media (min-width:721px) {
 .seat-wrapper { flex-direction:row; align-items:center; gap:.85rem; }
 /* Hide only the redundant turn tag; keep Folded / All-in / Shown visible */
 .status-tag.turn-tag { display:none; }
 .seat-wrapper:not(.is-opponent) .cards-area,
 .seat-wrapper.is-opponent .cards-area { margin:0; }
 .seat-wrapper:not(.is-opponent) .bet-chip,
 .seat-wrapper.is-opponent .bet-chip { top:50%; bottom:auto; right:auto; left:calc(100% + .6rem); transform:translateY(-50%); width:auto; min-width:40px; height:40px; padding:0 .55rem; border-radius:var(--radius-pill); font-size:12px; }
}
@media (max-width:720px) {
 .seat-wrapper { flex-direction:row; align-items:center; gap:.55rem; }
 .info-card { padding:.25rem .65rem; min-width:125px; }
 .cards-area { gap:5px; }
 .cards-area :deep(.card-view) { width:38px; }
 .seat-wrapper:not(.is-opponent) .cards-area,
 .seat-wrapper.is-opponent .cards-area { margin:0; }
 .seat-wrapper:not(.is-opponent) .bet-chip,
 .seat-wrapper.is-opponent .bet-chip {
   top:50%;
   bottom:auto;
   left:auto;
   right:0;
   transform:translate(50%, -50%);
   width:auto;
   min-width:34px;
   height:32px;
   padding:0 .45rem;
   border-radius:var(--radius-pill);
   font-size: var(--text-xs);
 }
 .status-tag.turn-tag { display:none; }
}
@media (min-width:721px) and (max-height:500px) {
 .info-card { padding:.25rem .6rem; min-width:120px; }
 .name { font-size:12px; }
 .seat-wrapper { gap:.5rem; }
}
</style>
