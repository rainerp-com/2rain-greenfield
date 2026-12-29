/**
 * COMPANY-CODE (CODE-READ-1, ADR-0096): what a company's own program may READ,
 * in what shape it gets it, what it may ANSWER, and how much of either. One
 * contract for a query (CODE-READ-1), a drawing (CODE-SCREEN-1) and a workflow
 * (CODE-FLOW-1).
 *
 * There is NO host call. The design names every read. In this order, always:
 *
 *   take a place -> open a snapshot -> read as the reader -> close it ->
 *   run `compute(input)` with no connection held -> check -> hand on
 *
 * WHO THE READER IS (never out of a request, a design or a row):
 *
 * | Who asks for the rows                         | Read as                   |
 * |-----------------------------------------------|---------------------------|
 * | list, saved list, card, record part, report,  | the person of THIS        |
 * | CSV                                           | request, live, each time; |
 * |                                               | a saved one keeps the     |
 * |                                               | question, never rows      |
 * | rehearsal of an action                        | the person who presses    |
 * | the assistant                                 | the person who asks       |
 * | a run of a workflow whose definition names    | the run's robot AND       |
 * | the query (`grants.reads`)                    | whoever approved it, each |
 * |                                               | time, live: every list    |
 * |                                               | beneath it WHOLE for both |
 * | a paper, an e-mail, a customer's link, a      | REFUSED, by the reading   |
 * | schedule, any other automation, a rule        | function itself           |
 *
 * WHAT A CALLER MAY RELY ON:
 *
 * 1. Everything a read NAMES counts as shown: columns, narrowing, links, order.
 *    Any of it kept from the reader, for all rows or for one, stops the program
 *    before it runs, with one sentence that names nothing.
 * 2. A reader kept to their own records of a type is given no answer worked out
 *    from a part, unless the read says `onlyOwn`; then `about.onlyOwn` is set
 *    and every use of the rows says so. A company they have no right in is
 *    simply not there, and nothing says so.
 * 3. More than a limit is a refusal in words, never a part: `complete` is true.
 *    A limit is an ANSWER, not a fault: nobody tries it again for ever.
 * 4. A record is a handle, its type and ID, and only one that was handed in.
 *    What it is called is written by the platform, never by the program.
 * 5. A row has an identity of the platform's: its record, or the record and the
 *    declared `sameBy`. Twice the same is refused.
 * 6. No value of an answer decides about money, stock or a right. An act gets
 *    the record and reads the rest again under its own locks; a value may at
 *    most START an answer a person sees, marked as worked out by this program.
 * 7. Whoever KEEPS an answer (a workflow's journal) keeps `about` with it,
 *    shows it only to a person who may read all of `about.restsOn`, replays it
 *    and never reads anew, and deletes its rows after `keptDays`. The journal of
 *    a run is the exception: it keeps the answer as long, and under the same
 *    right, as the run's other reads, for a run is replayed from it.
 * 8. Code that only shows something GIVES WAY (`givesWay`): it never stops an
 *    upgrade, a publish or a page. Whether it fits is asked when it is drafted
 *    and when it is approved; later it goes idle and Customize says so.
 * 9. Rows, counts and sums of a program keep their mark (`WorkedOutMark`)
 *    wherever they stand.
 */
import { z } from 'zod';

import type { EngineRests } from './engine-sources.js';

/** The canonical ID shape, kept local as in `logic-block.ts`. */
const canonicalId = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const key = z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/u);
const decimals = z.int().min(0).max(18);

/**
 * Each is refused in words when it is passed. Measured on the lane's machine
 * (4 cores, 27 December 2026): 4,000 rows of seven columns are 0.8 MB and are
 * grouped by a key in 0.4 s, the start of the isolate included; every one of
 * 2,000 rows set against 2,000 others takes 0.9 s; an endless program is
 * stopped after 0.4 s.
 */
