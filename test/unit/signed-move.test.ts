/**
 * SIGNED-MOVE-1: `guardMove` with `requires: { kind: 'signed' }`. A person's
 * move waits for the record's own signature slot. It is the X3 guard with
 * "signature" evidence; the compiler allows a slot in that one place only;
 * the record's edits are limited to its first state. The database half is
 * test/postgres/signed-move.test.ts. Order and Customer are test cases only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  SIGNED_MOVE_OPERATION_READER,
  bindLiteralValidation,
  declaresSignedMove,
} from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { compileDocuments } from '../../packages/compiler/src/documents.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  compileInSandbox,
  customizationTargets,
  draftPatchFromRequest,
  parseCustomizationPatch,
  renderReleaseDiff,
  serializeRelease,
  type CustomizationPatch,
  type DiffDefinition,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

type Row = Record<string, unknown>;
const at = (local: string) => `northstar.app:${local}`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;

const order = at('entity.custom_order_form');
const slotId = at('field.custom_order_form_customer_signature');
const update = at('operation.custom_order_form_update');
const accept = at('operation.custom_order_form_action_accept');
const members: readonly Row[] = [
  {
    kind: 'addRecordType',
    label: 'Order Form',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: order,
    target: at('entity.party'),
    label: 'Customer',
    recipientScope: 'tenantShared',
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: order,
    initial: 'Quote',
    states: [{ label: 'Quote' }, { label: 'Offered' }, { label: 'Accepted' }],
    transitions: [
      { label: 'Offer', from: 'Quote', to: 'Offered' },
      { label: 'Revise', from: 'Offered', to: 'Quote' },
      { label: 'Accept', from: 'Offered', to: 'Accepted' },
      // A second action into the same state waits too (X3 A3).
      { label: 'Accept at once', from: 'Quote', to: 'Accepted' },
    ],
  },
];
const template: Row = {
  kind: 'addDocumentTemplateRevision',
  schemaVersion: 'northstar.document-template-revision/v1',
  templateId: at('template.custom_order_form_sheet'),
  revisionId: at('revision.custom_order_form_sheet_1'),
  previousRevisionId: null,
  entityId: order,
  label: 'Order form',
  documentKind: 'quote',
  headerQueryId: at('query.custom_order_form_get'),
  identityFieldId: at('field.custom_order_form_name'),
  currencyFieldId: null,
  format: {
    locale: 'en-CA',
    timeZone: 'America/Edmonton',
    currency: 'CAD',
    dateStyle: 'medium',
    numberGrouping: true,
    pageSize: 'LETTER',
  },
  layout: [
    { kind: 'heading', text: 'Order form' },
    {
      kind: 'field',
      label: 'Order',
      fieldId: at('field.custom_order_form_name'),
    },
  ],
  pageNumbers: true,
};
const slot: Row = {
  kind: 'addDocumentField',
  schemaVersion: 'northstar.document-field/v1',
  type: 'signature',
  entityId: order,
  fieldId: slotId,
  label: 'Customer signature',
  source: { kind: 'template', templateId: template.templateId },
  consent: {
    consentId: at('consent.order_form'),
    revision: 1,
    locale: 'en-CA',
    title: 'Order form consent',
    text: 'By typing my name and pressing Sign I agree to this order form.',
  },
  order: 'sequential',
  signers: [
    {
      position: 1,
      roleId: at('signer.customer'),
      label: 'Customer',
      party: {
        kind: 'contact',
        relationId: at('relation.custom_order_form_customer'),
      },
      capacityLabel: 'Authorized representative',
    },
  ],
  completion: { kind: 'none' },
};
const guard: Row = {
  kind: 'guardMove',
  entity: order,
  action: 'Accept',
  requires: { kind: 'signed', field: slotId },
};
const set = (...patches: readonly Row[]) =>
  ({ kind: 'changeSet', patches }) as unknown as CustomizationPatch;
const unguarded = set(...members, template, slot);
const whole = set(...members, template, slot, guard);

function authored(chain: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}
const rows = (d: Row, key: string) => (d[key] ?? []) as Row[];
const operation = (d: Row, id: string) =>
  rows(d, 'operations').find((o) => o.operationId === id)!;
const signedRule = (d: Row) =>
  rows(d, 'formulaRules').find((r) => r.targetId === order)!;
function refused(change: Row, chain = [unguarded]): string {
  const result = applyCustomizationPatches(base, [
    ...chain,
    change as unknown as CustomizationPatch,
  ]);
  assert.equal(result.status, 'refused', JSON.stringify(result));
  return (result as { message: string }).message;
}
const normalized = (chain: readonly CustomizationPatch[]): Row =>
  structuredClone(
    normalizeApplicationPackage(authored(chain)),
  ) as unknown as Row;
/** The documents refusal of a release edited after normalizing, or null. */
function documentsRefusal(edit: (definition: Row) => void): string | null {
  const definition = normalized([whole]);
  edit(definition);
  const result = compileDocuments(definition as never) as {
    message?: string;
  } | null;
  return result?.message ?? null;
}

