import assert from 'node:assert/strict';
import test from 'node:test';

import {
  depositChangedSentence,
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
  moreDeposits: false,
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
      // CURRENCY-1: for what it is worth at home, where that is another currency.
      currency: 'CAD',
      amount: '75.00',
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

test('a deposit that would take undeposited funds below zero says so with both figures, and is not refused', () => {
  const total = (balance: string, ...entries: string[]) => {
    const answer = reviewDeposit(review(two, balance), {
      picked: pick(...entries),
      bank: '1010',
      total: entries.length === 2 ? '75' : '35',
    });
    assert.ok(!('refusal' in answer), 'a warning became a refusal');
    return answer.total;
  };
  // A journal already moved the CAD 75.00 to the bank.
  assert.equal(
    total('0', '4', '6'),
    'CAD 75.00. Check this first: undeposited funds holds CAD 0.00 in the books, and this deposit would leave it at CAD -75.00. Some of this money may already be in the bank, moved there by a journal.',
    'money that may be banked already is banked without a word',
  );
  assert.match(total('7499', '4', '6'), /holds CAD 74\.99 .* CAD -0\.01/u);
  // Down to exactly zero, or money left over, is an ordinary deposit.
  assert.equal(total('7500', '4', '6'), 'CAD 75.00');
  assert.equal(total('4000', '4'), 'CAD 35.00');
});

test('somebody else banking or undoing it first is said in words, however deep the refusal is', () => {
  const refusal = (message: string) =>
    depositChangedSentence(
      new Error('not done', {
        cause: new Error('step', { cause: { message } }),
      }),
    );
  for (const message of [
    'bank.receiptAlreadyDeposited',
    'bank.notUndepositedReceipt',
  ])
    assert.match(
      refusal(message) ?? '',
      /no longer waits to be banked: .* This deposit was not posted\./u,
    );
  assert.match(refusal('bank.depositVoided') ?? '', /already undone/u);
  for (const other of ['bank.depositReconciled', 'ledger.closedBooks: 2020'])
    assert.equal(refusal(other), null);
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
  // A list that was cut short takes a value it does not show.
  const typed = renderOfferedInput(
    input,
    { many: false, typed: true, options },
    '3"',
    '',
    true,
  );
  assert.match(
    typed,
    /<input name="app:input\.paid" list="app:input\.paid-offers" autocomplete="off" value="3&quot;" required>/u,
  );
  assert.match(typed, /<option value="4">RCPT-4 &amp; more<\/option>/u);
  assert.doesNotMatch(typed, /<select/u);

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
