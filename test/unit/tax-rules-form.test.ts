/**
 * SALES-TAX-T4A: the ready form that lets a company's rules name the tax code
 * of each invoice line, the change it drafts, and every sentence a person
 * reads. No rate, place, kind or rule is in any of it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  taxRulesForms,
  taxRulesSubmission,
} from '../../apps/web/src/customize-tax-rules-form.js';
import { reviewShown, taxProposal } from '../../apps/web/src/tax-settings.js';
import type {
  TaxRule,
  TaxSettings,
} from '../../packages/postgres-provider/src/tax-catalog.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindOpenItems } from '../../packages/canonical-model/src/open-item.js';
import { documentGenerationCopyProblem } from '../../packages/canonical-model/src/document-generation.js';
import { settableFields } from '../../packages/canonical-model/src/linked-step.js';
import {
  frozenValueIds,
  isPostedState,
  postedAmountRules,
} from '../../packages/canonical-model/src/posted-amounts.js';
import { releaseRecordImports } from '../../packages/canonical-model/src/record-import.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  taxAnswerRefusal,
  taxReasonRows,
  type TaxAnswer,
} from '../../packages/canonical-model/src/tax-answer-words.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
  draftSalesTax,
  draftSettlement,
  draftTaxRules,
  parseCustomizationPatch,
  preparePatchForRecording,
  renderReleaseDiff,
  salesTaxTargets,
  taxRulesSentences,
  taxRulesTargets,
} from '../../packages/customization/src/index.js';

import { lineFillGuarded } from '../../packages/customization/src/line-fill.js';
import { chargeGoesOnFrom } from '../../packages/postgres-provider/src/billing-generate.js';
import {
  keepTaxChoices,
  suppliedLineCells,
  type OpenItemIssueBinding,
  type SuppliedLine,
} from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import {
  droppedWordsNotes,
  NOTHING_DROPPED,
} from '../../packages/postgres-provider/src/supplied-line-words.js';
import { adoptedScopedModule } from '../compiler/v4-definition.js';

type Json = Record<string, unknown>;
const ns = 'northstar.app:';
const BILL = ns + 'entity.custom_customer_bill';
const ORDER = ns + 'entity.custom_dispatch_orders';
const ENTRY = ns + 'entity.custom_dispatch_orders_entries';
const change = (authored: Json, asked: unknown) => {
  const parsed = parseCustomizationPatch(asked);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 600));
  return applyCustomizationPatches(
    authored,
    [preparePatchForRecording(parsed.patch)],
    undefined,
    true,
  );
};
const apply = (authored: Json, asked: unknown): Json => {
  const result = change(authored, asked);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
};
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const sold = apply(
  shipped,
  draftLinkedDocument(
    shipped,
    ns + 'entity.location',
    'Dispatch orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      stock: 'demandAndTake',
      reference: { label: 'Goods', target: ns + 'entity.item' },
      headerReference: { label: 'Buyer', target: ns + 'entity.party' },
      columns: [{ label: 'Gross', format: 'money' }],
      invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
    },
  ),
);
const credited = apply(
  sold,
  draftSettlement(sold, 'Bill credit', {
    target: BILL,
    applicationLabel: 'Use bill credit',
    prefix: 'CN',
    creditRole: CREDIT_INVOICE_LINES as never,
  }),
);
const taxed = apply(
  credited,
  draftSalesTax(salesTaxTargets(credited), { invoice: BILL }),
);
const placed = apply(taxed, {
  kind: 'addField',
  entity: ORDER,
  field: { label: 'Delivered at', type: 'text' },
});
const DELIVERED = ns + 'field.custom_dispatch_orders_delivered_at';
const normalized = (authored: Json) =>
  normalizeApplicationPackage(structuredClone(authored) as never);
const approver = (from: Json, to: Json) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(from) as never,
    to: normalized(to) as never,
    storage: [],
  }).text;

test('only a taxed invoice is offered, with the text fields of what is billed on it', () => {
  assert.deepEqual(taxRulesTargets(shipped), [], 'a company without the part');
  assert.equal(taxRulesForms(taxRulesTargets(shipped)), '');
  assert.deepEqual(taxRulesTargets(credited), [], 'an invoice without tax');
  const [target, ...more] = taxRulesTargets(placed);
  assert.deepEqual(more, [], 'a credit gives back what its invoice bore');
  assert.equal(target!.invoice, BILL);
  assert.ok(
    target!.places.some(
      ({ entity, fields }) =>
        entity === ORDER && fields.some(({ id }) => id === DELIVERED),
    ),
  );
  assert.equal(target!.makers.length, 1);
});

test('the form sends the place and the kinds, and the change turns the rules on', () => {
  const targets = taxRulesTargets(placed);
  const { maker } = targets[0]!.makers[0]!;
  const html = taxRulesForms(targets);
  assert.match(html, /Tax rules on Customer bill/u);
  const choice = taxRulesSubmission({
    taxInvoice: BILL,
    [`taxPlace:${ORDER}`]: DELIVERED,
    taxMaker0: maker,
    taxKind0: ' Goods ',
  });
  const asked = draftTaxRules(targets, choice);
  const ruled = apply(placed, asked);
  const [tax] = (ruled.documentTaxes as Json[]).filter((t) => t.rules);
  assert.deepEqual(tax!.rules, {
    lineKindFieldId: ns + 'field.custom_customer_bill_lines_kind_of_line',
    lineReasonFieldId:
      ns + 'field.custom_customer_bill_lines_reason_for_another_tax_code',
    placeFieldId: ns + 'field.custom_customer_bill_place',
    sources: [{ entityId: ORDER, fieldId: DELIVERED }],
  });
  assert.match(JSON.stringify(ruled.documentGenerations), /"kind":"Goods"/u);
  const text = approver(placed, ruled);
  assert.match(
    text,
    /takes its tax code from the company's own tax rules, by its kind in “Kind of line” and its place: “Delivered at” of the “Dispatch orders” it was drafted from, else “Place” of the document\. .*nothing is guessed/u,
  );
  assert.match(
    text,
    /drafts its lines on “Customer bill” as “Goods”, and the company's tax rules name the code\./u,
  );
  const said = taxRulesSentences(targets[0]!, choice).join(' ');
  assert.match(
    said,
    /“Delivered at” of Dispatch orders, else “Place” on the invoice/u,
  );
  assert.deepEqual(taxRulesTargets(ruled), [], 'nothing is left to ask');
  assert.deepEqual(
    salesTaxTargets(ruled),
    [],
    'no code is asked beside a rule',
  );
  const again = change(ruled, asked);
  assert.ok(again.status === 'refused');
  assert.match(again.message, /already works with tax rules/u);
});

test('a kind takes the place of a fixed code, and whoever approves reads which', () => {
  const [sales] = salesTaxTargets(placed);
  const { maker } = sales!.makers[0]!;
  const fixed = apply(
    placed,
    draftSalesTax([sales!], { invoice: BILL, codes: { [maker]: 'X1' } }),
  );
  const targets = taxRulesTargets(fixed);
  assert.equal(targets[0]!.makers[0]!.code, 'X1');
  assert.match(taxRulesForms(targets), /now always X1/u);
  const ruled = apply(
    fixed,
    draftTaxRules(targets, { invoice: BILL, kinds: { [maker]: 'Goods' } }),
  );
  assert.match(
    approver(fixed, ruled),
    /as “Goods”, and the company's tax rules name the code, instead of always X1\./u,
  );
});

test('kinds can be named later, and what is not on the list is refused in words', () => {
  const targets = taxRulesTargets(placed);
  const { maker } = targets[0]!.makers[0]!;
  const ruled = apply(placed, draftTaxRules(targets, { invoice: BILL }));
  const later = taxRulesTargets(ruled);
  assert.equal(later[0]!.on, true);
  assert.match(taxRulesForms(later), /Kinds of line on Customer bill/u);
  assert.throws(
    () => draftTaxRules(later, { invoice: BILL }),
    /Type the kind of line/u,
  );
  assert.match(
    JSON.stringify(
      apply(
        ruled,
        draftTaxRules(later, { invoice: BILL, kinds: { [maker]: 'Goods' } }),
      ).documentGenerations,
    ),
    /"kind":"Goods"/u,
  );
  assert.throws(
    () =>
      draftTaxRules(targets, { invoice: BILL, places: { [ORDER]: 'nothing' } }),
    /Choose a text field of Dispatch orders/u,
  );
  const lineCodes = [{ maker, kind: 'Goods' }];
  const declared = {
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: BILL,
  };
  const early = change(placed, { ...declared, lineCodes });
  assert.ok(early.status === 'refused');
  assert.match(early.message, /does not work with tax rules/u);
  const both = change(placed, {
    ...declared,
    rules: { places: [] },
    lineCodes: [{ maker, kind: 'Goods', code: 'X1' }],
  });
  assert.ok(both.status === 'refused');
  assert.match(both.message, /either a tax code or a kind of line/u);
  const wrong = change(placed, {
    ...declared,
    rules: { places: [{ entity: ENTRY, field: DELIVERED }] },
  });
  assert.ok(wrong.status === 'refused');
  const credit = change(placed, {
    ...declared,
    entity: ns + 'entity.custom_bill_credit',
    rules: { places: [] },
  });
  assert.notEqual(credit.status, 'applied', 'a credit takes no rules');
});

test('the design is refused where a default would answer for a person', () => {
  const ruled = apply(
    placed,
    draftTaxRules(taxRulesTargets(placed), { invoice: BILL }),
  );
  assert.equal(bindOpenItems(normalized(ruled) as never).status, 'bound');
  const spoiled = structuredClone(ruled);
  Object.assign(
    (spoiled.fields as Json[]).find((f) =>
      String(f.fieldId).endsWith('_reason_for_another_tax_code'),
    )!,
    {
      defaultSemantics: 'declaredDefault',
      defaultValue: { kind: 'textValue', schemaVersion: 'v6', value: 'Agreed' },
    },
  );
  const bound = bindOpenItems(normalized(spoiled) as never);
  assert.equal(
    bound.status === 'refused' && bound.message,
    'The reason for another tax code has no default.',
    'a default gives the reason for a person',
  );
});

test('every problem of a line is a sentence with a way on, and every reason too', () => {
  const answer = (over: Partial<TaxAnswer>): TaxAnswer => ({
    lineId: 'a',
    number: '2',
    kind: 'Rent',
    place: 'Place 1',
    code: null,
    ruleFrom: '2026-02-01',
    ruleCode: 'X2',
    reason: null,
    ...over,
  });
  const say = (over: Partial<TaxAnswer>, name: string | null = null) =>
    taxAnswerRefusal([{ name, number: '2', answer: answer(over) }]);
  assert.equal(say({ code: 'X2' }), null);
  assert.equal(
    say({ problem: 'differs', named: 'X1' }, 'Hire'),
    '“Hire”: its tax code is X1, but the rule for “Rent” in Place 1 from 2026-02-01 says X2. Type X2, or keep X1 and type the reason. Nothing was issued.',
  );
  for (const problem of [
    'date',
    'kind',
    'place',
    'places',
    'placeUnknown',
    'rule',
    'changed',
    'differs',
  ] as const) {
    const said = say({ problem, named: 'X1' })!;
    assert.match(said, /^Line 2: .+\. Nothing was issued\.$/u, problem);
    assert.doesNotMatch(said, /undefined|null|tax\.[a-z]/u, problem);
  }
  const many = taxAnswerRefusal(
    Array.from({ length: 7 }, (_, k) => ({
      name: null,
      number: String(k + 1),
      answer: answer({ problem: 'kind' }),
    })),
  );
  assert.match(many!, /2 more lines have no answer either\. Nothing/u);
  assert.deepEqual(
    taxReasonRows({
      issued: true,
      lines: [
        { ...answer({ code: 'X1', reason: 'Agreed' }), taxes: [] },
        {
          ...answer({ code: 'X2', number: '1' }),
          taxes: [{ name: 'Tax A', rate: '10' }],
        },
      ],
    }),
    [
      ['Line 1, Rent', 'X2', 'Tax A 10 %. Rent, Place 1, rule from 2026-02-01'],
      [
        'Line 2, Rent',
        'X1',
        'No tax. Chosen by a person: Agreed. The rule says X2.',
      ],
    ],
  );
});

test('a rule typed on the Sales tax page, and what is shown before the yes', () => {
  const rule = (
    version: number,
    effectiveFrom: string,
    code: string | null,
    over: Partial<TaxRule> = {},
  ): TaxRule => ({
    ruleId: String(version),
    version,
    kind: 'Rent',
    placeId: 'p1',
    effectiveFrom,
    until: null,
    counts: true,
    code,
    enteredAt: '2026-01-01T00:00:00Z',
    enteredBy: 'somebody',
    ...over,
  });
  const settings: TaxSettings = {
    companyId: 'company',
    places: [
      { placeId: 'p1', label: 'Place 1' },
      { placeId: 'p2', label: 'Place 2' },
    ],
    taxes: [],
    codes: ['X1', 'X2', 'OLD'].map((code) => ({
      codeId: code,
      code,
      label: `Code ${code}`,
      active: code !== 'OLD',
      versions: [],
    })),
    numbers: [],
    rules: [
      rule(4, '2026-07-01', null),
      rule(3, '2026-06-01', 'X1', { placeId: 'p2' }),
      rule(2, '2026-06-01', 'X1', { kind: 'Fee' }),
      rule(1, '2026-01-01', 'X1', { until: '2026-07-01' }),
    ],
    history: [],
    accounts: [],
  };
  const typed = {
    kind: ' rent ',
    place: 'p1',
    answer: 'X2',
    from: '2026-02-01',
  };
  const { action, body } = taxProposal(settings, 'rule', typed);
  assert.equal(action, 'putRule');
  assert.deepEqual(body, {
    companyId: 'company',
    kind: 'rent',
    placeId: 'p1',
    effectiveFrom: '2026-02-01',
    code: 'X2',
  });
  const shown = reviewShown(settings, {
    reviewId: 'r',
    digest: 'd',
    action,
    proposal: body,
  });
  assert.deepEqual(shown.rows, [
    ['Tax code on 2026-02-01', 'X1, since 2026-01-01', 'X2 (Code X2)'],
  ]);
  assert.deepEqual(
    shown.outOfUse,
    ['The rule entered for 2026-07-01: no answer: the invoice waits'],
    'a planned rule goes out of use unseen',
  );
  assert.deepEqual(
    taxProposal(settings, 'rule', { ...typed, answer: 'none' }).body.code,
    null,
  );
  for (const [over, sentence] of [
    [{ kind: ' ' }, /Type the kind of line/u],
    [{ place: 'p9' }, /Choose the place/u],
    [{ answer: '' }, /Choose the tax code/u],
    [{ answer: 'OLD' }, /Choose the tax code/u],
    [{ from: '2026-02-30' }, /the first day of this rule as a full date/u],
  ] as const)
    assert.throws(
      () => taxProposal(settings, 'rule', { ...typed, ...over }),
      sentence,
    );
});

const LINES = 'field.custom_customer_bill_lines_';
const REASON = ns + LINES + 'reason_for_another_tax_code';
const KIND = ns + LINES + 'kind_of_line';
const CODE = ns + LINES + 'tax_code';
const ruledDesign = () =>
  apply(
    placed,
    draftTaxRules(taxRulesTargets(placed), {
      invoice: BILL,
      places: { [ORDER]: DELIVERED },
    }),
  );

test('no fill, copy or step writes a reason, and none sets the place that decides the tax', () => {
  const ruled = ruledDesign();
  const fill = lineFillGuarded(ruled);
  assert.ok(
    fill.unwritable(REASON),
    'a fill may write the reason in the name of a person',
  );
  assert.ok(
    fill.unwritable(ns + 'field.custom_customer_bill_place'),
    'a fill may set the place that decides the tax',
  );
  assert.ok(!fill.unwritable(KIND), 'a kind may be filled');
  const model = normalized(ruled);
  const [orderText] = (ruled.fields as Json[])
    .filter(
      (f) =>
        (f.entity as Json).targetId === ORDER &&
        (f.fieldType as Json).kind === 'textFieldType',
    )
    .map((f) => String(f.fieldId));
  const copied = (to: string) =>
    documentGenerationCopyProblem(
      model,
      { from: orderText!, to },
      { entityId: ORDER, label: 'Orders' },
      { entityId: BILL + '_lines', label: 'Lines' },
      new Set(),
    );
  assert.match(
    copied(REASON) ?? '',
    /typed by a person, never copied/u,
    'a button may copy a reason',
  );
  assert.doesNotMatch(copied(KIND) ?? '', /typed by a person/u);
  const settable = (from: Json) =>
    settableFields(from, ORDER).map(({ fieldId }) => fieldId);
  assert.ok(settable(placed).includes(DELIVERED));
  assert.ok(
    !settable(ruled).includes(DELIVERED),
    'an automatic step may change the place that decides the tax',
  );
});

test('a code and its reason stay when a button drafts the line again, or are named', () => {
  const issue = {
    item: {},
    tax: {
      lineTaxCodeFieldId: CODE,
      rules: { lineKindFieldId: KIND, lineReasonFieldId: REASON },
    },
  } as unknown as OpenItemIssueBinding;
  const line = (over: Partial<SuppliedLine>): SuppliedLine => ({
    lineId: 'new',
    cents: '110000',
    taxKind: 'Rent',
    replaces: { lineId: 'old' } as never,
    ...over,
  });
  const keep = (
    stored: { code?: string; reason?: string; kind?: string },
    lines: readonly SuppliedLine[] = [line({})],
    typedOver: readonly string[] = [],
  ) => {
    const cells: Record<string, string | undefined> = {
      [CODE]: stored.code,
      [REASON]: stored.reason,
      [KIND]: stored.kind,
    };
    const { lines: kept, dropped } = keepTaxChoices(
      { issue, lines },
      ['old'],
      (_, fieldId) => cells[fieldId] ?? null,
      () => typedOver,
    );
    return [
      kept[0] &&
        Object.fromEntries(
          suppliedLineCells(issue, kept[0]).map(({ fieldId, value }) => [
            fieldId.split(LINES)[1],
            value,
          ]),
        ),
      dropped,
    ];
  };
  const agreed = { code: 'X2', reason: 'Agreed in writing' };
  assert.deepEqual(
    keep({ ...agreed, kind: 'rent' }),
    [
      {
        tax_code: 'X2',
        kind_of_line: 'Rent',
        reason_for_another_tax_code: 'Agreed in writing',
      },
      [],
    ],
    'a chosen code was lost when the line was drafted again',
  );
  // A charge that names a fixed code, and no kind: the kind was typed too.
  assert.deepEqual(
    keep({ ...agreed, kind: 'Rent' }, [
      line({ taxKind: undefined, taxCode: 'X1' }),
    ]),
    [
      {
        tax_code: 'X2',
        kind_of_line: 'Rent',
        reason_for_another_tax_code: 'Agreed in writing',
      },
      [],
    ],
  );
  // Nothing of a person's: the button's own code, or none.
  assert.deepEqual(
    keep({ code: 'X9', kind: 'Rent' }, [
      line({ taxKind: undefined, taxCode: 'X1' }),
    ])[0],
    {
      tax_code: 'X1',
      kind_of_line: null,
      reason_for_another_tax_code: null,
    },
  );
  // A person took the fixed code away and said why: it is not put back.
  assert.deepEqual(
    keep({ reason: 'Should be taxed', kind: 'Rent' }, [
      line({ taxKind: undefined, taxCode: 'X1' }),
    ])[0],
    {
      tax_code: null,
      kind_of_line: 'Rent',
      reason_for_another_tax_code: 'Should be taxed',
    },
    'a cleared code was put back',
  );
  const anotherKind = keep({ ...agreed, kind: 'Fee' });
  assert.deepEqual(
    anotherKind[1],
    ['X2, Agreed in writing'],
    'a chosen code was dropped without a word',
  );
  assert.deepEqual(keep(agreed, [])[1], ['X2, Agreed in writing']);
  assert.deepEqual(keep({}, [])[1], []);
  const [note] = droppedWordsNotes(
    { ...NOTHING_DROPPED, codes: anotherKind[1] as string[] },
    BILL,
  );
  assert.match(
    note!.text,
    /^The tax code that stood on a line was not kept, .*: “X2, Agreed in writing”\. .*before you issue/u,
  );
});

test('a code that Issue would refuse is never shown as no tax', () => {
  const why = (unusable: 'unknown' | 'retired' | 'noRate' | null) =>
    taxReasonRows({
      issued: false,
      lines: [
        {
          lineId: 'a',
          number: '1',
          kind: 'Rent',
          place: 'Place 1',
          code: 'X1',
          ruleFrom: '2026-01-01',
          ruleCode: 'X1',
          reason: null,
          taxes: [],
          unusable,
        },
      ],
    })[0]![2];
  assert.match(why(null), /^No tax\. /u);
  assert.match(why('noRate'), /^This code has no rate yet on the day/u);
  assert.match(why('retired'), /^This code is no longer used/u);
  assert.match(why('unknown'), /^This code is not on the list/u);
});

test('an imported file never gives the reason for another tax code', () => {
  const at = 'northstar.modulefixture:';
  const model = adoptedScopedModule() as unknown as { surfaces: Json[] };
  const list = model.surfaces.find(
    (one) => one.surfaceId === at + 'surface.master_list',
  )!;
  const fields = ['number', 'name'].map((name) => ({
    fieldId: `${at}field.master_${name}`,
  }));
  const operationId = at + 'operation.master_create';
  const taken = (rules?: object) =>
    releaseRecordImports(
      {
        ...normalizeApplicationPackage(structuredClone(model) as never),
        languageVersion: 'v6',
        surfaces: [
          {
            surfaceId: at + 'surface.master_import',
            archetype: 'task',
            module: list.module,
            dataSource: list.dataSource,
            recordImport: {
              mode: 'create',
              entityId: at + 'entity.master',
              operationId,
              fields,
            },
          },
        ],
        ...(rules && { documentTaxes: [{ rules }] }),
      } as never,
      [
        {
          operationId,
          inputContract: { writableFieldIds: fields.map((f) => f.fieldId) },
        },
      ],
    ).size;
  assert.equal(taken(), 1);
  assert.throws(
    () => taken({ lineReasonFieldId: fields[1]!.fieldId }),
    /CANON_SCHEMA_INVALID|distinct writable scalar/u,
    'an import may write a reason in the name of a person',
  );
});

test('what decided the tax is frozen: on the invoice once issued, on an order by its own posted state', () => {
  const bound = bindOpenItems(normalized(ruledDesign()) as never);
  assert.ok(bound.status === 'bound');
  const catalog = [...bound.binding.operations.values()].map((openItem) => ({
    openItem,
  }));
  const frozen = frozenValueIds(catalog);
  for (const fieldId of [
    CODE,
    KIND,
    REASON,
    ns + 'field.custom_customer_bill_place',
    ns + LINES + 'line_number',
    DELIVERED,
  ])
    assert.ok(
      frozen.has(fieldId),
      `${fieldId} could change after the tax was worked out from it`,
    );
  // An order that nothing posts stays open, whatever its invoice does.
  assert.deepEqual(postedAmountRules(catalog, ORDER), []);
  assert.equal(postedAmountRules(catalog, BILL).length, 1);
  const [own, ...more] = postedAmountRules(catalog, ORDER, [
    {
      ruleId: 'rule',
      sourceTypeId: ORDER,
      stateFieldId: 'state',
      post: { toStateId: 'booked' },
    },
  ]);
  assert.deepEqual(more, []);
  assert.equal(isPostedState(own!, 'booked'), true);
  assert.equal(isPostedState(own!, 'open'), false);
});

test('the code chosen for a charge goes on over the same time, and never from one of two', () => {
  const at = (from: number, to: number, componentId = 'rent') => ({
    lineId: `${componentId}-${String(from)}`,
    componentId,
    periodStart: `2026-05-${String(from).padStart(2, '0')}T10:00:00Z`,
    periodEnd: `2026-05-${String(to).padStart(2, '0')}T10:00:00Z`,
  });
  const old = [at(1, 17), at(17, 28), at(1, 17, 'fee')];
  const all = old.map(({ lineId }) => lineId);
  const from = (line: ReturnType<typeof at>, withdrawn = all) =>
    chargeGoesOnFrom(line, withdrawn, old);
  assert.equal(from(at(1, 16)), 'rent-1', 'a day less is the same charge');
  assert.equal(from(at(1, 18), ['rent-1', 'fee-1']), 'rent-1');
  assert.equal(from(at(1, 18)), undefined, 'one of two codes was chosen');
  assert.equal(from(at(28, 30)), undefined, 'time that follows is new');
  assert.equal(from(at(1, 16), ['fee-1']), undefined);
});
