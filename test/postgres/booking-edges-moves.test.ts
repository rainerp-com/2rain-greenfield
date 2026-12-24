// postgres-suite: postgres-209 (estimate 367 s)
/**
 * BOOKING-EDGES-1 (N8, N3, C2) on the configured company: a move refused or
 * warned because of the state of a linked record or a waiting booking, the
 * hours a booking takes from the order's own dates, and the sentence for a
 * code that is used already.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { validationRefusalForOperation } from '../../apps/web/src/validation-refusal.js';
import { NS } from '../agent/agent-world.js';
import { edgesWorld, op, pageOf } from '../helpers/booking-edges-world.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import { recordApprovalWarnings } from '../../apps/web/src/surface-runtime.js';
import { COMPANY } from '../agent/agent-world.js';

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () => (opened ??= edgesWorld('booking-edges-moves'));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
const DAY = 86_400_000;
const at = (days: number) =>
  `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}T09:00`;

test('a job whose unit is in repair does not close; one without a unit does', async () => {
  const w = await shared();
  const { job: jobs, unit: units } = w.TYPES;
  const make = await w.setting('M1');
  const unit = (await make.unit('Loader M1')).recordId;
  const job = (await make.job('Job M1', unit)).recordId;
  await w.move(jobs, job, 'open');
  await w.move(units, unit, 'send_to_repair');
  const refused = await refusal(w.move(jobs, job, 'close'));
  assert.equal(
    await w.state(jobs, job),
    'open',
    'the job closed while its unit is in repair',
  );
  assert.equal(
    refused?.code,
    'MODULE_TRANSITION_GUARD_REFUSED',
    String(refused),
  );
  assert.equal(
    refused.message,
    'Close is not possible now. Fleet units Loader M1 is In repair, not Available. Nothing was changed.',
  );
  await w.move(units, unit, 'back_in_service');
  await w.move(jobs, job, 'close');
  assert.equal(await w.state(jobs, job), 'closed');
  const plain = (await make.job('Job M1 plain')).recordId;
  await w.move(jobs, plain, 'open');
  await w.move(jobs, plain, 'close');
  assert.equal(await w.state(jobs, plain), 'closed');
});

test('sending a booked unit to repair says who waits, on the unit and through the job, and goes ahead', async () => {
  const w = await shared();
  const make = await w.setting('M2');
  const unit = (await make.unit('Loader M2')).recordId;
  const job = (await make.job('Job M2', unit)).recordId;
  await w.move(w.TYPES.job, job, 'open');
  const warnings = (type: string, id: string, action: string) =>
    w.warnings(type, id, action);
  assert.deepEqual(await warnings(w.TYPES.unit, unit, 'send_to_repair'), []);
  const [starts, ends] = [at(5), at(7)];
  const rental = await w.agreedRental(make, 'Rental M2', starts, ends);
  await w.book(rental, unit, starts, ends);
  const waits = `Loader M2 is booked: Rental orders Rental M2, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}.`;
  assert.deepEqual(await warnings(w.TYPES.unit, unit, 'send_to_repair'), [
    waits,
  ]);
  // The job's own press moves the unit too, so it says the same.
  assert.deepEqual(await warnings(w.TYPES.job, job, 'take_unit_in'), [waits]);
  await w.move(w.TYPES.unit, unit, 'send_to_repair');
  assert.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
});

test('the assistant says the warning before the yes, keeps it in the receipt, and stops at one nobody read', async () => {
  const w = await shared();
  const make = await w.setting('M5');
  const [starts, ends] = [at(5), at(7)];
  const booked = async (code: string) => {
    const unit = (await make.unit(`Loader ${code}`)).recordId;
    const rental = await w.agreedRental(make, `Rental ${code}`, starts, ends);
    const book = () => w.book(rental, unit, starts, ends);
    return { unit, book };
  };
  const waits = (code: string) =>
    `Loader ${code} is booked: Rental orders Rental ${code}, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}.`;
  const shown: PlanForApproval[] = [];
  const plan = async (
    unit: string,
    before: () => Promise<unknown> = () => Promise.resolve(),
    runsEverything = false,
  ) => {
    const assistant = new OperationsAgentSession({
      immediateEdits: firstPartyImmediateEdits(),
      runtime: w.world.runtime,
      personHeaders: { cookie: 'northstar-demo-actor=manager' },
      companyId: COMPANY,
      autoApproveReversible: true,
      ...(runsEverything
        ? {
            aiEmployee: {
              approvedArgument: 'approved',
              confirmation: () =>
                Promise.resolve(new Proxy({}, { get: () => 'run' }) as never),
            },
          }
        : {}),
      approve: async (one) => {
        shown.push(one);
        await before();
        return true;
      },
    });
    await assistant.call('erp_query', {
      queryId: `${NS}:query.${w.TYPES.unit}_get`,
      arguments: { recordId: unit },
    });
    const planned = await assistant.call('erp_plan', {
      intents: [
        {
          operationId: op(`${w.TYPES.unit}_action_send_to_repair`),
          target: unit,
        },
      ],
    });
    assert.equal(planned.isError, false, JSON.stringify(planned.content));
    return async () =>
      (
        await assistant.call('erp_execute', {
          planId: (planned.content as { planId: string }).planId,
          executionIdempotencyKey: 'once',
        })
      ).content as {
        outcome: string;
        steps: { outcome: string; warnings?: string[]; error?: string }[];
      };
  };
  const first = await booked('M5a');
  await first.book();
  // Also where the owner lets an AI employee act without asking.
  const run = await plan(first.unit, undefined, true);
  assert.equal(shown.length, 1, 'a warned move ran without asking a person');
  assert.equal(
    shown[0]!.reasons?.[0],
    waits('M5a'),
    'the assistant asked for a yes without the owner’s warning',
  );
  assert.deepEqual(shown[0]!.steps[0]!.warnings, [waits('M5a')]);
  const done = await run();
  assert.equal(done.steps[0]!.outcome, 'succeeded', JSON.stringify(done));
  assert.deepEqual(
    done.steps[0]!.warnings,
    [waits('M5a')],
    'the receipt lost the warning',
  );
  assert.equal(await w.state(w.TYPES.unit, first.unit), 'in_repair');
  // Booked between the plan and the yes: nobody has read that.
  const second = await booked('M5b');
  const late = await plan(second.unit, second.book);
  assert.equal(shown[1]!.steps[0]!.warnings, undefined);
  const stopped = await late();
  assert.equal(
    await w.state(w.TYPES.unit, second.unit),
    'available',
    'the unit left on a yes given before the warning existed',
  );
  assert.equal(stopped.steps[0]!.outcome, 'not-run', JSON.stringify(stopped));
  assert.ok(stopped.steps[0]!.error!.startsWith(waits('M5b')));
});

test('a Task and the person asked to approve read the same warning', async () => {
  const w = await shared();
  const make = await w.setting('M6');
  const unit = (await make.unit('Loader M6')).recordId;
  const [starts, ends] = [at(5), at(7)];
  const page = pageOf(w.world, w.TYPES.unit, unit);
  await page.post('repair_task');
  const free = await page.post('repair_task', { taskStage: 'prepare' });
  assert.match(free, /data-task-prepared/u, free);
  assert.doesNotMatch(free, /data-move-warning/u);
  const rental = await w.agreedRental(make, 'Rental M6', starts, ends);
  await w.book(rental, unit, starts, ends);
  const again = pageOf(w.world, w.TYPES.unit, unit);
  await again.post('repair_task');
  const review = await again.post('repair_task', { taskStage: 'prepare' });
  const waits = `Loader M6 is booked: Rental orders Rental M6, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}.`;
  assert.ok(
    review.includes(`data-move-warning>${waits} You can still confirm.</p>`),
    `the Task asked for a yes without the warning: ${review}`,
  );
  const request = {
    approvalId: 'one',
    kind: 'move',
    status: 'PENDING',
    recordId: unit,
    recordType: `${NS}:entity.${w.TYPES.unit}`,
    companyId: COMPANY,
    operationId: op(`${w.TYPES.unit}_action_send_to_repair`),
    requestedBy: 'x',
    input: null,
    decidedBy: null,
    decisionReason: null,
  } as const;
  const asked = await w.world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      recordApprovalWarnings(
        view,
        [request, { ...request, approvalId: 'two', valuesHidden: true }],
        w.world.runtime.operationGateway,
      ),
  );
  assert.deepEqual([...asked], [['one', waits]]);
});

test('who booked it is named only to a person who may read that record', async () => {
  const w = await shared();
  const make = await w.setting('M4');
  const unit = (await make.unit('Loader M4')).recordId;
  const [starts, ends] = [at(5), at(7)];
  const rental = await w.agreedRental(make, 'Rental M4', starts, ends);
  await w.book(rental, unit, starts, ends);
  const taken = () =>
    w.takenOf(
      unit,
      new Date(Date.now() + 4 * DAY).toISOString(),
      new Date(Date.now() + 8 * DAY).toISOString(),
    );
  assert.equal((await taken())[0]?.by?.recordId, rental);
  await w.without(`${w.TYPES.rental}_read`, async () => {
    assert.deepEqual(
      await w.warnings(w.TYPES.unit, unit, 'send_to_repair'),
      ['Loader M4 is booked. You cannot see which record booked it.'],
      'another customer’s record was named in the warning',
    );
    const [booking] = await taken();
    assert.equal(
      booking?.by,
      null,
      'another customer’s record was named in the list',
    );
  });
});

test('a code used already is named by its field', async () => {
  const w = await shared();
  await w.item('SKU-M3');
  const error = await refusal(w.item('SKU-M3'));
  assert.equal(error?.code, 'MODULE_UNIQUE_VIOLATION', String(error));
  assert.equal(
    error.message,
    '"SKU" already has this value on another record, which may be archived. Enter a different one.',
  );
  const shown = await w.world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      Promise.resolve(
        validationRefusalForOperation(view, op('item_create'), error),
      ),
  );
  assert.deepEqual(shown?.fieldAnchors, [`${NS}:field.item_sku`]);
});
