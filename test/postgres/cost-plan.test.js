"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-210 (estimate 420 s)
/**
 * MADE-PLAN-1, part 2, on PostgreSQL: a job keeps what its parts were planned
 * to cost when it is opened, and its page shows that beside what it cost. By
 * hand: 12 of P at 2.00 and 4 of Q at 5.00 are 44.00. Then 12 of P (24.00) and
 * 4 of Q at 5.5625 (22.25) are taken and 10.00 is billed from outside: 56.25,
 * which is 12.25 more, before and after the frame it makes went into stock.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
/** People clock in on jobs, and the page shows the hours. */
const design = () => {
    const kept = (0, part_for_record_designs_js_1.changed)((0, finish_world_js_1.finishDesign)(), made_plan_js_1.KEEPING);
    const timed = (0, part_for_record_designs_js_1.changed)(kept, (0, index_js_1.timeEntriesChange)(kept, { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB) }, []));
    return (0, part_for_record_designs_js_1.changed)(timed, {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        value: {
            kind: 'total',
            label: 'Hours clocked',
            source: { kind: 'timeEntries' },
            showOn: ['page'],
        },
    });
};
(0, node_test_1.default)('MADE-PLAN-1: the plan of a job’s cost is kept when it opens and never moves', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('cost-plan', async ({ connection, pool }) => {
        const service = await (0, part_for_record_world_js_1.partForRecordService)(design(), undefined, 'cost-plan', connection, pool);
        try {
            const w = await (0, finish_world_js_1.finishSteps)(service, pool);
            const page = async (id, actor = 'manager') => {
                const url = new URL('/', service.origin);
                url.searchParams.set('surface', `${part_for_record_designs_js_1.ns}surface.${part_for_record_designs_js_1.JOB}_detail`);
                url.searchParams.set('record', id);
                url.searchParams.set(`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.JOB}_get_legal_entity_scope`, String(w.scope[2]));
                const response = await fetch(url, {
                    headers: { cookie: `northstar-demo-actor=${actor}` },
                });
                // A space between cells, as a person sees them apart.
                const html = (await response.text()).replaceAll('<', ' <');
                return (0, visible_text_js_1.visibleText)(html).replace(/\s+/gu, ' ');
            };
            const standing = async (id) => (await w.world.read(part_for_record_designs_js_1.JOB, id)).costPlan;
            /** FIXTURE: what a merge leaves: its document, and the record
             * archived at the revision that wrote it. */
            const pretendMerged = async (one, other) => {
                const db = await pool.connect();
                try {
                    await db.query('BEGIN');
                    await db.query('SET LOCAL session_replication_role = replica');
                    const written = await db.query(`INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
                 SELECT (jsonb_populate_record(d, jsonb_build_object(
                     'change_document_id', gen_random_uuid(), 'invocation_id', gen_random_uuid(),
                     'domain_event_id', gen_random_uuid(), 'outbox_id', gen_random_uuid(), 'revision', d.revision + 1,
                     'changes', jsonb_build_array(jsonb_build_object('fieldId', 'mergedInto',
                       'newState', jsonb_build_object('state', 'VALUE', 'value', $2::text)))))).*
                   FROM platform.trust_business_change_documents d
                  WHERE d.record_id = $1 ORDER BY d.revision DESC LIMIT 1`, [one, other]);
                    strict_1.default.equal(written.rowCount, 1);
                    await db.query(`UPDATE ${w.table((0, part_for_record_designs_js_1.entity)('item')).name} SET archived_at = now(), revision = revision + 1 WHERE record_id = $1`, [one]);
                    await db.query('COMMIT');
                }
                finally {
                    db.release();
                }
            };
            const p = await w.item('P', { standard_cost_cad: '2' });
            const q = await w.item('Q');
            await w.shelf([
                [p, '20', '2'],
                [q, '10', '5'],
            ]);
            const frame = await w.item('FRAME');
            // Work, with a cost of an hour: never taken from stock.
            const weld = await w.item('WELD', {
                base_unit: 'HR',
                inventory_policy: `${part_for_record_designs_js_1.ns}option.item_inventory_policy_non_stocked`,
                standard_cost_cad: '40',
            });
            const draft = await w.job('Job 0', [[p, '1']], true);
            strict_1.default.equal((await standing(draft.recordId)).plan, null);
            const { recordId: id, lines } = await w.making('Job 1', frame, '1', [
                [p, '12'],
                [q, '4'],
                [weld, '6'],
            ]);
            const { plan } = await standing(id);
            await t.test('opened: 24.00 and 20.00 are kept, and the work by its name', () => {
                strict_1.default.deepEqual(plan.lines
                    .filter((l) => l.left === undefined)
                    .map((l) => [l.item, l.quantity, l.minor, l.from])
                    .sort((a, b) => Number(b[1]) - Number(a[1])), [
                    [p, '12', '2400', 'standard'],
                    [q, '4', '2000', 'average'],
                ]);
                strict_1.default.deepEqual(plan.lines.filter((l) => l.left !== undefined), [
                    {
                        item: weld,
                        quantity: '6',
                        left: 'notStocked',
                        measure: 'HR',
                    },
                ]);
            });
            await t.test('nothing that changes later moves the plan', async () => {
                const item = await w.world.read('item', p);
                await w.world.invoke('item_update', {
                    recordId: p,
                    expectedRevision: item.revision,
                    patch: { [(0, part_for_record_designs_js_1.field)('item_standard_cost_cad')]: '3' },
                });
                // The lines of an open job are fixed, so they cannot move it either.
                await strict_1.default.rejects(w.setNeeded(lines[0], '13'), /precondition/u);
                strict_1.default.deepEqual((await standing(id)).plan, plan);
            });
            await t.test('what it cost stands beside it, with the difference', async () => {
                // Six more Q at 6.50: the ten and six are 5.5625 each on average.
                await w.shelf([[q, '6', '6.5']]);
                await w.take(id);
                await w.outside(id, '10');
                const { parts, plan: still } = await standing(id);
                strict_1.default.deepEqual(still, plan);
                const of = (item) => parts.find((x) => x.item === item);
                strict_1.default.deepEqual([of(p).quantity, of(p).minor, of(q).quantity, of(q).minor], ['12', '2400', '4', '2225']);
                const text = await page(id);
                strict_1.default.match(text, /Q · Sample Q 4 CAD 20\.00 4 CAD 22\.25 CAD 2\.25 more/u);
                strict_1.default.match(text, /Total CAD CAD 44\.00 CAD 56\.25 CAD 12\.25 more/u);
                strict_1.default.match(text, /Hours and overhead are in neither figure/u);
                strict_1.default.match(text, /Not in this comparison, because it is not kept in stock: WELD · Sample WELD \(6 HR\)\. Clocked on this record so far: 0(?:\.00)? \(Hours clocked\)/u);
            });
            await t.test('goods put into stock keep what they cost here', async () => {
                const read = async () => {
                    const { names, ...figures } = await standing(id);
                    strict_1.default.ok(names[p]);
                    return figures;
                };
                const before = await read();
                await w.putIn(await w.pressFinish(id));
                strict_1.default.ok(finish_world_js_1.IDS.finish);
                strict_1.default.deepEqual(await read(), before);
            });
            await t.test('opened again at other prices: still 12.25 more than the first plan', async () => {
                await w.move(part_for_record_designs_js_1.JOB, id, 'reopen');
                await w.move(part_for_record_designs_js_1.JOB, id, 'open');
                const now = await standing(id);
                strict_1.default.deepEqual(now.plan, plan, 'the first plan gave way');
                strict_1.default.equal(now.later.length, 1);
                const text = await page(id);
                strict_1.default.match(text, /Total CAD CAD 44\.00 CAD 56\.25 CAD 12\.25 more/u);
                strict_1.default.match(text, /Plan changed on \d{4}-\d\d-\d\d: CAD 14\.25 more than the first \(one P · Sample P at CAD 3\.00, not CAD 2\.00; one Q · Sample Q at CAD 5\.5625, not CAD 5\.00\)/u);
            });
            await t.test('what the job makes is in neither figure: 400.00 and 400.00', async () => {
                const set = await w.item('SET', { standard_cost_cad: '80' });
                const stand = await w.item('STAND');
                await w.shelf([[set, '5', '80']]);
                // One is sold on the job from the first day.
                const { recordId: made } = await w.making('Job 3', stand, '5', [
                    [set, '5'],
                    [stand, '1'],
                ]);
                const asked = (await standing(made)).plan.lines;
                strict_1.default.deepEqual(asked.map((l) => [l.item, l.minor]), [[set, '40000']], 'the plan holds what the job makes');
                await w.move(part_for_record_designs_js_1.JOB, made, 'reopen');
                const [, sold] = await w.linesOf(part_for_record_designs_js_1.JOB, made);
                strict_1.default.ok(sold);
                await w.world.invoke(`${part_for_record_designs_js_1.JOB}_lines_archive`, {
                    recordId: sold,
                    expectedRevision: (await w.world.read(`${part_for_record_designs_js_1.JOB}_lines`, sold))
                        .revision,
                });
                await w.move(part_for_record_designs_js_1.JOB, made, 'open');
                await w.take(made);
                await w.putIn(await w.finished(made, stand, '2'));
                await w.move(part_for_record_designs_js_1.JOB, made, 'reopen');
                await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, { line_number: '3', description: 'Sold', needed: '2' }, { parent: made, product: stand });
                await w.move(part_for_record_designs_js_1.JOB, made, 'open');
                await w.take(made);
                const text = await page(made);
                strict_1.default.match(text, /Total CAD CAD 400\.00 CAD 400\.00 CAD 0\.00/u);
                strict_1.default.doesNotMatch(text, /160\.00 less/u);
            });
            await t.test('an item merged into another is one row with it', async () => {
                const from = await w.item('OLD', { standard_cost_cad: '2' });
                const into = await w.item('NEW', { standard_cost_cad: '2' });
                await w.shelf([
                    [from, '3', '2'],
                    [into, '3', '2'],
                ]);
                const { recordId: job } = await w.job('Job 4', [
                    [from, '2'],
                    [into, '3'],
                ]);
                await w.take(job);
                await pretendMerged(from, into);
                const { parts, plan: kept } = await standing(job);
                strict_1.default.deepEqual([parts.length, parts[0].item, parts[0].quantity], [1, into, '5']);
                strict_1.default.deepEqual([...new Set(kept.lines.map((l) => l.item))], [into]);
                strict_1.default.match(await page(job), /NEW · Sample NEW (?:2 \+ 3|3 \+ 2) CAD 10\.00 5 CAD 10\.00 CAD 0\.00/u);
            });
            await t.test('what it makes, merged before any was finished, stays out', async () => {
                const set = await w.item('PLATE', { standard_cost_cad: '5' });
                const old = await w.item('RACK');
                const stays = await w.item('RACK-2');
                await w.shelf([[set, '2', '5']]);
                const { recordId: made } = await w.making('Job 5', old, '2', [
                    [set, '2'],
                    [old, '1'],
                ]);
                await pretendMerged(old, stays);
                const planned = async () => (await standing(made)).plan.lines.map((l) => l.item);
                strict_1.default.deepEqual(await planned(), [set]);
                // Also when the job names the item that stayed.
                const jobs = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
                await pool.query(`UPDATE ${jobs.name} SET ${jobs.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`))} = $1 WHERE record_id = $2`, [stays, made]);
                strict_1.default.deepEqual(await planned(), [set], 'the merged item is planned as a part');
            });
            await t.test('who may not see costs reads neither figure', async () => {
                const taken = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
                WHERE permission_id = $1 AND revoked_at IS NULL`, [`${part_for_record_designs_js_1.ns}permission.vendor_bill_read`]);
                strict_1.default.ok(taken.rowCount);
                try {
                    strict_1.default.deepEqual(await standing(id), { status: 'withheld' });
                    const text = await page(id);
                    strict_1.default.match(text, /What it was planned to cost and what it cost is not shown to you/u);
                    strict_1.default.doesNotMatch(text, /44\.00|56\.25/u);
                }
                finally {
                    await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [`${part_for_record_designs_js_1.ns}permission.vendor_bill_read`]);
                }
            });
            await t.test('an item nobody knows a cost of makes no total', async () => {
                const r = await w.item('R');
                const other = await w.job('Job 2', [[r, '1']]);
                const [line] = (await standing(other.recordId)).plan.lines;
                strict_1.default.deepEqual(line, { item: r, quantity: '1' });
                strict_1.default.match(await page(other.recordId), /No cost was known then for R · Sample R, so the plan has no total/u);
            });
            // In the database too, a total of what was billed is closed for a
            // signed-in owner until its own review.
            const closed = await pool.query(`SELECT north_star_internal.staff_member_closed_part('{"kind":"addDerivedValue","value":{"kind":"total","source":{"kind":"made","entityId":"x"}}}') AS made,
                    north_star_internal.staff_member_closed_part('{"kind":"addDerivedValue","value":{"kind":"total","source":{"kind":"timeEntries"}}}') AS time`);
            strict_1.default.deepEqual(closed.rows, [{ made: true, time: false }]);
        }
        finally {
            await service.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
