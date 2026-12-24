import { variedSelection } from './sessionVariation.js'
import { createMistakeLog } from './drillStorage.js'
import { DECISION_LABS } from '../../training/drills/decision-labs-v1.js'
const labSteps = (lab) => lab.lessons.flatMap(lesson => lesson.steps)
const labLogs = {}
const labLog = (kind) => {
  const lab = DECISION_LABS[kind]
  return labLogs[kind] ??= createMistakeLog({
    storageKey: `postsoma_${lab.version}`,
    version: lab.version,
    knownIds: () => new Set(labSteps(lab).map(step => step.id))
  })
}
export const loadLabState = (kind) => labLog(kind).load()
export function recordLabAnswer(kind, { id, selectedId }) {
  const question = labSteps(DECISION_LABS[kind]).find(step => step.id === id)
  if (!question?.options.some(option => option.id === selectedId)) throw new Error('Invalid lab answer')
  return labLog(kind).record({ id, selectedId, isCorrect: selectedId === question.correctId })
}
export function createLabSession(kind, seed, mistakes=null, previousIds=[]) {
  const lab=DECISION_LABS[kind]
  if(mistakes) return lab.lessons.flatMap(lesson=>lesson.steps).filter(step=>mistakes.includes(step.id)).slice(0,6)
  const previousLessons=lab.lessons.filter(lesson=>lesson.steps.some(step=>previousIds.includes(step.id))).map(lesson=>lesson.id)
  const pick=(items,count)=>variedSelection(items,count,seed,previousLessons)
  const lessons=kind==='position' ? [...pick(lab.lessons.slice(0,3),1),...pick(lab.lessons.slice(3),2)] : kind==='combos' ? [...pick(lab.lessons.slice(0,4),2),...pick(lab.lessons.slice(4),1)] : pick(lab.lessons,3)
  return lessons.flatMap(lesson=>lesson.steps)
}
