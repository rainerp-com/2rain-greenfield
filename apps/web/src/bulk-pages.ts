/**
 * BULK-1: "all that match" beside the ticked rows of a list. The company's own
 * button over a list, done to every record the list finds as it stands: what is
 * asked, then how many with a few examples and what is left out, one yes, and
 * how far it is, with pause, stop and undo. The job itself is the engine's
 * (`bulk-jobs.ts`), the same one the AI uses; nothing here knows a record type.
 */
import { randomUUID } from 'node:crypto';

import type {
  CompiledTickAction,
  CompiledTickAsk,
} from '../../../packages/canonical-model/src/tick-actions.js';
import {
  bulkStays,
  type BulkDescription,
} from '../../../packages/canonical-model/src/bulk-change.js';
import {
  BulkNotNow,
  BulkRefusal,
  type BulkCompanyJob,
  type BulkJob,
  type BulkJobs,
  type BulkPreview,
  type BulkReason,
  type BulkRecord,
} from '../../../packages/postgres-provider/src/bulk-jobs.js';
/** The pages take these from here: they name no database package. */
export { BulkNotNow, BulkRefusal };
export type { BulkCompanyJob, BulkJob, BulkJobs };
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import { SemanticQueryPolicyDeniedError } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { escapeHtml as h } from './html.js';
import {
  control,
  heading,
  hidden,
  listed,
  panel,
  typed,
  type TickDraw,
  type TickPage,
} from './tick-actions.js';

/** The button for all that match: its value is the company's word for it. */
export const BULK_ALL = 'bulkAll';
/** A job that is looked at. */
export const BULK_JOB = 'bulkJob';
const STEP = 'bulkStep';
const KEY = 'bulkKey';
const VALUE = 'bulkValue_';
const HOW = 'bulkHow_';
const DAYS = 'bulkDays_';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
/** So long a page does the job itself, so that a small one is over with it. */
const PAGE_MILLISECONDS = 1_500;
const NOT_DONE = 50;

type Submission = Readonly<Record<string, string>>;
export interface BulkPageHost {
  readonly view: RequestRuntimeView;
  readonly draw: TickDraw;
  readonly jobs: BulkJobs;
  /** The buttons of this list that may be pressed for all that match. */
  readonly actions: readonly CompiledTickAction[];
  readonly company: string;
  /** The list as it stands on the page: its search, view and filters. */
  readonly list: Pick<BulkDescription, 'queryId' | 'list'>;
  readonly entityId: string;
  readonly labelOf: (fieldId: string) => string;
  readonly hrefOf: (recordId: string) => string | null;
  readonly here: string;
  readonly listLabel: string;
  readonly shell: (body: string, status?: number) => TickPage;
  readonly refuse: (
    code: 'OPERATION_INPUT_INVALID' | 'OPERATION_PERMISSION_DENIED',
    status: number,
  ) => TickPage;
}

/** Only a change of fields that the company lets be done row by row: a list of
 * any length is never one transaction, and a status is read on its own page. */
export const bulkable = (
  actions: readonly CompiledTickAction[],
): readonly CompiledTickAction[] =>
  actions.filter(
    ({ kind, together, asks }) =>
      kind === 'setField' && together === 'each' && asks.length > 0,
  );

const count = (n: number) => n.toLocaleString('en-US');
const records = (n: number) => `${count(n)} ${n === 1 ? 'record' : 'records'}`;

/** The bar under a list: all that match, whether a row is ticked or not. */
export const bulkButtons = (
  actions: readonly CompiledTickAction[],
  matching: number,
): string =>
  matching > 0
    ? actions
        .map(
          ({ button }) =>
            `<button class="secondary-action" type="submit" name="${BULK_ALL}" value="${h(button)}">${h(`${button}: all ${count(matching)} that match`)}</button>`,
        )
        .join('')
    : '';

