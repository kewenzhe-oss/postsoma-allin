import {
  L1_math_fact,
  L2_enumerated_probability,
  L3_versioned_training_baseline
} from '../../training/scenarios/evidence-levels.js'
import { loadScenarioTrainingRecord } from './scenarioTrainingStorage.js'
import { loadPreflopTrainingState } from './preflopTrainingStorage.js'
import { loadPotOddsTrainingState } from './potOddsTrainingStorage.js'
import { loadRangeUpdatingState } from './rangeUpdatingTraining.js'
import { loadLabState } from './decisionLabTraining.js'

export const FIVE_QUESTION_DIMENSIONS = Object.freeze({
  hand: Object.freeze({ id: 'hand', en: 'Hand', zh: '手牌' }),
  context: Object.freeze({ id: 'context', en: 'Context', zh: '局面' }),
  range: Object.freeze({ id: 'range', en: 'Range', zh: '范围' }),
  price: Object.freeze({ id: 'price', en: 'Price', zh: '价格' }),
  risk: Object.freeze({ id: 'risk', en: 'Risk', zh: '风险' })
})

/**
 * Canonical catalog uniting the Scenario Library foundation with every
 * standalone learning tool rendered on the home screen.
 */
export const UNIFIED_TRAINING_CATALOG = Object.freeze([
  Object.freeze({
    id: 'scenario-library',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['range', 'price']),
    primaryDimension: 'range',
    evidenceLevel: L3_versioned_training_baseline,
    icon: 'layers',
    en: Object.freeze({
      question: 'Range & Price · Short scenarios',
      title: 'Scenario Practice',
      detail: 'Commit to a decision in HU 100 BB spots first, then check the basis and track observations.',
      cta: 'Start scenario practice',
      workspaceDetail: 'Short HU spots where you commit first and compare against explicit math or baseline references.'
    }),
    zh: Object.freeze({
      question: '综合 · 范围与价格短情境',
      title: '短情境综合练习',
      detail: '在单挑 100 BB 真实场景中先做判断，再对照明确依据并记录观察。',
      cta: '开始综合练习',
      workspaceDetail: '先做判断再对照依据的短情境练习，本地保存观察记录。'
    })
  }),
  Object.freeze({
    id: 'reference',
    mode: 'modal',
    role: 'reference',
    dimensions: Object.freeze(['range']),
    primaryDimension: 'range',
    evidenceLevel: L3_versioned_training_baseline,
    icon: 'grid',
    en: Object.freeze({
      question: 'Range · What could we each have?',
      title: 'Range reference',
      detail: 'Inspect the fixed HU reference, its frequencies, version, and limits.',
      cta: 'View range reference'
    }),
    zh: Object.freeze({
      question: '范围（Range）：我们各自可能有什么？',
      title: '范围参考',
      detail: '查看固定 HU 范围参考的频率、版本与适用边界。',
      cta: '查看范围参考'
    })
  }),
  Object.freeze({
    id: 'preflop',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['range', 'context']),
    primaryDimension: 'range',
    evidenceLevel: L3_versioned_training_baseline,
    icon: 'compass',
    en: Object.freeze({
      question: 'Range + Context · Compare preflop tendencies',
      title: 'Preflop reference drill',
      detail: 'Practice Raise / Limp / Fold tendencies against the versioned HU Button 100 BB snapshot with follow-up checks.',
      cta: 'Practice preflop',
      workspaceDetail: 'A local exercise using the fixed baseline-v1 reference for its one stated scenario.'
    }),
    zh: Object.freeze({
      question: '范围与局面：对照翻前行动倾向',
      title: 'HU 范围参考练习',
      detail: '在标明场景下练习 Raise / Limp / Fold 倾向，并附关键理由与条件变化追问。',
      cta: '开始翻前练习',
      workspaceDetail: '仅在标明场景下使用固定 baseline-v1 参考的本地练习。'
    })
  }),
  Object.freeze({
    id: 'pot-odds',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['price']),
    primaryDimension: 'price',
    evidenceLevel: L1_math_fact,
    icon: 'calc',
    en: Object.freeze({
      question: 'Price · What does this price require?',
      title: 'Price Builder',
      detail: 'Build the final pot and required-equity threshold before comparing a stated exercise assumption.',
      cta: 'Open Price Builder',
      workspaceDetail: 'Fixed math inputs; Hero equity is revealed later as a stated exercise assumption.'
    }),
    zh: Object.freeze({
      question: '价格（Price）：这个价格要求什么？',
      title: '价格计算',
      detail: '先建立最终底池和最低所需权益，再比较题目给定的权益假设。',
      cta: '打开价格计算',
      workspaceDetail: '使用固定数学输入；Hero 权益会在后续作为题设假设揭示。'
    })
  }),
  Object.freeze({
    id: 'explorer',
    mode: 'modal',
    role: 'sandbox',
    dimensions: Object.freeze(['hand', 'risk']),
    primaryDimension: 'hand',
    evidenceLevel: L2_enumerated_probability,
    icon: 'pen',
    en: Object.freeze({
      question: 'Hand + Risk · What information is missing?',
      title: 'Hand Explorer',
      detail: 'Study a hand, board, draw-hit probability, price, and uncertainty without a strategy verdict.',
      cta: 'Open Explorer'
    }),
    zh: Object.freeze({
      question: '手牌与风险：还缺哪些信息？',
      title: '牌局观察',
      detail: '观察具体手牌、牌面、听牌命中概率、价格与不确定性，不输出策略裁决。',
      cta: '打开自由实验台'
    })
  }),
  Object.freeze({
    id: 'range-updating',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['range']),
    primaryDimension: 'range',
    evidenceLevel: L1_math_fact,
    icon: 'branch',
    en: Object.freeze({
      question: 'Range · What does this action leave?',
      title: 'Range updating practice',
      detail: 'Compute relative weights from combos and likelihoods, then review mistakes locally.',
      cta: 'Practice range updating',
      workspaceDetail: 'Update ranges from supplied combos and likelihoods; no prediction of real opponents or GTO strategy.'
    }),
    zh: Object.freeze({
      question: '范围：一次行动后哪些牌更可能留下？',
      title: '范围更新练习',
      detail: '依据组合数与给定频率计算权重，并记录本地错题。',
      cta: '练习范围更新',
      workspaceDetail: '给定组合与行动频率，练习更新范围；不提供实际对手或 GTO 策略预测。'
    })
  }),
  Object.freeze({
    id: 'combos',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['hand', 'range']),
    primaryDimension: 'hand',
    evidenceLevel: L2_enumerated_probability,
    icon: 'cards',
    en: Object.freeze({
      question: 'Hand + Range · How do blockers change combos?',
      title: 'Combos and blockers',
      detail: 'Count legal combos, then compare value and bluff shares.',
      cta: 'Start practice',
      workspaceDetail: 'Card removal and frozen range shares; a blocker alone does not determine an action.'
    }),
    zh: Object.freeze({
      question: '手牌与范围：已知牌怎样改变剩余组合？',
      title: '组合与阻断牌',
      detail: '计算合法组合，再比较价值牌与诈唬占比。',
      cta: '开始练习',
      workspaceDetail: '已知牌移除与冻结范围占比；不以 blocker 单独裁定行动。'
    })
  }),
  Object.freeze({
    id: 'bluff',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['price']),
    primaryDimension: 'price',
    evidenceLevel: L1_math_fact,
    icon: 'trend',
    en: Object.freeze({
      question: 'Price · How often must this bet induce a fold?',
      title: 'Betting price',
      detail: 'Build the break-even bluff threshold and compare betting EV under frozen assumptions.',
      cta: 'Start practice',
      workspaceDetail: 'A zero-showdown-equity river model with no rake or future betting.'
    }),
    zh: Object.freeze({
      question: '价格：这次下注需要多少弃牌率？',
      title: '主动下注价格',
      detail: '建立诈唬保本门槛，在冻结条件下比较下注 EV。',
      cta: '开始练习',
      workspaceDetail: '零摊牌权益、无抽水和后续下注的河牌数学模型。'
    })
  }),
  Object.freeze({
    id: 'board',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['hand', 'context']),
    primaryDimension: 'hand',
    evidenceLevel: L2_enumerated_probability,
    icon: 'board',
    en: Object.freeze({
      question: 'Hand + Context · What does one turn card change?',
      title: 'Board changes',
      detail: 'Compare made hands, paired boards and overcards; distinguish hand category from equity.',
      cta: 'Practice board changes',
      workspaceDetail: 'Keep hole cards and flop fixed and replace only the turn; score the verifiable made-hand category.'
    }),
    zh: Object.freeze({
      question: '手牌与局面：一张转牌改变了什么？',
      title: '牌面变化练习',
      detail: '比较成牌、牌面配对与高张变化，区分当前牌型与实际权益。',
      cta: '练习牌面变化',
      workspaceDetail: '固定手牌与翻牌，仅替换转牌；评分针对可验证的当前牌型。'
    })
  }),
  Object.freeze({
    id: 'position',
    mode: 'workspace',
    role: 'practice',
    dimensions: Object.freeze(['context', 'risk']),
    primaryDimension: 'risk',
    evidenceLevel: L1_math_fact,
    icon: 'tree',
    en: Object.freeze({
      question: 'Context + Risk · How much equity does this path realize?',
      title: 'Position and equity realization',
      detail: 'Calculate SPR and compare check, showdown and fold branches in a transparent decision tree.',
      cta: 'Practice position and SPR',
      workspaceDetail: 'Stack ratios and path EV under frozen assumptions, not optimal strategy verdicts.'
    }),
    zh: Object.freeze({
      question: '局面与风险：权益能沿这条路径兑现多少？',
      title: '位置与权益实现',
      detail: '计算 SPR，用透明决策树比较过牌、摊牌与弃牌分支。',
      cta: '练习位置与 SPR',
      workspaceDetail: '冻结条件下的筹码比例与路径 EV；不构成最优策略裁决。'
    })
  }),
  Object.freeze({
    id: 'betting-purpose',
    mode: 'workspace',
    role: 'guided',
    dimensions: Object.freeze(['range', 'risk']),
    primaryDimension: 'risk',
    evidenceLevel: L3_versioned_training_baseline,
    icon: 'flow',
    en: Object.freeze({
      question: 'Range + Risk · What makes my bet profitable?',
      title: 'Betting purpose and relative strength',
      detail: 'Compare value sources and checking with the same top pair against three ranges.',
      cta: 'Explore the guided case',
      workspaceDetail: 'Understand actions through ranges and responses, then review assumptions.'
    }),
    zh: Object.freeze({
      question: '范围与风险：我的下注靠什么获利？',
      title: '下注目的与相对牌力',
      detail: '同一手顶对，比较三个范围中的价值来源与过牌收益。',
      cta: '跟着案例思考',
      workspaceDetail: '从对手范围与反应理解行动，再回到五问检查假设。'
    })
  })
])

