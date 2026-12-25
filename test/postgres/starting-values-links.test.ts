// postgres-suite: postgres-486 (estimate 170 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL: the link of a saved job is changed. A price
 * nobody typed over follows, a typed one stays, also with two people at once.
 *
 * Jobs and customers are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CALL_OUT,
  field,
  HOURLY,
  JOBS,
  OWN_PRICE,
} from '../helpers/starting-values-fixture.js';
import { FROM, openStartingShop } from '../helpers/starting-values-shop.js';

type Json = Record<string, unknown>;
let shared: ReturnType<typeof openStartingShop> | undefined;
const shop = () => (shared ??= openStartingShop('starting-links', true));

test('another customer: a value nobody typed over follows, a typed one stays', async () => {
  const s = await shop();
  const [a, b, none] = [
    (await s.customer('85.00')).recordId,
    (await s.customer('60.00')).recordId,
    (await s.customer()).recordId,
  ];
  const job = async (values: Json, of?: string) =>
    (
      await s.create(
        JOBS,
        { name: 'Job', hours: '2', ...values },
        of ? { customer: of } : {},
      )
    ).recordId;
  const looked = await job({}, a);
  const done = await s.relink(looked, b);
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.equal(
    Number(done.readBack!.values[HOURLY]),
    60,
    'the answer of the press is not the record as saved',
  );
  assert.deepEqual(await s.shown(looked), [60, 60, FROM]);
  // What is worked out from it follows in the same press.
  const { values } = await s.read(s.w.ana, JOBS, looked);
  assert.equal(Number(values[field(`${JOBS}_labour`)]), 120);
  await s.relink(looked, none);
  assert.deepEqual(await s.shown(looked), [95, 95, 'Set amount']);
  await s.relink(looked, null);
  assert.deepEqual(await s.shown(looked), [95, 95, 'Set amount']);

  const over = await job({ hourly_price: '80.00' }, a);
  await s.relink(over, b);
  assert.deepEqual(await s.shown(over), [80, 60, `Typed over: ${FROM}`]);
  assert.equal(
    Number((await s.read(s.w.ana, JOBS, over)).values[field(`${JOBS}_labour`)]),
    160,
  );
});

test('only the link a value came from moves it', async () => {
  const s = await shop();
  const [customer, payer, other] = [
    (await s.customer('85')).recordId,
    (await s.customer('60')).recordId,
    (await s.customer('70')).recordId,
  ];
  const price = async (id: string, to: string) => {
    const { revision } = await s.read(s.w.ana, 'party', id);
    const done = await s.invoke(s.w.ana, 'party_update', {
      recordId: id,
      expectedRevision: revision,
      patch: { [OWN_PRICE]: to },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const made = async (links: Record<string, string>) =>
    (await s.create(JOBS, { name: 'Job' }, links)).recordId;
  // It came from the customer: another payer reads no price again.
  const first = await made({ customer, payer });
  assert.deepEqual(await s.shown(first, CALL_OUT), [85, 85, FROM]);
  await price(customer, '90');
  await s.relink(first, other, 'payer');
  assert.deepEqual(await s.shown(first, CALL_OUT), [85, 85, FROM]);
  // It came from the payer: that one's price follows, not the customer's.
  const bare = (await s.customer()).recordId;
  const second = await made({ customer: bare, payer });
  const FROM_PAYER = 'Hourly price of Payer';
  assert.deepEqual(await s.shown(second, CALL_OUT), [60, 60, FROM_PAYER]);
  await price(bare, '99');
  await s.relink(second, other, 'payer');
  assert.deepEqual(await s.shown(second, CALL_OUT), [70, 70, FROM_PAYER]);
  await s.relink(second, null, 'payer');
  assert.equal((await s.shown(second, CALL_OUT))[0], null);
});

test('two people at once on one job: the price is the one of its customer', async () => {
  const s = await shop();
  const [a, b] = [
    (await s.customer('85')).recordId,
    (await s.customer('60')).recordId,
  ];
  for (let round = 0; round < 4; round += 1) {
    const { recordId } = await s.create(
      JOBS,
      { name: 'Race' },
      { customer: a },
    );
    const { revision } = await s.read(s.w.ana, JOBS, recordId);
    const [moved] = await Promise.allSettled([
      s.relink(recordId, b),
      s.invoke(s.w.ben, `${JOBS}_update`, {
        recordId,
        expectedRevision: revision,
        patch: { [field(`${JOBS}_note`)]: 'Meanwhile' },
      }),
    ]);
    // Whoever came first, the price is the one of the customer it ends with.
    const price =
      moved.status === 'fulfilled' && moved.value.outcome === 'succeeded'
        ? 60
        : 85;
    assert.deepEqual(await s.shown(recordId), [price, price, FROM]);
  }
});
