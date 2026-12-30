"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-346 (estimate 143 s)
/**
 * PAUSE-RENT-1: what an entry of down time can never do: reach another booking,
 * be written twice, be entered later than the person's rights allow, stand
 * beside another for the same time, or outlive a release that knows it.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const HOUR = 3_600_000;
const DOWN = 'custom_agreement_equipment_down';
const UNDO = 'custom_agreement_equipment_down_undo';
(0, node_test_1.default)('PAUSE-RENT-1: an entry of down time reaches its own booking, once, as far back as the rights allow', { timeout: 600_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('pause-rent-safe', { possession: { maxBackdateDays: 2, pause: true } }, { daily: '30' }, async (w) => {
        await w.pool.query('CREATE TABLE public.booking_test_clock AS SELECT now() AS instant');
        await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        const midnight = (days) => (0, billing_drafts_world_js_1.civil)(days, true);
        const instant = async (days, offset = 0) => {
            const value = midnight(days);
            const { rows } = await w.pool.query("SELECT ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond' AS at", [value.civil, value.zone, offset]);
            return rows[0].at.toISOString();
        };
        const clock = async (days, offset = 0) => w.pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            await instant(days, offset),
        ]);
        const step = (b) => ({
            bookingId: b.bookingId,
            bookingRevision: b.revision,
        });
        const out = async (name) => {
            const hire = await w.service(name, undefined, {
                starts: -20,
                ends: -1,
                midnight: true,
            });
            const resourceId = await hire.equipment();
            await clock(-20, -HOUR);
            const held = await hire.book('hold', {
                resourceId,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: midnight(-20).civil,
                    end: midnight(-1).civil,
                },
            });
            const agreed = await hire.book('confirm', step(held));
            await clock(-20);
            return {
                ...hire,
                booking: await hire.book('start', {
                    ...step(agreed),
                    reason: null,
                }),
            };
        };
        const entry = (b, more = {}) => ({
            ...step(b),
            reason: 'It stopped',
            pauseReason: 'serviceInterrupted',
            ...more,
        });
        const revision = async (hire) => (await w.world.read('custom_agreement', hire.hire.recordId)).revision;
        const press = async (hire, operation, args, idempotencyKey = (0, node_crypto_1.randomUUID)()) => w.world.invoke(operation, {
            recordId: hire.hire.recordId,
            expectedRevision: await revision(hire),
            arguments: args,
        }, { idempotencyKey });
        const pauses = async (hire) => (await w.pool.query(`SELECT evidence_id AS id, revision FROM platform.booking_use_revisions
                WHERE booking_id=$1 AND evidence_kind='pause' ORDER BY recorded_at, revision`, [hire.booking.bookingId])).rows;
        const [one, other] = [await out('One'), await out('Other')];
        await clock(-10);
        const [from, until] = [await instant(-11), await instant(-10, -HOUR)];
        await t.test('the same press twice is one entry', async () => {
            const key = (0, node_crypto_1.randomUUID)();
            const args = entry(one.booking, { effectiveAt: from, until });
            const first = await press(one, DOWN, args, key);
            const again = await press(one, DOWN, args, key);
            strict_1.default.equal(first.outcome, 'succeeded');
            strict_1.default.deepEqual(again.capabilityResult, first.capabilityResult);
            strict_1.default.equal((await pauses(one)).length, 1);
            one.booking = first.capabilityResult;
        });
        await t.test('of two people at once, one entry stands', async () => {
            const done = await Promise.allSettled([1, 2].map(() => press(other, DOWN, entry(other.booking, { effectiveAt: from }))));
            strict_1.default.deepEqual(done.map((d) => d.status).sort(), [
                'fulfilled',
                'rejected',
            ]);
            strict_1.default.equal((await pauses(other)).length, 1);
            other.booking = done.find((d) => d.status === 'fulfilled').value.capabilityResult;
        });
        await t.test('another record’s booking, or its entry, is not reached', async () => {
            await strict_1.default.rejects(press(one, DOWN, entry(other.booking, { effectiveAt: from, until })), /booking\./u);
            const [foreign] = await pauses(other);
            const [own] = await pauses(one);
            const undo = {
                reason: 'Wrong',
                evidenceId: foreign.id,
                evidenceRevision: foreign.revision,
                void: true,
            };
            await strict_1.default.rejects(press(one, UNDO, { ...step(one.booking), ...undo }), /booking\.staleEvidence/u);
            await strict_1.default.rejects(press(one, UNDO, { ...step(other.booking), ...undo }), /booking\./u);
            strict_1.default.equal((await pauses(one)).length, 1);
            strict_1.default.equal((await pauses(other)).length, 1);
            strict_1.default.equal(own.revision, 1);
        });
        await t.test('later than a hand-over may be entered needs the right to correct them; the undo always does', async () => {
            const steward = 'northstar.app:permission.custom_agreement_booking_steward';
            const { rows: held } = await w.pool.query(`SELECT DISTINCT permission_id AS id FROM platform.current_policy_permission_grants
                WHERE tenant_id=$1 AND permission_id LIKE '%custom_agreement%' AND revoked_at IS NULL`, [w.tenant]);
            const right = held.find(({ id }) => id === steward)?.id ??
                held.find(({ id }) => /steward|correct/u.test(id))?.id;
            strict_1.default.ok(right, JSON.stringify(held));
            const grant = (on) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
                  WHERE tenant_id=$1 AND permission_id=$2`, [w.tenant, right]);
            const early = {
                effectiveAt: await instant(-15),
                until: await instant(-14),
            };
            await grant(false);
            await strict_1.default.rejects(press(one, DOWN, entry(one.booking, early)), /booking\.lateEntryNeedsCorrectionRight/u);
            const [own] = await pauses(one);
            const undo = {
                ...step(one.booking),
                reason: 'Wrong',
                evidenceId: own.id,
                evidenceRevision: own.revision,
                void: true,
            };
            await strict_1.default.rejects(press(one, UNDO, undo));
            strict_1.default.equal((await pauses(one)).length, 1);
            // Within the days of a hand-over the ordinary right is enough.
            const near = await press(one, DOWN, entry(one.booking, {
                effectiveAt: await instant(-12),
                until: from,
            }));
            strict_1.default.equal(near.outcome, 'succeeded');
            one.booking = near.capabilityResult;
            await grant(true);
            const done = await press(one, DOWN, entry(one.booking, early));
            strict_1.default.equal(done.outcome, 'succeeded');
            one.booking = done.capabilityResult;
            strict_1.default.equal((await pauses(one)).length, 3);
        });
        await t.test('a release without the choice refuses the buttons and still leaves the time out', async () => {
            await clock(-1);
            await one.book('return', { ...step(one.booking), reason: null });
            // Out 19 days; down 23 hours, 1 day and 1 day: 16 days and an hour
            // are 17 started days, 17 x 30.00 = 510.00.
            const total = async () => {
                for (let k = 0; k < 4; k++)
                    strict_1.default.equal(await w.generate(one.hire.recordId), 'succeeded');
                return (await one.lines()).reduce((sum, line) => sum + Number(line.amount), 0);
            };
            const before = await total();
            strict_1.default.equal(before, 510);
            await w.pool.query('DROP TABLE public.booking_test_clock CASCADE');
            await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$');
            await w.activateOptions({ possession: { maxBackdateDays: 2 } });
            await strict_1.default.rejects(press(one, DOWN, entry(one.booking)), /no operation/u);
            strict_1.default.equal(await total(), before);
        });
    });
});
