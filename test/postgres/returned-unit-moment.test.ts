// postgres-suite: postgres-153 (estimate 180 s)
/**
 * GREEN-TAG-1 (review round 2) on the configured company, without a browser:
 * what happens at one moment. A part asked for while its repair is released,
 * and a record opened by a move, each also with one connection and nothing to
 * spare.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { onPoolOfOne, pressedTogether } from '../helpers/pool-of-one.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () => (opened ??= returnedUnitWorld('returned-unit-moment'));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});

/** A unit of a kind with one question, out with a customer. */
async function out(code: string) {
  const w = await shared();
  const make = await w.setting(code);
  const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
  const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
  const name = `Rental ${code}`;
  return { w, make, unit, name, ...(await w.rentOut(make, unit, name)) };
}

/** A repair whose own work is settled, reviewed for its release. */
async function repaired(code: string) {
  const one = await out(code);
  const { w, make, rental, booking } = one;
  const { TYPES, CHECK } = w;
  const check = (await w.press(rental, 'return', booking)).opened!;
  await w.answer(w.LINES, check, ['fail']);
  const repair = (await w.move(CHECK, check, 'not_usable')).opened!.recordId;
  await w.answer(w.FINDINGS, repair, ['pass']);
  const reviewed = await w.review(TYPES.job, repair, 'return_unit_to_service');
  return {
    ...one,
    repair,
    release: () => w.confirm(TYPES.job, 'return_unit_to_service', reviewed),
    ask: () =>
      w.world.create(
        `${TYPES.job}_lines`,
        { line_number: '1', description: 'Seals', quantity: '2', charge: '0' },
        { parent: repair, product: make.item },
      ),
  };
}

test('a part asked for at the moment of the release is refused, or the release is', async () => {
  const together = <T>(runs: () => Promise<T>[]) => Promise.allSettled(runs());
  for (const [code, one, askFirst] of [
    ['G1', false, false],
    ['G2', false, true],
    ['G3', true, false],
    ['G4', true, true],
  ] as const) {
    const { w, unit, repair, release, ask } = await repaired(code);
    const { TYPES } = w;
    const both = () =>
      together<unknown>(() =>
        askFirst ? [ask(), release()] : [release(), ask()],
      );
    const results = one
      ? await onPoolOfOne('a release and a part asked for', both)
      : await both();
    const [asked, released] = askFirst ? results : [...results].reverse();
    const wins = results.filter((r) => r.status === 'fulfilled');
    assert.equal(
      wins.length,
      1,
      `not exactly one of the release and the part won (${code}): ${JSON.stringify(results)}`,
    );
    assert.deepEqual(
      [
        await w.state(TYPES.job, repair),
        await w.state(TYPES.unit, unit),
        (await w.linesOf(`${TYPES.job}_lines`, repair)).length,
      ],
      released!.status === 'fulfilled'
        ? ['closed', 'available', 0]
        : ['unit_in_repair', 'in_repair', 1],
      `${code}: ${asked!.status}`,
    );
  }
});

test('a record opened by a move asks for no second connection, alone or six at once', async () => {
  const checks: (Pick<
    Awaited<ReturnType<typeof out>>,
    'w' | 'name' | 'unit'
  > & {
    readonly check: string;
  })[] = [];
  for (const code of ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7']) {
    const { w, name, unit, rental, booking } = await out(code);
    const check = (await w.press(rental, 'return', booking)).opened!;
    await w.answer(w.LINES, check, ['fail']);
    checks.push({ w, name, unit, check });
  }
  const press = ({ w, check }: (typeof checks)[number]) =>
    w.move(w.CHECK, check, 'not_usable');
  const [alone, ...others] = checks;
  assert.ok((await onPoolOfOne('Not usable', () => press(alone!))).opened);
  const six = await pressedTogether('six checks at one moment', () =>
    others.map(press),
  );
  assert.equal(new Set(six.map((one) => one.opened!.recordId)).size, 6);
  for (const { w, name, unit } of checks) {
    const jobs = await w.named(w.TYPES.job, name);
    assert.equal(jobs.length, 1);
    assert.equal(
      await w.state(w.TYPES.job, jobs[0]!.recordId),
      'unit_in_repair',
    );
    assert.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
  }
});