export const COMPANY_CODE_LIMITS = Object.freeze({
  reads: 6,
  columns: 16,
  /** Rows of one read, and of all reads of one run together. */
  rowsOfARead: 2_000,
  rowsRead: 5_000,
  /** What is handed in, as JSON, and the text of one value. */
  inputBytes: 1024 * 1024,
  /** Rows given back, and their size as JSON. */
  rowsGiven: 500,
  outputBytes: 256 * 1024,
  /** The guest's heap, its instructions in ticks of the engine, its time. */
  heapBytes: 12 * 1024 * 1024,
  ticks: 1_024,
  runMs: 4_000,
  /** Companies of one question; the program runs once for each, all or none. */
  companies: 10,
  /** For all that one page asks: places, reads and runs together. */
  pageMs: 15_000,
  /** How long whoever keeps an answer keeps its rows. */
  keptDays: 90,
});
/**
 * Places to run. One for a customer and one for a person, given out by turns
 * between customers, and taken BEFORE a connection. `serverMegabytes` is one
 * ceiling over calculations, rules and queries together; `megabytes` is what
 * one isolate may take (its fixed memory and its thread's heap).
 */
export const COMPANY_CODE_PLACES = Object.freeze({
  perTenant: 1,
  perPerson: 1,
  waiting: 4,
  waitMs: 5_000,
  megabytes: 48,
  serverMegabytes: 576,
});

/**
 * Promise 8, in ONE place for queries, drawings and workflows: the parts of a
 * saved program that say what it reads and where it is shown. An upgrade counts
 * no ID under them as a conflict (`upgrade-replay.ts`), and a program that has
 * one is left out when a release is admitted (`releaseLogicBlockIssues`). This
 * holds for saved logic blocks: a lane that adds a part to them names it here and
 * nowhere else. A workflow is saved elsewhere and rests by a rule of its own:
 * `WORKFLOW_GIVES_WAY_PARTS`, below.
 *
 * A program that DECIDES never gives way, whatever else it has: a price, a check
 * or a step hangs on it.
 */
export const GIVES_WAY_PARTS: readonly string[] = ['looksUp', 'draws'];
export const givesWay = (program: object): boolean => {
  const { uses, ...parts } = program as Readonly<Record<string, unknown>>;
  return (
    !(Array.isArray(uses) && uses.length > 0) &&
    GIVES_WAY_PARTS.some((part) => parts[part] !== undefined)
  );
};

/**
 * Promise 8 for a workflow (CODE-FLOW-1): what starts it and what it may read,
 * do and propose. An upgrade counts no ID under them as a conflict, and a
 * release in which one of them is gone, or its examples no longer pass, goes
 * live without the workflow: it RESTS (`workflow-rests.ts`). That is so though a
 * workflow acts, for nothing hangs on it: no price, check or step waits for it,
 * and what it does itself or proposes is simply not begun.
 */
export const WORKFLOW_GIVES_WAY_PARTS: readonly string[] = [
  'trigger',
  'grants',
];

/** What a program may answer. Each kind has a check and limits of its own;
 * only `rows` is built, and the others are refused until their lane opens
 * them. */
export const COMPANY_ANSWER_KINDS = ['rows', 'picture', 'proposals'] as const;
export type CompanyAnswerKind = (typeof COMPANY_ANSWER_KINDS)[number];

/** Where the rows of a read come from. */
const from = z.discriminatedUnion('kind', [
  /** The records of a type through its own list; its lines are a list too. */
  z.strictObject({ kind: z.literal('records'), queryId: canonicalId }),
  /** Rows an engine lists (`engine-sources.ts`). */
  z.strictObject({ kind: z.literal('source'), sourceId: canonicalId }),
  /** The groups and figures of a report the company made, whole or not. */
  z.strictObject({ kind: z.literal('report'), queryId: canonicalId }),
  /** Rows that a view, a report or a source has read already, with their marks
   * (`HandedRows`): what a drawing draws. */
  z.strictObject({ kind: z.literal('handed') }),
]);
/** The kinds that are built; another is refused in words. Counting queries
 * (`aggregate`) are none of them: they join no snapshot. */
export const OPEN_READS: ReadonlySet<string> = new Set(['records', 'source']);
export type LooksUpFrom = z.infer<typeof from>;

/**
 * One column the program is handed. An empty value is `null` and only in a
 * column that says it may be empty. "Not shown" is no value at all: it stops
 * the program (promise 1).
 */
