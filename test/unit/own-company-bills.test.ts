/**
 * INTERCO-BILL-1: what is told of both papers when they do not match, by
 * hand: a repair shop billed a rental company 314.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ownBillStopWords,
  paperAmount,
  paperDifferences,
  type OwnPaper,
} from '../../packages/canonical-model/src/own-company-bills.js';

const paper = (over: Partial<OwnPaper> = {}): OwnPaper => ({
  state: 'issued',
  number: 'X-1',
  currency: 'CAD',
  total: '314.00',
  credited: '0',
  owed: '314.00',
  ...over,
});
const said = (invoice: Partial<OwnPaper>, bill: Partial<OwnPaper>) =>
  paperDifferences(
    { invoice: paper(invoice), bill: paper(bill) },
    'North',
    'South',
  );
const draft = { state: 'draft', owed: null } as const;

test('they match: draft and issued, paid and credited on both sides', () => {
  assert.deepEqual(said({}, draft), []);
  assert.deepEqual(said({}, {}), []);
  assert.deepEqual(said({ owed: '0' }, { owed: '0.00' }), []);
  const credited = { credited: '114.00', owed: '200.00' };
  assert.deepEqual(said(credited, credited), []);
});

test('a credit in one company is named with its amount, whichever side entered it', () => {
  assert.deepEqual(said({ credited: '114.00', owed: '200.00' }, {}), [
    'North credited CAD 114.00 of this invoice, and South took CAD 0.00 off its bill: CAD 114.00 does not match. Enter a supplier credit of CAD 114.00 in South.',
  ]);
  assert.match(
    said({ credited: '114.00', owed: '200.00' }, draft)[0]!,
    /Take it off the draft in South/u,
  );
  assert.match(
    said({}, { credited: '14.00', owed: '300.00' })[0]!,
    /CAD 14\.00 does not match\. Credit CAD 14\.00 in North/u,
  );
});

test('a voided paper: what stands on the other side, and what to do', () => {
  const gone = { state: 'void', owed: null } as const;
  assert.match(said(gone, draft)[0]!, /remove it in South/u);
  assert.match(
    said(gone, {})[0]!,
    /the bill of CAD 314\.00 still stands in South\. Void it there/u,
  );
  assert.deepEqual(said(gone, gone), []);
  assert.deepEqual(said(gone, { state: 'removed' }), []);
  assert.match(
    said({}, gone)[0]!,
    /bill was voided in South, but the invoice of CAD 314\.00 still stands in North/u,
  );
  assert.match(said({}, { state: 'removed' })[0]!, /was removed in South/u);
});

test('another amount, another currency, and a payment on one side only', () => {
  assert.match(
    said({}, { total: '300.00', owed: '300.00' })[0]!,
    /CAD 14\.00 does not match/u,
  );
  assert.match(
    said({}, { currency: 'USD' })[0]!,
    /in CAD and the bill in USD/u,
  );
  assert.match(
    said({ owed: '0' }, {})[0]!,
    /North is still owed CAD 0\.00, and South still owes CAD 314\.00/u,
  );
  // Credits this person may not see are not called zero.
  assert.match(
    said({ credited: null, owed: '200.00' }, {})[0]!,
    /A payment or a credit is entered in one company only/u,
  );
});

test('amounts to the cent, with their thousands', () => {
  assert.equal(paperAmount(1234567n * 10n ** 16n), '12,345.67');
  assert.equal(paperAmount(-5n * 10n ** 16n), '-0.05');
});

test('every refusal says why, and what to do', () => {
  const words = (
    [
      'billStands',
      'notIssued',
      'taxed',
      'otherCurrency',
      'noLines',
      'tooManyLines',
      'supplierMissing',
    ] as const
  ).map((why) => ownBillStopWords(why, 'South', 100));
  assert.equal(new Set(words).size, 7);
  assert.match(words[2]!, /for your accountant to say.*in South by hand/u);
  assert.match(words[5]!, /more than 100 lines/u);
});
