"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.approveLineChanges = exports.APPROVE_LINES = exports.VISIT_BOOKINGS = exports.VISIT_READ = exports.VISIT_BOOKING_DETAIL = exports.VISIT_GET = exports.lineQuantity = exports.lineUpdateOp = exports.visitLinesId = void 0;
exports.bookedLinesAuthored = bookedLinesAuthored;
exports.change = change;
exports.readRightRelease = readRightRelease;
exports.pinnedViewOf = pinnedViewOf;
/**
 * READ-RIGHT-1: the LINKED-STEP-MOVE world where the Visit has a line table
 * whose edits need an approval while it is Out, and a calendar that shows its
 * bookings. The calendar gives the Visit a second single-record query
 * (`custom_visit_booking_detail`) that asks the bookings right, not the right
 * to read the Visit, and stands before the Visit's own read in the catalog.
 * Every piece goes through the Customize members.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const linked_move_fixture_js_1 = require("./linked-move-fixture.js");
const NS = 'northstar.app';
exports.visitLinesId = `${NS}:entity.custom_visit_lines`;
exports.lineUpdateOp = `${NS}:operation.custom_visit_lines_update`;
exports.lineQuantity = `${NS}:field.custom_visit_lines_quantity`;
exports.VISIT_GET = `${NS}:query.custom_visit_get`;
exports.VISIT_BOOKING_DETAIL = `${NS}:query.custom_visit_booking_detail`;
exports.VISIT_READ = `${NS}:permission.custom_visit_read`;
exports.VISIT_BOOKINGS = `${NS}:permission.custom_visit_bookings`;
exports.APPROVE_LINES = `${NS}:permission.custom_visit_approve_line_changes`;
/** The Visit with lines and its bookings calendar; edits need no approval. */
function bookedLinesAuthored() {
    const lined = (0, linked_move_fixture_js_1.linkedMoveAuthored)([
        {
            kind: 'addLineTable',
            entity: linked_move_fixture_js_1.visitId,
            label: 'Items',
            fields: [
                { label: 'Item', type: 'text' },
                { label: 'Quantity', type: 'number' },
            ],
        },
    ]);
    return change(lined, [
        (0, index_js_1.draftResourceRowsRevision)(lined, {
            kind: 'addCalendarResourceRowsRevision',
            label: 'Visit day',
            entity: linked_move_fixture_js_1.visitId,
        }),
    ]);
}
const approveLineChanges = (roleKey) => ({
    kind: 'requireApproval',
    entity: exports.visitLinesId,
    changes: true,
    whileIn: ['Out'],
    ...(roleKey === undefined ? {} : { approver: { kind: 'role', roleKey } }),
});
exports.approveLineChanges = approveLineChanges;
function change(from, patches) {
    const result = (0, index_js_1.applyCustomizationPatches)(from, patches);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
    const { authored } = result;
    authored.package = from.package;
    return authored;
}
let fixture;
/** The compiled release with the approval (cached per process). */
function readRightRelease() {
    if (!fixture) {
        const authored = change(bookedLinesAuthored(), [(0, exports.approveLineChanges)()]);
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
/** The pinned projections of a release, for unit tests without a database. */
function pinnedViewOf(release) {
    const { applications } = release;
    const head = applications.at(-1);
    const decode = (hash) => JSON.parse(Buffer.from(head.artifacts.find(({ contentHash }) => contentHash === hash)
        .canonicalBytesBase64, 'base64').toString('utf8'));
    const projection = (family) => {
        const reference = head.releaseManifest.projections.find(({ familyId }) => familyId === `northstar.compiler:projection-family.${family}`);
        const { chunks } = decode(reference.artifactRoot);
        return { ...reference, payload: decode(chunks[0].contentHash) };
    };
    return {
        projections: {
            operation: projection('operation-catalog'),
            query: projection('query-catalog'),
            surface: projection('surface-manifest'),
        },
    };
}
