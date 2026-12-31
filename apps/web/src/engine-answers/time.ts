import {
  hours,
  wallDay,
  wallTime,
  type TimeEntryRowView,
} from '../../../../packages/runtime/src/time-words.js';
import {
  TIME_VERSION_WORDS,
  timeSpanWords,
  type CorrectedEntryView,
} from '../../../../packages/runtime/src/time-words.js';
import {
  CORRECTED_COLUMNS,
  CORRECTED_SOURCE,
  PAY_RATE_COLUMNS,
  PAY_RATES_SOURCE,
  TIME_COLUMNS,
  TIME_RULE_COLUMNS,
  TIME_SOURCE,
} from '../../../../packages/canonical-model/src/time-entries-source.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import type { PayRateRowView } from '../time-clock.js';
import { named, notTold, row, withheldOf } from './rows.js';

const at = (instant: string, zone: string | null) =>
  `${wallDay(instant, zone)} ${wallTime(instant, zone)}`;
/** TIME-CLOCK §6.3: the time recorded on this record; `null`: it could not be
 * read. The hours are told to who may read time, with or without its cost. */
export function timeAnswers(
  entries: readonly TimeEntryRowView[] | null,
  /** CLOCK-FIX-1: what was put right. */
  put: {
    readonly corrected?: readonly CorrectedEntryView[];
    /** TIME-RULES-1: what was asked, and an answer, in the company's words;
     * absent where the clock asks nothing. */
    readonly words?: {
      readonly asked: (about: string) => string;
      readonly answer: (about: string, value: string) => string;
    };
  } = {},
): readonly RecordPartAnswer[] {
  const base = { source: TIME_SOURCE, columns: named(TIME_COLUMNS) };
  if (entries === null)
    return [{ ...base, rows: [], say: ['Time could not be read. Try again.'] }];
  const corrected = put.corrected ?? [];
  const told =
    put.words !== undefined ||
    entries.some(
      (one) => one.breakSeconds || one.owed || one.said || one.approved,
    );
  const columns = [...TIME_COLUMNS, ...(told ? TIME_RULE_COLUMNS : [])];
  const asked = (about: string) => put.words?.asked(about) ?? about;
  const rules = (one: TimeEntryRowView) => [
    [
      one.breakSeconds ? hours(one.breakSeconds) : '',
      one.onBreakSince
        ? `on a break since ${wallTime(one.onBreakSince, one.zone)}`
        : '',
      one.breakBack ? 'counted as worked' : '',
    ]
      .filter(Boolean)
      .join(', '),
    Object.entries(one.said ?? {})
      .map(
        ([about, value]) =>
          `${asked(about)}: ${put.words?.answer(about, value) ?? value}`,
      )
      .join(' · '),
    (one.owed ?? []).map(asked).join(' · '),
    one.approved ? `${one.approved.by}, ${at(one.approved.at, one.zone)}` : '',
  ];
  return [
    {
      ...base,
      columns: named(columns),
      rows: entries.map((one) => {
        const from = wallTime(one.startedAt, one.zone);
        const nextDay =
          one.endedAt &&
          wallDay(one.endedAt, one.zone) !== wallDay(one.startedAt, one.zone);
        return {
          ...row(columns, one.entryId, [
            one.personName,
            one.workDay,
            { text: from, value: one.startedAt },
            one.endedAt
              ? {
                  text: `${wallTime(one.endedAt, one.zone)}${nextDay ? ' +1 day' : ''}`,
                  value: one.endedAt,
                }
              : '',
            one.seconds === null ? '' : hours(one.seconds),
            one.state === 'open' ? `Open since ${from}` : 'Closed',
            one.marks.join(' · '),
            one.note ?? '',
            ...(told ? rules(one) : []),
          ]),
          called: `${one.personName}, ${one.workDay}`,
        };
      }),
      say: entries.length ? [] : ['No time recorded yet.'],
    },
    ...(corrected.length
      ? [
          {
            source: CORRECTED_SOURCE,
            columns: named(CORRECTED_COLUMNS),
            caption:
              corrected.length === 1
                ? '1 entry was corrected, added or removed'
                : `${String(corrected.length)} entries were corrected, added or removed`,
            rows: corrected.flatMap((entry) =>
              entry.revisions.map((one, k) =>
                row(
                  CORRECTED_COLUMNS,
                  `${entry.entryId}:${String(one.revision)}`,
                  [
                    k ? '' : entry.personName,
                    TIME_VERSION_WORDS[one.cause],
                    one.cause === 'void'
                      ? 'Removed; it counts nowhere any more'
                      : `${timeSpanWords(
                          one.startedAt,
                          one.endedAt,
                          one.zone,
                          one.seconds,
                        )}${one.breakSeconds ? `, without a break of ${hours(one.breakSeconds)}` : one.breakBack ? ', its break counted' : ''}`,
                    one.by,
                    { text: at(one.at, one.zone), value: one.at },
                    one.reason ?? '',
                  ],
                ),
              ),
            ),
            say: [],
          },
        ]
      : []),
  ];
}

