/**
 * ACCT-DOC-CORE: the declared issue-with-application and the declared stock
 * line, on the tenant-named fixture (fee notes, receipts; no first-party name).
 * Opt-in: a release without either declaration binds and floors exactly as
 * before, and a runtime below operation reader 113 refuses one that has it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  bindOpenItems,
  openItemPostingCatalogMatches,
  isOpenItemIssue,
  isOpenItemIssueApply,
  isOpenItemTargetIssue,
  ISSUE_APPLY_OPERATION_READER,
  MAPPED_POSTING_OPERATION_READER,
  TARGET_ISSUE_OPERATION_READER,
  normalizeApplicationPackage,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../packages/canonical-model/src/index.js';
import { documentPostingReleaseProblem } from '../../packages/compiler/src/document-posting-admission.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import type { PostgresCapabilityOperationExecutorContext } from '../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
  type RegisteredCapabilityOperationAuthorizationRequest,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  coversParty,
  appliedPaymentLines,
  appliedPaymentRows,
  openBalanceRows,
  paymentAmountFits,
  suggestedPaymentAmount,
  renderTargetIssueSourceChoice,
  targetIssueSourceChoices,
} from '../../apps/web/src/surface-runtime.js';
import {
  paymentUnapplyFor,
  type CompiledSurfaceDefinition,
} from '../../apps/web/src/surface-contract.js';
import {
  APPLY,
  APPLY_CREDIT,
  compileOpenItems,
  ISSUE_NOTE,
  UNAPPLY,
  UNAPPLY_CREDIT,
  ISSUE_APPLY_RECEIPT,
  ISSUE_RECEIPT,
  NOTE,
  NOTE_DELIVERY,
  NOTE_PART,
  NOTE_QUANTITY,
  NOTE_STOCK,
  RECEIPT,
  openItemAuthored,
  openItemCustomized,
  type Authored,
} from '../helpers/open-item-fixture.js';
import { unsupportedRuntimeCapability } from '../../packages/runtime/src/request-runtime-view.js';
import { sourceStateFieldId } from '../../packages/postgres-provider/src/docgen-bill.js';
import { engineTransitionMoves } from '../../packages/canonical-model/src/engine-transition-moves.js';

const bound = (authored: Authored) => {
  const result = bindOpenItems(normalizeApplicationPackage(authored));
  assert.equal(result.status, 'bound', JSON.stringify(result));
  return result.status === 'bound' ? result.binding : undefined!;
};
const refusal = (authored: Authored) => {
  const result = bindOpenItems(normalizeApplicationPackage(authored));
  assert.equal(result.status, 'refused');
  return result.status === 'refused' ? result : undefined!;
};
const operationFloor = (authored: Authored, bindings: readonly unknown[]) => {
  const compiled = compileOpenItems(authored, bindings);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  if (compiled.status !== 'compiled') return undefined!;
  return compiled.bundle.releaseManifest.projections.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!.requiredRuntimeCapability;
};

test('issue-with-application binds each leg as its capability’s own binding', () => {
  const { authored } = openItemAuthored({
    posting: true,
    issueWithApplication: true,
  });
  const binding = bound(authored);
  const combined = binding.operations.get(ISSUE_APPLY_RECEIPT);
  assert.equal(combined?.bindingVersion, 'openItem.issueApply/v1');
  if (combined?.bindingVersion !== 'openItem.issueApply/v1') return;
  assert.deepEqual(combined.issue, binding.operations.get(ISSUE_RECEIPT));
  const apply = binding.operations.get(APPLY);
  assert.ok(apply?.bindingVersion === 'openItem.apply/v1');
  assert.deepEqual(combined.apply, {
    bindingVersion: apply.bindingVersion,
    application: apply.application,
    source: apply.source,
    target: apply.target,
    sourceLedger: apply.sourceLedger,
    targetLedger: apply.targetLedger,
  });
});

test('a release declaring neither contract keeps its bindings and reader floor', () => {
  const plain = openItemAuthored({ posting: true });
  const combined = openItemAuthored({
    posting: true,
    issueWithApplication: true,
  });
  const before = bound(plain.authored);
  const after = bound(combined.authored);
  for (const [operationId, binding] of before.operations)
    assert.deepEqual(after.operations.get(operationId), binding, operationId);
  assert.ok(
    [...before.operations.values()].every(
      (binding) => binding.bindingVersion !== 'openItem.issueApply/v1',
    ),
  );
  const plainFloor = operationFloor(plain.authored, plain.bindings);
  assert.ok(plainFloor.minimumVersion < ISSUE_APPLY_OPERATION_READER);
  assert.equal(
    operationFloor(combined.authored, combined.bindings).minimumVersion,
    ISSUE_APPLY_OPERATION_READER,
  );
});

test('a runtime below reader 113 refuses the new contract by name', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    payable: true,
    stockLines: true,
  });
  const requirement = operationFloor(authored, bindings);
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const reader = (maximumSupportedVersion: number) => ({
    [family]: {
      capabilityId: requirement.capabilityId,
      maximumSupportedVersion,
    },
  });
  assert.match(
    unsupportedRuntimeCapability(
      family,
      requirement,
      reader(ISSUE_APPLY_OPERATION_READER - 1),
    ) ?? '',
    new RegExp(
      `requires version ${String(ISSUE_APPLY_OPERATION_READER)} and this runtime supports ${String(ISSUE_APPLY_OPERATION_READER - 1)}`,
      'u',
    ),
  );
  assert.equal(
    unsupportedRuntimeCapability(
      family,
      requirement,
      reader(ISSUE_APPLY_OPERATION_READER),
    ),
    null,
  );
});

test('the combined operation is its own person-confirmed issue operation', () => {
  const reuse = openItemAuthored({ posting: true, issueWithApplication: true });
  reuse.authored.openItemApplications[0].issueWithApplication = {
    operationId: ISSUE_RECEIPT,
  };
  assert.match(refusal(reuse.authored).message, /Issue with application/u);
  const unconfirmed = openItemAuthored({
    posting: true,
    issueWithApplication: true,
  });
  unconfirmed.authored.operations.find(
    (op: Authored) => op.operationId === ISSUE_APPLY_RECEIPT,
  ).confirmation = 'none';
  assert.equal(refusal(unconfirmed.authored).subjectId, ISSUE_APPLY_RECEIPT);
});

test('the stock line flag is a yes/no field of the item’s own lines', () => {
  const declared = openItemAuthored({
    posting: true,
    payable: true,
    stockLines: true,
  });
  const issue = bound(declared.authored).operations.get(
    `northstar.app:operation.custom_fee_note_action_issue`,
  );
  assert.ok(issue && 'item' in issue);
  assert.equal(issue.item.posting?.counterRole.stockLineFieldId, NOTE_STOCK);
  const wrong = openItemAuthored({ posting: true, payable: true });
  for (const rule of wrong.authored.openItemPostings)
    if (rule.openItemEntityId === NOTE)
      rule.counterRole = {
        ...rule.counterRole,
        stockLineFieldId: 'northstar.app:field.custom_fee_note_lines_item',
      };
  assert.match(refusal(wrong.authored).message, /stock line flag/u);
});

test('a Customize-built bill carries the same declared stock line', () => {
  // Declared by the Customize members (declareOpenItem, declareOpenItemPosting),
  // then the stock flag given as data: the posting plan reads it generically.
  const { authored } = openItemCustomized([
    {
      kind: 'addField',
      entity: 'northstar.app:entity.custom_fee_note_lines',
      field: { type: 'yesNo', label: 'Stock' },
    },
  ]);
  const notes = authored.openItems.find(
    (item: Authored) => item.entityId === NOTE,
  );
  notes.direction = 'payable';
  notes.documentDateFieldId =
    'northstar.app:field.custom_fee_note_document_date';
  authored.openItemPostings = [
    {
      id: 'northstar.app:posting.custom_fee_note',
      version: 1,
      openItemEntityId: NOTE,
      counterRole: {
        defaultRoleId: 'northstar.ledger:role.expense',
        allowedRoleIds: ['northstar.ledger:role.expense'],
        stockLineFieldId: NOTE_STOCK,
      },
    },
  ];
  for (const item of authored.openItems) item.direction = 'payable';
  const issue = bound(authored).operations.get(
    'northstar.app:operation.custom_fee_note_action_issue',
  );
  assert.ok(issue && 'item' in issue);
  assert.equal(issue.item.posting?.counterRole.stockLineFieldId, NOTE_STOCK);
});

test('stock lines bind as one member beside the flag: the lines’ item link, receipt link and quantity', () => {
  const declared = openItemAuthored({
    posting: true,
    payable: true,
    stockLines: true,
    stockLineMember: true,
  });
  const issue = bound(declared.authored).operations.get(
    'northstar.app:operation.custom_fee_note_action_issue',
  );
  assert.ok(issue && 'item' in issue);
  assert.deepEqual(issue.item.posting?.counterRole.stockLines, {
    itemFieldId: NOTE_PART,
    quantityFieldId: NOTE_QUANTITY,
    receiptLink: NOTE_DELIVERY,
  });
  assert.equal(issue.item.posting?.counterRole.stockLineFieldId, NOTE_STOCK);
  const wrong = (
    change: Partial<
      Record<'itemFieldId' | 'quantityFieldId' | 'receiptLink', string>
    >,
  ) => {
    const { authored } = openItemAuthored({
      posting: true,
      payable: true,
      stockLineMember: true,
    });
    for (const rule of authored.openItemPostings)
      if (rule.openItemEntityId === NOTE)
        rule.counterRole.stockLines = {
          ...rule.counterRole.stockLines,
          ...change,
        };
    return refusal(authored).message;
  };
  for (const change of [
    // The parent relation is not the line's own link.
    { itemFieldId: 'northstar.app:relation.custom_fee_note_lines_parent' },
    // The header's link, not the lines'.
    { receiptLink: 'northstar.app:relation.custom_fee_note_account' },
    { receiptLink: NOTE_PART },
    // A text field, not a stored decimal.
    { quantityFieldId: 'northstar.app:field.custom_fee_note_lines_item' },
  ])
    assert.match(
      wrong(change),
      /Stock lines name the item’s own lines’ item link, receipt link and stored quantity/u,
      JSON.stringify(change),
    );
});

test('a release declaring only stock lines is refused by a runtime below reader 113', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    payable: true,
    stockLineMember: true,
  });
  const requirement = operationFloor(authored, bindings);
  assert.equal(
    requirement.minimumVersion,
    ISSUE_APPLY_OPERATION_READER,
    'a release declaring stock lines is served below reader 113',
  );
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  assert.match(
    unsupportedRuntimeCapability(family, requirement, {
      [family]: {
        capabilityId: requirement.capabilityId,
        maximumSupportedVersion: ISSUE_APPLY_OPERATION_READER - 1,
      },
    }) ?? '',
    new RegExp(`requires version ${String(ISSUE_APPLY_OPERATION_READER)}`, 'u'),
  );
});

test('the run-time direction recheck covers the combined binding’s apply leg', async () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    issueWithApplication: true,
  });
  const compiled = compileOpenItems(authored, bindings);
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') return;
  const definition = projectionPayload<{
    operations: { operationId: string; openItem?: Record<string, unknown> }[];
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog).operations.find(
    (entry) => entry.operationId === ISSUE_APPLY_RECEIPT,
  )!;
  const binding = definition.openItem as {
    bindingVersion: string;
    issue: { bindingVersion: string };
    apply: { target: Record<string, unknown> };
  };
  assert.equal(binding.bindingVersion, 'openItem.issueApply/v1');
  const executor = OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES.find(
    (factory) => factory.capabilityId === OPEN_ITEM_ISSUE_CAPABILITY,
  )!.create({
    projection: () => ({
      payload: { kind: 'storageTargetPayload', entities: [], relations: [] },
    }),
  } as unknown as PostgresCapabilityOperationExecutorContext);
  const prepare = (openItem: unknown) =>
    executor
      .prepareAuthorization({
        definition: { ...definition, openItem },
        input: {
          recordId: randomUUID(),
          expectedRevision: 1,
          arguments: {
            total: '4',
            ...(binding.issue.bindingVersion === 'openItem.issue/v2' && {
              postingDigest: 'a'.repeat(64),
            }),
            application: { applicationId: randomUUID(), target: randomUUID() },
          },
        },
        readBackDefinition: {
          queryType: 'get',
          sourceEntityId: RECEIPT,
          legalEntityScope: {
            cardinality: 'exactlyOne',
            operand: { parameterId: 'northstar.app:parameter.scope' },
          },
        },
      } as unknown as RegisteredCapabilityOperationAuthorizationRequest)
      .then(
        () => 'authorized',
        (error: Error) => error.message,
      );
  // The untampered binding passes the recheck (and then needs a database).
  assert.notEqual(await prepare(binding), 'openItem.directionMismatch');
  assert.equal(
    await prepare({
      ...binding,
      apply: {
        ...binding.apply,
        target: { ...binding.apply.target, direction: 'payable' },
      },
    }),
    'openItem.directionMismatch',
    'a combined confirmation applied across directions at run time',
  );
});

// OPEN-ITEM-TARGET-CONTRACT-1: the receipt application issues its target
// (the fee note) with one named, already posted receipt applied to it.
const targetIssued = (options: Parameters<typeof openItemAuthored>[0] = {}) => {
  const fixture = openItemAuthored({ posting: true, ...options });
  fixture.authored.openItemApplications[0].targetIssue = {
    operationId: ISSUE_NOTE,
  };
  return fixture;
};

test('target issue replaces the target’s own issue with openItem.issueApply/v2', () => {
  const plain = bound(openItemAuthored({ posting: true }).authored);
  const binding = bound(targetIssued().authored);
  const combined = binding.operations.get(ISSUE_NOTE);
  assert.equal(combined?.bindingVersion, 'openItem.issueApply/v2');
  assert.ok(isOpenItemTargetIssue(combined));
  // A v1 guard never reads v2, and the target has no bare issue left.
  assert.equal(isOpenItemIssueApply(combined), false);
  assert.equal(isOpenItemIssue(combined), false);
  assert.deepEqual(combined.issue, plain.operations.get(ISSUE_NOTE));
  const apply = binding.operations.get(APPLY);
  assert.ok(apply?.bindingVersion === 'openItem.apply/v1');
  assert.equal(combined.applyOperationId, APPLY);
  assert.deepEqual(combined.apply, apply);
  assert.equal(combined.apply.target.entityId, NOTE);
  assert.equal(combined.issue.item.entityId, NOTE);
  // Every other operation keeps its binding exactly.
  for (const [operationId, before] of plain.operations)
    if (operationId !== ISSUE_NOTE)
      assert.deepEqual(
        binding.operations.get(operationId),
        before,
        operationId,
      );
  assert.equal(binding.operations.size, plain.operations.size);
  // v1 is untouched and never reads as v2.
  const v1 = bound(
    openItemAuthored({ posting: true, issueWithApplication: true }).authored,
  ).operations.get(ISSUE_APPLY_RECEIPT);
  assert.equal(v1?.bindingVersion, 'openItem.issueApply/v1');
  assert.equal(isOpenItemTargetIssue(v1), false);
});

test('an unposted definition refuses both a substituted target issue and a target declaration', () => {
  const plain = openItemAuthored({ posting: false }).authored;
  const model = normalizeApplicationPackage(plain);
  const operations = [...bound(plain).operations].map(
    ([operationId, openItem]) => ({ operationId, openItem }),
  );
  assert.ok(openItemPostingCatalogMatches(model, { operations }));
  const combined = bound(targetIssued().authored).operations.get(ISSUE_NOTE);
  assert.ok(isOpenItemTargetIssue(combined));
  const replaced = operations.map((op) =>
    op.operationId === ISSUE_NOTE ? { ...op, openItem: combined } : op,
  );
  assert.equal(replaced.filter((op) => op.openItem === combined).length, 1);
  assert.equal(
    openItemPostingCatalogMatches(model, { operations: replaced }),
    false,
    'admitted a posted target into an unposted catalog',
  );
  const declared = targetIssued({ posting: false }).authored;
  assert.equal(
    openItemPostingCatalogMatches(normalizeApplicationPackage(declared), {
      operations,
    }),
    false,
    'accepted a target declaration without posting rules',
  );
});

for (const [leg, id] of [
  ['issue', ISSUE_NOTE],
  ['application', APPLY],
] as const) {
  test(`target issue requires an unconditional ${leg} operation`, () => {
    const { authored } = targetIssued();
    const entry = authored.operations.find(
      (op: Authored) => op.operationId === id,
    );
    assert.ok(entry);
    entry.precondition = {
      kind: 'booleanPredicate',
      schemaVersion: 'v6',
      value: false,
    };
    assert.match(refusal(authored).message, /unconditional/u);
  });
}

test('the target and application retain their declared posting terms', () => {
  const { authored, bindings } = targetIssued();
  // The catalogue is compared whole here: with every part of the books placed.
  delete authored.placedThings;
  const compiled = compileOpenItems(authored, bindings);
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') return;
  const revision = normalizeApplicationPackage(authored);
  const operations = projectionPayload<{ operations: Authored[] }>(
    compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queries = projectionPayload<{ queries: Authored[] }>(
    compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const check = () =>
    documentPostingReleaseProblem(revision, operations, queries);
  assert.equal(check(), undefined);
  const issue = operations.operations.find(
    (op) => op.operationId === ISSUE_RECEIPT,
  );
  assert.ok(issue);
  const source = queries.queries.find(
    (q) => q.queryId === issue.readBackQueryId,
  );
  assert.ok(source);
  const original = source.permissionId;
  source.permissionId = 'different';
  assert.equal(
    check()?.reason,
    'catalog',
    'a changed credit read permission was accepted',
  );
  source.permissionId = original;
  const selections = source.selections;
  assert.ok(selections.length > 0);
  source.selections = selections.slice(1);
  assert.equal(
    check()?.reason,
    'catalog',
    'different credit selections were accepted',
  );
  source.selections = selections;
  queries.queries.push(source);
  assert.equal(
    check()?.reason,
    'catalog',
    'a duplicate credit read was accepted',
  );
  queries.queries.pop();
  const list = queries.queries.find(
    (q) => q.queryType === 'list' && q.sourceEntityId === RECEIPT,
  );
  assert.ok(list);
  const listPermission = list.permissionId;
  list.permissionId = 'different';
  assert.equal(
    check()?.reason,
    'catalog',
    'a changed credit list permission was accepted',
  );
  list.permissionId = listPermission;
  assert.equal(check(), undefined);
  for (const id of [APPLY, ISSUE_NOTE, ISSUE_RECEIPT]) {
    const entry = operations.operations.find((op) => op.operationId === id);
    assert.ok(entry);
    const permission = entry.permissionId;
    entry.permissionId = 'different';
    assert.equal(
      check()?.reason,
      'catalog',
      'a changed posting permission was accepted',
    );
    entry.permissionId = permission;
    const narrowed = Object.assign({}, revision, {
      operationRoleNarrowings: [{ operationId: id, roleKey: 'bookkeeper' }],
    });
    assert.equal(
      documentPostingReleaseProblem(narrowed, operations, queries)?.reason,
      'catalog',
      'a missing role exclusion was accepted',
    );
    entry.excludedRoleKeys = ['bookkeeper'];
    assert.equal(
      documentPostingReleaseProblem(narrowed, operations, queries),
      undefined,
    );
    delete entry.excludedRoleKeys;
  }
  assert.equal(check(), undefined);
});

test('target issue floors new releases at reader 126 and leaves others as they were', () => {
  const plain = openItemAuthored({ posting: true });
  const declared = targetIssued();
  const before = operationFloor(plain.authored, plain.bindings);
  assert.ok(before.minimumVersion < TARGET_ISSUE_OPERATION_READER);
  const requirement = operationFloor(declared.authored, declared.bindings);
  assert.equal(requirement.minimumVersion, TARGET_ISSUE_OPERATION_READER);
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const reader = (maximumSupportedVersion: number) => ({
    [family]: {
      capabilityId: requirement.capabilityId,
      maximumSupportedVersion,
    },
  });
  assert.match(
    unsupportedRuntimeCapability(
      family,
      requirement,
      reader(TARGET_ISSUE_OPERATION_READER - 1),
    ) ?? '',
    /requires version 126/u,
  );
});

test('target issue refuses every route that would post the target alone or uncorrectably', () => {
  const refusedWith = (
    fixture: ReturnType<typeof targetIssued>,
    pattern: RegExp,
    floor?: number,
  ) => {
    const result = bindOpenItems(
      normalizeApplicationPackage(fixture.authored),
      floor,
    );
    assert.equal(result.status, 'refused', String(pattern));
    if (result.status === 'refused') assert.match(result.message, pattern);
  };
  // Not the target's own issue: the source's issue, or the apply.
  for (const operationId of [ISSUE_RECEIPT, APPLY]) {
    const other = targetIssued();
    other.authored.openItemApplications[0].targetIssue = { operationId };
    refusedWith(other, /target type’s own issue operation/u);
  }
  // Both ends issued with the application.
  refusedWith(
    targetIssued({ issueWithApplication: true }),
    /either its source or its target/u,
  );
  // A second application issuing the same target.
  const twice = targetIssued();
  twice.authored.openItemApplications[1].targetIssue = {
    operationId: ISSUE_NOTE,
  };
  refusedWith(twice, /One application issues each target type/u);
  // A carry-in would post the target alone.
  refusedWith(targetIssued({ carryIn: true }), /no carry-in/u);
  // Both ends must post.
  refusedWith(
    targetIssued({ posting: ['receipt', 'credit_note'] }),
    /declare both posting rules/u,
  );
  refusedWith(
    targetIssued({ posting: ['fee_note', 'credit_note'] }),
    /declare both posting rules/u,
  );
  // A posting version without the posted issue binding.
  refusedWith(
    targetIssued(),
    /does not support target issue/u,
    MAPPED_POSTING_OPERATION_READER - 1,
  );
  // No unapply: a mistaken target could never be corrected.
  const uncorrectable = targetIssued();
  delete uncorrectable.authored.openItemApplications[0].unapplyOperationId;
  uncorrectable.authored.operations = uncorrectable.authored.operations.filter(
    (op: Authored) => op.operationId !== UNAPPLY,
  );
  refusedWith(uncorrectable, /unapply and the target’s void/u);
  // A second, bare issue operation on the target is never bound.
  const bare = targetIssued();
  bare.authored.operations.push({
    ...structuredClone(
      bare.authored.operations.find(
        (op: Authored) => op.operationId === ISSUE_NOTE,
      ),
    ),
    operationId: ISSUE_NOTE + '_again',
  });
  refusedWith(bare, /named by an open-item declaration/u);
  // An ordinary later application into the issued target stays its own.
  assert.equal(
    bound(targetIssued().authored).operations.get(APPLY_CREDIT)?.bindingVersion,
    'openItem.apply/v1',
  );
});

test('target issue records the target settled at issue and the source settled down', () => {
  const binding = bound(targetIssued().authored);
  const combined = binding.operations.get(ISSUE_NOTE);
  assert.ok(isOpenItemTargetIssue(combined));
  const moves = engineTransitionMoves({
    operations: [
      {
        operationId: ISSUE_NOTE,
        lifecycle: 'active',
        effect: {
          kind: 'registeredCapabilityEffect',
          capability: { targetId: OPEN_ITEM_ISSUE_CAPABILITY },
        },
        openItem: combined,
      },
    ],
  });
  const { target, source } = combined.apply;
  assert.deepEqual(
    moves.map((m) => [m.recordTypeId, m.from, m.to]),
    [
      [target.entityId, target.states.draft, target.states.settled],
      [source.entityId, source.states.open, source.states.partiallySettled],
      [source.entityId, source.states.open, source.states.settled],
      [source.entityId, source.states.partiallySettled, source.states.settled],
    ],
  );
});

// OPEN-ITEM-TARGET-CHOICE-1 fix: two credits with the same name are told
// apart by their visible issued number, never by a record ID; credits that
// stay identical are left out rather than offered as look-alikes.
test('a target issue offers same-named credits by their visible numbers', () => {
  const first = randomUUID();
  const second = randomUUID();
  const twinA = randomUUID();
  const twinB = randomUUID();
  const unnamed = randomUUID();
  const record = (
    recordId: string,
    name: string | null,
    number: string | null,
    shown = true,
  ) => ({
    recordId,
    values: {
      'demo:field.name': name,
      ...(shown ? { 'demo:field.number': number } : {}),
    },
  });
  const choices = targetIssueSourceChoices(
    [
      record(first, 'Deposit', 'CR-0001'),
      record(second, 'Deposit', 'CR-0002'),
      // Same name, number not visible to this person: indistinguishable.
      record(twinA, 'Advance', 'CR-0003', false),
      record(twinB, 'Advance', 'CR-0004', false),
      record(unnamed, null, null),
    ],
    'demo:field.name',
    'demo:field.number',
  );
  assert.deepEqual(
    choices.options.map((option) => option.label),
    ['Deposit · CR-0001', 'Deposit · CR-0002'],
  );
  assert.equal(choices.withheld, 3);
  for (const option of choices.options)
    assert.ok(!option.label.includes(option.recordId));

  // The second credit stays chosen when the picker is shown again.
  const page = renderTargetIssueSourceChoice(
    { label: 'Invoice detail' } as CompiledSurfaceDefinition,
    { label: 'Issue invoice', operationId: 'demo:operation.issue' },
    {
      operationId: 'demo:operation.untrusted',
      recordId: randomUUID(),
      idempotencyKey: randomUUID(),
      targetIssueSource: second,
    },
    '/surface?company=x',
    'Credit',
    choices,
    true,
    'That credit could not be read just now. Choose it again or choose another.',
  );
  assert.equal(page.statusCode, 200);
  assert.match(page.html, /name="operationId" value="demo:operation\.issue"/u);
  assert.ok(!page.html.includes('demo:operation.untrusted'));
  assert.deepEqual(
    [...page.html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/gu)].map(
      (match) => match[1],
    ),
    ['Review'],
    'credit selection offers review only',
  );
  assert.doesNotMatch(page.html, /name="confirmationGrant"/u);
  const radios = [
    ...page.html.matchAll(/<input type="radio"[^>]*>\s*([^<]*)</gu),
  ];
  assert.equal(radios.length, 2);
  const checked = radios.filter(([tag]) => tag.includes(' checked'));
  assert.equal(checked.length, 1);
  assert.ok(checked[0]![0].includes(`value="${second}"`));
  assert.equal(checked[0]![1]!.trim(), 'Deposit · CR-0002');
  assert.match(page.html, /role="alert">That credit could not be read/u);
  assert.match(page.html, /3 more are not listed/u);
  for (const hidden of [twinA, twinB, unnamed])
    assert.ok(!page.html.includes(hidden));
  // The visible text never carries a record ID.
  const text = page.html.replace(/<[^>]*>/gu, ' ');
  for (const id of [first, second]) assert.ok(!text.includes(id));
});

for (const [kind, first, second] of [
  ['direction override', 'Pay 12', 'Pay \u202e21\u202c'],
  ['letter case', 'Advance', 'ADVANCE'],
  ['zero width space', 'Advance', 'Ad\u200bvance'],
  ['repeated spaces', 'Advance Pay', 'Advance  Pay'],
  ['equivalent Unicode', 'Café', 'Cafe\u0301'],
] as const) {
  test(`credit choices with visually identical names withhold both IDs for ${kind}`, () => {
    const choices = targetIssueSourceChoices(
      [first, second].map((name) => ({
        recordId: randomUUID(),
        values: { 'demo:field.name': name },
      })),
      'demo:field.name',
      'demo:field.number',
    );
    assert.equal(choices.withheld, 2);
    assert.deepEqual(choices.options, []);
  });
}

test('an invisible name is never a credit choice', () => {
  const choices = targetIssueSourceChoices(
    [{ recordId: randomUUID(), values: { 'demo:field.name': '\u200b' } }],
    'demo:field.name',
    'demo:field.number',
  );
  assert.deepEqual(choices.options, []);
  assert.equal(choices.withheld, 1);
});

test('credit choices withhold duplicated references and keep unrelated ordinary names', () => {
  const repeated = randomUUID();
  const choices = targetIssueSourceChoices(
    ['First', 'Second', 'Stop', 'Post', 'Pay \u202e21\u202c'].map(
      (name, i) => ({
        recordId: i < 2 ? repeated : randomUUID(),
        values: { 'demo:field.name': name },
      }),
    ),
    'demo:field.name',
    'demo:field.number',
  );
  assert.deepEqual(
    choices.options.map(({ label }) => label),
    ['Post', 'Stop'],
  );
  assert.equal(choices.withheld, 3);
});

test('open balances show only current, distinct documents in the payment currency', () => {
  const apply = bound(
    openItemAuthored({ posting: true }).authored,
  ).operations.get(APPLY);
  assert.ok(apply?.bindingVersion === 'openItem.apply/v1');
  const item = apply.target;
  const row = (
    id: string,
    number: string,
    state = item.states.open,
    currency = 'CAD',
    amount = '32.47',
  ) => ({
    entityId: item.entityId,
    recordId: id,
    revision: 1,
    archived: false,
    values: {
      [item.numberFieldId]: number,
      [item.stateFieldId]: state,
      [item.currencyFieldId]: currency,
      [item.balanceFieldId]: amount,
    },
  });
  const visible = openBalanceRows(item, 'CAD', null, [
    row('keep', 'D-1'),
    row('also', 'D-2', item.states.partiallySettled),
    row('settled', 'D-3', item.states.settled),
    row('foreign', 'D-4', item.states.open, 'USD'),
    row('zero', 'D-5', item.states.open, 'CAD', '0.00'),
    row('hidden', ''),
    row('duplicate-a', 'D-7'),
    row('duplicate-b', 'D-7'),
    { ...row('old', 'D-8'), archived: true },
    row('void', 'D-9', item.states.void),
  ]);
  assert.deepEqual(visible, [
    { recordId: 'keep', label: 'D-1', balance: '32.47' },
    { recordId: 'also', label: 'D-2', balance: '32.47' },
  ]);
});

test('an open balance list requires a complete read and the exact party restriction', () => {
  const referenceScope = { relationId: 'party', recordId: 'chosen' };
  const page = {
    referenceScope,
    hasMore: false,
    nextCursor: null,
    pageOffset: 0,
    includeArchived: false,
  };
  assert.ok(coversParty(page, referenceScope));
  assert.equal(
    coversParty(
      {
        hasMore: false,
        nextCursor: null,
        pageOffset: 0,
        includeArchived: false,
      },
      referenceScope,
    ),
    false,
  );
  for (const changed of [
    { hasMore: true },
    { nextCursor: 'next' },
    { pageOffset: 1 },
    { includeArchived: true },

    { referenceScope: { ...referenceScope, recordId: 'other' } },
    { referenceScope: { ...referenceScope, relationId: 'other' } },
  ])
    assert.equal(coversParty({ ...page, ...changed }, referenceScope), false);
});

test('payment review compares both residuals exactly without rounding', () => {
  assert.ok(paymentAmountFits('19.99', '32.47', '20', 2));
  assert.ok(paymentAmountFits('20', '20.00', '32.47', 2));
  assert.ok(paymentAmountFits('1', '2', '1', 0));
  assert.ok(paymentAmountFits('0.000000000000000001', '1', '1', 18));
  assert.ok(
    !paymentAmountFits(
      '9007199254740992.01',
      '9007199254740992.00',
      '9007199254740993.00',
      2,
    ),
  );
  assert.ok(!paymentAmountFits('20.01', '32.47', '20', 2));
  assert.ok(!paymentAmountFits('20.01', '20', '32.47', 2));
  for (const amount of [
    '0',
    '0.00',
    '-1',
    '2e0',
    '2.001',
    '01',
    '1,00',
    ' 1',
    '1.',
    'NaN',
    '',
    '100000000000000000000',
  ])
    assert.ok(!paymentAmountFits(amount, '20', '32.47', 2), amount);
});

test('applied amounts require the full payment and readable matching documents', () => {
  const item = bound(
    openItemAuthored({ posting: true }).authored,
  ).operations.get(APPLY);
  assert.ok(item?.bindingVersion === 'openItem.apply/v1');
  const { application, target } = item;
  const document = (recordId: string, number: string, currency = 'CAD') => ({
    recordId,
    revision: 1,
    archived: false,
    entityId: target.entityId,
    values: {
      [target.currencyFieldId]: currency,
      [target.numberFieldId]: number,
    },
  });
  const line = (
    recordId: string,
    amount: string,
    id = 'a',
    label: string | null = 'A',
  ) => ({
    recordId,
    revision: 1,
    archived: false,
    entityId: application.entityId,
    values: { [application.amountFieldId]: amount },
    relationLabels: { [application.targetRelationId]: { recordId: id, label } },
  });
  const docs = [document('a', 'A'), document('b', 'B')];
  const first = line('one', '12.34');
  const second = line('two', '20.13', 'b', 'B');
  const read = (rows: ReturnType<typeof line>[], visible = docs) =>
    appliedPaymentRows(item, '32.47', 'CAD', visible, rows);
  assert.deepEqual(read([first, second]), [
    { number: 'A', amount: '12.34' },
    { number: 'B', amount: '20.13' },
  ]);
  assert.equal(read([first, line('two', '20.13')])?.length, 2);
  for (const rows of [
    [],
    [first],
    [first, { ...second, archived: true }],
    [first, { ...second, recordId: 'one' }],
    [line('one', '32.47', 'a', null)],
    [line('one', '32.47', 'a', 'B')],
    [line('one', '32.47001')],
    [line('one', '32.47'), line('two', '0')],
    [line('one', '32.47', 'other')],
    [{ ...line('one', '32.47'), entityId: target.entityId }],
  ])
    assert.equal(read(rows), null);
  for (const visible of [
    [],
    [document('a', 'A', 'USD')],
    [{ ...docs[0]!, archived: true }],
  ])
    assert.equal(read([line('one', '32.47')], visible), null);
  assert.equal(
    read(
      [first, line('two', '20.13', 'b', 'A')],
      [docs[0]!, document('b', 'A')],
    ),
    null,
  );
});

/**
 * BUILDER-UNAPPLY-FORM-1: which released unapply a payment's applied amounts
 * may offer, and the verified rows it may release. The catalog is the
 * compiled operation catalog of the open-item fixture, parsed as a request
 * reads it.
 */
