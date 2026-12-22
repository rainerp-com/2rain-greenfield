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
  describeReuseReport,
  preparePatchForRecording,
  type ReuseReport,
} from '../../packages/customization/src/index.js';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import { base } from '../helpers/rental-discovery-steps.js';
import {
  renderCustomizeScreen,
  reuseFromForm,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';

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
  // The recorded bytes: the resolved change (with its report) encodes.
  assert.doesNotThrow(() => canonicalize(preparePatchForRecording(change)));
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

// ---------------------------------------------------------------------------
// Review fixes (VERDICT REVISE bf645ee5f): H1-H4, M1-M6.
// ---------------------------------------------------------------------------

const chainOf = (...patches: unknown[]): CustomizationPatch[] => [
  parse(patches.length === 1 ? patches[0] : { kind: 'changeSet', patches }),
];
const listView = (label: string, columns: string[]) => ({
  kind: 'saveListView',
  surface: `${NS}:surface.custom_invoice_list`,
  label,
  columns,
  sort: [],
  filters: [],
});
const resolveOn = (
  on: CustomizationPatch[],
  patches: unknown[],
  reuse?: RecordTypeReuse[],
) =>
  resolveRecordTypeReuse({
    namespace: NS,
    chain: on,
    change: parse({ kind: 'changeSet', patches, ...(reuse && { reuse }) }),
  });
const lines = (label: string) => ({
  kind: 'addLineTable',
  entity: ent('invoice'),
  label,
  fields: [
    { label: 'Item', type: 'text' },
    { label: 'Quantity', type: 'decimal', scale: 2 },
  ],
});
const reportOf = (r: unknown) =>
  (
    r as {
      report: {
        parts: {
          part: string;
          name: string;
          outcome: string;
          to?: string;
          reasons?: string[];
        }[];
      }[];
    }
  ).report[0]!.parts;
const membersOf = (r: unknown) =>
  (r as { change: { patches: Record<string, unknown>[] } }).change.patches;
const messageOf = (r: unknown) => (r as { message?: string }).message ?? '';
const plainInvoice = () => invoice('Invoice', invoiceFields.slice(0, 2));
/** A new incoming type whose link points at a line table by its identity. */
const pointAt = (lineEntity: string) => [
  job('Work card'),
  {
    kind: 'addLink',
    entity: ent('work_card'),
    label: 'Invoice line',
    target: lineEntity,
  },
];

test('H1: a first line table is <type>_lines whatever its label; an added table and every reference land on the right lines', () => {
  // A's Invoice: first table "Charges" (custom_invoice_lines).
  const on = chainOf(plainInvoice(), lines('Charges'));
  // B's Invoice: first table "Items" (its own custom_invoice_lines).
  const resolved = resolveOn(
    on,
    [plainInvoice(), lines('Items'), ...pointAt(ent('invoice_lines'))],
    [useInvoice()],
  );
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  assert.deepEqual(
    reportOf(resolved).find((p) => p.part === 'lineTable'),
    {
      part: 'lineTable',
      name: 'Items',
      outcome: 'added',
      to: ent('invoice_items'),
      toLabel: 'Items',
    },
  );
  const link = membersOf(resolved).find((m) => m.label === 'Invoice line')!;
  assert.equal(
    link.target,
    ent('invoice_items'),
    "a reference landed on the existing first table's lines",
  );
  const applied = applyCustomizationPatches(base, [
    ...on,
    (resolved as { change: CustomizationPatch }).change,
  ]);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 600),
  );
});

test('H1: leaving out a first line table refuses a reference to it by name', () => {
  const on = chainOf(plainInvoice(), lines('Charges'));
  const refused = resolveOn(
    on,
    [plainInvoice(), lines('Items'), ...pointAt(ent('invoice_lines'))],
    [
      useInvoice([
        { part: 'lineTable', name: 'Items', choice: { kind: 'leaveOut' } },
      ]),
    ],
  );
  assert.equal(
    refused.status,
    'refused',
    'a reference to left-out lines was bound to the existing lines',
  );
  assert.match(
    messageOf(refused),
    /refers to .*entity\.custom_invoice_lines, which was left out/u,
  );
});