const STATES: Readonly<Record<BulkJob['state'], string>> = {
  gathering: 'not begun',
  shown: 'not begun',
  running: 'running',
  paused: 'paused',
  stopped: 'stopped',
  done: 'finished',
};
const over = ({ done, skipped, failed }: BulkJob) => done + skipped + failed;
const farWords = (job: BulkJob) =>
  `${count(over(job))} of ${count(job.total)} done, ${STATES[job.state]}`;

/** This person's jobs over this list, under its bar. */
export const bulkStandings = (
  jobs: readonly BulkJob[],
  labelOf: (fieldId: string) => string,
): string =>
  jobs.length === 0
    ? ''
    : `<form method="post" class="panel" data-bulk-jobs aria-label="Changes to many records">${listed(
        jobs.map(
          (job) =>
            `${h(`${wordsOf(job, labelOf)}: ${farWords(job)}.`)} <button class="secondary-action" type="submit" name="${BULK_JOB}" value="${h(job.jobId)}">Look</button>`,
        ),
      )}</form>`;
const wordsOf = (
  { description, undoOf }: BulkJob,
  labelOf: (fieldId: string) => string,
): string => {
  const fields = Object.keys(description.change).map(labelOf).join(', ');
  return `${undoOf ? 'Put back' : 'Change'}${fields ? ` ${fields}` : ' many records'}`;
};

// ---- What is asked -----------------------------------------------------------

const NUMBERS = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
const waysOf = ({ fieldKind }: CompiledTickAsk) =>
  NUMBERS.has(fieldKind)
    ? [
        ['set', 'becomes'],
        ['percentUp', 'goes up by, in percent'],
        ['percentDown', 'goes down by, in percent'],
        ['up', 'goes up by'],
        ['down', 'goes down by'],
      ]
    : fieldKind === 'dateFieldType'
      ? [
          ['set', 'becomes'],
          ['later', 'moves later by the days'],
          ['earlier', 'moves earlier by the days'],
        ]
      : [['set', 'becomes']];

/** An exact decimal, one hundredth of it, added to or taken from one. */
function factorOf(percent: string, down: boolean): string | null {
  const parts = /^(\d+)(?:\.(\d+))?$/u.exec(percent);
  if (!parts) return null;
  const places = (parts[2]?.length ?? 0) + 2;
  const one = 10n ** BigInt(places);
  const part = BigInt(parts[1]! + (parts[2] ?? ''));
  const sum = down ? one - part : one + part;
  if (sum < 0n) return null;
  const digits = sum.toString().padStart(places + 1, '0');
  const rest = digits.slice(-places).replace(/0+$/u, '');
  return `${digits.slice(0, -places)}${rest && `.${rest}`}`;
}

/** What each record gets, in the engine's words, or null: it is no answer. */
function changeOf(
  { draw }: Pick<BulkPageHost, 'draw'>,
  ask: CompiledTickAsk,
  how: string,
  raw: string | undefined,
): BulkDescription['change'][string] | null {
  const own = { kind: 'field', fieldId: ask.fieldId } as const;
  const literal = (value: string) =>
    ({ kind: 'decimalLiteral', value }) as const;
  if (how === 'set') {
    const value = typed(draw, ask, raw);
    return value === null
      ? null
      : ({ set: value } as BulkDescription['change'][string]);
  }
  const number = draw.decimal((raw ?? '').trim());
  if (number === null || number.startsWith('-')) return null;
  const work = (() => {
    switch (how) {
      case 'percentUp':
      case 'percentDown': {
        const factor = factorOf(number, how === 'percentDown');
        return factor === null
          ? null
          : {
              kind: 'arithmetic',
              operator: 'multiply',
              left: own,
              right: literal(factor),
            };
      }
      case 'up':
      case 'down':
        return {
          kind: 'arithmetic',
          operator: how === 'up' ? 'add' : 'subtract',
          left: own,
          right: literal(number),
        };
      case 'later':
      case 'earlier':
        return /^\d+$/u.test(number)
          ? {
              kind: 'shift',
              unit: 'days',
              from: own,
              amount: literal(
                how === 'later' || number === '0' ? number : `-${number}`,
              ),
            }
          : null;
      default:
        return null;
    }
  })();
  // The engine reads the expression itself, as it reads the AI's.
  return work && ({ work } as unknown as BulkDescription['change'][string]);
}

