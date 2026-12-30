"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-596 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: a line goes to another section, by the yes
 * its page takes, and its cost goes along once, on that day.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const parts_by_section_js_1 = require("../helpers/parts-by-section.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
(0, node_test_1.default)('a line moved to another section takes its cost along once', (t) => (0, proof2_make_open_js_1.withMakeWorld)('parts-by-section-moved', parts_by_section_js_1.SECTION_STEPS, async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const s = (0, parts_by_section_js_1.sectionWorld)(w);
    const bracket = await w.item('BRACKET');
    const bought = await (await w.buy([[bracket, '10', '7.25']])).receive();
    const p = await s.project('Stairs');
    const frame = await s.section('Frame', p);
    const gate = await s.section('Gate', p);
    const job = await w.job('W-1', [], {}, { project: p }, false);
    const first = await s.line(job.id, 1, bracket, '3', frame);
    await s.line(job.id, 2, bracket, '1', gate);
    await w.move(proof2_make_build_js_1.JOB, job.id, 'open');
    const slip = await w.take(job.id);
    const month = (ahead = 0) => {
        const [year, at] = (0, proof2_make_world_js_1.day)().split('-').map(Number);
        return new Date(Date.UTC(year, at - 1 + ahead, 15))
            .toISOString()
            .slice(0, 7);
    };
    const entries = async () => Number((await w.pool.query('SELECT count(*)::text AS n FROM platform.ledger_entries')).rows[0].n);
    const books = await w.ledger();
    const booked = await entries();
    await t.test('next month: 21.75 leaves the frame and comes to the gate, this month stays', async () => {
        await w.clock(`${month(1)}-15T17:00:00Z`);
        const seen = await s.moveLine(first, gate);
        strict_1.default.deepEqual([seen.from?.label, seen.to.label, seen.day.slice(0, 7), seen.cost], [
            'Sections Frame',
            'Sections Gate',
            month(1),
            [{ currency: 'CAD', amount: '21.75' }],
        ]);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['29.00']);
        strict_1.default.deepEqual(await s.months(frame), [
            `${month()} 21.75`,
            `${month(1)} -21.75`,
        ]);
        strict_1.default.deepEqual(await s.months(gate), [
            `${month()} 7.25`,
            `${month(1)} 21.75`,
        ]);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.JOB, job.id), ['29.00']);
        strict_1.default.deepEqual(await w.ledger(), books, 'the books changed');
        strict_1.default.equal(await entries(), booked, 'something was posted');
    });
    await t.test('what comes back and what costs more later go to where the line is now', async () => {
        await w.putBack(slip, ['1', '0']);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['21.75']);
        strict_1.default.deepEqual(await s.months(frame), [
            `${month()} 14.50`,
            `${month(1)} -14.50`,
        ]);
        const freight = await w.outside(null, '1');
        const added = await s.addCost(freight, '1', bought);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['22.05']);
        strict_1.default.deepEqual(await s.on(proof2_make_build_js_1.JOB, job.id), ['Sections Gate 22.05']);
        await s.undoCost(freight, added);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['21.75']);
    });
    await t.test('moved back in the same month it stands as before; to none it stands apart', async () => {
        await s.moveLine(first, frame);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['7.25']);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, frame), ['14.50']);
        await s.set('line', first, null);
        strict_1.default.deepEqual(await s.on(proof2_make_build_js_1.JOB, job.id), [
            'Sections Gate 7.25',
            'null 14.50',
        ]);
        await s.moveLine(first, frame);
    });
    await t.test('books closed up to today: the move counts on the first open day', async () => {
        await w.clock(null);
        const end = new Date(Date.UTC(Number((0, proof2_make_world_js_1.day)().slice(0, 4)), Number((0, proof2_make_world_js_1.day)().slice(5, 7)) + 1, 0));
        await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [agent_world_js_1.COMPANY, end.toISOString().slice(0, 10)]);
        const before = await s.months(frame);
        const { day: counts } = await s.moveLine(first, gate);
        strict_1.default.equal(counts, `${month(2)}-01`, 'the day the yes was given to');
        strict_1.default.deepEqual(await s.months(frame), [
            ...before,
            `${month(2)} -14.50`,
        ]);
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['21.75']);
    });
    await t.test('a section with lines cannot go to another job, nor a line to its section', async () => {
        const q = await s.project('Fence');
        strict_1.default.match(await (0, proof2_make_world_js_1.refused)(s.set('section', gate, q)), /stray \{"line":"[12]","part":"Sections","above":"Projects"\}/u);
        const rail = await s.section('Rail', q);
        strict_1.default.deepEqual(await s.lookAt(first, rail), {
            kind: 'refused',
            reason: 'otherRecord',
        });
        strict_1.default.deepEqual(await s.parts(proof2_make_build_js_1.SECTION, gate), ['21.75']);
    });
    await t.test('who may not see what items cost reads no figure of it', async () => {
        const permission = 'northstar.app:permission.vendor_bill_read';
        const revoke = (at) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`, [permission]);
        await revoke('now()');
        try {
            for (const [type, id] of [
                [proof2_make_build_js_1.SECTION, gate],
                [proof2_make_build_js_1.JOB, job.id],
            ])
                strict_1.default.deepEqual((await w.world.read(type, id)).partsFor, {
                    status: 'withheld',
                });
            const page = await w.page(proof2_make_build_js_1.SECTION, gate);
            strict_1.default.doesNotMatch(page, /21\.75/u);
            strict_1.default.match(page, /The cost of the parts is not shown to you\./u);
        }
        finally {
            await revoke('NULL');
        }
    });
}));
