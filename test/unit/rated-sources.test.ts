/**
 * RATED-SOURCES-1 through Customize, without PostgreSQL: a collected
 * record's price may be a band of an owner-built rate table (matched on the
 * record's own keys, chosen by its quantity or another of its numbers), and
 * its quantity and price may be any calculated value (a formula). What the
 * binder accepts and refuses in plain sentences, the band rule (an edge is
 * billed once, in the band that starts there), the preview, and the one
 * catalog both the Customize form and the AI drafter draft from. Freight,
 * mileage and rentals are a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  compareDecimal,
  DOCGEN_COLLECT_SURFACE_READER,
  DOCGEN_RATED_SURFACE_READER,
  documentGenerationProblems,
  documentGenerationsOf,
  lookupReadKey,
  selectBand,
  selectRow,
  type BandRow,
} from '../../packages/canonical-model/src/document-generation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  collectTargets,
  draftCollect,
} from '../../packages/customization/src/collect-draft.js';
import {
  collectForms,
  collectSubmission,
} from '../../apps/web/src/customize-collect-form.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import { billingDraftsAuthored } from '../helpers/billing-drafts-fixture.js';
import { billableTypes } from '../helpers/billable-fixture.js';
import {
  collectRated,
  RATED,
  RENTAL_PRICE_FORMULA,
  ratedFormulas,
  ratedLinkedTypes,
  ratedSources,
  ratedTypes,
} from '../helpers/rated-fixture.js';

type Json = Record<string, unknown>;
const r = RATED;
const f = r.field;
const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';

function apply(member: Json, on: Json) {
  return customization.applyCustomizationPatches(on, [
    customization.preparePatchForRecording(
      customization.CustomizationPatchSchema.parse(member),
    ),
  ]);
}
let types = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
for (const member of [
  ...billableTypes(),
  ratedTypes(),
  ratedLinkedTypes(),
  ratedFormulas(),
]) {
  const outcome = apply(member as unknown as Json, types);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  types = outcome.authored as Json;
}
const refusalOn = (member: Json, on: Json) => {
  const outcome = apply(member, on);
  return outcome.status === 'refused'
    ? `${outcome.code}: ${outcome.message}`
    : outcome.status;
};
const refusal = (member: Json) => refusalOn(member, types);
const sources = ratedSources();
const withSource = (index: number, patch: Json) =>
  collectRated({
    target: {
      kind: 'collect',
      period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
      sources: sources.map((s, k) => (k === index ? { ...s, ...patch } : s)),
    },
  });
/** The shipment's price with its one lookup changed (the formula reads it). */
const withBand = (patch: Json) => {
  const price = sources[0]!.price as { lookups: Json[] };
  const lookup = { ...price.lookups[0]!, ...patch };
  return withSource(0, {
    price: {
      expression: { kind: 'field', fieldId: lookup.value },
      lookups: [lookup],
    },
  });
};
const withPrice = (price: Json) => withSource(0, { price });

// ------------------------------------------------------------ the band rule

const row = (
  from: string | null,
  price: string | null,
  ...keys: (string | null)[]
): BandRow => ({
  from,
  price,
  keys,
});
const sheet = [
  row('0', '1.20', 'Z1', 'A'),
  row('100', '0.90', 'Z1', 'A'),
  row('500', '0.70', 'Z1', 'A'),
  row('0', '2.00', 'Z2', 'A'),
  row('0', '1.10', 'Z1', 'B'),
  row('100', '0.80', 'Z1', 'B'),
];
const pick = (measure: string, zone = 'Z1', name = 'A') =>
  selectBand(sheet, [zone, name], [false, false], measure);

test('a value on a band edge is in the band that starts there, and only there', () => {
  assert.deepEqual(pick('99.99'), { kind: 'price', price: '1.20', from: '0' });
  assert.deepEqual(pick('100'), { kind: 'price', price: '0.90', from: '100' });
  assert.deepEqual(pick('100.00'), {
    kind: 'price',
    price: '0.90',
    from: '100',
  });
  assert.deepEqual(pick('100.01'), {
    kind: 'price',
    price: '0.90',
    from: '100',
  });
  assert.deepEqual(pick('500'), { kind: 'price', price: '0.70', from: '500' });
  assert.deepEqual(pick('9999'), { kind: 'price', price: '0.70', from: '500' });
  assert.deepEqual(pick('0'), { kind: 'price', price: '1.20', from: '0' });
  assert.deepEqual(pick('-1'), { kind: 'none' }, 'below the first band');
});

