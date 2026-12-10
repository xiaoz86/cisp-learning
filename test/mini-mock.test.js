import test from 'node:test';
import assert from 'node:assert/strict';
import { assessmentQuestions, answerAssessment, createAssessment } from '../src/assessment.js';
import { domains, questions, topics } from '../src/content.js';
import { dailyPlan, nextDiagnosticOrder } from '../src/daily-plan.js';
import { externalQuestions } from '../src/external-practice.js';
import { addDays } from '../src/learning.js';
import {
  MINI_MOCK_INTERVAL,
  MINI_MOCK_TOTAL,
  answerMiniMock,
  createMiniMock,
  miniMockQuestions,
  miniMockReport,
  miniMockStatus,
  practiceDays,
} from '../src/mini-mock.js';
import { initialState, validateState } from '../src/state.js';

const startDay = '2027-01-01';

function addPracticeDays(state, count, fromDay = startDay, perDay = 1) {
  const sample = questions.find(q => q.usage === 'practice');
  for (let i = 0; i < count; i++) {
    const day = addDays(fromDay, i * 2); // include gaps to prove cumulative non-consecutive counting
    for (let k = 0; k < perDay; k++) {
      state.attempts.push({
        id: `att-${i}-${k}-${day}`,
        day,
        questionId: sample.id,
        topicId: sample.topicId,
        version: sample.version,
        groupId: sample.groupId,
        selected: sample.answer,
        correct: true,
        confidence: 'sure',
        seen: i > 0 || k > 0,
        verified: true,
        delayed: false,
        reason: '核对判断条件',
        cause: '',
        reasonApproved: true,
      });
    }
  }
}

test('dedicated mini-mock bank covers all 14 domains with valid unique questions', () => {
  const otherPrompts = new Set([
    ...assessmentQuestions.map(q => q.prompt.trim()),
    ...questions.map(q => q.prompt.trim()),
    ...externalQuestions.map(q => q.prompt.trim()),
  ]);
  const otherIds = new Set([
    ...assessmentQuestions.map(q => q.id),
    ...questions.map(q => q.id),
    ...externalQuestions.map(q => q.id),
  ]);
  assert.equal(new Set(miniMockQuestions.map(q => q.id)).size, miniMockQuestions.length);
  assert.equal(new Set(miniMockQuestions.map(q => q.prompt.trim())).size, miniMockQuestions.length);
  for (const domain of domains) {
    const items = miniMockQuestions.filter(q => q.domainId === domain.id);
    const minCount = ['information', 'data', 'ai', 'ics'].includes(domain.id) ? 6 : 4;
    assert(items.length >= minCount, `${domain.id} has ${items.length}`);
  }
  for (const q of miniMockQuestions) {
    assert(topics.some(t => t.id === q.topicId && t.domainId === q.domainId));
    assert.equal(new Set(q.options.map(o => o.trim())).size, 4);
    assert(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4);
    assert(!otherIds.has(q.id));
    assert(!otherPrompts.has(q.prompt.trim()));
  }
});

test('21 cumulative practice days unlock mini-mock cycles without breaking on gaps', () => {
  const state = initialState();
  addPracticeDays(state, 20, startDay, 3);
  const day20 = addDays(startDay, 19 * 2);
  assert.equal(practiceDays(state, day20).length, 20);
  const beforeUnlock = miniMockStatus(state, day20);
  assert.equal(beforeUnlock.unlocked, false);
  assert.equal(beforeUnlock.cycleDays, 20);
  assert.equal(beforeUnlock.remainingDays, 1);
  assert.equal(beforeUnlock.nextMilestone, 21);
  assert.throws(() => createMiniMock(state, day20), /满 21 天/);

  addPracticeDays(state, 1, addDays(day20, 5));
  const day21 = addDays(day20, 5);
  const at21 = miniMockStatus(state, day21);
  assert.equal(at21.totalDays, 21);
  assert.equal(at21.unlocked, true);
  assert.equal(at21.unlockedMilestone, 21);
  assert.equal(at21.nextCycle, 1);

  const session = createMiniMock(state, day21);
  state.miniMocks.push(session);
  assert.equal(session.milestone, 21);
  assert.equal(session.items.length, MINI_MOCK_TOTAL);
  assert.throws(() => createMiniMock(state, day21), /继续当前/);

  const attemptCountBefore = state.attempts.length;
  for (const item of session.items) {
    answerMiniMock(session, item.id, item.answer, 'sure', day21);
  }
  assert.equal(session.completedDay, day21);
  assert.equal(state.attempts.length, attemptCountBefore);
  assert.equal(practiceDays(state, day21).length, 21);

  const afterComplete = miniMockStatus(state, day21);
  assert.equal(afterComplete.unlocked, false);
  assert.equal(afterComplete.cycleDays, 0);
  assert.equal(afterComplete.remainingDays, MINI_MOCK_INTERVAL);
  assert.equal(afterComplete.nextMilestone, 42);
  assert.equal(afterComplete.nextCycle, 2);

  // Reach 45 cumulative days before taking the second cycle: milestone catches up cleanly to 42 -> next 63
  addPracticeDays(state, 24, addDays(day21, 1));
  const day45 = addDays(day21, 1 + 23 * 2);
  const at45 = miniMockStatus(state, day45);
  assert.equal(at45.totalDays, 45);
  assert.equal(at45.unlocked, true);
  assert.equal(at45.unlockedMilestone, 42);
  const second = createMiniMock(state, day45);
  state.miniMocks.push(second);
  for (const item of second.items) answerMiniMock(second, item.id, item.answer, 'sure', day45);
  const afterSecond = miniMockStatus(state, day45);
  assert.equal(afterSecond.unlocked, false);
  assert.equal(afterSecond.nextMilestone, 63);
  assert.equal(afterSecond.cycleDays, 3);
  assert.equal(afterSecond.remainingDays, 18);
  assert(validateState(JSON.parse(JSON.stringify(state))));
});

