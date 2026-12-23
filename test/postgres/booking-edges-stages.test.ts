// postgres-suite: postgres-230 (estimate 200 s)
/**
 * BOOKING-EDGES-1, review round 1 (B2): a unit is never stuck. A rental keeps
 * it "Out" and a job keeps it "In repair"; whoever finishes first always lets
 * go of its own hold, and the last one brings the unit back by the move the
 * unit's own design has from where it stands, or leaves it for a press by
 * hand. Also "refuse while booked", alone and in a race with a Hold.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import {
  edgesRelease,
  edgesWorld,
  op,
} from '../helpers/booking-edges-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { linkedMoveLine } from '../../apps/web/src/linked-step-review.js';
import type { LinkedMoveReviewLine } from '../../packages/runtime/src/semantic-operation-gateway.js';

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
/** The unit's further stages, a rental that takes the unit out itself, and a
 * job that takes in a unit that is out. */
const CHANGES = [
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.unit),
    states: [
      { label: 'Out', role: 'inProgress' },
      { label: 'Awaiting check', role: 'attention' },
      { label: 'Quarantine', role: 'blocked' },
    ],
    transitions: [
      { label: 'Hand out', from: 'Available', to: 'Out' },
      { label: 'Take back', from: 'Out', to: 'Available' },
      { label: 'Repair from hire', from: 'Out', to: 'In repair' },
      { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
      { label: 'Repair again', from: 'Awaiting check', to: 'In repair' },
      { label: 'Put in quarantine', from: 'In repair', to: 'Quarantine' },
      { label: 'Release', from: 'Quarantine', to: 'Available' },
    ],
  },
  { kind: 'requireApproval', entity: entity(TYPES.unit), action: 'Release' },
  {
    kind: 'guardMove',
    entity: entity(TYPES.unit),
    action: 'Hand out',
    requires: { kind: 'notBooked' },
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
    states: [{ label: 'On hire', role: 'inProgress' }],
    transitions: [
      { label: 'Start hire', from: 'Agreed', to: 'On hire' },
      { label: 'End hire', from: 'On hire', to: 'Closed' },
    ],
  },
  step(TYPES.rental, 'Start hire', 'unit_out', 'hand_out'),
  step(TYPES.rental, 'End hire', 'unit_out', 'take_back'),
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.job),
    states: [],
    transitions: [
      { label: 'Take unit from hire', from: 'Open', to: 'Unit in repair' },
    ],
  },
  step(
    TYPES.job,
    'Take unit from hire',
    'fleet_unit',
    'repair_from_hire',
    'keeps',
  ),
] as unknown as CustomizationPatch[];
const BLOCKED = ['in_repair', 'out', 'awaiting_check', 'quarantine'];

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld(
    'booking-edges-stages',
    edgesRelease(CHANGES, BLOCKED),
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
const DAY = 86_400_000;
const at = (days: number) =>
  `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}T09:00`;
const GIVE = 'return_unit_to_service';

/** The review's line, as the page says it. */
const said = (line: LinkedMoveReviewLine) =>
  linkedMoveLine(line, {
    step: line.operationId.split('_action_')[1]!,
    target: 'Fleet units',
    targetName: 'Loader',
    state: (id) => String(id).split(`state.${TYPES.unit}_`)[1] ?? 'unknown',
  });
async function press(
  w: Edges,
  type: string,
  id: string,
  action: string,
  outcome: string,
) {
  const reviewed = await w.review(type, id, action);
  const line = reviewed.review.moveLines?.[0];
  assert.equal(
    line?.outcome,
    outcome,
    `${action} could not let go: ${JSON.stringify(reviewed.review)}`,
  );
  await w.confirm(type, action, reviewed);
  return line!;
}
/** A unit out on a rental, broken there, and taken into a job. */
async function outAndBroken(w: Edges, code: string) {
  const make = await w.setting(code);
  const unit = (await make.unit(`Loader ${code}`)).recordId;
  const rental = await w.agreedRental(make, `Rental ${code}`, at(1), at(3), {
    unit_out: unit,
  });
  const job = (await make.job(`Job ${code}`, unit)).recordId;
  await w.move(TYPES.job, job, 'open');
  await press(w, TYPES.rental, rental, 'start_hire', 'move');
  assert.equal(await w.state(TYPES.unit, unit), 'out');
  await press(w, TYPES.job, job, 'take_unit_from_hire', 'move');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  return { unit, rental, job };
}

test('a rental and a job hold one unit; the job finishes first, and the rental brings it back from where it stands', async () => {
  const w = await shared();
  const { unit, rental, job } = await outAndBroken(w, 'S1');
  await press(w, TYPES.job, job, GIVE, 'stillHeld');
  assert.equal(await w.state(TYPES.job, job), 'closed');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.equal(
    (await refusal(w.move(TYPES.unit, unit, 'back_in_service')))?.code,
    'MODULE_RECORD_STILL_HELD',
  );
  // The rental's own step starts from Out; the unit has another way back.
  const line = await press(w, TYPES.rental, rental, 'end_hire', 'move');
  assert.equal(line.operationId, op(`${TYPES.unit}_action_back_in_service`));
  assert.match(said(line), /from in_repair to available/u);
  assert.equal(await w.state(TYPES.rental, rental), 'closed');
  assert.equal(
    await w.state(TYPES.unit, unit),
    'available',
    'nobody holds the unit and it did not come back',
  );
});

test('the rental finishes first although the unit is in another stage by then', async () => {
  const w = await shared();
  const { unit, rental, job } = await outAndBroken(w, 'S2');
  const line = await press(w, TYPES.rental, rental, 'end_hire', 'stillHeld');
  assert.match(said(line), /^Fleet units Loader stays in_repair: /u);
  assert.equal(await w.state(TYPES.rental, rental), 'closed');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  await press(w, TYPES.job, job, GIVE, 'move');
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('without a move from where the unit stands the hold ends all the same, and the unit is free to be moved by hand', async () => {
  const w = await shared();
  const jobOn = async (code: string, away: string) => {
    const make = await w.setting(code);
    const unit = (await make.unit(`Loader ${code}`)).recordId;
    const job = (await make.job(`Job ${code}`, unit)).recordId;
    await w.move(TYPES.job, job, 'open');
    await press(w, TYPES.job, job, 'take_unit_in', 'move');
    await w.move(TYPES.unit, unit, away);
    return { unit, job };
  };
  const check = await jobOn('S3', 'send_to_check');
  const noMove = await press(w, TYPES.job, check.job, GIVE, 'letGo');
  assert.equal(
    said(noMove),
    "Fleet units Loader stays awaiting_check. Fleet units has no action from awaiting_check to available; whoever manages Customize can add one. Confirming finishes this record's part, and this record no longer holds it.",
  );
  assert.equal(await w.state(TYPES.job, check.job), 'closed');
  assert.equal(await w.state(TYPES.unit, check.unit), 'awaiting_check');
  await w.move(TYPES.unit, check.unit, 'repair_again');
  await w.move(TYPES.unit, check.unit, 'back_in_service');
  assert.equal(await w.state(TYPES.unit, check.unit), 'available');
  // A move that needs an approval is a person's to ask for, on the unit.
  const kept = await jobOn('S4', 'put_in_quarantine');
  const byHand = await press(w, TYPES.job, kept.job, GIVE, 'letGo');
  assert.equal(
    said(byHand),
    "Fleet units Loader stays quarantine. Somebody who may brings it to available by pressing release on it. Confirming finishes this record's part, and this record no longer holds it.",
  );
  assert.equal(await w.state(TYPES.unit, kept.unit), 'quarantine');
});

test('a review made while nobody else held the unit is not used once somebody does', async () => {
  const w = await shared();
  const make = await w.setting('S5');
  const unit = (await make.unit('Loader S5')).recordId;
  const jobs = [];
  for (const name of ['A', 'B']) {
    const { recordId } = await make.job(`Job S5${name}`, unit);
    await w.move(TYPES.job, recordId, 'open');
    jobs.push(recordId);
  }
  const [a, b] = jobs as [string, string];
  await press(w, TYPES.job, a, 'take_unit_in', 'move');
  await w.move(TYPES.unit, unit, 'send_to_check');
  await w.move(TYPES.unit, unit, 'repair_again');
  const alone = await w.review(TYPES.job, a, GIVE);
  assert.equal(alone.review.moveLines?.[0]?.outcome, 'move');
  await press(w, TYPES.job, b, 'take_unit_in', 'alreadyMoved');
  assert.equal(
    (await refusal(w.confirm(TYPES.job, GIVE, alone)))?.code,
    'MODULE_LINKED_STEP_REFUSED',
  );
  assert.equal(await w.state(TYPES.job, a), 'unit_in_repair');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
});

test('a rule that refuses while booked: by hand, and against a Hold at the same moment', async () => {
  const w = await shared();
  const make = await w.setting('S6');
  const unit = (await make.unit('Loader S6')).recordId;
  const [starts, ends] = [at(5), at(7)];
  const rental = await w.agreedRental(make, 'Rental S6', starts, ends);
  await w.book(rental, unit, starts, ends);
  const refused = await refusal(w.move(TYPES.unit, unit, 'hand_out'));
  assert.equal(
    await w.state(TYPES.unit, unit),
    'available',
    'a booked unit left although the rule refuses it',
  );
  assert.equal(
    refused?.code,
    'MODULE_TRANSITION_GUARD_REFUSED',
    String(refused),
  );
  assert.equal(
    refused.message,
    `Hand out is not possible now. Loader S6 is booked: Rental orders Rental S6, confirmed, ${starts.replace('T', ' ')} to ${ends.replace('T', ' ')}. Nothing was changed.`,
  );
  // Not booked: it goes. Then both at once, a few times: never both.
  const won = new Set<string>();
  for (let round = 0; round < 4; round += 1) {
    const other = (await make.unit(`Loader S6 ${String(round)}`)).recordId;
    const order = await w.agreedRental(
      make,
      `Rental S6 ${String(round)}`,
      starts,
      ends,
    );
    const [held, left] = await Promise.all([
      refusal(w.book(order, other, starts, ends)),
      refusal(w.move(TYPES.unit, other, 'hand_out')),
    ]);
    assert.ok(
      held !== null || left !== null,
      'the unit was booked and left at the same moment',
    );
    won.add(held === null ? 'booked' : 'left');
    assert.equal(
      await w.state(TYPES.unit, other),
      left === null ? 'out' : 'available',
    );
  }
  assert.ok(won.size > 0);
});
