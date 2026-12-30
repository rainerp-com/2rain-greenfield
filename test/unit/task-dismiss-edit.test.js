"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// BATCH-249B: who may Dismiss another person's unfinished Task is decided by
// the general edit of the record's type -- every active update of that type,
// eligible for the person -- never by the first update in catalog order,
// which may be a narrow one (a notes-only edit).
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
function shippedCatalog() {
    const release = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    for (const artifact of release.application.artifacts) {
        const text = Buffer.from(artifact.canonicalBytesBase64, 'base64').toString('utf8');
        if (text.startsWith('{"kind":"operationCatalogPayload'))
            return JSON.parse(text);
    }
    throw new Error('no operation catalog in the shipped release');
}
const ITEM = 'northstar.app:entity.item';
const GENERAL = 'northstar.app:operation.item_update';
const NARROW = 'northstar.app:operation.item_update_notes_only';
/** The shipped catalog with a narrow item update listed before the general one. */
function withNarrowUpdateFirst() {
    const payload = shippedCatalog();
    const general = payload.operations.find((op) => op.operationId === GENERAL);
    strict_1.default.ok(general, 'the shipped release has no item update');
    strict_1.default.equal(general.effect.kind, 'updateRecordEffect');
    strict_1.default.equal(general.effect.entity?.targetId, ITEM);
    const narrow = { ...structuredClone(general), operationId: NARROW };
    return { ...payload, operations: [narrow, ...payload.operations] };
}
const view = (payload) => ({
    projections: { operation: { payload } },
});
/** A policy preview that admits exactly the `held` operations. */
function holding(...held) {
    const asked = [];
    return {
        asked,
        gateways: {
            operationGateway: {
                async previewTaskEligibility(_view, operationIds) {
                    asked.push([...operationIds]);
                    return operationIds.length > 0 &&
                        operationIds.every((id) => held.includes(id))
                        ? 'eligible'
                        : 'ineligible';
                },
            },
        },
    };
}
(0, node_test_1.default)('holding only a narrow update listed first does not make a person an editor who may dismiss', async () => {
    const payload = withNarrowUpdateFirst();
    const narrowOnly = holding(NARROW);
    strict_1.default.equal(await (0, surface_composition_js_1.mayEditRecord)(view(payload), narrowOnly.gateways, ITEM, null), false, 'the first update in catalog order was enough to dismiss');
    strict_1.default.ok(narrowOnly.asked[0].includes(GENERAL));
    const general = holding(NARROW, GENERAL);
    strict_1.default.equal(await (0, surface_composition_js_1.mayEditRecord)(view(payload), general.gateways, ITEM, null), true);
});
(0, node_test_1.default)('a record type with no active update, or a failing preview, answers no', async () => {
    const payload = shippedCatalog();
    const none = holding(GENERAL);
    strict_1.default.equal(await (0, surface_composition_js_1.mayEditRecord)(view({
        ...payload,
        operations: payload.operations.filter((op) => !(op.effect.kind === 'updateRecordEffect' &&
            op.effect.entity?.targetId === ITEM)),
    }), none.gateways, ITEM, null), false);
    strict_1.default.deepEqual(none.asked, [], 'a preview was asked with no update');
    strict_1.default.equal(await (0, surface_composition_js_1.mayEditRecord)(view(payload), {
        operationGateway: {
            previewTaskEligibility: () => Promise.reject(new Error('down')),
        },
    }, ITEM, null), false);
});
