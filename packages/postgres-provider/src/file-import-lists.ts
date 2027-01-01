/**
 * BOOKS-START-1: a list of "Records from a file" that is not brought in on its
 * own page, but under a yes that covers more than it (a ready-made set). Three
 * things, all by the one job engine and the page's own checks:
 *
 * - `foresee` reads the list whole and makes nothing: what its page still asks,
 *   what is wrong with it, and what it comes to, with a mark of all of it.
 * - `bring` makes the job of it, checks it, compares it with that mark and
 *   figures, and begins it once, under the key of the step.
 * - `takeBack` undoes what that key brought in, by the page's own way back.
 *
 * Nothing here knows a set, a page, a record type or an engine by name.
 */
import { randomUUID } from 'node:crypto';

import {
  add,
  toDecimalString,
  ZERO,
  type ExactDecimal,
} from '../../runtime/src/import-profile/plan.js';
import {
  negated,
  parseStoredNumber,
} from '../../runtime/src/import-profile/exact-decimal.js';
import { typedCsv } from '../../runtime/src/import-profile/pasted-table.js';
import type {
  FileImportFile,
  FileImportState,
  FileImportTarget,
  FileJobState,
} from '../../runtime/src/record-file-import.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { BulkJob, BulkJobs } from './bulk-jobs.js';
import type { PlanHead, PlannedRecord } from './file-rows.js';
import type { Target } from './record-file-import.js';
import {
  commitConfirmedSteps,
  withRecordWrite,
} from './record-writer-transaction.js';
import type {
  StepComing,
  StepEngine,
  StepPart,
  StepStood,
  StepThing,
} from './step-engines.js';
import { sideColumn } from './two-sided-amount.js';
import type { Pool } from 'pg';

/** What was said of a file on its page, without the file: the job holds that. */
export type FileListGiven = Omit<FileImportFile, 'bytes'> & {
  readonly job: string;
};
/** Amounts that were typed: of what, and on either side. */
export interface FileListTyped {
  readonly currency: string;
  readonly rows: readonly {
    readonly of: string;
    readonly sides: readonly [string, string];
  }[];
}
export interface FileListHere {
  readonly target: FileImportTarget;
  readonly given?: FileListGiven;
  /** Without a list these are the list; beside one they are held against it. */
  readonly typed?: FileListTyped;
  /** What of it is in already: only the rest of it comes. */
  readonly there?: readonly FileListMoves[];
}
export interface FileListMoves {
  readonly currency: string;
  readonly total: string;
}
export interface FileListSeen {
  /** Of everything that comes in by it. */
  readonly mark: string;
  readonly records: number;
  readonly moves: readonly FileListMoves[];
  readonly coming: readonly StepComing[];
  readonly parts: readonly StepPart[];
  readonly problems: readonly string[];
  /** What it is booked on, and rests on without saying it. */
  readonly on: string;
  /** Where each account stands once it is in, where it is a list of that. */
  readonly stood: readonly StepStood[];
  /** Its rows are acts on the company, and make no record. */
  readonly act?: true;
  /** Its rows are acts, and too many to be tried now. */
  readonly untried?: true;
}
/** Its page has to be answered first: why in words, and what it asks. */
export interface FileListAsks {
  readonly asks: string;
  readonly page: FileImportState;
}
export type FileListDone =
  /** The time of this press is over; the next one goes on from here. */
  | { readonly kind: 'going' }
  | { readonly kind: 'done'; readonly left: readonly string[] }
  | { readonly kind: 'stopped'; readonly why: string };
/** What goes back before it in the same yes. */
export interface FileListGoes {
  /** The currencies in which such a list moved an amount. */
  readonly currencies: ReadonlySet<string>;
  /** The records of every list that goes. */
  readonly records: ReadonlySet<string>;
}
export interface FileListStands {
  readonly count: number;
  /** How many of what it brought in were taken back, by whichever door. */
  readonly missing: number;
  readonly records: readonly string[];
  readonly moves: readonly FileListMoves[];
  /** Why it stays; none: it goes back, and how. */
  readonly stays: string | null;
  readonly how: string;
}
/** The step that lets the write through, in the transaction that begins it. */
export type FileListEnter = () => Promise<unknown>;

