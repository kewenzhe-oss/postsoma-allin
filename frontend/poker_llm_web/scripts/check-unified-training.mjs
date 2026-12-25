import assert from 'node:assert/strict'

import {
  createLcgShuffler,
  createSeededRandom,
  deterministicShuffle,
  hashSeed,
  shuffle
} from '../src/utils/training/random.js'
import {
  createMistakeLog,
  safeReadJson,
  safeWriteJson
} from '../src/utils/training/drillStorage.js'
import {
  FIVE_QUESTION_DIMENSIONS,
  UNIFIED_TRAINING_CATALOG,
  WORKSPACE_TRAINING_PATHS,
  getUnifiedTrainingOverview
} from '../src/utils/training/unifiedTrainingHub.js'
import { SCENARIO_TRAINING_STORAGE_KEY } from '../src/utils/training/scenarioTrainingStorage.js'
import { RANGE_UPDATING_STORAGE_KEY } from '../src/utils/training/rangeUpdatingTraining.js'
import { RANGE_UPDATING_VERSION, RANGE_UPDATING_QUESTIONS } from '../src/training/drills/range-updating-v1.js'
import { EVIDENCE_LEVELS_BY_ID } from '../src/training/scenarios/evidence-levels.js'

// 1. Seeded randomness determinism
assert.equal(hashSeed('postsoma'), hashSeed('postsoma'))
assert.notEqual(hashSeed('postsoma-a'), hashSeed('postsoma-b'))
const rngA = createSeededRandom('seed-1')
const rngB = createSeededRandom('seed-1')
assert.equal(rngA(), rngB())
const items = [1, 2, 3, 4, 5, 6]
assert.deepEqual(deterministicShuffle(items, 's'), deterministicShuffle(items, 's'))
assert.deepEqual(shuffle(items, createSeededRandom('s')), deterministicShuffle(items, 's'))
assert.deepEqual([...deterministicShuffle(items, 's')].sort(), items)
const lcgA = createLcgShuffler('lcg')
const lcgB = createLcgShuffler('lcg')
assert.deepEqual(lcgA(items), lcgB(items))

// 2. Drill storage helper with fake localStorage
const store = new Map()
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, val) => store.set(key, String(val)),
  removeItem: (key) => store.delete(key)
}
assert.equal(safeWriteJson('test_key', { ok: true }), true)
assert.deepEqual(safeReadJson('test_key'), { ok: true })
store.set('broken', '{invalid-json')
assert.equal(safeReadJson('broken'), null)

const log = createMistakeLog({
  storageKey: 'test_log_v1',
  version: 'v1',
  knownIds: () => new Set(['q1', 'q2']),
  maxAnswers: 2
})
log.record({ id: 'q1', selectedId: 'wrong', isCorrect: false })
log.record({ id: 'q2', selectedId: 'right', isCorrect: true })
log.record({ id: 'q1', selectedId: 'right', isCorrect: true })
const loaded = log.load()
assert.deepEqual(loaded.mistakes, [])
assert.equal(loaded.answers.length, 2)

// 3. Unified training catalog integrity
assert.deepEqual(Object.keys(FIVE_QUESTION_DIMENSIONS), ['hand', 'context', 'range', 'price', 'risk'])
assert.ok(WORKSPACE_TRAINING_PATHS.includes('scenario-library'))
assert.ok(WORKSPACE_TRAINING_PATHS.includes('preflop'))
assert.equal(new Set(UNIFIED_TRAINING_CATALOG.map((t) => t.id)).size, UNIFIED_TRAINING_CATALOG.length)
for (const tool of UNIFIED_TRAINING_CATALOG) {
  assert.ok(tool.evidenceLevel && EVIDENCE_LEVELS_BY_ID[tool.evidenceLevel], `bad evidenceLevel on ${tool.id}`)
  assert.ok(FIVE_QUESTION_DIMENSIONS[tool.primaryDimension], `bad primaryDimension on ${tool.id}`)
  assert.ok(tool.en.title && tool.zh.title && tool.en.cta && tool.zh.cta, `missing copy on ${tool.id}`)
}

// 4. Unified overview aggregation across existing storage keys
store.clear()
const emptyOverview = getUnifiedTrainingOverview()
assert.equal(emptyOverview.totalMistakes, 0)
assert.equal(emptyOverview.recommendedToolId, 'scenario-library')

store.set(RANGE_UPDATING_STORAGE_KEY, JSON.stringify({
  version: RANGE_UPDATING_VERSION,
  mistakes: [RANGE_UPDATING_QUESTIONS[0].id, RANGE_UPDATING_QUESTIONS[1].id],
  answers: []
}))
store.set(SCENARIO_TRAINING_STORAGE_KEY, JSON.stringify({
  schemaVersion: 1,
  observations: [
    {
      recordType: 'user_observation',
      replayId: 'r1',
      scenarioId: 's1',
      scenarioVersion: 'v1',
      nodeId: 'n1',
      sourceVersion: 'v1',
      userAction: 'fold',
      evaluationResult: 'off_range',
      answeredAt: '2026-10-01T00:00:00.000Z'
    }
  ]
}))
const populated = getUnifiedTrainingOverview()
assert.equal(populated.totalMistakes, 3)
assert.equal(populated.toolMistakes['range-updating'], 2)
assert.equal(populated.toolMistakes['scenario-library'], 1)
assert.equal(populated.recommendedToolId, 'range-updating')
assert.equal(populated.recommendedDimension, 'range')
assert.equal(populated.dimensionCounts.range, 3)

// Resolving a previously missed Scenario Library node must clear it from due counts,
// and unresolved :price-bridge observations must attribute to the price dimension.
store.set(SCENARIO_TRAINING_STORAGE_KEY, JSON.stringify({
  schemaVersion: 1,
  observations: [
    {
      recordType: 'user_observation',
      replayId: 'r-resolved-old',
      scenarioId: 's1',
      scenarioVersion: 'v1',
      nodeId: 's1:preflop-decision',
      sourceVersion: 'v1',
      userAction: 'fold',
      evaluationResult: 'off_range',
      answeredAt: '2026-10-01T00:00:00.000Z'
    },
    {
      recordType: 'user_observation',
      replayId: 'r-resolved-new',
      scenarioId: 's1',
      scenarioVersion: 'v1',
      nodeId: 's1:preflop-decision',
      sourceVersion: 'v1',
      userAction: 'raise',
      evaluationResult: 'primary_alignment',
      answeredAt: '2026-10-02T00:00:00.000Z'
    },
    {
      recordType: 'user_observation',
      replayId: 'r-price-miss',
      scenarioId: 's2',
      scenarioVersion: 'v1',
      nodeId: 's2:price-bridge',
      sourceVersion: 'v1',
      userAction: 'Call',
      evaluationResult: 'math_review',
      answeredAt: '2026-10-03T00:00:00.000Z'
    }
  ]
}))
const afterResolution = getUnifiedTrainingOverview()
assert.equal(afterResolution.toolMistakes['scenario-library'], 1, 'resolved preflop miss must clear from due counts')
assert.equal(afterResolution.dimensionCounts.price, 1, 'unresolved price bridge must count under price dimension')
assert.equal(afterResolution.dimensionCounts.range, 2, 'only range-updating mistakes should remain under range')

console.log('Unified training hub checks passed: random, drillStorage, catalog, and cross-tool overview are consistent.')
