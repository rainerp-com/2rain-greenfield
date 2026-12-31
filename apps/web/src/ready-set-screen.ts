/**
 * BOOKS-START-1: the one form, proposal and progress of every ready-made set.
 * What it asks and does is data of the set and of the step catalogue; this file
 * knows no set, no act and no engine by name.
 */
import { pickedByWords } from '../../../packages/canonical-model/src/ask-list.js';
import {
  LEFT_OUT,
  LIST_GIVEN,
  pickablesOf,
  rowsFilled,
  type ReadySet,
  type SetAnswers,
} from '../../../packages/canonical-model/src/ready-set.js';
import { onceWords } from '../../../packages/postgres-provider/src/ready-set-run.js';
import type {
  ReadySetAnswer,
  ReadySetGateway,
  ReadySetOffered,
  ReadySetReview,
  ReadySetShown,
  ReadySetStepShown,
} from '../../../packages/postgres-provider/src/ready-set-run.js';
import type { StepPart } from '../../../packages/postgres-provider/src/step-engines.js';
import type { FileImportState } from '../../../packages/runtime/src/record-file-import.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml as h } from './html.js';
import { ASK_SEARCH, stepAskControl } from './step-button.js';

export type { ReadySetGateway };
/** The address of a set, and of the company it is filled in for. */
export const READY_SET = 'readySet';
export const SET_COMPANY = 'setCompany';
const ANSWER = 'ask:';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

export const readySetHref = (setId: string, company: string): string =>
  `/?${new URLSearchParams({ [READY_SET]: setId, [SET_COMPANY]: company }).toString()}`;

/** Which set of which company an address is of; null for any other address. */
export function readySetAt(
  url: URL,
): { readonly setId: string; readonly company: string } | null {
  if (!url.searchParams.has(READY_SET)) return null;
  const setId = url.searchParams.get(READY_SET) ?? '';
  const company = url.searchParams.get(SET_COMPANY) ?? '';
  return UUID.test(company) ? { setId, company } : { setId: '', company: '' };
}

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
const heading = (title: string) => `<header><h1>${h(title)}</h1></header>`;
const names = (all: readonly string[]) =>
  all.map((one) => `“${one}”`).join(' and ');

/** What Today offers: the words are the set's own. */
export const readySetOffers = (
  offers: readonly ReadySetOffered[],
  company: string,
  /** Every set this person may do here, also one that is not offered. */
  all: number,
): string =>
  offers
    .map(({ setId, label, says, lacks, begun, held }) => {
      const url = readySetHref(setId, company);
      return `<section class="panel" data-ready-set-offer="${h(setId)}"><h2>${h(label)}</h2><p>${h(begun ? 'This was begun and is not done yet.' : says)}</p>${
        lacks.length
          ? `<p data-ready-set-lacks>To do it you also need the right to ${h(names(lacks))}. Ask whoever gives out rights here.</p>`
          : held
            ? `<p data-ready-set-held>${h(held)}</p>`
            : `<p><a class="primary-action" href="${h(url)}">${begun ? 'Go on' : 'Start'}</a></p>`
      }<form method="post" action="${h(url)}">${hidden('setStage', 'notForMe')}${hidden('setRevision', '0')}<button class="secondary-action">Not for me</button></form></section>`;
    })
    .join('') +
  (all
    ? `<p><a href="${h(readySetHref('', company))}" data-ready-sets>Ready-made sets (${String(all)})</a></p>`
    : '');

interface Drawing {
  readonly url: string;
  readonly parts: (parts: readonly StepPart[]) => string;
}
interface Page {
  readonly title: string;
  readonly html: string;
  readonly status: number;
}

/** Beside the address of a page of files: the step of a set its list is for. */
export const LIST_FOR = 'importSet';
/** Beside that: another file is given, whatever was given before. */
export const LIST_ANEW = 'importNew';
export const listHref = (
  href: string,
  setId: string,
  key: string,
  anew = false,
): string =>
  `${href}&${new URLSearchParams({ [LIST_FOR]: `${setId} ${key}`, ...(anew && { [LIST_ANEW]: 'yes' }) }).toString()}`;
