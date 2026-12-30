"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-810 (estimate 260 s)
/**
 * NUMBERS-MANY-1: several units with their own numbers go into stock in one
 * press, and one, some or all of them come out again. By hand:
 *
 * | five frames, F-001 to F-005                | each  | the job holds |
 * | parts 409.50 and an outside bill of 75.00  |       | 484.50 |
 * | all five in one press                      | 96.90 |   0.00 |
 * | F-002 out again                            | 96.90 |  96.90 |
 * | three gates that cost 100.00               | 33.34, 33.33, 33.33 | 0.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const finish_world_js_1 = require("../helpers/finish-world.js");
const numbers_many_world_js_1 = require("../helpers/numbers-many-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const EVEN = [{ difference: '0', first: null }];
const FIVE = ['F-001', 'F-002', 'F-003', 'F-004', 'F-005'];
(0, node_test_1.default)('NUMBERS-MANY-1: five numbers in one press, to the cent, all or none', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('numbers-many-finish', async ({ connection, pool }) => {
        const w = await (0, numbers_many_world_js_1.numbersManySteps)(await (0, finish_world_js_1.finishWorld)('numbers-many-finish', connection, pool), pool);
        try {
            const set = await w.item('SET');
            const cent = await w.item('CENT');
            const frame = await w.followed('FRAME', 'unit');
            const gate = await w.followed('GATE', 'unit');
            const paint = await w.followed('PAINT', 'batch');
            await w.shelf([
                [set, '40', '81.9'],
                [cent, '4', '100'],
            ]);
            const job = await w.making('Job 1', frame, '5', [[set, '5']]);
            await w.take(job.recordId);
            await w.outsideBill(job.recordId, '75');
            const before = await w.ledger();
            let five = '';
            await t.test('five in one press are 96.90 each', async () => {
                // Typed in no order: the numbers say which one is first.
                five = await w.several(job.recordId, frame, (0, numbers_many_world_js_1.pieces)('F-003', 'F-001', 'F-005', 'F-002', 'F-004'));
                const read = await w.review(finish_world_js_1.IDS.finish, five);
                strict_1.default.match(read.summary, /^5 .* at CAD 484\.50\. That is CAD 96\.90 each\. Job 1 holds CAD 484\.50 of cost\./u);
                strict_1.default.deepEqual(read.rows.map((row) => row.at(-1)), FIVE.map(() => 'CAD 96.90'));
                await w.putIn(five);
                strict_1.default.deepEqual(await w.held(frame), ['5', '484.50']);
                strict_1.default.deepEqual(await w.costs(five), Object.fromEntries(FIVE.map((number) => [number, '9690'])));
                strict_1.default.equal(await w.entries(five), 1);
                const books = await w.ledger();
                strict_1.default.equal(books[5000], '0.00');
                strict_1.default.equal(books[6000], '0.00');
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('one comes out, then the others', async () => {
                const one = await w.backOut(five, [[3, '1']]);
                strict_1.default.match((await w.review(finish_world_js_1.IDS.undoFinish, one)).summary, /^1 taken out of stock again, with the CAD 96\.90 they took of it\./u);
                await w.takeOut(one);
                strict_1.default.deepEqual(await w.held(frame), ['4', '387.60']);
                const part = await w.ledger();
                strict_1.default.equal(part[5000], '81.90');
                strict_1.default.equal(part[6000], '15.00');
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
                // The same one a second time, beside one that is still in.
                await strict_1.default.rejects(w
                    .backOut(five, [
                    [3, '1'],
                    [0, '1'],
                ])
                    .then(w.takeOut), /already been sent back/u);
                strict_1.default.deepEqual(await w.held(frame), ['4', '387.60']);
                // It is made again, alone, at the cost it gave back.
                const again = await w.several(job.recordId, frame, (0, numbers_many_world_js_1.pieces)('F-002'));
                await w.putIn(again);
                strict_1.default.deepEqual(await w.held(frame), ['5', '484.50']);
                await w.takeOut(await w.backOut(again, [[0, '1']]));
                await w.takeOut(await w.backOut(five, [
                    [0, '1'],
                    [1, '1'],
                    [2, '1'],
                    [4, '1'],
                ]));
                strict_1.default.deepEqual(await w.held(frame), ['0', '0.00']);
                strict_1.default.deepEqual(await w.ledger(), before);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('all of them out in one press, and in again', async () => {
                const all = await w.several(job.recordId, frame, (0, numbers_many_world_js_1.pieces)(...FIVE));
                await w.putIn(all);
                const undo = await w.pressUndo(all);
                strict_1.default.match((await w.review(finish_world_js_1.IDS.undoFinish, undo)).summary, /^5 taken out of stock again, with the CAD 484\.50 they went in at\..* The exact mirror of the finish\./u);
                await w.takeOut(undo);
                strict_1.default.equal(await w.entries(undo), 1);
                strict_1.default.deepEqual(await w.held(frame), ['0', '0.00']);
                strict_1.default.deepEqual(await w.ledger(), before);
                await w.putIn(await w.several(job.recordId, frame, (0, numbers_many_world_js_1.pieces)(...FIVE)));
                strict_1.default.deepEqual(await w.held(frame), ['5', '484.50']);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('cents left over go to the first ones', async () => {
                const thirds = await w.making('Job 2', gate, '3', [[cent, '1']]);
                await w.take(thirds.recordId);
                const three = await w.several(thirds.recordId, gate, (0, numbers_many_world_js_1.pieces)('G-10', 'G-9', 'G-11'));
                strict_1.default.match((await w.review(finish_world_js_1.IDS.finish, three)).summary, /That is 1 at CAD 33\.34 and 2 at CAD 33\.33\./u);
                await w.putIn(three);
                strict_1.default.deepEqual(await w.costs(three), {
                    'G-9': '3334',
                    'G-10': '3333',
                    'G-11': '3333',
                });
                // Each takes its own cents along.
                await w.takeOut(await w.backOut(three, [[1, '1']]));
                strict_1.default.deepEqual(await w.held(gate), ['2', '66.66']);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('two accounts: each gives all it holds', async () => {
                const two = await w.making('Job 3', gate, '3', [[cent, '1']]);
                await w.take(two.recordId);
                await w.outsideBill(two.recordId, '50');
                const three = await w.several(two.recordId, gate, (0, numbers_many_world_js_1.pieces)('H-1', 'H-2', 'H-3'));
                await w.putIn(three);
                // 100.00 leaves one cent, 50.00 leaves two: one more for each.
                strict_1.default.deepEqual(await w.costs(three), {
                    'H-1': '5000',
                    'H-2': '5000',
                    'H-3': '5000',
                });
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('three today and two later', async () => {
                const turns = await w.making('Job 4', frame, '5', [[set, '5']]);
                await w.take(turns.recordId);
                await w.putIn(await w.several(turns.recordId, frame, (0, numbers_many_world_js_1.pieces)('T-1', 'T-2', 'T-3')));
                await strict_1.default.rejects(w
                    .several(turns.recordId, frame, (0, numbers_many_world_js_1.pieces)('T-4', 'T-5', 'T-6'))
                    .then(w.putIn), /Only 2 are still to finish/u);
                // Outside work billed in between goes to the ones still to come.
                await w.outsideBill(turns.recordId, '30');
                const later = await w.several(turns.recordId, frame, (0, numbers_many_world_js_1.pieces)('T-4', 'T-5'));
                await w.putIn(later);
                strict_1.default.deepEqual(await w.costs(later), {
                    'T-4': '9690',
                    'T-5': '9690',
                });
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('two lots, each with its quantity', async () => {
                const cans = await w.making('Job 5', paint, '5', [[cent, '1']]);
                await w.take(cans.recordId);
                const both = await w.several(cans.recordId, paint, [
                    ['L-1', '2'],
                    ['L-2', '3'],
                ]);
                strict_1.default.match((await w.review(finish_world_js_1.IDS.finish, both)).summary, /at CAD 100\.00\. The lines below say what each lot takes of it\./u);
                await w.putIn(both);
                strict_1.default.deepEqual(await w.costs(both), {
                    'L-1': '4000',
                    'L-2': '6000',
                });
                await strict_1.default.rejects(w.backOut(both, [[1, '1']]).then(w.takeOut), /Take all 3 of a line out again, not a part of them\./u);
                await w.takeOut(await w.backOut(both, [[1, '3']]));
                strict_1.default.deepEqual(await w.held(paint), ['2', '40.00']);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('refused whole, and nothing is booked', async () => {
                const more = await w.making('Job 6', frame, '3', [[set, '3']]);
                await w.take(more.recordId);
                const books = await w.ledger();
                const shelf = await w.held(frame);
                for (const [numbers, why] of [
                    // In stock already, since 'three today and two later'.
                    [['N-1', 'T-1'], /Number T-1 is in stock already/u],
                    [['N-1', 'n-1'], /Number n-1 is here twice/iu],
                    [['N-1', ''], /N/u],
                ]) {
                    const id = await w.several(more.recordId, frame, numbers.map((number) => [number || null, '1']));
                    if (numbers[1])
                        await strict_1.default.rejects(w.review(finish_world_js_1.IDS.finish, id), why);
                    await strict_1.default.rejects(w.putIn(id));
                }
                // Another item on a second line.
                const mixed = await w.several(more.recordId, frame, (0, numbers_many_world_js_1.pieces)('N-1'));
                await w.move(finish_world_js_1.FINISHED, mixed, 'reopen');
                await w.world.create(`${finish_world_js_1.FINISHED}_lines`, { line_number: '2', quantity: '1', unit: 'EA' }, { parent: mixed, item: set, stock_location: w.main });
                await w.move(finish_world_js_1.FINISHED, mixed, 'mark_ready');
                await strict_1.default.rejects(w.putIn(mixed), /All lines of finished goods are of the one item/u);
                strict_1.default.deepEqual(await w.ledger(), books);
                strict_1.default.deepEqual(await w.held(frame), shelf);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
