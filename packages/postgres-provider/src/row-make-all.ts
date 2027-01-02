/**
 * BANK-RULES-1, slice 3: "Book what the rules know": every row that is not done, of
 * every list a rule stands on, held beside the rules at once. A row is booked only
 * where the proof is exact: one rule fits and no other, no other row could be the one
 * that is meant, every account can be booked on, the parts add up, and nothing that is
 * open could be the row instead (its thing says that, `RowHost.beside`). All else is
 * left, with the reason. A person reads both before the one yes; then each row is a
 * transaction of its own, looked at again behind its locks, so that one that is refused
 * stops no other.
 *
 * `itself` is the same act in a run of the AI with nobody asked. It asks more: the
 * rule's own word, what the company said of the account, and the limits on its AI with
 * everything counted that the run did. NOTHING CALLS IT, and the database asks again.
 */
import { duringAct } from '../../runtime/src/part-press.js';
import type { Pool } from 'pg';

import { canonicalizeAndHash } from '../../canonical-model/src/index.js';
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import { ROW_FITS_SOURCE } from '../../canonical-model/src/row-make-ids.js';
import { fitsRows, type RowRule } from '../../canonical-model/src/row-rule.js';
import {
  type AiLimit,
  type DoneDeed,
  kindsOf,
  movesOf,
  planMay,
  type PlannedFacts,
  whyNot,
} from '../../operations-agent/src/run-rights.js';
import type { RunMoves } from '../../operations-agent/src/run-state.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import { RowRefusal, type RowAsked, type RowHost } from './row-hosts.js';
import { type RowPlan, rowRefusal, typeLabel } from './row-make.js';
import { madeOfRows, makesOf } from './row-makes-of.js';
import { isTooMany } from './row-make-read.js';
import {
  accountCodes,
  accountsProblem,
  type RowAccount,
  rowAccounts,
} from './row-rule-accounts.js';
import {
  fittingRow,
  judged,
  placesOf,
  readRow,
  readsKept,
  type RowRead,
  shownCents,
  sizeOf,
  wordsOf,
} from './row-rule-judge.js';
import { entryBindingOf } from './row-rule-learnt.js';
import {
  type Fitting,
  periodOf,
  ROWS_LOOKED_THROUGH,
  type RowWait,
  waitsAmong,
} from './row-rule-waits.js';
import type {
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

/** So many rows with one yes: a person reads each of them. */
export const ROWS_AT_ONCE = 50;
/** No new row is begun after so long; the rest comes with the next press. */
const LONGEST_MS = 45_000;
const LEFT_SHOWN = 200;

/** A row that is booked, worked out whole. */
interface Ready {
  readonly row: RowRead;
  readonly rule: RowRule;
  readonly plan: RowPlan;
  /** Fields that start from what was chosen before. */
  readonly starts: Readonly<Record<string, { value: string; says: string }>>;
  readonly digest: string;
  readonly proof: Readonly<Record<string, unknown>>;
  /** Why it may not go with nobody asked, whatever else is so. */
  readonly asksAPerson: string | null;
}
interface Left {
  readonly row: RowRead;
  readonly why: string;
}
/** The list it is pressed on: over a source, or of the records of a type. */
type Pressed = Pick<StepThing, 'sourceId' | 'entityId'>;
interface Looked {
  readonly ready: readonly Ready[];
  readonly left: readonly Left[];
  /** How many fit no rule at all. */
  readonly none: number;
  /** Lists that were not read, each with why. */
  readonly unread: readonly string[];
  /** What else was not looked at, in the words of the thing. */
  readonly notes: readonly string[];
}

/** One run of the AI. It belongs to the person of the view, whose rights hold; the
 * database asks for both. */
export interface RowsRun {
  readonly runId: string;
  /** Everything the run did before, or began. */
  readonly done: readonly DoneDeed[];
  /** Writes a deed down, before it is done. */
  readonly begins: (deed: RunMoves, rowKey: string) => Promise<void>;
}
export interface RowsBooked {
  readonly booked: number;
  /** Each row that waits for a person, by its words, with the reason. */
  readonly left: readonly { readonly what: string; readonly why: string }[];
  readonly unread: readonly string[];
}
export type BookRowsItself = (
  view: RequestRuntimeView,
  company: string,
  requestKey: string,
  run: RowsRun,
) => Promise<RowsBooked>;

/** What the company set on its AI, as it is now. It is read here and never changed. */
export type LimitsOf = (
  view: RequestRuntimeView,
  company: string,
) => Promise<readonly AiLimit[]>;

export interface RowsAtOnceOptions {
  readonly pool: Pool;
  readonly rowsOf: SourceRowsOfRecord;
  readonly rulesOf: (view: RequestRuntimeView) => readonly RowRule[];
  readonly sourceOf: (
    view: RequestRuntimeView,
    sourceId: string,
  ) => ProvidedSource | undefined;
  readonly hostOf: (thing: string) => RowHost | null;
  readonly mayRule: (
    view: RequestRuntimeView,
    company: string,
    rule: RowRule,
  ) => Promise<boolean>;
  readonly mayThing: (
    view: RequestRuntimeView,
    thing: string,
    company: string,
  ) => Promise<boolean>;
  readonly planOf: (
    view: RequestRuntimeView,
    company: string,
    row: RowRead,
    rule: RowRule,
    day: string | null,
    parts: null,
  ) => Promise<RowPlan>;
  readonly remembered: (
    view: RequestRuntimeView,
    company: string,
    plan: RowPlan,
  ) => Promise<Readonly<Record<string, { value: string; says: string }>>>;
  /** What of the other rows stands in the way, asked for one row alone. */
  readonly waitsOne: (
    view: RequestRuntimeView,
    company: string,
    row: RowRead,
    rule: RowRule,
  ) => Promise<readonly RowWait[]>;
  readonly digestOfPlan: (plan: RowPlan) => string;
  readonly make: (
    view: RequestRuntimeView,
    company: string,
    row: RowRead,
    plan: RowPlan,
    key: string,
    proof: Readonly<Record<string, unknown>>,
    stillSo: (() => Promise<boolean>) | null,
    run?: string,
  ) => Promise<{ readonly books: boolean }>;
  readonly postsBy: (view: RequestRuntimeView, rule: RowRule) => boolean;
  readonly limitsNow: LimitsOf;
}

/** The key of one row of a form: the same form never books it twice. */
const rowKeyOf = (requestKey: string, thing: string, key: string) =>
  openedRecordKey(requestKey, `row ${thing} ${key}`);
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
/** Of many rows each says it once, for all of them. */
const NOTHING_DONE = / Nothing was (?:done|matched|changed|booked)\.$/u;
const short = (sentence: string) => sentence.replace(NOTHING_DONE, '');

export function rowsAtOnce(options: RowsAtOnceOptions): {
  readonly engine: StepEngine;
  readonly itself: BookRowsItself;
} {
  const { pool, rowsOf, rulesOf, sourceOf, hostOf, mayRule, mayThing } =
    options;

  /** The rules that fit rows, by the sort of row: those of the list it is pressed on,
   * or of all where that is the list of all rows, or none (null). */
  const meantOn = (view: RequestRuntimeView, on: Pressed | null) => {
    const only =
      on === null || on.sourceId === ROW_FITS_SOURCE
        ? null
        : on.sourceId === undefined
          ? on.entityId
          : sourceOf(view, on.sourceId)?.carries?.thing;
    const things = new Map<string, RowRule[]>();
    for (const rule of rulesOf(view)) {
      const thing = sourceOf(view, rule.sourceId)?.carries?.thing;
      if (!thing || !fitsRows(rule) || (only !== null && only !== thing))
        continue;
      things.set(thing, [...(things.get(thing) ?? []), rule]);
    }
    return things;
  };

  /** Every row of these lists, or one row alone, beside the rules. */
  const look = async (
    view: RequestRuntimeView,
    company: string,
    on: Pressed | null,
    one: { readonly thing: string; readonly key: string } | null = null,
  ): Promise<Looked> => {
    const ready: Ready[] = [];
    const left: Left[] = [];
    const unread: string[] = [];
    const notes: string[] = [];
    let none = 0;
    for (const [thing, rules] of meantOn(view, on)) {
      if (one && one.thing !== thing) continue;
      const sources = [...new Set(rules.map((rule) => rule.sourceId))].map(
        (id) => sourceOf(view, id)!,
      );
      const labels = sources.map(({ label }) => `“${label}”`).join(' and ');
      if (!(await mayThing(view, thing, company))) {
        unread.push(`${labels}: you may not book its rows here.`);
        continue;
      }
      const host = hostOf(thing);
      // ---- The rows, as each list shows them -------------------------------
      const reads = new Map<string, Map<string, RowRead>>();
      let whole = true;
      for (const source of sources) {
        const { day, done } = source.carries!;
        const seen = await rowsOf(view, {
          sourceId: source.sourceId,
          company,
          ...(one
            ? { rowIds: [one.key] }
            : day && {
                among: {
                  dayColumnId: day.columnId,
                  to: LAST_DAY,
                  ...(done && {
                    but: { columnId: done.columnId, value: done.value },
                  }),
                },
              }),
          most: ROWS_LOOKED_THROUGH,
        }).catch((error: unknown) => {
          if (isTooMany(error)) return undefined;
          throw error;
        });
        const kept = seen && readsKept(source, rules, seen.withheld);
        if (!seen || seen.more || seen.leftOut || kept) {
          unread.push(
            seen === undefined || seen?.more
              ? `“${source.label}” holds more rows than can be read at once, so nothing of it was looked at.`
              : `“${source.label}” is not shown to you whole${kept ? ': one of its rules goes by a column that is kept from you' : ''}, so nothing of it was looked at.`,
          );
          whole = false;
          break;
        }
        for (const { rowId, values } of seen.rows) {
          const own = reads.get(rowId) ?? new Map<string, RowRead>();
          reads.set(rowId, own);
          own.set(source.sourceId, readRow(source, rowId, values));
        }
      }
      if (!whole) continue;
      const openRows = [...reads].filter(([, own]) =>
        [...own.values()].every(({ done }) => !done),
      );
      // ---- Which rule is meant ------------------------------------------------
      const made = await madeOfRows(
        pool,
        view,
        company,
        thing,
        openRows.map(([key]) => key),
      );
      const meant: { row: RowRead; rule: RowRule; misses: unknown }[] = [];
      for (const [key, own] of openRows) {
        const before = made.get(key);
        // What stands made of it already is done by the rules that make such a one.
        const still = rules.filter(
          ({ make }) => !before?.stands.includes(make.entityId),
        );
        if (!still.length) continue;
        const { all, fit } = judged(still, ({ sourceId: id }) => own.get(id));
        const first = own.values().next().value!;
        const nameOf = (id: string) =>
          `“${rules.find(({ ruleId }) => ruleId === id)!.label}”`;
        switch (fit.fits) {
          case 'none':
            none += 1;
            break;
          case 'almost':
            left.push({
              row: first,
              why: `${fit.guesses
                .map(
                  ({ ruleId, miss }) =>
                    `${nameOf(ruleId)} almost fits: ${miss}`,
                )
                .join('; ')}.`,
            });
            break;
          case 'several':
            left.push({
              row: first,
              why: `${String(fit.ruleIds.length)} of your rules fit: ${fit.ruleIds.map(nameOf).join(', ')}.`,
            });
            break;
          case 'one': {
            const rule = rules.find(({ ruleId }) => ruleId === fit.ruleId)!;
            const row = own.get(rule.sourceId)!;
            if (before)
              left.push({
                row,
                why: before.stands.length
                  ? 'Something was made of it already, so a person looks at it.'
                  : 'What a rule or a person made of it was undone, so a person books it.',
              });
            else meant.push({ row, rule, misses: all });
          }
        }
      }
      // The oldest first: what a later one is worked out from is booked then.
      meant.sort((a, b) =>
        `${a.row.day ?? ''} ${a.row.key}` < `${b.row.day ?? ''} ${b.row.key}`
          ? -1
          : 1,
      );
      // ---- The other rows of the same rule --------------------------------------
      const fitting = new Map<string, readonly Fitting[]>();
      const fittingOf = (
        rule: RowRule,
        among: 'open' | 'all',
        rows: readonly RowRead[],
      ) => {
        const known = fitting.get(`${among} ${rule.ruleId}`);
        if (known) return known;
        const found = rows
          .flatMap((row) => fittingRow(rule, row) ?? [])
          .sort((a, b) =>
            `${a.day ?? ''} ${a.key}` < `${b.day ?? ''} ${b.key}` ? -1 : 1,
          );
        fitting.set(`${among} ${rule.ruleId}`, found);
        return found;
      };
      /** Also those that are done, over the weeks and months that are asked for. */
      const every = new Map<string, Promise<readonly RowRead[] | null>>();
      const everyOf = (source: ProvidedSource) => {
        const known = every.get(source.sourceId);
        if (known) return known;
        const days = meant.flatMap(({ row, rule }) =>
          rule.once && row.day !== null && rule.sourceId === source.sourceId
            ? [periodOf(row.day, rule.once)]
            : [],
        );
        const from = days.map((period) => period.from).sort()[0]!;
        const to = days
          .map((period) => period.to)
          .sort()
          .at(-1)!;
        const read = rowsOf(view, {
          sourceId: source.sourceId,
          company,
          among: { dayColumnId: source.carries!.day!.columnId, from, to },
          most: ROWS_LOOKED_THROUGH,
        }).then(
          (seen) =>
            !seen || seen.more || seen.leftOut
              ? null
              : seen.rows.map(({ rowId, values }) =>
                  readRow(source, rowId, values),
                ),
          (error: unknown) => {
            if (isTooMany(error)) return null;
            throw error;
          },
        );
        every.set(source.sourceId, read);
        return read;
      };
      const waitsOf = (row: RowRead, rule: RowRule) =>
        one
          ? options.waitsOne(view, company, row, rule)
          : waitsAmong(row.source, rule, row, async ({ from, to, but }) => {
              const rows = but
                ? openRows.flatMap(([, own]) => own.get(rule.sourceId) ?? [])
                : await everyOf(row.source);
              return (
                rows &&
                fittingOf(rule, but ? 'open' : 'all', rows).filter(
                  ({ key, day }) =>
                    key !== row.key &&
                    day !== null &&
                    day <= to &&
                    (from === undefined || day >= from),
                )
              );
            });
      // ---- What a rule may, and where it goes: once for all rows ----------------
      const used = [...new Set(meant.map(({ rule }) => rule))];
      const codesOf = new Map(
        used.map((rule) => [
          rule.ruleId,
          accountCodes(rule, entryBindingOf(view, rule.make.entityId)),
        ]),
      );
      const codes = [...new Set([...codesOf.values()].flat())];
      const accounts = codes.length
        ? await rowAccounts(pool, view, company, codes)
        : new Map<string, RowAccount>();
      /** Rules that make the same by the same steps need the same rights. */
      const may = new Map<string, Promise<boolean>>();
      const stops = async (rule: RowRule): Promise<string | null> => {
        const { entityId, then, lines } = rule.make;
        const key = JSON.stringify([entityId, then, lines?.relationId]);
        const asked = may.get(key) ?? mayRule(view, company, rule);
        may.set(key, asked);
        return (await asked)
          ? accountsProblem(codesOf.get(rule.ruleId)!, accounts)
          : `You may not do all that “${rule.label}” does here.`;
      };
      const free: typeof meant = [];
      for (const next of meant) {
        const { row, rule } = next;
        const why = await stops(rule);
        const [wait] = why === null ? await waitsOf(row, rule) : [];
        if (why ?? wait) left.push({ row, why: why ?? wait!.says });
        else free.push(next);
      }
      // ---- What is open and could be the row instead ---------------------------
      const asked: RowAsked[] = [];
      for (const { row, rule } of free)
        if (row.cents !== null && row.currency !== null)
          asked.push({
            key: row.key,
            day: row.day,
            cents: row.cents,
            currency: row.currency,
            words: row.words,
            on: row.day,
            goesTo: codesOf.get(rule.ruleId)!,
          });
      const beside = host?.beside && (await host.beside(view, company, asked));
      notes.push(...(beside?.notes ?? []));
      for (const { row, rule, misses } of free) {
        const why = beside?.asks.get(row.key);
        if (why) {
          left.push({ row, why });
          continue;
        }
        try {
          const plan = await options.planOf(
            view,
            company,
            row,
            rule,
            row.day,
            null,
          );
          const starts = await options.remembered(view, company, plan);
          ready.push({
            row,
            rule,
            plan,
            starts,
            digest: canonicalizeAndHash({
              plan: options.digestOfPlan(plan),
              row: row.values,
              starts,
            }).contentHash,
            proof: {
              row: row.values,
              fits: 'one',
              rules: misses,
              figures: plan.figures.map((figure) => ({
                ...figure,
                cents: figure.cents.toString(),
              })),
              waits: [],
              exact: { others: 0, ...beside?.seen },
            },
            asksAPerson:
              beside?.alone.get(row.key) ??
              (Object.keys(starts).length
                ? 'A field starts from what was chosen before, and a person reads that.'
                : null),
          });
        } catch (error) {
          const refusal = rowRefusal(error);
          if (!refusal) throw error;
          left.push({
            row,
            why: short(refusal.sentence ?? 'It cannot be worked out.'),
          });
        }
      }
    }
    left.sort((a, b) => ((a.row.day ?? '') < (b.row.day ?? '') ? -1 : 1));
    return { ready, left, none, unread, notes };
  };

  /** Books one row that was looked at, if it is still exactly that. */
  const bookOne = (
    view: RequestRuntimeView,
    company: string,
    requestKey: string,
    { row, plan, digest, proof }: Ready,
    run?: string,
  ) =>
    options.make(
      view,
      company,
      row,
      plan,
      rowKeyOf(requestKey, row.thing, row.key),
      proof,
      async () => {
        const again = await look(view, company, null, row);
        const [now] = again.ready;
        if (now) return now.digest === digest;
        const [why] = again.left;
        if (why) throw new RowRefusal('refused', why.why);
        return false;
      },
      run,
    );

  /** A row as a person knows it: "2026-04-02 RENT UNIT 4, -850.00 CAD". */
  const amountOf = ({ cents, currency }: RowRead) =>
    cents === null || currency === null
      ? ''
      : `${cents < 0n ? '-' : ''}${shownCents(cents, placesOf(currency)!)} ${currency}`;
  const nameOf = (row: RowRead) =>
    [[row.day, wordsOf(row)].filter(Boolean).join(' '), amountOf(row)]
      .filter(Boolean)
      .join(', ');

  const goesTo = (view: RequestRuntimeView, { rule, plan, row }: Ready) => {
    const { lines } = rule.make;
    const binding = entryBindingOf(view, rule.make.entityId);
    if (!lines || !binding) return typeLabel(view, rule.make.entityId);
    return plan.lines
      .slice(lines.whole ? 1 : 0)
      .map(
        ({ cents, fields }) =>
          `${shownCents(cents, placesOf(row.currency)!)} to ${fields[binding.roles.account!] ?? ''}`,
      )
      .join(', ');
  };
  const leftParts = (
    left: readonly Left[],
    title: string,
  ): readonly StepPart[] =>
    left.length
      ? [
          {
            kind: 'table',
            title,
            columns: [
              { label: 'Day' },
              { label: 'What' },
              { label: 'Amount', figures: true },
              { label: 'Why' },
            ],
            rows: left
              .slice(0, LEFT_SHOWN)
              .map(({ row, why }) => [
                row.day ?? '',
                wordsOf(row),
                amountOf(row),
                why,
              ]),
          },
        ]
      : [];
  const told = ({ left, none, unread, notes }: Looked): readonly string[] => [
    ...(left.length > LEFT_SHOWN
      ? [
          `${String(left.length - LEFT_SHOWN)} more rows are left and are not shown here.`,
        ]
      : []),
    ...(none
      ? [`${String(none)} ${none === 1 ? 'row fits' : 'rows fit'} no rule.`]
      : []),
    ...unread,
    ...notes,
  ];

  const engine: StepEngine = {
    kind: 'bookByRules',
    may: async (view, on) => {
      const { company } = on;
      if (!company) return false;
      for (const [thing, rules] of meantOn(view, on))
        if (await mayThing(view, thing, company))
          for (const rule of rules)
            if (await mayRule(view, company, rule)) return true;
      return false;
    },
    did: async (view, { company }, requestKey) => {
      if (!company) return null;
      const mine = (await makesOf(pool, view, company, null, null)).filter(
        ({ make, thing, row }) =>
          make ===
          openedRecordKey(rowKeyOf(requestKey, thing, row), 'row make'),
      );
      return mine.length
        ? {
            kind: 'done',
            says: [bookedWords(mine.length)],
            more: 'What it left stands on the lists as before. Press again to look at it.',
          }
        : null;
    },
    read: async (view, on: StepThing, _answers, { filled }) => {
      const { company } = on;
      if (!company) return refused('unavailable');
      if (!filled) return { kind: 'ask', parts: [], starts: {}, problem: null };
      const seen = await look(view, company, on);
      const now = seen.ready.slice(0, ROWS_AT_ONCE);
      const later = seen.ready.length - now.length;
      if (!now.length)
        return seen.left.length || seen.unread.length
          ? {
              ...refused(
                'refused',
                'There is no row that the rules know for sure. Nothing was done.',
              ),
              parts: [
                ...leftParts(seen.left, 'It leaves these to you'),
                ...(told(seen).length
                  ? [{ kind: 'follows' as const, sentences: told(seen) }]
                  : []),
              ],
            }
          : {
              kind: 'nothing',
              says: `No row fits a rule${seen.none ? `: ${String(seen.none)} ${seen.none === 1 ? 'is' : 'are'} not done and fit none` : ''}.`,
            };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'table',
            title: `It books ${now.length === 1 ? 'this row' : `these ${String(now.length)} rows`}`,
            columns: [
              { label: 'Day' },
              { label: 'What' },
              { label: 'Amount', figures: true },
              { label: 'Rule' },
              { label: 'Goes to' },
            ],
            rows: now.map((one) => [
              one.row.day ?? '',
              wordsOf(one.row),
              amountOf(one.row),
              one.rule.label,
              [
                goesTo(view, one),
                ...Object.values(one.starts).map(({ says }) => says),
              ].join('; '),
            ]),
          },
          ...leftParts(seen.left, 'It leaves these to you'),
          {
            kind: 'follows',
            sentences: [
              'Each row is booked by itself, and looked at once more before. One that is refused stops no other, and the answer names it.',
              ...(now.some(({ rule }) => options.postsBy(view, rule))
                ? [
                    'What is posted books the whole amount, with the tax in it. Lines of a statement are matched with it at once.',
                  ]
                : []),
              ...(later
                ? [
                    `${String(later)} more ${later === 1 ? 'fits' : 'fit'} as well. At most ${String(ROWS_AT_ONCE)} are booked with one yes; press again for the next.`,
                  ]
                : []),
              ...told(seen),
              'Each one can be undone, on the list of what was made.',
            ],
          },
        ],
        agreed: {
          company,
          rows: now.map(({ row, rule, digest }) => [
            row.thing,
            row.key,
            rule.ruleId,
            digest,
          ]),
        },
        locks: null,
        run: async ({ requestKey }) => {
          const until = performance.now() + LONGEST_MS;
          const says: string[] = [];
          let booked = 0;
          let stopped: string | undefined;
          let begun = 0;
          for (const one of now) {
            if (performance.now() > until) break;
            begun += 1;
            try {
              await bookOne(view, company, requestKey, one);
              booked += 1;
            } catch (error) {
              const why = rowRefusal(error);
              if (!why && !booked) throw error;
              if (!why) {
                stopped = `It ended at “${nameOf(one.row)}”. What was booked before that stays.`;
                break;
              }
              says.push(`${nameOf(one.row)}: ${whyWords(why)}`);
            }
          }
          const rest = later + now.length - begun;
          return {
            kind: 'done',
            says: [bookedWords(booked)],
            ...(says.length && {
              left: [
                `${String(says.length)} ${says.length === 1 ? 'was' : 'were'} not booked:`,
                ...says,
              ],
            }),
            ...(stopped && { stopped }),
            ...((rest > 0 || stopped) && {
              more: `${rest > 0 ? `${String(rest)} more ${rest === 1 ? 'fits' : 'fit'}. ` : ''}Press again to look at what is left.`,
            }),
          } satisfies StepDone;
        },
      };
    },
  };

  /** Why it would be refused in this run, found by doing all of it and undoing that. */
  const tried = async (
    view: RequestRuntimeView,
    company: string,
    { row, plan, proof }: Ready,
    run: string,
  ): Promise<string | null> => {
    try {
      const key = openedRecordKey(run, `try ${row.thing} ${row.key}`);
      await options.make(view, company, row, plan, key, proof, null, run);
      return null;
    } catch (error) {
      const why = rowRefusal(error);
      if (!why) throw error;
      return whyWords(why);
    }
  };

  const itself: BookRowsItself = async (view, company, requestKey, run) => {
    const { ready, left, unread } = await look(view, company, null);
    const waits = left.map(({ row, why }) => ({ what: nameOf(row), why }));
    const may = ready.filter(({ row, rule, asksAPerson }) => {
      const why =
        asksAPerson ??
        (rule.alone ? null : `“${rule.label}” asks a person every time.`);
      if (why) waits.push({ what: nameOf(row), why });
      return why === null;
    });
    const mine: DoneDeed[] = [];
    let booked = 0;
    for (const one of may) {
      const { row, rule } = one;
      const deed: PlannedFacts = {
        kind: options.postsBy(view, rule) ? 'moneyMoving' : 'createUpdate',
        recordTypeIds: [rule.make.entityId],
        amount:
          row.cents === null || row.currency === null
            ? null
            : { currency: row.currency, amount: sizeOf(row.cents) },
      };
      // Read anew for each: a limit that was set meanwhile holds at once.
      const no = whyNot(
        planMay(
          await options.limitsNow(view, company),
          false,
          [deed],
          [...run.done, ...mine],
          may.length,
        ),
      );
      if (no !== null) {
        waits.push({ what: nameOf(row), why: no });
        continue;
      }
      // The whole of it is tried first: what the books or the database refuse is told
      // without a deed, which would count in the limits.
      const refusedAs = await tried(view, company, one, run.runId);
      if (refusedAs !== null) {
        waits.push({ what: nameOf(row), why: refusedAs });
        continue;
      }
      await run.begins(movesOf(deed, may.length), row.key);
      // It counts from here on, whatever becomes of it.
      mine.push({
        kinds: kindsOf(deed, may.length),
        recordTypeIds: deed.recordTypeIds,
        amount: deed.amount,
        cleared: () => false,
      });
      try {
        await bookOne(view, company, requestKey, one, run.runId);
        booked += 1;
      } catch (error) {
        const why = rowRefusal(error);
        if (!why) throw error;
        waits.push({ what: nameOf(row), why: whyWords(why) });
      }
    }
    return { booked, left: waits, unread };
  };
  return {
    engine,
    // PARTS-2: the act of the button without it, so under the same part.
    itself: (view, company, ...rest) =>
      duringAct({ acts: ['bookByRules'], view, companies: [company] }, () =>
        itself(view, company, ...rest),
      ),
  };
}

const LAST_DAY = '9999-12-31';
const bookedWords = (count: number) =>
  count === 0
    ? 'Nothing was booked.'
    : count === 1
      ? 'One row is booked.'
      : `${String(count)} rows are booked.`;
const whyWords = ({ sentence, reason }: StepRefused) =>
  short(sentence ?? WHY[reason] ?? WHY.changed!);
/** What a refusal without a sentence of its own says of one row. */
const WHY: Readonly<Record<string, string>> = {
  changed: 'Something changed since you looked.',
  taken: 'Somebody did this just now.',
  notAllowed: 'You may not do all that its rule does here.',
  notFound: 'It is not there any more.',
};
