import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import {
  useOnlineStore,
  describeOnlineError,
  classifyByokError,
  isByokPolicyError
} from '../src/stores/online.js'
import { scrubLegacyByokStorage } from '../src/services/byokStorage.js'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(scriptDir, '..')

function createStorage() {
  const map = new Map()
  return {
    getItem: (key) => (map.has(String(key)) ? map.get(String(key)) : null),
    setItem: (key, value) => { map.set(String(key), String(value)) },
    removeItem: (key) => { map.delete(String(key)) },
    clear: () => map.clear(),
    key: (index) => [...map.keys()][index] ?? null,
    get length() { return map.size }
  }
}

class FakeWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static instances = []

  constructor(url) {
    this.url = url
    this.readyState = FakeWebSocket.CONNECTING
    this.sent = []
    this.closed = false
    FakeWebSocket.instances.push(this)
  }

  send(raw) {
    if (this.readyState !== FakeWebSocket.OPEN) throw new Error('socket not open')
    this.sent.push(JSON.parse(raw))
  }

  close() {
    this.closed = true
    this.readyState = FakeWebSocket.CLOSED
  }

  open() {
    this.readyState = FakeWebSocket.OPEN
    this.onopen?.({})
  }

  message(payload) {
    this.onmessage?.({ data: typeof payload === 'string' ? payload : JSON.stringify(payload) })
  }

  serverClose(code, reason = '') {
    this.readyState = FakeWebSocket.CLOSED
    this.onclose?.({ code, reason })
  }

  error() {
    this.onerror?.({})
  }
}

function stateSync({ gameStatus = 'in_hand', stage = 'preflop', revealed = {}, absent = {}, matchWinner = null } = {}) {
  return {
    type: 'state_sync',
    payload: {
      state: {
        public_state: {
          players: [
            { player_id: 'hero', display_name: 'Hero', chips: 990, bet_in_round: 10, revealed_hole_cards: revealed.hero || null },
            { player_id: 'villain', display_name: 'Villain', chips: 990, bet_in_round: 10, revealed_hole_cards: revealed.villain || null }
          ],
          community_cards: [],
          pot: 20,
          current_bet: 10,
          stage,
          current_turn_player_id: 'hero',
          game_status: gameStatus,
          match_winner: matchWinner
        },
        private_player_state: { player_id: 'hero', hole_cards: ['♠A', '♥K'] }
      },
      available_actions: [{ action: 'FOLD' }, { action: 'CHECK' }],
      absent_players: absent
    }
  }
}

function engineEvent(seq, type, payload = {}) {
  return { type: 'engine_event', event: { seq, type, payload } }
}

function freshStore() {
  setActivePinia(createPinia())
  return useOnlineStore()
}

globalThis.localStorage = createStorage()
globalThis.sessionStorage = createStorage()
globalThis.window = { location: { protocol: 'https:', host: 'poker.example.test' } }
globalThis.WebSocket = FakeWebSocket

// ── 1. Legacy BYOK storage scrub ──────────────────────────────────────────────
localStorage.setItem('poker_ai_config', JSON.stringify({
  provider: 'openai',
  model: 'gpt-4o-mini',
  apiKey: 'fixture-legacy-local-key',
  baseUrl: 'https://legacy.example.test/v1'
}))
sessionStorage.setItem('aiConfig', JSON.stringify({
  provider_name: 'openai',
  model: 'gpt-4o-mini',
  api_key: 'fixture-legacy-session-key'
}))
sessionStorage.setItem('poker_ai_config', JSON.stringify({ provider: 'openai', apiKey: 'fixture-legacy-session-config-key' }))
scrubLegacyByokStorage()
assert.deepEqual(JSON.parse(localStorage.getItem('poker_ai_config')), { provider: 'openai', model: 'gpt-4o-mini' })
assert.equal(sessionStorage.getItem('aiConfig'), null)
assert.equal(sessionStorage.getItem('poker_ai_config'), null)
localStorage.setItem('poker_ai_config', '{broken-json')
scrubLegacyByokStorage()
assert.equal(localStorage.getItem('poker_ai_config'), null)
localStorage.clear()
sessionStorage.clear()

