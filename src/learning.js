import { questions, topics } from './content.js'

export const causeLabels = { concept: '概念混淆', constraint: '漏读限定', order: '优先级错误', other: '其他' }
const topicIds = new Set(topics.map(topic => topic.id))

export function dayKey(date = new Date()) {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date
  const value = new Date(date)
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-')
}

export function addDays(day, count) {
  const value = new Date(day + 'T12:00:00Z')
  value.setUTCDate(value.getUTCDate() + count)
  return value.toISOString().slice(0, 10)
}

export function gradeAnswer(question, selected, checkSourceAnswer = false) {
  if (!question || (!question.verified && !checkSourceAnswer)) return null
  if (Array.isArray(question?.answer)) {
    if (!Array.isArray(selected)) return null
    return question.answer.length === selected.length && question.answer.every(index => selected.includes(index))
  }
  if (question?.answer === null) return null
  if (!Number.isInteger(question.answer) || !Number.isInteger(selected) ||
      selected < 0 || selected >= question.options.length || question.answer < 0 || question.answer >= question.options.length) return null
  return selected === question.answer
}

export function answerText(question, answer) {
  return (Array.isArray(answer) ? answer : [answer])
    .map(index => question.options[index]).filter(Boolean).join('、') || '未选择'
}

export function referenceAnswerText(question) {
  return question.answer === null ? '题源未提供可核对的答案' : answerText(question, question.answer)
}

// Classify in lifetime order before selecting a reporting window. Even an unscored
// encounter makes later attempts on that same question group unsuitable as new evidence.
export function classify(attempts, asOf, bank) {
  const questionById = new Map(bank.map(question => [question.id, question]))
  const seenGroups = new Set()
  const submissions = new Set()
  const records = []
  const timeline = attempts.filter(a => a.day && a.day <= asOf).sort((a, b) => a.day.localeCompare(b.day))
  for (const a of timeline) {
    if (submissions.has(a.id)) continue
    submissions.add(a.id)
    const question = questionById.get(a.questionId)
    const topicId = question?.topicId ?? a.topicId
    const groupId = question?.groupId ?? a.groupId
    const repeated = a.seen === true || seenGroups.has(groupId)
    if (groupId) seenGroups.add(groupId)
    const correct = question ? gradeAnswer(question, a.selected) : a.correct
    const verifiable = question ? question.verified : a.verified === true && a.seen === false && a.source && a.ref
    const sameVersion = !question || !a.version || a.version === question.version
    if (!topicIds.has(topicId) || !groupId || !verifiable || a.verified === false || !sameVersion || typeof correct !== 'boolean') continue
    records.push({ ...a, topicId, groupId, correct, repeated, delayed: question?.usage === 'retest' || a.delayed === true })
  }
  return { records, seenGroups }
}

function totals(records) {
  const first = records.filter(a => !a.repeated)
  const delayed = first.filter(a => a.delayed)
  const correct = first.filter(a => a.correct).length
  return {
    total: first.length, correct, wrong: first.length - correct,
    guessed: first.filter(a => a.correct && a.confidence === 'guess').length,
    repeats: records.length - first.length, delayedTotal: delayed.length,
    delayedCorrect: delayed.filter(a => a.correct).length,
  }
}

function summarizeTopic(topicId, records, asOf) {
  const stats = totals(records)
  let status = stats.total === 0 ? 'unseen' : stats.total < 2 ? 'insufficient' : 'observing'
  let cause = '', triggerDay = null, dueDay = null, improvedDay = null
  let evidenceIds = [], retestIds = [], passIds = [], recent = []
  // Only new groups may open, close, or reopen an intervention.
  for (const a of records.filter(row => !row.repeated)) {
    recent = [...recent.slice(-4), a]
    if (status === 'candidate') {
      if (!a.delayed || a.day < dueDay) continue
      retestIds.push(a.id)
      const explained = a.reasonApproved === true && typeof a.reason === 'string' && a.reason.trim()
      if (a.correct && explained && a.confidence !== 'guess') {
        passIds.push(a.id)
        if (passIds.length === 2) {
          status = 'improved'
          improvedDay = a.day
          dueDay = null
          recent = []
        } else {
          dueDay = addDays(a.day, 3)
        }
      } else {
        // A failed verification sends the learner back to the material; collect
        // two fresh, explained successes after the failed verification.
        passIds = []
        dueDay = addDays(a.day, 1)
      }
      continue
    }
    if (a.correct || !Object.hasOwn(causeLabels, a.cause) || a.cause === 'other') continue
    const sameErrors = recent.filter(row => !row.correct && row.cause === a.cause)
    if (status === 'improved' && cause === a.cause) {
      status = 'observing'
      improvedDay = null
      triggerDay = null
      evidenceIds = [a.id]
      retestIds = []
      passIds = []
    }
    if (sameErrors.length < 2) continue
    status = 'candidate'
    cause = a.cause
    triggerDay = a.day
    dueDay = addDays(a.day, 1)
    improvedDay = null
    evidenceIds = sameErrors.map(row => row.id)
    retestIds = []
    passIds = []
  }
  const first = records.filter(a => !a.repeated)
  return {
    topicId, status, ...stats, cause, triggerDay, dueDay, improvedDay, evidenceIds, retestIds,
    reviewsPassed: passIds.length, overdue: Boolean(dueDay && dueDay < asOf),
    confidentErrors: first.filter(a => evidenceIds.includes(a.id) && a.confidence === 'sure').length,
    reasonPending: first.some(a => a.correct && a.confidence === 'guess' && !a.reasonApproved),
  }
}

