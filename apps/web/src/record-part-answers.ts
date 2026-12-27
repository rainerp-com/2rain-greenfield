import { OVER_BILLED_UNSEEN } from '../../../packages/customization/src/rate-price-words.js';
import {
  hours,
  wallDay,
  wallTime,
  type TimeEntryRowView,
} from './time-clock.js';
import {
  TIME_VERSION_WORDS,
  timeSpanWords,
  type CorrectedEntryView,
} from './time-correction.js';
import { billedSoFar } from '../../../packages/canonical-model/src/bill-share.js';
import {
  dueNote,
  type ChargesSoFar,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import {
  CHARGE_COLUMNS,
  CHARGE_SOURCE,
  OVER_BILLED_COLUMNS,
  OVER_BILLED_SOURCE,
  SHARES_COLUMNS,
  SHARES_SOURCE,
} from '../../../packages/canonical-model/src/charge-source.js';
import {
  CORRECTED_COLUMNS,
  CORRECTED_SOURCE,
  TIME_COLUMNS,
  TIME_SOURCE,
} from '../../../packages/canonical-model/src/time-entries-source.js';
import type { LineShares } from '../../../packages/postgres-provider/src/billed-shares-read.js';
import {
  CHANGES_COLUMNS,
  CHANGES_SOURCE,
} from '../../../packages/canonical-model/src/change-history-source.js';
import type { RecordChanges } from '../../../packages/canonical-model/src/change-history.js';
import type { DueAnswer } from '../../../packages/canonical-model/src/due-again.js';
import {
  DUE_COLUMNS,
  DUE_SOURCE,
} from '../../../packages/canonical-model/src/due-again-source.js';
import {
  STILL_HAS_COLUMNS,
  STILL_HAS_SOURCE,
  WHERE_COLUMNS,
  WHERE_SOURCE,
  WHO_HAS_COLUMNS,
  WHO_HAS_SOURCE,
} from '../../../packages/canonical-model/src/has-now-source.js';
import {
  hasWords,
  waitingWords,
  whoHasWords,
  type HasNowLine,
  type HasNowPanel,
} from '../../../packages/canonical-model/src/has-now-words.js';
import {
  HELD_IN_PART_COLUMNS,
  HELD_IN_PART_SOURCE,
  ORDERED_FOR_COLUMNS,
  ORDERED_FOR_SOURCE,
  WITHOUT_ITEM_COLUMNS,
  WITHOUT_ITEM_SOURCE,
} from '../../../packages/canonical-model/src/ordered-for-source.js';
import {
  heldInPartSentence,
  withoutItemSentence,
  type HeldInPart,
  type RecordSupply,
} from '../../../packages/canonical-model/src/ordered-for.js';
import type {
  PartCell,
  PartWay,
  RecordPartAnswer,
} from '../../../packages/canonical-model/src/record-parts.js';
import { DUE_REFUSALS, dueWords } from './due-again.js';
import { count, ORDER_FOR, orderForValue, supplyWords } from './ordered-for.js';
import { CHANGES_PARAMETER, type ChangeWords } from './record-changes.js';

/**
 * RECORD-PARTS-1: what each engine's own answer about one record says, as rows
 * and sentences of the shared catalogue. The words and figures are the
 * engine's; nothing here decides what a person may read, and nothing after
 * this knows which engine it was.
 */
type Cells = readonly (PartCell | string | null | undefined)[];
type Columns = RecordPartAnswer['columns'];

/** One row, its cells in the order of the columns; an absent cell is null. */
const row = (
  columns: Columns,
  rowId: string,
  cells: Cells,
  say?: readonly string[],
): RecordPartAnswer['rows'][number] => ({
  rowId,
  cells: Object.fromEntries(
    columns.flatMap(({ columnId }, at) => {
      const cell = cells[at];
      return cell === null || cell === undefined
        ? []
        : [[columnId, typeof cell === 'string' ? { text: cell } : cell]];
    }),
  ),
  ...(say?.length && { say }),
});
const named = (columns: readonly { columnId: string; label: string }[]) =>
  columns.map(({ columnId, label }) => ({ columnId, label }));

/** SERVICE-DUE-1: what is due on this record, or about it. */
export function dueAnswer(due: DueAnswer, own: string): RecordPartAnswer {
  const base = { source: DUE_SOURCE, columns: named(DUE_COLUMNS), rows: [] };
  if (due.kind !== 'due')
    return {
      ...base,
      say: [
        due.kind === 'unavailable'
          ? 'Not shown: you may not open every list this is worked out from.'
          : DUE_REFUSALS[due.kind],
      ],
    };
  const link = (entityId: string, recordId: string, title: string) => ({
    text: title || 'Open',
    record: { entityId, recordId },
  });
  return {
    ...base,
    ...(due.rows.length && { caption: `Worked out for ${due.today}` }),
    rows: due.rows.map((one, at) => {
      const words = dueWords(one);
      return row(
        DUE_COLUMNS,
        `${one.record.id}/${String(at)}`,
        [
          one.label,
          one.record.id === own
            ? null
            : link(one.record.entityId, one.record.id, one.title),
          one.about && one.about.id !== own
            ? link(one.about.entityId, one.about.id, one.about.title)
            : null,
          words.status,
          words.next,
          words.last,
          one.open
            ? link(one.open.entityId, one.open.id, one.open.title)
            : { text: '' },
        ],
        words.notes,
      );
    }),
    say: [
      ...(due.rows.length ? [] : ['Nothing is due again on this record.']),
      ...(due.more
        ? [
            `${String(due.more)} more are not on this page. Finish or narrow what is shown to see them.`,
          ]
        : []),
      ...(due.withheld
        ? [
            `${String(due.withheld)} other kinds of due work are not shown: you may not open every list they are worked out from.`,
          ]
        : []),
    ],
  };
}

/** HISTORY-1: who changed what on this record, newest first. */
export function changesAnswer(
  changes: RecordChanges | 'withheld',
  wordsOf: (found: RecordChanges) => ChangeWords,
  all: boolean,
): RecordPartAnswer {
  const base = {
    source: CHANGES_SOURCE,
    columns: named(CHANGES_COLUMNS),
    rows: [],
  };
  if (changes === 'withheld')
    return {
      ...base,
      say: [
        'Not shown: you may not read all this rests on, or it could not be read just now.',
      ],
    };
  const { rows, notes } = wordsOf(changes);
  return {
    ...base,
    rows: rows.map(({ at, cells }, k) =>
      row(CHANGES_COLUMNS, `${at}/${String(k)}`, cells),
    ),
    say: [
      ...notes,
      ...(changes.older && all
        ? ['There are older changes than the ones listed here.']
        : []),
    ],
    ...(changes.older &&
      !all && {
        ways: [
          {
            label: 'Show older changes',
            opens: 'thisPage' as const,
            with: { [CHANGES_PARAMETER]: 'all' },
          },
        ],
      }),
  };
}

/** HAS-NOW-1: who has this record, what it still has, and where it is. */
export function custodyAnswers(now: HasNowPanel): readonly RecordPartAnswer[] {
  const name = (line: HasNowLine, text: string): PartCell => ({
    text,
    ...(line.other && {
      record: { entityId: line.other.entityId, recordId: line.other.recordId },
    }),
  });
  const key = (line: HasNowLine, at: number) =>
    `${line.other?.recordId ?? 'unnamed'}/${String(at)}`;
  const waiting = waitingWords(now.waiting);
  return [
    ...(now.place
      ? [
          {
            source: WHERE_SOURCE,
            columns: named(WHERE_COLUMNS),
            rows: [row(WHERE_COLUMNS, 'place', [now.place])],
            say: [],
          },
        ]
      : []),
    ...(now.who.length
      ? [
          {
            source: WHO_HAS_SOURCE,
            columns: named(WHO_HAS_COLUMNS),
            rows: now.who.map((line, at) => {
              const words = whoHasWords(line);
              return row(WHO_HAS_COLUMNS, key(line, at), [
                name(line, words.name),
                words.rest,
                line.since,
                line.until,
              ]);
            }),
            say: waiting ? [waiting] : [],
          },
        ]
      : []),
    ...(now.has.length
      ? [
          {
            source: STILL_HAS_SOURCE,
            columns: named(STILL_HAS_COLUMNS),
            rows: now.has.map((line, at) => {
              const words = hasWords(line);
              return row(STILL_HAS_COLUMNS, key(line, at), [
                name(line, words.name),
                words.rest,
                line.line,
                line.since,
                line.until,
              ]);
            }),
            say: [],
          },
        ]
      : []),
  ];
}

/** PART-FOR-JOB-1: what was ordered for this record's lines, what is here for
 * them, and the ways to order the rest or to let a hold go. */
export function orderedForAnswer(
  supply: RecordSupply,
  record: { readonly entityId: string; readonly recordId: string },
): RecordPartAnswer | null {
  const words = supplyWords(supply);
  if (!words) return null;
  const columns = ORDERED_FOR_COLUMNS;
  const order = (label: string, more?: Partial<PartWay>, deliver = false) => ({
    label,
    opens: { form: supply.orderEntityId },
    with: { [ORDER_FOR]: orderForValue(record, deliver) },
    ...more,
  });
  const holds = supply.status === 'withheld' ? [] : supply.lines;
  const drafts = supply.status === 'ready' ? supply.drafts : [];
  return {
    source: ORDERED_FOR_SOURCE,
    columns: named(columns),
    rows: words.rows.map(({ line, order: on, cells }, at) =>
      row(columns, `${on?.recordId ?? 'none'}/${String(at)}`, [
        line,
        on && {
          text: on.name,
          record: { entityId: supply.orderEntityId, recordId: on.recordId },
        },
        ...cells,
      ]),
    ),
    say: words.notes,
    ways: [
      // A hold is let go on its own page, by the Release that is there already.
      ...holds.flatMap((line) =>
        line.letGo.map((hold) => ({
          label: `Let go: line ${String(line.lineNumber)}, ${count(line, hold.quantity)}`,
          opens: {
            record: {
              entityId: `${supply.orderEntityId.split(':')[0]!}:entity.reservation`,
              recordId: hold.recordId,
            },
          },
        })),
      ),
      ...(supply.status === 'ready' && supply.deliverable
        ? [order('Order for delivery to the customer', {}, true)]
        : []),
      ...(supply.offered
        ? [
            order('Order for this'),
            ...drafts.map((draft, at) =>
              order(draft.name, {
                opens: { form: supply.orderEntityId, recordId: draft.recordId },
                ...(at === 0 && {
                  before: 'Or add it to an order that is still a draft:',
                }),
              }),
            ),
          ]
        : []),
    ],
  };
}

const counted = (unit: string | null, quantity: string) =>
  `${quantity}${unit ? ` ${unit}` : ''}`;
/** TAKEN-LINE-1: what a line still needs and nobody holds for it. */
export const heldInPartAnswer = (
  lines: readonly HeldInPart[],
): RecordPartAnswer => ({
  source: HELD_IN_PART_SOURCE,
  columns: named(HELD_IN_PART_COLUMNS),
  rows: lines.map((line) =>
    row(HELD_IN_PART_COLUMNS, String(line.lineNumber), [
      heldInPartSentence(line),
      `${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`,
      counted(line.unit, line.needs),
      counted(line.unit, line.held),
      counted(line.unit, line.open),
    ]),
  ),
  say: [],
});
/** LINES-FOLLOW-1: the lines nobody holds, takes or bills anything for yet. */
export const withoutItemAnswer = (
  lines: readonly string[],
): RecordPartAnswer => ({
  source: WITHOUT_ITEM_SOURCE,
  columns: named(WITHOUT_ITEM_COLUMNS),
  rows: lines.map((line) =>
    row(WITHOUT_ITEM_COLUMNS, line, [withoutItemSentence(line)]),
  ),
  say: [],
});

const at = (instant: string, zone: string | null) =>
  `${wallDay(instant, zone)} ${wallTime(instant, zone)}`;
/** TIME-CLOCK §6.3: the time recorded on this record; `null`: it could not be
 * read. The hours are told to who may read time, with or without its cost. */
export function timeAnswers(
  entries: readonly TimeEntryRowView[] | null,
  /** CLOCK-FIX-1: the page where an entry is put right, and what was. */
  put: {
    readonly correct?: Readonly<Record<string, string>>;
    readonly corrected?: readonly CorrectedEntryView[];
  } = {},
): readonly RecordPartAnswer[] {
  const base = { source: TIME_SOURCE, columns: named(TIME_COLUMNS) };
  if (entries === null)
    return [{ ...base, rows: [], say: ['Time could not be read. Try again.'] }];
  const corrected = put.corrected ?? [];
  return [
    {
      ...base,
      rows: entries.map((one) => {
        const from = wallTime(one.startedAt, one.zone);
        const nextDay =
          one.endedAt &&
          wallDay(one.endedAt, one.zone) !== wallDay(one.startedAt, one.zone);
        return {
          ...row(TIME_COLUMNS, one.entryId, [
            one.personName,
            one.workDay,
            from,
            one.endedAt
              ? `${wallTime(one.endedAt, one.zone)}${nextDay ? ' +1 day' : ''}`
              : '',
            one.seconds === null ? '' : hours(one.seconds),
            one.state === 'open' ? `Open since ${from}` : 'Closed',
            one.marks.join(' · '),
            one.note ?? '',
          ]),
          ...(put.correct && {
            ways: [
              {
                label: 'Correct',
                about: `Correct the time of ${one.personName}, ${one.workDay}`,
                opens: {
                  address: { ...put.correct, correctTime: one.entryId },
                },
              },
            ],
          }),
        };
      }),
      say: entries.length ? [] : ['No time recorded yet.'],
    },
    ...(corrected.length
      ? [
          {
            source: CORRECTED_SOURCE,
            columns: named(CORRECTED_COLUMNS),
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
                      : timeSpanWords(
                          one.startedAt,
                          one.endedAt,
                          one.zone,
                          one.seconds,
                        ),
                    one.by,
                    at(one.at, one.zone),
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

/** RUNNING-CHARGE-2: what the price rules have charged of this record so far.
 * `null`: it could not be read now. */
export function chargeAnswers(
  read: ChargesSoFar | null,
  recordId: string,
  /** In the company's own words: the moment, and the credits drafted for it. */
  told: {
    readonly asOf: (instant: string) => string;
    readonly credits: readonly PartWay[];
  },
): readonly RecordPartAnswer[] {
  const base = {
    source: CHARGE_SOURCE,
    columns: named(CHARGE_COLUMNS),
    rows: [],
  };
  if (!read)
    return [
      {
        ...base,
        say: ['The charge so far cannot be shown now. Try again.'],
      },
    ];
  if (read.status === 'withheld')
    return read.overBilled?.length
      ? [
          {
            source: OVER_BILLED_SOURCE,
            columns: named(OVER_BILLED_COLUMNS),
            rows: [],
            say: [OVER_BILLED_UNSEEN],
          },
        ]
      : [];
  if (read.status !== 'read') return [];
  const charge = read.cells[recordId];
  if (!charge) return [];
  if (charge.status === 'refused')
    return [{ ...base, say: [`No figure can be shown. ${charge.reason}`] }];
  const money = (amount: string) => `${charge.currency} ${amount}`;
  const due = dueNote(charge);
  return [
    {
      ...base,
      rows: [
        row(CHARGE_COLUMNS, recordId, [
          money(charge.billed),
          money(charge.unbilled),
          money(charge.total),
        ]),
      ],
      say: [
        ...(charge.overBilled ?? []),
        ...(charge.byHand ?? []),
        ...(charge.reasons?.length
          ? ['How the part not yet billed is worked out:', ...charge.reasons]
          : []),
        `As of ${told.asOf(charge.asOf)}. Before tax. Generate charges drafts the part not yet billed, one billing period at a time.${due ? ` ${due}` : ''}`,
      ],
      ways: told.credits,
    },
  ];
}

/** EVERY-LINKED-1: what the bills of a record's lines charge so far, for each
 * set of lines that is billed in shares; `null`: not this person's to see. */
export function sharesAnswer(
  sets: readonly (readonly LineShares[] | null)[],
): RecordPartAnswer | null {
  if (!sets.length) return null;
  const known = sets.flatMap((lines) => lines ?? []);
  return {
    source: SHARES_SOURCE,
    columns: named(SHARES_COLUMNS),
    rows: known.map((line, k) => {
      const [first = '', ...more] = billedSoFar(line);
      return row(SHARES_COLUMNS, String(k), [line.name, first], more);
    }),
    say: [
      ...(sets.includes(null) ? ['Not shown to you.'] : []),
      ...(sets.some((lines) => lines?.length === 0)
        ? ['There is no line yet.']
        : []),
    ],
  };
}
