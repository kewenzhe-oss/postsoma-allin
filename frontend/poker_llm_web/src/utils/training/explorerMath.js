import { normalizeCard } from '../cardFormat.js'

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

const getCardRankValue = (card) => getExplorerRankValue(card?.rank)

export const analyzeBoard = (cards) => {
  const parsed = cards.map(c => normalizeCard(c)).filter(c => c.valid)
  if (parsed.length < 3) {
    return {
      isPaired: false,
      isMonotone: false,
      isTwoTone: false,
      isRainbow: false,
      hasHighCard: false,
      isConnected: false,
      isTrips: false,
      texture: 'dry',
      possibleDraws: { flushPossible: false, straightPossible: false }
    }
  }

  // 1. Paired check
  const rankCounts = {}
  parsed.forEach(c => { rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1 })
  const maxRankCount = Math.max(...Object.values(rankCounts))
  const isPaired = maxRankCount >= 2
  const isTrips = maxRankCount === 3

  // 2. Suit checks
  const suitCounts = {}
  parsed.forEach(c => { suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1 })
  const maxSuitCount = Math.max(...Object.values(suitCounts))
  const uniqueSuitsCount = Object.keys(suitCounts).length
  
  const isMonotone = maxSuitCount === parsed.length
  const isTwoTone = (uniqueSuitsCount === 2 && parsed.length >= 2) || (maxSuitCount === 2 && parsed.length === 3)
  const isRainbow = uniqueSuitsCount === parsed.length

  // 3. High card check (10 or higher)
  const hasHighCard = parsed.some(c => getCardRankValue(c) >= 10)

  // 4. Connectedness and straight draw check
  const sortedVals = parsed.map(getCardRankValue).sort((a, b) => a - b)
  
  let straightPossible = false
  let isConnected = false
  
  for (let i = 0; i < sortedVals.length; i++) {
    for (let j = i + 1; j < sortedVals.length; j++) {
      const diff = Math.abs(sortedVals[i] - sortedVals[j])
      if (diff >= 1 && diff <= 4) {
        straightPossible = true
      }
      if (diff >= 1 && diff <= 2) {
        isConnected = true
      }
    }
  }
  
  // Check low straight wheel potential
  if (sortedVals.includes(14)) {
    const sortedValsWithAce1 = [1, ...sortedVals.filter(v => v !== 14)].sort((a, b) => a - b)
    for (let i = 0; i < sortedValsWithAce1.length; i++) {
      for (let j = i + 1; j < sortedValsWithAce1.length; j++) {
        const diff = Math.abs(sortedValsWithAce1[i] - sortedValsWithAce1[j])
        if (diff >= 1 && diff <= 4) {
          straightPossible = true
        }
        if (diff >= 1 && diff <= 2) {
          isConnected = true
        }
      }
    }
  }

  // 5. Texture classification
  let texture = 'dry'
  if (isTrips) {
    texture = 'trips'
  } else if (isMonotone || (isTwoTone && isConnected && hasHighCard)) {
    texture = 'wet'
  } else if (isTwoTone || isConnected || isPaired) {
    texture = 'semiWet'
  } else {
    texture = 'dry'
  }

  return {
    isPaired,
    isMonotone,
    isTwoTone,
    isRainbow,
    hasHighCard,
    isConnected,
    isTrips,
    texture,
    possibleDraws: {
      flushPossible: maxSuitCount >= 2,
      straightPossible
    }
  }
}