// ── 2. Error classification and bilingual copy ────────────────────────────────
assert.equal(classifyByokError('CONFIG_ERROR', 'This endpoint is not enabled for this provider.'), 'ENDPOINT_NOT_ALLOWED')
assert.equal(classifyByokError('CONFIG_ERROR', 'Use an approved hostname for the provider endpoint.'), 'ENDPOINT_NOT_ALLOWED')
assert.equal(classifyByokError('CONFIG_ERROR', 'Use an HTTPS endpoint without embedded credentials or fragments.'), 'HTTPS_REQUIRED')
assert.equal(classifyByokError('CONFIG_ERROR', 'Custom provider requires a base_url.'), 'MISSING_BASE_URL')
assert.equal(classifyByokError('CONFIG_ERROR', 'An endpoint is required for this provider.'), 'MISSING_BASE_URL')
assert.equal(classifyByokError('CONFIG_ERROR', 'Invalid provider endpoint.'), 'INVALID_ENDPOINT')
assert.equal(classifyByokError('UNSUPPORTED_PROVIDER', 'Unsupported AI provider.'), 'UNSUPPORTED_PROVIDER')
assert.equal(classifyByokError('CONFIG_ERROR', 'An API key is required.'), 'CONFIG_ERROR')
assert.equal(isByokPolicyError('ENDPOINT_NOT_ALLOWED'), true)
assert.equal(isByokPolicyError('HTTP_500'), false)
for (const code of ['ENDPOINT_NOT_ALLOWED', 'HTTPS_REQUIRED', 'INVALID_ENDPOINT', 'MISSING_BASE_URL', 'UNSUPPORTED_PROVIDER', 'AI_UNAVAILABLE', 'ROOM_CLOSED', 'ROOM_EXPIRED', 'ROOM_NOT_FOUND', 'INVALID_TOKEN', 'CONNECTION_REPLACED', 'CONNECTION_LOST', 'ACTION_REJECTED', 'INVALID_MESSAGE', 'REVIEW_RETRY_EXPIRED', 'REVIEW_RETRY_LIMIT', 'REVIEW_RETRY_COOLDOWN']) {
  const zh = describeOnlineError(code, '', true)
  const en = describeOnlineError(code, '', false)
  assert.ok(zh && en && zh !== en, `bilingual copy missing for ${code}`)
}
assert.ok(describeOnlineError('ENDPOINT_NOT_ALLOWED', '', true).includes('站方'))
assert.ok(describeOnlineError('ENDPOINT_NOT_ALLOWED', '', false).includes('approved'))
assert.equal(describeOnlineError('HTTP_401', 'Provider returned 401', false), 'Provider returned 401')

// ── 3. createRoom / joinRoom never persist BYOK keys ──────────────────────────
{
  const store = freshStore()
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ room_id: 'roomA', player_id: 'hero', player_token: 'tokA' })
  })
  const aiConfig = {
    provider_name: 'openai',
    model: 'gpt-4o-mini',
    api_key: 'fixture-memory-only-key',
    base_url: 'https://api.openai.com/v1/chat/completions'
  }
  await store.createRoom('human_vs_ai', 'Hero', aiConfig)
  assert.equal(store.lastAiConfig.api_key, 'fixture-memory-only-key')
  assert.equal(sessionStorage.getItem('aiConfig'), null)
  assert.equal(localStorage.getItem('aiConfig'), null)
  assert.equal(sessionStorage.getItem('roomId'), 'roomA')
  assert.equal(sessionStorage.getItem('roomMode'), 'human_vs_ai')
  assert.ok(!JSON.stringify({ ...localStorage }).includes('fixture-memory-only-key'))

  // Same-page rematch reads memory, leaving the room clears it.
  store.leaveRoom()
  assert.equal(store.lastAiConfig, null)
  assert.equal(sessionStorage.getItem('roomId'), null)
  assert.equal(sessionStorage.getItem('playerToken'), null)
  assert.equal(sessionStorage.getItem('roomMode'), null)
}

{
  const store = freshStore()
  globalThis.fetch = async () => ({
    ok: false,
    status: 422,
    json: async () => ({ detail: 'This endpoint is not enabled for this provider.' })
  })
  await assert.rejects(
    () => store.createRoom('human_vs_ai', 'Hero', { provider_name: 'custom', model: 'm', api_key: 'sk', base_url: 'https://x.example' }),
    (err) => err.code === 'HTTP_422' && err.message === 'This endpoint is not enabled for this provider.'
  )
  assert.equal(store.errorCode, 'HTTP_422')
}

{
  const store = freshStore()
  globalThis.fetch = async () => ({
    ok: false,
    status: 404,
    json: async () => ({ detail: 'Room not found' })
  })
  await assert.rejects(
    () => store.joinRoom('missing', 'Hero'),
    (err) => err.code === 'HTTP_404' && err.message === 'Room not found'
  )
}

