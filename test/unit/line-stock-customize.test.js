"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PARTS-FROM-STOCK slice 1: "Lines take stock" (`declareLineStock`) on a
 * record type built in Customize (`docs/design-notes/PARTS-FROM-STOCK.md`).
 *
 * A repair order and a fabrication job are test cases only (rule 17): the
 * same member, renamed fields, the same slip shape.
 *
 * - C11 oracle: the minted issue and return blocks equal a hand-written
 *   expected block for the repair order; a role swap fails it.
 * - A2 / C12: no create, archive, restore or Ready operation exists on the
 *   slip or the return; their update holds only in Draft; every slip-line
 *   writer inherits that guard.
 * - N4 / C28: the draft operations' permission and read-back are the slip
 *   and the return, never the record; the slip and return have their own
 *   modules; a record whose lines carry a total still takes the block.
 * - N7: the Draft -> Ready transition is declared and has no operation.
 * - Refusals in plain words (§7.1); recorded IDs replay verbatim (D5).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_js_1 = require("../../packages/customization/src/apply/line-stock.js");
const line_stock_js_2 = require("../../packages/canonical-model/src/line-stock.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const workflows_js_1 = require("../../packages/compiler/src/workflows.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const inventory_document_posting_js_1 = require("../../packages/canonical-model/src/inventory-document-posting.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const PARTS = { noun: 'parts' };
const SLIP = (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip');
const SLIP_LINES = (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip_lines');
const RETURN = (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_return');
const id = (kind, local) => `${line_stock_fixture_js_1.NS}:${kind}.custom_${local}`;
function applied(chain) {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
const rows = (a, key) => (a[key] ?? []);
const operation = (a, operationId) => rows(a, 'operations').find((o) => o.operationId === operationId);
const refusal = (chain) => {
    const result = (0, line_stock_fixture_js_1.applyChain)(chain);
    return result.status === 'refused'
        ? `${result.code}: ${result.message}`
        : result.status;
};
const repairOrder = () => applied([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)]);
// ------------------------------------------------------------------ C11
/** The hand-written expected blocks for the repair order (design §12 C11). */
const EXPECTED_ISSUE = {
    bindingVersion: 'documentStock/v3',
    engine: 'northstar.inventory:capability.posting',
    header: { entity: SLIP },
    lines: { relation: (0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_parent') },
    state: {
        field: `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_repair_order_lines_stock_slip`,
        from: id('state', 'repair_order_lines_stock_slip_ready'),
        to: id('state', 'repair_order_lines_stock_slip_taken'),
    },
    roles: {
        effectiveAt: (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_taken_at'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_quantity'),
        unit: (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_unit'),
        item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_item'),
        location: (0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_location'),
        costObject: (0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_repair_order'),
        trackingNumber: (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_lot_or_serial'),
    },
    options: {},
    effect: 'issue',
    costing: 'quantityOnly',
};
const EXPECTED_RETURN = {
    bindingVersion: 'documentStock/v3',
    engine: 'northstar.inventory:capability.posting',
    header: { entity: RETURN },
    state: {
        field: `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_repair_order_lines_stock_return`,
        from: id('state', 'repair_order_lines_stock_return_ready'),
        to: id('state', 'repair_order_lines_stock_return_returned'),
    },
    roles: {
        effectiveAt: (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_return_returned_at'),
        originalIssue: (0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_return_parts_slip'),
    },
    options: {},
    effect: 'return',
    costing: 'quantityOnly',
    issueOperation: id('operation', 'repair_order_lines_stock_slip_take'),
};
(0, node_test_1.default)('C11: the minted issue and return equal the hand-written blocks for the repair order', () => {
    const a = repairOrder();
    const ids = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    strict_1.default.deepEqual(operation(a, ids.issueOperationId)?.documentPosting, EXPECTED_ISSUE);
    strict_1.default.deepEqual(operation(a, ids.returnOperationId)?.documentPosting, EXPECTED_RETURN);
    // The quantity role names the slip line's quantity, copied from the line's
    // Qty scale; the line's Price never reaches the slip.
    const quantity = rows(a, 'fields').find((f) => f.fieldId === EXPECTED_ISSUE.roles.quantity);
    strict_1.default.equal(quantity.fieldType.scale, 2);
    strict_1.default.ok(!JSON.stringify(operation(a, ids.issueOperationId)).includes('_price'));
});
(0, node_test_1.default)('the repair order with its lines taking stock compiles in the isolated worker', async () => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)].map(line_stock_fixture_js_1.parse);
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map((patch) => (0, index_js_1.preparePatchForRecording)(patch)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000));
});
(0, node_test_1.default)('a fabrication job with material lines and the location on each line compiles to the same slip shape', async () => {
    const job = {
        label: 'Fab job',
        lines: 'Material',
        locationOn: 'line',
    };
    const chain = [
        (0, line_stock_fixture_js_1.hostChange)({ ...job, lifecycle: false }),
        (0, line_stock_fixture_js_1.lineStockMember)({ ...job, noun: 'material' }),
    ];
    const a = applied(chain);
    const ids = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('fab_job_lines'));
    const block = operation(a, ids.issueOperationId).documentPosting;
    const shape = (value) => JSON.parse(JSON.stringify(value)
        .replaceAll('fab_job_lines', 'X')
        .replaceAll('repair_order_lines', 'X')
        .replaceAll('_fab_job', '_HOST')
        .replaceAll('_repair_order', '_HOST'));
    strict_1.default.deepEqual(shape(block), shape(EXPECTED_ISSUE));
    strict_1.default.equal(rows(a, 'entities').find((e) => e.entityId === ids.slipEntityId)?.label, 'Fab job material slip');
    strict_1.default.equal(operation(a, ids.takeOperationId)?.label, 'Take material from stock');
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map(line_stock_fixture_js_1.parse),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 2000));
});
// ------------------------------------------------------------- A2 / C12
(0, node_test_1.default)('A2: no hand path can make, ready, archive or restore a slip or a return', () => {
    const a = repairOrder();
    for (const entity of [SLIP, RETURN]) {
        const local = entity.split('.').at(-1);
        // Each generic writer the compiler owes holds only in Draft: nothing
        // readies a Draft slip by hand, and a Ready slip is frozen.
        for (const [action, needed] of [
            ['update', 'draft'],
            ['archive', 'draft'],
            ['restore', 'draft'],
        ]) {
            const writer = operation(a, `${line_stock_fixture_js_1.NS}:operation.${local}_${action}`);
            strict_1.default.equal(writer.precondition.value.value, `${line_stock_fixture_js_1.NS}:state.${local}_${needed}`, `${local}_${action} holds only in ${needed}`);
        }
        // The Draft -> Ready move is declared (the kernel needs it) and has no
        // operation (N7): only the draft step performs it.
        const machine = rows(a, 'stateMachines').find((m) => m.entity.targetId === entity);
        const ready = machine.transitions.find((t) => t.toState.targetId.endsWith('_ready'));
        strict_1.default.ok(ready, `${local}: Draft -> Ready is declared`);
        // Only a draft capability declares it (X30 capability move); no
        // generic move operation performs it.
        const performers = rows(a, 'operations').filter((o) => JSON.stringify(o.effect).includes(String(ready.transitionId)));
        strict_1.default.ok(performers.every((o) => o.effect.kind ===
            'registeredCapabilityEffect' &&
            o.effect.capability
                .targetId === index_js_1.LINE_STOCK_DRAFT_CAPABILITY), `${local}: only the draft step performs Draft -> Ready`);
        strict_1.default.equal(operation(a, `${line_stock_fixture_js_1.NS}:operation.${local}_action_ready`), undefined, `${local}: no Ready move operation`);
    }
    // Every slip-line writer inherits the header's Draft-only precondition as
    // its parent guard (the runtime's parentGuardsFromCatalog reads every
    // active update operation of the parent).
    const parent = rows(a, 'relations').find((r) => r.relationId === EXPECTED_ISSUE.lines.relation);
    strict_1.default.equal(parent.ownership, 'parentScopedChild');
    strict_1.default.equal(parent.targetEntity.targetId, SLIP);
    strict_1.default.ok(rows(a, 'operations').some((o) => o.effect.entity?.targetId ===
        SLIP_LINES));
});
(0, node_test_1.default)('W8: removing a line or archiving the record is never blocked by slip history', () => {
    const a = repairOrder();
    const behaviour = (relationId) => rows(a, 'relations').find((r) => r.relationId === relationId)
        ?.archiveBehavior;
    strict_1.default.equal(behaviour((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_repair_order')), 'retainReference');
    strict_1.default.equal(behaviour((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_repair_order_line')), 'retainReference');
    strict_1.default.equal(behaviour((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_return_repair_order')), 'retainReference');
    strict_1.default.equal(behaviour((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_return_parts_slip')), 'restrict');
});
// -------------------------------------------------------------- N4 / C28
(0, node_test_1.default)('N4: the draft operations name the slip and the return, each in its own module, never the record', () => {
    const a = repairOrder();
    const ids = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    const permission = rows(a, 'permissions').find((p) => p.permissionId === ids.draftPermissionId);
    strict_1.default.equal(permission.resource.targetId, SLIP);
    for (const [operationId, entity] of [
        [ids.takeOperationId, SLIP],
        [ids.putBackOperationId, RETURN],
    ]) {
        const o = operation(a, operationId);
        strict_1.default.equal(o.effect.capability.targetId, index_js_1.LINE_STOCK_DRAFT_CAPABILITY);
        strict_1.default.equal(o.readBack.targetId, entity.replace(':entity.', ':query.') + '_get');
    }
    const moduleOf = (entityId) => rows(a, 'entities').find((e) => e.entityId === entityId).module.targetId;
    const host = moduleOf((0, line_stock_fixture_js_1.ent)('repair_order'));
    strict_1.default.notEqual(moduleOf(SLIP), host);
    strict_1.default.notEqual(moduleOf(RETURN), host);
    strict_1.default.notEqual(moduleOf(SLIP), moduleOf(RETURN));
});
// ------------------------------------------------------------- refusals
(0, node_test_1.default)('§7.1: each cause refuses in a plain sentence', () => {
    const S = line_stock_js_1.LINE_STOCK_SENTENCES;
    const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
    const shared = {
        ...(0, line_stock_fixture_js_1.hostChange)(),
        patches: (0, line_stock_fixture_js_1.hostChange)().patches.map((p) => p.kind === 'addRecordType'
            ? { ...p, companyOwnership: 'tenantShared' }
            : p),
    };
    strict_1.default.equal(refusal([shared, (0, line_stock_fixture_js_1.lineStockMember)(PARTS)]), code + S.notCompanyOwned);
    const cases = [
        [{ lines: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') }, S.lines],
        [{ item: (0, line_stock_fixture_js_1.rel)('repair_order_lines_take_from') }, S.item],
        [{ quantity: (0, line_stock_fixture_js_1.fld)('repair_order_lines_description') }, S.quantity],
        [
            { location: { on: 'line', link: (0, line_stock_fixture_js_1.rel)('repair_order_take_from') } },
            S.location,
        ],
        [{ unit: (0, line_stock_fixture_js_1.fld)('repair_order_lines_qty') }, S.unit],
        [
            {
                take: {
                    when: 'move',
                    moves: [id('operation', 'repair_order_action_parts_used')],
                },
            },
            S.takeLater,
        ],
        [{ take: { when: 'line' } }, S.takeLater],
        [
            { settledOn: [id('operation', 'repair_order_action_invoice')] },
            S.movesLater,
        ],
        [
            { putBackOn: [id('operation', 'repair_order_action_cancel')] },
            S.movesLater,
        ],
    ];
    for (const [overrides, sentence] of cases)
        strict_1.default.equal(refusal([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS, overrides)]), code + sentence, JSON.stringify(overrides));
    // L8: one block per line table.
    strict_1.default.equal(refusal([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)]), code + S.duplicate);
});
(0, node_test_1.default)('L1 line table: the record type itself, not its lines', () => {
    const a = applied([(0, line_stock_fixture_js_1.hostChange)()]);
    // A tenant line table is company-owned like its header; it refuses as a
    // line table, not as a shared type.
    const lines = rows(a, 'entities').find((e) => e.entityId === (0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    strict_1.default.equal(lines.companyOwnership, 'entityOwned');
    strict_1.default.equal(refusal([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { recordType: (0, line_stock_fixture_js_1.ent)('repair_order_lines') }),
    ]), 'CUSTOMIZE_LINE_STOCK_INVALID: ' + line_stock_js_1.LINE_STOCK_SENTENCES.isLineTable);
});
// --------------------------------------------------------- recorded IDs
(0, node_test_1.default)('D5: IDs are recorded once before the change is saved and replay verbatim; an authored ids refuses', () => {
    const recorded = (0, index_js_1.preparePatchForRecording)((0, line_stock_fixture_js_1.parse)((0, line_stock_fixture_js_1.lineStockMember)(PARTS)));
    strict_1.default.deepEqual(recorded.ids, (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines')));
    strict_1.default.equal((0, index_js_1.authoredLineStockIdsProblem)(recorded), index_js_1.LINE_STOCK_IDS_ASSIGNED);
    strict_1.default.equal((0, index_js_1.authoredLineStockIdsProblem)((0, line_stock_fixture_js_1.parse)((0, line_stock_fixture_js_1.lineStockMember)(PARTS))), null);
    // Replaying the recorded member writes the same release.
    strict_1.default.deepEqual(applied([(0, line_stock_fixture_js_1.hostChange)(), recorded]), applied([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)]));
    // A recorded ID already taken refuses instead of overwriting.
    const taken = structuredClone(recorded);
    taken.ids.issueOperationId = id('operation', 'repair_order_update');
    strict_1.default.match(String(refusal([(0, line_stock_fixture_js_1.hostChange)(), taken])), /^CUSTOMIZE_DUPLICATE_LABEL: .*custom_repair_order_update already exists\.$/u);
    strict_1.default.ok(index_js_1.CUSTOMIZATION_PATCH_KINDS.includes('declareLineStock'));
});
// -------------------------------------------------------- change summary
(0, node_test_1.default)('the change summary says what the block does in plain words', () => {
    const from = applied([(0, line_stock_fixture_js_1.hostChange)()]);
    const to = repairOrder();
    const rendered = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: diffOf(from, to) },
        from: from,
        to: to,
        storage: [],
    });
    const text = rendered.lines.join('\n');
    strict_1.default.match(text, /Lines of "Repair order" take stock: "Take parts from stock" offers what is still to take of every line with a stocked item, the person chooses how much per line, and a person confirms the slip before anything leaves stock\. Quantity only, without cost\./u);
    strict_1.default.match(text, /While a slip waits, the lines of that Repair order cannot be changed and it cannot be moved back to where it started\. Nobody can make or change a slip by hand\./u);
    strict_1.default.match(text, /It has no menu entry: it opens from its record\. Only "Take parts from stock" makes one, and nobody can change it by hand\./u);
    strict_1.default.doesNotMatch(text, /can create, change, archive and restore Repair order parts slip records/u);
});
/** The added entities and operations, as the release diff reports them. */
function diffOf(from, to) {
    const added = (key, idKey, constructKind) => rows(to, key)
        .filter((row) => !rows(from, key).some((old) => old[idKey] === row[idKey]))
        .map((row) => ({
        changeKind: 'added',
        constructKind,
        subjectId: String(row[idKey]),
    }));
    return [
        ...added('entities', 'entityId', 'entityDefinition'),
        ...added('operations', 'operationId', 'operationDefinition'),
    ];
}
(0, node_test_1.default)('C28 (N4): a record whose lines carry a total takes the block, and the total still compiles', async () => {
    const total = {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
        value: {
            kind: 'total',
            label: 'Line count',
            relationId: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
            operator: 'count',
        },
    };
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), total, (0, line_stock_fixture_js_1.lineStockMember)(PARTS)];
    applied(chain);
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map(line_stock_fixture_js_1.parse),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 2000));
});
// ------------------------------------------------------------ arithmetic
const hostLine = (lineId, quantity, itemId = 'hose', stocked = true) => ({ lineId, lineNumber: 1, itemId, stocked, direct: false, quantity });
const slipLine = (hostLineId, quantity, over = {}) => ({
    slipId: over.slipId ?? 'ps12',
    slipName: 'RP-4/1',
    slipState: over.slipState ?? 'taken',
    returned: over.returned ?? false,
    ...(over.returnedQuantity !== undefined && {
        returnedQuantity: over.returnedQuantity,
    }),
    hostLineId,
    itemId: over.itemId ?? 'hose',
    quantity,
});
(0, node_test_1.default)('a slip takes at most the stored limit and only the exact remainder', () => {
    strict_1.default.equal((0, line_stock_js_2.limitedSlipQuantity)('10000000000.000000002', '10000000000.000000001'), '10000000000.000000001', 'the slip exceeded its exact line limit');
    const remaining = (0, line_stock_js_2.lineStockPosition)([hostLine('a', '6.000000001')], [slipLine('a', '4')]);
    strict_1.default.equal((0, line_stock_js_2.limitedSlipQuantity)(remaining.lines[0].outstanding, '4'), '2.000000001', 'the slip exceeded the exact remaining demand');
    for (const limit of [null, '0', '-1', '0.0000000001', 'NaN', '1e3', '']) {
        strict_1.default.equal((0, line_stock_js_2.limitedSlipQuantity)('5', limit), null, 'a missing or invalid limit admitted a stock issue');
    }
});
(0, node_test_1.default)('a slip limit must be a distinct required decimal on the source line and fit the slip', () => {
    const a = repairOrder();
    const guardable = (0, workflows_js_1.guardableMachineIds)(a);
    const { takeOperationId } = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    const stock = operation(a, takeOperationId).lineStock;
    const fields = rows(a, 'fields');
    const limit = structuredClone(fields.find((f) => f.fieldId === stock.host.quantity));
    limit.fieldId = (0, line_stock_fixture_js_1.fld)('repair_order_lines_batch');
    limit.presence = 'required';
    fields.push(limit);
    strict_1.default.equal((0, line_stock_js_2.hasLineStockLimit)(a), false);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(a)).includes(120), 'a prior stock release changed reader floors');
    stock.host.limitPerSlip = limit.fieldId;
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(a)).includes(120), 'a reader that takes all stock could ignore a slip limit');
    strict_1.default.equal((0, line_stock_js_2.hasLineStockLimit)(a), true, 'a limited operation must request the new reader');
    const check = () => (0, line_stock_js_2.lineStockDeclarationProblem)(a, guardable)?.reason;
    strict_1.default.equal(check(), undefined);
    const reason = 'lineStock.limitPerSlip';
    limit.presence = 'optional';
    strict_1.default.equal(check(), reason, 'optional slip limit admitted');
    limit.presence = 'required';
    const decimal = limit.fieldType;
    limit.fieldType = { kind: 'integerFieldType' };
    strict_1.default.equal(check(), reason, 'nondecimal slip limit admitted');
    limit.fieldType = decimal;
    decimal.scale = 3;
    strict_1.default.equal(check(), reason, 'slip limit admitted finer precision than requested quantity');
    decimal.scale = 2;
    limit.lifecycle = 'retired';
    strict_1.default.equal(check(), reason, 'retired slip limit admitted');
    limit.lifecycle = 'active';
    const source = limit.entity;
    limit.entity = { targetId: SLIP_LINES };
    strict_1.default.equal(check(), reason, 'slip limit from another line admitted');
    limit.entity = source;
    const request = fields.find((f) => f.fieldId === stock.host.quantity);
    request.presence = 'required';
    stock.host.limitPerSlip = stock.host.quantity;
    strict_1.default.equal(check(), reason, 'the requested quantity doubled as its limit');
    stock.host.limitPerSlip = limit.fieldId;
    strict_1.default.equal(check(), undefined);
    const slip = fields.find((f) => f.fieldId === EXPECTED_ISSUE.roles.quantity);
    const capacity = slip.fieldType.precision;
    slip.fieldType.precision = 3;
    strict_1.default.equal(check(), reason, 'the slip could overflow an admitted limit');
    slip.fieldType.precision = capacity;
    slip.fieldType.scale = 1;
    strict_1.default.equal(check(), reason, 'the slip could round up the remaining request');
});
(0, node_test_1.default)('§4.3: outstanding is the line quantity less what Taken slips hold, returns subtracted (C2)', () => {
    const p = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '3')], [
        slipLine('l1', '4', { slipId: 'a', returned: true }),
        slipLine('l1', '3', { slipId: 'b' }),
    ]);
    strict_1.default.deepEqual(p.lines[0].status, { kind: 'taken', quantity: '3' });
    strict_1.default.equal(p.settled, true);
    strict_1.default.equal(p.allBack, false);
    const more = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '6')], [slipLine('l1', '4')]);
    strict_1.default.deepEqual(more.lines[0].status, {
        kind: 'toTake',
        quantity: '2',
        taken: '4',
    });
    const less = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '3')], [slipLine('l1', '4')]);
    strict_1.default.deepEqual(less.lines[0].status, { kind: 'toPutBack', quantity: '1' });
    strict_1.default.equal(less.settled, false);
});
(0, node_test_1.default)('RETURN-PART-1: a part put back leaves the rest out, still to take and still to put back', () => {
    const line = [hostLine('l1', '7')];
    const p = (0, line_stock_js_2.lineStockPosition)(line, [
        slipLine('l1', '7', { returnedQuantity: '2' }),
    ]);
    strict_1.default.deepEqual(p.lines[0].status, {
        kind: 'toTake',
        quantity: '2',
        taken: '5',
    });
    strict_1.default.equal(p.allBack, false);
    const all = (0, line_stock_js_2.lineStockPosition)(line, [
        slipLine('l1', '7', { returnedQuantity: '7' }),
    ]);
    strict_1.default.equal(all.lines[0].out, '0');
    strict_1.default.equal(all.allBack, true);
    // Of another item by now: only what is still out is to put back.
    const stray = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '7', 'hose16')], [slipLine('l1', '7', { returnedQuantity: '2' })]);
    strict_1.default.deepEqual(stray.strays.map((s) => s.quantity), ['5']);
});
(0, node_test_1.default)('C3, C21 (A9): no item, a non-stocked item, or a quantity of zero or less is not from stock', () => {
    const p = (0, line_stock_js_2.lineStockPosition)([
        hostLine('none', '1', null),
        hostLine('labour', '1.5', 'labour', false),
        hostLine('credit', '-1'),
        hostLine('zero', '0'),
    ], []);
    strict_1.default.deepEqual(p.lines.map((l) => l.status.kind), ['notFromStock', 'notFromStock', 'notFromStock', 'notFromStock']);
    strict_1.default.equal(p.settled, true);
    // With something out, a credit line puts it back, then is settled.
    const out = (0, line_stock_js_2.lineStockPosition)([hostLine('credit', '-1')], [slipLine('credit', '2')]);
    strict_1.default.deepEqual(out.lines[0].status, { kind: 'toPutBack', quantity: '2' });
});
(0, node_test_1.default)('N6: a line with anything out stays a stock line when its item becomes non-stocked', () => {
    const p = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '2', 'hose', false)], [slipLine('l1', '2')]);
    strict_1.default.deepEqual(p.lines[0].status, { kind: 'taken', quantity: '2' });
    strict_1.default.equal(p.settled, true);
});
(0, node_test_1.default)('C13, C22 (A1, A2): a slip line for another line or another item is to put back in full', () => {
    const stray = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '2')], [slipLine('l1', '2'), slipLine('rp5-line', '50', { slipId: 'ps13' })]);
    strict_1.default.equal(stray.strays.length, 1);
    strict_1.default.equal(stray.strays[0].quantity, '50');
    strict_1.default.equal(stray.settled, false);
    const swapped = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '2', 'hose16')], [slipLine('l1', '2', { itemId: 'hose' })]);
    strict_1.default.deepEqual(swapped.lines[0].status, {
        kind: 'toTake',
        quantity: '2',
        taken: '0',
    });
    strict_1.default.equal(swapped.strays[0].itemId, 'hose');
});
(0, node_test_1.default)('noneWaiting: a waiting slip shows on its stock lines and nothing else is settled', () => {
    const p = (0, line_stock_js_2.lineStockPosition)([hostLine('l1', '2'), hostLine('labour', '1', null)], [slipLine('l1', '2', { slipState: 'waiting' })]);
    strict_1.default.equal(p.noneWaiting, false);
    strict_1.default.equal(p.settled, false);
    strict_1.default.deepEqual(p.lines[0].status, { kind: 'waiting', slipName: 'RP-4/1' });
    strict_1.default.deepEqual(p.lines[1].status, { kind: 'notFromStock' });
});
// ------------------------------------------------- the compiled binding
(0, node_test_1.default)('the compiled binding: the release asks for reader rung 92, and the declaration check refuses a bad binding', () => {
    const a = repairOrder();
    // LOT-SERIAL-2: a slip line that names its lot or serial needs its own rung.
    strict_1.default.equal((0, document_posting_engines_js_1.postingOperationReaderFloors)(a)[0], inventory_document_posting_js_1.STOCK_NUMBER_OPERATION_READER);
    strict_1.default.equal((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, without_line_numbers_js_1.withoutLineNumbers)(a))[0], line_stock_js_2.LINE_STOCK_OPERATION_READER);
    strict_1.default.equal(line_stock_js_2.LINE_STOCK_OPERATION_READER, 92);
    const guardable = (0, workflows_js_1.guardableMachineIds)(a);
    strict_1.default.equal((0, line_stock_js_2.lineStockDeclarationProblem)(a, guardable), null);
    const ids = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    const mutate = (change) => {
        const copy = structuredClone(a);
        change(operation(copy, ids.takeOperationId));
        return (0, line_stock_js_2.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
            ?.reason;
    };
    // Every move back into Open is listed, exactly.
    strict_1.default.equal(mutate((take) => {
        take.lineStock.host.reopenMoves = [];
    }), 'lineStock.reopenMoves');
    // N4: the draft's permission names the slip, never the record.
    strict_1.default.equal(mutate((take) => {
        take.permission = {
            kind: 'permissionReference',
            schemaVersion: 'v6',
            targetId: id('permission', 'repair_order_update'),
        };
    }), 'lineStock.draft');
    strict_1.default.equal(mutate((take) => {
        take.lineStock.host.item = (0, line_stock_fixture_js_1.rel)('repair_order_take_from');
    }), 'lineStock.item');
    // L11, L14: a record whose lifecycle is moved other than by its own
    // generic moves (here, one of its moves loses its generic operation).
    const approved = structuredClone(a);
    approved.operations = rows(approved, 'operations').filter((o) => o.operationId !== id('operation', 'repair_order_action_done'));
    strict_1.default.equal((0, line_stock_js_2.lineStockDeclarationProblem)(approved, (0, workflows_js_1.guardableMachineIds)(approved))?.reason, 'lineStock.unguardable');
});
// ------------------------------------------------ P1: no hand move into Ready
(0, node_test_1.default)('P1: a later extendLifecycle cannot add a hand move on the slip or the return; the declaration check refuses one that is present', () => {
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)];
    for (const entity of [SLIP, RETURN]) {
        const extend = {
            kind: 'extendLifecycle',
            entity,
            states: [],
            transitions: [{ label: 'Release', from: 'Draft', to: 'Ready' }],
        };
        // At apply: a plain sentence. The drafter's patches go through this same
        // apply, so it cannot slip one through either.
        strict_1.default.match(refusal([...chain, extend]), /Parts slips are made ready only by Take\./u, `${entity}: Draft -> Ready refused at apply`);
        strict_1.default.match(refusal([
            ...chain,
            {
                ...extend,
                transitions: [{ label: 'Revive', from: 'Discarded', to: 'Ready' }],
            },
        ]), /made ready only by Take/u, `${entity}: Discarded -> Ready refused at apply`);
    }
    // Compile, activation and load repeat the declaration rule: the same
    // operation, injected as extendLifecycle would mint it, is refused.
    const a = repairOrder();
    const guardable = (0, workflows_js_1.guardableMachineIds)(a);
    strict_1.default.equal((0, line_stock_js_2.lineStockDeclarationProblem)(a, guardable), null);
    for (const entity of [SLIP, RETURN]) {
        const local = entity.split('.').at(-1);
        const copy = structuredClone(a);
        const machine = rows(copy, 'stateMachines').find((m) => m.entity.targetId === entity);
        const ref = (kind, targetId) => ({
            kind,
            schemaVersion: 'v6',
            targetId,
        });
        machine.transitions.push({
            fromState: ref('stateReference', id('state', `${local}_draft`)),
            kind: 'transitionDefinition',
            label: 'Release',
            orderKey: 999,
            permission: ref('permissionReference', id('permission', `${local}_action_release`)),
            schemaVersion: 'v6',
            toState: ref('stateReference', id('state', `${local}_ready`)),
            transitionId: id('transition', `${local}_release`),
        });
        rows(copy, 'operations').push({
            confirmation: 'humanRequired',
            effect: {
                kind: 'transitionStateEffect',
                schemaVersion: 'v6',
                transition: ref('transitionReference', id('transition', `${local}_release`)),
            },
            kind: 'operationDefinition',
            operationId: id('operation', `${local}_action_release`),
            schemaVersion: 'v6',
        });
        strict_1.default.equal((0, line_stock_js_2.lineStockDeclarationProblem)(copy, (0, workflows_js_1.guardableMachineIds)(copy))
            ?.reason, 'lineStock.handMove', `${entity}: a hand move into Ready fails the declaration check`);
    }
});
// ---------------------------------------------- storage of the first slip
(0, node_test_1.default)('C29: a release declaring its first stock document names the movement quantity column additively; two names still conflict', () => {
    const movement = (quantityDelta) => ({
        entityId: `${line_stock_fixture_js_1.NS}:entity.inventory_movement`,
        physicalTableName: 'nsm_t_movement',
        abiFunctionChecks: [],
        checkConstraints: [],
        columns: [],
        derivedStateFields: [],
        foldedColumns: [],
        indexes: [],
        uniqueKeys: [],
        factStorage: {
            mutability: 'appendOnly',
            fieldColumns: {
                itemId: 'item',
                ...(quantityDelta ? { quantityDelta } : {}),
            },
        },
    });
    const target = (entity) => ({ entities: [entity] });
    const merged = (0, module_storage_materializer_js_1.mergeExpectedTables)([
        target(movement()),
        target(movement('nsm_c_quantity')),
    ]).get('nsm_t_movement');
    strict_1.default.equal(merged.factStorage.fieldColumns.quantityDelta, 'nsm_c_quantity');
    const back = (0, module_storage_materializer_js_1.mergeExpectedTables)([
        target(movement('nsm_c_quantity')),
        target(movement()),
    ]).get('nsm_t_movement');
    strict_1.default.equal(back.factStorage.fieldColumns.quantityDelta, 'nsm_c_quantity');
    strict_1.default.throws(() => (0, module_storage_materializer_js_1.mergeExpectedTables)([
        target(movement('nsm_c_quantity')),
        target(movement('nsm_c_other')),
    ]), /LIVE_SET_SHAPE_CONFLICT|conflicting live roots/u, 'two names for the quantity column conflict');
    const otherShape = movement('nsm_c_quantity');
    otherShape.factStorage.fieldColumns.itemId = 'x';
    strict_1.default.throws(() => (0, module_storage_materializer_js_1.mergeExpectedTables)([target(movement()), target(otherShape)]), /conflicting live roots/u, 'any other change of the fact storage still conflicts');
});
(0, node_test_1.default)('a stock block can freeze moving average cost for its issue and matching return', async () => {
    // Taking stock at its cost needs a record that brings goods in at one.
    const base = line_stock_fixture_js_1.baseWithArrivals;
    const applied = (changes) => {
        const result = (0, line_stock_fixture_js_1.applyChain)(changes, base());
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return result.authored;
    };
    const refusal = (changes) => {
        const result = (0, line_stock_fixture_js_1.applyChain)(changes, base());
        return result.status === 'refused' ? result.message : result.status;
    };
    const member = (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { costing: 'withCost' });
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), member];
    const partial = structuredClone(base());
    const costQuery = rows(partial, 'queries').find((q) => q.readModel?.binding ===
        'northstar.inventory:read_model.item_cost');
    strict_1.default.ok(costQuery);
    costQuery.lifecycle = 'retired';
    const refused = (0, line_stock_fixture_js_1.applyChain)(chain, partial);
    strict_1.default.ok(refused.status === 'refused' &&
        refused.message === line_stock_js_1.LINE_STOCK_SENTENCES.costReads, 'the stock block accepted missing cost reads');
    strict_1.default.equal((0, line_stock_fixture_js_1.applyChain)([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)], partial).status, 'applied');
    for (const [label, changed] of [
        ['retired', { lifecycle: 'retired' }],
        ['write-only', { action: 'create' }],
        [
            'different resource',
            {
                resource: {
                    kind: 'entityReference',
                    targetId: 'northstar.app:entity.location',
                },
            },
        ],
    ]) {
        const restricted = structuredClone(base());
        const permission = rows(restricted, 'permissions').find((p) => p.permissionId === 'northstar.app:permission.inventory_movement_read');
        strict_1.default.ok(permission);
        if ('resource' in changed)
            Object.assign(permission.resource, {
                targetId: changed.resource.targetId,
            });
        else
            Object.assign(permission, changed);
        const result = (0, line_stock_fixture_js_1.applyChain)(chain, restricted);
        strict_1.default.ok(result.status === 'refused' &&
            result.message === line_stock_js_1.LINE_STOCK_SENTENCES.costReads, 'accepted a ' + label + ' cost permission');
        strict_1.default.equal((0, line_stock_fixture_js_1.applyChain)([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS)], restricted).status, 'applied');
    }
    const from = applied([chain[0]]);
    const to = applied(chain);
    const ids = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    const block = (id) => operation(to, id)?.documentPosting;
    strict_1.default.equal(block(ids.issueOperationId).costing, 'movingAverage', 'the issue lost its selected cost method');
    strict_1.default.equal(block(ids.returnOperationId).costing, 'movingAverage', 'the return lost its selected cost method');
    strict_1.default.equal(block(ids.returnOperationId).issueOperation, ids.issueOperationId);
    const text = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: diffOf(from, to) },
        from: from,
        to: to,
        storage: [],
    }).lines.join('\n');
    strict_1.default.ok(text.includes('moving average cost') &&
        !text.includes('Quantity only, without cost.'), 'approval did not describe the cost method');
    strict_1.default.match(refusal([...chain, (0, line_stock_fixture_js_1.lineStockMember)(PARTS)]), /already take stock/u);
    strict_1.default.match(refusal([(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS), member]), /already take stock/u);
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: base(),
        chain: chain.map(line_stock_fixture_js_1.parse).map((patch) => (0, index_js_1.preparePatchForRecording)(patch)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 1500));
});
(0, node_test_1.default)('the optional return panel prepares only a Taken slip and opens its own returns', async () => {
    const ids = (0, index_js_1.deriveLineStockIds)((0, line_stock_fixture_js_1.ent)('repair_order_lines'));
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)(PARTS, { returnPanel: true })];
    const panel = (a) => rows(a, 'surfaces').find((s) => s.surfaceId === id('surface', 'repair_order_lines_stock_slip_detail')).composition;
    const prior = panel(repairOrder());
    const slip = panel(applied(chain));
    const prepare = slip.actions.find((a) => a.label === 'Prepare return');
    strict_1.default.ok(prepare, 'missing return preparation');
    strict_1.default.deepEqual(prepare.conditions, [
        {
            value: { source: 'record', field: EXPECTED_ISSUE.state.field },
            operator: 'equals',
            compare: EXPECTED_ISSUE.state.to,
        },
    ], 'only a Taken slip can prepare a return');
    strict_1.default.deepEqual(prepare.inputs, []);
    strict_1.default.deepEqual(prepare.steps, [
        {
            stepId: ids.putBackOperationId.replace(':operation.', ':step.'),
            operation: {
                kind: 'operationReference',
                schemaVersion: 'v6',
                targetId: ids.putBackOperationId,
            },
            bindings: [
                {
                    path: ['recordId'],
                    value: { source: 'record', field: 'recordId' },
                },
            ],
        },
    ], 'the draft must use only the current slip');
    const query = (suffix) => ({
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId: id('query', 'repair_order_lines_stock_return_' + suffix),
    });
    const returns = slip.children.find((c) => c.label === 'Returns');
    strict_1.default.ok(returns, 'missing returns on the slip');
    strict_1.default.deepEqual(returns.query, query('list'));
    strict_1.default.deepEqual(returns.parent, {
        relationId: EXPECTED_RETURN.roles.originalIssue,
        value: { source: 'record', field: 'recordId' },
        ownership: 'reference',
    }, 'the panel must filter by original slip');
    strict_1.default.deepEqual(returns.columns.map((c) => c.field), [
        (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_return_name'),
        EXPECTED_RETURN.state.field,
        EXPECTED_RETURN.roles.effectiveAt,
    ]);
    const open = slip.actions.find((a) => a.label === 'Open return');
    strict_1.default.ok(open);
    strict_1.default.deepEqual(open.presentation, { placement: 'row' });
    strict_1.default.equal(open.datasetId, returns.datasetId);
    strict_1.default.deepEqual(open.steps, []);
    strict_1.default.deepEqual(open.navigate, {
        surface: {
            kind: 'surfaceReference',
            schemaVersion: 'v6',
            targetId: id('surface', 'repair_order_lines_stock_return_detail'),
        },
        query: query('get'),
        record: { source: 'selected', field: 'recordId' },
    }, 'open the selected return for confirmation');
    strict_1.default.deepEqual(slip.actions.filter((a) => a !== open && a !== prepare), prior.actions, 'legacy slips must keep their original actions');
    strict_1.default.deepEqual(slip.children.filter((c) => c !== returns), prior.children, 'legacy slips must keep their original panels');
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.base)(),
        chain: chain.map(line_stock_fixture_js_1.parse).map((p) => (0, index_js_1.preparePatchForRecording)(p)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? null : result).slice(0, 1800));
});