const column = z.union([
  z.strictObject({
    /** The column's key in the list the program is handed. */
    key,
    /** A field of the record, a link of it, a figure an engine declares of it, or
     * a column of the source. */
    of: canonicalId,
    /** A whole number of this many places: 12.50 with 2 is 1250. */
    decimals: decimals.optional(),
    /**
     * Something said about `of` in place of its value: the label of a choice,
     * what a linked record is called, the currency or unit an amount stands
     * in, or a moment with the company's own offset.
     */
    as: z.enum(['label', 'title', 'currency', 'unit', 'moment']).optional(),
  }),
  /** The record itself: its handle, or what it is called. */
  z.strictObject({
    key,
    itself: z.literal(true),
    as: z.literal('title').optional(),
  }),
]);
export type LooksUpColumn = z.infer<typeof column>;

/** Narrowed by the database, before the limit counts: a choice, a stage or a
 * link that is exactly this. A record is always asked, never written into the
 * design: an ID would travel with a copy. The days and amounts of a saved view join it here
 * when that language of conditions is accepted (SMART-LIST-1). */
const only = z.union([
  z.strictObject({ of: canonicalId, value: z.string().min(1).max(240) }),
  /** What the reader filled in; left empty, it narrows nothing. */
  z.strictObject({ of: canonicalId, ask: key }),
]);

const read = z.strictObject({
  /** The list input it fills. */
  port: key,
  from,
  columns: z.array(column).min(1).max(16),
  only: z.array(only).min(1).max(4).optional(),
  /** For a reader kept to their own records of the type: answer from those
   * alone, and say so. Without it they get no answer at all. */
  onlyOwn: z.literal(true).optional(),
  /** The most rows; more is a refusal. */
  most: z.int().min(1).max(COMPANY_CODE_LIMITS.rowsOfARead),
});
export type LooksUpRead = z.infer<typeof read>;

/** A question the reader fills in. Every single input is one. */
const ask = z.strictObject({
  port: key,
  start: z.discriminatedUnion('kind', [
    /** The company's own day, handed in by the platform. */
    z.strictObject({
      kind: z.literal('today'),
      addDays: z.int().min(-3660).max(3660).optional(),
    }),
    z.strictObject({
      kind: z.literal('value'),
      value: z.union([z.string().max(1000), z.int(), z.boolean()]),
    }),
    /** Only for an input that may be empty. */
    z.strictObject({ kind: z.literal('empty') }),
  ]),
  /** The platform hands it in and nobody is asked: "today" as it is. */
  fixed: z.literal(true).optional(),
  /** A text input that is one record of this type. */
  recordOf: canonicalId.optional(),
  /** A text input that is one of these. */
  choices: z
    .array(
      z.strictObject({
        value: z.string().min(1).max(240),
        label: z.string().min(1).max(80),
      }),
    )
    .min(1)
    .max(50)
    .optional(),
});
export type LooksUpAsk = z.infer<typeof ask>;

/** What a column of the answer is, for every block that shows it. */
const given = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text') }),
  z.strictObject({ kind: z.literal('date') }),
  z.strictObject({ kind: z.literal('moment') }),
  z.strictObject({ kind: z.literal('yesNo') }),
  /** An option of this field, by its ID; a reader shows its label. */
  z.strictObject({ kind: z.literal('choice'), fieldId: canonicalId }),
  z.strictObject({
    kind: z.literal('count'),
    unit: z.string().trim().min(1).max(40),
  }),
  z.strictObject({
    kind: z.literal('quantity'),
    /** One unit, or the text column of the answer that says it. */
    unit: z.union([
      z.string().trim().min(1).max(40),
      z.strictObject({ column: key }),
    ]),
    decimals,
  }),
  z.strictObject({
    kind: z.literal('money'),
    /** One currency, or the text column of the answer that says it. */
    currency: z.union([
      z.string().regex(/^[A-Z]{3}$/u),
      z.strictObject({ column: key }),
    ]),
    decimals,
  }),
  /** A handle: only of this type, and only one that was handed in. What it is
   * called stands beside it, written by the platform. */
  z.strictObject({ kind: z.literal('record'), typeId: canonicalId }),
]);
export type GivenValue = z.infer<typeof given>;

export const LooksUpSchema = z.strictObject({
  reads: z.array(read).min(1).max(COMPANY_CODE_LIMITS.reads),
  asks: z.array(ask).max(24).optional(),
  gives: z.strictObject({
    kind: z.literal('rows'),
    /** The one output, a list. */
    port: key,
    /** What one row is, in words: "One loader that stood idle". */
    row: z.string().trim().min(1).max(120),
    columns: z
      .array(z.strictObject({ key, value: given }))
      .min(1)
      .max(16),
    /** The column of kind `record` a row stands for. */
    standsFor: key.optional(),
    /** What tells two rows apart, beside that record or without one. */
    sameBy: z.array(key).min(1).max(4).optional(),
  }),
});
export type LooksUp = z.infer<typeof LooksUpSchema>;