{
  const store = freshStore()
  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => { throw new Error('not json') }
  })
  await assert.rejects(
    () => store.createRoom('hvsh', 'Hero'),
    (err) => err.code === 'HTTP_500' && err.message === 'Failed to create room'
  )
}

// ── 4. Stale socket callbacks cannot mutate the new connection ────────────────
{
  const store = freshStore()
  store.roomId = 'roomA'
  store.playerId = 'hero'
  store.playerToken = 'tokA'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws1 = FakeWebSocket.instances.at(-1)
  assert.ok(ws1.url.includes('/ws/rooms/roomA?token=tokA'))
  const staleOpen = ws1.onopen
  const staleMessage = ws1.onmessage
  const staleClose = ws1.onclose
  const staleError = ws1.onerror
  ws1.open()
  assert.equal(store.connectionStatus, 'connected')

  store.connectWebSocket()
  const ws2 = FakeWebSocket.instances.at(-1)
  ws2.open()
  assert.equal(ws1.closed, true)
  assert.equal(store.connectionStatus, 'connected')

  staleOpen({})
  staleMessage(stateSync())
  staleClose({ code: 1000, reason: '' })
  staleError({})
  assert.equal(store.publicState, null)
  assert.equal(store.roomClosed, false)
  assert.equal(store.connectionStatus, 'connected')
}

// ── 5. Room switch resets history; seq gaps are legitimate ────────────────────
{
  const store = freshStore()
  store.roomId = 'roomA'
  store.playerId = 'hero'
  store.playerToken = 'tokA'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const wsA = FakeWebSocket.instances.at(-1)
  wsA.open()
  wsA.message(stateSync())
  wsA.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'hero' }))
  // seq 2 would be the opponent's private_hole_cards: never sent to this socket.
  wsA.message(engineEvent(3, 'blinds_posted', { small_blind: 5, big_blind: 10, small_blind_player_id: 'hero', big_blind_player_id: 'villain' }))
  assert.deepEqual(store.rawEventLog.map((event) => event.seq), [1, 3])
  assert.equal(store.activeHand.hand_number, 1)
  assert.equal(store.activeHand.streets[0].actions.length, 2)

  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ room_id: 'roomB', player_id: 'hero', player_token: 'tokB' })
  })
  await store.createRoom('hvsh', 'Hero')
  store.connectWebSocket()
  const wsB = FakeWebSocket.instances.at(-1)
  assert.equal(store.rawEventLog.length, 0)
  assert.equal(store.activeHand, null)
  assert.equal(store.latestGameResult, null)
  wsB.open()
  wsB.message(stateSync())
  wsB.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'villain' }))
  assert.deepEqual(store.rawEventLog.map((event) => event.seq), [1])
  assert.equal(store.activeHand.dealer_player_id, 'villain')
}

// ── 6. Same-room reconnect merges replay, dedupes, and applies gaps at once ───
{
  const store = freshStore()
  store.roomId = 'roomR'
  store.playerId = 'hero'
  store.playerToken = 'tokR'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws1 = FakeWebSocket.instances.at(-1)
  ws1.open()
  ws1.message(stateSync())
  ws1.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'hero' }))
  ws1.message(engineEvent(3, 'blinds_posted', { small_blind: 5, big_blind: 10, small_blind_player_id: 'hero', big_blind_player_id: 'villain' }))

  ws1.serverClose(1006)
  assert.equal(store.connectionStatus, 'disconnected')
  assert.equal(store.errorCode, 'CONNECTION_LOST')
  assert.equal(store.roomClosed, false)
  assert.deepEqual(store.rawEventLog.map((event) => event.seq), [1, 3])

  store.connectWebSocket()
  const ws2 = FakeWebSocket.instances.at(-1)
  ws2.open()
  ws2.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'hero' }))
  ws2.message(engineEvent(3, 'blinds_posted', { small_blind: 5, big_blind: 10, small_blind_player_id: 'hero', big_blind_player_id: 'villain' }))
  // seq 4 was filtered while disconnected; seq 5 must apply immediately.
  ws2.message(engineEvent(5, 'hand_finished', {
    hand_number: 1,
    winners: [{ player_id: 'hero', display_name: 'Hero', amount: 20 }],
    ended_by: 'fold',
    awarded_pot: 20,
    stage: 'preflop'
  }))
  assert.deepEqual(store.rawEventLog.map((event) => event.seq), [1, 3, 5])
  assert.equal(store.activeHand.streets[0].actions.length, 2)
  assert.equal(store.latestHandResult.hand_number, 1)
  assert.equal(store.activeHand.status, 'finished')

  ws2.message(stateSync({ revealed: { villain: ['♠Q', '♥Q'] } }))
  assert.deepEqual(store.revealedCards, { villain: ['♠Q', '♥Q'] })
  ws2.message(stateSync())
  assert.deepEqual(store.revealedCards, {})
}

