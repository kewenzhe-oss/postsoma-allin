import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

import {
  HU_BTN_RFI_100BB_V1,
  HU_BTN_RFI_ASSUMPTIONS,
  HU_169_HAND_MATRIX_ORDER
} from '../src/training/ranges/hu-btn-rfi-100bb-v1.js'
import { PREFLOP_EXPLANATIONS } from '../src/training/explanations/preflop-explanations.js'
import {
  PREFLOP_TOTAL_COMBOS,
  getPreflopHandComboCount,
  getWeightedRangeActionStats
} from '../src/utils/training/preflopRangeStats.js'
import {
  getExplorerRankValue,
  getStraightDrawOuts,
  hasStraight,
  isFlopReviewStage,
  isOpenEndedStraightDraw,
  isTurnOrRiverStage
} from '../src/utils/training/explorerMath.js'
import { normalizeCard } from '../src/utils/cardFormat.js'

const ACTIONS = ['raise', 'limp', 'fold']
const EPSILON = 1e-9

assert.equal(HU_BTN_RFI_100BB_V1.length, 169, 'Snapshot must contain exactly 169 entries')
assert.equal(
  new Set(HU_BTN_RFI_100BB_V1.map(({ hand }) => hand)).size,
  169,
  'Snapshot hand keys must be unique'
)
assert.equal(HU_169_HAND_MATRIX_ORDER.length, 169, 'Matrix order must contain exactly 169 entries')
assert.equal(new Set(HU_169_HAND_MATRIX_ORDER).size, 169, 'Matrix order hand keys must be unique')

const comboCounts = HU_BTN_RFI_100BB_V1.map(({ hand }) => getPreflopHandComboCount(hand))
assert.equal(comboCounts.reduce((sum, count) => sum + count, 0), PREFLOP_TOTAL_COMBOS)
assert.equal(comboCounts.filter((count) => count === 6).length, 13, 'Pairs must contain 6 combos each')
assert.equal(comboCounts.filter((count) => count === 4).length, 78, 'Suited hands must contain 4 combos each')
assert.equal(comboCounts.filter((count) => count === 12).length, 78, 'Offsuit hands must contain 12 combos each')

HU_BTN_RFI_100BB_V1.forEach((entry, index) => {
  const frequencyValues = [entry.raiseFrequency, entry.limpFrequency, entry.foldFrequency]
  const frequencyTotal = frequencyValues.reduce((sum, value) => sum + value, 0)
  assert.ok(
    Math.abs(frequencyTotal - 100) <= EPSILON,
    `${entry.hand} frequencies must total 100, received ${frequencyTotal}`
  )

  assert.equal(entry.hand, HU_169_HAND_MATRIX_ORDER[index], `Matrix hand mismatch at index ${index}`)
  assert.equal(entry.matrixPosition.index, index, `${entry.hand} matrix index mismatch`)
  assert.equal(entry.matrixPosition.row, Math.floor(index / 13) + 1, `${entry.hand} matrix row mismatch`)
  assert.equal(entry.matrixPosition.column, (index % 13) + 1, `${entry.hand} matrix column mismatch`)

  const highestFrequency = Math.max(...frequencyValues)
  const expectedPrimaryActions = ACTIONS.filter((_, actionIndex) => (
    Math.abs(frequencyValues[actionIndex] - highestFrequency) <= EPSILON
  ))
  assert.ok(
    expectedPrimaryActions.includes(entry.primaryAction),
    `${entry.hand} primaryAction must be one of the highest-frequency actions`
  )
  assert.deepEqual(
    [...entry.primaryActions].sort(),
    [...expectedPrimaryActions].sort(),
    `${entry.hand} primaryActions must include every joint-highest action`
  )
  assert.ok(
    Object.hasOwn(PREFLOP_EXPLANATIONS, entry.explanationKey),
    `${entry.hand} explanationKey ${entry.explanationKey} is missing`
  )
})

