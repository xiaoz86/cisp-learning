import { domains, topics } from './content.js';
import { questionBank, sourcePractice } from './question-bank.js';
import { importedDomainId } from './question-domains.js';
import { dailyPlan } from './daily-plan.js';
import { externalQuestions } from './external-practice.js';
import { answerText, causeLabels, dayKey, evidence, referenceAnswerText, reviewGuidance, weeklyReport } from './learning.js';
import { MINI_MOCK_INTERVAL, miniMockStatus } from './mini-mock.js';

export const h = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const findTopic = id => topics.find(topic => topic.id === id);
const domainName = id => domains.find(domain => domain.id === id)?.name ?? '';
const count = value => Number(value ?? 0);
const permitUrl = url => /^https:\/\//.test(url ?? '') ? h(url) : '';
const source = (url, title) => permitUrl(url)
  ? `<a href="${permitUrl(url)}" target="_blank" rel="noopener noreferrer">${h(title || '查看依据')} ↗</a>`
  : '';

const manual = 'https://www.itsec.gov.cn/ryzc/rsqsxz/ccc/201707/P020261010531710421282.pdf';
const catalogue = 'https://www.itsec.gov.cn/ryzc/rsqsxz/';
const registry = 'https://www.itsec.gov.cn/ryzc/rsqsxz/sqjg/202603/t20260317_251776.html';
const notices = 'https://www.itsec.gov.cn/ryzc/kbtz/';
const historical = 'https://www.itsec.gov.cn/ryzc/rsqsxz/ccc/201707/P020170713504465199228.pdf#page=8';
const brand = `<div class="brand"><img src="/icon-192.png" alt=""><div><strong>CISP 研习室</strong></div></div>`;
const pages = [['today', '◈', '今日练习'], ['assessment', '◎', '摸底与模考'], ['map', '▦', '考试地图'], ['review', '≡', '复盘与计划']];

export function chrome(view, status) {
  return `<div class="shell">
    <aside class="sidebar">
      ${brand}
      <nav class="nav" aria-label="主导航">
        ${pages.map(([id, icon, title]) => `<button data-action="nav" data-id="${id}" ${view === id ? 'aria-current="page"' : ''}><span class="glyph" aria-hidden="true">${icon}</span>${title}</button>`).join('')}
      </nav>
      <div class="sidebar-foot"><button class="device-button" data-action="settings"><span class="glyph" aria-hidden="true">⚙</span>设备与备份</button><small>个人备考 · 2027</small></div>
    </aside>
    <div class="mainwrap">
      <header class="topbar">${brand}<div class="topbar-date desktop-date">${new Intl.DateTimeFormat('zh-CN', {month:'long',day:'numeric',weekday:'long'}).format(new Date())}</div>
        <div class="topbar-tools"><span class="status ${status.warning ? 'warn' : ''}" id="status">${h(status.text)}</span>
          <button class="btn ghost tiny mobile-only" data-action="settings">备份</button></div>
      </header>
      <main id="content" tabindex="-1"></main>
      <footer class="footer"><span>作答与计划保存在当前设备。</span><span>CISE / CISO</span></footer>
    </div>
  </div><div class="flash" role="status" id="flash"></div><dialog id="dialog"></dialog>`;
}

export function heading(title, subtitle) {
  return `<div class="header"><h1>${title}</h1><p class="muted">${subtitle}</p></div>`;
}

export function metrics(items) {
  return `<div class="metric-grid">${items.map(([value, label]) =>
    `<div class="metric"><strong>${h(value)}</strong><small>${label}</small></div>`).join('')}</div>`;
}

function task(icon, title, description, action, label, id = '') {
  return `<div class="task"><span class="glyph" aria-hidden="true">${icon}</span><div><h3>${title}</h3><p class="muted">${description}</p></div>${action ? `<button class="btn ghost tiny" data-action="${action}" data-id="${h(id)}">${label}</button>` : ''}</div>`;
}

