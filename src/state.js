import { validImportedQuestions, validSelection } from './question-bank.js';
import { domains } from './content.js';
import { localDay, validAssessment } from './assessment.js';
import { validMiniMock } from './mini-mock.js';

export function initialState() {
  return {
    version: 1,
    profile: {
      direction: '', examDate: '', targetMonth: '', city: '', minutes: 45, focusDomain: '',
      education: '', workYears: '', securityYears: '', qualification: 'pending', resources: '',
    },
    attempts: [],
    notes: [],
    mocks: [],
    importedQuestions: [],
    aiTasks: [],
    assessments: [],
    miniMocks: [],
  };
}

const isText = value => typeof value === 'string';
const nonempty = value => isText(value) && value.trim().length > 0;
const number = value => Number.isFinite(value) && value >= 0;
const optional = (value, check) => value == null || check(value);
const texts = (obj, keys) => keys.every(key => isText(obj[key]));
const inValues = (value, allowed) => allowed.includes(value);

function profileValid(profile) {
  return profile && texts(profile, ['city', 'resources'])
    && (profile.focusDomain === undefined || profile.focusDomain === '' || domains.some(d => d.id === profile.focusDomain))
    && inValues(profile.direction, ['', 'CISE', 'CISO'])
    && inValues(profile.education, ['', 'graduate', 'undergraduate', 'college', 'other'])
    && inValues(profile.qualification, ['pending', 'verified', 'question'])
    && (profile.examDate === '' || localDay(profile.examDate))
    && (profile.targetMonth === '' || localDay(profile.targetMonth + '-01'))
    && number(profile.minutes) && profile.minutes > 0
    && ['workYears', 'securityYears'].every(key => profile[key] === '' || number(profile[key]));
}

function attemptValid(item) {
  return item && localDay(item.day) && isText(item.reason)
    && (typeof item.correct === 'boolean' || item.correct === null)
    && typeof item.seen === 'boolean'
    && inValues(item.confidence, ['', 'sure', 'unsure', 'guess'])
    && inValues(item.cause, ['', 'concept', 'constraint', 'order', 'other'])
    && typeof item.reasonApproved === 'boolean'
    && (!item.reasonApproved || nonempty(item.reason))
    && optional(item.seconds, number)
    && optional(item.originalReason, isText)
    && optional(item.snapshot, value => texts(value, ['prompt', 'chosen', 'answer', 'explanation', 'sourceUrl', 'sourceLabel']))
    && optional(item.ai, value => texts(value, ['wrongCause', 'grounding', 'rewrite', 'prompt']))
    && (item.external === true
      ? nonempty(item.source) && isText(item.ref) && item.verified === false
      : nonempty(item.questionId) && (item.verified ? nonempty(item.topicId) : isText(item.topicId))
        && nonempty(item.groupId) && nonempty(item.version)
        && (item.verified ? Number.isInteger(item.selected) && item.selected >= 0
          : item.selected === null || validSelection(item.selected, 26))
        && typeof item.verified === 'boolean' && typeof item.delayed === 'boolean');
}

function listValid(items, validate) {
  return Array.isArray(items) && items.every(item => nonempty(item?.id) && validate(item))
    && new Set(items.map(item => item.id)).size === items.length;
}

function completionCountValid(count, session, records) {
  return count === undefined || (session.completedDay !== null && Number.isInteger(count)
    && count >= 0 && count <= records?.length);
}

function orderValid(order, session) {
  return order === undefined || (session.completedDay !== null && Number.isInteger(order) && order > 0);
}

export function validateState(state) {
  return state?.version === 1 && profileValid(state.profile)
    && (state.assessments === undefined || (listValid(state.assessments, validAssessment)
      && state.assessments.every((session, i) => (session.completedDay !== null || i === state.assessments.length - 1)
        && completionCountValid(session.attemptCountAtCompletion, session, state.attempts)
        && completionCountValid(session.noteCountAtCompletion, session, state.notes)
        && orderValid(session.completedOrder, session)
        && (session.repeat === undefined || session.repeat === (i > 0)))))
    && (state.miniMocks === undefined || (listValid(state.miniMocks, validMiniMock)
      && state.miniMocks.every((session, i) => (session.completedDay !== null || i === state.miniMocks.length - 1)
        && (i === 0 || session.milestone > state.miniMocks[i - 1].milestone)
        && completionCountValid(session.attemptCountAtCompletion, session, state.attempts)
        && completionCountValid(session.noteCountAtCompletion, session, state.notes)
        && orderValid(session.completedOrder, session))))
    && (state.importedQuestions === undefined || validImportedQuestions(state.importedQuestions))
    && (state.aiTasks === undefined || listValid(state.aiTasks, item => localDay(item.day)
      && texts(item, ['topicId', 'task', 'question', 'explanation'])
      && Array.isArray(item.options) && item.options.length === 4 && item.options.every(nonempty)
      && Number.isInteger(item.answerIndex) && item.answerIndex >= 0 && item.answerIndex < item.options.length))
    && listValid(state.attempts, attemptValid)
    && listValid(state.notes, item => localDay(item.day) && nonempty(item.topicId) && isText(item.text))
    && listValid(state.mocks, item => localDay(item.day) && nonempty(item.title)
      && number(item.score) && number(item.max) && item.max > 0 && item.score <= item.max
      && optional(item.minutes, number));
}
