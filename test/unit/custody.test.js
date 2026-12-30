"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const filtered_aggregates_js_1 = require("../../packages/canonical-model/src/filtered-aggregates.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const custody_js_1 = require("../../packages/canonical-model/src/custody.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const custody_fixture_js_1 = require("../helpers/custody-fixture.js");
(0, node_test_1.default)('a dispatch and a waybill detail compile with distinct fields and opposite custody directions', () => {
    strict_1.default.ok((0, custody_fixture_js_1.custodyApplication)().application);
});
(0, node_test_1.default)('a generic writer on the declared history is refused', () => {
    const { authored } = (0, custody_fixture_js_1.custodyFixture)();
    const op = structuredClone(authored.operations.find((o) => o.operationId.endsWith('dispatch_update')));
    op.operationId = 'northstar.app:operation.custom_edit_history';
    op.effect.entity.targetId = 'northstar.app:entity.custom_handback';
    authored.operations.push(op);
    strict_1.default.ok((0, custody_js_1.custodyDeclarationProblem)((0, index_js_1.normalizeApplicationPackage)(authored)));
});
(0, node_test_1.default)('a second source cannot redirect attribution in a shared custody history', () => {
    const { authored } = (0, custody_fixture_js_1.custodyFixture)();
    const op = authored.operations.find((o) => o.operationId.endsWith('intake_detail_return'));
    const event = op.custody.event;
    [event.sourceFieldId, event.actorFieldId] = [
        event.actorFieldId,
        event.sourceFieldId,
    ];
    strict_1.default.ok((0, custody_js_1.custodyDeclarationProblem)((0, index_js_1.normalizeApplicationPackage)(authored)));
});
(0, node_test_1.default)('the aggregate admits only the declared bounded writer on its own relation and cap', () => {
    const { authored } = (0, custody_fixture_js_1.custodyFixture)();
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal(normalized.languageVersion, 'v6');
    if (normalized.languageVersion !== 'v6')
        throw new Error('expected v6');
    const bound = normalized.rollups.find((r) => r.fieldId.endsWith('_holding_balance'));
    const event = 'northstar.app:entity.custom_handback';
    strict_1.default.ok((0, filtered_aggregates_js_1.directlyWrittenEntityIds)(normalized).has(event));
    strict_1.default.ok(!(0, filtered_aggregates_js_1.directlyWrittenEntityIds)(normalized, bound).has(event));
    strict_1.default.ok((0, filtered_aggregates_js_1.directlyWrittenEntityIds)(normalized, {
        ...bound,
        maximumLines: bound.maximumLines + 1,
    }).has(event));
    const other = structuredClone(authored.operations.find((operation) => operation.effect.kind === 'registeredCapabilityEffect' &&
        !operation.custody));
    other.operationId = 'northstar.app:operation.custom_other_writer';
    other.readBack.targetId = 'northstar.app:query.custom_handback_get';
    authored.operations.push(other);
    const revision = (0, index_js_1.normalizeApplicationPackage)(authored);
    if (revision.languageVersion !== 'v6')
        throw new Error('expected v6');
    strict_1.default.ok((0, filtered_aggregates_js_1.directlyWrittenEntityIds)(revision, bound).has(event));
    strict_1.default.equal((0, line_totals_js_1.bindLineTotals)(revision).status, 'refused');
});
