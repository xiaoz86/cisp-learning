import test from 'node:test'
import assert from 'node:assert/strict'
import { dailyPlan } from '../src/daily-plan.js'
import { addDays } from '../src/learning.js'
import { initialState } from '../src/state.js'
import { questions } from '../src/content.js'

const topic = 'recovery-objectives'
const day = '2028-02-28'
const pool = questions.filter(q => q.topicId === topic)
const sample = (question, n, options = {}) => ({
  id: question.id + '-' + n, day: addDays(day, n), questionId: question.id, version: question.version,
  selected: question.answer, verified: true, seen: false, reasonApproved: true,
  confidence: 'sure', reason: '已核对判断条件', ...options,
})
const state = (attempts = []) => ({ ...initialState(), attempts })

test('wrong and guessed first answers return next calendar day, with a different available group', () => {
  const first = pool[0]
  for (const props of [{ selected: (first.answer + 1) % 4 }, { confidence: 'guess' }]) {
    const s = state([sample(first, 0, props)])
    const initial = dailyPlan(s, day, pool)
    assert.equal(initial.schedule[0].dueDay, '2028-02-29')
    assert(!initial.tasks.some(task => task.topicId === topic))
    const review = dailyPlan(s, '2028-02-29', pool).tasks[0]
    assert.equal(review.kind, 'review')
    assert.notEqual(review.question.groupId, first.groupId)
    assert.deepEqual(review.evidenceIds, [s.attempts[0].id])
  }
})

test('explained independent retrieval at due dates progressively earns 3, 7, 14, 30 days', () => {
  const attempts = []
  for (const [index, n] of [0, 3, 10, 24, 54].entries()) {
    attempts.push(sample(pool[index], n))
    const row = dailyPlan(state(attempts), addDays(day, n), pool).schedule[0]
    assert.equal(row.intervalDays, [3, 7, 14, 30, 30][index])
  }
  const sameDayAndRepeated = [sample(pool[0], 0), sample(pool[1], 0), sample(pool[0], 3)]
  const row = dailyPlan(state(sameDayAndRepeated), addDays(day, 3), pool).schedule[0]
  assert.equal(row.streak, 1)
  assert.equal(row.dueDay, addDays(day, 3))
})

test('unverified and mismatched answers do not earn intervals; no unseen group offers closed-book recall', () => {
  const s = state([sample(pool[0], 0, { verified: false }), sample(pool[1], 0, { version: 'old' })])
  assert.equal(dailyPlan(s, day, pool).schedule.length, 0)
  const bad = sample(pool[0], 0, { confidence: 'guess' })
  const alias = { ...pool[0], id: 'another-id' }
  const task = dailyPlan(state([bad]), addDays(day, 1), [pool[0], alias]).tasks[0]
  assert.equal(task.kind, 'recall')
  assert.equal(task.availability, 'no-independent-question')
  assert.equal(task.question, null)
})

test('domain filtering, imported items and note context share the remaining daily minutes', () => {
  const s = state()
  const imported = { ...pool[0], id: 'local:mine:1', groupId: 'local:mine:g' }
  s.importedQuestions = [imported]
  s.profile.minutes = 9
  s.mocks.push({ id: 'mock', day, minutes: 3 })
  s.notes.push({ id: 'n', day, topicId: topic, text: '先区分约束的对象' })
  const result = dailyPlan(s, day, undefined, 'continuity')
  assert.equal(result.tasks[0].question.id, imported.id)
  assert.equal(result.tasks[0].note.text, s.notes[0].text)
  assert.equal(result.spentMinutes, 3)
  assert(result.plannedMinutes <= 6)
  assert(result.tasks.every(t => t.domainId === 'continuity'))
  assert.equal(dailyPlan(s, day, undefined, 'ics').tasks.some(t => t.topicId === topic), false)
  s.profile.minutes = 3
  assert.equal(dailyPlan(s, day).tasks.length, 0)
})

test('formal checks take priority the next day and after three days, using one task per topic', () => {
  const attempts = pool.slice(0, 2).map(q => sample(q, 0, { cause: 'concept', selected: (q.answer + 1) % 4 }))
  const s = state(attempts)
  const retests = pool.filter(q => q.usage === 'retest')
  const review = dailyPlan(s, addDays(day, 1), pool)
  assert.equal(review.tasks.filter(task => task.topicId === topic).length, 1)
  assert.equal(review.tasks[0].question.id, retests[0].id)
  assert.deepEqual(review.tasks[0].evidenceIds, attempts.map(a => a.id))
  s.attempts.push(sample(retests[0], 1))
  assert.equal(dailyPlan(s, addDays(day, 2), pool).tasks.length, 0)
  const next = dailyPlan(s, addDays(day, 4), pool).tasks[0]
  assert.equal(next.question.id, retests[1].id)
  assert(next.evidenceIds.includes(s.attempts[2].id))
  const practiceOnly = dailyPlan(s, addDays(day, 4), pool.filter(q => q.usage === 'practice' || q.id === retests[0].id)).tasks[0]
  assert.equal(practiceOnly.kind, 'review')
  assert.equal(practiceOnly.question.usage, 'practice')
})

test('completed closed-book recall uses time and removes its task for the day while verification remains due', () => {
  const s = state([sample(pool[0], 0, { confidence: 'guess' })])
  const when = addDays(day, 1)
  s.notes = [{ id: 'recall', day: when, topicId: topic, kind: 'recall', text: '先分清时间与数据回退', minutes: 2 }]
  const result = dailyPlan(s, when, [pool[0]])
  assert.equal(result.spentMinutes, 2)
  assert.equal(result.tasks.length, 0)
  assert.equal(result.schedule[0].dueDay, when)
  assert.equal(result.schedule[0].streak, 0)
  const nextDay = dailyPlan(s, addDays(when, 1), [pool[0]])
  assert.equal(nextDay.tasks[0].kind, 'recall')
  assert.equal(nextDay.spentMinutes, 0)
})

test('a cross-topic alternate wording cannot occupy two fresh-question slots in one plan', () => {
  const another = questions.find(q => q.topicId !== topic && q.usage === 'practice')
  const bank = [pool[0], { ...another, groupId: pool[0].groupId }, { ...another, id: 'distinct', groupId: 'distinct' }]
  const tasks = dailyPlan(state(), day, bank).tasks.filter(t => t.question)
  assert.equal(tasks.length, 2)
  assert.equal(new Set(tasks.map(t => t.question.groupId)).size, 2)
})
