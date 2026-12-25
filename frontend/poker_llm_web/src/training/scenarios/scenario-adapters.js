import {
  HU_BTN_RFI_100BB_V1,
  HU_BTN_RFI_RANGE_ID,
  HU_BTN_RFI_RANGE_VERSION
} from '../ranges/hu-btn-rfi-100bb-v1.js'
import {
  POT_ODDS_DRILL_VERSION,
  POT_ODDS_QUESTIONS_V1
} from '../drills/pot-odds-v1.js'
import {
  POT_ODDS_CATALOG_VERSION,
  POT_ODDS_QUESTION_CATALOG
} from '../drills/pot-odds-catalog-v2.js'
import {
  RANGE_UPDATING_VERSION,
  RANGE_UPDATING_QUESTIONS
} from '../drills/range-updating-v1.js'
import { DECISION_LABS } from '../drills/decision-labs-v1.js'
import {
  L1_math_fact,
  L2_enumerated_probability,
  L3_versioned_training_baseline
} from './evidence-levels.js'

export const SCENARIO_01_PACK_ID = 'scenario-01-hu-btn-first-in-100bb-v1'
export const SCENARIO_LIBRARY_VERSION = 'scenario-library-v1'
export const SCENARIO_01_VERSION = 'scenario-01-v1'
export const SCENARIO_NODE_VERSION = 'scenario-node-v1'

export const PREFLOP_SCENARIO_ACTIONS = Object.freeze(['raise', 'limp', 'fold'])
export const PRICE_BRIDGE_ACTIONS = Object.freeze(['Fold', 'Call'])

const frequencyForAction = (entry, actionId) => ({
  raise: entry.raiseFrequency,
  limp: entry.limpFrequency,
  fold: entry.foldFrequency
})[actionId]

export const classifyPreflopFrequencyProfile = (
  entry,
  nearTopFrequencyGapPct = 5
) => {
  const ranked = PREFLOP_SCENARIO_ACTIONS
    .map((actionId) => ({ actionId, frequency: frequencyForAction(entry, actionId) }))
    .sort((left, right) => right.frequency - left.frequency || left.actionId.localeCompare(right.actionId))
  const positiveActions = ranked.filter(({ frequency }) => frequency > 0)
  const topFrequency = ranked[0].frequency
  const secondFrequency = ranked[1].frequency
  const topActions = ranked
    .filter(({ frequency }) => Math.abs(frequency - topFrequency) <= Number.EPSILON)
    .map(({ actionId }) => actionId)

  if (
    topActions.length > 1 ||
    (positiveActions.length > 1 && topFrequency - secondFrequency <= nearTopFrequencyGapPct)
  ) {
    return 'boundary'
  }

  if (positiveActions.length > 1 || topFrequency < 100) return 'mixed_frequency'
  return 'core'
}

export const evaluatePreflopFrequencyAction = ({ node, actionId }) => {
  if (!node || node.truth?.kind !== 'strategy_frequency') {
    throw new Error('A strategy_frequency node is required')
  }
  if (!PREFLOP_SCENARIO_ACTIONS.includes(actionId)) {
    throw new Error(`Unsupported preflop scenario action: ${actionId}`)
  }

  const entry = node.truth.rangeEntry
  const selectedFrequency = frequencyForAction(entry, actionId)
  const frequencies = PREFLOP_SCENARIO_ACTIONS.map((candidateAction) => ({
    actionId: candidateAction,
    frequency: frequencyForAction(entry, candidateAction)
  }))
  const highestFrequency = Math.max(...frequencies.map(({ frequency }) => frequency))
  const highestActions = frequencies
    .filter(({ frequency }) => Math.abs(frequency - highestFrequency) <= Number.EPSILON)
    .map(({ actionId: candidateAction }) => candidateAction)

  let evaluationResult = 'off_range'
  if (selectedFrequency > 0 && highestActions.length > 1 && highestActions.includes(actionId)) {
    evaluationResult = 'boundary_tie'
  } else if (selectedFrequency > 0 && highestActions.includes(actionId)) {
    evaluationResult = 'primary_alignment'
  } else if (selectedFrequency > 0) {
    evaluationResult = 'acceptable_mix'
  }

  return Object.freeze({
    evaluationResult,
    actionId,
    selectedFrequency,
    highestFrequency,
    primaryActions: entry.primaryActions,
    isErrorCandidate: evaluationResult === 'off_range',
    isBoundaryCandidate: evaluationResult === 'acceptable_mix' || evaluationResult === 'boundary_tie'
  })
}