export function todayView(state, quiz, storageError) {
  if (quiz) return quizView(quiz, state);
  const bank = questionBank(state);
  const plan = dailyPlan(state, dayKey(), bank);
  const next = plan.tasks.find(item => item.question);
  const current = evidence(state.attempts, dayKey(), bank);
  const answerCount = state.attempts.filter(attempt => attempt.day === dayKey()).length;
  const coverage = new Set(current.filter(row => row.total > 0).map(row => findTopic(row.topicId)?.domainId).filter(Boolean)).size;
  const due = plan.schedule.filter(row => row.dueDay <= plan.day).length;
  const preferred = next?.question ? findTopic(next.question.topicId) : null;
  const banner = storageError ? `<p class="banner-error" role="alert">${h(storageError)} <button class="btn ghost tiny" data-action="reload">重新打开</button></p>` : '';
  const exam = state.profile.direction ? `${h(state.profile.direction)} · ` : '';
  const heroTitle = next?.kind === 'review' ? '复测到期了' : next?.question ? h(domainName(next.question.domainId)) : '回看练习记录';
  const heroBody = next?.kind === 'review' ? h(preferred?.name) + ' · 用一道独立新题验证理解。'
    : next?.question ? '做一道情境题，答完查看依据。' : '回看最近的错题，或登记你在外部平台完成的练习。';
  const latestTest = state.assessments?.at(-1);
  const mockStatus = miniMockStatus(state, dayKey());
  const mockBanner = mockStatus.active
    ? `<section class="panel mini-mock-banner"><div><h2>21 天阶段小模考 · 进行中</h2><p class="muted">第 ${mockStatus.active.milestone / MINI_MOCK_INTERVAL} 期阶段小模考已保存 ${mockStatus.active.answers.length} / ${mockStatus.active.items.length} 题，随时可继续完成。</p></div>
        <button class="btn primary" data-action="mini-mock-open">继续小模考</button></section>`
    : mockStatus.unlocked
      ? `<section class="panel mini-mock-banner"><div><h2>21 天阶段小模考 · 已解锁</h2><p class="muted">累计练习已满 ${mockStatus.unlockedMilestone} 天！完成 14 域 28 题小模考，检验阶段成果并更新薄弱域优先级。</p></div>
          <div class="buttons" style="margin-top:0"><button class="btn primary" data-action="mini-mock-start" ${storageError ? 'disabled' : ''}>开始小模考</button><button class="btn ghost" data-action="mini-mock-open">查看详情</button></div></section>`
      : '';
  return `${heading('今日练习', exam + '2027 备考 · 14 个知识域')}${banner}
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy"><div class="eyebrow">${next?.kind === 'review' ? '间隔复测' : '情境练习'}</div>
        <h2 id="hero-title">${heroTitle}</h2><p>${heroBody}</p>
        <button class="btn mint" data-action="${next?.question ? 'start' : 'nav'}" data-id="${next?.topicId ?? 'review'}" ${storageError && next?.question ? 'disabled' : ''}>${next?.kind === 'review' ? '开始复测' : next?.question ? '开始练习' : '查看复盘'} <span aria-hidden="true">→</span></button>
      </div>
      <div class="orbit" aria-hidden="true"><i style="--size:122px"></i><i style="--size:171px"></i><i style="--size:223px"></i><i style="--size:276px"></i><b>14</b><em></em><em></em></div>
    </section>
    ${mockBanner}
    <section class="panel assessment-entry"><div><h2>能力摸底</h2><p class="muted">${latestTest?.completedDay ? '查看 14 个域的表现，调整优先学习域。' : latestTest ? `已保存 ${latestTest.answers.length} / ${latestTest.questionIds.length} 题，继续上次的测验。` : '每个知识域做两道题，找出该从哪里开始学。'}</p></div>
      <button class="btn ghost" data-action="assessment-tab-open">${latestTest?.completedDay ? '查看摸底报告' : latestTest ? '继续摸底' : '进入摸底'}</button></section>
    <div class="dashboard">
      <section class="panel"><div class="panel-heading"><h2>今日训练计划</h2><small>${plan.plannedMinutes} / ${plan.remainingMinutes} 分钟</small></div>
        <div class="buttons"><button class="btn ghost tiny" data-action="ai-domain-plan" ${storageError ? 'disabled' : ''}>AI 学习规划</button></div>
        ${plan.tasks.length ? plan.tasks.map(item => `<article class="task"><div>
          <p class="minitext muted">${h(domainName(item.domainId))} · ${item.minutes} 分钟</p>
          <h3>${h(item.name || findTopic(item.topicId)?.name)}</h3><p class="muted">${h(item.message)}</p>
          ${item.dueDay ? `<p class="minitext">复习日期 ${h(item.dueDay)}</p>` : ''}
          <div class="buttons"><button class="btn ghost tiny" data-action="${item.question ? 'start' : 'recall'}" data-id="${h(item.topicId)}">${item.kind === 'review' ? '换题复测' : item.question ? '开始此题' : '记闭卷回忆'}</button>
          <button class="btn ghost tiny" data-action="ai-plan" data-id="${h(item.topicId)}">生成 AI 加练</button></div>
        </div></article>`).join('') : '<p class="muted">今天的任务已完成。新任务会随作答结果和复习日期更新。</p>'}
        ${(state.aiTasks ?? []).filter(item => item.day === plan.day).map(item => task('◇', 'AI 加练 · ' + h(findTopic(item.topicId)?.name), h(item.task), 'open-ai-plan', '打开', item.id)).join('')}
        ${task('▤', '学习与笔记', '打开带出处的考点，记录你的理解。', 'nav', '看考点', 'map')}
        ${task('⊕', '登记外部练习', '录入一道题的结果，或记录一套卷的总分。', 'external', '登记')}
        ${task('◷', '复盘与间隔复测', due ? `有 ${due} 项复测到期。` : '查看错题、猜对题和下一次复测。', 'nav', '查看', 'review')}
      </section>
      <section class="panel"><div class="panel-heading"><h2>我的进度</h2><small>当前设备</small></div>
        ${metrics([[answerCount,'今日作答'],[current.reduce((sum, row) => sum+count(row.total),0),'累计独立题'],[due,'到期专项']])}
        <div class="progress-line"><strong>知识域作答覆盖</strong><span>${coverage} / ${domains.length}</span></div>
        <progress value="${coverage}" max="${domains.length}" aria-label="知识域作答覆盖"></progress>
        <div class="progress-line" style="margin-top:12px"><strong>21 天阶段小模考</strong><span>${mockStatus.active ? '作答中' : mockStatus.unlocked ? '待参加' : `${mockStatus.cycleDays} / ${MINI_MOCK_INTERVAL} 天`}</span></div>
        <progress value="${mockStatus.cycleDays}" max="${MINI_MOCK_INTERVAL}" aria-label="21天阶段小模考进度"></progress>
        <p class="minitext muted">累计练习 ${mockStatus.totalDays} 天${mockStatus.active || mockStatus.unlocked ? `，第 ${mockStatus.nextCycle} 期小模考已就绪。` : `，再练 ${mockStatus.remainingDays} 天出现第 ${mockStatus.nextCycle} 期小模考。`}</p>
        ${storageError ? '<p class="minitext muted">学习库暂未读取。</p>' : `<p class="minitext muted">本机共 ${bank.length} 道题，含 ${state.importedQuestions?.length ?? 0} 道本机导入题。</p>
        ${state.importedQuestions?.length ? '' : '<button class="btn ghost tiny" data-action="import-questions">导入本机题库</button>'}`}
      </section>
    </div>`;
}

