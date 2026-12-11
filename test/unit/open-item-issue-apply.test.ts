/**
 * ACCT-DOC-CORE: the declared issue-with-application and the declared stock
 * line, on the tenant-named fixture (fee notes, receipts; no first-party name).
 * Opt-in: a release without either declaration binds and floors exactly as
 * before, and a runtime below operation reader 109 refuses one that has it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  bindOpenItems,
  ISSUE_APPLY_OPERATION_READER,
  normalizeApplicationPackage,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../packages/canonical-model/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import type { PostgresCapabilityOperationExecutorContext } from '../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import type { RegisteredCapabilityOperationAuthorizationRequest } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  APPLY,
  compileOpenItems,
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

test('a runtime below reader 109 refuses the new contract by name', () => {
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

test('a release declaring only stock lines is refused by a runtime below reader 109', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    payable: true,
    stockLineMember: true,
  });
  const requirement = operationFloor(authored, bindings);
  assert.equal(
    requirement.minimumVersion,
    ISSUE_APPLY_OPERATION_READER,
    'a release declaring stock lines is served below reader 109',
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