type Definition = RegisteredOperationDefinition & { openItem?: Authored };

function catalogOf(fixture: ReturnType<typeof openItemAuthored>) {
  const compiled = compileOpenItems(fixture.authored, fixture.bindings);
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') throw new Error('unreachable');
  return parsePinnedOperationCatalog(
    projectionPayload(compiled, PROJECTION_FAMILY_IDS.operationCatalog),
  ) as readonly Definition[];
}

function applyOf(catalog: readonly Definition[], operationId: string) {
  const item = catalog.find((op) => op.operationId === operationId)?.openItem;
  assert.equal(item?.bindingVersion, 'openItem.apply/v1');
  return item as Parameters<typeof paymentUnapplyFor>[1];
}

/** The application types a target issue writes, as the binding reads them. */
function pairedOf(catalog: readonly Definition[]) {
  return new Set(
    catalog.flatMap((op) =>
      op.lifecycle === 'active' &&
      op.openItem &&
      isOpenItemTargetIssue(op.openItem as never)
        ? [
            (op.openItem as { apply: { application: { entityId: string } } })
              .apply.application.entityId,
          ]
        : [],
    ),
  );
}

const unapplyId = (result: ReturnType<typeof paymentUnapplyFor>) =>
  result.unapply?.definition.operationId ?? null;