test('the rows of the record’s own keys are its sheet: another zone or sheet is never read', () => {
  assert.deepEqual(pick('150', 'Z2'), {
    kind: 'price',
    price: '2.00',
    from: '0',
  });
  assert.deepEqual(pick('150', 'Z1', 'B'), {
    kind: 'price',
    price: '0.80',
    from: '100',
  });
  assert.deepEqual(pick('150', 'Z3'), { kind: 'none' }, 'no rows for zone Z3');
  // Numbers match exactly, whatever their written scale; empty never matches.
  const numeric = [row('0', '5', '1.50'), row('0', '7', null)];
  assert.deepEqual(selectBand(numeric, ['1.5'], [true], '3'), {
    kind: 'price',
    price: '5',
    from: '0',
  });
  assert.deepEqual(selectBand(numeric, ['1.5'], [false], '3'), {
    kind: 'none',
  });
});

test('two bands starting at the same value, a band with no start and a band with no price are named, never guessed', () => {
  assert.deepEqual(
    selectBand([row('0', '1'), row('10', '2'), row('10.0', '3')], [], [], '12'),
    { kind: 'twice', from: '10' },
  );
  assert.deepEqual(
    selectBand([row('0', '1'), row('10', '2'), row('10', '3')], [], [], '5'),
    { kind: 'price', price: '1', from: '0' },
    'a duplicate above the value does not matter',
  );
  assert.deepEqual(selectBand([row(null, '1')], [], [], '5'), {
    kind: 'noStart',
  });
  assert.deepEqual(selectBand([row('0', null)], [], [], '5'), {
    kind: 'noPrice',
    from: '0',
  });
  assert.equal(compareDecimal('10.10', '10.1'), 0);
  assert.equal(compareDecimal('-0.5', '0'), -1);
  assert.equal(compareDecimal('1e3', '1'), undefined);
});

test('a lookup without a band takes the one row whose keys equal the record’s; none, two or no value are named', () => {
  const rows = [
    row(null, '9', 'acme'),
    row(null, '7', 'beta'),
    row(null, null, 'gamma'),
  ];
  assert.deepEqual(selectRow(rows, ['acme'], [false]), {
    kind: 'price',
    price: '9',
    from: '',
  });
  assert.deepEqual(selectRow(rows, ['delta'], [false]), { kind: 'none' });
  assert.deepEqual(
    selectRow([...rows, row(null, '8', 'acme')], ['acme'], [false]),
    {
      kind: 'twice',
      from: '',
    },
  );
  assert.deepEqual(selectRow(rows, ['gamma'], [false]), {
    kind: 'noPrice',
    from: '',
  });
});

test('two sources on one rate table are read under their own read shape, never the table alone', () => {
  const [shipment, , , express] = sources.map(
    (src) => (src.price as { lookups?: Json[] }).lookups?.[0],
  );
  const declared = (l: Json) => ({
    tableEntityId: String(l.table),
    valueFieldId: String(l.value),
    band: { fromFieldId: String(l.from) },
    match: (l.match as Json[]).map((m) => ({
      tableKey: String(m.table),
      recordKey: String(m.record),
    })),
  });
  assert.equal(shipment!.table, express!.table, 'one table');
  assert.notEqual(
    lookupReadKey(declared(shipment!)),
    lookupReadKey(declared(express!)),
    'another price column and other keys are another read',
  );
  assert.equal(
    lookupReadKey(declared(shipment!)),
    lookupReadKey({
      ...declared(shipment!),
      band: {
        fromFieldId: String(shipment!.from),
        measureFieldId: f('shipment_weight'),
      },
    }),
    'the record side does not change what is read from a row',
  );
});

// ----------------------------------------------------------------- binding

