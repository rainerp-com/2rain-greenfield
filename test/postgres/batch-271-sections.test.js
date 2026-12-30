"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-469 (estimate 200 s)
/**
 * BATCH-271, joined tests on PostgreSQL: what one piece calls "belongs to" is
 * what the other one calls so. SECTIONS-ONE-BILL-1 puts the shares of records
 * that belong together on one draft; BILLED-STANDS-1 holds a record by the
 * bills of what belongs to it. And the total "billed so far" of a section
 * (MADE-PLAN-1) says what the panel of its own page says.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const sections_tables_js_1 = require("../helpers/sections-tables.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
/** The currency of a section is set once: its total is read in it. */
const settled = {
    name: 'The currency of a section stays',
    draft: () => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, three_in_one_setup_js_1.entity)(proof2_make_contract_js_1.SECTION),
        value: { kind: 'createOnly', fieldId: (0, three_in_one_setup_js_1.field)(`${proof2_make_contract_js_1.SECTION}_currency`) },
    }),
};
const totals = {
    name: 'Sections show what was billed so far',
    draft: (authored) => {
        const change = (0, index_js_2.draftMadeTotal)((0, index_js_2.madeTotalOffers)((0, index_js_1.normalizeApplicationPackage)(authored)), {
            entityId: (0, three_in_one_setup_js_1.entity)(proof2_make_contract_js_1.SECTION),
            madeEntityId: (0, three_in_one_setup_js_1.entity)(proof2_make_contract_js_1.BILL),
            measure: 'amount',
            label: 'Invoiced up to now',
        });
        strict_1.default.ok(change, 'the total of what its button billed is not offered');
        return change;
    },
};
(0, node_test_1.default)('a section moved to another job', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('batch-271-sections', [...billed_stands_fixture_js_1.STANDS_STEPS, settled, totals], async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    /** Agreed, each section in work by a work order of the section alone. */
    const working = async (name, sections) => {
        const deal = await o.deal(name, sections);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        for (const { id } of deal.sections) {
            await o.create(proof2_make_contract_js_1.WORK, { name: 'Alone' }, { section: id });
            await o.move(proof2_make_contract_js_1.SECTION, id, 'start_work');
        }
        return deal;
    };
    await t.test('its bill holds the job it is a part of now, and its next share stands on that job’s draft', async () => {
        const a = await working('Job A', [
            { name: 'North', agreed: '8000' },
            { name: 'South', agreed: '2000' },
        ]);
        const b = await working('Job B', [{ name: 'East', agreed: '500' }]);
        const [north, south] = a.sections;
        const bill = await o.issue((await o.billUpTo(south, '40')).documentId);
        /** The total on the section's page, and what the panel there says. */
        const billed = async (id) => {
            const page = await w.page(proof2_make_contract_js_1.SECTION, id);
            return [
                /Invoiced up to now (?:CAD )?([\d,]+\.\d\d)/u.exec(page)?.[1],
                /Billed so far .*?([\d,]+\.\d\d)/u.exec(page)?.[1],
            ];
        };
        const same = (amount) => [amount, amount];
        const differ = 'the total and the panel of a section differ';
        strict_1.default.deepEqual(await billed(south.id), same('800.00'), differ);
        strict_1.default.deepEqual(await billed(north.id), same('0.00'), differ);
        const sections = (await (0, sections_tables_js_1.recordTables)(w.pool))(proof2_make_contract_js_1.SECTION);
        await w.pool.query(`UPDATE ${sections.name} SET ${sections.link('project')}=$1 WHERE record_id=$2`, [b.id, south.id]);
        const said = await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, b.id, 'back_to_quote'));
        strict_1.default.notEqual(said, 'done', 'a job with 800.00 billed is a quote');
        strict_1.default.ok(said.includes(await o.number(bill)), said);
        const mine = (await o.billUpTo(north, '10')).documentId;
        const next = (await o.billUpTo(south, '100')).documentId;
        const east = (await o.billUpTo(b.sections[0], '100')).documentId;
        strict_1.default.equal(next, east, 'the parts of one job stand on two drafts');
        strict_1.default.notEqual(mine, next, 'two jobs stand on one draft');
        strict_1.default.deepEqual([await o.draftTotal(mine), await o.draftTotal(next)], ['800.00', '1700.00']);
        await o.issue(next);
        // Moved, and billed with the parts of the other job: still its own.
        strict_1.default.deepEqual(await billed(south.id), same('2,000.00'), differ);
        strict_1.default.deepEqual(await billed(b.sections[0].id), same('500.00'), differ);
        strict_1.default.equal(await (0, proof2_make_deal_js_1.refused)(o.move(proof2_make_contract_js_1.DEAL, a.id, 'back_to_quote')), 'done', 'the job it left is held by its bill');
        // Moved while its share stands on a draft: it keeps that draft, and
        // the note no longer says that the two belong together.
        const c = await working('Job C', [
            { name: 'Left', agreed: '1000' },
            { name: 'Right', agreed: '1000' },
        ]);
        const [left, right] = c.sections;
        const first = (await o.billUpTo(left, '40')).documentId;
        const beside = await o.billUpTo(right, '40');
        strict_1.default.equal(beside.documentId, first);
        strict_1.default.match(JSON.stringify(beside.notes), /CAD 400\.00 of that bills other records that belong together with/u);
        await w.pool.query(`UPDATE ${sections.name} SET ${sections.link('project')}=$1 WHERE record_id=$2`, [a.id, right.id]);
        const moved = await o.billUpTo(right, '100');
        strict_1.default.equal(moved.documentId, first);
        strict_1.default.equal(await o.draftTotal(first), '1400.00');
        strict_1.default.match(JSON.stringify(moved.notes), /CAD 400\.00 of that bills other records that do not all belong together with/u, 'a moved section is said to belong together with the job it left');
    });
}));
(0, node_test_1.default)('two jobs for one machine', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('batch-271-machine', billed_stands_fixture_js_1.FREE_STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    await t.test('the machine is only lent to them: each has a draft of its own', async () => {
        const loaner = await o.create(billed_stands_fixture_js_1.LOANER, { name: 'Loaner' });
        const drafts = [];
        for (const [name, agreed] of [
            ['Fix 1', '150'],
            ['Fix 2', '250'],
        ]) {
            const job = await o.repair(name, [], agreed, { loaner });
            await o.move(billed_stands_fixture_js_1.REPAIR, job.id, 'open');
            drafts.push((await o.billAgreed(job, '40')).documentId);
        }
        strict_1.default.notEqual(drafts[0], drafts[1], 'two jobs for one machine stand on one draft');
        strict_1.default.deepEqual(await Promise.all(drafts.map((draft) => o.draftTotal(draft))), ['60.00', '100.00']);
    });
}));
