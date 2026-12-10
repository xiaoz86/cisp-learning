import { domains, questions, topics } from './content.js';
import { externalQuestions } from './external-practice.js';
import { importedDomainId } from './question-domains.js';
import { localDay } from './assessment.js';
import { dayKey } from './learning.js';
import { miniMockQuestions } from './mini-mock-questions.js';

export const MINI_MOCK_INTERVAL = 21;
export const MINI_MOCK_PER_DOMAIN = 2;
export const MINI_MOCK_TOTAL = domains.length * MINI_MOCK_PER_DOMAIN;
export { miniMockQuestions };

const topicById = new Map(topics.map(t => [t.id, t]));
const domainTopics = new Map(domains.map(d => [d.id, topics.filter(t => t.domainId === d.id)]));
const confidenceLevels = ['sure', 'unsure', 'guess'];

function isSingleFourChoice(q) {
  return Boolean(q && Array.isArray(q.options) && q.options.length === 4
    && q.options.every(o => typeof o === 'string' && o.trim().length > 0)
    && new Set(q.options.map(o => o.trim())).size === 4
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4
    && typeof q.prompt === 'string' && q.prompt.trim().length > 0
    && typeof q.explanation === 'string' && q.explanation.trim().length > 0);
}

function resolveTopicId(question, domainId) {
  const existing = topicById.get(question?.topicId);
  if (existing && existing.domainId === domainId) return existing.id;
  if (domainId === 'continuity') {
    return /RPO|RTO|恢复点|恢复时间/i.test(question?.prompt ?? '') ? 'recovery-objectives' : 'impact-analysis';
  }
  return domainTopics.get(domainId)?.[0]?.id ?? '';
}

function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const previous = copy[i];
    copy[i] = copy[j];
    copy[j] = previous;
  }
  return copy;
}

export function practiceDays(state, asOf = dayKey()) {
  const days = new Set();
  for (const attempt of state?.attempts ?? []) {
    if (localDay(attempt?.day) && (!asOf || attempt.day <= asOf)) {
      days.add(attempt.day);
    }
  }
  return [...days].sort();
}

export function miniMockStatus(state, asOf = dayKey()) {
  const days = practiceDays(state, asOf);
  const totalDays = days.length;
  const sessions = state?.miniMocks ?? [];
  const active = sessions.find(s => s.completedDay === null) ?? null;
  const completed = sessions.filter(s => s.completedDay !== null);
  const latestCompleted = completed.at(-1) ?? null;
  const reachedMilestone = Math.floor(totalDays / MINI_MOCK_INTERVAL) * MINI_MOCK_INTERVAL;
  const lastMilestone = latestCompleted?.milestone ?? 0;
  const unlocked = !active && reachedMilestone >= MINI_MOCK_INTERVAL && reachedMilestone > lastMilestone;
  const unlockedMilestone = unlocked ? reachedMilestone : null;
  const baseMilestone = Math.max(reachedMilestone, lastMilestone);
  const nextMilestone = unlocked ? reachedMilestone : active ? active.milestone : baseMilestone + MINI_MOCK_INTERVAL;
  const cycleDays = unlocked || active ? MINI_MOCK_INTERVAL : Math.max(0, totalDays - baseMilestone);
  const remainingDays = unlocked || active ? 0 : Math.max(1, nextMilestone - totalDays);
  const nextCycle = nextMilestone / MINI_MOCK_INTERVAL;
  return {
    totalDays, days, active, completed, latestCompleted,
    unlocked, unlockedMilestone, nextMilestone, nextCycle, cycleDays, remainingDays,
    interval: MINI_MOCK_INTERVAL,
  };
}

function toSnapshotItem(question, domainId, reused) {
  const topicId = resolveTopicId(question, domainId);
  const topic = topicById.get(topicId);
  const sourceLabel = String(question.sourceLabel || question.origin || topic?.sourceLabel || '阶段模考').trim();
  const sourceUrl = /^https:\/\//.test(question.sourceUrl ?? '') ? question.sourceUrl : (topic?.sourceUrl ?? '');
  return {
    id: String(question.id),
    groupId: String(question.groupId || question.id),
    domainId,
    topicId,
    prompt: question.prompt.trim(),
    options: question.options.map(o => o.trim()),
    answer: question.answer,
    explanation: question.explanation.trim(),
    sourceLabel,
    sourceUrl,
    reused: Boolean(reused),
  };
}

