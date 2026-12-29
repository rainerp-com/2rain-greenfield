/**
 * CODE-READ-1: a company's own query, answered (`company-code.ts` holds the
 * promises). The order is the point of this file: a place, then the reads in
 * one snapshot, then the snapshot is closed, then the program, then the checks.
 * Whoever waits for a place holds no connection, and no connection or lock is
 * held while a company's program runs.
 *
 * It reaches no database: what is read comes through `CompanyReadingDoor`, which
 * reads as the person who asks (`company-query-read.ts`).
 */
import { createHash } from 'node:crypto';

import type { LogicBlockPort } from '@north-star/canonical-model';

import {
  COMPANY_CODE_LIMITS,
  COMPANY_CODE_PLACES,
  companyCodeRefused,
  type CompanyAnswer,
  type CompanyCodeRefusal,
  type GivenValue,
  type HandedRows,
  type LooksUpAsk,
} from '../../canonical-model/src/company-code.js';
import type {
  CompanyQueryPlan,
  PlannedRead,
} from '../../canonical-model/src/company-query.js';
import { decimalText, readPort } from './logic-block-binding.js';
import {
  evaluateApprovedLogicBlock,
  ISOLATE_CEILING,
  LogicBlockEvaluationSlots,
  type LogicBlockOptions,
} from './logic-block-runtime.js';

/** What the reader filled in, by question; what is left out starts as designed. */
export type CompanyAnswers = Readonly<
  Record<string, string | number | boolean | null>
>;

/** A record that was read: its handle, and what it is called. */
export interface ReadHandle {
  readonly recordId: string;
  readonly title: string | null;
}
export interface ReadRow {
  readonly itself: ReadHandle;
  /** By the column's key, already said as the column asks; null is empty. */
  readonly values: Readonly<Record<string, string | boolean | null>>;
  /** By the column's key: the records its links lead to. */
  readonly links: Readonly<Record<string, ReadHandle | null>>;
}
/** One read, with what the reader's answers narrow it by. */
export interface AskedRead {
  readonly read: PlannedRead;
  readonly only: readonly { readonly of: string; readonly value: string }[];
}
export type CompanyReading =
  | {
      readonly kind: 'read';
      readonly asAt: string;
      /** The company's own day at that instant. */
      readonly day: string;
      /** The reader is kept to their own records of a type that was read. */
      readonly onlyOwn: boolean;
      readonly reads: readonly (readonly ReadRow[])[];
    }
  | {
      readonly kind: 'refused';
      readonly reason: Extract<
        CompanyCodeRefusal,
        | 'notShown'
        | 'notAPerson'
        | 'notHere'
        | 'tooManyRows'
        | 'tooLong'
        | 'changed'
      >;
    };
export interface CompanyReadingDoor {
  /** The customer and the person, out of the trusted context. */
  readonly tenant: string;
  readonly person: string;
  /** Said beside the answer. */
  readonly reader?: 'person' | 'run';
  /** Whether the reader may ask at all; asked before a place is taken. */
  mayAsk(): Promise<Extract<
    CompanyCodeRefusal,
    'notAPerson' | 'notHere'
  > | null>;
  /** All reads in ONE snapshot, closed when it answers. */
  read(
    company: string,
    asked: readonly AskedRead[],
    remaining: () => number,
  ): Promise<CompanyReading>;
}

export const COMPANY_QUERY_SLOTS = new LogicBlockEvaluationSlots(
  {
    perTenant: COMPANY_CODE_PLACES.perTenant,
    process: 4,
    waiting: COMPANY_CODE_PLACES.waiting,
    waitMs: COMPANY_CODE_PLACES.waitMs,
    // A save's calculation and a press come first: some room is left for them.
    spare: 4,
  },
  ISOLATE_CEILING,
);

export interface CompanyQueryAsk {
  readonly plan: CompanyQueryPlan | string | undefined;
  readonly company: string;
  readonly answers?: CompanyAnswers;
}
export interface CompanyQueryOptions extends LogicBlockOptions {
  readonly door: CompanyReadingDoor;
  readonly slots?: LogicBlockEvaluationSlots;
  /** Milliseconds left of the page's one deadline. */
  readonly remaining: () => number;
}

class Refusal extends Error {
  constructor(readonly reason: CompanyCodeRefusal) {
    super(reason);
  }
}
const refuse = (reason: CompanyCodeRefusal): never => {
  throw new Refusal(reason);
};

const DAY = 86_400_000;
const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);

