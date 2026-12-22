/**
 * PRICED-SUPPLY-1, without PostgreSQL: Bill onto a document that prices its
 * own lines. What the binder accepts and refuses, the reader rung, the
 * catalog the Customize form and the AI drafter share, the preview, and the
 * one pricing of a billed line. Orders and invoices are test cases only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindLineTotals,
  DOCGEN_PRICED_SURFACE_READER,
  normalizeApplicationPackage,
  PRICED_LINES_NOT_SUPPLIED,
  priceSuppliedLine,
  pricingBehind,
  takesDiscount,
} from '../../packages/canonical-model/src/index.js';
import {
  DOCGEN_BILL_SURFACE_READER,
  documentGenerationProblems,
} from '../../packages/canonical-model/src/document-generation.js';
import {
  pressNotes,
  pressNotesHtml,
  pressOutcomeWords,
} from '../../apps/web/src/press-notes.js';
import { committedNotes } from '../../packages/operations-agent/src/session.js';
import { oneSentenceEach } from '../../packages/postgres-provider/src/docgen-bill.js';
import { renderReleaseDiff } from '../../packages/customization/src/index.js';
import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/document-generation-draft.js';
import {
  entity,
  field,
  pricingChange,
} from '../helpers/line-pricing-fixture.js';
import {
  ALL_COPIES,
  applyTo,
  billOrder,
  supplyApplication,
  supplyAuthored,
} from '../helpers/priced-supply-fixture.js';

const types = supplyAuthored([]);
const refusal = (member: unknown, on: unknown = types): string => {
  const result = applyTo(on, [member]);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 200));
  return 'message' in result ? String(result.message) : '';
};
const accepted = (member: unknown, on: unknown = types) => {
  const result = applyTo(on, [member]);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
  return result.authored;
};
const preview = (member: unknown) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(types) as never,
    to: normalizeApplicationPackage(accepted(member)) as never,
    storage: [],
  }).text;

test('Bill accepts a priced document once it copies what the price is made of', () => {
  accepted(billOrder('priced_order', 'priced_invoice'));
  accepted(billOrder('plain_order', 'priced_invoice'));
  // No value of the price is copied: the earlier refusal stands.
  assert.equal(
    refusal(billOrder('priced_order', 'priced_invoice', ['item'])),
    `Priced invoice: ${PRICED_LINES_NOT_SUPPLIED}`,
  );
  assert.match(
    refusal(billOrder('priced_order', 'priced_invoice', ['quantity'])),
    /^Amount on Priced invoice is computed from Unit price; copy a field of .* into it\.$/u,
  );
  // An amount is copied only as an amount.
  assert.match(
    refusal(
      billOrder('priced_order', 'priced_invoice', [], {
        copy: [
          {
            from: field('priced_order_lines_quantity'),
            to: field('priced_invoice_lines_quantity'),
          },
          {
            from: field('priced_order_lines_percent_off'),
            to: field('priced_invoice_lines_unit_price'),
          },
        ],
      }),
    ),
    /Percent off cannot be copied into Unit price: one is an amount in a currency and the other is not\./u,
  );
  // The amount itself is still written by the press only.
  assert.match(
    refusal(
      billOrder('priced_order', 'priced_invoice', [
        'quantity',
        'unit_price',
        'amount',
      ]),
    ),
    /Amount is calculated on the invoice; it cannot be copied\./u,
  );
});

test('an already discounted amount is never the price a discount is taken from', () => {
  const twice = billOrder('priced_order', 'priced_invoice', [], {
    copy: [
      ...['quantity', 'percent_off'].map((name) => ({
        from: field(`priced_order_lines_${name}`),
        to: field(`priced_invoice_lines_${name}`),
      })),
      {
        from: field('priced_order_lines_amount'),
        to: field('priced_invoice_lines_unit_price'),
      },
    ],
  });
  assert.match(
    refusal(twice),
    /Amount already has its discount taken off; copy the amount before discount into Unit price, or do not copy the discount\./u,
  );
});

test('collect writes quantity x price itself, so it refuses a priced document', () => {
  const at = (local: string) => field(`priced_invoice_${local}`);
  assert.equal(
    refusal({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Collect',
      source: entity('priced_invoice'),
      target: {
        kind: 'collect',
        period: { from: at('document_date'), to: at('document_date') },
        sources: [
          {
            entity: entity('plain_order'),
            counterparty: at('account'),
            currency: { code: 'CAD' },
            states: [at('state')],
            earned: at('document_date'),
            quantity: { fieldId: at('total') },
            price: { fieldId: at('total') },
          },
        ],
      },
    }),
    `Priced invoice: ${PRICED_LINES_NOT_SUPPLIED}`,
  );
});

test('a priced bill takes its own reader rung; another bill keeps its rung', () => {
  assert.ok(DOCGEN_PRICED_SURFACE_READER > DOCGEN_BILL_SURFACE_READER);
  const text = JSON.stringify(supplyApplication());
  assert.ok(
    text.includes(`"minimumVersion":${String(DOCGEN_PRICED_SURFACE_READER)}`),
    'the compiled surface manifest declares the priced bill rung',
  );
  // A compiled package cannot declare what Customize refuses.
  const bad = structuredClone(
    accepted(billOrder('priced_order', 'priced_invoice')),
  ) as { documentGenerations: { target: { lines: { copy?: unknown } } }[] };
  delete bad.documentGenerations[0]!.target.lines.copy;
  assert.equal(
    documentGenerationProblems(normalizeApplicationPackage(bad as never))[0]
      ?.message,
    `Priced invoice: ${PRICED_LINES_NOT_SUPPLIED}`,
  );
});

test('the form and the AI drafter list a priced mapping with its copies, and a stale key never drafts', () => {
  const targets = lineBillingTargets(types).filter(
    (t) =>
      t.document === entity('priced_invoice') &&
      /custom_(?:plain|priced)_order$/u.test(t.source),
  );
  assert.deepEqual(targets.map((t) => t.source).sort(), [
    entity('plain_order'),
    entity('priced_order'),
  ]);
  const choice = targets.find((t) => t.source === entity('priced_order'))!;
  assert.match(
    choice.description,
    / · copying Quantity, Unit price, Percent off, Amount off, No charge$/u,
  );
  const { member } = draftLineBilling(
    targets,
    lineBillingKey(choice),
    'Bill lines',
  );
  accepted(member);
  // One part of a line's price is never offered as the amount to bill.
  assert.match(
    refusal(
      billOrder('plain_order', 'priced_invoice', ALL_COPIES, {
        amount: field('plain_order_lines_unit_price'),
      }),
    ),
    /Unit price is only part of a line's price; choose the line's amount to bill\./u,
  );
  assert.throws(() =>
    draftLineBilling(
      targets,
      lineBillingKey({ ...choice, copy: choice.copy!.slice(1) }),
      'Bill lines',
    ),
  );
});

test('a discount column with another name is said to stay blank, in the list and in the approved text', () => {
  const target = lineBillingTargets(types).find(
    (t) =>
      t.source === entity('named_order') &&
      t.document === entity('priced_invoice'),
  )!;
  assert.match(
    target.description,
    / · copying Quantity, Unit price, Amount off, No charge · Percent off stays blank: a discount on the line is not carried over$/u,
  );
  const text = preview(
    draftLineBilling([target], lineBillingKey(target), 'Bill lines').member,
  );
  assert.match(
    text,
    /Nothing is copied into .*Percent off.*, so it stays blank\. A discount on the source line is not carried over; the line is billed before that discount\./u,
  );
  // No approved sentence promises what the press cannot see.
  for (const order of ['priced_order', 'plain_order'])
    assert.doesNotMatch(
      preview(billOrder(order, 'priced_invoice')),
      /never missed|not carried over/u,
    );
});

test('a discount the source line itself knows is copied, or the button is refused naming both fields', () => {
  const from = (name: string) => field(`mixed_order_lines_${name}`);
  const to = (name: string) => field(`priced_invoice_lines_${name}`);
  const bill = (
    copies: readonly (readonly [string, string])[],
    amount = 'amount',
    document = 'priced_invoice',
  ) =>
    billOrder('mixed_order', document, [], {
      amount: from(amount),
      copy: copies.map(([a, b]) => ({
        from: from(a),
        to: to(b).replace('priced_invoice', document),
      })),
    });
  const price = [
    ['quantity', 'quantity'],
    ['unit_price', 'unit_price'],
  ] as const;
  assert.match(
    refusal(bill(price)),
    /^Rebate percent on .* is a discount this button does not copy; copy it into Percent off, or bill the amount after discount\.$/u,
  );
  accepted(bill([...price, ['rebate_percent', 'percent_off']]));
  // After its discount the amount carries it: a missing copy is refused at
  // the press, by the amounts.
  accepted(bill(price, 'net'));
  // The list matches the two by what they are, not by their names.
  const listed = lineBillingTargets(types).filter(
    (t) =>
      t.source === entity('mixed_order') &&
      t.document === entity('priced_invoice'),
  );
  assert.deepEqual(listed.map((t) => t.amount).sort(), [
    from('amount'),
    from('net'),
  ]);
  for (const t of listed)
    assert.ok(
      t.copy!.some(
        (m) => m.from === from('rebate_percent') && m.to === to('percent_off'),
      ),
      t.description,
    );
  // A document without that rule cannot take it.
  const without = applyTo(types, [
    {
      ...pricingChange('priced_invoice', {
        amountOffFieldId: field('priced_invoice_lines_amount_off'),
      }),
    },
  ]);
  if (without.status === 'applied')
    assert.match(
      refusal(bill(price), without.authored),
      /is a discount, and Priced invoice lines have no field for it;/u,
    );
});

test("a discount on another amount of the line is never the billed amount's discount", () => {
  const listed = (order: string) =>
    lineBillingTargets(types).filter(
      (t) =>
        t.source === entity(order) &&
        t.document === entity('priced_invoice') &&
        t.amount === field(`${order}_lines_amount`),
    );
  // Only our supplier's discount: Percent off stays blank, and the list says so.
  const [cost, ...others] = listed('cost_order');
  assert.ok(cost, 'the right button is offered');
  assert.equal(others.length, 0);
  assert.match(
    cost.description,
    / · copying Quantity, Unit price, Amount off, No charge · Percent off stays blank: a discount on the line is not carried over$/u,
    "the supplier's discount is not offered to the customer",
  );
  accepted(draftLineBilling([cost], lineBillingKey(cost), 'Bill').member);
  accepted(
    billOrder('cost_order', 'priced_invoice', ['quantity', 'unit_price']),
  );
  // Beside the customer's own discount, the customer's is the one copied.
  const [both] = listed('both_order');
  assert.ok(both, 'the right button is offered beside a second discount');
  assert.deepEqual(
    both.copy!.filter((m) => /percent_off$/u.test(m.to)),
    [
      {
        from: field('both_order_lines_percent_off'),
        to: field('priced_invoice_lines_percent_off'),
      },
    ],
    "the customer's own discount is copied",
  );
  accepted(draftLineBilling([both], lineBillingKey(both), 'Bill').member);
});

test('the page says what a press left out, and never "done" when it drafted nothing', () => {
  const said = pressNotes({
    drafted: 0,
    withdrawn: 1,
    notes: ['A <b> was taken off.'],
  });
  assert.equal(pressOutcomeWords(said), 'nothing new was drafted');
  assert.equal(
    pressNotesHtml(said),
    '<ul data-task-notes><li>A &lt;b&gt; was taken off.</li></ul>',
  );
  assert.equal(
    pressOutcomeWords(pressNotes({ drafted: 2, notes: ['x'] })),
    'done, with notes',
  );
  for (const plain of [undefined, null, 'x', { drafted: 1, notes: [] }]) {
    assert.equal(pressOutcomeWords(pressNotes(plain)), 'done');
    assert.equal(pressNotesHtml(pressNotes(plain)), '');
  }
});

test('the assistant is told what a press left out, as the page is', () => {
  assert.deepEqual(committedNotes({ drafted: 0, notes: ['B stays.'] }), {
    notes: ['B stays.'],
  });
  for (const none of [undefined, null, [], { notes: [] }, { groupId: 'g' }])
    assert.deepEqual(committedNotes(none as never), {});
});

test('many refusals of one press still fit the page, the last one always', () => {
  const lines = Array.from(
    { length: 40 },
    (_, k) => `Line ${String(k)} on Order 1 has no tax code.`,
  );
  const text = oneSentenceEach([...lines, 'They stay on their open invoice.']);
  assert.ok(text.length <= 600);
  assert.match(
    text,
    /^Line 0 .* \d+ more like this\. They stay on their open invoice\.$/u,
  );
  assert.equal(oneSentenceEach(lines.slice(0, 2)), lines.slice(0, 2).join(' '));
});

test('the preview says the price is worked out once, what must agree, and what a taxed document refuses', () => {
  const both = preview(billOrder('priced_order', 'priced_invoice'));
  assert.match(
    both,
    /works out each line's amount with its own pricing from the copied values, once, rounded half to even/u,
  );
  assert.match(both, /is the amount after discount and must agree/u);
  assert.doesNotMatch(both, /is taxed/u);
  assert.match(
    preview(billOrder('plain_order', 'priced_invoice')),
    /is the amount before discount and must agree/u,
  );
  assert.match(
    preview(
      billOrder('priced_order', 'short_invoice', ['quantity', 'unit_price']),
    ),
    /Nothing is copied into .*Percent off.*, so it stays blank/u,
  );
  assert.match(
    preview(
      billOrder('priced_order', 'taxed_invoice', ['item'], {
        taxCode: { code: 'TEST-GST' },
      }),
    ),
    /is taxed, and how tax applies to a discount is not decided yet, so a line with a discount is refused/u,
  );
});

const bound = bindLineTotals(normalizeApplicationPackage(types));
assert.ok(bound.status === 'bound');
const derived = bound.binding.derived.get(entity('priced_invoice_lines'))!;
const cells = (values: Record<string, string | null>) =>
  Object.fromEntries(
    ALL_COPIES.map((name) => [
      field(`priced_invoice_lines_${name}`),
      values[name] ?? null,
    ]),
  );
const price = (
  values: Record<string, string | null>,
  amount: string,
  discounted: boolean,
) => {
  const result = priceSuppliedLine(
    derived,
    field('priced_invoice_lines_amount'),
    cells(values),
    { amount, discounted },
  );
  return result.kind === 'priced' ? result.amount : result.reason;
};

test('a billed line is priced once, half to even, whichever amount the source keeps', () => {
  const line = { quantity: '2', unit_price: '50.00', percent_off: '10' };
  assert.equal(price(line, '90.00', true), '90');
  assert.equal(price(line, '100.00', false), '90');
  // 0.5 x 10.25 = 5.125: a typed 5.13 or 5.12 is that gross; it posts 5.12.
  const tie = { quantity: '0.5', unit_price: '10.25' };
  assert.equal(price(tie, '5.13', false), '5.12');
  assert.equal(price(tie, '5.12', false), '5.12');
  assert.equal(price({ ...line, no_charge: 'true' }, '100', false), '0');
  assert.equal(price({ ...line, no_charge: 'false' }, '100', false), '90');
  assert.equal(price({ ...line, amount_off: '0.5' }, '89.5', true), '89.5');
});

test('an amount that does not agree is refused, never billed at either figure', () => {
  const line = { quantity: '2', unit_price: '50', percent_off: '10' };
  // After its discount 81, but the copied values give 90.
  assert.match(
    price(line, '81', true),
    /^is 81 after its discount, but .* gives 90;/u,
  );
  // The discount was not copied.
  assert.match(
    price({ ...line, percent_off: null }, '90', true),
    /gives 100;/u,
  );
  // A typed amount that already had the discount taken off by hand.
  assert.match(price(line, '90', false), /give 100 before any discount/u);
  assert.match(
    price({ unit_price: '5' }, '5', false),
    /has no quantity or price/u,
  );
  assert.match(
    price({ ...line, percent_off: '150' }, '100', false),
    /cannot be priced: Percent off is a number from 0 to 100\./u,
  );
  assert.match(
    price({ ...line, quantity: 'x' }, '100', false),
    /not a number/u,
  );
});

test('a discount is recognised from the rules, also through a computed value', () => {
  const rule = pricingChange('priced_invoice').value.pricing;
  const read = (values: Record<string, string>) => (id: string) =>
    values[id.slice(id.indexOf('lines_') + 6)] ?? null;
  assert.equal(takesDiscount([rule], read({})), false);
  assert.equal(
    takesDiscount([rule], read({ percent_off: '0.00', no_charge: 'false' })),
    false,
  );
  for (const values of [
    { percent_off: '1' },
    { amount_off: '0.01' },
    { no_charge: 'true' },
  ])
    assert.equal(takesDiscount([rule], read(values as never)), true);
  const chain = [
    {
      fieldId: 'a:net',
      expression: { kind: 'field', fieldId: 'a:list' },
      pricing: rule,
    },
    { fieldId: 'a:due', expression: { kind: 'field', fieldId: 'a:net' } },
  ] as never;
  assert.deepEqual(pricingBehind(chain, 'a:due'), [rule]);
  assert.deepEqual(pricingBehind(chain, 'a:list'), []);
});
