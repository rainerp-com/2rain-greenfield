/**
 * AI-BUILD-1 slice 2: the drafter's generated kind descriptions and their
 * fail-closed coverage, the bounded repair loop, and the members the drafter
 * now converts from choices (address, map, files, and a board on a record
 * type created in the same change set).
 */
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import assert from 'node:assert/strict';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  AUTHORING_RULES,
  CUSTOMIZATION_PATCH_KINDS,
  DRAFT_CUSTOMIZATION_TOOL,
  DRAFTER_EXCEPTIONS,
  DRAFTER_KIND_NAMES,
  DRAFTING_TOOL,
  MAXIMUM_DRAFT_REPAIRS,
  applyCustomizationPatches,
  boundedDiagnostics,
  customizationTargets,
  describeDrafterKind,
  drafterCoverage,
  draftPatchFromRequest,
  parseCustomizationPatch,
  type CustomizationPatch,
  type DraftingConversationEntry,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { CAPABILITY_BUCKETS } from '../agent/build-eval-cases.js';

const NS = 'northstar.app';
const application = normalizeApplicationPackage(
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as unknown,
) as unknown as Record<string, unknown>;
const targets = customizationTargets(
  application as unknown as Parameters<typeof customizationTargets>[0],
);

interface Seen {
  conversation: readonly DraftingConversationEntry[];
  system: string;
}
function scripted(
  inputs: readonly unknown[],
  seen: Seen[] = [],
): DraftingModel {
  let index = 0;
  return {
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request))
        return Promise.resolve(kindChoice(inputs.slice(index)));
      seen.push({
        conversation: [...request.conversation],
        system: request.system,
      });
      const input = inputs[index];
      index += 1;
      if (index > inputs.length) throw new Error('scripted model exhausted');
      return Promise.resolve({
        text: '',
        toolCalls: [
          {
            id: `call-${String(index)}`,
            input,
            name: DRAFT_CUSTOMIZATION_TOOL,
          },
        ],
      });
    },
  };
}

const lastFeedback = (seen: readonly Seen[]) => {
  const entry = seen.at(-1)?.conversation.at(-1);
  return entry?.role === 'tool' ? entry.results[0]!.content : '';
};

// ---------------------------------------------------------------- coverage

test('every patch kind is drafted or carries a dated, named exception (fail closed)', () => {
  const coverage = drafterCoverage();
  assert.deepEqual(coverage.missing, [], 'patch kinds the drafter cannot emit');
  assert.deepEqual(
    coverage.unknown,
    [],
    'drafter kinds that are not patch kinds',
  );
  for (const [kind, exception] of Object.entries(DRAFTER_EXCEPTIONS)) {
    assert.match(exception.since, /^\d{4}-\d{2}-\d{2}$/u, kind);
    assert.ok(exception.owner.trim() && exception.reason.trim(), kind);
    assert.ok(!DRAFTER_KIND_NAMES.includes(kind as never), kind);
  }
  // Each covered kind is offered by the tool and described in it.
  const offered = (
    DRAFTING_TOOL.inputSchema as {
      properties: { kind: { enum: readonly string[] } };
    }
  ).properties.kind.enum;
  for (const kind of CUSTOMIZATION_PATCH_KINDS)
    if (!(kind in DRAFTER_EXCEPTIONS)) {
      assert.ok(offered.includes(kind), `${kind} not offered by the tool`);
      assert.ok(
        DRAFTING_TOOL.description.includes(describeDrafterKind(kind as never)),
        `${kind} not described`,
      );
    }
});