/** The parts of a block this contract speaks of, without a cycle through
 * `logic-block.ts`. */
/** What a name in a sentence of the platform may not hold. */
export const CLOSES_A_QUOTATION = /["“”„‟«»\p{Cc}\u2028\u2029]/u;
interface Port {
  readonly key: string;
  readonly type: string;
  readonly optional?: true | undefined;
  readonly columns?: readonly Port[];
}
export interface LooksUpBlock {
  readonly label: string;
  readonly logicBlockId: string;
  readonly inputs: readonly Port[];
  readonly outputs: readonly Port[];
  readonly uses?: readonly unknown[] | undefined;
  readonly looksUp?: LooksUp | undefined;
}

const twice = (keys: readonly string[]) =>
  keys.find((one, at) => keys.indexOf(one) !== at);
const READ_WORDS: Readonly<Record<LooksUpFrom['kind'], string>> = {
  records: 'a list of records',
  source: 'an engine’s list',
  report: 'a report',
  handed: 'rows a view has read',
};
const PORT_OF: Readonly<Record<GivenValue['kind'], string>> = {
  text: 'text',
  moment: 'text',
  choice: 'text',
  date: 'date',
  yesNo: 'boolean',
  count: 'integer',
  quantity: 'integer',
  money: 'integer',
  record: 'text',
};
/** The shape of a record's ID, with or without its hyphens. */
export const RECORD_ID =
  /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/iu;
/** The IDs of companies' queries as sources; a query rests on no query. */
export const COMPANY_QUERY_SOURCE = 'company.query:source.';
const sameKeys = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((one) => right.includes(one));

/**
 * Null when the block's inputs and its answer are exactly what `looksUp` says;
 * the reason otherwise, in words. What the design holds (whether the list,
 * field or link is there) is asked where the design is at hand.
 */
export function looksUpProblem(block: LooksUpBlock): string | null {
  const { looksUp } = block;
  if (!looksUp) {
    const empty = [...block.inputs, ...block.outputs]
      .flatMap((port) => port.columns ?? [])
      .find(({ optional }) => optional);
    return empty
      ? `${empty.key} may be empty; only a list that is looked up has such a column`
      : null;
  }
  // What was read before a lock may be old under it: a price, a check or a step
  // never rests on it.
  if (block.uses?.length)
    return 'a program that looks up sets no field, checks no save and proposes no step';
  // The platform names it between quotation marks: it can never close them and
  // go on as if the platform spoke.
  if (CLOSES_A_QUOTATION.test(block.label))
    return 'the name of a query has no quotation mark and no line break';
  if (/-(?:-|$)/u.test(block.logicBlockId))
    return 'the ID has single hyphens between its words';
  if (RECORD_ID.test(JSON.stringify(block)))
    return 'the ID of a record stands in it; a record is always asked for, and the examples are invented';
  const { reads, asks = [], gives } = looksUp;
  const lists = block.inputs.filter(({ type }) => type === 'rows');
  const single = block.inputs.filter(({ type }) => type !== 'rows');
  const filled = reads.map(({ port }) => port);
  const again = twice(filled) ?? twice(asks.map(({ port }) => port));
  if (again) return `${again} is filled twice`;
  if (
    !sameKeys(
      filled,
      lists.map(({ key: one }) => one),
    )
  )
    return 'every list input is filled by one read, and every read fills one';
  if (
    !sameKeys(
      asks.map(({ port }) => port),
      single.map(({ key: one }) => one),
    )
  )
    return 'every other input is a question with a starting value';
  if (
    reads.reduce((all, { most }) => all + most, 0) >
    COMPANY_CODE_LIMITS.rowsRead
  )
    return `the reads together are at most ${String(COMPANY_CODE_LIMITS.rowsRead)} rows`;
  for (const { port, from: source, columns, only: narrowed = [] } of reads) {
    if (
      source.kind === 'source' &&
      source.sourceId.startsWith(COMPANY_QUERY_SOURCE)
    )
      return `${port} is another query of the company; a query rests on no query`;
    if (!OPEN_READS.has(source.kind))
      return `${port} is read from ${READ_WORDS[source.kind]}, which is not open yet`;
    const declared = lists.find((list) => list.key === port)!.columns ?? [];
    const keys = columns.map((one) => one.key);
    if (
      twice(keys) ||
      !sameKeys(
        keys,
        declared.map((one) => one.key),
      )
    )
      return `${port} reads exactly its declared columns, each once`;
    for (const one of columns) {
      const { type, optional } = declared.find((d) => d.key === one.key)!;
      if ('itself' in one && (type !== 'text' || (optional && !one.as)))
        return `${one.key} is the record itself, so it is a text that is always there`;
      if (
        'of' in one &&
        one.as &&
        (type !== 'text' || one.decimals !== undefined)
      )
        return `${one.key} is said in words, so it is a text without places`;
      if ('of' in one && one.decimals !== undefined && type !== 'integer')
        return `${one.key} is not a whole number, so it has no places`;
    }
    for (const one of narrowed)
      if (
        'ask' in one &&
        single.find((input) => input.key === one.ask)?.type !== 'text'
      )
        return `${one.ask} is no text question that ${port} could be narrowed by`;
  }
  for (const { port, start, fixed, recordOf, choices } of asks) {
    const { type, optional } = single.find((input) => input.key === port)!;
    const wants =
      start.kind === 'today'
        ? 'date'
        : start.kind === 'empty'
          ? null
          : typeof start.value === 'number'
            ? 'integer'
            : typeof start.value === 'boolean'
              ? 'boolean'
              : 'text';
    if (wants === null && !optional)
      return `${port} must be filled in, so it needs a starting value`;
    if (
      wants !== null &&
      wants !== type &&
      !(wants === 'text' && type === 'date')
    )
      return `${port} starts with a value of another kind`;
    if ((recordOf ?? choices) && type !== 'text')
      return `${port} is a record or a choice, so it is a text input`;
    if (recordOf && choices) return `${port} is a record or a choice, not both`;
    if (recordOf && start.kind === 'value')
      return `${port} is a record; it starts empty`;
    if (
      choices &&
      (twice(choices.map(({ value }) => value)) ||
        (start.kind === 'value' &&
          !choices.some(({ value }) => value === start.value)))
    )
      return `${port} starts with one of its choices, each named once`;
    if (fixed && start.kind === 'empty')
      return `${port} is asked of nobody, so it cannot start empty`;
  }
  const [output] = block.outputs;
  if (
    block.outputs.length !== 1 ||
    output?.type !== 'rows' ||
    output.key !== gives.port
  )
    return 'it gives back one list';
  const columns = output.columns ?? [];
  const named = gives.columns.map((one) => one.key);
  if (
    twice(named) ||
    !sameKeys(
      named,
      columns.map((one) => one.key),
    )
  )
    return 'every column of the answer says once what it is';
  const isText = (one: string) =>
    gives.columns.find((g) => g.key === one)?.value.kind === 'text';
  for (const { key: one, value } of gives.columns) {
    if (columns.find((c) => c.key === one)!.type !== PORT_OF[value.kind])
      return `${one} is not of the kind it says`;
    if (
      value.kind === 'money' &&
      typeof value.currency === 'object' &&
      !isText(value.currency.column)
    )
      return `${one} is in the currency of a text column that is not there`;
    if (
      value.kind === 'quantity' &&
      typeof value.unit === 'object' &&
      !isText(value.unit.column)
    )
      return `${one} is in the unit of a text column that is not there`;
  }
  if (gives.standsFor !== undefined) {
    const stands = gives.columns.find((g) => g.key === gives.standsFor);
    if (
      stands?.value.kind !== 'record' ||
      columns.find((c) => c.key === gives.standsFor)?.optional
    )
      return 'a row stands for a record that is always there';
  }
  const { sameBy = [] } = gives;
  if (gives.standsFor === undefined && !sameBy.length)
    return 'a row stands for a record, or says which columns tell it apart';
  if (
    twice(sameBy) ||
    sameBy.some((one) => {
      const found = columns.find((c) => c.key === one);
      return !found || found.optional || one === gives.standsFor;
    })
  )
    return 'rows are told apart by columns that are always there, each once';
  return null;
}

/** Whether a block is a company's own query, not a calculation or a rule. */
export const looksUp = (block: { readonly looksUp?: unknown }): boolean =>
  block.looksUp !== undefined;

/** What an answer rested on; the platform works it out, never the author. */
export interface CompanyCodeRests extends EngineRests {
  readonly companyIds: readonly string[];
}
/** What stands beside every answer, whoever uses it. */
export interface CompanyAnswerAbout {
  readonly programId: string;
  readonly label: string;
  /** SHA-256 of the program that ran, and of nothing else. */
  readonly digest: string;
  /** The instant of the reading: "as at 10:42". */
  readonly asAt: string;
  readonly company: { readonly companyId: string; readonly day: string };
  readonly reader: 'person' | 'run';
  readonly restsOn: CompanyCodeRests;
  /** Worked out from the reader's own records alone. */
  readonly onlyOwn: boolean;
}
/** What stays beside rows and figures of a program wherever they stand: a page,
 * a card, a file. Without it a part would read as the whole. */
export interface WorkedOutMark {
  /** What the program is called. */
  readonly by: string;
  readonly asAt: string;
  readonly onlyOwn?: true;
}
export const workedOutMark = ({
  label,
  asAt,
  onlyOwn,
}: CompanyAnswerAbout): WorkedOutMark => ({
  by: label,
  asAt,
  ...(onlyOwn && { onlyOwn }),
});
export const workedOutWords = ({ by, asAt, onlyOwn }: WorkedOutMark): string =>
  `${onlyOwn ? 'Only from the records that are your own. ' : ''}Worked out by “${by}”, a program of your company, as at ${asAt.slice(0, 10)} ${asAt.slice(11, 16)} UTC.`;
/** Rows as they are handed on, by this program or by a view to a drawing. */
export interface HandedRows {
  readonly complete: true;
  readonly columns: readonly {
    readonly key: string;
    readonly label: string;
    readonly value: GivenValue;
  }[];
  readonly rows: readonly {
    /** The platform's: the record, or the record and what tells it apart. */
    readonly rowId: string;
    /** Exact decimals and days as text, yes and no as such; null is empty. */
    readonly values: Readonly<Record<string, string | boolean | null>>;
    /** What each record of the row is called, by the platform. */
    readonly titles: Readonly<Record<string, string | null>>;
  }[];
}
/** Why there is no answer. The list is closed, and so are its words. */
export const COMPANY_CODE_WORDS = Object.freeze({
  notShown: 'This rests on something that is not shown to you.',
  notAPerson: 'This is worked out only for a person who asks for it.',
  notHere: 'Programs of a company do not run on this server yet.',
  idle: 'This rests on a part of the design that is no longer there.',
  question: 'Answer its questions first.',
  tooManyRows: `This looks at more rows than one answer may (${String(COMPANY_CODE_LIMITS.rowsOfARead)} of one list, ${String(COMPANY_CODE_LIMITS.rowsRead)} together). Narrow it.`,
  tooMuch: 'This reads or gives more than one answer may hold. Narrow it.',
  tooManyCompanies: `This is asked for more than ${String(COMPANY_CODE_LIMITS.companies)} companies. Choose fewer.`,
  tooLong: 'This took longer than allowed and was stopped. Narrow it.',
  busy: 'Another one is being worked out right now. Try again.',
  noRoom: 'Programs of a company cannot run right now. Try again in a moment.',
  changed: 'What you may see changed meanwhile. Open it again.',
  emptyValue: 'A value this needs is empty in a record.',
  misfit: 'A value in a record does not fit what the program expects.',
  twice: 'The program gave the same row twice.',
  wrongAnswer: 'The program gave something other than the rows it declares.',
  failed: 'The program stopped with an error.',
});
export type CompanyCodeRefusal = keyof typeof COMPANY_CODE_WORDS;
export type CompanyAnswer =
  | (HandedRows & {
      readonly outcome: 'done';
      readonly kind: 'rows';
      readonly about: CompanyAnswerAbout;
    })
  | {
      readonly outcome: 'refused';
      readonly reason: CompanyCodeRefusal;
      readonly words: string;
    };
export const companyCodeRefused = (
  reason: CompanyCodeRefusal,
): Extract<CompanyAnswer, { outcome: 'refused' }> =>
  Object.freeze({
    outcome: 'refused',
    reason,
    words: COMPANY_CODE_WORDS[reason],
  });
