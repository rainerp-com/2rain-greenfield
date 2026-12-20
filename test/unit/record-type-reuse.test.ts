/**
 * SHARED-RECORD-TYPE-1: "use an existing record type". Two business setups
 * that each bring an Invoice share one: the owner's choice is resolved into
 * ordinary additive members before drafting; anything incompatible is named;
 * every incoming part is listed; references follow the mapping.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';

import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
  type DraftingModel,
  proposeRecordTypeReuse,
  resolveRecordTypeReuse,
  type CustomizationPatch,
  type RecordTypeReuse,
} from '../../packages/customization/src/index.js';
import { base } from '../helpers/rental-discovery-steps.js';

const NS = 'northstar.app';
const ent = (l: string) => `${NS}:entity.custom_${l}`;
const fld = (l: string) => `${NS}:field.custom_${l}`;
const rel = (l: string) => `${NS}:relation.custom_${l}`;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
} as const;
const invoiceFields = [
  { label: 'Name', type: 'text', required: true },
  { label: 'Currency', type: 'currency', required: true },
  { label: 'Total', ...money },
  { label: 'Weight', type: 'quantity', scale: 2, unit: 'kg' },
];
const invoice = (label = 'Invoice', fields: unknown[] = invoiceFields) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const lifecycle = (entity: string, states = ['Draft', 'Open']) => ({
  kind: 'declareLifecycle',
  entity,
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: [{ label: 'Issue', from: states[0], to: states[1] }],
});
const parse = (input: unknown): CustomizationPatch => {
  const parsed = parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: CustomizationPatch }).patch;
};
const job = (label = 'Job') => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});

/** Business A: an Invoice with a lifecycle and a Rental order linking to it. */
const chain: CustomizationPatch[] = [
  parse({
    kind: 'changeSet',
    patches: [
      invoice(),
      lifecycle(ent('invoice')),
      {
        kind: 'addLineTable',
        entity: ent('invoice'),
        label: 'Lines',
        fields: [{ label: 'Item', type: 'text' }],
      },
      {
        kind: 'addLink',
        entity: ent('invoice'),
        label: 'Customer',
        target: `${NS}:entity.party`,
        required: true,
      },
      job('Rental order'),
      {
        kind: 'addLink',
        entity: ent('rental_order'),
        label: 'Invoice',
        target: ent('invoice'),
      },
    ],
  }),
];
const resolveOf = (patches: unknown[], reuse?: RecordTypeReuse[]) =>
  resolveRecordTypeReuse({
    namespace: NS,
    chain,
    change: parse({ kind: 'changeSet', patches, ...(reuse && { reuse }) }),
  });
const useInvoice = (
  parts?: Extract<RecordTypeReuse['use'], { kind: 'existing' }>['parts'],
  incoming = 'Invoice',
): RecordTypeReuse => ({
  incoming,
  use: { kind: 'existing', entity: ent('invoice'), ...(parts && { parts }) },
});

/** Business B: its own Invoice (one more field, a Job link) and a Job. */
const businessB = (invoiceLabel = 'Invoice', extra: unknown[] = []) => {
  const local = invoiceLabel.toLowerCase().replaceAll(' ', '_');
  return [
    job(),
    invoice(invoiceLabel, [
      ...invoiceFields,
      { label: 'Notes', type: 'longText' },
    ]),
    lifecycle(ent(local)),
    {
      kind: 'addLineTable',
      entity: ent(local),
      label: 'Lines',
      fields: [{ label: 'Item', type: 'text' }],
    },
    {
      kind: 'addLink',
      entity: ent(local),
      label: 'Customer',
      target: `${NS}:entity.party`,
      required: true,
    },
    { kind: 'addLink', entity: ent(local), label: 'Job', target: ent('job') },
    {
      kind: 'addLink',
      entity: ent('job'),
      label: 'Invoice',
      target: ent(local),
    },
    ...extra,
  ];
};

test('without a choice the colliding Invoice is refused by name, and the proposal shows the mapping', () => {
  const refused = resolveOf(businessB(), [
    { incoming: 'Job', use: { kind: 'keepBoth', label: 'Service job' } },
  ]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { code: string }).code,
    'CUSTOMIZE_REUSE_CHOICE_NEEDED',
  );
  assert.deepEqual(
    (refused as unknown as { questions: { name: string }[] }).questions.map(
      (q) => q.name,
    ),
    ['Invoice'],
  );
  const [proposal, ...rest] = proposeRecordTypeReuse({
    namespace: NS,
    chain,
    change: parse({ kind: 'changeSet', patches: businessB() }),
  });
  assert.equal(rest.length, 0);
  assert.equal(proposal!.entity, ent('invoice'));
  assert.deepEqual(proposal!.reuse, useInvoice());
  assert.deepEqual(
    proposal!.parts.map(
      (p) => `${p.part}:${p.name}:${'outcome' in p ? p.outcome : '?'}`,
    ),
    [
      'field:Name:same',
      'field:Currency:same',
      'field:Total:same',
      'field:Weight:same',
      'field:Notes:added',
      'link:Customer:same',
      'link:Job:added',
      'lineTable:Lines:same',
      'rule:declareLifecycle:same',
    ],
  );
});

