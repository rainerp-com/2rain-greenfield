/**
 * TICK-ACT-1: the pages of an action on ticked rows. A button of the design
 * under a list opens them: first what is asked, if anything; then one page with
 * everything that will happen; then what happened. They are the same for every
 * button: words, fields and figures come from the design, the rows and the
 * engine, and nothing here knows a record type, an engine or a trade.
 */
import { randomUUID } from 'node:crypto';

import {
  tickButtonKey,
  type CompiledTickAction,
  type CompiledTickAsk,
} from '../../../packages/canonical-model/src/tick-actions.js';
import type { StepAsk } from '../../../packages/canonical-model/src/step-catalog.js';
import {
  leftEmpty,
  LINK_NO_FORM,
  LINK_NOT_ASKED,
  LINK_TOO_LONG,
  linkOverRows,
  mayStandInLink,
  typeable,
  type ReadButtonLink,
} from '../../../packages/canonical-model/src/button-link.js';
export type { TickRunGateway } from '../../../packages/postgres-provider/src/tick-run.js';
import type {
  TickOutcome,
  TickPressed,
  TickRefused,
  TickRequest,
  TickReview,
  TickRunGateway,
} from '../../../packages/postgres-provider/src/tick-run.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import type {
  TickAnswers,
  TickFile,
  TickQuestion,
  TickResult,
  TickStart,
} from '../../../packages/runtime/src/tick-engine.js';
import {
  operationOf,
  TickRefusal,
} from '../../../packages/runtime/src/tick-engine.js';
import {
  parsePinnedOperationCatalog,
  SemanticOperationPolicyDeniedError,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  askError,
  askField,
  askFields,
  fromLinkMark,
  fromLinkSaid,
  LINK_ROWS,
  LINKED,
  linkTurn,
  openAnew,
  OPENED_BY,
  rowsByLink,
  stillLinked,
  type AskWidth,
} from './ask-fields.js';
import { farDatesSaid } from './far-dates.js';
import { escapeHtml as h } from './html.js';
import { issueAccountGuidance } from './ledger-refusals.js';
import { moneyText } from './list-declaration.js';
import { NAME_NOT_SHOWN } from './withheld-names.js';
import { refusalSentence } from './plain-refusals.js';
import { uncertainFailure } from '../../../packages/runtime/src/uncertain-failure.js';
import {
  moveRefusalOf,
  validationRefusalForOperation,
} from './validation-refusal.js';

export const TICK_BUTTON = 'tickButton';
export const TICK_ROW = 'tick_';
const STEP = 'tickStep';
const KEY = 'tickKey';
const DIGEST = 'tickDigest';
const SEEN = 'seen_';
const ONCE = 'once_';
const IN_ROW = 'row_';
/** What an engine's question started with: an answer nobody typed over follows
 * what the engine says by the time it is done. */
const WAS = 'was_';
const QUESTION = 'ask_';
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const NUMBER_KINDS = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

type Submission = Readonly<Record<string, string>>;
/** How a page of this application writes a value, a number and a table: the
 * composition interpreter's own, handed in by the runtime. */
export interface TickDraw {
  readonly value: (
    record: SemanticRecordDto,
    fieldId: string,
    value: ImmutableJsonValue,
  ) => string;
  /** The unit or currency of a field, and whether it is an amount of money. */
  readonly unit: (
    fieldId: string,
    record: SemanticRecordDto,
  ) => { readonly unit: string | null; readonly money: boolean };
  readonly decimal: (typed: string) => string | null;
  readonly table: (
    columns: readonly string[],
    rows: readonly (readonly string[])[],
  ) => string;
}
export interface TickPageHost {
  readonly view: RequestRuntimeView;
  readonly draw: TickDraw;
  readonly gateway: TickRunGateway;
  /** The buttons of this list that this person may press here. */
  readonly actions: readonly CompiledTickAction[];
  /** Every button of this list: what a form did before is told also when the
   * right to press went away since. */
  readonly every: readonly CompiledTickAction[];
  readonly company: string | null;
  /** The day in the company, for a date that starts as today. */
  readonly today: () => Promise<string>;
  /** The record as this person may read it, or null. */
  readonly read: (
    entityId: string,
    recordId: string,
  ) => Promise<SemanticRecordDto | null>;
  readonly titleOf: (record: SemanticRecordDto) => Promise<string>;
  readonly nameOf: (
    entityId: string,
    recordId: string,
  ) => Promise<string | null>;
  /** What the page of a record says before this very move of it. */
  readonly beforeMove: TickRequest['beforeMove'];
  /** The page of a record, or null when there is none. */
  readonly hrefOf: (entityId: string, recordId: string) => string | null;
  /** BILL-CONTROL-1: these records as a list of their own, in a view that is a
   * file; null where the company has none this person may open. */
  readonly fileOf?: (
    made: readonly NonNullable<TickResult['made']>[],
  ) => readonly { readonly href: string; readonly label: string }[];
  /** Where a file of a record opens. */
  readonly fileHref: (file: TickFile) => string;
  /** Its own address, where every step is sent. */
  readonly here: string;
  readonly listLabel: string;
  readonly shell: (body: string, status?: number) => TickPage;
  readonly refuse: (
    code: 'OPERATION_INPUT_INVALID' | 'OPERATION_PERMISSION_DENIED',
    status: number,
  ) => TickPage;
}
export interface TickPage {
  readonly statusCode: number;
  readonly html: string;
}

interface ShownRow {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly title: string;
  readonly record: SemanticRecordDto;
  readonly rowId?: string;
  readonly stands?: string;
  readonly turn?: { readonly of: string; readonly at: number };
}

export const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
export const heading = (title: string) =>
  `<header class="surface-heading"><div><h1>${h(title)}</h1></div></header>`;
/** What the button really does, in the platform's words beside the company's. */
const really = ({ does, says, effects }: CompiledTickAction) =>
  `<p data-tick-does><strong>${h(does)}.</strong> ${h([...effects, says].join(' '))}</p>`;
export const panel = (title: string, body: string, role?: 'alert' | 'status') =>
  `<section class="panel" aria-label="${h(title)}"${role ? ` role="${role}"` : ''}><h2>${h(title)}</h2>${body}</section>`;
export const listed = (lines: readonly string[]) =>
  `<ul>${lines.map((line) => `<li>${line}</li>`).join('')}</ul>`;
const rowsWord = (n: number) => `${String(n)} ${n === 1 ? 'row' : 'rows'}`;

// ---- Sums --------------------------------------------------------------------

interface Amount {
  readonly unit: string | null;
  readonly value: string;
  readonly money: boolean;
}
const SCALE = 12;
const scaled = (value: string): bigint | null => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match || (match[3] ?? '').length > SCALE) return null;
  const digits = BigInt(match[2]! + (match[3] ?? '').padEnd(SCALE, '0'));
  return match[1] ? -digits : digits;
};
const plain = (sum: bigint): string => {
  const digits = (sum < 0n ? -sum : sum).toString().padStart(SCALE + 1, '0');
  const part = digits.slice(-SCALE).replace(/0+$/u, '');
  return `${sum < 0n ? '-' : ''}${digits.slice(0, -SCALE)}${part && `.${part}`}`;
};
const amountWords = ({ unit, value, money }: Amount): string => {
  const shown = money ? moneyText(value) : value;
  return unit === null
    ? shown
    : money
      ? `${unit} ${shown}`
      : `${shown} ${unit}`;
};
/** One sum for each currency or unit; never one over two of them. */
export function tickTotals(amounts: readonly Amount[]): readonly Amount[] {
  const sums = new Map<string, { sum: bigint; of: Amount }>();
  for (const amount of amounts) {
    const value = scaled(amount.value);
    if (value === null) continue;
    const key = JSON.stringify([amount.unit, amount.money]);
    const before = sums.get(key);
    sums.set(key, { sum: (before?.sum ?? 0n) + value, of: amount });
  }
  return [...sums]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, { sum, of }]) => ({ ...of, value: plain(sum) }));
}
const totalWords = (amounts: readonly Amount[]) =>
  tickTotals(amounts).map(amountWords).join(' and ');