export const analyzeDraws = (hCardsRaw, bCardsRaw) => {
  const hCards = hCardsRaw.map(c => normalizeCard(c)).filter(c => c.valid)
  const bCards = bCardsRaw.map(c => normalizeCard(c)).filter(c => c.valid)

  if (hCards.length < 2 || bCards.length < 3) {
    return []
  }

  const allCards = [...hCards, ...bCards]

  // Analyze board characteristics for clean outs estimation
  const bSuitCounts = {}
  bCards.forEach(c => { bSuitCounts[c.suit] = (bSuitCounts[c.suit] || 0) + 1 })
  const boardHasFlushDraw = Object.values(bSuitCounts).some(count => count >= 2)

  const bRankVals = bCards.map(getCardRankValue).sort((a, b) => a - b)
  let boardHasConnected = false
  for (let i = 0; i < bRankVals.length; i++) {
    for (let j = i + 1; j < bRankVals.length; j++) {
      const diff = Math.abs(bRankVals[i] - bRankVals[j])
      if (diff >= 1 && diff <= 2) {
        boardHasConnected = true
      }
    }
  }
  if (bRankVals.includes(14)) {
    const bValsWithAce1 = [1, ...bRankVals.filter(v => v !== 14)].sort((a, b) => a - b)
    for (let i = 0; i < bValsWithAce1.length; i++) {
      for (let j = i + 1; j < bValsWithAce1.length; j++) {
        const diff = Math.abs(bValsWithAce1[i] - bValsWithAce1[j])
        if (diff >= 1 && diff <= 2) {
          boardHasConnected = true
        }
      }
    }
  }

  const draws = []

  // 1. Flush Draws
  const suitCounts = {}
  allCards.forEach(c => { suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1 })
  
  let flushSuit = null
  let maxSuitCount = 0
  Object.entries(suitCounts).forEach(([suit, count]) => {
    if (count > maxSuitCount) {
      maxSuitCount = count
      flushSuit = suit
    }
  })

  if (maxSuitCount === 4) {
    const boardHasAceOfSuit = bCards.some(c => c.suit === flushSuit && c.rank === 'A')
    const boardHasKingOfSuit = bCards.some(c => c.suit === flushSuit && c.rank === 'K')
    
    const heroHasAceOfSuit = hCards.some(c => c.suit === flushSuit && c.rank === 'A')
    const heroHasKingOfSuit = hCards.some(c => c.suit === flushSuit && c.rank === 'K')

    let isNutFlush = false
    if (heroHasAceOfSuit && !boardHasAceOfSuit) {
      isNutFlush = true
    } else if (heroHasKingOfSuit && boardHasAceOfSuit && !boardHasKingOfSuit) {
      isNutFlush = true
    }

    if (isNutFlush) {
      draws.push({
        type: 'nutFlushDraw',
        labelKey: 'drawNutFlush',
        outs: 9,
        cleanOutsWarning: false
      })
    } else {
      draws.push({
        type: 'flushDraw',
        labelKey: 'drawFlush',
        outs: 9,
        cleanOutsWarning: true
      })
    }
  }

  // 2. Straight Draws
  const straightOuts = getStraightDrawOuts(allCards)
  const totalStraightOuts = straightOuts.reduce((sum, o) => sum + o.outs, 0)
  
  if (totalStraightOuts >= 8) {
    const isOpenEnded = isOpenEndedStraightDraw(straightOuts)
    draws.push({
      type: isOpenEnded ? 'oesd' : 'straightDraw',
      labelKey: isOpenEnded ? 'drawOesd' : 'drawStraightDraw',
      outs: totalStraightOuts,
      cleanOutsWarning: false
    })
  } else if (totalStraightOuts === 4) {
    draws.push({
      type: 'gutshot',
      labelKey: 'drawGutshot',
      outs: 4,
      cleanOutsWarning: false
    })
  }

  // 3. Two Overcards
  const maxBoardVal = Math.max(...bCards.map(getCardRankValue))
  const h1Val = getCardRankValue(hCards[0])
  const h2Val = getCardRankValue(hCards[1])

  if (h1Val > maxBoardVal && h2Val > maxBoardVal && h1Val !== h2Val) {
    const o1Count = bCards.filter(c => getCardRankValue(c) === h1Val).length
    const o2Count = bCards.filter(c => getCardRankValue(c) === h2Val).length
    const overcardOuts = (3 - o1Count) + (3 - o2Count)
    
    draws.push({
      type: 'overcards',
      labelKey: 'drawOvercards',
      outs: overcardOuts,
      cleanOutsWarning: true
    })
  }

  // 4. Pocket Pair to Set
  if (h1Val === h2Val) {
    const isSetMining = !bCards.some(c => getCardRankValue(c) === h1Val)
    if (isSetMining) {
      draws.push({
        type: 'setMining',
        labelKey: 'drawPair',
        outs: 2,
        cleanOutsWarning: false
      })
    }
  }

  draws.sort((a, b) => b.outs - a.outs)

  const isFlop = bCards.length === 3
  const isTurn = bCards.length === 4

  return draws.map(draw => {
    const outs = draw.outs
    let nextCardProbability = 0
    let toRiverProbability = 0
    let ruleOf2Next = outs * 2
    let ruleOf4Total = outs * 4

    if (isFlop) {
      nextCardProbability = (outs / 47) * 100
      toRiverProbability = (1 - ((47 - outs) / 47) * ((46 - outs) / 46)) * 100
    } else if (isTurn) {
      nextCardProbability = (outs / 46) * 100
      toRiverProbability = (outs / 46) * 100
      ruleOf4Total = outs * 2
    }

    // Clean Outs calculation
    let cleanOuts = outs
    if ((draw.type === 'oesd' || draw.type === 'straightDraw') && boardHasFlushDraw) {
      cleanOuts = Math.max(0, outs - 2)
    } else if (draw.type === 'gutshot' && boardHasFlushDraw) {
      cleanOuts = Math.max(0, outs - 1)
    } else if (draw.type === 'setMining' && boardHasConnected) {
      cleanOuts = Math.max(0, outs - 1)
    }

    return {
      ...draw,
      nextCardProbability: parseFloat(nextCardProbability.toFixed(1)),
      toRiverProbability: parseFloat(toRiverProbability.toFixed(1)),
      ruleOf2Next,
      ruleOf4Total,
      cleanOuts
    }
  })
}
