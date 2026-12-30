"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireOrderApproval = requireOrderApproval;
/**
 * The frozen design's purchase order asks for approval, set up as an owner
 * does it: two requirements drafted, approved and activated in Customize.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
async function requireOrderApproval(options) {
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    try {
        const draft = await opened.service.draft({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'requireApproval',
                    entity: 'northstar.app:entity.purchase_order',
                    action: 'Release order',
                    requesterMayDecide: true,
                },
                {
                    kind: 'requireApproval',
                    entity: 'northstar.app:entity.purchase_order_line',
                    changes: true,
                    whileIn: ['Released'],
                    requesterMayDecide: true,
                },
            ],
        }, 'declarativeEditor');
        strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
        strict_1.default.ok('patchId' in draft);
        await opened.service.approve(draft.patchId);
        await opened.service.activate(draft.patchId);
    }
    finally {
        await opened.close();
    }
}
