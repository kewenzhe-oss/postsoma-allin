const listeners = new Set()

/**
 * Notify in-tab views (e.g. Home review badges) when any training store persists.
 */
export const emitTrainingStorageUpdate = () => {
  for (const listener of listeners) {
    try {
      listener()
    } catch {
      // Never block drill persistence on a subscriber error.
    }
  }
}

export const onTrainingStorageUpdate = (listener) => {
  if (typeof listener !== 'function') return () => {}
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
