import { L5_heuristic_or_ai_explanation } from '../scenarios/evidence-levels.js'

/**
 * Illustrative heads-up BB defend heuristic vs a 2.5 BB SB/Button open at 100 BB.
 * Explicitly non-solver, non-scorable (L5_heuristic_or_ai_explanation).
 */
export const HU_BB_DEFEND_ILLUSTRATIVE_META = Object.freeze({
  id: 'hu-bb-defend-illustrative-v1',
  version: 'illustrative-v1',
  evidenceLevel: L5_heuristic_or_ai_explanation,
  scorable: false,
  format: 'heads_up',
  position: 'bb',
  effectiveStackBb: 100,
  facingAction: 'sb_open_2_5bb'
})

const RANKS = { A: 14, K: 13, Q: 12, J: 11, T: 10, 9: 9, 8: 8, 7: 7, 6: 6, 5: 5, 4: 4, 3: 3, 2: 2 }

export function getComboMetadata(combo) {
  const r1 = combo[0]
  const r2 = combo[1]
  const type = combo.length === 2 ? 'pair' : (combo.endsWith('s') ? 'suited' : 'offsuit')
  return { r1, r2, type, val1: RANKS[r1], val2: RANKS[r2] }
}

export function generateBbDefWeights(combo) {
  const meta = getComboMetadata(combo)
  if (meta.type === 'pair') {
    if (meta.val1 >= 11) return [100, 0, 0]
    if (meta.val1 === 10) return [40, 60, 0]
    return [0, 100, 0]
  }
  if (meta.type === 'suited') {
    if (meta.val1 === 14 && meta.val2 >= 10) return [100, 0, 0]
    if (meta.val1 === 14 && (meta.val2 === 5 || meta.val2 === 4)) return [80, 20, 0]
    if (meta.val1 === 13 && meta.val2 >= 11) return [40, 60, 0]
    if (meta.val1 === 12 && meta.val2 === 11) return [30, 70, 0]
    if (meta.val1 === 11 && meta.val2 === 10) return [40, 60, 0]
    if (meta.val1 === 10 && meta.val2 === 9) return [40, 60, 0]
    if (meta.val1 === 9 && meta.val2 === 8) return [30, 70, 0]
    if (meta.val1 === 8 && meta.val2 === 7) return [30, 70, 0]
    if (meta.val1 === 14) return [0, 100, 0]
    if (meta.val1 === 13 && meta.val2 >= 2) return [0, 100, 0]
    if (meta.val1 === 12 && meta.val2 >= 2) return [0, 100, 0]
    if (meta.val1 === 11 && meta.val2 >= 4) return [0, 100, 0]
    if (meta.val1 === 10 && meta.val2 >= 6) return [0, 100, 0]
    if (meta.val1 === 9 && meta.val2 >= 6) return [0, 100, 0]
    if (meta.val1 === 8 && meta.val2 >= 6) return [0, 100, 0]
    if (meta.val1 === 7 && meta.val2 >= 5) return [0, 100, 0]
    if (meta.val1 === 6 && meta.val2 >= 5) return [0, 100, 0]
    if (meta.val1 === 5 && meta.val2 >= 4) return [0, 100, 0]
    return [0, 0, 100]
  }
  if (meta.type === 'offsuit') {
    if (meta.val1 === 14 && meta.val2 === 13) return [100, 0, 0]
    if (meta.val1 === 14 && meta.val2 === 12) return [80, 20, 0]
    if (meta.val1 === 14 && meta.val2 === 11) return [40, 60, 0]
    if (meta.val1 === 14 && meta.val2 >= 7) return [0, 100, 0]
    if (meta.val1 === 13 && meta.val2 >= 9) return [0, 100, 0]
    if (meta.val1 === 12 && meta.val2 >= 9) return [0, 100, 0]
    if (meta.val1 === 11 && meta.val2 >= 9) return [0, 100, 0]
    if (meta.val1 === 10 && meta.val2 >= 8) return [0, 100, 0]
    if (meta.val1 === 9 && meta.val2 === 8) return [0, 100, 0]
    if (meta.val1 === 8 && meta.val2 === 7) return [0, 80, 20]
    return [0, 0, 100]
  }
  return [0, 0, 100]
}

export function getBbDefAdvice(combo, weights, lang = 'en') {
  const meta = getComboMetadata(combo)
  if (weights[0] >= 80) {
    if (meta.val1 >= 11 && meta.type === 'pair') {
      return lang === 'en'
        ? 'JJ+ represents a dominant preflop premium. 3-bet high frequency for value and stack protection.'
        : 'JJ+ 代表翻前绝对统治力。高频 3-bet 以获取价值和保护筹码。'
    }
    if (meta.val1 === 14 && meta.val2 === 5) {
      return lang === 'en'
        ? 'A5s is a classic 3-bet bluff candidate; it blocks AA/AK and retains wheel-straight and flush equity.'
        : 'A5s 是常见的 3-bet 诈唬牌；阻断了 AA/AK 且具备顺子/同花潜力。'
    }
    return lang === 'en'
      ? `3-bet ${combo} to put pressure on SB's wide opening range.`
      : `3-bet ${combo} 对 SB 宽广的开池范围施加压力。`
  }
  if (weights[0] > 0 && weights[1] > 0) {
    return lang === 'en'
      ? `${combo} sits near the threshold. Mix between 3-bet bluffs and defensive calls.`
      : `${combo} 处于边缘地带。在 3-bet 诈唬和防守跟注之间混合使用。`
  }
  if (weights[1] === 100) {
    if (meta.type === 'pair') {
      return lang === 'en'
        ? `Pocket pair ${combo} has strong set-mining value. Call and look to flop a set or bluff-catch selectively.`
        : `口袋对 ${combo} 具有不错的中暗三价值。跟注并在翻牌圈寻找暗三或适度抓诈唬。`
    }
    if (meta.type === 'suited') {
      return lang === 'en'
        ? `Suited ${combo} realizes flush and straight equity well enough to defend with a call against a wide SB open.`
        : `同花 ${combo} 具备较好的同花与顺子权益，对抗 SB 宽开池时适合跟注防守。`
    }
    return lang === 'en'
      ? `Flat call with ${combo} from the big blind: you close the preflop action with a good price, though you will play out of position postflop.`
      : `用 ${combo} 在大盲位平跟防守：翻前关门且底池赔率有利，但翻后将处于不利位置。`
  }
  return lang === 'en'
    ? `${combo} is too weak to defend out of position against a raise. Safe fold.`
    : `${combo} 太弱，无法在不利位置防守对抗加注。安全弃牌。`
}
