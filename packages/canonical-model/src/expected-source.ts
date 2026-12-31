/**
 * DEMAND-1: what is likely to come, as rows a company lists. One list has a row
 * for each thing, with the button that keeps its numbers; the other a row for
 * each thing and week or month, with low, likely, high and what counts now. A
 * design has them for each record type that holds expected numbers, whatever the
 * company called it and whatever the thing is.
 */
import type { Condition } from './condition.js';
import { enoughDeclared } from './enough.js';
import {
  eatenFieldsOf,
  expectedNumbersOf,
  plannedNumbersOf,
  type ExpectedNumbers,
} from './expected-design.js';
import { itemFlowsOf } from './item-flow.js';
import { madePlanDeclared } from './made-plan.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineRests,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { active, rows, target } from './record-fact.js';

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
/** Was it right: a row for each number whose week or month is over. */
export const JUDGED_TIME = {
  number: column('judged_number'),
  title: column('judged_name'),
  unit: column('judged_unit'),
  from: column('judged_from'),
  likely: column('judged_expected'),
  came: column('judged_came'),
  miss: column('judged_miss'),
  maker: column('judged_maker'),
  how: column('judged_how'),
} as const;
/** The same for each thing, with the spare amount its misses ask for. */
export const JUDGED_THING = {
  thing: column('misses_thing'),
  title: column('misses_name'),
  unit: column('misses_unit'),
  times: column('misses_times'),
  all: column('misses_all'),
  method: column('misses_method'),
  person: column('misses_person'),
  assistant: column('misses_assistant'),
  short: column('misses_most_short'),
  spare: column('misses_spare'),
  remark: column('misses_remark'),
  can: column('misses_can'),
} as const;
/** What if: a row for each plan numbers are only tried in. */
export const EXPECTED_PLAN = {
  plan: column('tried_plan'),
  name: column('tried_name'),
  things: column('tried_things'),
  numbers: column('tried_numbers'),
  remark: column('tried_remark'),
  can: column('tried_can'),
} as const;
export const MAKERS = {
  method: `${P}:maker.method`,
  person: `${P}:maker.person`,
  assistant: `${P}:maker.assistant`,
} as const;
const local = (entityId: string) => entityId.split(':entity.')[1]!;
export const expectedSourceIds = (entityId: string) => ({
  things: `${P}:source.things_${local(entityId)}`,
  times: `${P}:source.times_${local(entityId)}`,
  judged: `${P}:source.judged_${local(entityId)}`,
  misses: `${P}:source.misses_${local(entityId)}`,
  plans: `${P}:source.plans_${local(entityId)}`,
});
/** Every row there is: they are worked out at once, and the list pages them. */
const ROWS_LIMIT = 1_000_000;
/** A row for each thing and week or month: so many cost one opening about as
 * much memory as a server can give several people at once. More are refused in
 * words before they are made; opened from one thing the list has at most 52. */
export const EXPECTED_TIMES_LIMIT = 120_000;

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
    // Who may not see which numbers are only tried would take them for real.
    ...(numbers.plan && {
      links: [{ queryId: list(numbers.entityId), relationId: numbers.plan }],
    }),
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
      limits: { rows: EXPECTED_TIMES_LIMIT },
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
          empty: true,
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
    ...(numbers.planEntityId === null
      ? []
      : [
          plansSource(revision, numbers, numbers.planEntityId, {
            rests,
            list,
            text,
          }),
        ]),
    ...judgedSources(revision, numbers, { rests, list, text, quantity, thing }),
  ];
}

