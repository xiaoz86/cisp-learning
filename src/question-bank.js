import { domains, questions, topics } from './content.js';
import { externalQuestions } from './external-practice.js';
import { importedDomainId } from './question-domains.js';

const topicById = new Map(topics.map(topic => [topic.id, topic]));
const domainIds = new Set(domains.map(domain => domain.id));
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
    && (question.topicId ? question.domainId === topicById.get(question.topicId)?.domainId
      : question.domainId === '' || domainIds.has(question.domainId))
    && (question.sourceType === 'document' ? question.year === null && question.sourceUrl === ''
      : validYear(question.year) && httpsUrl(question.sourceUrl))
    && (question.alsoIn === undefined || (Array.isArray(question.alsoIn) && question.alsoIn.every(ref =>
      ref && keyPart(ref.sourceId) && keyPart(ref.originalId) && textField(ref.sourceLabel, 120)
        && (ref.domainId === undefined || domainIds.has(ref.domainId))
        && (ref.explanation === undefined || textField(ref.explanation, 2500)))))
    && (question.referenceUrl === undefined || httpsUrl(question.referenceUrl))
    && textField(question.version, 60) && textField(question.sourceLabel, 120))
    && new Set(items.map(question => question.id)).size === items.length;
}

export function questionBank(state) {
  return [...(state.importedQuestions ?? []), ...questions, ...externalQuestions];
}

export function sourcePractice(state, sourceId, byDomain = false) {
  const answered = new Set(state.attempts.map(item => item.questionId));
  const rows = [];
  for (const question of state.importedQuestions ?? []) {
    const entry = byDomain || question.sourceId === sourceId ? question
      : question.alsoIn?.find(ref => ref.sourceId === sourceId);
    if (!entry || (byDomain && importedDomainId(question) !== sourceId)) continue;
    rows.push({ question, originalId: entry.originalId, done: answered.has(question.id) });
  }
  return rows.sort((a, b) => a.originalId.localeCompare(b.originalId, undefined, { numeric: true }));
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
  const documentSource = source?.type === 'document';
  if (!source || (documentSource ? source.year != null || source.url != null : !validYear(source.year) || !httpsUrl(source.url))
      || !keyPart(source.id) || !textField(source.name, 120) || !textField(source.version, 60)
      || !Array.isArray(bank.questions) || bank.questions.length === 0) {
    throw new Error('请按模板填写题源名称、四位年份、版本、链接和题目。');
  }
  const merged = new Map(existing.map(question => [question.id, question]));
  const slots = new Map();
  for (const question of existing) {
    if (question.sourceId === source.id) slots.set(question.originalId, question.id);
    for (const ref of question.alsoIn ?? []) if (ref.sourceId === source.id) slots.set(ref.originalId, question.id);
  }
  let added = 0;
  for (const [index, entry] of bank.questions.entries()) {
    const originalId = entry?.id;
    const targetId = entry?.existingId ?? `local:${source.id}:${originalId}`;
    if (slots.has(originalId) && slots.get(originalId) !== targetId) throw new Error(`题号 ${originalId} 与已保存内容冲突。`);
    slots.set(originalId, targetId);
    if (entry?.existingId !== undefined) {
      const target = merged.get(targetId);
      if (!documentSource || !keyPart(originalId) || !target || target.sourceId === source.id
          || (entry.domainId !== undefined && !domainIds.has(entry.domainId))
          || (entry.explanation !== undefined && !textField(entry.explanation, 2500)))
        throw new Error(`第 ${index + 1} 题引用的已有题目无效，请导入完整题库。`);
      const ref = target.alsoIn?.find(item => item.sourceId === source.id);
      const membership = { sourceId: source.id, sourceLabel: source.name.trim(), originalId,
        ...(entry.domainId && { domainId: entry.domainId }), ...(entry.explanation && { explanation: entry.explanation.trim() }) };
      if (ref && Object.keys(membership).some(key => ref[key] !== membership[key])) throw new Error(`题号 ${originalId} 引用冲突。`);
      if (!ref) merged.set(targetId, { ...target, alsoIn: [...(target.alsoIn ?? []), membership] });
      continue;
    }
    const originalGroup = entry?.group ?? originalId;
    const verified = entry?.reviewOnly !== true;
    const topicId = entry?.topicId ?? '';
    const rawAnswer = entry?.answer;
    const answer = rawAnswer === null ? null : Array.isArray(rawAnswer)
      ? rawAnswer.map(answerIndex).sort((a, b) => a - b) : answerIndex(rawAnswer);
    const usage = entry?.usage ?? 'practice';
    const sourceUrl = documentSource ? '' : entry?.url ?? source.url;
    const domainId = topicById.get(topicId)?.domainId ?? entry?.domainId ?? '';
    if (!keyPart(originalId) || !keyPart(originalGroup) || (entry.referenceUrl !== undefined && !httpsUrl(entry.referenceUrl))
        || (!documentSource && !httpsUrl(sourceUrl)) || (entry?.domainId !== undefined
          && (!domainIds.has(entry.domainId) || entry.domainId !== domainId))
        || !validContent({ ...entry, topicId, answer, usage, verified })) {
      throw new Error(`第 ${index + 1} 题格式有误，请核对题号、考点、选项、答案和解析。`);
    }
    const question = {
      id: `local:${source.id}:${originalId}`, groupId: `local:${source.id}:${originalGroup}`,
      originalId, originalGroup, sourceId: source.id, topicId,
      domainId, usage,
      prompt: entry.prompt.trim(), options: entry.options.map(option => option.trim()), answer,
      explanation: entry.explanation.trim(), sourceUrl, sourceLabel: source.name.trim(),
      version: source.version.trim(), year: source.year ?? null, verified,
      ...(documentSource ? { sourceType: 'document' } : {}),
      ...(entry.referenceUrl && { referenceUrl: entry.referenceUrl }),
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
