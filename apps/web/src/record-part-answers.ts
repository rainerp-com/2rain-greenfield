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