assert.deepEqual(
  {
    format: HU_BTN_RFI_ASSUMPTIONS.format,
    position: HU_BTN_RFI_ASSUMPTIONS.position,
    effectiveStackBb: HU_BTN_RFI_ASSUMPTIONS.effectiveStackBb,
    potState: HU_BTN_RFI_ASSUMPTIONS.potState,
    openSizeBb: HU_BTN_RFI_ASSUMPTIONS.openSizeBb,
    solverOutput: HU_BTN_RFI_ASSUMPTIONS.solverOutput
  },
  {
    format: 'heads_up',
    position: 'sb_button',
    effectiveStackBb: 100,
    potState: 'unopened',
    openSizeBb: 2.5,
    solverOutput: false
  },
  'Snapshot assumptions must remain scoped to the baseline-v1 Button RFI scenario'
)

const modalSource = fs.readFileSync(
  new URL('../src/components/tools/RangeViewerModal.vue', import.meta.url),
  'utf8'
)

const extractDeclaration = (name, nextName) => {
  const startToken = `const ${name} =`
  const endToken = `const ${nextName} =`
  const start = modalSource.indexOf(startToken)
  const end = modalSource.indexOf(endToken, start + startToken.length)
  assert.notEqual(start, -1, `Could not find ${name} in RangeViewerModal.vue`)
  assert.notEqual(end, -1, `Could not find the end of ${name} in RangeViewerModal.vue`)
  return modalSource.slice(start, end)
}

const legacyComparisonSource = [
  extractDeclaration('getComboTypeClass', 'getComboFullTypeName'),
  extractDeclaration('ranks', 'getComboMetadata'),
  extractDeclaration('getComboMetadata', 'generateSbOpenWeights'),
  extractDeclaration('generateSbOpenWeights', 'generateBbDefWeights'),
  'globalThis.__generateSbOpenWeights = generateSbOpenWeights'
].join('\n\n')

const legacyContext = {}
vm.runInNewContext(legacyComparisonSource, legacyContext, {
  filename: 'RangeViewerModal.vue#legacy-sb-open-comparison',
  timeout: 1000
})

const parityMismatches = HU_BTN_RFI_100BB_V1.flatMap((entry) => {
  const legacyWeights = legacyContext.__generateSbOpenWeights(entry.hand)
  const snapshotWeights = [entry.raiseFrequency, entry.limpFrequency, entry.foldFrequency]
  return legacyWeights.every((value, index) => Math.abs(value - snapshotWeights[index]) <= EPSILON)
    ? []
    : [{ hand: entry.hand, legacyWeights, snapshotWeights }]
})

assert.deepEqual(
  parityMismatches,
  [],
  `Snapshot drifted from the retained legacy SB-open comparison: ${JSON.stringify(parityMismatches)}`
)

const snapshotWeights = (hand) => {
  const entry = HU_BTN_RFI_100BB_V1.find((item) => item.hand === hand)
  return [entry.raiseFrequency, entry.limpFrequency, entry.foldFrequency]
}
const weightedStats = getWeightedRangeActionStats(HU_169_HAND_MATRIX_ORDER, snapshotWeights)
const equalWeightStats = [0, 1, 2].map((actionIndex) => (
  HU_BTN_RFI_100BB_V1.reduce((sum, entry) => (
    sum + snapshotWeights(entry.hand)[actionIndex]
  ), 0) / HU_BTN_RFI_100BB_V1.length
))
assert.ok(Math.abs(weightedStats.reduce((sum, value) => sum + value, 0) - 100) <= EPSILON)
assert.ok(
  weightedStats.some((value, index) => Math.abs(value - equalWeightStats[index]) > 0.01),
  '1326-combo weighting must differ from the old equal-weight 169-cell average'
)
assert.ok(modalSource.includes('getWeightedRangeActionStats(combos, getComboWeights)'))
assert.ok(modalSource.includes("t('legendWeighting')"), 'Range legend must state the 1326-combo weighting')

