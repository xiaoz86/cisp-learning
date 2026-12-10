import { domains, topics } from './content.js';
import { assessmentQuestions, assessmentReport } from './assessment.js';
import { dailyPlan, latestDiagnostic } from './daily-plan.js';
import { dayKey } from './learning.js';
import { MINI_MOCK_INTERVAL, miniMockReport, miniMockStatus } from './mini-mock.js';
import { h, heading, metrics } from './views.js';

const questionById = new Map(assessmentQuestions.map(q => [q.id, q]));
const topicById = new Map(topics.map(t => [t.id, t]));
const domainName = id => domains.find(d => d.id === id).name;
const labels = { repair: '优先补练', verify: '换题验证', maintain: '间隔巩固' };
const confidenceLabels = { sure: '有把握', unsure: '不确定', guess: '猜测' };

function exam(session) {
  const step = session.answers.length;
  const total = session.questionIds.length;
  const q = questionById.get(session.questionIds[step]);
  return `${heading('能力摸底', '每次提交后自动保存，可随时回到这里继续。')}
    <section class="panel"><div class="progress-line"><strong>第 ${step + 1} / ${total} 题</strong><span>${h(domainName(q.domainId))}</span></div>
      <progress value="${step}" max="${total}" aria-label="摸底作答进度"></progress>
      <h2 class="question-title">${h(q.prompt)}</h2>
      <form class="stack" data-form="assessment-answer" data-id="${h(session.id)}" data-question="${h(q.id)}">
        <fieldset class="rows"><legend>选择答案</legend>${q.options.map((option, i) =>
          `<label class="option"><input type="radio" name="answer" value="${i}" required><span class="letter">${'ABCD'[i]}.</span>${h(option)}</label>`).join('')}</fieldset>
        <fieldset><legend>你对这次判断有多大把握？</legend><div class="confidence-options">${Object.entries(confidenceLabels).map(([key, label]) =>
          `<label class="option"><input type="radio" name="confidence" value="${key}" required>${label}</label>`).join('')}</div></fieldset>
        <div class="buttons"><button class="btn primary" type="submit">${step + 1 === total ? '交卷并查看报告' : '保存并继续'}</button>
          <button class="btn ghost" type="button" data-action="nav" data-id="today">稍后继续</button></div>
      </form></section>`;
}

function miniMockExam(session) {
  const step = session.answers.length;
  const total = session.items.length;
  const q = session.items[step];
  const cycle = session.milestone / MINI_MOCK_INTERVAL;
  return `${heading(`第 ${cycle} 期阶段小模考`, `累计满 ${session.milestone} 天 · 每次提交自动保存，可随时暂停。`)}
    <section class="panel"><div class="progress-line"><strong>第 ${step + 1} / ${total} 题</strong><span>${h(domainName(q.domainId))}</span></div>
      <progress value="${step}" max="${total}" aria-label="阶段小模考作答进度"></progress>
      <h2 class="question-title">${h(q.prompt)}</h2>
      <form class="stack" data-form="mini-mock-answer" data-id="${h(session.id)}" data-question="${h(q.id)}">
        <fieldset class="rows"><legend>选择答案</legend>${q.options.map((option, i) =>
          `<label class="option"><input type="radio" name="answer" value="${i}" required><span class="letter">${'ABCD'[i]}.</span>${h(option)}</label>`).join('')}</fieldset>
        <fieldset><legend>你对这次判断有多大把握？</legend><div class="confidence-options">${Object.entries(confidenceLabels).map(([key, label]) =>
          `<label class="option"><input type="radio" name="confidence" value="${key}" required>${label}</label>`).join('')}</div></fieldset>
        <div class="buttons"><button class="btn primary" type="submit">${step + 1 === total ? '交卷并查看报告' : '保存并继续'}</button>
          <button class="btn ghost" type="button" data-action="nav" data-id="today">稍后继续</button></div>
      </form></section>`;
}