test('a signed guard rides in the change set of its slot; other move rules keep their own draft', () => {
  assert.equal(parseCustomizationPatch(guard).status, 'parsed');
  const together = parseCustomizationPatch(whole);
  assert.equal(together.status, 'parsed', JSON.stringify(together));
  assert.equal(
    parseCustomizationPatch({
      ...guard,
      requires: { kind: 'signed', field: slotId, states: ['Accepted'] },
    }).status,
    'invalid',
  );
  assert.equal(
    parseCustomizationPatch(
      set({
        ...guard,
        requires: { kind: 'linkedIn', link: at('relation.x'), states: ['A'] },
      }),
    ).status,
    'unsupported',
  );
});

test('apply writes one guard on every move into the state, and names the action and the signer', () => {
  const rule = signedRule(authored([whole]));
  assert.deepEqual(rule.boundOperationIds, [
    accept,
    at('operation.custom_order_form_action_accept_at_once'),
  ]);
  assert.deepEqual(rule.predicate, {
    schemaVersion: VALIDATION_NODE_VERSION,
    kind: 'required',
    operand: {
      schemaVersion: VALIDATION_NODE_VERSION,
      kind: 'field',
      fieldId: slotId,
      select: 'value',
    },
  });
  assert.equal(
    rule.message,
    "Accept waits for the customer's signature on this version.",
  );
});

test('a signature slot limits the record’s edits to its first state', () => {
  const free = authored([set(...members, template)]);
  assert.equal(operation(free, update).precondition ?? null, null);
  for (const chain of [
    [unguarded],
    [whole],
    // The stages came after the slot: the guard still sets the limit.
    [set(members[0]!, members[1]!, template, slot), set(members[2]!), guard],
  ] as unknown as CustomizationPatch[][]) {
    const { precondition } = operation(authored(chain), update) as {
      precondition?: { value: { value: string } };
    };
    assert.equal(
      precondition?.value.value,
      at('state.custom_order_form_quote'),
      'the terms can change past the first state',
    );
  }
});

test('each refusal is one sentence', () => {
  assert.equal(
    refused({
      ...guard,
      requires: { kind: 'signed', field: at('field.other') },
    }),
    'Order Form has no signature slot "northstar.app:field.other". Its signature slots are: Customer signature.',
  );
  assert.equal(
    refused(guard, [set(...members, template)]),
    'Order Form has no signature slot, so a move cannot wait for a signature. Add one first.',
  );
  assert.match(
    refused({ ...guard, action: 'Revise' }),
    /"Revise" returns Order Form to “Quote”, where it can still be edited/u,
  );
  assert.match(
    refused(guard, [whole]),
    /"Accept" on Order Form already waits for “Customer signature”/u,
  );
});

test('the compiler allows a slot in a move guard only, and only where the terms are locked', () => {
  const elsewhere =
    'A signature slot cannot be used by a formula, rule, workflow, template or other field.';
  assert.equal(
    documentsRefusal(() => undefined),
    null,
  );
  // The same check on an edit, not on a move.
  assert.equal(
    documentsRefusal((d) => {
      signedRule(d).boundOperationIds = [update];
    }),
    elsewhere,
  );
  // "Not signed" is not the one use.
  assert.equal(
    documentsRefusal((d) => {
      const rule = signedRule(d);
      rule.predicate = {
        schemaVersion: VALIDATION_NODE_VERSION,
        kind: 'not',
        term: rule.predicate,
      };
    }),
    elsewhere,
  );
  assert.match(
    documentsRefusal((d) => {
      delete operation(d, update).precondition;
    }) ?? 'admitted',
    /“Accept” waits for the signature “Customer signature”, so it must lead to a state where the record can no longer be edited/u,
  );
  assert.match(
    documentsRefusal((d) => {
      rows(d, 'documentFields').find((f) => f.fieldId === slotId)!.lifecycle =
        'retired';
    }) ?? 'admitted',
    /A move waits for the signature slot “Customer signature”, so the slot cannot be retired/u,
  );
});