export function createMiniMock(state, day) {
  if (!localDay(day)) throw new Error('模考日期无效。');
  const status = miniMockStatus(state, day);
  if (status.active) throw new Error('请继续当前阶段小模考。');
  if (!status.unlocked) throw new Error(`累计练习满 ${status.nextMilestone} 天后开启下一期小模考。`);

  const attemptedIds = new Set();
  const attemptedGroups = new Set();
  for (const attempt of state?.attempts ?? []) {
    if (attempt?.questionId) attemptedIds.add(attempt.questionId);
    if (attempt?.groupId) attemptedGroups.add(attempt.groupId);
  }
  const mockCounts = new Map();
  for (const session of state?.miniMocks ?? []) {
    for (const item of session?.items ?? []) {
      if (item?.id) mockCounts.set(item.id, (mockCounts.get(item.id) ?? 0) + 1);
      if (item?.groupId) mockCounts.set(item.groupId, (mockCounts.get(item.groupId) ?? 0) + 1);
    }
  }

  const domainPools = domains.map(domain => {
    const raw = [
      ...miniMockQuestions.filter(q => q.domainId === domain.id).map(q => ({ q, tier: 0 })),
      ...(state?.importedQuestions ?? [])
        .filter(q => q.usage !== 'retest' && importedDomainId(q) === domain.id && isSingleFourChoice(q))
        .map(q => ({ q, tier: q.verified ? 0 : 1 })),
      ...[...questions, ...externalQuestions]
        .filter(q => q.domainId === domain.id && q.usage === 'practice' && isSingleFourChoice(q))
        .map(q => ({ q, tier: 2 })),
    ];

    const seenIds = new Set();
    const seenGroups = new Set();
    const seenPrompts = new Set();
    const unique = [];
    for (const entry of shuffled(raw)) {
      const id = String(entry.q.id);
      const groupId = String(entry.q.groupId || entry.q.id);
      const promptKey = entry.q.prompt.trim();
      if (seenIds.has(id) || seenGroups.has(groupId) || seenPrompts.has(promptKey)) continue;
      seenIds.add(id);
      seenGroups.add(groupId);
      seenPrompts.add(promptKey);
      const mockUsed = Math.max(mockCounts.get(id) ?? 0, mockCounts.get(groupId) ?? 0);
      const attempted = attemptedIds.has(id) || attemptedGroups.has(groupId);
      unique.push({ ...entry, mockUsed, attempted });
    }

    unique.sort((a, b) => {
      const groupA = a.mockUsed === 0 ? (a.attempted ? 1 : 0) : 2;
      const groupB = b.mockUsed === 0 ? (b.attempted ? 1 : 0) : 2;
      if (groupA !== groupB) return groupA - groupB;
      if (groupA === 2 && a.mockUsed !== b.mockUsed) return a.mockUsed - b.mockUsed;
      return a.tier - b.tier;
    });

    if (unique.length < MINI_MOCK_PER_DOMAIN) {
      throw new Error(`知识域 ${domain.name} 可用模考题不足。`);
    }
    return unique.slice(0, MINI_MOCK_PER_DOMAIN).map(entry =>
      toSnapshotItem(entry.q, domain.id, entry.mockUsed > 0 || entry.attempted)
    );
  });

  const items = [];
  for (let round = 0; round < MINI_MOCK_PER_DOMAIN; round++) {
    for (const pool of shuffled(domainPools)) items.push(pool[round]);
  }

  return {
    id: crypto.randomUUID(),
    milestone: status.unlockedMilestone,
    startedDay: day,
    completedDay: null,
    items,
    answers: [],
  };
}

export function answerMiniMock(session, questionId, selected, confidence, day) {
  if (session.completedDay !== null || session.items[session.answers.length]?.id !== questionId) {
    throw new Error('本题已提交或不是当前题目。');
  }
  if (!localDay(day) || day < session.startedDay || !Number.isInteger(selected) || selected < 0 || selected >= 4
      || !confidenceLevels.includes(confidence)) {
    throw new Error('请检查作答日期、选项和答题信心。');
  }
  session.answers.push({ questionId, selected, confidence });
  if (session.answers.length === session.items.length) session.completedDay = day;
  return session;
}