export const WORKSPACE_TRAINING_PATHS = Object.freeze(
  UNIFIED_TRAINING_CATALOG.filter((tool) => tool.mode === 'workspace').map((tool) => tool.id)
)

const REVIEW_EVAL_RESULTS = new Set(['off_range', 'math_review'])

const countUniqueMistakes = (record) => {
  if (!record) return 0
  if (Array.isArray(record.mistakeQuestionIds)) return record.mistakeQuestionIds.length
  if (Array.isArray(record.mistakeHands)) return record.mistakeHands.length
  if (Array.isArray(record.mistakes)) return record.mistakes.length
  return 0
}

const getLatestScenarioObservationsByNode = (observations) => {
  // scenarioTrainingStorage keeps observations sorted newest-first; keep the
  // latest answeredAt record per (scenarioId, nodeId) so resolved mistakes clear.
  const latestByNode = new Map()
  for (const obs of observations) {
    if (!obs?.scenarioId || !obs?.nodeId) continue
    const key = `${obs.scenarioId}::${obs.nodeId}`
    const existing = latestByNode.get(key)
    if (!existing) {
      latestByNode.set(key, obs)
      continue
    }
    const obsTime = Date.parse(obs.answeredAt || '')
    const existingTime = Date.parse(existing.answeredAt || '')
    if (Number.isFinite(obsTime) && (!Number.isFinite(existingTime) || obsTime > existingTime)) {
      latestByNode.set(key, obs)
    }
  }
  return latestByNode
}

