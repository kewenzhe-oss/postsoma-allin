import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildCoachExplanation } from '../src/utils/training/explorerCoach.js'
import { analyzeBoard } from '../src/utils/training/explorerMath.js'
import { evaluateHoldemHand } from '../src/utils/pokerEvaluator.js'
import {
  HU_BB_DEFEND_ILLUSTRATIVE_META,
  generateBbDefWeights,
  getBbDefAdvice
} from '../src/training/ranges/hu-bb-defend-illustrative-v1.js'
import { HU_169_HAND_MATRIX_ORDER } from '../src/training/ranges/hu-btn-rfi-100bb-v1.js'
import { L5_heuristic_or_ai_explanation } from '../src/training/scenarios/evidence-levels.js'
import { UNIFIED_FIVE_QUESTION_TRACKS } from '../src/training/scenarios/scenario-adapters.js'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(scriptDir, '..')
const repoRoot = path.resolve(webRoot, '../..')

// 1. Regression test for P0 trips-flop ReferenceError in buildCoachExplanation
const tripsBoard = ['JS', 'JH', 'JD']
const tripsAnalysis = analyzeBoard(tripsBoard)
for (const lang of ['zh', 'en']) {
  const kickerResult = buildCoachExplanation(['KS', '8D'], tripsBoard, tripsAnalysis, lang)
  assert.ok(kickerResult && kickerResult.summaryTitle, `trips explanation missing for ${lang}`)
  assert.ok(kickerResult.howToThink.some((line) => line.includes('K-8')), `expected K-8 kicker ordering in ${lang}`)
  const sortedReverse = buildCoachExplanation(['8D', 'KS'], tripsBoard, tripsAnalysis, lang)
  assert.ok(sortedReverse.howToThink.some((line) => line.includes('K-8')), `expected sorted K-8 kicker ordering in ${lang}`)
  const pairResult = buildCoachExplanation(['AS', 'AD'], tripsBoard, tripsAnalysis, lang)
  assert.ok(pairResult.warnings.length === 0, `pocket pair on trips board makes full house (${lang})`)
}

// 2. BB defend extracted L5 illustrative heuristic integrity & position accuracy
assert.equal(HU_BB_DEFEND_ILLUSTRATIVE_META.evidenceLevel, L5_heuristic_or_ai_explanation)
assert.equal(HU_BB_DEFEND_ILLUSTRATIVE_META.scorable, false)
for (const hand of HU_169_HAND_MATRIX_ORDER) {
  const weights = generateBbDefWeights(hand)
  assert.equal(weights.length, 3, `${hand} must return 3 weights`)
  assert.equal(weights.reduce((sum, w) => sum + w, 0), 100, `${hand} BB defend weights must sum to 100`)
  const enAdvice = getBbDefAdvice(hand, weights, 'en')
  const zhAdvice = getBbDefAdvice(hand, weights, 'zh')
  assert.ok(!/in-position/i.test(enAdvice), `${hand} BB defend EN advice must not claim BB is in-position`)
  assert.ok(!zhAdvice.includes('利用位置优势防守大盲'), `${hand} BB defend ZH advice must not claim BB has position advantage`)
}

// 3. Cross-stack golden fixture parity for JS evaluator
const golden = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tests/fixtures/hand-eval-golden.json'), 'utf8'))
for (const fixture of golden) {
  const result = evaluateHoldemHand(fixture.hole, fixture.board)
  assert.ok(result, `evaluateHoldemHand returned null for ${fixture.name}`)
  assert.equal(
    result.handName,
    fixture.expected_js_name,
    `handName mismatch for ${fixture.name}: got ${result.handName}, expected ${fixture.expected_js_name}`
  )
}

// 4. Unified five-question tracks sanity check
assert.ok(UNIFIED_FIVE_QUESTION_TRACKS.length >= 8)
for (const track of UNIFIED_FIVE_QUESTION_TRACKS) {
  assert.ok(track.toolId && track.dimension && track.evidenceLevel && track.itemCount > 0)
  assert.ok(track.en.title && track.zh.title)
}

// 5. Element Plus Option A lazy-loading & ElMessageBox CSS guardrail
const mainSource = fs.readFileSync(path.join(webRoot, 'src/main.js'), 'utf8')
const appSource = fs.readFileSync(path.join(webRoot, 'src/App.vue'), 'utf8')
const shellSource = fs.readFileSync(path.join(webRoot, 'src/components/common/ElementThemeShell.vue'), 'utf8')
assert.ok(!mainSource.includes('element-plus'), 'main.js must not eagerly import element-plus')
assert.ok(!appSource.includes('element-plus'), 'App.vue must not eagerly import element-plus')
assert.ok(shellSource.includes('message-box/style/css'), 'ElementThemeShell.vue must import message-box/style/css')
assert.ok(shellSource.includes('overlay/style/css'), 'ElementThemeShell.vue must import overlay/style/css')

console.log('Static safety checks passed: trips-flop coach, BB defend L5 accuracy, 13 golden hands, unified tracks, and Element Plus lazy-load/CSS guardrails.')