test('H1: the same lines at another position map to the existing table, not to the existing first one', () => {
  // A's Invoice: "Charges" first, "Items" second (custom_invoice_items).
  const on = chainOf(plainInvoice(), lines('Charges'), lines('Items'));
  const resolved = resolveOn(
    on,
    [plainInvoice(), lines('Items'), ...pointAt(ent('invoice_lines'))],
    [useInvoice()],
  );
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  assert.equal(
    reportOf(resolved).find((p) => p.part === 'lineTable')?.to,
    ent('invoice_items'),
  );
  assert.equal(
    membersOf(resolved).find((m) => m.label === 'Invoice line')!.target,
    ent('invoice_items'),
  );
});

/** A: Job and Invoice, the Invoice links to A's Job. */
const jobAndInvoice = () =>
  chainOf(job(), plainInvoice(), {
    kind: 'addLink',
    entity: ent('invoice'),
    label: 'Job',
    target: ent('job'),
  });

test('H2: share the Invoice and keep both Jobs: the link to Job is compared with the Job it will really point at', () => {
  const incoming = [
    job(),
    plainInvoice(),
    {
      kind: 'addLink',
      entity: ent('invoice'),
      label: 'Job',
      target: ent('job'),
    },
  ];
  const choice = (parts?: Parameters<typeof useInvoice>[0]) => [
    {
      incoming: 'Job',
      use: { kind: 'keepBoth' as const, label: 'Service job' },
    },
    useInvoice(parts),
  ];
  const refused = resolveOn(jobAndInvoice(), incoming, choice());
  assert.equal(
    refused.status,
    'refused',
    "a link to the kept Job was judged the same as the existing link to A's Job",
  );
  assert.match(messageOf(refused), /link Job \(target differs/u);
  const added = resolveOn(
    jobAndInvoice(),
    incoming,
    choice([
      {
        part: 'link',
        name: 'Job',
        choice: { kind: 'add', label: 'Service job' },
      },
    ]),
  );
  assert.equal(added.status, 'resolved', JSON.stringify(added));
  const link = membersOf(added).find((m) => m.kind === 'addLink')!;
  assert.equal(link.target, ent('service_job'));
  assert.equal(link.entity, ent('invoice'));
});

test('H2: two types both shared: a link renamed through the other choice is the same link', () => {
  const resolved = resolveOn(
    jobAndInvoice(),
    [
      job('Work order'),
      invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Notes', type: 'longText' },
      ]),
      {
        kind: 'addLink',
        entity: ent('invoice'),
        label: 'Job',
        target: ent('work_order'),
      },
    ],
    [
      { incoming: 'Work order', use: { kind: 'existing', entity: ent('job') } },
      useInvoice(),
    ],
  );
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  const invoiceReport = (
    resolved as unknown as {
      report: {
        incoming: string;
        parts: { part: string; outcome: string }[];
      }[];
    }
  ).report.find((r) => r.incoming === 'Invoice')!;
  assert.equal(
    invoiceReport.parts.find((p) => p.part === 'link')?.outcome,
    'same',
  );
});

const approvalLifecycle = () => ({
  kind: 'declareLifecycle',
  entity: ent('invoice'),
  initial: 'Draft',
  states: [{ label: 'Draft' }, { label: 'Open' }, { label: 'Void' }],
  transitions: [
    { label: 'Issue', from: 'Draft', to: 'Open' },
    { label: 'Cancel', from: 'Open', to: 'Void' },
  ],
});
const approval = (action: string, extra: object = {}) => ({
  kind: 'requireApproval',
  entity: ent('invoice'),
  action,
  ...extra,
});

