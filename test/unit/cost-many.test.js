"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COST-MANY-1: any number of record types can collect cost. The first one
 * takes the manual journal exactly as before; the next join without it, and
 * no design can point a journal, or a cost, at another type afterwards.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const canonical_model_1 = require("@north-star/canonical-model");
const NS = 'northstar.app:';
const JOB = NS + 'entity.custom_jobs';
const LET = NS + 'entity.custom_lets';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const apply = (authored, change) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return (0, index_js_1.applyCustomizationPatches)(authored, [(0, index_js_1.preparePatchForRecording)(parsed.patch)], undefined, true);
};
const applied = (authored, change) => {
    const result = apply(authored, change);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const types = applied(base, {
    kind: 'changeSet',
    patches: ['Jobs', 'Lets'].map((label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        companyAccessIndex: canonical_model_1.COMPANY_ACCESS_INDEX,
        fields: [{ type: 'text', label: 'Name', required: true }],
    })),
});
const FIRST = {
    kind: 'declareJournalCostObject',
    operationId: NS + 'operation.bookkeeping_draft_post',
    scope: 'line',
    entityId: JOB,
    relationId: NS + 'relation.custom_bookkeeping_draft_post_cost_object',
};
const one = applied(types, FIRST);
(0, node_test_1.default)('the first type is drafted to the same bytes as before; the next has no journal', () => {
    strict_1.default.equal(JSON.stringify((0, index_js_1.costObjectMember)(types, JOB)), JSON.stringify(FIRST));
    strict_1.default.equal((0, index_js_1.recordCostJournal)(one), undefined);
    strict_1.default.deepEqual((0, index_js_1.costObjectMember)(one, LET), {
        kind: 'declareJournalCostObject',
        entityId: LET,
    });
});
(0, node_test_1.default)('a second type collects costs and changes nothing of the first', () => {
    const two = applied(one, (0, index_js_1.costObjectMember)(one, LET));
    strict_1.default.deepEqual(two.costObjects, [{ entityId: JOB }, { entityId: LET }]);
    for (const key of Object.keys(one))
        if (key !== 'costObjects')
            strict_1.default.deepEqual(two[key], one[key], key + ' changed');
    const again = apply(two, (0, index_js_1.costObjectMember)(two, LET));
    strict_1.default.notEqual(again.status, 'applied', 'a type was added twice');
});
(0, node_test_1.default)('a journal that names one type cannot be pointed at another', () => {
    for (const relationId of [
        FIRST.relationId,
        // A link of its own would leave the first one in place, unused.
        NS + 'relation.custom_journal_lets',
    ])
        strict_1.default.notEqual(apply(one, { ...FIRST, entityId: LET, relationId }).status, 'applied', 'a design moved the journal of one record type to another');
});
(0, node_test_1.default)('the journal, its scope and its link are named together or not at all', () => {
    for (const key of ['operationId', 'scope', 'relationId']) {
        const part = { ...FIRST };
        delete part[key];
        strict_1.default.notEqual((0, index_js_1.parseCustomizationPatch)(part).status, 'parsed', 'half a journal was accepted without ' + key);
    }
});
(0, node_test_1.default)('Customize offers the types that do not collect costs, and the review says what changes', () => {
    strict_1.default.deepEqual((0, index_js_1.costObjectTargets)(one).map((type) => type.entityId), [LET]);
    strict_1.default.deepEqual((0, index_js_1.customizationTargets)(one).costObjectTargets?.map((t) => t.label), ['Lets']);
    strict_1.default.equal((0, index_js_1.customizationTargets)(base).costObjectTargets, undefined);
    const lines = JSON.stringify((0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: one,
        storage: [],
        to: applied(one, (0, index_js_1.costObjectMember)(one, LET)),
    }));
    strict_1.default.match(lines, /Each Lets record can collect costs/u);
    strict_1.default.match(lines, /No cost already posted to another record moves/u);
});
(0, node_test_1.default)('a line table cannot collect costs beside its record', () => {
    const lined = applied(one, {
        kind: 'addLineTable',
        entity: LET,
        label: 'Extras',
        fields: [{ label: 'Note', type: 'text', required: true }],
    });
    const refused = apply(lined, {
        kind: 'declareJournalCostObject',
        entityId: LET + '_lines',
    });
    strict_1.default.notEqual(refused.status, 'applied', 'a line collects its own cost');
    strict_1.default.match(JSON.stringify(refused), /A line belongs to its record/u);
});
(0, node_test_1.default)('the form says that this change alone cannot be sent for review, and with what it can', async () => {
    const targets = (0, index_js_1.customizationTargets)(one);
    const { html } = await (0, customize_screen_js_1.renderCustomizeScreen)({
        targets: () => Promise.resolve(targets),
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
    }, 'http://local/?customize', null);
    const form = /data-customize-form="collectCosts">([\s\S]*?)<\/form>/u.exec(html)?.[1];
    strict_1.default.ok(form, 'the form is not on the screen');
    strict_1.default.match(form, /This change alone cannot be sent for review today/u);
    strict_1.default.match(form, /in one change with an invoice for the lines of the same/u);
});