/** The figure of a row that the design adds up, or null where this person does
 * not see it or it has none. */
function figureOf(
  draw: TickDraw,
  fieldId: string,
  record: SemanticRecordDto,
): Amount | null {
  const value = record.values[fieldId];
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return { ...draw.unit(fieldId, record), value: String(value) };
}

// ---- What is typed -----------------------------------------------------------

/** A longer text is written on several lines. */
const ONE_LINE = 240;
export function control(
  name: string,
  label: string,
  kind: string,
  options: readonly { readonly id: string; readonly label: string }[],
  value: string,
  { required = true, maximumLength, takes }: Partial<StepAsk> = {},
  /** What stands under it: what is wrong with it, or that a link filled it. */
  under: { readonly describedBy: string; readonly wrong: boolean } = {
    describedBy: '',
    wrong: false,
  },
): string {
  // SCAN-1: a box that asks for a code keeps what a scanner types.
  const own = ` name="${h(name)}" id="${h(name)}" aria-label="${h(label)}"${under.wrong ? ' aria-invalid="true"' : ''}${under.describedBy ? ` aria-describedby="${h(under.describedBy)}"` : ''}${required ? ' required' : ''}${maximumLength ? ` maxlength="${String(maximumLength)}"` : ''}${takes === 'code' ? ' data-scan-input' : ''}`;
  if (kind === 'textFieldType' && (maximumLength ?? 0) > ONE_LINE)
    return `<textarea${own} rows="6">\n${h(value)}</textarea>`;
  const choices =
    kind === 'booleanFieldType'
      ? [
          { id: 'true', label: 'Yes' },
          { id: 'false', label: 'No' },
        ]
      : options;
  return kind === 'booleanFieldType' || kind === 'enumFieldType'
    ? `<select${own}><option value=""></option>${choices.map((one) => `<option value="${h(one.id)}"${one.id === value ? ' selected' : ''}>${h(one.label)}</option>`).join('')}</select>`
    : `<input${own} type="${kind === 'dateFieldType' ? 'date' : 'text'}"${NUMBER_KINDS.has(kind) ? ' inputmode="decimal"' : ''} value="${h(value)}" autocomplete="off">`;
}
const widthOf = (kind: string, maximumLength = 0): AskWidth =>
  NUMBER_KINDS.has(kind) ||
  kind === 'dateFieldType' ||
  kind === 'booleanFieldType'
    ? 'short'
    : kind === 'textFieldType' && maximumLength > ONE_LINE
      ? 'wide'
      : 'middle';
/** What was typed, as the action takes it, or null when it is no such value. */
export function typed(
  draw: TickDraw,
  { fieldKind, options, own }: CompiledTickAsk,
  raw: string | undefined,
): ImmutableJsonValue | null {
  const value = (raw ?? '').trim();
  if (own) {
    if (value === '') return own.required ? null : '';
    if (own.type === 'yesNo')
      return value === 'true' ? 'yes' : value === 'false' ? 'no' : null;
    // Whether a choice is one, the engine says; it offered it.
    if (!NUMBER_KINDS.has(fieldKind)) return value.replace(/\r\n?/gu, '\n');
  }
  if (value === '') return null;
  if (NUMBER_KINDS.has(fieldKind)) return draw.decimal(value);
  if (fieldKind === 'booleanFieldType')
    return value === 'true' ? true : value === 'false' ? false : null;
  if (fieldKind === 'enumFieldType')
    return options.some((one) => one.id === value) ? value : null;
  if (fieldKind === 'dateFieldType')
    return /^\d{4}-\d{2}-\d{2}$/u.test(value) ? value : null;
  return value.replace(/\r\n?/gu, '\n');
}
/** A yes or no as the control has it, and as an engine takes it. */
const YES_NO = new Map([
  ['yes', 'true'],
  ['no', 'false'],
]);
const startOf = (
  ask: CompiledTickAsk,
  row: ShownRow,
  engine: TickStart | undefined,
): string => {
  if (ask.own) {
    const start = engine?.starts[ask.own.id] ?? '';
    return ask.own.type === 'yesNo' ? (YES_NO.get(start) ?? '') : start;
  }
  const value = row.record.values[ask.fieldId];
  return typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
    ? String(value)
    : '';
};

/** What it is chosen from: the field's own, or what the engine offers here. */
const choicesOf = (ask: CompiledTickAsk, engine: TickStart | undefined) =>
  ask.own ? (engine?.choices?.[ask.own.id] ?? []) : ask.options;

/** BUTTON-FORMS-1: what a link says for a box, as the box holds it, or null
 * where nobody could have typed or chosen it there. */
function fromLink(
  draw: TickDraw,
  ask: CompiledTickAsk,
  engine: TickStart | undefined,
  given: string,
): string | null {
  const raw = given.trim();
  const { own, fieldKind } = ask;
  if (!typeable(raw) || (own && !mayStandInLink(own))) return null;
  const value =
    fieldKind === 'booleanFieldType' ? (YES_NO.get(raw) ?? raw) : raw;
  if (
    typed(draw, ask, value) === null ||
    value.length > (own?.maximumLength ?? 2_000) ||
    (fieldKind === 'enumFieldType' &&
      !choicesOf(ask, engine).some((one) => one.id === value)) ||
    (fieldKind === 'dateFieldType' &&
      !(
        /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
        !Number.isNaN(Date.parse(value)) &&
        new Date(value).toISOString().startsWith(value)
      ))
  )
    return null;
  return value;
}

const askedIn = (action: CompiledTickAction, per: 'press' | 'row') =>
  action.asks.flatMap((ask, at) => (ask.per === per ? [{ ask, at }] : []));

// ---- Refusals ----------------------------------------------------------------

/** Why a row is refused, in words. It never leaves the page without one. */
function refusedWords(
  error: unknown,
  {
    view,
    action,
  }: { readonly view: RequestRuntimeView; readonly action: CompiledTickAction },
): string {
  if (error instanceof TickRefusal) return error.sentence;
  if (error instanceof SemanticOperationPolicyDeniedError)
    return 'You may not do this here.';
  // A rule or a field of what the act makes says it in its own words.
  const rule = [
    ...new Set(
      action.on.flatMap(({ operationId, operationIds }) => [
        operationId,
        ...(operationIds ?? []),
      ]),
    ),
  ]
    .map((id) => validationRefusalForOperation(view, id, error)?.message)
    .find(Boolean);
  return (
    rule ??
    moveRefusalOf(error)?.message ??
    issueAccountGuidance(error) ??
    refusalSentence(error) ??
    'It cannot be done now. Open it and do it there to see why.'
  );
}
/** The stage the action starts from, where the row stands in another. */
function wrongStage(
  { view, draw }: Pick<TickPageHost, 'view' | 'draw'>,
  action: CompiledTickAction,
  record: SemanticRecordDto | undefined,
): string | null {
  const move = record && moveOf(view, action, record.entityId);
  const now = move && record?.values[move.stateFieldId];
  return move && record && typeof now === 'string' && now !== move.fromStateId
    ? `It is “${draw.value(record, move.stateFieldId, now)}”, and this starts from “${draw.value(record, move.stateFieldId, move.fromStateId)}”.`
    : null;
}
const moveOf = (
  view: RequestRuntimeView,
  action: CompiledTickAction,
  entityId: string,
) => {
  const operationId = operationOf(action, entityId);
  const effect = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === operationId)?.effect;
  return effect?.kind === 'transitionStateEffect' ? effect : null;
};

