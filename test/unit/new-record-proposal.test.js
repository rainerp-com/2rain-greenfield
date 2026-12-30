"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * AI-NEW-RECORD-1: what the signed-in Builder's assistant may propose for "New
 * record with lines": only links the author may read, only choices the form
 * accepts, and never through the drafter that saves. Scripted models only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const new_record_proposal_js_1 = require("../helpers/new-record-proposal.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const ns = 'northstar.app:';
const authored = (0, line_stock_fixture_js_1.baseWithArrivals)();
const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
const PARTY = { target: ns + 'entity.party', label: 'Customer' };
const ITEM = { target: ns + 'entity.item', label: 'Product' };
const LOCATION = { target: ns + 'entity.location', label: 'Location' };
const typed = (document = {}) => ({
    label: 'Jobs',
    fieldType: 'exactDecimal',
    document: {
        linesLabel: 'Work lines',
        valueLabel: 'Quantity',
        ...document,
    },
});
const propose = async (answers, readable = [PARTY, ITEM]) => {
    const turns = [];
    const answer = await (0, index_js_2.proposeLinkedDocument)((0, new_record_proposal_js_1.selectionModel)(answers, turns), 'Track jobs for customers', { definition, parent: LOCATION, readable });
    return { answer, turns };
};
(0, node_test_1.default)('a link the author may not read is neither shown to the model nor accepted from it', async () => {
    const unreadable = (0, new_record_proposal_js_1.asSelection)(typed({ headerReference: PARTY }));
    const { answer, turns } = await propose([unreadable], [ITEM]);
    strict_1.default.equal(answer.status, 'invalid', 'a link the author may not read was proposed');
    strict_1.default.equal(turns.length, 3, 'one answer and at most two repairs');
    // The model was told neither its ID nor that it exists.
    const told = JSON.stringify([turns[0].system, turns[0].tools]);
    strict_1.default.ok(told.includes(ITEM.target));
    strict_1.default.ok(!told.includes(PARTY.target));
    // A repaired answer that keeps to the list is proposed.
    const repaired = await propose([unreadable, (0, new_record_proposal_js_1.asSelection)(typed({ reference: ITEM }))], [ITEM]);
    strict_1.default.equal(repaired.answer.status, 'proposed');
    strict_1.default.equal(repaired.turns.length, 2);
    // With nothing readable, neither link is offered at all.
    const none = await propose([(0, new_record_proposal_js_1.asSelection)(typed())], []);
    strict_1.default.equal(none.answer.status, 'proposed');
    strict_1.default.doesNotMatch(JSON.stringify(none.turns[0].tools[0].inputSchema), /headerReference|"reference"/u);
});
(0, node_test_1.default)('every stock and unit choice of the form is proposed as typed', async () => {
    for (const [fieldType, document] of [
        ['number', { reference: ITEM, stock: true }],
        ['number', { reference: ITEM, stock: 'withCost' }],
        [
            'exactDecimal',
            { reference: ITEM, stock: 'withCost', enteredUnits: true },
        ],
        ['date', {}],
        ['yesNo', { columns: [{ label: 'Code', format: 'code' }] }],
        ['text', { columns: [{ label: 'Rate', format: 'exactDecimal' }] }],
    ]) {
        const choice = {
            ...typed(document),
            fieldType,
        };
        const { answer } = await propose([(0, new_record_proposal_js_1.asSelection)(choice)]);
        strict_1.default.deepEqual(answer, { status: 'proposed', ...choice });
        strict_1.default.ok((0, index_js_2.draftLinkedDocument)(authored, LOCATION.target, choice.label, fieldType, choice.document));
    }
    // An unticked box is the same as one that is not named.
    const { answer } = await propose([
        { ...(0, new_record_proposal_js_1.asSelection)(typed()), timeEntries: false, columns: [] },
    ]);
    strict_1.default.deepEqual(answer, { status: 'proposed', ...typed() });
});
(0, node_test_1.default)('choices the form refuses go back to the model, never to the person', async () => {
    const refused = async (over) => (await propose([{ ...(0, new_record_proposal_js_1.asSelection)(typed()), ...over }])).answer.status;
    // No item to take, no approval without an Open record, no invoice without
    // a customer, a field name already in use, an unknown key.
    strict_1.default.equal(await refused({ stock: 'take' }), 'invalid');
    strict_1.default.equal(await refused({ openApproval: true }), 'invalid');
    strict_1.default.equal(await refused({
        invoice: { label: 'Bill', amountLabel: 'Charge', prefix: 'B' },
    }), 'invalid');
    strict_1.default.equal(await refused({ valueLabel: 'Description' }), 'invalid');
    strict_1.default.equal(await refused({ entity: 'x' }), 'invalid');
});
(0, node_test_1.default)('the drafter that saves never offers or accepts the new record selection', async () => {
    const turns = [];
    const kinds = (0, new_record_proposal_js_1.selectionModel)([(0, new_record_proposal_js_1.asSelection)(typed())], turns);
    const result = await (0, index_js_2.draftPatchFromRequest)({
        modelId: 'planted',
        next: (turn) => turn.tools[0].name === index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL
            ? Promise.resolve({
                text: '',
                toolCalls: [
                    {
                        id: 'k',
                        name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                        input: { kinds: ['addRecordType'] },
                    },
                ],
            })
            : kinds.next(turn),
    }, 'Track jobs for customers', {
        ...(0, index_js_2.customizationTargets)(definition),
        // A list the caller planted is not trusted.
        linkedDocuments: { parent: LOCATION, links: [PARTY, ITEM] },
    }, { definition });
    strict_1.default.equal(result.status, 'invalid');
    strict_1.default.doesNotMatch(JSON.stringify([turns[0].system, turns[0].tools]), /linkedDocument/u);
});