// ── 7. Server-initiated close and error handling ──────────────────────────────
{
  const store = freshStore()
  store.roomId = 'roomC'
  store.playerId = 'hero'
  store.playerToken = 'tokC'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws = FakeWebSocket.instances.at(-1)
  ws.open()
  ws.message(stateSync())

  ws.message({ type: 'error', error_code: 'ACTION_REJECTED', message: 'Action rejected' })
  assert.equal(store.roomClosed, false)
  assert.equal(store.errorMessage, 'Action rejected')
  assert.equal(store.errorCode, 'ACTION_REJECTED')
  assert.equal(store.isAiError, false)
  store.clearError()
  assert.equal(store.errorMessage, '')
  assert.equal(store.errorCode, '')

  ws.message(engineEvent(2, 'ai_unavailable', { message: 'AI 暂时不可用' }))
  assert.equal(store.isAiError, true)
  assert.equal(store.errorCode, 'AI_UNAVAILABLE')
  store.connectWebSocket()
  const wsReconnect = FakeWebSocket.instances.at(-1)
  wsReconnect.open()
  assert.equal(store.errorCode, '')
  assert.equal(store.isAiError, false)

  wsReconnect.serverClose(4000, 'room_deleted')
  assert.equal(store.roomClosed, true)
  assert.equal(store.playerToken, '')
  assert.equal(store.lastAiConfig, null)
  assert.equal(sessionStorage.getItem('playerToken'), null)
  assert.equal(store.errorCode, 'ROOM_CLOSED')
  assert.equal(store.connectionStatus, 'disconnected')
  store.submitAction('FOLD')
  assert.equal(wsReconnect.sent.length, 0)
}

for (const [code, reason, expected] of [
  [4003, 'Invalid token', 'INVALID_TOKEN'],
  [4004, 'Room not found', 'ROOM_NOT_FOUND'],
  [4000, 'room_deleted', 'ROOM_CLOSED'],
  [4000, 'player_left', 'ROOM_CLOSED'],
  [4000, 'room_ttl_expired', 'ROOM_EXPIRED'],
  [4000, 'game_over_retention_expired', 'ROOM_EXPIRED'],
  [1001, 'Server shutting down', 'ROOM_CLOSED']
]) {
  const store = freshStore()
  store.roomId = 'roomD'
  store.playerId = 'hero'
  store.playerToken = 'tokD'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws = FakeWebSocket.instances.at(-1)
  ws.open()
  ws.serverClose(code, reason)
  assert.equal(store.roomClosed, true)
  assert.equal(store.errorCode, expected)
}

// 4001 = socket replaced by a newer connection: reconnectable, room still alive.
{
  const store = freshStore()
  store.roomId = 'roomReplaced'
  store.playerId = 'hero'
  store.playerToken = 'tokReplaced'
  sessionStorage.setItem('roomId', 'roomReplaced')
  sessionStorage.setItem('playerId', 'hero')
  sessionStorage.setItem('playerToken', 'tokReplaced')
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws = FakeWebSocket.instances.at(-1)
  ws.open()
  ws.message(stateSync())
  ws.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'hero' }))
  ws.serverClose(4001, 'Replaced by newer connection')
  assert.equal(store.roomClosed, false)
  assert.equal(store.errorCode, 'CONNECTION_REPLACED')
  assert.equal(store.connectionStatus, 'disconnected')
  // Token/session survive the soft disconnect and the same seat can reconnect.
  assert.equal(sessionStorage.getItem('roomId'), 'roomReplaced')
  assert.equal(sessionStorage.getItem('playerToken'), 'tokReplaced')
  assert.equal(store.playerToken, 'tokReplaced')
  assert.equal(store.rawEventLog.length, 1)
  store.connectWebSocket()
  const wsNext = FakeWebSocket.instances.at(-1)
  assert.ok(wsNext.url.includes('/ws/rooms/roomReplaced?token=tokReplaced'))
  wsNext.open()
  assert.equal(store.connectionStatus, 'connected')
  assert.equal(store.errorCode, '')
  assert.equal(store.rawEventLog.length, 1)
  wsNext.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'hero' }))
  wsNext.message(engineEvent(3, 'blinds_posted', { small_blind: 5, big_blind: 10, small_blind_player_id: 'hero', big_blind_player_id: 'villain' }))
  assert.deepEqual(store.rawEventLog.map((event) => event.seq), [1, 3])
  store.leaveRoom()
}

