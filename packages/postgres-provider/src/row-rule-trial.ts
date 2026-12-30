/**
 * BANK-RULES-1: what a new or changed rule would have done with the rows of the
 * last 31 days, for whoever is asked to agree to it. It reads as that person and
 * books nothing, and says what it could not look at. That it was shown is noted, for a
 * rule that is to go by itself, only when all of the page is ready (`looked`).
 */
import type { Pool } from 'pg';

import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import { fitsRows, type RowRule } from '../../canonical-model/src/row-rule.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import { RowRefusal } from './row-hosts.js';
import {
  dayMoved,
  judged,
  missesOf,
  placesOf,
  readRow,
  readsKept,
  shownCents,
  splitRow,
  valueFor,
  wordsOf,
  type RowRead,
} from './row-rule-judge.js';
import {
  accountCodes,
  accountsProblem,
  type RowAccount,
  rowAccounts,
} from './row-rule-accounts.js';
import { DAYS_LOOKED_BACK, dayIn, entryBindingOf } from './row-rule-learnt.js';
import { periodOf, ROWS_LOOKED_THROUGH } from './row-rule-waits.js';

const ROWS_SHOWN = 500;
/** Each reads a balance as it stood on a day of its own. */
const BALANCES_READ = 40;

/** The rules of a change nobody agreed to yet, beside those of its design. */
export interface DraftedRules {
  readonly changed: readonly RowRule[];
  readonly all: readonly RowRule[];
  /** What they read, as the changed design has it. */
  readonly sources: readonly ProvidedSource[];
  /** What the design calls the fields, links and choices they fill in. */
  readonly labels: Readonly<Record<string, string>>;
}
export interface RuleTried {
  readonly label: string;
  /** What it comes to, a sentence each. */
  readonly says: readonly string[];
  readonly rows: readonly {
    readonly day: string;
    readonly what: string;
    readonly amount: string;
    readonly would: string;
  }[];
  /** The rule, where all of what it would have done in this company is told here: only
   * then may it go by itself there, once that is noted. */
  readonly whole: RowRule | null;
}
/** A rule that was shown whole for a company. */
export interface RuleLook {
  readonly company: string;
  readonly rule: RowRule;
}