const PAY_RATE_STATES = {
  inForce: 'In force',
  later: 'Not yet in force',
  earlier: 'Earlier rate',
  corrected: 'Replaced by a correction',
} as const;
/** LABOUR-COST-2: the pay rates of the company, closed until their holder opens
 * them; `null`: they could not be read. */
export function payRatesAnswer(
  rates: readonly PayRateRowView[] | null | 'withheld',
): RecordPartAnswer {
  if (rates === 'withheld') return notTold(PAY_RATES_SOURCE, 'withheld');
  const base = { source: PAY_RATES_SOURCE, columns: named(PAY_RATE_COLUMNS) };
  if (rates === null)
    return {
      ...base,
      rows: [],
      say: ['Pay rates could not be read. Try again.'],
    };
  // MADE-COST-1: a column more only where a rate is for work.
  const forWork = rates.some(
    ({ matches, workerRecordId }) => matches || workerRecordId === null,
  );
  return {
    ...base,
    folded: `Show ${rates.length === 1 ? '1 pay rate' : `${String(rates.length)} pay rates`} in this company`,
    rows: rates.map((one) =>
      row(PAY_RATE_COLUMNS, one.lineId, [
        one.personName ??
          (one.workerRecordId === null
            ? 'Whoever does it'
            : 'Name not shown to you'),
        forWork ? (one.about ?? 'All work') : null,
        { text: one.effectiveFrom, value: one.effectiveFrom },
        { text: one.rate, value: one.rate },
        one.currency,
        one.addedBy,
        PAY_RATE_STATES[one.state],
      ]),
    ),
    say: rates.length
      ? []
      : ['No pay rate has been added in this company yet.'],
  };
}

registerEngineSourceReader({
  provider: 'northstar.time',
  recordSources: [TIME_SOURCE, CORRECTED_SOURCE, PAY_RATES_SOURCE],
  // The page reads the entries with the record: its Tasks need them too.
  record: ({ beside, company }, wants) => {
    const payRates = beside.payRates as
      | { readonly rows: readonly PayRateRowView[] | null }
      | 'withheld'
      | undefined;
    const rates = payRates
      ? [payRatesAnswer(payRates === 'withheld' ? payRates : payRates.rows)]
      : [];
    if (beside.timeWithheld)
      return Promise.resolve([
        ...rates,
        ...(company === null
          ? []
          : withheldOf([TIME_SOURCE, CORRECTED_SOURCE], wants)),
      ]);
    const entries = beside.timeEntries as
      | (Parameters<typeof timeAnswers>[1] & {
          readonly rows: Parameters<typeof timeAnswers>[0];
        })
      | undefined;
    return Promise.resolve([
      ...(entries ? timeAnswers(entries.rows, entries) : []),
      ...rates,
    ]);
  },
});
