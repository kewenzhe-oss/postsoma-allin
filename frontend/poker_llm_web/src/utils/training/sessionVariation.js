import { createLcgShuffler } from './random.js'
// Session-only novelty: no browser storage or backend required.
export function variedSelection(items, count, seed, previousIds = []) {
 const shuffled=createLcgShuffler(seed)(items)
 const previous=new Set(previousIds)
 return [...shuffled.filter(item=>!previous.has(item.id)),...shuffled.filter(item=>previous.has(item.id))].slice(0,count)
}
