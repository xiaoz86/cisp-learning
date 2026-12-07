import test from 'node:test'
import assert from 'node:assert/strict'
import { assessmentQuestions, createAssessment, answerAssessment, assessmentReport } from '../src/assessment.js'
import { domains, topics, questions } from '../src/content.js'
import { initialState, validateState } from '../src/state.js'

const day = '2026-12-07'
const nextDay = '2026-12-08'
const byId = new Map(assessmentQuestions.map(q => [q.id, q]))

test('baseline samples two independent items per domain and keeps a stable order after restore', () => {
  const state = initialState()
  const session = createAssessment(state, day)
  state.assessments.push(session)
  assert.equal(session.questionIds.length, 28)
  assert.equal(new Set(session.questionIds).size, 28)
  for (const round of [session.questionIds.slice(0, 14), session.questionIds.slice(14)]) {
    assert.equal(new Set(round.map(id => byId.get(id).domainId)).size, 14)
  }
  for (const q of assessmentQuestions) {
    assert(topics.some(t => t.id === q.topicId && t.domainId === q.domainId))
    assert(!questions.some(usual => usual.id === q.id || usual.prompt === q.prompt))
    assert.equal(new Set(q.options).size, 4)
    assert(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4)
  }
  assert.throws(() => createAssessment(state, day))
  const first = session.questionIds[0]
  const blank = structuredClone(session)
  for (const [id, selected, confidence, date] of [
    [session.questionIds[1], 0, 'sure', day], [first, 4, 'sure', day],
    [first, 0, '', day], [first, 0, 'guess', '2026-02-30'], [first, 0, 'guess', '2025-12-07'],
  ]) assert.throws(() => answerAssessment(session, id, selected, confidence, date))
  assert.deepEqual(session, blank)
  answerAssessment(session, first, 0, 'guess', day)
  assert.throws(() => answerAssessment(session, first, 0, 'guess', day))
  const restored = JSON.parse(JSON.stringify(state))
  assert(validateState(restored))
  assert.deepEqual(restored.assessments[0], session)
  assert.equal(assessmentReport(restored.assessments[0]), null)
})

test('submission ranks domain and topic evidence, and a retake preserves the completed baseline', () => {
  const state = initialState()
  const session = createAssessment(state, day)
  state.assessments.push(session)
  const repair = domains[0].id
  const verify = domains[1].id
  const misses = session.questionIds.map(id => byId.get(id)).filter(q => q.domainId === repair)
  for (const id of session.questionIds) {
    const q = byId.get(id)
    const missed = q === misses[0]
    const confidence = q.domainId === verify ? 'guess' : q === misses[1] ? 'unsure' : 'sure'
    answerAssessment(session, id, missed ? (q.answer + 1) % 4 : q.answer, confidence, nextDay)
  }
  assert.equal(session.completedDay, nextDay)
  assert(validateState(state))
  assert.throws(() => answerAssessment(session, session.questionIds[0], 0, 'sure', nextDay))
  const report = assessmentReport(session)
  assert.equal(report.total, 28)
  assert.equal(report.correct, 27)
  assert.equal(report.domains.length, 14)
  const [first, second, ...rest] = report.domains
  assert.deepEqual([first.domainId, first.wrong, first.uncertain, first.sureWrong, first.priority], [repair, 1, 1, 1, 'repair'])
  assert.deepEqual(first.topicIds, [...new Set(misses.map(q => q.topicId))])
  assert.deepEqual(first.topicStats.map(row => row.id), first.topicIds)
  assert.equal(first.topicStats[0].wrong, 1)
  assert.equal(first.topicStats[0].sureWrong, 1)
  assert.equal(first.topicStats.find(row => row.id === misses[1].topicId).uncertain, 1)
  assert.deepEqual([second.domainId, second.correct, second.uncertain, second.priority], [verify, 2, 2, 'verify'])
  assert(rest.every(row => row.priority === 'maintain' && row.topicIds.length === 0 && row.topicStats.length === 0))
  const previous = structuredClone(session)
  const retake = createAssessment(state, nextDay)
  state.assessments.push(retake)
  assert.equal(retake.repeat, true)
  assert.notEqual(retake.id, previous.id)
  assert.deepEqual(session, previous)
  assert.deepEqual(state.attempts, [])
  assert(validateState(state))
})

test('only completed assessments may hold counts within the restored record arrays', () => {
  const state = initialState()
  const session = createAssessment(state, day)
  state.assessments.push(session)
  state.notes.push({ id: 'n1', day, topicId: 'recovery-objectives', text: '已阅读' })
  for (const field of ['attemptCountAtCompletion', 'noteCountAtCompletion']) {
    session[field] = 0
    assert(!validateState(state))
    delete session[field]
  }
  for (const id of session.questionIds) answerAssessment(session, id, 0, 'sure', day)
  assert(validateState(state))
  session.attemptCountAtCompletion = 0
  session.noteCountAtCompletion = 1
  assert(validateState(state))
  for (const [field, max] of [['attemptCountAtCompletion', 0], ['noteCountAtCompletion', 1]]) {
    for (const invalid of [null, '0', -1, 0.5, max + 1]) {
      session[field] = invalid
      assert(!validateState(state))
    }
    session[field] = max
  }
})

test('old backups open and malformed assessment rows never replace the device history', () => {
  const state = initialState()
  delete state.assessments
  delete state.profile.focusDomain
  assert(validateState(state))
  state.profile.focusDomain = domains[0].id
  assert(validateState(state))
  assert(!validateState({ ...state, profile: { ...state.profile, focusDomain: 'unknown' } }))
  const session = createAssessment(state, day)
  const [firstId, secondId] = session.questionIds
  const answer = { questionId: firstId, selected: 1, confidence: 'sure' }
  const invalid = [
    { completedDay: nextDay }, { startedDay: '2026-02-30' }, { repeat: 'false' },
    { questionIds: [...session.questionIds.slice(1), secondId] },
    { questionIds: [...session.questionIds.slice(1), 'unknown'] },
    { answers: [{ ...answer, questionId: secondId }] }, { answers: [answer, answer] },
    { answers: [{ ...answer, selected: -1 }] }, { answers: [{ ...answer, confidence: 'unknown' }] },
    { answers: session.questionIds.map(questionId => ({ ...answer, questionId })) },
  ]
  for (const patch of invalid) assert(!validateState({ ...state, assessments: [{ ...session, ...patch }] }))
  assert(!validateState({ ...state, assessments: [session, { ...session, id: 'second' }] }))
  assert(!validateState({ ...state, assessments: [session, session] }))
  assert(!validateState({ ...state, assessments: null }))
})
