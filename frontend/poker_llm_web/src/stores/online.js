import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { scrubLegacyByokStorage } from '../services/byokStorage.js'

const BYOK_POLICY_ERROR_CODES = new Set([
  'ENDPOINT_NOT_ALLOWED',
  'HTTPS_REQUIRED',
  'INVALID_ENDPOINT',
  'MISSING_BASE_URL',
  'UNSUPPORTED_PROVIDER'
])
const ROOM_EXPIRED_REASONS = new Set(['room_ttl_expired', 'game_over_retention_expired', 'connection_timeout'])
const BYOK_MESSAGE_POLICY = [
  ['This endpoint is not enabled for this provider.', 'ENDPOINT_NOT_ALLOWED'],
  ['Use an approved hostname for the provider endpoint.', 'ENDPOINT_NOT_ALLOWED'],
  ['Endpoint resolves to a non-public address.', 'ENDPOINT_NOT_ALLOWED'],
  ['Could not resolve provider host.', 'NETWORK_ERROR'],
  ['Use an HTTPS endpoint without embedded credentials or fragments.', 'HTTPS_REQUIRED'],
  ['Invalid provider endpoint.', 'INVALID_ENDPOINT'],
  ['An endpoint is required for this provider.', 'MISSING_BASE_URL'],
  ['Custom provider requires a base_url.', 'MISSING_BASE_URL'],
  ['Unsupported AI provider.', 'UNSUPPORTED_PROVIDER']
]
const ERROR_COPY = {
  ENDPOINT_NOT_ALLOWED: {
    zh: '该主机未获站方核准。BYOK 请求由站方服务器代发，白名单可避免服务器被用来访问内网或任意第三方服务。请改用内置 Provider 或管理端已核准的 HTTPS 主机。',
    en: 'This host is not approved by the site. The site server sends BYOK requests, so the host allowlist keeps it from reaching private networks or arbitrary third-party services. Use a built-in provider or an admin-approved HTTPS host.'
  },
  HTTPS_REQUIRED: {
    zh: '端点必须使用 HTTPS 标准端口，且不能包含账号信息或 URL 片段。',
    en: 'Endpoints must use HTTPS on the standard port, with no embedded credentials or URL fragments.'
  },
  INVALID_ENDPOINT: {
    zh: '端点 URL 无效，请填写完整的 HTTPS 地址。',
    en: 'The endpoint URL is invalid. Enter a complete HTTPS address.'
  },
  MISSING_BASE_URL: {
    zh: '自定义 Provider 需要填写端点 URL。',
    en: 'A custom provider requires an endpoint URL.'
  },
  UNSUPPORTED_PROVIDER: {
    zh: '不支持该 AI Provider。',
    en: 'This AI provider is not supported.'
  },
  ROOM_CLOSED: {
    zh: '房间已关闭。',
    en: 'This room has been closed.'
  },
  ROOM_NOT_FOUND: {
    zh: '房间不存在或已关闭。',
    en: 'This room does not exist or has been closed.'
  },
  ROOM_EXPIRED: {
    zh: '房间已过期关闭。',
    en: 'This room has expired and was closed.'
  },
  INVALID_TOKEN: {
    zh: '房间凭证已失效，请返回大厅重新加入。',
    en: 'Your room credential is no longer valid. Return to the lobby and join again.'
  },
  AI_UNAVAILABLE: {
    zh: 'AI 暂时不可用，牌局已暂停。请重新连接以重试。',
    en: 'The AI is temporarily unavailable and play is paused. Reconnect to retry.'
  },
  CONNECTION_REPLACED: {
    zh: '连接已在其他页面接管，可在此页面重新连接。',
    en: 'The connection was taken over in another tab. Reconnect here if needed.'
  },
  CONNECTION_LOST: {
    zh: '牌桌连接已中断，请重新连接后再试。',
    en: 'The table connection was lost. Reconnect before trying again.'
  },
  ACTION_REJECTED: {
    zh: '这次行动未被牌桌接受，请依照当前可用动作再试。',
    en: 'The table did not accept that action. Try again using the currently available actions.'
  },
  INVALID_MESSAGE: {
    zh: '传送给牌桌的指令无效，请重新尝试。',
    en: 'The command sent to the table was invalid. Please try again.'
  },
  REVIEW_RETRY_EXPIRED: {
    zh: '为保护 API Key，本次复盘的可重试期限已过。上方对局统计仍可查看，请开始新一局后再生成复盘。',
    en: 'The retry window for this review has expired to protect the API key. Match statistics remain available, and a new match can generate a fresh review.'
  },
  REVIEW_RETRY_LIMIT: {
    zh: '本场 AI 复盘已达到重试上限。上方对局统计仍可查看。',
    en: 'This AI review has reached its retry limit. Your match statistics remain available above.'
  },
  REVIEW_RETRY_COOLDOWN: {
    zh: '请稍候几秒再重试 AI 复盘。',
    en: 'Wait a few seconds before retrying the AI review.'
  }
}