test('each payment application offers its own unapply only', () => {
  const catalog = catalogOf(openItemAuthored({ posting: true }));
  const none = new Set<string>();
  const receipt = paymentUnapplyFor(catalog, applyOf(catalog, APPLY), none);
  assert.equal(unapplyId(receipt), UNAPPLY);
  assert.equal(receipt.unapply?.item.bindingVersion, 'openItem.unapply/v1');
  const apply = applyOf(catalog, APPLY);
  assert.deepEqual(
    [
      receipt.unapply?.item.application,
      receipt.unapply?.item.source,
      receipt.unapply?.item.target,
    ],
    [apply.application, apply.source, apply.target],
  );
  assert.equal(
    unapplyId(paymentUnapplyFor(catalog, applyOf(catalog, APPLY_CREDIT), none)),
    UNAPPLY_CREDIT,
  );
});

test('a conditional, unconfirmed, retired or repeated unapply is not offered', () => {
  const catalog = catalogOf(openItemAuthored({ posting: true }));
  const apply = applyOf(catalog, APPLY);
  const none = new Set<string>();
  const changed = (change: (op: Definition) => Definition) =>
    catalog.map((op) => (op.operationId === UNAPPLY ? change(op) : op));
  for (const variant of [
    changed((op) => ({
      ...op,
      precondition: {
        kind: 'booleanPredicate',
        schemaVersion: 'v6',
        value: false,
      } as never,
    })),
    changed((op) => ({ ...op, confirmation: 'none' as never })),
    changed((op) => ({ ...op, lifecycle: 'retired' as never })),
    [
      ...catalog,
      {
        ...catalog.find((op) => op.operationId === UNAPPLY)!,
        operationId: UNAPPLY + '_again',
      },
    ],
    catalog.filter((op) => op.operationId !== UNAPPLY),
  ])
    assert.deepEqual(paymentUnapplyFor(variant, apply, none), {});
  // Another application's unapply never stands in for this one.
  assert.deepEqual(
    paymentUnapplyFor(
      catalog.filter((op) => op.operationId !== UNAPPLY),
      apply,
      none,
    ),
    {},
  );
});

