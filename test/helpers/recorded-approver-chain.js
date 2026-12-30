"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.customerNote = exports.approverRole = exports.recordedApprover = exports.RECORDED_APPROVER_PATH = void 0;
exports.recordedApproverChanges = recordedApproverChanges;
exports.replayed = replayed;
/**
 * READ-RIGHT-1, review round 2: seven changes a company published before a
 * named approver had to be able to read what they approve. The fifth names a
 * role that holds the bookings right of the Visit and not its read, which the
 * compiler of that time accepted. `test/fixtures/stored-reads/
 * recorded-approver.json` holds them with the root each had then.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const sandbox_chain_js_1 = require("../../packages/customization/src/sandbox-chain.js");
const combined_business_js_1 = require("./combined-business.js");
const linked_move_fixture_js_1 = require("./linked-move-fixture.js");
const read_right_fixture_js_1 = require("./read-right-fixture.js");
const LINES = 'northstar.app:permission.custom_visit_lines';
exports.RECORDED_APPROVER_PATH = 'test/fixtures/stored-reads/recorded-approver.json';
const recordedApprover = (path = exports.RECORDED_APPROVER_PATH) => JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
exports.recordedApprover = recordedApprover;
/** A role that approves the edits of the Visit's lines. */
const approverRole = (roleKey, label, ...extra) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey,
        label,
        applicationPermissions: [
            read_right_fixture_js_1.APPROVE_LINES,
            read_right_fixture_js_1.VISIT_BOOKINGS,
            `${LINES}_read`,
            `${LINES}_update`,
            ...extra,
        ],
    },
});
exports.approverRole = approverRole;
exports.customerNote = {
    kind: 'addField',
    entity: linked_move_fixture_js_1.visitId,
    field: { label: 'Customer note', type: 'text' },
};
/** The seven changes, made anew; `settled` numbers the drafted views' IDs. */
function recordedApproverChanges(settled) {
    const { before, step } = (0, linked_move_fixture_js_1.linkedMoveChain)(combined_business_js_1.base);
    const visit = {
        kind: 'changeSet',
        patches: [
            // A rule cannot travel in a set; these changes do not need theirs.
            ...before.filter(({ kind }) => kind !== 'addValidation'),
            step,
            {
                kind: 'addLineTable',
                entity: linked_move_fixture_js_1.visitId,
                label: 'Items',
                fields: [
                    { label: 'Item', type: 'text' },
                    { label: 'Quantity', type: 'number' },
                ],
            },
        ],
    };
    const applied = (0, index_js_1.applyCustomizationPatches)(combined_business_js_1.base, [visit]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const calendar = (0, index_js_1.draftResourceRowsRevision)(applied.authored, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Visit day',
        entity: linked_move_fixture_js_1.visitId,
    });
    return settled([
        visit,
        calendar,
        (0, read_right_fixture_js_1.approveLineChanges)(),
        (0, exports.approverRole)('dispatcher', 'Dispatcher'),
        (0, read_right_fixture_js_1.approveLineChanges)('dispatcher'),
        (0, exports.approverRole)('dispatcher', 'Dispatcher', read_right_fixture_js_1.VISIT_READ),
        exports.customerNote,
    ]).map((change) => (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(change)));
}
/** What every save, review and upgrade does first with the recorded changes. */
function replayed(chain, startAt = 0) {
    return (0, sandbox_chain_js_1.compileChain)({
        acknowledgement: combined_business_js_1.acknowledgement,
        base: combined_business_js_1.base,
        chain,
        tip: (0, index_js_1.serializeRelease)(combined_business_js_1.tip),
        startAt,
    }, {
        kind: 'processIsolatedCompile',
        heapLimitBytes: 2 * 1024 * 1024 * 1024,
        wallClockLimitMilliseconds: 120_000,
    });
}