function quizView(quiz, state) {
  const question = quiz.question;
  const attempt = state.attempts.find(row => row.id === quiz.id);
  const topic = findTopic(question.topicId);
  const helper = attempt ? reviewGuidance(question, attempt) : null;
  const nextReview = attempt ? dailyPlan(state).schedule.find(item => item.topicId === topic?.id) : null;
  const multiple = Array.isArray(question.answer);
  const domain = domainName(importedDomainId(question));
  const subtitle = topic ? `${h(domain)} · ${h(topic.name)}` : domain ? h(domain) : '按来源练习';
  const ref = question.alsoIn?.find(item => (quiz.byDomain ? item.domainId : item.sourceId) === quiz.practiceSource);
  const provenance = question.sourceId || question.year
    ? [ref && `${ref.sourceLabel} · ${ref.originalId}`, question.sourceLabel, question.year && `${question.year} 年`, question.originalId].filter(Boolean).join(' · ')
    : question.origin || '自编模拟';
  const result = attempt?.correct === null ? '参考答案待核' : attempt?.correct ? '回答正确' : '本题待复盘';
  return `${heading(quiz.kind === 'retest' ? '换题复测' : quiz.kind === 'repeat' ? '错题重做' : '情境练习', subtitle)}
    <section class="panel quiz-panel">
      <div class="panel-heading"><span class="pill">${h(provenance)} · ${multiple ? '多项选择' : question.options.length ? '单项选择' : '原题资料'}</span><button class="btn ghost tiny" data-action="end-quiz">${quiz.practiceSource ? '返回考试地图' : '返回今日练习'}</button></div>
      <h2 class="question-title">${h(question.prompt)}</h2>
      ${question.license ? `<p class="minitext muted">${h(question.publisher)} · ${h(question.translationNote)} ${source(question.sourceUrl, '原题')} · ${source(question.licenseUrl, question.license)}</p>` : ''}
      ${attempt ? `<div class="feedback ${attempt.correct === null ? '' : attempt.correct ? 'good' : 'bad'}"><h3>${result}</h3>
          <p>你的答案：${h(answerText(question, attempt.selected))} · 参考答案：${h(referenceAnswerText(question))}</p>
          ${topic ? `<p><strong>考察知识点</strong>　${h(topic.name)}${nextReview ? ` · 下次复习 ${h(nextReview.dueDay)}` : ''}</p>` : ''}
          <p>${h(question.explanation)}</p>${ref?.explanation ? `<p>${h(ref.explanation)}</p>` : ''}<p class="minitext">${[source(question.sourceUrl, question.sourceLabel), source(question.referenceUrl, '知识点依据')].filter(Boolean).join(' · ')}</p></div>
          ${reviewEditor(attempt, helper, !question.sourceId && !question.year && !question.license)}
          <div class="buttons"><button class="btn primary" ${quiz.practiceSource ? `data-action="${quiz.byDomain ? 'domain-practice' : 'source-practice'}" data-id="${h(quiz.practiceSource)}"` : 'data-action="start"'}>下一道</button><button class="btn ghost" data-action="nav" data-id="review">查看复盘</button></div>`
      : `<form data-form="quiz" class="stack">
          ${question.options.length ? `<fieldset class="rows"><legend>${multiple ? '选择所有正确答案' : '选择答案'}</legend>
          ${question.options.map((option, i) => `<label class="option"><input type="${multiple ? 'checkbox' : 'radio'}" name="answer" value="${i}" ${multiple ? '' : 'required'}><span class="letter">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]}.</span> ${h(option)}</label>`).join('')}</fieldset>
          <label>作答信心 <select name="confidence"><option value="">未选择</option><option value="sure">确定</option><option value="unsure">犹豫</option><option value="guess">猜测</option></select></label>` : `<p>${source(question.sourceUrl, '打开原题资料')}</p>`}
          <div><button class="btn primary" type="submit">${question.options.length ? '提交答案' : '标为已查看'}</button></div>
        </form>`}
    </section>`;
}

