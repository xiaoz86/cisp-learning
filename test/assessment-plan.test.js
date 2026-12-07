import test from 'node:test'
import assert from 'node:assert/strict'
import { answerAssessment, assessmentQuestions, createAssessment } from '../src/assessment.js'
import { questions, topics } from '../src/content.js'
import { dailyPlan } from '../src/daily-plan.js'
import { initialState } from '../src/state.js'

const day = '2027-01-05'
const impact = 'impact-analysis'
const recovery = 'recovery-objectives'
const first = topicId => questions.find(q => q.topicId === topicId && q.usage === 'practice')
const ics = topics.find(topic => topic.domainId === 'ics').id

function assess(state, answers = {}, when = day, count = Infinity) {
  state.assessments ??= []
  const session = createAssessment(state, when)
  state.assessments.push(session)
  for (const id of session.questionIds.slice(0, count)) {
    const q = assessmentQuestions.find(item => item.id === id)
    const result = answers[q.topicId]
    const selected = result === 'wrong' ? (q.answer + 1) % q.options.length : q.answer
    answerAssessment(session, id, selected, result === 'guess' ? 'guess' : 'sure', when)
  }
  if (session.completedDay) {
    session.attemptCountAtCompletion = state.attempts.length
    session.noteCountAtCompletion = state.notes.length
  }
  return session
}

function attempt(state, topicId, when, props = {}) {
  const q = first(topicId)
  state.attempts.push({
    id: q.id + when, day: when, questionId: q.id, selected: q.answer, verified: true, seen: false,
    reasonApproved: true, reason: '核对判断依据', confidence: 'sure', ...props,
  })
}

test('assessment prioritizes the exact missed or uncertain topic, even within a shared domain', () => {
  const state = initialState()
  const before = dailyPlan(state, day, questions, 'continuity')
  assert.equal(before.tasks[0].topicId, recovery)
  const session = assess(state, { [impact]: 'wrong', [ics]: 'guess' })
  const plan = dailyPlan(state, day, questions)
  assert.deepEqual(plan.tasks.slice(0, 2).map(t => t.topicId), [impact, ics])
  assert.equal(plan.tasks[0].assessment.id, session.id)
  assert.match(plan.tasks[0].message, /摸底.*答错/)
  assert.match(plan.tasks[1].message, /未确定/)
  const focused = dailyPlan(state, day, questions, 'continuity')
  assert.equal(focused.tasks[0].question.topicId, impact)
  assert.ok(focused.tasks.every(t => t.domainId === 'continuity'))
  assert.ok(!focused.tasks.find(t => t.topicId === recovery).assessment)
  assert.deepEqual(plan.schedule, [])
})

test('the latest completed assessment applies as of its date, including same-day retakes', () => {
  const state = initialState()
  assess(state, { [ics]: 'wrong' })
  assess(state, { [impact]: 'wrong' })
  const retake = assess(state, {}, '2027-01-06', 8)
  assert.equal(dailyPlan(state, '2027-01-06', questions).tasks[0].topicId, impact)
  for (const id of retake.questionIds.slice(retake.answers.length)) {
    const q = assessmentQuestions.find(item => item.id === id)
    answerAssessment(retake, id, q.answer, 'sure', '2027-01-07')
  }
  assert.equal(dailyPlan(state, day, questions).tasks[0].topicId, impact)
  const refreshed = dailyPlan(state, '2027-01-07', questions)
  assert.ok(refreshed.tasks.every(task => !task.assessment))
  assert.deepEqual(refreshed.tasks.map(t => t.topicId), dailyPlan(initialState(), day, questions).tasks.map(t => t.topicId))
})

test('a newer diagnostic can reopen practice, and independent progress restores its review interval', () => {
  const state = initialState()
  attempt(state, impact, '2027-01-04')
  assess(state, { [impact]: 'wrong', [ics]: 'guess' })
  const firstTask = dailyPlan(state, day, questions).tasks[0]
  assert.equal(firstTask.topicId, impact)
  assert.equal(firstTask.kind, 'practice')
  assert.notEqual(firstTask.question.id, first(impact).id)
  attempt(state, impact, day, { questionId: firstTask.question.id, selected: firstTask.question.answer })
  const updated = dailyPlan(state, day, questions)
  assert.equal(updated.tasks[0].topicId, ics)
  assert.ok(!updated.tasks.some(t => t.topicId === impact))
  assert.equal(updated.schedule.find(row => row.topicId === impact).dueDay, '2027-01-07')
  const due = dailyPlan(state, '2027-01-07', questions).tasks[0]
  assert.equal(due.topicId, impact)
  assert.equal(due.kind, 'review')
  assert.ok(!due.assessment)
})