export interface FileLists {
  foresee(
    view: RequestRuntimeView,
    list: FileListHere,
    /** What lists before it in the same yes will have put where; null where one
     * before it is too long to be tried now, so what this one is held against is
     * asked when its turn comes. */
    coming: readonly StepComing[] | null,
    /** Before the yes, in a transaction that is undone: rows that are acts are
     * tried, so that what comes after them finds what they make. */
    trying?: boolean,
    /** Where accounts will stand by a list before it in the same yes. */
    stood?: readonly StepStood[],
  ): Promise<FileListSeen | FileListAsks>;
  bring(
    view: RequestRuntimeView,
    list: FileListHere,
    agreed: Pick<FileListSeen, 'mark' | 'records' | 'moves' | 'on'>,
    request: string,
    enter: FileListEnter,
    milliseconds: number,
  ): Promise<FileListDone>;
  /** Whether what was begun under the key is still under way, or waits. */
  waits(
    view: RequestRuntimeView,
    company: string,
    request: string,
  ): Promise<boolean>;
  /** What the key brought in and is there still. */
  stands(
    view: RequestRuntimeView,
    company: string,
    request: string,
    goes: FileListGoes,
  ): Promise<FileListStands>;
  takeBack(
    view: RequestRuntimeView,
    company: string,
    brought: string,
    request: string,
    enter: FileListEnter,
    milliseconds: number,
  ): Promise<FileListDone>;
}

/** The parts of the job engine for files that these rest on. */
export interface FileListParts {
  readonly pool: Pool;
  readonly jobs: BulkJobs;
  target(view: RequestRuntimeView, input: FileImportTarget): Promise<Target>;
  engine(kind: string): StepEngine | undefined;
  /** The whole file, read and understood; or what its page asks. */
  readWhole(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    /** False: what its step asks of words is left for its turn. */
    words: boolean,
  ): Promise<
    | {
        readonly head: PlanHead;
        readonly records: readonly PlannedRecord[];
        readonly sha256: string;
      }
    | { readonly page: FileImportState }
  >;
  /** Links by name that no record has, or several have, a sentence each. */
  unknownNames(
    view: RequestRuntimeView,
    t: Target,
    choices: readonly (string | null)[],
    records: readonly PlannedRecord[],
    whose: FileImportFile['whose'],
  ): Promise<readonly string[]>;
  /** Each row done as its act, in the open transaction; what refused it. */
  tryActs(
    view: RequestRuntimeView,
    t: Target,
    choices: readonly (string | null)[],
    records: readonly PlannedRecord[],
  ): Promise<readonly string[]>;
  plan(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    jobId: string,
  ): Promise<FileImportState>;
  shown(view: RequestRuntimeView, job: BulkJob): Promise<FileImportState>;
  standsNow(
    view: RequestRuntimeView,
    job: BulkJob,
    goes: FileListGoes,
  ): Promise<FileListStands>;
  /** A list whose step reads it as a whole: what it would make of it, and what
   * it says of the whole. */
  turned(
    view: RequestRuntimeView,
    t: Target,
    file: FileImportFile,
    head: PlanHead,
    records: readonly PlannedRecord[],
    before: readonly StepStood[],
  ): Promise<{
    readonly notes: readonly string[];
    readonly records: readonly PlannedRecord[];
  }>;
  /** What was typed and the list has otherwise, or not at all. */
  toldDiffers(
    told: NonNullable<FileImportFile['told']>,
    list: readonly { readonly of: string; readonly amount: string }[],
    second: string,
  ): readonly string[];
  /** A step of a list may leave some of its rows as they are: an account that is
   * used stays, and that is no reason to stop. */
  mayStayInPart(job: BulkJob): boolean;
  numbered(id: string, at: number): string;
  digest(value: unknown): string;
}

