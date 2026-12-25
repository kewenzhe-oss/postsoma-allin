import { Hand } from './pokersolver.js'
import { normalizeCard } from './cardFormat.js'

/**
 * pokerEvaluator.js
 * 
 * A centralized adapter for the 'pokersolver' library.
 * This file isolates all third-party poker evaluation logic from our UI components,
 * taking our internal card format as input and returning structured results.
 */

/**
 * Converts a project-format card (or raw string) into the format expected by pokersolver.
 * Example: { rank: "10", suit: "spades" } -> "Ts"
 *          { rank: "A", suit: "hearts" } -> "Ah"
 * 
 * @param {Object|string} cardInput 
 * @returns {string|null} The pokersolver format card (e.g. "Ts", "Ah")
 */
export function toSolverFormat(cardInput) {
  const normalized = normalizeCard(cardInput)
  if (!normalized || !normalized.valid) return null
  
  // pokersolver uses 'T' for 10
  const rank = normalized.rank === '10' ? 'T' : normalized.rank
  // pokersolver uses lowercase first letter of suit ('h', 's', 'd', 'c')
  const suit = normalized.suit.charAt(0).toLowerCase()
  
  return rank + suit
}

/**
 * Evaluates a single hand given hole cards and board cards.
 * 
 * @param {Array} holeCards - 2 cards (project format)
 * @param {Array} boardCards - up to 5 cards (project format)
 * @returns {Object|null} The evaluated hand result, or null if insufficient cards
 */
export function evaluateHoldemHand(holeCards, boardCards) {
  if (!holeCards || !boardCards) return null
  
  const allCardsRaw = [...holeCards, ...boardCards]
  const allCardsSolved = allCardsRaw.map(toSolverFormat).filter(Boolean)
  
  // Need at least 5 cards to make a poker hand
  if (allCardsSolved.length < 5) return null
  
  try {
    const solved = Hand.solve(allCardsSolved)
    return {
      // original pokersolver format array of the winning 5 cards
      winningCardsSolverFormat: solved.cards.map(c => c.value + c.suit),
      handName: solved.name,
      handDescription: solved.descr,
      rankValue: solved.rank
    }
  } catch (err) {
    console.error("Error evaluating hand:", err)
    return null
  }
}
