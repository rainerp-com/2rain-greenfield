"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-509 (estimate 260 s)
/**
 * DROP-SHIP-1 on PostgreSQL: every way to the goods of a line that the supplier
 * delivers to the customer. Nothing of it is held, taken from the shelf or put
 * on it; an order that delivers has one address; a delivery is recorded whole
 * or not at all, once, whoever presses at the same moment; what the customer
 * brings back comes to our shelf at its cost.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const postgres_js_1 = require("../helpers/postgres.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
/** The page's times are whole minutes, and stock that moved just now stands
 * before what comes after it: wait until the next one has begun. */
async function nextMinute(w) {
    await (0, promises_1.setTimeout)(60_500 - (Date.now() % 60_000));
    return w.now(0).civil;
}
(0, node_test_1.default)('DROP-SHIP-1: every way to goods that go straight to the customer', { timeout: 900_000 }, async (t) => {
    // This owner's jobs also hold stock when they are opened, and "Cancel" says
    // that it cancels: no stage means that by itself.
    const authored = (0, part_for_record_designs_js_1.changed)((0, direct_delivery_designs_js_1.withDirect)(true), {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [],
        transitions: [],
        meanings: [{ action: 'Cancel', cancels: true }],
    });
    await (0, postgres_js_1.withEphemeralPostgres)('direct-delivery-doors', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'direct-delivery-doors', connection, pool);
        const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
        const stocked = async (sku, quantity, cost) => {
            const item = await w.item(sku);
            const order = await w.order(`${sku} shelf`, [{ item, quantity }]);
            await w.receive(await w.arrival(`${sku} truck`, order.recordId, [
                { item, quantity, origin: order.lines[0], cost },
            ]));
            return item;
        };
        /** An open order of the lines' own quantities, and its arrivals. */
        const ordered = async (name, item, lines) => {
            const order = await w.order(name, lines.map(([line, quantity]) => ({ item, quantity, for: line })));
            const truck = (quantities, cost = '80') => w.arrival(`${name} truck`, order.recordId, quantities.map((quantity, k) => ({
                item,
                quantity,
                origin: order.lines[k],
                cost,
            })));
            return { ...order, truck };
        };
        const deliver = async (arrival) => d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, arrival));
        try {
            await t.test('opening holds nothing, and Take takes nothing', async () => {
                const item = await stocked('BENCH', '5', '50');
                const job = await d.job('Job T', [
                    [item, '2', true],
                    [item, '1', false],
                ]);
                strict_1.default.equal(await w.heldFor(job.lines[0]), 0);
                strict_1.default.equal(await w.heldFor(job.lines[1]), 1);
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(w.press(direct_delivery_world_js_1.STOCK.takeOperationId, {
                    recordId: job.recordId,
                    quantities: [{ lineId: job.lines[0], quantity: '1' }],
                })), /Line 1: the supplier delivers this line to the customer/u);
                await w.confirmTake(await w.takeSlip(job.recordId));
                strict_1.default.equal(await d.onHand(item), 4, 'the direct line was taken');
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(w.takeSlip(job.recordId)), /What is still open is delivered by the supplier/u);
                // A slip never names an arrival by hand.
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(w.press(direct_delivery_world_js_1.STOCK.takeOperationId, {
                    recordId: job.recordId,
                    deliveredWith: crypto.randomUUID(),
                })), /only with the arrival that brings them/u);
            });
            await t.test('a mark that is set lets the hold go', async () => {
                const item = await stocked('CHAIR', '3', '20');
                const job = await d.job('Job M', [[item, '2', false]], false);
                const order = await ordered('Order M', item, [
                    [job.lines[0], '2'],
                ]);
                // While an order still brings it, the mark stays what it is.
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(d.change(`${part_for_record_designs_js_1.JOB}_lines`, job.lines[0], { [direct_delivery_designs_js_1.DIRECT]: true })), /on an order that has not come yet/u);
                await w.receive(await order.truck(['2'], '20'));
                strict_1.default.equal(await w.heldFor(job.lines[0]), 2);
                await d.change(`${part_for_record_designs_js_1.JOB}_lines`, job.lines[0], { [direct_delivery_designs_js_1.DIRECT]: true });
                strict_1.default.equal(await w.heldFor(job.lines[0]), 0);
            });
            await t.test('one order, one address', async () => {
                const item = await w.item('DESK');
                const a = await d.job('Job A', [
                    // Each order below keeps its first line: one piece for each.
                    [item, '3', true],
                    [item, '1', false],
                ], false);
                const b = await d.job('Job B', [[item, '1', true]]);
                const mixed = /An order that the supplier delivers to the customer has one address/u;
                for (const [name, other] of [
                    ['another record', b.lines[0]],
                    ['a line for the shelf', a.lines[1]],
                ])
                    strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(ordered(`Order ${name}`, item, [
                        [a.lines[0], '1'],
                        [other, '1'],
                    ])), mixed, name);
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(w.order('Order free', [
                    { item, quantity: '1', for: a.lines[0] },
                    { item, quantity: '1' },
                ])), mixed);
            });
            await t.test('refused in words, and nothing is written', async () => {
                const item = await w.item('LAMP');
                const job = await d.job('Job R', [[item, '2', true]]);
                const order = await ordered('Order R', item, [
                    [job.lines[0], '3'],
                ]);
                const truck = await order.truck(['3']);
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(d.review(direct_delivery_world_js_1.RECEIVE, truck)), /Line 1 of Job R still needs 2, not 3\..*Nothing was received/u);
                strict_1.default.equal((await d.purpose(order.recordId)).kind, 'delivered');
                await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'cancel');
                strict_1.default.deepEqual(await d.purpose(order.recordId), {
                    kind: 'over',
                    state: 'Cancelled',
                    direct: true,
                });
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(d.review(direct_delivery_world_js_1.RECEIVE, truck)), /Job R is cancelled or archived, so nothing can be delivered for it/u);
                strict_1.default.equal(await d.onHand(item), 0);
                strict_1.default.deepEqual(await d.moved(item), []);
            });
            await t.test('two people add to one order', async () => {
                const item = await w.item('SHELL');
                const job = await d.job('Job Q', [[item, '20', true]]);
                const order = await w.order('Order Q', [], true);
                for (let round = 0; round < 2; round += 1)
                    strict_1.default.deepEqual((await Promise.allSettled([1, 2, 3, 4].map((n) => w.orderLine(order.recordId, round * 4 + n, item, '1', job.lines[0])))).map((one) => one.status === 'fulfilled' ? 'saved' : String(one.reason)), ['saved', 'saved', 'saved', 'saved']);
                // One line for the customer and one for the shelf, at one moment:
                // whoever comes second sees the first.
                const other = await d.job('Job Q2', [[item, '8', false]], false);
                for (let round = 0; round < 5; round += 1) {
                    const mixed = await w.order(`Order Q${String(round)}`, [], true);
                    const said = (await Promise.allSettled([job.lines[0], other.lines[0]].map((line, k) => w.orderLine(mixed.recordId, k + 1, item, '1', line)))).flatMap((one) => one.status === 'rejected' ? [String(one.reason)] : []);
                    strict_1.default.equal(said.length, 1, 'an order has two addresses');
                    strict_1.default.match(said[0], /has one address/u);
                }
                // While another writer has its share of the order, a line waits
                // before it is written: it can then read what that one wrote.
                const held = await w.order('Order Q9', [], true);
                const writer = await pool.connect();
                try {
                    await writer.query('BEGIN');
                    await writer.query(`SELECT 1 FROM ${w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)).name} WHERE record_id=$1 FOR SHARE`, [held.recordId]);
                    let saved = false;
                    const line = w
                        .orderLine(held.recordId, 1, item, '1', job.lines[0])
                        .then(() => (saved = true));
                    await (0, promises_1.setTimeout)(4_000);
                    strict_1.default.equal(saved, false, 'a line did not wait for the order');
                    await writer.query('COMMIT');
                    await line;
                }
                finally {
                    await writer.query('ROLLBACK');
                    writer.release();
                }
            });
            await t.test('who may receive and not take delivers nothing', async () => {
                const item = await w.item('SOFA');
                const job = await d.job('Secret job', [[item, '1', true]]);
                const order = await ordered('Order S', item, [
                    [job.lines[0], '4'],
                ]);
                const truck = await order.truck(['1']);
                const [tenant, environment] = w.scope;
                const taken = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
                  WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL
                  RETURNING role_id::text`, [tenant, environment, direct_delivery_world_js_1.STOCK.issuePermissionId]);
                strict_1.default.ok(taken.rowCount);
                try {
                    const said = await (0, direct_delivery_world_js_1.refusal)(d.review(direct_delivery_world_js_1.RECEIVE, truck));
                    strict_1.default.doesNotMatch(said, /straight to the customer|SOFA/u, 'a delivery is shown to who may not take');
                    strict_1.default.doesNotMatch(said, /Secret/u, 'the job is named');
                    // More than is needed: not even that is told.
                    strict_1.default.equal(await (0, direct_delivery_world_js_1.refusal)(d.review(direct_delivery_world_js_1.RECEIVE, await order.truck(['3']))), said, 'what the job still needs is told');
                    strict_1.default.deepEqual(await d.moved(item), []);
                    // What is for the shelf is received as before.
                    await stocked('STAND', '1', '10');
                }
                finally {
                    await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
                    WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])`, [
                        tenant,
                        environment,
                        direct_delivery_world_js_1.STOCK.issuePermissionId,
                        taken.rows.map((r) => r.role_id),
                    ]);
                }
                await deliver(truck);
                strict_1.default.equal((await d.moved(item)).length, 2);
            });
            await t.test('two people, one delivery', async () => {
                const item = await stocked('SHELF', '5', '50');
                const job = await d.job('Job P', [[item, '1', true]]);
                const order = await ordered('Order P', item, [
                    [job.lines[0], '1'],
                ]);
                const truck = await order.truck(['1']);
                const read = [
                    await d.review(direct_delivery_world_js_1.RECEIVE, truck),
                    await d.review(direct_delivery_world_js_1.RECEIVE, truck),
                ];
                const pressed = await Promise.allSettled(read.map((one) => d.confirm(direct_delivery_world_js_1.RECEIVE, one)));
                strict_1.default.equal(pressed.filter((p) => p.status === 'fulfilled' && p.value.outcome === 'succeeded').length, 1, JSON.stringify(pressed));
                strict_1.default.equal((await d.slips(job.recordId)).length, 1);
                strict_1.default.equal(await d.onHand(item), 5);
                strict_1.default.deepEqual((await d.moved(item)).map((m) => m.delta), ['5', '1', '-1']);
            });
            await t.test('the same press twice at one moment is answered twice, done once', async () => {
                const item = await w.item('STAND2');
                const job = await d.job('Job T2', [[item, '1', true]]);
                const order = await ordered('Order T2', item, [
                    [job.lines[0], '1'],
                ]);
                const read = await d.review(direct_delivery_world_js_1.RECEIVE, await order.truck(['1']));
                const key = crypto.randomUUID();
                const pressed = await Promise.allSettled([
                    d.confirm(direct_delivery_world_js_1.RECEIVE, read, key),
                    d.confirm(direct_delivery_world_js_1.RECEIVE, read, key),
                ]);
                strict_1.default.deepEqual(pressed.map((p) => p.status === 'fulfilled' ? p.value.outcome : String(p.reason)), ['succeeded', 'succeeded']);
                strict_1.default.equal((await d.slips(job.recordId)).length, 1);
                strict_1.default.equal((await d.moved(item)).length, 2);
            });
            await t.test('what changed since it was read is not carried out', async () => {
                const item = await w.item('STOOL');
                const job = await d.job('Job C', [[item, '2', true]]);
                const order = await ordered('Order C', item, [
                    [job.lines[0], '2'],
                ]);
                const truck = await order.truck(['1']);
                const read = await d.review(direct_delivery_world_js_1.RECEIVE, truck);
                // A yes without its second half is no yes.
                const { bothHalves, ...own } = read.review.input
                    .arguments;
                strict_1.default.equal(typeof bothHalves, 'string');
                await strict_1.default.rejects(d.confirm(direct_delivery_world_js_1.RECEIVE, {
                    ...read,
                    review: {
                        ...read.review,
                        input: { ...read.review.input, arguments: own },
                    },
                }));
                // Read for the shelf, and for the customer by the time of the yes
                // (nobody can mark it so while the order waits; written by hand).
                const plain = await d.job('Job C2', [[item, '1', false]], false);
                const shelf = await ordered('Order C2', item, [
                    [plain.lines[0], '1'],
                ]);
                const early = await d.review(direct_delivery_world_js_1.RECEIVE, await shelf.truck(['1']));
                const lines = w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
                await pool.query(`UPDATE ${lines.name} SET ${lines.column(direct_delivery_designs_js_1.DIRECT)}=true WHERE record_id=$1`, [plain.lines[0]]);
                await strict_1.default.rejects(d.confirm(direct_delivery_world_js_1.RECEIVE, early), /no longer matches/u, 'goods for the customer were put on the shelf');
                await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'cancel');
                await strict_1.default.rejects(d.confirm(direct_delivery_world_js_1.RECEIVE, read));
                strict_1.default.deepEqual(await d.moved(item), []);
                strict_1.default.deepEqual(await d.slips(job.recordId), []);
            });
            await t.test('taken back whole; brought back to the shelf', async () => {
                const item = await stocked('TABLE', '5', '50');
                const job = await d.job('Job B2', [[item, '4', true]]);
                const order = await ordered('Order B2', item, [
                    [job.lines[0], '4'],
                ]);
                const first = await order.truck(['2']);
                await deliver(first);
                const part = await w.sendBack(first, order.lines, ['1']);
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(d.review(direct_delivery_world_js_1.SEND_BACK, part)), /takes all of it back: state every line with its whole quantity/u);
                const whole = await w
                    .sendBack(first, order.lines, ['2'])
                    .catch(() => null);
                strict_1.default.equal(whole, null, 'more went back than came');
                strict_1.default.equal(await d.onHand(item), 5);
                // The customer brings one of two back: at 80.00, to our shelf.
                const [slip] = await d.slips(job.recordId);
                const back = w.succeeded(await w.press(direct_delivery_world_js_1.STOCK.putBackOperationId, { recordId: slip.id })).recordId;
                await w.posted(direct_delivery_world_js_1.STOCK.returnOperationId, back);
                strict_1.default.equal(await d.onHand(item), 7);
                strict_1.default.deepEqual(await d.cents(item), [250, 160, -160, 160], 'it came back at another cost than it was delivered at');
                strict_1.default.equal(await w.heldFor(job.lines[0]), 0);
                // Now it lies here, and goes back like any goods received.
                const now = await w.sendBack(first, order.lines, ['1'], {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: await nextMinute(w),
                });
                await w.confirmSent(now);
                strict_1.default.equal(await d.onHand(item), 6);
                strict_1.default.deepEqual((await d.cents(item)).at(-1), -80);
            });
            strict_1.default.ok(part_for_record_designs_js_1.ARRIVAL && part_for_record_designs_js_1.ORDER);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