test('selection covers 14 domains x 2 rounds, avoids retest/baseline items, and prefers unseen items', () => {
  const state = initialState();
  addPracticeDays(state, 21, startDay);
  const day21 = addDays(startDay, 20 * 2);
  state.importedQuestions = [{
    id: 'local:custom:q1',
    groupId: 'local:custom:q1',
    originalId: 'q1',
    originalGroup: 'q1',
    sourceId: 'custom',
    topicId: '',
    domainId: 'ics',
    usage: 'practice',
    prompt: '工控现场临时调整参数前必须确认哪项约束？',
    options: ['物理工艺安全与兼容验证', '直接远程重启全部站台', '忽略值班人员意见', '关闭防火墙日志'],
    answer: 0,
    explanation: '工控维护前须确认现场安全条件和兼容性。',
    sourceUrl: 'https://example.com/ics',
    sourceLabel: '自导入题源',
    version: '1',
    year: 2026,
    verified: false,
  }];

  const first = createMiniMock(state, day21);
  state.miniMocks.push(first);
  assert.equal(first.items.length, 28);
  assert.equal(new Set(first.items.map(i => i.id)).size, 28);
  for (const round of [first.items.slice(0, 14), first.items.slice(14)]) {
    assert.equal(new Set(round.map(i => i.domainId)).size, 14);
  }
  const retestIds = new Set(questions.filter(q => q.usage === 'retest').map(q => q.id));
  const baselineIds = new Set(assessmentQuestions.map(q => q.id));
  for (const item of first.items) {
    assert(!retestIds.has(item.id));
    assert(!baselineIds.has(item.id));
    assert(topics.some(t => t.id === item.topicId && t.domainId === item.domainId));
  }
  for (const item of first.items) answerMiniMock(first, item.id, item.answer, 'sure', day21);

  addPracticeDays(state, 21, addDays(day21, 1));
  const day42 = addDays(day21, 1 + 20 * 2);
  const second = createMiniMock(state, day42);
  state.miniMocks.push(second);
  const firstIds = new Set(first.items.map(i => i.id));
  assert(second.items.every(item => !firstIds.has(item.id)), 'second cycle should prefer unseen items');
  assert(second.items.every(item => !retestIds.has(item.id) && !baselineIds.has(item.id)));
  for (const item of second.items) answerMiniMock(second, item.id, item.answer, 'sure', day42);
  assert(validateState(JSON.parse(JSON.stringify(state))));
});

test('validateState accepts legacy backups without miniMocks and rejects malformed miniMocks', () => {
  const legacy = initialState();
  delete legacy.miniMocks;
  assert(validateState(legacy));

  const state = initialState();
  addPracticeDays(state, 21, startDay);
  const day21 = addDays(startDay, 20 * 2);
  const session = createMiniMock(state, day21);
  state.miniMocks.push(session);
  assert(validateState(state));

  const invalidPatches = [
    { milestone: 20 },
    { startedDay: '2027-02-30' },
    { items: session.items.slice(1) },
    { answers: [{ questionId: session.items[1].id, selected: 0, confidence: 'sure' }] },
    { answers: [{ questionId: session.items[0].id, selected: 4, confidence: 'sure' }] },
    { completedDay: day21 },
    { completedOrder: 1 },
  ];
  for (const patch of invalidPatches) {
    assert(!validateState({ ...state, miniMocks: [{ ...session, ...patch }] }));
  }
  assert(!validateState({ ...state, miniMocks: [session, { ...session, id: 'dup-active' }] }));
});