/** The plans themselves, each with the button that makes its numbers real. */
function plansSource(
  revision: unknown,
  numbers: ExpectedNumbers,
  planEntityId: string,
  {
    rests,
    list,
    text,
  }: {
    readonly rests: EngineRests;
    readonly list: (entityId: string) => string;
    readonly text: (columnId: string, label: string) => EngineColumnDeclaration;
  },
): EngineSourceDeclaration {
  const label = (id: string) =>
    String(
      rows(revision, 'entities').find((one) => one.entityId === id)?.label,
    );
  const whole = [list(planEntityId), list(numbers.entityId)];
  return {
    sourceId: expectedSourceIds(numbers.entityId).plans,
    label: `Plans that are only tried: ${label(numbers.entityId)}`,
    row: `One “${label(planEntityId)}” that is not archived.`,
    explains: `An expected number that names one of these counts in that plan alone. “What if” shows what each would order beside the real plan. Taken over, its numbers become real; archived without that, they count nowhere.`,
    speaksOf: 'now',
    companies: 'one',
    ownStep: true,
    limits: { rows: ROWS_LIMIT },
    columns: [
      {
        columnId: EXPECTED_PLAN.plan,
        label: 'Opens',
        value: {
          kind: 'record',
          typeIds: [planEntityId],
          title: { columnId: EXPECTED_PLAN.name },
        },
      },
      text(EXPECTED_PLAN.name, label(planEntityId)),
      {
        columnId: EXPECTED_PLAN.things,
        label: 'Things',
        value: { kind: 'count', unit: 'thing' },
      },
      {
        columnId: EXPECTED_PLAN.numbers,
        label: 'Numbers',
        value: { kind: 'count', unit: 'number' },
      },
      text(EXPECTED_PLAN.remark, 'Remarks'),
      {
        columnId: EXPECTED_PLAN.can,
        label: 'Something to take over',
        value: { kind: 'yesNo' },
      },
    ],
    standsFor: { columnId: EXPECTED_PLAN.plan },
    actsWhen: { columnId: EXPECTED_PLAN.can },
    parts: [
      {
        partId: `${P}:part.plans_${local(numbers.entityId)}`,
        label: 'Plans that are only tried',
        rests: {
          queryIds: whole,
          wholeQueryIds: whole,
          fieldIds: [numbers.day, numbers.likely],
          ...(rests.links && { links: rests.links }),
        },
      },
    ],
    order: [{ columnId: EXPECTED_PLAN.name, direction: 'ascending' }],
    ready: [
      {
        label: 'Plans to try',
        views: [
          {
            label: 'All',
            columns: [
              EXPECTED_PLAN.name,
              EXPECTED_PLAN.things,
              EXPECTED_PLAN.numbers,
              EXPECTED_PLAN.remark,
            ],
          },
        ],
        buttons: [{ label: 'Take it over', does: 'takeOver', together: 'all' }],
      },
    ],
  };
}

/** Was it right: rests on the numbers and on what they stand for: the orders
 * that are named, else the past itself. */