/** So many rows of a list stand in the review; the rest are counted. */
const SHOWN = 200;
/** So many acts are tried before the yes: some 70 ms each, of 30 s in all. */
const TRIED = 250;
/** So many reasons are told of one list. */
const TOLD = 6;
/** So often a list is made anew under one key, after its check found something. */
const TRIES = 40;

const grouped = (amount: string) => {
  const [whole = '0', part = ''] = amount.replace('-', '').split('.');
  return `${whole.replace(/\B(?=(?:\d{3})+$)/gu, ',')}.${part.replace(/0+$/u, '').padEnd(2, '0')}`;
};
const number = (text: string): ExactDecimal => parseStoredNumber(text) ?? ZERO;
const some = (all: readonly string[]) =>
  [
    ...all.slice(0, TOLD),
    ...(all.length > TOLD ? [`And ${String(all.length - TOLD)} more.`] : []),
  ].join(' ');

/** Why a page asks, in one text: whoever reads it then opens the page. */
function asksOf(state: FileImportState): string {
  if (state.stage === 'file')
    return state.problem ?? 'The file cannot be read. Give it again.';
  if (state.stage !== 'match') return 'It asks something on its page first.';
  const { asks = [], words = [], repeated, apart, problem, missing } = state;
  const said = [
    ...(problem ? [problem] : []),
    ...asks.map(
      ({ column }) =>
        `The column “${state.columns[column]?.header ?? ''}” can be read in two ways.`,
    ),
    ...words.map(
      ({ label, word, row, says }) =>
        says ?? `${label} “${word}” in row ${String(row)} is not known here.`,
    ),
    ...(repeated ? ['Some of its rows are the same.'] : []),
    ...(apart
      ? apart.some.map(
          ({ name, rows }) =>
            `“${name}” stands on rows ${rows.join(', ')}. Are they lines of their own, or was it written twice?`,
        )
      : []),
  ];
  return said.length
    ? some(said)
    : missing.length
      ? `No column has ${missing.join(', ')}.`
      : 'Say on its page where its columns go.';
}