test('a collect button over a rate-table band, a meter delta and two formulas applies and compiles at the rated reader rung', () => {
  const outcome = apply(collectRated(), types);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const [declared] = documentGenerationsOf(
    normalizeApplicationPackage(outcome.authored as Json) as never,
  );
  assert.ok(declared?.target.kind === 'collect');
  assert.deepEqual(declared.target.sources[0]!.price, {
    kind: 'calculated',
    expression: { kind: 'field', fieldId: f('freight_rate_per_kg') },
    lookups: [
      {
        tableEntityId: r.freightRate,
        valueFieldId: f('freight_rate_per_kg'),
        band: { fromFieldId: f('freight_rate_from_weight') },
        match: [
          { tableKey: f('freight_rate_zone'), recordKey: f('shipment_zone') },
          {
            tableKey: f('freight_rate_sheet'),
            recordKey: f('shipment_sheet'),
          },
        ],
      },
    ],
  });
  assert.equal(
    (
      declared.target.sources[1]!.price as unknown as {
        lookups: { band: { measureFieldId?: string } }[];
      }
    ).lookups[0]!.band.measureFieldId,
    f('trip_miles'),
  );
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
  assert.ok(DOCGEN_RATED_SURFACE_READER > DOCGEN_COLLECT_SURFACE_READER);
  assert.equal(
    SURFACE_READER_RUNGS.DOCGEN_RATED_SURFACE_READER,
    DOCGEN_RATED_SURFACE_READER,
  );
});

test('each band refusal is a plain sentence from the shared binder', () => {
  const cases: [Json, RegExp][] = [
    [
      withBand({ table: r.invoiceLines }),
      /Choose a record type you built as the rate table of Shipment\./u,
    ],
    [
      withBand({ table: r.invoice }),
      /Choose a record type you built as the rate table of Shipment\./u,
    ],
    [
      withBand({
        table: r.shipment,
        from: f('shipment_weight'),
        value: f('shipment_weight'),
        match: undefined,
      }),
      /Choose a record type you built as the rate table of Shipment\./u,
    ],
    [
      withBand({ from: f('freight_rate_zone') }),
      /Choose a number of Freight rate where each band starts\./u,
    ],
    [
      withBand({ value: f('freight_rate_from_weight') }),
      /Choose another number of Freight rate for the price\./u,
    ],
    [
      withBand({ value: f('freight_rate_name') }),
      /Choose a number or amount of Freight rate for the price\./u,
    ],
    [
      withBand({ from: undefined, match: undefined }),
      /Match Freight rate on a value of Shipment, or choose where each band starts\./u,
    ],
    [
      withPrice({
        expression: { kind: 'field', fieldId: f('shipment_zone') },
      }),
      /The price formula of Shipment reads a value that is not a stored number of Shipment\./u,
    ],
    [
      withPrice({
        expression: { kind: 'field', fieldId: f('shipment_weight') },
        lookups: (sources[0]!.price as { lookups: Json[] }).lookups,
      }),
      /The price formula of Shipment looks a value up it never reads; read it or remove the lookup\./u,
    ],
    [
      withPrice({
        expression: {
          kind: 'arithmetic',
          operator: 'add',
          left: { kind: 'field', fieldId: f('freight_rate_per_kg') },
          right: { kind: 'field', fieldId: f('freight_rate_per_kg') },
        },
        lookups: [
          ...(sources[0]!.price as { lookups: Json[] }).lookups,
          ...(sources[0]!.price as { lookups: Json[] }).lookups,
        ],
      }),
      /The price formula of Shipment looks the same value up twice; look it up once\./u,
    ],
    [
      withPrice({
        expression: [1, 2, 3, 4, 5].reduce<Json>(
          (term) => ({
            kind: 'arithmetic',
            operator: 'add',
            left: term,
            right: { kind: 'decimalLiteral', value: '1' },
          }),
          { kind: 'field', fieldId: f('shipment_weight') },
        ),
      }),
      /The price formula of Shipment nests more than 4 levels; put part of it in a calculated field of Shipment\./u,
    ],
    // RATED-SOURCES-2: a number read through a link of the record.
    [
      withPrice({
        expression: {
          kind: 'path',
          relationIds: [r.shipmentClient],
          fieldId: f('client_name'),
        },
      }),
      /The price formula of Shipment reads a value that is not a stored number of the record it links to\./u,
    ],
    [
      withPrice({
        expression: {
          kind: 'path',
          relationIds: [r.rentalClient],
          fieldId: f('client_discount_percent'),
        },
      }),
      /The price formula of Shipment reads through a link Shipment does not have\./u,
    ],
    [
      withPrice({
        expression: {
          kind: 'arithmetic',
          operator: 'add',
          left: {
            kind: 'path',
            relationIds: [r.shipmentClient],
            fieldId: f('client_discount_percent'),
          },
          right: { kind: 'field', fieldId: f('client_discount_percent') },
        },
      }),
      /The price formula of Shipment reads one value two ways; read it once\./u,
    ],
    [
      withBand({ on: f('shipment_zone') }),
      /Choose a number of Shipment that picks its band\./u,
    ],
    [
      withBand({
        match: [
          { table: f('freight_rate_zone'), record: f('shipment_weight') },
        ],
      }),
      /Freight rate and Shipment are matched on values of different kinds\./u,
    ],
    [
      withBand({
        match: [
          { table: f('freight_rate_zone'), record: f('shipment_zone') },
          { table: f('freight_rate_zone'), record: f('shipment_sheet') },
        ],
      }),
      /Freight rate is matched on one field twice; name it once\./u,
    ],
    [
      withBand({
        match: [{ table: f('freight_rate_zone'), record: r.shipmentClient }],
      }),
      /Freight rate and Shipment are matched on values of different kinds\./u,
    ],
    [
      withBand({
        match: [{ table: f('time_entry_hours'), record: f('shipment_zone') }],
      }),
      /Choose a text, number or link of Freight rate to match on\./u,
    ],
  ];
  for (const [member, expected] of cases) {
    const said = refusal(member);
    assert.ok(said.startsWith(`${code}: `), said);
    assert.match(said, expected);
  }
});

