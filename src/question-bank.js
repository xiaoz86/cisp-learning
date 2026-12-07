import { questions, topics } from './content.js';
import { externalQuestions } from './external-practice.js';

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
  return topicById.has(question.topicId) && textField(question.prompt, 2500)
    && Array.isArray(question.options) && question.options.length === 4
    && question.options.every(option => textField(option, 650))
    && new Set(question.options.map(option => option.trim())).size === 4
    && Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4
    && textField(question.explanation, 2500) && ['practice', 'retest'].includes(question.usage);
}

export function validImportedQuestions(items) {
  return Array.isArray(items) && items.every(question => question && validContent(question)
    && question.id === `local:${question.sourceId}:${question.originalId}`
    && question.groupId === `local:${question.sourceId}:${question.originalGroup}`
    && keyPart(question.sourceId) && keyPart(question.originalId) && keyPart(question.originalGroup)
    && question.domainId === topicById.get(question.topicId).domainId
    && question.verified === true && validYear(question.year)
    && textField(question.version, 60) && httpsUrl(question.sourceUrl) && textField(question.sourceLabel, 120))
    && new Set(items.map(question => question.id)).size === items.length;
}

export function questionBank(state) {
  return [...(state.importedQuestions ?? []), ...questions, ...externalQuestions];
}

export function importQuestions(text, existing = []) {
  let bank;
  try {
    bank = JSON.parse(text);
  } catch {
    throw new Error('请选择有效的 JSON 题库文件。');
  }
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
    const answer = typeof entry?.answer === 'string' ? ['A', 'B', 'C', 'D'].indexOf(entry.answer.trim().toUpperCase()) : -1;
    const usage = entry?.usage ?? 'practice';
    if (!keyPart(originalId) || !keyPart(originalGroup)
        || !validContent({ ...entry, answer, usage })) {
      throw new Error(`第 ${index + 1} 题格式有误，请核对题号、考点、选项、答案和解析。`);
    }
    const question = {
      id: `local:${source.id}:${originalId}`, groupId: `local:${source.id}:${originalGroup}`,
      originalId, originalGroup, sourceId: source.id, topicId: entry.topicId,
      domainId: topicById.get(entry.topicId).domainId, usage,
      prompt: entry.prompt.trim(), options: entry.options.map(option => option.trim()), answer,
      explanation: entry.explanation.trim(), sourceUrl: source.url, sourceLabel: source.name.trim(),
      version: source.version.trim(), year: source.year, verified: true,
    };
    const previous = merged.get(question.id);
    if (previous) {
      if (Object.keys(question).some(key => key === 'options'
        ? question.options.some((option, i) => option !== previous.options[i]) : question[key] !== previous[key])) {
        throw new Error(`题号 ${originalId} 与已保存内容冲突。若为新版本，请使用新的题源编号。`);
      }
      continue;
    }
    merged.set(question.id, question);
    added++;
  }
  return { items: [...merged.values()], added, skipped: bank.questions.length - added };
}
