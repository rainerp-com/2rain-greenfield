"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-364 (estimate 325 s)
/**
 * RETURN-PART-2 on PostgreSQL, over a record type an owner builds in Customize
 * whose lines take stock (a repair order is a test case only).
 *
 * - Put back says how many of each line come back, refused in words above what
 *   is out, and asks whether they are sent again. "No" lowers what is owed; the
 *   ordered quantity stays what the person typed.
 * - Goods that are not to be offered go to a place whose stock is not offered.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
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
(0, node_test_1.default)('RETURN-PART-2: part of a slip comes back, is sent again or not, and may be set aside', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('put-back-part', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'put-back-part', {
            member: { partReturns: true },
        });
        try {
            const kit = await w.stockItem('KIT-1', '40');
            const gateway = () => w.app.runtime.queryGateway;
            const figures = (recordId) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, line_stock_position_read_js_1.lineStockPositionRead)(gateway())(view, agent_world_js_1.COMPANY, {
                entityId: HOST,
                recordId,
            }));
            const slipFigures = (recordId) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, line_stock_position_read_js_1.slipStockPositionRead)(gateway())(view, agent_world_js_1.COMPANY, {
                entityId: line_stock_world_js_1.SLIP,
                recordId,
            }));
            const row = (all, lineId) => {
                const [table] = all;
                strict_1.default.ok(table?.status === 'ready', JSON.stringify(all));
                const l = table.lines.find((line) => line.lineId === lineId);
                return [l.ordered, l.taken, l.putBack, l.notAgain ?? '0', l.owed];
            };
            const slipRow = async (slipId) => {
                const slip = await slipFigures(slipId);
                strict_1.default.ok(slip?.status === 'ready', JSON.stringify(slip));
                return slip.lines.map((l) => [l.taken, l.putBack, l.stillOut]);
            };
            const slipLineIds = async (slipId) => {
                const slip = await slipFigures(slipId);
                strict_1.default.ok(slip?.status === 'ready');
                return slip.lines.map((l) => l.lineId);
            };
            const takeAll = async (recordId) => {
                w.succeeded(await w.take(recordId));
                const slip = (await w.slips(recordId)).find((s) => s.state.endsWith('_ready'));
                w.succeeded(await w.post(await w.review(slip.id)));
                return slip.id;
            };
            const draftBack = (recordId, input = {}, idempotencyKey = (0, node_crypto_1.randomUUID)()) => w.world.invoke(PUT_BACK, { recordId, ...input }, { idempotencyKey });
            const confirmBack = async (returnId) => {
                const reviewed = await w.review(returnId, RETURN);
                w.succeeded(await w.post(reviewed, RETURN));
                return reviewed.review.summary;
            };
            const place = async (name, status) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('location_create', {
                    recordId,
                    values: {
                        [`${line_stock_world_js_1.NS}field.location_code`]: name.toUpperCase(),
                        [`${line_stock_world_js_1.NS}field.location_name`]: name,
                        [`${line_stock_world_js_1.NS}field.location_type`]: `${line_stock_world_js_1.NS}option.warehouse`,
                        [`${line_stock_world_js_1.NS}field.location_status`]: `${line_stock_world_js_1.NS}option.location_status_${status}`,
                    },
                    relations: {},
                }));
                return recordId;
            };
            const onHandAt = async (location) => (await w.world.list(`${line_stock_world_js_1.NS}query.posted_stock_balance_list`))
                .filter((r) => r.values[`${line_stock_world_js_1.NS}field.posted_stock_balance_item_id`] === kit &&
                r.values[`${line_stock_world_js_1.NS}field.posted_stock_balance_location_id`] ===
                    location)
                .reduce((sum, r) => sum +
                Number(r.values[`${line_stock_world_js_1.NS}field.posted_stock_balance_posted_quantity`]), 0);
            // ---- ship 7: 2 back and not again, 1 set aside and sent again
            const order = await w.order('RP-1', [
                { description: 'Kits', qty: '7', item: kit },
                { description: 'More kits', qty: '3', item: kit },
            ]);
            const [kits, more] = order.lineIds;
            const slip = await takeAll(order.recordId);
            const [first, second] = (await slipLineIds(slip));
            const damaged = await place('Damaged bay', 'damaged');
            const shelf = await place('Second shelf', 'usable');
            await t.test('more than is out, nothing, no answer and an offered place are refused in words', async () => {
                const one = [{ lineId: first, quantity: '1' }];
                const cases = [
                    [
                        {
                            quantities: [{ lineId: first, quantity: '8' }],
                            sendAgain: true,
                        },
                        /Line 1: only 7 is still out, not 8\./u,
                    ],
                    [
                        {
                            quantities: [
                                { lineId: first, quantity: '1' },
                                { lineId: second, quantity: '3.5' },
                            ],
                            sendAgain: true,
                        },
                        /Line 2: only 3 is still out, not 3\.5\./u,
                    ],
                    [
                        {
                            quantities: [
                                { lineId: first, quantity: '0' },
                                { lineId: second, quantity: '0' },
                            ],
                            sendAgain: true,
                        },
                        /at least one line that comes back/u,
                    ],
                    [
                        {
                            quantities: [{ lineId: kits, quantity: '1' }],
                            sendAgain: true,
                        },
                        /a line that is not on this slip/u,
                    ],
                    [{ quantities: one }, /Say whether these goods are to be sent/u],
                    [
                        { quantities: one, sendAgain: 'no' },
                        /Say whether these goods are to be sent/u,
                    ],
                    [
                        { quantities: one, sendAgain: true, place: shelf },
                        /Stock in this place is offered again\./u,
                    ],
                    [
                        { quantities: one, sendAgain: true, place: (0, node_crypto_1.randomUUID)() },
                        /Unavailable/u,
                    ],
                ];
                for (const [input, sentence] of cases)
                    strict_1.default.match(await rejected(draftBack(slip, input)), sentence, `not refused in these words: ${JSON.stringify(input)}`);
                strict_1.default.deepEqual(await slipRow(slip), [
                    ['7', '0', '7'],
                    ['3', '0', '3'],
                ], 'a refused return was counted');
            });
            await t.test('2 come back and are not sent again: the order says so and asks for nothing', async () => {
                const van = await w.onHand(kit);
                const key = (0, node_crypto_1.randomUUID)();
                const input = {
                    quantities: [
                        { lineId: first, quantity: '2' },
                        { lineId: second, quantity: '0' },
                    ],
                    sendAgain: false,
                };
                const back = w.succeeded(await draftBack(slip, input, key));
                const again = w.succeeded(await draftBack(slip, input, key));
                strict_1.default.equal(again.recordId, back.recordId, 'a retry drafted twice');
                // Prepared is not back.
                strict_1.default.deepEqual(row(await figures(order.recordId), kits), [
                    '7',
                    '7',
                    '0',
                    '0',
                    '0',
                ]);
                const summary = await confirmBack(back.recordId);
                strict_1.default.match(summary, /Restore 2 of 7\./u);
                strict_1.default.match(summary, /They are not sent again: they are no longer owed\. Nothing is credited/u);
                strict_1.default.equal(await w.onHand(kit), van + 2);
                strict_1.default.deepEqual(row(await figures(order.recordId), kits), ['7', '7', '2', '2', '0'], 'the order owes again what is not sent again');
                strict_1.default.match(await rejected(w.take(order.recordId)), /Nothing on this record is left to take/u);
            });
            await t.test('1 goes to a place that is not offered and is sent again from the shelf', async () => {
                const van = await w.onHand(kit);
                const back = w.succeeded(await draftBack(slip, {
                    quantities: [{ lineId: first, quantity: '1' }],
                    sendAgain: true,
                    place: damaged,
                }));
                const summary = await confirmBack(back.recordId);
                strict_1.default.match(summary, /They go to Damaged bay[^,]*, whose stock is not offered\. They are owed again/u);
                strict_1.default.equal(await w.onHand(kit), van, 'damaged goods went back to the shelf');
                strict_1.default.equal(await onHandAt(damaged), 1);
                strict_1.default.deepEqual(row(await figures(order.recordId), kits), ['7', '7', '3', '2', '1'], 'goods that are to be sent again are not owed');
                const next = await takeAll(order.recordId);
                strict_1.default.deepEqual((await w.slipLines(next)).map((l) => [l.host_line, l.quantity]), [[kits, '1']], 'exactly the one that is sent again is taken');
                strict_1.default.equal(await w.onHand(kit), van - 1);
                strict_1.default.equal(await onHandAt(damaged), 1);
                strict_1.default.deepEqual(row(await figures(order.recordId), kits), [
                    '7',
                    '8',
                    '3',
                    '2',
                    '0',
                ]);
            });
            await t.test('no quantities is everything still out, and then nothing more comes back', async () => {
                const back = w.succeeded(await draftBack(slip, { sendAgain: false }));
                await confirmBack(back.recordId);
                strict_1.default.deepEqual(await slipRow(slip), [
                    ['7', '7', '0'],
                    ['3', '3', '0'],
                ]);
                strict_1.default.deepEqual(row(await figures(order.recordId), more), [
                    '3',
                    '3',
                    '3',
                    '3',
                    '0',
                ]);
                strict_1.default.match(await rejected(draftBack(slip, { sendAgain: true })), /already been put back/u);
            });
            await t.test('the pages ask, show and say the same', async () => {
                const paged = await w.order('PG-1', [
                    { description: 'Kits', qty: '6', item: kit },
                ]);
                const pagedSlip = await takeAll(paged.recordId);
                const [line] = (await slipLineIds(pagedSlip));
                const page = async (entity, record, form) => {
                    const local = entity.split(':entity.')[1];
                    const query = new URLSearchParams({
                        surface: `${line_stock_world_js_1.NS}surface.${local}_detail`,
                        record,
                        [`${line_stock_world_js_1.NS}parameter.${local}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    }).toString();
                    const response = await fetch(`${w.app.baseUrl}/?${query}`, {
                        headers: {
                            ...line_stock_world_js_1.MANAGER.headers,
                            ...(form && { origin: w.app.baseUrl }),
                        },
                        ...(form && { method: 'POST', body: new URLSearchParams(form) }),
                    });
                    return (await response.text()).replaceAll('&#39;', "'");
                };
                const words = (html) => html
                    .replace(/<[^>]+>/gu, ' ')
                    .replace(/\s+/gu, ' ')
                    .trim();
                const panel = (html) => words(/<section class="panel"[^>]* data-record-part="[^"]*northstar\.outstanding:source\.(?:taken_and_owed|slip_still_out)"[^>]*>.*?<\/section>/su.exec(html)?.[0] ?? '');
                const hidden = (html, name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
                    '';
                strict_1.default.equal(panel(await page(line_stock_world_js_1.SLIP, pagedSlip)), 'Taken with this slip and still out Line Unit Taken Put back Still out Line 1 · KIT-1 EA 6 0 6');
                const action = `${line_stock_world_js_1.NS}action.${PUT_BACK}`;
                const opened = await page(line_stock_world_js_1.SLIP, pagedSlip, {
                    compositionAction: action,
                });
                const box = `take-quantity.${line}`;
                strict_1.default.equal(hidden(opened, box), '6', 'the box is not filled');
                strict_1.default.match(opened, /Line 1 · KIT-1 · 6 EA still out/u);
                strict_1.default.match(opened, /Send them again\?/u);
                strict_1.default.match(opened, /Damaged bay/u);
                strict_1.default.doesNotMatch(opened, /Second shelf/u);
                const task = {
                    compositionAction: action,
                    taskToken: hidden(opened, 'taskToken'),
                };
                const prepare = (quantity, again) => page(line_stock_world_js_1.SLIP, pagedSlip, {
                    ...task,
                    taskStage: 'prepare',
                    [box]: quantity,
                    'put-back.send-again': again,
                    'put-back.place': damaged,
                });
                strict_1.default.match(await prepare('7', 'no'), /Only 6 is still out, not 7\./u, 'the page let a person review more than is out');
                strict_1.default.match(await prepare('0', 'no'), /at least one line/u);
                strict_1.default.match(await prepare('2', ''), /Required\./u);
                const reviewed = await prepare('2', 'no');
                strict_1.default.match(words(reviewed), /No, they are no longer owed/u);
                await page(line_stock_world_js_1.SLIP, pagedSlip, {
                    ...task,
                    taskStage: 'confirm',
                    preparedId: hidden(reviewed, 'preparedId'),
                });
                const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_return'))}
              WHERE ${w.relation(`${line_stock_world_js_1.NS}relation.custom_repair_order_lines_stock_return_parts_slip`)} = $1`, [pagedSlip]);
                strict_1.default.equal(rows.length, 1, 'the press made no return');
                await confirmBack(rows[0].id);
                strict_1.default.equal(panel(await page(line_stock_world_js_1.SLIP, pagedSlip)), 'Taken with this slip and still out Line Unit Taken Put back Not sent again Still out Line 1 · KIT-1 EA 6 2 2 4 Nothing is credited when goods come back. If they were billed, credit the customer separately.');
                strict_1.default.equal(panel(await page(HOST, paged.recordId)), 'Parts taken and still owed Line Unit Ordered Taken Put back Not sent again Still owed Line 1 · KIT-1 EA 6 6 2 2 0 Nothing is credited when goods come back. If they were billed, credit the customer separately.');
                strict_1.default.equal(await onHandAt(damaged), 3);
            });
            const size = await pool.query('SELECT (sum(pg_database_size(oid)) / 1048576)::int::text AS mb FROM pg_database');
            t.diagnostic(`databases at the end: ${size.rows[0].mb} MB`);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