function reviewEditor(attempt, helper, allowAi) {
  return `<form data-form="reason" data-id="${h(attempt.id)}" class="stack note">
    ${attempt.originalReason || attempt.reason ? `<p><strong>最初的解释</strong>　${h(attempt.originalReason || attempt.reason)}</p>` : ''}
    <label>我的判断依据<textarea name="reason" maxlength="1000" placeholder="我当时为什么选它？">${h(attempt.reason)}</textarea></label>
    <div class="two-col"><label>错因<select name="cause"><option value="">待归因</option>${Object.entries(causeLabels).map(([value,label]) => `<option value="${h(value)}" ${attempt.cause===value?'selected':''}>${h(label)}</option>`).join('')}</select></label>
    <label class="option"><input name="approved" type="checkbox" ${attempt.reasonApproved ? 'checked' : ''}>已自行对照材料，理由成立</label></div>
    ${helper ? `<p class="minitext muted">${h(helper.prompt)}</p>${helper.example ? `<p class="minitext"><strong>对照说法</strong>　${h(helper.example)}</p>` : ''}` : ''}
    <div class="buttons"><button class="btn ghost" type="submit">保存复盘</button>${helper && allowAi ? `<button class="btn ghost" type="button" data-action="ai" data-id="${h(attempt.id)}">生成 AI 建议</button>` : ''}</div>
    ${attempt.ai ? `<div class="feedback"><h3>AI 错题分析</h3>${attempt.ai.testedPoint ? `<p><strong>考察知识点</strong>　${h(attempt.ai.testedPoint)}</p>` : ''}${attempt.ai.analysis ? `<p><strong>题干分析</strong>　${h(attempt.ai.analysis)}</p>` : ''}<p>${h(attempt.ai.wrongCause)}</p><p><strong>依据</strong>　${h(attempt.ai.grounding)}</p><p><strong>建议说法</strong>　${h(attempt.ai.rewrite)}</p><p>${h(attempt.ai.prompt)}</p></div>` : ''}
  </form>`;
}

