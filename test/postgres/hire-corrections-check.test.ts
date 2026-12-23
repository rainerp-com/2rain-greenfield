// postgres-suite: postgres-305 (estimate 170 s)
/**
 * HIRE-CORRECT-1, slice 2, with GREEN-TAG-1: a return that opened a record
 * about the unit is taken back only once that record is cancelled, and the
 * next return opens its own: exactly one is ever open.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import { edgesRelease } from '../helpers/booking-edges-world.js';
import { composeUnstocked } from '../helpers/returned-unit-setup.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';
import { corrector } from '../helpers/hire-correct-world.js';

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () => {
  const company = composeUnstocked();
  const targets = slotCorrectionsTargets(company.authored);
  return (opened ??= returnedUnitWorld(
    'hire-corrections-check',
    edgesRelease(
      [
        draftSlotCorrections(targets, {
          action: 'allowCorrections',
          slotId: targets[0]!.slotId,
        }),
      ],
      undefined,
      undefined,
      company,
    ),
  ));
};
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const refused = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: unknown) => String((error as Error).message),
  );

test('a return is taken back only once what it opened is cancelled; the next return opens one, and one alone is open', async () => {
  const w = await shared();
  const { CHECK, TYPES } = w;
  const make = await w.setting('K1');
  const kind = await w.kind('Kind K1', [['Brakes hold', true]]);
  const unit = (await make.unit('Loader K1', { kind })).recordId;
  const { rental, booking } = await w.rentOut(make, unit, 'Rental K1');
  const { opened: check } = await w.press(rental, 'return', booking);
  assert.ok(check);
  const { correct, last } = corrector(w.world, TYPES.rental, 'unit');
  assert.match(
    await refused(correct(rental, { takeBack: true })),
    /booking\.correctionOpened/u,
  );
  assert.equal((await last(rental)).state, 'returned');
  await w.world.invoke(`${CHECK}_archive`, {
    recordId: check,
    expectedRevision: (await w.world.read(CHECK, check)).revision,
  });
  await correct(rental, { takeBack: true });
  const out = await last(rental);
  assert.equal(out.state, 'inUse');
  const again = await w.press(rental, 'return', out);
  assert.ok(again.opened && again.opened !== check);
  const checks = await w.world.list(`northstar.app:query.${CHECK}_list`);
  assert.deepEqual(
    checks.map((one) => one.recordId),
    [again.opened],
    'more than one is open for one return',
  );
});