function normalizeErrorCode(code) {
  return String(code ?? '').trim().toUpperCase()
}

function roomClosedCodeForReason(reason) {
  return ROOM_EXPIRED_REASONS.has(String(reason || '').trim().toLowerCase()) ? 'ROOM_EXPIRED' : 'ROOM_CLOSED'
}

function apiBaseUrl() {
  const env = import.meta.env
  return String((env && env.VITE_API_URL) || '').trim().replace(/\/+$/, '')
}

async function readApiError(res, fallbackMessage) {
  let data = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  const detail = data?.detail
  let message = ''
  let parsedCode = ''
  if (typeof detail === 'string') {
    message = detail
  } else if (Array.isArray(detail)) {
    message = detail[0]?.msg || detail[0]?.message || ''
  } else if (detail && typeof detail === 'object') {
    message = detail.message || detail.msg || ''
    parsedCode = detail.error_code || detail.code || ''
  }
  if (!message && typeof data?.message === 'string') message = data.message
  const error = new Error(message || fallbackMessage)
  error.code = parsedCode ? normalizeErrorCode(parsedCode) : `HTTP_${res.status}`
  error.status = res.status
  return error
}

export function describeOnlineError(code, fallbackMessage = '', zh = false) {
  const normalized = normalizeErrorCode(code)
  const entry = ERROR_COPY[normalized]
  if (entry) return zh ? entry.zh : entry.en
  if (fallbackMessage) return fallbackMessage
  return zh ? '操作未能完成，请稍后重试。' : 'The request could not be completed. Please try again.'
}

export function classifyByokError(code, message = '') {
  const normalized = normalizeErrorCode(code)
  if (BYOK_POLICY_ERROR_CODES.has(normalized)) return normalized
  const text = typeof message === 'string' ? message.trim() : ''
  for (const [phrase, policyCode] of BYOK_MESSAGE_POLICY) {
    if (text === phrase) return policyCode
  }
  return normalized
}

export function isByokPolicyError(code) {
  return BYOK_POLICY_ERROR_CODES.has(normalizeErrorCode(code))
}

const HEARTBEAT_INTERVAL_MS = 20000
const RECONNECT_DELAYS_MS = [1000, 2000, 4000]
const MAX_CLIENT_EVENT_LOG = 3000
const MAX_ARCHIVED_HANDS = 100
const MAX_AI_THOUGHTS = 1000
const MAX_SEEN_EVENT_SEQS = 10000
// Timers only run in a real browser; Node-based checks have no `document`.
const hasBrowserTimers = () => typeof document !== 'undefined'
const isAiPlayerId = (playerId) => typeof playerId === 'string' && playerId.startsWith('ai')

