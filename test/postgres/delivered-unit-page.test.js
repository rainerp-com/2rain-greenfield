"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-257 (estimate 391 s)
/**
 * DELIVER-UNIT-1: the real time on the page of the action. What a person typed
 * is what they confirm: a time that was not read back to them confirms nothing.
 * It can still be given once the booked hours are over, by the same rule as on
 * the booking's own button, and one that is too far back is refused before the
 * yes. Each time is compared in the hire and in its stock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const HOUR = 3_600_000;
/** What “Use this time” sends beside the fields; Confirm sends them alone. */
const USE = { bookingWhenUse: 'yes' };
/** The fields of the form that holds a time, as a browser would send them. */
const fieldsOf = (html) => {
    const form = /<form (?:(?!<\/form>).)*?name="bookingWhen".*?<\/form>/su.exec(html)?.[0];
    strict_1.default.ok(form, 'no form asks for the time');
    return Object.fromEntries(Array.from(form.matchAll(/<input[^>]*>/gu), ([input]) => {
        const read = (name) => new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(input)?.[1] ?? '';
        return [read('name'), read('value').replaceAll('&quot;', '"')];
    }));
};
(0, node_test_1.test)('the time on the page of a delivery', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('delivered-unit-page', async (worlds) => {
        const world = await worlds.fresh('delivered-page', (0, delivered_unit_fixture_js_1.deliveredUnitRelease)());
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
            const at = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
            const real = (await admin.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql")).rows[0].sql;
            /** A stocked unit booked for hours around now, and its delivery. */
            const booked = async (from, until) => {
                const s = {
                    from: await u.location('Yard'),
                    out: await u.location('Out'),
                };
                const unit = await u.unitOf(s.from, s.out);
                await (0, arrange_js_1.openingStock)(world, u.item, s.from, '1', at(-60));
                const visit = (await world.create('custom_visit', { name: 'Hours' }))
                    .recordId;
                const press = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
                    recordId: visit,
                    expectedRevision: (await world.read('custom_visit', visit))
                        .revision,
                    arguments: args,
                })).capabilityResult;
                // FIXTURE: only the booking engine's clock is set back, while the hire
                // is held and confirmed: a hold cannot start in the past.
                await admin.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp()+interval '${String(from - 1)} hours' $$`);
                let held;
                try {
                    held = await press('hold', {
                        resourceId: unit,
                        quantity: '1',
                        interval: {
                            kind: 'time',
                            start: u.local(from),
                            end: u.local(until),
                        },
                    });
                    await press('confirm', {
                        bookingId: held.bookingId,
                        bookingRevision: held.revision,
                    });
                }
                finally {
                    await admin.query(real);
                }
                const { recordId } = await world.create('custom_delivery', { name: 'Late' }, { visit });
                return { s, recordId, bookingId: held.bookingId };
            };
            const send = (recordId, fields) => {
                const url = `/?surface=${encodeURIComponent(`${agent_world_js_1.NS}:surface.custom_delivery_detail`)}&record=${recordId}&${encodeURIComponent(`${agent_world_js_1.NS}:parameter.custom_delivery_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
                const { queryGateway, operationGateway, operationMediation } = world.runtime;
                return world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, fields, {
                    queryGateway,
                    operationGateway,
                    operationMediation,
                }));
            };
            const open = async (recordId) => send(recordId, {
                operationId: delivered_unit_fixture_js_1.completeOp,
                recordId,
                expectedRevision: String((await world.read('custom_delivery', recordId)).revision),
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            });
            const instants = async (bookingId) => (await admin.query(`SELECT to_char(h.effective_at AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI:SS') AS hire,
                    to_char(max(m.effective_at) AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI:SS') AS stock
               FROM platform.booking_history h
               JOIN platform.inventory_document_grants g ON g.reviewed#>>'{custody,bookingId}'=h.booking_id::text
               JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(g.tenant_id,g.environment_id,g.company_id,g.transaction_id)
               CROSS JOIN platform.inventory_tenant_calendars c
              WHERE h.booking_id=$1 AND h.after_fact->>'state'='inUse' GROUP BY h.effective_at, c.time_zone`, [bookingId])).rows;
            const untouched = async (one) => {
                strict_1.default.deepEqual(await u.sides(one.s), [1, 0], 'stock moved');
                strict_1.default.equal((await u.booked(one.bookingId)).state, 'confirmed');
                strict_1.default.deepEqual(await instants(one.bookingId), []);
            };
            await t.test('typed and confirmed at once: nothing is done, the time is read back, and the next yes starts the hire then', async () => {
                const one = await booked(-20, 6);
                const page = await open(one.recordId);
                strict_1.default.match(page.html, /Confirm Complete/u);
                const left = u.local(-18);
                const typed = {
                    ...fieldsOf(page.html),
                    bookingWhen: left,
                    bookingWhenNote: 'Pressed at the office',
                };
                const again = await send(one.recordId, typed);
                await untouched(one);
                const said = (0, step_posting_world_js_1.textOf)(again.html);
                strict_1.default.match(said, /Nothing was confirmed yet: the time you entered/u);
                strict_1.default.ok(said.includes(`at ${left.slice(11)} (`), said);
                const shown = fieldsOf(again.html);
                strict_1.default.equal(shown.bookingWhen, left, 'the typed time was dropped');
                strict_1.default.equal(shown.bookingWhenNote, 'Pressed at the office');
                const done = await send(one.recordId, shown);
                strict_1.default.equal(done.statusCode, 200, (0, step_posting_world_js_1.textOf)(done.html));
                strict_1.default.deepEqual(await instants(one.bookingId), [{ hire: `${left}:00`, stock: `${left}:00` }], (0, step_posting_world_js_1.textOf)(done.html));
                strict_1.default.deepEqual(await u.sides(one.s), [0, 1]);
            });
            await t.test('a reviewed time that is changed or emptied before Confirm confirms nothing', async () => {
                const one = await booked(-20, 6);
                const page = await open(one.recordId);
                const read = await send(one.recordId, {
                    ...fieldsOf(page.html),
                    bookingWhen: u.local(-18),
                    bookingWhenNote: 'Late',
                    ...USE,
                });
                strict_1.default.match((0, step_posting_world_js_1.textOf)(read.html), /Handed over on /u);
                for (const change of [
                    { bookingWhen: u.local(-17) },
                    { bookingWhen: '', bookingWhenNote: '' },
                    { bookingWhen: '' },
                ]) {
                    const fields = {
                        ...fieldsOf(read.html),
                        ...change,
                    };
                    await send(one.recordId, fields);
                    await untouched(one);
                }
            });
            // The booking engine marks a booking nobody handed over once its hours
            // are over: in the same moment as the press, or by its own sweep before
            // the page was opened, or while the person reads it.
            const sweep = () => admin.query('SELECT platform.booking_sweep_due(64)');
            for (const swept of ['never', 'before', 'while it is read'])
                await t.test(`the booked hours are over (marked by the engine: ${swept}): the page asks for the real time, and the hire starts then`, async () => {
                    const one = await booked(-10, -1);
                    if (swept === 'before') {
                        await sweep();
                        strict_1.default.equal((await u.booked(one.bookingId)).state, 'noShow');
                    }
                    const nothing = async () => {
                        strict_1.default.deepEqual(await u.sides(one.s), [1, 0], 'stock moved');
                        strict_1.default.deepEqual(await instants(one.bookingId), []);
                    };
                    const page = await open(one.recordId);
                    const said = (0, step_posting_world_js_1.textOf)(page.html);
                    strict_1.default.match(said, /The booked hours on .+ ended at /u);
                    strict_1.default.match(said, /enter the time it really left below/u);
                    strict_1.default.doesNotMatch(page.html, /name="confirmationGrant"/u);
                    await nothing();
                    // A time after those hours is still no time it can have left.
                    const after = await send(one.recordId, {
                        ...fieldsOf(page.html),
                        bookingWhen: u.local(-0.5),
                        ...USE,
                        bookingWhenNote: 'Late',
                    });
                    strict_1.default.match((0, step_posting_world_js_1.textOf)(after.html), /the time you entered is later/u);
                    strict_1.default.doesNotMatch(after.html, /name="confirmationGrant"/u);
                    const left = u.local(-9);
                    const read = await send(one.recordId, {
                        ...fieldsOf(after.html),
                        bookingWhen: left,
                        ...USE,
                    });
                    strict_1.default.match((0, step_posting_world_js_1.textOf)(read.html), /Handed over on /u);
                    const fields = fieldsOf(read.html);
                    if (swept === 'while it is read')
                        await sweep();
                    const done = await send(one.recordId, fields);
                    strict_1.default.equal(done.statusCode, 200, (0, step_posting_world_js_1.textOf)(done.html));
                    strict_1.default.deepEqual(await instants(one.bookingId), [{ hire: `${left}:00`, stock: `${left}:00` }], (0, step_posting_world_js_1.textOf)(done.html));
                    strict_1.default.deepEqual(await u.sides(one.s), [0, 1]);
                    strict_1.default.equal((await u.booked(one.bookingId)).state, 'inUse');
                });
            await t.test('further back than the role takes, in the future, or without a note: refused before the yes', async () => {
                const one = await booked(-20, 6);
                const page = await open(one.recordId);
                strict_1.default.match((0, step_posting_world_js_1.textOf)(page.html), /A time up to 1 day back/u);
                for (const [when, note, words] of [
                    [u.local(-72), 'Late', /too far back for this role/u],
                    [u.local(2), 'Late', /too far back for this role, or in the/u],
                    [u.local(-18), '', /note/u],
                    ['', 'Only a note', /The note goes with an earlier time/u],
                ]) {
                    const told = await send(one.recordId, {
                        ...fieldsOf(page.html),
                        bookingWhen: when,
                        bookingWhenNote: note,
                        ...USE,
                    });
                    strict_1.default.match((0, step_posting_world_js_1.textOf)(told.html), words);
                    strict_1.default.doesNotMatch(told.html, /name="confirmationGrant"/u, `a yes was offered for “${when}”`);
                    strict_1.default.equal(fieldsOf(told.html).bookingWhen, when);
                }
                await untouched(one);
            });
        }
        finally {
            await admin.end();
            await world.close();
        }
    });
});
