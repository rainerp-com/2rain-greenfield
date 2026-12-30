"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ACCT-DOC-CORE: the declared issue-with-application and the declared stock
 * line, on the tenant-named fixture (fee notes, receipts; no first-party name).
 * Opt-in: a release without either declaration binds and floors exactly as
 * before, and a runtime below operation reader 113 refuses one that has it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_admission_js_1 = require("../../packages/compiler/src/document-posting-admission.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const engine_transition_moves_js_1 = require("../../packages/canonical-model/src/engine-transition-moves.js");
const bound = (authored) => {
    const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.equal(result.status, 'bound', JSON.stringify(result));
    return result.status === 'bound' ? result.binding : undefined;
};
const refusal = (authored) => {
    const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.equal(result.status, 'refused');
    return result.status === 'refused' ? result : undefined;
};
const operationFloor = (authored, bindings) => {
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    if (compiled.status !== 'compiled')
        return undefined;
    return compiled.bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).requiredRuntimeCapability;
};
(0, node_test_1.default)('issue-with-application binds each leg as its capability’s own binding', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        issueWithApplication: true,
    });
    const binding = bound(authored);
    const combined = binding.operations.get(open_item_fixture_js_1.ISSUE_APPLY_RECEIPT);
    strict_1.default.equal(combined?.bindingVersion, 'openItem.issueApply/v1');
    if (combined?.bindingVersion !== 'openItem.issueApply/v1')
        return;
    strict_1.default.deepEqual(combined.issue, binding.operations.get(open_item_fixture_js_1.ISSUE_RECEIPT));
    const apply = binding.operations.get(open_item_fixture_js_1.APPLY);
    strict_1.default.ok(apply?.bindingVersion === 'openItem.apply/v1');
    strict_1.default.deepEqual(combined.apply, {
        bindingVersion: apply.bindingVersion,
        application: apply.application,
        source: apply.source,
        target: apply.target,
        sourceLedger: apply.sourceLedger,
        targetLedger: apply.targetLedger,
    });
});
(0, node_test_1.default)('a release declaring neither contract keeps its bindings and reader floor', () => {
    const plain = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    const combined = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        issueWithApplication: true,
    });
    const before = bound(plain.authored);
    const after = bound(combined.authored);
    for (const [operationId, binding] of before.operations)
        strict_1.default.deepEqual(after.operations.get(operationId), binding, operationId);
    strict_1.default.ok([...before.operations.values()].every((binding) => binding.bindingVersion !== 'openItem.issueApply/v1'));
    const plainFloor = operationFloor(plain.authored, plain.bindings);
    strict_1.default.ok(plainFloor.minimumVersion < index_js_1.ISSUE_APPLY_OPERATION_READER);
    strict_1.default.equal(operationFloor(combined.authored, combined.bindings).minimumVersion, index_js_1.ISSUE_APPLY_OPERATION_READER);
});
(0, node_test_1.default)('a runtime below reader 113 refuses the new contract by name', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        payable: true,
        stockLines: true,
    });
    const requirement = operationFloor(authored, bindings);
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const reader = (maximumSupportedVersion) => ({
        [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion,
        },
    });
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, reader(index_js_1.ISSUE_APPLY_OPERATION_READER - 1)) ?? '', new RegExp(`requires version ${String(index_js_1.ISSUE_APPLY_OPERATION_READER)} and this runtime supports ${String(index_js_1.ISSUE_APPLY_OPERATION_READER - 1)}`, 'u'));
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, reader(index_js_1.ISSUE_APPLY_OPERATION_READER)), null);
});
(0, node_test_1.default)('the combined operation is its own person-confirmed issue operation', () => {
    const reuse = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, issueWithApplication: true });
    reuse.authored.openItemApplications[0].issueWithApplication = {
        operationId: open_item_fixture_js_1.ISSUE_RECEIPT,
    };
    strict_1.default.match(refusal(reuse.authored).message, /Issue with application/u);
    const unconfirmed = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        issueWithApplication: true,
    });
    unconfirmed.authored.operations.find((op) => op.operationId === open_item_fixture_js_1.ISSUE_APPLY_RECEIPT).confirmation = 'none';
    strict_1.default.equal(refusal(unconfirmed.authored).subjectId, open_item_fixture_js_1.ISSUE_APPLY_RECEIPT);
});
(0, node_test_1.default)('the stock line flag is a yes/no field of the item’s own lines', () => {
    const declared = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        payable: true,
        stockLines: true,
    });
    const issue = bound(declared.authored).operations.get(`northstar.app:operation.custom_fee_note_action_issue`);
    strict_1.default.ok(issue && 'item' in issue);
    strict_1.default.equal(issue.item.posting?.counterRole.stockLineFieldId, open_item_fixture_js_1.NOTE_STOCK);
    const wrong = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, payable: true });
    for (const rule of wrong.authored.openItemPostings)
        if (rule.openItemEntityId === open_item_fixture_js_1.NOTE)
            rule.counterRole = {
                ...rule.counterRole,
                stockLineFieldId: 'northstar.app:field.custom_fee_note_lines_item',
            };
    strict_1.default.match(refusal(wrong.authored).message, /stock line flag/u);
});
(0, node_test_1.default)('a Customize-built bill carries the same declared stock line', () => {
    // Declared by the Customize members (declareOpenItem, declareOpenItemPosting),
    // then the stock flag given as data: the posting plan reads it generically.
    const { authored } = (0, open_item_fixture_js_1.openItemCustomized)([
        {
            kind: 'addField',
            entity: 'northstar.app:entity.custom_fee_note_lines',
            field: { type: 'yesNo', label: 'Stock' },
        },
    ]);
    const notes = authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE);
    notes.direction = 'payable';
    notes.documentDateFieldId =
        'northstar.app:field.custom_fee_note_document_date';
    authored.openItemPostings = [
        {
            id: 'northstar.app:posting.custom_fee_note',
            version: 1,
            openItemEntityId: open_item_fixture_js_1.NOTE,
            counterRole: {
                defaultRoleId: 'northstar.ledger:role.expense',
                allowedRoleIds: ['northstar.ledger:role.expense'],
                stockLineFieldId: open_item_fixture_js_1.NOTE_STOCK,
            },
        },
    ];
    for (const item of authored.openItems)
        item.direction = 'payable';
    const issue = bound(authored).operations.get('northstar.app:operation.custom_fee_note_action_issue');
    strict_1.default.ok(issue && 'item' in issue);
    strict_1.default.equal(issue.item.posting?.counterRole.stockLineFieldId, open_item_fixture_js_1.NOTE_STOCK);
});
(0, node_test_1.default)('stock lines bind as one member beside the flag: the lines’ item link, receipt link and quantity', () => {
    const declared = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        payable: true,
        stockLines: true,
        stockLineMember: true,
    });
    const issue = bound(declared.authored).operations.get('northstar.app:operation.custom_fee_note_action_issue');
    strict_1.default.ok(issue && 'item' in issue);
    strict_1.default.deepEqual(issue.item.posting?.counterRole.stockLines, {
        itemFieldId: open_item_fixture_js_1.NOTE_PART,
        quantityFieldId: open_item_fixture_js_1.NOTE_QUANTITY,
        receiptLink: open_item_fixture_js_1.NOTE_DELIVERY,
    });
    strict_1.default.equal(issue.item.posting?.counterRole.stockLineFieldId, open_item_fixture_js_1.NOTE_STOCK);
    const wrong = (change) => {
        const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({
            posting: true,
            payable: true,
            stockLineMember: true,
        });
        for (const rule of authored.openItemPostings)
            if (rule.openItemEntityId === open_item_fixture_js_1.NOTE)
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
        { receiptLink: open_item_fixture_js_1.NOTE_PART },
        // A text field, not a stored decimal.
        { quantityFieldId: 'northstar.app:field.custom_fee_note_lines_item' },
    ])
        strict_1.default.match(wrong(change), /Stock lines name the item’s own lines’ item link, receipt link and stored quantity/u, JSON.stringify(change));
});
(0, node_test_1.default)('a release declaring only stock lines is refused by a runtime below reader 113', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        payable: true,
        stockLineMember: true,
    });
    const requirement = operationFloor(authored, bindings);
    strict_1.default.equal(requirement.minimumVersion, index_js_1.ISSUE_APPLY_OPERATION_READER, 'a release declaring stock lines is served below reader 113');
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, {
        [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion: index_js_1.ISSUE_APPLY_OPERATION_READER - 1,
        },
    }) ?? '', new RegExp(`requires version ${String(index_js_1.ISSUE_APPLY_OPERATION_READER)}`, 'u'));
});
(0, node_test_1.default)('the run-time direction recheck covers the combined binding’s apply leg', async () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        issueWithApplication: true,
    });
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.equal(compiled.status, 'compiled');
    if (compiled.status !== 'compiled')
        return;
    const definition = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations.find((entry) => entry.operationId === open_item_fixture_js_1.ISSUE_APPLY_RECEIPT);
    const binding = definition.openItem;
    strict_1.default.equal(binding.bindingVersion, 'openItem.issueApply/v1');
    const executor = open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES.find((factory) => factory.capabilityId === index_js_1.OPEN_ITEM_ISSUE_CAPABILITY).create({
        projection: () => ({
            payload: { kind: 'storageTargetPayload', entities: [], relations: [] },
        }),
    });
    const prepare = (openItem) => executor
        .prepareAuthorization({
        definition: { ...definition, openItem },
        input: {
            recordId: (0, node_crypto_1.randomUUID)(),
            expectedRevision: 1,
            arguments: {
                total: '4',
                ...(binding.issue.bindingVersion === 'openItem.issue/v2' && {
                    postingDigest: 'a'.repeat(64),
                }),
                application: { applicationId: (0, node_crypto_1.randomUUID)(), target: (0, node_crypto_1.randomUUID)() },
            },
        },
        readBackDefinition: {
            queryType: 'get',
            sourceEntityId: open_item_fixture_js_1.RECEIPT,
            legalEntityScope: {
                cardinality: 'exactlyOne',
                operand: { parameterId: 'northstar.app:parameter.scope' },
            },
        },
    })
        .then(() => 'authorized', (error) => error.message);
    // The untampered binding passes the recheck (and then needs a database).
    strict_1.default.notEqual(await prepare(binding), 'openItem.directionMismatch');
    strict_1.default.equal(await prepare({
        ...binding,
        apply: {
            ...binding.apply,
            target: { ...binding.apply.target, direction: 'payable' },
        },
    }), 'openItem.directionMismatch', 'a combined confirmation applied across directions at run time');
});
// OPEN-ITEM-TARGET-CONTRACT-1: the receipt application issues its target
// (the fee note) with one named, already posted receipt applied to it.
const targetIssued = (options = {}) => {
    const fixture = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, ...options });
    fixture.authored.openItemApplications[0].targetIssue = {
        operationId: open_item_fixture_js_1.ISSUE_NOTE,
    };
    return fixture;
};
(0, node_test_1.default)('target issue replaces the target’s own issue with openItem.issueApply/v2', () => {
    const plain = bound((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }).authored);
    const binding = bound(targetIssued().authored);
    const combined = binding.operations.get(open_item_fixture_js_1.ISSUE_NOTE);
    strict_1.default.equal(combined?.bindingVersion, 'openItem.issueApply/v2');
    strict_1.default.ok((0, index_js_1.isOpenItemTargetIssue)(combined));
    // A v1 guard never reads v2, and the target has no bare issue left.
    strict_1.default.equal((0, index_js_1.isOpenItemIssueApply)(combined), false);
    strict_1.default.equal((0, index_js_1.isOpenItemIssue)(combined), false);
    strict_1.default.deepEqual(combined.issue, plain.operations.get(open_item_fixture_js_1.ISSUE_NOTE));
    const apply = binding.operations.get(open_item_fixture_js_1.APPLY);
    strict_1.default.ok(apply?.bindingVersion === 'openItem.apply/v1');
    strict_1.default.equal(combined.applyOperationId, open_item_fixture_js_1.APPLY);
    strict_1.default.deepEqual(combined.apply, apply);
    strict_1.default.equal(combined.apply.target.entityId, open_item_fixture_js_1.NOTE);
    strict_1.default.equal(combined.issue.item.entityId, open_item_fixture_js_1.NOTE);
    // Every other operation keeps its binding exactly.
    for (const [operationId, before] of plain.operations)
        if (operationId !== open_item_fixture_js_1.ISSUE_NOTE)
            strict_1.default.deepEqual(binding.operations.get(operationId), before, operationId);
    strict_1.default.equal(binding.operations.size, plain.operations.size);
    // v1 is untouched and never reads as v2.
    const v1 = bound((0, open_item_fixture_js_1.openItemAuthored)({ posting: true, issueWithApplication: true }).authored).operations.get(open_item_fixture_js_1.ISSUE_APPLY_RECEIPT);
    strict_1.default.equal(v1?.bindingVersion, 'openItem.issueApply/v1');
    strict_1.default.equal((0, index_js_1.isOpenItemTargetIssue)(v1), false);
});
(0, node_test_1.default)('an unposted definition refuses both a substituted target issue and a target declaration', () => {
    const plain = (0, open_item_fixture_js_1.openItemAuthored)({ posting: false }).authored;
    const model = (0, index_js_1.normalizeApplicationPackage)(plain);
    const operations = [...bound(plain).operations].map(([operationId, openItem]) => ({ operationId, openItem }));
    strict_1.default.ok((0, index_js_1.openItemPostingCatalogMatches)(model, { operations }));
    const combined = bound(targetIssued().authored).operations.get(open_item_fixture_js_1.ISSUE_NOTE);
    strict_1.default.ok((0, index_js_1.isOpenItemTargetIssue)(combined));
    const replaced = operations.map((op) => op.operationId === open_item_fixture_js_1.ISSUE_NOTE ? { ...op, openItem: combined } : op);
    strict_1.default.equal(replaced.filter((op) => op.openItem === combined).length, 1);
    strict_1.default.equal((0, index_js_1.openItemPostingCatalogMatches)(model, { operations: replaced }), false, 'admitted a posted target into an unposted catalog');
    const declared = targetIssued({ posting: false }).authored;
    strict_1.default.equal((0, index_js_1.openItemPostingCatalogMatches)((0, index_js_1.normalizeApplicationPackage)(declared), {
        operations,
    }), false, 'accepted a target declaration without posting rules');
});
for (const [leg, id] of [
    ['issue', open_item_fixture_js_1.ISSUE_NOTE],
    ['application', open_item_fixture_js_1.APPLY],
]) {
    (0, node_test_1.default)(`target issue requires an unconditional ${leg} operation`, () => {
        const { authored } = targetIssued();
        const entry = authored.operations.find((op) => op.operationId === id);
        strict_1.default.ok(entry);
        entry.precondition = {
            kind: 'booleanPredicate',
            schemaVersion: 'v6',
            value: false,
        };
        strict_1.default.match(refusal(authored).message, /unconditional/u);
    });
}
(0, node_test_1.default)('the target and application retain their declared posting terms', () => {
    const { authored, bindings } = targetIssued();
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.equal(compiled.status, 'compiled');
    if (compiled.status !== 'compiled')
        return;
    const revision = (0, index_js_1.normalizeApplicationPackage)(authored);
    const operations = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const check = () => (0, document_posting_admission_js_1.documentPostingReleaseProblem)(revision, operations, queries);
    strict_1.default.equal(check(), undefined);
    const issue = operations.operations.find((op) => op.operationId === open_item_fixture_js_1.ISSUE_RECEIPT);
    strict_1.default.ok(issue);
    const source = queries.queries.find((q) => q.queryId === issue.readBackQueryId);
    strict_1.default.ok(source);
    const original = source.permissionId;
    source.permissionId = 'different';
    strict_1.default.equal(check()?.reason, 'catalog', 'a changed credit read permission was accepted');
    source.permissionId = original;
    const selections = source.selections;
    strict_1.default.ok(selections.length > 0);
    source.selections = selections.slice(1);
    strict_1.default.equal(check()?.reason, 'catalog', 'different credit selections were accepted');
    source.selections = selections;
    queries.queries.push(source);
    strict_1.default.equal(check()?.reason, 'catalog', 'a duplicate credit read was accepted');
    queries.queries.pop();
    const list = queries.queries.find((q) => q.queryType === 'list' && q.sourceEntityId === open_item_fixture_js_1.RECEIPT);
    strict_1.default.ok(list);
    const listPermission = list.permissionId;
    list.permissionId = 'different';
    strict_1.default.equal(check()?.reason, 'catalog', 'a changed credit list permission was accepted');
    list.permissionId = listPermission;
    strict_1.default.equal(check(), undefined);
    for (const id of [open_item_fixture_js_1.APPLY, open_item_fixture_js_1.ISSUE_NOTE, open_item_fixture_js_1.ISSUE_RECEIPT]) {
        const entry = operations.operations.find((op) => op.operationId === id);
        strict_1.default.ok(entry);
        const permission = entry.permissionId;
        entry.permissionId = 'different';
        strict_1.default.equal(check()?.reason, 'catalog', 'a changed posting permission was accepted');
        entry.permissionId = permission;
        const narrowed = Object.assign({}, revision, {
            operationRoleNarrowings: [{ operationId: id, roleKey: 'bookkeeper' }],
        });
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(narrowed, operations, queries)?.reason, 'catalog', 'a missing role exclusion was accepted');
        entry.excludedRoleKeys = ['bookkeeper'];
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(narrowed, operations, queries), undefined);
        delete entry.excludedRoleKeys;
    }
    strict_1.default.equal(check(), undefined);
});
(0, node_test_1.default)('target issue floors new releases at reader 126 and leaves others as they were', () => {
    const plain = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    const declared = targetIssued();
    const before = operationFloor(plain.authored, plain.bindings);
    strict_1.default.ok(before.minimumVersion < index_js_1.TARGET_ISSUE_OPERATION_READER);
    const requirement = operationFloor(declared.authored, declared.bindings);
    strict_1.default.equal(requirement.minimumVersion, index_js_1.TARGET_ISSUE_OPERATION_READER);
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const reader = (maximumSupportedVersion) => ({
        [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion,
        },
    });
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, reader(index_js_1.TARGET_ISSUE_OPERATION_READER - 1)) ?? '', /requires version 126/u);
});
(0, node_test_1.default)('target issue refuses every route that would post the target alone or uncorrectably', () => {
    const refusedWith = (fixture, pattern, floor) => {
        const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(fixture.authored), floor);
        strict_1.default.equal(result.status, 'refused', String(pattern));
        if (result.status === 'refused')
            strict_1.default.match(result.message, pattern);
    };
    // Not the target's own issue: the source's issue, or the apply.
    for (const operationId of [open_item_fixture_js_1.ISSUE_RECEIPT, open_item_fixture_js_1.APPLY]) {
        const other = targetIssued();
        other.authored.openItemApplications[0].targetIssue = { operationId };
        refusedWith(other, /target type’s own issue operation/u);
    }
    // Both ends issued with the application.
    refusedWith(targetIssued({ issueWithApplication: true }), /either its source or its target/u);
    // A second application issuing the same target.
    const twice = targetIssued();
    twice.authored.openItemApplications[1].targetIssue = {
        operationId: open_item_fixture_js_1.ISSUE_NOTE,
    };
    refusedWith(twice, /One application issues each target type/u);
    // A carry-in would post the target alone.
    refusedWith(targetIssued({ carryIn: true }), /no carry-in/u);
    // Both ends must post.
    refusedWith(targetIssued({ posting: ['receipt', 'credit_note'] }), /declare both posting rules/u);
    refusedWith(targetIssued({ posting: ['fee_note', 'credit_note'] }), /declare both posting rules/u);
    // A posting version without the posted issue binding.
    refusedWith(targetIssued(), /does not support target issue/u, index_js_1.MAPPED_POSTING_OPERATION_READER - 1);
    // No unapply: a mistaken target could never be corrected.
    const uncorrectable = targetIssued();
    delete uncorrectable.authored.openItemApplications[0].unapplyOperationId;
    uncorrectable.authored.operations = uncorrectable.authored.operations.filter((op) => op.operationId !== open_item_fixture_js_1.UNAPPLY);
    refusedWith(uncorrectable, /unapply and the target’s void/u);
    // A second, bare issue operation on the target is never bound.
    const bare = targetIssued();
    bare.authored.operations.push({
        ...structuredClone(bare.authored.operations.find((op) => op.operationId === open_item_fixture_js_1.ISSUE_NOTE)),
        operationId: open_item_fixture_js_1.ISSUE_NOTE + '_again',
    });
    refusedWith(bare, /named by an open-item declaration/u);
    // An ordinary later application into the issued target stays its own.
    strict_1.default.equal(bound(targetIssued().authored).operations.get(open_item_fixture_js_1.APPLY_CREDIT)?.bindingVersion, 'openItem.apply/v1');
});
(0, node_test_1.default)('target issue records the target settled at issue and the source settled down', () => {
    const binding = bound(targetIssued().authored);
    const combined = binding.operations.get(open_item_fixture_js_1.ISSUE_NOTE);
    strict_1.default.ok((0, index_js_1.isOpenItemTargetIssue)(combined));
    const moves = (0, engine_transition_moves_js_1.engineTransitionMoves)({
        operations: [
            {
                operationId: open_item_fixture_js_1.ISSUE_NOTE,
                lifecycle: 'active',
                effect: {
                    kind: 'registeredCapabilityEffect',
                    capability: { targetId: index_js_1.OPEN_ITEM_ISSUE_CAPABILITY },
                },
                openItem: combined,
            },
        ],
    });
    const { target, source } = combined.apply;
    strict_1.default.deepEqual(moves.map((m) => [m.recordTypeId, m.from, m.to]), [
        [target.entityId, target.states.draft, target.states.settled],
        [source.entityId, source.states.open, source.states.partiallySettled],
        [source.entityId, source.states.open, source.states.settled],
        [source.entityId, source.states.partiallySettled, source.states.settled],
    ]);
});
// OPEN-ITEM-TARGET-CHOICE-1 fix: two credits with the same name are told
// apart by their visible issued number, never by a record ID; credits that
// stay identical are left out rather than offered as look-alikes.
(0, node_test_1.default)('a target issue offers same-named credits by their visible numbers', () => {
    const first = (0, node_crypto_1.randomUUID)();
    const second = (0, node_crypto_1.randomUUID)();
    const twinA = (0, node_crypto_1.randomUUID)();
    const twinB = (0, node_crypto_1.randomUUID)();
    const unnamed = (0, node_crypto_1.randomUUID)();
    const record = (recordId, name, number, shown = true) => ({
        recordId,
        values: {
            'demo:field.name': name,
            ...(shown ? { 'demo:field.number': number } : {}),
        },
    });
    const choices = (0, surface_runtime_js_1.targetIssueSourceChoices)([
        record(first, 'Deposit', 'CR-0001'),
        record(second, 'Deposit', 'CR-0002'),
        // Same name, number not visible to this person: indistinguishable.
        record(twinA, 'Advance', 'CR-0003', false),
        record(twinB, 'Advance', 'CR-0004', false),
        record(unnamed, null, null),
    ], 'demo:field.name', 'demo:field.number');
    strict_1.default.deepEqual(choices.options.map((option) => option.label), ['Deposit · CR-0001', 'Deposit · CR-0002']);
    strict_1.default.equal(choices.withheld, 3);
    for (const option of choices.options)
        strict_1.default.ok(!option.label.includes(option.recordId));
    // The second credit stays chosen when the picker is shown again.
    const page = (0, surface_runtime_js_1.renderTargetIssueSourceChoice)({ label: 'Invoice detail' }, { label: 'Issue invoice', operationId: 'demo:operation.issue' }, {
        operationId: 'demo:operation.untrusted',
        recordId: (0, node_crypto_1.randomUUID)(),
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        targetIssueSource: second,
    }, '/surface?company=x', 'Credit', choices, true, 'That credit could not be read just now. Choose it again or choose another.');
    strict_1.default.equal(page.statusCode, 200);
    strict_1.default.match(page.html, /name="operationId" value="demo:operation\.issue"/u);
    strict_1.default.ok(!page.html.includes('demo:operation.untrusted'));
    strict_1.default.deepEqual([...page.html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/gu)].map((match) => match[1]), ['Review'], 'credit selection offers review only');
    strict_1.default.doesNotMatch(page.html, /name="confirmationGrant"/u);
    const radios = [
        ...page.html.matchAll(/<input type="radio"[^>]*>\s*([^<]*)</gu),
    ];
    strict_1.default.equal(radios.length, 2);
    const checked = radios.filter(([tag]) => tag.includes(' checked'));
    strict_1.default.equal(checked.length, 1);
    strict_1.default.ok(checked[0][0].includes(`value="${second}"`));
    strict_1.default.equal(checked[0][1].trim(), 'Deposit · CR-0002');
    strict_1.default.match(page.html, /role="alert">That credit could not be read/u);
    strict_1.default.match(page.html, /3 more are not listed/u);
    for (const hidden of [twinA, twinB, unnamed])
        strict_1.default.ok(!page.html.includes(hidden));
    // The visible text never carries a record ID.
    const text = page.html.replace(/<[^>]*>/gu, ' ');
    for (const id of [first, second])
        strict_1.default.ok(!text.includes(id));
});
for (const [kind, first, second] of [
    ['direction override', 'Pay 12', 'Pay \u202e21\u202c'],
    ['letter case', 'Advance', 'ADVANCE'],
    ['zero width space', 'Advance', 'Ad\u200bvance'],
    ['repeated spaces', 'Advance Pay', 'Advance  Pay'],
    ['equivalent Unicode', 'Café', 'Cafe\u0301'],
]) {
    (0, node_test_1.default)(`credit choices with visually identical names withhold both IDs for ${kind}`, () => {
        const choices = (0, surface_runtime_js_1.targetIssueSourceChoices)([first, second].map((name) => ({
            recordId: (0, node_crypto_1.randomUUID)(),
            values: { 'demo:field.name': name },
        })), 'demo:field.name', 'demo:field.number');
        strict_1.default.equal(choices.withheld, 2);
        strict_1.default.deepEqual(choices.options, []);
    });
}
(0, node_test_1.default)('an invisible name is never a credit choice', () => {
    const choices = (0, surface_runtime_js_1.targetIssueSourceChoices)([{ recordId: (0, node_crypto_1.randomUUID)(), values: { 'demo:field.name': '\u200b' } }], 'demo:field.name', 'demo:field.number');
    strict_1.default.deepEqual(choices.options, []);
    strict_1.default.equal(choices.withheld, 1);
});
(0, node_test_1.default)('credit choices withhold duplicated references and keep unrelated ordinary names', () => {
    const repeated = (0, node_crypto_1.randomUUID)();
    const choices = (0, surface_runtime_js_1.targetIssueSourceChoices)(['First', 'Second', 'Stop', 'Post', 'Pay \u202e21\u202c'].map((name, i) => ({
        recordId: i < 2 ? repeated : (0, node_crypto_1.randomUUID)(),
        values: { 'demo:field.name': name },
    })), 'demo:field.name', 'demo:field.number');
    strict_1.default.deepEqual(choices.options.map(({ label }) => label), ['Post', 'Stop']);
    strict_1.default.equal(choices.withheld, 3);
});
(0, node_test_1.default)('open balances show only current, distinct documents in the payment currency', () => {
    const apply = bound((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }).authored).operations.get(open_item_fixture_js_1.APPLY);
    strict_1.default.ok(apply?.bindingVersion === 'openItem.apply/v1');
    const item = apply.target;
    const row = (id, number, state = item.states.open, currency = 'CAD', amount = '32.47') => ({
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
    const visible = (0, surface_runtime_js_1.openBalanceRows)(item, 'CAD', null, [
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
    strict_1.default.deepEqual(visible, [
        { recordId: 'keep', label: 'D-1', balance: '32.47' },
        { recordId: 'also', label: 'D-2', balance: '32.47' },
    ]);
});
(0, node_test_1.default)('an open balance list requires a complete read and the exact party restriction', () => {
    const referenceScope = { relationId: 'party', recordId: 'chosen' };
    const page = {
        referenceScope,
        hasMore: false,
        nextCursor: null,
        pageOffset: 0,
        includeArchived: false,
    };
    strict_1.default.ok((0, surface_runtime_js_1.coversParty)(page, referenceScope));
    strict_1.default.equal((0, surface_runtime_js_1.coversParty)({
        hasMore: false,
        nextCursor: null,
        pageOffset: 0,
        includeArchived: false,
    }, referenceScope), false);
    for (const changed of [
        { hasMore: true },
        { nextCursor: 'next' },
        { pageOffset: 1 },
        { includeArchived: true },
        { referenceScope: { ...referenceScope, recordId: 'other' } },
        { referenceScope: { ...referenceScope, relationId: 'other' } },
    ])
        strict_1.default.equal((0, surface_runtime_js_1.coversParty)({ ...page, ...changed }, referenceScope), false);
});
(0, node_test_1.default)('payment review compares both residuals exactly without rounding', () => {
    strict_1.default.ok((0, surface_runtime_js_1.paymentAmountFits)('19.99', '32.47', '20', 2));
    strict_1.default.ok((0, surface_runtime_js_1.paymentAmountFits)('20', '20.00', '32.47', 2));
    strict_1.default.ok((0, surface_runtime_js_1.paymentAmountFits)('1', '2', '1', 0));
    strict_1.default.ok((0, surface_runtime_js_1.paymentAmountFits)('0.000000000000000001', '1', '1', 18));
    strict_1.default.ok(!(0, surface_runtime_js_1.paymentAmountFits)('9007199254740992.01', '9007199254740992.00', '9007199254740993.00', 2));
    strict_1.default.ok(!(0, surface_runtime_js_1.paymentAmountFits)('20.01', '32.47', '20', 2));
    strict_1.default.ok(!(0, surface_runtime_js_1.paymentAmountFits)('20.01', '20', '32.47', 2));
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
        strict_1.default.ok(!(0, surface_runtime_js_1.paymentAmountFits)(amount, '20', '32.47', 2), amount);
});
(0, node_test_1.default)('applied amounts require the full payment and readable matching documents', () => {
    const item = bound((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }).authored).operations.get(open_item_fixture_js_1.APPLY);
    strict_1.default.ok(item?.bindingVersion === 'openItem.apply/v1');
    const { application, target } = item;
    const document = (recordId, number, currency = 'CAD') => ({
        recordId,
        revision: 1,
        archived: false,
        entityId: target.entityId,
        values: {
            [target.currencyFieldId]: currency,
            [target.numberFieldId]: number,
        },
    });
    const line = (recordId, amount, id = 'a', label = 'A') => ({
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
    const read = (rows, visible = docs) => (0, surface_runtime_js_1.appliedPaymentRows)(item, '32.47', 'CAD', visible, rows);
    strict_1.default.deepEqual(read([first, second]), [
        { number: 'A', amount: '12.34' },
        { number: 'B', amount: '20.13' },
    ]);
    strict_1.default.equal(read([first, line('two', '20.13')])?.length, 2);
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
        strict_1.default.equal(read(rows), null);
    for (const visible of [
        [],
        [document('a', 'A', 'USD')],
        [{ ...docs[0], archived: true }],
    ])
        strict_1.default.equal(read([line('one', '32.47')], visible), null);
    strict_1.default.equal(read([first, line('two', '20.13', 'b', 'A')], [docs[0], document('b', 'A')]), null);
});
function catalogOf(fixture) {
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(fixture.authored, fixture.bindings);
    strict_1.default.equal(compiled.status, 'compiled');
    if (compiled.status !== 'compiled')
        throw new Error('unreachable');
    return (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog));
}
function applyOf(catalog, operationId) {
    const item = catalog.find((op) => op.operationId === operationId)?.openItem;
    strict_1.default.equal(item?.bindingVersion, 'openItem.apply/v1');
    return item;
}
/** The application types a target issue writes, as the binding reads them. */
function pairedOf(catalog) {
    return new Set(catalog.flatMap((op) => op.lifecycle === 'active' &&
        op.openItem &&
        (0, index_js_1.isOpenItemTargetIssue)(op.openItem)
        ? [
            op.openItem
                .apply.application.entityId,
        ]
        : []));
}
const unapplyId = (result) => result.unapply?.definition.operationId ?? null;
(0, node_test_1.default)('each payment application offers its own unapply only', () => {
    const catalog = catalogOf((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }));
    const none = new Set();
    const receipt = (0, surface_contract_js_1.paymentUnapplyFor)(catalog, applyOf(catalog, open_item_fixture_js_1.APPLY), none);
    strict_1.default.equal(unapplyId(receipt), open_item_fixture_js_1.UNAPPLY);
    strict_1.default.equal(receipt.unapply?.item.bindingVersion, 'openItem.unapply/v1');
    const apply = applyOf(catalog, open_item_fixture_js_1.APPLY);
    strict_1.default.deepEqual([
        receipt.unapply?.item.application,
        receipt.unapply?.item.source,
        receipt.unapply?.item.target,
    ], [apply.application, apply.source, apply.target]);
    strict_1.default.equal(unapplyId((0, surface_contract_js_1.paymentUnapplyFor)(catalog, applyOf(catalog, open_item_fixture_js_1.APPLY_CREDIT), none)), open_item_fixture_js_1.UNAPPLY_CREDIT);
});
(0, node_test_1.default)('a conditional, unconfirmed, retired or repeated unapply is not offered', () => {
    const catalog = catalogOf((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }));
    const apply = applyOf(catalog, open_item_fixture_js_1.APPLY);
    const none = new Set();
    const changed = (change) => catalog.map((op) => (op.operationId === open_item_fixture_js_1.UNAPPLY ? change(op) : op));
    for (const variant of [
        changed((op) => ({
            ...op,
            precondition: {
                kind: 'booleanPredicate',
                schemaVersion: 'v6',
                value: false,
            },
        })),
        changed((op) => ({ ...op, confirmation: 'none' })),
        changed((op) => ({ ...op, lifecycle: 'retired' })),
        [
            ...catalog,
            {
                ...catalog.find((op) => op.operationId === open_item_fixture_js_1.UNAPPLY),
                operationId: open_item_fixture_js_1.UNAPPLY + '_again',
            },
        ],
        catalog.filter((op) => op.operationId !== open_item_fixture_js_1.UNAPPLY),
    ])
        strict_1.default.deepEqual((0, surface_contract_js_1.paymentUnapplyFor)(variant, apply, none), {});
    // Another application's unapply never stands in for this one.
    strict_1.default.deepEqual((0, surface_contract_js_1.paymentUnapplyFor)(catalog.filter((op) => op.operationId !== open_item_fixture_js_1.UNAPPLY), apply, none), {});
});
(0, node_test_1.default)('an application a target issue writes offers no unapply on the payment', () => {
    const fixture = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    fixture.authored.openItemApplications[0].targetIssue = {
        operationId: open_item_fixture_js_1.ISSUE_NOTE,
    };
    const catalog = catalogOf(fixture);
    const paired = pairedOf(catalog);
    strict_1.default.equal(paired.size, 1);
    const apply = applyOf(catalog, open_item_fixture_js_1.APPLY);
    strict_1.default.ok(paired.has(apply.application.entityId));
    strict_1.default.deepEqual((0, surface_contract_js_1.paymentUnapplyFor)(catalog, apply, paired), {});
    // The other application keeps its own correction.
    strict_1.default.equal(unapplyId((0, surface_contract_js_1.paymentUnapplyFor)(catalog, applyOf(catalog, open_item_fixture_js_1.APPLY_CREDIT), paired)), open_item_fixture_js_1.UNAPPLY_CREDIT);
});
(0, node_test_1.default)('only verified applied rows carry the application they would release', () => {
    const catalog = catalogOf((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }));
    const item = applyOf(catalog, open_item_fixture_js_1.APPLY);
    const { application, target } = item;
    const document = (recordId, number) => ({
        recordId,
        revision: 1,
        archived: false,
        entityId: target.entityId,
        values: {
            [target.currencyFieldId]: 'CAD',
            [target.numberFieldId]: number,
        },
    });
    const line = (recordId, amount, id, label) => ({
        recordId,
        revision: 1,
        archived: false,
        entityId: application.entityId,
        values: { [application.amountFieldId]: amount },
        relationLabels: { [application.targetRelationId]: { recordId: id, label } },
    });
    const docs = [document('a', 'A'), document('b', 'B')];
    const rows = [line('one', '12.34', 'a', 'A'), line('two', '20.13', 'b', 'B')];
    strict_1.default.deepEqual((0, surface_runtime_js_1.appliedPaymentLines)(item, '32.47', 'CAD', docs, rows), [
        { recordId: 'one', number: 'A', amount: '12.34' },
        { recordId: 'two', number: 'B', amount: '20.13' },
    ]);
    // The shown rows are unchanged.
    strict_1.default.deepEqual((0, surface_runtime_js_1.appliedPaymentRows)(item, '32.47', 'CAD', docs, rows), [
        { number: 'A', amount: '12.34' },
        { number: 'B', amount: '20.13' },
    ]);
    // A partial list offers nothing to release.
    strict_1.default.equal((0, surface_runtime_js_1.appliedPaymentLines)(item, '32.47', 'CAD', docs, [rows[0]]), null);
});