export const useOnlineStore = defineStore('online', () => {
  const roomId = ref('')
  const playerId = ref('')
  const playerToken = ref('')

  const publicState = ref(null)
  const privateState = ref(null)
  const availableActions = ref([])
  const rawEventLog = ref([])
  // Plain Set (not reactive): O(1) duplicate detection for replayed events.
  const seenEventSeqs = new Set()
  const aiThoughts = ref([])  // ai_thought events for HandLog / DebugPanel

  /**
   * Decoupled Hand History state:
   * - activeHand: Real-time ongoing hand
   * - archivedHands: Completed past hands (newest first)
   * - userReviewHandNumber: Tracks if user intentionally locked view on a past hand
   */
  const activeHand = ref(null)
  const archivedHands = ref([])
  const userReviewHandNumber = ref(null)

  const absentPlayers = ref({})
  const connectionStatus = ref('disconnected') // disconnected, connecting, connected, error
  const errorMessage = ref('')
  const errorCode = ref('')
  const roomClosed = ref(false)

  /**
   * latestHandResult — populated from hand_finished engine_event.
   * Cleared on hand_started.
   */
  const latestHandResult = ref(null)

  /**
   * latestGameResult — populated from game_over engine_event.
   * Cleared on leaveRoom / createRoom / joinRoom.
   * Shape:
   * {
   *   winner: { player_id, display_name, chips },
   *   final_stacks: [{ player_id, display_name, chips }]
   * }
   */
  const latestGameResult = ref(null)
  const isGameOverPending = ref(false)
  let gameOverTimer = null

  /**
   * revealedCards — map of player_id -> [cardStr, ...]
   * Populated from public_state.players[].revealed_hole_cards at showdown.
   * Cleared when new hand starts.
   */
  const revealedCards = ref({})

  let socket = null
  let activeSocketKey = ''

  const roomMode = ref('')
  const lastAiConfig = ref(null)

  function clearGameOverTimer() {
    if (gameOverTimer) {
      clearTimeout(gameOverTimer)
      gameOverTimer = null
    }
    isGameOverPending.value = false
  }

  function resetRoomDerivedState() {
    rawEventLog.value = []
    seenEventSeqs.clear()
    aiThoughts.value = []
    activeHand.value = null
    archivedHands.value = []
    userReviewHandNumber.value = null
    latestHandResult.value = null
    latestGameResult.value = null
    revealedCards.value = {}
    clearGameOverTimer()
  }

  function resetRoomState() {
    resetRoomDerivedState()
    absentPlayers.value = {}
    publicState.value = null
    privateState.value = null
    availableActions.value = []
    errorMessage.value = ''
    errorCode.value = ''
    roomClosed.value = false
  }

  function initFromSession() {
    scrubLegacyByokStorage()
    roomId.value = sessionStorage.getItem('roomId') || ''
    playerId.value = sessionStorage.getItem('playerId') || ''
    playerToken.value = sessionStorage.getItem('playerToken') || ''
    roomMode.value = sessionStorage.getItem('roomMode') || ''
  }

  function saveToSession(rId, pId, pToken) {
    roomId.value = rId
    playerId.value = pId
    playerToken.value = pToken
    sessionStorage.setItem('roomId', rId)
    sessionStorage.setItem('playerId', pId)
    sessionStorage.setItem('playerToken', pToken)
  }

  async function createRoom(mode, displayName, aiConfig = null) {
    try {
      const payload = { mode, display_name: displayName }
      if (aiConfig) {
        payload.ai_config = aiConfig
      }
      const baseUrl = apiBaseUrl()
      let res
      try {
        res = await fetch(`${baseUrl}/api/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
      } catch (networkError) {
        const err = new Error(networkError?.message || 'Failed to create room')
        err.code = 'NETWORK_ERROR'
        throw err
      }
      if (!res.ok) throw await readApiError(res, 'Failed to create room')
      const data = await res.json()

      // Reset previous match state only after the new room is confirmed created.
      const prevMode = mode
      const prevAiConfig = aiConfig ? { ...aiConfig } : null
      resetRoomState()
      roomMode.value = prevMode
      sessionStorage.setItem('roomMode', prevMode)
      lastAiConfig.value = prevAiConfig
      activeSocketKey = ''
      scrubLegacyByokStorage()
      saveToSession(data.room_id, data.player_id, data.player_token)
      return data.room_id
    } catch (e) {
      errorMessage.value = e.message
      errorCode.value = e.code || ''
      throw e
    }
  }

  async function joinRoom(rId, displayName) {
    try {
      const baseUrl = apiBaseUrl()
      let res
      try {
        res = await fetch(`${baseUrl}/api/rooms/${encodeURIComponent(rId)}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ display_name: displayName })
        })
      } catch (networkError) {
        const err = new Error(networkError?.message || 'Failed to join room')
        err.code = 'NETWORK_ERROR'
        throw err
      }
      if (!res.ok) {
        throw await readApiError(res, 'Failed to join room')
      }
      const data = await res.json()
      roomMode.value = 'hvsh'
      sessionStorage.setItem('roomMode', 'hvsh')
      lastAiConfig.value = null
      activeSocketKey = ''
      scrubLegacyByokStorage()
      saveToSession(rId, data.player_id, data.player_token)
      return rId
    } catch (e) {
      errorMessage.value = e.message
      errorCode.value = e.code || ''
      throw e
    }
  }

  // Hand history is stored as plain data. Components render it with text
  // interpolation, so player-controlled strings can never become markup.
  function parseCard(cardStr) {
    const text = String(cardStr ?? '')
    if (!text) return null
    const suitSymbols = ['♠', '♥', '♦', '♣']
    let rank = text
    let suit = ''
    if (suitSymbols.includes(text.charAt(0))) {
      rank = text.slice(1)
      suit = text.charAt(0)
    } else if (suitSymbols.includes(text.slice(-1))) {
      rank = text.slice(0, -1)
      suit = text.slice(-1)
    }
    return { rank, suit, red: suit === '♥' || suit === '♦' }
  }

  function parseCards(list) {
    return (Array.isArray(list) ? list : []).map(parseCard).filter(Boolean)
  }

  function getPlayerDisplayName(pId, explicitName) {
    if (explicitName) return String(explicitName)
    const p = publicState.value?.players?.find(pl => pl.player_id === pId)
    if (p && p.display_name) return String(p.display_name)
    return isAiPlayerId(pId) ? 'AI' : 'Player'
  }

  function trimArchivedHands() {
    if (archivedHands.value.length > MAX_ARCHIVED_HANDS) {
      archivedHands.value.splice(MAX_ARCHIVED_HANDS)
    }
  }

  function newHandRecord(handNumber, dealerPlayerId = '') {
    return {
      hand_number: handNumber,
      status: 'active',
      dealer_player_id: dealerPlayerId,
      streets: [{ name: 'Preflop', cards: [], actions: [] }],
      result_summary: null
    }
  }

  function describeAction(payload, street) {
    const actorName = getPlayerDisplayName(payload.player_id, payload.display_name)
    const act = String(payload.action || '').toUpperCase().replace('-', '_')
    const amount = payload.amount || 0
    const betInRound = payload.bet_in_round || 0
    const rawRaiseTo = payload.raise_to
    const raiseTo = rawRaiseTo !== null && rawRaiseTo !== undefined && Number.isFinite(Number(rawRaiseTo))
      ? Number(rawRaiseTo)
      : null
    const base = {
      kind: 'action',
      actorName,
      playerId: payload.player_id,
      isAi: isAiPlayerId(payload.player_id),
      isWager: false,
      amount: null,
      raiseTo: null
    }

    if (act === 'FOLD') return { ...base, verb: 'fold' }
    if (act === 'CHECK') return { ...base, verb: 'check' }
    if (act === 'CALL') return { ...base, verb: 'call', amount }
    if (act === 'RAISE') {
      const hasWagers = street.actions.some(a => a.isWager)
      if (!hasWagers && street.name !== 'Preflop') {
        return { ...base, verb: 'bet', amount: raiseTo !== null ? raiseTo : amount, raiseTo, isWager: true }
      }
      if (raiseTo !== null) return { ...base, verb: 'raise_to', amount: raiseTo, raiseTo, isWager: true }
      // Legacy events without raise_to: amount is the incremental chips paid.
      return { ...base, verb: 'raise', amount, isWager: true }
    }
    if (act === 'ALL_IN') return { ...base, verb: 'all_in', amount: betInRound, isWager: true }
    return { ...base, verb: 'other', otherVerb: act.toLowerCase() }
  }

  function handleEngineEventForHistory(ev) {
    if (!ev || !ev.type) return

    switch (ev.type) {
      case 'hand_started': {
        const handNum = ev.payload.hand_number
        if (activeHand.value && activeHand.value.hand_number !== handNum) {
          activeHand.value.status = 'finished'
          const existingIdx = archivedHands.value.findIndex(h => h.hand_number === activeHand.value.hand_number)
          if (existingIdx >= 0) {
            archivedHands.value[existingIdx] = { ...activeHand.value }
          } else {
            archivedHands.value.unshift({ ...activeHand.value })
          }
          trimArchivedHands()
        }
        activeHand.value = newHandRecord(handNum, ev.payload.dealer_player_id || '')
        break
      }

      case 'blinds_posted': {
        if (!activeHand.value) {
          activeHand.value = newHandRecord(1, ev.payload.dealer_player_id || '')
        }
        const preflop = activeHand.value.streets[0]
        preflop.actions.push({
          kind: 'blind',
          blind: 'small',
          actorName: getPlayerDisplayName(ev.payload.small_blind_player_id, ev.payload.small_blind_display_name),
          amount: ev.payload.small_blind,
          isAi: isAiPlayerId(ev.payload.small_blind_player_id),
          isWager: true
        })
        preflop.actions.push({
          kind: 'blind',
          blind: 'big',
          actorName: getPlayerDisplayName(ev.payload.big_blind_player_id, ev.payload.big_blind_display_name),
          amount: ev.payload.big_blind,
          isAi: isAiPlayerId(ev.payload.big_blind_player_id),
          isWager: true
        })
        break
      }

      case 'player_action_applied': {
        if (!activeHand.value) {
          activeHand.value = newHandRecord(1)
        }
        const currentStreet = activeHand.value.streets[activeHand.value.streets.length - 1]
        currentStreet.actions.push(describeAction(ev.payload, currentStreet))
        break
      }

      case 'community_cards_dealt': {
        if (!activeHand.value) return
        const stage = ev.payload.stage
        const stageMap = {
          FLOP: 'Flop',
          TURN: 'Turn',
          RIVER: 'River',
          SHOWDOWN: 'Showdown'
        }
        const stageLabel = stageMap[stage] || stage
        const exists = activeHand.value.streets.some(s => s.name === stageLabel)
        if (!exists) {
          activeHand.value.streets.push({
            name: stageLabel,
            cards: parseCards(ev.payload.cards),
            actions: []
          })
        }
        break
      }

      case 'ai_thought': break

      case 'hand_finished': {
        const handNum = ev.payload.hand_number
        if (!activeHand.value) {
          activeHand.value = newHandRecord(handNum)
        }
        const winners = (ev.payload.winners || []).map(w => ({
          playerId: w.player_id,
          name: getPlayerDisplayName(w.player_id, w.display_name),
          amount: w.amount
        }))
        const showdownInfo = ev.payload.showdown_info || null
        const result = {
          kind: 'result',
          winners,
          endedBy: ev.payload.ended_by || '',
          winningReason: String(showdownInfo?.winning_reason || showdownInfo?.winningHandName || ''),
          winningReasonZh: String(showdownInfo?.winning_reason_zh || ''),
          winningCards: Array.isArray(showdownInfo?.winning_cards) ? showdownInfo.winning_cards.map(String) : []
        }

        activeHand.value.streets.push({ name: 'Result', cards: [], actions: [result] })
        activeHand.value.status = 'finished'
        activeHand.value.result_summary = result

        const finishedCopy = JSON.parse(JSON.stringify(activeHand.value))
        const existingIdx = archivedHands.value.findIndex(h => h.hand_number === finishedCopy.hand_number)
        if (existingIdx >= 0) {
          archivedHands.value[existingIdx] = finishedCopy
        } else {
          archivedHands.value.unshift(finishedCopy)
        }
        trimArchivedHands()
        break
      }
    }
  }

  let heartbeatTimer = null
  let reconnectTimer = null
  let reconnectAttempts = 0

  function stopHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }

  function startHeartbeat() {
    stopHeartbeat()
    if (!hasBrowserTimers()) return
    heartbeatTimer = setInterval(() => {
      if (!socket || socket.readyState !== WebSocket.OPEN) return
      try { socket.send(JSON.stringify({ type: 'ping' })) } catch {}
    }, HEARTBEAT_INTERVAL_MS)
  }

  function cancelAutoReconnect() {
    if (reconnectTimer) clearTimeout(reconnectTimer)
    reconnectTimer = null
  }

  // Transient network drops retry a few times with backoff; the manual
  // Reconnect button remains available once the attempts are used up.
  function scheduleAutoReconnect() {
    if (!hasBrowserTimers() || reconnectTimer || roomClosed.value) return
    if (reconnectAttempts >= RECONNECT_DELAYS_MS.length) return
    const delay = RECONNECT_DELAYS_MS[reconnectAttempts]
    reconnectAttempts += 1
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (!roomClosed.value && connectionStatus.value !== 'connected') connectWebSocket()
    }, delay)
  }

  function closeSocket({ notifyServer = false } = {}) {
    stopHeartbeat()
    cancelAutoReconnect()
    const ws = socket
    socket = null
    if (!ws) return
    if (notifyServer) {
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'leave_room' }))
      } catch {}
    }
    // Detach handlers first so a closing socket can never mutate the store.
    ws.onopen = null
    ws.onmessage = null
    ws.onclose = null
    ws.onerror = null
    try { ws.close() } catch {}
  }

  function markRoomClosed(code = 'ROOM_CLOSED', message = '') {
    roomClosed.value = true
    errorCode.value = normalizeErrorCode(code) || 'ROOM_CLOSED'
    errorMessage.value = typeof message === 'string' ? message : ''
    connectionStatus.value = 'disconnected'
    closeSocket()
    clearRoomCredentials()
  }

  function applyStateSync(payload) {
    const state = payload?.state || {}
    const pub = state.public_state
    if (!pub) return
    absentPlayers.value = payload.absent_players || {}
    publicState.value = pub
    privateState.value = state.private_player_state || null
    availableActions.value = Array.isArray(payload.available_actions) ? payload.available_actions : []

    // public_state is authoritative for the current hand's revealed cards.
    const newRevealed = {}
    for (const p of pub.players || []) {
      if (Array.isArray(p.revealed_hole_cards) && p.revealed_hole_cards.length > 0) {
        newRevealed[p.player_id] = p.revealed_hole_cards
      }
    }
    revealedCards.value = newRevealed

    // Fallback: if state says game_over, cancel any pending delay timer so
    // reconnecting after a completed match never flashes an opponent disconnect overlay.
    if (pub.game_status === 'game_over') {
      if (gameOverTimer) {
        clearTimeout(gameOverTimer)
        gameOverTimer = null
      }
      isGameOverPending.value = false
    }
    if (pub.game_status === 'game_over' && !latestGameResult.value) {
      const mw = pub.match_winner
      if (mw) {
        const cachedReviewEv = [...rawEventLog.value].reverse().find(item => item.type === 'ai_match_review')
        const cachedGameOverEv = [...rawEventLog.value].reverse().find(item => item.type === 'game_over')
        latestGameResult.value = {
          winner: mw,
          final_stacks: (pub.players || []).map(p => ({
            player_id: p.player_id,
            display_name: p.display_name,
            chips: p.chips
          })),
          player_statistics: cachedGameOverEv?.payload?.player_statistics || null,
          deciding_hand: cachedGameOverEv?.payload?.deciding_hand || null,
          review: cachedReviewEv?.payload || { status: cachedGameOverEv?.payload?.review_status || 'unavailable' }
        }
      }
    }
  }

  function applyEngineEvent(ev) {
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string') return
    if (!ev.payload || typeof ev.payload !== 'object') ev.payload = {}
    handleEngineEventForHistory(ev)

    // ── game_over ─────────────────────────────────────
    if (ev.type === 'game_over') {
      const p = ev.payload || {}
      latestGameResult.value = {
        winner: p.winner || null,
        final_stacks: p.final_stacks || [],
        deciding_hand: p.deciding_hand || null,
        player_statistics: p.player_statistics || null,
        review: { status: p.review_status || 'unavailable' }
      }

      // If a hand just concluded live, defer the game over modal popup by 3.5 seconds
      // so the decisive showdown and chip movements can be appreciated by the player.
      // Skip the delay when reconnecting to an already-finished room.
      if (latestHandResult.value && publicState.value?.game_status !== 'game_over') {
        isGameOverPending.value = true
        if (gameOverTimer) clearTimeout(gameOverTimer)
        gameOverTimer = setTimeout(() => {
          isGameOverPending.value = false
        }, 3500)
      } else {
        if (gameOverTimer) {
          clearTimeout(gameOverTimer)
          gameOverTimer = null
        }
        isGameOverPending.value = false
      }
    }

    if (ev.type === 'ai_match_review' && latestGameResult.value) {
      latestGameResult.value = {
        ...latestGameResult.value,
        review: ev.payload || { status: 'error' }
      }
    }

    // ── hand_finished ─────────────────────────────────
    if (ev.type === 'hand_finished') {
      const p = ev.payload || {}
      const winners = p.winners || []
      const endedBy = p.ended_by || (publicState.value?.stage === 'showdown' ? 'showdown' : 'fold')
      const finalStage = publicState.value?.stage || 'river'

      latestHandResult.value = {
        hand_number: p.hand_number,
        winners,
        awarded_pot: p.awarded_pot ?? 0,
        ended_by: endedBy,
        stage: p.stage || finalStage,
        community_cards: p.community_cards || [...(publicState.value?.community_cards || [])],
        showdown_info: p.showdown_info || null,
        settlements: p.settlements || []
      }
    }

    // ── ai_unavailable / ai_thought ────────────────────
    if (ev.type === 'ai_unavailable') {
      errorCode.value = 'AI_UNAVAILABLE'
      errorMessage.value = ev.payload?.message || ''
    }
    if (ev.type === 'ai_thought') {
      aiThoughts.value.push(ev.payload)
      if (aiThoughts.value.length > MAX_AI_THOUGHTS) {
        aiThoughts.value.splice(0, aiThoughts.value.length - MAX_AI_THOUGHTS)
      }
    }

    // ── hand_started: clear per-hand state ───────────
    if (ev.type === 'hand_started') {
      latestHandResult.value = null
      revealedCards.value = {}
      // Do NOT clear aiThoughts — keep across hands so player can see history
      // Do NOT clear latestGameResult here — game_over persists until leaveRoom
    }
  }

  /**
   * Per-socket ordering is guaranteed by the server. Seq gaps are legitimate
   * (opponent private_hole_cards and filtered events never reach this socket),
   * so events are never buffered waiting for seq+1.
   */
  function ingestEngineEvent(ev) {
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string') return
    const log = rawEventLog.value
    const hasSeq = typeof ev.seq === 'number' && Number.isFinite(ev.seq)
    if (hasSeq) {
      if (seenEventSeqs.has(ev.seq)) return
      seenEventSeqs.add(ev.seq)
      if (seenEventSeqs.size > MAX_SEEN_EVENT_SEQS) {
        seenEventSeqs.clear()
        for (const item of log) {
          if (typeof item.seq === 'number') seenEventSeqs.add(item.seq)
        }
        seenEventSeqs.add(ev.seq)
      }
      const lastSeq = log.length && typeof log[log.length - 1].seq === 'number' ? log[log.length - 1].seq : null
      if (lastSeq !== null && ev.seq < lastSeq) {
        // A late older event keeps the log ordered but must not rewrite live state.
        let insertAt = log.length
        while (insertAt > 0 && log[insertAt - 1].seq > ev.seq) insertAt -= 1
        log.splice(insertAt, 0, ev)
        if (log.length > MAX_CLIENT_EVENT_LOG) {
          log.splice(0, log.length - MAX_CLIENT_EVENT_LOG)
        }
        return
      }
    }
    log.push(ev)
    if (log.length > MAX_CLIENT_EVENT_LOG) {
      log.splice(0, log.length - MAX_CLIENT_EVENT_LOG)
    }
    applyEngineEvent(ev)
  }

  function handleSocketMessage(rawData) {
    let data
    try {
      data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData
    } catch {
      return
    }
    if (!data || typeof data !== 'object') return

    if (data.type === 'state_sync') {
      applyStateSync(data.payload || {})
      return
    }
    if (data.type === 'engine_event') {
      ingestEngineEvent(data.event)
      return
    }
    if (data.type === 'error') {
      errorCode.value = normalizeErrorCode(data.error_code || data.code || '')
      errorMessage.value = typeof data.message === 'string' && data.message
        ? data.message
        : 'Action rejected'
    }
  }

  function handleSocketClose(event) {
    const code = event?.code
    const reason = typeof event?.reason === 'string' ? event.reason : ''
    if (roomClosed.value) {
      connectionStatus.value = 'disconnected'
      return
    }
    // 4001 = this socket was replaced by a newer connection for the same seat.
    // Soft disconnect: keep the session token and allow a normal reconnect.
    if (code === 4001) {
      connectionStatus.value = 'disconnected'
      errorCode.value = 'CONNECTION_REPLACED'
      errorMessage.value = ''
      return
    }
    if (code === 4003) {
      markRoomClosed('INVALID_TOKEN', reason)
      return
    }
    if (code === 4004) {
      markRoomClosed('ROOM_NOT_FOUND', reason)
      return
    }
    if (code === 1001 && /shut/i.test(reason)) {
      markRoomClosed('ROOM_CLOSED', reason)
      return
    }
    if (code === 1000 || (typeof code === 'number' && code >= 4000 && code < 5000)) {
      markRoomClosed(roomClosedCodeForReason(reason), reason)
      return
    }
    connectionStatus.value = 'disconnected'
    errorCode.value = 'CONNECTION_LOST'
    errorMessage.value = ''
    stopHeartbeat()
    scheduleAutoReconnect()
  }

  function connectWebSocket() {
    if (!roomId.value || !playerToken.value) {
      errorMessage.value = 'Missing room ID or token'
      connectionStatus.value = 'disconnected'
      return
    }

    const nextSocketKey = `${roomId.value}|${playerToken.value}`
    const isSameSessionReconnect = activeSocketKey === nextSocketKey

    closeSocket({ notifyServer: false })
    if (!isSameSessionReconnect) {
      resetRoomState()
    }
    activeSocketKey = nextSocketKey
    connectionStatus.value = 'connecting'
    errorMessage.value = ''
    errorCode.value = ''
    roomClosed.value = false

    const baseUrl = apiBaseUrl()
    const encodedRoom = encodeURIComponent(roomId.value)
    const encodedToken = encodeURIComponent(playerToken.value)
    let wsUrl
    if (baseUrl) {
      const wsBaseUrl = baseUrl.replace(/^http/, 'ws')
      wsUrl = `${wsBaseUrl}/ws/rooms/${encodedRoom}?token=${encodedToken}`
    } else {
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const env = import.meta.env
      const wsHost = (env && env.DEV) ? 'localhost:8000' : window.location.host
      wsUrl = `${wsProtocol}//${wsHost}/ws/rooms/${encodedRoom}?token=${encodedToken}`
    }

    let ws
    try {
      ws = new WebSocket(wsUrl)
    } catch (err) {
      connectionStatus.value = 'error'
      errorMessage.value = err?.message || 'WebSocket connection error'
      return
    }
    socket = ws

    ws.onopen = () => {
      if (socket !== ws) return
      connectionStatus.value = 'connected'
      errorMessage.value = ''
      errorCode.value = ''
      reconnectAttempts = 0
      startHeartbeat()
    }

    ws.onmessage = (event) => {
      if (socket !== ws) return
      handleSocketMessage(event.data)
    }

    ws.onclose = (event) => {
      if (socket !== ws) return
      socket = null
      handleSocketClose(event)
    }

    ws.onerror = () => {
      if (socket !== ws) return
      if (roomClosed.value) return
      if (connectionStatus.value !== 'disconnected') connectionStatus.value = 'error'
      errorCode.value = 'CONNECTION_LOST'
      errorMessage.value = ''
    }
  }

  function sendSocketMessage(payload) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false
    try {
      socket.send(JSON.stringify(payload))
      return true
    } catch {
      return false
    }
  }

  function reportSocketUnavailable() {
    errorCode.value = 'CONNECTION_LOST'
    errorMessage.value = ''
    if (connectionStatus.value !== 'connecting') connectionStatus.value = 'disconnected'
  }

  function submitAction(action, amount = null) {
    if (roomClosed.value) return false
    const payload = { action }
    if (amount !== null && amount !== undefined) {
      payload.amount = amount
    }
    if (!sendSocketMessage(payload)) {
      reportSocketUnavailable()
      return false
    }
    return true
  }

  function startNextHand() {
    if (roomClosed.value) return false
    if (!sendSocketMessage({ type: 'start_next_hand' })) {
      reportSocketUnavailable()
      return false
    }
    return true
  }

  // Ask the server to restart a stalled AI turn; fall back to a reconnect.
  function retryAiTurn() {
    if (roomClosed.value) return false
    if (sendSocketMessage({ type: 'retry_ai_turn' })) {
      if (errorCode.value === 'AI_UNAVAILABLE') {
        errorCode.value = ''
        errorMessage.value = ''
      }
      return true
    }
    connectWebSocket()
    return true
  }

  function retryMatchReview() {
    if (roomClosed.value) return false
    if (!sendSocketMessage({ type: 'retry_match_review' })) {
      reportSocketUnavailable()
      return false
    }
    if (latestGameResult.value) {
      latestGameResult.value = {
        ...latestGameResult.value,
        review: { status: 'pending' }
      }
    }
    return true
  }

  /**
   * leaveRoom — clean up all session state, drop the in-memory BYOK config,
   * and close the socket. Keeps the player's display name preference in
   * localStorage so rematch can pre-fill it.
   */
  function leaveRoom() {
    closeSocket({ notifyServer: true })
    activeSocketKey = ''
    resetRoomState()
    connectionStatus.value = 'disconnected'
    roomMode.value = ''
    clearRoomCredentials()
    roomId.value = ''
    playerId.value = ''
  }

  function clearRoomCredentials() {
    lastAiConfig.value = null
    playerToken.value = ''
    try {
      sessionStorage.removeItem('roomId')
      sessionStorage.removeItem('playerId')
      sessionStorage.removeItem('playerToken')
      sessionStorage.removeItem('roomMode')
    } catch {}
    scrubLegacyByokStorage()
  }

  /** Alias kept for backward compat */
  function disconnect() {
    leaveRoom()
  }

  // ── Computed getters ──────────────────────────────────

  const heroPlayer = computed(() => {
    if (!publicState.value?.players) return null
    return publicState.value.players.find(p => p.player_id === playerId.value) || null
  })

  const opponentPlayer = computed(() => {
    if (!publicState.value?.players) return null
    return publicState.value.players.find(p => p.player_id !== playerId.value) || null
  })

  const isMyTurn = computed(() => {
    if (!publicState.value) return false
    return !Object.keys(absentPlayers.value).length && publicState.value.game_status === 'in_hand' && publicState.value.current_turn_player_id === playerId.value
  })

  const isHandInProgress = computed(() => {
    if (!publicState.value) return false
    const stage = publicState.value.stage
    if (!stage) return false
    if (latestHandResult.value !== null) return false
    if (latestGameResult.value !== null) return false
    return true
  })

  /**
   * isGameOver — true when backend says game_status=game_over
   * OR latestGameResult is set (from game_over event).
   * Frontend reads this; never infers from chips independently.
   */
  const isGameOver = computed(() => {
    if (latestGameResult.value !== null) return true
    if (publicState.value?.game_status === 'game_over') return true
    return false
  })

  const isAiError = computed(() => errorCode.value === 'AI_UNAVAILABLE')

  function clearError() {
    if (roomClosed.value) return
    errorMessage.value = ''
    errorCode.value = ''
  }

  const allHands = computed(() => {
    if (activeHand.value && activeHand.value.status === 'active') {
      const archived = archivedHands.value.filter(h => h.hand_number !== activeHand.value.hand_number)
      return [activeHand.value, ...archived]
    }
    return archivedHands.value
  })

  const activeHandNumber = computed(() => activeHand.value?.hand_number || null)

  const isReviewingPastHand = computed(() => {
    return (
      userReviewHandNumber.value !== null &&
      activeHand.value !== null &&
      activeHand.value.status === 'active' &&
      userReviewHandNumber.value !== activeHand.value.hand_number
    )
  })

  function lockReviewHand(handNum) {
    userReviewHandNumber.value = handNum
  }

  function returnToLiveHand() {
    userReviewHandNumber.value = null
  }

  return {
    roomId,
    playerId,
    playerToken,
    publicState,
    privateState,
    availableActions,
    rawEventLog,
    aiThoughts,
    latestHandResult,
    latestGameResult,
    isGameOverPending,
    revealedCards,
    activeHand,
    archivedHands,
    userReviewHandNumber,
    allHands,
    activeHandNumber,
    isReviewingPastHand,
    lockReviewHand,
    returnToLiveHand,
    connectionStatus,
    errorMessage,
    errorCode,
    roomClosed,
    isAiError,
    clearError,
    heroPlayer,
    opponentPlayer,
    isMyTurn,
    isHandInProgress,
    isGameOver,
    roomMode,
    lastAiConfig,
    initFromSession,
    createRoom,
    joinRoom,
    absentPlayers,
    connectWebSocket,
    submitAction,
    startNextHand,
    retryMatchReview,
    retryAiTurn,
    leaveRoom,
    disconnect
  }
})
