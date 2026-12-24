// postgres-suite: postgres-262 (estimate 327 s)
/**
 * BOOKING-EDGES-1, review round 2 (A and B). A return that sends the unit to a
 * check first is a give-back like any other, although the check stops bookings
 * too: the rental holds the unit until then, lets go with that press wherever
 * the unit stands, and the unit is never Available while a record holds it.
 * And a warning on a line's action, which no other page can show, is read
 * before the person confirms.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import {
  edgesRelease,
  edgesWorld,
  op,
  pageOf,
} from '../helpers/booking-edges-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const LINE = `${TYPES.rental}_lines`;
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
      { label: 'Out', role: 'inProgress' },
      { label: 'Awaiting check', role: 'attention' },
    ],
    transitions: [
      { label: 'Hand out', from: 'Available', to: 'Out' },
      { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
      { label: 'Repair from hire', from: 'Out', to: 'In repair' },
      { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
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
    states: [{ label: 'On hire', role: 'inProgress' }],
    transitions: [
      { label: 'Start hire', from: 'Agreed', to: 'On hire' },
      { label: 'End hire', from: 'On hire', to: 'Closed' },
    ],
  },
  step(TYPES.rental, 'Start hire', 'unit_out', 'hand_out'),
  step(TYPES.rental, 'End hire', 'unit_out', 'take_to_check'),
  {
    kind: 'extendLifecycle',
    entity: entity(TYPES.job),
    states: [],
    transitions: [
      { label: 'Take unit from hire', from: 'Open', to: 'Unit in repair' },
      {
        label: 'Return unit for check',
        from: 'Unit in repair',
        to: 'Closed',
      },
    ],
  },
  step(
    TYPES.job,
    'Take unit from hire',
    'fleet_unit',
    'repair_from_hire',
    'keeps',
  ),
  step(TYPES.job, 'Return unit for check', 'fleet_unit', 'send_to_check'),
  // The review's line table: each machine of a rental links to a unit.
  {
    kind: 'addLineTable',
    entity: entity(TYPES.rental),
    label: 'Machines',
    fields: [{ label: 'Note', type: 'text' }],
  },
  {
    kind: 'addLink',
    entity: entity(LINE),
    label: 'Fleet unit',
    target: entity(TYPES.unit),
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: entity(LINE),
    initial: 'Planned',
    states: [
      { label: 'Planned', role: 'draft' },
      { label: 'With customer', role: 'inProgress' },
      { label: 'Back', role: 'success' },
    ],
    transitions: [
      { label: 'Hand over', from: 'Planned', to: 'With customer' },
      { label: 'Bring back', from: 'With customer', to: 'Back' },
    ],
  },
  {
    kind: 'guardMove',
    entity: entity(LINE),
    action: 'Hand over',
    requires: {
      kind: 'linkedIn',
      link: `${NS}:relation.${LINE}_fleet_unit`,
      states: ['Available'],
      whenEmpty: 'allow',
    },
    otherwise: 'warn',
  },
] as unknown as CustomizationPatch[];

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld(
    'booking-edges-check',
    edgesRelease(CHANGES, ['in_repair', 'out', 'awaiting_check']),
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
const FOR_CHECK = 'return_unit_for_check';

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
  return line!;
}
/** The unit goes out on a rental, and says so. */
async function onHire(w: Edges, code: string) {
  const make = await w.setting(code);
  const unit = (await make.unit(`Loader ${code}`)).recordId;
  const rental = await w.agreedRental(make, `Rental ${code}`, at(1), at(3), {
    unit_out: unit,
  });
  await press(w, TYPES.rental, rental, 'start_hire', 'move', 'handed out');
  return { make, unit, rental };
}
/** It breaks there and a job takes it in: two records hold it. */
async function outAndBroken(w: Edges, code: string) {
  const { make, unit, rental } = await onHire(w, code);
  const job = (await make.job(`Job ${code}`, unit)).recordId;
  await w.move(TYPES.job, job, 'open');
  await press(w, TYPES.job, job, 'take_unit_from_hire', 'move', 'taken in');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  return { unit, rental, job };
}
/** No press on the unit itself makes it bookable while a record holds it. */
async function staysHeld(w: Edges, unit: string, by: string) {
  const before = await w.state(TYPES.unit, unit);
  const refused = await refusal(w.move(TYPES.unit, unit, by));
  assert.equal(await w.state(TYPES.unit, unit), before);
  assert.equal(refused?.code, 'MODULE_RECORD_STILL_HELD', String(refused));
}