test('use existing: only the missing field and link are added, references follow, and the change applies', () => {
  const resolved = resolveOf(businessB(), [useInvoice()]);
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  const { change, report } = resolved as Extract<
    typeof resolved,
    { status: 'resolved' }
  >;
  assert.equal(change.kind, 'changeSet');
  assert.deepEqual(
    (
      change as {
        patches: { kind: string; label?: string; field?: { label: string } }[];
      }
    ).patches.map((m) => `${m.kind}:${m.label ?? m.field?.label ?? ''}`),
    ['addRecordType:Job', 'addField:Notes', 'addLink:Job', 'addLink:Invoice'],
  );
  assert.equal(report.length, 1);
  assert.equal(report[0]!.entity, ent('invoice'));
  // Nothing of the existing type is changed: no lifecycle, no field rewrite.
  // (The members, not the recorded report, which names every part.)
  const emitted = JSON.stringify((change as { patches: unknown[] }).patches);
  assert.ok(
    !emitted.includes('declareLifecycle') && !emitted.includes('addLineTable'),
  );
  const applied = applyCustomizationPatches(base, [...chain, change]);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 800),
  );
  // The unresolved choice itself is never applied.
  const raw = applyCustomizationPatches(base, [
    ...chain,
    parse({ kind: 'changeSet', patches: businessB(), reuse: [useInvoice()] }),
  ]);
  assert.equal(
    (raw as { code?: string }).code,
    'CUSTOMIZE_REUSE_CHOICE_NEEDED',
  );
});

test('a conflicting lifecycle is refused by name; leaving it out is listed', () => {
  const different = businessB().map((m) =>
    (m as { kind: string }).kind === 'declareLifecycle'
      ? lifecycle(ent('invoice'), ['Draft', 'Sent'])
      : m,
  );
  const refused = resolveOf(different, [useInvoice()]);
  assert.equal(refused.status, 'refused');
  assert.match(
    (refused as { message: string }).message,
    /rule declareLifecycle/u,
  );
  const left = resolveOf(different, [
    useInvoice([
      { part: 'rule', name: 'declareLifecycle', choice: { kind: 'leaveOut' } },
    ]),
  ]);
  assert.equal(left.status, 'resolved', JSON.stringify(left));
  assert.ok(
    (
      left as unknown as {
        report: { parts: { name: string; outcome: string }[] }[];
      }
    ).report[0]!.parts.some(
      (p) => p.name === 'declareLifecycle' && p.outcome === 'leftOut',
    ),
  );
});

