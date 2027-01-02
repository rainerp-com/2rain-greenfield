/**
 * SIGNED-MOVE-1: `guardMove` with `requires: { kind: 'signed' }`. A person's
 * move waits for the record's own signature slot. It is the X3 guard with
 * "signature" evidence; the compiler allows a slot in that one place only;
 * the record's edits stop where that move lands, never because of the slot
 * alone (review B1). The database half is
 * test/postgres/signed-move.test.ts. Order and Customer are test cases only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  consentChangeForms,
  renderCustomizeScreen,
} from '../../apps/web/src/customize-screen.js';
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
import { signedMoveDefaultMessage } from '../../packages/customization/src/guard-move.js';
import { draftSlotRetire } from '../../packages/customization/src/signature-slot-draft.js';
import { editLimitOf } from '../../packages/customization/src/signed-terms.js';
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
    "Accept waits for the customer's signature on this version. If it was signed before the last change or move, void that signature, make a new PDF and ask again.",
  );
  // The rule schema holds 240 characters; very long names keep the first half.
  const long = signedMoveDefaultMessage('A'.repeat(80), 'B'.repeat(80));
  assert.ok(long.length <= 240 && long.endsWith('signature on this version.'));
});

const states = (...names: string[]) =>
  names.map((name) => at('state.custom_order_form_' + name));
/** The states a record is edited in; null when it is edited in all. */
const editedIn = (d: Row) => {
  const limit = editLimitOf(operation(d, update).precondition);
  return limit.kind === 'none' ? null : (limit.states ?? []);
};
const ruleIds = (d: Row) =>
  rows(d, 'formulaRules')
    .filter((r) => r.targetId === order)
    .map((r) => String(r.ruleId));
const retireSlot = (retireRules?: readonly string[]) =>
  ({
    kind: 'retireSignatureSlot',
    schemaVersion: 'northstar.signature-slot-retire/v1',
    fieldId: slotId,
    ...(retireRules && { retireRules }),
  }) as unknown as CustomizationPatch;
const closing = {
  kind: 'extendLifecycle',
  entity: order,
  states: [{ label: 'Closed' }, { label: 'Checked' }],
  transitions: [
    { label: 'Close', from: 'Accepted', to: 'Closed' },
    { label: 'Check', from: 'Quote', to: 'Checked' },
  ],
};

test('a signature slot alone changes nothing about editing (B1)', () => {
  assert.equal(
    editedIn(authored([unguarded])),
    null,
    'a slot froze the record',
  );
});

test('the waiting rule stops edits where its move lands, whichever came first', () => {
  for (const chain of [
    [whole],
    [unguarded, guard],
    // The stages came after the slot.
    [set(members[0]!, members[1]!, template, slot), set(members[2]!), guard],
  ] as unknown as CustomizationPatch[][])
    assert.deepEqual(
      editedIn(authored(chain)),
      states('quote', 'offered'),
      'the terms can change after the signed move',
    );
});

test('the limit goes when the slot and its rule are retired, and a rule left behind is refused', () => {
  const live = authored([whole]);
  const off = authored([whole, retireSlot(ruleIds(live))]);
  assert.equal(editedIn(off), null, 'the record stayed frozen');
  assert.deepEqual(ruleIds(off), []);
  assert.equal(
    refused(retireSlot() as unknown as Row, [whole]),
    'A move waits for the signature slot “Customer signature”; retire that rule in the same change.',
  );
  assert.equal(
    'message' in
      (compileDocuments(
        normalized([whole, retireSlot(ruleIds(live))]) as never,
      ) ?? {}),
    false,
  );
  assert.equal(
    refused(retireSlot([at('rule.other')]) as unknown as Row, [whole]),
    'Choose only rules on an action that wait for this signature slot.',
  );
  // The service names the rules itself, as it names the contact links.
  const slots = customizationTargets(live as never).signatureSlots ?? [];
  assert.deepEqual(
    draftSlotRetire(live, slots, slotId),
    retireSlot(ruleIds(live)),
  );
});

test('a state added after the signed one is fixed too; one added before it is not', () => {
  assert.deepEqual(
    editedIn(authored([whole, closing as unknown as CustomizationPatch])),
    states('quote', 'offered', 'checked'),
    'a later stage can still be edited',
  );
});

