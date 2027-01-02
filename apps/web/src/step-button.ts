/**
 * BUTTON-ACTS-1: the one form and the one review of everything a company's own
 * button starts: what it is now, what it becomes, what follows, and one yes.
 * Heading, button and yes are the company's words. What stands here is drawn by
 * the kind of part alone; this file knows no engine and no entry by name.
 */
import { workflowPictureHtml } from './workflow-picture.js';
import type {
  StepActShown,
  StepAnswer,
  StepAskShown,
  StepButtonGateway,
  StepButtonShown,
  StepOrdinary,
  StepConfirm,
  StepFile,
  StepPart,
  StepPress,
  StepSentence,
  StepValue,
} from '../../../packages/postgres-provider/src/step-engines.js';
import { BESIDE_CHOSEN, besideButton, type BesideOffer } from './new-beside.js';
import { ANSWER } from '../../../packages/canonical-model/src/button-link.js';
import {
  askError,
  askField,
  askFields,
  askHint,
  fromLinkMark,
  fromLinkSaid,
  LINKED,
  openAnew,
  OPENED_BY,
  stillLinked,
  type AskWidth,
  type LinkTurn,
} from './ask-fields.js';
import {
  boxWords,
  MENU_MOST,
  pickWords,
  tickedIn,
  tickedWords,
} from '../../../packages/canonical-model/src/ask-list.js';
import { mustMark } from './form-musts.js';
import { escapeHtml as h } from './html.js';
import { refusalSentence } from './plain-refusals.js';
import {
  gonePastFields,
  gonePastOf,
  isReadyField,
  pastToldHtml,
  readyBeforeHtml,
} from './ready-before-page.js';
import type { GonePast } from '../../../packages/canonical-model/src/ready-before.js';

export type { StepButtonGateway, StepButtonShown, StepOrdinary };

export const ASK_SEARCH = 'find:';
/** Between a question and one of the things ticked for it. */
const TICKED = '@';
/** What is written beside the ticks: more of them, by what they are sent as. */
const WRITTEN = '+';
/** A file as the page sent it. */
export const STEP_FILE = 'file:';
import { BEFORE } from '../../../packages/postgres-provider/src/step-engines.js';
export { STEP_FILE_BYTES } from '../../../packages/postgres-provider/src/step-engines.js';
const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;

/** The button, wherever it stands; `rowId` is the row it stands beside. */
export function stepButton(
  url: string,
  { actionId, label, count, window }: StepButtonShown,
  beside: {
    readonly rowId?: string;
    readonly described?: string | null | undefined;
  } = {},
): string {
  // The page's own script opens it, so that what it reads comes back here.
  if (window)
    return `<a class="secondary-action" href="${h(window)}" target="_blank" data-opens-window data-action-id="${h(actionId)}">${h(label)}</a>`;
  return `<form method="post" class="step-button" action="${h(url)}">${hidden('stepButton', actionId)}${beside.rowId ? hidden('stepRow', beside.rowId) : ''}<button class="secondary-action" data-action-id="${h(actionId)}"${beside.described ? ` aria-label="${h(`${label}: ${beside.described}`)}"` : ''}>${h(label)}${count === undefined ? '' : ` (${String(count)})`}</button></form>`;
}

export interface StepSubmission {
  readonly actionId: string;
  readonly rowId: string | null;
  readonly step: 'open' | 'review' | 'edit' | 'confirm';
  readonly answers: Readonly<Record<string, string>>;
  readonly search: Readonly<Record<string, string>>;
  /** What a link put in a box, by the ask: for the mark beside it alone. */
  readonly linked: Readonly<Record<string, string>>;
  readonly yes: StepConfirm;
  /** CLOSE-LIST-1: the lists that are gone past, and why; and whether the form
   * that was sent had already asked for a reason. */
  readonly past: readonly GonePast[];
  readonly asked: boolean;
  /** Files that came with the form, by ask. */
  readonly files?: readonly {
    readonly ask: string;
    readonly name: string;
    readonly bytes: Uint8Array;
  }[];
}

/** What the page's own form sent; null for anything else. */
export function readStepSubmission(
  submission: Readonly<Record<string, string>>,
): StepSubmission | null {
  const {
    stepButton: actionId,
    stepRow,
    stepStage = 'open',
    stepDigest = '',
    stepProof,
    stepKey = '',
    stepCarry,
  } = submission;
  const steps = ['open', 'review', 'edit', 'confirm'] as const;
  const step = steps.find((one) => one === stepStage);
  if (!actionId || !step || (step === 'confirm' && (!stepDigest || !stepKey)))
    return null;
  const named = (prefix: string) =>
    Object.fromEntries(
      Object.entries(submission).flatMap(([name, value]) =>
        name.startsWith(prefix) && !name.includes(TICKED)
          ? [[name.slice(prefix.length), value]]
          : [],
      ),
    );
  // Each tick is a box of its own; the answer is what was ticked.
  const ticked: Record<string, string> = {};
  for (const [name, value] of Object.entries(submission)) {
    const [id, one] = name.startsWith(ANSWER)
      ? name.slice(ANSWER.length).split(TICKED)
      : [];
    const added = one === WRITTEN ? value.trim() : one;
    if (id && added && value)
      ticked[id] = ticked[id] ? `${ticked[id]}, ${added}` : added;
  }
  const past = gonePastOf(submission);
  const files = Object.entries(named(STEP_FILE)).map(([ask, base64]) => ({
    ask,
    name: submission[`fileName:${ask}`] ?? '',
    bytes: Buffer.from(base64, 'base64'),
  }));
  return {
    actionId,
    rowId: stepRow || null,
    step,
    past,
    asked: Object.keys(submission).some(isReadyField),
    answers: { ...named(ANSWER), ...ticked },
    ...(files.length && { files }),
    search: named(ASK_SEARCH),
    linked: named(LINKED),
    yes: {
      digest: stepDigest,
      proof: stepProof || null,
      requestKey: stepKey,
      carry: stepCarry || null,
      ...(past.length && { past }),
    },
  };
}

