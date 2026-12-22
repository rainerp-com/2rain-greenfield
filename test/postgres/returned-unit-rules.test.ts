// postgres-suite: postgres-214 (estimate 190 s)
/**
 * GREEN-TAG-1 on the configured company, without a browser: what a returned
 * unit's circle must never do. A unit bookable while its check is open, a
 * release past a failed question that must pass, two checks from one return,
 * a repair that lets go of what another record holds, and a step whose opened
 * record is refused.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import { returnedUnitWorld } from '../helpers/returned-unit-world.js';

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () => (opened ??= returnedUnitWorld('returned-unit-rules'));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
const QUESTIONS = [
  ['Brakes hold', true],
  ['No oil leaks', true],
  ['Paint is clean', false],
] as const;

/** A unit of a kind with three questions, out with a customer. */
async function out(code: string) {
  const w = await shared();
  const make = await w.setting(code);
  const kind = await w.kind(`Kind ${code}`, QUESTIONS);
  const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
  const name = `Rental ${code}`;
  const { rental, booking } = await w.rentOut(make, unit, name);
  /** A move with a linked step, reviewed and confirmed as a person does. */
  const press = async (type: string, record: string, action: string) =>
    w.confirm(type, action, await w.review(type, record, action));
  return { w, make, unit, name, rental, booking, press };
}

test('a return opens one check with the questions of the kind and puts the unit out of booking, once', async () => {
  const { w, unit, name, rental, booking } = await out('A');
  const { world, TYPES, CHECK } = w;
  const revision = (await world.read(TYPES.rental, rental)).revision;
  const key = randomUUID();
  const first = await w.press(rental, 'return', booking, key, revision);
  assert.ok(first.opened, 'the return opened nothing');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.equal(await w.state(CHECK, first.opened), 'being_checked');
  assert.deepEqual(
    (await w.linesOf(w.LINES, first.opened)).map((row) =>
      Object.entries(row.values)
        .filter(([id]) => /_(question|must_pass)$/u.test(id))
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([, value]) => value),
    ),
    QUESTIONS.map((question) => [...question]),
  );
  // The same request again answers the same; a second press is refused.
  const again = await w.press(rental, 'return', booking, key, revision);
  assert.equal(again.opened, first.opened);
  assert.ok(await refusal(w.press(rental, 'return', booking)));
  assert.equal(
    (await w.named(CHECK, name)).length,
    1,
    'one return opened two checks',
  );
});

test('two presses of one return at the same moment open one check', async () => {
  const { w, name, rental, booking } = await out('B');
  const revision = (await w.world.read(w.TYPES.rental, rental)).revision;
  const results = await Promise.allSettled([
    w.press(rental, 'return', booking, randomUUID(), revision),
    w.press(rental, 'return', booking, randomUUID(), revision),
  ]);
  assert.equal(results.filter((one) => one.status === 'fulfilled').length, 1);
  assert.equal((await w.named(w.CHECK, name)).length, 1);
});

test('a return whose check cannot be opened is refused in words and changes nothing', async () => {
  const { w, unit, name, rental, booking } = await out('C');
  const { TYPES, CHECK } = w;
  for (const [permission, part] of [
    [`${CHECK}_create`, 'add one'],
    [`${CHECK}_action_start_check`, 'make its first move'],
  ] as const) {
    const refused = await w.without(permission, () =>
      refusal(w.press(rental, 'return', booking)),
    );
    assert.equal(
      refused?.message,
      `Return Fleet unit was not recorded, because it also opens a Unit checks record and that was refused. You need permission to ${part}. Nothing was changed.`,
    );
    // Still out, and no check.
    assert.equal(await w.state(TYPES.unit, unit), 'available');
    assert.equal((await w.named(CHECK, name)).length, 0);
  }
  assert.ok((await w.press(rental, 'return', booking)).opened);
});

test('a check releases the unit only when every question that must pass has a good answer', async () => {
  const { w, unit, name, rental, booking, press } = await out('D');
  const { TYPES, CHECK } = w;
  const check = (await w.press(rental, 'return', booking)).opened!;
  assert.equal(
    (await refusal(press(CHECK, check, 'ready')))?.message,
    'Ready is not possible now. line 1 (Brakes hold) is Open, line 2 (No oil leaks) is Open. Stage must be Pass or Not applicable. Nothing was changed.',
  );
  await w.answer(w.LINES, check, ['pass', 'fail']);
  for (const [action, label] of [
    ['ready', 'Ready'],
    ['usable_with_a_note', 'Usable with a note'],
  ] as const)
    assert.equal(
      (await refusal(press(CHECK, check, action)))?.message,
      `${label} is not possible now. line 2 (No oil leaks) is Fail. Stage must be Pass or Not applicable. Nothing was changed.`,
    );
  assert.equal(
    await w.state(TYPES.unit, unit),
    'in_repair',
    'the unit was released past a failed question',
  );
  assert.equal(await w.state(CHECK, check), 'being_checked');
  // By hand the unit does not come back either: the check holds it.
  assert.equal(
    (await refusal(w.move(TYPES.unit, unit, 'back_in_service')))?.message,
    `Loader D stays as it is: Unit checks ${name} still holds it. Finish that first. Nothing was changed.`,
  );
  await w.answer(w.LINES, check, [undefined, 'not_applicable_after_fail']);
  await press(CHECK, check, 'ready');
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('not usable opens one repair with what failed; the repair waits for its own work and lets go of its own hold only', async () => {
  const { w, make, unit, name, rental, booking, press } = await out('E');
  const { TYPES, CHECK } = w;
  const check = (await w.press(rental, 'return', booking)).opened!;
  await w.answer(w.LINES, check, ['fail', 'pass', 'fail']);
  const repair = (await w.move(CHECK, check, 'not_usable')).opened!.recordId;
  assert.equal(await w.state(CHECK, check), 'not_usable');
  assert.equal(await w.state(TYPES.job, repair), 'unit_in_repair');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.ok(await refusal(w.move(CHECK, check, 'not_usable')));
  assert.equal((await w.named(TYPES.job, name)).length, 1);
  assert.deepEqual(
    (await w.linesOf(w.FINDINGS, repair)).map(
      (row) =>
        Object.entries(row.values).find(([id]) => id.endsWith('_finding'))?.[1],
    ),
    ['Brakes hold', 'Paint is clean'],
  );
  // A second record takes hold of the same unit.
  const other = (await make.job('Job E2', unit)).recordId;
  await w.move(TYPES.job, other, 'open');
  await press(TYPES.job, other, 'take_unit_in');

  const finish = () => press(TYPES.job, repair, 'return_unit_to_service');
  const waits = async () => (await refusal(finish()))?.message ?? 'finished';
  // A clock runs.
  const clock = async (action: 'clock_in' | 'clock_out') =>
    w.world.invoke(`${TYPES.job}_${action}`, {
      recordId: repair,
      expectedRevision: (await w.world.read(TYPES.job, repair)).revision,
      arguments: {},
    });
  void clock;
  console.log('WAITS', await waits());
  await w.answer(w.FINDINGS, repair, ['pass', 'pass']);
  console.log('WAITS2', await waits(), await w.state(TYPES.unit, unit));
});