test('the kind descriptions are generated from the patch schemas', () => {
  // The limits stated to the model are the schema's own.
  assert.match(describeDrafterKind('addRecordType'), /\(1 to 24\)/u);
  assert.match(describeDrafterKind('addLineTable'), /\(1 to 15\)/u);
  assert.match(describeDrafterKind('declareLifecycle'), /\(2 to 12\)/u);
  assert.match(
    describeDrafterKind('saveWorkflow'),
    /workflowId: text matching \^\[a-z\]\[a-z0-9-\]\{0,63\}\$/u,
  );
  const block = describeDrafterKind('declareResourceBlock');
  for (const key of ['resourceEntity', 'fieldId', 'values', 'retire'])
    assert.ok(block.includes(key), key);
  const eligibility = describeDrafterKind('declareResourceEligibility');
  for (const key of [
    'holdOperationId',
    'workFields',
    'required',
    'relationId',
    'queryId',
    'retire',
  ])
    assert.ok(eligibility.includes(key), key);
  assert.match(eligibility, /blank.*no candidate is eligible/u);
  assert.doesNotMatch(describeDrafterKind('addField'), /screens/u);
});

test('the tool schema is one top-level object a provider accepts', () => {
  const schema = DRAFTING_TOOL.inputSchema as Record<string, unknown>;
  assert.equal(schema.type, 'object');
  assert.ok(!('oneOf' in schema) && !('anyOf' in schema));
  const text = JSON.stringify(schema);
  assert.doesNotMatch(text, /\\\\p\{/u, 'no Unicode property escapes');
  assert.doesNotMatch(text, /\$schema/u);
  // A key that is an object in one kind and text in another invites the
  // model to send the object as a JSON string (live F01, 2026-11-21). Only
  // the long-standing `target` (a link's ID, a permission's operation) may.
  const kinds = (node: unknown): string[] => {
    const value = node as { type?: string; anyOf?: unknown[] };
    return value.anyOf ? value.anyOf.flatMap(kinds) : [String(value.type)];
  };
  const mixed = (properties: Record<string, unknown>) =>
    Object.entries(properties)
      .filter(([, node]) => {
        const types = new Set(kinds(node));
        return types.has('object') && types.has('string');
      })
      .map(([key]) => key);
  const top = schema.properties as Record<string, unknown>;
  const member = (
    top.patches as { items: { properties: Record<string, unknown> } }
  ).items.properties;
  assert.deepEqual(mixed(top), ['target']);
  assert.deepEqual(mixed(member), []);
});

test('the platform rules name every patch refusal code, and the distinct-label rule', () => {
  for (const [code, rules] of Object.entries(AUTHORING_RULES))
    assert.ok(rules.length > 0, code);
  assert.match(
    DRAFTING_TOOL.description,
    /every action \(transition\) label is distinct/u,
  );
});

// ---------------------------------------------------------------- repair loop

const equipment = {
  kind: 'addRecordType',
  label: 'Equipment',
  fields: [{ label: 'Name', type: 'text' }],
};

test('a draft the check refuses goes back with its diagnostics, at most twice', async () => {
  const seen: Seen[] = [];
  const checks: unknown[] = [];
  const outcome = await draftPatchFromRequest(
    scripted([equipment, equipment, equipment], seen),
    'Add equipment',
    targets,
    {
      check: (draft) => {
        checks.push(draft);
        return Promise.resolve({
          status: 'repair' as const,
          diagnostics: ['CUSTOMIZE_DUPLICATE_LABEL: Use distinct names.'],
          value: `refused ${String(checks.length)}`,
        });
      },
    },
  );
  assert.equal(seen.length, 1 + MAXIMUM_DRAFT_REPAIRS);
  assert.equal(checks.length, 3);
  assert.deepEqual(outcome, {
    status: 'checked',
    value: 'refused 3',
    repairs: 2,
  });
  assert.match(
    lastFeedback(seen),
    /CUSTOMIZE_DUPLICATE_LABEL: Use distinct names/u,
  );
});

test('a repaired draft is accepted on the turn it passes, and records the turn', async () => {
  const seen: Seen[] = [];
  const outcome = await draftPatchFromRequest(
    scripted([{ kind: 'addRecordType', label: 'Equipment' }, equipment], seen),
    'Add equipment',
    targets,
    {
      check: () =>
        Promise.resolve({ status: 'accepted' as const, value: 'drafted' }),
    },
  );
  assert.deepEqual(outcome, {
    status: 'checked',
    value: 'drafted',
    repairs: 1,
  });
  assert.match(lastFeedback(seen), /fields/u);
});

test('a final outcome and an unsupported answer are never repaired', async () => {
  const seen: Seen[] = [];
  const final = await draftPatchFromRequest(
    scripted([equipment, equipment], seen),
    'Add equipment',
    targets,
    {
      check: () =>
        Promise.resolve({ status: 'final' as const, value: 'author required' }),
    },
  );
  assert.equal(seen.length, 1);
  assert.equal(final.status === 'checked' && final.value, 'author required');
  const refusal = await draftPatchFromRequest(
    scripted([
      { kind: 'unsupported', missingCapability: 'booking' },
      equipment,
    ]),
    'Make equipment bookable',
    targets,
    { check: () => Promise.reject(new Error('never checked')) },
  );
  assert.equal(refusal.status, 'unsupported');
});

test('diagnostics are bounded in count and length', () => {
  const shown = boundedDiagnostics(
    Array.from({ length: 20 }, (_, i) => `${String(i)} ${'x'.repeat(900)}`),
  );
  assert.equal(shown.length, 9);
  assert.ok(shown.slice(0, 8).every((line) => line.length <= 401));
  assert.match(shown[8]!, /12 more not shown/u);
});

// ---------------------------------------------------------------- new members

const parsedChange = async (input: unknown) => {
  const outcome = await draftPatchFromRequest(
    scripted([input]),
    'request',
    targets,
    {
      definition: application,
    },
  );
  assert.equal(outcome.status, 'parsed', JSON.stringify(outcome));
  return (outcome as { patch: CustomizationPatch }).patch;
};

test('the AI Calendar chooses date fields created earlier in the same change set', async () => {
  const patch = await parsedChange({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Visit',
        fields: [
          { label: 'Name', type: 'text' },
          { label: 'Due', type: 'date' },
        ],
      },
      {
        kind: 'addCalendarViewRevision',
        entity: NS + ':entity.custom_visit',
        label: 'Visits',
        choices: {
          startFieldId: NS + ':field.custom_visit_due',
          factFieldIds: [],
          axis: { kind: 'iana', zone: 'America/Edmonton' },
        },
      },
    ],
  });
  assert.equal(
    applyCustomizationPatches(application, [patch]).status,
    'applied',
  );
  assert.equal(patch.kind, 'changeSet');
  if (patch.kind === 'changeSet')
    assert.equal(patch.patches.at(-1)?.kind, 'addCalendarViewRevision');
});