function trainingPanel(state, report, domainId) {
  const row = report.domains.find(d => d.domainId === domainId);
  const plan = dailyPlan(state, dayKey(), undefined, domainId);
  const upcoming = plan.schedule.filter(item => item.dueDay > plan.day).sort((a, b) => a.dueDay.localeCompare(b.dueDay))[0];
  return `<section class="panel" id="assessment-training"><div class="panel-heading"><h2>专项训练计划</h2><small>今日可用 ${plan.remainingMinutes} 分钟</small></div>
    <label>查看学习域<select id="training-domain">${report.domains.map(d => `<option value="${h(d.domainId)}" ${d.domainId === domainId ? 'selected' : ''}>${h(domainName(d.domainId))} · ${labels[d.priority]}</option>`).join('')}</select></label>
    ${row.topicStats.map(stat => {
      const topic = topicById.get(stat.id);
      const action = stat.sureWrong ? '先重看下方原题，找出哪条条件与你原来的判断冲突。'
        : stat.wrong ? '先找出题干的限制条件，再用自己的话解释正确选项。'
        : '闭卷说出选择依据，再说明为什么最接近的干扰项不成立。';
      return `<p class="assessment-reading"><strong>${h(topic.name)}</strong><br>${action}${h(topic.summary)} <a href="${h(topic.sourceUrl)}" target="_blank" rel="noopener noreferrer">阅读依据</a></p>`;
    }).join('')}
    ${plan.tasks.map(t => `<article class="task"><div><h3>${h(t.name)} · ${t.minutes} 分钟</h3><p class="muted">${h(t.message)}</p></div>
      <button class="btn ghost tiny" data-action="assessment-task" data-id="${h(t.topicId)}">${t.question ? '开始专项训练' : '记闭卷回忆'}</button></article>`).join('')}
    ${!plan.tasks.length ? `<p class="assessment-reading muted">${plan.remainingMinutes === 0 ? '今天的学习时长已用完。下次打开今日练习会按当日预算排题。' : upcoming ? '该域下次复习在 ' + h(upcoming.dueDay) + '。' : '当前没有待做任务，可在考试地图查看本域考点。'}</p>` : ''}
    <div class="buttons">${state.profile.focusDomain !== domainId ? `<button class="btn primary" data-action="assessment-focus" data-id="${h(domainId)}">设为优先训练域</button>` : '<span class="pill">当前优先训练域</span>'}
      ${state.profile.focusDomain ? '<button class="btn ghost" data-action="assessment-focus" data-id="">恢复自动推荐</button>' : ''}
      <button class="btn ghost" data-action="nav" data-id="today">查看今日计划</button></div>
    <p class="minitext muted assessment-reading">到期复习先安排。剩余时间优先用于${state.profile.focusDomain ? '你指定的' + h(domainName(state.profile.focusDomain)) : '诊断中答错或把握不足的考点'}，再根据日常新题的作答结果调整。</p>
  </section>`;
}

function results(state, session, trainingDomain) {
  const report = assessmentReport(session);
  const ranked = report.domains;
  const first = ranked[0];
  const allConfident = first.priority === 'maintain';
  const latestDiag = latestDiagnostic(state, dayKey());
  const currentReport = latestDiag?.kind === 'assessment' && latestDiag.session.id === session.id;
  const domainId = trainingDomain || state.profile.focusDomain || first.domainId;
  const uncertain = ranked.reduce((n, d) => n + d.uncertain, 0);
  const counts = priority => ranked.filter(d => d.priority === priority).length;
  const analysis = allConfident ? '本卷各域均答对且有把握。下一步按间隔计划换题巩固。'
    : `${h(domainName(first.domainId))}两题中${first.wrong ? `答错 ${first.wrong} 题` : `有 ${first.uncertain} 题虽答对但把握不足`}。建议先练${first.topicIds.map(id => h(topicById.get(id).name)).join('、')}，再用新题验证。`;
  return `${heading('能力摸底报告', `${h(session.completedDay)} 交卷 · 原创情境题 · 每域抽查两个情境`)}
    <div class="stack"><section class="panel"><div class="panel-heading"><h2>本次表现</h2><small>${currentReport ? '最近一次诊断' : '历史报告'}</small></div>
      ${metrics([[report.correct + ' / ' + report.total, '答对题数'], [report.total - report.correct, '答错题数'], [uncertain, '答对但把握不足']])}
      <div class="feedback"><h3>${allConfident ? '进入间隔巩固' : '建议先练 · ' + h(domainName(first.domainId))}</h3><p>${analysis}</p>
        ${first.sureWrong ? `<p>其中 ${first.sureWrong} 题是有把握却答错，优先核对这些题的判断依据。</p>` : ''}</div>
      <p class="assessment-reading muted">优先补练 ${counts('repair')} 个域，换题验证 ${counts('verify')} 个域，间隔巩固 ${counts('maintain')} 个域。每域只有两题，结论用于选择起点；稳定掌握还需看后续独立复测。</p>
      ${report.repeat ? '<p class="minitext muted">本次重测使用同一套题，分数可能受记忆影响。</p>' : ''}
    </section>
    ${currentReport ? trainingPanel(state, report, domainId) : ''}
    <section class="panel"><h2>14 个知识域的作答依据</h2><p class="minitext muted">按补练优先级排列。展开可查看每道题的选择、理由和考点。</p>
      ${ranked.map(row => `<details class="assessment-domain"><summary><span>${h(domainName(row.domainId))}</span><span class="assessment-score">${row.correct} / ${row.total} · ${labels[row.priority]}</span></summary>
        ${session.answers.filter(a => questionById.get(a.questionId).domainId === row.domainId).map(a => {
          const q = questionById.get(a.questionId); const t = topicById.get(q.topicId);
          return `<article class="assessment-evidence"><p><strong>${h(q.prompt)}</strong></p><p>${a.selected === q.answer ? '答对' : '答错'} · ${h(confidenceLabels[a.confidence])} · ${h(t.name)}</p>
            <p>你的选择　${h(q.options[a.selected])}</p><p>参考答案　${h(q.options[q.answer])}</p><p class="muted">${h(q.explanation)} <a href="${h(t.sourceUrl)}" target="_blank" rel="noopener noreferrer">考点依据</a></p></article>`;
        }).join('')}</details>`).join('')}
    </section></div>`;
}

