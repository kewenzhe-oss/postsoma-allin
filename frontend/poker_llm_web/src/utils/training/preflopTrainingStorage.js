import { HU_BTN_RFI_RANGE_VERSION, HU_BTN_RFI_100BB_V1_BY_HAND } from '../../training/ranges/hu-btn-rfi-100bb-v1.js'
import { emitTrainingStorageUpdate } from './trainingEvents.js'

export const PREFLOP_TRAINING_STORAGE_KEY = 'postsoma_preflop_training_v1'

const STORAGE_VERSION = 1
const MAX_RECENT_ANSWERS = 40
const SKILLS = Object.freeze(['action', 'reason', 'variation'])

const isKnownHand = (hand) => (
  typeof hand === 'string' && Object.hasOwn(HU_BTN_RFI_100BB_V1_BY_HAND, hand)
)

const normalizeHandList = (source) => [
  ...new Set((Array.isArray(source) ? source : []).filter(isKnownHand))
]

const getStoredActionFrequency = (answer) => {
  const raw = answer?.userActionFrequency
  if (raw === null || raw === undefined || raw === '') return null
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : null
}

const isActionHistoryAnswer = (answer) => (
  Boolean(answer)
  && typeof answer === 'object'
  && !answer.skill
  && (
    typeof answer.userAction === 'string'
    || getStoredActionFrequency(answer) !== null
    || typeof answer.alignment === 'string'
    || typeof answer.followsPrimaryTendency === 'boolean'
  )
)

const inferActionOutcome = (answer) => {
  if (!answer) return null
  if (answer.alignment === 'primary_tendency' || answer.alignment === 'acceptable_mix') return 'inside'
  if (answer.alignment === 'baseline_deviation') return 'outside'
  if (answer.followsPrimaryTendency === true) return 'inside'
  const frequency = getStoredActionFrequency(answer)
  if (frequency !== null) return frequency > 0 ? 'inside' : 'outside'
  return null
}

const getLatestActionAnswers = (recentAnswers) => {
  const latest = new Map()
  for (const answer of recentAnswers) {
    if (!isKnownHand(answer?.hand) || !isActionHistoryAnswer(answer)) continue
    if (!latest.has(answer.hand)) latest.set(answer.hand, answer)
  }
  return latest
}

const getLatestReasoningMistakes = (recentAnswers) => {
  const latest = new Map()
  for (const answer of recentAnswers) {
    if (
      !isKnownHand(answer?.hand)
      || !['reason', 'variation'].includes(answer?.skill)
    ) {
      continue
    }
    const key = `${answer.skill}:${answer.hand}`
    if (!latest.has(key)) latest.set(key, answer)
  }

  const mistakes = { reason: new Set(), variation: new Set() }
  for (const answer of latest.values()) {
    if (answer.isCorrect === false) mistakes[answer.skill].add(answer.hand)
  }
  return mistakes
}

const normalizeStoredState = (parsed) => {
  const recentAnswers = parsed.recentAnswers.slice(0, MAX_RECENT_ANSWERS)
  const legacyMistakeHands = normalizeHandList(parsed.mistakeHands)
  const hasStructuredSkills = Boolean(
    parsed.skillMistakes && typeof parsed.skillMistakes === 'object'
  )
  const hasPendingActionField = Array.isArray(parsed.pendingActionHands)
  const actionMistakes = new Set(
    hasStructuredSkills
      ? normalizeHandList(parsed.skillMistakes.action)
      : legacyMistakeHands
  )
  const pendingActionHands = new Set(
    hasPendingActionField ? normalizeHandList(parsed.pendingActionHands) : []
  )
  const reasonMistakes = new Set(
    hasStructuredSkills ? normalizeHandList(parsed.skillMistakes.reason) : []
  )
  const variationMistakes = new Set(
    hasStructuredSkills ? normalizeHandList(parsed.skillMistakes.variation) : []
  )

  const inferredReasoning = getLatestReasoningMistakes(recentAnswers)
  if (!hasStructuredSkills || !Array.isArray(parsed.skillMistakes.reason)) {
    for (const hand of inferredReasoning.reason) reasonMistakes.add(hand)
  }
  if (!hasStructuredSkills || !Array.isArray(parsed.skillMistakes.variation)) {
    for (const hand of inferredReasoning.variation) variationMistakes.add(hand)
  }

  for (const hand of actionMistakes) pendingActionHands.delete(hand)

  const latestActionAnswers = getLatestActionAnswers(recentAnswers)
  const reconcileActionHand = (hand) => {
    const outcome = inferActionOutcome(latestActionAnswers.get(hand))
    if (outcome === 'inside') {
      actionMistakes.delete(hand)
      pendingActionHands.delete(hand)
      return
    }
    if (outcome === 'outside') {
      actionMistakes.add(hand)
      pendingActionHands.delete(hand)
      return
    }
    actionMistakes.delete(hand)
    pendingActionHands.add(hand)
  }
  for (const hand of [...actionMistakes]) reconcileActionHand(hand)
  for (const hand of [...pendingActionHands]) reconcileActionHand(hand)

  const skillMistakes = {
    action: [...actionMistakes],
    reason: [...reasonMistakes],
    variation: [...variationMistakes]
  }

  return {
    storageVersion: STORAGE_VERSION,
    rangeVersion: HU_BTN_RFI_RANGE_VERSION,
    recentAnswers,
    skillMistakes,
    pendingActionHands: [...pendingActionHands],
    mistakeHands: [...new Set(Object.values(skillMistakes).flat())]
  }
}

