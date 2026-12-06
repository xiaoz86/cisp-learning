import { topics } from './content.js'
import { addDays, classify, dayKey, evidence } from './learning.js'
import { questionBank } from './question-bank.js'

const intervals = [3, 7, 14, 30]

function reviewDates(records) {
  const schedule = new Map()
  for (const attempt of records) {
    const last = schedule.get(attempt.topicId)
    const failed = !attempt.correct || attempt.confidence === 'guess'
    const explained = attempt.reasonApproved && Boolean(attempt.reason?.trim())
    if (!failed && (attempt.repeated || (last && attempt.day < last.dueDay))) continue

    // A repeated error can trigger practice. Only explained first answers advance the interval.
    let streak = last?.streak ?? 0
    if (!attempt.repeated) {
      if (failed) streak = 0
      else if (explained) streak = Math.min(streak + 1, intervals.length)
    }
    const intervalDays = failed || !explained ? 1 : intervals[streak - 1]
    let reason = 'explained'
    if (!attempt.correct) reason = 'wrong'
    else if (attempt.confidence === 'guess') reason = 'guessed'
    else if (!explained) reason = 'unexplained'
    schedule.set(attempt.topicId, {
      topicId: attempt.topicId, streak, intervalDays, dueDay: addDays(attempt.day, intervalDays),
      lastDay: attempt.day, reason, evidenceIds: [attempt.id],
    })
  }
  return schedule
}

function reasonText(reason) {
  return {
    wrong: '上次在这个考点答错了，换一道题检查判断依据。',
    guessed: '上次靠猜选对了，换一个场景解释选择理由。',
    unexplained: '上次答对后尚未核实理由，今天补一次独立检验。',
    explained: '已到间隔复习日，请闭卷判断并写出依据。',
    candidate: '专项复测到期，用独立保留题验证上次纠偏结果。',
  }[reason]
}

/**
 * Plan the remainder of one local calendar day. The optional domainId narrows the
 * tasks and schedule; time already spent today is shared across all domains.
 */
export function dailyPlan(state, asOf = dayKey(), bank = questionBank(state), domainId = null) {
  const { records, seenGroups } = classify(state.attempts, asOf, bank)
  const dates = reviewDates(records)
  const formal = new Map(evidence(state.attempts, asOf, bank).map(row => [row.topicId, row]))
  const latestNotes = new Map()
  const recalledToday = new Set()
  let recallMinutes = 0
  for (const note of state.notes) {
    if (note.day === asOf && note.kind === 'recall' && note.text?.trim()) {
      recalledToday.add(note.topicId)
      recallMinutes += Number.isFinite(note.minutes) && note.minutes > 0 ? note.minutes : 3
    }
    if (note.day <= asOf && (!latestNotes.has(note.topicId) || latestNotes.get(note.topicId).day <= note.day)) {
      latestNotes.set(note.topicId, note)
    }
  }
  const schedule = []
  const candidates = []
  for (const topic of topics) {
    if (domainId && domainId !== 'all' && topic.domainId !== domainId) continue
    const row = formal.get(topic.id)
    const spaced = dates.get(topic.id)
    const intervention = row.status === 'candidate'
    const formalDue = intervention && row.dueDay <= asOf
    let entry = spaced
    if (intervention && (formalDue || !spaced || row.dueDay <= spaced.dueDay)) {
      entry = { ...spaced, dueDay: row.dueDay, reason: 'candidate', evidenceIds: [...row.evidenceIds, ...row.retestIds.slice(-1)] }
    }
    if (entry) schedule.push({ ...entry, topicId: topic.id, domainId: topic.domainId })
    if (entry && entry.dueDay > asOf) continue

    const fresh = bank.filter(q => q.topicId === topic.id && q.verified && !seenGroups.has(q.groupId))
    const practice = fresh.filter(q => q.usage === 'practice')
    const retests = fresh.filter(q => q.usage === 'retest')
    // A candidate's reserved questions are for its scheduled formal checks.
    const options = formalDue ? [...retests, ...practice] : entry && !intervention ? [...practice, ...retests] : practice
    const note = latestNotes.get(topic.id) ?? null
    if (!entry && !options.length && !note) continue
    candidates.push({
      topicId: topic.id, domainId: topic.domainId, name: topic.name, dueDay: entry?.dueDay ?? null,
      reason: entry?.reason ?? (note ? 'noted' : 'new'), evidenceIds: entry?.evidenceIds ?? [],
      options, note, total: row.total,
    })
  }

  candidates.sort((a, b) =>
    Number(Boolean(b.dueDay)) - Number(Boolean(a.dueDay)) ||
    (a.dueDay ?? '').localeCompare(b.dueDay ?? '') ||
    Number(b.reason === 'candidate') - Number(a.reason === 'candidate') ||
    Number(['wrong', 'guessed'].includes(b.reason)) - Number(['wrong', 'guessed'].includes(a.reason)) ||
    Number(b.options.length > 0) - Number(a.options.length > 0) ||
    a.total - b.total || (b.note?.day ?? '').localeCompare(a.note?.day ?? ''))

  const budgetMinutes = Math.max(1, Math.floor(state.profile.minutes))
  const seconds = state.attempts.filter(a => a.day === asOf).reduce((sum, a) => sum + (a.seconds ?? 0), 0)
  const mockMinutes = state.mocks.filter(m => m.day === asOf).reduce((sum, m) => sum + (m.minutes ?? 0), 0)
  const spentMinutes = Math.ceil(seconds / 60 + mockMinutes + recallMinutes)
  const remainingMinutes = Math.max(0, budgetMinutes - spentMinutes)
  let plannedMinutes = 0
  const tasks = []
  const plannedGroups = new Set()
  for (const { options, ...item } of candidates) {
    const left = remainingMinutes - plannedMinutes
    if (!left) break
    const exerciseMinutes = item.dueDay ? 6 : 4
    const available = options.find(q => !plannedGroups.has(q.groupId))
    const availability = !available ? 'no-independent-question' : left < exerciseMinutes ? 'short-budget' : 'ready'
    const question = availability === 'ready' ? available : null
    const kind = !question ? 'recall' : item.dueDay ? 'review' : 'practice'
    if (!question && recalledToday.has(item.topicId)) continue
    const minutes = question ? exerciseMinutes : Math.min(3, left)
    let message = reasonText(item.reason) ?? (item.note ? '结合最近学习笔记，做一道未见题。' : '用一道未见题建立该考点的首答记录。')
    if (item.reason === 'candidate' && question?.usage === 'practice') message = '保留题已用尽，用另一个未见题组完成专项复测。'
    if (availability === 'no-independent-question') message = '缺少可用独立题，先读依据并闭卷复述。复测仍待验证。'
    if (availability === 'short-budget') message = '剩余时间适合闭卷说出判断依据，下次用未见题验证。'
    tasks.push({ ...item, kind, question, availability, minutes, message })
    if (question) plannedGroups.add(question.groupId)
    plannedMinutes += minutes
  }
  return { day: asOf, budgetMinutes, spentMinutes, remainingMinutes, plannedMinutes, tasks, schedule }
}