const labelFor = {
  unseen: '未测', insufficient: '证据不足', observing: '继续观察', candidate: '待复测', improved: '已改善',
};

export function reviewView(state) {
  const bank = questionBank(state);
  const report = weeklyReport(state.attempts, dayKey(), bank);
  const rows = evidence(state.attempts, dayKey(), bank).filter(row => row.total > 0);
  const findQuestion = id => bank.find(question => question.id === id);
  const notebook = [...state.attempts].reverse().filter(item => item.external || item.correct === false || item.confidence === 'guess' || item.delayed);
  const ids = new Set(rows.flatMap(row => [...(row.evidenceIds ?? []), ...(row.retestIds ?? [])]));
  for (const attempt of [...state.attempts].reverse()) {
    if (ids.has(attempt.id) && !notebook.some(item => item.id === attempt.id)) notebook.push(attempt);
  }
  return `${heading('复盘与计划', '找出反复出现的错因，用独立的新题验证进步。')}
    <div class="dashboard" style="margin-top:0">
      <section class="panel">
        <div class="panel-heading"><h2>本周专项</h2><small>${h(report.start)} 至 ${h(report.end)}</small></div>
        ${rows.length ? rows.map(row => {
          const topic = findTopic(row.topicId);
          if (!topic) return '';
          const isPriority = report.priorities.some(priority => priority.topicId === row.topicId);
          const evidenceAttempt = state.attempts.find(item => item.id === row.evidenceIds?.at(-1));
          const guidance = evidenceAttempt ? reviewGuidance(findQuestion(evidenceAttempt.questionId), evidenceAttempt) : null;
          const note = row.dueDay ? `复测 ${h(row.dueDay)} · 已通过 ${count(row.reviewsPassed)}/2 次`
            : count(row.total) ? `独立首答 ${count(row.correct)}/${count(row.total)}，猜对 ${count(row.guessed)}` : '还没有独立作答证据';
          return `<article class="task"><span class="glyph" aria-hidden="true">${row.status === 'improved' ? '✓' : '◷'}</span>
            <div><h3>${h(topic.name)}</h3><p class="muted">${h(labelFor[row.status] ?? row.status)} · ${note}</p>
            ${isPriority ? `<p>${h(causeLabels[row.cause] ?? '复习考点')} · 预计 15 分钟 · ${source(topic.sourceUrl, topic.sourceLabel)}</p><p>${h(guidance?.task)} 完成两次跨日新题并核对理由。</p>` : ''}
            ${row.evidenceIds?.length ? `<p class="minitext">前测 ${evidenceLinks(row.evidenceIds,state)}${row.retestIds?.length ? ` · 复测 ${evidenceLinks(row.retestIds,state)}` : ''}</p>` : ''}</div>
            <button class="btn ghost tiny" data-action="start" data-id="${h(row.topicId)}">${row.dueDay && row.dueDay <= dayKey() ? '复测' : '练习'}</button></article>`;
        }).join('') : '<p class="muted">完成练习后，这里会显示需要复习的考点。</p>'}
      </section>
      <section class="panel"><h2>本周作答证据</h2>
        ${metrics([[`${count(report.correct)}/${count(report.total)}`,'独立首答'],[count(report.guessed),'猜对'],[count(report.repeats),'原题重做']])}
        ${report.topics.filter(row => row.total > 0 || row.repeats > 0).map(row => `<div class="task"><div><h3>${h(findTopic(row.topicId)?.name)}</h3><p>首答 ${count(row.correct)}/${count(row.total)} · 延迟新题 ${count(row.delayedCorrect)}/${count(row.delayedTotal)}</p></div></div>`).join('')}
        <p class="minitext muted">成绩以已核答案判分。外部整卷总分单独登记。</p>
      </section>
    </div>
    <section class="panel" style="margin-top:14px"><div class="panel-heading"><h2>错题与复测记录</h2><button class="btn ghost tiny" data-action="external">登记外部练习</button></div>
      <div class="stack">${notebook.length ? notebook.map(attempt => {
        const current = findQuestion(attempt.questionId);
        const question = current?.version === attempt.version ? current : null;
        const snapshot = attempt.snapshot ?? (question && {
          prompt: question.prompt, chosen: answerText(question, attempt.selected), answer: referenceAnswerText(question),
          explanation: question.explanation, sourceUrl: question.sourceUrl, sourceLabel: question.sourceLabel,
        });
        const helper = question ? reviewGuidance(question, attempt) : null;
        return `<details class="note" id="record-${h(attempt.id)}"><summary>${h(attempt.day)} · ${attempt.correct === false ? '错题' : attempt.confidence === 'guess' ? '猜对' : attempt.delayed ? '复测' : attempt.correct ? '答对' : '待核'} · ${h(snapshot?.prompt ?? [attempt.source || attempt.questionId, attempt.ref].filter(Boolean).join(' / '))}</summary>
          ${snapshot ? `<p>选择：${h(snapshot.chosen)} · 参考答案：${h(snapshot.answer)}</p><p>${h(snapshot.explanation)} ${source(snapshot.sourceUrl, snapshot.sourceLabel)}</p>` : ''}
          ${question ? `<div class="buttons"><button class="btn ghost tiny" data-action="repeat" data-id="${h(question.id)}">重做本题</button></div>` : attempt.version ? `<p class="minitext muted">归档版本 ${h(attempt.version)}</p>` : ''}
          ${helper?.task ? `<p class="minitext muted">${h(helper.task)}</p>` : ''}
          ${reviewEditor(attempt, helper, !question?.sourceId && !question?.year && !question?.license)}</details>`;
      }).join('') : '<p class="muted">完成一次练习后，这里会显示错题、猜对题和复测结果。</p>'}</div>
    </section>
    <section class="panel"><div class="panel-heading"><h2>外部整卷成绩</h2><button class="btn ghost tiny" data-action="external" data-id="mocks">登记总分</button></div>
      ${state.mocks.length ? [...state.mocks].reverse().map(mock => `<div class="task"><div><h3>${h(mock.title)}</h3><p class="muted">${h(mock.day)}${mock.minutes == null ? '' : ` · ${h(mock.minutes)} 分钟`}</p></div><div class="score"><strong>${h(mock.score)}/${h(mock.max)}</strong><progress value="${h(mock.score)}" max="${h(mock.max)}" aria-label="整卷得分比例"></progress></div></div>`).join('') : '<p class="muted">暂无整卷成绩。登记后可按日期比较。</p>'}</section>`;
}