test('a conflicting unit is refused by name; an incompatible field is never mapped silently', () => {
  const lb = businessB().map((m) =>
    (m as { kind: string }).kind === 'addRecordType' &&
    (m as { label: string }).label === 'Invoice'
      ? invoice('Invoice', [
          ...invoiceFields.slice(0, 3),
          { label: 'Weight', type: 'quantity', scale: 2, unit: 'lb' },
        ])
      : m,
  );
  const refused = resolveOf(lb, [useInvoice()]);
  assert.equal(refused.status, 'refused');
  assert.match(
    (refused as { message: string }).message,
    /field Weight \(unit differ/u,
  );
  // Mapping it onto an incompatible field is refused, naming the settings.
  const mapped = resolveOf(lb, [
    useInvoice([
      {
        part: 'field',
        name: 'Weight',
        choice: { kind: 'map', to: fld('invoice_weight') },
      },
    ]),
  ]);
  assert.equal(
    mapped.status,
    'refused',
    'an incompatible field was mapped silently',
  );
  assert.match(
    (mapped as { message: string }).message,
    /cannot map onto Weight: unit differ/u,
  );
  const total = resolveOf(lb, [
    useInvoice([
      {
        part: 'field',
        name: 'Weight',
        choice: { kind: 'map', to: fld('invoice_total') },
      },
    ]),
  ]);
  assert.match(
    (total as { message: string }).message,
    /kind, unit, currency, scale differ/u,
  );
  // Added as new under another label: listed, with its own identity.
  const added = resolveOf(lb, [
    useInvoice([
      {
        part: 'field',
        name: 'Weight',
        choice: { kind: 'add', label: 'Weight lb' },
      },
    ]),
  ]);
  assert.equal(added.status, 'resolved', JSON.stringify(added));
  assert.ok(JSON.stringify(added).includes(fld('invoice_weight_lb')));
});

test('every incoming part is listed, including the rules that are already there', () => {
  const resolved = resolveOf(businessB(), [useInvoice()]);
  assert.equal(resolved.status, 'resolved');
  const names = (
    resolved as unknown as {
      report: { parts: { part: string; name: string }[] }[];
    }
  ).report[0]!.parts.map((p) => `${p.part}:${p.name}`);
  assert.ok(
    names.includes('rule:declareLifecycle'),
    'an incoming rule was dropped without being listed',
  );
  assert.equal(names.length, 9);
});

test('a differently named type maps onto the existing one and every reference follows', () => {
  const resolved = resolveOf(
    businessB('Sales invoice', [
      {
        kind: 'addLink',
        entity: ent('job'),
        label: 'Billed on',
        target: ent('sales_invoice'),
      },
    ]),
    [useInvoice(undefined, 'Sales invoice')],
  );
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  const text = JSON.stringify((resolved as { change: unknown }).change);
  assert.ok(
    !text.includes('custom_sales_invoice'),
    'a reference was left pointing at the unmapped type',
  );
  assert.ok(text.includes(`"target":"${ent('invoice')}"`));
  assert.ok(text.includes(`"entity":"${ent('invoice')}"`));
});

test('a reference to a part the owner left out is refused, not pointed at the existing part', () => {
  const lb = [
    ...businessB().map((m) =>
      (m as { kind: string }).kind === 'addRecordType' &&
      (m as { label: string }).label === 'Invoice'
        ? invoice('Invoice', [
            ...invoiceFields.slice(0, 3),
            { label: 'Weight', type: 'quantity', scale: 2, unit: 'lb' },
          ])
        : m,
    ),
    {
      kind: 'saveListView',
      entity: ent('invoice'),
      label: 'Heavy',
      columns: [fld('invoice_weight')],
    },
  ];
  const refused = resolveRecordTypeReuse({
    namespace: NS,
    chain,
    change: {
      kind: 'changeSet',
      patches: lb,
      reuse: [
        useInvoice([
          { part: 'field', name: 'Weight', choice: { kind: 'leaveOut' } },
        ]),
      ],
    } as unknown as CustomizationPatch,
  });
  assert.equal(refused.status, 'refused');
  assert.match(
    (refused as { message: string }).message,
    /refers to .*custom_invoice_weight, which was left out/u,
  );
});

test('keep both renames the incoming type and every reference to it', () => {
  const resolved = resolveOf(businessB(), [
    { incoming: 'Invoice', use: { kind: 'keepBoth', label: 'Repair invoice' } },
  ]);
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  const change = (resolved as { change: CustomizationPatch }).change;
  const text = JSON.stringify(change);
  assert.ok(text.includes('"label":"Repair invoice"'));
  assert.ok(!text.includes(`${ent('invoice')}"`));
  assert.ok(
    text.includes(rel('repair_invoice_customer')) ||
      text.includes(ent('repair_invoice')),
  );
  const applied = applyCustomizationPatches(base, [...chain, change]);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 800),
  );
});

test('the AI drafter proposes the same reuse choice through the same change set, which resolves the same way', async () => {
  const application = normalizeApplicationPackage(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  );
  const targets = customizationTargets(
    application as unknown as Parameters<typeof customizationTargets>[0],
  );
  const seen: Parameters<DraftingModel['next']>[0][] = [];
  const answers = [
    {
      tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addRecordType', 'addLink', 'changeSet'] },
    },
    {
      tool: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'changeSet',
        patches: [
          job(),
          invoice('Invoice', [
            ...invoiceFields,
            { label: 'Notes', type: 'longText' },
          ]),
          {
            kind: 'addLink',
            entity: ent('invoice'),
            label: 'Job',
            target: ent('job'),
          },
        ],
        reuse: [useInvoice()],
      },
    },
  ];
  let index = 0;
  const model: DraftingModel = {
    modelId: 'scripted',
    next(request) {
      seen.push(request);
      const answer = answers[index++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: `c${String(index)}`,
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
  const drafted = await draftPatchFromRequest(
    model,
    'Add the repair business: a Job and its Invoice, using our Invoice',
    targets,
  );
  assert.equal(drafted.status, 'parsed', JSON.stringify(drafted));
  const patch = (drafted as { patch: CustomizationPatch }).patch;
  assert.deepEqual((patch as { reuse?: unknown }).reuse, [useInvoice()]);
  assert.ok(
    'reuse' in
      (seen[1]!.tools[0]!.inputSchema as { properties: object }).properties,
    'the drafting tool offers the reuse choice',
  );
  const resolved = resolveRecordTypeReuse({
    namespace: NS,
    chain,
    change: patch,
  });
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  assert.deepEqual(
    (
      resolved as { change: { patches: { kind: string }[] } }
    ).change.patches.map((m) => m.kind),
    ['addRecordType', 'addField', 'addLink'],
  );
});