// ── 8. leaveRoom detaches the socket and sends leave_room when open ───────────
{
  const store = freshStore()
  store.roomId = 'roomG'
  store.playerId = 'hero'
  store.playerToken = 'tokG'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws = FakeWebSocket.instances.at(-1)
  ws.open()
  store.leaveRoom()
  assert.deepEqual(ws.sent, [{ type: 'leave_room' }])
  assert.equal(ws.closed, true)
  assert.equal(ws.onclose, null)
  assert.equal(ws.onmessage, null)
  assert.equal(store.connectionStatus, 'disconnected')
}

// ── 9. Raise display uses raise_to, legacy events fall back to incremental amount ──
{
  const store = freshStore()
  store.roomId = 'roomRaise'
  store.playerId = 'hero'
  store.playerToken = 'tokRaise'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws = FakeWebSocket.instances.at(-1)
  ws.open()
  ws.message(stateSync())
  ws.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'hero' }))
  ws.message(engineEvent(3, 'player_action_applied', {
    player_id: 'villain',
    display_name: 'Villain',
    action: 'RAISE',
    amount: 60,
    raise_to: 100,
    bet_in_round: 100
  }))
  const modernAction = store.activeHand.streets[0].actions.at(-1)
  assert.equal(modernAction.raiseTo, 100)
  assert.equal(modernAction.verb, 'raise_to')
  assert.equal(modernAction.amount, 100)
  assert.equal(typeof modernAction.text, 'undefined', 'history entries are data, not HTML strings')
  assert.equal(store.rawEventLog.at(-1).payload.raise_to, 100)
  assert.equal(store.publicState.players[0].chips, 990)

  ws.message(engineEvent(5, 'player_action_applied', {
    player_id: 'hero',
    display_name: 'Hero',
    action: 'RAISE',
    amount: 60,
    bet_in_round: 100
  }))
  const legacyAction = store.activeHand.streets[0].actions.at(-1)
  assert.equal(legacyAction.raiseTo, null)
  assert.equal(legacyAction.verb, 'raise')
  assert.equal(legacyAction.amount, 60)
  assert.equal(store.publicState.players[0].chips, 990)
}

// ── 9b. Hand history never carries markup from player-controlled text ────────
{
  const store = freshStore()
  store.roomId = 'room-xss'
  store.playerId = 'hero'
  store.playerToken = 'token-xss'
  store.connectWebSocket()
  const ws = FakeWebSocket.instances.at(-1)
  ws.open()
  ws.message(stateSync())
  ws.message(engineEvent(1, 'hand_started', { hand_number: 1, dealer_player_id: 'hero' }))
  const payload = '<img src=x onerror=alert(1)>'
  ws.message(engineEvent(2, 'hand_finished', {
    hand_number: 1,
    ended_by: 'showdown',
    winners: [{ player_id: 'villain', display_name: payload, amount: 40 }],
    showdown_info: { winning_reason: `${payload} wins`, winning_cards: ['♠A'] }
  }))
  const result = store.archivedHands[0].result_summary
  assert.equal(result.kind, 'result')
  assert.equal(result.winners[0].name, payload, 'names are kept verbatim as text')
  const rendered = JSON.stringify(store.archivedHands[0])
  assert.ok(!/"text":"[^"]*</.test(rendered), 'no HTML string fields in stored history')
  const panelSource = await readFile(resolve(rootDir, 'src/components/online/HandHistoryPanel.vue'), 'utf8')
  assert.ok(!panelSource.includes('v-html'), 'HandHistoryPanel must not use v-html')
}

// ── 10. Next-hand and review commands surface connection failures ─────────────
{
  const store = freshStore()
  assert.equal(store.startNextHand(), false)
  assert.equal(store.errorCode, 'CONNECTION_LOST')
  assert.equal(store.connectionStatus, 'disconnected')

  store.roomId = 'roomCommands'
  store.playerId = 'hero'
  store.playerToken = 'tokCommands'
  FakeWebSocket.instances = []
  store.connectWebSocket()
  const ws = FakeWebSocket.instances.at(-1)
  ws.open()
  assert.equal(store.startNextHand(), true)
  assert.deepEqual(ws.sent.at(-1), { type: 'start_next_hand' })

  store.latestGameResult = {
    winner: null,
    final_stacks: [],
    review: { status: 'error' }
  }
  assert.equal(store.retryMatchReview(), true)
  assert.equal(store.latestGameResult.review.status, 'pending')
  assert.deepEqual(ws.sent.at(-1), { type: 'retry_match_review' })
  ws.message(engineEvent(80, 'ai_match_review', {
    status: 'error',
    error_code: 'REVIEW_RETRY_EXPIRED'
  }))
  assert.equal(store.latestGameResult.review.status, 'error')
  assert.equal(store.latestGameResult.review.error_code, 'REVIEW_RETRY_EXPIRED')

  ws.serverClose(1006)
  store.latestGameResult = {
    winner: null,
    final_stacks: [],
    review: { status: 'error' }
  }
  assert.equal(store.retryMatchReview(), false)
  assert.equal(store.latestGameResult.review.status, 'error')
  assert.equal(store.errorCode, 'CONNECTION_LOST')
}

