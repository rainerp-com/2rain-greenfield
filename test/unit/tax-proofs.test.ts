import assert from 'node:assert/strict';
import test from 'node:test';

import {
  proofDays,
  proofEnding,
  proofProposal,
  reviewShown,
  taxRefusal,
} from '../../apps/web/src/tax-settings.js';
import type {
  TaxProof,
  TaxSettings,
} from '../../packages/postgres-provider/src/tax-catalog.js';
import {
  proofWords,
  type ProofOnBill,
} from '../../packages/postgres-provider/src/tax-proofs.js';
import { taxRefusalSentence } from '../../packages/postgres-provider/src/tax-words.js';

// SALES-TAX-T5: every number, name and tax here is invented.
const COMPANY = '11111111-1111-4111-8111-111111111111';
const CUSTOMER = '22222222-2222-4222-8222-222222222222';
const PROOF = '33333333-3333-4333-8333-333333333333';
const customer = {
  entityId: 'example.app:entity.customer',
  recordId: CUSTOMER,
  name: 'Harbour Works',
};
const settings: TaxSettings = {
  companyId: COMPANY,
  places: [{ placeId: 'place-1', label: 'Place 1' }],
  taxes: [
    { componentId: 'tax-a', label: 'Tax A', placeId: 'place-1' },
    { componentId: 'tax-b', label: 'Tax B', placeId: 'place-1' },
  ],
  codes: [],
  numbers: [],
  rules: [],
  history: [],
  accounts: null,
};
const held = (over: Partial<TaxProof> = {}): TaxProof => ({
  proofId: PROOF,
  customerEntityId: customer.entityId,
  customerId: CUSTOMER,
  componentId: 'tax-b',
  proof: 'Paper 4471',
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
  enteredAt: '2026-01-01T00:00:00Z',
  enteredBy: COMPANY,
  ...over,
});
const typed = (over: Readonly<Record<string, string>> = {}) => ({
  tax: 'tax-b',
  proof: ' Paper 9 ',
  from: '2026-02-01',
  last: '2026-12-31',
  ...over,
});
/** The sentence a person reads for what cannot be entered. */
const said = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return taxRefusal(error) ?? assert.fail(String(error));
  }
  return assert.fail('it was taken');
};

test('a proof is entered with the first day that no longer counts', () => {
  assert.deepEqual(proofProposal(settings, [], customer, typed()), {
    action: 'putProof',
    body: {
      companyId: COMPANY,
      customerEntityId: customer.entityId,
      customerId: CUSTOMER,
      componentId: 'tax-b',
      proof: 'Paper 9',
      effectiveFrom: '2026-02-01',
      effectiveTo: '2027-01-01',
    },
  });
  assert.ok(
    !(
      'effectiveTo' in
      proofProposal(settings, [], customer, typed({ last: '' })).body
    ),
  );
});

test('what is missing or wrong in a proof is said in words', () => {
  const refused = (over: Readonly<Record<string, string>>) =>
    said(() => proofProposal(settings, [], customer, typed(over)));
  assert.match(refused({ tax: '' }), /Choose the tax/u);
  assert.match(refused({ proof: ' ' }), /Enter the number or paper/u);
  assert.match(refused({ proof: 'x'.repeat(201) }), /200 signs at most/u);
  assert.match(refused({ from: '' }), /the first day of this proof/u);
  assert.match(refused({ last: '2026-02-30' }), /the last day of this proof/u);
  assert.match(
    refused({ last: '2026-01-31' }),
    /last day cannot be before the first one, 2026-02-01/u,
  );
});

test('a sign the paper cannot print is refused when the proof is entered', () => {
  const typedAs = (proof: string) =>
    proofProposal(settings, [], customer, typed({ proof }));
  for (const [proof, sign] of [
    ['№ 4471', '№'],
    ['Paper 4471\u2011B', '\u2011'],
    ['Zakład 7', 'ł'],
  ] as const)
    assert.equal(
      said(() => typedAs(proof)),
      `The printed invoice cannot show the character “${sign}”. Write it another way.`,
    );
  assert.equal(typedAs('Nº 4471, “é”').body.proof, 'Nº 4471, “é”');
});

test('two proofs for one tax never share a day; the next one starts the day after', () => {
  const beside = (
    over: Partial<TaxProof>,
    values: Readonly<Record<string, string>> = {},
  ) => proofProposal(settings, [held(over)], customer, typed(values));
  assert.match(
    said(() => beside({})),
    /Harbour Works already has the proof “Paper 4471” for Tax B \(Place 1\), from 2026-01-01\. Enter its last day first/u,
  );
  // Its last day is 31 January, or 1 February.
  assert.ok(beside({ effectiveTo: '2026-02-01' }));
  assert.match(
    said(() => beside({ effectiveTo: '2026-02-02' })),
    /up to and including 2026-02-01/u,
  );
  // One that starts after it, on its last day, and one taken back altogether.
  assert.ok(beside({ effectiveFrom: '2027-01-01' }));
  assert.ok(said(() => beside({ effectiveFrom: '2026-12-31' })));
  assert.ok(beside({ effectiveFrom: '2026-03-01', effectiveTo: '2026-03-01' }));
  assert.ok(beside({ componentId: 'tax-a' }));
});

