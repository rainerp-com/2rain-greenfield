"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withPartReturns = withPartReturns;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
/**
 * RETURN-PART-1, TEST FIXTURE ONLY: the design "Lines take stock" makes, with
 * its return given lines of its own (documentStock/v7). Customize does not
 * write this yet. The line table and its link are ordinary Customize changes;
 * only the return's binding is set by hand.
 */
function withPartReturns(authored, hostLineEntityId, scale) {
    const ids = (0, index_js_1.deriveLineStockIds)(hostLineEntityId);
    const entity = ids.returnEntityId + '_lines';
    const before = new Set(authored.relations.map((r) => r.relationId));
    const applied = (0, index_js_1.applyCustomizationPatches)(authored, [
        (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addLineTable',
                    entity: ids.returnEntityId,
                    label: 'Lines',
                    fields: [
                        { label: 'Quantity', type: 'decimal', scale, required: true },
                        // A line table names its lines with a text field.
                        { label: 'Note', type: 'text' },
                    ],
                },
                {
                    kind: 'addLink',
                    entity,
                    label: 'Slip line',
                    target: ids.slipLineEntityId,
                    required: true,
                },
            ],
        })),
    ], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
    const next = applied.authored;
    const added = next.relations.filter((r) => !before.has(r.relationId));
    const to = (target) => {
        const found = added.filter((r) => r.targetEntity.targetId === target);
        strict_1.default.equal(found.length, 1, target);
        return String(found[0].relationId);
    };
    // The return's pages belong to the record's workspace, its lines' too.
    const hostList = `${hostLineEntityId
        .replace(':entity.', ':surface.')
        .replace(/_lines$/u, '')}_list`;
    const returnLocal = ids.returnEntityId.split(':entity.')[1];
    for (const surface of next.surfaces) {
        const workspace = surface.workspace;
        if (String(workspace?.ownerSurfaceId).includes(`.${returnLocal}_`))
            workspace.ownerSurfaceId = hostList;
    }
    const back = next.operations.find((o) => o.operationId === ids.returnOperationId);
    back.documentPosting = {
        ...back.documentPosting,
        bindingVersion: 'documentStock/v7',
        lines: {
            entity,
            relation: to(ids.returnEntityId),
            originalLine: to(ids.slipLineEntityId),
            quantity: entity.replace(':entity.', ':field.') + '_quantity',
        },
    };
    return next;
}