test('an application a target issue writes offers no unapply on the payment', () => {
  const fixture = openItemAuthored({ posting: true });
  fixture.authored.openItemApplications[0].targetIssue = {
    operationId: ISSUE_NOTE,
  };
  const catalog = catalogOf(fixture);
  const paired = pairedOf(catalog);
  assert.equal(paired.size, 1);
  const apply = applyOf(catalog, APPLY);
  assert.ok(paired.has(apply.application.entityId));
  assert.deepEqual(paymentUnapplyFor(catalog, apply, paired), {});
  // The other application keeps its own correction.
  assert.equal(
    unapplyId(
      paymentUnapplyFor(catalog, applyOf(catalog, APPLY_CREDIT), paired),
    ),
    UNAPPLY_CREDIT,
  );
});

test('only verified applied rows carry the application they would release', () => {
  const catalog = catalogOf(openItemAuthored({ posting: true }));
  const item = applyOf(catalog, APPLY);
  const { application, target } = item;
  const document = (recordId: string, number: string) => ({
    recordId,
    revision: 1,
    archived: false,
    entityId: target.entityId,
    values: {
      [target.currencyFieldId]: 'CAD',
      [target.numberFieldId]: number,
    },
  });
  const line = (
    recordId: string,
    amount: string,
    id: string,
    label: string,
  ) => ({
    recordId,
    revision: 1,
    archived: false,
    entityId: application.entityId,
    values: { [application.amountFieldId]: amount },
    relationLabels: { [application.targetRelationId]: { recordId: id, label } },
  });
  const docs = [document('a', 'A'), document('b', 'B')];
  const rows = [line('one', '12.34', 'a', 'A'), line('two', '20.13', 'b', 'B')];
  assert.deepEqual(
    appliedPaymentLines(item, '32.47', 'CAD', docs as never, rows as never),
    [
      { recordId: 'one', number: 'A', amount: '12.34' },
      { recordId: 'two', number: 'B', amount: '20.13' },
    ],
  );
  // The shown rows are unchanged.
  assert.deepEqual(
    appliedPaymentRows(item, '32.47', 'CAD', docs as never, rows as never),
    [
      { number: 'A', amount: '12.34' },
      { number: 'B', amount: '20.13' },
    ],
  );
  // A partial list offers nothing to release.
  assert.equal(
    appliedPaymentLines(
      item,
      '32.47',
      'CAD',
      docs as never,
      [rows[0]] as never,
    ),
    null,
  );
});

