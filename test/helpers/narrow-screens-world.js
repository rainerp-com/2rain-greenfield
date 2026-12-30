"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WALK_GOODS = exports.MANAGER = void 0;
exports.withNarrowScreensWorld = withNarrowScreensWorld;
/**
 * NARROW-SCREENS-1: the running application the phone walk opens. One fresh
 * tenant on `narrowScreensRelease`, one person linked to a worker so they can
 * clock in, a unit held and confirmed for a visit so it can be handed over, and
 * a job with lines. Everything else the walk needs
 * it does itself, on the screen.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const narrow_screens_fixture_js_1 = require("./narrow-screens-fixture.js");
const postgres_js_1 = require("./postgres.js");
exports.MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** What the walk buys, receives and then takes from stock (demo seed). */
exports.WALK_GOODS = {
    vendor: 'Cascade Fastener Works',
    sku: 'FST-0120',
    item: 'Hex bolt — M8 × 40 mm',
    location: 'Calgary warehouse',
};
async function withNarrowScreensWorld(walks, run) {
    await (0, postgres_js_1.withEphemeralPostgres)('narrow-screens', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            seedProfile: 'distributor',
            tenantSlug: 'narrow-screens',
            compiledApplication: (0, narrow_screens_fixture_js_1.narrowScreensRelease)(),
        });
        const admin = new pg_1.default.Pool({ connectionString: databaseUrl, max: 2 });
        admin.on('error', () => undefined);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), databaseUrl, 'narrow-screens');
            await linkWorker(world, admin);
            // The booking engine's clock, as linked-step-return moves it: before
            // the bookings while they are made, inside them for the walk.
            await admin.query(`CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL);
           INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z');
           CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz
             LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp
             AS $$ SELECT instant FROM public.booking_test_clock $$`);
            const visits = [];
            const repairs = [];
            const shortages = [];
            for (let walk = 1; walk <= walks; walk++) {
                visits.push(await bookedVisit(world, walk));
                repairs.push(await repairOrder(world, walk));
                shortages.push(await repairOrder(world, walk + walks, ['999999', '1']));
            }
            await admin.query(`UPDATE public.booking_test_clock SET instant =
             (SELECT min(lower(agreed_interval)) + interval '30 minutes'
                FROM platform.booking_commitments)`);
            const query = (surface) => `${app.baseUrl}/?surface=${encodeURIComponent(`${agent_world_js_1.NS}:surface.${surface}`)}`;
            await run({
                baseUrl: app.baseUrl,
                world,
                admin,
                visits,
                repairs,
                shortages,
                detail: (local, recordId) => `${query(`${local}_detail`)}&record=${recordId}&${encodeURIComponent(`${agent_world_js_1.NS}:parameter.${local}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`,
                list: (local) => query(`${local}_list`),
            });
        }
        finally {
            await admin.end();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
/** A visit with its own unit, held and confirmed for the same hours. */
async function bookedVisit(world, walk) {
    const unit = await world.create('custom_equipment', {
        name: `Unit ${String(walk)}`,
        status: (0, booking_rule_fixture_js_1.statusValue)('ready'),
        zone: 'East',
    });
    const visit = await world.create('custom_visit', {
        name: `Visit ${String(walk)}`,
    });
    const book = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
        recordId: visit.recordId,
        expectedRevision: (await world.read('custom_visit', visit.recordId))
            .revision,
        arguments: args,
    })).capabilityResult;
    const held = await book('hold', {
        resourceId: unit.recordId,
        quantity: '1',
        interval: {
            kind: 'time',
            start: '2031-03-04T09:00',
            end: '2031-03-04T17:00',
        },
    });
    await book('confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
    });
    return visit.recordId;
}
/** A repair order whose lines come from where the walk receives its goods. */
async function repairOrder(world, walk, quantities = ['2', '1.5']) {
    // The demo seed is already in the tenant (startComposedApplication seeds it).
    const seeded = (value) => {
        const record = (0, seed_js_1.composedApplicationSeed)('distributor').find((candidate) => Object.values(candidate.values).includes(value));
        strict_1.default.ok(record, `${value} is not in the demo seed`);
        return record.recordId;
    };
    const item = seeded(exports.WALK_GOODS.sku);
    const location = seeded(exports.WALK_GOODS.location);
    const order = await world.create('custom_repair_order', { name: `RP-${String(walk)}` }, { take_from: location });
    for (const [index, qty] of quantities.entries())
        await world.create('custom_repair_order_lines', {
            line_number: String(index + 1),
            description: index ? 'Spare fixings for the frame' : 'Fixings',
            qty,
            price: '85',
        }, { parent: order.recordId, item });
    return order.recordId;
}
/** The demo manager as a staff account linked to a Worker party. */
async function linkWorker(world, admin) {
    const scope = await world.runtime.entry.run(exports.MANAGER, async (view) => ({
        tenant: view.tenantId,
        environment: view.environmentId,
        principal: view.principalId,
    }));
    const worker = (0, node_crypto_1.randomUUID)();
    const party = await world.invoke('party_create', {
        recordId: worker,
        values: {
            [`${agent_world_js_1.NS}:field.party_name`]: 'Ana Ruiz',
            [`${agent_world_js_1.NS}:field.party_number`]: 'W-1',
        },
        relations: {},
    });
    strict_1.default.equal(party.outcome, 'succeeded');
    const role = await world.invoke('party_role_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        values: {
            [`${agent_world_js_1.NS}:field.party_role_kind`]: `${agent_world_js_1.NS}:option.worker`,
            [`${agent_world_js_1.NS}:field.party_role_status`]: `${agent_world_js_1.NS}:option.active`,
        },
        relations: { [`${agent_world_js_1.NS}:relation.party_role_party`]: worker },
    });
    strict_1.default.equal(role.outcome, 'succeeded');
    await admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Ana Ruiz','attended','active') ON CONFLICT DO NOTHING`, [scope.tenant, scope.environment, scope.principal, (0, node_crypto_1.randomBytes)(32)]);
    await admin.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
     VALUES($1,$2,$3,$4,$5,$3)`, [
        scope.tenant,
        scope.environment,
        scope.principal,
        `${agent_world_js_1.NS}:entity.party`,
        worker,
    ]);
}
