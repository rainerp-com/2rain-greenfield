"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-454 (estimate 292 s)
/**
 * TAKE-QUANTITY-1 and LINE-OWED-1 on PostgreSQL, over the record type an
 * owner builds in Customize whose lines take stock (a repair order is a test
 * case only). No design declares a quantity box: every one has it.
 *
 * - A person types how much to take per line; exactly that is on the slip.
 *   More than is owed, nothing, too many decimals, an unknown or repeated
 *   line, or a line that takes no stock is refused in words and writes no
 *   slip. A line left out stays owed. Without quantities Take is unchanged.
 * - A retry repeats the first answer; two at once make one slip.
 * - The record page shows ordered, taken, put back and still owed, read with
 *   the person's own rights; one refused read shows "Not shown to you" and
 *   never a number.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const OTHER_COMPANY = (0, node_crypto_1.randomUUID)();
const HOST = (0, line_stock_fixture_js_1.ent)('repair_order');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${line_stock_world_js_1.NS}operation.custom_repair_order_lines_stock_return_put_back`;
const rejected = async (promise) => {
    try {
        const r = (await promise);
        return `not refused: ${String(r.outcome)}`;
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)}`;
    }
};
(0, node_test_1.default)('TAKE-QUANTITY-1: a person takes a chosen quantity and reads what is still owed', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('take-quantity', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'take-quantity');
        try {
            const kit = await w.stockItem('KIT-1', '40');
            const read = (0, line_stock_position_read_js_1.lineStockPositionRead)(w.app.runtime.queryGateway);
            const figures = (recordId, company = agent_world_js_1.COMPANY) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => read(view, company, { entityId: HOST, recordId }));
            const row = (all, lineId) => {
                const [table] = all;
                strict_1.default.ok(table?.status === 'ready', JSON.stringify(all));
                const line = table.lines.find((l) => l.lineId === lineId);
                return line && [line.ordered, line.taken, line.putBack, line.owed];
            };
            const take = (recordId, quantities, idempotencyKey = (0, node_crypto_1.randomUUID)()) => w.world.invoke(line_stock_world_js_1.TAKE, { recordId, quantities }, { idempotencyKey });
            const confirm = async (recordId) => {
                const slip = (await w.slips(recordId)).find((s) => s.state.endsWith('_ready'));
                strict_1.default.ok(slip, 'no slip waits');
                w.succeeded(await w.post(await w.review(slip.id)));
                return slip;
            };
            const order = await w.order('RP-1', [
                { description: 'Kits', qty: '10', item: kit },
                { description: 'More kits', qty: '4', item: kit },
                { description: 'Labour', qty: '2', item: w.labour },
            ]);
            const [kits, more, labour] = order.lineIds;
            await t.test('a quantity that cannot be taken is refused and nothing is written', async () => {
                const cases = [
                    [
                        [{ lineId: kits, quantity: '11' }],
                        /Line 1: only 10 is left to take, not 11\./u,
                    ],
                    [[{ lineId: kits, quantity: '0' }], /above zero/u],
                    [[{ lineId: kits, quantity: '-1' }], /above zero/u],
                    [[{ lineId: kits, quantity: '1e1' }], /above zero/u],
                    [[{ lineId: kits, quantity: '1.234' }], /at most 2 decimals/u],
                    [
                        [{ lineId: (0, node_crypto_1.randomUUID)(), quantity: '1' }],
                        /a line that is not on this record/u,
                    ],
                    [
                        [
                            { lineId: kits, quantity: '1' },
                            { lineId: kits, quantity: '1' },
                        ],
                        /only once/u,
                    ],
                    [
                        [{ lineId: labour, quantity: '1' }],
                        /Line 3: nothing is left to take/u,
                    ],
                    [[], /at least one line/u],
                    ['7', /at least one line/u],
                    [[null], /needs its line/u],
                    [
                        [{ lineId: kits, quantity: '1', unit: 'EA' }],
                        /needs its line and nothing else/u,
                    ],
                    // One wrong line refuses the whole slip.
                    [
                        [
                            { lineId: more, quantity: '1' },
                            { lineId: kits, quantity: '10.5' },
                        ],
                        /only 10 is left/u,
                    ],
                ];
                for (const [quantities, sentence] of cases)
                    strict_1.default.match(await rejected(take(order.recordId, quantities)), sentence, JSON.stringify(quantities));
                strict_1.default.deepEqual(await w.slips(order.recordId), [], 'a refused quantity wrote a slip');
            });
            await t.test('exactly the typed quantity is on the slip; a line left out stays owed; a retry repeats the answer', async () => {
                const before = await w.onHand(kit);
                const key = (0, node_crypto_1.randomUUID)();
                const typed = [{ lineId: kits, quantity: '7.00' }];
                const first = w.succeeded(await take(order.recordId, typed, key));
                const again = w.succeeded(await take(order.recordId, typed, key));
                strict_1.default.equal(again.recordId, first.recordId);
                strict_1.default.match(await rejected(take(order.recordId, [{ lineId: kits, quantity: '6' }], key)), /^(?!not refused)/u, 'one request key took two different quantities');
                const slips = await w.slips(order.recordId);
                strict_1.default.equal(slips.length, 1, 'a retry made a second slip');
                strict_1.default.deepEqual((await w.slipLines(slips[0].id)).map((l) => [
                    l.host_line,
                    l.quantity,
                ]), [[kits, '7']]);
                const waiting = await figures(order.recordId);
                strict_1.default.deepEqual(row(waiting, kits), ['10', '0', '0', '10'], 'a slip nobody confirmed was counted as taken');
                strict_1.default.equal(waiting[0]?.status === 'ready' && waiting[0].waiting, slips[0].name);
                strict_1.default.match(await rejected(take(order.recordId, [{ lineId: more, quantity: '1' }])), /is waiting\. Take or discard it first\./u);
                await confirm(order.recordId);
                strict_1.default.equal(await w.onHand(kit), before - 7);
                const after = await figures(order.recordId);
                strict_1.default.deepEqual(row(after, kits), ['10', '7', '0', '3']);
                strict_1.default.deepEqual(row(after, more), ['4', '0', '0', '4']);
                strict_1.default.equal(row(after, labour), undefined, 'labour takes no stock');
                strict_1.default.match(await rejected(take(order.recordId, [{ lineId: kits, quantity: '4' }])), /Line 1: only 3 is left to take, not 4\./u, 'more was taken than is owed');
            });
            await t.test('two at once make one slip', async () => {
                const both = await Promise.allSettled(['3', '3'].map((quantity) => take(order.recordId, [{ lineId: kits, quantity }])));
                strict_1.default.equal(both.filter((r) => r.status === 'fulfilled' && r.value.outcome === 'succeeded').length, 1);
                await confirm(order.recordId);
                strict_1.default.deepEqual(row(await figures(order.recordId), kits), [
                    '10',
                    '10',
                    '0',
                    '0',
                ]);
            });
            await t.test('a slip put back is owed again and reads as put back; Put back takes no quantity', async () => {
                const [slip] = await w.slips(order.recordId);
                strict_1.default.match(await rejected(w.world.invoke(PUT_BACK, {
                    recordId: slip.id,
                    quantities: [{ lineId: kits, quantity: '1' }],
                })), /key outside its compiled contract/u);
                const back = w.succeeded(await w.world.invoke(PUT_BACK, { recordId: slip.id }));
                w.succeeded(await w.post(await w.review(back.recordId, RETURN), RETURN));
                strict_1.default.deepEqual(row(await figures(order.recordId), kits), [
                    '10',
                    '10',
                    '7',
                    '7',
                ]);
            });
            await t.test('without quantities Take is what it was', async () => {
                w.succeeded(await w.take(order.recordId));
                const slip = (await w.slips(order.recordId)).find((s) => s.state.endsWith('_ready'));
                strict_1.default.deepEqual((await w.slipLines(slip.id)).map((l) => [l.host_line, l.quantity]), [
                    [more, '4'],
                    [kits, '7'],
                ]);
                w.succeeded(await w.world.invoke('custom_repair_order_lines_stock_slip_action_discard', { recordId: slip.id, expectedRevision: 2 }));
            });
            // The page, as a browser without scripts posts it.
            const detail = `${line_stock_world_js_1.NS}surface.custom_repair_order_detail`;
            const scope = `${line_stock_world_js_1.NS}parameter.custom_repair_order_get_legal_entity_scope`;
            const path = `/?${new URLSearchParams({ surface: detail, record: order.recordId, [scope]: agent_world_js_1.COMPANY }).toString()}`;
            const page = async (form) => {
                const response = await fetch(w.app.baseUrl + path, {
                    headers: {
                        ...line_stock_world_js_1.MANAGER.headers,
                        ...(form && { origin: w.app.baseUrl }),
                    },
                    ...(form && { method: 'POST', body: new URLSearchParams(form) }),
                });
                return (await response.text()).replaceAll('&#39;', "'");
            };
            const panel = (html) => /<section class="panel"[^>]* data-record-part="[^"]*northstar\.outstanding:source\.(?:taken_and_owed|slip_still_out)"[^>]*>.*?<\/section>/su.exec(html)?.[0] ?? '';
            const words = (html) => html
                .replace(/<[^>]+>/gu, ' ')
                .replace(/\s+/gu, ' ')
                .trim();
            const hidden = (html, name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
                '';
            const action = `${line_stock_world_js_1.NS}action.${line_stock_world_js_1.TAKE}`;
            await t.test('the page shows the figures, and Take asks for each owed line', async () => {
                strict_1.default.equal(words(panel(await page())), 'Parts taken and still owed Line Unit Ordered Taken Put back Still owed Line 1 · KIT-1 EA 10 10 7 7 Line 2 · KIT-1 EA 4 0 0 4');
                const opened = await page({ compositionAction: action });
                const box = (lineId) => `take-quantity.${lineId}`;
                strict_1.default.equal(hidden(opened, box(kits)), '7', 'the box is not filled');
                strict_1.default.equal(hidden(opened, box(more)), '4');
                strict_1.default.match(opened, /Line 1 · KIT-1 · 7 EA left to take/u);
                strict_1.default.doesNotMatch(opened, new RegExp(box(labour), 'u'));
                const task = {
                    compositionAction: action,
                    taskToken: hidden(opened, 'taskToken'),
                };
                const prepare = (a, b) => page({
                    ...task,
                    taskStage: 'prepare',
                    [box(kits)]: a,
                    [box(more)]: b,
                });
                strict_1.default.match(await prepare('8', ''), /Only 7 is left to take, not 8\./u, 'the page let a person review more than is owed');
                strict_1.default.match(await prepare('', ''), /Enter a quantity for at least one line\./u, 'emptied boxes were read as everything');
                const reviewed = await prepare('2', '');
                const done = await page({
                    ...task,
                    taskStage: 'confirm',
                    preparedId: hidden(reviewed, 'preparedId'),
                });
                strict_1.default.match(words(done), /Take parts from stock: done/u);
                const slip = (await w.slips(order.recordId)).find((s) => s.state.endsWith('_ready'));
                strict_1.default.deepEqual((await w.slipLines(slip.id)).map((l) => [
                    l.host_line,
                    l.quantity,
                ]), [[kits, '2']], 'the slip is not what the person typed');
                strict_1.default.match(words(panel(await page())), new RegExp(`${slip.name} is waiting to be confirmed and is not counted here\\.$`, 'u'));
            });
            await t.test('a refusal at Confirm keeps the boxes and says why', async () => {
                const opened = await page({ compositionAction: action });
                const task = {
                    compositionAction: action,
                    taskToken: hidden(opened, 'taskToken'),
                };
                const reviewed = await page({
                    ...task,
                    taskStage: 'prepare',
                    [`take-quantity.${kits}`]: '5',
                });
                const refused = await page({
                    ...task,
                    taskStage: 'confirm',
                    preparedId: hidden(reviewed, 'preparedId'),
                });
                strict_1.default.match(refused, /is waiting\. Take or discard it first\./u);
                strict_1.default.equal(hidden(refused, `take-quantity.${kits}`), '5');
            });
            await t.test('a person without one of the reads is told so and never reads a number', async () => {
                const { tenantId, environmentId } = w.app.runtime.identity;
                const grant = async (permission, revoked) => {
                    const changed = await pool.query(`UPDATE platform.current_policy_permission_grants
                    SET revoked_at = CASE WHEN $4::boolean THEN clock_timestamp() END
                  WHERE (tenant_id, environment_id, permission_id) = ($1, $2, $3)`, [tenantId, environmentId, permission, revoked]);
                    strict_1.default.ok(changed.rowCount, permission + ' is granted to nobody');
                };
                for (const local of [
                    'custom_repair_order_lines_stock_slip',
                    'custom_repair_order_lines_stock_slip_lines',
                    'custom_repair_order_lines_stock_return',
                ]) {
                    const permission = `${line_stock_world_js_1.NS}permission.${local}_read`;
                    await grant(permission, true);
                    try {
                        strict_1.default.deepEqual(await figures(order.recordId), [
                            {
                                takeOperationId: line_stock_world_js_1.NS + 'operation.' + line_stock_world_js_1.TAKE,
                                noun: 'parts',
                                status: 'withheld',
                            },
                        ], 'hidden slips were shown as nothing taken: ' + local);
                        strict_1.default.equal(words(panel(await page())), 'Parts taken and still owed Not shown to you.');
                        // Without the slips themselves the page does not offer Take.
                        if (!local.endsWith('_slip'))
                            strict_1.default.match(words(await page({ compositionAction: action })), /this prepares everything still to take, up to any limit per slip on a line\./u);
                    }
                    finally {
                        await grant(permission, false);
                    }
                }
                // The same record ID read in another company names nothing here.
                const other = await figures(order.recordId, OTHER_COMPANY);
                strict_1.default.ok(other[0]?.status === 'withheld' || !other[0]?.lines.length, 'another company read this one');
            });
            const size = await pool.query('SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database');
            t.diagnostic(`databases at the end: ${size.rows[0].mb} MB`);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
