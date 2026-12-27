/**
 * COMPANY-CODE (CODE-READ-1, ADR-0096): what a company's own program may READ,
 * in what shape it gets it, and how much. One contract for a query
 * (CODE-READ-1), a workflow (CODE-FLOW-1) and a drawing (CODE-SCREEN-1).
 *
 * There is NO host call. The design names every read; the platform reads them
 * all beforehand, as the person looking and for one company, in one snapshot,
 * and closes it; only then does the program run, on plain values:
 *
 *   design (`LooksUp`) -> the platform reads -> `compute(input)` -> checked rows
 *
 * So the program cannot choose what is read, an approver reads the whole list,
 * and the same input gives the same output. What a caller may rely on:
 *
 * 1. Each read is an ordinary read of that person: rows they may not see are
 *    not there, and nothing says so.
 * 2. A FIELD kept from the person, or a list they may not read, stops the whole
 *    program before it runs. Nothing of it is told but that something it rests
 *    on is not shown to them.
 * 3. More than a limit is a refusal in words, never a part.
 * 4. A record the program names must be one it was handed, of the declared
 *    type; otherwise its whole answer is refused.
 * 5. It answers rows and nothing else. It proposes nothing and changes nothing.
 */
import { z } from 'zod';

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

/** Each is refused in words when it is passed. */
export const COMPANY_CODE_LIMITS = Object.freeze({
  /** Reads of one program. */
  reads: 6,
  /** Rows of one read, and of all reads of one run together. */
  rowsOfARead: 2_000,
  rowsRead: 5_000,
  /** What is handed in, as JSON. */
  inputBytes: 1024 * 1024,
  /** Rows given back, and their size as JSON. */
  rowsGiven: 500,
  outputBytes: 256 * 1024,
  /** Companies of one ask; the program runs once for each. */
  companies: 10,
  /** Milliseconds for the reads of one run. */
  readMs: 5_000,
});

/** Where the rows of a read come from. */
const from = z.discriminatedUnion('kind', [
  /** The records of a type through its own list; its lines are a list too. */
  z.strictObject({ kind: z.literal('records'), queryId: canonicalId }),
  /** Rows an engine lists (`engine-sources.ts`). */
  z.strictObject({ kind: z.literal('source'), sourceId: canonicalId }),
  /** The groups and figures of a report the company made. */
  z.strictObject({ kind: z.literal('report'), queryId: canonicalId }),
]);
export type LooksUpFrom = z.infer<typeof from>;

const column = z.union([
  z.strictObject({
    /** The column's key in the list the program is handed. */
    key,
    /** A field of the record, a link of it (its record's ID), or a column of
     * the source or report. */
    of: canonicalId,
    /** A whole number of this many places: 12.50 with 2 is 1250. */
    decimals: decimals.optional(),
  }),
  /** The record itself: its ID, for a row to stand for. */
  z.strictObject({ key, itself: z.literal(true) }),
]);

/** Narrowed by the database, before the limit counts: a choice, a stage or a
 * link that is exactly this. The days and amounts of a saved view join it here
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
  z.strictObject({ kind: z.literal('yesNo') }),
  z.strictObject({
    kind: z.literal('count'),
    unit: z.string().trim().min(1).max(40),
  }),
  z.strictObject({
    kind: z.literal('quantity'),
    unit: z.string().trim().min(1).max(40),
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
  z.strictObject({
    kind: z.literal('record'),
    typeId: canonicalId,
    /** The text column that says what it is called. */
    title: key.optional(),
  }),
]);
export type GivenValue = z.infer<typeof given>;

export const LooksUpSchema = z.strictObject({
  reads: z.array(read).min(1).max(COMPANY_CODE_LIMITS.reads),
  asks: z.array(ask).max(24).optional(),
  gives: z.strictObject({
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
  }),
});
export type LooksUp = z.infer<typeof LooksUpSchema>;

/** The parts of a block this contract speaks of, without a cycle through
 * `logic-block.ts`. */
interface Port {
  readonly key: string;
  readonly type: string;
  readonly optional?: true | undefined;
  readonly columns?: readonly Port[];
}
export interface LooksUpBlock {
  readonly logicBlockId: string;
  readonly inputs: readonly Port[];
  readonly outputs: readonly Port[];
  readonly uses?: readonly unknown[] | undefined;
  readonly looksUp?: LooksUp | undefined;
}

const twice = (keys: readonly string[]) =>
  keys.find((one, at) => keys.indexOf(one) !== at);
const PORT_OF: Readonly<Record<GivenValue['kind'], string>> = {
  text: 'text',
  date: 'date',
  yesNo: 'boolean',
  count: 'integer',
  quantity: 'integer',
  money: 'integer',
  record: 'text',
};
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
  if (block.uses?.length)
    return 'a program either looks up or calculates on a record, never both';
  if (/-(?:-|$)/u.test(block.logicBlockId))
    return 'the ID has single hyphens between its words';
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
  for (const { port, columns, only: narrowed = [] } of reads) {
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
      if ('itself' in one && (type !== 'text' || optional))
        return `${one.key} is the record itself, so it is a text that is always there`;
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
    if (value.kind === 'record' && value.title && !isText(value.title))
      return `${one} is called by a text column that is not there`;
  }
  if (gives.standsFor !== undefined) {
    const stands = gives.columns.find((g) => g.key === gives.standsFor);
    if (
      stands?.value.kind !== 'record' ||
      columns.find((c) => c.key === gives.standsFor)?.optional
    )
      return 'a row stands for a record that is always there';
  }
  return null;
}

/** Whether a block is a company's own query, not a calculation or a rule. */
export const looksUp = (block: { readonly looksUp?: unknown }): boolean =>
  block.looksUp !== undefined;