// ---- The pages ---------------------------------------------------------------

export async function bulkPages(
  host: BulkPageHost,
  submission: Submission,
): Promise<TickPage> {
  try {
    return await pages(host, submission);
  } catch (error) {
    const back = backTo(host);
    if (error instanceof BulkRefusal || error instanceof BulkNotNow)
      return host.shell(
        `${heading('Not done')}${panel('Nothing was done', `<p>${h(error.message)}</p>`, 'alert')}${back}`,
        error instanceof BulkRefusal ? 422 : 409,
      );
    if (error instanceof SemanticQueryPolicyDeniedError)
      return host.refuse('OPERATION_PERMISSION_DENIED', 403);
    throw error;
  }
}
const backTo = ({ here, listLabel }: BulkPageHost) =>
  `<p><a href="${h(here)}">Back to ${h(listLabel)}</a></p>`;

async function pages(
  host: BulkPageHost,
  submission: Submission,
): Promise<TickPage> {
  const { view, jobs, company } = host;
  const step = submission[STEP] ?? 'look';
  const jobId = submission[BULK_JOB];
  if (jobId !== undefined) {
    if (!UUID.test(jobId)) return host.refuse('OPERATION_INPUT_INVALID', 422);
    switch (step) {
      case 'begin': {
        const key = submission[KEY] ?? '';
        if (!UUID.test(key)) return host.refuse('OPERATION_INPUT_INVALID', 422);
        await jobs.begin(view, company, jobId, key);
        break;
      }
      case 'pause':
      case 'goOn':
      case 'stop':
        await jobs.turn(view, company, jobId, step);
        break;
      case 'undo':
        return preview(host, await jobs.undo(view, company, jobId), null);
      case 'rest':
        return preview(host, await jobs.rest(view, company, jobId), null);
      case 'look':
        break;
      default:
        return host.refuse('OPERATION_INPUT_INVALID', 422);
    }
    return standing(
      host,
      step === 'pause' || step === 'stop'
        ? await jobs.look(view, company, jobId)
        : await jobs.advance(view, company, jobId, PAGE_MILLISECONDS),
    );
  }
  const action = host.actions.find(
    ({ button }) => button === submission[BULK_ALL],
  );
  if (!action) return host.refuse('OPERATION_PERMISSION_DENIED', 403);
  if (step === 'look') return ask(host, action, submission, []);
  if (step !== 'review') return host.refuse('OPERATION_INPUT_INVALID', 422);
  const change: Record<string, BulkDescription['change'][string]> = {};
  const problems: string[] = [];
  for (const [at, one] of action.asks.entries()) {
    const how = submission[`${HOW}${String(at)}`] ?? 'set';
    const days = how === 'later' || how === 'earlier';
    const value = changeOf(
      host,
      one,
      how,
      submission[`${days ? DAYS : VALUE}${String(at)}`],
    );
    if (value === null) problems.push(`Fill in “${one.label}”.`);
    else change[one.fieldId] = value;
  }
  if (problems.length > 0) return ask(host, action, submission, problems);
  return preview(
    host,
    await jobs.prepare(view, company, {
      operationId: action.operationId,
      ...host.list,
      change,
    }),
    action,
  );
}

/** What the button really does, in the platform's words. */
const does = ({ does: what, effects }: CompiledTickAction) =>
  `<p data-tick-does><strong>${h(what)}.</strong> ${h([...effects, 'In every record that the list finds as it stands, also on its other pages.'].join(' '))}</p>`;

