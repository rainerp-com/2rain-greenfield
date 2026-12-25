/**
 * PRICED-SUPPLY-1, without PostgreSQL: Bill onto a document that prices its
 * own lines. What the binder accepts and refuses, the reader rung, the
 * catalog the Customize form and the AI drafter share, the preview, and the
 * one pricing of a billed line. Orders and invoices are test cases only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billedAmountDiffers,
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
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  pressNotes,
  pressNotesHtml,
  pressOutcomeWords,
} from '../../apps/web/src/press-notes.js';
import { committedNotes } from '../../packages/operations-agent/src/session.js';
import { oneSentenceEach } from '../../packages/postgres-provider/src/docgen-bill.js';
import { renderReleaseDiff } from '../../packages/customization/src/index.js';
import {
  draftDocumentGenerationFromInput,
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
  countedOrder,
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

test('a price after one discount may take another; only the same one is refused twice', () => {
  const at = (name: string) => field(`mixed_order_lines_${name}`);
  const bill = (from: string, to: string) =>
    billOrder('mixed_order', 'priced_invoice', [], {
      copy: [
        ['quantity', 'quantity'],
        ['net', 'unit_price'],
        [from, to],
      ].map(([a, b]) => ({
        from: at(a!),
        to: field(`priced_invoice_lines_${b!}`),
      })),
    });
  accepted(bill('amount_off', 'amount_off'));
  assert.match(
    refusal(bill('rebate_percent', 'percent_off')),
    /Net already has its discount taken off;/u,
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
  const text = JSON.stringify(supplyApplication([], false));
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
  assert.match(choice.description, / · copying Quantity, Unit price · /u);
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

/** One listed mapping onto the priced invoice. */
const listed = (order: string, amount = 'amount') => {
  const found = lineBillingTargets(types).filter(
    (t) =>
      t.source === entity(order) &&
      t.document === entity('priced_invoice') &&
      t.amount === field(`${order}_lines_${amount}`),
  );
  assert.equal(found.length, 1, `${order}: one mapping bills ${amount}`);
  return found[0]!;
};
const into = (name: string) => field(`priced_invoice_lines_${name}`);
const candidates = (target: ReturnType<typeof listed>, name: string) => {
  const choice = target.discounts!.find((d) => d.into === into(name))!;
  return [choice.from.map((f) => f.label), choice.preselected];
};
const NONE = {
  [into('percent_off')]: null,
  [into('amount_off')]: null,
  [into('no_charge')]: null,
};
/** The two other fields answered, the percent still open. */
const OTHERS = {
  [into('amount_off')]: null,
  [into('no_charge')]: null,
};
const choose = (
  target: ReturnType<typeof listed>,
  answers: Record<string, string | null> = {},
) => draftLineBilling([target], lineBillingKey(target), 'Bill', answers);
const filled = (member: unknown) =>
  (
    member as {
      target: { lines: { copy: { from: string; to: string }[] } };
    }
  ).target.lines.copy
    .filter((m) => m.to === into('percent_off'))
    .map((m) => m.from);

test('one discount of the same name is preselected and said; none is an answer', () => {
  const target = listed('plain_order');
  assert.deepEqual(candidates(target, 'percent_off'), [
    ['Percent off'],
    field('plain_order_lines_percent_off'),
  ]);
  assert.match(
    target.description,
    /Percent off is filled from Percent off, unless you choose none/u,
  );
  const chosen = choose(target);
  accepted(chosen.member);
  assert.ok(
    chosen.discounts.includes('Percent off is filled from Percent off.'),
  );
  assert.deepEqual(filled(choose(target, NONE).member), []);
});