test('the preview names the rate table, its keys, the band rule and that an issued invoice is never repriced', () => {
  const outcome = apply(collectRated(), types);
  assert.ok(outcome.status === 'applied');
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(types) as never,
    to: normalizeApplicationPackage(outcome.authored as Json) as never,
    storage: [],
  }).text;
  assert.match(
    text,
    /“Weight” × the price \[Per kg of Freight rate\], where \[Per kg of Freight rate\] is the “Per kg” of the “Freight rate” row whose “Zone” is its “Zone” and “Sheet” is its “Sheet” with the largest “From weight” at or below its quantity/u,
  );
  assert.match(text, /with the largest “From miles” at or below its “Miles”/u);
  // RATED-SOURCES-2: the customer's discount is read through the link at
  // each press, and the preview says so.
  assert.match(
    text,
    /“Billable days” × the price round\(\[Base rate\] \* \(1 - \[Client\]\.\[Discount percent\] \* 0\.01\), 2, half_even\); \[Client\]\.\[Discount percent\] is read from the linked record at each press \(not when the billed record was last saved\): a draft follows it until it is issued, and an issued invoice never reprices/u,
  );
  assert.match(
    text,
    /a value on a band's edge takes the band that starts there/u,
  );
  assert.match(text, /an issued invoice never reprices/u);
  assert.match(
    text,
    /every live row of the table counts, whatever its state, and a plain-number rate is billed in the record's currency/u,
  );
  assert.match(
    text,
    /“Weight” × the price \[Express per kg of Freight rate\], where \[Express per kg of Freight rate\] is the “Express per kg” of the “Freight rate” row whose “Sheet” is its “Service” and “Zone” is its “Zone”/u,
  );
});

// --------------------------------------------- one billing path per type

/**
 * RATED-SOURCES-2 (review: the guard the STOP rests on had no test): a
 * record type billed by a rate plan or a Bill button is never also a collect
 * source, in either order. A real bindRatePlan binds Shipment on two logical
 * date-times; the Bill button bills its line table onto the invoice.
 */
