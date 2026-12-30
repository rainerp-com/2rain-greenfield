"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const parse = (input) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const f = (local) => 'northstar.app:field.' + local;
/** One member of every kind to which recording adds something. */
const RECORDED = [
    (0, bom_fill_fixture_js_1.fillMember)(),
    (0, line_stock_fixture_js_1.lineStockMember)(),
    (0, docgen_fixture_js_1.raiseRepairOrder)(),
    {
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        plan: { id: 'northstar.app:rate_plan.daily', version: '1' },
        billedType: 'northstar.app:entity.agreement',
        roles: {
            customer: f('agreement_customer'),
            currency: f('agreement_currency'),
            start: f('agreement_start'),
            end: f('agreement_end'),
            zone: 'America/Edmonton',
        },
        source: { kind: 'agreedInterval' },
    },
    {
        kind: 'addField',
        entity: 'northstar.app:entity.location',
        field: { type: 'text', label: 'Dock note' },
    },
    (0, docgen_fixture_js_1.docgenTypes)().patches[0],
];
const NONE = {};
(0, node_test_1.default)('each kind that recording completes comes back to the same bytes, alone and in a set', () => {
    const members = RECORDED.map((member) => (0, index_js_2.preparePatchForRecording)(parse(member)));
    for (const [index, stored] of [
        ...members,
        { kind: 'changeSet', patches: members },
    ].entries()) {
        const authored = (0, index_js_2.authoredFromStored)(stored);
        strict_1.default.ok(authored);
        strict_1.default.ok(!JSON.stringify(authored).includes('"ids"'), String(index));
        strict_1.default.ok((0, index_js_2.recordsAsStored)(authored, stored, undefined, NONE), stored.kind);
        if (index < members.length)
            strict_1.default.equal((0, index_js_1.canonicalize)(stored) === (0, index_js_1.canonicalize)(parse(RECORDED[index])), false, stored.kind + ' is not completed by recording: take it off this list');
    }
});
(0, node_test_1.default)('an ID somebody wrote by hand never comes back as the stored bytes', () => {
    for (const member of RECORDED.slice(0, 4)) {
        const stored = (0, index_js_2.preparePatchForRecording)(parse(member));
        const ids = stored.ids;
        const [name] = Object.keys(ids);
        const forged = {
            ...stored,
            ids: { ...ids, [name]: ids[name] + '_x' },
        };
        for (const change of [
            forged,
            { kind: 'changeSet', patches: [forged] },
        ])
            strict_1.default.equal((0, index_js_2.recordsAsStored)((0, index_js_2.authoredFromStored)(change), change, undefined, NONE), false, 'a hand-written server ID was accepted: ' + stored.kind);
    }
});
(0, node_test_1.default)('a set that carries a sharing choice or its report is not rebuilt here', () => {
    for (const part of ['reuse', 'reuseReport'])
        strict_1.default.equal((0, index_js_2.authoredFromStored)({
            kind: 'changeSet',
            patches: [],
            [part]: [],
        }), undefined);
});
(0, node_test_1.default)('no openable kind is recorded with an ID this rebuild does not know', () => {
    // The kinds whose authored form refuses `ids`; a new one joins RECORDED.
    const known = ['bindRatePlan', 'declareDocumentGeneration'].concat([
        'declareLineFill',
        'declareLineStock',
    ]);
    const withIds = index_js_2.CUSTOMIZATION_PATCH_KINDS.filter((kind) => {
        const parsed = (0, index_js_2.parseCustomizationPatch)({ kind, ids: 'x' });
        return (parsed.status === 'invalid' &&
            parsed.issues.some((issue) => /^ids\b/u.test(issue)));
    });
    strict_1.default.deepEqual(withIds
        .filter((kind) => [...staff_review_kinds_js_1.STAFF_KINDS_OPENABLE, ...staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW].includes(kind))
        .sort(), known);
});