test('H3: two approvals on one type are two rules; one that takes an approval off is never applied unlisted', () => {
  const on = chainOf(
    plainInvoice(),
    approvalLifecycle(),
    approval('Issue'),
    approval('Cancel'),
  );
  const refused = resolveOn(
    on,
    [
      plainInvoice(),
      approvalLifecycle(),
      approval('Issue', { required: false }),
      approval('Cancel'),
    ],
    [useInvoice()],
  );
  assert.equal(
    refused.status,
    'refused',
    'the approval on Issue was taken off unlisted',
  );
  assert.match(
    messageOf(refused),
    /rule requireApproval "Issue" \(differs from Invoice's requireApproval "Issue"/u,
  );
  // Leaving it out: both are listed, the same one as already there.
  const left = resolveOn(
    on,
    [
      plainInvoice(),
      approvalLifecycle(),
      approval('Issue', { required: false }),
      approval('Cancel'),
    ],
    [
      useInvoice([
        {
          part: 'rule',
          name: 'requireApproval "Issue"',
          choice: { kind: 'leaveOut' },
        },
      ]),
    ],
  );
  assert.equal(left.status, 'refused'); // nothing left to add
  assert.match(messageOf(left), /nothing to add/u);
});

test('H3: a rule the existing type lacks is an explicit question naming the change; taking an approval off is never defaulted', () => {
  const on = chainOf(plainInvoice(), approvalLifecycle(), approval('Cancel'));
  const incoming = [
    invoice('Invoice', [
      ...invoiceFields.slice(0, 2),
      { label: 'Notes', type: 'longText' },
    ]),
    approvalLifecycle(),
    approval('Issue', { required: false }),
  ];
  const asked = resolveOn(on, incoming, [useInvoice()]);
  assert.equal(
    asked.status,
    'refused',
    'a rule changing the existing Invoice was applied by default',
  );
  assert.match(
    messageOf(asked),
    /takes the approval on "Issue" off on the existing Invoice, for everyone using it/u,
  );
  const applied = resolveOn(on, incoming, [
    useInvoice([
      {
        part: 'rule',
        name: 'requireApproval "Issue"',
        choice: { kind: 'add' },
      },
    ]),
  ]);
  assert.equal(applied.status, 'resolved', JSON.stringify(applied));
  assert.deepEqual(
    reportOf(applied).find((p) => p.name === 'requireApproval "Issue"'),
    {
      part: 'rule',
      name: 'requireApproval "Issue"',
      outcome: 'added',
      reasons: [
        // BATCH-247A (review F2): the report says who chose; with no
        // chooser given, only that it was chosen in this draft.
        'takes the approval on "Issue" off on the existing Invoice (chosen in this draft)',
      ],
    },
  );
});

test('F2 (BATCH-247A): the report says who chose a rule it applies', () => {
  const on = chainOf(plainInvoice(), approvalLifecycle(), approval('Cancel'));
  const reasonFor = (chosenBy: 'person' | 'assistant') => {
    const applied = resolveRecordTypeReuse({
      namespace: NS,
      chain: on,
      chosenBy,
      change: parse({
        kind: 'changeSet',
        patches: [
          plainInvoice(),
          approvalLifecycle(),
          approval('Issue', { required: false }),
        ],
        reuse: [
          useInvoice([
            {
              part: 'rule',
              name: 'requireApproval "Issue"',
              choice: { kind: 'add' },
            },
          ]),
        ],
      }),
    });
    assert.equal(applied.status, 'resolved', JSON.stringify(applied));
    return reportOf(applied).find((p) => p.name === 'requireApproval "Issue"')
      ?.reasons;
  };
  assert.deepEqual(reasonFor('assistant'), [
    'takes the approval on "Issue" off on the existing Invoice (chosen in this draft by the AI assistant)',
  ]);
  assert.deepEqual(reasonFor('person'), [
    'takes the approval on "Issue" off on the existing Invoice (chosen in this draft by the person who drafted it)',
  ]);
});

test('F1 (BATCH-247A): a rule later taken off the existing type is not reported as already there', () => {
  // Business A put an approval on Issue and later took it off: two
  // requireApproval "Issue" members, the last one in force.
  const reversed = chainOf(
    plainInvoice(),
    approvalLifecycle(),
    approval('Issue'),
    approval('Issue', { required: false }),
  );
  // One more field, so without the check the resolution goes through with
  // the approval reported "same" (nothing else stops it).
  const withNotes = () =>
    invoice('Invoice', [
      ...invoiceFields.slice(0, 2),
      { label: 'Notes', type: 'longText' },
    ]);
  const asked = resolveOn(
    reversed,
    [withNotes(), approvalLifecycle(), approval('Issue')],
    [useInvoice()],
  );
  assert.equal(
    asked.status,
    'refused',
    'an approval that was taken off was reported as already there and dropped',
  );
  assert.match(
    messageOf(asked),
    /rule requireApproval "Issue" \(matches an earlier Invoice rule requireApproval "Issue", but a later change to it is in force/u,
  );
  // Still in force (the last of its name): already there, as before.
  const kept = resolveOn(
    chainOf(plainInvoice(), approvalLifecycle(), approval('Issue')),
    [withNotes(), approvalLifecycle(), approval('Issue')],
    [useInvoice()],
  );
  assert.equal(
    kept.status === 'resolved' &&
      reportOf(kept).find((p) => p.name === 'requireApproval "Issue"')?.outcome,
    'same',
    'a rule still in force on the existing type is not reported as already there',
  );
});

test('H4: the report names what each part became, is recorded with the change, and is shown with targets', async () => {
  const on = chainOf(
    invoice('Invoice', [
      ...invoiceFields.slice(0, 2),
      { label: 'Gross weight', type: 'quantity', scale: 2, unit: 'kg' },
    ]),
  );
  const resolved = resolveOn(
    on,
    [
      invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Net weight', type: 'quantity', scale: 2, unit: 'kg' },
        { label: 'Notes', type: 'longText' },
      ]),
      job(),
    ],
    [
      useInvoice([
        {
          part: 'field',
          name: 'Net weight',
          choice: { kind: 'map', to: fld('invoice_gross_weight') },
        },
      ]),
    ],
  );
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  const change = (resolved as { change: CustomizationPatch }).change;
  // Recorded with the change: it parses, and apply ignores it.
  const again = parse(change);
  assert.deepEqual(
    (again as { reuseReport?: unknown }).reuseReport,
    (resolved as { report: unknown }).report,
  );
  // A sent-in report alongside a choice is refused by the parser.
  assert.equal(
    parseCustomizationPatch({
      ...(change as object),
      reuse: [useInvoice()],
    }).status,
    'invalid',
  );
  const lines = describeReuseReport(
    (resolved as unknown as { report: ReuseReport[] }).report,
  );
  assert.equal(
    lines[0]!.heading,
    `Incoming Invoice uses the existing record type Invoice (${ent('invoice')})`,
  );
  assert.ok(
    lines[0]!.lines.includes(
      `field Net weight: mapped onto Gross weight (${fld('invoice_gross_weight')})`,
    ),
    `the report does not say what Net weight became: ${lines[0]!.lines.join(' | ')}`,
  );
  // The review page reached from the status list shows the stored report.
  const service = {
    reviewChange: () =>
      Promise.resolve({
        status: 'drafted',
        patchId: 'p1',
        renderedDiff: 'diff',
        reuse: (resolved as unknown as { report: ReuseReport[] }).report,
      }),
    targets: () => Promise.resolve({}),
  } as unknown as CustomizeScreenService;
  const page = await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'reviewChange',
    patchId: 'p1',
  });
  assert.match(page.html, /mapped onto Gross weight/u);
  assert.match(page.html, /uses the existing record type Invoice/u);
});