test('completed mini-mock updates dailyPlan domain priorities and is resolved by subsequent fresh practice', () => {
  const state = initialState();
  addPracticeDays(state, 21, startDay);
  const day21 = addDays(startDay, 20 * 2);
  // Advance past the 3-day spaced review of the helper continuity attempt and allow enough budget
  const testDay = addDays(day21, 5);
  state.profile.minutes = 45;

  // Earlier baseline assessment missed 'ics'
  const baseline = createAssessment(state, startDay);
  state.assessments.push(baseline);
  for (const id of baseline.questionIds) {
    const q = assessmentQuestions.find(item => item.id === id);
    answerAssessment(baseline, id, q.domainId === 'ics' ? (q.answer + 1) % 4 : q.answer, 'sure', startDay);
  }
  baseline.attemptCountAtCompletion = state.attempts.length;
  baseline.noteCountAtCompletion = state.notes.length;
  baseline.completedOrder = nextDiagnosticOrder(state);

  // Later mini-mock on testDay misses 'ai' (sure wrong) and guesses 'cloud'
  const mock = createMiniMock(state, testDay);
  state.miniMocks.push(mock);
  for (const item of mock.items) {
    const wrong = item.domainId === 'ai' && item.id === mock.items.find(x => x.domainId === 'ai').id;
    const guess = item.domainId === 'cloud';
    answerMiniMock(mock, item.id, wrong ? (item.answer + 1) % 4 : item.answer, guess ? 'guess' : 'sure', testDay);
  }
  mock.attemptCountAtCompletion = state.attempts.length;
  mock.noteCountAtCompletion = state.notes.length;
  mock.completedOrder = nextDiagnosticOrder(state);

  const report = miniMockReport(mock);
  assert.equal(report.correct, 27);
  assert.equal(report.domains[0].domainId, 'ai');
  assert.equal(report.domains[0].priority, 'repair');
  assert.equal(report.domains[1].domainId, 'cloud');
  assert.equal(report.domains[1].priority, 'verify');

  const plan = dailyPlan(state, testDay);
  const diagTasks = plan.tasks.filter(t => t.assessment);
  assert.deepEqual(diagTasks.slice(0, 2).map(t => t.domainId), ['ai', 'cloud']);
  assert.match(diagTasks[0].message, /阶段模考中.*答错 1 题/);
  assert.match(diagTasks[1].message, /阶段模考中.*尚未确定/);

  // Completing an independent fresh practice on 'ai' after the mini-mock clears that diagnosis item
  const aiQuestion = diagTasks[0].question;
  state.attempts.push({
    id: 'after-mock-ai',
    day: testDay,
    questionId: aiQuestion.id,
    topicId: aiQuestion.topicId,
    version: aiQuestion.version,
    groupId: aiQuestion.groupId,
    selected: aiQuestion.answer,
    correct: true,
    confidence: 'sure',
    seen: false,
    verified: true,
    delayed: false,
    reason: '已核对监控指标定义',
    cause: '',
    reasonApproved: true,
  });
  const updated = dailyPlan(state, testDay).tasks.filter(t => t.assessment);
  assert.equal(updated[0].domainId, 'cloud');
  assert(!updated.some(t => t.domainId === 'ai'));

  // Same-day baseline retake after mini-mock with higher completedOrder supersedes mini-mock
  const retake = createAssessment(state, testDay);
  state.assessments.push(retake);
  for (const id of retake.questionIds) {
    const q = assessmentQuestions.find(item => item.id === id);
    answerAssessment(retake, id, q.domainId === 'data' ? (q.answer + 1) % 4 : q.answer, 'sure', testDay);
  }
  retake.attemptCountAtCompletion = state.attempts.length;
  retake.noteCountAtCompletion = state.notes.length;
  retake.completedOrder = nextDiagnosticOrder(state);
  const afterRetake = dailyPlan(state, testDay).tasks.filter(t => t.assessment);
  assert.equal(afterRetake[0].domainId, 'data');
  assert.match(afterRetake[0].message, /摸底中/);
});