function comparisonNote(state, session, report) {
  const completedMocks = (state.miniMocks ?? []).filter(s => s.completedDay);
  const index = completedMocks.findIndex(s => s.id === session.id);
  const prevMock = index > 0 ? completedMocks[index - 1] : null;
  if (prevMock) {
    const prevReport = miniMockReport(prevMock);
    const diff = report.correct - prevReport.correct;
    const trend = diff > 0 ? `进步 +${diff} 题` : diff < 0 ? `波动 ${diff} 题` : '成绩持平';
    return `较第 ${prevReport.cycle} 期阶段小模考（${prevReport.correct}/${prevReport.total}）${trend}。`;
  }
  const priorBaseline = (state.assessments ?? []).filter(s => s.completedDay && s.completedDay <= session.completedDay).at(-1);
  if (priorBaseline) {
    const baseReport = assessmentReport(priorBaseline);
    const diff = report.correct - baseReport.correct;
    const trend = diff > 0 ? `提升 +${diff} 题` : diff < 0 ? `下降 ${Math.abs(diff)} 题` : '成绩持平';
    return `较能力摸底基线（${baseReport.correct}/${baseReport.total}）${trend}。`;
  }
  return '';
}

function miniMockResults(state, session, trainingDomain) {
  const report = miniMockReport(session);
  const ranked = report.domains;
  const first = ranked[0];
  const allConfident = first.priority === 'maintain';
  const latestDiag = latestDiagnostic(state, dayKey());
  const currentReport = latestDiag?.kind === 'mini-mock' && latestDiag.session.id === session.id;
  const domainId = trainingDomain || state.profile.focusDomain || first.domainId;
  const uncertain = ranked.reduce((n, d) => n + d.uncertain, 0);
  const counts = priority => ranked.filter(d => d.priority === priority).length;
  const analysis = allConfident ? '本卷 14 个域均答对且有把握。继续按日常间隔计划巩固即可。'
    : `${h(domainName(first.domainId))}两题中${first.wrong ? `答错 ${first.wrong} 题` : `有 ${first.uncertain} 题虽答对但把握不足`}。建议优先训练${first.topicIds.map(id => h(topicById.get(id).name)).join('、')}，再用新题验证。`;
  const compare = comparisonNote(state, session, report);
  const itemById = new Map(session.items.map(item => [item.id, item]));
  return `<div class="stack"><section class="panel"><div class="panel-heading"><h2>第 ${report.cycle} 期阶段小模考报告 · 满 ${report.milestone} 天</h2><small>${h(session.completedDay)} 交卷 · ${currentReport ? '已同步今日训练优先级' : '历史记录'}</small></div>
      ${metrics([[report.correct + ' / ' + report.total, '答对题数'], [report.total - report.correct, '答错题数'], [uncertain, '答对但把握不足']])}
      <div class="feedback"><h3>${allConfident ? '阶段表现稳健' : '优先补练 · ' + h(domainName(first.domainId))}</h3><p>${analysis}</p>
        ${first.sureWrong ? `<p>其中 ${first.sureWrong} 题有把握却答错，优先核对这些题的判断依据。</p>` : ''}
        ${compare ? `<p>${h(compare)}</p>` : ''}</div>
      <p class="assessment-reading muted">优先补练 ${counts('repair')} 个域，换题验证 ${counts('verify')} 个域，间隔巩固 ${counts('maintain')} 个域。${report.reusedCount ? `本卷含 ${report.reusedCount} 道历史已见题。` : '本卷全部采用未见新题，未占用保留复测题组。'}</p>
    </section>
    ${currentReport ? trainingPanel(state, report, domainId) : ''}
    <section class="panel"><h2>14 个知识域的作答依据</h2><p class="minitext muted">按补练优先级排列。展开可查看每道题的选择、解析与出处。</p>
      ${ranked.map(row => `<details class="assessment-domain"><summary><span>${h(domainName(row.domainId))}</span><span class="assessment-score">${row.correct} / ${row.total} · ${labels[row.priority]}</span></summary>
        ${session.answers.filter(a => itemById.get(a.questionId)?.domainId === row.domainId).map(a => {
          const q = itemById.get(a.questionId); const t = topicById.get(q.topicId);
          return `<article class="assessment-evidence"><p><strong>${h(q.prompt)}</strong></p><p>${a.selected === q.answer ? '答对' : '答错'} · ${h(confidenceLabels[a.confidence])} · ${h(t?.name ?? '')}</p>
            <p>你的选择　${h(q.options[a.selected])}</p><p>参考答案　${h(q.options[q.answer])}</p><p class="muted">${h(q.explanation)} ${q.sourceUrl ? `<a href="${h(q.sourceUrl)}" target="_blank" rel="noopener noreferrer">${h(q.sourceLabel || '考点依据')}</a>` : h(q.sourceLabel)}</p></article>`;
        }).join('')}</details>`).join('')}
    </section></div>`;
}