/** The value of one question, or a refusal; `day` is known after the reads. */
function answered(
  ask: LooksUpAsk,
  port: LogicBlockPort,
  answers: CompanyAnswers,
  day: string,
): unknown {
  const given = ask.fixed ? undefined : answers[ask.port];
  const { start } = ask;
  const value =
    given !== undefined
      ? given
      : start.kind === 'today'
        ? addDays(day, start.addDays ?? 0)
        : start.kind === 'value'
          ? start.value
          : null;
  if (value === null || value === '') {
    if (port.type !== 'rows' && port.optional) return null;
    return refuse('question');
  }
  if (ask.choices && !ask.choices.some((choice) => choice.value === value))
    return refuse('question');
  return value;
}

/** What narrows each read, out of the design and the reader's answers. */
function askedReads(
  plan: CompanyQueryPlan,
  answers: CompanyAnswers,
): readonly AskedRead[] {
  const { asks = [] } = plan.block.looksUp;
  return plan.reads.map((read) => ({
    read,
    only: read.only.flatMap((one) => {
      if ('value' in one) return [{ of: one.of, value: one.value }];
      const ask = asks.find(({ port }) => port === one.ask)!;
      const port = plan.block.inputs.find(({ key }) => key === one.ask)!;
      // A text question never needs the day.
      const value = answered(ask, port, answers, '1970-01-01');
      return typeof value === 'string' ? [{ of: one.of, value }] : [];
    }),
  }));
}

const STORED: Readonly<Record<LogicBlockPort['type'], string>> = {
  integer: 'exactDecimalFieldType',
  text: 'textFieldType',
  date: 'dateFieldType',
  boolean: 'booleanFieldType',
  rows: '',
};
const handleKey = (typeId: string, recordId: string) => `${typeId} ${recordId}`;

/** What the program is handed, and every record that was in it. */
function handedIn(
  plan: CompanyQueryPlan,
  reading: Extract<CompanyReading, { kind: 'read' }>,
  answers: CompanyAnswers,
) {
  const { block } = plan;
  const input: Record<string, unknown> = {};
  const handles = new Map<string, ReadHandle>();
  if (reading.reads.length !== plan.reads.length) refuse('failed');
  const all = reading.reads.reduce((sum, rows) => sum + rows.length, 0);
  if (
    all > COMPANY_CODE_LIMITS.rowsRead ||
    reading.reads.some((rows, at) => rows.length > plan.reads[at]!.most)
  )
    refuse('tooManyRows');
  plan.reads.forEach((read, at) => {
    const list = block.inputs.find(({ key }) => key === read.port);
    const ports = list?.type === 'rows' ? list.columns : [];
    const places = new Map(
      block.looksUp.reads
        .find(({ port }) => port === read.port)!
        .columns.map((one) => [
          one.key,
          'decimals' in one ? (one.decimals ?? 0) : 0,
        ]),
    );
    input[read.port] = reading.reads[at]!.map((row) => {
      const out: Record<string, unknown> = {};
      for (const { key, said, of } of read.columns) {
        const port = ports.find((one) => one.key === key)!;
        const handle =
          of.kind === 'itself'
            ? row.itself
            : of.kind === 'link'
              ? (row.links[key] ?? null)
              : undefined;
        if (handle && (of.kind === 'link' || of.kind === 'itself'))
          handles.set(
            handleKey(
              of.kind === 'link' ? of.typeId : read.typeId,
              handle.recordId,
            ),
            handle,
          );
        const value =
          handle === undefined
            ? (row.values[key] ?? null)
            : said === 'title'
              ? (handle?.title ?? null)
              : (handle?.recordId ?? null);
        const taken = readPort(
          port,
          {
            fieldId: key,
            entity: { targetId: read.typeId },
            fieldType: { kind: STORED[port.type] },
          },
          value,
          places.get(key) ?? 0,
        );
        if (typeof taken === 'string')
          return refuse(
            value === null || value === '' ? 'emptyValue' : 'misfit',
          );
        out[key] = taken.value;
      }
      return out;
    });
  });
  for (const ask of block.looksUp.asks ?? [])
    input[ask.port] = answered(
      ask,
      block.inputs.find(({ key }) => key === ask.port)!,
      answers,
      reading.day,
    );
  return { input, handles };
}

/** A line break or a text-direction mark is no reason to refuse a whole list:
 * the platform takes it out on the way. */
const oneLine = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, '');
const MOMENT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u;

