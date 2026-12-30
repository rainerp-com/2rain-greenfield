"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-741 (estimate 260 s)
/**
 * RENT-STOPS-1 on PostgreSQL where the units are stock: a stop and a collection
 * move no piece, the return does; both moments are put right on such a role
 * too; the unit's page and the lists read the same moments; a driver's own
 * action records the collection; a loss cannot be dated before it.
 *
 * Rentals, fleet units and rides are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const step_deadline_source_js_1 = require("../../packages/canonical-model/src/step-deadline-source.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const press_followed_js_1 = require("../helpers/press-followed.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const stop_jobs_js_1 = require("../helpers/stop-jobs.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const HOUR = 3_600_000;
const start = Math.floor(Date.now() / HOUR) * HOUR;
/** A moment some hours before this hour. */
const ago = (hours) => new Date(start - hours * HOUR).toISOString();
const STOP = 'operatorRequested';
const COLLECTED = 'collected';
(0, node_test_1.default)('RENT-STOPS-1: a unit that is stock is stopped, collected and put right', { timeout: 900_000 }, async (t) => {
    const w = await (0, hire_correct_world_js_1.correctWorld)('rent-stops-stock', (authored) => [
        (0, hire_correct_world_js_1.correctionsChange)(authored),
        (0, booking_slot_stop_js_1.draftSlotStop)((0, booking_slot_stop_js_1.slotStopTargets)(authored), {
            action: 'allowChargeStop',
            slotId: hire_correct_world_js_1.SLOT,
        }),
        (0, booking_slot_moments_js_1.draftSlotMoments)((0, booking_slot_moments_js_1.slotMomentsTargets)(authored), {
            action: 'allowCollection',
            slotId: hire_correct_world_js_1.SLOT,
            placeOut: 'On site',
        }),
        {
            kind: 'declareStepDeadline',
            entity: `${agent_world_js_1.NS}:entity.${hire_correct_world_js_1.RENTAL}`,
            state: `${agent_world_js_1.NS}:state.${hire_correct_world_js_1.RENTAL}_agreed`,
            days: '1',
        },
        {
            kind: 'saveListView',
            surface: step_deadline_source_js_1.STEP_DUE_SOURCE,
            listLabel: 'Late',
            label: 'Late',
            columns: [step_deadline_source_js_1.STEP_DUE.title, step_deadline_source_js_1.STEP_DUE.due, step_deadline_source_js_1.STEP_DUE.late, step_deadline_source_js_1.STEP_DUE.place],
            sort: [{ column: step_deadline_source_js_1.STEP_DUE.due, direction: 'ascending' }],
            filters: [],
            conditions: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'lessThan',
                left: {
                    kind: 'engine',
                    schemaVersion: 'v6',
                    valueId: step_deadline_source_js_1.STEP_DUE.due,
                },
                right: { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 },
            },
        },
        (0, index_js_1.draftResourceRowsRevision)(authored, {
            kind: 'addCalendarResourceRowsRevision',
            label: 'Units by day',
            entity: `${agent_world_js_1.NS}:entity.${hire_correct_world_js_1.RENTAL}`,
            slotIds: [hire_correct_world_js_1.SLOT],
        }),
        ...(0, stop_jobs_js_1.fetchJob)(hire_correct_world_js_1.RENTAL.replace(/^custom_/u, ''), hire_correct_world_js_1.SLOT, (0, booking_edges_world_js_1.op)(`${hire_correct_world_js_1.RENTAL}_unit_collected`)),
    ]);
    const { world, admin } = w;
    try {
        /** An order whose unit went out `hours` ago and is in stock since long. */
        const outSince = async (code, hours) => {
            const make = await w.setting(code);
            const unit = await w.stocked(make, `Loader ${code}`, ago(160));
            const ends = (0, hire_correct_world_js_1.at)(6);
            const rental = await w.agreedRental(make, `Rental ${code}`, (0, hire_correct_world_js_1.at)(-1, '00:00'), ends);
            const held = await w.press(rental, 'hold', {
                resourceId: unit,
                quantity: '1',
                interval: { kind: 'now', end: ends },
            });
            await w.press(rental, 'confirm', {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
            });
            await w.moveUnit(rental, 'start');
            await w.correct(rental, { start: ago(hours) });
            const away = (...at) => w.countedAt(make.item, make.out, at.map(ago));
            return { make, unit, rental, away };
        };
        const pressed = async ({ rental }, verb, args) => {
            const b = await w.booking(rental);
            return (0, press_followed_js_1.pressFollowed)(world.runtime, (0, booking_edges_world_js_1.op)(`${hire_correct_world_js_1.RENTAL}_unit_${verb}`), {
                recordId: rental,
                expectedRevision: await w.revision(rental),
                arguments: {
                    bookingId: b.id,
                    bookingRevision: b.revision,
                    reason: 'Told by phone.',
                    ...args,
                },
            });
        };
        const stop = (on, hours) => pressed(on, 'charge_stop', {
            pauseReason: STOP,
            effectiveAt: ago(hours),
        });
        const collect = (on, hours) => pressed(on, 'collected', {
            pauseReason: COLLECTED,
            effectiveAt: ago(hours),
        });
        const moments = async ({ rental }) => (await admin.query(`SELECT * FROM (SELECT DISTINCT ON (evidence_id) evidence_id::text AS id,revision,reason,
                effective_start AS "from",effective_end AS until,voided FROM platform.booking_use_revisions
               WHERE booking_id=$1 AND evidence_kind='pause' ORDER BY evidence_id,revision DESC) p
              WHERE NOT voided ORDER BY "from",reason`, [(await w.booking(rental)).id])).rows;
        const told = async (on) => (await moments(on)).map(({ reason, from, until }) => `${reason} ${from.toISOString()} ${until?.toISOString() ?? 'open'}`);
        const putRight = async (on, reason, what) => {
            const last = (await moments(on)).find((one) => one.reason === reason);
            return pressed(on, 'correct_moment', {
                evidenceId: last.id,
                evidenceRevision: last.revision,
                ...what,
            });
        };
        const place = async (type, id, full = false) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => (await world.runtime.bookingPlaces(view, agent_world_js_1.COMPANY, `${agent_world_js_1.NS}:entity.${type}`, [id], full))?.get(id));
        const jobs = async ({ rental }) => {
            const { rows } = await admin.query(`SELECT target_record_id::text AS id FROM platform.docgen_raised_records WHERE source_record_id=$1`, [rental]);
            return rows.map(({ id }) => id);
        };
        const stage = async (job) => Object.values((await world.read('custom_fetch', job)).values).find((value) => typeof value === 'string' && value.includes(':state.custom_fetch_'));
        /** The driver's own button, reviewed and confirmed as its page does. */
        const drive = async (job) => {
            const operationId = (0, booking_edges_world_js_1.op)('custom_fetch_action_start');
            const review = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), operationId, job, agent_world_js_1.COMPANY));
            strict_1.default.ok(review.input, JSON.stringify(review).slice(0, 1500));
            const done = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: review.grant ?? null,
            }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
            return { review, done };
        };
        await t.test('the stop and the collection move no piece, the return does', async () => {
            const on = await outSince('S1', 48);
            strict_1.default.equal(await place(three_in_one_setup_js_1.TYPES.unit, on.unit), 'On site');
            await stop(on, 20);
            strict_1.default.equal((await jobs(on)).length, 1);
            await collect(on, 10);
            strict_1.default.deepEqual(await told(on), [
                `${STOP} ${ago(20)} open`,
                `${COLLECTED} ${ago(10)} open`,
            ]);
            strict_1.default.equal((await w.booking(on.rental)).state, 'inUse');
            strict_1.default.deepEqual(await on.away(49, 48, 20, 10, 0), [0, 1, 1, 1, 1]);
            strict_1.default.equal(await place(three_in_one_setup_js_1.TYPES.unit, on.unit), 'On its way back');
            strict_1.default.match((await place(three_in_one_setup_js_1.TYPES.unit, on.unit, true)) ?? '', /^On its way back since \d{4}-\d{2}-\d{2} \d{2}:\d{2}/u);
            const shown = (0, rate_hires_js_1.words)(await (0, booking_edges_world_js_1.pageOf)(world, hire_correct_world_js_1.RENTAL, on.rental).actions());
            strict_1.default.match(shown, /is on its way back/u);
            await w.moveUnit(on.rental, 'return', ago(2));
            strict_1.default.deepEqual(await told(on), [
                `${STOP} ${ago(20)} ${ago(2)}`,
                `${COLLECTED} ${ago(10)} ${ago(2)}`,
            ]);
            strict_1.default.deepEqual(await on.away(48, 10, 3, 2, 0), [1, 1, 1, 0, 0]);
            strict_1.default.equal(await place(three_in_one_setup_js_1.TYPES.unit, on.unit), 'Yard');
        });
        await t.test('both are put right and taken back, before and after the return; stock never follows', async () => {
            const on = await outSince('S2', 48);
            await stop(on, 20);
            await collect(on, 10);
            await putRight(on, COLLECTED, { start: ago(12) });
            await putRight(on, STOP, { start: ago(24) });
            strict_1.default.deepEqual(await told(on), [
                `${STOP} ${ago(24)} open`,
                `${COLLECTED} ${ago(12)} open`,
            ]);
            await strict_1.default.rejects(putRight(on, STOP, { start: ago(11) }), /booking\./u);
            await w.moveUnit(on.rental, 'return', ago(2));
            await putRight(on, STOP, { void: true });
            await putRight(on, COLLECTED, { start: ago(6) });
            strict_1.default.deepEqual(await told(on), [
                `${COLLECTED} ${ago(6)} ${ago(2)}`,
            ]);
            strict_1.default.deepEqual(await on.away(48, 12, 6, 3, 2), [1, 1, 1, 1, 0]);
            // Home before it was collected cannot be; not at all, and it is out
            // again, on its way back since the same hour.
            await strict_1.default.rejects(w.correct(on.rental, { end: ago(8) }), /booking\./u);
            await w.correct(on.rental, { takeBack: true });
            strict_1.default.deepEqual(await told(on), [`${COLLECTED} ${ago(6)} open`]);
            strict_1.default.equal(await place(three_in_one_setup_js_1.TYPES.unit, on.unit), 'On its way back');
            // Heard of only after the return.
            await w.moveUnit(on.rental, 'return', ago(1));
            await pressed(on, 'correct_moment', {
                moment: 'stop',
                start: ago(30),
            });
            strict_1.default.deepEqual(await told(on), [
                `${STOP} ${ago(30)} ${ago(1)}`,
                `${COLLECTED} ${ago(6)} ${ago(1)}`,
            ]);
        });
        await t.test('the driver’s own action records the collection in the same press, once', async () => {
            const on = await outSince('S3', 48);
            await stop(on, 20);
            const [job] = await jobs(on);
            const { review, done } = await drive(job);
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(review));
            strict_1.default.equal((await moments(on)).at(-1)?.reason, COLLECTED);
            strict_1.default.match((await stage(job)), /under_way$/u);
            strict_1.default.equal(await place(three_in_one_setup_js_1.TYPES.unit, on.unit), 'On its way back');
            strict_1.default.deepEqual(await on.away(0), [1]);
            // Already said at the office: the action goes on and adds nothing.
            const second = await outSince('S4', 48);
            await stop(second, 20);
            await collect(second, 3);
            const [other] = await jobs(second);
            strict_1.default.equal((await drive(other)).done.outcome, 'succeeded');
            strict_1.default.deepEqual(await told(second), [
                `${STOP} ${ago(20)} open`,
                `${COLLECTED} ${ago(3)} open`,
            ]);
        });
        await t.test('the lists of units and of rentals say the place', async () => {
            const on = await outSince('S5', 48);
            const home = await w.stocked(await w.setting('S6'), 'Loader S6');
            strict_1.default.equal(await place(three_in_one_setup_js_1.TYPES.unit, home), 'Yard');
            strict_1.default.equal(await place(hire_correct_world_js_1.RENTAL, on.rental), 'On site');
            await stop(on, 20);
            strict_1.default.match((await place(hire_correct_world_js_1.RENTAL, on.rental)) ?? '', /^On site, charge stopped on /u);
            await collect(on, 4);
            strict_1.default.match((await place(hire_correct_world_js_1.RENTAL, on.rental)) ?? '', /^On its way back/u);
            const has = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.whoHas(view, agent_world_js_1.COMPANY, {
                entityId: `${agent_world_js_1.NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`,
                recordId: on.unit,
            }));
            strict_1.default.match(has?.place ?? '', /^On its way back since /u);
            strict_1.default.equal(has?.who.length, 1);
            // The late list: this order is agreed for 5 days, 4 too long.
            const client = await admin.connect();
            try {
                await client.query("SET session_replication_role = 'replica'");
                await client.query(`UPDATE platform.trust_business_change_documents SET recorded_at=$2 WHERE record_id=$1`, [on.rental, ago(5 * 24)]);
            }
            finally {
                await client.query("SET session_replication_role = 'origin'");
                client.release();
            }
            const late = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, source_lists_js_1.readSourceView)(world.runtime.queryGateway, view, `${agent_world_js_1.NS}:surface.custom_late_list`, 'Late', agent_world_js_1.COMPANY));
            const row = late.rows.find(({ recordId }) => recordId === on.rental);
            strict_1.default.equal(row?.text[step_deadline_source_js_1.STEP_DUE.late], '4');
            strict_1.default.match(row?.text[step_deadline_source_js_1.STEP_DUE.place] ?? '', /^On its way back/u);
            // The calendar with a row for each unit.
            const calendar = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => {
                const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find(({ calendarResourceRows }) => calendarResourceRows);
                return (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(surface.surfaceId)}&collectionCompany=${agent_world_js_1.COMPANY}&${encodeURIComponent(`${agent_world_js_1.NS}:parameter.${hire_correct_world_js_1.RENTAL}_list_legal_entity_scope`)}=${agent_world_js_1.COMPANY}&date=${(0, hire_correct_world_js_1.at)(0).slice(0, 10)}`, {
                    queryGateway: world.runtime.queryGateway,
                    operationGateway: world.runtime.operationGateway,
                    operationMediation: world.runtime.operationMediation,
                });
            });
            strict_1.default.match((0, rate_hires_js_1.words)(JSON.stringify(calendar)), /Loader S5.*?On its way back/u);
        });
    }
    finally {
        await w.close();
    }
});
