export const EXPLORER_RANK_VALUES = Object.freeze({
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14
})

const RANK_LABELS_BY_VALUE = Object.freeze({
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A'
})

export const getExplorerRankValue = (rank) => {
  if (typeof rank === 'number') {
    if (rank === 1) return 14
    return Number.isInteger(rank) && rank >= 2 && rank <= 14 ? rank : null
  }
  const normalized = String(rank ?? '').trim().toUpperCase()
  if (normalized === 'T') return 10
  return EXPLORER_RANK_VALUES[normalized] ?? null
}

const normalizeRankNumber = (rank) => {
  if (typeof rank === 'number') return rank === 1 ? 14 : rank
  return getExplorerRankValue(rank)
}

export const hasStraight = (ranks) => {
  const rankSet = new Set()
  for (const rank of ranks || []) {
    const value = normalizeRankNumber(rank)
    if (Number.isInteger(value) && value >= 2 && value <= 14) rankSet.add(value)
  }

  for (let low = 2; low <= 10; low += 1) {
    if (
      rankSet.has(low)
      && rankSet.has(low + 1)
      && rankSet.has(low + 2)
      && rankSet.has(low + 3)
      && rankSet.has(low + 4)
    ) {
      return true
    }
  }

  return [14, 2, 3, 4, 5].every((value) => rankSet.has(value))
}

export const getStraightDrawOuts = (cards) => {
  const rankValues = (cards || [])
    .map((card) => normalizeRankNumber(typeof card === 'object' ? card?.rank : card))
    .filter((value) => Number.isInteger(value) && value >= 2 && value <= 14)
  const seenRanks = new Set(rankValues)

  if (hasStraight(seenRanks)) return []

  const draws = []
  for (let value = 2; value <= 14; value += 1) {
    const currentCount = rankValues.filter((rankValue) => rankValue === value).length
    if (currentCount >= 4) continue

    const candidateRanks = new Set(seenRanks)
    candidateRanks.add(value)
    if (!hasStraight(candidateRanks)) continue

    draws.push({
      rank: value,
      rankLabel: RANK_LABELS_BY_VALUE[value],
      outs: 4 - currentCount
    })
  }

  return draws
}

const normalizeStage = (stage) => String(stage ?? '').trim().toLowerCase()

export const isTurnOrRiverStage = (stage) => ['turn', 'river'].includes(normalizeStage(stage))

export const isFlopReviewStage = (stage) => (
  ['turn', 'river', 'showdown'].includes(normalizeStage(stage))
)

export const isOpenEndedStraightDraw = (straightOuts) => {
  const completionRanks = [
    ...new Set(
      (straightOuts || [])
        .map((draw) => Number(draw?.rank))
        .filter((rank) => Number.isInteger(rank) && rank >= 2 && rank <= 14)
    )
  ]
  if (completionRanks.length !== 2) return false

  const effectiveRanks = (rank) => (rank === 14 ? [1, 14] : [rank])
  return effectiveRanks(completionRanks[0]).some((firstRank) => (
    effectiveRanks(completionRanks[1]).some((secondRank) => (
      Math.abs(firstRank - secondRank) === 5
    ))
  ))
}