function givenValue(
  { value }: { readonly value: GivenValue },
  row: Readonly<Record<string, unknown>>,
  key: string,
  options: (fieldId: string) => readonly string[],
): string | boolean | null {
  const one = row[key];
  if (one === null) return null;
  switch (value.kind) {
    case 'yesNo':
      return one === true;
    case 'count':
      return String(one as number);
    case 'quantity':
    case 'money': {
      // An amount without the one currency it stands in is no amount: nobody
      // could add it up without adding two currencies.
      const beside =
        value.kind === 'money'
          ? typeof value.currency === 'object'
            ? /^[A-Z]{3}$/u.test(String(row[value.currency.column]))
            : true
          : typeof value.unit === 'object'
            ? Boolean(row[value.unit.column])
            : true;
      if (!beside) return refuse('wrongAnswer');
      return decimalText(one as number, value.decimals);
    }
    case 'choice':
      return options(value.fieldId).includes(one as string)
        ? (one as string)
        : refuse('wrongAnswer');
    case 'moment':
      return MOMENT.test(one as string) &&
        !Number.isNaN(Date.parse(one as string))
        ? (one as string)
        : refuse('wrongAnswer');
    case 'date':
    case 'record':
      return one as string;
    case 'text':
      return oneLine(one as string);
  }
}

/** The program's rows as the platform hands them on, or a refusal. */
export function checkedRows(
  plan: CompanyQueryPlan,
  values: Readonly<Record<string, unknown>>,
  handles: ReadonlyMap<string, ReadHandle>,
  options: (fieldId: string) => readonly string[],
): HandedRows {
  const { gives } = plan.block.looksUp;
  const [output] = plan.block.outputs;
  const ports = output?.type === 'rows' ? output.columns : [];
  const given = values[gives.port] as readonly Readonly<
    Record<string, unknown>
  >[];
  if (given.length > COMPANY_CODE_LIMITS.rowsGiven) refuse('tooMuch');
  const seen = new Set<string>();
  const rows = given.map((row) => {
    const out: Record<string, string | boolean | null> = {};
    const titles: Record<string, string | null> = {};
    for (const column of gives.columns) {
      const { key, value } = column;
      out[key] = givenValue(column, row, key, options);
      if (value.kind !== 'record' || out[key] === null) continue;
      const handle = handles.get(handleKey(value.typeId, String(out[key])));
      // A record nobody handed in: made up, or of another company.
      if (!handle) return refuse('wrongAnswer');
      titles[key] = handle.title === null ? null : oneLine(handle.title);
    }
    const apart = (gives.sameBy ?? []).map((key) => row[key]);
    const rowId = [
      ...(gives.standsFor === undefined ? [] : [String(row[gives.standsFor])]),
      ...(apart.length
        ? [
            createHash('sha256')
              .update(JSON.stringify(apart))
              .digest('hex')
              .slice(0, 32),
          ]
        : []),
    ].join('.');
    if (seen.has(rowId)) refuse('twice');
    seen.add(rowId);
    return { rowId, values: out, titles };
  });
  return {
    complete: true,
    columns: gives.columns.map(({ key, value }) => ({
      key,
      label: ports.find((port) => port.key === key)!.label,
      value,
    })),
    rows,
  };
}

const digests = new WeakMap<object, string>();
/** The digest of the program that runs, worked out once for each design. */
function programDigest(compiled: { readonly executable: string }): string {
  const known = digests.get(compiled);
  if (known) return known;
  const digest = createHash('sha256').update(compiled.executable).digest('hex');
  digests.set(compiled, digest);
  return digest;
}

const FAILURES: Readonly<Record<string, CompanyCodeRefusal>> = {
  LOGIC_BLOCK_BUSY: 'busy',
  LOGIC_BLOCK_NO_ROOM: 'noRoom',
  LOGIC_BLOCK_NOT_STARTED: 'busy',
  LOGIC_BLOCK_LIMIT_EXCEEDED: 'tooLong',
  LOGIC_BLOCK_OUTPUT_TOO_LARGE: 'tooMuch',
  LOGIC_BLOCK_OUTPUT_INVALID: 'wrongAnswer',
  LOGIC_BLOCK_NONDETERMINISTIC: 'wrongAnswer',
};

/**
 * One question for one company. It never throws for what a company, a reader or
 * a program did: the answer is rows, or one of a closed list of refusals.
 */