export function fileLists(parts: FileListParts): FileLists {
  const { pool, jobs, digest } = parts;
  const thingOf = ({ entityId, company }: FileImportTarget): StepThing => ({
    entityId,
    company,
    recordId: null,
    rowId: null,
  });

  /** The amounts that were typed, as the list they stand for: with what stands
   * there and nobody typed, and the row that takes the rest. */
  async function typedFile(
    view: RequestRuntimeView,
    t: Target,
    typed: FileListTyped,
    coming: readonly StepComing[],
  ): Promise<FileImportFile | { readonly why: string }> {
    const { step, sides } = t.part;
    const engine = step && parts.engine(step.kind);
    if (!step?.once || !step.rest || !sides || !engine?.against)
      return {
        why: 'Amounts cannot be typed for this list. Give it as a file.',
      };
    if (!typed.currency) return { why: 'Say in which currency these are.' };
    const against = await engine.against(view, thingOf(t.input), {
      currency: typed.currency,
      coming,
      rows: typed.rows.map(({ of, sides: [first, second] }) => ({
        of,
        amount: toDecimalString(add(number(first), negated(number(second)))),
      })),
    });
    if (!against)
      return { why: 'It cannot be told yet what these are held against.' };
    if (against.problems.length) return { why: some(against.problems) };
    if (!against.rest)
      return {
        why: 'What is left over needs one account of the kind Opening balances, and this company has none, or several. Add one, or leave the others out.',
      };
    const of = (id: string) =>
      t.fields.find(({ fieldId }) => fieldId === id)?.label ?? id;
    const columns = [
      step.once,
      sideColumn(sides, 0),
      sideColumn(sides, 1),
    ] as const;
    const rows = [
      ...typed.rows.map(({ of: word, sides: own }) => [word, ...own]),
      ...against.unnamed.map(({ of: word, amount }) =>
        amount.startsWith('-')
          ? [word, '', amount.slice(1)]
          : [word, amount, ''],
      ),
      [against.rest, step.rest, ''],
    ];
    return {
      name: 'Typed',
      bytes: Buffer.from(typedCsv(columns.map(of), rows)),
      choices: columns,
      currencies: columns.map(() => typed.currency),
      style: 'dot',
    };
  }
  /** The file of a list, whichever way it was given. */
  const fileOfList = async (
    view: RequestRuntimeView,
    t: Target,
    { given, typed }: FileListHere,
    coming: readonly StepComing[],
  ): Promise<FileImportFile | { readonly why: string }> =>
    given
      ? {
          ...given,
          bytes: new Uint8Array(),
          ...(typed && {
            told: typed.rows.map(({ of, sides }) => ({
              of,
              sides: [sides[0] || '0', sides[1] || '0'] as const,
            })),
          }),
        }
      : typed
        ? typedFile(view, t, typed, coming)
        : { why: 'No list was given.' };

  /** What one record of the list has: its amounts by their word, or the one
   * amount that its step is told. */
  function amountsOf(t: Target, head: PlanHead, file: FileImportFile) {
    const { step, sides } = t.part;
    const choices = head.choices ?? file.choices ?? [];
    const said = head.currencies ?? file.currencies ?? [];
    const at = (id: string | undefined) =>
      id === undefined ? -1 : choices.indexOf(id);
    const money = step?.asks.find((ask) => ask.currencyFieldId);
    const amount = sides ? at(sides.amount) : at(money?.column);
    const currencyField = t.fields.find(
      ({ fieldId }) => fieldId === (sides?.amount ?? money?.column),
    )?.currencyFieldId;
    const currency = at(currencyField ?? undefined);
    const second = t.fields
      .find(({ fieldId }) => fieldId === sides?.side)
      ?.options?.at(1);
    const [side, once] = [at(sides?.side), at(step?.once)];
    return (record: PlannedRecord) =>
      record.rows.flatMap(({ cells }) => {
        if (amount < 0) return [];
        const is = cells[side] ?? '';
        const minus =
          second !== undefined &&
          [second.label.toLowerCase(), second.optionId.toLowerCase()].includes(
            is.trim().toLowerCase(),
          );
        const value = number(cells[amount] ?? '');
        return [
          {
            of: (cells[once] ?? '').trim(),
            currency: (cells[currency] ?? '').trim() || said[amount] || '',
            amount: minus ? negated(value) : value,
          },
        ];
      });
  }

  async function foresee(
    view: RequestRuntimeView,
    list: FileListHere,
    coming: readonly StepComing[] | null,
    trying = false,
    stood: readonly StepStood[] = [],
  ): Promise<FileListSeen | FileListAsks> {
    const t = await parts.target(view, list.target);
    const file = await fileOfList(view, t, list, coming ?? []);
    const nothing = {
      mark: '',
      on: '',
      records: 0,
      moves: [],
      coming: [],
      stood: [],
      parts: [],
    };
    if ('why' in file) return { ...nothing, problems: [file.why] };
    const read = await parts.readWhole(view, t, file, coming !== null);
    if ('page' in read)
      return list.given
        ? { asks: asksOf(read.page), page: read.page }
        : { ...nothing, problems: [asksOf(read.page)] };
    const { head, records, sha256 } = read;
    const { step } = t.part;
    const engine = step && parts.engine(step.kind);
    const amounts = amountsOf(t, head, file);
    const good = records.filter(({ why }) => why === undefined);
    const problems = records.flatMap(({ why, rows: [first] }) =>
      why === undefined ? [] : [`Row ${String(first?.row ?? 0)}: ${why}`],
    );
    const chosen = head.choices ?? file.choices ?? [];
    problems.push(
      ...(await parts.unknownNames(view, t, chosen, good, file.whose)),
    );
    const untried = step?.act === true && trying && good.length > TRIED;
    if (step?.act && trying && !untried && !problems.length)
      problems.push(...(await parts.tryActs(view, t, chosen, good)));
    if (!records.length) problems.push('There is no row in it to bring in.');
    const sums = new Map<
      string,
      { debit: ExactDecimal; credit: ExactDecimal }
    >();
    const by = new Map<string, { of: string; amount: string }[]>();
    for (const record of good)
      for (const { of, currency, amount } of amounts(record)) {
        const sum = sums.get(currency) ?? { debit: ZERO, credit: ZERO };
        const minus = amount.units < 0n;
        sums.set(currency, {
          debit: minus ? sum.debit : add(sum.debit, amount),
          credit: minus ? add(sum.credit, negated(amount)) : sum.credit,
        });
        by.set(currency, [
          ...(by.get(currency) ?? []),
          { of, amount: toDecimalString(amount) },
        ]);
      }
    const { sides } = t.part;
    const beside = await engine?.notBeside?.(view, thingOf(t.input), [
      ...sums.keys(),
    ]);
    if (beside) problems.push(beside);
    // What a step reads as a whole it is held against when its turn comes.
    else if (sides && engine?.against && !step?.turned && list.given && coming)
      for (const [currency, rows] of by) {
        const against = await engine.against(view, thingOf(t.input), {
          currency,
          rows,
          coming,
        });
        problems.push(
          ...(against?.problems ?? []),
          ...(against?.unnamed.map(({ says }) => says) ?? []),
        );
      }
    const moves = [...sums].map(([currency, { debit }]) => ({
      currency,
      total: toDecimalString(debit),
    }));
    const rests = await engine?.restsOn?.(view, thingOf(t.input));
    // What its step makes of the whole of it is said before the yes too. While
    // what comes before it is too long to be tried, it is said at its turn.
    let notes: readonly string[] = [];
    if (step?.turned && coming && !problems.length) {
      const turned = await parts.turned(view, t, file, head, good, stood);
      notes = turned.notes;
      problems.push(
        ...new Set(
          turned.records.flatMap(({ why, rows: [first] }) =>
            why === undefined ? [] : [`Row ${String(first?.row ?? 0)}: ${why}`],
          ),
        ),
      );
    } else if (step?.turned && !coming)
      notes = ['What is made of the whole of it is read when its turn comes.'];
    // Of what is in already nothing comes a second time.
    const { there = [] } = list;
    const comes = moves.flatMap(({ currency, total }) => {
      const rest = there
        .filter((one) => one.currency === currency)
        .reduce(
          (left, one) => add(left, negated(number(one.total))),
          number(total),
        );
      return rest.units === 0n
        ? []
        : [{ currency, amount: toDecimalString(rest) }];
    });
    const seats = chosen.flatMap((id, at) => (id === null ? [] : [at]));
    const labelOf = (at: number) =>
      t.fields.find(({ fieldId }) => fieldId === chosen[at])?.label ??
      head.headers[at]!;
    const money = new Set(
      t.fields.flatMap(({ fieldId, currency }) =>
        currency === undefined ? [] : [fieldId],
      ),
    );
    const rows = good.flatMap((record) => record.rows);
    const sideWords = t.fields
      .find(({ fieldId }) => fieldId === sides?.side)
      ?.options?.map(({ label }) => label);
    return {
      mark: digest([
        step?.kind ?? null,
        sha256,
        head.headers,
        chosen,
        head.currencies ?? file.currencies ?? null,
        file.way ?? null,
        file.whose ?? null,
        records.map((one) => [
          one.content,
          one.same,
          one.why ?? null,
          one.rows.map(({ cells }) => cells),
        ]),
      ]),
      records: good.length,
      moves,
      coming: engine?.comes?.(view, thingOf(t.input), comes) ?? [],
      on: digest(rests?.rows.map(({ label, value }) => [label, value]) ?? null),
      stood:
        sides && engine?.against && !step?.turned
          ? [...by].map(([currency, rows]) => ({ currency, rows }))
          : [],
      ...(step?.act && { act: true as const }),
      ...(untried && { untried: true as const }),
      problems,
      parts: [
        {
          kind: 'facts',
          rows: [
            { label: 'List', value: file.name },
            { label: 'Rows', value: String(rows.length) },
            ...(rests?.rows ?? []),
          ],
        },
        ...(sums.size
          ? [
              {
                kind: 'totals' as const,
                rows: [...sums].flatMap(([currency, { debit, credit }]) =>
                  sideWords
                    ? [
                        {
                          label: sideWords[0]!,
                          amount: toDecimalString(debit),
                          currency,
                        },
                        {
                          label: sideWords[1]!,
                          amount: toDecimalString(credit),
                          currency,
                        },
                      ]
                    : [
                        {
                          label: 'Together',
                          amount: toDecimalString(debit),
                          currency,
                        },
                      ],
                ),
              },
            ]
          : []),
        {
          kind: 'table',
          columns: seats.map((at) => ({
            label: labelOf(at),
            ...(money.has(chosen[at]!) && { figures: true as const }),
          })),
          rows: rows
            .slice(0, SHOWN)
            .map(({ cells }) =>
              seats.map((at) =>
                money.has(chosen[at]!) && parseStoredNumber(cells[at] ?? '')
                  ? `${cells[at]!.startsWith('-') ? '-' : ''}${grouped(cells[at]!)}`
                  : (cells[at] ?? ''),
              ),
            ),
        },
        {
          kind: 'follows',
          sentences: [
            ...(rows.length > SHOWN
              ? [`And ${String(rows.length - SHOWN)} rows more.`]
              : []),
            ...(step ? [step.says] : []),
            // The list counts; what was typed is only held against it.
            ...(list.given && file.told?.length && sideWords
              ? parts.toldDiffers(
                  file.told,
                  [...by.values()].flat(),
                  sideWords[1]!,
                )
              : []),
            ...head.notes,
            ...notes,
            ...there.map(
              ({ currency, total }) =>
                `${grouped(total)} ${currency} of it is in already and stays. Only what is missing comes in.`,
            ),
          ],
        },
      ],
    };
  }

  // ---- Under the yes ------------------------------------------------------------

  /** One of this person's jobs; null where there is none, or no longer. */
  const look = (view: RequestRuntimeView, company: string, jobId: string) =>
    jobs.look(view, company, jobId).catch((error: unknown) => {
      if ((error as Error).name === 'BulkNotNow') return null;
      throw error;
    });
  /** The jobs that were made under a key, one after the other. */
  async function madeUnder(
    view: RequestRuntimeView,
    company: string,
    request: string,
  ): Promise<readonly BulkJob[]> {
    const found: BulkJob[] = [];
    for (let at = 1; at <= TRIES; at++) {
      const job = await look(view, company, parts.numbered(request, at));
      if (!job) break;
      found.push(job);
    }
    return found;
  }
  /** Begins it once, in the transaction that lets the step through. */
  const begin = (
    view: RequestRuntimeView,
    { companyId, jobId }: BulkJob,
    request: string,
    enter: FileListEnter,
  ) =>
    commitConfirmedSteps(
      pool,
      trustedContextForRequestRuntimeView(view),
      randomUUID(),
      async () => {
        await enter();
        await withRecordWrite(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query(
              "SELECT platform.bulk_job_turn($1,$2,'begin',$3,NULL,NULL)",
              [companyId, jobId, request],
            ),
        );
      },
    );
  const stopped = (why: string): FileListDone => ({ kind: 'stopped', why });
  /** Goes on with one that was begun, to its end or that of the time. */
  async function goOn(
    view: RequestRuntimeView,
    job: BulkJob,
    until: number,
  ): Promise<BulkJob> {
    let now = job;
    if (now.state === 'paused')
      now = await jobs.turn(view, now.companyId, now.jobId, 'goOn');
    while (now.state === 'running' && performance.now() < until)
      now = await jobs.advance(
        view,
        now.companyId,
        now.jobId,
        Math.max(200, until - performance.now()),
      );
    return now;
  }
  const PAUSED: Readonly<Record<string, string>> = {
    changed:
      'The application was changed while this list came in, so it waits. Try this step again.',
    noRight: 'You do not have the right to go on with this list.',
  };
  /** What became of it, where it is over or waits. */
  async function ended(
    view: RequestRuntimeView,
    job: BulkJob,
  ): Promise<{ readonly why: readonly string[] }> {
    const { stay = [], refused = [] } = (await parts.shown(
      view,
      job,
    )) as FileJobState;
    return {
      why: [
        ...stay.map(({ name, why }) => `${name}: ${why}`),
        ...refused.map(({ row, reason }) => `Row ${String(row)}: ${reason}`),
      ],
    };
  }

  async function bring(
    view: RequestRuntimeView,
    list: FileListHere,
    agreed: Pick<FileListSeen, 'mark' | 'records' | 'moves' | 'on'>,
    request: string,
    enter: FileListEnter,
    milliseconds: number,
  ): Promise<FileListDone> {
    const { company } = list.target;
    /** Why it rests on something else than was agreed; null while it does not. */
    const moved = async (): Promise<string | null> => {
      const t = await parts.target(view, list.target);
      const now = await parts
        .engine(t.part.step?.kind ?? '')
        ?.restsOn?.(view, thingOf(t.input));
      return digest(
        now?.rows.map(({ label, value }) => [label, value]) ?? null,
      ) === agreed.on
        ? null
        : `${now?.moved ?? 'What this list rests on is not there any more.'} Read what is left again.`;
    };
    const until = performance.now() + milliseconds;
    const before = await madeUnder(view, company, request);
    let job = before.find(({ startKey }) => startKey === request);
    if (!job) {
      const last = before.at(-1);
      const whole =
        last?.gathered == null ||
        last.gathered.rows >= Number(last.description.file?.count ?? 0);
      // One that is being checked goes on; one whose check found something, or
      // that was cut off, is made anew.
      let now = last?.state === 'gathering' && whole ? last : undefined;
      if (!now) {
        if (before.length >= TRIES)
          return stopped(
            'This list was tried too often under one yes. Read what is left again.',
          );
        const other = await moved();
        if (other) return stopped(other);
        const seen = await foresee(view, list, []);
        if ('asks' in seen) return stopped(seen.asks);
        if (seen.problems.length) return stopped(some(seen.problems));
        if (seen.mark !== agreed.mark)
          return stopped(
            'This list does not say what was agreed to any more. Read what is left again.',
          );
        const t = await parts.target(view, list.target);
        const file = await fileOfList(view, t, list, []);
        if ('why' in file) return stopped(file.why);
        const jobId = parts.numbered(request, before.length + 1);
        const planned = await parts.plan(view, t, file, jobId);
        if (planned.stage !== 'job') return stopped(asksOf(planned));
        now = await jobs.look(view, company, jobId);
      }
      while (now.state === 'gathering') {
        if (performance.now() >= until) return { kind: 'going' };
        now = await jobs.advance(
          view,
          company,
          now.jobId,
          Math.max(200, until - performance.now()),
        );
      }
      if (now.state !== 'shown') return stopped('Read what is left again.');
      const state = (await parts.shown(view, now)) as FileJobState;
      const review = state.review!;
      if (review.wrong)
        return stopped(
          some(
            (state.refused ?? []).map(
              ({ row, reason }) => `Row ${String(row)}: ${reason}`,
            ),
          ),
        );
      const same = (one: readonly FileListMoves[] = []) =>
        JSON.stringify(
          one
            .map(({ currency, total }) => [
              currency,
              toDecimalString(number(total)).replace(/\.?0+$/u, ''),
            ])
            .sort(),
        );
      const { turned } =
        (await parts.target(view, list.target)).part.step ?? {};
      // What a step reads as a whole makes records of its own of it, and holds
      // them against the list itself.
      if (
        (!turned &&
          review.new + review.change + review.same !== agreed.records) ||
        (!turned &&
          !review.same &&
          review.moves !== undefined &&
          agreed.moves.length > 0 &&
          same(review.moves) !== same(agreed.moves))
      )
        return stopped(
          `It is not what was agreed to any more. Agreed: ${String(agreed.records)} ${told(agreed.moves)}. Now: ${String(review.new + review.change)} new, ${String(review.same)} in already ${told(review.moves ?? [])}.`,
        );
      // It was checked for a while: what it was checked against stands beside
      // each of its records, and is held to that again as each comes in.
      const other = await moved();
      if (other) return stopped(other);
      await begin(view, now, request, enter);
      job = await jobs.look(view, company, now.jobId);
    }
    job = await goOn(view, job, until);
    if (job.state === 'running') return { kind: 'going' };
    if (job.state === 'paused')
      return stopped(PAUSED[job.why ?? ''] ?? 'This list waits. Try again.');
    const { why } =
      job.failed || job.rest ? await ended(view, job) : { why: [] };
    if (!job.done && job.skipped < job.total)
      return stopped(
        `Nothing of this list came in. ${some(why)} Read what is left again.`,
      );
    return { kind: 'done', left: why };
  }

  const brought = async (
    view: RequestRuntimeView,
    company: string,
    request: string,
  ) =>
    (await madeUnder(view, company, request)).find(
      ({ startKey }) => startKey === request,
    );
  const NOT_YOURS =
    'Only the person who brought this list in can take it back here, and within 90 days.';

  return {
    foresee,
    bring,
    async waits(view, company, request) {
      const job = await brought(view, company, request);
      return job?.state === 'running' || job?.state === 'paused';
    },
    async stands(view, company, request, goes) {
      const job = await brought(view, company, request);
      return job && !job.emptied
        ? parts.standsNow(view, job, goes)
        : {
            count: 0,
            missing: 0,
            records: [],
            moves: [],
            stays: NOT_YOURS,
            how: '',
          };
    },
    async takeBack(view, company, of, request, enter, milliseconds) {
      const until = performance.now() + milliseconds;
      // Found by its own key, however many jobs this person began since.
      const before = await madeUnder(view, company, request);
      let job = before.find(({ startKey }) => startKey === request);
      if (!job) {
        const own = await brought(view, company, of);
        if (!own || own.emptied) return stopped(NOT_YOURS);
        const { stays } = await parts.standsNow(view, own, {
          currencies: new Set(),
          records: new Set(),
        });
        if (stays) return stopped(stays);
        if (before.length >= TRIES)
          return stopped(
            'This was tried too often under one yes. Read what is left again.',
          );
        const made = (
          await jobs.undo(
            view,
            company,
            own.jobId,
            null,
            parts.numbered(request, before.length + 1),
          )
        ).job;
        // All of it was taken back elsewhere: then nothing is left to begin.
        if (!made.total) return { kind: 'done', left: [] };
        await begin(view, made, request, enter);
        job = await jobs.look(view, company, made.jobId);
      }
      job = await goOn(view, job, until);
      if (job.state === 'running') return { kind: 'going' };
      if (job.state === 'paused')
        return stopped(PAUSED[job.why ?? ''] ?? 'This waits. Try again.');
      const left = job.skipped + job.failed + job.rest;
      const { why } = left ? await ended(view, job) : { why: [] };
      return left && !parts.mayStayInPart(job)
        ? stopped(
            `${String(left)} of ${String(job.total)} stay. ${some(why)} Read again what is left to take back.`,
          )
        : { kind: 'done', left: why };
    },
  };
}
const told = (moves: readonly FileListMoves[]) =>
  moves.length
    ? `(${moves.map(({ currency, total }) => `${grouped(total)} ${currency}`).join(', ')})`
    : '';
