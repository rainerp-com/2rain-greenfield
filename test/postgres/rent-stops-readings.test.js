"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-740 (estimate 96 s)
/**
 * RENT-STOPS-1 where hours are billed by meter readings: the hours count until
 * the charge stops, so the reading of that moment is asked for, and none at the
 * collection or the return behind it. 30.00 a day, 40 hours a week included,
 * 10.00 for each hour over, worked out by hand. Day n is n days after the
 * hand-over.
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
(0, node_test_1.default)('RENT-STOPS-1: hours count until the charge stops', { timeout: 600_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('rent-stops-readings', { possession: { maxBackdateDays: 14, stops: true, meter: true } }, { daily: '30', hourly: '10', included: '40' }, async (w) => {
        await w.pool.query('CREATE TABLE public.booking_test_clock AS SELECT now() AS instant');
        await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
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
            reason: 'The customer called',
        });
        /** Out since day 0 at 100 hours. */
        const out = async (name) => {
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
            return { ...hire, id, booking, read, shown, amounts };
        };
        await t.test('stopped on day 5 at 160 hours, collected on day 6, home on day 7 at 175: 150.00 and 200.00', async () => {
            const hire = await out('Stopped');
            await clock(5);
            const stopped = await hire.book('charge_stop', {
                ...step(hire.booking),
                pauseReason: 'operatorRequested',
            });
            await clock(6);
            const collected = await hire.book('collected', {
                ...step(stopped),
                pauseReason: 'collected',
            });
            await clock(7);
            await hire.book('return', step(collected));
            // The reading of the return says nothing about the stop.
            await hire.read(1, 7, '175');
            await clock(7, HOUR);
            const asked = await hire.shown();
            strict_1.default.ok(asked.includes(`a reading is needed at ${said(await at(5))}`), asked);
            strict_1.default.ok(!asked.includes(said(await at(6))), asked);
            await hire.read(2, 5, '160');
            strict_1.default.equal(await w.generate(hire.id), 'succeeded');
            // 5 x 30.00, and 60 hours less 40 at 10.00; not the 15 behind it.
            strict_1.default.deepEqual(await hire.amounts(), [150, 200]);
        });
        await t.test('no stop: the hours count until it was collected', async () => {
            const hire = await out('Collected');
            await clock(6);
            const collected = await hire.book('collected', {
                ...step(hire.booking),
                pauseReason: 'collected',
            });
            await clock(7);
            await hire.book('return', step(collected));
            await hire.read(1, 6, '170');
            await hire.read(2, 7, '171');
            await clock(7, HOUR);
            strict_1.default.equal(await w.generate(hire.id), 'succeeded');
            strict_1.default.deepEqual(await hire.amounts(), [180, 300]);
        });
    });
});
