import './styles.css';
import { domains, questions, topics } from './content.js';
import { answerAssessment, assessmentReport, createAssessment } from './assessment.js';
import { assessmentView } from './assessment-view.js';
import { answerText, classify, dayKey, gradeAnswer, nextQuestion, referenceAnswerText } from './learning.js';
import { initialState, validateState } from './state.js';
import { importQuestions, questionBank, sourcePractice, validSelection } from './question-bank.js';
import defaultBank from './default-bank.json';
import { loadTransferredBank } from './question-transfer.js';
import { importedDomainId } from './question-domains.js';
import { dailyPlan, latestDiagnostic, nextDiagnosticOrder } from './daily-plan.js';
import { answerMiniMock, createMiniMock } from './mini-mock.js';
import { openStorage } from './storage.js';
import { chrome, h, mapView, reviewView, todayView } from './views.js';

const app = document.querySelector('#app');
const transferCode = location.pathname === '/add-question-bank' ? location.hash.slice(1) : '';
if (transferCode) history.replaceState(null, '', '/');
const defaultBankText = JSON.stringify(defaultBank);
const defaultImportedQuestions = importQuestions(defaultBankText).items;
let state = { ...initialState(), importedQuestions: defaultImportedQuestions };
let storage;
let storageError = '';
let offlineReady = false;
let view = 'today';
let reportId = '';
let miniMockReportId = '';
let assessmentTab = '';
let trainingDomain = '';
let quiz;
let aiToken = '';
let queued = Promise.resolve();
let flashTimer;
let busy = false;

function storageStatus() {
  if (storageError) return { text: '存储未就绪', warning: true };
  if (!navigator.onLine) return { text: '离线 · 本机保存' };
  return { text: offlineReady ? '可离线练习' : 'SQLite 本机保存' };
}

function updateStatus() {
  const badge = document.querySelector('#status');
  if (!badge) return;
  const status = storageStatus();
  badge.textContent = status.text;
  badge.classList.toggle('warn', Boolean(status.warning));
}

function render(focus = false) {
  const openDetails = [...app.querySelectorAll('main details[open][id]')].map(node => node.id);
  app.innerHTML = chrome(view, storageStatus());
  const content = document.querySelector('#content');
  content.innerHTML = view === 'assessment' ? assessmentView(state, reportId, trainingDomain, storageError, { tab: assessmentTab, miniMockReportId })
    : view === 'map' ? mapView(state, storageError) : view === 'review' ? reviewView(state) : todayView(state, quiz, storageError);
  for (const id of openDetails) {
    const detail = document.getElementById(id);
    if (detail) detail.open = true;
  }
  if (focus) {
    content.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function tell(message) {
  const flash = document.querySelector('#flash');
  if (!flash) return;
  flash.textContent = message;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flash.textContent = ''; }, 5200);
}

function go(destination) {
  if (!['today', 'map', 'review', 'assessment'].includes(destination)) return;
  quiz = undefined;
  reportId = '';
  miniMockReportId = '';
  assessmentTab = '';
  trainingDomain = '';
  view = destination;
  render(true);
}

function requireStorage() {
  if (!storage) throw new Error(storageError || '本地数据库尚未打开。');
}

function commit(change) {
  requireStorage();
  const operation = queued.then(async () => {
    const next = structuredClone(state);
    change(next);
    if (!validateState(next)) throw new Error('记录格式不完整，请检查填写的内容。');
    await storage.save(next);
    state = next;
  });
  queued = operation.catch(() => {});
  return operation;
}

