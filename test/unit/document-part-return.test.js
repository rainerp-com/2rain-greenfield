"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RETURN-PART-1: the declaration of a return with its own lines
 * (documentStock/v7), what the compiler refuses, and which lines a return
 * chooses. The posting itself is on PostgreSQL
 * (test/postgres/document-stock-part-return*.test.ts).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const inventory_document_posting_js_1 = require("../../packages/canonical-model/src/inventory-document-posting.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const document_stock_part_return_js_1 = require("../../packages/postgres-provider/src/document-stock-part-return.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const helpers_js_1 = require("../compiler/helpers.js");
const document_stock_fixture_js_1 = require("../helpers/document-stock-fixture.js");
const reasons = (change) => {
    const f = (0, document_stock_fixture_js_1.stockIssueFixture)();
    f.block.bindingVersion = 'documentStock/v2';
    const { block } = (0, document_stock_fixture_js_1.addFullReturn)(f, 'custom_material_slip', true);
    change({ app: f.app, block });
    const result = (0, index_js_1.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(f.app)));
    return result.status === 'failed'
        ? result.diagnostics.map((d) => d.rule)
        : [];
};
const row = (app, collection, key, id) => app[collection].find((r) => r[key] === id);
(0, node_test_1.default)('a return with its own lines compiles, and asks for its own reader', () => {
    strict_1.default.deepEqual(reasons(() => { }), []);
    const f = (0, document_stock_fixture_js_1.stockIssueApplication)('part', true, true);
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)(f.application).application;
    strict_1.default.equal(release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_1.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, inventory_document_posting_js_1.STOCK_PART_RETURN_OPERATION_READER);
    strict_1.default.equal(f.storage.documentStock?.version, 11);
    const reads = f.storage.documentStock.operations.find((o) => o.block.effect === 'return').reads;
    strict_1.default.ok(reads.some((r) => r.entityId === f.fullReturn.block.lines.entity && r.permissionId), 'putting back needs no read of the return lines');
});
(0, node_test_1.default)('a return line must be the return’s own child, of a line of its issue, with an exact quantity', () => {
    const expect = (reason, change, why) => strict_1.default.ok(reasons(change).includes(reason), why);
    expect('lines', ({ block }) => {
        block.lines.relation = block.lines.originalLine;
    }, 'a line that is not the child of the return');
    expect('lines', ({ block }) => {
        block.lines.entity = block.header.entity;
    }, 'the return is no line of itself');
    expect('lines.originalLine', ({ app, block }) => {
        row(app, 'relations', 'relationId', block.lines.originalLine).targetEntity.targetId = block.header.entity;
    }, 'a line of another document');
    expect('lines.quantity', ({ app, block }) => {
        row(app, 'fields', 'fieldId', block.lines.quantity).presence = 'optional';
    }, 'a line without a quantity');
    expect('lines.quantity', ({ app, block }) => {
        row(app, 'fields', 'fieldId', block.lines.quantity).fieldType.scale += 1;
    }, 'more decimals than the issue keeps');
});
(0, node_test_1.default)('a return chooses its lines: typed, everything still out, or what it already posted', () => {
    const out = [
        { id: 'a', quantity: '7', returned: '2', own: null },
        { id: 'b', quantity: '1.25', returned: '1.25', own: null },
        { id: 'c', quantity: '0.5', returned: '0.125', own: null },
    ];
    const typed = (line, quantity, id = 'r1') => ({
        id,
        revision: '1',
        line,
        quantity,
    });
    const chosen = (...lines) => (0, document_stock_part_return_js_1.chooseReturnLines)(...lines).rows.map((r) => [r.id, r.quantity]);
    strict_1.default.deepEqual(chosen(out, []), [
        ['a', '5'],
        ['c', '0.375'],
    ]);
    strict_1.default.deepEqual(chosen(out, [typed('a', '5')]), [['a', '5']]);
    for (const [lines, sentence] of [
        [[typed('a', '6')], 'Only 5 is still out, not 6.'],
        [[typed('a', '0')], 'Enter a quantity above zero'],
        [[typed('a', '-1')], 'Enter a quantity above zero'],
        [[typed('a', null)], 'Enter a quantity above zero'],
        [[typed('b', '1')], 'Everything taken on this line is already back.'],
        [[typed('z', '1')], 'not a line of this slip'],
        [[typed(null, '1')], 'not a line of this slip'],
        [[typed('a', '1'), typed('a', '1', 'r2')], 'once on one slip'],
    ])
        strict_1.default.throws(() => (0, document_stock_part_return_js_1.chooseReturnLines)(out, lines), (error) => 'code' in error &&
            error.code === 'INVENTORY_DOCUMENT_RETURN_QUANTITY' &&
            error.message.includes(sentence), sentence);
    // Posted: what it posted, whatever a later return left.
    const later = [{ ...out[0], returned: '7', own: '2' }, out[1]];
    strict_1.default.deepEqual(chosen(later, [typed('a', '2')]), [['a', '2']]);
    strict_1.default.deepEqual(chosen(later, []), [['a', '2']]);
    // A return cannot be chosen from a basis that states no returned quantity.
    strict_1.default.throws(() => (0, document_stock_part_return_js_1.chooseReturnLines)([{ ...out[0], returned: null }], [typed('a', '1')]));
});