// ---- The pages ---------------------------------------------------------------

/** The bar under a list: its buttons, beside "Clear selection". */
export const tickButtons = (actions: readonly CompiledTickAction[]): string =>
  actions
    .map(
      ({ button }) =>
        `<button class="primary-action bulk-ready" type="submit" name="${TICK_BUTTON}" value="${h(button)}">${h(button)}</button>`,
    )
    .join('');

/** A box: its name is the record, its value the revision that was read and the
 * record type, for a list whose rows are of several. */
export const tickBox = (one: {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  /** Rows that go one after the other: which ones, and its place among all. */
  readonly turn?: { readonly of: string; readonly at: number } | undefined;
  /** The row of an engine's source, where that is not the record itself. */
  readonly rowId?: string | undefined;
  /** The record a row stands for that is ticked by itself. */
  readonly stands?: string | undefined;
}) => ({
  name: `${TICK_ROW}${one.recordId}`,
  value: `${String(one.revision)} ${one.entityId}${one.turn ? ` ${one.turn.of} ${String(one.turn.at)}` : ''}${one.rowId && one.rowId !== one.recordId ? ` ${ROW}${one.rowId}` : ''}${one.stands ? ` ${STANDS}${one.stands}` : ''}`,
});
const ROW = 'row:';
const STANDS = 'of:';
const ticksOf = (submission: Submission, action: CompiledTickAction | null) =>
  Object.entries(submission)
    .flatMap(([name, value]) => {
      const match = new RegExp(`^${TICK_ROW}(${UUID})$`, 'u').exec(name);
      if (!match) return [];
      const words = value.split(' ');
      const rowId = words
        .find((word) => word.startsWith(ROW))
        ?.slice(ROW.length);
      const stands = words
        .find((word) => word.startsWith(STANDS))
        ?.slice(STANDS.length);
      const [revision, entityId = action?.on[0]!.entityId ?? '', of, at] =
        words.filter(
          (word) => !word.startsWith(ROW) && !word.startsWith(STANDS),
        );
      return [
        {
          recordId: match[1]!,
          entityId,
          revision: Number(revision),
          ...(rowId && /^[\x21-\x7e]{1,200}$/u.test(rowId) && { rowId }),
          ...(stands &&
            new RegExp(`^${UUID}$`, 'u').test(stands) && { stands }),
          ...(of !== undefined && { turn: { of, at: Number(at) } }),
        },
      ];
    })
    // As the engine orders them, wherever they stood on the page.
    .sort((a, b) => (a.turn?.at ?? 0) - (b.turn?.at ?? 0));