const statusOf = (answer: StepAnswer): number =>
  answer.kind === 'ask'
    ? answer.problem
      ? 422
      : 200
    : answer.kind !== 'refused'
      ? answer.kind === 'unknown'
        ? 409
        : 200
      : answer.reason === 'notAllowed'
        ? 403
        : answer.reason === 'notFound' || answer.reason === 'unavailable'
          ? 404
          : answer.reason === 'changed' || answer.reason === 'busy'
            ? 409
            : 422;

/** NEW-BESIDE-1: what may be added at a box, for this person. */
export type BesideAsked = (
  entityId: string,
  linkId: string | null,
) => BesideOffer | null;
type Said = (value: StepValue) => string;
/** What changes on a record in the words of its own page: what, from, to. */
export type ChangesInWords = (
  part: Pick<
    Extract<StepPart, { readonly kind: 'recordChanges' }>,
    'changes' | 'zone'
  >,
) => readonly (readonly [what: string, from: string, to: string])[];
const sentence = (one: StepSentence, said: Said): string =>
  typeof one === 'string' ? h(one) : one.map(said).join('');
/** One part of what is read, by its kind. */
function drawn(part: StepPart, said: Said, words: ChangesInWords): string {
  switch (part.kind) {
    case 'facts':
      return `<dl class="record-fields">${part.rows.map(({ label, value }) => `<div><dt>${h(label)}</dt><dd${typeof value === 'string' && value.includes('\n') ? ' class="work-log-body"' : ''}>${said(value)}</dd></div>`).join('')}</dl>`;
    case 'changes':
      return `<table data-step-changes><thead><tr><th scope="col"></th><th scope="col">Now</th><th scope="col">Becomes</th></tr></thead><tbody>${part.rows.map((one) => `<tr><th scope="row">${h(one.label)}</th><td>${said(one.now)}</td><td>${said(one.becomes)}</td></tr>`).join('')}</tbody></table>`;
    case 'table':
      return `<table data-step-table>${part.title ? `<caption>${h(part.title)}</caption>` : ''}<thead><tr>${part.columns.map(({ label }) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${part.rows.map((row) => `<tr>${row.map((value, at) => `<td${part.columns[at]?.figures ? ' class="numeric"' : ''}>${said(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'totals':
      return `<dl class="record-fields" data-step-totals>${part.rows.map(({ label, amount, currency }) => `<div><dt>${h(label)}</dt><dd>${h(`${currency} ${amount}`)}</dd></div>`).join('')}</dl>`;
    case 'follows':
      return `<h2>${h(part.title ?? 'What happens')}</h2><ul data-step-follows>${part.sentences.map((one) => `<li>${sentence(one, said)}</li>`).join('')}</ul>`;
    case 'recordChanges': {
      const rows = words(part);
      return rows.length
        ? `<h2>${h(part.title ?? 'What changes')}</h2><div class="data-table-wrap"><table class="review-pairs" data-step-record-changes><thead><tr>${['What', 'Now', 'After'].map((head) => `<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${rows.map(([what, from, to]) => `<tr><td data-column-label="What">${h(what)}</td><td data-column-label="Now">${h(from)}</td><td data-column-label="After">${h(to)}</td></tr>`).join('')}</tbody></table></div>`
        : '';
    }
    case 'sides': {
      const [first, second] = part.records;
      const rows = words({ changes: part.fields, zone: part.zone });
      return `<div class="data-table-wrap"><table class="review-pairs" data-step-sides><thead><tr><th scope="col"></th>${part.heads.map((head) => `<th scope="col">${h(head)}</th>`).join('')}</tr></thead><tbody><tr><th scope="row"></th><td data-column-label="${h(part.heads[0])}">${said(first)}</td><td data-column-label="${h(part.heads[1])}">${said(second)}</td></tr>${rows.map(([what, one, other]) => `<tr><th scope="row">${h(what)}</th><td data-column-label="${h(part.heads[0])}">${h(one)}</td><td data-column-label="${h(part.heads[1])}">${h(other)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    case 'picture':
      return `<h2>${h(part.title)}</h2>${part.says ? `<p>${h(part.says)}</p>` : ''}${workflowPictureHtml(part.picture)}`;
    case 'withheld':
      return `<p data-step-withheld>${h(part.says)}</p>`;
  }
}

/** How wide an answer is: by the kind of ask and how much it may hold. */
export const widthOf = ({ type, maximumLength }: StepAskShown): AskWidth => {
  switch (type) {
    case 'quantity':
    case 'amount':
    case 'day':
    case 'yesNo':
      return 'short';
    case 'minute':
      return 'middle';
    case 'text':
      return (maximumLength ?? 0) > ONE_LINE
        ? 'wide'
        : maximumLength && maximumLength <= 20
          ? 'short'
          : 'middle';
    case 'choice':
    case 'company':
    case 'record':
    case 'file':
    case 'secret':
      return 'middle';
    case 'several':
      return 'wide';
  }
};
/** The one choice there is stands there already: nothing goes by another. */
const onlyOne = ({ choices, many }: StepAskShown): boolean =>
  many === undefined && choices?.length === 1;
/** A longer text is written on several lines. */
const ONE_LINE = 240;
const domId = (askId: string) => `step-ask-${askId}`;
const optionsOf =
  (value: string) =>
  (choices: readonly { id: string; label: string; detail?: string }[]) =>
    choices
      .map(
        (one) =>
          `<option value="${h(one.id)}"${one.id === value ? ' selected' : ''}>${h(pickWords(one))}</option>`,
      )
      .join('');
/**
 * BOOKS-EASE-1: one of a list. A short one is a menu; in a long one a person
 * types a few letters of what it is called and the browser shows what has them:
 * by mouse, by keys and read aloud, without a script. The box sends the words,
 * and the server finds the one they mean; where they mean several, those come
 * back as a menu beside the box.
 */
function picked(
  ask: StepAskShown,
  search: string,
  name: string,
  aria: string,
  lists: Set<string>,
): string {
  const choices = ask.choices ?? [];
  const menu = `<select ${name}><option value="">Choose</option>${optionsOf(ask.value)(choices)}</select>`;
  if (!ask.letters && !ask.many && !ask.open && choices.length <= MENU_MOST)
    return menu;
  const now = choices.find(({ id }) => id === ask.value);
  const list = `offers-${ask.list ?? ask.id}`;
  const few =
    !ask.many && ask.letters !== undefined && choices.length <= MENU_MOST;
  const listId = ask.letters === undefined ? list : `offers-${ask.id}`;
  const offers = () => {
    if (ask.many || lists.has(listId)) return '';
    lists.add(listId);
    return `<datalist id="${h(listId)}">${choices.map((one) => `<option value="${h(boxWords(one, choices))}">${h(pickWords(one))}</option>`).join('')}</datalist>`;
  };
  const box = (attributes: string) =>
    `<input ${attributes}${ask.many ? '' : ` list="${h(listId)}"`} autocomplete="off" placeholder="Letters of its number or name" value="${h(ask.letters ?? (now ? boxWords(now, choices) : (ask.open && ask.value) || search))}">${offers()}`;
  // Several lines of one group pick from one list, which stands there once; one
  // that letters made shorter is its own.
  const find = `name="${h(ASK_SEARCH + ask.id)}"`;
  // The words are a way to the menu below; the menu is what is sent.
  return few
    ? `${box(`${find} aria-label="${h(`Letters of ${aria || ask.label}`)}"`)}${menu.replace(' required', '')}`
    : box(name.replace(/^name="[^"]*"/u, find));
}
/** BOOKS-EASE-1: rows that are ticked, with how many and what they come to. The
 * server adds up; the review says it again before the yes. */
function tickedRows(
  ask: StepAskShown,
  under: { readonly describedBy: string; readonly wrong: boolean },
): string {
  const choices = ask.choices ?? [];
  const now = tickedIn(ask.value);
  const known = new Set(choices.map(({ id }) => id));
  // Never the first of them as if they were all: also where none can be written.
  const part = ask.many
    ? `<p class="form-field__hint">The first ${String(choices.length)} of ${String(ask.many)} stand here.${ask.open ? '' : ' The others cannot be ticked on this form.'}</p>`
    : '';
  const more = !ask.open
    ? part
    : `<p class="ask-written"><label>${h(choices.length ? 'Another one, by its number' : 'By its number')} <input name="${h(`${ANSWER}${ask.id}${TICKED}${WRITTEN}`)}" autocomplete="off" value="${h(now.filter((one) => !known.has(one)).join(', '))}"></label></p>${part}`;
  if (!choices.length)
    return `${hidden(ANSWER + ask.id, '')}<p data-step-none>There is nothing to tick here now.</p>${more}`;
  const heads = [
    ...new Map(
      choices.flatMap(({ cells = [] }) =>
        cells.map((one) => [one.label, one] as const),
      ),
    ).values(),
  ];
  const box = (id: string, label: string) =>
    `<input type="checkbox" name="${h(`${ANSWER}${ask.id}${TICKED}${id}`)}" id="${h(`${domId(ask.id)}-${id}`)}" value="yes"${now.includes(id) ? ' checked' : ''} aria-label="${h(label)}"${under.wrong ? ' aria-invalid="true"' : ''}${under.describedBy ? ` aria-describedby="${h(under.describedBy)}"` : ''}>`;
  const rows = choices.map((one) => {
    const words = pickWords(one);
    const cells = one.cells ?? [{ label: '', value: words }];
    const target = h(`${domId(ask.id)}-${one.id}`);
    return `<tr><td>${box(one.id, words)}</td>${
      heads.length
        ? heads
            .map(({ label, figures }) => {
              const cell = cells.find((each) => each.label === label);
              return `<td data-column-label="${h(label)}"${figures ? ' class="numeric"' : ''}><label for="${target}">${h(cell?.value ?? '')}</label></td>`;
            })
            .join('')
        : `<td><label for="${target}">${h(words)}</label></td>`
    }</tr>`;
  });
  // The box itself says nothing where none is ticked: this says it was asked.
  return `${hidden(ANSWER + ask.id, '')}<div class="data-table-wrap"><table data-step-ticks><thead><tr><th scope="col"><span class="sr-only">Tick</span></th>${heads.length ? heads.map(({ label, figures }) => `<th scope="col"${figures ? ' class="numeric"' : ''}>${h(label)}</th>`).join('') : `<th scope="col">${h(ask.label)}</th>`}</tr></thead><tbody>${rows.join('')}</tbody></table></div><p class="ask-ticked"><output data-step-ticked>${h(tickedWords(choices, now))}</output> <button class="secondary-action" name="stepStage" value="edit" formnovalidate>Add up</button></p>${more}`;
}
/** How a form names its boxes, and what stands before a choice of records. */
export interface BoxNames {
  readonly name: (askId: string) => string;
  readonly id: (askId: string) => string;
  readonly find: (ask: StepAskShown, search: string, called: string) => string;
}
const STEP_NAMES: BoxNames = {
  name: (askId) => ANSWER + askId,
  id: domId,
  find: (ask, search, called) =>
    `<span class="ask-search"><input type="search" name="${h(ASK_SEARCH + ask.id)}" value="${h(search)}" aria-label="${h(`Search ${called || ask.label}`)}"><button class="secondary-action" name="stepStage" value="edit" formnovalidate>Search</button></span>`,
};
export function control(
  ask: StepAskShown,
  search: string,
  called = '',
  /** What stands under it: its explanation, and what is wrong with it. */
  under: { readonly describedBy: string; readonly wrong: boolean } = {
    describedBy: '',
    wrong: false,
  },
  /** The lists that stand on the page already. */
  lists: Set<string> = new Set(),
  by: BoxNames = STEP_NAMES,
): string {
  const aria = called || (ask.type === 'record' ? ask.label : '');
  const described = `${under.wrong ? ' aria-invalid="true"' : ''}${under.describedBy ? ` aria-describedby="${h(under.describedBy)}"` : ''}`;
  const name = `name="${h(by.name(ask.id))}" id="${h(by.id(ask.id))}"${aria ? ` aria-label="${h(aria)}"` : ''}${!ask.required ? '' : !ask.id.includes('.') && ask.type !== 'record' ? ' required' : ' aria-required="true"'}${described}`;
  const options = optionsOf(ask.value);
  const plain = (type: string, more = '') =>
    `<input ${type ? `type="${type}" ` : ''}${more}${name} value="${h(ask.value)}">`;
  switch (ask.type) {
    case 'record':
      return `${by.find(ask, search, called)}<select ${name}><option value="">Choose</option>${options(ask.choices ?? [])}</select>`;
    case 'choice':
    case 'company':
      return picked(ask, search, name, aria, lists);
    case 'several':
      return tickedRows(ask, under);
    case 'file': {
      // The name alone is shown: where its rows are held is nobody's concern.
      const held = ask.value.slice(37);
      return `${held ? `${hidden(ANSWER + ask.id, ask.value)}<span data-step-file>${h(held)}</span> ` : ''}<input type="file" name="${h(STEP_FILE + ask.id)}" id="${h(domId(ask.id))}" aria-label="${h(held ? `Another file for ${ask.label}` : ask.label)}"${ask.required && !held ? ' required' : ''}${described}>`;
    }
    case 'yesNo':
      return `<select ${name}><option value="">Choose</option>${options([
        { id: 'yes', label: 'Yes' },
        { id: 'no', label: 'No' },
      ])}</select>`;
    case 'minute':
      return plain('datetime-local', 'step="60" ');
    case 'day':
      return plain('date');
    case 'quantity':
    case 'amount':
      return plain('', 'inputmode="decimal" ');
    case 'secret':
      // Never with what was typed.
      return `<input type="password" autocomplete="new-password" ${ask.maximumLength ? `maxlength="${String(ask.maximumLength)}" ` : ''}${name}>`;
    case 'text': {
      if ((ask.maximumLength ?? 0) > ONE_LINE)
        return `<textarea ${name} rows="8" maxlength="${String(ask.maximumLength)}">\n${h(ask.value)}</textarea>`;
      const list = `offers-${ask.id}`;
      return `${plain(
        '',
        `${ask.choices?.length ? `list="${h(list)}" ` : ''}${ask.maximumLength ? `maxlength="${String(ask.maximumLength)}" ` : ''}${ask.takes ? 'data-scan-input autocomplete="off" ' : ''}`,
      )}${ask.choices?.length ? `<datalist id="${h(list)}">${options(ask.choices)}</datalist>` : ''}`;
    }
  }
}

/** BOOKS-START-1: the box of one question, and the parts of what is read, for
 * whoever asks and shows several acts at once. */
export const stepAskControl = (
  ask: StepAskShown,
  called = '',
  lists?: Set<string>,
): string => control(ask, '', called, undefined, lists);
export const stepParts = (
  parts: readonly StepPart[],
  words: ChangesInWords,
): string =>
  parts
    .map((part) =>
      drawn(part, (one) => h(typeof one === 'string' ? one : one.label), words),
    )
    .join('');

/** What the yes really does, in the platform's words: the company's own words
 * on the button and on the yes may say anything. */
const acts = ({ label, does, effects, fixed }: StepActShown): string =>
  `<section data-step-act><p>This is “${h(label)}”. ${h(does)}${effects.length ? ` <strong data-step-effects>${h(effects.join(' '))}</strong>` : ''}</p>${fixed.length ? `<p>Filled in on this button:</p><dl class="record-fields" data-step-fixed>${fixed.map((one) => `<div><dt>${h(one.label)}</dt><dd>${h(one.value)}</dd></div>`).join('')}</dl>` : ''}</section>`;

/** DOOR-1: what is told on this one page and never again. Each value is taken
 * whole by one press on it. */
const shownOnce = ({
  shown,
  says,
}: NonNullable<Extract<StepAnswer, { kind: 'done' }>['once']>): string =>
  `<section data-step-once role="note"><p><strong>${h(says)}</strong></p><dl class="record-fields">${shown.map(({ label, value }) => `<dt>${h(label)}</dt><dd><code>${h(value)}</code></dd>`).join('')}</dl></section>`;
/** MAIL-1: what an act came to outside, for the person who was sent there. */
export interface StepCameBack {
  /** The act's own label. */
  readonly title: string;
  readonly ok: boolean;
  readonly says: string;
  /** Not known yet: the page asks again by itself, at this query. */
  readonly lookAgain?: string;
}
/** It is said on the page of any act: done, or why it was not. */
export const cameBackAnswer = (told: StepCameBack | null): StepAnswer => {
  const button = { title: told?.title ?? 'Not done', actionId: '', yes: '' };
  return told?.ok
    ? {
        kind: 'done',
        button: button as StepAnswer['button'],
        says: [told.says],
        goesOn: null,
        digest: '',
      }
    : {
        kind: 'refused',
        button: button as StepAnswer['button'],
        reason: 'notAllowed',
        sentence:
          told?.says ??
          'This could not be done now. Nothing was changed. Begin again where you came from.',
      };
};

export function stepPage(
  answer: StepAnswer,
  /** What was answered and is not drawn goes along: an ask whose turn is over. */
  from: Pick<StepSubmission, 'rowId' | 'answers' | 'search'> & {
    readonly yes?: StepConfirm;
    readonly asked?: boolean;
    readonly linked?: StepSubmission['linked'];
  },
  page: {
    /** The page the button stands on; its form comes back to it. */
    readonly url: string;
    readonly link: (
      entityId: string,
      recordId: string,
      company?: string,
      archived?: boolean,
    ) => string | null;
    readonly file?: (file: StepFile) => string;
    /** One key for the whole life of a form: it does its work once. */
    readonly requestKey: string;
    /** The kind of file that was asked for: asked again, it is the same. */
    readonly fileFormat?: 'xlsx' | null;
    /** The one opening of a link that this form is; it goes along with it. */
    readonly turn?: LinkTurn | null;
    /** What changes on a record is never left out of a page: said by the words
     * of that record's own page. */
    readonly changes: ChangesInWords;
    readonly beside?: BesideAsked;
    /** STANDING-YES-1: what the own page of the act says before its press. */
    readonly ordinary?: readonly string[];
    /** BANK-RULES-1: this person may draft the change an act calls for. */
    readonly drafts?: boolean;
    /** CLOSE-LIST-1: the address of a list a press waits for. */
    readonly readyList?: (
      operationId: string,
      company: string,
    ) => (surfaceId: string, viewId: string | undefined) => string;
    /** The sign-in's own address; null where this app has none. */
    readonly signIn?: string | null;
  },
): { readonly title: string; readonly html: string; readonly status: number } {
  const { button } = answer;
  const said: Said = (value) => {
    if (typeof value === 'string') return h(value);
    if ('kind' in value)
      return page.file
        ? `<a href="${h(page.file(value))}" target="_blank" rel="noopener">${h(value.label)}</a>`
        : h(value.label);
    const href = page.link(
      value.entityId,
      value.recordId,
      value.company,
      value.archived,
    );
    return href ? `<a href="${h(href)}">${h(value.label)}</a>` : h(value.label);
  };
  /** The stage stands before the rest: a button of the form that names another
   * one is sent after it, and the last one counts. */
  const form = (stage: string, inner: string, mark = '', sends = '') =>
    `<form method="post"${mark}${sends} action="${h(page.url)}">${hidden('stepButton', button.actionId)}${from.rowId ? hidden('stepRow', from.rowId) : ''}${stage ? hidden('stepStage', stage) : ''}${page.turn ? hidden(OPENED_BY, page.turn.sent) : ''}${inner}</form>`;
  const marks = (linked: Readonly<Record<string, string>> = {}) =>
    Object.entries(linked)
      .map(([id, value]) => hidden(LINKED + id, value))
      .join('');
  // What was found by its letters goes on by its ID.
  const typed = `${Object.entries(
    answer.kind === 'review' || answer.kind === 'waits'
      ? answer.answers
      : from.answers,
  )
    .map(([id, value]) => hidden(ANSWER + id, value))
    .join('')}${
    answer.kind === 'review' || answer.kind === 'waits'
      ? ''
      : Object.entries(from.search)
          .map(([id, value]) => hidden(ASK_SEARCH + id, value))
          .join('')
  }${marks(from.linked)}`;
  const file = page.fileFormat ? hidden('fileFormat', page.fileFormat) : '';
  const key = hidden('stepKey', page.requestKey);
  /** A yes as it was given: sent again it is the same one. */
  const given = (yes: StepConfirm) =>
    `${hidden('stepDigest', yes.digest)}${yes.proof ? hidden('stepProof', yes.proof) : ''}${hidden('stepKey', yes.requestKey)}${yes.carry ? hidden('stepCarry', yes.carry) : ''}${gonePastFields(yes.past ?? [])}`;
  const paragraphs = (sentences: readonly string[], mark: string) =>
    sentences.map((one) => `<p ${mark}>${h(one)}</p>`).join('');
  const parts = (all: readonly StepPart[]) =>
    all.map((part) => drawn(part, said, page.changes)).join('');
  const whole = (html: string) => ({
    title: button.title,
    status: statusOf(answer),
    html: `<header><h1>${h(button.title)}</h1></header>${html}${answer.kind === 'done' && answer.gone ? '' : `<p><a href="${h(page.url)}" data-step-back>Back</a></p>`}`,
  });
  switch (answer.kind) {
    case 'refused':
      return whole(
        `${paragraphs(answer.before ?? [], 'role="status" data-step-done')}<p role="alert" data-step-refused="${h(answer.reason)}">${h((answer.named && refusalSentence(new Error(answer.named))) || answer.sentence)}${answer.wayOut ? ` ${said(answer.wayOut)}` : ''}</p>${parts(answer.parts ?? [])}${
          answer.reason === 'notAllowed' || answer.reason === 'notFound'
            ? ''
            : form(
                'edit',
                `${typed}${from.yes?.digest ? given(from.yes) + file : key}<button class="secondary-action">Look again</button>`,
              )
        }`,
      );
    case 'unknown':
      return whole(
        `${paragraphs(answer.before ?? [], 'role="status" data-step-done')}<p role="alert" data-step-unknown>${h(answer.sentence)}</p>${form(
          'edit',
          `${typed}${given(answer.yes)}${file}<button class="secondary-action">Look again</button>`,
        )}${answer.act ? acts(answer.act) : ''}${form(
          'confirm',
          `${typed}${given(answer.yes)}${file}<button class="primary-action">${h(button.yes)}</button>`,
          ' data-step-same-yes',
        )}`,
      );
    case 'onward':
      return whole(
        `${parts(answer.parts)}${acts(answer.act)}<p>${h(answer.says)}</p>${
          page.signIn
            ? `<p><a class="primary-action" data-step-onward href="${h(`${page.signIn}${answer.to.path}#${new URLSearchParams(answer.to.values).toString()}`)}">Go on at the sign-in</a></p>`
            : '<p role="alert">This app has no sign-in of its own here, so there is nowhere to go on.</p>'
        }${form('edit', `${typed}${key}<button class="secondary-action">Edit</button>`)}`,
      );
    case 'opens':
      return whole(`<p>${said(answer.record)}</p>`);
    case 'nothing':
      return whole(
        `${paragraphs(answer.before ?? [], 'role="status" data-step-done')}<p role="status" data-step-nothing>${h(answer.says)}</p>`,
      );
    case 'ask': {
      const { problem, problemAt, link } = answer;
      const shownIds = new Set(
        answer.asks.flatMap((one) =>
          one.type === 'lines'
            ? [one.id, ...one.lines.flat().map(({ id }) => id)]
            : [one.id],
        ),
      );
      const hintsAt = (id: string) =>
        answer.hints.flatMap((one) =>
          typeof one !== 'string' && one.ask === id ? [one.says] : [],
        );
      const leaves = Object.fromEntries(
        answer.asks
          .flatMap((one) => (one.type === 'lines' ? one.lines.flat() : [one]))
          .flatMap((one) =>
            one.private
              ? [ANSWER, ASK_SEARCH].map(
                  (at) => [at + one.id, one.label] as const,
                )
              : [],
          ),
      );
      const beside = problem && problemAt && shownIds.has(problemAt);
      const linked = link
        ? Object.fromEntries(
            answer.asks
              .flatMap((one) =>
                one.type === 'lines' ? one.lines.flat() : [one],
              )
              .filter(({ id }) => link.filled.includes(id))
              .map(({ id, value }) => [id, value]),
          )
        : from.linked;
      /** One ask: its box, and under it what explains it, what is wrong with
       * it, and that a link filled it in. */
      const lists = new Set<string>();
      const field = (ask: StepAskShown, called?: string) => {
        const id = domId(ask.id);
        const says = hintsAt(ask.id);
        const wrong = beside === true && problemAt === ask.id;
        const filled = stillLinked(ask.value, linked?.[ask.id]);
        return {
          box: control(
            ask,
            from.search[ask.id] ?? '',
            called,
            {
              describedBy: [
                ...(says.length ? [`${id}-hint`] : []),
                ...(wrong ? [`${id}-error`] : []),
                ...(filled ? [`${id}-link`] : []),
              ].join(' '),
              wrong,
            },
            lists,
          ),
          under: `${ask.of ? besideButton(page.beside?.(ask.of.entityId, ask.of.linkId) ?? null, ANSWER + ask.id, { chosen: { [ANSWER + ask.id]: BESIDE_CHOSEN, stepStage: 'edit' }, cancelled: { stepStage: 'edit' }, search: ASK_SEARCH + ask.id, quiet: ask.private === true, leaves }) : ''}${ask.leads && (ask.choices?.length ?? 0) > 1 ? '<button class="secondary-action ask-leads" name="stepStage" value="edit" formnovalidate>Show what goes with it</button>' : ''}${says.length ? askHint(says.join(' '), `${id}-hint`) : ''}${filled ? fromLinkMark(`${id}-link`) : ''}${wrong ? askError(problem!, `${id}-error`) : ''}`,
        };
      };
      const drawnAsk = (ask: StepAskShown) => {
        const { box: own, under } = field(ask);
        const box = ask.startsAnew
          ? `${hidden(`${ANSWER}${ask.id}${BEFORE}`, ask.value)}${own}`
          : own;
        // Many boxes to tick are one ask: its name stands over all of them.
        if (ask.type === 'several')
          return `<fieldset class="form-field" data-step-several id="${h(domId(ask.id))}"><legend>${h(ask.label)}</legend>${box}${under}</fieldset>`;
        return askField({
          id: domId(ask.id),
          label: ask.label,
          required: ask.required,
          width: widthOf(ask),
          box,
          // AI-BASE-1: what others offer goes by this answer. BOOKS-EASE-1 says
          // it in other words while they offer nothing yet.
          under: `${under}${ask.decides && !ask.leads && !onlyOne(ask) ? '<button class="secondary-action" name="stepStage" value="edit" formnovalidate data-step-offers>Update the choices below</button>' : ''}`,
        });
      };
      const drawnLines = (
        ask: Extract<(typeof answer.asks)[number], { type: 'lines' }>,
      ) => {
        // A phone shows the lines that hold something, or that a link or a
        // refusal is about, and one empty one; that one filled, “More lines”
        // brings the next. A desk shows them all.
        const about = ask.lines.map((line) =>
          line.some(
            ({ id, value }) =>
              value !== '' ||
              from.search[id] ||
              id === problemAt ||
              link?.leftAt?.includes(id),
          ),
        );
        const empty = about.indexOf(false);
        return `<fieldset class="form-field ask-lines" data-step-lines id="${h(domId(ask.id))}"><legend>${h(ask.label)}</legend><table><thead><tr>${(ask.lines[0] ?? []).map(({ label, required }) => `<th scope="col">${h(label)}${required ? mustMark() : ''}</th>`).join('')}</tr></thead><tbody>${ask.lines
          .map(
            (line, at) =>
              `<tr${about[at] || at === empty ? '' : ' data-spare-line'}>${line
                .map((one) => {
                  const { box, under } = field(
                    one,
                    `${one.label}, line ${String(at + 1)}`,
                  );
                  return `<td data-column-label="${h(one.label)}"${one.required ? ' data-column-must' : ''} data-ask-width="${widthOf(one)}">${box}${under}</td>`;
                })
                .join('')}</tr>`,
          )
          .join(
            '',
          )}</tbody></table>${beside && problemAt === ask.id ? askError(problem, `${domId(ask.id)}-error`) : ''}<button class="secondary-action" name="stepStage" value="edit" formnovalidate>More lines</button>${askHint([`${String(ask.most)} lines at most.`, ...hintsAt(ask.id)].join(' '))}</fieldset>`;
      };
      return whole(
        `${problem ? `<div class="error-summary" role="alert" data-step-problem><p>${beside ? `<a href="#${h(encodeURIComponent(domId(problemAt)))}">${h(problem)}</a>` : h(problem)}</p></div>` : ''}${link ? fromLinkSaid(link) : ''}${parts(answer.parts)}${
          answer.closed?.some(({ says }) => says)
            ? `<dl class="record-fields" data-step-closed>${answer.closed
                .filter(({ says }) => says)
                .map(
                  (one) =>
                    `<div><dt>${h(one.label)}</dt><dd>${h(one.says)}</dd></div>`,
                )
                .join('')}</dl>`
            : ''
        }${form(
          '',
          `${
            // Enter in a box goes on, and does not only add up.
            answer.asks.some(({ type }) => type === 'several') &&
            !answer.asks.some(({ type }) => type === 'record')
              ? '<button class="sr-only" tabindex="-1" aria-hidden="true" name="stepStage" value="review"></button>'
              : ''
          }${askFields(
            answer.asks
              .map((ask) =>
                ask.type === 'lines' ? drawnLines(ask) : drawnAsk(ask),
              )
              .join(''),
            answer.asks.some((ask) =>
              ask.type === 'lines'
                ? ask.lines[0]?.some(({ required }) => required)
                : ask.required,
            ),
          )}${answer.hints
            .flatMap((hint) =>
              typeof hint === 'string'
                ? [askHint(hint)]
                : shownIds.has(hint.ask)
                  ? []
                  : [askHint(hint.says)],
            )
            .join(
              '',
            )}${marks(linked)}${key}<p class="ask-actions"><button class="primary-action" name="stepStage" value="review">Review</button></p>`,
          ' data-step-ask',
          answer.asks.some(({ type }) => type === 'file')
            ? ' enctype="multipart/form-data"'
            : '',
        )}${
          answer.instead
            ? `<form method="post" data-step-instead action="${h(page.url)}">${hidden('stepButton', answer.instead.button.actionId)}${hidden('stepStage', 'edit')}${Object.entries(
                answer.instead.answers,
              )
                .map(([id, value]) => hidden(ANSWER + id, value))
                .join(
                  '',
                )}<p>${h(answer.instead.says)}</p><button class="secondary-action">${h(answer.instead.button.label)}</button></form>`
            : ''
        }`,
      );
    }
    case 'waits':
      return whole(
        `${form(
          'review',
          `${from.asked ? `<p role="alert" data-ready-before-refused>Something is still open. ${answer.mayGoOn ? 'Say why you go past it, or finish it first.' : 'It has to be empty first.'}</p>` : ''}<p>Nothing has been done yet.</p>${typed}${key}${readyBeforeHtml(answer.ready, answer.past, page.readyList?.(answer.operationId, answer.company) ?? (() => page.url))}${answer.mayGoOn ? '<button class="primary-action">Go on with the reason</button>' : '<button class="secondary-action">Look again</button>'}`,
          ' data-step-waits',
        )}${form('edit', `${typed}${key}<button class="secondary-action">Edit</button>`)}`,
      );
    case 'review':
      return whole(
        `${parts(answer.parts)}${paragraphs(page.ordinary ?? [], 'role="note" data-step-ordinary')}${acts(answer.act)}${form(
          'confirm',
          `${typed}${pastToldHtml(answer.past ?? [])}${hidden('stepDigest', answer.digest)}${answer.proof ? hidden('stepProof', answer.proof) : ''}${key}<button class="primary-action">${h(button.yes)}</button>${answer.givesFile ? `<button class="secondary-action" name="fileFormat" value="xlsx">${h(button.yes)} as Excel</button>` : ''}`,
          ' data-step-review',
        )}${Object.keys(answer.answers).length || Object.keys(from.answers).length ? form('edit', `${typed}${key}<button class="secondary-action">Edit</button>`) : ''}`,
      );
    case 'done':
      return whole(
        `${paragraphs(answer.says, 'role="status" data-step-done')}${answer.once ? shownOnce(answer.once) : ''}${answer.away?.href.startsWith('https://') ? `<p><a class="primary-action" data-step-away rel="noreferrer" href="${h(answer.away.href)}">${h(answer.away.label)}</a></p>` : ''}${answer.made?.length ? `<ul data-step-made>${answer.made.map((one) => `<li>${said(one)}</li>`).join('')}</ul>` : ''}${answer.earlier && page.turn ? openAnew(page.turn.address) : ''}${paragraphs(answer.left ?? [], 'data-step-left')}${answer.stopped ? `<p role="alert" data-step-stopped>${h(answer.stopped)}</p>` : ''}${
          answer.goesOn
            ? `<p>The page goes on by itself. Leave it to stop; what was done stays.</p>${answer.act ? acts(answer.act) : ''}${form(
                'confirm',
                `${typed}${hidden('stepDigest', answer.digest)}${hidden('stepCarry', answer.goesOn)}${key}<button class="primary-action">Go on</button>`,
                ' data-step-go-on',
              )}`
            : answer.more
              ? `<p data-step-more>${h(answer.more)}</p>${stepButton(page.url, button)}`
              : ''
        }${
          answer.suggests && page.drafts
            ? `<form method="post" class="panel" data-step-suggests action="/?customize">${hidden('action', 'draft')}${hidden('suggested', JSON.stringify(answer.suggests.change))}<p>${h(answer.suggests.says)}</p><button class="secondary-action">${h(answer.suggests.label)}</button></form>`
            : ''
        }`,
      );
  }
}

/** The press this submission is, on the page it was sent to. */
export const pressOf = (
  { actionId, rowId }: StepSubmission,
  at: Pick<StepPress, 'surfaceId' | 'company' | 'recordId'>,
): StepPress => ({ ...at, actionId, rowId });