const createReplayKey = ({ scenarioId, nodeId }) => (
  `${SCENARIO_01_PACK_ID}@${SCENARIO_LIBRARY_VERSION}` +
  `/${scenarioId}@${SCENARIO_01_VERSION}` +
  `/${nodeId}@${SCENARIO_NODE_VERSION}`
)

const createPreflopNode = ({ entry, scenarioId, priceNodeId }) => {
  const nodeId = `${scenarioId}:preflop-decision`
  const createTransition = (actionId) => Object.freeze({
    actionId,
    type: 'optional_goto',
    targetNodeId: priceNodeId,
    semantic: actionId === 'fold'
      ? 'counterfactual_optional_bridge'
      : 'independent_concept_bridge',
    revealFeedbackBeforeTransition: true,
    requiresUserInitiation: true,
    continuationClaim: false
  })

  return Object.freeze({
    id: nodeId,
    version: SCENARIO_NODE_VERSION,
    replayKey: createReplayKey({ scenarioId, nodeId }),
    nodeType: 'hero_decision',
    street: 'preflop',
    trainingGoal: 'preflop_range_tendency',
    visibleInformation: Object.freeze({
      canonicalHand: entry.hand,
      heroPosition: 'sb_button',
      effectiveStackBB: 100,
      priorAction: 'unopened',
      openSizeBB: 2.5
    }),
    actions: Object.freeze(PREFLOP_SCENARIO_ACTIONS.map((actionId) => Object.freeze({
      id: actionId,
      frequency: frequencyForAction(entry, actionId)
    }))),
    truth: Object.freeze({
      kind: 'strategy_frequency',
      evidenceLevel: L3_versioned_training_baseline,
      sourceId: HU_BTN_RFI_RANGE_ID,
      sourceVersion: HU_BTN_RFI_RANGE_VERSION,
      rangeEntry: entry,
      primaryAction: entry.primaryAction,
      primaryActions: entry.primaryActions,
      explanationKey: entry.explanationKey
    }),
    difficultyOrBoundaryTag: classifyPreflopFrequencyProfile(entry),
    applicability: Object.freeze({
      format: 'heads_up_cash',
      heroPosition: 'sb_button',
      effectiveStackBB: 100,
      priorAction: 'unopened',
      openSizeBB: 2.5
    }),
    limitations: Object.freeze([
      'Scores alignment with baseline-v1, not universal poker correctness',
      'Does not represent a postflop continuation'
    ]),
    transitions: Object.freeze(PREFLOP_SCENARIO_ACTIONS.map(createTransition))
  })
}

const createPriceBridgeNode = ({ question, scenarioId }) => {
  const nodeId = `${scenarioId}:price-bridge`
  return Object.freeze({
    id: nodeId,
    version: SCENARIO_NODE_VERSION,
    replayKey: createReplayKey({ scenarioId, nodeId }),
    nodeType: 'hero_decision',
    street: 'independent_math_spot',
    trainingGoal: 'fold_call_price_math',
    semantic: 'independent_concept_bridge',
    visibleInformation: Object.freeze({
      questionId: question.id
    }),
    actions: Object.freeze(PRICE_BRIDGE_ACTIONS.map((actionId) => Object.freeze({ id: actionId }))),
    truth: Object.freeze({
      kind: 'fold_call_math',
      evidenceLevel: L1_math_fact,
      sourceId: POT_ODDS_DRILL_VERSION,
      sourceVersion: POT_ODDS_DRILL_VERSION,
      questionId: question.id,
      question
    }),
    applicability: Object.freeze({
      semantic: 'independent_concept_bridge',
      dependsOnCanonicalHand: false,
      dependsOnOpponentAction: false,
      dependsOnRunout: false
    }),
    limitations: Object.freeze([
      'Independent concept bridge, not a continuation of the preflop decision',
      'Does not infer strategy from Hero hand, opponent range, opponent action, or a runout'
    ]),
    transitions: Object.freeze(PRICE_BRIDGE_ACTIONS.map((actionId) => Object.freeze({
      actionId,
      type: 'complete',
      targetNodeId: null,
      semantic: 'independent_concept_bridge',
      continuationClaim: false
    })))
  })
}