// ── 11. Static contract checks for the SFCs ───────────────────────────────────
const [
  panelSource,
  roomSource,
  overlaySource,
  storeSource,
  topBarSource,
  tableStageSource,
  statusPulseSource,
  actionPanelSource,
  sidePanelSource,
  handResultSource,
  gameOverSource,
  cardViewSource,
  communityCardsSource,
  playerSeatSource
] = await Promise.all([
  readFile(resolve(rootDir, 'src/components/lobby/AIMatchPanel.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/views/Room.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/room/RoomStateOverlay.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/stores/online.js'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/room/RoomTopBar.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/room/TableStage.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/room/AIStatusPulse.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/room/ActionPanel.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/room/SidePanel.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/online/HandResultCenter.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/online/GameOverOverlay.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/online/CardView.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/online/CommunityCards.vue'), 'utf8'),
  readFile(resolve(rootDir, 'src/components/online/PlayerSeat.vue'), 'utf8')
])

// BYOK persistence: provider/model only, no key/base URL, no sessionStorage.
assert.ok(panelSource.includes('JSON.stringify({ provider, model })'))
assert.ok(!panelSource.includes('sessionStorage'))
assert.ok(!panelSource.includes('parsed.apiKey'))
assert.ok(!/apiKey\s*:/.test(panelSource))
assert.ok(!panelSource.includes('baseUrl: aiBaseUrl'))
assert.ok(!storeSource.includes("sessionStorage.setItem('aiConfig'"))
assert.ok(!storeSource.includes("sessionStorage.getItem('aiConfig')"))
assert.ok(storeSource.includes('lastAiConfig.value = null'))
assert.ok(!storeSource.includes('ERROR_CODE_ALIASES'))
assert.ok(!storeSource.includes('FATAL_ROOM_ERROR_CODES'))
assert.ok(!storeSource.includes("data.type === 'room_closed'"))
assert.ok(!storeSource.includes('CUSTOM_ENDPOINT_DISABLED'))

// No trailing whitespace in the edited SFCs.
for (const [name, source] of [
  ['AIMatchPanel.vue', panelSource],
  ['Room.vue', roomSource],
  ['RoomStateOverlay.vue', overlaySource],
  ['RoomTopBar.vue', topBarSource],
  ['TableStage.vue', tableStageSource],
  ['AIStatusPulse.vue', statusPulseSource],
  ['ActionPanel.vue', actionPanelSource],
  ['SidePanel.vue', sidePanelSource],
  ['HandResultCenter.vue', handResultSource],
  ['GameOverOverlay.vue', gameOverSource],
  ['CardView.vue', cardViewSource],
  ['CommunityCards.vue', communityCardsSource],
  ['PlayerSeat.vue', playerSeatSource]
]) {
  assert.ok(!/[ \t]+$/m.test(source), `trailing whitespace in ${name}`)
}

// Simplified direct endpoint form (no provider dropdown); destination host changes clear key + validation.
assert.ok(!panelSource.includes('<el-select'))
assert.ok(panelSource.includes('OFFICIAL_HOST_TO_PROVIDER'))
const baseUrlBody = panelSource.slice(panelSource.indexOf('const onBaseUrlInput'), panelSource.indexOf('const cacheNonSensitiveConfig'))
assert.ok(baseUrlBody.includes("aiKey.value = ''"))
assert.ok(baseUrlBody.includes('invalidateValidation()'))
assert.ok(panelSource.includes('extractEndpointHost'))
assert.ok(panelSource.includes('requestId !== validationRequestId'))
assert.ok(panelSource.includes('validationController.abort()'))
assert.ok(panelSource.includes("url.protocol !== 'https:'"))
assert.ok(panelSource.includes('endpointPolicyError'))
assert.ok(panelSource.includes('classifyByokError'))
assert.ok(panelSource.includes('@click="handleVerifyAndStart"'))
assert.ok(!panelSource.includes('handleTestConnection'))
assert.ok(panelSource.includes("onlineStore.createRoom('human_vs_ai'"))
assert.ok(panelSource.includes('await router.replace(`/room/${roomId}`)'))
assert.ok(panelSource.includes("validationState.value = { status: 'error', errorCode: code || null, errorMessage: message"))
assert.ok(panelSource.includes(':aria-label="copy.displayName"'))
assert.ok(panelSource.includes(':aria-label="apiKeyLabel"'))
assert.ok(panelSource.includes('autocomplete="off"'))
assert.ok(panelSource.includes('name="byok-api-key"'))
assert.ok(panelSource.includes('spellcheck="false"'))
assert.ok(panelSource.includes('.clear-key-btn {\n    min-height: 44px;'))
assert.ok(playerSeatSource.includes('transform:translate(50%, -50%)'))
assert.ok(playerSeatSource.includes('min-width:34px'))

// Bilingual copy keys exist once in zh and once in en.
for (const key of ['customEndpointHint', 'endpointChangeHint', 'keyClearedByHostChange', 'keyNotStoredHint', 'clearKey', 'connectionVerified', 'creatingRoom', 'verifyAndStart', 'connectionFailed']) {
  const matches = panelSource.match(new RegExp(`${key}:`, 'g')) || []
  assert.equal(matches.length, 2, `expected zh/en copy for ${key}`)
}

// Room: refresh notice + guarded rematch + route-param reconnect.
assert.ok(roomSource.includes('showByokRefreshNotice'))
assert.ok(roomSource.includes('byokNoticeDismissed'))
assert.ok(roomSource.includes('页面刷新后为安全起见不会保留 API Key'))
assert.ok(roomSource.includes('API keys are not kept after a page refresh'))
assert.ok(roomSource.includes("mode: 'hva'"))
assert.ok(roomSource.includes('!aiConfig.api_key'))
assert.ok(roomSource.includes('@leave="requestLeaveRoom"'))
assert.ok(roomSource.includes('ElMessageBox.confirm'))
assert.ok(roomSource.includes('watch(() => route.params.id'))
assert.ok(roomSource.includes('syncRoomSession'))
assert.equal((roomSource.match(/connectWebSocket\(/g) || []).length, 1)
assert.ok(roomSource.includes('latestAIAction.value.raiseTo'))
assert.ok(roomSource.includes("RAISE: raiseHasTarget ? '加注至' : '加注'"))
assert.ok(roomSource.includes("raiseHasTarget ? 'Raised to' : 'Raised'"))
assert.ok(storeSource.includes("verb: 'raise_to'"))
assert.ok(storeSource.includes("verb: 'raise'"))

// Overlay: terminal room close + localized errors, no legacy 'AI' substring check.
assert.ok(overlaySource.includes('onlineStore.roomClosed'))
assert.ok(overlaySource.includes('onlineStore.isAiError'))
assert.ok(overlaySource.includes('describeOnlineError'))
assert.ok(overlaySource.includes('房间已关闭'))
assert.ok(overlaySource.includes('Room closed'))
assert.ok(!overlaySource.includes("errorMessage?.includes('AI')"))

// Invite actions belong to human rooms only; AI rooms expose match context instead.
assert.ok(topBarSource.includes("const isAiRoom = computed(() => onlineStore.roomMode === 'human_vs_ai')"))
assert.ok(topBarSource.includes("const canInviteOpponent = computed(() => onlineStore.roomMode === 'hvsh')"))
assert.ok(topBarSource.includes('v-if="canInviteOpponent"'))
assert.ok(topBarSource.includes('class="ai-opponent"'))
assert.ok(topBarSource.includes(':aria-expanded="historyOpen"'))
assert.ok(topBarSource.includes('connectionLabel'))
assert.ok(tableStageSource.includes('onlineStore.roomId && canInviteOpponent'))
assert.ok(tableStageSource.includes("const canInviteOpponent = computed(() => onlineStore.roomMode === 'hvsh')"))
assert.ok(tableStageSource.includes('Preparing the AI table'))
assert.ok(statusPulseSource.includes("onlineStore.roomMode === 'human_vs_ai'"))
assert.ok(statusPulseSource.includes('AI is thinking'))
assert.ok(overlaySource.includes('Preparing the AI table'))
assert.ok(roomSource.includes('Preparing the AI table'))

// Non-player turns use one explicit live status instead of dimmed dead controls.
assert.ok(roomSource.includes(':interactionState="perceptualState"'))
assert.ok(roomSource.includes(':history-open="historyOpen"'))
assert.ok(actionPanelSource.includes('class="passive-state"'))
assert.ok(actionPanelSource.includes('role="status"'))
assert.ok(actionPanelSource.includes("props.interactionState === 'ai_thinking'"))
assert.ok(actionPanelSource.includes("props.interactionState === 'submitting_action'"))
assert.ok(!actionPanelSource.includes('opacity: 0.38'))
assert.ok(actionPanelSource.includes('aria-keyshortcuts'))
assert.ok(actionPanelSource.includes('props.shortcutsEnabled'))
assert.ok(actionPanelSource.includes('class="action-summary-banner"'))
assert.ok(actionPanelSource.includes('const interactiveSelector'))
assert.ok(actionPanelSource.includes("'button'"))
assert.ok(actionPanelSource.includes('.el-message-box'))
assert.ok(actionPanelSource.includes("key === 'escape'"))
assert.ok(actionPanelSource.includes('focusFirst()'))
assert.ok(actionPanelSource.includes('--action-columns'))
assert.ok(actionPanelSource.includes('actionButtonCount'))

// Table state is exposed to assistive tech, and game hotkeys pause while history is open.
assert.ok(cardViewSource.includes('role="img"'))
assert.ok(cardViewSource.includes('cardAriaLabel'))
assert.ok(communityCardsSource.includes('role="group"'))
assert.ok(communityCardsSource.includes('aria-live="polite"'))
assert.ok(playerSeatSource.includes('role="group"'))
assert.ok(playerSeatSource.includes('seatAriaLabel'))
assert.ok(playerSeatSource.includes(':aria-current="isCurrentTurn'))
assert.ok(roomSource.includes('historyOpen'))
assert.ok(roomSource.includes('!historyOpen.value'))
assert.ok(roomSource.includes('@open-state="historyOpen = $event"'))
assert.ok(sidePanelSource.includes(':inert="!isOpen"'))
assert.ok(sidePanelSource.includes('class="drawer-close"'))
assert.ok(sidePanelSource.includes('handleEscape'))
assert.ok(sidePanelSource.includes('安全备用行动'))
assert.ok(sidePanelSource.includes('AI confidence'))
assert.ok(sidePanelSource.includes('confidence_reported'))

// AI review keeps wager amounts visible in its action badge.
assert.ok(sidePanelSource.includes('e.payload?.amount ?? e.amount'))
assert.ok(sidePanelSource.includes("isZh.value ? '至' : 'to'"))

// Fold outcomes name the player who actually folded.
assert.ok(handResultSource.includes('w.player_id === onlineStore.playerId'))
assert.ok(handResultSource.includes('You folded'))
assert.ok(handResultSource.includes('class="result-live"'))
assert.ok(handResultSource.includes('class="subline-row result-actions"'))
assert.ok(handResultSource.includes('isStartingNextHand'))
assert.ok(handResultSource.includes('nextHandTimedOut'))
assert.ok(handResultSource.includes('next-hand-primary'))
assert.ok(handResultSource.includes('auto-next-note'))
assert.ok(gameOverSource.includes('foldEndCopy'))
assert.ok(gameOverSource.includes('You folded; no showdown'))
assert.ok(gameOverSource.includes('requiresAiSetup'))
assert.ok(gameOverSource.includes('role="dialog"'))
assert.ok(gameOverSource.includes('handleDialogKeydown'))
assert.ok(gameOverSource.includes('dialogRoot.value?.focus()'))
assert.ok(gameOverSource.includes('returnFocusElement?.isConnected'))
assert.ok(gameOverSource.includes('overflow-y: auto'))
assert.ok(gameOverSource.includes('reviewRetryTimedOut'))
assert.ok(gameOverSource.includes('reviewAnnouncement'))
assert.ok(gameOverSource.includes('reviewErrorMessage'))
assert.ok(gameOverSource.includes('reviewCanRetry'))
assert.ok(gameOverSource.includes('REVIEW_RETRY_EXPIRED'))
assert.ok(gameOverSource.includes('REVIEW_RETRY_LIMIT'))
assert.ok(!gameOverSource.includes('class="match-review" aria-live'))
assert.ok(tableStageSource.includes('role="region"'))
assert.ok(communityCardsSource.includes('v-if="stage"'))
assert.ok(!communityCardsSource.includes("stage !== 'preflop'"))
assert.ok(overlaySource.includes('role="status"'))

console.log('PASS: online room lifecycle, AI controls, accessible table state, safe hotkeys, result hierarchy and BYOK storage.')