function evidenceLinks(ids, state) {
  return ids.map(id => {
    const attempt = state.attempts.find(item => item.id === id);
    return attempt ? `<button class="btn link tiny" data-action="evidence" data-id="${h(id)}">${h(attempt.questionId || attempt.ref)} ↘</button>` : '';
  }).join(' ');
}

function experienceCheck(profile) {
  const threshold = { graduate: 1, undergraduate: 2, college: 4 }[profile.education];
  if (!threshold || profile.workYears === '' || profile.securityYears === '') return '';
  const meetsYears = profile.workYears >= threshold && profile.securityYears >= 1;
  return meetsYears ? '按填写信息达到手册年限门槛，工作经历由机构审核。'
    : '按填写信息尚未达到手册年限门槛，可向授权机构确认报考和后续注册安排。';
}

export function mapView(state, storageError) {
  const bank = questionBank(state);
  const rows = evidence(state.attempts, dayKey(), bank);
  const imported = state.importedQuestions?.length ?? 0;
  const sources = new Map((state.importedQuestions ?? []).map(q => [q.sourceId, q.sourceLabel]));
  for (const q of state.importedQuestions ?? []) {
    for (const ref of q.alsoIn ?? []) sources.set(ref.sourceId, ref.sourceLabel);
  }
  const mapped = (state.importedQuestions ?? []).filter(importedDomainId).length;
  return `${heading('考试地图', 'CISE / CISO · 2026 年 10 月版培训手册')}
    <div class="stack">
      <section class="panel"><div class="panel-heading"><h2>报名与考试规则</h2><button class="btn ghost tiny" data-action="profile">编辑备考资料</button></div>
        <p class="minitext muted">目标方向 ${h(state.profile.direction || '待选')} · 目标考期 ${h(state.profile.examDate || state.profile.targetMonth || '待确认')} · 注册条件 ${{pending:'待核对',verified:'已核对',question:'待机构答复'}[state.profile.qualification]}</p>
        ${experienceCheck(state.profile) ? `<p class="minitext">${experienceCheck(state.profile)}</p>` : ''}
        <div class="task"><span class="glyph" aria-hidden="true">▤</span><div><h3>注册条件与报名</h3><p>硕士及以上、本科、大专对应总工作经历至少 1、2、4 年，同时须具备至少 1 年信息安全工作经历。通过授权机构核对实际场次及材料。</p><p>${source(manual, '培训手册')} · ${source(registry, '授权机构名录')} · ${source(notices, '开班通知')}</p></div></div>
        <div class="task"><span class="glyph" aria-hidden="true">◷</span><div><h3>历史练习规则 · 目标场次待确认</h3><p>历史大纲载明 100 道单选，每题 1 分，70 分合格。2027 目标场次请核实题型、时长、合格线和各域权重。</p><p>${source(historical, '历史大纲')} · ${source(catalogue, '官方资料目录')}</p></div></div>
      </section>
      <section class="panel"><details><summary>考前八周怎么安排</summary><ol>
        <li><strong>第 1 周</strong>　核对资格与方向，做独立题建立覆盖基线。</li>
        <li><strong>第 2–4 周</strong>　配合授权课程读完首轮，每节补练并写出排除理由。</li>
        <li><strong>第 5–6 周</strong>　每周解决至多两个弱点，做跨日换题验证。</li>
        <li><strong>第 7–8 周</strong>　按当期规则做独立限时卷，登记分数并回看错题。</li>
      </ol></details></section>
      <section class="panel"><div class="panel-heading"><h2>练习题源</h2><button class="btn ghost tiny" data-action="import-questions" ${storageError ? 'disabled' : ''}>导入题库</button></div>
        <p>${storageError ? h(storageError) : imported ? `本机已导入 ${imported} 道题。` : '本机尚无导入题。'}</p>
        <p class="minitext">另外收录 ${externalQuestions.length} 道 OWASP 2025 公开练习，原题集于 2026 年发布。每题保留出处及许可。</p>
        <p class="minitext">${source(catalogue, '测评中心公开目录')} · ${source('https://me.51cto.com/p/22981.html?s=i', '51CTO 模拟题在线练习')}</p>
        ${sources.size ? `<p class="minitext muted">未逐题复核的题可按题源练习和记录错题，有答案时按题源判分。知识域掌握度使用已复核题。</p>
          ${[...sources].map(([id, label]) => {
            const rows = sourcePractice(state, id);
            const done = rows.filter(item => item.done).length;
            return task('▤', h(label), `已练 ${done} / ${rows.length} 道`, done < rows.length ? 'source-practice' : '', done ? '继续练习' : '开始练习', id);
          }).join('')}` : ''}
      </section>
      <section class="panel"><div class="panel-heading"><h2>14 个知识域</h2><small>${bank.length - imported} 道内置练习</small></div>
        ${imported ? `<p class="minitext muted">导入题中 ${mapped} 道按题意归域，${imported - mapped} 道仍可按题源练习。</p>` : ''}
        <div class="domain-grid">${domains.map(domain => {
          const topic = topics.find(item => item.domainId === domain.id);
          const builtIn = bank.filter(question => !question.sourceId && question.domainId === domain.id).length;
          const rows = sourcePractice(state, domain.id, true);
          return `<div class="domain available"><a href="#topic-${h(topic.id)}"><h3>${h(domain.name)}</h3></a>
            <small>${builtIn} 道内置${rows.length ? ` · ${rows.length} 道导入` : ''}</small>
            ${rows.some(item => !item.done) ? `<div class="buttons"><button class="btn ghost tiny" data-action="domain-practice" data-id="${h(domain.id)}">练导入题</button></div>` : ''}</div>`;
        }).join('')}</div>
      </section>
      <section class="panel"><div class="panel-heading"><h2>考点与材料</h2></div>
        ${topics.map(topic => {
          const row = rows.find(item => item.topicId === topic.id);
          const practiceCount = bank.filter(q => q.topicId === topic.id && q.verified && q.usage === 'practice').length;
          return `<div class="task" id="topic-${h(topic.id)}"><div><small>${h(domainName(topic.domainId))}</small><h3>${h(topic.name)}</h3><p>${h(topic.summary)}</p><p>${topic.sources.map(item => source(item.url,item.label)).join(' · ')} · ${practiceCount} 道练习 · 首答 ${count(row?.correct)}/${count(row?.total)}${row?.dueDay ? ` · 复测 ${h(row.dueDay)}` : ''}</p>
          <div class="buttons"><button class="btn ghost tiny" data-action="learn-note" data-id="${h(topic.id)}">记学习笔记</button><button class="btn ghost tiny" data-action="start" data-id="${h(topic.id)}">练这个考点</button></div></div></div>`;
        }).join('')}
        ${state.notes.length ? `<details class="note"><summary>我的笔记（${state.notes.length}）</summary>${[...state.notes].reverse().map(note => `<div class="task"><div><h3>${h(note.day)} · ${h(findTopic(note.topicId)?.name)}</h3><p>${h(note.text)}</p></div></div>`).join('')}</details>` : ''}
      </section>
    </div>`;
}
