/**
 * BILLABLE-SOURCES-1 through Customize, without PostgreSQL: the `collect`
 * target of declareDocumentGeneration (a "Collect billable" button on a draft
 * invoice that gathers open billable records of several owner-built types).
 * What apply writes, that every accepted member compiles at the collect
 * reader rung, each refusal in its plain sentence, the preview, and the
 * half-even cent arithmetic. Time entries, part uses and deliveries are a
 * test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  billableCents,
  collectSupplyKey,
  collectSupplyKeyPrefix,
  DOCGEN_BUILT_IN_SURFACE_READER,
  DOCGEN_CAPABILITY,
  DOCGEN_COLLECT_SURFACE_READER,
  documentGenerationsOf,
} from '../../packages/canonical-model/src/document-generation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import {
  BILLABLE,
  billableTypes,
  collectBillable,
} from '../helpers/billable-fixture.js';

type Json = Record<string, unknown>;
const b = BILLABLE;
const f = b.field;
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
for (const member of billableTypes()) {
  const outcome = apply(member, types);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  types = outcome.authored as Json;
}
const refusal = (member: Json, on: Json = types) => {
  const outcome = apply(member, on);
  return outcome.status === 'refused'
    ? `${outcome.code}: ${outcome.message}`
    : outcome.status;
};
const rows = (authored: Json, key: string) => authored[key] as Json[];
const target = collectBillable().target as {
  period: Json;
  sources: Json[];
};
const withSource = (index: number, patch: Json, rest: Json = {}) =>
  collectBillable({
    target: {
      ...target,
      sources: target.sources.map((s, k) =>
        k === index ? { ...s, ...patch } : s,
      ),
    },
    ...rest,
  });

test('collect writes a person-confirmed button on the invoice with its own grant, and compiles at the collect reader rung', () => {
  const outcome = apply(collectBillable(), types);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const authored = outcome.authored as Json;
  const action = rows(authored, 'operations').find(
    (o) => o.operationId === b.operation,
  )!;
  assert.ok(action, 'the collect operation is written');
  assert.equal(action.confirmation, 'humanRequired');
  assert.equal(
    (action.readBack as Json).targetId,
    'northstar.app:query.custom_invoice_get',
    'the press reads back the invoice it fills',
  );
  assert.equal((action.permission as Json).targetId, b.permission);
  assert.equal(
    (action.effect as { capability: Json }).capability.targetId,
    DOCGEN_CAPABILITY,
  );
  const grant = rows(authored, 'permissions').find(
    (p) => p.permissionId === b.permission,
  );
  const create = rows(authored, 'permissions').find(
    (p) => p.permissionId === 'northstar.app:permission.custom_invoice_create',
  );
  assert.deepEqual(
    { ...grant, permissionId: create?.permissionId },
    create,
    "the collect grant is a copy of the invoice's create grant: no wider grant",
  );
  const [declared] = documentGenerationsOf(
    normalizeApplicationPackage(authored) as never,
  );
  assert.equal(declared?.target.kind, 'collect');
  assert.equal(
    declared?.target.kind === 'collect' && declared.target.sources.length,
    3,
  );
  const compiled = compileOpenItems(
    authored as never,
    outcome.permissionBindings,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
  assert.ok(DOCGEN_COLLECT_SURFACE_READER > DOCGEN_BUILT_IN_SURFACE_READER);
});

test('each refusal is a plain sentence from the shared binder', () => {
  const cases: [Json, RegExp][] = [
    [
      collectBillable({ source: b.time }),
      /Put the collect button on an invoice type: a receivable with lines\./u,
    ],
    [
      collectBillable({
        target: {
          ...target,
          period: { from: f('invoice_period_from'), to: f('invoice_name') },
        },
      }),
      /Choose two dates of Invoice for the period it collects\./u,
    ],
    [
      withSource(0, { counterparty: b.useClient }),
      /Choose a link of Time entry to the Invoice's customer\./u,
    ],
    [
      withSource(0, { states: [b.state('part_use_consumed')] }),
      /Choose states of Time entry that make it billable\./u,
    ],
    [
      withSource(0, { earned: f('time_entry_hours') }),
      /Choose a date of Time entry for the day it is earned\./u,
    ],
    [
      withSource(0, { quantity: { fieldId: f('time_entry_name') } }),
      /Choose a number of Time entry for the quantity billed\./u,
    ],
    [
      withSource(0, {
        quantity: {
          start: f('time_entry_worked_on'),
          end: f('time_entry_worked_on'),
        },
      }),
      /Choose a start and an end time of Time entry to measure the hours billed\./u,
    ],
    [
      withSource(1, { price: { via: b.useClient, fieldId: f('part_price') } }),
      /Choose a price of Part use: a number or an amount\./u,
    ],
    [
      withSource(0, { roleId: undefined }),
      /Invoice lines choose their account; choose a posting role for Time entry\./u,
    ],
    [
      withSource(0, { roleId: 'northstar.ledger:role.receivable' }),
      /Choose a posting role Invoice allows\./u,
    ],
    [
      withSource(0, { taxCode: { code: 'TEST-GST' } }),
      /Invoice is not taxed; leave the tax code out\./u,
    ],
    [
      withSource(1, { entity: b.time, counterparty: b.timeClient }),
      /Choose states of Time entry that make it billable\.|Time entry is collected twice; name it once\./u,
    ],
    [
      collectBillable({ gate: { states: [b.state('invoice_open')] } }),
      /Collect billable only fills a draft Invoice\./u,
    ],
  ];
  for (const [member, expected] of cases) {
    const said = refusal(member);
    assert.ok(said.startsWith(`${code}: `), said);
    assert.match(said, expected);
  }
  // One collect button per invoice type.
  const once = apply(collectBillable(), types);
  assert.ok(once.status === 'applied');
  assert.match(
    refusal(collectBillable({ label: 'Collect again' }), once.authored as Json),
    /^CUSTOMIZE_DUPLICATE_LABEL: /u,
  );
});

test('the preview names each record type, its billable state, quantity x price, half-even rounding, once-only billing and the void', () => {
  const outcome = apply(collectBillable(), types);
  assert.ok(outcome.status === 'applied');
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(types) as never,
    to: normalizeApplicationPackage(outcome.authored as Json) as never,
    storage: [],
  }).text;
  assert.match(text, /Collect billable/u);
  assert.match(text, /Approved/u);
  assert.match(text, /“Hours” × “Rate”/u);
  assert.match(text, /“Price” of its “Part”/u);
  assert.match(text, /rounded half to even to the cent/u);
  assert.match(text, /billed once across every invoice/u);
  assert.match(text, /voiding its invoice frees it/u);
});

test('quantity x price is rounded half-even to the cent, exactly', () => {
  assert.equal(billableCents('1.25', '10.10'), 1262n, '12.625 → 12.62');
  assert.equal(billableCents('1.35', '10.10'), 1364n, '13.635 → 13.64');
  assert.equal(billableCents('3', '0.005'), 2n, '0.015 → 0.02');
  assert.equal(billableCents('1', '0.005'), 0n, '0.005 → 0.00');
  assert.equal(billableCents('2', '12.50'), 2500n);
  assert.equal(billableCents('-1.25', '10.10'), -1262n);
  // 1 h 30 min measured in microseconds at 40.00 an hour.
  assert.equal(
    billableCents('5400000000', '40.00', 3_600_000_000n),
    6000n,
    'a measured hour and a half',
  );
  // 1 min at 10.10 an hour: 0.168333… → 0.17.
  assert.equal(billableCents('60000000', '10.10', 3_600_000_000n), 17n);
  assert.equal(billableCents('1e3', '1'), undefined);
  assert.equal(billableCents('1', ''), undefined);
});

test('a collected record is keyed by its type and ID only: billed once across invoice types', () => {
  const key = collectSupplyKey(b.time, '00000000-0000-4000-8000-000000000001');
  assert.ok(key.startsWith(collectSupplyKeyPrefix(b.time)));
  assert.ok(!key.includes(b.invoice));
  assert.ok(
    !collectSupplyKey(b.use, 'x').startsWith(collectSupplyKeyPrefix(b.time)),
  );
});

test('a compiled package cannot declare a collect button a person does not confirm', () => {
  const outcome = apply(collectBillable(), types);
  assert.ok(outcome.status === 'applied');
  const authored = structuredClone(outcome.authored as Json);
  const action = rows(authored, 'operations').find(
    (o) => o.operationId === b.operation,
  )!;
  action.confirmation = 'none';
  const compiled = compileOpenItems(
    authored as never,
    outcome.permissionBindings,
  );
  assert.notEqual(
    compiled.status,
    'compiled',
    'the shared binder refuses a collect press with confirmation none',
  );
  assert.match(
    JSON.stringify(compiled),
    /Collect billable bills money; a person must confirm each press\./u,
    'the shared binder refuses a collect press with confirmation none',
  );
});
