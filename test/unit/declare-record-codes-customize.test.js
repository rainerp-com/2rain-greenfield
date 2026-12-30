"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCAN-1: which record types have codes to scan, as Customize, the compiler
 * and the drafter see it. Without the part a design is what it was. "Plain" is
 * a type made up for the test: the block knows no type by name.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_codes_js_1 = require("../../packages/canonical-model/src/record-codes.js");
const declare_record_codes_js_1 = require("../../packages/customization/src/change-kinds/declare-record-codes.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const has = (entity, codes = 'addAndMake') => ({
    kind: 'declareRecordCodes',
    entity,
    codes,
});
const refused = (...chain) => {
    const outcome = (0, change_history_fixture_js_1.applyChain)([...(0, change_history_fixture_js_1.orderTypes)(), ...chain]);
    strict_1.default.equal(outcome.status, 'refused', JSON.stringify(outcome).slice(0, 200));
    return outcome;
};
(0, node_test_1.default)('a type has codes, in one way or the other, and none again without a trace', () => {
    const before = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    const on = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN)]);
    strict_1.default.deepEqual(on.recordCodes, [{ entityId: change_history_fixture_js_1.PLAIN, makes: true }]);
    const rest = { ...on };
    delete rest.recordCodes;
    strict_1.default.deepEqual(rest, before, 'no permission, action or field is written');
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN), has(change_history_fixture_js_1.PLAIN, 'add')]).recordCodes, [{ entityId: change_history_fixture_js_1.PLAIN, makes: false }]);
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN), has(change_history_fixture_js_1.PLAIN, 'none')]), before);
    const floors = (source) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(structuredClone(source)));
    strict_1.default.ok(!floors(before).includes(record_codes_js_1.RECORD_CODE_OPERATION_READER));
    strict_1.default.equal(Math.max(...floors(on)), record_codes_js_1.RECORD_CODE_OPERATION_READER);
});
(0, node_test_1.default)('what cannot have codes, or would change nothing, is refused in words', () => {
    strict_1.default.match(refused(has(change_history_fixture_js_1.PLAIN), has(change_history_fixture_js_1.PLAIN)).message, /already have codes/u);
    strict_1.default.match(refused(has(change_history_fixture_js_1.PLAIN, 'none')).message, /have no codes/u);
    const lines = refused(has(change_history_fixture_js_1.LINES));
    strict_1.default.equal(lines.code, 'CUSTOMIZE_RECORD_CODES_INVALID');
    strict_1.default.match(lines.message, /no page of its own/u);
    // The compiler asks the same question of a design written by hand.
    const base = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    strict_1.default.equal((0, record_codes_js_1.recordCodeProblem)({
        ...base,
        recordCodes: [{ entityId: change_history_fixture_js_1.LINES, makes: true }],
    })?.entityId, change_history_fixture_js_1.LINES);
});
(0, node_test_1.default)('every type with a page and an edit is offered, built in or made up', () => {
    const offered = (0, declare_record_codes_js_1.recordCodesOffers)((0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)()));
    const types = new Set(offered.map((one) => one.entityId));
    for (const entity of [
        change_history_fixture_js_1.PLAIN,
        change_history_fixture_js_1.ORDER,
        ...['item', 'party', 'location'].map((name) => `${change_history_fixture_js_1.NS}:entity.${name}`),
    ])
        strict_1.default.ok(types.has(entity), entity);
    strict_1.default.ok(!types.has(change_history_fixture_js_1.LINES));
    const now = (0, declare_record_codes_js_1.recordCodesOffers)((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN)]));
    strict_1.default.deepEqual(now
        .filter((one) => one.entityId === change_history_fixture_js_1.PLAIN)
        .map(({ codes, camera }) => [codes, camera]), [
        ['add', undefined],
        ['none', undefined],
        ['addAndMake', 'on'],
    ]);
});
(0, node_test_1.default)('the rights are those of the type itself', () => {
    const [bound] = (0, record_codes_js_1.bindRecordCodes)((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN)]));
    strict_1.default.deepEqual(bound, {
        entityId: change_history_fixture_js_1.PLAIN,
        makes: true,
        readPermissionId: `${change_history_fixture_js_1.NS}:permission.custom_plain_read`,
        editOperationId: `${change_history_fixture_js_1.NS}:operation.custom_plain_update`,
        editPermissionId: `${change_history_fixture_js_1.NS}:permission.custom_plain_update`,
    });
});
(0, node_test_1.default)('the approver reads who may use codes and that they give no right', () => {
    const from = (0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)());
    const to = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN)]);
    const [sentence, ...more] = (0, declare_record_codes_js_1.recordCodesSentences)(from, to);
    strict_1.default.deepEqual(more, []);
    strict_1.default.match(sentence, /and codes made here/u);
    strict_1.default.match(sentence, /Whoever may edit the record/u);
    strict_1.default.match(sentence, /gives nobody a right/u);
    const only = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN, 'add')]);
    strict_1.default.match((0, declare_record_codes_js_1.recordCodesSentences)(to, only)[0], /no codes are made here/u);
    strict_1.default.match((0, declare_record_codes_js_1.recordCodesSentences)(to, from)[0], /no longer have codes/u);
    strict_1.default.deepEqual((0, declare_record_codes_js_1.recordCodesSentences)(to, to), []);
});
(0, node_test_1.default)('the camera is turned on by itself, stays when the codes change, and is told in words', () => {
    const eye = { ...has(change_history_fixture_js_1.PLAIN), camera: 'on' };
    const codes = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN)]);
    const on = (0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), has(change_history_fixture_js_1.PLAIN), eye]);
    strict_1.default.deepEqual(on.recordCodes, [
        { entityId: change_history_fixture_js_1.PLAIN, makes: true, camera: true },
    ]);
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), eye, has(change_history_fixture_js_1.PLAIN, 'add')]).recordCodes, [{ entityId: change_history_fixture_js_1.PLAIN, makes: false, camera: true }]);
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([...(0, change_history_fixture_js_1.orderTypes)(), eye, { ...has(change_history_fixture_js_1.PLAIN), camera: 'off' }]), codes);
    strict_1.default.match(refused(eye, eye).message, /already/u);
    const said = (0, declare_record_codes_js_1.recordCodesSentences)(codes, on).join(' ');
    strict_1.default.match(said, /The pictures stay on the phone/u);
    strict_1.default.match(said, /iPhones among them, are told so/u);
    strict_1.default.match((0, declare_record_codes_js_1.recordCodesSentences)(on, codes).join(' '), /no longer lets the camera of a phone read codes/u);
});
(0, node_test_1.default)('the form and the drafter give the same change', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(structuredClone((0, change_history_fixture_js_1.authoredWith)((0, change_history_fixture_js_1.orderTypes)()))));
    const offer = customization
        .changeKindOffers(declare_record_codes_js_1.recordCodesKind, targets)
        .find((one) => {
        const { entityId, codes } = one;
        return entityId === change_history_fixture_js_1.PLAIN && codes === 'addAndMake';
    });
    strict_1.default.ok(offer);
    const input = customization.changeKindFormInput(declare_record_codes_js_1.recordCodesKind, offer, {});
    strict_1.default.deepEqual(input, has(change_history_fixture_js_1.PLAIN));
    const [built] = customization.changeKindMembers(declare_record_codes_js_1.recordCodesKind, input, targets);
    let asked = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareRecordCodes'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-record-codes',
        next() {
            const answer = answers[asked++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    }, 'Let me scan a barcode on plain records', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
