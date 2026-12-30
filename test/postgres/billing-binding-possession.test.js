"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-467 (estimate 199 s)
/**
 * BILLING-BINDINGS-1B2 (design docs/design-notes/BILLING-BINDINGS.md §8, A5):
 * a rental agreement, an Equipment unit, a tracked Equipment role
 * (declareBookingSlot), a fee note and a rate plan bound by bookingPossession
 * (bindRatePlan), every one built by the Customize members, bills the time a
 * unit was actually held, from its hand-over to its return.
 *
 * Booking's decision clock is the database function booking_now(); each case
 * sets it to instants on local midnights a week or more ago, so the weekly
 * billing cycle has closed and the money is exact: CAD 30 for each day held.
 * Each case books its own unit, so one case's clock never meets another's
 * diary.
 *
 * Silent harms each case guards, named in its assertion messages: billing the
 * agreed dates instead of possession (late and early return), losing a
 * back-dated hand-over, and drafting or issuing charges over a possession
 * that moved underneath (the two races).
 *
 * Agreements and fee notes are a test case only (rule 17): a rental hire.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const HOUR = 3_600_000;
const AGREEMENT = 'northstar.app:entity.custom_agreement';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('BILLING-BINDINGS-1B2: a member-built binding bills booking possession, from hand-over to return', { timeout: 1_800_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('billing-binding-possession', { possession: { maxBackdateDays: 2, handBuilt: true } }, { daily: '30' }, async (w) => {
        // Booking's decision clock, held by the test.
        await w.pool.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
        await w.pool.query('INSERT INTO public.booking_test_clock VALUES (now())');
        await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        const clock = async (at) => {
            await w.pool.query('UPDATE public.booking_test_clock SET instant=$1', [new Date(at).toISOString()]);
        };
        /** The instant of local midnight `days` from today in the plan zone. */
        const midnight = async (days) => {
            const value = (0, billing_drafts_world_js_1.civil)(days, true);
            return (await w.pool.query('SELECT ($1::timestamp AT TIME ZONE $2) AS at', [value.civil, value.zone])).rows[0].at.getTime();
        };
        const timeOf = (days) => ({
            kind: 'time',
            start: (0, billing_drafts_world_js_1.civil)(days, true).civil,
            end: '',
        });
        /** The agreement's date-time value for an instant Booking holds:
         * typed from the instant in the zone, so the agreement and the
         * booking name the same instant even where Node's and PostgreSQL's
         * zone data disagree (America/Edmonton from November 2026). */
        const civilAt = (at) => {
            const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
                timeZone: role_binding_fixture_js_1.ZONE,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23',
            })
                .formatToParts(new Date(at))
                .map((x) => [x.type, x.value]));
            return {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`,
                zone: role_binding_fixture_js_1.ZONE,
            };
        };
        const step = (b) => ({
            bookingId: b.bookingId,
            bookingRevision: b.revision,
        });
        /** An agreement held and confirmed on its own unit for its agreed
         * days, or for the Hold task's own "When" (`held`), which the clerk
         * types and nothing ties to the agreement's dates. */
        const rental = async (name, starts, ends, held = {
            starts,
            ends,
        }) => {
            const s = await w.service(name, undefined, {
                starts,
                ends,
                midnight: true,
            });
            const unit = await s.equipment();
            await clock((await midnight(held.starts)) - HOUR);
            const hold = await (0, pool_of_one_js_1.onPoolOfOne)('holding a unit', () => s.book('hold', {
                resourceId: unit,
                quantity: '1',
                interval: {
                    ...timeOf(held.starts),
                    end: (0, billing_drafts_world_js_1.civil)(held.ends, true).civil,
                },
            }));
            strict_1.default.equal(hold.state, 'hold');
            const confirmed = await (0, pool_of_one_js_1.onPoolOfOne)('confirming a booking', () => s.book('confirm', step(hold)));
            strict_1.default.equal(confirmed.state, 'confirmed');
            return { ...s, confirmed };
        };
        const handOver = async (s, at, effectiveAt, reason = null) => {
            await clock(at);
            const out = await (0, pool_of_one_js_1.onPoolOfOne)('handing a unit over', () => s.book('start', {
                ...step(s.confirmed),
                ...(effectiveAt !== undefined && {
                    effectiveAt: new Date(effectiveAt).toISOString(),
                }),
                reason,
            }));
            strict_1.default.equal(out.state, 'inUse');
            return out;
        };
        const giveBack = async (s, out, at, effectiveAt) => {
            await clock(at);
            const back = await s.book('return', {
                ...step(out),
                ...(effectiveAt !== undefined && {
                    effectiveAt: new Date(effectiveAt).toISOString(),
                }),
                reason: effectiveAt === undefined ? null : 'Written down later',
            });
            strict_1.default.equal(back.state, 'returned');
            return back;
        };
        const noteTotal = (lines) => lines.reduce((sum, l) => sum + Number(l.amount), 0).toFixed(2);
        await t.test('a late return bills each day held, issued at the exact amount', async () => {
            // Agreed three days, eight days ago to five days ago; held four.
            const s = await rental('Late', -8, -5);
            const start = await midnight(-8);
            // A person confirms the hand-over: the assistant cannot do it
            // without a confirmation grant.
            const revision = Number((await w.pool.query(`SELECT revision::text FROM ${w.physical(AGREEMENT).table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [w.tenant, w.environment, s.hire.recordId])).rows[0].revision);
            const input = {
                recordId: s.hire.recordId,
                expectedRevision: revision,
                arguments: { ...step(s.confirmed), reason: null },
            };
            const operationId = (0, billing_drafts_fixture_js_1.possessionOperation)('start');
            await clock(start);
            const asAssistant = await w.world.runtime.entry
                .run(manager, (view) => w.world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: null,
            }, w.world.runtime.operationMediation.issueInvocation(view, 'AGENT')))
                .then((r) => JSON.stringify(r), (e) => `${String(e.code)} ${e.message}`);
            strict_1.default.match(asAssistant, /SEMANTIC_OPERATION_CONFIRMATION_REQUIRED/u, 'a hand-over without a person’s confirmation must be refused');
            const out = await handOver(s, start);
            await giveBack(s, out, await midnight(-4));
            const [leg] = await s.possession(out.bookingId);
            strict_1.default.deepEqual([Date.parse(leg.start), Date.parse(leg.end)], [start, await midnight(-4)], 'one possession leg from the hand-over to the return');
            strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('Generate charges by possession', () => w.generate(s.hire.recordId)), 'succeeded');
            const lines = await s.lines();
            strict_1.default.deepEqual(lines.map((l) => l.amount), ['120.00'], 'a late return bills the four days held, not the three agreed (billing the agreed dates)');
            await w.dateNote(lines[0].note);
            strict_1.default.equal(await w.issue(lines[0].note, '120.00'), 'succeeded');
            // A second Generate over the issued charges adds nothing.
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.equal((await s.lines()).length, 1, 'possession billed twice');
        });
        await t.test('an early return bills only the days held', async () => {
            // Agreed five days, eight days ago to three days ago; held two.
            const s = await rental('Early', -8, -3);
            const out = await handOver(s, await midnight(-8));
            await giveBack(s, out, await midnight(-6));
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['60.00'], 'days after an early return must not be billed (billing the agreed dates)');
        });
        await t.test('a hand-over recorded late, within the role’s two days, bills from when it happened', async () => {
            // Agreed five days, nine days ago to four days ago.
            const s = await rental('Backdated', -9, -4);
            const recordedAt = (await midnight(-6)) + HOUR;
            await clock(recordedAt);
            // Three days back is past the role's two days.
            await strict_1.default.rejects(s.book('start', {
                ...step(s.confirmed),
                effectiveAt: new Date(await midnight(-9)).toISOString(),
                reason: 'Collected before the paperwork',
            }), /booking\.effectiveTimeOutsideBound/u);
            const out = await handOver(s, recordedAt, await midnight(-8), 'Collected before the paperwork');
            await giveBack(s, out, await midnight(-5));
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['90.00'], 'the back-dated hand-over must start the charge (lost or invented days)');
        });
        await t.test('a hand-over and a return both recorded late bill the days between the two stated times', async () => {
            // Agreed five days. Both are recorded six days ago: out eight days
            // ago, back seven days ago.
            const s = await rental('Both late', -9, -4);
            const recordedAt = (await midnight(-6)) + HOUR;
            const out = await handOver(s, recordedAt, await midnight(-8), 'Written down later');
            await giveBack(s, out, recordedAt + HOUR, await midnight(-7));
            const [leg] = await s.possession(out.bookingId);
            strict_1.default.deepEqual([Date.parse(leg.start), Date.parse(leg.end)], [await midnight(-8), await midnight(-7)]);
            // BOOKING-EDGES-1 (N5): the review says when it was out, beside
            // the agreed days; the amount is one day's, as before.
            const shown = await w.world.runtime.entry.run(manager, async (view) => w.world.runtime.operationGateway.previewTaskStep(view, 'northstar.app:operation.custom_agreement_billing_generate', {
                recordId: s.hire.recordId,
                expectedRevision: Number((await w.pool.query(`SELECT revision::text FROM ${w.physical(AGREEMENT).table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [w.tenant, w.environment, s.hire.recordId])).rows[0].revision),
                company: agent_world_js_1.COMPANY,
            }));
            const wallAt = async (days) => civilAt(await midnight(days)).civil.replace('T', ' ');
            strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
            strict_1.default.deepEqual(shown.rows.map((row) => row[3]), ['CAD 30.00'], 'the words of the period changed the amount');
            strict_1.default.deepEqual(shown.rows.map((row) => row.slice(1, 3)), [
                [
                    `${await wallAt(-8)} (agreed ${await wallAt(-9)})`,
                    `${await wallAt(-7)} (agreed ${await wallAt(-4)})`,
                ],
            ], 'the review does not say when it was out');
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['30.00'], 'one day between the two stated times must be billed, not the days until it was written down');
        });
        await t.test('a return recorded while Generate runs refuses it; the retry bills the current possession', async () => {
            // Agreed ten days; handed over twelve days ago and still out.
            const s = await rental('Racing', -12, -2);
            const out = await handOver(s, await midnight(-12));
            await clock(await midnight(-3));
            // Hold Generate at its draft header: it has read the possession
            // (both reviews) and waits to write the fee note.
            const notes = w.physical(open_item_fixture_js_1.NOTE).table;
            const blocker = new pg_1.default.Client({
                connectionString: w.world.databaseUrl,
            });
            await blocker.connect();
            let generated;
            try {
                await blocker.query('BEGIN');
                await blocker.query(`LOCK TABLE ${notes} IN SHARE ROW EXCLUSIVE MODE`);
                const pending = w.generate(s.hire.recordId);
                generated = pending;
                let waiting = false;
                for (let i = 0; i < 600 && !waiting; i += 1) {
                    const settled = await Promise.race([
                        pending,
                        new Promise((done) => setTimeout(() => done(null), 100)),
                    ]);
                    strict_1.default.equal(settled, null, 'Generate finished before it reached its draft header');
                    waiting =
                        (await w.pool.query('SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND relation = to_regclass($1)', [notes])).rows[0].n > 0;
                }
                strict_1.default.ok(waiting, 'Generate never reached its draft header');
                await giveBack(s, out, await midnight(-3));
            }
            finally {
                await blocker.query('COMMIT').catch(() => undefined);
                await blocker.end();
            }
            strict_1.default.match(await generated, /billing\.sourceChanged/u, 'a draft over possession that moved during Generate must be refused (cursor fence)');
            strict_1.default.deepEqual(await s.lines(), [], 'the refused Generate drafted');
            // The retry reads the returned possession: the first week, held
            // throughout, is CAD 210.
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['210.00']);
        });
        await t.test('a return recorded after the draft, before Issue, refuses the issue until Generate redrafts', async () => {
            const s = await rental('Returned later', -12, -2);
            const out = await handOver(s, await midnight(-12));
            await clock(await midnight(-4));
            // Still out: the first week has closed and is drafted.
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            const before = await s.lines();
            strict_1.default.deepEqual(before.map((l) => l.amount), ['210.00']);
            await giveBack(s, out, await midnight(-3));
            const noteId = before[0].note;
            await w.dateNote(noteId);
            strict_1.default.match(await w.issue(noteId, '210.00'), /openItem\.lineSourceChanged/u, 'a draft whose possession moved must never be issued (fence bypass)');
            // Generate withdraws the stale line and drafts it again.
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            const after = await s.lines();
            strict_1.default.ok(after.every((l) => !before.some((b) => b.lineId === l.lineId)), 'the stale line must be withdrawn and drafted again, never kept');
            strict_1.default.ok(after.some((l) => l.amount === '210.00'));
            const fresh = after[0].note;
            const onNote = after.filter((l) => l.note === fresh);
            await w.dateNote(fresh);
            strict_1.default.equal(await w.issue(fresh, noteTotal(onNote)), 'succeeded');
        });
        // D1 (review BILLING-BINDINGS-1B2, defect 1): the Hold task's "When"
        // is typed by the clerk and a hand-over is checked against the
        // booking only, while billing anchors on the agreement's Starts at.
        /** Generate refuses by `code` (the silent `harm` otherwise), drafts
         * nothing new, and the quote refuses alike (one shared review). */
        const refusedBy = async (s, code, harm) => {
            const before = (await s.lines()).length;
            const generated = await w.generate(s.hire.recordId);
            const drafted = (await s.lines()).map((l) => l.amount);
            strict_1.default.match(generated, code, `${harm} (Generate: ${generated}; lines ${JSON.stringify(drafted)})`);
            strict_1.default.equal(drafted.length, before, 'the refused Generate drafted');
            const quoted = await w.readQuote(s.hire.recordId).then((q) => `quoted ${q.status}`, (e) => e.message);
            strict_1.default.match(quoted, code, 'the quote must refuse as Generate does');
            return generated;
        };
        await t.test('a hand-over before the agreement starts is refused by name, never billed short; moving Starts at to it bills the days out', async () => {
            // Starts at eight days ago; held ten days ago to three days ago;
            // handed over ten days ago and returned six days ago: out four.
            const s = await rental('Before start', -8, -3, {
                starts: -10,
                ends: -3,
            });
            const out = await handOver(s, await midnight(-10));
            await giveBack(s, out, await midnight(-6));
            const generated = await refusedBy(s, /billing\.possessionBeforeStart/u, 'possession before the agreement’s start must be refused, not billed short (four days out)');
            strict_1.default.match(generated, /billing\.possessionBeforeStart: The booked unit was handed over on \d{1,2} [A-Z][a-z]{2}, before this record starts \(\d{1,2} [A-Z][a-z]{2}\)\. Change its start to \d{1,2} [A-Z][a-z]{2}, then generate charges again\./u);
            // The way out the sentence names: Starts at on the hand-over day.
            await w.updateAgreement(s.hire.recordId, {
                [role_binding_fixture_js_1.STARTS]: civilAt(await midnight(-10)),
            });
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['120.00'], 'after Starts at moves to the hand-over, the four days out bill');
        });
        await t.test('a cycle already issued: Starts at moved past the hand-over is refused; moved back, the rest bills', async () => {
            const s = await rental('Issued then moved', -13, -2);
            const out = await handOver(s, await midnight(-13));
            // Still out: the first week has closed and is issued.
            await clock(await midnight(-4));
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            const [first] = await s.lines();
            strict_1.default.equal(first?.amount, '210.00');
            await w.dateNote(first.note);
            strict_1.default.equal(await w.issue(first.note, '210.00'), 'succeeded');
            await giveBack(s, out, await midnight(-3));
            // Starts at typed a day late: the hand-over now precedes it.
            await w.updateAgreement(s.hire.recordId, {
                [role_binding_fixture_js_1.STARTS]: (0, billing_drafts_world_js_1.civil)(-12, true),
            });
            // R3: Generate knows the issued week's start and names it as the
            // way out; the quote names the same start (fix round 3).
            const named = /charges already issued for it were worked out from its start on (\d{1,2} [A-Z][a-z]{2})\. Change its start back to \1, then generate charges again\./u;
            const generated = await refusedBy(s, /billing\.possessionBeforeStart/u, 'an issued week must not be re-rated from a start after the hand-over');
            strict_1.default.match(generated, named);
            const quoted = await w.readQuote(s.hire.recordId).then(() => 'quoted', (e) => e.message);
            strict_1.default.equal(named.exec(quoted)?.[1], named.exec(generated)?.[1], `the quote and Generate must name the same start (quote: ${quoted})`);
            // Back on the hand-over day: the second week, out three days.
            await w.updateAgreement(s.hire.recordId, {
                [role_binding_fixture_js_1.STARTS]: (0, billing_drafts_world_js_1.civil)(-13, true),
            });
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['90.00', '210.00'], 'the issued week stands and the rest of the possession bills once');
        });
        // D2: a hold that lapsed (cancelled or expired) has no use legs and
        // is ignored; a second rental after a return is refused by name.
        await t.test('a cancelled hold followed by a new hold bills the new booking', async () => {
            const s = await w.service('Held again', undefined, {
                starts: -8,
                ends: -5,
                midnight: true,
            });
            const unit = await s.equipment();
            await clock((await midnight(-8)) - 2 * HOUR);
            const interval = {
                ...timeOf(-8),
                end: (0, billing_drafts_world_js_1.civil)(-5, true).civil,
            };
            const first = await s.book('hold', {
                resourceId: unit,
                quantity: '1',
                interval,
            });
            const cancelled = await s.book('cancel', {
                ...step(first),
                reason: 'Customer changed the dates',
            });
            strict_1.default.equal(cancelled.state, 'cancelled');
            await clock((await midnight(-8)) - HOUR);
            const again = await s.book('hold', {
                resourceId: unit,
                quantity: '1',
                interval,
            });
            const confirmed = await s.book('confirm', step(again));
            const out = await handOver({ ...s, confirmed }, await midnight(-8));
            await giveBack({ ...s, confirmed }, out, await midnight(-4));
            const generated = await w.generate(s.hire.recordId);
            strict_1.default.equal(generated, 'succeeded', 'a lapsed hold must not block billing the booking held again');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['120.00'], 'the booking held again bills the four days out (billing the agreed dates)');
        });
        // Fix round 2, R1: the unit out and returned on one agreement, then
        // held again. Billing covers one booking per record, so the second
        // Hold is refused at Hold, by name; the first rental bills whole.
        await t.test('a second hold after the unit was out and returned is refused at Hold; the first rental bills', async () => {
            const s = await rental('Rebooked', -12, -2);
            const out = await handOver(s, await midnight(-12));
            await giveBack(s, out, await midnight(-10));
            await clock((await midnight(-8)) - HOUR);
            const again = await s
                .book('hold', {
                resourceId: await s.equipment(),
                quantity: '1',
                interval: {
                    ...timeOf(-8),
                    end: (0, billing_drafts_world_js_1.civil)(-6, true).civil,
                },
            })
                .then((b) => `held ${b.state}`, (e) => e.message);
            strict_1.default.match(again, /booking\.possessionAlreadyRecorded/u, 'a second rental on one agreement must be refused at Hold, never left unbillable (both rentals stuck)');
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['60.00'], 'the first rental bills its two days out');
        });
        /** The stored revision of one record (the input a Hold carries). */
        const revisionOf = async (entityId, recordId) => Number((await w.pool.query(`SELECT revision::text FROM ${w.physical(entityId).table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`, [w.tenant, w.environment, recordId])).rows[0].revision);
        /** An outcome in words: the booking's state, or the refusal. */
        const outcome = (pending) => pending.then((r) => r.outcome === 'succeeded'
            ? `${String(r.capabilityResult?.state)} ${String(r.capabilityResult?.bookingId)}`
            : JSON.stringify(r), (e) => e.message);
        const holdInput = async (recordId, unit, from, to) => ({
            recordId,
            expectedRevision: await revisionOf(AGREEMENT, recordId),
            arguments: {
                resourceId: unit,
                quantity: '1',
                interval: {
                    ...timeOf(from),
                    end: (0, billing_drafts_world_js_1.civil)(to, true).civil,
                },
            },
        });
        // Fix round 3, D1 and D3: the Hold-time check is a trusted platform
        // read, so an assistant with Hold and the agreement read but not
        // "See Agreement bookings" holds a first rental and is refused by
        // name on a second; the original Hold replayed is its prior result,
        // while the unit is out and after its return.
        await t.test('without the bookings read, an assistant holds a first rental, is refused by name on a second, and its first Hold replays', async () => {
            const bookingsRead = (0, booking_slot_js_1.ownerBookingsIds)(AGREEMENT).permissionId;
            const revoked = await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
                WHERE (tenant_id, environment_id, permission_id) = ($1,$2,$3) AND revoked_at IS NULL`, [w.tenant, w.environment, bookingsRead]);
            strict_1.default.ok((revoked.rowCount ?? 0) > 0, 'no role held the bookings read to revoke');
            try {
                const s = await w.service('Assistant', undefined, {
                    starts: -12,
                    ends: -2,
                    midnight: true,
                });
                const unit = await s.equipment();
                const asAssistant = (input, idempotencyKey = (0, node_crypto_1.randomUUID)()) => outcome(w.world.invoke('custom_agreement_equipment_hold', input, {
                    channel: 'AGENT',
                    idempotencyKey,
                }));
                await clock((await midnight(-12)) - HOUR);
                const firstKey = (0, node_crypto_1.randomUUID)();
                const first = (await holdInput(s.hire.recordId, unit, -12, -2));
                const held = await asAssistant(first, firstKey);
                strict_1.default.match(held, /^hold /u, 'a first Hold without the bookings read must succeed (the check read through the caller’s gateway)');
                const bookingId = held.split(' ')[1];
                const confirmed = await s.book('confirm', {
                    bookingId,
                    bookingRevision: 1,
                });
                const out = await handOver({ ...s, confirmed }, await midnight(-12));
                await clock((await midnight(-11)) - HOUR);
                strict_1.default.match(await asAssistant(first, firstKey), new RegExp(`^\\w+ ${bookingId}$`, 'u'), 'the original Hold replayed while the unit is out must return its prior result');
                strict_1.default.match(await asAssistant((await holdInput(s.hire.recordId, unit, -11, -10))), /booking\.possessionOutNow/u, 'a second Hold while the unit is out must be refused by name');
                await giveBack({ ...s, confirmed }, out, await midnight(-10));
                await clock((await midnight(-9)) - HOUR);
                strict_1.default.match(await asAssistant(first, firstKey), new RegExp(`^\\w+ ${bookingId}$`, 'u'), 'the original Hold replayed after the return must return its prior result');
                strict_1.default.match(await asAssistant((await holdInput(s.hire.recordId, unit, -9, -8))), /booking\.possessionAlreadyRecorded/u, 'a second Hold after the return must be refused by name, without the bookings read');
            }
            finally {
                await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
                  WHERE (tenant_id, environment_id, permission_id) = ($1,$2,$3)`, [w.tenant, w.environment, bookingsRead]);
            }
        });
        // Fix round 2, R2: possession wholly before Starts at is read (no
        // lower bound on the use read), so it is refused by name.
        await t.test('possession wholly before Starts at is refused by name, never an unnamed error', async () => {
            // Starts at ten days ago; held, out and returned before it.
            const s = await rental('Wholly before', -10, -2, {
                starts: -16,
                ends: -12,
            });
            const out = await handOver(s, await midnight(-16));
            await giveBack(s, out, await midnight(-13));
            await refusedBy(s, /billing\.possessionBeforeStart: The booked unit was handed over on/u, 'possession wholly before the agreement’s start must be refused by name (unnamed error)');
        });
        await t.test('possession wholly before Starts at, then a later booking: never billed short', async () => {
            const s = await rental('Before then again', -10, -2, {
                starts: -16,
                ends: -12,
            });
            const out = await handOver(s, await midnight(-16));
            await giveBack(s, out, await midnight(-13));
            await clock((await midnight(-10)) - HOUR);
            const again = await s
                .book('hold', {
                resourceId: await s.equipment(),
                quantity: '1',
                interval: {
                    ...timeOf(-10),
                    end: (0, billing_drafts_world_js_1.civil)(-8, true).civil,
                },
            })
                .then(async (held) => {
                const confirmed = await s.book('confirm', step(held));
                const back = await handOver({ ...s, confirmed }, await midnight(-10));
                await giveBack({ ...s, confirmed }, back, await midnight(-8));
                return 'held';
            }, (e) => e.message);
            await refusedBy(s, /billing\.possessionBeforeStart/u, 'the earlier possession must never be dropped while a later booking bills (silent under-billing)');
            strict_1.default.match(again, /booking\.possessionAlreadyRecorded/u, 'the later booking must be refused at Hold');
        });
        // D1 twin: under earlyReturn agreedEnd the committed time runs to the
        // agreement's Ends at, not to the end of the booking. Last: it
        // activates a successor release with the rule.
        await t.test('under earlyReturn agreedEnd, an agreement ending after its booking is refused by name, never billed long', async () => {
            await w.activateOptions({
                possession: {
                    maxBackdateDays: 2,
                    handBuilt: true,
                    earlyReturn: { bill: 'agreedEnd' },
                },
            });
            // The successor plan's digest needs its own rate table.
            await w.publishRates();
            // Ends at one day ago; held ten days ago to five days ago;
            // returned eight days ago: reserved five days, out two.
            const s = await rental('Ends later', -10, -1, {
                starts: -10,
                ends: -5,
            });
            const out = await handOver(s, await midnight(-10));
            await giveBack(s, out, await midnight(-8));
            await refusedBy(s, /billing\.agreedEndDiffersFromBooking/u, 'an agreed end past the booking’s end must be refused, not billed to it (reserved five days)');
            // The way out: Ends at on the booking's end. Out two days, held
            // to the agreed end three more: the five days reserved bill.
            await w.updateAgreement(s.hire.recordId, {
                [role_binding_fixture_js_1.ENDS]: civilAt(await midnight(-5)),
            });
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            strict_1.default.deepEqual((await s.lines()).map((l) => l.amount), ['150.00']);
        });
        // Fix round 3, D2 and D3 on the hand-built operations: a kit
        // Hold from a Job compares each member's own owner record, and an
        // import retried under its source key is its prior result.
        await t.test('a kit from a Job with a member on a returned agreement is refused by name; an import retried after hand-over replays', async () => {
            const s = await rental('Kit member', -12, -2);
            const out = await handOver(s, await midnight(-12));
            await giveBack(s, out, await midnight(-10));
            await clock((await midnight(-9)) - HOUR);
            const job = (await w.world.invoke('custom_job_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                relations: {},
                values: { 'northstar.app:field.custom_job_name': 'Site job' },
            })).readBack.recordId;
            const jobUnit = await s.equipment();
            const interval = {
                ...timeOf(-9),
                end: (0, billing_drafts_world_js_1.civil)(-8, true).civil,
            };
            const kit = await outcome(w.world.invoke(billing_drafts_fixture_js_1.KIT_HOLD.slice('northstar.app:operation.'.length), {
                recordId: job,
                expectedRevision: await revisionOf(billing_drafts_fixture_js_1.JOB, job),
                arguments: {
                    members: [
                        {
                            operationId: 'northstar.app:operation.custom_job_equipment_hold',
                            recordId: job,
                            expectedOwnerRevision: await revisionOf(billing_drafts_fixture_js_1.JOB, job),
                            resourceId: jobUnit,
                            quantity: '1',
                            interval,
                        },
                        {
                            operationId: (0, billing_drafts_fixture_js_1.possessionOperation)('hold'),
                            recordId: s.hire.recordId,
                            expectedOwnerRevision: await revisionOf(AGREEMENT, s.hire.recordId),
                            resourceId: await s.equipment(),
                            quantity: '1',
                            interval,
                        },
                    ],
                },
            }));
            strict_1.default.match(kit, /booking\.possessionAlreadyRecorded/u, 'a kit member on a returned agreement must be refused by name (compared with the kit’s owner type)');
            // An import of a unit already out, retried with the same source
            // key after the hand-over it recorded: the prior result.
            const imported = await w.service('Imported', undefined, {
                starts: -6,
                ends: -2,
                midnight: true,
            });
            const importUnit = await imported.equipment();
            await clock((await midnight(-5)) - HOUR);
            const recordExisting = async () => outcome(w.world.invoke(billing_drafts_fixture_js_1.RECORD_EXISTING.slice('northstar.app:operation.'.length), {
                recordId: imported.hire.recordId,
                expectedRevision: await revisionOf(AGREEMENT, imported.hire.recordId),
                arguments: {
                    resourceId: importUnit,
                    sourceKey: 'register-7',
                    evidence: 'signed equipment register',
                    interval: {
                        ...timeOf(-6),
                        end: (0, billing_drafts_world_js_1.civil)(-2, true).civil,
                    },
                    quantity: '1',
                    state: 'inUse',
                    earliestEvidenceAt: new Date((await midnight(-6)) - HOUR).toISOString(),
                    actuals: [
                        {
                            kind: 'use',
                            start: new Date(await midnight(-6)).toISOString(),
                            end: null,
                            quantity: '1',
                        },
                    ],
                },
            }));
            const first = await recordExisting();
            strict_1.default.match(first, /^inUse /u, first);
            strict_1.default.equal(await recordExisting(), first, 'an import retried under its source key after the hand-over must return its prior result');
        });
    });
});
