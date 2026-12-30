"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-150 (estimate 478 s)
/**
 * PART-FOR-JOB-1, review round 1: a design without ordering for a record's
 * lines would let go nothing that arrived for them, so none is entered while
 * something is held. Through the Customize service an owner uses, and at the
 * switch itself. Once taken or let go, the change can be rolled back, and made
 * again finds nothing left over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
for (const holding of [false, true])
    (0, node_test_1.default)(`PART-FOR-JOB-1: ordering for a record is not undone while something is held${holding ? ', where a move holds too' : ''}`, { timeout: 900_000 }, async () => {
        const slug = `part-for-record-rollback${holding ? '-hold' : ''}`;
        const authored = (0, part_for_record_designs_js_1.withoutOrderingFor)(holding);
        await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
            const w = await (0, part_for_record_world_js_1.partForRecordService)(authored, (0, part_for_record_designs_js_1.orderingChange)(authored), slug, connection, pool);
            try {
                const rollback = () => w.service.rollback().then(({ status }) => status, (error) => `${String(error.code)}: ${String(error.message)}`);
                // In draft where a move holds: what the move holds is not counted.
                const receive = async (name) => {
                    const pump = await w.item(`PUMP-${name}`);
                    const j = await w.job(name, [
                        [pump, '2'],
                        [pump, '1'],
                    ], holding);
                    const o = await w.order(`Order ${name}`, [
                        { item: pump, quantity: '2', for: j.lines[0] },
                        { item: pump, quantity: '1', for: j.lines[1] },
                    ]);
                    await w.receive(await w.arrival(`Truck ${name}`, o.recordId, [
                        {
                            item: pump,
                            quantity: '2',
                            origin: o.lines[0],
                            cost: '4',
                        },
                        {
                            item: pump,
                            quantity: '1',
                            origin: o.lines[1],
                            cost: '4',
                        },
                    ]));
                    return j;
                };
                const j = await receive('One');
                if (holding) {
                    // Another job holds by its own move, which the design before
                    // this change lets go too: that alone keeps nobody here.
                    const pump = await w.item('PUMP');
                    const shelf = await w.order('Shelf', [
                        { item: pump, quantity: '1' },
                    ]);
                    await w.receive(await w.arrival('Shelf truck', shelf.recordId, [
                        {
                            item: pump,
                            quantity: '1',
                            origin: shelf.lines[0],
                            cost: '4',
                        },
                    ]));
                    const own = await w.job('Own hold', [[pump, '1']]);
                    strict_1.default.equal(await w.heldFor(own.lines[0]), 1);
                }
                strict_1.default.match(await rollback(), /^CUSTOMIZE_ARRIVALS_HELD: The design without “Order what its lines are short of” cannot be live yet\. 2 reservations hold what arrived for the lines of 1 record,/u, 'the change was rolled back and nothing lets the goods go');
                const { rows } = await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS env, p.release_id AS release,
                      (SELECT h.from_release_id FROM platform.release_activation_history h
                        WHERE (h.tenant_id, h.environment_id, h.to_release_id) = (p.tenant_id, p.environment_id, p.release_id) LIMIT 1) AS before
                 FROM platform.active_release_pointers p`);
                const live = rows[0];
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await strict_1.default.rejects(client.query('UPDATE platform.active_release_pointers SET release_id=$1, fence=fence+1 WHERE (tenant_id,environment_id)=($2,$3)', [live.before, live.tenant, live.env]), { message: 'stock.arrivalsHeld', detail: '2 1' });
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
                if (holding) {
                    await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'open');
                    // The move that ends it lets both go; no "Let go" beside it.
                    await strict_1.default.rejects(w.letGo(j.lines[0]), /A hold is released by its own record, not here/u, 'a hold was let go beside the move that does it');
                    await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'cancel');
                }
                else {
                    strict_1.default.equal(await w.letGo(j.lines[1]), 1);
                    strict_1.default.match(await rollback(), /1 reservation holds/u);
                    // The job takes both: its own two and the one let go.
                    await w.confirmTake(await w.takeSlip(j.recordId));
                }
                strict_1.default.deepEqual([await w.heldFor(j.lines[0]), await w.heldFor(j.lines[1])], [0, 0]);
                strict_1.default.equal(await rollback(), 'rolledBack');
                if (holding)
                    return;
                // Made again: nothing is left over, and an arrival is held.
                await w.publish((0, part_for_record_designs_js_1.orderingChange)(authored));
                strict_1.default.deepEqual(await w.holds(), []);
                const again = await receive('Two');
                strict_1.default.deepEqual([
                    await w.heldFor(again.lines[0]),
                    await w.heldFor(again.lines[1]),
                ], [2, 1]);
            }
            finally {
                await w.close();
            }
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
    });