test('H4/ruling 1: the owner makes the choice by hand: the sharing form offers per type and per part, and its answers are the reuse choice', async () => {
  const proposals = proposeRecordTypeReuse({
    namespace: NS,
    chain,
    change: parse({ kind: 'changeSet', patches: businessB() }),
  });
  let drafted: unknown;
  const service = {
    proposeRecordTypeReuse: () => Promise.resolve(proposals),
    draft: (input: unknown) => {
      drafted = input;
      return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
    },
    targets: () => Promise.resolve({}),
  } as unknown as CustomizeScreenService;
  const form = await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'shareImport',
    change: JSON.stringify({ kind: 'changeSet', patches: businessB() }),
  });
  assert.match(form.html, /data-customize-form="shareDraft"/u);
  assert.match(form.html, /Use the existing Invoice/u);
  assert.match(form.html, /Keep both/u);
  assert.match(form.html, /Map onto Weight/u);
  const answers = reuseFromForm({
    'incoming:0': 'Invoice',
    'entity:0': ent('invoice'),
    'use:0': 'existing',
    'part:0:0': JSON.stringify({ part: 'field', name: 'Notes' }),
    'choice:0:0': 'leaveOut',
  });
  assert.deepEqual(answers, [
    useInvoice([
      { part: 'field', name: 'Notes', choice: { kind: 'leaveOut' } },
    ]),
  ]);
  await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'shareDraft',
    change: JSON.stringify({ kind: 'changeSet', patches: businessB() }),
    'incoming:0': 'Invoice',
    'entity:0': ent('invoice'),
    'use:0': 'keepBoth',
    'keep:0': 'Repair invoice',
  });
  assert.deepEqual((drafted as { reuse: unknown }).reuse, [
    { incoming: 'Invoice', use: { kind: 'keepBoth', label: 'Repair invoice' } },
  ]);
});

