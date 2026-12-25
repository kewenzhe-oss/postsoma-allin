// Seeded, reproducible randomness shared by every training drill.
// The algorithms are fixed on purpose: saved sessions and review checks rely on
// the same seed always producing the same order.

// FNV-1a: turns any seed value into an unsigned 32-bit integer.
export const hashSeed = (value) => {
  const text = String(value)
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

// Mulberry32: returns a function that yields floats in [0, 1).
export const createSeededRandom = (seed) => {
  let state = hashSeed(seed)
  return () => {
    state += 0x6D2B79F5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

// Fisher-Yates with a caller-supplied random() function. Returns a copy.
export const shuffle = (items, random) => {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]]
  }
  return copy
}

export const deterministicShuffle = (items, seed) => shuffle(items, createSeededRandom(seed))

// Older drills (range updating, session variation) use a small LCG. The state
// persists across calls on the returned function, like the code it replaced.
export const createLcgShuffler = (seed) => {
  let value = [...String(seed)].reduce((sum, char) => Math.imul(sum, 31) + char.charCodeAt(0), 17) >>> 0
  return (items) => {
    const copy = [...items]
    for (let i = copy.length - 1; i > 0; i -= 1) {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0
      const j = value % (i + 1)
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
    }
    return copy
  }
}
