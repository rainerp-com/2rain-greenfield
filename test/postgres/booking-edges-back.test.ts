// postgres-suite: postgres-232 (estimate 200 s)
/**
 * BOOKING-EDGES-1, review round 3: when a record holds a unit. A return and a
 * repair that pass the unit on to a check hold nothing afterwards, although
 * an undo may follow; the undo takes the unit again, and only when it is
 * free. And a step that takes a unit out is refused when the unit is not
 * where the step starts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import {
  edgesRelease,
  edgesWorld,
  op,
} from '../helpers/booking-edges-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';
import { COMPANY } from '../agent/agent-world.js';
import { manager } from '../helpers/booking-slot-ui-world.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const entity = (type: string) => `${NS}:entity.${type}`;
const step = (
  type: string,
  action: string,
  link: string,
  move: string,
  /** The owner's word: after it the record still has the unit. */
  keeps?: 'keeps',
) => ({
  kind: 'addLinkedStep',
  entity: entity(type),
  action,
  link: `${NS}:relation.${type}_${link}`,
  operation: op(`${TYPES.unit}_action_${move}`),
  ...(keeps ? { keeps: true } : {}),
});
const CHANGES = [
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.unit),
    states: [
      { label: 'Being prepared', role: 'inProgress' },
      { label: 'Out', role: 'inProgress' },
      { label: 'Awaiting check', role: 'attention' },
    ],
    transitions: [
      { label: 'Prepare', from: 'Available', to: 'Being prepared' },
      { label: 'Hand out', from: 'Being prepared', to: 'Out' },
      { label: 'Hand out at once', from: 'Available', to: 'Out' },
      { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
      { label: 'Out again', from: 'Awaiting check', to: 'Out' },
      { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
      { label: 'Repair again', from: 'Awaiting check', to: 'In repair' },
      { label: 'Checked', from: 'Awaiting check', to: 'Available' },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(TYPES.rental),
    label: 'Unit out',
    target: entity(TYPES.unit),
    required: false,
  },
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.rental),
    states: [
      { label: 'Prepared', role: 'inProgress' },
      { label: 'On hire', role: 'inProgress' },
    ],
    transitions: [
      { label: 'Prepare unit', from: 'Agreed', to: 'Prepared' },
      { label: 'Start hire', from: 'Prepared', to: 'On hire' },
      { label: 'End hire', from: 'On hire', to: 'Closed' },
      { label: 'Undo return', from: 'Closed', to: 'On hire' },
    ],
  },
  step(TYPES.rental, 'Prepare unit', 'unit_out', 'prepare'),
  step(TYPES.rental, 'Start hire', 'unit_out', 'hand_out', 'keeps'),
  step(TYPES.rental, 'End hire', 'unit_out', 'take_to_check'),
  step(TYPES.rental, 'Undo return', 'unit_out', 'out_again', 'keeps'),
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.job),
    states: [],
    transitions: [
      { label: 'Return unit for check', from: 'Unit in repair', to: 'Closed' },
      { label: 'Check failed again', from: 'Closed', to: 'Unit in repair' },
    ],
  },
  step(TYPES.job, 'Return unit for check', 'fleet_unit', 'send_to_check'),
  step(TYPES.job, 'Check failed again', 'fleet_unit', 'repair_again', 'keeps'),
] as unknown as CustomizationPatch[];
const SET_UNIT = op(`${TYPES.rental}_set_unit_out`);

/** “Change the unit” of a rental: no Customize change makes this action yet,
 * so it is added to the design as `unit-link-later` does. */
