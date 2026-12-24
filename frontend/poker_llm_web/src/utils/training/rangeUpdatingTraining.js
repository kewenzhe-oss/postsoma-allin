import { variedSelection } from './sessionVariation.js'
import { createLcgShuffler } from './random.js'
import { createMistakeLog } from './drillStorage.js'
import { RANGE_UPDATING_VERSION, RANGE_UPDATING_QUESTIONS } from '../../training/drills/range-updating-v1.js'
export const RANGE_UPDATING_STORAGE_KEY = 'postsoma_range_updating_v1'
const knownIds = new Set(RANGE_UPDATING_QUESTIONS.map(question => question.id))
const log = createMistakeLog({
  storageKey: RANGE_UPDATING_STORAGE_KEY,
  version: RANGE_UPDATING_VERSION,
  knownIds: () => knownIds
})
export const loadRangeUpdatingState = () => log.load()
export function recordRangeUpdatingAnswer({ id, selectedId }) {
  const question = RANGE_UPDATING_QUESTIONS.find(question => question.id === id)
  if (!question || !question.options.some(option => option.id === selectedId)) throw new Error('Invalid range updating answer')
  return log.record({ id, selectedId, isCorrect: selectedId === question.correctId })
}
export function createRangeUpdatingSession({ seed, ids = null, previousIds = [] }) {
  const shuffle = createLcgShuffler(seed)
  if (ids) return shuffle(RANGE_UPDATING_QUESTIONS.filter(question => ids.includes(question.id))).slice(0, 6)
  return shuffle(['raise', 'call', 'check'].flatMap(action => variedSelection(RANGE_UPDATING_QUESTIONS.filter(question => question.action === action),2, String(seed)+action,previousIds)))
}
