import { domains } from './content.js'
import { assessmentQuestions } from './assessment-questions.js'

export { assessmentQuestions }
const byId = new Map(assessmentQuestions.map(q => [q.id, q]))
const perDomain = 2
const total = domains.length * perDomain
const confidenceLevels = ['sure', 'unsure', 'guess']

export const localDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value

function validChoice(question, selected, confidence) {
  return question && Number.isInteger(selected) && selected >= 0 && selected < question.options.length
    && confidenceLevels.includes(confidence)
}

export function validAssessment(session) {
  if (!session || typeof session.id !== 'string' || !session.id.trim() || !localDay(session.startedDay)
      || (session.repeat !== undefined && typeof session.repeat !== 'boolean')
      || !Array.isArray(session.questionIds) || session.questionIds.length !== total
      || new Set(session.questionIds).size !== total || !Array.isArray(session.answers)
      || session.answers.length > total) return false
  const counts = new Map()
  for (const id of session.questionIds) {
    const question = byId.get(id)
    if (!question) return false
    counts.set(question.domainId, (counts.get(question.domainId) ?? 0) + 1)
  }
  if (!domains.every(domain => counts.get(domain.id) === perDomain)) return false
  if (!session.answers.every((answer, i) => answer?.questionId === session.questionIds[i]
    && validChoice(byId.get(answer.questionId), answer.selected, answer.confidence))) return false
  if (session.answers.length === total) return localDay(session.completedDay) && session.completedDay >= session.startedDay
  return session.completedDay === null
}

function shuffled(items) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const previous = copy[i]
    copy[i] = copy[j]
    copy[j] = previous
  }
  return copy
}

export function createAssessment(state, day) {
  if (!localDay(day)) throw new Error('摸底日期无效。')
  const history = state.assessments ?? []
  if (history.some(session => session.completedDay === null)) throw new Error('请继续当前摸底。')
  const pools = domains.map(domain => shuffled(assessmentQuestions.filter(q => q.domainId === domain.id)))
  const questionIds = []
  for (let round = 0; round < perDomain; round++) {
    for (const pool of shuffled(pools)) questionIds.push(pool[round].id)
  }
  return {
    id: crypto.randomUUID(), startedDay: day, completedDay: null,
    repeat: history.length > 0, questionIds, answers: [],
  }
}

export function answerAssessment(session, questionId, selected, confidence, day) {
  if (session.completedDay !== null || session.questionIds[session.answers.length] !== questionId) {
    throw new Error('本题已提交或不是当前题目。')
  }
  if (!localDay(day) || day < session.startedDay || !validChoice(byId.get(questionId), selected, confidence)) {
    throw new Error('请检查作答日期、选项和答题信心。')
  }
  session.answers.push({ questionId, selected, confidence })
  if (session.answers.length === session.questionIds.length) session.completedDay = day
  return session
}

// The same ordering applies to domains and to the topics within a domain.
function prioritize(a, b) {
  return b.wrong - a.wrong || b.sureWrong - a.sureWrong || b.uncertain - a.uncertain
}

export function assessmentReport(session) {
  if (!session?.completedDay) return null
  const breakdown = domains.map(({ id: domainId }) => {
    const answers = session.answers.filter(a => byId.get(a.questionId).domainId === domainId)
    const counters = { wrong: 0, sureWrong: 0, uncertain: 0 }
    const topics = new Map()
    for (const answer of answers) {
      const question = byId.get(answer.questionId)
      const wrong = answer.selected !== question.answer
      if (!wrong && answer.confidence === 'sure') continue
      const id = question.topicId
      const topic = topics.get(id) ?? { id, wrong: 0, sureWrong: 0, uncertain: 0 }
      for (const row of [counters, topic]) {
        if (wrong) {
          row.wrong++
          if (answer.confidence === 'sure') row.sureWrong++
        } else row.uncertain++
      }
      topics.set(id, topic)
    }
    const topicStats = [...topics.values()].sort(prioritize)
    return {
      domainId, total: answers.length, correct: answers.length - counters.wrong, ...counters,
      priority: counters.wrong ? 'repair' : counters.uncertain ? 'verify' : 'maintain',
      topicStats, topicIds: topicStats.map(topic => topic.id),
    }
  }).sort(prioritize)
  return {
    total: session.answers.length, correct: breakdown.reduce((sum, row) => sum + row.correct, 0),
    repeat: session.repeat === true, domains: breakdown,
  }
}