test('a discount with another name, or one of two, is never filled in silently', () => {
  // The customer's own and our supplier's, off the same price (review b).
  const both = listed('both_order');
  assert.deepEqual(
    candidates(both, 'percent_off'),
    [['Percent off', 'Buying discount'], undefined],
    'two candidates have no default',
  );
  // Another name: the source's own rule (review a), a supplier's, or no rule.
  for (const [order, label, amount] of [
    ['mixed_order', 'Rebate percent', 'net'],
    ['cost_order', 'Buying discount', 'amount'],
    ['named_order', 'Rebate percent', 'amount'],
  ] as const) {
    const target = listed(order, amount);
    assert.deepEqual(candidates(target, 'percent_off'), [[label], undefined]);
    assert.match(
      target.description,
      new RegExp(`you choose what fills Percent off: ${label} or none`, 'u'),
    );
    assert.throws(
      () => choose(target, OTHERS),
      new RegExp(
        `^Error: Choose what fills Percent off: ${label}, or none\\.$`,
        'u',
      ),
      'an open question is never answered for the owner',
    );
  }
  assert.throws(
    () => choose(both, { ...NONE, [into('percent_off')]: into('item') }),
    /Choose a listed value for Percent off/u,
  );
  assert.throws(
    () => choose(both, { ...NONE, [into('item')]: null }),
    /listed field/u,
  );
});

test('the owner’s pair is accepted either way, and named to author and approver', () => {
  for (const [order, amount, from, label] of [
    ['mixed_order', 'net', 'rebate_percent', 'Rebate percent'],
    ['mixed_order', 'amount', null, ''],
    ['both_order', 'amount', 'percent_off', 'Percent off'],
    ['both_order', 'amount', 'buying_discount', 'Buying discount'],
    ['cost_order', 'amount', null, ''],
  ] as const) {
    const id = from && field(`${order}_lines_${from}`);
    const { member, discounts } = choose(listed(order, amount), {
      ...NONE,
      [into('percent_off')]: id,
    });
    assert.deepEqual(filled(member), id ? [id] : []);
    assert.ok(
      discounts.includes(
        id
          ? `Percent off is filled from ${label}.`
          : 'Percent off stays blank: a discount on the line is not carried over.',
      ),
    );
    assert.match(
      preview(member),
      id
        ? new RegExp(
            `The discount .*Percent off.* is filled from .*${label}`,
            'u',
          )
        : /Nothing is copied into .*Percent off.*, so it stays blank: a discount on the source line is not carried over\./u,
    );
  }
});

test('of an amount and the one worked out from it, both texts say which is billed', () => {
  for (const [amount, billed, other] of [
    ['net', 'Net', 'Amount'],
    ['amount', 'Amount', 'Net'],
  ] as const) {
    const target = listed('mixed_order', amount);
    assert.match(
      target.description,
      new RegExp(
        `${billed} is the amount that is billed\\. ${other} on the same line is another amount and can differ; it is not billed\\.`,
        'u',
      ),
    );
    assert.match(
      preview(choose(target, NONE).member),
      new RegExp(
        `${billed}” is the amount that is billed\\. “${other}” on the same line`,
        'u',
      ),
    );
  }
  assert.doesNotMatch(
    listed('plain_order').description,
    /is the amount that is billed/u,
  );
});

