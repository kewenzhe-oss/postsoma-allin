import { emitTrainingStorageUpdate } from './trainingEvents.js'

// Shared browser-storage helpers for the training drills. Every function fails
// soft: a drill keeps working in memory when storage is blocked or corrupted.

export const resolveBrowserStorage = () => {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null
  } catch {
    return null
  }
}

export const safeReadJson = (key) => {
  const storage = resolveBrowserStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export const safeWriteJson = (key, value) => {
  const storage = resolveBrowserStorage()
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify(value))
    emitTrainingStorageUpdate()
    return true
  } catch {
    return false
  }
}

// Mistake/answer log used by the simple multiple-choice drills. `knownIds`
// returns the Set of valid question ids so stale records are dropped on load.
export const createMistakeLog = ({ storageKey, version, knownIds, maxAnswers = 80 }) => {
  const empty = () => ({ version, mistakes: [], answers: [] })

  const load = () => {
    const saved = safeReadJson(storageKey)
    if (saved?.version !== version || !Array.isArray(saved.mistakes) || !Array.isArray(saved.answers)) {
      return empty()
    }
    const ids = knownIds()
    return {
      version,
      mistakes: [...new Set(saved.mistakes.filter((id) => ids.has(id)))],
      answers: saved.answers.filter((answer) => ids.has(answer?.id)).slice(0, maxAnswers)
    }
  }

  const record = ({ id, selectedId, isCorrect }) => {
    const state = load()
    const mistakes = new Set(state.mistakes)
    if (isCorrect) mistakes.delete(id)
    else mistakes.add(id)
    const next = {
      ...state,
      mistakes: [...mistakes],
      answers: [{ id, selectedId, isCorrect, answeredAt: new Date().toISOString() }, ...state.answers].slice(0, maxAnswers)
    }
    safeWriteJson(storageKey, next)
    return next
  }

  return { load, record }
}