test('a proof gets a last day, an earlier one, or none of its days', () => {
  const end = (
    values: Readonly<Record<string, string>>,
    over: Partial<TaxProof> = {},
  ) => proofEnding(settings, held(over), values);
  assert.deepEqual(end({ how: 'last', last: '2026-03-31' }).body, {
    companyId: COMPANY,
    proofId: PROOF,
    effectiveTo: '2026-04-01',
  });
  assert.equal(end({ how: 'never' }).body.effectiveTo, '2026-01-01');
  assert.match(
    said(() => end({ last: '2026-03-31' })),
    /Choose whether/u,
  );
  assert.match(
    said(() => end({ how: 'last', last: '2025-12-31' })),
    /cannot be before the first one/u,
  );
  assert.match(
    said(() =>
      end({ how: 'last', last: '2026-03-31' }, { effectiveTo: '2026-04-01' }),
    ),
    /already ends on 2026-03-31/u,
  );
});

test('before the yes: the customer, the tax, the words and the days', () => {
  const shown = (proof: TaxProof, effectiveTo: string, named = true) =>
    reviewShown(
      settings,
      {
        reviewId: PROOF,
        digest: '',
        action: 'endProof',
        proposal: { companyId: COMPANY, proofId: PROOF, effectiveTo },
      },
      {
        customerTypes: [],
        count: 1,
        proofs: [proof],
        search: '',
        more: false,
        names: new Map(named ? [[CUSTOMER, 'Harbour Works']] : []),
      },
    );
  assert.deepEqual(shown(held(), '2026-04-01').rows, [
    [
      '“Paper 4471”, Harbour Works, Tax B (Place 1)',
      'from 2026-01-01',
      'from 2026-01-01 up to and including 2026-03-31',
    ],
  ]);
  assert.match(
    shown(held(), '2026-04-01').notes.join(' '),
    /dated after 2026-03-31 bears this tax again\. Bills that are already issued stay/u,
  );
  const never = shown(held(), '2026-01-01', false);
  assert.equal(never.heading, 'Take back a proof');
  assert.match(never.rows[0]![0], /a customer you may not open/u);
  assert.equal(never.rows[0]![2], 'on no day: taken back');
  assert.equal(proofDays('2026-01-01', null), 'from 2026-01-01');
});

test('before a bill is issued: what is not charged, and which proof had ended', () => {
  const one = (over: Partial<ProofOnBill> = {}): ProofOnBill => ({
    componentId: 'tax-b',
    taxName: 'Tax B',
    proof: 'Paper 4471',
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    counts: true,
    codes: ['BOTH'],
    ...over,
  });
  assert.equal(proofWords([]), '');
  assert.equal(
    proofWords([
      one({ taxName: 'Tax A', effectiveTo: '2026-03-01', counts: false }),
      one(),
    ]),
    'Tax A is charged: the proof “Paper 4471” ended on 2026-02-28. Tax B is not charged: “Paper 4471”. The lines keep their tax code BOTH: a proof takes its tax away by itself.',
  );
});

test('a credit that names no invoice: the person is told of the proof and decides', () => {
  const held = [
    {
      componentId: 'tax-b',
      taxName: 'Tax B',
      proof: 'Paper 9',
      effectiveFrom: '2026-01-01',
      effectiveTo: null,
      counts: true,
      codes: ['BOTH'],
    },
  ];
  assert.equal(
    proofWords(held, true),
    'This customer has a proof for Tax B from 2026-01-01: “Paper 9”. This credit names no invoice, so it gives back the taxes of the codes on its lines. If the invoice was issued without Tax B, type a code without it.',
  );
  // It had ended by the tax date typed: the invoice may still have followed it.
  assert.match(
    proofWords(
      [{ ...held[0]!, effectiveTo: '2026-02-01', counts: false }],
      true,
    ),
    /^This customer has a proof for Tax B from 2026-01-01 until 2026-01-31: “Paper 9”\. This credit names no invoice, .*type a code without it\.$/u,
  );
  assert.equal(proofWords([], true), '');
});

test('every refusal of a proof has its own sentence', () => {
  const none = taxRefusalSentence('tax.noSuchReason');
  for (const reason of [
    'tax.proofOverlap',
    'tax.proofNotOpen',
    'tax.customerUnavailable',
    'tax.taxUnknown',
    'tax.invalidProof',
  ])
    assert.notEqual(taxRefusalSentence(reason), none, reason);
});
