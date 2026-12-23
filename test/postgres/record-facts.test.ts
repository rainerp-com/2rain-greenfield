// postgres-suite: postgres-265 (estimate 160 s)
/**
 * FACTS-1 on the configured company, without a browser: what an action waits
 * for is decided for everybody, and told in figures, counts and names only to
 * a person who may read them.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { returnedUnitWorld } from '../helpers/returned-unit-world.js';

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () => (opened ??= returnedUnitWorld('record-facts'));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => (error as Error).message,
  );

test('what a repair still waits for is told in figures and names only to who may read them', async () => {
  const w = await shared();
  const { job, unit } = w.TYPES;
  const make = await w.setting('L1');
  const loader = (await make.unit('Loader L1')).recordId;
  const repair = (await make.job('Job L1', loader)).recordId;
  await w.move(job, repair, 'open');
  await w.confirm(
    job,
    'take_unit_in',
    await w.review(job, repair, 'take_unit_in'),
  );
  assert.equal(await w.state(unit, loader), 'in_repair');
  const line = await w.world.create(
    `${job}_lines`,
    { line_number: '1', description: 'Seals', quantity: '2', charge: '0' },
    { parent: repair, product: make.item },
  );
  const press = async () =>
    refusal(
      w.confirm(
        job,
        'return_unit_to_service',
        await w.review(job, repair, 'return_unit_to_service'),
      ),
    );
  const refused = (fact: string) =>
    `Return unit to service is not possible now. ${fact} Nothing was changed.`;
  assert.equal(
    await press(),
    refused(
      'Job L1 waits for its lines: line 1 (SKU-L1) has 2 not taken from stock.',
    ),
  );
  // The item alone is hidden: the figure stays, without a name.
  assert.equal(
    await w.without('item_read', press),
    refused('Job L1 waits for its lines: line 1 has 2 not taken from stock.'),
    'an item was named to a person who may not read items',
  );
  for (const permission of [
    `${job}_lines_read`,
    `${job}_lines_stock_slip_read`,
  ])
    assert.equal(
      await w.without(permission, press),
      refused(
        'Job L1 waits for its lines: something is still to be taken from stock or put back. You cannot see which.',
      ),
      `a figure was told without ${permission}`,
    );
  assert.equal(await w.state(job, repair), 'unit_in_repair');
  await w.world.invoke(`${job}_lines_archive`, {
    recordId: line.recordId,
    expectedRevision: line.revision,
  });

  // A re-check that is open: which one, only to who may read them.
  await w.world.create(
    `${job}_findings`,
    { line_number: '1', finding: 'Brakes hold' },
    { parent: repair },
  );
  assert.equal(
    await press(),
    refused('line 1 (Brakes hold) is Open. Stage must be Pass.'),
  );
  assert.equal(
    await w.without(`${job}_findings_read`, press),
    refused(
      'Job L1 waits for its lines, which you cannot see. Stage must be Pass.',
    ),
    'a line’s answer was told to a person who may not read the lines',
  );
  await w.answer(w.FINDINGS, repair, ['pass']);
  assert.equal(await press(), null);
  assert.equal(await w.state(job, repair), 'closed');
});
