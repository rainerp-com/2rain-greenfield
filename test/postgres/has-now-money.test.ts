// postgres-suite: postgres-411 (estimate 229 s)
/**
 * HAS-NOW-1, review round 1 (B1): a record with money owed goes on being
 * billed and paid while its unit is out. What a customer pays is never refused
 * because a thing is out; voiding the record, which ends it, is.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { booked } from '../helpers/booking-edges-exchange.js';
import { moneyWorld, NOTE } from '../helpers/has-now-world.js';

let opened: ReturnType<typeof moneyWorld> | undefined;
const shared = () => (opened ??= moneyWorld('has-now-money'));
after(async () => {
  await (await opened)?.close().catch(() => undefined);
});
const refusal = async (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );

test('a hire is billed, paid in part and paid in full while its unit is out', async () => {
  const w = await shared();
  const note = await w.note();
  const hire = await booked(
    w,
    NOTE,
    'Hire billed',
    await w.trailer(),
    false,
    {},
    note.id,
  );
  await hire.handOver();
  assert.equal(
    await refusal(note.issue()),
    null,
    'the bill of a hire cannot be issued while its unit is out',
  );
  assert.equal(await w.state(NOTE, note.id), 'open');
  assert.equal(await refusal(w.pay(note.id, '40')), null);
  assert.equal(await w.state(NOTE, note.id), 'partially_settled');
  assert.equal(
    await refusal(w.pay(note.id, '60')),
    null,
    'a customer’s payment is refused because a unit is out',
  );
  assert.equal(await w.state(NOTE, note.id), 'settled');
  await hire.giveBack();
});

test('voided, which ends it, only once the unit is back', async () => {
  const w = await shared();
  const note = await w.note();
  const hire = await booked(
    w,
    NOTE,
    'Hire voided',
    await w.trailer(),
    false,
    {},
    note.id,
  );
  await hire.handOver();
  await note.issue();
  const refused = await refusal(note.void());
  assert.equal(
    await w.state(NOTE, note.id),
    'open',
    'the hire was voided while its unit is out',
  );
  assert.match(
    String(refused?.message),
    /cannot go ahead while this record has an open booking: Loader \(in use\)\. Cancel or return the booking first/u,
  );
  await hire.giveBack();
  assert.equal(await refusal(note.void()), null);
  assert.equal(await w.state(NOTE, note.id), 'void');
});