const startsAt = 'northstar.app:field.custom_shipment_starts_at';
const planSteps = (billedType: string = r.shipment) => {
  const local = billedType.split('custom_')[1]!;
  const start = `northstar.app:field.custom_${local}_starts_at`;
  const end = `northstar.app:field.custom_${local}_ends_at`;
  return [
    ...[
      [start, 'Starts at'],
      [end, 'Ends at'],
    ].map(([fieldId, label]) => ({
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: { kind: 'tenantRecordType', recordTypeId: billedType },
      fieldId,
      label,
      required: false,
      zoneSource: { kind: 'perRecordIana', version: 'v1' },
    })),
    {
      kind: 'addRatePlanVersion',
      schemaVersion: 'v6',
      ratePlan: {
        schemaVersion: 'v6',
        id: 'hire',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'hire',
        schedule: { kind: 'onServiceEnd' },
        slots: [{ kind: 'money', id: 'daily', currency: 'CAD', scale: 2 }],
        components: [
          {
            id: 'time',
            kind: 'time',
            base: 'serviceInterval',
            stage: 'beforeMinimum',
            taxClassification: 'standard',
            rates: { day: 'daily' },
          },
        ],
      },
    },
    {
      kind: 'bindRatePlan',
      schemaVersion: 'v6',
      plan: { id: 'hire', version: '1' },
      billedType,
      roles: {
        customer: `northstar.app:relation.custom_${local}_client`,
        currency: f(`${local}_currency`),
        start,
        end,
        zone: 'America/Edmonton',
      },
      source: { kind: 'agreedInterval' },
    },
  ];
};
const shipmentLines = {
  kind: 'addLineTable',
  entity: r.shipment,
  label: 'Lines',
  fields: [
    { label: 'Description', type: 'text' },
    {
      label: 'Charge',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
    { label: 'Done on', type: 'date' },
  ],
};
const billShipment = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Bill shipment',
  source: r.shipment,
  gate: { states: [r.state('shipment_done')] },
  target: {
    kind: 'bill',
    document: r.invoice,
    counterparty: r.shipmentClient,
    currency: { fieldId: f('shipment_currency') },
    lines: {
      kind: 'relation',
      relation: 'northstar.app:relation.custom_shipment_lines_parent',
      amount: f('shipment_lines_charge'),
      role: { roleId: 'northstar.ledger:role.revenue' },
    },
    earned: { kind: 'field', fieldId: f('shipment_lines_done_on') },
  },
};
/** Apply members in order; the first refusal's sentence, or the package. */
const applyAll = (members: readonly unknown[]) => {
  let on = types;
  for (const member of members) {
    const outcome = apply(member as Json, on);
    if (outcome.status !== 'applied')
      return outcome.status === 'refused' ? outcome.message : outcome.status;
    on = outcome.authored as Json;
  }
  return on;
};
const problems = (authored: Json) =>
  documentGenerationProblems(
    normalizeApplicationPackage(authored) as never,
  ).map((p) => p.message);
const billedByPlan =
  'Shipment is billed by a rate plan already; bill it one way.';
const collectedAlready =
  'Shipment is collected by Collect billable already; bill it one way.';

test('a type billed by a rate plan on logical date-times is never a collect source, in either order', () => {
  // Rate plan first, then collect: the collect is refused.
  const planned = applyAll(planSteps());
  assert.ok(typeof planned !== 'string', String(planned));
  const plan = (planned.billingPlans as Json[]).find((p) => p.id === 'hire')!;
  assert.equal(
    (plan.bindings as { agreedInterval: { startFieldId: string } })
      .agreedInterval.startFieldId,
    startsAt,
    'bindRatePlan writes the agreed interval: its start is the logical date-time',
  );
  assert.equal(refusalOn(collectRated(), planned), `${code}: ${billedByPlan}`);
  // Collect first, then the rate plan: bindRatePlan is refused.
  assert.equal(
    applyAll([collectRated(), ...planSteps()]),
    collectedAlready,
    'bindRatePlan refuses a type a collect button already bills',
  );
  // The whole-package check the compiler runs (compiler.ts) refuses both
  // on one package, whichever was declared first.
  const collected = applyAll([collectRated(), ...planSteps().slice(0, 3)]);
  assert.ok(typeof collected !== 'string', String(collected));
  const both = structuredClone(collected);
  (both.billingPlans as Json[]).find((p) => p.id === 'hire')!.bindings =
    plan.bindings;
  assert.deepEqual(problems(both), [billedByPlan]);
  // A plan on a type no collect names leaves the collect alone.
  const elsewhere = applyAll([...planSteps(r.delivery), collectRated()]);
  assert.ok(typeof elsewhere !== 'string', String(elsewhere));
  assert.deepEqual(problems(elsewhere), []);
});

