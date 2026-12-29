/**
 * DEMAND-1: what is likely to come, as rows a company lists. One list has a row
 * for each thing, with the button that keeps its numbers; the other a row for
 * each thing and week or month, with low, likely, high and what counts now. A
 * design has them for each record type that holds expected numbers, whatever the
 * company called it and whatever the thing is.
 */
import { expectedNumbersOf, type ExpectedNumbers } from './expected-design.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineRests,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { active, rows } from './record-fact.js';

const P = 'northstar.expected';
export const EXPECTED_PROVIDER = P;
const column = (local: string) => `${P}:column.${local}`;
export const EXPECTED_THING = {
  thing: column('thing'),
  title: column('name'),
  unit: column('unit'),
  now: column('now'),
  next: column('next'),
  all: column('all_ahead'),
  why: column('why'),
  counts: column('counts_now'),
  remark: column('remark'),
  can: column('can_be_kept'),
} as const;
export const EXPECTED_TIME = {
  thing: column('time_thing'),
  title: column('time_name'),
  unit: column('time_unit'),
  from: column('time_from'),
  low: column('time_low'),
  likely: column('time_likely'),
  high: column('time_high'),
  why: column('time_why'),
  counts: column('time_counts'),
  whose: column('time_whose'),
} as const;
const local = (entityId: string) => entityId.split(':entity.')[1]!;
export const expectedSourceIds = (entityId: string) => ({
  things: `${P}:source.things_${local(entityId)}`,
  times: `${P}:source.times_${local(entityId)}`,
});
/** Which record type of numbers a source is about, and which of its lists. */
export function expectedSourceOf(
  def: unknown,
  sourceId: string,
): { readonly numbers: ExpectedNumbers; readonly times: boolean } | null {
  for (const numbers of expectedNumbersOf(def)) {
    const ids = expectedSourceIds(numbers.entityId);
    if (sourceId === ids.things || sourceId === ids.times)
      return { numbers, times: sourceId === ids.times };
  }
  return null;
}
/** Every row there is: they are worked out at once, and the list pages them. */
const ROWS_LIMIT = 1_000_000;