function judgedSources(
  revision: unknown,
  numbers: ExpectedNumbers,
  {
    rests: own,
    list,
    text,
    quantity,
    thing,
  }: {
    readonly rests: EngineRests;
    readonly list: (entityId: string) => string;
    readonly text: (columnId: string, label: string) => EngineColumnDeclaration;
    readonly quantity: (
      columnId: string,
      label: string,
      unit: string,
    ) => EngineColumnDeclaration;
    readonly thing: (
      columnId: string,
      title: string,
    ) => EngineColumnDeclaration;
  },
): EngineSourceDeclaration[] {
  const { every, entityId } = numbers;
  const label = (id: string) =>
    String(
      rows(revision, 'entities').find((one) => one.entityId === id)?.label,
    );
  const making = madePlanDeclared(revision)?.figure;
  const orders = itemFlowsOf(revision).filter(
    (flow) =>
      flow.direction === 'demand' &&
      (flow.figureId === making
        ? numbers.everything === true
        : numbers.eats.some(
            ({ entity }) => list(entity) === flow.recordQueryId,
          )),
  );
  const whole = orders.length
    ? [
        list(entityId),
        ...orders.flatMap((flow) => [flow.lineQueryId, flow.recordQueryId]),
      ]
    : own.queryIds;
  const spare =
    plannedNumbersOf(revision)?.entityId === entityId
      ? enoughDeclared(revision)?.spare
      : undefined;
  const spareType = target(
    rows(revision, 'fields').find((one) => one.fieldId === spare?.field)
      ?.entity,
  );
  const rests: EngineRests = {
    queryIds: whole,
    wholeQueryIds: whole,
    readQueryIds: own.readQueryIds ?? [],
    ...(own.links && { links: own.links }),
    fieldIds: orders.length
      ? [
          ...new Set([
            ...own.fieldIds.filter(
              (id) => id !== numbers.past.amount && id !== numbers.past.day,
            ),
            ...eatenFieldsOf(revision, numbers),
          ]),
        ]
      : own.fieldIds,
  };
  const what = label(numbers.thingEntityId);
  const holder = label(entityId);
  const ids = expectedSourceIds(entityId);
  const both = {
    speaksOf: 'now' as const,
    companies: 'one' as const,
    ownStep: true as const,
    limits: { rows: ROWS_LIMIT },
    explains: `Each number whose ${every} is over, at most a year back. The number that counted when that ${every} began is judged; one that was kept, changed or archived afterwards is not. “Came” is ${orders.length ? 'what was really ordered in it, whole lines, open or finished' : `what stands in “${label(numbers.pastEntityId)}”`}. A miss above none: more came than was expected.`,
  };
  const by = (maker: keyof typeof MAKERS): Condition => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: {
      kind: 'engine',
      schemaVersion: 'v6',
      valueId: JUDGED_TIME.maker,
    },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value: MAKERS[maker] },
    },
  });
  const columns = [
    JUDGED_TIME.title,
    JUDGED_TIME.from,
    JUDGED_TIME.likely,
    JUDGED_TIME.came,
    JUDGED_TIME.miss,
    JUDGED_TIME.maker,
    JUDGED_TIME.how,
  ];
  return [
    {
      ...both,
      limits: { rows: EXPECTED_TIMES_LIMIT },
      sourceId: ids.judged,
      label: `Was it right: ${holder}`,
      row: `One expected number of one “${what}” whose ${every} is over.`,
      columns: [
        {
          columnId: JUDGED_TIME.number,
          label: 'Opens',
          value: {
            kind: 'record',
            typeIds: [entityId],
            title: { columnId: JUDGED_TIME.title },
          },
        },
        text(JUDGED_TIME.title, what),
        text(JUDGED_TIME.unit, 'Unit'),
        {
          columnId: JUDGED_TIME.from,
          label: every === 'week' ? 'Week from' : 'Month from',
          value: { kind: 'date' },
        },
        quantity(JUDGED_TIME.likely, 'Expected', JUDGED_TIME.unit),
        quantity(JUDGED_TIME.came, 'Came', JUDGED_TIME.unit),
        quantity(JUDGED_TIME.miss, 'Miss', JUDGED_TIME.unit),
        {
          columnId: JUDGED_TIME.maker,
          label: 'Made by',
          value: {
            kind: 'choice',
            options: [
              { optionId: MAKERS.method, label: 'Worked out' },
              { optionId: MAKERS.person, label: 'A person' },
              { optionId: MAKERS.assistant, label: 'The assistant' },
            ],
          },
        },
        text(JUDGED_TIME.how, 'How'),
      ],
      standsFor: { columnId: JUDGED_TIME.number },
      parts: [
        {
          partId: `${P}:part.judged_${local(entityId)}`,
          label: 'Was it right',
          rests,
        },
      ],
      order: [
        { columnId: JUDGED_TIME.from, direction: 'descending' },
        { columnId: JUDGED_TIME.title, direction: 'ascending' },
      ],
      ready: [
        {
          label: 'Was it right',
          views: [
            { label: 'All', columns },
            { label: 'Worked out', columns, conditions: by('method') },
            { label: 'By people', columns, conditions: by('person') },
            {
              label: 'By the assistant',
              columns,
              conditions: by('assistant'),
            },
          ],
        },
      ],
    },
    {
      ...both,
      sourceId: ids.misses,
      label: `How far off: ${holder}`,
      row: `One “${what}” with expected numbers whose ${every} is over.`,
      explains: `${both.explains} On average each ${every} is wrong by so much, whichever way. “Most short” is the most that came beyond what was expected in as many ${every}s in a row as goods are on the way, at least one.`,
      columns: [
        thing(JUDGED_THING.thing, JUDGED_THING.title),
        text(JUDGED_THING.title, what),
        text(JUDGED_THING.unit, 'Unit'),
        {
          columnId: JUDGED_THING.times,
          label: every === 'week' ? 'Weeks' : 'Months',
          value: { kind: 'count', unit: every },
        },
        quantity(JUDGED_THING.all, 'Wrong by', JUDGED_THING.unit),
        quantity(JUDGED_THING.method, 'Worked out', JUDGED_THING.unit),
        quantity(JUDGED_THING.person, 'By people', JUDGED_THING.unit),
        quantity(JUDGED_THING.assistant, 'By the assistant', JUDGED_THING.unit),
        quantity(JUDGED_THING.short, 'Most short', JUDGED_THING.unit),
        ...(spare
          ? [quantity(JUDGED_THING.spare, 'Spare now', JUDGED_THING.unit)]
          : []),
        text(JUDGED_THING.remark, 'Remarks'),
        {
          columnId: JUDGED_THING.can,
          label: 'Another spare amount to take',
          value: { kind: 'yesNo' },
        },
      ],
      standsFor: { columnId: JUDGED_THING.thing },
      actsWhen: { columnId: JUDGED_THING.can },
      parts: [
        {
          partId: `${P}:part.misses_${local(entityId)}`,
          label: 'How far off',
          rests: spare
            ? {
                ...rests,
                fieldIds: [...rests.fieldIds, spare.field],
                ...(spareType !== numbers.thingEntityId && {
                  queryIds: [...rests.queryIds, list(spareType)],
                  wholeQueryIds: [...rests.queryIds, list(spareType)],
                }),
              }
            : rests,
        },
      ],
      order: [
        { columnId: JUDGED_THING.can, direction: 'descending' },
        { columnId: JUDGED_THING.title, direction: 'ascending' },
      ],
      ready: [
        {
          label: 'How far off',
          views: [
            {
              label: 'All',
              columns: [
                JUDGED_THING.title,
                JUDGED_THING.times,
                JUDGED_THING.all,
                JUDGED_THING.method,
                JUDGED_THING.person,
                JUDGED_THING.assistant,
                JUDGED_THING.short,
                ...(spare ? [JUDGED_THING.spare] : []),
                JUDGED_THING.remark,
              ],
            },
          ],
          ...(spare && {
            buttons: [
              {
                label: 'Take as spare amount',
                does: 'takeSpare',
                together: 'all' as const,
                asksInRow: ['ask.spare'],
              },
            ],
          }),
        },
      ],
    },
  ];
}
