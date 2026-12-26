/**
 * CREDIT-FREES-1, PROOF-2 HIRE S38 and beside it: rent of 270.00 for three days
 * is billed, issued, credited and billed again, in the company of
 * `proof2-hire-money.ts`.
 */
import assert from 'node:assert/strict';

import { answering, type Answer } from './credit-frees-world.js';
import type { Money } from './proof2-hire-money.js';
import { CREDIT, INVOICE, later } from './proof2-hire-parts.js';

const JUNE = '2027-06-01T09:00';
const said = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { sentence?: string }) => error.sentence ?? error.message,
  );

export function rentAgain(m: Money) {
  const { w, h, alder } = m;
  const { issued } = answering(w.app.runtime, CREDIT);
  /** Three days out and back, billed 270.00 and issued. */
  const rented = async () => {
    const one = await m.kinded(alder, 'Small', JUNE, 3);
    await one.book();
    await one.out();
    await one.back(later(JUNE, 3));
    await h.billed(one, ['270.00']);
    await w.clock('2027-06-04T20:00');
    const invoice = await one.issue('2027-06-04');
    return { one, invoice };
  };
  const credit = async (
    invoice: string,
    amount: string,
    answer: Answer,
    day = '2027-06-05',
  ) => {
    await w.clock(`${day}T20:00`);
    const [line] = await w.linesOf(INVOICE, invoice);
    const id = await w.create(
      CREDIT,
      { name: 'Wrong', currency: 'CAD', document_date: day },
      { customer: alder, invoice },
    );
    await w.create(
      `${CREDIT}_lines`,
      { line_number: '1', amount: String(Number(amount)) },
      { parent: id, invoice_line: line!.recordId },
    );
    return { id, words: await issued(id, answer) };
  };
  const use = (id: string, invoice: string, amount: string) =>
    m.use('custom_credit_uses', CREDIT, id, invoice, amount);
  const voidCredit = async (id: string) =>
    said(w.press(`${CREDIT}_action_void`, await w.onRecord(CREDIT, id, {})));
  return { m, w, h, rented, credit, use, voidCredit };
}
type Rent = ReturnType<typeof rentAgain>;

/** S38: 270.00 credited whole; one press drafts 270.00 again, once. */
export async function creditedWhole({ m, w, h, rented, credit, use }: Rent) {
  const { one, invoice } = await rented();
  const { id } = await credit(invoice, '270.00', 'bill');
  assert.equal(await use(id, invoice, '270.00'), 'succeeded');
  assert.equal(await m.balance(INVOICE, invoice), '0.00');
  assert.deepEqual(await one.amounts(), [], 'the days still count as billed');
  await h.billed(one, ['270.00']);
  const again = await (w.clock('2027-06-06T20:00'), one.issue('2027-06-06'));
  assert.notEqual(again, invoice);
  assert.equal(await m.balance(INVOICE, again), '270.00');
  // Nothing more is billed, and the credit cannot be voided any more.
  await h.billed(one, ['270.00']);
}

/** 60.00 of 270.00: a price too high frees nothing. */
export async function creditedInPart({ m, h, rented, credit, use }: Rent) {
  const { one, invoice } = await rented();
  const { id, words: read } = await credit(invoice, '60.00', 'ask');
  assert.match(read, /Only a credit of all of a line can say/u);
  assert.equal(await use(id, invoice, '60.00'), 'succeeded');
  assert.equal(await m.balance(INVOICE, invoice), '210.00');
  await h.billed(one, ['270.00']);
}

/** The credit is voided: before and after the days are billed again. */
export async function creditVoided({ w, h, rented, credit, voidCredit }: Rent) {
  const { one, invoice } = await rented();
  const first = await credit(invoice, '270.00', 'bill');
  assert.equal(await voidCredit(first.id), 'done');
  await h.billed(one, ['270.00']);
  assert.equal((await w.charges(one.id))[0]!.invoice, invoice);
  const second = await credit(invoice, '270.00', 'bill');
  await h.billed(one, ['270.00']);
  assert.match(await voidCredit(second.id), /creditVoidBilledAgain/u);
  const again = await (w.clock('2027-06-06T20:00'), one.issue('2027-06-06'));
  assert.match(
    await voidCredit(second.id),
    /is billed on issued .+, so it would be billed twice/u,
  );
  assert.equal(await w.voided(INVOICE, again), 'succeeded');
  assert.equal(await voidCredit(second.id), 'done');
  await h.billed(one, ['270.00']);
  assert.deepEqual(
    (await w.charges(one.id)).map((c) => c.invoice),
    [invoice],
  );
}

/** Generate and the void of the credit at the same moment. */
export async function atOnce({ rented, credit, voidCredit }: Rent) {
  for (let k = 0; k < 4; k += 1) {
    const { one, invoice } = await rented();
    const { id } = await credit(invoice, '270.00', 'bill');
    await Promise.allSettled([one.generate(), voidCredit(id)]);
    assert.deepEqual(await one.amounts(), ['270.00'], 'the days stand twice');
  }
  // And two people press Generate at once.
  const { one, invoice } = await rented();
  await credit(invoice, '270.00', 'bill');
  await Promise.allSettled([one.generate(), one.generate()]);
  assert.deepEqual(await one.amounts(), ['270.00'], 'the days stand twice');
}

/** A payment on the credited invoice stays the customer's. */
export async function paidBefore({ m, w, h, rented, credit, use }: Rent) {
  const { one, invoice } = await rented();
  const payment = await m.paid(m.alder, '270', '2027-06-04');
  assert.equal(
    await m.use(
      'custom_payment_uses',
      'custom_hire_payments',
      payment,
      invoice,
      '270',
    ),
    'succeeded',
  );
  const { id } = await credit(invoice, '270.00', 'bill');
  assert.equal(await m.balance(INVOICE, invoice), '0.00');
  await h.billed(one, ['270.00']);
  const again = await (w.clock('2027-06-06T20:00'), one.issue('2027-06-06'));
  assert.equal(await use(id, again, '270.00'), 'succeeded');
  assert.equal(await m.balance(INVOICE, again), '0.00');
  assert.equal(await m.balance(CREDIT, id), '0.00');
}

/** Two credits voided one after the other: the second is refused, or the same
 * three days would stand on two invoices, 540.00 for 270.00. */
export async function twoCredits({ w, h, rented, credit, voidCredit }: Rent) {
  const { one, invoice } = await rented();
  const first = await credit(invoice, '270.00', 'bill');
  await h.billed(one, ['270.00']);
  await w.clock('2027-06-06T20:00');
  const again = await one.issue('2027-06-06');
  await w.clock('2027-06-07T20:00');
  const second = await credit(again, '270.00', 'bill', '2027-06-07');
  assert.deepEqual(await one.amounts(), []);
  assert.equal(await voidCredit(first.id), 'done');
  assert.match(
    await voidCredit(second.id),
    /is billed on issued .+, so it would be billed twice/u,
    'the same days stand on two invoices',
  );
  assert.deepEqual(await one.amounts(), ['270.00']);
}