test('an edit rule the record has for another reason is kept', () => {
  const lines = {
    kind: 'addLineTable',
    entity: order,
    label: 'Lines',
    fields: [{ label: 'Description', type: 'text', required: true }],
  };
  const lined = [set(...members, lines, template, slot)];
  const only = states('quote');
  assert.deepEqual(editedIn(authored(lined)), only);
  const guarded = authored([...lined, guard as unknown as CustomizationPatch]);
  assert.deepEqual(editedIn(guarded), only);
  const off = retireSlot(ruleIds(guarded));
  assert.deepEqual(
    editedIn(authored([...lined, guard as unknown as CustomizationPatch, off])),
    only,
    'retiring a slot lifted another rule',
  );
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

test('a signed move cannot write values asked for with its approval', () => {
  const approval = (argumentFields?: readonly string[]) =>
    ({
      kind: 'requireApproval',
      entity: order,
      action: 'Accept',
      ...(argumentFields && { argumentFields }),
    }) as unknown as CustomizationPatch;
  const compiled = (chain: readonly CustomizationPatch[]) =>
    (compileDocuments(normalized(chain) as never) as { message?: string })
      .message ?? 'admitted';
  const asked = approval([at('field.custom_order_form_name')]);
  const sentence =
    /“Accept” waits for the signature “Customer signature”, so it cannot also change fields of the record/u;
  assert.match(compiled([whole, asked]), sentence);
  // The other order: the approval was there first.
  assert.match(
    compiled([unguarded, asked, guard as unknown as CustomizationPatch]),
    sentence,
  );
  // An approval that asks for no values stays allowed.
  assert.equal(compiled([whole, approval()]), 'admitted');
});

test('a signed move asks for no link either: it would be another version of the record', () => {
  const site = at('relation.custom_order_form_site');
  const before = set(
    {
      kind: 'addRecordType',
      label: 'Plot',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    ...members,
    {
      kind: 'addLink',
      entity: order,
      target: at('entity.custom_plot'),
      label: 'Site',
      required: false,
    },
    {
      kind: 'declareLinkLater',
      entity: order,
      links: [site],
      change: 'yes',
    },
    template,
    slot,
  );
  const asking = (mustFill: readonly string[]) =>
    ({
      kind: 'extendLifecycle',
      entity: order,
      states: [],
      transitions: [],
      asking: [
        {
          action: 'Accept',
          asks: [site],
          ...(mustFill.length && { mustFill }),
        },
      ],
    }) as unknown as CustomizationPatch;
  const signed = guard as unknown as CustomizationPatch;
  const compiled = (...chain: readonly CustomizationPatch[]) =>
    (compileDocuments(normalized(chain) as never) as { message?: string })
      .message ?? 'admitted';
  assert.equal(compiled(before, signed), 'admitted');
  for (const ask of [asking([]), asking([site])])
    for (const chain of [
      [before, signed, ask],
      [before, ask, signed],
    ])
      assert.match(
        compiled(...chain),
        /“Accept” waits for the signature “Customer signature”, so it cannot also change fields of the record/u,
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

const diffText = (
  from: readonly CustomizationPatch[],
  to: readonly CustomizationPatch[],
) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(from) as unknown as DiffDefinition,
    to: normalized(to) as unknown as DiffDefinition,
    storage: [],
  }).text;
const STOPS =
  'Order Form can no longer be edited while it is “Accepted”. That includes records already there. In its other stages, editing stays as it is.';

test('the reviewer reads what waits, for whom, and where edits stop', () => {
  const plain = [set(...members, template)];
  assert.doesNotMatch(diffText(plain, [unguarded]), /edited/u);
  const guarded = [unguarded, guard as unknown as CustomizationPatch];
  const text = diffText([unguarded], guarded);
  assert.ok(
    text.includes(
      'Accept and Accept at once on Order Form will be refused until “Customer signature” is signed by the customer on a document made from the record as it is then. A voided signature does not count. After a change to the record itself or to lines the document prints, or after another action on it, it must be signed again.',
    ),
    text,
  );
  assert.ok(text.includes(STOPS), 'the approver is not told edits stop');
  // A later stage says only what it adds.
  assert.match(
    diffText(guarded, [...guarded, closing as unknown as CustomizationPatch]),
    /Order Form can no longer be edited while it is “Closed”\./u,
    'the approver is not told of the later stage',
  );
  const off = diffText(guarded, [
    ...guarded,
    retireSlot(ruleIds(authored(guarded))),
  ]);
  assert.match(
    off,
    /“Accept” and “Accept at once” on Order Form no longer wait for “Customer signature”: a person can press them with no signature\./u,
  );
  assert.match(
    off,
    /Order Form can be edited again while it is “Accepted”\./u,
    'the approver is not told edits return',
  );
});

// BATCH-254: with APPROVAL-FORM-2 one action can wait for both.
test('the reviewer reads the order when one action waits for a signature and an approval', () => {
  const approval = { kind: 'requireApproval', entity: order, action: 'Accept' };
  const sentence =
    /Order Form "Accept": it waits for a signature and for an approval\. Get the signature first, then ask for the approval: a document made after the approval ends it/gu;
  const said = (from: readonly Row[], to: readonly Row[]) =>
    diffText([set(...from)], [set(...to)]).match(sentence)?.length ?? 0;
  const signed = [...members, template, slot, guard];
  const approved = [...members, approval, template, slot];
  assert.equal(
    said(signed, [...signed, approval]),
    1,
    'the approver is not told to sign before asking',
  );
  assert.equal(said(approved, [...approved, guard]), 1, 'signature rule added');
  assert.equal(said([...signed, approval], [...signed, approval]), 0);
  assert.equal(said(members, [...members, approval]), 0);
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
  assert.match(
    overview.html,
    /in which stages Order Form can then no longer be edited/u,
  );
  // The preview page names the stage, not only the reviewer's text.
  assert.equal(
    offers.guardMoves
      ?.find((t) => t.entityId === order)
      ?.moves.find((m) => m.operationId === accept)?.signedTerms,
    STOPS,
    'the preview does not say where edits stop',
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
  // The retire form says which actions stop waiting.
  assert.match(
    consentChangeForms(customizationTargets(authored([whole]) as never)),
    /“Accept” and “Accept at once” on Order Form no longer wait/u,
  );
});
