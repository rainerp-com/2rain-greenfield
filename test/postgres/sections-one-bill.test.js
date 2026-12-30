"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-579 (estimate 200 s)
/**
 * SECTIONS-ONE-BILL-1 on PostgreSQL: work agreed in sections, as PROOF-2 sets
 * it up with the changes of Customize. What is billed in shares stands on one
 * draft for each customer, and one press makes the work order of every section
 * with the tasks the section's own button copies. Every press goes through the
 * operation its page sends.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const docgen_open_drafts_js_1 = require("../../packages/postgres-provider/src/docgen-open-drafts.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const task = (name, planned, person) => ({
    task: name,
    planned,
    person,
    note: `Note of ${name}`,
});
const THREE = [
    {
        name: 'North',
        agreed: '8000',
        tasks: [task('Weld', '8.4', 'Ana'), task('Grind', '1.25', 'Ben')],
    },
    { name: 'South', agreed: '2000', tasks: [task('Paint', '3', 'Ana')] },
    { name: 'Notes', agreed: '100' },
];
/** Agreed, and each section in work, so that it can be billed. */
async function working(o, name, sections) {
    const deal = await o.deal(name, sections);
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    for (const { id } of deal.sections)
        await o.startByHand(deal.id, id);
    return deal;
}
const names = (rows) => rows
    .map((row) => String(row.values[`${proof_names_js_1.N}field.${proof2_make_contract_js_1.WORK}_name`]))
    .sort();