function ask(
  host: BulkPageHost,
  action: CompiledTickAction,
  submission: Submission,
  problems: readonly string[],
): TickPage {
  const fields = action.asks.map((one, at) => {
    const how = submission[`${HOW}${String(at)}`] ?? 'set';
    const ways = waysOf(one);
    return `<div class="form-field"><label><span>${h(one.label)}</span>${
      ways.length > 1
        ? `<select name="${HOW}${String(at)}" aria-label="${h(`${one.label}: how`)}">${ways.map(([value, words]) => `<option value="${value!}"${value === how ? ' selected' : ''}>${h(words!)}</option>`).join('')}</select>`
        : ''
    }${control(
      `${VALUE}${String(at)}`,
      one.label,
      one.fieldKind,
      one.options,
      submission[`${VALUE}${String(at)}`] ?? '',
      // A day is picked, or a number of days typed beside it.
      { required: one.fieldKind !== 'dateFieldType' },
    )}</label>${
      one.fieldKind === 'dateFieldType'
        ? `<label><span>Days</span>${control(`${DAYS}${String(at)}`, `${one.label}: days`, 'integerFieldType', [], submission[`${DAYS}${String(at)}`] ?? '', { required: false })}</label>`
        : ''
    }</div>`;
  });
  return host.shell(
    `${heading(action.button)}${does(action)}${problems.length ? panel('Read this first', listed(problems.map(h)), 'alert') : ''}<form method="post">${hidden(BULK_ALL, action.button)}${panel('For all records that match', `<div class="form-fields">${fields.join('')}</div>`)}<p>Next you read how many records change, with examples. Nothing is done yet.</p><p><button class="primary-action" type="submit" name="${STEP}" value="review">Read what will happen</button></p></form>${backTo(host)}`,
    problems.length ? 422 : 200,
  );
}

const valueWords = (
  host: BulkPageHost,
  { recordId, before, after }: BulkRecord,
  which: 'before' | 'after',
): string => {
  const record = {
    archived: false,
    entityId: host.entityId,
    recordId,
    revision: 1,
    values: { ...before, ...after },
  };
  return Object.keys(after)
    .map((fieldId) => {
      const bag = which === 'before' ? before : after;
      const value: ImmutableJsonValue | undefined = bag[fieldId];
      return `${host.labelOf(fieldId)}: ${
        value === undefined
          ? 'not shown to you'
          : value === null || value === ''
            ? 'nothing'
            : host.draw.value(record, fieldId, value)
      }`;
    })
    .join('; ');
};
const reasonLines = (left: readonly BulkReason[]) =>
  left.map(
    ({ count: n, why }) =>
      `<strong>${h(records(n))}:</strong> ${h(why ?? 'no reason was given')}`,
  );

/** How many, a few of them with old and new values, what is left out: one yes. */
function preview(
  host: BulkPageHost,
  { job, examples, left, stays }: BulkPreview,
  action: CompiledTickAction | null,
): TickPage {
  const title =
    action?.button ?? (job.undoOf ? 'Put back' : 'Go on with the rest');
  const change = job.total - job.skipped;
  const out = left.length
    ? panel('Left as they are', listed(reasonLines(left)), 'alert')
    : '';
  const before = job.restOf
    ? `<p>${h(`Only the records of the job before whose turn did not come, or that could not be changed then. What it did is not done a second time. ${bulkStays(stays)}`.trim())}</p>`
    : '';
  if (change === 0)
    return host.shell(
      `${heading(title)}${before}${out}<p>${
        job.total > 0
          ? 'No record is left that would change.'
          : job.undoOf
            ? 'Nothing is left to put back.'
            : 'No record matches now.'
      }</p>${backTo(host)}`,
      422,
    );
  return host.shell(
    `${heading(title)}${action ? does(action) : ''}${before}<section class="panel" data-confirmation-step="preview" aria-label="What will happen"><h2>${h(`${records(change)} of ${count(job.total)} will change`)}</h2><p>For example:</p>${host.draw.table(
      ['Record', 'Now', 'Then'],
      examples.map((one) => [
        one.label ?? 'A record',
        valueWords(host, one, 'before'),
        valueWords(host, one, 'after'),
      ]),
    )}</section>${out}<form method="post">${hidden(BULK_JOB, job.jobId)}${hidden(KEY, randomUUID())}<p>Each record is done by itself. One that somebody changes before its turn is left as it is and named. You can pause it, stop it, and put it back afterwards.</p><p><button class="primary-action" type="submit" name="${STEP}" value="begin">${h(`Confirm: ${title}, ${records(change)}`)}</button></p></form>${backTo(host)}`,
  );
}