test('the form says beside the billed amount when it is before a discount', () => {
  const counted = supplyAuthored(countedOrder());
  const described = (on: unknown, order: string, amount = 'amount') =>
    lineBillingTargets(on).find(
      (t) =>
        t.source === entity(order) &&
        t.document === entity('priced_invoice') &&
        t.amount === field(`${order}_lines_${amount}`),
    )!.description;
  // Calculated without its discounts, or the one a rule takes them off.
  assert.match(
    described(counted, 'counted_order'),
    /\/ Amount \(Amount is the amount before Amount off, No charge, Percent off: .* choose an amount after the discount, such as Net\.\) · /u,
  );
  assert.match(
    described(types, 'mixed_order'),
    /\/ Amount \(Amount is the amount before Rebate percent: /u,
  );
  // After its own discount, and still before the two it does not take off.
  assert.match(
    described(types, 'mixed_order', 'net'),
    /\/ Net \(Net is the amount before Amount off, No charge: .* an amount after the discount\.\) · /u,
  );
  // After its discount, or typed: nothing is known to be wrong with it.
  for (const [order, amount] of [
    ['priced_order', 'amount'],
    ['plain_order', 'amount'],
    ['both_order', 'amount'],
    ['cost_order', 'amount'],
  ] as const)
    assert.doesNotMatch(described(types, order, amount), /amount before/u);
});

test('the AI drafter answers the same question, and an open one is refused', () => {
  const target = listed('both_order');
  const draft = (more: object) =>
    draftDocumentGenerationFromInput(
      { lineBilling: [target] },
      {
        kind: 'declareDocumentGeneration',
        label: 'Bill',
        billMapping: lineBillingKey(target),
        ...more,
      },
    );
  assert.throws(
    () =>
      draft({
        billDiscounts: [
          { into: into('amount_off'), from: null },
          { into: into('no_charge'), from: null },
        ],
      }),
    /Choose what fills Percent off: Percent off, Buying discount, or none\./u,
  );
  const answers = target.discounts!.map((d) => ({
    into: d.into,
    from:
      d.into === into('percent_off')
        ? field('both_order_lines_percent_off')
        : null,
  }));
  const member = draft({ billDiscounts: answers });
  assert.match(
    preview(member),
    /The discount .*Percent off.* is filled from .*Percent off/u,
  );
});

test('the form asks which discount goes on the invoice, and drafts the answer', async () => {
  const drafted: unknown[] = [];
  const targets = [listed('both_order'), listed('plain_order')];
  const service = {
    targets: () => Promise.resolve({ lineBilling: targets, lists: [] }),
    draft: (member: unknown) => {
      drafted.push(member);
      return Promise.resolve({
        status: 'drafted',
        patchId: 'p',
        renderedDiff: 'the change',
        reused: false,
      });
    },
  } as unknown as CustomizeScreenService;
  const submit = async (
    target: ReturnType<typeof listed>,
    more: Record<string, string> = {},
  ) =>
    (
      await renderCustomizeScreen(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'declareDocumentGeneration',
        billMapping: lineBillingKey(target),
        label: 'Bill',
        ...more,
      } as never)
    ).html;
  const [both, plain] = targets as [
    ReturnType<typeof listed>,
    ReturnType<typeof listed>,
  ];
  const asked = await submit(both);
  assert.equal(drafted.length, 0, 'nothing is drafted before the answer');
  assert.match(asked, /What fills Percent off on the invoice/u);
  const question =
    /<select name="billDiscount(\d)" required>(?:(?!<\/select>).)*Buying discount.*?<\/select>/su.exec(
      asked,
    )!;
  assert.match(question[0], />Choose one</u);
  assert.match(question[0], />Percent off</u);
  assert.match(question[0], />None: leave it blank</u);
  assert.doesNotMatch(question[0], / selected/u);
  const answers = Object.fromEntries(
    both.discounts!.map((_, i) => [`billDiscount${String(i)}`, 'none']),
  );
  const done = await submit(both, {
    ...answers,
    [`billDiscount${question[1]!}`]: field('both_order_lines_percent_off'),
  });
  assert.match(done, /Percent off is filled from Percent off\./u);
  assert.deepEqual(filled(drafted[0]), [field('both_order_lines_percent_off')]);
  // One of the same name comes filled in, and the page says so.
  const said = await submit(plain);
  assert.match(said, / selected>Percent off</u);
  assert.match(said, /Percent off is filled in, because it is the only value/u);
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

test('one line with very long names still says why it was not billed', () => {
  const line = `${'Replacement boom section '.repeat(3).slice(0, 59)}…`;
  const order = `${'Northern site maintenance order '.repeat(2).slice(0, 59)}…`;
  const on = `${line} on ${order}`;
  const refusals = [
    `${on} ${billedAmountDiffers(
      10000n,
      9000n,
      [{ name: 'Percent off', value: '10' }],
      [],
      true,
    )!}`,
    `${on} stays on its open invoice as it was. That invoice cannot be issued until this is corrected and the button is pressed again.`,
  ];
  assert.ok(refusals.join(' ').length > 600, 'the names are not long enough');
  const text = oneSentenceEach(refusals, [line, order]);
  assert.ok(text.length <= 600, String(text.length));
  assert.match(
    text,
    /^Replacement boom sectio… on Northern site maintenan… is /u,
  );
  assert.match(
    text,
    /is 100\.00, but the pricing of the document it is billed on gives 90\.00 with “?Percent off”? 10 copied; it was not billed\./u,
  );
  assert.match(text, /bill an amount after the discount, such as Net\./u);
  assert.match(text, /stays on its open invoice as it was\./u);
  assert.doesNotMatch(text, /more like this/u);
  // A second refused line is counted, and the first reason still stands.
  assert.match(
    oneSentenceEach([refusals[0]!, ...refusals], [line, order]),
    /it was not billed\. .*1 more like this\. .* stays on its open invoice/u,
  );
});

test('the preview says the price is worked out once, what must agree, and what a taxed document refuses', () => {
  const both = preview(billOrder('priced_order', 'priced_invoice'));
  assert.match(
    both,
    /works out each line's amount with its own pricing from the copied values, once, rounded half to even/u,
  );
  assert.match(
    both,
    /That must equal the line's own .*Amount.* to the cent; a line where it does not is not billed/u,
  );
  assert.doesNotMatch(both, /is taxed/u);
  assert.match(
    preview(billOrder('plain_order', 'priced_invoice')),
    /The discount .*Percent off.* is filled from .*Percent off/u,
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
const price = (values: Record<string, string | null>) => {
  const result = priceSuppliedLine(
    derived,
    field('priced_invoice_lines_amount'),
    cells(values),
  );
  return result.kind === 'priced' ? result.amount : result.reason;
};

test('a billed line is priced once, half to even', () => {
  const line = { quantity: '2', unit_price: '50.00', percent_off: '10' };
  assert.equal(price(line), '90');
  assert.equal(price({ quantity: '0.5', unit_price: '10.25' }), '5.12');
  assert.equal(price({ ...line, no_charge: 'true' }), '0');
  assert.equal(price({ ...line, no_charge: 'false' }), '90');
  assert.equal(price({ ...line, amount_off: '0.5' }), '89.5');
  assert.match(price({ unit_price: '5' }), /has no quantity or price/u);
  assert.match(
    price({ ...line, percent_off: '150' }),
    /cannot be priced: Percent off is a number from 0 to 100\./u,
  );
  assert.match(price({ ...line, quantity: 'x' }), /not a number/u);
});

test('a result that is not the amount billed names both figures and the discount', () => {
  const off = [{ name: '“Percent off”', value: '5' }];
  assert.equal(billedAmountDiffers(9500n, 9500n, off, [], false), null);
  assert.match(
    billedAmountDiffers(9500n, 9501n, [], [], false)!,
    /^is 95\.00, but .* gives 95\.01 and no discount was copied; it was not billed\. Correct the line,/u,
  );
  assert.match(
    billedAmountDiffers(10000n, 9500n, off, [], false)!,
    /gives 95\.00 with “Percent off” 5 copied;.* bill an amount after the discount, such as Net\./u,
  );
  assert.match(
    billedAmountDiffers(5n, 10000n, [], off, false)!,
    /^is 0\.05, but .* gives 100\.00 without “Percent off” 5, which is not copied;/u,
  );
  // Nobody can correct a calculated amount on the line.
  assert.match(
    billedAmountDiffers(513n, 512n, [], [], true)!,
    /^is 5\.13, but .* gives 5\.12 .* Bill this line on a document that does not price its lines, or change its quantity or price\.$/u,
  );
  for (const [copied, missing] of [
    [off, []],
    [[], off],
    [[], []],
  ])
    assert.doesNotMatch(
      billedAmountDiffers(500n, 600n, copied!, missing!, true)!,
      /Correct the line/u,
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

test('one reason alone is said once, however long its names are', () => {
  const name = 'Long name '.repeat(70);
  const text = oneSentenceEach([`Line ${name} was refused.`], [name]);
  assert.ok(text.length <= 600, String(text.length));
  assert.equal(text.match(/Line /gu)?.length, 1);
  assert.match(text, /was refused\.$/u);
});