export async function tickPages(
  host: TickPageHost,
  submission: Submission,
  /** What was wrong with the answers of a form that is asked again. */
  wrong: readonly string[] = [],
  /** BUTTON-FORMS-1: a link opens the form, and this is what it fills in: by the
   * field, or by the row and the field. It opens nothing but the form. */
  link: Pick<ReadButtonLink, 'answers' | 'tooLong'> | null = null,
): Promise<TickPage> {
  const { view, draw, gateway, company } = host;
  /** The one opening of a link that this form is: its key is the same however
   * often the browser comes back to it. */
  const turn = linkTurn(view, submission[OPENED_BY]);
  const anew = (rest?: string) => (turn ? openAnew(turn.address, rest) : '');
  const doneBeforePage = (told: number, rest?: string) =>
    host.shell(
      `${panel('Done before', `<p>${h(`This form was sent before, and it was done then${turn ? '' : `: ${rowsWord(told)}`}. Nothing was done again.`)}</p>${anew(rest)}`, 'status')}<p><a href="${h(host.here)}">Back to ${h(host.listLabel)}</a></p>`,
    );
  /** Which of these rows this very form did before, whatever else changed. */
  const didBefore = async (
    given?: readonly TickPressed[],
    key = submission[KEY] ?? '',
  ): Promise<ReadonlySet<string>> => {
    if (!new RegExp(`^${UUID}$`, 'u').test(key)) return new Set();
    const own =
      host.every.find(
        (one) =>
          tickButtonKey(one.button) ===
          tickButtonKey(submission[TICK_BUTTON] ?? ''),
      ) ?? null;
    const rows =
      given ??
      ticksOf(submission, own).map((row) => ({
        entityId: row.entityId,
        recordId: row.recordId,
        ...(row.rowId && { rowId: row.rowId }),
        ...(row.stands && { stands: row.stands }),
        revision: row.revision,
        answers: {},
      }));
    return rows.length
      ? (await gateway.did({ view, company, action: own, rows }, key)).rows
      : new Set();
  };
  const doneBefore = async (given?: readonly TickPressed[]) =>
    (await didBefore(given)).size;
  const action = host.actions.find(
    (one) =>
      tickButtonKey(one.button) ===
      tickButtonKey(submission[TICK_BUTTON] ?? ''),
  );
  const step = submission[STEP] ?? 'open';
  if (!['open', 'review', 'press', 'look'].includes(step))
    return host.refuse('OPERATION_INPUT_INVALID', 422);
  if (!action) {
    const told = step === 'press' || step === 'look' ? await doneBefore() : 0;
    return told
      ? doneBeforePage(told)
      : host.refuse('OPERATION_PERMISSION_DENIED', 403);
  }
  // Before anything is asked or read out: another value under the same key would
  // look as if it had been done.
  if (turn && (step === 'open' || step === 'review')) {
    const done = await didBefore(undefined, turn.key);
    const rest = turn.ticked.filter((one) => !done.has(one));
    if (done.size)
      return doneBeforePage(
        done.size,
        rest.length ? linkOverRows(turn.address, rest) : undefined,
      );
  }
  /** Sent to the list's own address, never to one that a link opened. */
  const form = (marks = '') =>
    `<form method="post" action="${h(host.here)}"${marks}>${turn ? hidden(OPENED_BY, turn.sent) : ''}`;
  const back = `<p><a href="${h(host.here)}">Back to ${h(host.listLabel)}</a></p>`;
  const say = (lines: readonly string[], title: string, status = 422) =>
    host.shell(
      `${heading(action.button)}${panel(title, listed(lines.map(h)), 'alert')}${back}`,
      status,
    );
  const ids = ticksOf(submission, action);
  if (
    link &&
    (action.opens || (!action.asks.length && !gateway.questions(action).length))
  )
    return say([LINK_NO_FORM], 'Nothing was done');
  if (!ids.length) return say(['Tick the rows first.'], 'Nothing was done');
  if (ids.length > action.most)
    return say(
      [
        `You ticked ${rowsWord(ids.length)}. Tick at most ${String(action.most)} at a time.`,
      ],
      'Nothing was done',
    );
  const questions = gateway.questions(action);
  const own = await gateway.own({ view, company, action }, ids);
  const ticked: ShownRow[] = [];
  let unread = 0;
  for (const { entityId, recordId, turn, rowId, stands } of ids) {
    const record = own.has(recordId)
      ? await host.read(entityId, stands ?? recordId)
      : null;
    if (record && !record.archived)
      ticked.push({
        entityId,
        recordId,
        revision: record.revision,
        title:
          (await gateway.called(
            { view, company, action },
            { entityId, recordId, ...(stands && { stands }) },
          )) ?? (await host.titleOf(record)),
        record,
        ...(turn && { turn }),
        ...(rowId && { rowId }),
        ...(stands && { stands }),
      });
    else unread += 1;
  }
  // A list over an engine's source holds rows of several kinds.
  const other = ids.filter(
    ({ entityId }) => operationOf(action, entityId) === undefined,
  ).length;
  const gone = [
    ...(other
      ? [
          `“${action.button}” does nothing on ${rowsWord(other)} that you ticked: they are of another kind. They are left out of everything below.`,
        ]
      : []),
    // Of a link there is one sentence for it; where it opens, beside the link.
    ...(unread > other && !link
      ? [
          turn
            ? leftEmpty(LINK_ROWS)
            : 'Not every row you ticked can be opened now. Those are left out of everything below.',
        ]
      : []),
  ];
  // A form that was sent before says so, also when its rows went away since.
  if (!ticked.length && (step === 'press' || step === 'look')) {
    const told = await doneBefore();
    if (told) return doneBeforePage(told);
  }
  if (!ticked.length)
    return say(
      [
        `None of the rows ${link || turn ? 'of this link' : 'you ticked'} can be opened now.`,
      ],
      'Nothing was done',
    );
  // What an engine asks starts as the engine says; a row it cannot do now is
  // named, and out of everything that follows.
  // At the yes the runner looks at each row itself: first whether this very form
  // did it already.
  const starts =
    step === 'press' || step === 'look'
      ? new Map<string, never>()
      : await gateway.starts(view, company, action, ticked);
  if (action.opens) return openPapers(host, action, ticked, gone, back);
  const rows: ShownRow[] = [];
  const stopped: string[] = [];
  for (const row of ticked) {
    const start = starts.get(row.recordId);
    if (start && 'error' in start)
      stopped.push(
        `${row.title}: ${refusedWords(start.error, { view, action })}`,
      );
    else rows.push(row);
  }
  if (!rows.length) return say([...gone, ...stopped], 'Nothing was done');
  gone.push(...stopped);
  const startAt = (recordId: string) => {
    const start = starts.get(recordId);
    return start && 'starts' in start ? start : undefined;
  };
  const rowOf = (recordId: string) =>
    rows.find((one) => one.recordId === recordId);
  const linked = (entityId: string, recordId: string, words: string) => {
    const href = host.hrefOf(entityId, recordId);
    return href ? `<a href="${h(href)}">${h(words)}</a>` : h(words);
  };
  const rowLink = (recordId: string) => {
    const row = rowOf(recordId);
    return row
      ? linked(row.entityId, row.stands ?? recordId, row.title)
      : h('A row you ticked');
  };
  const box = ({
    entityId,
    recordId,
    revision,
    rowId,
    stands,
  }: ShownRow | TickPressed) => {
    const turn = rowOf(recordId)?.turn;
    const { name, value } = tickBox({
      entityId,
      recordId,
      revision,
      turn,
      rowId,
      stands,
    });
    return hidden(name, value);
  };

  // ---- What is asked
  /** A question of an engine that makes no sense for a row is not asked there. */
  const hides = (one: CompiledTickAsk, recordId: string) =>
    one.own !== undefined &&
    startAt(recordId)?.hides?.includes(one.own.id) === true;
  const makesSense = ({ ask: one }: { readonly ask: CompiledTickAsk }) =>
    rows.some(({ recordId }) => !hides(one, recordId));
  const once = askedIn(action, 'press').filter(makesSense);
  const inRow = askedIn(action, 'row').filter(makesSense);
  /** What one answer for all rows starts with: what they agree on. */
  const startOnce = (one: CompiledTickAsk): string => {
    const starts = new Set(
      rows
        .filter(({ recordId }) => !hides(one, recordId))
        .map((row) => startOf(one, row, startAt(row.recordId))),
    );
    return one.own && starts.size === 1 ? [...starts][0]! : '';
  };
  /** What a link filled in, by the name of the box, and what it could not. */
  const byLink = new Map<string, string>();
  const leftByLink: string[] = [];
  if (link) {
    if (link.tooLong) leftByLink.push(LINK_TOO_LONG);
    // Without a number: one that is hidden is told like one that is not there.
    if (unread) leftByLink.push(leftEmpty(LINK_ROWS));
    const known = new Set<string>();
    const take = (
      key: string,
      name: string,
      one: CompiledTickAsk,
      recordId: string,
      label: string,
    ) => {
      known.add(key);
      const given = link.answers[key];
      if (!given?.trim()) return;
      const value = fromLink(draw, one, startAt(recordId), given);
      if (value === null) leftByLink.push(leftEmpty(label));
      else byLink.set(name, value);
    };
    for (const { ask: one, at } of once)
      take(
        one.fieldId,
        `${ONCE}${String(at)}`,
        one,
        rows.find(({ recordId }) => !hides(one, recordId))!.recordId,
        one.label,
      );
    for (const row of rows)
      for (const { ask: one, at } of inRow)
        if (!hides(one, row.recordId))
          take(
            `${row.recordId}.${one.fieldId}`,
            `${IN_ROW}${String(at)}_${row.recordId}`,
            one,
            row.recordId,
            `${one.label}, ${row.title}`,
          );
    if (
      Object.entries(link.answers).some(
        ([key, value]) => value.trim() && !known.has(key),
      )
    )
      leftByLink.push(LINK_NOT_ASKED);
  }
  /** What stands in the box, and what it started with. */
  const boxed = (name: string, one: CompiledTickAsk, start: string) => {
    const typedBefore = submission[name] ?? byLink.get(name);
    return {
      // Nobody typed over it before: it starts with what stands now.
      value:
        typedBefore === undefined ||
        (one.own && typedBefore === submission[`${WAS}${name}`])
          ? start
          : typedBefore,
      was: one.own ? hidden(`${WAS}${name}`, start) : '',
    };
  };
  const ask = async (
    problems: readonly string[],
    extra: readonly TickQuestion[] = [],
    /** The box each of them is about, where it is about one. */
    wrongAt: ReadonlyMap<string, string> = new Map(),
  ): Promise<TickPage> => {
    /** What stands under a box, and how the box names it. */
    const under = (name: string, value: string) => {
      const says = wrongAt.get(name);
      const linked = byLink.get(name) ?? submission[`${LINKED}${name}`];
      const filled = stillLinked(value, linked);
      return {
        html: `${linked === undefined ? '' : hidden(`${LINKED}${name}`, linked)}${filled ? fromLinkMark(`${name}-link`) : ''}${says ? askError(says, `${name}-error`) : ''}`,
        about: {
          wrong: says !== undefined,
          describedBy: [
            ...(filled ? [`${name}-link`] : []),
            ...(says ? [`${name}-error`] : []),
          ].join(' '),
        },
      };
    };
    const today = [...questions, ...extra].some((one) => one.start === 'today')
      ? await host.today()
      : '';
    const all = [
      ...questions,
      ...extra.filter((one) => !questions.some((q) => q.name === one.name)),
    ];
    return host.shell(
      `${heading(action.button)}${really(action)}${wrong.length || problems.length || gone.length ? panel('Read this first', listed([...wrong, ...[...gone, ...problems].map(h)]), 'alert') : ''}${link ? fromLinkSaid({ filled: [...byLink.keys()], left: leftByLink, rows: rows.length }) : ''}${form(' data-tick-ask')}${hidden(TICK_BUTTON, action.button)}${rows.map(box).join('')}${
        once.length || all.length
          ? panel(
              'For all ticked rows',
              askFields(
                `${once
                  .map(({ ask: one, at }) => {
                    const name = `${ONCE}${String(at)}`;
                    const { value, was } = boxed(name, one, startOnce(one));
                    // One answer for all: from what the first row it concerns may
                    // choose.
                    const first = rows.find(
                      ({ recordId }) => !hides(one, recordId),
                    )!;
                    const { html, about } = under(name, value);
                    return askField({
                      id: name,
                      label: one.label,
                      required: one.own?.required !== false,
                      width: widthOf(one.fieldKind, one.own?.maximumLength),
                      box: control(
                        name,
                        one.label,
                        one.fieldKind,
                        choicesOf(one, startAt(first.recordId)),
                        value,
                        one.own,
                        about,
                      ),
                      under: `${html}${was}`,
                    });
                  })
                  .join('')}${all
                  .map((one) => {
                    const name = `${QUESTION}${one.name}`;
                    const value =
                      submission[name] ?? (one.start === 'today' ? today : '');
                    const { html, about } = under(name, value);
                    return one.kind === 'date'
                      ? askField({
                          id: name,
                          label: one.label,
                          required: true,
                          width: 'short',
                          box: control(
                            name,
                            one.label,
                            'dateFieldType',
                            [],
                            value,
                            {},
                            about,
                          ),
                          under: html,
                        })
                      : `<fieldset class="form-field ask-choices" id="${h(name)}"><legend>${h(one.label)}<span class="form-field__required" aria-hidden="true"></span></legend>${(one.choices ?? []).map((c) => `<label><input type="radio" name="${h(name)}" value="${h(c.value)}"${c.value === value ? ' checked' : ''} required> ${h(c.label)}</label>`).join('')}${html}</fieldset>`;
                  })
                  .join('')}`,
                all.length > 0 ||
                  once.some(({ ask: one }) => one.own?.required !== false),
              ),
            )
          : ''
      }${
        inRow.length
          ? panel(
              'In each row',
              `<table class="review-pairs" role="table" data-asks><thead role="rowgroup"><tr role="row">${['Row', ...inRow.map((one) => one.ask.label)].map((c) => `<th scope="col" role="columnheader">${h(c)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows
                .map(
                  (row) =>
                    `<tr role="row"><td role="cell" data-column-label="Row">${rowLink(row.recordId)}${(startAt(row.recordId)?.facts ?? []).map((fact) => `<br><small>${h(fact)}</small>`).join('')}</td>${inRow
                      .map(({ ask: one, at }) => {
                        const name = `${IN_ROW}${String(at)}_${row.recordId}`;
                        const start = startAt(row.recordId);
                        const { value, was } = boxed(
                          name,
                          one,
                          startOf(one, row, start),
                        );
                        const { html, about } = under(name, value);
                        return `<td role="cell" data-column-label="${h(one.label)}" data-ask-width="${widthOf(one.fieldKind, one.own?.maximumLength)}">${hides(one, row.recordId) ? '' : `${control(name, `${one.label}, ${row.title}`, one.fieldKind, choicesOf(one, start), value, one.own, about)}${html}${was}`}</td>`;
                      })
                      .join('')}</tr>`,
                )
                .join('')}</tbody></table>`,
            )
          : panel(
              rowsWord(rows.length),
              listed(rows.map((row) => rowLink(row.recordId))),
            )
      }<p>Next you read everything that will happen. Nothing is done yet.</p><p class="ask-actions"><button class="primary-action" type="submit" name="${STEP}" value="review">Read what will happen</button></p></form>${back}`,
      problems.length || wrong.length ? 422 : 200,
    );
  };
  if (step === 'open' && (action.asks.length || questions.length))
    return ask([]);

  // ---- The answers, as typed
  const problems: string[] = [];
  const wrongAt = new Map<string, string>();
  const problem = (name: string, says: string) => {
    problems.push(says);
    wrongAt.set(name, says);
  };
  const answersOnce: Record<string, ImmutableJsonValue> = {};
  const echoed: string[] = [];
  /** An answer, `undefined` where the engine's own start still stands, or null
   * for one that is missing or is none. It goes along to the next page. */
  const answered = (name: string, one: CompiledTickAsk) => {
    const raw = submission[name];
    // It was not asked here.
    if (one.own && raw === undefined)
      return one.own.required ? null : undefined;
    const was = submission[`${WAS}${name}`];
    echoed.push(hidden(name, raw ?? ''));
    const linked = submission[`${LINKED}${name}`];
    if (linked !== undefined) echoed.push(hidden(`${LINKED}${name}`, linked));
    if (one.own && was !== undefined) echoed.push(hidden(`${WAS}${name}`, was));
    const same = (value: string | undefined) =>
      (value ?? '').replace(/\r\n?/gu, '\n').trim();
    if (
      one.own &&
      was !== undefined &&
      same(raw) === same(was) &&
      (same(raw) !== '' || !one.own.required)
    )
      return undefined;
    return typed(draw, one, raw);
  };
  for (const { ask: one, at } of once) {
    const value = answered(`${ONCE}${String(at)}`, one);
    if (value === null)
      problem(`${ONCE}${String(at)}`, `Fill in “${one.label}”.`);
    else if (value !== undefined) answersOnce[one.fieldId] = value;
  }
  for (const [name, value] of Object.entries(submission))
    if (
      name.startsWith(QUESTION) &&
      /^[a-z]{1,40}$/u.test(name.slice(QUESTION.length))
    ) {
      answersOnce[name.slice(QUESTION.length)] = value;
      echoed.push(hidden(name, value));
    }
  for (const one of questions)
    if (!String(answersOnce[one.name] ?? '').trim())
      problem(`${QUESTION}${one.name}`, `Fill in “${one.label}”.`);
  const pressed: TickPressed[] = [];
  for (const row of rows) {
    const answers: Record<string, ImmutableJsonValue> = {};
    for (const { ask: one, at } of inRow) {
      if (hides(one, row.recordId)) continue;
      const value = answered(`${IN_ROW}${String(at)}_${row.recordId}`, one);
      if (value === null)
        problem(
          `${IN_ROW}${String(at)}_${row.recordId}`,
          `Fill in “${one.label}” for ${row.title}.`,
        );
      else if (value !== undefined) answers[one.fieldId] = value;
    }
    const { revision } = ids.find((one) => one.recordId === row.recordId)!;
    const digest = submission[`${SEEN}${row.recordId}`];
    pressed.push({
      entityId: row.entityId,
      recordId: row.recordId,
      // What the person read, not what stands there now.
      revision:
        step === 'open' || !Number.isSafeInteger(revision) || revision < 1
          ? row.revision
          : revision,
      ...(row.turn && { turn: row.turn.of }),
      ...(row.rowId && { rowId: row.rowId }),
      ...(row.stands && { stands: row.stands }),
      answers,
      ...(digest !== undefined && /^[0-9a-f]{64}$/u.test(digest) && { digest }),
    });
  }
  if (problems.length) return ask(problems, [], wrongAt);
  const answers: TickAnswers = { once: answersOnce };

  const refusedLine = async (
    refused: TickRefused | { readonly error: unknown; readonly at: null },
  ): Promise<string> => {
    // A fault of the moment is no answer about the row: say so, and why.
    const why = uncertainFailure(refused.error)
      ? 'This could not be finished just now. Try again.'
      : undefined;
    const { at } = refused;
    if (at && 'recordId' in at)
      return `<strong>${rowLink(at.recordId)}:</strong> ${h(why ?? wrongStage(host, action, rowOf(at.recordId)?.record) ?? refusedWords(refused.error, { view, action }))}`;
    const words = h(why ?? refusedWords(refused.error, { view, action }));
    if (!at) return words;
    const { entityId, recordId } = at.of;
    return `<strong>${linked(entityId, recordId, (await host.nameOf(entityId, recordId)) ?? 'A record whose name is not shown to you')}:</strong> ${words}`;
  };
  const leftLine = (recordId: string) =>
    `<strong>${rowLink(recordId)}:</strong> it changed, was done or was taken off since you read it.`;

  // ---- Everything that will happen, and one yes
  const review = async (
    wanted: readonly TickPressed[],
    notes: readonly string[],
    title: string,
    extra: readonly TickRefused[] = [],
  ): Promise<TickPage> => {
    const read: TickReview = await gateway.review({
      view,
      company,
      action,
      rows: wanted,
      answers,
      beforeMove: host.beforeMove,
    });
    if (read.status === 'withheld')
      return host.refuse('OPERATION_PERMISSION_DENIED', 403);
    if (read.status === 'question')
      return ask(
        String(answersOnce[read.question.name] ?? '')
          ? ['Choose another one.']
          : [],
        [read.question],
      );
    // What an engine asked can be put right on its form.
    if (
      read.status === 'refused' &&
      read.error instanceof TickRefusal &&
      action.asks.some(({ own }) => own)
    ) {
      const ticks = new Set(
        wanted.map(({ recordId }) => `${TICK_ROW}${recordId}`),
      );
      return tickPages(
        host,
        Object.fromEntries(
          Object.entries(submission).filter(
            ([name]) =>
              name !== STEP &&
              name !== KEY &&
              (!name.startsWith(TICK_ROW) || ticks.has(name)),
          ),
        ),
        [...notes, await refusedLine(read)],
      );
    }
    if (read.status === 'refused')
      return host.shell(
        `${heading(action.button)}${panel('Nothing was done', `${listed([...notes, await refusedLine(read)])}<p>All ticked rows are done, or none. Go back and tick without it, or put it right first.</p>`, 'alert')}${back}`,
        422,
      );
    if (read.status === 'left') {
      const kept = wanted.filter((row) => !read.left.includes(row.recordId));
      const lines = [...notes, ...read.left.map(leftLine)];
      return kept.length && kept.length < wanted.length
        ? review(kept, lines, title)
        : host.shell(
            `${heading(action.button)}${panel('Nothing was done', listed(lines), 'alert')}${back}`,
            422,
          );
    }
    const { results } = read;
    const out = [
      ...notes,
      ...gone.map(h),
      ...read.left.map(leftLine),
      ...(await Promise.all([...extra, ...read.refused].map(refusedLine))),
    ];
    const outPanel = out.length ? panel(title, listed(out), 'alert') : '';
    if (!results.length)
      return host.shell(
        `${heading(action.button)}${outPanel}<p>No row is left that can be done now.</p>${back}`,
        422,
      );
    const counted = results.flatMap(({ recordIds }) => recordIds);
    const amounts = results.flatMap(moneyOf);
    const figures = figureTotals(host, action, rows, counted);
    const total = totalWords(amounts.length ? amounts : figures.amounts);
    const warned = results.filter(({ first }) => first?.length).length;
    // GOING-OUT-1: a date that is far away, asked once or on a row.
    const dates = action.asks.flatMap((one) =>
      one.fieldKind === 'dateFieldType' || one.fieldKind === 'dateTimeFieldType'
        ? [
            answersOnce[one.fieldId],
            ...pressed
              .filter(({ recordId }) => counted.includes(recordId))
              .map((row) => row.answers[one.fieldId]),
          ].map((value) => ({ label: one.label, value }))
        : [],
    );
    const far = farDatesSaid(view, rows[0]?.entityId ?? '', dates, null)
      .map((one) => `<p role="alert" data-far-date>${h(one)}</p>`)
      .join('');
    return host.shell(
      `${heading(action.button)}${really(action)}${outPanel}${turn ? rowsByLink(counted.length, !gone.includes(leftEmpty(LINK_ROWS)) && turn.ticked.some((one) => !rowOf(one))) : ''}${far}<section class="panel" data-confirmation-step="preview" aria-label="What will happen"><h2>${h(`${rowsWord(counted.length)}${total ? `, ${total}` : ''}`)}</h2>${
        amounts.length
          ? totalsTable(draw, amounts)
          : totalsTable(draw, figures.amounts) +
            (figures.hidden ? `<p>${h(figures.hidden)}</p>` : '')
      }${warned ? `<p role="alert"><strong>${h(`Look at ${rowsWord(warned)} first: what is said below is said on its own page too.`)}</strong></p>` : ''}${await rowTable(results)}</section>${(await Promise.all(results.map(detail))).join('')}${form()}${hidden(TICK_BUTTON, action.button)}${hidden(KEY, turn?.key ?? randomUUID())}${hidden(DIGEST, read.digest)}${wanted
        .filter((row) => counted.includes(row.recordId))
        .map((row) => {
          const seen = results.find((one) =>
            one.recordIds.includes(row.recordId),
          )!.digest;
          return `${box(row)}${action.together === 'each' ? hidden(`${SEEN}${row.recordId}`, seen) : ''}`;
        })
        .join('')}${echoed.join('')}<p>${
        action.together === 'all'
          ? 'All of it is done, or none.'
          : 'Each row is worked out and done by itself: what one uses up, the next no longer has. If one is refused, the others are done and it is named.'
      }</p><p><button class="primary-action" type="submit" name="${STEP}" value="press">${h(`Confirm: ${action.button}, ${total || rowsWord(counted.length)}`)}</button>${action.asks.length || questions.length ? ` <button class="secondary-action" type="submit" name="${STEP}" value="open">Change the answers</button>` : ''}</p></form>${back}`,
      notes.length ? 422 : 200,
    );
  };
  const nameOfResult = async (result: TickResult) =>
    result.of
      ? ((await host.nameOf(result.of.entityId, result.of.recordId)) ??
        'A record whose name is not shown to you')
      : (rowOf(result.recordIds[0]!)?.title ?? 'A row you ticked');
  const rowTable = async (results: readonly TickResult[]) => {
    const grouped = results.some((one) => one.of);
    const figure = action.figureFieldId;
    // Where it changes nothing of the row itself, the heading said it all.
    const tells = action.kind === 'move' || action.asks.some(({ own }) => !own);
    const columns = [
      ...(grouped ? ['For'] : []),
      'Row',
      ...(tells ? ['What happens'] : []),
      ...(figure ? [action.figureLabel ?? action.button] : []),
      ...(results.some((one) => one.money) ? ['Amount'] : []),
    ];
    const lines: string[][] = [];
    for (const result of results)
      for (const recordId of result.recordIds) {
        const row = rowOf(recordId);
        const part = result.parts?.[recordId] ?? result.money?.amount;
        lines.push([
          ...(grouped ? [await nameOfResult(result)] : []),
          row?.title ?? 'A row you ticked',
          ...(tells
            ? [
                row
                  ? whatHappens(
                      draw,
                      action,
                      moveOf(view, action, row.entityId),
                      row,
                      answers,
                      pressed,
                    )
                  : action.button,
              ]
            : []),
          ...(figure
            ? [
                (() => {
                  const found = row && figureOf(draw, figure, row.record);
                  return found ? amountWords(found) : 'Not shown';
                })(),
              ]
            : []),
          ...(results.some((one) => one.money)
            ? [
                result.money && part !== undefined
                  ? amountWords({
                      unit: result.money.currency,
                      value: part,
                      money: true,
                    })
                  : '',
              ]
            : []),
        ]);
      }
    return draw.table(columns, lines);
  };
  const detail = async (result: TickResult) =>
    result.summary ||
    result.rows.length ||
    result.said.length ||
    result.first?.length ||
    result.tables?.length
      ? panel(
          `${await nameOfResult(result)}${result.money ? `: ${totalWords(moneyOf(result))}` : ''}`,
          `${(result.first ?? []).map((one) => `<p role="alert" data-tick-first>${h(one)}</p>`).join('')}${result.summary ? `<p>${h(result.summary)}</p>` : ''}${result.rows.length ? draw.table(result.columns, result.rows) : ''}${(result.tables ?? []).map(partOf).join('')}${result.files?.length ? `<p>Open and read: ${result.files.map((file) => `<a href="${h(host.fileHref(file))}" target="_blank" rel="noopener" data-tick-file>${h(file.label)}</a>`).join(', ')}</p>` : ''}${result.said.length ? listed(result.said.map(h)) : ''}`,
        )
      : '';
  /** Two values a line read as words beside their name, never as a table without
   * a heading; a longer text keeps its lines. */
  const partOf = ({
    title,
    columns,
    rows: lines,
  }: NonNullable<TickResult['tables']>[number]) =>
    columns.length
      ? `${title ? `<h3>${h(title)}</h3>` : ''}${draw.table(columns, lines)}`
      : `<dl class="record-fields">${lines.map(([name, value]) => `<div><dt>${h(name ?? '')}</dt><dd class="work-log-body">${h(value ?? '')}</dd></div>`).join('')}</dl>`;
  if (step === 'open' || step === 'review')
    return review(pressed, [], 'Left out');

  // ---- The yes
  const key = submission[KEY];
  const digest = submission[DIGEST];
  if (
    !key ||
    !new RegExp(`^${UUID}$`, 'u').test(key) ||
    !digest ||
    !/^[0-9a-f]{64}$/u.test(digest) ||
    (action.together === 'each' && pressed.some((row) => !row.digest))
  )
    return host.refuse('OPERATION_INPUT_INVALID', 422);
  const madeLinks = async (made: readonly NonNullable<TickResult['made']>[]) =>
    Promise.all(
      made.map(async ({ entityId, recordId }) =>
        linked(
          entityId,
          recordId,
          (await host.nameOf(entityId, recordId)) ?? 'What was made',
        ),
      ),
    );
  /** The same yes of these rows, under the same key. */
  const sameYes = (rowsOf: readonly TickPressed[], buttons: string) =>
    `${form()}${hidden(TICK_BUTTON, action.button)}${hidden(KEY, key)}${hidden(DIGEST, digest)}${rowsOf.map((row) => `${box(row)}${row.digest ? hidden(`${SEEN}${row.recordId}`, row.digest) : ''}`).join('')}${echoed.join('')}<p>${buttons}</p></form>`;
  /** Nobody knows yet whether it was done: the same yes, under the same key. To
   * look comes first; to press again does it, if it was not done. */
  const notKnown = (rowsOf: readonly TickPressed[], lines: string[] = []) =>
    host.shell(
      `${heading(action.button)}${lines.length ? panel('What was done', listed(lines), 'status') : ''}${panel(
        'Not known yet',
        `<p data-tick-unknown>It is not known yet whether this was done: somebody else is working on the same records, or the answer got lost. However often you press, it is done once at most.</p>${rowsOf.length < pressed.length ? listed(rowsOf.map((row) => rowLink(row.recordId))) : ''}${sameYes(rowsOf, `<button class="primary-action" type="submit" name="${STEP}" value="look">Look again</button> <button class="secondary-action" type="submit" name="${STEP}" value="press">Press again: it is done if it was not</button>`)}`,
        'alert',
      )}${back}`,
      409,
    );
  if (step === 'look') {
    const seen = await gateway
      .did({ view, company, action, rows: pressed }, key)
      .catch((error: unknown) => {
        if (!uncertainFailure(error)) throw error;
        return null;
      });
    const open = seen
      ? pressed.filter(({ recordId }) => !seen.rows.has(recordId))
      : pressed;
    const lines = [
      ...pressed
        .filter((row) => !open.includes(row))
        .map(({ recordId }) => `<strong>${rowLink(recordId)}:</strong> done.`),
      ...(seen?.made.length ? await madeLinks(seen.made) : []),
    ];
    return open.length
      ? notKnown(open, lines)
      : host.shell(
          `${heading(action.button)}${panel('Done', listed(lines), 'status')}${back}`,
        );
  }
  // All or none: a row that is gone is one that cannot be done.
  if (
    action.together === 'all' &&
    unread > other &&
    !(await doneBefore(pressed))
  )
    return review(
      pressed,
      ['Read it again below, then confirm again.'],
      'Nothing was done yet',
    );
  const outcome: TickOutcome = await gateway.press(
    {
      view,
      company,
      action,
      rows: pressed,
      answers,
      beforeMove: host.beforeMove,
    },
    key,
    digest,
  );
  switch (outcome.status) {
    case 'withheld':
      return host.refuse('OPERATION_PERMISSION_DENIED', 403);
    case 'before':
      return host.shell(
        `${heading(action.button)}${panel('Done before', `<p>This form was sent before, and it was done then. Nothing was done again.</p>${outcome.made.length ? listed(await madeLinks(outcome.made)) : ''}${anew()}`, 'status')}${back}`,
      );
    case 'question':
      return ask([], [outcome.question]);
    case 'unknown':
      return notKnown(pressed);
    case 'refused':
      return host.shell(
        `${heading(action.button)}${panel('Nothing was done', `${listed([await refusedLine(outcome)])}<p>All ticked rows are done, or none.</p>`, 'alert')}${back}`,
        422,
      );
    case 'left': {
      const kept = pressed.filter(
        (row) => !outcome.left.includes(row.recordId),
      );
      const lines = outcome.left.map(leftLine);
      return kept.length
        ? review(
            kept,
            [...lines, 'Read it again below, then confirm again.'],
            'Nothing was done yet',
          )
        : host.shell(
            `${heading(action.button)}${panel('Nothing was done', listed(lines), 'alert')}${back}`,
            422,
          );
    }
    case 'changed':
      return review(
        pressed,
        [
          'What would happen changed since you read it. Read it again below, then confirm.',
        ],
        'Nothing was done yet',
      );
    case 'done': {
      const { results } = outcome;
      const total = totalWords(results.flatMap(moneyOf));
      const lines: string[] = [];
      for (const result of results) {
        const { made: is } = result;
        const now = is && (await host.nameOf(is.entityId, is.recordId));
        const made =
          is && !(now && now === rowOf(is.recordId)?.title)
            ? await madeLinks([is])
            : [];
        lines.push(
          `<strong>${result.of ? h(await nameOfResult(result)) : rowLink(result.recordIds[0]!)}</strong>${result.money ? ` ${h(totalWords(moneyOf(result)))}` : ''}${made.length ? ` ${made.join(' ')}` : ''}${result.of ? ` for ${result.recordIds.map(rowLink).join(', ')}` : ''}${result.said.length ? ` ${h(result.said.join(' '))}` : ''}`,
        );
      }
      const not = [
        ...gone.map(h),
        ...outcome.before.map(
          (id) =>
            `<strong>${rowLink(id)}:</strong> this form did it before. It was not done again.`,
        ),
        ...outcome.left.map(leftLine),
        ...(await Promise.all(outcome.refused.map(refusedLine))),
      ];
      const count = results.flatMap(({ recordIds }) => recordIds).length;
      const done = panel(
        `Done: ${count ? rowsWord(count) : 'none'}${total ? `, ${total}` : ''}`,
        lines.length ? listed(lines) : '<p>No row was done.</p>',
        'status',
      );
      const notDone = not.length ? panel('Not done', listed(not), 'alert') : '';
      // BILL-CONTROL-1: what this one press made, as the file the company set up.
      const files =
        host.fileOf?.(results.flatMap(({ made }) => (made ? [made] : []))) ??
        [];
      const file = files.length
        ? panel(
            'As a file',
            `<p>What this press made, all of it and nothing else.</p>${listed(files.map(({ href, label }) => `<a href="${h(href)}" data-made-file>${h(label)}</a>`))}`,
          )
        : '';
      const again = pressed.filter((row) =>
        outcome.changed.includes(row.recordId),
      );
      const open = pressed.filter((row) =>
        outcome.unknown.includes(row.recordId),
      );
      const waiting = pressed.filter((row) =>
        outcome.waiting.includes(row.recordId),
      );
      const changedLines = again.map(
        ({ recordId }) =>
          `<strong>${rowLink(recordId)}:</strong> what would happen changed since you read it. It was not done.`,
      );
      // What waits is among them: to press again does it as well.
      if (open.length)
        return notKnown(
          [...open, ...waiting],
          [...lines, ...not, ...changedLines],
        );
      if (waiting.length)
        return host.shell(
          `${heading(action.button)}${done}${not.length || again.length ? panel('Not done', listed([...not, ...changedLines]), 'alert') : ''}${panel(
            `Not done yet: ${rowsWord(waiting.length)}`,
            `<p>It takes longer than one press may last. Your yes stands for these as well; what is done stays done.</p>${listed(waiting.map((row) => rowLink(row.recordId)))}${sameYes(waiting, `<button class="primary-action" type="submit" name="${STEP}" value="press">${h(`Go on with ${rowsWord(waiting.length)}`)}</button>`)}`,
            'alert',
          )}${back}`,
        );
      if (!again.length)
        return host.shell(
          `${heading(action.button)}${done}${notDone}${file}${back}`,
        );
      // What stands on the page of the rows that are read again.
      return review(
        again,
        [
          `Done: ${count ? rowsWord(count) : 'none'}${total ? `, ${total}` : ''}.`,
          ...lines,
          ...not,
          'What would happen to the rows below changed since you read it. Read it again, then confirm.',
        ],
        'What was done, and what waits',
      );
    }
  }
}

/** SCAN-1: an act that only opens a paper: how many are on it, which rows are
 * not and why, and the paper. Nothing is written, so nothing is confirmed. */
async function openPapers(
  { view, company, gateway, shell, refuse, hrefOf }: TickPageHost,
  action: CompiledTickAction,
  ticked: readonly ShownRow[],
  gone: readonly string[],
  back: string,
): Promise<TickPage> {
  const opened = await gateway.open({
    view,
    company,
    action,
    rows: ticked.map(({ entityId, recordId, revision }) => ({
      entityId,
      recordId,
      revision,
      answers: {},
    })),
  });
  if (!opened) return refuse('OPERATION_PERMISSION_DENIED', 403);
  const named = (recordId: string) => {
    const row = ticked.find((one) => one.recordId === recordId)!;
    const href = hrefOf(row.entityId, recordId);
    return href ? `<a href="${h(href)}">${h(row.title)}</a>` : h(row.title);
  };
  const left = [
    ...gone.map(h),
    ...opened.left.map(
      ({ recordId, why }) =>
        `<strong>${named(recordId)}:</strong> ${h(why.sentence)}`,
    ),
  ];
  const { papers } = opened;
  return shell(
    `${heading(action.button)}${really(action)}${left.length ? panel(papers.length ? 'Left out' : 'Nothing to open', listed(left), 'alert') : ''}${
      papers.length
        ? panel(
            'Ready to print',
            papers
              .map(
                ({ label, count, href }) =>
                  `<p><a class="primary-action" data-tick-paper href="${h(href)}" target="_blank" rel="noopener">${h(`Open ${label}: ${rowsWord(count)}`)}</a></p>`,
              )
              .join(''),
            'status',
          )
        : ''
    }${back}`,
    papers.length ? 200 : 422,
  );
}

const moneyOf = (result: TickResult): readonly Amount[] =>
  result.money
    ? [
        {
          unit: result.money.currency,
          value: result.money.amount,
          money: true,
        },
      ]
    : [];
const totalsTable = (draw: TickDraw, amounts: readonly Amount[]): string => {
  const totals = tickTotals(amounts);
  return totals.length > 1
    ? draw.table(
        ['Total', 'Rows added up'],
        totals.map((one) => [
          amountWords(one),
          String(
            amounts.filter(
              ({ unit, money }) => unit === one.unit && money === one.money,
            ).length,
          ),
        ]),
      )
    : '';
};
function figureTotals(
  { draw }: Pick<TickPageHost, 'draw'>,
  { figureFieldId }: CompiledTickAction,
  rows: readonly ShownRow[],
  counted: readonly string[],
): { readonly amounts: readonly Amount[]; readonly hidden: string | null } {
  if (!figureFieldId) return { amounts: [], hidden: null };
  const own = rows.filter((row) => counted.includes(row.recordId));
  const amounts = own.flatMap(
    (row) => figureOf(draw, figureFieldId, row.record) ?? [],
  );
  // Never a part of a sum as if it were all of it.
  return amounts.length === own.length
    ? { amounts, hidden: null }
    : {
        amounts: [],
        hidden:
          'Not every row has this figure, or you may not see it, so nothing is added up.',
      };
}
/** One row, before and after, in the words of its own fields. */
function whatHappens(
  draw: TickDraw,
  action: CompiledTickAction,
  move: ReturnType<typeof moveOf>,
  row: ShownRow,
  answers: TickAnswers,
  pressed: readonly TickPressed[],
): string {
  const { record } = row;
  const own = pressed.find((one) => one.recordId === row.recordId)?.answers;
  const show = (fieldId: string, value: ImmutableJsonValue | undefined) =>
    value === undefined || value === null || value === ''
      ? 'nothing'
      : draw.value(record, fieldId, value);
  /** What stands now: one that is kept from the person is not "nothing". */
  const now = (fieldId: string) =>
    record.withheldFieldIds?.includes(fieldId)
      ? NAME_NOT_SHOWN
      : show(fieldId, record.values[fieldId]);
  const set = action.asks.flatMap((ask) => {
    if (ask.own) return [];
    const value = (ask.per === 'row' ? own : answers.once)?.[ask.fieldId];
    return `${ask.label}: ${now(ask.fieldId)} becomes ${show(ask.fieldId, value)}`;
  });
  const stage = move
    ? [
        `${now(move.stateFieldId)} becomes ${show(move.stateFieldId, move.toStateId)}`,
      ]
    : [];
  return [...stage, ...set].join('; ') || action.button;
}