test('a board drafts in the same change as its new record type, and rule 10 holds after', async () => {
  const entity = `${NS}:entity.custom_rental_contract`;
  const patch = await parsedChange({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Rental contract',
        fields: [
          { label: 'Contract number', type: 'text' },
          { label: 'Start date', type: 'date' },
        ],
      },
      {
        kind: 'declareLifecycle',
        entity,
        initial: 'Quote',
        states: [
          { label: 'Quote' },
          { label: 'On rent', role: 'inProgress' },
          { label: 'Closed', role: 'success' },
        ],
        transitions: [
          { from: 'Quote', to: 'On rent', label: 'Start rental' },
          { from: 'On rent', to: 'Closed', label: 'Close' },
        ],
      },
      { kind: 'addBoardViewRevision', entity, label: 'Contracts board' },
    ],
  });
  assert.ok(patch.kind === 'changeSet');
  const board = patch.patches.at(-1)!;
  assert.equal(board.kind, 'addBoardViewRevision');
  const applied = applyCustomizationPatches(application, [patch]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  // Rule 10: with the board active, adding a field and arranging the list
  // on that type still apply.
  const later: CustomizationPatch[] = [
    patch,
    {
      kind: 'addField',
      entity,
      field: { label: 'Site', type: 'text' },
    },
    {
      kind: 'arrangeLayout',
      surface: `${NS}:surface.custom_rental_contract_list`,
      relabel: [
        {
          field: `${NS}:field.custom_rental_contract_start_date`,
          label: 'Starts',
        },
      ],
    },
  ];
  const after = applyCustomizationPatches(application, later);
  assert.equal(after.status, 'applied', JSON.stringify(after));
});