test('a type billed by a rate plan on booking possession is never a collect source, in either order', () => {
  // A real possession binding (the billing-drafts world): bindRatePlan
  // writes the agreed interval for booking possession too, and the guard
  // reads only that; its arrears source is the booking evidence.
  const possession = (
    billingDraftsAuthored({ possession: {} }).authored.billingPlans as Json[]
  ).find((p) => p.bindings)!.bindings as Json;
  assert.equal(
    (possession.arrearsSource as { kind: string }).kind,
    'evidenceQuery',
  );
  assert.ok(
    (possession.agreedInterval as { startFieldId?: string }).startFieldId,
  );
  const planned = applyAll(planSteps());
  assert.ok(typeof planned !== 'string', String(planned));
  const plan = (planned.billingPlans as Json[]).find((p) => p.id === 'hire')!;
  plan.bindings = {
    ...(plan.bindings as Json),
    arrearsSource: possession.arrearsSource,
  };
  assert.equal(refusalOn(collectRated(), planned), `${code}: ${billedByPlan}`);
  const collected = applyAll([collectRated(), ...planSteps().slice(0, 3)]);
  assert.ok(typeof collected !== 'string', String(collected));
  (collected.billingPlans as Json[]).find((p) => p.id === 'hire')!.bindings =
    plan.bindings;
  assert.deepEqual(problems(collected), [billedByPlan]);
});

test('a type a Bill button bills is never a collect source, in either order', () => {
  const billed = applyAll([shipmentLines, billShipment]);
  assert.ok(typeof billed !== 'string', String(billed));
  assert.equal(
    refusalOn(collectRated(), billed),
    `${code}: Shipment is billed by Bill shipment already; bill it one way.`,
  );
  assert.equal(
    applyAll([shipmentLines, collectRated(), billShipment]),
    collectedAlready,
    'the Bill button refuses a type a collect button already bills',
  );
  assert.deepEqual(problems(billed), [], 'the Bill button alone binds');
});

// ------------------------------------------- one catalog: form and drafter