assert.equal(getExplorerRankValue('A'), 14)
assert.equal(getExplorerRankValue('10'), 10)
assert.equal(getExplorerRankValue('T'), 10)
assert.equal(getExplorerRankValue(14), 14)
assert.equal(getExplorerRankValue(1), 14)
assert.equal(hasStraight(['A', '2', '3', '4', '5']), true, 'Ace-low wheel must count as a straight')
assert.equal(hasStraight(['10', 'J', 'Q', 'K', 'A']), true, 'Broadway must count as a straight')
assert.equal(hasStraight(['A', 'K', 'Q', 'J']), false)
assert.deepEqual(
  getStraightDrawOuts([{ rank: 'A' }, { rank: '2' }, { rank: '3' }, { rank: '4' }, { rank: '9' }]),
  [{ rank: 5, rankLabel: '5', outs: 4 }],
  'Explorer must detect a wheel gutshot when Ace is used low'
)
assert.deepEqual(
  getStraightDrawOuts([{ rank: 'A' }, { rank: 'K' }, { rank: 'Q' }, { rank: '10' }, { rank: '2' }]),
  [{ rank: 11, rankLabel: 'J', outs: 4 }],
  'Explorer must detect a Broadway gutshot when Ace is used high'
)
assert.deepEqual(
  getStraightDrawOuts([{ rank: '2' }, { rank: '3' }, { rank: '4' }, { rank: '5' }])
    .map(({ rank, outs }) => ({ rank, outs }))
    .sort((a, b) => a.rank - b.rank),
  [{ rank: 6, outs: 4 }, { rank: 14, outs: 4 }]
)
const doubleGutshotOuts = getStraightDrawOuts([{ rank: '2' }, { rank: '4' }, { rank: '5' }, { rank: '6' }, { rank: '8' }])
assert.equal(doubleGutshotOuts.reduce((sum, draw) => sum + draw.outs, 0), 8)
assert.equal(isOpenEndedStraightDraw(doubleGutshotOuts), false, 'Eight outs alone must not imply an open-ended draw')
assert.equal(isTurnOrRiverStage('turn'), true)
assert.equal(isTurnOrRiverStage('river'), true)
assert.equal(isTurnOrRiverStage('flop'), false)
assert.equal(isFlopReviewStage('showdown'), true)

const explorerDrawSource = [
  extractDeclaration('getCardRankValue', 'analyzeBoard'),
  extractDeclaration('analyzeDraws', 'activeDraws'),
  'globalThis.__analyzeDraws = analyzeDraws'
].join('\n\n')
const explorerDrawContext = {
  normalizeCard,
  getExplorerRankValue,
  getStraightDrawOuts,
  isOpenEndedStraightDraw
}
vm.runInNewContext(explorerDrawSource, explorerDrawContext, {
  filename: 'RangeViewerModal.vue#explorer-draw-analyzer',
  timeout: 1000
})
const wheelDraws = explorerDrawContext.__analyzeDraws(['AS', '2S'], ['3H', '4D', '9C'])
assert.ok(
  wheelDraws.some((draw) => draw.type === 'gutshot' && draw.outs === 4),
  'Explorer draw analyzer must surface the A234 wheel gutshot'
)
const doubleGutshotDraws = explorerDrawContext.__analyzeDraws(['2S', '4H'], ['5D', '6C', '8S'])
assert.ok(
  doubleGutshotDraws.some((draw) => draw.type === 'straightDraw' && draw.outs === 8),
  'Eight-out double gutshots must use the neutral straight-draw label'
)
assert.ok(!doubleGutshotDraws.some((draw) => draw.type === 'oesd'))
assert.ok(modalSource.includes('getStraightDrawOuts(allCards)'))
assert.ok(modalSource.includes('isFlopReviewStage(liveSnapshot.value.stage)'))
assert.ok(modalSource.includes('const boardCardCount = coachState.value.boardCards.filter(Boolean).length'))
assert.ok(modalSource.includes('liveFlopReviewBoundary'))
assert.ok(modalSource.includes('role="dialog"'))
assert.ok(modalSource.includes('@keydown="handlePickerKeydown"'))
assert.ok(modalSource.includes(':disabled="isCardUnavailable(rank + suit.code)"'))
assert.ok(modalSource.includes('pickerTriggerElement'))

console.log(
  'Preflop range self-check passed: 1326-combo weighting, baseline parity, Explorer straight-draw handling, flop-review separation including showdown, and picker accessibility hooks are consistent.'
)