function dialogMarkup(title, content) {
  const dialog = document.querySelector('#dialog');
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<div class="panel-heading"><h2>${title}</h2><button class="btn ghost tiny" data-action="close-dialog">关闭</button></div>${content}`;
  if (!dialog.open) dialog.showModal();
  return dialog;
}

function choose(question, kind, practiceSource = '', byDomain = false) {
  requireStorage();
  quiz = { question, kind, practiceSource, byDomain, id: crypto.randomUUID(), started: performance.now() };
  view = 'today';
  render(true);
}

function start(topicId) {
  const topic = topics.find(item => item.id === topicId);
  const scheduled = dailyPlan(state).tasks.find(task => task.question && (!topic || task.topicId === topic.id));
  if (scheduled) {
    choose(scheduled.question, scheduled.kind === 'review' ? 'retest' : 'practice');
    return;
  }
  const selected = nextQuestion(state.attempts, dayKey(), topic?.id, questionBank(state));
  if (selected.question) choose(selected.question, selected.kind);
  else {
    if (quiz) go('review');
    tell(selected.message || '目前没有未见练习题。');
  }
}

function options(values, current) {
  return values.map(([value,label]) => `<option value="${h(value)}" ${value === current ? 'selected' : ''}>${h(label)}</option>`).join('');
}

function profileDialog() {
  const p = state.profile;
  dialogMarkup('个人备考资料', `<form data-form="profile" class="stack">
    <div class="two-col"><label>方向<select name="direction">${options([['','待选'],['CISE','CISE · 工程'],['CISO','CISO · 管理']], p.direction)}</select></label>
    <label>考试城市<input name="city" maxlength="60" value="${h(p.city)}"></label>
    <label>目标月份<input name="targetMonth" type="month" pattern="[0-9]{4}-[0-9]{2}" placeholder="2027-06" value="${h(p.targetMonth)}"></label>
    <label>已确认考试日<input name="examDate" type="date" value="${h(p.examDate)}"></label>
    <label>学历<select name="education">${options([['','待填写'],['graduate','硕士及以上'],['undergraduate','本科'],['college','大专'],['other','其他']], p.education)}</select></label>
    <label>每日可用分钟<input name="minutes" type="number" min="1" max="1440" required value="${h(p.minutes)}"></label>
    <label>总工作年限<input name="workYears" type="number" min="0" value="${h(p.workYears)}" step="0.1"></label>
    <label>安全相关工作年限<input name="securityYears" type="number" min="0" value="${h(p.securityYears)}" step="0.1"></label>
    <label>注册条件状态<select name="qualification">${options([['pending','待核对'],['verified','已核对'],['question','待机构答复']],p.qualification)}</select></label></div>
    <label>已有课程和练习材料<textarea name="resources" maxlength="600">${h(p.resources)}</textarea></label>
    <button class="btn primary" type="submit">保存资料</button>
  </form>`);
}

function externalDialog(mode) {
  const mocks = mode === 'mocks';
  dialogMarkup(mocks ? '登记整卷成绩' : '登记外部单题', `
    <div class="buttons"><button class="btn ${mocks?'ghost':'primary'} tiny" data-action="external">单题记录</button><button class="btn ${mocks?'primary':'ghost'} tiny" data-action="external" data-id="mocks">整卷总分</button></div>
    <form data-form="${mocks?'mock':'external'}" class="stack">
    <label>作答日期<input name="day" type="date" value="${dayKey()}" max="${dayKey()}" required></label>
    ${mocks ? `<label>试卷与来源<input name="title" maxlength="100" required></label>
      <div class="two-col"><label>得分<input type="number" min="0" step="0.01" name="score" required></label>
      <label>满分<input type="number" min="0.01" step="0.01" name="max" value="100" required></label></div>
      <label>用时（分钟）<input type="number" min="0" name="minutes"></label>
      <p class="minitext muted">总分记录用于比较个人趋势。</p>`
    : `<div class="two-col"><label>平台或材料名称<input name="source" maxlength="100" required></label>
      <label>练习题号<input name="ref" maxlength="60"></label></div>
      <label>作答结果<select name="result"><option value="wrong">答错</option><option value="correct">答对</option><option value="guess">猜对</option><option value="unknown">待核</option></select></label>
      <label>个人复盘<textarea name="reason" maxlength="1000"></textarea></label>
      <p class="minitext muted">仅登记题号和自己的笔记。未核对的外部题不会计入知识点掌握统计。</p>`}
    <button class="btn primary" type="submit">保存记录</button></form>`);
}

function importDialog() {
  dialogMarkup('导入练习题库', `<p>选择单个题库或合并题库的 JSON 文件。支持单选和多选，导入后在考试地图按来源练习。</p>
    <p><a href="/bank-template.json" download>下载题库模板</a></p>
    <details><summary>查看可用考点编号</summary><ul>${topics.map(topic => `<li><code>${h(topic.id)}</code> · ${h(topic.name)}</li>`).join('')}</ul></details>
    <form data-form="import-questions" class="stack">
      <label>题库文件<input type="file" name="bank" accept=".json,application/json" required></label>
      <button class="btn primary" type="submit">导入到本机</button>
      <p role="alert" class="minitext" data-dialog-error></p>
    </form>
    <details class="note"><summary>使用手机导入链接</summary>
      <form data-form="import-transfer" class="stack">
        <label>个人题库链接或密钥<input name="code" type="password" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <button class="btn ghost" type="submit">导入链接中的题库</button>
        <p role="alert" class="minitext" data-dialog-error></p>
      </form>
    </details>`);
}

async function addQuestionBank(contents) {
  let result;
  await commit(next => {
    result = importQuestions(contents, next.importedQuestions);
    next.importedQuestions = result.items;
  });
  go('today');
  tell(`新增 ${result.added} 道题，本机已有 ${result.items.length} 道导入题。`);
}

function settingsDialog() {
  dialogMarkup('设备与备份', `<p>手机浏览器打开正式域名后，可用 Safari 分享菜单或 Chrome 菜单添加到主屏幕。等到显示“可离线练习”后再断网。</p>
    <p>请将 .db 备份保存到“文件”。换设备、换域名或清理站点数据时可从备份恢复。</p>
    <div class="buttons"><button class="btn primary" data-action="export-db">导出 SQLite 备份</button><button class="btn ghost" data-action="pick-db">导入备份</button>
      <input hidden id="backup-file" type="file" accept=".db,.sqlite,.sqlite3,application/x-sqlite3"></div>`);
}

function feedbackDialog(id) {
  const attempt = state.attempts.find(item => item.id === id);
  if (!attempt?.reason?.trim()) throw new Error('请先保存你当时的判断依据。');
  if (!navigator.onLine) throw new Error('当前处于离线状态，联网后可生成 AI 建议。');
  if (!questions.some(q => q.id === attempt.questionId && q.version === attempt.version)) {
    throw new Error('本题版本已归档，请使用原作答依据复盘。');
  }
  dialogMarkup('生成 AI 表达建议', `<p>本次题意、选项、已核依据和你的解释将发送给 DeepSeek。建议会保存到当前设备。</p>
    <form data-form="ai" data-id="${h(id)}" class="stack">
    <label>个人访问口令<input name="token" type="password" value="${h(aiToken)}" autocomplete="off" required placeholder="部署时配置的个人口令"></label>
    <button class="btn primary" type="submit">发送并生成建议</button><p role="alert" class="muted minitext" data-dialog-error></p></form>`);
}

async function requestFeedback(id, token) {
  const attempt = state.attempts.find(item => item.id === id);
  const q = questions.find(item => item.id === attempt.questionId);
  const topic = topics.find(item => item.id === attempt.topicId);
  const response = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({
      topic: topic.name, topicDetails: topic.summary, rationale: attempt.reason, reference: q.explanation + '\n' + q.sourceUrl,
      question: q.prompt, chosenAnswer: q.options[attempt.selected], correctAnswer: q.options[q.answer],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'AI 暂不可用，请稍后重试。');
  if (!['wrongCause','grounding','rewrite','prompt'].every(key => typeof result[key] === 'string' && result[key].trim())) {
    throw new Error('AI 没有返回完整的建议。');
  }
  await commit(next => {
    const record = next.attempts.find(item => item.id === id);
    if (record.reason !== attempt.reason) throw new Error('这条复盘已更新，请重新生成建议。');
    record.ai = { wrongCause: result.wrongCause, grounding: result.grounding, rewrite: result.rewrite, prompt: result.prompt };
    for (const key of ['testedPoint', 'analysis']) {
      if (typeof result[key] === 'string') record.ai[key] = result[key];
    }
  });
  aiToken = token;
}

function practicePlanDialog(topicId) {
  const topic = topics.find(item => item.id === topicId);
  if (!topic) return;
  if (!navigator.onLine) throw new Error('当前处于离线状态，联网后可生成 AI 加练。');
  dialogMarkup('生成 AI 加练', `<p>${h(topic.name)}。发送该考点的公开依据和今日任务类型，生成一道新的模拟题。</p>
    <form data-form="ai-plan" data-id="${h(topic.id)}" class="stack">
      <label>个人访问口令<input name="token" type="password" value="${h(aiToken)}" autocomplete="off" required></label>
      <button class="btn primary" type="submit">生成学习任务和新题</button>
      <p role="alert" class="minitext" data-dialog-error></p>
    </form>`);
}

function openPracticePlan(id, checked = null) {
  const task = state.aiTasks?.find(item => item.id === id);
  if (!task) return;
  const answer = checked == null ? '' : `<div class="feedback ${checked === task.answerIndex ? 'good' : 'bad'}">
    <p>AI 参考答案：${h(task.options[task.answerIndex])}</p><p>${h(task.explanation)}</p></div>`;
  dialogMarkup('AI 加练 · 待核', `<p>${h(task.task)}</p><p><strong>${h(task.question)}</strong></p>
    ${answer || `<form data-form="check-ai-plan" data-id="${h(id)}" class="stack">
      <fieldset class="rows"><legend>先独立作答</legend>${task.options.map((option, index) => `<label class="option"><input type="radio" name="answer" value="${index}" required>${h(option)}</label>`).join('')}</fieldset>
      <button class="btn primary" type="submit">核对 AI 参考答案</button>
    </form>`}
    <p class="minitext muted">生成题供加练，得分不计入掌握度。</p>`);
}

async function requestPracticePlan(topicId, token) {
  const topic = topics.find(item => item.id === topicId);
  const planned = dailyPlan(state).tasks.find(task => task.topicId === topicId);
  const example = questions.find(question => question.topicId === topicId);
  const response = await fetch('/api/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({
      topic: topic.name, reference: topic.summary + '\n' + topic.sourceUrl,
      example: example.prompt, summary: planned?.message || '请用未见过的场景检验本考点。',
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'AI 暂不可用，请稍后重试。');
  const { task, question, options, answerIndex, explanation } = result;
  const record = { id: crypto.randomUUID(), day: dayKey(), topicId, task, question, options, answerIndex, explanation };
  await commit(next => {
    next.aiTasks = [...(next.aiTasks ?? []).filter(item => item.day !== record.day || item.topicId !== topicId), record];
  });
  aiToken = token;
  render();
  openPracticePlan(record.id);
}

function domainPlanDialog() {
  if (!navigator.onLine) throw new Error('联网后可生成 AI 学习规划。');
  dialogMarkup('AI 学习规划', `<p>根据能力摸底、各域作答统计和剩余学习时间生成建议。</p>
    <form data-form="ai-domain-plan" class="stack">
      <label>个人访问口令<input name="token" type="password" value="${h(aiToken)}" autocomplete="off" required></label>
      <button class="btn primary" type="submit">生成学习规划</button>
      <p role="alert" class="minitext" data-dialog-error></p>
    </form>`);
}

async function requestDomainPlan(token) {
  const bank = questionBank(state);
  const plan = dailyPlan(state, dayKey(), bank);
  const baseline = latestDiagnostic(state, plan.day)?.report?.domains ?? [];
  const rows = domains.map(({ id }) => {
    const result = baseline.find(item => item.domainId === id);
    return { id, total: result?.total ?? 0, wrong: result?.wrong ?? 0, uncertain: result?.uncertain ?? 0,
      practiceTotal: 0, practiceWrong: 0 };
  });
  const topicDomains = new Map(topics.map(topic => [topic.id, topic.domainId]));
  for (const item of classify(state.attempts, plan.day, bank).records) {
    if (item.repeated) continue;
    const row = rows.find(domain => domain.id === topicDomains.get(item.topicId));
    row.total++;
    if (!item.correct) row.wrong++;
    else if (['guess', 'unsure'].includes(item.confidence) && !item.reasonApproved) row.uncertain++;
  }
  const imported = new Map((state.importedQuestions ?? []).filter(q => !q.verified).map(q => [q.id, q]));
  const seen = new Set();
  for (const item of state.attempts) {
    const question = imported.get(item.questionId);
    if (!question || item.day > plan.day || item.version !== question.version || seen.has(question.groupId)) continue;
    seen.add(question.groupId);
    const row = rows.find(domain => domain.id === importedDomainId(question));
    if (!row || typeof item.correct !== 'boolean') continue;
    row.practiceTotal++;
    if (!item.correct) row.practiceWrong++;
  }
  const focusDomainId = plan.tasks[0]?.domainId || state.profile.focusDomain || domains[0].id;
  const response = await fetch('/api/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ mode: 'domain-plan', day: plan.day, minutes: Math.min(1440, plan.remainingMinutes), focusDomainId, domains: rows }),
    signal: AbortSignal.timeout(30_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'AI 暂不可用，请稍后重试。');
  const name = domains.find(domain => domain.id === result.recommendedDomainId)?.name;
  if (!name || !result.todayTask || !result.nextFocus) throw new Error('AI 没有返回完整的学习规划。');
  aiToken = token;
  dialogMarkup('AI 学习规划', `<div class="stack">
    <p><strong>当前优先知识域</strong>　${h(name)}</p>
    <div><h3>今天怎么练</h3><p>${h(result.todayTask)}</p></div>
    <div><h3>后续学习重点</h3><p>${h(result.nextFocus)}</p></div>
    <button class="btn ghost" type="button" data-action="nav" data-id="today">回到今日训练计划</button>
  </div>`);
}

function noteDialog(id, recall = false, domain = '') {
  const topic = topics.find(item => item.id === id);
  dialogMarkup(recall ? '记闭卷回忆' : '记学习笔记', `<p>${h(topic.name)}</p><form data-form="note" data-id="${h(id)}" data-domain="${h(domain)}" class="stack">
    ${recall ? '<input type="hidden" name="kind" value="recall">' : ''}
    <label>${recall ? '不看材料，写出你的判断依据' : '我学到了什么'}<textarea name="text" maxlength="1500" required></textarea></label>
    <button class="btn primary" type="submit">保存笔记</button></form>`);
}

let restoreBytes;
async function handleAction(action, id) {
  switch (action) {
    case 'nav': go(id); break;
    case 'assessment-new':
      await commit(next => {
        const session = createAssessment(next, dayKey());
        (next.assessments ??= []).push(session);
      });
      quiz = undefined;
      reportId = '';
      miniMockReportId = '';
      trainingDomain = '';
      assessmentTab = 'baseline';
      view = 'assessment';
      render(true);
      break;
    case 'assessment-tab':
      assessmentTab = id === 'mini-mock' ? 'mini-mock' : 'baseline';
      trainingDomain = '';
      render(true);
      break;
    case 'assessment-tab-open':
      quiz = undefined;
      reportId = '';
      miniMockReportId = '';
      trainingDomain = '';
      assessmentTab = 'baseline';
      view = 'assessment';
      render(true);
      break;
    case 'mini-mock-open':
      quiz = undefined;
      reportId = '';
      miniMockReportId = '';
      trainingDomain = '';
      assessmentTab = 'mini-mock';
      view = 'assessment';
      render(true);
      break;
    case 'mini-mock-start':
      await commit(next => {
        const session = createMiniMock(next, dayKey());
        (next.miniMocks ??= []).push(session);
      });
      quiz = undefined;
      reportId = '';
      miniMockReportId = '';
      trainingDomain = '';
      assessmentTab = 'mini-mock';
      view = 'assessment';
      render(true);
      break;
    case 'assessment-focus':
      if (id && !domains.some(d => d.id === id)) throw new Error('请选择有效的学习域。');
      await commit(next => { next.profile.focusDomain = id; });
      trainingDomain = id;
      render();
      tell(id ? '已更新今日计划的优先训练域。' : '已恢复根据测验和练习结果推荐。');
      break;
    case 'assessment-task': {
      const domain = topics.find(t => t.id === id)?.domainId;
      const item = domain && dailyPlan(state, dayKey(), undefined, domain).tasks.find(t => t.topicId === id);
      if (!item) throw new Error('当日计划已更新，请重新查看任务。');
      if (item.question) choose(item.question, item.kind === 'review' ? 'retest' : 'practice');
      else noteDialog(id, true, domain);
      break;
    }
    case 'start': start(id); break;
    case 'domain-practice':
    case 'source-practice': {
      const byDomain = action === 'domain-practice';
      const next = sourcePractice(state, id, byDomain).find(item => !item.done);
      if (next) choose(next.question, 'practice', id, byDomain);
      else {
        go('map');
        tell('已完成这一组的首轮练习。');
      }
      break;
    }
    case 'end-quiz': go(quiz?.practiceSource ? 'map' : 'today'); break;
    case 'reload': location.reload(); break;
    case 'repeat': {
      const question = questionBank(state).find(q => q.id === id);
      if (question) choose(question, 'repeat');
      break;
    }
    case 'evidence': {
      const record = document.getElementById('record-' + id);
      if (record) {
        record.open = true;
        record.querySelector('summary').focus();
        record.scrollIntoView({ block: 'nearest' });
      }
      break;
    }
    case 'profile': requireStorage(); profileDialog(); break;
    case 'external': requireStorage(); externalDialog(id); break;
    case 'import-questions': requireStorage(); importDialog(); break;
    case 'settings': settingsDialog(); break;
    case 'learn-note': requireStorage(); noteDialog(id); break;
    case 'recall': requireStorage(); noteDialog(id, true); break;
    case 'ai': requireStorage(); feedbackDialog(id); break;
    case 'ai-plan': requireStorage(); practicePlanDialog(id); break;
    case 'ai-domain-plan': requireStorage(); domainPlanDialog(); break;
    case 'open-ai-plan': openPracticePlan(id); break;
    case 'close-dialog': document.querySelector('#dialog').close(); restoreBytes = undefined; break;
    case 'pick-db': requireStorage(); document.querySelector('#backup-file').click(); break;
    case 'export-db': {
      requireStorage();
      const bytes = await storage.exportDb();
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-sqlite3' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cisp-' + dayKey() + '.db';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      tell('SQLite 备份已生成。');
      break;
    }
    case 'restore-db': {
      requireStorage();
      if (!restoreBytes) throw new Error('请先选择备份文件。');
      state = await storage.importDb(restoreBytes);
      restoreBytes = undefined;
      go('today');
      tell('已恢复备份。');
      break;
    }
  }
}

async function submit(form) {
  const get = name => String(data.get(name) ?? '').trim();
  const numberOrEmpty = name => get(name) === '' ? '' : Number(get(name));
  const data = new FormData(form);
  const id = form.dataset.id;
  const common = { id: crypto.randomUUID(), day: get('day') || dayKey() };
  const action = form.dataset.form;
  if (action === 'assessment-answer') {
    if (!data.has('answer') || !data.has('confidence')) throw new Error('请先选择答案和把握程度。');
    await commit(next => {
      const session = next.assessments?.find(s => s.id === id);
      if (!session) throw new Error('未找到当前摸底记录。');
      answerAssessment(session, form.dataset.question, Number(get('answer')), get('confidence'), common.day);
      if (session.completedDay) {
        session.attemptCountAtCompletion = next.attempts.length;
        session.noteCountAtCompletion = next.notes.length;
        session.completedOrder = nextDiagnosticOrder(next);
      }
    });
    assessmentTab = 'baseline';
    render(true);
    return;
  }
  if (action === 'mini-mock-answer') {
    if (!data.has('answer') || !data.has('confidence')) throw new Error('请先选择答案和把握程度。');
    let completedNow = false;
    await commit(next => {
      const session = next.miniMocks?.find(s => s.id === id);
      if (!session) throw new Error('未找到当前阶段小模考记录。');
      answerMiniMock(session, form.dataset.question, Number(get('answer')), get('confidence'), common.day);
      if (session.completedDay) {
        completedNow = true;
        session.attemptCountAtCompletion = next.attempts.length;
        session.noteCountAtCompletion = next.notes.length;
        session.completedOrder = nextDiagnosticOrder(next);
        next.profile.focusDomain = '';
      }
    });
    assessmentTab = 'mini-mock';
    if (completedNow) {
      miniMockReportId = id;
      trainingDomain = '';
      tell('阶段小模考已交卷，已根据本次表现更新薄弱域训练优先级。');
    }
    render(true);
    return;
  }
  if (action === 'import-questions') {
    const file = data.get('bank');
    if (!(file instanceof File) || file.size === 0) throw new Error('请先选择题库文件。');
    const contents = await file.text();
    await addQuestionBank(contents);
    return;
  }
  if (action === 'import-transfer') {
    requireStorage();
    await addQuestionBank(await loadTransferredBank(get('code')));
    return;
  }
  if (action === 'quiz') {
    const { question, id: attemptId, kind, started } = quiz;
    const selections = data.getAll('answer').map(Number);
    const selected = Array.isArray(question.answer) ? selections : selections[0] ?? null;
    if ((question.options.length > 0 || selected !== null) && !validSelection(selected, question.options.length)) {
      throw new Error('请先选择答案。');
    }
    await commit(next => {
      if (next.attempts.some(item => item.id === attemptId)) return;
      const seen = next.attempts.some(item => item.groupId === question.groupId);
      next.attempts.push({
        ...common, id: attemptId, questionId: question.id, topicId: question.topicId,
        version: question.version, groupId: question.groupId, selected,
        snapshot: {
          prompt: question.prompt, chosen: answerText(question, selected), answer: referenceAnswerText(question),
          explanation: question.explanation, sourceUrl: question.sourceUrl, sourceLabel: question.sourceLabel,
        },
        correct: gradeAnswer(question, selected, Boolean(question.sourceId)), confidence: get('confidence'),
        seen, verified: question.verified, delayed: kind === 'retest' && !seen,
        seconds: Math.floor((performance.now() - started) / 1000), reason: '', cause: '', reasonApproved: false,
      });
    });
    render(true);
    return;
  }
  if (action === 'ai-plan') {
    await requestPracticePlan(id, get('token'));
    return;
  }
  if (action === 'ai-domain-plan') {
    await requestDomainPlan(get('token'));
    return;
  }
  if (action === 'check-ai-plan') {
    if (data.has('answer')) openPracticePlan(id, Number(get('answer')));
    return;
  }
  if (action === 'ai') {
    await requestFeedback(id, get('token'));
    render();
    tell('AI 建议已保存到本机。');
    return;
  }
  if (action === 'note' && !get('text')) throw new Error('请先填写笔记。');
  if (action === 'mock' && Number(get('score')) > Number(get('max'))) throw new Error('得分应小于或等于满分。');
  if (action === 'reason' && data.has('approved') && !get('reason')) throw new Error('请先填写理由，再确认理由成立。');
  await commit(next => {
    switch (action) {
      case 'reason': {
        const attempt = next.attempts.find(item => item.id === id);
        if (attempt.reason !== get('reason')) delete attempt.ai;
        if (!attempt.originalReason && get('reason')) attempt.originalReason = get('reason');
        attempt.reason = get('reason');
        attempt.cause = get('cause');
        attempt.reasonApproved = data.has('approved');
        break;
      }
      case 'external': {
        const result = get('result');
        next.attempts.push({ ...common, external: true, source: get('source'), ref: get('ref'),
          correct: result === 'unknown' ? null : result !== 'wrong',
          confidence: result === 'guess' ? 'guess' : '', seen: false, verified: false, delayed: false,
          reason: get('reason'), originalReason: get('reason'), cause: '', reasonApproved: false });
        break;
      }
      case 'mock':
        next.mocks.push({ ...common, title: get('title'), score: Number(get('score')), max: Number(get('max')),
          minutes: numberOrEmpty('minutes') === '' ? null : numberOrEmpty('minutes') });
        break;
      case 'note':
        next.notes.push({ ...common, topicId: id, text: get('text'),
          ...(get('kind') === 'recall' ? { kind: 'recall', minutes: dailyPlan(state, dayKey(), undefined, form.dataset.domain).tasks.find(item => item.topicId === id && item.kind === 'recall')?.minutes ?? 3 } : {}) });
        break;
      case 'profile': {
        for (const key of ['direction','examDate','targetMonth','city','education','qualification','resources']) next.profile[key] = get(key);
        for (const key of ['minutes','workYears','securityYears']) next.profile[key] = numberOrEmpty(key);
        break;
      }
    }
  });
  render();
  tell('已保存到本机。');
}

async function run(operation, element) {
  if (busy) return;
  busy = true;
  if (element) element.disabled = true;
  try {
    await operation();
  } catch (error) {
    const inline = element?.form?.querySelector('[data-dialog-error]')
      || document.querySelector('dialog[open] [data-dialog-error]');
    const message = error?.name === 'TimeoutError' ? 'AI 请求超时，请稍后重试。' : error?.message || '操作未成功。';
    if (inline) inline.textContent = message;
    tell(message);
  } finally {
    if (element) element.disabled = false;
    busy = false;
  }
}

app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (button) run(() => handleAction(button.dataset.action, button.dataset.id), button);
});
app.addEventListener('submit', event => {
  if (!event.target.matches('form[data-form]')) return;
  event.preventDefault();
  run(() => submit(event.target), event.submitter);
});
app.addEventListener('change', event => {
  if (event.target.id === 'assessment-history' || event.target.id === 'training-domain' || event.target.id === 'mini-mock-history') {
    if (event.target.id === 'training-domain') {
      trainingDomain = event.target.value;
      render();
      document.getElementById('training-domain')?.focus({ preventScroll: true });
    } else if (event.target.id === 'mini-mock-history' && event.target.value) {
      miniMockReportId = event.target.value;
      assessmentTab = 'mini-mock';
      trainingDomain = '';
      render(true);
    } else if (event.target.value) {
      reportId = event.target.value;
      assessmentTab = 'baseline';
      trainingDomain = '';
      render(true);
    }
    return;
  }
  if (event.target.id !== 'backup-file') return;
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  restoreBytes = undefined;
  run(async () => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const backup = await storage.inspectDb(bytes);
    restoreBytes = bytes;
    dialogMarkup('确认恢复 SQLite 备份', `<p>备份时间 ${h(new Date(backup.exportedAt ?? backup.savedAt).toLocaleString('zh-CN'))}，包含 ${backup.state.attempts.length} 次练习作答、${backup.state.assessments?.length ?? 0} 次摸底${backup.state.miniMocks?.length ? `、${backup.state.miniMocks.length} 次阶段模考` : ''}、${backup.state.notes.length} 条笔记、${(backup.state.importedQuestions ?? []).length} 道导入题。</p>
      <p>恢复将替换此设备现有练习数据。</p><div class="buttons"><button class="btn primary" data-action="restore-db">确认恢复</button><button class="btn ghost" data-action="close-dialog">取消</button></div>`);
  });
});
window.addEventListener('online', updateStatus);
window.addEventListener('offline', updateStatus);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !quiz && !document.querySelector('dialog[open]') && view === 'today') render();
});

try {
  storage = await openStorage(validateState);
  const saved = await storage.read();
  if (saved) {
    const merged = importQuestions(defaultBankText, saved.importedQuestions ?? []);
    if (merged.items.length !== (saved.importedQuestions?.length ?? 0)
        || JSON.stringify(merged.items) !== JSON.stringify(saved.importedQuestions)) {
      saved.importedQuestions = merged.items;
      await storage.save(saved);
    }
    state = saved;
  } else {
    state = { ...initialState(), importedQuestions: defaultImportedQuestions };
    await storage.save(state);
  }
  if (!validateState(state)) throw new Error('本地学习数据格式无法识别。');
} catch (error) {
  storage?.close();
  storage = undefined;
  storageError = error?.message || 'SQLite 未能启动。请在支持本地文件系统的正常浏览窗口中打开。';
}
render();

if (transferCode) {
  run(async () => {
    requireStorage();
    try {
      await addQuestionBank(await loadTransferredBank(transferCode));
    } catch (error) {
      importDialog();
      throw error;
    }
  });
}

if (storage && import.meta.env.PROD && 'serviceWorker' in navigator) {
  const markOfflineReady = () => {
    if (!navigator.serviceWorker.controller) return;
    offlineReady = true;
    updateStatus();
  };
  navigator.serviceWorker.addEventListener('controllerchange', markOfflineReady);
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)
    .then(markOfflineReady).catch(() => {});
}
