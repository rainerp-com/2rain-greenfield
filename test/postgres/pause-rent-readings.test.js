"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-589 (estimate 96 s)
/**
 * PAUSE-RENT-1 where hours are billed by meter readings: down time that is
 * entered after a bill asks for the readings it needs before anything else is
 * said, and the record is billed on once they are there. 30.00 a day, 40 hours
 * a week included, 10.00 for each hour over, worked out by hand. Day n is n
 * days after the hand-over.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_refusals_js_1 = require("../../packages/canonical-model/src/billing-refusals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const HOUR = 3_600_000;
const GENERATE = 'custom_agreement_billing_generate';
(0, node_test_1.default)('PAUSE-RENT-1: down time entered after a bill with metered hours asks for the readings first', { timeout: 600_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('pause-rent-readings', { possession: { maxBackdateDays: 14, pause: true, meter: true } }, { daily: '30', hourly: '10', included: '40' }, async (w) => {
        await w.pool.query('CREATE TABLE public.booking_test_clock AS SELECT now() AS instant');
        await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        // A charge review reads the same clock: a hire is billed while it runs.
        const { rows } = await w.pool.query("SELECT pg_get_functiondef(p.oid) AS sql FROM pg_proc p WHERE p.pronamespace='platform'::regnamespace AND p.proname='billing_quote_terms'");
        const sql = rows[0].sql.replace('statement_timestamp()', '(SELECT instant FROM public.booking_test_clock)');
        strict_1.default.notEqual(sql, rows[0].sql);
        await w.pool.query(sql);
        await (0, hire_invoices_js_1.publishedEarlier)(w);
        const FIRST = -20;
        const midnight = (day) => (0, billing_drafts_world_js_1.civil)(FIRST + day, true);
        const at = async (day, offset = 0) => {
            const value = midnight(day);
            const { rows } = await w.pool.query("SELECT ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond' AS at", [value.civil, value.zone, offset]);
            return rows[0].at.toISOString();
        };
        const clock = async (day, offset = 0) => w.pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            await at(day, offset),
        ]);
        const said = (0, billing_refusals_js_1.reading)(role_binding_fixture_js_1.ZONE, true);
        const step = (b) => ({
            bookingId: b.bookingId,
            bookingRevision: b.revision,
            reason: null,
        });
        /** Out since day 0, 100 h to 180 h in week 1, billed and issued:
         * 7 x 30.00 = 210.00 and 80 - 40 = 40 hours, 400.00. */
        const billed = async (name) => {
            const hire = await w.service(name, undefined, {
                starts: FIRST,
                ends: FIRST + 19,
                midnight: true,
            });
            const id = hire.hire.recordId;
            const read = async (k, day, hours) => {
                const field = billing_drafts_fixture_js_1.METER_READINGS[k];
                await w.updateAgreement(id, {
                    [field.readingFieldId]: hours,
                    [field.instantFieldId]: await at(day),
                });
            };
            const resourceId = await hire.equipment();
            await clock(0, -HOUR);
            const held = await hire.book('hold', {
                resourceId,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: midnight(0).civil,
                    end: midnight(19).civil,
                },
            });
            const agreed = await hire.book('confirm', {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
            });
            await clock(0);
            const booking = await hire.book('start', step(agreed));
            await read(0, 0, '100');
            await read(1, 7, '180');
            await clock(7, HOUR);
            strict_1.default.equal(await w.generate(id), 'succeeded');
            const lines = await hire.lines();
            strict_1.default.deepEqual(lines.map((l) => l.amount), ['210.00', '400.00']);
            await w.dateNote(lines[0].note);
            strict_1.default.equal(await w.issue(lines[0].note, '610.00'), 'succeeded');
            const down = async (b) => hire.book('down', {
                ...step(b),
                reason: 'It would not start',
                pauseReason: 'serviceInterrupted',
                effectiveAt: await at(2),
                until: await at(4),
            });
            const shown = async () => {
                const { revision } = await w.world.read('custom_agreement', id);
                const answer = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.world.runtime.operationGateway.previewTaskStep(view, `northstar.app:operation.${GENERATE}`, {
                    recordId: id,
                    expectedRevision: revision,
                    company: agent_world_js_1.COMPANY,
                }));
                return JSON.stringify(answer);
            };
            const amounts = async () => (await hire.lines()).map((l) => Number(l.amount));
            return { ...hire, id, booking, read, down, shown, amounts };
        };
        await t.test('refused until both readings are there, naming the ones that are missing; then billed on', async () => {
            const hire = await billed('Goes on');
            await clock(8);
            await hire.down(hire.booking);
            const [from, to] = [said(await at(2)), said(await at(4))];
            const both = `a reading is needed at ${from} and ${to}. Enter them on this record`;
            const first = await hire.shown();
            strict_1.default.ok(first.includes(both), first);
            strict_1.default.doesNotMatch(first, /Change its start/u);
            strict_1.default.match(await w.generate(hire.id), /billing\.pauseNeedsReadings/u);
            strict_1.default.deepEqual(await hire.amounts(), [210, 400]);
            // It ran 5 hours while somebody tried it: 125 h to 130 h.
            await hire.read(2, 2, '125');
            const second = await hire.shown();
            strict_1.default.ok(second.includes(`a reading is needed at ${to}. Enter it on this record`), second);
            await hire.read(3, 4, '130');
            // 8 days less 2 are 180.00 of 210.00, which the next bills settle.
            // 25 and 50 hours less 40 are 350.00 of 400.00: week 1 is over.
            const open = await hire.shown();
            strict_1.default.ok(open.includes('Billed 30.00 more than the time costs so far, because some of it is not charged. The next bills are smaller by it: do not credit it. Billed 50.00 more for use in a period that is over, because some of its time is not charged. No later bill can take it off, so credit it.'), open);
            strict_1.default.equal(await w.generate(hire.id), 'succeeded');
            strict_1.default.deepEqual(await hire.amounts(), [210, 400]);
            // Week 2: 12 x 30.00 less 210.00, and 70 hours less 40.
            await hire.read(4, 14, '250');
            await clock(14, HOUR);
            strict_1.default.equal(await w.generate(hire.id), 'succeeded');
            strict_1.default.deepEqual(await hire.amounts(), [150, 210, 300, 400]);
            const later = await hire.shown();
            strict_1.default.ok(later.includes('Billed 50.00 more for use in'), later);
            strict_1.default.doesNotMatch(later, /do not credit it/u);
        });
        await t.test('the same when it is back: readings first, then the credit of the two days', async () => {
            const hire = await billed('Back');
            const back = await hire.book('return', {
                ...step(hire.booking),
                reason: 'Entered late',
                effectiveAt: await at(7),
            });
            await clock(8);
            await hire.down(back);
            strict_1.default.match(await hire.shown(), /a reading is needed at/u);
            await hire.read(2, 2, '120');
            await hire.read(3, 4, '120');
            strict_1.default.match(await hire.shown(), /Billed 60\.00 more than the time costs, because some of it is not charged\. No later bill can take it off, so credit it\./u);
            strict_1.default.equal(await w.generate(hire.id), 'succeeded');
            strict_1.default.deepEqual(await hire.amounts(), [210, 400]);
        });
    });
});