export const adaptScenario01FromCanonicalSources = () => Object.freeze(
  HU_BTN_RFI_100BB_V1.map((entry, index) => {
    const scenarioId = `scenario-01:${entry.hand}`
    const priceQuestion = POT_ODDS_QUESTIONS_V1[index % POT_ODDS_QUESTIONS_V1.length]
    const priceNodeId = `${scenarioId}:price-bridge`
    const preflopNode = createPreflopNode({ entry, scenarioId, priceNodeId })
    const priceNode = createPriceBridgeNode({ question: priceQuestion, scenarioId })

    return Object.freeze({
      id: scenarioId,
      version: SCENARIO_01_VERSION,
      replayId: `${SCENARIO_01_PACK_ID}@${SCENARIO_LIBRARY_VERSION}/${scenarioId}@${SCENARIO_01_VERSION}`,
      sourceVersion: HU_BTN_RFI_RANGE_VERSION,
      canonicalHand: entry.hand,
      conceptTags: Object.freeze(['preflop_range', 'price']),
      heroPosition: 'sb_button',
      nodes: Object.freeze([preflopNode, priceNode])
    })
  })
)

export const SCENARIO_01_SCENARIOS = adaptScenario01FromCanonicalSources()

export const SCENARIO_01_SCENARIOS_BY_ID = Object.freeze(
  Object.fromEntries(SCENARIO_01_SCENARIOS.map((scenario) => [scenario.id, scenario]))
)

/**
 * Registry of all admitted training tracks feeding the Five-Question unified hub.
 * Each track keeps its own evidence level and storage boundary explicit.
 */
export const UNIFIED_FIVE_QUESTION_TRACKS = Object.freeze([
  Object.freeze({
    id: 'preflop-rfi',
    toolId: 'preflop',
    dimension: 'range',
    evidenceLevel: L3_versioned_training_baseline,
    sourceVersion: HU_BTN_RFI_RANGE_VERSION,
    itemCount: HU_BTN_RFI_100BB_V1.length,
    en: Object.freeze({
      title: 'Preflop Range Drill',
      summary: '169 HU Button 100 BB starting hands with frequency feedback.'
    }),
    zh: Object.freeze({
      title: '翻前范围练习',
      summary: '169 类单挑 Button 100 BB 起手牌与行动频率对照。'
    })
  }),
  Object.freeze({
    id: 'price-builder',
    toolId: 'pot-odds',
    dimension: 'price',
    evidenceLevel: L1_math_fact,
    sourceVersion: POT_ODDS_CATALOG_VERSION,
    itemCount: POT_ODDS_QUESTION_CATALOG.length,
    en: Object.freeze({
      title: 'Price Builder (32 spots)',
      summary: 'Pot odds, required equity, overbets, and break-even checks.'
    }),
    zh: Object.freeze({
      title: '价格计算（32 题）',
      summary: '底池赔率、最低所需权益、超池下注与保本阈值练习。'
    })
  }),
  Object.freeze({
    id: 'range-updating',
    toolId: 'range-updating',
    dimension: 'range',
    evidenceLevel: L1_math_fact,
    sourceVersion: RANGE_UPDATING_VERSION,
    itemCount: RANGE_UPDATING_QUESTIONS.length,
    en: Object.freeze({
      title: 'Range Updating',
      summary: 'Posterior range weights from supplied combos and likelihoods.'
    }),
    zh: Object.freeze({
      title: '范围更新练习',
      summary: '依据组合数与行动频率计算更新后的范围权重。'
    })
  }),
  ...Object.entries(DECISION_LABS).map(([kind, lab]) => Object.freeze({
    id: `lab-${kind}`,
    toolId: kind,
    dimension: kind === 'bluff' ? 'price' : (kind === 'position' ? 'risk' : 'hand'),
    evidenceLevel: kind === 'bluff' || kind === 'position' ? L1_math_fact : L2_enumerated_probability,
    sourceVersion: lab.version,
    itemCount: lab.lessons.flatMap((lesson) => lesson.steps).length,
    en: Object.freeze({
      title: lab.title.en,
      summary: lab.intro.en
    }),
    zh: Object.freeze({
      title: lab.title.zh,
      summary: lab.intro.zh
    })
  })),
  Object.freeze({
    id: 'betting-purpose',
    toolId: 'betting-purpose',
    dimension: 'risk',
    evidenceLevel: L3_versioned_training_baseline,
    sourceVersion: 'betting-purpose-v1',
    itemCount: 12,
    en: Object.freeze({
      title: 'Betting Purpose Cases',
      summary: '3 fixed cases (12 follow-ups) comparing value vs checking.'
    }),
    zh: Object.freeze({
      title: '下注目的与相对牌力',
      summary: '3 个固定案例（共 12 个追问），比较价值来源与过牌收益。'
    })
  })
])
