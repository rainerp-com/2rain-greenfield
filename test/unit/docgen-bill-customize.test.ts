/**
 * X5-DOCGEN slice 2 (Bill) through Customize, without PostgreSQL
 * (`docs/design-notes/X5-DOCGEN.md` §2.1, §2.3, §6, §7; acceptance D3, D7,
 * D11, D16 key and digest, N4): what the member writes (a dedicated grant
 * copied from the invoice's create grant, a person-confirmed action reading
 * back the source, the invoice's name and line number relaxed by the same
 * function Billing uses), each refusal in its plain sentence, the preview,
 * and apply-accepted implies compiled. Work orders and invoices are a test
 * case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  billDeclarationDigest,
  billFenceKeys,
  DOCGEN_BILL_SURFACE_READER,
  DOCGEN_CAPABILITY,
  type DocumentGenerationBillTarget,
} from '../../packages/canonical-model/src/document-generation.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { billKeyPrefix } from '../../packages/postgres-provider/src/docgen-bill.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillPosting,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';

type Json = Record<string, unknown>;
const b = DOCGEN_BILL;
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
for (const member of [
  {
    kind: 'changeSet',
    patches: [...docgenBillTypes().patches, ...docgenBillPosting()],
  },
]) {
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
const bill = (target: Json, rest: Json = {}) =>
  billWorkOrder({
    target: { ...(billWorkOrder().target as Json), ...target },
    ...rest,
  });
const lines = (patch: Json) =>
  bill({
    lines: {
      ...((billWorkOrder().target as Json).lines as Json),
      ...patch,
    },
  });

test('D3, D7: Bill writes a dedicated grant copied from the invoice create grant, and a person-confirmed action reading back the work order', () => {
  const outcome = apply(billWorkOrder(), types);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const authored = outcome.authored as Json;
  const grant = rows(authored, 'permissions').find(
    (p) => p.permissionId === b.permission,
  );
  const create = rows(authored, 'permissions').find(
    (p) => p.permissionId === 'northstar.app:permission.custom_invoice_create',
  );
  assert.ok(grant && create);
  assert.deepEqual(
    { ...grant, permissionId: create.permissionId },
    create,
    "the generation grant is a copy of the invoice's create grant (D3)",
  );
  const action = rows(authored, 'operations').find(
    (o) => o.operationId === b.operation,
  )!;
  assert.equal((action.permission as Json).targetId, b.permission);
  assert.equal(
    (action.readBack as Json).targetId,
    'northstar.app:query.custom_work_order_get',
    "the gateway checks the work order's read grant through the read-back (D3)",
  );
  assert.equal(
    (action.effect as { capability: Json }).capability.targetId,
    DOCGEN_CAPABILITY,
  );
  assert.equal(
    action.confirmation,
    'humanRequired',
    'bill is humanRequired: the assistant’s press waits for a person (D7)',
  );
  // W4, door D2: the invoice's name and line number, relaxed as Billing does.
  const presence = (fieldId: string) =>
    rows(authored, 'fields').find((x) => x.fieldId === fieldId)?.presence;
  assert.equal(presence(f('invoice_name')), 'optional');
  assert.equal(presence(f('invoice_lines_line_number')), 'optional');
  const compiled = compileOpenItems(
    authored as never,
    outcome.permissionBindings,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
});

test('D11: every accepted bill compiles, at the bill reader rung', () => {
  for (const member of [
    billWorkOrder(),
    bill({ earned: { kind: 'pressDay' }, fence: undefined }),
    bill({ holdStates: undefined }),
    bill({}, { gate: undefined }),
    lines({ copy: undefined }),
  ]) {
    const outcome = apply(member, types);
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const compiled = compileOpenItems(
      outcome.authored as never,
      outcome.permissionBindings,
    );
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(compiled.status === 'compiled' ? null : compiled),
    );
  }
  assert.ok(DOCGEN_BILL_SURFACE_READER > 101);
});

test('D11: each bill refusal in its plain sentence', () => {
  const cases: [string, Json, string][] = [
    [
      'a document that is not an invoice',
      bill({ document: b.client }),
      `${code}: Choose an invoice type: a receivable with lines.`,
    ],
    [
      'a customer link to another type',
      bill({ counterparty: b.orderLinesParent }),
      `${code}: Choose a link of Work order to the Invoice's customer.`,
    ],
    [
      'an amount that is not a stored amount',
      lines({ amount: f('work_order_lines_part') }),
      `${code}: Choose an amount of Lines to bill: a stored amount in a currency.`,
    ],
    [
      'a role field that is not a choice',
      lines({
        role: {
          fieldId: f('work_order_lines_part'),
          map: [{ value: 'Parts', roleId: 'northstar.ledger:role.revenue' }],
        },
      }),
      `${code}: Choose a choice field of Lines for the posting role.`,
    ],
    [
      'a choice left unmapped',
      lines({
        role: {
          fieldId: f('work_order_lines_kind'),
          map: [{ value: 'Parts', roleId: 'northstar.ledger:role.revenue' }],
        },
      }),
      `${code}: Map Labour of Kind to a posting role.`,
    ],
    [
      'a role the invoice does not allow',
      lines({ role: { roleId: 'northstar.ledger:role.discounts_given' } }),
      `${code}: Choose a posting role Invoice allows.`,
    ],
    [
      'no role on an invoice whose lines choose their account',
      lines({ role: undefined }),
      `${code}: Invoice lines choose their account; choose a posting role for each billed line.`,
    ],
    [
      'an earned day that is not a date',
      bill({ earned: { kind: 'field', fieldId: f('work_order_po_number') } }),
      `${code}: Choose a date of Work order or its lines for the day a line is earned.`,
    ],
    [
      'a fenced field of the line',
      bill({ fence: [f('work_order_lines_part')] }),
      `${code}: Choose fields of Work order itself to hold a billed line.`,
    ],
    [
      'a hold state the work order does not have',
      bill({ holdStates: [b.state('invoice_open')] }),
      `${code}: Choose states of Work order a billed line stays on its invoice in.`,
    ],
    [
      'a copied cell that is the invoice line amount',
      lines({
        copy: [
          {
            from: f('work_order_lines_part'),
            to: f('invoice_lines_amount'),
          },
        ],
      }),
      `${code}: Amount is calculated on the invoice; it cannot be copied.`,
    ],
    [
      'a fixed currency other than the amount’s',
      bill({ currency: { code: 'USD' } }),
      `${code}: Amount keeps its currency in another field; bill it in that currency.`,
    ],
    [
      'gathering (slice 3)',
      bill({ gatherFrom: 'self' }),
      `${code}: Gathering onto one invoice is not available yet; a later version adds it.`,
    ],
  ];
  for (const [name, member, expected] of cases)
    assert.equal(refusal(member), expected, name);
  // SALES-TAX-T3A: no tax code is no refusal; Issue asks for it, by the line.
  assert.equal(apply(lines({ taxCode: undefined }), types).status, 'applied');
  // A2: one bill generation per (line table, invoice type).
  const once = apply(billWorkOrder(), types);
  assert.ok(once.status === 'applied');
  assert.match(
    refusal(billWorkOrder({ label: 'Bill again' }), once.authored as Json),
    /^CUSTOMIZE_DUPLICATE_LABEL: /u,
  );
});

test('§7: the preview names the roles, the tax, the earned day, the fence and the hold states', () => {
  const outcome = apply(billWorkOrder(), types);
  assert.ok(outcome.status === 'applied');
  const preview = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(types) as never,
    to: normalizeApplicationPackage(outcome.authored as Json) as never,
    storage: [],
  }).text;
  for (const words of [
    '“Bill work order” on “Work order” (when it is “Open” and “Done”)',
    'Parts → Revenue, Labour → Other income',
    'tax TEST-GST',
    'earned on its “Done on” date',
    '“PO number”',
    'or it leaves “Open”, “Done” and “Closed”',
    'A person confirms each press',
    'A “Lines” line on an issued invoice cannot be changed or archived.',
    'becomes a line on an “Invoice”',
    '“Client”, “Currency”, company and “PO number”',
  ])
    assert.ok(preview.includes(words), `${words} in: ${preview}`);
  // A header earned day and a header tax code are named among the fence.
  const dated = apply(
    {
      kind: 'addField',
      entity: b.order,
      field: { label: 'Finished on', type: 'date' },
    },
    types,
  );
  assert.ok(dated.status === 'applied', JSON.stringify(dated));
  const taxed = apply(
    bill({
      earned: { kind: 'field', fieldId: f('work_order_finished_on') },
      lines: {
        ...((billWorkOrder().target as Json).lines as Json),
        taxCode: { fieldId: f('work_order_tax_code') },
      },
    }),
    dated.authored as Json,
  );
  assert.ok(taxed.status === 'applied', JSON.stringify(taxed));
  const taxedPreview = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(dated.authored as Json) as never,
    to: normalizeApplicationPackage(taxed.authored as Json) as never,
    storage: [],
  }).text;
  assert.ok(
    taxedPreview.includes('company, “Finished on”, “Tax code” and “PO number”'),
    taxedPreview,
  );
});

test('A13, N3, N4: the key names no button; the digest moves with tax or roles; a header earned day is fenced', () => {
  const declared = apply(billWorkOrder(), types);
  assert.ok(declared.status === 'applied');
  const generation = (
    (declared.authored as Json).documentGenerations as Json[]
  ).at(-1) as never as {
    operationId: string;
    sourceEntityId: string;
    target: DocumentGenerationBillTarget;
  };
  const prefix = billKeyPrefix(
    generation as never,
    generation.target,
    '00000000-0000-4000-8000-000000000001',
  );
  assert.ok(
    !prefix.includes(generation.operationId) && !prefix.includes('generate'),
    'a re-declared button keeps the key of every billed line (A13, door D1)',
  );
  const taxed = billDeclarationDigest(generation.target);
  assert.notEqual(
    billDeclarationDigest({
      ...generation.target,
      lines: { ...generation.target.lines, taxCode: { code: 'TEST-HST' } },
    }),
    taxed,
    'another tax code is another declaration (N3)',
  );
  assert.equal(billDeclarationDigest(generation.target), taxed);
  const headerDay = {
    ...generation.target,
    earned: { kind: 'field' as const, fieldId: f('work_order_done_on') },
  };
  assert.ok(
    billFenceKeys(headerDay, true, false).includes(f('work_order_done_on')),
    'a header earned day is always fenced (N4)',
  );
  assert.ok(
    !billFenceKeys(generation.target, false, false).includes(
      f('work_order_lines_done_on'),
    ),
  );
  assert.ok(billFenceKeys(generation.target, false, false).length <= 12);
  // Fix round 1 (MONEY tax): a header tax code is fenced; a line one is not
  // (the line revision holds it).
  const headerTax = {
    ...generation.target,
    lines: {
      ...generation.target.lines,
      taxCode: { fieldId: f('work_order_tax_code') },
    },
  };
  assert.ok(
    billFenceKeys(headerTax, false, true).includes(f('work_order_tax_code')),
    'a header tax code is fenced',
  );
  assert.ok(
    !billFenceKeys(headerTax, false, false).includes(f('work_order_tax_code')),
  );
  assert.ok(billFenceKeys(headerTax, true, true).length <= 12);
});

test('fix round 1 (MONEY currency): a fixed-currency amount bills only in its own code', () => {
  const withFee = apply(
    {
      kind: 'addField',
      entity: b.orderLines,
      field: {
        label: 'Fee',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    },
    types,
  );
  assert.ok(withFee.status === 'applied', JSON.stringify(withFee));
  const on = withFee.authored as Json;
  const fee = (currency: Json) =>
    bill({
      currency,
      lines: {
        ...((billWorkOrder().target as Json).lines as Json),
        amount: f('work_order_lines_fee'),
      },
    });
  assert.equal(
    refusal(fee({ fieldId: f('work_order_currency') }), on),
    `${code}: Fee is in CAD; bill it in CAD.`,
    'a stored currency field cannot relabel a fixed CAD amount',
  );
  assert.equal(
    refusal(fee({ code: 'USD' }), on),
    `${code}: Fee is in CAD; bill it in CAD.`,
  );
  assert.equal(refusal(fee({ code: 'CAD' }), on), 'applied');
});

test('fix round 1 (D7): a compiled package cannot declare a bill a person does not confirm', () => {
  const outcome = apply(billWorkOrder(), types);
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
    'the shared binder refuses a bill with confirmation none (D7)',
  );
  assert.match(
    JSON.stringify(compiled),
    /Bill work order bills money; a person must confirm each press\./u,
    'the shared binder refuses a bill with confirmation none (D7)',
  );
});

test('a new document and its posting in one change record the compiled target for replay', () => {
  const source = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const [posting] = docgenBillPosting();
  const input = customization.CustomizationPatchSchema.parse({
    kind: 'changeSet',
    patches: [...docgenBillTypes().patches, posting],
  });
  const provisional = customization.preparePatchForRecording(
    input,
    normalizeApplicationPackage(source as never),
  );
  const applied = customization.applyCustomizationPatches(source, [
    provisional,
  ]);
  assert.equal(applied.status, 'applied');
  const normalized = normalizeApplicationPackage(applied.authored as never);
  assert.doesNotThrow(
    () => canonicalize(provisional),
    'A provisional posting contains a non-JSON value',
  );
  const pinned = customization.pinCompiledPostings(provisional, normalized);
  assert.ok(pinned);
  const recorded = customization.CustomizationPatchSchema.parse(
    JSON.parse(canonicalize(pinned)),
  );
  assert.equal(recorded.kind, 'changeSet');
  const rule = recorded.patches.find(
    (m) => m.kind === 'declareOpenItemPosting',
  );
  assert.ok(rule?.shape, 'The stored posting lost its target');
  assert.equal(rule.shape.lineEntityId, b.invoiceLines);
  assert.equal(rule.shape.direction, 'receivable');
  assert.equal(rule.shape.side, 'debit');
  assert.ok(rule.shape.lineRoleFieldId);
  assert.equal(
    customization.pinCompiledPostings(provisional, {}),
    null,
    'Recording accepted a missing target',
  );
  const changed = {
    ...normalized,
    openItems: (normalized.openItems ?? []).map((item) =>
      item.entityId === b.invoice ? { ...item, side: 'credit' } : item,
    ),
  };
  assert.equal(
    customization.pinCompiledPostings(recorded, changed),
    null,
    'Recording silently rebound an existing posting',
  );
  const replay = customization.applyCustomizationPatches(source, [recorded]);
  assert.equal(replay.status, 'applied');
  assert.deepEqual(replay.authored, applied.authored);
});
