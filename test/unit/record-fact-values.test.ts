/**
 * FACTS-1 (review round 2): what stands in the way of an action as a value,
 * beside its sentence: who, how many and in which stage, and nothing of it to a
 * person who may not read it. The database is played by hand here; the
 * sentences are checked on a real one in `record-facts-linked.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CompiledMoveCondition } from '../../packages/canonical-model/src/move-condition.js';
import {
  unmetConditions,
  unmetFacts,
} from '../../packages/postgres-provider/src/move-conditions.js';

const type = (entityId: string, physicalTableName: string) => ({
  entityId,
  physicalTableName,
  columns: [{ canonicalFieldId: `${entityId}.stage`, physicalName: 'stage' }],
  legalEntity: { column: 'company' },
  recordIdentity: { column: 'record_id' },
  archive: { archivedAtColumn: 'archived_at' },
});
const storage = {
  entities: [type('Job', 'jobs'), type('Visit', 'visits')],
  relations: [
    {
      relationId: 'of',
      sourceEntityId: 'Visit',
      targetEntityId: 'Job',
      relationColumn: { physicalName: 'job' },
    },
  ],
};
const VISITS = [
  { id: 'v1', state: 'planned' },
  { id: 'v2', state: 'started' },
  { id: 'v3', state: 'planned' },
  { id: 'v4', state: 'planned' },
];
const waits = {
  kind: 'linkedHereIn',
  relationId: 'of',
  sourceEntityId: 'Visit',
  sourceStateFieldId: 'Visit.stage',
  stateIds: ['finished'],
  whenNone: 'allow',
  readQueryId: 'Visit.get',
  otherwise: 'refuse',
} as unknown as CompiledMoveCondition;
const ask = (
  visits: typeof VISITS,
  reads: boolean,
  live = visits.length,
  /** The visits of somebody who sees only their own. */
  own?: readonly string[],
  asked: number[] = [],
) => {
  const client = {
    query: (sql: string) =>
      Promise.resolve({
        rows: sql.includes('AS unmet')
          ? [
              {
                live,
                unmet: visits.length,
                buried: 0,
                elsewhere: false,
                elsewhere_unmet: false,
              },
            ]
          : visits.slice(0, Number(/LIMIT (\d+)/u.exec(sql)![1])),
      }),
  };
  return [
    client as never,
    storage as never,
    {
      entityId: 'Job',
      recordId: 'j1',
      company: 'c',
      subject: 'Job 1',
    } as never,
    [waits],
    {
      type: () => 'Visits',
      title: (_of: string, id: string) =>
        Promise.resolve(reads ? `Visit ${id}` : null),
      state: (_of: string, id: string) => id,
      mayRead: () => reads,
      told: (ones: readonly unknown[]) => {
        asked.push(ones.length);
        return Promise.resolve((_of: string, id: string) =>
          reads && (own?.includes(id) ?? true)
            ? { title: `Visit ${id}` }
            : null,
        );
      },
      isTheirs: () => Promise.resolve(reads),
      onlyTheirs: () => own !== undefined,
    },
  ] as const;
};

test('who stands in the way, how many and in which stage are told as a value beside the sentence', async () => {
  const [fact] = await unmetFacts(...ask(VISITS, true));
  assert.deepEqual(fact, {
    sentence:
      'Visits Visit v1 is planned, Visits Visit v2 is started, Visits Visit v3 is planned, and 1 more. Every Visits record that links to Job 1 must be finished.',
    value: {
      entityId: 'Visit',
      count: 4,
      records: [
        { recordId: 'v1', title: 'Visit v1', stateId: 'planned' },
        { recordId: 'v2', title: 'Visit v2', stateId: 'started' },
        { recordId: 'v3', title: 'Visit v3', stateId: 'planned' },
      ],
    },
  });
  assert.deepEqual(await unmetConditions(...ask(VISITS, true)), [
    fact.sentence,
  ]);
  // Too many to look at: the number, and nobody by name.
  assert.deepEqual((await unmetFacts(...ask([], true, 501)))[0]?.value, {
    entityId: 'Visit',
    count: 501,
    records: [],
  });
});

test('a person who may not read them gets no value at all', async () => {
  for (const [visits, live] of [
    [VISITS, 4],
    [[], 501],
  ] as const)
    assert.deepEqual(
      await unmetFacts(...ask([...visits], false, live)),
      [
        {
          sentence: 'Job 1 waits for something you cannot see.',
          value: null,
        },
      ],
      'a value was told to a person who may not read the visits',
    );
});

test('OWN-NAMES-1: who sees only their own is told of those alone, and all are asked for at once', async () => {
  const asked: number[] = [];
  const [some] = await unmetFacts(...ask(VISITS, true, 4, ['v4'], asked));
  assert.deepEqual(some, {
    sentence:
      'Visits Visit v4 is planned, and there is more that you cannot see. Every Visits record that links to Job 1 must be finished.',
    value: {
      entityId: 'Visit',
      count: null,
      records: [{ recordId: 'v4', title: 'Visit v4', stateId: 'planned' }],
    },
  });
  assert.deepEqual(asked, [4], 'one question for the whole list');
  const nothing = [
    { sentence: 'Job 1 waits for something you cannot see.', value: null },
  ];
  assert.deepEqual(await unmetFacts(...ask(VISITS, true, 4, [])), nothing);
  // Too many to look at: how many there are is other people's too.
  assert.deepEqual(await unmetFacts(...ask([], true, 501, [])), nothing);
});
