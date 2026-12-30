"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.correctionsChange = exports.preparedId = exports.typed = exports.shown = exports.at = exports.WHEN = exports.SLOT = exports.RENTAL = void 0;
exports.spareRole = spareRole;
exports.datesChange = datesChange;
exports.corrector = corrector;
exports.correctWorld = correctWorld;
/**
 * HIRE-CORRECT-1: the three-in-one company whose rental orders may change the
 * dates of their booking, with prices published: 25.00 an hour, 100.00 a day,
 * 400.00 a week, 1,000.00 a month and 25.00 for each delivery.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const booking_slot_dates_js_1 = require("../../packages/customization/src/booking-slot-dates.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_slot_period_js_1 = require("../../packages/customization/src/booking-slot-period.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const arrange_js_1 = require("../agent/arrange.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const one_day_js_1 = require("./one-day.js");
exports.RENTAL = three_in_one_setup_js_1.TYPES.rental;
exports.SLOT = `${agent_world_js_1.NS}:slot.${exports.RENTAL}_unit`;
exports.WHEN = `${agent_world_js_1.NS}:input.${exports.RENTAL}_unit_change_dates_when`;
/** A wall time some days from today, as a person types it. */
const at = (days, time = '09:00') => `${(0, one_day_js_1.utcDay)(days)}T${time}`;
exports.at = at;
const shown = (civil) => civil.replace('T', ' ');
exports.shown = shown;
const typed = (start, end) => ({
    taskStage: 'prepare',
    [`${exports.WHEN}:start`]: start,
    [`${exports.WHEN}:end`]: end,
});
exports.typed = typed;
const preparedId = (html) => /name="preparedId" value="([^"]+)"/u.exec(html)?.[1] ?? '';
exports.preparedId = preparedId;
/** A second role by the order's same two dates: a spare for the hire. */
function spareRole(authored) {
    const resources = (0, index_js_1.bookableResourceTargets)(authored);
    const slot = (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: `${agent_world_js_1.NS}:entity.${exports.RENTAL}`,
            resourceEntityId: `${agent_world_js_1.NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`,
            role: 'spare',
            roleLabel: 'Spare unit',
        },
    });
    const period = {
        period: {
            start: `${agent_world_js_1.NS}:field.${exports.RENTAL}_starts_at`,
            end: `${agent_world_js_1.NS}:field.${exports.RENTAL}_ends_at`,
        },
    };
    return [
        slot,
        {
            kind: 'addBookingSlotTasks',
            slotId: slot.slotId,
            revision: (0, booking_slot_period_js_1.slotPeriodRevision)(slot.slotId, period),
            choices: period,
        },
    ];
}
function datesChange(authored, follow = true) {
    const targets = (0, booking_slot_dates_js_1.slotDatesTargets)(authored);
    return (0, booking_slot_dates_js_1.draftSlotDates)(targets, {
        action: 'allowDates',
        slotId: exports.SLOT,
        ...(follow && targets[0].suggested),
    });
}
/** What was recorded of a hand-over or return can be put right. */
const correctionsChange = (authored) => (0, booking_slot_corrections_js_1.draftSlotCorrections)((0, booking_slot_corrections_js_1.slotCorrectionsTargets)(authored), {
    action: 'allowCorrections',
    slotId: exports.SLOT,
});
exports.correctionsChange = correctionsChange;
/** A correction pressed where the unit is no stock, from the page's own read. */
function corrector(world, type, role) {
    const last = async (recordId) => {
        const queryId = `${agent_world_js_1.NS}:query.${type}_bookings`;
        const page = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => {
            const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, queryId);
            return world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                    recordId,
                    usage: { live: true },
                    ...(query.legalEntityScope && {
                        [query.legalEntityScope.operand.parameterId]: query.legalEntityScope.cardinality === 'exactlyOne'
                            ? agent_world_js_1.COMPANY
                            : [agent_world_js_1.COMPANY],
                    }),
                },
            });
        });
        const answer = Object.values(page.records[0].values).find((value) => !!value && typeof value === 'object' && 'bookings' in value);
        return booking_binding_schema_js_1.BookingOwnerLiveSchema.parse(answer).corrections[0];
    };
    const operation = `${type}_${role}_correct`;
    return {
        last,
        correct: async (recordId, what, options = {}) => {
            const now = await last(recordId);
            const moved = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.operationGateway.previewUnitStock(view, `${agent_world_js_1.NS}:operation.${operation}`, recordId, now.bookingId, agent_world_js_1.COMPANY, undefined, what));
            return world.invoke(operation, {
                recordId,
                expectedRevision: (await world.read(type, recordId)).revision,
                arguments: {
                    bookingId: now.bookingId,
                    bookingRevision: now.revision,
                    evidenceId: now.evidenceId,
                    evidenceRevision: now.evidenceRevision,
                    reason: 'It was recorded wrongly.',
                    ...what,
                    ...moved?.arguments,
                },
            }, options);
        },
    };
}
async function correctWorld(name, more = (authored) => [
    datesChange(authored),
    ...spareRole(authored),
]) {
    const company = (0, three_in_one_setup_js_1.composeThreeInOne)();
    const w = await (0, booking_edges_world_js_1.edgesWorld)(name, (0, booking_edges_world_js_1.edgesRelease)(more(company.authored), undefined, undefined, company));
    const { world } = w;
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    admin.on('error', () => undefined);
    const revision = async (rental) => (await world.read(exports.RENTAL, rental)).revision;
    /** Publishes both price lists, from one order made for it. */
    const publishPrices = async () => {
        const make = await w.setting('PRICES');
        const { recordId } = await make.rental('Prices', (0, exports.at)(1), (0, exports.at)(2));
        for (const plan of company.authored.billingPlans) {
            await world.invoke(`${exports.RENTAL}_update`, {
                recordId,
                expectedRevision: await revision(recordId),
                patch: {
                    [plan.bindings.termsFieldId]: JSON.stringify({
                        schemaVersion: 'northstar.billing-rate-table/v1',
                        version: `prices ${plan.id}`,
                        currency: 'CAD',
                        selector: { kind: 'base' },
                        planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                        effectiveFrom: '2020-01-01T00:00:00.000Z',
                        values: plan.id.startsWith('Time')
                            ? {
                                hour: '25.00',
                                day: '100.00',
                                week: '400.00',
                                month: '1000.00',
                            }
                            : { price: '25.00' },
                    }),
                },
            });
            await world.invoke(plan.bindings.publishOperationId.split('.').at(-1), {
                recordId,
                expectedRevision: await revision(recordId),
            });
        }
    };
    /** The latest booking of an order, as it is stored. */
    const booking = async (rental) => (await admin.query(`SELECT f.booking_id::text AS id,f.state,f.revision,lower(f.agreed_interval) AS start,upper(f.agreed_interval) AS "end"
           FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE o.record_id=$1 AND f.slot_id='${exports.SLOT}' ORDER BY f.state='cancelled',upper(f.agreed_interval) DESC LIMIT 1`, [rental])).rows[0];
    /** The two dates the order itself says, as wall times. */
    const dates = async (rental) => {
        const { values } = await world.read(exports.RENTAL, rental);
        return ['starts_at', 'ends_at'].map((name) => values[`${agent_world_js_1.NS}:field.${exports.RENTAL}_${name}`].civil.slice(0, 16));
    };
    const wall = async (instant) => (await admin.query(`SELECT to_char($1::timestamptz AT TIME ZONE time_zone,'YYYY-MM-DD"T"HH24:MI') AS civil FROM platform.inventory_tenant_calendars`, [instant])).rows[0].civil;
    const booked = async (rental) => {
        const b = await booking(rental);
        return [await wall(b.start), await wall(b.end)];
    };
    const press = async (rental, verb, args, options = {}) => (await world.invoke(`${exports.RENTAL}_unit_${verb}`, {
        recordId: rental,
        expectedRevision: await revision(rental),
        arguments: { ...args },
    }, options)).capabilityResult;
    /** What is recorded of the last use of an order's booking. */
    const recorded = async (rental) => {
        const { id } = await booking(rental);
        const { rows } = await admin.query(`SELECT * FROM (SELECT DISTINCT ON (evidence_id) evidence_id::text AS id,revision,effective_start AS "from",effective_end AS until,voided
          FROM platform.booking_use_revisions WHERE booking_id=$1 AND evidence_kind='use' ORDER BY evidence_id,revision DESC) u
        WHERE NOT voided ORDER BY "from"`, [id]);
        return rows;
    };
    /** The manager's page read of what a correction moves in stock. */
    const reviewCorrection = async (rental, what) => {
        const { id } = await booking(rental);
        return world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.operationGateway.previewUnitStock(view, (0, booking_edges_world_js_1.op)(`${exports.RENTAL}_unit_correct`), rental, id, agent_world_js_1.COMPANY, undefined, what));
    };
    /** One confirmed correction of the last use, reviewed first. */
    const correct = async (rental, what, o = {}) => {
        const [b, uses] = [await booking(rental), await recorded(rental)];
        const last = uses.at(-1);
        const reviewed = o.unreviewed ? null : await reviewCorrection(rental, what);
        return press(rental, 'correct', {
            bookingId: b.id,
            bookingRevision: b.revision,
            evidenceId: last.id,
            evidenceRevision: last.revision,
            reason: 'It was recorded wrongly.',
            ...what,
            ...reviewed?.arguments,
            ...o.arguments,
        }, o.key ? { idempotencyKey: o.key } : {});
    };
    /** Hand over or Return, reviewed first, now or at a stated moment. */
    const moveUnit = async (rental, verb, effectiveAt) => {
        const b = await booking(rental);
        const reviewed = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.operationGateway.previewUnitStock(view, (0, booking_edges_world_js_1.op)(`${exports.RENTAL}_unit_${verb}`), rental, b.id, agent_world_js_1.COMPANY));
        return press(rental, verb, {
            bookingId: b.id,
            bookingRevision: b.revision,
            reason: effectiveAt ? 'Written down late.' : null,
            ...(effectiveAt && { effectiveAt }),
            ...reviewed?.arguments,
        });
    };
    /** How many of an item stock counts at a place, at each of some moments. */
    const countedAt = async (item, place, moments) => Promise.all(moments.map(async (moment) => Number((await admin.query(`SELECT coalesce(sum(quantity_delta),0)::text AS n FROM platform.inventory_movement_facts
                WHERE item_id=$1 AND location_id=$2 AND effective_at<=$3`, [item, place, moment])).rows[0].n)));
    /** The table that stores a record type. */
    const tableOf = async (type) => {
        const { rows } = await admin.query(`SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
          jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') ent
        WHERE ent->>'entityId'=$1 LIMIT 1`, [`${agent_world_js_1.NS}:entity.${type}`]);
        return `north_star_module.${pg_1.default.escapeIdentifier(rows[0].name)}`;
    };
    return {
        ...w,
        admin,
        tableOf,
        publishPrices,
        booking,
        booked,
        dates,
        press,
        recorded,
        reviewCorrection,
        correct,
        moveUnit,
        countedAt,
        revision,
        wall,
        op: booking_edges_world_js_1.op,
        /** One of an item taken out of a place by hand, as of a moment. */
        takenAway: async (item, place, effectiveAt) => {
            const id = (0, node_crypto_1.randomUUID)();
            const document = await world.create('inventory_transaction', {
                actor_id: 'agent-arrange',
                recorded_at: new Date().toISOString(),
                source_id: id,
                source_type: 'inventoryTransaction',
                state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
                effective_at: effectiveAt,
                reason_code: 'USED',
                reason_narrative: 'Used up',
                type: `${agent_world_js_1.NS}:option.inventory_transaction_type_adjustment`,
            }, {}, id);
            await world.create('inventory_transaction_line', {
                from_location_id: place,
                to_location_id: null,
                item_id: item,
                line_number: '1',
                quantity: '-1',
                unit_id: 'EA',
            }, { transaction: document.recordId });
            await world.invoke('inventory_transaction_post', {
                recordId: document.recordId,
                expectedRevision: document.revision,
            });
        },
        /** One unit that is in stock where it is kept. */
        stocked: async (make, unit, since) => {
            await (0, arrange_js_1.openingStock)(world, make.item, make.kept, '1', since);
            return (await make.unit(unit)).recordId;
        },
        company: agent_world_js_1.COMPANY,
        close: async () => {
            await admin.end();
            await world.close();
        },
    };
}