test('same-day practice before submission cannot resolve a new diagnosis; a fresh answer after it can', () => {
  const state = initialState()
  attempt(state, impact, day)
  assess(state, { [impact]: 'wrong', [recovery]: 'guess' })
  const before = dailyPlan(state, day, questions, 'continuity').tasks
  assert.deepEqual(before.map(t => t.topicId), [impact, recovery])
  assert.match(before[0].message, /这个考点答错 1 题/)
  assert.match(before[1].message, /这个考点有 1 题选对，但作答时尚未确定/)
  assert.doesNotMatch(before[1].message, /答错/)
  const newQuestion = before[0].question
  assert.notEqual(newQuestion.id, first(impact).id)
  attempt(state, impact, day, { id: 'fresh', questionId: newQuestion.id, selected: newQuestion.answer })
  assert.deepEqual(dailyPlan(state, day, questions, 'continuity').tasks.map(t => t.topicId), [recovery])
})

test('only a recall after same-day submission covers an assessment task that lacks an independent question', () => {
  const state = initialState()
  const recall = { id: 'earlier', kind: 'recall', topicId: impact, text: '闭卷复述', day, minutes: 2 }
  state.notes.push(recall)
  const session = assess(state, { [impact]: 'wrong' })
  const bank = [first(recovery)]
  const plan = dailyPlan(state, day, bank, 'continuity')
  assert.equal(plan.tasks[0].topicId, impact)
  assert.equal(plan.tasks[0].kind, 'recall')
  assert.equal(plan.spentMinutes, 2)
  state.notes.push({ ...recall, id: 'later' })
  const after = dailyPlan(state, day, bank, 'continuity')
  assert.deepEqual(after.tasks.map(t => t.topicId), [recovery])
  assert.equal(after.spentMinutes, 4)
  state.notes.pop()
  delete session.noteCountAtCompletion
  assert.deepEqual(dailyPlan(state, day, bank, 'continuity').tasks.map(t => t.topicId), [recovery])
})

test('a prior recall on the submission day cannot hide a due review of the newly missed topic', () => {
  const state = initialState()
  const question = first(impact)
  const bank = [question]
  attempt(state, impact, '2027-01-04', { selected: (question.answer + 1) % 4 })
  const note = { id: 'before', kind: 'recall', topicId: impact, text: '闭卷回忆', day, minutes: 2 }
  state.notes.push(note)
  assess(state, { [impact]: 'wrong' })
  const plan = dailyPlan(state, day, bank)
  assert.equal(plan.tasks[0].kind, 'recall')
  assert.equal(plan.tasks[0].dueDay, day)
  state.notes.push({ ...note, id: 'after' })
  assert.deepEqual(dailyPlan(state, day, bank).tasks, [])
  assert.equal(dailyPlan(state, '2027-01-06', bank).tasks[0].topicId, impact)
})

test('due reviews precede manual focus and assessment suggestions, all sharing one budget', () => {
  const state = initialState()
  const previous = first(recovery)
  attempt(state, recovery, '2027-01-04', { selected: (previous.answer + 1) % 4 })
  assess(state, { [impact]: 'wrong' })
  state.profile.focusDomain = 'ics'
  state.profile.minutes = 17
  state.mocks.push({ id: 'mock', day, minutes: 3 })
  const plan = dailyPlan(state, day, questions)
  assert.deepEqual(plan.tasks.map(t => t.topicId), [recovery, ics, impact])
  assert.match(plan.tasks[1].message, /你选择/)
  assert.equal(plan.plannedMinutes, 14)
  assert.equal(plan.remainingMinutes, 14)
  state.profile.focusDomain = ''
  assert.equal(dailyPlan(state, day, questions).tasks[1].topicId, impact)
  state.profile.minutes = 3
  assert.deepEqual(dailyPlan(state, day, questions).tasks, [])
})

test('missing independent material yields a timed recall and then frees the slot for another topic', () => {
  const state = initialState()
  assess(state, { [impact]: 'wrong' })
  const bank = [first(recovery)]
  state.profile.minutes = 4
  const task = dailyPlan(state, day, bank).tasks[0]
  assert.equal(task.topicId, impact)
  assert.equal(task.availability, 'no-independent-question')
  assert.equal(task.kind, 'recall')
  assert.match(task.message, /摸底.*复述/)
  state.notes.push({ id: 'recall', kind: 'recall', topicId: impact, text: '闭卷举例', day, minutes: task.minutes })
  const tomorrow = dailyPlan(state, '2027-01-06', bank)
  assert.equal(tomorrow.tasks[0].topicId, recovery)
  assert.equal(dailyPlan(state, '2027-01-06', [...bank, first(impact)]).tasks[0].topicId, impact)
  state.profile.minutes = 2
  assert.equal(dailyPlan(state, '2027-01-06', [...bank, first(impact)]).tasks[0].topicId, recovery)
})