const emptyState = () => ({
  storageVersion: STORAGE_VERSION,
  rangeVersion: HU_BTN_RFI_RANGE_VERSION,
  recentAnswers: [],
  mistakeHands: [],
  pendingActionHands: [],
  skillMistakes: Object.fromEntries(SKILLS.map((skill) => [skill, []]))
})

export const loadPreflopTrainingState = () => {
  if (typeof localStorage === 'undefined') return emptyState()

  try {
    const parsed = JSON.parse(localStorage.getItem(PREFLOP_TRAINING_STORAGE_KEY) || 'null')
    const hasStructuredSkills = Boolean(
      parsed?.skillMistakes && typeof parsed.skillMistakes === 'object'
    )
    const hasStoredHands = Array.isArray(parsed?.mistakeHands)
      || hasStructuredSkills
      || Array.isArray(parsed?.pendingActionHands)
    if (
      parsed?.storageVersion !== STORAGE_VERSION ||
      parsed?.rangeVersion !== HU_BTN_RFI_RANGE_VERSION ||
      !Array.isArray(parsed.recentAnswers) ||
      !hasStoredHands
    ) {
      return emptyState()
    }

    return normalizeStoredState(parsed)
  } catch {
    return emptyState()
  }
}

const persist = (state) => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(PREFLOP_TRAINING_STORAGE_KEY, JSON.stringify(state))
    emitTrainingStorageUpdate()
  } catch {
    // Training remains usable when storage is blocked or full.
  }
}

export const recordPreflopTrainingAnswer = (trainingHand, evaluation) => {
  const state = loadPreflopTrainingState()
  const canonicalHand = trainingHand.hero.canonicalHand
  const mistakeHands = new Set(state.skillMistakes.action)
  const pendingActionHands = new Set(state.pendingActionHands)
  const isActionMistake = evaluation.alignment
    ? evaluation.alignment === 'baseline_deviation'
    : evaluation.isMistakeCandidate === true

  pendingActionHands.delete(canonicalHand)
  if (isActionMistake) {
    mistakeHands.add(canonicalHand)
  } else {
    mistakeHands.delete(canonicalHand)
  }

  const answer = {
    replayId: trainingHand.replayId,
    hand: canonicalHand,
    userAction: evaluation.action,
    userActionFrequency: evaluation.chosenFrequency,
    baselinePrimaryAction: trainingHand.baseline.primaryAction,
    followsPrimaryTendency: evaluation.followsPrimaryTendency,
    alignment: evaluation.alignment,
    classification: trainingHand.baseline.classification,
    answeredAt: new Date().toISOString()
  }

  const nextState = {
    storageVersion: STORAGE_VERSION,
    rangeVersion: HU_BTN_RFI_RANGE_VERSION,
    skillMistakes: { ...state.skillMistakes, action: [...mistakeHands] },
    pendingActionHands: [...pendingActionHands],
    recentAnswers: [answer, ...state.recentAnswers].slice(0, MAX_RECENT_ANSWERS),
    mistakeHands: [...new Set([...mistakeHands, ...state.skillMistakes.reason, ...state.skillMistakes.variation])]
  }

  persist(nextState)
  return nextState
}

export const recordPreflopReasoningAnswer = (trainingHand, { id: skill, isCorrect, selectedId }) => {
  const hand = trainingHand.hero.canonicalHand
  if (!['reason', 'variation'].includes(skill) || typeof isCorrect !== 'boolean' || !Object.hasOwn(HU_BTN_RFI_100BB_V1_BY_HAND, hand)) throw new Error('Invalid preflop reasoning observation')
  const state = loadPreflopTrainingState()
  const pending = new Set(state.skillMistakes[skill])
  if (isCorrect) pending.delete(hand)
  else pending.add(hand)
  const skillMistakes = { ...state.skillMistakes, [skill]: [...pending] }
  const next = { ...state, skillMistakes, mistakeHands: [...new Set(Object.values(skillMistakes).flat())], recentAnswers: [{ hand, replayId: trainingHand.replayId, skill, selectedId, isCorrect, answeredAt: new Date().toISOString() }, ...state.recentAnswers].slice(0, MAX_RECENT_ANSWERS) }
  persist(next)
  return next
}