/**
 * Aggregate unresolved mistake counts and recent activity across the existing
 * per-tool localStorage keys plus the Scenario Library observation log.
 * Read-only: never mutates or migrates legacy storage records.
 */
export const getUnifiedTrainingOverview = () => {
  const scenarioRecord = loadScenarioTrainingRecord()
  const latestScenarioByNode = getLatestScenarioObservationsByNode(scenarioRecord.observations)
  let scenarioRangeReviewCount = 0
  let scenarioPriceReviewCount = 0
  for (const obs of latestScenarioByNode.values()) {
    if (!REVIEW_EVAL_RESULTS.has(obs.evaluationResult)) continue
    if (String(obs.nodeId).endsWith(':price-bridge') || obs.evaluationResult === 'math_review') {
      scenarioPriceReviewCount += 1
    } else {
      scenarioRangeReviewCount += 1
    }
  }
  const scenarioReviewCount = scenarioRangeReviewCount + scenarioPriceReviewCount

  const toolMistakes = {
    'scenario-library': scenarioReviewCount,
    preflop: countUniqueMistakes(loadPreflopTrainingState()),
    'pot-odds': countUniqueMistakes(loadPotOddsTrainingState()),
    'range-updating': countUniqueMistakes(loadRangeUpdatingState()),
    combos: countUniqueMistakes(loadLabState('combos')),
    bluff: countUniqueMistakes(loadLabState('bluff')),
    board: countUniqueMistakes(loadLabState('board')),
    position: countUniqueMistakes(loadLabState('position'))
  }

  const dimensionCounts = Object.fromEntries(
    Object.keys(FIVE_QUESTION_DIMENSIONS).map((id) => [id, 0])
  )

  dimensionCounts.range += scenarioRangeReviewCount
  dimensionCounts.price += scenarioPriceReviewCount

  for (const tool of UNIFIED_TRAINING_CATALOG) {
    if (tool.id === 'scenario-library') continue
    const count = toolMistakes[tool.id] || 0
    if (count > 0) {
      dimensionCounts[tool.primaryDimension] += count
    }
  }

  const totalMistakes = Object.values(toolMistakes).reduce((sum, count) => sum + count, 0)

  const rankedTool = Object.entries(toolMistakes)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1])[0]

  const recommendedToolId = rankedTool ? rankedTool[0] : 'scenario-library'
  const recommendedTool = UNIFIED_TRAINING_CATALOG.find((tool) => tool.id === recommendedToolId)

  return {
    totalMistakes,
    scenarioObservationCount: scenarioRecord.observations.length,
    toolMistakes,
    dimensionCounts,
    recommendedToolId,
    recommendedDimension: recommendedTool?.primaryDimension || 'range',
    recommendedMistakeCount: rankedTool ? rankedTool[1] : 0
  }
}