export function validMiniMock(session) {
  if (!session || typeof session.id !== 'string' || !session.id.trim() || !localDay(session.startedDay)) return false;
  if (!Number.isInteger(session.milestone) || session.milestone < MINI_MOCK_INTERVAL || session.milestone % MINI_MOCK_INTERVAL !== 0) {
    return false;
  }
  if (!Array.isArray(session.items) || session.items.length !== MINI_MOCK_TOTAL) return false;
  if (new Set(session.items.map(i => i?.id)).size !== MINI_MOCK_TOTAL) return false;

  const counts = new Map();
  for (const item of session.items) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) return false;
    if (item.groupId !== undefined && (typeof item.groupId !== 'string' || !item.groupId.trim())) return false;
    if (item.reused !== undefined && typeof item.reused !== 'boolean') return false;
    const topic = topicById.get(item.topicId);
    if (!topic || topic.domainId !== item.domainId) return false;
    if (!isSingleFourChoice(item)) return false;
    if (typeof item.sourceLabel !== 'string') return false;
    if (item.sourceUrl !== '' && !/^https:\/\//.test(item.sourceUrl)) return false;
    counts.set(item.domainId, (counts.get(item.domainId) ?? 0) + 1);
  }
  if (!domains.every(d => counts.get(d.id) === MINI_MOCK_PER_DOMAIN)) return false;

  if (!Array.isArray(session.answers) || session.answers.length > MINI_MOCK_TOTAL) return false;
  if (!session.answers.every((answer, i) => answer?.questionId === session.items[i].id
      && Number.isInteger(answer.selected) && answer.selected >= 0 && answer.selected < 4
      && confidenceLevels.includes(answer.confidence))) {
    return false;
  }
  if (session.completedOrder !== undefined && (session.completedDay === null || !Number.isInteger(session.completedOrder) || session.completedOrder <= 0)) {
    return false;
  }
  if (session.answers.length === MINI_MOCK_TOTAL) {
    return localDay(session.completedDay) && session.completedDay >= session.startedDay;
  }
  return session.completedDay === null;
}

function prioritize(a, b) {
  return b.wrong - a.wrong || b.sureWrong - a.sureWrong || b.uncertain - a.uncertain;
}

export function miniMockReport(session) {
  if (!session?.completedDay) return null;
  const itemById = new Map(session.items.map(item => [item.id, item]));
  const breakdown = domains.map(({ id: domainId }) => {
    const answers = session.answers.filter(a => itemById.get(a.questionId)?.domainId === domainId);
    const counters = { wrong: 0, sureWrong: 0, uncertain: 0 };
    const topicMap = new Map();
    for (const answer of answers) {
      const question = itemById.get(answer.questionId);
      const wrong = answer.selected !== question.answer;
      if (!wrong && answer.confidence === 'sure') continue;
      const id = question.topicId;
      const topic = topicMap.get(id) ?? { id, wrong: 0, sureWrong: 0, uncertain: 0 };
      for (const row of [counters, topic]) {
        if (wrong) {
          row.wrong++;
          if (answer.confidence === 'sure') row.sureWrong++;
        } else {
          row.uncertain++;
        }
      }
      topicMap.set(id, topic);
    }
    const topicStats = [...topicMap.values()].sort(prioritize);
    return {
      domainId,
      total: answers.length,
      correct: answers.length - counters.wrong,
      ...counters,
      priority: counters.wrong ? 'repair' : counters.uncertain ? 'verify' : 'maintain',
      topicStats,
      topicIds: topicStats.map(topic => topic.id),
    };
  }).sort(prioritize);

  return {
    total: session.answers.length,
    correct: breakdown.reduce((sum, row) => sum + row.correct, 0),
    milestone: session.milestone,
    cycle: session.milestone / MINI_MOCK_INTERVAL,
    reusedCount: session.items.filter(item => item.reused).length,
    domains: breakdown,
  };
}