const WAITS: Readonly<Record<string, string>> = {
  noRight:
    'It waits: you no longer have the right to do this. What was done stays done.',
  changed:
    'It cannot go on as it is: the application was changed since you read it. Go on with the rest, which you read first and which leaves out what was done; or put back what was done.',
  left: 'It waits: for a time you did not work in this company. What was done stays done.',
  limit:
    'It waits: your company has since limited what the AI may do. An owner can lift that.',
};

async function standing(host: BulkPageHost, job: BulkJob): Promise<TickPage> {
  const { view, jobs, company } = host;
  const some = job.skipped + job.failed > 0;
  const [left, notDone] = some
    ? await Promise.all([
        jobs.reasons(view, company, job.jobId),
        jobs.records(
          view,
          company,
          job.jobId,
          ['failed', 'skipped'],
          0,
          NOT_DONE,
        ),
      ])
    : [[], []];
  const button = (step: string, words: string, first = false) =>
    `<button class="${first ? 'primary' : 'secondary'}-action" type="submit" name="${STEP}" value="${step}">${words}</button>`;
  const ended = job.state === 'done' || job.state === 'stopped';
  // One that cannot go on as it is has the same two ways as one that is over.
  const stuck = job.state === 'paused' && job.why === 'changed';
  const unfinished = stuck || job.rest > 0;
  const buttons =
    ended || stuck
      ? [
          ...(unfinished ? [button('rest', 'Go on with the rest', true)] : []),
          ...(job.done > 0 && !job.undoOf && !job.emptied
            ? [
                button(
                  'undo',
                  unfinished ? 'Put back what was done' : 'Put it back',
                ),
              ]
            : []),
          ...(stuck ? [button('stop', 'Stop')] : []),
        ]
      : [
          ...(job.state === 'running'
            ? [button('look', 'Look again', true), button('pause', 'Pause')]
            : [button('goOn', 'Go on', true)]),
          button('stop', 'Stop'),
        ];
  const line = ({ recordId, label, why }: BulkRecord) => {
    const href = host.hrefOf(recordId);
    const name = h(label ?? 'A record');
    return `<strong>${href ? `<a href="${h(href)}">${name}</a>` : name}:</strong> ${h(why ?? '')}`;
  };
  const rest = job.skipped + job.failed - notDone.length;
  return host.shell(
    `${heading(wordsOf(job, host.labelOf))}${panel(
      farWords(job),
      `<p data-bulk-progress>${h(`Changed: ${count(job.done)}. Left as they are: ${count(job.skipped)}. Not possible: ${count(job.failed)}.`)}</p>${job.why && !ended ? `<p role="alert">${h(WAITS[job.why] ?? 'It waits.')}</p>` : ''}${ended && job.why === 'owner' ? '<p role="alert">An owner of the business stopped it. What was done stays done.</p>' : ''}${ended && job.why === 'waited' ? '<p role="alert">It was paused for 90 days, so it was stopped. What was done stays done.</p>' : ''}${job.state === 'paused' ? '<p>It is kept paused for 90 days at the most; then it is stopped. What was done stays done.</p>' : ''}${job.state === 'running' ? '<p>It goes on when you leave this page.</p>' : ''}${buttons.length ? `<form method="post">${hidden(BULK_JOB, job.jobId)}<p>${buttons.join(' ')}</p></form>` : ''}`,
      'status',
    )}${some ? panel('Not changed, and why', `${listed(reasonLines(left))}<h3>Which</h3>${listed([...notDone.map(line), ...(rest > 0 ? [h(`and ${count(rest)} more`)] : [])])}`) : ''}${backTo(host)}`,
  );
}
