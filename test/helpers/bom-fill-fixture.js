"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.firstParty = exports.handWrittenFill = exports.memberFillId = void 0;
exports.fillMember = fillMember;
exports.recorded = recorded;
exports.applyWith = applyWith;
exports.memberFixture = memberFixture;
/**
 * BOM-1: "Fill lines from a linked record" (`declareLineFill`) over the X29
 * Pattern -> Sheet fixture. The member is the X29 hand-written fill, said
 * through Customize; its recorded ID is derived from the link.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const line_fill_fixture_js_1 = require("./line-fill-fixture.js");
/** The ID the member records for the Sheet's Pattern link. */
exports.memberFillId = (0, line_fill_fixture_js_1.id)('operation', 'sheet_fill_pattern');
/** The same fill, written by hand as X29 JSON (design read, amendment 4). */
exports.handWrittenFill = { ...structuredClone(line_fill_fixture_js_1.fill), id: exports.memberFillId };
function fillMember(over = {}) {
    return {
        kind: 'declareLineFill',
        schemaVersion: 'v6',
        recordType: line_fill_fixture_js_1.fill.targetEntity,
        lines: line_fill_fixture_js_1.fill.targetLines,
        sourceLink: line_fill_fixture_js_1.fill.sourceLink,
        sourceLines: line_fill_fixture_js_1.fill.sourceLines,
        quantity: line_fill_fixture_js_1.fill.scale.targetQuantityField,
        batch: line_fill_fixture_js_1.fill.scale.sourceBatchField,
        map: structuredClone(line_fill_fixture_js_1.fill.map),
        states: [...line_fill_fixture_js_1.fill.allowedStates],
        ...over,
    };
}
const firstParty = () => (0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
exports.firstParty = firstParty;
function recorded(member) {
    return (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(member));
}
/** Apply the host chain, then the given members; the outcome as is. */
function applyWith(members, extraHost = []) {
    return (0, index_js_1.applyCustomizationPatches)((0, exports.firstParty)(), [
        ...(0, line_fill_fixture_js_1.fillHostPatches)(false, {}, extraHost).map((p) => index_js_1.CustomizationPatchSchema.parse(p)),
        ...members.map(recorded),
    ]);
}
/** The host chain plus the member, applied. */
function memberFixture(member = fillMember(), extraHost = []) {
    const result = applyWith([member], extraHost);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return {
        authored: result.authored,
        bindings: result.permissionBindings,
    };
}
