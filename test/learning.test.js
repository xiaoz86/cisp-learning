import test from 'node:test'
import assert from 'node:assert/strict'
import { domains, topics, questions } from '../src/content.js'
import { addDays, dayKey, evidence, gradeAnswer, nextQuestion, reviewGuidance, weeklyReport } from '../src/learning.js'

const topic = 'recovery-objectives'
const opening = '2026-12-29'
const [first, second] = questions.filter(q => q.topicId === topic && q.usage === 'practice')
const [holdA, holdB, holdC] = questions.filter(q => q.topicId === topic && q.usage === 'retest')

function submission(id, question, delta = 0, correct = false, props = {}) {
  return {
    id, day: addDays(opening, delta), questionId: question.id, version: question.version,
    selected: correct ? question.answer : (question.answer + 1) % question.options.length,
    seen: false, cause: correct ? '' : 'concept', reason: correct ? '题干限制了业务可恢复的数据窗口。' : '我以为都是恢复时长。',
    confidence: 'sure', reasonApproved: correct, ...props,
  }
}
const before = [submission('wrong-A', first), submission('wrong-B', second)]
const row = (items, delta = 0) => evidence(items, addDays(opening, delta)).find(r => r.topicId === topic)

test('verified original seed covers the advertised domain and separates independent groups', () => {
  assert.equal(domains.length, 14)
  assert.equal(new Set(questions.map(q => q.groupId)).size, questions.length)
  for (const t of topics) {
    assert(domains.some(d => d.id === t.domainId))
    assert(questions.filter(q => q.topicId === t.id && q.usage === 'retest').length >= 2)
  }
  for (const q of questions) {
    assert.equal(q.options.length, 4)
    assert.equal(gradeAnswer(q, q.answer), true)
    assert.match(q.sourceUrl, /^https:/)
  }
  assert.equal(gradeAnswer({...first, verified:false}, 0), null)
  assert.equal(gradeAnswer(first, -1), null)
  assert.equal(gradeAnswer(first, '1'), null)
})

test('first independent evidence excludes duplicate retries, seen, unverified, wrong versions and absent mapping', () => {
  const records = [before[0], before[0], submission('repeat', first, 1, true),
    submission('known', second, 1, true, {seen:true}),
    submission('old-answer', holdA, 1, false, {version:'old'}),
    submission('unverified', holdB, 1, false, {verified:false}),
    {id:'external', day:opening, source:'参考资料', ref:'x', correct:false, verified:false}]
  const result = row(records, 7)
  assert.deepEqual([result.status, result.correct, result.total, result.repeats], ['insufficient',0,1,2])
  const report = weeklyReport(records, addDays(opening, 7))
  assert.deepEqual([report.correct, report.total, report.repeats], [0,0,2])
  assert.equal(weeklyReport([], opening).total, 0)
})

test('two wrong groups must share an identified cause; due retests take priority', () => {
  assert.equal(row([before[0], {...before[1], cause:'constraint'}]).status, 'observing')
  assert.equal(row(before).status, 'candidate')
  assert.equal(row(before).dueDay, '2026-12-30')
  assert.equal(row(before, 3).overdue, true)
  assert.equal(nextQuestion(before, opening).kind, 'practice')
  assert.equal(nextQuestion(before, '2026-12-30').question.id, holdA.id)
  assert.equal(weeklyReport(before, opening).priorities.length, 1)
})

test('only explained, independent, due retests on different days close a candidate', () => {
  const passA = submission('pass-A', holdA, 2, true)
  const passB = submission('pass-B', holdB, 6, true)
  const pending = [before[0], before[1], {...passA, reasonApproved:false}, passB]
  assert.equal(row(pending, 6).reviewsPassed, 1)
  assert.equal(row([...before, passA, {...passB, day:passA.day}], 6).reviewsPassed, 1)
  assert.equal(row([...before, passA, {...passB, confidence:'guess'}], 6).status, 'candidate')
  assert.equal(row([...before, passA, submission('repeat', holdA, 6, true)], 6).status, 'candidate')
  const records = [...before, passA, passB]
  assert.equal(row(records, 6).status, 'improved')
  assert.deepEqual(row(records, 6).retestIds, ['pass-A','pass-B'])
  assert.equal(weeklyReport(records, '2027-01-04').improved.length, 1)
  const laterMistake = submission('later-mistake', holdC, 7)
  assert.equal(row([...records, laterMistake], 7).status, 'observing')
  const failed = [...before, passA, submission('fail-B', holdB, 6)]
  assert.equal(row(failed, 6).reviewsPassed, 0)
  assert.equal(nextQuestion(failed, '2027-01-05').question.id, holdC.id)
})

test('training never consumes future retest groups, even when practice is exhausted', () => {
  const practice = questions.filter(q => q.usage === 'practice').map(q => submission(q.id,q,0,true))
  assert.equal(nextQuestion(practice, opening).question, null)
  const exhausted = [...before, ...questions.filter(q => q.usage === 'retest' && q.topicId === topic)
    .map((q, i) => submission(q.id,q,2+i,false,{seen:true})),
    ...practice.filter(a=>a.questionId !== first.id && a.questionId !== second.id)]
  const next = nextQuestion(exhausted, addDays(opening, 10), topic)
  assert.equal(next.kind, 'empty')
  assert.equal(row(exhausted, 10).overdue, true)
})

test('guess keeps the mark but leaves reasoning to be verified; local calendar handles leap dates', () => {
  assert.equal(dayKey(new Date(2027,0,1,0,10)), '2027-01-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  const attempt = submission('guessed', first, 0, true, {reason:'', reasonApproved:false, confidence:'guess'})
  assert.equal(row([attempt]).correct, 1)
  assert.equal(row([attempt]).guessed, 1)
  assert.equal(row([attempt]).reasonPending, true)
  assert.equal(reviewGuidance(first, attempt).example, '')
})