function modeTabs(activeTab, mockStatus) {
  const badge = mockStatus.active
    ? `<span class="mode-badge due">进行中 ${mockStatus.active.answers.length}/${mockStatus.active.items.length}</span>`
    : mockStatus.unlocked
      ? `<span class="mode-badge due">待考 · 满 ${mockStatus.unlockedMilestone} 天</span>`
      : `<span class="mode-badge">${mockStatus.cycleDays}/${MINI_MOCK_INTERVAL} 天</span>`;
  return `<div class="mode-tabs" role="tablist" aria-label="测评模式切换">
    <button type="button" role="tab" aria-selected="${activeTab === 'baseline'}" data-action="assessment-tab" data-id="baseline">能力摸底</button>
    <button type="button" role="tab" aria-selected="${activeTab === 'mini-mock'}" data-action="assessment-tab" data-id="mini-mock">21 天小模考${badge}</button>
  </div>`;
}

function miniMockView(state, mockStatus, miniMockReportId, trainingDomain) {
  const completed = [...mockStatus.completed].reverse();
  const selectedReport = completed.find(s => s.id === miniMockReportId) ?? null;
  const historyPicker = completed.length
    ? `<div class="buttons assessment-history"><label>已完成的阶段小模考<select id="mini-mock-history"><option value="">选择记录</option>${completed.map(s => `<option value="${h(s.id)}" ${s.id === (selectedReport?.id ?? (mockStatus.active || mockStatus.unlocked ? '' : mockStatus.latestCompleted?.id)) ? 'selected' : ''}>第 ${s.milestone / MINI_MOCK_INTERVAL} 期（满 ${s.milestone} 天）· ${h(s.completedDay)}</option>`).join('')}</select></label></div>`
    : '';

  if (mockStatus.active && !selectedReport) {
    return `${miniMockExam(mockStatus.active)}${historyPicker}`;
  }
  if (mockStatus.unlocked && !selectedReport) {
    return `${heading('21 天阶段小模考', `累计练习已达 ${mockStatus.totalDays} 天，第 ${mockStatus.nextCycle} 期（满 ${mockStatus.unlockedMilestone} 天）小模考已解锁。`)}
      <section class="panel"><h2>14 个知识域 · 28 道情境单选题</h2>
        <p class="assessment-reading">每域两题，优先抽取未做过的单选题（不占用保留复测题库）。可中途暂停，交卷后自动对比历史阶段表现并更新薄弱域训练优先级。</p>
        <button class="btn primary" data-action="mini-mock-start">开始第 ${mockStatus.nextCycle} 期小模考</button>
      </section>
      ${historyPicker}`;
  }

  const target = selectedReport ?? mockStatus.latestCompleted;
  const header = (mockStatus.active || mockStatus.unlocked)
    ? `${heading('21 天阶段小模考', '正在查看历史阶段报告。')}<section class="panel assessment-entry" style="margin-top:0;margin-bottom:14px"><div><h2>${mockStatus.active ? `第 ${mockStatus.active.milestone / MINI_MOCK_INTERVAL} 期作答中` : `第 ${mockStatus.nextCycle} 期已解锁`}</h2><p class="muted">${mockStatus.active ? `已答 ${mockStatus.active.answers.length} / ${mockStatus.active.items.length} 题，随时可返回继续。` : `累计练习已满 ${mockStatus.unlockedMilestone} 天，可随时开始作答。`}</p></div><button class="btn primary" data-action="mini-mock-open">${mockStatus.active ? '继续当前小模考' : '前往待考小模考'}</button></section>`
    : `${heading('21 天阶段小模考', '练习每累计达到 21 天出现一次，覆盖 14 个知识域 28 题。')}
      <section class="panel" style="margin-bottom:14px">
        <div class="panel-heading"><h2>下一期阶段小模考 · 满 ${mockStatus.nextMilestone} 天开启</h2><small>累计练习 ${mockStatus.totalDays} 天</small></div>
        <div class="progress-line"><strong>本轮累计练习日</strong><span>${mockStatus.cycleDays} / ${MINI_MOCK_INTERVAL} 天</span></div>
        <progress value="${mockStatus.cycleDays}" max="${MINI_MOCK_INTERVAL}" aria-label="21天阶段小模考累计进度"></progress>
        <p class="minitext muted" style="margin-top:8px">按有练习记录的不同自然日累计，断签不清零。再练习 ${mockStatus.remainingDays} 天解锁第 ${mockStatus.nextCycle} 期（14 域 28 题）。</p>
        <div class="buttons"><button class="btn ghost tiny" data-action="nav" data-id="today">去今日练习</button></div>
      </section>`;

  return `${header}${target ? miniMockResults(state, target, trainingDomain) : ''}${historyPicker}`;
}

