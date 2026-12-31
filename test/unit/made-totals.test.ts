/**
 * MADE-PLAN-1, part 3: a total over what a record's own button made: what is
 * offered, how it binds, what refuses it and what the approver reads.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { displayFieldValue } from '../../apps/web/src/field-value-format.js';
import { readListTotals } from '../../apps/web/src/surface-runtime.js';
import {
  bindLineTotals,
  parseCompiledRollups,
} from '../../packages/canonical-model/src/line-totals.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftMadeTotal,
} from '../../packages/customization/src/index.js';
import { compactRecord } from '../../packages/operations-agent/src/session.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import { designed, REQUEST } from '../helpers/many-makers-fixture.js';
import {
  beforeMadeTotals,
  BILLED,
  billedChange,
  LEFT,
  madeTotalsDesign,
  offersOn,
  RAISED,
} from '../helpers/made-totals-fixture.js';

type Json = Record<string, unknown>;
const { order, invoice, field } = DOCGEN_BILL;
const before = designed(beforeMadeTotals()) as Json;
const after = designed(madeTotalsDesign()) as Json;
const bound = (authored: Json) =>
  bindLineTotals(normalizeApplicationPackage(authored as never));

test('what a record’s buttons make is offered, with what is left of its amounts', () => {
  const offer = offersOn().find((o) => o.entityId === order)!;
  assert.deepEqual(
    offer.makes.map(({ label, billed }) => [label, billed]),
    [
      ['Invoice', true],
      ['Supply request', false],
    ],
  );
  assert.ok(offer.makes[0]!.leftOf.some((l) => l.label === 'Whole amount'));
  // Nothing is offered on a record type without a button.
  assert.ok(!offersOn().some((o) => o.entityId === invoice));
});

test('it binds in the currency the button bills in, and a formula reads it', () => {
  const binding = bound(after);
  assert.equal(binding.status, 'bound', JSON.stringify(binding).slice(0, 400));
  assert.ok(binding.status === 'bound');
  const totals = binding.binding.rollups.get(order)!;
  const billed = totals.find((t) => t.fieldId === BILLED)!;
  assert.equal(billed.source, 'made');
  assert.ok(billed.made?.kind === 'billed');
  // Neither a draft nor a voided invoice is on the list of stages.
  assert.equal(billed.made.states.length, 3);
  assert.ok(!billed.made.states.some((s) => /_(?:draft|void)$/u.test(s)));
  assert.deepEqual(billed.made.currency, {
    fieldId: field('work_order_currency'),
  });
  assert.equal(
    binding.binding.totalTypes.get(LEFT)?.currency,
    `stored:${field('work_order_currency')}`,
  );
  assert.equal(totals.find((t) => t.fieldId === RAISED)?.made?.kind, 'raised');
  assert.equal(binding.binding.madeAggregates, true);
  const plain = bound(before);
  assert.ok(plain.status === 'bound' && !plain.binding.madeAggregates);
  // What was compiled is read back exactly, and nothing beside it.
  const compiled = JSON.parse(JSON.stringify([billed])) as Json[];
  assert.deepEqual(parseCompiledRollups(compiled), [billed]);
  for (const broken of [
    { ...compiled[0], made: undefined },
    { ...compiled[0], made: { ...billed.made, states: [] } },
    { ...compiled[0], maximumLines: 5 },
    { ...compiled[0], source: 'link' },
  ])
    assert.equal(
      parseCompiledRollups([JSON.parse(JSON.stringify(broken))]),
      null,
    );
});

test('what it refuses, each in words', () => {
  const refused = (value: Json, on = before) => {
    const applied = applyCustomizationPatches(
      on,
      [
        CustomizationPatchSchema.parse({
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: order,
          value: { kind: 'total', label: 'Wrong', ...value },
        }),
      ],
      undefined,
      true,
    ) as unknown as { status: string; message: string; authored: Json };
    if (applied.status === 'refused') return applied.message;
    const binding = bound(applied.authored);
    assert.equal(binding.status, 'refused');
    return JSON.stringify(binding);
  };
  const made = (entityId: string) => ({ source: { kind: 'made', entityId } });
  assert.match(refused(made(DOCGEN_BILL.client)), /No button of Work order/u);
  assert.match(
    refused({ ...made(invoice), aggregandFieldId: field('invoice_name') }),
    /it names no field/u,
  );
  assert.match(refused(made(REQUEST.entity)), /Choose a number/u);
  assert.match(
    refused({ ...made(invoice), operator: 'max', aggregandFieldId: BILLED }),
    /adds up or counts/u,
  );
  assert.match(
    refused({ ...made(invoice), stages: ['Draft'] }),
    /names no relation, condition, stage/u,
  );
  // The form does not draft what it does not offer.
  const offers = offersOn();
  const choice = { entityId: order, madeEntityId: invoice, label: 'X' };
  assert.equal(draftMadeTotal(offers, { ...choice, measure: 'max' }), null);
  assert.equal(
    draftMadeTotal(offers, { ...choice, measure: 'amount', leftOf: 'Nothing' }),
    null,
  );
});

test('the approver reads what counts, in words', () => {
  const said = renderReleaseDiff({
    diff: { changes: [], canonicalDiffDigest: '' } as never,
    from: normalizeApplicationPackage(before as never),
    to: normalizeApplicationPackage(
      designed([...beforeMadeTotals(), billedChange()]) as never,
    ),
    storage: [],
  } as never).text;
  assert.match(
    said,
    /“Billed so far”.*the “Invoice” records its own buttons drafted, once they are issued: a draft counts nothing, a voided one no longer counts, and an issued credit note takes off what it gives back/u,
  );
});

test('a total without a value says why, on the page and in the list', async () => {
  const record = {
    entityId: DOCGEN_BILL.order,
    recordId: 'r',
    revision: 1,
    archived: false,
    values: { [BILLED]: null, [LEFT]: null },
    unreadTotals: { [BILLED]: 'tooMany', [LEFT]: 'otherCurrency' },
  } as never;
  assert.equal(
    displayFieldValue({} as never, record, BILLED, null),
    'Not worked out: more than 50,000 lines',
  );
  const { rows } = (await readListTotals({
    fields: [BILLED, LEFT],
    records: [record],
    byRecord: true,
    read: () => Promise.resolve(record),
    text: () => 'a figure',
  })) as unknown as { rows: Map<string, Record<string, unknown>> };
  assert.deepEqual(rows.get('r'), {
    [BILLED]: { missing: 'Not worked out: more than 50,000 lines' },
    [LEFT]: { missing: 'Not one amount: an invoice is in another currency' },
  });
});

test('TOTALS-ROOM-1: the assistant reads why a figure is not there, never that there is none', () => {
  const record = {
    recordId: 'r',
    values: { [BILLED]: null, [LEFT]: '3.50' },
    unreadTotals: { [BILLED]: 'tooLarge' },
  } as never;
  assert.deepEqual(compactRecord(record), {
    recordId: 'r',
    values: { [LEFT]: '3.5' },
    noFigureBecause: { [BILLED]: 'Too large to show here' },
  });
  assert.deepEqual(compactRecord(record, [LEFT]), {
    recordId: 'r',
    values: { [LEFT]: '3.5' },
  });
});