(0, node_test_1.default)('sections of one customer: one draft, and one press for the work orders', {
    timeout: 1_200_000,
}, (t) => (0, proof2_make_open_js_1.withMakeWorld)('sections-one-bill', proof2_make_contract_js_1.CONTRACT_STEPS, async (w) => {
    await w.books();
    const customer = await w.party('Customer A');
    const a = (0, proof2_make_deal_js_1.office)(w, customer);
    const b = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer B'));
    await t.test('2,400.00 and 1,500.00 make one draft of 3,900.00, 700.00 more makes 4,600.00, and pressed again nothing', async () => {
        const deal = await working(a, 'One', [
            { name: 'A', agreed: '2400' },
            { name: 'B', agreed: '1500' },
            { name: 'C', agreed: '700' },
        ]);
        const [one, two, three] = deal.sections;
        const first = await a.billUpTo(one, '100');
        strict_1.default.equal(first.notes?.length ?? 0, 0, 'a draft of its own');
        const second = await a.billUpTo(two, '100');
        strict_1.default.equal(second.documentId, first.documentId);
        strict_1.default.equal(await a.drafted(first.documentId), '3900.00');
        strict_1.default.match(String(second.notes), /It stands on the draft bill .*of CAD 3900\.00.*\. CAD 2400\.00 of that bills other records that belong together with One B: whoever issues it issues that too\./u);
        // A second job of the same customer has a draft of its own, and so has
        // another customer's.
        const job = await working(a, 'Two', [
            { name: 'A', agreed: '5' },
            { name: 'B', agreed: '6' },
        ]);
        const own = [];
        for (const section of job.sections)
            own.push((await a.billUpTo(section, '100')).documentId);
        strict_1.default.equal(new Set(own).size, 1);
        strict_1.default.notEqual(own[0], first.documentId, 'two jobs of one customer stand on one draft');
        strict_1.default.equal(await a.drafted(own[0]), '11.00');
        const other = await working(b, 'Other', [
            { name: 'A', agreed: '50' },
        ]);
        const theirs = await b.billUpTo(other.sections[0], '100');
        strict_1.default.notEqual(theirs.documentId, first.documentId);
        strict_1.default.equal(await b.drafted(theirs.documentId), '50.00');
        strict_1.default.doesNotMatch(String(await a.shown(proof2_make_contract_js_1.BILL, first.documentId, 'name')), /2,?400|3,?900/u, 'the name of the draft keeps the amount of the first section');
        const third = await a.billUpTo(three, '100');
        strict_1.default.equal(third.documentId, first.documentId);
        for (const section of deal.sections)
            strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(a.billUpTo(section, '100')), /Nothing new to bill/u);
        strict_1.default.equal(await a.drafted(first.documentId), '4600.00');
        const net = await a.since();
        await a.issue(first.documentId);
        strict_1.default.deepEqual(await net(), {
            receivable: '4600.00',
            revenue: '-4600.00',
        });
        // An issued bill takes nothing more: the next share starts a draft.
        const later = await working(a, 'Later', [
            { name: 'A', agreed: '10' },
        ]);
        const next = await a.billUpTo(later.sections[0], '100');
        strict_1.default.notEqual(next.documentId, first.documentId);
        strict_1.default.equal(await a.drafted(next.documentId), '10.00');
        await a.issue(next.documentId);
        // Undo: the three are due again, once, and on one draft again.
        strict_1.default.equal(await a.voided(proof2_make_contract_js_1.BILL, first.documentId), 'succeeded');
        const again = new Set();
        for (const section of deal.sections)
            again.add((await a.billUpTo(section, '100')).documentId);
        strict_1.default.equal(again.size, 1);
        strict_1.default.equal(await a.drafted([...again][0]), '4600.00');
        await a.issue([...again][0]);
    });
    await t.test('two people bill two sections at the same moment: one draft', async () => {
        const customer = await w.party('Customer P');
        const a = (0, proof2_make_deal_js_1.office)(w, customer);
        const deal = await working(a, 'Race', [
            { name: 'A', agreed: '100' },
            { name: 'B', agreed: '20' },
            { name: 'C', agreed: '3' },
        ]);
        const { rows: of } = await w.pool.query('SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.ledger_companies LIMIT 1');
        const holder = await w.pool.connect();
        const pressing = [];
        try {
            // The key is held until all three presses stand before it.
            await holder.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [
                (0, docgen_open_drafts_js_1.shareDraftKey)([of[0].t, of[0].e], agent_world_js_1.COMPANY, (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL), customer, 'CAD', JSON.stringify([deal.id])),
            ]);
            const { rows: mine } = await holder.query('SELECT pg_backend_pid() AS pid');
            for (const section of deal.sections)
                pressing.push(a.billUpTo(section, '100'));
            void Promise.allSettled(pressing);
            const until = performance.now() + 20_000;
            for (;;) {
                const { rows } = await w.pool.query(`SELECT count(*)::int AS waiting FROM pg_locks k JOIN pg_locks h
         ON (h.locktype,h.classid,h.objid,h.objsubid)=(k.locktype,k.classid,k.objid,k.objsubid)
       WHERE k.locktype='advisory' AND NOT k.granted AND h.granted AND h.pid=$1`, [mine[0].pid]);
                if (rows[0].waiting === deal.sections.length)
                    break;
                strict_1.default.ok(performance.now() < until, 'the presses do not wait for one another before they look for the draft');
                await new Promise((done) => setTimeout(done, 25));
            }
        }
        finally {
            await holder.query('SELECT pg_advisory_unlock_all()');
            holder.release();
        }
        const made = await Promise.all(pressing);
        strict_1.default.equal(new Set(made.map(({ documentId }) => documentId)).size, 1, 'presses at the same moment made more than one draft');
        strict_1.default.equal(await a.drafted(made[0].documentId), '123.00');
        await a.issue(made[0].documentId);
    });
    await t.test('a draft that a person typed is not joined; a share taken off it leaves the others', async () => {
        const customer = await w.party('Customer T');
        const a = (0, proof2_make_deal_js_1.office)(w, customer);
        const typed = await w.create(proof2_make_contract_js_1.BILL, { name: 'By hand', currency: 'CAD' }, { customer });
        const deal = await working(a, 'Apart', [
            { name: 'A', agreed: '100' },
            { name: 'B', agreed: '40' },
        ]);
        const [one, two] = deal.sections;
        const first = await a.billUpTo(one, '100');
        strict_1.default.notEqual(first.documentId, typed, 'a typed draft was joined');
        await a.billUpTo(two, '50');
        strict_1.default.equal(await a.drafted(first.documentId), '120.00');
        // Another percent drafts the same share again, on the same draft.
        await a.billUpTo(two, '100');
        strict_1.default.equal(await a.drafted(first.documentId), '140.00');
        await a.issue(first.documentId);
    });
    await t.test('one press makes two work orders with 2 and 1 tasks, says which section gets none, and names them before the yes', async () => {
        const deal = await a.deal('Work', THREE);
        await a.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        const made = (await a.makeWorks(deal.id)).capabilityResult;
        strict_1.default.equal(made.raised.length, 2);
        strict_1.default.deepEqual(made.notes, [
            'Made 2, one for each linked record.',
            'Nothing is made for Work Notes: there are no lines to copy.',
        ]);
        const tasks = {};
        for (const { recordId, values } of await a.worksOf('Work '))
            tasks[String(values[`${proof_names_js_1.N}field.${proof2_make_contract_js_1.WORK}_name`])] = (await a.linesOf(proof2_make_contract_js_1.WORK, recordId))
                .map(({ values: line }) => ['task', 'planned', 'person', 'note']
                .map((key) => String(line[`${proof_names_js_1.N}field.${proof2_make_contract_js_1.WORK}_lines_${key}`]))
                .join(' | '))
                .sort();
        strict_1.default.deepEqual(tasks, {
            'Work North': [
                'Grind | 1.25 | Ben | Note of Grind',
                'Weld | 8.40 | Ana | Note of Weld',
            ],
            'Work South': ['Paint | 3.00 | Ana | Note of Paint'],
        });
        // Undo: cancelled, the press works again, and once.
        for (const { recordId } of await a.worksOf('Work ')) {
            await a.edit(proof2_make_contract_js_1.WORK, recordId, { reason: 'Drawing withdrawn' });
            await a.move(proof2_make_contract_js_1.WORK, recordId, 'cancel');
        }
        const said = await Promise.all([0, 1].map(() => (0, proof2_make_deal_js_1.refused)(a.makeWorks(deal.id))));
        strict_1.default.equal(said.filter((one) => one === 'done').length, 1, String(said));
        const live = (await a.worksOf('Work ')).filter((row) => a.stateOf(row) !== 'cancelled');
        strict_1.default.deepEqual(names(live), ['Work North', 'Work South']);
        strict_1.default.equal((await a.linesOf(proof2_make_contract_js_1.WORK, live[0].recordId)).length +
            (await a.linesOf(proof2_make_contract_js_1.WORK, live[1].recordId)).length, 3, 'the new work orders have no tasks');
        strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(a.makeWorks(deal.id)), /there is nothing to make/u);
    });
    await t.test('only one of two is cancelled: that one is made again, by either button, and a finished one still counts', async () => {
        const deal = await a.deal('Half', THREE.slice(0, 2));
        await a.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        await a.makeWorks(deal.id);
        const [north, south] = deal.sections;
        const works = await a.worksOf('Half ');
        const of = (name) => works.find((row) => String(row.values[`${proof_names_js_1.N}field.${proof2_make_contract_js_1.WORK}_name`]) === name).recordId;
        await a.edit(proof2_make_contract_js_1.WORK, of('Half North'), { reason: 'Again' });
        await a.move(proof2_make_contract_js_1.WORK, of('Half North'), 'cancel');
        await a.move(proof2_make_contract_js_1.WORK, of('Half South'), 'start');
        for (const line of await a.linesOf(proof2_make_contract_js_1.WORK, of('Half South')))
            await a.edit(`${proof2_make_contract_js_1.WORK}_lines`, line.recordId, {
                status: `${proof_names_js_1.N}option.${proof2_make_contract_js_1.WORK}_lines_status_done`,
            });
        await a.move(proof2_make_contract_js_1.WORK, of('Half South'), 'finish');
        strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(a.makeWork(south.id)), /this record already raised one/u);
        await a.makeWork(north.id);
        strict_1.default.match(await (0, proof2_make_deal_js_1.refused)(a.makeWorks(deal.id)), /there is nothing to make/u);
        strict_1.default.equal((await a.worksOf('Half ')).length, 3);
    });
}));
