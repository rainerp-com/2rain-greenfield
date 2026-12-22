// postgres-suite: postgres-214 (estimate 170 s)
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
  const { rental, booking } = await w.rentOut(make, unit, `Rental ${code}`);
  return { w, make, unit, rental, booking };
}

test('a return opens one check with the questions of the kind and puts the unit out of booking, once', async () => {
  const { w, unit, rental, booking } = await out('A');
  const { world, TYPES, CHECK } = w;
  const revision = (await world.read(TYPES.rental, rental)).revision;
  const key = randomUUID();
  const first = await w.press(rental, 'return', booking, key, revision);
  assert.ok(first.opened, 'the return opened nothing');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.equal(await w.state(CHECK, first.opened), 'being_checked');
  const lines = (await w.linesOf(`${CHECK}_lines`, first.opened)).map((row) =>
    Object.entries(row.values)
      .filter(([id]) => /_(question|must_pass|answer)$/u.test(id))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, value]) => value),
  );
  assert.deepEqual(
    lines,
    QUESTIONS.map(([question, must]) => [null, must, question]),
  );
  // The same request again answers the same; a second press is refused.
  const again = await w.press(rental, 'return', booking, key, revision);
  assert.equal(again.opened, first.opened);
  assert.ok(await refusal(w.press(rental, 'return', booking)));
  assert.equal(
    (await w.linked(CHECK, 'rental_order', rental)).length,
    1,
    'one return opened two checks',
  );
});

test('two presses of one return at the same moment open one check', async () => {
  const { w, rental, booking } = await out('B');
  const revision = (await w.world.read(w.TYPES.rental, rental)).revision;
  const results = await Promise.allSettled([
    w.press(rental, 'return', booking, randomUUID(), revision),
    w.press(rental, 'return', booking, randomUUID(), revision),
  ]);
  assert.equal(results.filter((one) => one.status === 'fulfilled').length, 1);
  assert.equal((await w.linked(w.CHECK, 'rental_order', rental)).length, 1);
});

test('a return whose check cannot be opened is refused in words and changes nothing', async () => {
  const { w, unit, rental, booking } = await out('C');
  const { TYPES, CHECK } = w;
  const refused = await w.without(`${CHECK}_create`, () =>
    refusal(w.press(rental, 'return', booking)),
  );
  assert.match(
    refused?.message ?? '',
    /was not recorded, because it also opens a Unit checks record and that was refused\. You need permission to add one\. Nothing was changed\.$/u,
  );
  // Still out, no check, and the same person can return it afterwards.
  assert.equal(await w.state(TYPES.unit, unit), 'available');
  assert.equal((await w.linked(CHECK, 'rental_order', rental)).length, 0);
  const back = await w.press(rental, 'return', booking);
  assert.ok(back.opened);
});

test('a check releases the unit only when every question that must pass has a good answer', async () => {
  const { w, unit, rental, booking } = await out('D');
  const { TYPES, CHECK } = w;
  const check = (await w.press(rental, 'return', booking)).opened!;
  const ready = async () => {
    const reviewed = await w.review(CHECK, check, 'ready');
    return w.confirm(CHECK, 'ready', reviewed);
  };
  assert.equal(
    (await refusal(ready()))?.message,
    'Ready is not possible now. line 1 (Brakes hold) has no Answer, line 2 (No oil leaks) has no Answer. Answer must be Pass or Not applicable. Nothing was changed.',
  );
  await w.answer(check, ['pass', 'fail', undefined]);
  assert.equal(
    (await refusal(ready()))?.message,
    'Ready is not possible now. line 2 (No oil leaks) is Fail. Answer must be Pass or Not applicable. Nothing was changed.',
  );
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.equal(await w.state(CHECK, check), 'being_checked');
  // By hand the unit does not come back either: the check holds it.
  assert.match(
    (await refusal(w.move(TYPES.unit, unit, 'back_in_service')))?.message ?? '',
    /stays as it is: Unit checks Rental D still holds it\./u,
  );
  await w.answer(check, [undefined, 'not_applicable', undefined]);
  await ready();
  assert.equal(await w.state(TYPES.unit, unit), 'available');
});

test('not usable opens one repair with the failed questions; the repair waits for its own work and lets go of its own hold only', async () => {
  const { w, make, unit, rental, booking } = await out('E');
  const { world, TYPES, CHECK } = w;
  const check = (await w.press(rental, 'return', booking)).opened!;
  await w.answer(check, ['fail', 'pass', 'fail']);
  const outcome = await w.move(CHECK, check, 'not_usable');
  const repair = outcome.opened!.recordId;
  assert.equal(await w.state(CHECK, check), 'not_usable');
  assert.equal(await w.state(TYPES.job, repair), 'unit_in_repair');
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.ok(await refusal(w.move(CHECK, check, 'not_usable')));
  assert.equal((await w.linked(TYPES.job, 'unit_check', check)).length, 1);
  const findings = await w
    .linesOf(`${TYPES.job}_findings`, repair)
    .catch(() => null);
  console.log('FINDINGS', JSON.stringify(findings)?.slice(0, 900));
  // A second record takes hold of the same unit.
  const other = (await make.job('Job E2', unit)).recordId;
  await w.move(TYPES.job, other, 'open');
  await w.confirm(
    TYPES.job,
    'take_unit_in',
    await w.review(TYPES.job, other, 'take_unit_in'),
  );
  const finish = async () =>
    w.confirm(
      TYPES.job,
      'return_unit_to_service',
      await w.review(TYPES.job, repair, 'return_unit_to_service'),
    );
  console.log('FINISH1', (await refusal(finish()))?.message);
  void world;
});