registerEngineSourceProvider({
  provider: P,
  sources: (revision) =>
    expectedNumbersOf(revision).flatMap((numbers) =>
      sourcesOf(revision, numbers),
    ),
});
function sourcesOf(
  revision: unknown,
  numbers: ExpectedNumbers,
): EngineSourceDeclaration[] {
  const labels = new Map(
    rows(revision, 'entities').map((one) => [
      String(one.entityId),
      String(one.label),
    ]),
  );
  const live = new Map(
    rows(revision, 'queries')
      .filter(active)
      .map((query) => [String(query.queryId), query]),
  );
  const { every, ahead, past, thingEntityId } = numbers;
  const list = (entityId: string) =>
    `${entityId.replace(':entity.', ':query.')}_list`;
  // Every record of the past and of the numbers counts: one that is not seen
  // would make another number of it, without a word.
  const own = [
    numbers.entityId,
    numbers.pastEntityId,
    ...(numbers.pastParentId ? [numbers.pastParentId] : []),
  ].map(list);
  const rests: EngineRests = {
    queryIds: own,
    wholeQueryIds: own,
    readQueryIds: live.has(list(thingEntityId)) ? [list(thingEntityId)] : [],
    fieldIds: [
      numbers.day,
      numbers.likely,
      ...[numbers.low, numbers.high, numbers.until, numbers.reason].flatMap(
        (id) => (id ? [id] : []),
      ),
      numbers.madeBy,
      past.amount,
      past.day,
    ],
  };
  const text = (columnId: string, label: string): EngineColumnDeclaration => ({
    columnId,
    label,
    value: { kind: 'text' },
    empty: true,
  });
  const quantity = (
    columnId: string,
    label: string,
    unit: string,
  ): EngineColumnDeclaration => ({
    columnId,
    label,
    value: { kind: 'quantity', unit: { columnId: unit } },
    empty: true,
  });
  const thing = (columnId: string, title: string): EngineColumnDeclaration => ({
    columnId,
    label: 'Opens',
    value: {
      kind: 'record',
      typeIds: [thingEntityId],
      title: { columnId: title },
    },
    empty: true,
  });
  const holder = labels.get(numbers.entityId) ?? 'expected numbers';
  const what = labels.get(thingEntityId) ?? 'thing';
  const explains = `Worked out from “${labels.get(numbers.pastEntityId) ?? 'the past'}” each time it is opened, and stored nowhere. The last whole ${every}s are held back, and an average, a straight line and the same ${every} last year with 0 to 20 % more or less are each tried on them; the least wrong one goes on from all of the past. Low and high are likely less and plus its largest miss there. The best of several ways looks a little better on those ${every}s than it is. What counts in a plan are the records of “${holder}” alone.`;
  const both = {
    speaksOf: 'now' as const,
    companies: 'one' as const,
    ownStep: true as const,
    limits: { rows: ROWS_LIMIT },
    explains,
  };
  const ids = expectedSourceIds(numbers.entityId);
  return [
    {
      ...both,
      sourceId: ids.things,
      label: `What is likely to come: ${holder}`,
      row: `One “${what}” with a past or with an expected number.`,
      columns: [
        thing(EXPECTED_THING.thing, EXPECTED_THING.title),
        text(EXPECTED_THING.title, what),
        text(EXPECTED_THING.unit, 'Unit'),
        quantity(EXPECTED_THING.now, `This ${every}`, EXPECTED_THING.unit),
        quantity(EXPECTED_THING.next, `Next ${every}`, EXPECTED_THING.unit),
        quantity(
          EXPECTED_THING.all,
          `All ${String(ahead)} ${every}s`,
          EXPECTED_THING.unit,
        ),
        text(EXPECTED_THING.why, 'Why'),
        text(EXPECTED_THING.counts, 'What counts now'),
        text(EXPECTED_THING.remark, 'Remarks'),
        {
          columnId: EXPECTED_THING.can,
          label: 'Something to keep',
          value: { kind: 'yesNo' },
        },
      ],
      standsFor: { columnId: EXPECTED_THING.thing },
      actsWhen: { columnId: EXPECTED_THING.can },
      parts: [
        {
          partId: `${P}:part.things_${local(numbers.entityId)}`,
          label: 'What is likely to come',
          rests,
        },
      ],
      order: [
        { columnId: EXPECTED_THING.can, direction: 'descending' },
        { columnId: EXPECTED_THING.title, direction: 'ascending' },
      ],
      ready: [
        {
          label: 'What is likely to come',
          views: [
            {
              label: 'All',
              columns: [
                EXPECTED_THING.title,
                EXPECTED_THING.now,
                EXPECTED_THING.next,
                EXPECTED_THING.all,
                EXPECTED_THING.why,
                EXPECTED_THING.counts,
                EXPECTED_THING.remark,
              ],
            },
          ],
          buttons: [
            {
              label: 'Keep as expected',
              does: 'keepExpected',
              together: 'all',
            },
          ],
        },
      ],
    },
    {
      ...both,
      sourceId: ids.times,
      label: `What is likely, by ${every}: ${holder}`,
      row: `One “${what}” in one ${every}, from this one on.`,
      columns: [
        thing(EXPECTED_TIME.thing, EXPECTED_TIME.title),
        text(EXPECTED_TIME.title, what),
        text(EXPECTED_TIME.unit, 'Unit'),
        {
          columnId: EXPECTED_TIME.from,
          label: every === 'week' ? 'Week from' : 'Month from',
          value: { kind: 'date' },
        },
        quantity(EXPECTED_TIME.low, 'Low', EXPECTED_TIME.unit),
        quantity(EXPECTED_TIME.likely, 'Likely', EXPECTED_TIME.unit),
        quantity(EXPECTED_TIME.high, 'High', EXPECTED_TIME.unit),
        text(EXPECTED_TIME.why, 'Why'),
        quantity(EXPECTED_TIME.counts, 'Counts now', EXPECTED_TIME.unit),
        text(EXPECTED_TIME.whose, 'Whose number that is'),
      ],
      standsFor: { columnId: EXPECTED_TIME.thing },
      narrowedBy: [EXPECTED_TIME.thing],
      parts: [
        {
          partId: `${P}:part.times_${local(numbers.entityId)}`,
          label: 'What is likely, one after the other',
          rests,
        },
      ],
      order: [
        { columnId: EXPECTED_TIME.title, direction: 'ascending' },
        { columnId: EXPECTED_TIME.from, direction: 'ascending' },
      ],
      ready: [
        {
          label: `What is likely, by ${every}`,
          views: [
            {
              label: 'All',
              columns: [
                EXPECTED_TIME.title,
                EXPECTED_TIME.from,
                EXPECTED_TIME.low,
                EXPECTED_TIME.likely,
                EXPECTED_TIME.high,
                EXPECTED_TIME.why,
                EXPECTED_TIME.counts,
                EXPECTED_TIME.whose,
              ],
            },
          ],
        },
      ],
    },
  ];
}
