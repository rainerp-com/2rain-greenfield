import assert from 'node:assert/strict';
import test from 'node:test';

import {
  renderOfferedInput,
  submittedInput,
} from '../../apps/web/src/surface-composition.js';
import {
  reviewDeposit,
  waitingWords,
  type DepositReview,
} from '../../packages/postgres-provider/src/bank-deposit-review.js';

// MONEY-TO-BANK-1: the words and checks of the deposit page, and the generic
// "pick from what is offered" input of a Task.

const payment = (entryNumber: number, amount: string, currency = 'CAD') => ({
  entryNumber,
  lineNumber: 1,
  date: '2026-05-04',
  currency,
  minorUnit: 2,
  amount,
  reference: 'custom_customer_payments',
  number: 'RCPT-' + String(entryNumber),
});
const review = (
  waiting: DepositReview['waiting'],
  balance: string,
  complete = true,
): DepositReview => ({
  complete,
  waiting,
  balances: [
    {
      currency: 'CAD',
      minorUnit: 2,
      count: waiting.length,
      waiting: String(waiting.reduce((sum, p) => sum + Number(p.amount), 0)),
      balance,
    },
  ],
  accounts: [{ code: '1010', label: 'Bank' }],
  deposits: [],
});
const two = [payment(4, '3500'), payment(6, '4000')];
const pick = (...entries: string[]) =>
  entries.map((entryNumber) => ({ entryNumber, lineNumber: 1 }));

test('the page says whether what waits is what undeposited funds holds', () => {
  assert.equal(
    waitingWords(review(two, '7500')),
    'Waiting to be banked: 2 payments, CAD 75.00. Undeposited funds in the books is the same.',
  );
  assert.match(
    waitingWords(review(two, '7000')),
    /is CAD 70\.00: CAD -5\.00 different\. Something other than a waiting payment/u,
  );
  assert.equal(
    waitingWords({ ...review([], '0'), balances: [] }),
    'No payment is waiting to be banked, and undeposited funds is zero.',
  );
  // A list that was cut short is never compared with the balance.
  assert.doesNotMatch(waitingWords(review(two, '7500', false)), /the same/u);
  assert.match(waitingWords(review(two, '7500', false)), /cannot be compared/u);
});

test('a picked deposit names every payment, or says what does not fit', () => {
  const all = review(two, '7500');
  assert.deepEqual(
    reviewDeposit(all, { picked: pick('4', '6'), bank: '1010', total: '75' }),
    {
      receipts:
        '2 payments: RCPT-4 · 2026-05-04 · CAD 35.00; RCPT-6 · 2026-05-04 · CAD 40.00',
      bank: '1010 Bank',
      total: 'CAD 75.00',
    },
  );
  for (const [picked, bank, total, words] of [
    [pick(), '1010', '0', /at least one/u],
    [pick('4', '4'), '1010', '70', /named twice/u],
    [pick('5'), '1010', '35', /not a payment waiting to be banked/u],
    [pick('4'), '4000', '35', /no active cash account/u],
    [pick('4'), '1010', '35.01', /add up to CAD 35\.00, not 35\.01/u],
    [pick('4'), '1010', 'lots', /add up to CAD 35\.00/u],
  ] as const) {
    const answer = reviewDeposit(all, { picked, bank, total });
    assert.match('refusal' in answer ? answer.refusal : 'accepted', words);
  }
  const mixed = review([...two, payment(8, '100', 'USD')], '7500');
  assert.match(
    JSON.stringify(
      reviewDeposit(mixed, {
        picked: pick('4', '8'),
        bank: '1010',
        total: '36',
      }),
    ),
    /more than one currency/u,
  );
});

test('an offered input is ticked or chosen; what was ticked is never dropped', () => {
  const input = { inputId: 'app:input.paid', label: 'Payments <1>' };
  const options = [
    { value: '4', label: 'RCPT-4 & more' },
    { value: '6:2', label: 'RCPT-6' },
  ];
  const many = renderOfferedInput(
    input,
    { many: true, options },
    '6:2',
    '',
    true,
  );
  assert.match(many, /<legend>Payments &lt;1&gt;<\/legend>/u);
  assert.match(
    many,
    /name="app:input\.paid@4" value="yes"> RCPT-4 &amp; more/u,
  );
  assert.match(many, /name="app:input\.paid@6:2" value="yes" checked>/u);
  const one = renderOfferedInput(input, { many: false, options }, '', '', true);
  assert.match(one, /<select name="app:input\.paid" required>/u);
  assert.doesNotMatch(one, /selected/u);

  assert.equal(
    submittedInput(
      { 'app:input.paid@4': 'yes', 'app:input.paid@6:2': 'yes', x: '1' },
      'app:input.paid',
    ),
    '4, 6:2',
  );
  assert.equal(
    submittedInput({ 'app:input.paid': ' 4 ' }, 'app:input.paid'),
    '4',
  );
  assert.equal(submittedInput({}, 'app:input.paid'), '');
});
