"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-758 (estimate 310 s)
/**
 * LINES-MOVE-1 on PostgreSQL: what was ordered for a line goes with it, until
 * a bill names both the order and the record it was for. Each time the cost of
 * both jobs together is the same before and after.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const lines_move_change_js_1 = require("../helpers/lines-move-change.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('what was ordered for a line', { timeout: 900_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('lines-move-ordered', async ({ connection, pool }) => {
    const base = (0, ordered_cost_designs_js_1.orderedCostBase)();
    const w = await (0, part_for_record_world_js_1.partForRecordService)(base, {
        kind: 'changeSet',
        patches: [
            ordered_cost_designs_js_1.countsForJobs,
            (0, lines_move_change_js_1.moveChange)(base, (0, part_for_record_designs_js_1.entity)(ordered_cost_designs_js_1.JOB), (0, part_for_record_designs_js_1.relation)(`${ordered_cost_designs_js_1.JOB}_lines_parent`)),
        ],
    }, 'lines-move-ordered', connection, pool);
    try {
        const { drafted, ledger } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        const { move, review } = (0, lines_mover_js_1.linesMover)(w.runtime, `${agent_world_js_1.NS}:operation.${ordered_cost_designs_js_1.JOB}_move_jobs_lines_generate`, async (id) => (await w.world.read(ordered_cost_designs_js_1.JOB, id)).revision);
        const service = (sku) => w.item(sku, {
            inventory_policy: `${agent_world_js_1.NS}:option.item_inventory_policy_non_stocked`,
        });
        /** Posted, ordered, together, as the page of the job says them. */
        const figures = async (recordId) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${ordered_cost_designs_js_1.JOB}_detail`);
            url.searchParams.set('record', recordId);
            url.searchParams.set(`${agent_world_js_1.NS}:parameter.${ordered_cost_designs_js_1.JOB}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const html = await (await fetch(url, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            })).text();
            return (/CAD (\S+) (\S+) (\S+)/u.exec((0, record_part_pages_js_1.orderedText)(html) ?? '')?.slice(1) ??
                null);
        };
        /** Two draft jobs; the first has a line that something is ordered for. */
        const two = async (item, name, rate) => {
            const one = await w.job(`${name}-1`, [[item, '1']], true);
            const other = await w.job(`${name}-2`, [], true);
            const order = await w.order(`Order ${name}`, [
                { item, quantity: '1', rate, for: one.lines[0] },
            ]);
            return { one, other, orderLine: order.lines[0] };
        };
        await t.test('ordered and not billed: 125.00 goes along', async () => {
            const { one, other } = await two(await service('GRIND'), 'G', '125');
            strict_1.default.deepEqual(await figures(one.recordId), [
                '0.00',
                '125.00',
                '125.00',
            ]);
            const choice = { lines: [one.lines[0]], into: other.recordId };
            const shown = await review(one.recordId, choice);
            strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
            strict_1.default.equal(shown.rows[0][1], 'what is ordered for it');
            const books = await ledger();
            strict_1.default.equal(await move(one.recordId, choice), 'Moved: 1 line to G-2.');
            strict_1.default.equal(await figures(one.recordId), null);
            strict_1.default.deepEqual(await figures(other.recordId), [
                '0.00',
                '125.00',
                '125.00',
            ]);
            strict_1.default.deepEqual(await ledger(), books);
        });
        await t.test('billed with this job as its cost: the line stays, 125.00 on one job', async () => {
            const { one, other, orderLine } = await two(await service('WELD'), 'W', '125');
            const bill = await drafted(part_for_record_books_js_1.OUTSIDE, { item: 'Work' }, { job: one.recordId, ordered_as: orderLine }, '65');
            await w.posted(`${agent_world_js_1.NS}:operation.${part_for_record_books_js_1.OUTSIDE}_action_issue`, bill);
            const before = await figures(one.recordId);
            strict_1.default.deepEqual(before, ['65.00', '60.00', '125.00']);
            const says = await move(one.recordId, {
                lines: [one.lines[0]],
                into: other.recordId,
            });
            strict_1.default.match(says, /a bill for what was ordered for it names this record as its cost\. Nothing was moved\./u, 'a line went away from the bill of what was ordered for it');
            strict_1.default.deepEqual(await figures(one.recordId), before);
            strict_1.default.equal(await figures(other.recordId), null);
        });
        await t.test('a pump of 32.00 on a draft of a bill: stays', async () => {
            const { one, other, orderLine } = await two(await w.item('PUMP'), 'P', '32');
            await drafted(part_for_record_books_js_1.OUTSIDE, { item: 'Pump' }, { job: one.recordId, ordered_as: orderLine }, '32');
            strict_1.default.match(await move(one.recordId, {
                lines: [one.lines[0]],
                into: other.recordId,
            }), /a bill for what was ordered for it names this record as its cost/u, 'a line went away from the draft bill of its pump');
        });
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
