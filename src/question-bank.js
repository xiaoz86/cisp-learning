import { questions, topics } from './content.js';
import { externalQuestions } from './external-practice.js';
import { importedDomainId } from './question-domains.js';

const topicById = new Map(topics.map(topic => [topic.id, topic]));
const keyPart = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(value);
const textField = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const validYear = value => Number.isInteger(value) && value >= 1000 && value <= 9999;

function httpsUrl(value) {
  if (!textField(value, 500)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validContent(question) {
  return textField(question.prompt, 2500)
    && Array.isArray(question.options)
    && question.options.every(option => textField(option, 650))
    && textField(question.explanation, 2500)
    && (question.verified ? topicById.has(question.topicId) && question.options.length === 4
      && new Set(question.options.map(option => option.trim())).size === 4
      && Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4
      && ['practice', 'retest'].includes(question.usage)
      : question.verified === false && (question.topicId === '' || topicById.has(question.topicId))
      && question.usage === 'practice' && question.options.length <= 26
      && (question.answer === null || validSelection(question.answer, question.options.length)));
}

export function validSelection(value, limit) {
  const choices = Array.isArray(value) ? value : [value];
  return choices.length > 0 && new Set(choices).size === choices.length
    && choices.every(index => Number.isInteger(index) && index >= 0 && index < limit);
}

export function validImportedQuestions(items) {
  return Array.isArray(items) && items.every(question => question && validContent(question)
    && question.id === `local:${question.sourceId}:${question.originalId}`
    && question.groupId === `local:${question.sourceId}:${question.originalGroup}`
    && keyPart(question.sourceId) && keyPart(question.originalId) && keyPart(question.originalGroup)
    && question.domainId === (topicById.get(question.topicId)?.domainId ?? '')
    && validYear(question.year)
    && textField(question.version, 60) && httpsUrl(question.sourceUrl) && textField(question.sourceLabel, 120))
    && new Set(items.map(question => question.id)).size === items.length;
}

export function questionBank(state) {
  return [...(state.importedQuestions ?? []), ...questions, ...externalQuestions];
}

export function sourcePractice(state, sourceId, byDomain = false) {
  const answered = new Set(state.attempts.map(item => item.questionId));
  return (state.importedQuestions ?? []).filter(q => (byDomain ? importedDomainId(q) : q.sourceId) === sourceId)
    .sort((a, b) => a.originalId.localeCompare(b.originalId, undefined, { numeric: true }))
    .map(question => ({ question, done: answered.has(question.id) }));
}

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const answerIndex = value => typeof value === 'string' ? letters.indexOf(value.trim().toUpperCase()) : -1;

export function importQuestions(text, existing = []) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error('请选择有效的 JSON 题库文件。');
  }
  const banks = Array.isArray(payload) ? payload : [payload];
  if (banks.length === 0) throw new Error('题库文件未包含题目。');
  let result = { items: existing, added: 0, skipped: 0 };
  for (const bank of banks) {
    const imported = importBank(bank, result.items);
    result = { items: imported.items, added: result.added + imported.added, skipped: result.skipped + imported.skipped };
  }
  return result;
}

function importBank(bank, existing) {
  const source = bank?.source;
  if (!source || !validYear(source.year) || !keyPart(source.id) || !textField(source.name, 120)
      || !textField(source.version, 60) || !httpsUrl(source.url)
      || !Array.isArray(bank.questions) || bank.questions.length === 0) {
    throw new Error('请按模板填写题源名称、四位年份、版本、链接和题目。');
  }
  const merged = new Map(existing.map(question => [question.id, question]));
  let added = 0;
  for (const [index, entry] of bank.questions.entries()) {
    const originalId = entry?.id;
    const originalGroup = entry?.group ?? originalId;
    const verified = entry?.reviewOnly !== true;
    const topicId = entry?.topicId ?? '';
    const rawAnswer = entry?.answer;
    const answer = rawAnswer === null ? null : Array.isArray(rawAnswer)
      ? rawAnswer.map(answerIndex).sort((a, b) => a - b) : answerIndex(rawAnswer);
    const usage = entry?.usage ?? 'practice';
    const sourceUrl = entry?.url ?? source.url;
    if (!keyPart(originalId) || !keyPart(originalGroup)
        || !httpsUrl(sourceUrl) || !validContent({ ...entry, topicId, answer, usage, verified })) {
      throw new Error(`第 ${index + 1} 题格式有误，请核对题号、考点、选项、答案和解析。`);
    }
    const question = {
      id: `local:${source.id}:${originalId}`, groupId: `local:${source.id}:${originalGroup}`,
      originalId, originalGroup, sourceId: source.id, topicId,
      domainId: topicById.get(topicId)?.domainId ?? '', usage,
      prompt: entry.prompt.trim(), options: entry.options.map(option => option.trim()), answer,
      explanation: entry.explanation.trim(), sourceUrl, sourceLabel: source.name.trim(),
      version: source.version.trim(), year: source.year, verified,
    };
    const previous = merged.get(question.id);
    if (previous) {
      // A full source adds new items without replacing an already reviewed edition.
      if (!verified && previous.verified) continue;
      if (Object.keys(question).some(key => ['options', 'answer'].includes(key)
        ? JSON.stringify(question[key]) !== JSON.stringify(previous[key]) : question[key] !== previous[key])) {
        throw new Error(`题号 ${originalId} 与已保存内容冲突。若为新版本，请使用新的题源编号。`);
      }
      continue;
    }
    merged.set(question.id, question);
    added++;
  }
  return { items: [...merged.values()], added, skipped: bank.questions.length - added };
}
