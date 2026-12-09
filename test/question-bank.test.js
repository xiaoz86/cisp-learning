import test from 'node:test';
import assert from 'node:assert/strict';
import { domains, questions } from '../src/content.js';
import { importQuestions, questionBank, sourcePractice } from '../src/question-bank.js';
import { evidence, gradeAnswer, nextQuestion } from '../src/learning.js';
import { initialState, validateState } from '../src/state.js';

const example = {
  source: { id: 'test', name: '导入测试资料', year: 2026, version: '1', url: 'https://example.com/guide' },
  questions: [{
    id: 'q1', topicId: 'security-objectives', prompt: '哪项目标关心记录是否被不当改动？',
    options: ['保密性', '完整性', '可用性', '可移植性'], answer: 'B',
    explanation: '完整性要求防止数据被不当修改。',
  }],
};

test('a personal document reuses old answers, keeps its numbering and survives repeat imports', () => {
  const documentBank = {
    source: { type:'document', id:'word', name:'个人文档', version:'1' },
    questions: [
      { id:'1', existingId:'local:test:q1', domainId:'foundations', explanation:'文档补充说明。' },
      { ...example.questions[0], id:'2', topicId:'', domainId:'networks', reviewOnly:true, answer:null, referenceUrl:'https://example.com/ref' },
    ],
  };
  const old = importQuestions(JSON.stringify(example)).items;
  const combined = JSON.stringify([example, documentBank]);
  const updated = importQuestions(combined, old);
  assert.deepEqual([updated.added, updated.items.length], [1, 2]);
  assert.equal(old[0].alsoIn, undefined);
  const state = { ...initialState(), importedQuestions:updated.items };
  assert(validateState(state));
  state.attempts = [{ questionId:old[0].id }];
  assert.deepEqual(sourcePractice(state, 'word').map(row => [row.originalId, row.done]), [['1',true],['2',false]]);
  assert.equal(sourcePractice(state, 'networks', true)[0].question.domainId, 'networks');
  assert.equal(updated.items[1].year, null);
  assert.deepEqual(importQuestions(combined, updated.items).items, updated.items);
  assert.throws(() => importQuestions(JSON.stringify(documentBank)), /引用/);
  documentBank.questions[0].id = '2';
  assert.throws(() => importQuestions(JSON.stringify(documentBank), old), /冲突/);
});

test('original practice and retests are available across every knowledge domain', () => {
  for (const domain of domains) {
    assert(questions.some(q => q.domainId === domain.id && q.usage === 'practice'), domain.id);
    assert(questions.filter(q => q.domainId === domain.id && q.usage === 'retest').length >= 2, domain.id);
  }
});

test('local imports are deduplicated, selectable, and count toward mapped topic evidence', () => {
  const raw = JSON.stringify(example);
  const result = importQuestions(raw);
  const q = result.items[0];
  assert.deepEqual([result.added, result.skipped, q.answer], [1, 0, 1]);
  assert.equal(importQuestions(raw, result.items).skipped, 1);
  const state = { ...initialState(), importedQuestions: result.items };
  assert(validateState(state));
  const bank = questionBank(state);
  assert.equal(nextQuestion([], '2026-12-06', q.topicId, bank).question.id, q.id);
  const attempts = [{ id:'answer', day:'2026-12-06', questionId:q.id, version:q.version, selected:1 }];
  assert.equal(evidence(attempts, '2026-12-06', bank).find(row => row.topicId === q.topicId).correct, 1);
});

test('conflicts or invalid rows reject the full file and preserve existing imported questions', () => {
  const existing = importQuestions(JSON.stringify(example)).items;
  const changed = structuredClone(example);
  changed.questions[0].answer = 'A';
  assert.throws(() => importQuestions(JSON.stringify(changed), existing), /冲突/);
  changed.questions[0].topicId = 'unknown-topic';
  assert.throws(() => importQuestions(JSON.stringify(changed), existing), /格式有误/);
  assert.equal(existing[0].answer, 1);
  const previousState = initialState();
  delete previousState.importedQuestions;
  assert(validateState(previousState));
});

test('historical practice keeps its source year on import and in saved study data', () => {
  const oldBank = structuredClone(example);
  oldBank.source.year = 2022;
  const result = importQuestions(JSON.stringify(oldBank));
  assert.equal(result.items[0].year, 2022);
  assert(validateState({ ...initialState(), importedQuestions: result.items }));
  oldBank.source.year = '2022';
  assert.throws(() => importQuestions(JSON.stringify(oldBank)), /年份/);
});

test('a complete source retains reviewed items and supports multi-select and unknown answers', () => {
  const archive = structuredClone(example);
  archive.source.version = 'full';
  archive.questions[0].reviewOnly = true;
  archive.questions.push(
    { ...example.questions[0], id: 'q2', reviewOnly: true, answer: ['E', 'B'],
      options: ['一', '二', '三', '四', '五'] },
    { id: 'q3', reviewOnly: true, prompt: '历史资料', options: [], answer: null, explanation: '原页未公布答案。' },
  );
  const reviewed = importQuestions(JSON.stringify(example));
  const bundle = JSON.stringify([archive]);
  const imported = importQuestions(bundle, reviewed.items);
  assert.deepEqual([imported.added, imported.skipped, imported.items[0]], [2, 1, reviewed.items[0]]);
  assert.equal(importQuestions(bundle, imported.items).added, 0);
  const [, multi, unknown] = imported.items;
  const attempt = { id: 'source-attempt', questionId: multi.id, topicId: multi.topicId, version: multi.version,
    day: '2026-12-07', groupId: multi.groupId, selected: [4, 1], correct: true, confidence: '', cause: '',
    seen: false, verified: false, delayed: false, reason: '', reasonApproved: false };
  assert.equal(gradeAnswer(multi, attempt.selected, true), true);
  assert.equal(gradeAnswer(multi, [4], true), false);
  assert.equal(gradeAnswer(unknown, null, true), null);
  const state = { ...initialState(), importedQuestions: imported.items, attempts: [attempt] };
  assert(validateState(state));
  assert.deepEqual(sourcePractice(state, 'test').map(item => item.done), [false, true, false]);
  assert(!evidence(state.attempts, attempt.day, questionBank(state)).some(row => row.total > 0));
});