/** Which step of which set a page of files is asked for; null for none. */
export const listForOf = (
  url: URL,
): { readonly setId: string; readonly key: string } | null => {
  const said = url.searchParams.get(LIST_FOR);
  const at = said?.indexOf(' ') ?? -1;
  return said && at > 0
    ? { setId: said.slice(0, at), key: said.slice(at + 1) }
    : null;
};
/** The lists a set takes, each from its own page: a file, or rows that are
 * pasted or typed there. */
function listsAsked(
  { set, lists }: ReadySetShown,
  answers: SetAnswers,
  /** The set is not agreed to: what was filled in is saved on the way there. */
  saves: boolean,
): string {
  const steps = set.steps.filter((one) => one.lists);
  return steps.length
    ? `<fieldset data-ready-set-lists><legend>Lists</legend>${steps
        .map(({ stepId, label }) => {
          const own = lists.filter((one) => one.stepId === stepId);
          return `<h3>${h(label)}</h3>${
            own.length
              ? `<ul>${own
                  .map(({ key, title, href }) => {
                    const given = answers[LIST_GIVEN + key];
                    const at = listHref(href, set.setId, key, true);
                    return `<li data-ready-set-list="${h(key)}">${h(title)}: ${
                      given
                        ? `<strong>${h(nameOfList(given))}</strong>${hidden(ANSWER + LIST_GIVEN + key, given)} <label><input type="checkbox" name="${h(`drop:${key}`)}" value="yes"> Leave this list out</label> `
                        : 'no list yet. '
                    }${
                      saves
                        ? `<button class="secondary-action" name="setThen" value="${h(`list ${key}`)}">${given ? 'Give another' : 'Give a list'}</button>`
                        : `<a href="${h(at)}">${given ? 'Give another' : 'Give a list'}</a>`
                    }</li>`;
                  })
                  .join('')}</ul>`
              : '<p>No page of this app takes such a list. Whoever may customize adds “Records from a file” for it.</p>'
          }`;
        })
        .join('')}</fieldset>`
    : '';
}
const nameOfList = (given: string): string => {
  try {
    return String((JSON.parse(given) as { readonly name?: unknown }).name);
  } catch {
    return 'a list';
  }
};
const BLANK_ROWS = 2;
/** The questions with what was answered; it saves without being complete. */
function questions(set: ReadySet, answers: SetAnswers): string {
  // Every line picks from one list, which stands on the page once.
  const lists = new Set<string>();
  const field = (one: ReadySetPlain, key: string, called = '', list = key) => {
    const value = answers[key] ?? '';
    const all = pickablesOf(one);
    // Words that mean none or several of the list come back to choose from.
    const letters = value && !all.some(({ id }) => id === value);
    const having = letters ? pickedByWords(all, value) : all;
    return stepAskControl(
      {
        id: key,
        label: one.label,
        type: one.type,
        // Everything may be left for later: what is missing is said at the review.
        required: false,
        value,
        ...(one.type === 'text' && { maximumLength: 200 }),
        ...(one.options && {
          choices: having.length ? having : all,
          list,
          ...(letters && { letters: value }),
        }),
      },
      called,
      lists,
    );
  };
  return set.questions
    .map((one) => {
      if (one.type !== 'rows')
        return `<label class="field">${h(one.label)}${field(one, one.questionId)}</label>`;
      const last = rowsFilled(one, answers).at(-1) ?? -1;
      const lines = Array.from(
        { length: Math.min(one.most, last + 1 + BLANK_ROWS) },
        (_, at) => at,
      );
      return `<fieldset data-step-lines><legend>${h(one.label)}</legend><table><thead><tr>${one.asks.map(({ label }) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${lines
        .map(
          (at) =>
            `<tr>${one.asks.map((ask) => `<td data-column-label="${h(ask.label)}">${field(ask, `${one.questionId}.${String(at)}.${ask.questionId}`, `${ask.label}, line ${String(at + 1)}`, `${one.questionId}.${ask.questionId}`)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table></fieldset>`;
    })
    .join('');
}
type ReadySetPlain = Exclude<ReadySet['questions'][number], { type: 'rows' }>;

const STATES: Readonly<Record<ReadySetStepShown['state'], string>> = {
  todo: 'To do',
  done: 'Done',
  left: 'Left out',
  stays: 'Stays',
  refused: 'Cannot be done',
  there: 'Here already',
  unread: 'Not looked at yet, because one before it cannot be done',
};
const stepRow = (
  step: ReadySetStepShown,
  { parts }: Drawing,
  /** It can be ticked and unticked here. */
  choose: boolean,
) => {
  const words = `<strong>${h(step.label)}</strong>`;
  return `<li data-ready-set-step="${h(step.key)}" data-ready-set-state="${step.state}">${
    choose && step.state === 'there'
      ? hidden(`do:${step.key}`, 'yes') + words
      : choose && step.state !== 'done'
        ? `<label><input type="checkbox" name="${h(`do:${step.key}`)}" value="yes"${step.state === 'left' ? '' : ' checked'}> ${words}</label>`
        : words
  } (${STATES[step.state]})${step.why ? ` <span role="alert">${h(step.why)}</span>` : ''}<p>${h(step.does)}${step.effects.length ? ` <strong>${h(step.effects.join(' '))}</strong>` : ''}${step.back ? ` ${h(step.back)}` : ''}</p>${parts(step.parts)}</li>`;
};

const answered = (answers: SetAnswers) =>
  Object.entries(answers)
    .filter(([key]) => !key.startsWith(LEFT_OUT))
    .map(([key, value]) => hidden(ANSWER + key, value))
    .join('');
const form = (
  { url }: Drawing,
  stage: string,
  revision: number,
  inner: string,
  mark = '',
) =>
  `<form method="post" action="${h(url)}"${mark}>${hidden('setStage', stage)}${hidden('setRevision', String(revision))}${inner}</form>`;

function open(
  shown: ReadySetShown,
  drawing: Drawing,
  editing: boolean,
  /** This page is the answer to a yes or to "Go on". */
  going: boolean,
): Page {
  const { set, revision, answers, state, steps, begun } = shown;
  const whole = (html: string): Page => ({
    title: set.label,
    status: 200,
    html: `${heading(set.label)}<p>${h(set.about)}</p>${begun ? `<p data-ready-set-begun>${h(begun.by ?? 'Somebody')} began this on ${h(begun.at.slice(0, 10))}.</p>` : ''}${html}`,
  });
  // What was begun and never done may go again, so that Today is rid of it.
  const putAway =
    begun && !editing && !steps.some((one) => one.state === 'done')
      ? form(
          drawing,
          'putAway',
          revision,
          '<button class="secondary-action">Put this away</button><small class="form-hint">Nothing of it is done. What was filled in is not offered here any more.</small>',
        )
      : '';
  if (state === 'asking' || editing)
    return whole(
      form(
        drawing,
        state === 'asking' ? 'save' : 'review',
        revision,
        `${questions(set, answers)}${listsAsked(shown, answers, state === 'asking')}<small class="form-hint">Leave out what you do not know yet. Nothing is done before you read all of it and say yes.</small>${state === 'asking' ? '<button class="secondary-action" name="setThen" value="stay">Save for later</button>' : ''}<button class="primary-action" name="setThen" value="review">Read what it does</button>`,
        ' data-step-ask',
      ) + putAway,
    );
  const note =
    shown.stop && (state === 'done' || state === 'takenBack')
      ? `<p role="alert" data-ready-set-note>${h(shown.stop)}</p>`
      : '';
  const list = `${note}<ol data-ready-set-steps>${steps.map((one) => stepRow(one, drawing, false)).join('')}</ol>`;
  const at = steps.findIndex((one) => one.state === 'todo');
  const back = state === 'takingBack' || state === 'takenBack';
  const standing = steps.some((one) => one.state === 'done');
  const takeBack =
    !back && standing
      ? form(
          drawing,
          'reviewBack',
          revision,
          '<button class="secondary-action">Take it back</button>',
        )
      : '';
  if (state === 'done' || state === 'takenBack')
    return whole(
      `<p role="status" data-ready-set-done>${state === 'done' ? 'All of it is done.' : steps.length ? 'It was taken back. What stays is said below.' : 'It was taken back or put away, and nothing of it is left to do. It can be begun again.'}</p>${list}${takeBack}${
        shown.onceBy === undefined
          ? ''
          : shown.onceBy
            ? `<p data-ready-set-once>${h(onceWords(shown.onceBy))}</p>`
            : form(
                drawing,
                'again',
                revision,
                '<button class="secondary-action">Begin again</button><small class="form-hint">What was done stays. It can then not be taken back here any more.</small>',
              )
      }`,
    );
  const next = steps[at]!;
  const goOn = shown.mine
    ? form(
        drawing,
        'goOn',
        revision,
        `<button class="primary-action">${shown.stop ? 'Try this step again' : 'Go on'}</button>`,
        // After a yes it goes on by itself until something stops it; whoever
        // only looks at the page presses first.
        going && !shown.stop ? ' data-step-go-on' : '',
      )
    : `<p data-ready-set-other>${h(shown.by ?? 'Somebody')} gave the yes to this. To go on, read what is left and give your own.</p>`;
  return whole(
    `<p role="status" data-ready-set-at>${back ? 'Being taken back. ' : ''}Step ${String(at + 1)} of ${String(steps.length)}: ${h(next.label)}</p>${shown.stop ? `<p role="alert" data-ready-set-stopped>It stopped here. ${h(shown.stop)}</p>` : ''}${list}${goOn}${
      back
        ? form(
            drawing,
            'review',
            revision,
            `${answered(answers)}<button class="secondary-action">Put back what was taken back</button>`,
          ) +
          form(
            drawing,
            'reviewBack',
            revision,
            '<button class="secondary-action">Read again what is left to take back</button>',
          )
        : form(
            drawing,
            'edit',
            revision,
            '<button class="secondary-action">Change what is left</button>',
          ) +
          takeBack +
          putAway
    }`,
  );
}

function review(
  { shown, answers, steps, problems, digest, asks }: ReadySetReview,
  way: 'do' | 'back',
  drawing: Drawing,
): Page {
  const { set, revision } = shown;
  const answerThere = shown.lists
    .filter(({ key }) => asks[key])
    .map(
      ({ key, title, href }) =>
        `<p><a data-ready-set-asks href="${h(listHref(href, set.setId, key))}">Answer it on the page of “${h(title)}”</a></p>`,
    )
    .join('');
  const say = problems.length
    ? `<div role="alert" data-ready-set-problems><p>There is no yes to this yet:</p><ul>${problems.map((one) => `<li>${h(one)}</li>`).join('')}</ul>${answerThere}</div>`
    : '';
  const choose = way === 'do';
  const ends = !choose && steps.every((one) => one.state === 'stays');
  return {
    title: set.label,
    status: problems.length ? 422 : 200,
    html: `${heading(set.label)}<p>${choose ? 'This is all it does, one after the other. Untick what you do not want.' : 'This is what is taken back, last first, and what stays.'}</p>${say}${form(
      drawing,
      choose ? 'yes' : 'yesBack',
      revision,
      `${choose ? answered(answers) + hidden('setChoose', 'yes') : ''}${hidden('setDigest', digest)}<ol data-ready-set-steps>${steps.map((one) => stepRow(one, drawing, choose)).join('')}</ol>${ends && !problems.length && shown.state === 'takingBack' ? '<p data-ready-set-ends>This yes ends it. What was taken back already can then not be put back from here any more: it would have to be brought in again by hand.</p>' : ''}${problems.length ? '' : `<button class="primary-action" name="setThen" value="yes">${choose ? 'Yes, do all of this' : ends ? 'Yes, leave these as they are' : 'Yes, take it back'}</button>`}${choose ? '<button class="secondary-action" name="setThen" value="review">Read it again with these ticks</button>' : ''}`,
      ' data-ready-set-review',
    )}${form(drawing, choose ? 'edit' : 'open', revision, choose ? `${answered(answers)}<button class="secondary-action">Change the answers</button>` : '<button class="secondary-action">Leave it as it is</button>')}`,
  };
}

function other(
  answer: Extract<ReadySetAnswer<never>, { readonly kind: string }>,
  drawing: Drawing,
  revision: number,
): Page {
  const title = 'Ready-made set';
  return answer.kind === 'lacks'
    ? {
        title: answer.label,
        status: 403,
        html: `${heading(answer.label)}<p role="alert" data-ready-set-lacks>To do this you also need the right to ${h(names(answer.acts))}. Ask whoever gives out rights here.${answer.begun ? ' Somebody began it.' : ''}</p>`,
      }
    : {
        title,
        status: 409,
        html: `${heading(title)}<p role="alert" data-ready-set-refused>${h(answer.sentence)}</p>${answer.goOn ? form(drawing, 'goOn', revision, '<button class="primary-action">Go on</button>') : ''}`,
      };
}
/** What became of a list that was given for a step of a set: its own page goes on
 * asking, or the set is shown with it. */
export async function readySetListGiven(
  gateway: ReadySetGateway,
  view: RequestRuntimeView,
  at: {
    readonly setId: string;
    readonly company: string;
    readonly revision: number;
  },
  key: string,
  file: Parameters<ReadySetGateway['giveList']>[3],
  drawing: Drawing,
): Promise<
  | Page
  | { readonly location: string }
  | { readonly page: FileImportState }
  | null
> {
  const now = await gateway.giveList(view, at, key, file);
  if (!now) return null;
  if ('kind' in now) return withBack(other(now, drawing, at.revision), drawing);
  if ('page' in now) return now;
  if (now.saved) return { location: drawing.url };
  const seen = await gateway.review(
    view,
    { ...at, revision: now.revision },
    'do',
    now.answers,
  );
  return (
    seen &&
    (isOther(seen)
      ? withBack(other(seen, drawing, now.revision), drawing)
      : withBack(review(seen, 'do', drawing), drawing))
  );
}
const isOther = <T extends object>(
  answer: ReadySetAnswer<T>,
): answer is Extract<ReadySetAnswer<never>, { kind: string }> =>
  'kind' in answer && (answer.kind === 'refused' || answer.kind === 'lacks');

/** The page of an address, or what a form of it came to; null: not here. */
export async function readySetPage(
  gateway: ReadySetGateway,
  view: RequestRuntimeView,
  at: { readonly setId: string; readonly company: string },
  submission: Readonly<Record<string, string>> | null,
  drawing: Drawing,
): Promise<Page | { readonly location: string } | null> {
  const { setId, company } = at;
  if (!company) return null;
  if (!setId) {
    const all = await gateway.all(view, company);
    const title = 'Ready-made sets';
    return {
      title,
      status: 200,
      html: `${heading(title)}${all.length ? `<ul>${all.map((one) => `<li><a href="${h(readySetHref(one.setId, company))}">${h(one.label)}</a><br>${h(one.about)}</li>`).join('')}</ul>` : '<p role="status">There is none here that you may do.</p>'}`,
    };
  }
  const {
    setStage,
    setThen,
    setDigest = '',
    setRevision = '0',
  } = submission ?? {};
  if (!/^\d{1,9}$/u.test(setRevision)) return null;
  const revision = Number(setRevision);
  const said = (answer: Parameters<typeof other>[0], from = revision): Page =>
    answer.kind === 'refused' && answer.goOn
      ? other(answer, drawing, from)
      : withBack(other(answer, drawing, from), drawing);
  const draw = (
    answer: ReadySetAnswer<ReadySetShown> | null,
    { editing = false, going = false } = {},
  ) =>
    answer &&
    (isOther(answer)
      ? said(answer)
      : withBack(open(answer, drawing, editing, going), drawing));
  if (!submission) return draw(await gateway.open(view, company, setId));
  const here = { company, setId, revision };
  const answers: Record<string, string> = {};
  for (const [name, value] of Object.entries(submission))
    if (name.startsWith(ANSWER)) answers[name.slice(ANSWER.length)] = value;
  for (const name of Object.keys(submission))
    if (name.startsWith('drop:')) delete answers[LIST_GIVEN + name.slice(5)];
  // One of a long list is written by its name; a menu beside it goes first.
  for (const [name, value] of Object.entries(submission))
    if (name.startsWith(ASK_SEARCH))
      answers[name.slice(ASK_SEARCH.length)] ||= value;
  const drawReview = async (
    way: 'do' | 'back',
    from = here,
    given?: SetAnswers,
  ) => {
    const seen = await gateway.review(view, from, way, given);
    return (
      seen &&
      (isOther(seen)
        ? said(seen)
        : withBack(review(seen, way, drawing), drawing))
    );
  };
  // What was unticked, of the steps that stood there to be ticked.
  if (submission.setChoose === 'yes') {
    const seen = await gateway.review(view, here, 'do', answers);
    if (!seen || isOther(seen)) return seen && said(seen);
    for (const { key, state } of seen.steps)
      if (state !== 'done' && submission[`do:${key}`] !== 'yes')
        answers[LEFT_OUT + key] = 'yes';
  }
  switch (setStage) {
    case 'notForMe': {
      const now = await gateway.keep(view, here, null);
      return (
        now &&
        ('kind' in now && now.kind === 'refused'
          ? said(now)
          : { location: '/' })
      );
    }
    case 'save': {
      const now = await gateway.keep(view, here, answers);
      if (now && !isOther(now) && setThen?.startsWith('list ')) {
        const list = now.lists.find(({ key }) => key === setThen.slice(5));
        return list
          ? { location: listHref(list.href, setId, list.key, true) }
          : null;
      }
      if (!now || isOther(now) || setThen !== 'review') return draw(now);
      return drawReview('do', { ...here, revision: now.revision });
    }
    case 'again':
      return draw(await gateway.keep(view, here, {}));
    case 'edit': {
      const now = await gateway.open(view, company, setId);
      return draw(
        now && !isOther(now) && Object.keys(answers).length
          ? { ...now, answers }
          : now,
        { editing: true },
      );
    }
    case 'review':
      return drawReview('do', here, answers);
    case 'reviewBack':
      return drawReview('back');
    case 'yes':
      return setThen === 'yes'
        ? draw(await gateway.yes(view, here, 'do', setDigest, answers), {
            going: true,
          })
        : drawReview('do', here, answers);
    case 'yesBack':
      return draw(await gateway.yes(view, here, 'back', setDigest), {
        going: true,
      });
    case 'goOn':
      return draw(await gateway.goOn(view, here), { going: true });
    case 'putAway':
      return draw(await gateway.putAway(view, here));
    case 'open':
      return draw(await gateway.open(view, company, setId));
    default:
      return null;
  }
}
const withBack = (page: Page, { url }: Drawing): Page => ({
  ...page,
  html: `${page.html}<p><a href="${h(url)}">Look at it again</a> <a href="/">Back</a></p>`,
});
