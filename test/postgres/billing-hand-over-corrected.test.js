"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-368 (estimate 321 s)
/**
 * BILLING-FOLLOWUPS-1 round 3 (review B1) on PostgreSQL: time billed from
 * hand-over to return. One week is invoiced by the day, then only the
 * hand-over is corrected to a week later (the record's own start stays), and
 * the daily rule is replaced by a flat weekly one. The first week now costs
 * nothing, so no charge meets the old invoice; the second must still not be
 * billed beside it.
 *
 * Service orders, equipment and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billing_rollback_world_js_1 = require("../helpers/billing-rollback-world.js");
const DAILY = 'daily-price';
const FLAT = 'flat-price';
const NS = 'northstar.app:';
const slotId = billing_rollback_world_js_1.EQUIPMENT_SLOT;
const HOUR = 3_600_000;
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 B1: a week a daily invoice paid for is never billed again at a flat price after the hand-over was corrected', { timeout: 1_200_000 }, async () => {
    await (0, billing_rollback_world_js_1.withRollbackWorld)('billing-hand-over-corrected', async (w) => {
        // Booking's decision clock, held by the test.
        const midnight = async (days) => {
            const at = (0, billing_drafts_world_js_1.civil)(days, true);
            const { rows } = await w.pool.query('SELECT ($1::timestamp AT TIME ZONE $2) AS at', [at.civil, at.zone]);
            return rows[0].at.getTime();
        };
        const clock = (at) => w.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${new Date(at).toISOString()}'::timestamptz $$`);
        await w.ship([...billing_rollback_world_js_1.recordTypes, ...(0, billing_rollback_world_js_1.equipmentRole)(31)]);
        await w.ship([
            (0, billing_rollback_world_js_1.addTime)(DAILY, {
                schedule: { kind: 'fixedDays', days: 7 },
                serviceUnit: 'each',
            }),
            (0, billing_rollback_world_js_1.bind)(DAILY, { slotId }),
        ]);
        await w.publish(DAILY, { daily: '30' });
        const order = await w.order('Pier Clinic', { starts: -16, ends: null });
        const unit = await w.world.invoke('custom_equipment_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            relations: {},
            values: { [`${NS}field.custom_equipment_name`]: 'Lift 4' },
        });
        strict_1.default.equal(unit.outcome, 'succeeded', JSON.stringify(unit));
        const book = async (verb, args) => {
            const result = await w.world.invoke(`custom_service_order_equipment_${verb}`, {
                recordId: order.recordId,
                expectedRevision: await w.revisionOf(order.recordId),
                arguments: args,
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.capabilityResult;
        };
        const step = (b) => ({
            bookingId: b.bookingId,
            bookingRevision: b.revision,
        });
        await clock((await midnight(-16)) - HOUR);
        const held = await book('hold', {
            resourceId: unit.readBack.recordId,
            quantity: '1',
            interval: {
                kind: 'time',
                start: (0, billing_drafts_world_js_1.civil)(-16, true).civil,
                end: (0, billing_drafts_world_js_1.civil)(20, true).civil,
            },
        });
        const confirmed = await book('confirm', step(held));
        await clock(await midnight(-16));
        const out = await book('start', { ...step(confirmed), reason: null });
        await clock(Date.now());
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        const [first] = await w.linesOf(order.client);
        strict_1.default.equal(first.amount, '210.00');
        strict_1.default.equal(await w.issue(order.client, first.invoice, '210.00'), 'succeeded');
        // Only the hand-over is corrected. A role made in Customize has no
        // action for it (a hand-built release has "correct actuals"), so the
        // stored use is set to what that correction leaves.
        const client = await w.pool.connect();
        try {
            await client.query('SET session_replication_role = replica');
            const corrected = await client.query(`UPDATE platform.booking_use_revisions SET effective_start = $2,
                  recorded_at = greatest(recorded_at, $2)
            WHERE booking_id = $1 AND evidence_kind IN ('use','assignment')`, [out.bookingId, new Date(await midnight(-9)).toISOString()]);
            strict_1.default.equal(corrected.rowCount, 2);
        }
        finally {
            await client.query('RESET session_replication_role');
            client.release();
        }
        // By the day nothing more is due: the invoice now pays for week two.
        for (let press = 0; press < 2; press += 1)
            strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.deepEqual(await order.amounts(), ['210.00']);
        await w.rollback();
        await w.ship([
            (0, billing_rollback_world_js_1.addWeeklyFee)(FLAT, 'weekly-price', { serviceUnit: 'each' }),
            (0, billing_rollback_world_js_1.bind)(FLAT, { slotId }),
        ]);
        await w.publish(FLAT, { fee: '180' });
        let refused = '';
        for (let press = 0; press < 2; press += 1)
            refused = await w.generate(order.recordId);
        strict_1.default.deepEqual(await order.amounts(), ['210.00'], 'a week already paid for must never be billed again after the hand-over was corrected');
        strict_1.default.match(refused, /billing\.coverageUnknown: Nothing was drafted\. .*already billed CAD 210\.00 .*“daily-price”.*Void the invoice/u);
        const soFar = await w.chargeSoFar(order.recordId);
        strict_1.default.equal(soFar.status, 'refused', JSON.stringify(soFar));
        strict_1.default.equal(await w.voidInvoice(first.invoice), 'succeeded');
        for (let press = 0; press < 3; press += 1)
            strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.deepEqual((await w.linesOf(order.client))
            .filter((l) => l.invoice !== first.invoice)
            .map((l) => l.amount), ['180.00']);
    });
});
