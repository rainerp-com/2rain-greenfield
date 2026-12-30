"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-798 (estimate 120 s)
/**
 * CANCELLED-ASKS-1 on PostgreSQL. By hand: 4 frames need 16 bars and 4 kits,
 * nothing is here. Dropped, a record asks for 0 and 0; taken up again, for 16
 * and 4. What was taken, ordered and received stays on the page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cancelled_asks_world_js_1 = require("../helpers/cancelled-asks-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('CANCELLED-ASKS-1: a dropped record asks for nothing, and taken up again for all of it', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('cancelled-asks', async ({ connection, pool }) => {
        const w = await (0, cancelled_asks_world_js_1.cancelledAsksWorld)('cancelled-asks', connection, pool);
        try {
            const second = await w.secondCompany();
            for (const [type, name] of [
                [part_for_record_designs_js_1.JOB, 'a repair'],
                [cancelled_asks_world_js_1.HIRE, 'a hire'],
                [cancelled_asks_world_js_1.BUILD, 'a frame to be made'],
            ])
                await t.test(`${name}: 16 and 4, then nothing, then 16 and 4`, async () => {
                    const bar = await w.item(`BAR${type.at(-2).toUpperCase()}`);
                    const kit = await w.item(`KIT${type.at(-2).toUpperCase()}`);
                    const parts = [
                        [bar, '16'],
                        [kit, '4'],
                    ];
                    const mine = await w.make(type, 'Four frames', parts);
                    const theirs = await w.make(type, 'Theirs', parts, second);
                    const other = async () => [
                        (0, cancelled_asks_world_js_1.toOrder)(await w.page(type, theirs.recordId, second)).length,
                        ...(await w.planned(bar, second)),
                    ];
                    const before = await other();
                    strict_1.default.deepEqual(before, [2, '16', '0']);
                    const asks = async () => {
                        const page = await w.page(type, mine.recordId);
                        return {
                            toOrder: (0, cancelled_asks_world_js_1.toOrder)(page).map((one) => one.split(' ')[0]),
                            committed: [
                                (await w.planned(bar))[0],
                                (await w.planned(kit))[0],
                            ],
                            says: page.includes(cancelled_asks_world_js_1.CANCELLED),
                            offered: page.includes('Order for this'),
                        };
                    };
                    const all = {
                        toOrder: ['16', '4'],
                        committed: ['16', '4'],
                        says: false,
                        offered: true,
                    };
                    strict_1.default.deepEqual(await asks(), all);
                    await w.moved(type, mine.recordId, 'drop');
                    const over = await asks();
                    strict_1.default.deepEqual(over.toOrder, [], 'a dropped record still asks for parts to be ordered');
                    strict_1.default.deepEqual(over.committed, ['0', '0'], 'a dropped record still counts as Committed');
                    strict_1.default.ok(over.says && !over.offered);
                    strict_1.default.deepEqual(await other(), before, 'the other company is told something else');
                    await w.moved(type, mine.recordId, 'take_up_again');
                    strict_1.default.deepEqual(await asks(), all, 'not every figure came back');
                });
            await t.test('what was taken and ordered stays, and is to come back', async () => {
                const bolt = await w.item('BOLT');
                const job = await w.make(part_for_record_designs_js_1.JOB, 'Half done', [[bolt, '10']]);
                const order = await w.order('For it', [
                    { item: bolt, quantity: '8', for: job.lines[0] },
                ]);
                await w.receive(await w.arrival('First', order.recordId, [
                    {
                        item: bolt,
                        quantity: '3',
                        origin: order.lines[0],
                        cost: '2',
                    },
                ]));
                // Only 3 are here: that much is asked for while they are taken.
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'reopen');
                await w.setNeeded(job.lines[0], '3');
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'open');
                await w.confirmTake(await w.takeSlip(job.recordId));
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'reopen');
                await w.setNeeded(job.lines[0], '10');
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'open');
                // Taken 3 of 10, 5 on the way, 2 nobody ordered.
                const open = await w.page(part_for_record_designs_js_1.JOB, job.recordId);
                strict_1.default.match(open, /EA 10 3 0 7 /u);
                strict_1.default.deepEqual((0, cancelled_asks_world_js_1.toOrder)(open), ['2 BOLT']);
                strict_1.default.deepEqual(await w.planned(bolt), ['7', '5']);
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'drop');
                const over = await w.page(part_for_record_designs_js_1.JOB, job.recordId);
                strict_1.default.match(over, /EA 10 3 0 0 \(3 to put back\)/u, 'a dropped record is still owed goods, or what is out went out of sight');
                strict_1.default.ok(over.includes(`${cancelled_asks_world_js_1.CANCELLED} What is still out is to be put back.`));
                strict_1.default.deepEqual((0, cancelled_asks_world_js_1.toOrder)(over), [], 'a dropped record with goods on the way still asks to order');
                const taking = await w
                    .takeSlip(job.recordId)
                    .then(() => 'taken', String);
                strict_1.default.match(taking, /Half done is cancelled, so nothing more is taken for it\. Nothing was taken\./u, 'more was taken for a dropped record');
                strict_1.default.match(over, /5 EA still to come, and this record is cancelled\. What comes is free stock\./u, 'what still comes is said to be needed');
                strict_1.default.deepEqual(await w.planned(bolt), ['0', '5'], 'the rest of a dropped record still counts as Committed');
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'take_up_again');
                strict_1.default.match(await w.page(part_for_record_designs_js_1.JOB, job.recordId), /EA 10 3 0 7 /u);
            });
            await t.test('a stage named for Take and dropped takes nothing', async () => {
                const lamp = await w.item('LAMP');
                const order = await w.order('Lamps', [
                    { item: lamp, quantity: '5' },
                ]);
                await w.receive(await w.arrival('Lamps', order.recordId, [
                    {
                        item: lamp,
                        quantity: '5',
                        origin: order.lines[0],
                        cost: '2',
                    },
                ]));
                const hire = await w.make(cancelled_asks_world_js_1.HIRE, 'Lamps out', [[lamp, '2']]);
                await w.moved(cancelled_asks_world_js_1.HIRE, hire.recordId, 'drop');
                strict_1.default.match(await w.taking(cancelled_asks_world_js_1.HIRE, hire.recordId), /Lamps out is cancelled, so nothing more is taken for it\. Nothing was taken\./u, 'goods were taken for a dropped record whose stage is named');
                await w.moved(cancelled_asks_world_js_1.HIRE, hire.recordId, 'take_up_again');
                strict_1.default.equal(await w.taking(cancelled_asks_world_js_1.HIRE, hire.recordId), 'succeeded');
            });
            await t.test('a dropped purchase brings nothing to anybody', async () => {
                const nut = await w.item('NUT');
                const job = await w.make(part_for_record_designs_js_1.JOB, 'Waits for nuts', [[nut, '6']]);
                const order = await w.order('Nuts', [
                    { item: nut, quantity: '6', for: job.lines[0] },
                ]);
                strict_1.default.deepEqual(await w.planned(nut), ['6', '6']);
                strict_1.default.match(await w.page(part_for_record_designs_js_1.ORDER, order.recordId), /What arrives is held for it\./u);
                await w.moved(part_for_record_designs_js_1.ORDER, order.recordId, 'call_back');
                strict_1.default.deepEqual((0, cancelled_asks_world_js_1.toOrder)(await w.page(part_for_record_designs_js_1.JOB, job.recordId)), [], 'an order that is a draft again was taken for cancelled');
                await w.moved(part_for_record_designs_js_1.ORDER, order.recordId, 'open');
                await w.moved(part_for_record_designs_js_1.ORDER, order.recordId, 'drop');
                strict_1.default.deepEqual(await w.planned(nut), ['6', '0'], 'a dropped purchase still counts as On order');
                strict_1.default.match(await w.page(part_for_record_designs_js_1.ORDER, order.recordId), /Nothing more comes on this line\./u, 'a dropped purchase says that goods arrive');
                // Also where the job is dropped as well: no goods arrive for it,
                // and none are free stock.
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'drop');
                strict_1.default.match(await w.page(part_for_record_designs_js_1.ORDER, order.recordId), /Nothing more comes on this line\./u, 'a dropped purchase says that goods arrive as free stock');
                await w.moved(part_for_record_designs_js_1.JOB, job.recordId, 'take_up_again');
                // So the job has to order them again.
                strict_1.default.deepEqual((0, cancelled_asks_world_js_1.toOrder)(await w.page(part_for_record_designs_js_1.JOB, job.recordId)), [
                    '6 NUT',
                ]);
                await w.moved(part_for_record_designs_js_1.ORDER, order.recordId, 'take_up_again');
                strict_1.default.deepEqual(await w.planned(nut), ['6', '6']);
                strict_1.default.deepEqual((0, cancelled_asks_world_js_1.toOrder)(await w.page(part_for_record_designs_js_1.JOB, job.recordId)), []);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