test('the Customize form and the AI drafter draft the same collect member from the one catalog', () => {
  const [target] = collectTargets(types);
  assert.ok(target, 'the invoice is listed');
  assert.equal(target.invoice, r.invoice);
  const shipment = target.records.find((x) => x.entity === r.shipment)!;
  const trip = target.records.find((x) => x.entity === r.trip)!;
  const rental = target.records.find((x) => x.entity === r.rental)!;
  assert.ok(
    trip.numbers.some((n) => n.id === f('trip_miles')),
    'a formula is a listed quantity',
  );
  assert.ok(
    rental.numbers.some((n) => n.id === f('rental_day_price')),
    'a formula is a listed price',
  );
  const freight = target.tables.find((x) => x.entity === r.freightRate)!;
  assert.ok(
    freight.keys.some(
      (k) => k.id === f('freight_rate_sheet') && k.kind === 'text',
    ),
  );
  assert.ok(shipment.keys.some((k) => k.id === f('shipment_zone')));

  // The form: what a person submits for the three record types.
  const html = collectForms([target]);
  assert.match(html, /Collect billable records onto Invoice/u);
  assert.match(
    html,
    /Rate table Freight rate: Per kg \(read as \[Per kg of Freight rate\]\)/u,
  );
  const form: Record<string, string> = {
    collectInvoice: r.invoice,
    label: 'Collect billable',
    'period from': f('invoice_period_from'),
    'period to': f('invoice_period_to'),
  };
  sources.forEach((src, k) => {
    const p = `src${String(k)} `;
    form[`${p}entity`] = src.entity;
    form[`${p}customer`] = src.counterparty;
    form[`${p}currency`] = src.currency.fieldId;
    form[`${p}state ${src.states[0]!}`] = src.states[0]!;
    form[`${p}earned`] = src.earned;
    form[`${p}quantity`] = `field|${src.quantity.fieldId}`;
    const price = src.price as Json;
    if ('expression' in price) {
      form[`${p}price`] = 'formula';
      ((price.lookups ?? []) as Json[]).forEach((l, i) => {
        const q = `${p}lookup${String(i)} `;
        form[`${q}value`] = `${String(l.table)}|${String(l.value)}`;
        if (l.from) form[`${q}from`] = `${String(l.table)}|${String(l.from)}`;
        if (l.on) form[`${q}on`] = String(l.on);
        ((l.match ?? []) as Json[]).forEach((m, j) => {
          form[`${q}match${String(j)} table`] =
            `${String(l.table)}|${String(m.table)}`;
          form[`${q}match${String(j)} record`] = String(m.record);
        });
      });
      // The shipment's and the rental's formulas are typed (the rental's
      // reads its client's discount through the link); the others take the
      // one lookup.
      if (k === 0) form[`${p}formula`] = '[Per kg of Freight rate]';
      if (src.entity === r.rental) form[`${p}formula`] = RENTAL_PRICE_FORMULA;
    } else if ('via' in price)
      form[`${p}price`] = `via|${String(price.via)}|${String(price.fieldId)}`;
    else form[`${p}price`] = `field|${String(price.fieldId)}`;
    form[`${p}role`] = src.roleId;
    form[`${p}copy0 from`] = src.copy[0]!.from;
    form[`${p}copy0 to`] = src.copy[0]!.to;
  });
  for (const [key, value] of Object.entries(form))
    if (!key.endsWith(' formula') && value !== 'Collect billable')
      assert.ok(html.includes(`value="${value}"`), `the form offers ${value}`);
  const fromForm = draftCollect(
    [target],
    'Collect billable',
    collectSubmission(form, [target]),
    types,
  );
  const expected =
    customization.DeclareDocumentGenerationSchema.parse(collectRated());
  assert.deepEqual(fromForm, expected, 'the form drafts the member');

  // The drafter: the same choice under `collect`, by the same builder.
  const fromDrafter = customization.draftDocumentGenerationFromInput(
    { collect: [target] },
    {
      kind: 'declareDocumentGeneration',
      label: 'Collect billable',
      collect: collectSubmission(form, [target]),
    },
  );
  assert.deepEqual(fromDrafter, expected, 'the drafter drafts the same member');
  assert.equal(apply(fromDrafter as unknown as Json, types).status, 'applied');

  // Anything not listed is refused before apply.
  assert.throws(
    () =>
      draftCollect([target], 'x', {
        ...collectSubmission(form, [target]),
        sources: [
          {
            ...collectSubmission(form, [target]).sources[0]!,
            entity: r.client,
          },
        ],
      }),
    /Choose listed record types to collect onto Invoice/u,
  );
  assert.throws(
    () =>
      customization.draftDocumentGenerationFromInput(
        { collect: [target] },
        {
          kind: 'declareDocumentGeneration',
          label: 'x',
          collect: collectSubmission(form, [target]),
          billMapping: 'k',
        },
      ),
    /A collect button has only kind, label and collect/u,
  );
});

test('the drafter is told about collect and steers new rate billing from bindRatePlan to it; no new exception', () => {
  const generation = customization.DRAFTER_KINDS.declareDocumentGeneration;
  assert.match(generation.guidance, /set only label and collect/u);
  assert.match(generation.guidance, /lookups in a listed rate table/u);
  assert.match(
    generation.guidance,
    /A band, a zone, a weight break or a customer rate is a lookup, never a separate kind\./u,
  );
  assert.match(
    customization.DRAFTER_KINDS.bindRatePlan.guidance,
    /draft declareDocumentGeneration with collect instead/u,
  );
  assert.equal(
    (customization.DRAFTER_EXCEPTIONS as Json).declareDocumentGeneration,
    undefined,
  );
  assert.match(
    customization.describeDrafterKind('declareDocumentGeneration'),
    /collect\?: \{invoice: /u,
  );
});