test('a board on a record type with no lifecycle earlier in the change is invalid, not guessed', async () => {
  const outcome = await draftPatchFromRequest(
    scripted([
      {
        kind: 'changeSet',
        patches: [
          equipment,
          {
            kind: 'addBoardViewRevision',
            entity: `${NS}:entity.custom_equipment`,
            label: 'Board',
          },
        ],
      },
    ]),
    'request',
    targets,
    { definition: application, maximumRepairs: 0 },
  );
  assert.equal(outcome.status, 'invalid');
});

test('an address field and its map draft from a record type and a label', async () => {
  const party = `${NS}:entity.party`;
  const patch = await parsedChange({
    kind: 'changeSet',
    patches: [
      { kind: 'addAddressField', entity: party, label: 'Delivery address' },
      { kind: 'addMapPlacement', addressField: 'Delivery address' },
    ],
  });
  assert.ok(patch.kind === 'changeSet');
  const [address, map] = patch.patches;
  assert.ok(address?.kind === 'addAddressField');
  assert.equal(address.fieldId, `${NS}:field.custom_party_delivery_address`);
  assert.ok(map?.kind === 'addMapPlacement');
  assert.equal(map.fieldId, address.fieldId);
  const applied = applyCustomizationPatches(application, [patch]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
});

test('a file or record draft keeps the relevant choices without unrelated action catalogs', async () => {
  const item = NS + ':entity.item';
  const seen: Seen[] = [];
  const result = await draftPatchFromRequest(
    scripted(
      [
        { kind: 'addDocumentField', entity: item, label: 'Photos' },
        equipment,
        { kind: 'addLink' },
      ],
      seen,
    ),
    'Add a file and link to a new type',
    {
      ...targets,
      permissionRoleKeys: ['independentRole'],
      permissionActions: [
        { id: 'independentAction', label: 'Unrelated operation' },
      ],
      linkTargets: [
        { entityId: item, label: 'Linkable product', companyOwned: true },
      ],
      documentTargets: [{ entityId: item, label: 'Product files' }],
    },
  );
  assert.equal(result.status, 'parsed');
  assert.equal(seen.length, 1);
  assert.match(seen[0]!.system, /Linkable product/u);
  assert.match(seen[0]!.system, /Product files/u);
  assert.ok(
    !seen[0]!.system.includes('independentAction'),
    'included unrelated permissions',
  );
});

test('mixed drafts include saved view choices only when the kind is offered', async () => {
  const prompt = async (extra: string) => {
    const seen: Seen[] = [];
    const result = await draftPatchFromRequest(
      scripted([equipment, { kind: extra }], seen),
      'Add a record and another change',
      {
        ...targets,
        lists: [
          {
            surfaceId: 'currentList',
            label: 'Current list',
            columns: [],
            savedView: {
              columns: [
                {
                  columnId: 'viewOnlyColumn',
                  label: 'View column',
                  title: false,
                  sortable: true,
                },
              ],
              filters: [],
            },
          },
        ],
      },
    );
    assert.equal(result.status, 'parsed');
    return seen[0]!.system;
  };
  const layout = await prompt('arrangeLayout');
  assert.match(layout, /currentList/u);
  assert.ok(
    !layout.includes('viewOnlyColumn'),
    'included an unrelated saved view',
  );
  assert.match(await prompt('saveListView'), /viewOnlyColumn/u);
});

test('a document-only draft can still choose the signature template and signer', async () => {
  const item = NS + ':entity.item';
  const seen: Seen[] = [];
  await draftPatchFromRequest(
    scripted(
      [{ kind: 'addDocumentField', entity: item, label: 'Files' }],
      seen,
    ),
    'Add a signature',
    {
      ...targets,
      signatureTargets: [
        {
          entityId: item,
          label: 'Products',
          templates: [
            {
              templateId: 'handoff',
              revisionId: 'handoff_revision',
              label: 'Handoff',
              locale: 'en',
            },
          ],
          signers: [
            {
              relationId: 'recipient_link',
              label: 'Recipient',
              contactLabel: 'Contact',
            },
          ],
        },
      ],
    },
  );
  assert.ok(
    seen[0]!.system.includes('handoff_revision'),
    'missing template revision',
  );
  assert.ok(
    seen[0]!.system.includes('recipient_link'),
    'missing signer relation',
  );
});

test('a files field drafts with its categories as one change', async () => {
  const item = `${NS}:entity.item`;
  const patch = await parsedChange({
    kind: 'addDocumentField',
    entity: item,
    label: 'Spec sheets',
    maxCount: 3,
    categories: ['Datasheet', 'Certificate'],
  });
  assert.ok(patch.kind === 'changeSet');
  assert.deepEqual(
    patch.patches.map((member) => member.kind),
    ['addDocumentField', 'addUploadCategory', 'addUploadCategory'],
  );
  assert.equal(parseCustomizationPatch(patch).status, 'parsed');
  const single = await parsedChange({
    kind: 'addDocumentField',
    entity: item,
    label: 'Photos',
  });
  assert.equal(single.kind, 'addDocumentField');
});

// ---------------------------------------------------------------- scorer

test('capability buckets match whole words (the baseline refusal texts)', () => {
  const buckets = (text: string) =>
    Object.entries(CAPABILITY_BUCKETS)
      .filter(([, pattern]) => pattern.test(text))
      .map(([name]) => name);
  assert.deepEqual(
    buckets(
      'Date-range booking of equipment units, with checks for overlapping bookings and availability',
    ),
    ['booking'],
  );
  assert.deepEqual(
    buckets(
      'links on a published record type A link can be added when a record type is first created, or later to a record type or line table you built, or to a built-in document such as a sales or purchase order, or a shared built-in record such as an item or location (optional only, to a record type you built)',
    ),
    ['linkLater'],
  );
  assert.deepEqual(buckets('address field with map pin on customers (party)'), [
    'address',
  ]);
  assert.deepEqual(
    buckets('scheduled customer email reminders before a rental end date'),
    ['email'],
  );
  assert.deepEqual(
    buckets(
      'PDF document generation from sales orders with customer e-signature',
    ),
    ['template'],
  );
  assert.deepEqual(
    buckets('board view for a record type created in the same change set'),
    ['board'],
  );
});

// ---------------------------------------------------------------- workflows

test('a workflow call envelope refusal names the missing and unexpected keys', async () => {
  const { workflowKeyProblem, WORKFLOW_CALL_ENVELOPES } =
    await import('../../packages/postgres-provider/src/workflow-sdk.js');
  // Live W02: the approval fixture sent `id` where the envelope needs
  // `operationId`; the old message named neither.
  const problem = workflowKeyProblem(
    { kind: 'requestApproval', summary: 'Done?', id: 'x', input: {} },
    WORKFLOW_CALL_ENVELOPES.requestApproval,
  );
  assert.match(problem ?? '', /missing "operationId"/u);
  assert.match(problem ?? '', /unexpected "id"/u);
  assert.match(
    problem ?? '',
    /expected exactly \{kind, summary, operationId, input\}/u,
  );
  assert.equal(
    workflowKeyProblem(
      { kind: 'sleep', milliseconds: 1 },
      WORKFLOW_CALL_ENVELOPES.sleep,
    ),
    null,
  );
});

test('the drafter states every workflow call envelope, generated from the admission table', async () => {
  const { workflowAuthoringRules } =
    await import('../../packages/postgres-provider/src/workflow-compile.js');
  const { WORKFLOW_CALL_ENVELOPES } =
    await import('../../packages/postgres-provider/src/workflow-sdk.js');
  const rules = workflowAuthoringRules().join('\n');
  for (const [kind, keys] of Object.entries(WORKFLOW_CALL_ENVELOPES))
    assert.ok(
      rules.includes(
        `${kind} {${keys.map((key) => (key === 'kind' ? `kind: "${kind}"` : key)).join(', ')}}`,
      ),
      kind,
    );
});

test('the drafting tool builds a rate plan version and keeps amounts and source authority out of the patch', async () => {
  const ratePlan = {
    schemaVersion: 'v6',
    id: 'subscription',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'account',
    schedule: { kind: 'anniversary', months: 1 },
    slots: [
      { id: 'copies', kind: 'quantity', unit: 'copy', scale: 0 },
      { id: 'rate', kind: 'money', currency: 'CAD', scale: 2 },
    ],
    components: [
      {
        id: 'excess',
        kind: 'meter',
        stage: 'afterCapBeforeTax',
        taxClassification: 'untaxed',
        streamId: 'printer',
        unit: 'copy',
        overageRate: 'rate',
        allowanceBasis: { kind: 'perCycle', quantity: 'copies' },
      },
    ],
  };
  const input = { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan };
  const outcome = await draftPatchFromRequest(
    scripted([input], []),
    'Declare a usage-only CAD printing subscription',
    targets,
  );
  assert.deepEqual(outcome, { status: 'parsed', patch: input });
  assert.equal(outcome.status, 'parsed');
  const applied = applyCustomizationPatches(application, [outcome.patch]);
  assert.equal(applied.status, 'applied');
  assert.deepEqual(applied.authored.billingPlans, [ratePlan]);
  for (const extra of [{ bindings: {} }, { amount: '123.00' }])
    assert.equal(
      parseCustomizationPatch({ ...input, ratePlan: { ...ratePlan, ...extra } })
        .status,
      'invalid',
    );
  // Source attachment has its own authority: even a fully valid bindings
  // object (one the plan schema itself admits) stays out of the member.
  const bindings = {
    quoteQueryId: 'northstar.app:query.quote',
    evidenceQueryId: 'northstar.app:query.source',
    agreedInterval: {
      customerFieldId: 'northstar.app:field.customer',
      currencyFieldId: 'northstar.app:field.currency',
      startFieldId: 'northstar.app:field.start',
      endFieldId: 'northstar.app:field.end',
      zone: 'UTC',
    },
    publishOperationId: 'northstar.app:operation.publish',
    overrideOperationId: 'northstar.app:operation.override',
    assignmentOperationId: 'northstar.app:operation.assign',
    termsQueryId: 'northstar.app:query.source',
    termsFieldId: 'northstar.app:field.terms',
  };
  assert.equal(
    BillingPlanSchema.safeParse({ ...ratePlan, bindings }).success,
    true,
  );
  assert.equal(
    parseCustomizationPatch({ ...input, ratePlan: { ...ratePlan, bindings } })
      .status,
    'invalid',
  );
});

test('the drafter sees every variant of a discriminated union (oneOf), so rate rules are draftable', () => {
  const description = describeDrafterKind('addRatePlanVersion');
  for (const variant of [
    '{rule: "ladder", capAtNextTier: true|false}',
    '{rule: "prorate"}',
    'perQuantity?: true',
    '{rate: "hour"|"day"|"week"|"fourWeek"|"month", times: number 1-1000}',
    'kind: "meter"',
    '{kind: "onServiceEnd"}',
  ])
    assert.ok(description.includes(variant), variant);
  assert.doesNotMatch(description, /components: \[value\]/u);
});