function withSwap(authored: Record<string, unknown>) {
  const operations = authored.operations as {
    operationId: string;
    effect: { entity: unknown; schemaVersion: unknown };
    precondition?: unknown;
  }[];
  const update = structuredClone(
    operations.find((o) => o.operationId === op(`${TYPES.rental}_update`))!,
  );
  delete update.precondition;
  operations.push({
    ...update,
    operationId: SET_UNIT,
    label: 'Change the unit',
    confirmation: 'humanRequired',
    effect: {
      entity: update.effect.entity,
      kind: 'setRelationEffect',
      relationId: `${NS}:relation.${TYPES.rental}_unit_out`,
      schemaVersion: update.effect.schemaVersion,
    },
  } as (typeof operations)[number]);
}

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld(
    'booking-edges-back',
    edgesRelease(
      CHANGES,
      ['in_repair', 'being_prepared', 'out', 'awaiting_check'],
      withSwap,
    ),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
const at = (days: number) =>
  `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T09:00`;

async function press(
  w: Edges,
  type: string,
  id: string,
  action: string,
  outcome: string,
  why: string,
) {
  const reviewed = await w.review(type, id, action);
  const line = reviewed.review.moveLines?.[0];
  assert.equal(line?.outcome, outcome, why);
  await w.confirm(type, action, reviewed);
}
/** The review says it cannot be done, and pressing it all the same does not. */
async function refused(
  w: Edges,
  type: string,
  id: string,
  action: string,
  why: string,
) {
  const before = await w.state(type, id);
  const reviewed = await w.review(type, id, action);
  assert.equal(reviewed.review.moveLines?.[0]?.outcome, 'wrongState', why);
  assert.equal(reviewed.grant, undefined, why);
  assert.notEqual(
    await refusal(
      w.confirm(type, action, {
        ...reviewed,
        input: {
          recordId: id,
          expectedRevision: (await w.world.read(type, id)).revision,
        },
      }),
    ),
    null,
    why,
  );
  assert.equal(await w.state(type, id), before, why);
  return reviewed.review.moveLines![0]!;
}
async function prepared(w: Edges, code: string) {
  const make = await w.setting(code);
  const unit = (await make.unit(`Loader ${code}`)).recordId;
  const rental = await w.agreedRental(make, `Rental ${code}`, at(1), at(3), {
    unit_out: unit,
  });
  await press(w, TYPES.rental, rental, 'prepare_unit', 'move', 'prepared');
  assert.equal(await w.state(TYPES.unit, unit), 'being_prepared');
  return { make, unit, rental };
}
async function onHire(w: Edges, code: string) {
  const one = await prepared(w, code);
  await press(w, TYPES.rental, one.rental, 'start_hire', 'move', 'handed out');
  assert.equal(await w.state(TYPES.unit, one.unit), 'out');
  return one;
}
async function freedByHand(w: Edges, unit: string, by: string, why: string) {
  const error = await refusal(w.move(TYPES.unit, unit, by));
  assert.equal(error, null, `${why}: ${String(error)}`);
  assert.equal(await w.state(TYPES.unit, unit), 'available');
}

test('a rental whose return can be undone holds its unit only until the return', async () => {
  const w = await shared();
  const { make, unit, rental } = await onHire(w, 'B1');
  await press(w, TYPES.rental, rental, 'end_hire', 'move', 'could not end');
  assert.equal(await w.state(TYPES.unit, unit), 'awaiting_check');
  // Undone while the unit waits for its check: the rental holds it again.
  await press(w, TYPES.rental, rental, 'undo_return', 'move', 'not undone');
  assert.equal(await w.state(TYPES.rental, rental), 'on_hire');
  assert.equal(await w.state(TYPES.unit, unit), 'out');
  await w.move(TYPES.unit, unit, 'take_to_check');
  assert.equal(
    (await refusal(w.move(TYPES.unit, unit, 'checked')))?.code,
    'MODULE_RECORD_STILL_HELD',
    'the rental is on hire again and does not hold its unit',
  );
  await press(w, TYPES.rental, rental, 'end_hire', 'alreadyMoved', 'no end');
  await freedByHand(
    w,
    unit,
    'checked',
    'a finished rental still holds its unit',
  );
  // Checked and free: the undo starts from the check, so it takes nothing.
  await refused(
    w,
    TYPES.rental,
    rental,
    'undo_return',
    'the rental went back on hire without its unit',
  );
  // Out on another rental: it is not taken a second time.
  const next = await w.agreedRental(make, 'Rental B1 next', at(5), at(6), {
    unit_out: unit,
  });
  await press(w, TYPES.rental, next, 'prepare_unit', 'move', 'not prepared');
  await press(w, TYPES.rental, next, 'start_hire', 'move', 'not started');
  const line = await refused(
    w,
    TYPES.rental,
    rental,
    'undo_return',
    'two rentals had one unit on hire',
  );
  assert.deepEqual(line.heldBy, [
    { entityId: entity(TYPES.rental), recordId: next },
  ]);
  assert.equal(await w.state(TYPES.unit, unit), 'out');
});

test('an undo reviewed while the unit was free is not used once another record has it', async () => {
  const w = await shared();
  const { make, unit, rental } = await onHire(w, 'B2');
  await press(w, TYPES.rental, rental, 'end_hire', 'move', 'could not end');
  const early = await w.review(TYPES.rental, rental, 'undo_return');
  assert.equal(early.review.moveLines?.[0]?.outcome, 'move');
  await w.move(TYPES.unit, unit, 'checked');
  const next = await w.agreedRental(make, 'Rental B2 next', at(5), at(6), {
    unit_out: unit,
  });
  await press(w, TYPES.rental, next, 'prepare_unit', 'move', 'not prepared');
  await press(w, TYPES.rental, next, 'start_hire', 'move', 'not started');
  assert.equal(
    (await refusal(w.confirm(TYPES.rental, 'undo_return', early)))?.code,
    'MODULE_LINKED_STEP_REFUSED',
  );
  assert.equal(await w.state(TYPES.rental, rental), 'closed');
});

test('a job whose check can fail again holds its unit only while it repairs, and a job closed by hand holds none', async () => {
  const w = await shared();
  const make = await w.setting('B3');
  const unit = (await make.unit('Loader B3')).recordId;
  const job = async (name: string) => {
    const { recordId } = await make.job(name, unit);
    await w.move(TYPES.job, recordId, 'open');
    return recordId;
  };
  // Never had the unit: closed by hand while it is free.
  await w.move(TYPES.job, await job('Job B3 by hand'), 'close');
  const a = await job('Job B3');
  const take = (id: string) =>
    press(w, TYPES.job, id, 'take_unit_in', 'move', 'not taken in');
  await take(a);
  await press(w, TYPES.job, a, 'return_unit_for_check', 'move', 'no return');
  assert.equal(await w.state(TYPES.job, a), 'closed');
  assert.equal(await w.state(TYPES.unit, unit), 'awaiting_check');
  await press(w, TYPES.job, a, 'check_failed_again', 'move', 'not reopened');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.equal(
    (await refusal(w.move(TYPES.unit, unit, 'back_in_service')))?.code,
    'MODULE_RECORD_STILL_HELD',
  );
  await press(w, TYPES.job, a, 'return_unit_for_check', 'move', 'no return');
  await freedByHand(w, unit, 'checked', 'a finished job still holds its unit');
  // A later job is alone with it: two closed ones do not keep it back.
  const later = await job('Job B3 later');
  await take(later);
  await press(
    w,
    TYPES.job,
    later,
    'return_unit_to_service',
    'move',
    'a closed job kept the unit in repair',
  );
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('a prepared rental whose unit was changed does not go on hire without it', async () => {
  const w = await shared();
  const { make, unit, rental } = await prepared(w, 'B4');
  const second = (await make.unit('Loader B4 second')).recordId;
  const link = async (target: string) => {
    const input = {
      recordId: rental,
      expectedRevision: (await w.world.read(TYPES.rental, rental)).revision,
      target,
    };
    const { entry, operationGateway, operationMediation } = w.world.runtime;
    const done = await entry.run(manager, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: SET_UNIT,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: operationMediation.issueConfirmationGrant(
            view,
            SET_UNIT,
            input,
          ),
        },
        operationMediation.issueInvocation(view, 'UI', COMPANY),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  await link(second);
  const line = await refused(
    w,
    TYPES.rental,
    rental,
    'start_hire',
    'the rental went on hire with a unit that stayed available',
  );
  assert.equal(line.heldBy, undefined);
  assert.equal(await w.state(TYPES.unit, second), 'available');
  // Nobody holds the first one any more; the second is prepared by hand.
  await w.move(TYPES.unit, second, 'prepare');
  await press(w, TYPES.rental, rental, 'start_hire', 'move', 'not started');
  assert.equal(await w.state(TYPES.unit, second), 'out');
  assert.equal(await w.state(TYPES.unit, unit), 'being_prepared');
});
