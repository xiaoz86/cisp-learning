import { topics } from './content.js'
import { assessmentReport } from './assessment.js'
import { addDays, classify, dayKey, evidence } from './learning.js'
import { miniMockReport } from './mini-mock.js'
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
    assessment: '请用一道未见题独立判断，写下选择依据。',
  }[reason]
}

export function nextDiagnosticOrder(state) {
  const all = [...(state?.assessments ?? []), ...(state?.miniMocks ?? [])]
  return 1 + all.reduce((max, s) => Math.max(max, Number.isInteger(s?.completedOrder) ? s.completedOrder : 0), 0)
}

export function latestDiagnostic(state, asOf = dayKey()) {
  let latest = null
  const consider = (session, kind) => {
    if (!session?.completedDay || session.completedDay > asOf) return
    if (!latest) {
      latest = { session, kind }
      return
    }
    if (session.completedDay !== latest.session.completedDay) {
      if (session.completedDay > latest.session.completedDay) latest = { session, kind }
      return
    }
    const order = session.completedOrder ?? 0
    const prevOrder = latest.session.completedOrder ?? 0
    if (order !== prevOrder) {
      if (order > prevOrder) latest = { session, kind }
      return
    }
    const count = session.attemptCountAtCompletion ?? 0
    const prevCount = latest.session.attemptCountAtCompletion ?? 0
    if (count >= prevCount) latest = { session, kind }
  }
  for (const session of state?.assessments ?? []) consider(session, 'assessment')
  for (const session of state?.miniMocks ?? []) consider(session, 'mini-mock')
  if (!latest) return null
  return {
    ...latest,
    report: latest.kind === 'mini-mock' ? miniMockReport(latest.session) : assessmentReport(latest.session),
  }
}

function afterSubmission(day, index, completedDay, countAtCompletion = 0) {
  return day > completedDay || (day === completedDay && index >= countAtCompletion)
}

/**
 * Plan the remainder of one local calendar day. The optional domainId narrows the
 * tasks and schedule; time already spent today is shared across all domains.
 */
export function dailyPlan(state, asOf = dayKey(), bank = questionBank(state), domainId = null) {
  const { records, seenGroups } = classify(state.attempts, asOf, bank)
  const dates = reviewDates(records)
  const diagnostic = latestDiagnostic(state, asOf)
  const baseline = diagnostic?.session ?? null
  const priorities = new Map()
  const attemptIndices = new Map()
  const isLaterAttempt = (day, id) => afterSubmission(day, attemptIndices.get(id), baseline.completedDay, baseline.attemptCountAtCompletion)
  if (diagnostic) {
    state.attempts.forEach((attempt, i) => attemptIndices.set(attempt.id, i))
    for (const domain of diagnostic.report.domains) {
      for (const topic of domain.topicStats) {
        priorities.set(topic.id, {
          id: baseline.id, kind: diagnostic.kind, day: baseline.completedDay, rank: priorities.size,
          priority: topic.wrong ? 'repair' : 'verify', wrong: topic.wrong, uncertain: topic.uncertain,
        })
      }
    }
    for (const record of records) {
      if (!record.repeated && isLaterAttempt(record.day, record.id)) priorities.delete(record.topicId)
    }
  }
  const formal = new Map(evidence(state.attempts, asOf, bank).map(row => [row.topicId, row]))
  const latestNotes = new Map()
  const lastRecall = new Map()
  let recallMinutes = 0
  for (const [index, note] of state.notes.entries()) {
    if (note.day <= asOf && note.kind === 'recall' && note.text?.trim()) {
      if ((lastRecall.get(note.topicId)?.day ?? '') <= note.day) lastRecall.set(note.topicId, { day: note.day, index })
      if (note.day === asOf) recallMinutes += Number.isFinite(note.minutes) && note.minutes > 0 ? note.minutes : 3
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
    let assessment = priorities.get(topic.id)
    if (entry && entry.dueDay > asOf) {
      // A newer diagnostic can reopen practice. Reserved formal checks keep their own due dates.
      if (intervention || !assessment || isLaterAttempt(spaced.lastDay, spaced.evidenceIds[0])) continue
      entry = null
    }
    if (entry) assessment = null

    const fresh = bank.filter(q => q.topicId === topic.id && q.verified && !seenGroups.has(q.groupId))
    const practice = fresh.filter(q => q.usage === 'practice')
    const retests = fresh.filter(q => q.usage === 'retest')
    // A candidate's reserved questions are for its scheduled formal checks.
    const options = formalDue ? [...retests, ...practice] : entry && !intervention ? [...practice, ...retests] : practice
    const note = latestNotes.get(topic.id) ?? null
    if (!entry && !options.length && !note && !assessment) continue
    candidates.push({
      topicId: topic.id, domainId: topic.domainId, name: topic.name, dueDay: entry?.dueDay ?? null,
      reason: entry?.reason ?? (assessment ? 'assessment' : note ? 'noted' : 'new'), evidenceIds: entry?.evidenceIds ?? [],
      options, note, total: row.total, assessment, focused: !entry && topic.domainId === state.profile.focusDomain,
    })
  }

  candidates.sort((a, b) =>
    Number(Boolean(b.dueDay)) - Number(Boolean(a.dueDay)) ||
    (a.dueDay ?? '').localeCompare(b.dueDay ?? '') ||
    Number(b.reason === 'candidate') - Number(a.reason === 'candidate') ||
    Number(['wrong', 'guessed'].includes(b.reason)) - Number(['wrong', 'guessed'].includes(a.reason)) ||
    Number(b.focused) - Number(a.focused) ||
    (a.assessment?.rank ?? topics.length) - (b.assessment?.rank ?? topics.length) ||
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
    const recalled = lastRecall.get(item.topicId)
    if (!question && recalled && (item.assessment || recalled.day === asOf)) {
      if (!priorities.has(item.topicId) || afterSubmission(recalled.day, recalled.index, baseline.completedDay, baseline.noteCountAtCompletion)) continue
    }
    const minutes = question ? exerciseMinutes : Math.min(3, left)
    let message = reasonText(item.reason) ?? (item.note ? '结合最近学习笔记，做一道未见题。' : '用一道未见题建立该考点的首答记录。')
    if (item.reason === 'candidate' && question?.usage === 'practice') message = '保留题已用尽，用另一个未见题组完成专项复测。'
    if (availability === 'no-independent-question') message = '缺少可用独立题，先读依据并闭卷复述。复测仍待验证。'
    if (availability === 'short-budget') message = '剩余时间适合闭卷说出判断依据，下次用未见题验证。'
    if (item.assessment) {
      const { day, wrong, uncertain, kind: sourceKind } = item.assessment
      const results = []
      if (wrong) results.push(`答错 ${wrong} 题`)
      if (uncertain) results.push(`有 ${uncertain} 题选对，但作答时尚未确定`)
      const sourceLabel = sourceKind === 'mini-mock' ? '阶段模考' : '摸底'
      message = `${day} ${sourceLabel}中，这个考点${results.join('，')}。${message}`
    }
    if (item.focused) message = `你选择了优先学习这个领域。${message}`
    tasks.push({ ...item, kind, question, availability, minutes, message })
    if (question) plannedGroups.add(question.groupId)
    plannedMinutes += minutes
  }
  return { day: asOf, budgetMinutes, spentMinutes, remainingMinutes, plannedMinutes, tasks, schedule }
}