test('M1: a member the comparison does not understand is refused by name, cannot be applied, and can be left out', () => {
  const on = chainOf(
    invoice('Invoice', [
      ...invoiceFields.slice(0, 2),
      { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
    ]),
  );
  const incoming = [
    invoice('Invoice', [
      ...invoiceFields.slice(0, 2),
      { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
      { label: 'Notes', type: 'longText' },
    ]),
    listView('Unpaid', [fld('invoice_name')]),
  ];
  const forced = resolveOn(on, incoming, [
    useInvoice([
      { part: 'rule', name: 'saveListView "Unpaid"', choice: { kind: 'add' } },
    ]),
  ]);
  assert.equal(
    forced.status,
    'refused',
    'a member that was not compared was applied onto the existing type',
  );
  const refused = resolveOn(on, incoming, [useInvoice()]);
  assert.equal(refused.status, 'refused');
  assert.match(
    messageOf(refused),
    /rule saveListView "Unpaid" \(the sharing check does not compare saveListView/u,
  );
  const left = resolveOn(on, incoming, [
    useInvoice([
      {
        part: 'rule',
        name: 'saveListView "Unpaid"',
        choice: { kind: 'leaveOut' },
      },
    ]),
  ]);
  assert.equal(left.status, 'resolved', JSON.stringify(left));
  assert.ok(
    reportOf(left).some(
      (p) => p.name === 'saveListView "Unpaid"' && p.outcome === 'leftOut',
    ),
  );
  // An identical member already in the chain is the same, and dropped.
  const same = resolveOn(
    chainOf(
      invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
      ]),
      incoming[1],
    ),
    incoming,
    [useInvoice()],
  );
  assert.equal(same.status, 'resolved', JSON.stringify(same));
});

test('M2: a currency read by label follows the mapping; reading a left-out field is refused', () => {
  const on = chainOf(invoice('Invoice', invoiceFields.slice(0, 1)));
  const withTotal = [invoice('Invoice', invoiceFields.slice(0, 3))];
  const refused = resolveOn(on, withTotal, [
    useInvoice([
      { part: 'field', name: 'Currency', choice: { kind: 'leaveOut' } },
    ]),
  ]);
  assert.equal(
    refused.status,
    'refused',
    "Total silently read the existing type's currency",
  );
  assert.match(
    messageOf(refused),
    /field Total \(reads its currency from Currency, which was left out/u,
  );
  const renamed = resolveOn(on, withTotal, [
    useInvoice([
      {
        part: 'field',
        name: 'Currency',
        choice: { kind: 'add', label: 'Billing currency' },
      },
    ]),
  ]);
  assert.equal(renamed.status, 'resolved', JSON.stringify(renamed));
  const total = membersOf(renamed).find(
    (m) => (m.field as { label?: string } | undefined)?.label === 'Total',
  )!;
  assert.deepEqual((total.field as { currency: unknown }).currency, {
    kind: 'stored',
    fieldLabel: 'Billing currency',
  });
});

test('M2: rules bound to a left-out lifecycle are refused', () => {
  const on = chainOf(
    plainInvoice(),
    lifecycle(ent('invoice'), ['Draft', 'Sent']),
  );
  const refused = resolveOn(
    on,
    [plainInvoice(), lifecycle(ent('invoice')), approval('Issue')],
    [
      useInvoice([
        {
          part: 'rule',
          name: 'declareLifecycle',
          choice: { kind: 'leaveOut' },
        },
        {
          part: 'rule',
          name: 'requireApproval "Issue"',
          choice: { kind: 'add' },
        },
      ]),
    ],
  );
  assert.equal(refused.status, 'refused');
  assert.match(messageOf(refused), /which was left out: leave this out too/u);
});

test('M3: an existing field is compared in its current form (a later choice counts)', () => {
  const on = chainOf(
    invoice('Invoice', [
      ...invoiceFields.slice(0, 2),
      { label: 'Status', type: 'choice', options: ['Open', 'Paid'] },
    ]),
    { kind: 'addChoice', enumField: fld('invoice_status'), option: 'Disputed' },
  );
  const resolved = resolveOn(
    on,
    [
      invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        {
          label: 'Status',
          type: 'choice',
          options: ['Open', 'Paid', 'Disputed'],
        },
        { label: 'Notes', type: 'longText' },
      ]),
    ],
    [useInvoice()],
  );
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  assert.equal(
    reportOf(resolved).find((p) => p.name === 'Status')?.outcome,
    'same',
  );
});

