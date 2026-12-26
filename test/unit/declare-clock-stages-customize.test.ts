/**
 * CLOCK-FIX-1: where a clock may start, as the form, the assistant, the
 * approver and the compiler see it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CLOCK_STAGE_OPERATION_READER,
  clockStagesProblem,
} from '../../packages/canonical-model/src/clock-stages.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import * as customization from '../../packages/customization/src/index.js';
import { clockStagesKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  CLOCK_STAGES,
  clockStages,
  stageOf,
  TASK_DONE,
} from '../helpers/clock-stages-fixture.js';
import {
  JOB,
  JOB_ID,
  lineTypes,
  TASK,
  TASK_ID,
  TOOL_ID,
  withClocks,
} from '../helpers/line-host-fixture.js';

type Json = Record<string, unknown>;
type Chain = readonly customization.CustomizationPatch[];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const CLOCKED = [...withClocks(base, lineTypes, [TASK_ID, JOB_ID]), TASK_DONE];
const run = (more: Chain) =>
  customization.applyCustomizationPatches(base, [...CLOCKED, ...more]);
const authored = (...more: Chain) => {
  const applied = run(more);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
};
const refused = (...more: Chain) => {
  const outcome = run(more);
  assert.equal(outcome.status, 'refused');
  return (outcome as { message: string }).message;
};
const clockIn = (design: Json, entityId: string) =>
  (design.operations as Json[]).find(
    (one) =>
      (one.timeClock as Json | undefined)?.operation === 'clockIn' &&
      (one.timeClock as Json).entityId === entityId,
  )!.timeClock as Json;
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );
const RULES = CLOCK_STAGES.slice(1);
const ONLY_OPEN = clockStages(JOB_ID, JOB_ID, [stageOf(JOB, 'open')]);

test('the rule stands on Clock in alone, and taken off it leaves the same bytes', () => {
  const plain = authored();
  const ruled = authored(...RULES);
  assert.deepEqual(
    (clockIn(ruled, TASK_ID).stages as Json[]).map((one) => one.entityId),
    [TASK_ID, JOB_ID],
  );
  const without = (design: Json) =>
    JSON.stringify(design, (key, value: unknown) =>
      key === 'stages' ? undefined : value,
    );
  assert.equal(without(ruled), without(plain), 'something else changed');
  const off = authored(
    ...RULES,
    clockStages(TASK_ID, JOB_ID, []),
    clockStages(JOB_ID, JOB_ID, []),
    clockStages(TASK_ID, TASK_ID, []),
  );
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('only a design with the rule asks for the new reader', () => {
  const floors = (design: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(design) as never),
    );
  assert.ok(
    floors(authored(ONLY_OPEN)).includes(CLOCK_STAGE_OPERATION_READER),
    'an older program would open this release and drop the rule',
  );
  assert.ok(!floors(authored()).includes(CLOCK_STAGE_OPERATION_READER));
});

test('a stage in which the record is over is not offered and is refused', () => {
  const offers = targetsOf(authored()).clockStagesOffers!;
  const names = offers.map((one) => [
    one.label,
    one.ofLabel,
    one.states.map((state) => state.label).join(),
  ]);
  assert.deepEqual(
    names.sort((a, b) => a.join().localeCompare(b.join())),
    [
      ['Job', 'Job', 'Open,Paused'],
      // OPENED-FILLS-1: time on the job can go on its open tasks.
      ['Job', 'Tasks', 'To do,Doing,Done'],
      ['Tasks', 'Job', 'Open,Paused'],
      // A line's stages carry no mark, so its last one is not told as over.
      ['Tasks', 'Tasks', 'To do,Doing,Done'],
    ],
  );
  assert.match(
    refused(clockStages(JOB_ID, JOB_ID, [stageOf(JOB, 'closed')])),
    /At Closed the work on Job is over: it is marked as finished and no action leads on from it/u,
  );
  // An action marked as cancelling later on may not leave such a stage behind.
  const design = authored(
    clockStages(JOB_ID, JOB_ID, [stageOf(JOB, 'open'), stageOf(JOB, 'paused')]),
  );
  assert.equal(clockStagesProblem(design), null);
  for (const machine of design.stateMachines as Json[])
    for (const move of machine.transitions as Json[])
      if (move.label === 'Pause') move.meaning = 'cancels';
  assert.match(
    clockStagesProblem(design)?.rule ?? '',
    /At Paused the work on Job is over/u,
  );
});

test('what cannot be said is refused in words', () => {
  assert.match(
    refused(clockStages(JOB_ID, TOOL_ID, [stageOf(TASK, 'to_do')])),
    /Choose the stages of Job, or of the record it is a line of/u,
  );
  assert.match(
    refused(clockStages(JOB_ID, JOB_ID, [stageOf(TASK, 'to_do')])),
    /Choose each stage once, from the stages of Job: Open, Paused\./u,
  );
  assert.match(
    refused(clockStages(JOB_ID, JOB_ID, [])),
    /Job has no such rule to take off\./u,
  );
  assert.match(
    refused(ONLY_OPEN, ONLY_OPEN),
    /People can already clock in on Job only at these stages\./u,
  );
});

test('the compiler refuses the rule anywhere but on Clock in, and stages of another record', () => {
  const design = authored(ONLY_OPEN);
  const { stages } = clockIn(design, JOB_ID);
  const out = (design.operations as Json[]).find(
    (one) =>
      (one.timeClock as Json | undefined)?.operation === 'clockOut' &&
      (one.timeClock as Json).entityId === JOB_ID,
  )!;
  out.timeClock = { ...(out.timeClock as Json), stages };
  assert.match(
    clockStagesProblem(design)?.rule ?? '',
    /belong to Clock in alone/u,
    'clocking out can be made to ask for a stage',
  );
  const other = authored(ONLY_OPEN);
  clockIn(other, JOB_ID).stages = clockIn(authored(...RULES), TASK_ID).stages;
  assert.match(clockStagesProblem(other)?.rule ?? '', /of the record people/u);
});

test('the approver reads where a clock may start, that it always stops, and of a new stage left out', () => {
  const lines = (from: Json, to: Json) =>
    JSON.stringify(
      customization.renderReleaseDiff({
        diff: { changes: [] } as never,
        from: from as never,
        storage: [],
        to: to as never,
      }),
    );
  const plain = authored();
  const ruled = authored(...RULES);
  const read = lines(plain, ruled);
  for (const sentence of [
    'People can clock in on Job only while it is Open.',
    'People can clock in on Tasks only while it is To do or Doing.',
    'People can clock in on Tasks only while its Job is Open.',
    'Clock out is always possible. A clock that is running when the record moves on keeps running until its person stops it.',
  ])
    assert.ok(read.includes(sentence), `${sentence}\n---\n${read}`);
  assert.match(
    lines(ruled, plain),
    /People can clock in on Job at every stage again at which its work is not over\./u,
  );
  const grown = authored(
    ...RULES,
    customization.CustomizationPatchSchema.parse({
      kind: 'extendLifecycle',
      entity: JOB_ID,
      states: [{ label: 'Waiting' }],
      transitions: [
        { label: 'Wait', from: 'Open', to: 'Waiting' },
        { label: 'Go on', from: 'Waiting', to: 'Open' },
      ],
    }),
  );
  assert.match(
    lines(ruled, grown),
    /People cannot clock in on Job at the new stage Waiting of Job: only chosen stages let a clock start\./u,
  );
});

test('the form and the assistant propose the same change', async () => {
  const targets = targetsOf(authored());
  const offer = targets.clockStagesOffers!.find(
    (one) => one.entityId === TASK_ID && one.of === JOB_ID,
  )!;
  const input = customization.changeKindFormInput(clockStagesKind, offer, {
    [`states:${stageOf(JOB, 'open')}`]: 'yes',
  });
  assert.deepEqual(input, RULES[2]);
  const [built] = customization.changeKindMembers(
    clockStagesKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareClockStages'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'clock-stages',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'People may only clock in on a task while its job is open',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 400),
  );
  assert.deepEqual(drafted.patch, built);
});