function allEvidence(records, asOf) {
  return topics.map(topic => summarizeTopic(topic.id, records.filter(a => a.topicId === topic.id), asOf))
}

export function evidence(attempts, asOf = dayKey(), bank = questions) {
  return allEvidence(classify(attempts, asOf, bank).records, asOf)
}

function priorities(rows, asOf) {
  return rows.filter(row => row.status === 'candidate').sort((a, b) =>
    Number(b.dueDay <= asOf) - Number(a.dueDay <= asOf) ||
    b.confidentErrors - a.confidentErrors ||
    b.evidenceIds.length - a.evidenceIds.length ||
    a.dueDay.localeCompare(b.dueDay)).slice(0, 2)
}

export function nextQuestion(attempts, asOf = dayKey(), topicId = null, bank = questions) {
  const { records, seenGroups } = classify(attempts, asOf, bank)
  const rows = allEvidence(records, asOf).filter(t => !topicId || t.topicId === topicId)
  const fresh = bank.filter(q => q.verified && !seenGroups.has(q.groupId) && (!topicId || q.topicId === topicId))
  const due = priorities(rows, asOf).filter(row => row.dueDay <= asOf)
  for (const row of due) {
    const question = fresh.find(q => q.usage === 'retest' && q.topicId === row.topicId)
    if (question) return { question, kind: 'retest', topicId: row.topicId, message: '到期复测 · 使用独立新题验证解释' }
  }
  for (const row of [...rows].sort((a, b) => a.total - b.total)) {
    const question = fresh.find(q => q.usage === 'practice' && q.topicId === row.topicId)
    if (question) return { question, kind: 'practice', topicId: row.topicId,
      message: due.length ? '到期专项缺少独立题，保留待办。本题为常规练习。' : '首次接触 · 请按自己的判断作答' }
  }
  return { question: null, kind: 'empty', topicId: topicId ?? due[0]?.topicId ?? null,
    message: due.length ? '独立复测题已用尽。读一次依据并闭卷复述，专项保留待验证。' : '当前未见训练题已完成。可复盘原题、登记外部练习或在到期后完成保留题。' }
}

export function weeklyReport(attempts, asOf = dayKey(), bank = questions) {
  const start = addDays(asOf, -6)
  const { records } = classify(attempts, asOf, bank)
  const current = allEvidence(records, asOf)
  const week = records.filter(a => a.day >= start)
  return { start, end: asOf, ...totals(week), priorities: priorities(current, asOf),
    improved: current.filter(row => row.improvedDay && row.improvedDay >= start),
    topics: current.map(row => ({ ...row, ...totals(week.filter(a => a.topicId === row.topicId)) })),
  }
}

export function reviewGuidance(question, attempt = {}) {
  const prompt = '哪一句题干决定了你的选择？写出该条件和最接近的另一选项为何不适用。'
  const tasks = {
    concept: '读材料中的两个概念，各写一句定义；换一个场景再做区分。',
    constraint: '圈出题干限制的对象和限定词，复述约束后再比较两个选项。',
    order: '列出必要前提及业务影响，解释为什么当前选项应当先做。',
    other: '对照依据重写一句判断理由，再核对当时选项的适用条件。',
  }
  return { prompt, example: attempt.reason?.trim() ? question?.explanation ?? '' : '',
    task: tasks[attempt.cause] ?? tasks.other, sourceUrl: question?.sourceUrl ?? '', sourceLabel: question?.sourceLabel ?? '' }
}