test('M4: a missing required field is a question; added, it is optional and says so', () => {
  const on = chainOf(plainInvoice());
  const incoming = [
    invoice('Invoice', [
      ...invoiceFields.slice(0, 2),
      { label: 'PO number', type: 'text', required: true },
    ]),
  ];
  const refused = resolveOn(on, incoming, [useInvoice()]);
  assert.equal(
    refused.status,
    'refused',
    'a required field was added to the existing type without a question',
  );
  assert.match(messageOf(refused), /field PO number \(required here/u);
  const added = resolveOn(on, incoming, [
    useInvoice([{ part: 'field', name: 'PO number', choice: { kind: 'add' } }]),
  ]);
  assert.equal(added.status, 'resolved', JSON.stringify(added));
  const field = membersOf(added)[0]!.field as { required?: boolean };
  assert.equal(field.required, undefined);
  assert.deepEqual(
    reportOf(added).find((p) => p.name === 'PO number')?.reasons,
    ['added as optional'],
  );
});

test('M5: a choice naming no part, a part chosen twice, a type chosen twice and two fields onto one are refused', () => {
  const misspelled = resolveOf(businessB(), [
    useInvoice([
      { part: 'field', name: 'Wieght', choice: { kind: 'leaveOut' } },
    ]),
  ]);
  assert.equal(
    misspelled.status,
    'refused',
    'a misspelled leave-out was ignored',
  );
  assert.match(
    messageOf(misspelled),
    /field Wieght \(this incoming Invoice has no field with that name/u,
  );
  const twice = resolveOf(businessB(), [useInvoice(), useInvoice()]);
  assert.match(messageOf(twice), /chosen twice/u);
  const onto = resolveOf(
    businessB('Invoice', []).map((m) =>
      (m as { label?: string }).label === 'Invoice' &&
      (m as { kind: string }).kind === 'addRecordType'
        ? invoice('Invoice', [
            ...invoiceFields,
            { label: 'Net weight', type: 'quantity', scale: 2, unit: 'kg' },
          ])
        : m,
    ),
    [
      useInvoice([
        {
          part: 'field',
          name: 'Net weight',
          choice: { kind: 'map', to: fld('invoice_weight') },
        },
      ]),
    ],
  );
  assert.equal(
    onto.status,
    'refused',
    'two incoming fields became one existing field',
  );
  assert.match(messageOf(onto), /two incoming fields cannot become one/u);
});

test('M6: keep both maps every own identity exactly, even beside a longer-named type', () => {
  const on = chainOf(
    plainInvoice(),
    invoice('Invoice batch', [
      { label: 'Name', type: 'text', required: true },
      { label: 'No', type: 'text' },
    ]),
  );
  const resolved = resolveOn(
    on,
    [
      invoice('Invoice', [
        ...invoiceFields.slice(0, 2),
        { label: 'Batch no', type: 'text' },
      ]),
      job(),
      {
        kind: 'addLink',
        entity: ent('job'),
        label: 'Invoice',
        target: ent('invoice'),
      },
      listView('By batch', [fld('invoice_batch_no')]),
    ],
    [
      {
        incoming: 'Invoice',
        use: { kind: 'keepBoth', label: 'Repair invoice' },
      },
    ],
  );
  assert.equal(resolved.status, 'resolved', JSON.stringify(resolved));
  const view = membersOf(resolved).find((m) => m.kind === 'saveListView')!;
  assert.deepEqual(
    view.columns,
    [fld('repair_invoice_batch_no')],
    "a kept-both field reference was left on the existing Invoice batch's field",
  );
  assert.equal(view.surface, `${NS}:surface.custom_repair_invoice_list`);
});

test('a reference from another record type to a left-out part is refused, not bound to the existing part', () => {
  const lb = businessB().map((m) =>
    (m as { kind: string }).kind === 'addRecordType' &&
    (m as { label: string }).label === 'Invoice'
      ? invoice('Invoice', [
          ...invoiceFields.slice(0, 3),
          { label: 'Weight', type: 'quantity', scale: 2, unit: 'lb' },
        ])
      : m,
  );
  // The Job's own list view shows the incoming Invoice weight by identity.
  const refused = resolveOf(
    [
      ...lb,
      {
        kind: 'saveListView',
        surface: `${NS}:surface.custom_job_list`,
        label: 'Heavy jobs',
        columns: [fld('invoice_weight')],
        sort: [],
        filters: [],
      },
    ],
    [
      useInvoice([
        { part: 'field', name: 'Weight', choice: { kind: 'leaveOut' } },
      ]),
    ],
  );
  assert.equal(
    refused.status,
    'refused',
    "a reference to the left-out Weight was bound to the existing Invoice's Weight",
  );
  assert.match(
    messageOf(refused),
    /refers to .*custom_invoice_weight, which was left out/u,
  );
});
