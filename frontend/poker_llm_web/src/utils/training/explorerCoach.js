import { normalizeCard } from '../cardFormat.js'
import { getExplorerRankValue } from './explorerMath.js'

/**
 * Generate educational board-texture and kicker commentary for the Explorer Board tab.
 */
export function buildCoachExplanation(heroCards, boardCards, boardAnalysis, language) {
  const isZh = language === 'zh'

  const parsedBoard = boardCards.map((c) => normalizeCard(c)).filter((c) => c?.valid)
  const parsedHero = heroCards.map((c) => normalizeCard(c)).filter((c) => c?.valid)

  const rankCounts = {}
  parsedBoard.forEach((c) => { rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1 })
  const maxRankCount = Math.max(...Object.values(rankCounts), 0)
  const isTrips = maxRankCount === 3

  if (isTrips) {
    const tripsEntry = Object.entries(rankCounts).find(([, count]) => count === 3)
    const tripsRank = tripsEntry?.[0] || parsedBoard[0]?.rank || 'J'
    let r1 = 'K'
    let r2 = '8'
    let hasPocketPair = false

    if (parsedHero.length >= 2) {
      const sortedHero = [...parsedHero].sort(
        (a, b) => getExplorerRankValue(b.rank) - getExplorerRankValue(a.rank)
      )
      r1 = sortedHero[0].rank
      r2 = sortedHero[1].rank
      hasPocketPair = r1 === r2
    } else if (parsedHero.length === 1) {
      r1 = parsedHero[0].rank
      r2 = '?'
    }

    if (isZh) {
      return {
        summaryTitle: '公共三条 · 踢脚竞争',
        oneLineSummary: `公共牌已经有三张 ${tripsRank}，双方都共享三条；你的手牌主要变成踢脚比较。`,
        whatWeSee: [
          `公共牌已经形成三张 ${tripsRank}。`,
          '没有直接同花听牌，也几乎没有顺子压力。'
        ],
        whyItMatters: [
          '如果你没有口袋对子，最终牌力通常取决于谁的踢脚更高。',
          '这是偏静态牌面，很多转牌不会大幅改变局势。'
        ],
        howToThink: hasPocketPair ? [
          `你拿 ${r1}-${r2} 时，形成了葫芦 (${tripsRank}-${tripsRank}-${tripsRank}-${r1}-${r2})。`,
          '观察对手范围中可能存在的更高口袋对子、四条，以及较弱踢脚组合。',
          '下注尺度与前面行动会怎样改变这些组合的相对可能性？'
        ] : [
          `你拿 ${r1}-${r2} 时，常见摊牌形态是 ${tripsRank}-${tripsRank}-${tripsRank}-${r1}-${r2}。`,
          `哪些更高踢脚、${r1 === 'A' ? '' : 'A 高、'}${r1 === 'Q' || r1 === 'A' ? '' : 'Q 高、'}口袋对子仍可能出现在对手范围中？`,
          '下注尺度与前面行动会怎样改变这些组合的相对可能性？'
        ],
        warnings: hasPocketPair ? [] : ['注意：你没有口袋对子，你的三条极其依赖踢脚强度。'],
        tags: ['公共三条', '静态牌面', '踢脚竞争']
      }
    }

    return {
      summaryTitle: 'Trip Board · Kicker Battle',
      oneLineSummary: `Everyone shares three ${tripsRank}s; your private cards mostly act as kickers.`,
      whatWeSee: [
        `The board already contains three ${tripsRank}s.`,
        'There are no direct flush or straight draws.'
      ],
      whyItMatters: [
        'If you do not hold a pocket pair, your final hand often depends on kicker strength.',
        'This is a static board: many turn cards will not dramatically change the situation.'
      ],
      howToThink: hasPocketPair ? [
        `With ${r1}-${r2}, you hold a full house (${tripsRank}-${tripsRank}-${tripsRank}-${r1}-${r2}).`,
        "Inspect which higher pocket pairs, quads, and weaker kicker combinations remain in Villain's range.",
        'How do the bet size and prior action change the relative likelihood of those combinations?'
      ] : [
        `With ${r1}-${r2}, your common showdown shape is ${tripsRank}-${tripsRank}-${tripsRank}-${r1}-${r2}.`,
        `Which ${r1 === 'A' ? '' : 'A-high, '}${r1 === 'Q' || r1 === 'A' ? '' : 'Q-high, '}higher-kicker and pocket-pair combinations remain in Villain's range?`,
        'How do the bet size and prior action change the relative likelihood of those combinations?'
      ],
      warnings: hasPocketPair ? [] : ['Warning: You do not hold a pocket pair; your trips hand relies entirely on kicker strength.'],
      tags: ['Trip Board', 'Static Board', 'Kicker Battle']
    }
  }

  const texture = boardAnalysis.texture
  const tags = []
  if (isZh) {
    if (boardAnalysis.hasHighCard) tags.push('高牌面')
    if (boardAnalysis.isPaired) tags.push('成对牌面')
    if (boardAnalysis.isTwoTone) tags.push('两同花牌面')
    if (boardAnalysis.isRainbow) tags.push('彩虹牌面')
    if (boardAnalysis.isMonotone) tags.push('单色同花牌面')
    if (boardAnalysis.isConnected) tags.push('连牌牌面')
    if (texture === 'wet') tags.push('湿润牌面')
    else if (texture === 'semiWet') tags.push('半湿润牌面')
    else tags.push('干燥牌面')
  } else {
    if (boardAnalysis.hasHighCard) tags.push('High-card board')
    if (boardAnalysis.isPaired) tags.push('Paired board')
    if (boardAnalysis.isTwoTone) tags.push('Two-tone board')
    if (boardAnalysis.isRainbow) tags.push('Rainbow board')
    if (boardAnalysis.isMonotone) tags.push('Monotone board')
    if (boardAnalysis.isConnected) tags.push('Connected board')
    if (texture === 'wet') tags.push('Wet Board')
    else if (texture === 'semiWet') tags.push('Semi-Wet Board')
    else tags.push('Dry Board')
  }

  if (texture === 'wet') {
    return isZh ? {
      summaryTitle: '湿润牌面 · 听牌丰富',
      oneLineSummary: '公共牌高度关联，同花与顺子听牌非常活跃。',
      whatWeSee: ['公共牌有同花色或点数相连的卡牌。', '这种结构可以支持多种听牌与成牌组合。'],
      whyItMatters: ['牌力价值更动态，部分转牌与河牌可能显著改变相对强度。', '双方范围实际包含哪些组合，仍取决于位置与前面行动。'],
      howToThink: [
        '当前成牌有多少摊牌价值，哪些后续牌会削弱它？',
        '哪些补牌可能不干净，听牌命中概率与真实 equity 有何差异？',
        '位置、范围与前面行动还缺少哪些信息？'
      ],
      warnings: ['牌面结构本身不能确定下注尺度或行动。'],
      tags
    } : {
      summaryTitle: 'Wet Board · Draw Heavy',
      oneLineSummary: 'The board is rich with coordination; straight and flush draws are highly active.',
      whatWeSee: ['Multiple cards of the same suit or connected ranks are present.', 'This structure can support several draw and made-hand combinations.'],
      whyItMatters: ['Hand values are more dynamic because some turn and river cards can shift relative strength.', 'Which combinations actually exist still depends on position and prior action.'],
      howToThink: [
        'How much showdown value does the current made hand have, and which cards weaken it?',
        'Which outs may be dirty, and how does draw-hit probability differ from true equity?',
        'What position, range, and prior-action information is still missing?'
      ],
      warnings: ['Board texture alone cannot determine a bet size or action.'],
      tags
    }
  }

  if (texture === 'semiWet') {
    return isZh ? {
      summaryTitle: '半湿润牌面 · 后门潜力',
      oneLineSummary: '存在部分活跃听牌，后门听牌可能性开放。',
      whatWeSee: ['花色或点数部分相连，且通常包含至少一张高牌或对子。', '双方均存在后门同花或顺子的机会。'],
      whyItMatters: ['牌面结构可能随着转牌的发出而发生显著改变。', '是否形成范围优势，仍取决于双方如何到达当前局面。'],
      howToThink: [
        '哪些转牌会把后门潜力变成直接听牌？',
        '双方范围中哪些组合能自然到达当前牌面？',
        '在讨论下注尺度前，还缺少哪些位置与行动信息？'
      ],
      warnings: ['不要低估后续街可能成牌的后门潜力。'],
      tags
    } : {
      summaryTitle: 'Semi-Wet Board · Backdoor Potential',
      oneLineSummary: 'Some draws are active, and backdoor possibilities are open.',
      whatWeSee: ['A mixture of disconnected suits or ranks, with at least one high card or pair.', 'Backdoor flush or straight opportunities exist for both sides.'],
      whyItMatters: ['The board texture can shift significantly depending on the turn card.', 'Any range advantage still depends on how both players arrived at this spot.'],
      howToThink: [
        'Which turn cards convert backdoor potential into direct draws?',
        'Which combinations can naturally arrive here in each range?',
        'What position and action information is missing before discussing a bet size?'
      ],
      warnings: ['Do not underestimate backdoor possibilities on future streets.'],
      tags
    }
  }

  return isZh ? {
    summaryTitle: '干燥牌面 · 静态稳定',
    oneLineSummary: '无直接同花或顺子听牌可能；手牌相对价值较稳定。',
    whatWeSee: ['公共牌点数散乱且花色各异（彩虹牌面）。', '无成对牌面，也没有同花色的两张牌。'],
    whyItMatters: ['这是偏静态牌面：转牌和河牌很难改变谁领先的局面。', '直接听牌较少，但这并不自动确定哪一方拥有范围优势。'],
    howToThink: [
      '双方范围中谁保留了更多强成牌与高牌组合？',
      '哪些转牌仍可能改变相对牌力？',
      '在讨论下注尺度前，位置与前面行动提供了什么信息？'
    ],
    warnings: ['干燥牌面标签本身不能给出下注或弃牌结论。'],
    tags
  } : {
    summaryTitle: 'Dry Board · Highly Static',
    oneLineSummary: 'No direct flush or straight draws are possible; hand values are stable.',
    whatWeSee: ['Cards are disconnected in both rank and suit (Rainbow).', 'No pair on board, and no two cards of the same suit.'],
    whyItMatters: ['This is a static board: turn and river cards are unlikely to change who is ahead.', 'Fewer direct draws do not automatically identify which player has range advantage.'],
    howToThink: [
      'Which range retains more strong made hands and high-card combinations?',
      'Which turn cards could still change relative hand strength?',
      'What do position and prior action tell you before discussing a bet size?'
    ],
    warnings: ['A dry-board label alone cannot prescribe a bet or fold.'],
    tags
  }
}