test('the binder reads a slot as signature evidence of a move guard, never of an edit or once retired', () => {
  const definition = normalized([whole]);
  const rule = signedRule(definition);
  const bound = bindLiteralValidation(rule as never, definition as never);
  assert.equal(bound.status, 'bound', JSON.stringify(bound));
  const { evidence, resultPolicy } = (
    bound as { binding: { evidence: unknown; resultPolicy: unknown } }
  ).binding;
  assert.deepEqual(evidence, [{ kind: 'signature', fieldId: slotId }]);
  assert.equal(resultPolicy, 'trueOnly');
  assert.equal(
    bindLiteralValidation(
      { ...rule, boundOperationIds: [update] } as never,
      definition as never,
    ).status,
    'refused',
  );
  const retired = structuredClone(definition);
  rows(retired, 'documentFields').find((f) => f.fieldId === slotId)!.lifecycle =
    'retired';
  assert.equal(
    bindLiteralValidation(rule as never, retired as never).status,
    'refused',
  );
});

test('type, stages, document, slot and guard compile in one change set, above every older reader', async () => {
  // With the contact link that asks for the signature, as one design has it.
  const link = draftCustomerLink(
    customizationTargets(normalized([unguarded]) as never)
      .customerLinkTargets ?? [],
    {
      kind: 'declareCustomerLink',
      revisionId: String(template.revisionId),
      label: 'Send for signature',
      contactRelationId: at('relation.custom_order_form_customer'),
      maximumLifetimeHours: 2,
      signatureFieldId: slotId,
    },
  ) as unknown as Row;
  const oneDesign = set(...members, template, slot, link, guard);
  assert.equal(parseCustomizationPatch(oneDesign).status, 'parsed');
  const tip = parseCompiledApplication(
    readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
  ).application;
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [oneDesign],
    tip: serializeRelease(tip),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 600),
  );
  assert.equal(declaresSignedMove(normalized([unguarded])), false);
  assert.equal(declaresSignedMove(normalized([whole])), true);
  assert.ok(
    Math.max(...postingOperationReaderFloors(normalized([whole]))) >=
      SIGNED_MOVE_OPERATION_READER,
    'an older program would serve a move that waits for a signature',
  );
  assert.ok(OPERATION_READER_MAXIMUM >= SIGNED_MOVE_OPERATION_READER);
});

test('the reviewer reads what waits, for whom, and that edits stop', () => {
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized([unguarded]) as unknown as DiffDefinition,
    to: normalized([unguarded, guard as never]) as unknown as DiffDefinition,
    storage: [],
  });
  assert.ok(
    text.includes(
      'Accept and Accept at once on Order Form will be refused until “Customer signature” is signed by the customer on a document made from the record as it is then. A voided signature does not count, and a record changed after signing must be signed again. Order Form can be edited only while “Quote”, so what was signed cannot change afterwards.',
    ),
    text,
  );
});

test('the drafter and the form choose the listed slot and draft the same member', async () => {
  const offers = customizationTargets(authored([unguarded]) as never);
  const model = (input: unknown): DraftingModel => {
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['guardMove'] },
      },
      { name: DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
      modelId: 'signed-move-scripted',
      next() {
        const answer = answers[index++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(index)}`, ...answer }] : [],
        });
      },
    };
  };
  const choice = {
    kind: 'guardMove',
    entity: order,
    action: accept,
    signature: slotId,
  };
  const draft = (input: unknown) =>
    draftPatchFromRequest(
      model(input),
      'Accept on an Order Form waits until the customer has signed',
      offers,
    );
  const proposal = await draft(choice);
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.deepEqual((proposal as { patch: unknown }).patch, guard);
  for (const wrong of [
    { ...choice, signature: at('field.other') },
    { ...choice, states: [at('state.custom_order_form_quote')] },
  ])
    assert.notEqual((await draft(wrong)).status, 'parsed');

  const drafts: unknown[] = [];
  const service = {
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 2,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        activeReleaseRoot: 'a'.repeat(64),
        patches: [],
      }),
    targets: () => Promise.resolve(offers),
    draft: (patch: unknown) => {
      drafts.push(patch);
      return Promise.resolve({ status: 'refused', message: 'stop here' });
    },
  } as unknown as Parameters<typeof renderCustomizeScreen>[0];
  const overview = await renderCustomizeScreen(service, '/?customize', null);
  assert.match(
    overview.html,
    /Rule on an action: Order Form waits for “Customer signature”/u,
  );
  await renderCustomizeScreen(service, '/?customize', {
    action: 'draft',
    kind: 'guardMove',
    entityId: order,
    signature: slotId,
    operationId: accept,
    message: '',
  });
  assert.deepEqual(drafts, [guard]);
});