export const rowRuleTrial = (options: {
  readonly pool: Pool;
  readonly rowsOf: SourceRowsOfRecord;
}) => ({
  /** Notes what was shown, all of it or nothing. Who may not read in one of these
   * companies what the rule makes leaves no note. */
  looked: async (
    view: RequestRuntimeView,
    looks: readonly RuleLook[],
  ): Promise<void> => {
    if (!looks.length) return;
    await withTrustedRequestTransaction(
      options.pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        for (const { company, rule } of looks)
          await client.query('SELECT platform.row_rule_looked($1,$2,$3)', [
            company,
            view.release.releaseId,
            JSON.stringify(rule),
          ]);
      },
      'read committed',
    );
  },
  tries: async (
    view: RequestRuntimeView,
    company: string,
    { changed, all, sources, labels }: DraftedRules,
  ): Promise<readonly RuleTried[]> => {
    const { pool } = options;
    const today = await dayIn(pool, view, company);
    const from = dayMoved(today, 1 - DAYS_LOOKED_BACK);
    const sourceOf = (id: string) => sources.find((one) => one.sourceId === id);
    // A rule may be the first over its source, which is then in no list yet.
    const rowsOf: SourceRowsOfRecord = (asker, asked) => {
      const proposed = sourceOf(asked.sourceId);
      return options.rowsOf(asker, { ...asked, ...(proposed && { proposed }) });
    };
    const tried: RuleTried[] = [];
    let balances = BALANCES_READ;
    for (const rule of changed) {
      const { label } = rule;
      const nothing = (sentence: string) =>
        tried.push({ label, says: [sentence], rows: [], whole: null });
      const source = sourceOf(rule.sourceId);
      if (!source?.carries) {
        nothing('Its rows cannot be looked at.');
        continue;
      }
      const { called, day } = source.carries;
      if (!fitsRows(rule)) {
        nothing(
          `It fits no ${called} by itself: a person takes it at a ${called}. So there is nothing it would have done.`,
        );
        continue;
      }
      // What fits "once" counts the whole week or month the first day lies in.
      const since = rule.once ? periodOf(from, rule.once).from : from;
      const seen = await rowsOf(view, {
        sourceId: rule.sourceId,
        company,
        ...(day && {
          among: { dayColumnId: day.columnId, from: since, to: today },
        }),
        most: ROWS_LOOKED_THROUGH,
      }).catch(() => undefined);
      if (!seen) {
        nothing(
          seen === null
            ? `The rows of “${source.label}” are not shown to you, so it is not said what it would have done.`
            : `The rows of “${source.label}” could not be looked at, or there are none before this change is live.`,
        );
        continue;
      }
      const read = seen.rows.map(({ rowId, values }) =>
        readRow(source, rowId, values),
      );
      const rows = read.filter(
        (row) => !day || (row.day !== null && row.day >= from),
      );
      const fitting = read.filter((row) => !missesOf(rule, row).length);
      const { thing } = source.carries;
      const others = all.filter(
        (one) =>
          one.ruleId !== rule.ruleId &&
          sourceOf(one.sourceId)?.carries?.thing === thing,
      );
      // The same rows as another list shows them, where that has a rule too.
      const elsewhere = new Map<string, ReadonlyMap<string, RowRead>>();
      /** Of those of another list it is not known which fit too. */
      const untold: string[] = [];
      const own = fitting.filter((row) => rows.includes(row));
      for (const id of new Set(others.map(({ sourceId }) => sourceId))) {
        if (id === rule.sourceId || !own.length) continue;
        const of = sourceOf(id)!;
        const there = await rowsOf(view, {
          sourceId: id,
          company,
          rowIds: own.map(({ key }) => key),
          most: own.length,
        }).catch(() => null);
        if (!there || there.leftOut || readsKept(of, others, there.withheld))
          untold.push(of.label);
        elsewhere.set(
          id,
          new Map(
            (there?.rows ?? []).map(({ rowId, values }) => [
              rowId,
              readRow(of, rowId, values),
            ]),
          ),
        );
      }
      const binding = entryBindingOf(view, rule.make.entityId);
      const accounts = await accountsOf(pool, view, company, rule, binding);
      const partsOf = async (row: RowRead): Promise<string> => {
        const { lines } = rule.make;
        if (!lines)
          try {
            return `It would make one${rule.make.fields
              .flatMap(({ fieldId, value }, at) => {
                const found = valueFor(row, value, row.day, rule.label);
                return found === null
                  ? []
                  : [
                      `${at ? ', ' : ': '}${labels[fieldId] ?? 'a field'} “${labels[found] ?? (UUID.test(found) ? 'the record that the rule names' : found)}”`,
                    ];
              })
              .join('')}.`;
          } catch (error) {
            if (error instanceof RowRefusal)
              return `It would make nothing: ${error.message}`;
            throw error;
          }
        if (lines.parts.some(({ take }) => take.kind === 'rate')) {
          if (balances === 0)
            return 'It would book it; its parts are worked out from a balance at the row.';
          balances -= 1;
        }
        try {
          const split = await splitRow(
            { rowsOf, sourceOf },
            view,
            company,
            row,
            lines.parts,
            row.day,
          );
          const places = placesOf(row.currency)!;
          return `It would book ${lines.parts
            .map(
              ({ fields }, at) =>
                `${shownCents(split.parts[at]!, places)} to ${fields.flatMap(({ value }) => (value.from === 'fixed' ? [accounts.named(value.value)] : [])).join(' ')}`,
            )
            .join(
              ', ',
            )}.${accounts.problem ? ` The books would refuse it: ${accounts.problem}` : ''}`;
        } catch (error) {
          if (error instanceof RowRefusal)
            return `It would book nothing: ${error.message}`;
          throw error;
        }
      };
      const told: RuleTried['rows'][number][] = [];
      let [fits, almost, more] = [0, 0, 0];
      for (const row of rows) {
        const misses = missesOf(rule, row);
        if (misses.length > 1 || (misses.length === 1 && !worthTelling(rule)))
          continue;
        if (misses.length) almost += 1;
        else fits += 1;
        if (told.length === ROWS_SHOWN) {
          more += 1;
          continue;
        }
        const words: string[] = [];
        if (misses.length) words.push(`Almost fits: ${misses[0]!}.`);
        else {
          words.push(await partsOf(row));
          const too = judged(others, ({ sourceId }) =>
            sourceId === rule.sourceId
              ? row
              : elsewhere.get(sourceId)?.get(row.key),
          ).all.filter((one) => !one.misses.length);
          if (too.length)
            words.push(
              `Another rule fits it too, so a person is asked: ${too.map((one) => `“${one.label}”`).join(', ')}.`,
            );
          if (rule.once && row.day !== null) {
            const period = periodOf(row.day, rule.once);
            if (
              fitting.some(
                (one) =>
                  one !== row &&
                  one.day !== null &&
                  one.day >= period.from &&
                  one.day <= period.to,
              )
            )
              words.push(
                `It fits another one in the same ${rule.once} too, so a person is asked.`,
              );
          }
          if (row.done) words.push('It is done already.');
        }
        told.push({
          day: row.day ?? '',
          what: wordsOf(row),
          amount:
            row.cents === null
              ? ''
              : `${row.cents < 0n ? '-' : ''}${shownCents(row.cents, placesOf(row.currency)!)} ${row.currency!}`,
          would: words.join(' '),
        });
      }
      /** A rule of this list goes by something that is kept from this person. */
      const kept = readsKept(source, [rule, ...others], seen.withheld);
      // Seen whole, every row that it fits is shown, and every account can be booked
      // on: only then may this very rule go by itself in this company.
      const stops =
        seen.more ||
        seen.leftOut ||
        kept ||
        untold.length > 0 ||
        accounts.problem !== null
          ? 'not all of it could be looked at or booked'
          : more
            ? 'not every row that it fits is shown here'
            : !rows.length
              ? 'there is no row yet to look at'
              : null;
      const largest = fitting
        .filter((row) => rows.includes(row) && row.cents !== null)
        .sort((a, b) => (size(a) > size(b) ? -1 : 1))[0];
      tried.push({
        label,
        says: [
          `${day ? `Of ${String(rows.length)} ${rows.length === 1 ? called : `rows`} from ${from} to ${today}` : `Of ${String(rows.length)} rows; they have no day, so all were looked at`}, it fits ${String(fits)}${almost ? ` and almost fits ${String(almost)}` : ''}. Nothing was done by looking.`,
          ...(rule.amount?.is === 'atMost' && largest
            ? [
                `The largest amount it would have booked is ${shownCents(largest.cents!, placesOf(largest.currency)!)} ${largest.currency!}.`,
              ]
            : []),
          ...(accounts.problem ? [accounts.problem] : []),
          ...(rule.alone
            ? [
                stops === null
                  ? 'Once this is agreed to, the rule may go by itself in this company, for what is exact alone.'
                  : `In this company the rule does not go by itself, because ${stops}. A person is asked.`,
              ]
            : []),
          ...(untold.length
            ? [
                `The rows of ${untold.map((one) => `“${one}”`).join(', ')} could not all be looked at, so a rule of that list may fit too.`,
              ]
            : []),
          ...(more ? [`${String(more)} more are not shown here.`] : []),
          ...(seen.more
            ? [
                `There are more than ${String(ROWS_LOOKED_THROUGH)} rows, and only so many were looked at.`,
              ]
            : []),
          ...(seen.leftOut || kept
            ? [
                'Something of these rows is not shown to you, so it may fit others too.',
              ]
            : []),
        ],
        rows: told,
        whole: rule.alone && stops === null ? rule : null,
      });
    }
    return tried;
  },
});

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
/** The accounts a rule names, by name, and what stands in the way of booking on
 * them here. */
async function accountsOf(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  rule: RowRule,
  binding: ReturnType<typeof entryBindingOf>,
): Promise<{
  readonly named: (code: string) => string;
  readonly problem: string | null;
}> {
  const codes = accountCodes(rule, binding);
  const found = codes.length
    ? await rowAccounts(pool, view, company, codes)
    : new Map<string, RowAccount>();
  return {
    named: (code) => {
      const label = found?.get(code)?.label;
      return label ? `${code} ${label}` : code;
    },
    problem: accountsProblem(codes, found),
  };
}

const size = ({ cents }: RowRead): bigint =>
  cents === null ? 0n : cents < 0n ? -cents : cents;
/** Where a rule has one part alone, every other row misses "one thing". */
const worthTelling = ({ direction, amount, when }: RowRule): boolean =>
  [direction, amount, ...(when?.kind === 'all' ? when.terms : [when])].filter(
    Boolean,
  ).length > 1;