export async function answerCompanyQuery(
  { plan, company, answers = {} }: CompanyQueryAsk,
  options: CompanyQueryOptions,
): Promise<CompanyAnswer> {
  const { door, remaining, slots = COMPANY_QUERY_SLOTS } = options;
  // Who may not ask is told so before anything is looked at or waited for.
  const no = await door.mayAsk();
  if (no) return companyCodeRefused(no);
  if (!plan || typeof plan === 'string') return companyCodeRefused('idle');
  const { block } = plan;
  if (!block.compiled) return companyCodeRefused('idle');
  let release: (() => void) | null = null;
  try {
    const asked = askedReads(plan, answers);
    const came = performance.now();
    release = await slots.acquire(door.tenant, door.person);
    const waited = performance.now() - came;
    if (!release) return companyCodeRefused('busy');
    if (remaining() <= 0) return companyCodeRefused('tooLong');
    const reading = await door.read(company, asked, remaining);
    if (reading.kind === 'refused') return companyCodeRefused(reading.reason);
    const { input, handles } = handedIn(plan, reading, answers);
    if (
      Buffer.byteLength(JSON.stringify(input)) > COMPANY_CODE_LIMITS.inputBytes
    )
      return companyCodeRefused('tooMuch');
    if (remaining() <= 0) return companyCodeRefused('tooLong');
    const evaluation = await evaluateApprovedLogicBlock(block, input, {
      company: door.tenant,
      // One patience for a place here and a room, inside the page's own time.
      patience: {
        leftMs: Math.min(COMPANY_CODE_PLACES.waitMs - waited, remaining()),
      },
      ...(options.execute ? { execute: options.execute } : {}),
    });
    if (evaluation.status !== 'evaluated')
      return companyCodeRefused(FAILURES[evaluation.code] ?? 'failed');
    const rows = checkedRows(
      plan,
      evaluation.values,
      handles,
      (fieldId) => plan.options.get(fieldId) ?? [],
    );
    return {
      outcome: 'done',
      kind: 'rows',
      ...rows,
      about: {
        programId: block.logicBlockId,
        label: block.label,
        digest: programDigest(block.compiled),
        asAt: reading.asAt,
        company: { companyId: company, day: reading.day },
        reader: door.reader ?? 'person',
        restsOn: { ...plan.rests, companyIds: [company] },
        onlyOwn: reading.onlyOwn,
      },
    };
  } catch (error) {
    if (error instanceof Refusal) return companyCodeRefused(error.reason);
    throw error;
  } finally {
    // Held until the last run has really ended.
    release?.();
  }
}

/**
 * All that ONE page asks: the same question is read and run once, however many
 * cards, tabs and counts of the page ask it; every question shares one
 * deadline; and it ends with the request, so nothing is kept for another
 * person or another moment.
 */
export function companyQuestions(
  options: Omit<CompanyQueryOptions, 'remaining'> & {
    readonly now?: () => number;
  },
) {
  const now = options.now ?? (() => performance.now());
  const over = now() + COMPANY_CODE_LIMITS.pageMs;
  const remaining = () => over - now();
  const asked = new Map<string, Promise<CompanyAnswer>>();
  // One after another: a person has one place, and two cards of one page never
  // tell each other "busy".
  let last: Promise<unknown> = Promise.resolve();
  const ask = (question: CompanyQueryAsk): Promise<CompanyAnswer> => {
    const { plan, company, answers = {} } = question;
    if (!plan || typeof plan === 'string')
      return answerCompanyQuery(question, { ...options, remaining });
    const key = JSON.stringify([
      plan.block.logicBlockId,
      company,
      Object.entries(answers).sort(([a], [b]) => (a < b ? -1 : 1)),
    ]);
    const known = asked.get(key);
    if (known) return known;
    const next = last.then(() =>
      answerCompanyQuery(question, { ...options, remaining }),
    );
    last = next.catch(() => undefined);
    asked.set(key, next);
    return next;
  };
  return {
    ask,
    /** Several companies: an answer of each, or the first refusal; never those
     * that fitted. */
    async askAll(
      question: Omit<CompanyQueryAsk, 'company'>,
      companies: readonly string[],
    ): Promise<
      | Extract<CompanyAnswer, { outcome: 'refused' }>
      | readonly Extract<CompanyAnswer, { outcome: 'done' }>[]
    > {
      if (companies.length > COMPANY_CODE_LIMITS.companies)
        return companyCodeRefused('tooManyCompanies');
      const all: Extract<CompanyAnswer, { outcome: 'done' }>[] = [];
      for (const company of companies) {
        const answer = await ask({ ...question, company });
        if (answer.outcome === 'refused') return answer;
        all.push(answer);
      }
      return all;
    },
  };
}
