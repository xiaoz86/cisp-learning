import test from 'node:test';
import assert from 'node:assert/strict';
import { domains, questions } from '../src/content.js';
import { importQuestions, questionBank } from '../src/question-bank.js';
import { evidence, nextQuestion } from '../src/learning.js';
import { initialState, validateState } from '../src/state.js';

const example = {
  source: { id: 'test', name: '导入测试资料', year: 2026, version: '1', url: 'https://example.com/guide' },
  questions: [{
    id: 'q1', topicId: 'security-objectives', prompt: '哪项目标关心记录是否被不当改动？',
    options: ['保密性', '完整性', '可用性', '可移植性'], answer: 'B',
    explanation: '完整性要求防止数据被不当修改。',
  }],
};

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