// NEXT-STEP-1: a button that is offered in some stages alone asks for the stage
// field of its record. Nobody moves an open item by hand, so no ordinary move
// names that field; the engine's own moves do.
test('the stage of a type that an engine alone moves is found for a button on it', () => {
  const { authored, bindings } = openItemAuthored({ posting: true });
  const compiled = compileOpenItems(authored, bindings);
  assert.equal(compiled.status, 'compiled');
  if (compiled.status !== 'compiled') return;
  const payload = projectionPayload<{ operations: Authored[] }>(
    compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const ownMoves = parsePinnedOperationCatalog(payload).filter(
    ({ effect }) =>
      effect.kind === 'transitionStateEffect' &&
      effect.entity.targetId === NOTE,
  );
  assert.deepEqual(ownMoves, [], 'this type has no move of its own');
  const issue = bound(authored).operations.get(ISSUE_NOTE);
  assert.ok(isOpenItemIssue(issue));
  assert.equal(
    sourceStateFieldId(payload, NOTE),
    issue.item.stateFieldId,
    'the stage of an open item was not found',
  );
  assert.equal(sourceStateFieldId(payload, `${NOTE}_nobody_made`), undefined);
});

test('APP-QUALITY-1: payment suggestion uses exact matching available and document units', () => {
  assert.equal(suggestedPaymentAmount('50.00', '50.01', 2), '50.00');
  assert.equal(suggestedPaymentAmount('100.00', '13.02', 2), '13.02');
  assert.equal(
    suggestedPaymentAmount('9007199254740993.01', '9007199254740993.00', 2),
    '9007199254740993.00',
  );
  assert.equal(suggestedPaymentAmount('0.00', '5.00', 2), null);
  assert.equal(suggestedPaymentAmount('5.00', '0.00', 2), null);
  assert.equal(suggestedPaymentAmount('5.001', '10.00', 2), null);
});
