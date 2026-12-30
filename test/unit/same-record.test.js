"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-FIRST-1, "no other record says the same", without a database: what is
 * told to whom, what cannot be asked, and what the form offers.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const record_fact_draft_js_1 = require("../../packages/customization/src/record-fact-draft.js");
const same_record_js_1 = require("../../packages/postgres-provider/src/same-record.js");
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const paper = (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.paper);
const number = (0, bill_first_design_js_1.id)('field', `${bill_first_design_js_1.R.paper}_number`);
const supplier = (0, bill_first_design_js_1.id)('relation', `${bill_first_design_js_1.R.paper}_supplier`);
const base = (0, bill_first_design_js_1.billFirstDesign)();
/** Asked of a database that answers these rows, one statement after another. */
const asked = (answers, { reads = true, theirs = true, title = 'P-7' } = {}) => {
    let at = 0;
    return (0, same_record_js_1.noOtherFact)({
        client: {
            query: () => Promise.resolve({ rows: answers[at++] ?? [] }),
        },
        storage: {
            entities: [
                {
                    entityId: paper,
                    physicalTableName: 'papers',
                    recordIdentity: { column: 'record_id' },
                    legalEntity: { column: 'legal_entity_id' },
                    archive: { archivedAtColumn: 'archived_at' },
                    columns: [
                        { canonicalFieldId: number, physicalName: 'number' },
                        { canonicalFieldId: 'state', physicalName: 'state' },
                    ],
                },
            ],
            relations: [
                {
                    relationId: supplier,
                    sourceEntityId: paper,
                    targetEntityId: 'party',
                    relationColumn: { physicalName: 'supplier_id' },
                },
            ],
        },
        given: { recordId: 'this', subject: 'Paper P-8' },
        condition: {
            kind: 'noOther',
            entityId: paper,
            parts: [
                { id: supplier, label: 'Supplier', on: 'link' },
                { id: number, label: 'Number', on: 'text' },
            ],
            stateFieldId: 'state',
            stateIds: ['booked'],
            readQueryId: 'get',
            otherwise: 'refuse',
        },
        names: {
            type: () => 'Reed paper',
            state: () => 'Booked',
            mayRead: () => reads,
            isTheirs: () => Promise.resolve(theirs),
            title: () => Promise.resolve(title),
        },
    });
};
const SAYS = [{ company: 'c', said: ['s', 'inv-7'] }];
const OTHER = [{ id: 'other', state: 'booked' }];
(0, node_test_1.default)('which one it is, is told only to a person who may read it', async () => {
    strict_1.default.equal((await asked([SAYS, [{ mine: true }], OTHER]))?.sentence, 'Another Reed paper record with this Supplier and Number is Booked already (P-7).');
    for (const less of [
        { reads: false },
        // Of these records the person sees only their own, and this is none.
        { theirs: false },
        { title: null },
    ]) {
        const told = await asked([SAYS, [{ mine: true }], OTHER], less);
        strict_1.default.deepEqual(told, {
            sentence: 'Another one is Booked already.',
            value: null,
        });
    }
    strict_1.default.equal(await asked([SAYS, [{ mine: true }], []]), null);
});
(0, node_test_1.default)('an empty part is asked for, and a key somebody holds is not waited for', async () => {
    strict_1.default.equal((await asked([[{ company: 'c', said: ['s', null] }]]))?.sentence, '“Number” on Paper P-8 is empty, so nobody can tell whether it was entered before. Fill it in first.');
    await strict_1.default.rejects(async () => asked([SAYS, [{ mine: false }]]), new RegExp(move_condition_js_1.MOVE_CONDITION_SENTENCES.busy('Paper P-8').slice(0, 40), 'u'));
});
(0, node_test_1.default)('it is chosen from texts, dates, links and stages of the type', () => {
    strict_1.default.ok((0, bill_first_design_js_1.application)((0, bill_first_design_js_1.onePaper)(base)).compiled);
    const offers = (0, record_fact_draft_js_1.recordFactOffers)(base, paper);
    const stage = (label) => offers.sameable.states.find((one) => one.label === label).id;
    strict_1.default.deepEqual((0, record_fact_draft_js_1.draftedRecordFact)({ noOther: { same: [number, supplier], states: [stage('Booked')] } }, offers), { kind: 'noOther', same: [number, supplier], states: ['Booked'] });
    strict_1.default.throws(() => (0, record_fact_draft_js_1.draftedRecordFact)({ noOther: { same: ['x'], states: [stage('Booked')] } }, offers), /Choose listed texts, dates or links/u);
    const ask = (requires, more = {}) => () => (0, part_for_record_designs_js_1.changed)(base, {
        kind: 'guardMove',
        entity: paper,
        action: 'Book it',
        requires: { kind: 'noOther', ...requires },
        ...more,
    });
    strict_1.default.throws(ask({ same: [number], states: ['Gone'] }), /has no such stage/u);
    strict_1.default.throws(ask({
        same: [(0, bill_first_design_js_1.id)('field', `${bill_first_design_js_1.R.paper}_lines_quantity`)],
        states: ['Booked'],
    }), /no such text, date or link/u);
    strict_1.default.throws(ask({ same: [number], states: ['Booked'] }, { otherwise: 'warn' }), /never only warned about/u);
});