test('the job finishes first: the unit waits for the rental, whose return sends it to the check', async () => {
  const w = await shared();
  const { unit, rental, job } = await outAndBroken(w, 'C1');
  await press(
    w,
    TYPES.job,
    job,
    GIVE,
    'stillHeld',
    'the job freed a unit that is still on hire',
  );
  assert.equal(await w.state(TYPES.job, job), 'closed');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  await staysHeld(w, unit, 'back_in_service');
  // The rental's own step starts from Out; the unit has another way there.
  const line = await press(
    w,
    TYPES.rental,
    rental,
    'end_hire',
    'move',
    'the rental could not be ended',
  );
  assert.equal(line.operationId, op(`${TYPES.unit}_action_send_to_check`));
  assert.equal(await w.state(TYPES.rental, rental), 'closed');
  assert.equal(await w.state(TYPES.unit, unit), 'awaiting_check');
  await w.move(TYPES.unit, unit, 'checked');
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('the rental ends first although its unit is in repair by then', async () => {
  const w = await shared();
  const { unit, rental, job } = await outAndBroken(w, 'C2');
  await press(
    w,
    TYPES.rental,
    rental,
    'end_hire',
    'stillHeld',
    'the rental could not be ended',
  );
  assert.equal(await w.state(TYPES.rental, rental), 'closed');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  await staysHeld(w, unit, 'back_in_service');
  await press(w, TYPES.job, job, GIVE, 'move', 'the job could not finish');
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('both give back through the check, in either order, and only then it is checked', async () => {
  const w = await shared();
  for (const [code, rentalFirst] of [
    ['C3', true],
    ['C4', false],
  ] as const) {
    const { unit, rental, job } = await outAndBroken(w, code);
    const end = (what: string, outcome: string) =>
      press(w, TYPES.rental, rental, 'end_hire', outcome, what);
    const give = (what: string, outcome: string) =>
      press(w, TYPES.job, job, FOR_CHECK, outcome, what);
    const [first, last] = rentalFirst ? [end, give] : [give, end];
    await first(`${code}: the first could not end`, 'stillHeld');
    assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
    await staysHeld(w, unit, 'back_in_service');
    await last(`${code}: the last could not end`, 'move');
    assert.equal(await w.state(TYPES.rental, rental), 'closed');
    assert.equal(await w.state(TYPES.job, job), 'closed');
    assert.equal(await w.state(TYPES.unit, unit), 'awaiting_check');
    await w.move(TYPES.unit, unit, 'checked');
    assert.equal(await w.state(TYPES.unit, unit), 'available');
  }
});

test('“Checked” by hand is refused while the rental still holds the unit', async () => {
  const w = await shared();
  const { unit, rental } = await onHire(w, 'C5');
  // By hand between two blocked stages: allowed, and it frees nothing.
  await w.move(TYPES.unit, unit, 'take_to_check');
  await staysHeld(w, unit, 'checked');
  await press(
    w,
    TYPES.rental,
    rental,
    'end_hire',
    'alreadyMoved',
    'the rental could not be ended',
  );
  await w.move(TYPES.unit, unit, 'checked');
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('letting go while another holds the unit asks for no right on the unit; bringing it back does', async () => {
  const w = await shared();
  const { unit, rental, job } = await outAndBroken(w, 'C6');
  await w.without(`${TYPES.unit}_action_take_to_check`, () =>
    press(
      w,
      TYPES.rental,
      rental,
      'end_hire',
      'stillHeld',
      'a right on the unit was asked for although it does not move',
    ),
  );
  assert.equal(await w.state(TYPES.rental, rental), 'closed');
  await w.without(`${TYPES.unit}_action_back_in_service`, async () => {
    const { review } = await w.review(TYPES.job, job, GIVE);
    assert.equal(review.moveLines?.[0]?.outcome, 'permission');
  });
  await press(w, TYPES.job, job, GIVE, 'move', 'the job could not finish');
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('a line’s action says the owner’s warning before the yes', async () => {
  const w = await shared();
  const make = await w.setting('C7');
  const unit = (await make.unit('Loader C7')).recordId;
  const rental = (await make.rental('Rental C7', at(1), at(3))).recordId;
  const machine = async (note: string) =>
    (
      await w.world.create(
        LINE,
        { note, line_number: '1' },
        { parent: rental, fleet_unit: unit },
      )
    ).recordId;
  const review = async (line: string) => {
    const page = pageOf(w.world, TYPES.rental, rental, {
      type: LINE,
      recordId: line,
    });
    await page.post('hand_over');
    const html = await page.post('hand_over', { taskStage: 'prepare' });
    assert.match(html, /data-task-prepared/u, html);
    return html;
  };
  const first = await machine('One');
  assert.doesNotMatch(await review(first), /data-move-warning/u);
  await w.move(TYPES.unit, unit, 'send_to_repair');
  const warned = await review(first);
  assert.match(
    warned,
    /data-move-warning>[^<]*Fleet units Loader C7 is In repair, not Available\. You can still confirm\.</u,
    'the line was handed over without the owner’s warning',
  );
});

test('a Task that moves a record it creates itself says that it could not look at it', async () => {
  const w = await shared();
  const make = await w.setting('C8');
  const unit = (await make.unit('Loader C8')).recordId;
  const page = pageOf(w.world, TYPES.unit, unit);
  await page.post('spare_task');
  const html = await page.post('spare_task', { taskStage: 'prepare' });
  assert.match(html, /data-task-prepared/u, html);
  assert.match(
    html,
    /data-move-unlooked>Send to repair moves a record this Task creates first, so whether something speaks against it could not be looked at yet\.</u,
    'the Task was silent about a record nobody could look at',
  );
});
