import assert from 'node:assert/strict';
import test from 'node:test';

import type { VerificationScenario } from '../../packages/compiler/src/index.js';
import {
  LaneRun,
  assignLanes,
  laneOf,
  type LaneFacts,
} from '../../packages/postgres-provider/src/verification-lanes.js';
import { areaReleaseId } from '../../packages/postgres-provider/src/verification-areas.js';

const facts: LaneFacts = {
  masterEntityIds: new Set(['company']),
  templateEntityIds: new Set(['templated']),
  confirmedFactEntityIds: new Set(['fact']),
  effectKinds: new Map([
    ['make', 'createRecordEffect'],
    ['post', 'registeredCapabilityEffect'],
    ['move', 'transitionRecordEffect'],
  ]),
  engineQueryIds: new Set(['ledger-read']),
};
let made = 0;
const scenario = (
  kind: string,
  entityId = 'thing',
  invocation?: unknown,
): VerificationScenario =>
  ({
    entityId,
    invocation,
    kind,
    scenarioId: `s${String(++made).padStart(4, '0')}`,
  }) as unknown as VerificationScenario;
const operation = (targetId: string) => ({ operation: { targetId } });
const query = (targetId: string) => ({ query: { targetId } });

test('only the closed list leaves the company environment', () => {
  for (const kind of [
    'archiveRestrict',
    'enumReject',
    'resolverAuthority',
    'searchableExclusion',
    'typedErrorSurface',
    'uniquenessExact',
    'uniquenessFold',
  ]) {
    assert.equal(laneOf(scenario(kind), facts), 'any', kind);
    for (const entityId of ['company', 'templated', 'fact'])
      assert.equal(laneOf(scenario(kind, entityId), facts), 'home', entityId);
  }
  for (const kind of [
    'coupledRecord',
    'formulaValidation',
    'linkedStepWitness',
    'moveApprovalRefusal',
    'aKindAddedLater',
  ])
    assert.equal(
      laneOf(scenario(kind), facts),
      'home',
      `${kind} left the company environment`,
    );
  const evidence = (invocation: unknown) =>
    laneOf(scenario('declaredEvidence', 'thing', invocation), facts);
  assert.equal(evidence(operation('make')), 'any');
  assert.equal(evidence(query('list')), 'any');
  for (const invocation of [
    operation('post'),
    operation('move'),
    operation('unknown'),
    query('ledger-read'),
    undefined,
  ])
    assert.equal(
      evidence(invocation),
      'home',
      `${JSON.stringify(invocation)} left the company environment`,
    );
});

test('every scenario is in exactly one lane, and the same plan gives the same split', () => {
  const plan = Array.from({ length: 200 }, (_, at) =>
    scenario(
      ['enumReject', 'formulaValidation', 'archiveRestrict'][at % 3]!,
      at % 7 ? 'thing' : 'company',
    ),
  );
  const lanes = assignLanes(plan, facts, 3);
  assert.deepEqual(lanes, assignLanes(plan, facts, 3));
  assert.equal(lanes.length, 3);
  assert.deepEqual(
    lanes
      .flat()
      .map((s) => s.scenarioId)
      .sort(),
    plan.map((s) => s.scenarioId),
    'a scenario was dropped or doubled',
  );
  for (const lane of lanes) {
    assert.ok(lane.length > 40);
    assert.deepEqual(
      lane,
      [...lane].sort((a, b) => (a.scenarioId < b.scenarioId ? -1 : 1)),
      "a lane does not keep the plan's order",
    );
  }
  const coupled = [...plan, scenario('coupledRecord')];
  assert.deepEqual(
    assignLanes(coupled, facts, 3).map((lane) => lane.length),
    [201, 0, 0],
    'a release with a coupled record was split',
  );
});

const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Three lanes of `length` scenarios; `fault` may throw inside one. */
function threeLanes(length = 4) {
  const lanes = [0, 1, 2].map(() =>
    Array.from({ length }, () => scenario('enumReject')),
  );
  const run = new LaneRun<string>(lanes);
  const events: string[] = [];
  const body =
    (lane: number, fault?: (at: number) => void, cleanup?: () => void) =>
    async () => {
      let at = 0;
      try {
        if (lane === 0) run.open();
        await run.drain(lane, async (s) => {
          events.push(`start ${String(lane)}`);
          await pause();
          fault?.(at++);
          return `seen ${s.scenarioId}`;
        });
      } finally {
        await pause();
        events.push(`clean ${String(lane)}`);
        cleanup?.();
      }
    };
  return { body, events, lanes, run };
}

test('the result waits for every lane, its clean-up included', async () => {
  const { body, events, lanes, run } = threeLanes();
  let slow = false;
  const result = await run.run(async () => {
    await body(0)();
    return 'done';
  }, [
    body(1),
    async () => {
      await body(2)();
      await new Promise((resolve) => setTimeout(resolve, 60));
      slow = true;
    },
  ]);
  assert.equal(result, 'done');
  assert.ok(slow, 'the result did not wait for the slowest clean-up');
  assert.equal(events.filter((event) => event.startsWith('clean')).length, 3);
  for (const s of lanes.flat())
    assert.equal(await run.probe(s), `seen ${s.scenarioId}`);
  await assert.rejects(
    run.probe(scenario('enumReject')),
    /VERIFICATION_LANE_RESULT_MISSING/u,
  );
});

test('the first failure stops every lane, is thrown as it is, and every lane still cleans up', async () => {
  const { body, events, run } = threeLanes(50);
  const planted = Object.assign(new Error('planted'), { code: 'PLANTED' });
  await assert.rejects(
    run.run(body(0), [
      body(1),
      body(2, (at) => {
        if (at === 1) throw planted;
      }),
    ]),
    (error: unknown) => error === planted,
  );
  assert.deepEqual(
    events.filter((event) => event.startsWith('clean')).sort(),
    ['clean 0', 'clean 1', 'clean 2'],
    'a lane did not clean up after another one failed',
  );
  assert.ok(
    events.filter((event) => event.startsWith('start')).length < 15,
    'the other lanes went on after the first failure',
  );
});

test("an area's failed clean-up refuses the whole check, alone or beside a failed scenario", async () => {
  const broken = Object.assign(new Error('not archived'), { code: 'CLEANUP' });
  const alone = threeLanes();
  await assert.rejects(
    alone.run.run(alone.body(0), [
      alone.body(1, undefined, () => {
        throw broken;
      }),
      alone.body(2),
    ]),
    (error: unknown) => error === broken,
    'the check passed although an area was left unclean',
  );
  const both = threeLanes();
  const planted = new Error('planted');
  await assert.rejects(
    both.run.run(
      both.body(0, () => {
        throw planted;
      }),
      [
        async () => {
          await both
            .body(1)()
            .catch(() => undefined);
          throw broken;
        },
        both.body(2),
      ],
    ),
    (error: unknown) =>
      error === planted &&
      (error as { cleanupError?: unknown }).cleanupError === broken,
  );
});

test('areas do nothing when the company lane never opens', async () => {
  const { body, events, run } = threeLanes();
  assert.equal(
    await run.run(async () => 'evidence exists', [body(1), body(2)]),
    'evidence exists',
  );
  assert.ok(!events.some((event) => event.startsWith('start')));
});

test('an area stages a candidate under one fixed id of its own', () => {
  const release = 'a5b0f8f6-3f3f-4a52-8d5a-2f1a3f7f9d01';
  const id = areaReleaseId(release, 'e1');
  assert.equal(id, areaReleaseId(release, 'e1'));
  assert.notEqual(id, areaReleaseId(release, 'e2'));
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab]/u);
});
