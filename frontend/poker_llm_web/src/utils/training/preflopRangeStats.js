export const PREFLOP_TOTAL_COMBOS = 1326

export const getPreflopHandComboCount = (hand) => {
  if (typeof hand !== 'string') return 0
  if (hand.length === 2) return 6
  if (hand.endsWith('s')) return 4
  if (hand.endsWith('o')) return 12
  return 0
}

export const getWeightedRangeActionStats = (hands, getWeights) => {
  const totals = [0, 0, 0]
  let totalCombos = 0

  for (const hand of hands) {
    const combos = getPreflopHandComboCount(hand)
    if (!combos) continue

    const weights = getWeights(hand)
    if (!Array.isArray(weights) || weights.length < 3) continue

    totalCombos += combos
    for (let index = 0; index < 3; index += 1) {
      const weight = Number(weights[index])
      if (Number.isFinite(weight)) totals[index] += weight * combos
    }
  }

  return totalCombos === 0 ? [0, 0, 0] : totals.map((total) => total / totalCombos)
}