export function assessmentView(state, reportId, trainingDomain, storageError, options = {}) {
  if (storageError) return heading('摸底与模考', '需要打开本机学习库才能保存测试。') + `<p role="alert" class="banner-error">${h(storageError)}</p>`;
  const { tab = '', miniMockReportId = '' } = options;
  const mockStatus = miniMockStatus(state, dayKey());
  const activeTab = tab === 'baseline' || tab === 'mini-mock'
    ? tab
    : (mockStatus.active || mockStatus.unlocked) ? 'mini-mock' : 'baseline';
  const tabs = modeTabs(activeTab, mockStatus);

  if (activeTab === 'mini-mock') {
    return `${tabs}${miniMockView(state, mockStatus, miniMockReportId, trainingDomain)}`;
  }

  const sessions = state.assessments ?? [];
  const latest = sessions.at(-1);
  const history = sessions.filter(s => s.completedDay).reverse();
  const chosen = sessions.find(s => s.id === reportId && s.completedDay) ?? latest;
  const reminder = (mockStatus.active || mockStatus.unlocked)
    ? `<section class="panel mini-mock-banner" style="margin-top:0;margin-bottom:14px"><div><h2>${mockStatus.active ? '阶段小模考作答中' : `满 ${mockStatus.unlockedMilestone} 天 · 阶段小模考已开启`}</h2><p class="muted">${mockStatus.active ? `第 ${mockStatus.active.milestone / MINI_MOCK_INTERVAL} 期已保存 ${mockStatus.active.answers.length} / ${mockStatus.active.items.length} 题。` : '覆盖 14 个知识域 28 道题，交卷后自动更新薄弱域优先级。'}</p></div><button class="btn primary tiny" data-action="mini-mock-open">${mockStatus.active ? '继续小模考' : '前往小模考'}</button></section>`
    : '';

  if (!chosen) return `${tabs}${reminder}${heading('能力摸底', '先测一次，再决定从哪个知识域开始。')}
    <section class="panel"><h2>14 个知识域 · 28 道情境单选题</h2>
      <p class="assessment-reading">每域两题。独立选择答案，并标明有多大把握。中途可暂停，交卷后一起看解析、薄弱考点和优先训练任务。</p>
      <button class="btn primary" data-action="assessment-new">开始摸底测试</button></section>`;
  const body = chosen.completedDay ? results(state, chosen, trainingDomain) : exam(chosen);
  return `${tabs}${reminder}${body}<div class="buttons assessment-history">
    ${history.length ? `<label>已完成的摸底报告<select id="assessment-history"><option value="">选择记录</option>${history.map((s, i) => `<option value="${h(s.id)}" ${s.id === chosen.id ? 'selected' : ''}>第 ${history.length - i} 次 · ${h(s.completedDay)}</option>`).join('')}</select></label>` : ''}
    ${chosen.completedDay && latest?.completedDay ? '<button class="btn ghost" data-action="assessment-new">重新摸底</button><small>使用同一套题，历次成绩保留。</small>' : chosen.completedDay ? '<button class="btn primary" data-action="nav" data-id="assessment">继续当前摸底</button>' : ''}
  </div>`;
}
