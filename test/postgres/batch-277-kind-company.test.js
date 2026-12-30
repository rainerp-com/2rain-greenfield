"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-727 (estimate 490 s)
/**
 * BATCH-277, the join review: two companies share a kind, and each has things
 * of its own that are its stock. What North asks for by kind is no word on
 * South's list of the day, and South's stock goes out as before; what South
 * asks for itself is said there, and stops a transfer. Beside it, machines of a
 * lot that is past its day: what the count calls free can be handed over.
 * Machines are a test case only.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const lost_of_several_steps_js_1 = require("../helpers/lost-of-several-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const verb = (name) => `${several_units_js_1.UNIT}_pump_kind_${name}`;
/** The same company, but every company uses the same kinds. */
const SHARED_KINDS = batch_277_kind_steps_js_1.LOST_AND_MOVED.map((step) => step.name === 'Kinds'
    ? {
        name: step.name,
        draft: () => ({
            kind: 'addRecordType',
            label: 'Kinds',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }),
    }
    : step);
(0, node_test_1.default)('BATCH-277: a kind two companies share, on the list of one of them', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-277-kind-company', SHARED_KINDS, async (w) => {
    await w.clock('2027-06-10T07:00');
    const s = await (0, several_units_js_1.severalUnits)(w, '3');
    const northId = await w.create('legal_entity', {
        name: 'North',
        code: 'NORTH',
        is_default: false,
        status: `${proof_world_js_1.N}option.legal_entity_status_active`,
    });
    const south = w.world;
    const north = (0, agent_world_js_1.worldOver)(w.app.runtime, south.databaseName, '', undefined, northId);
    const kind = (0, node_crypto_1.randomUUID)();
    await w.press(`${several_units_js_1.KIND}_create`, {
        recordId: kind,
        values: { [(0, proof_world_js_1.field)(`${several_units_js_1.KIND}_name`)]: 'Small' },
    });
    const yard = await w.create('location', {
        code: 'NYARD',
        name: 'North yard',
        type: `${proof_world_js_1.N}option.warehouse`,
    });
    // FIXTURE: a release sets the rules of posting stock for its own first
    // company; the second takes the same ones.
    const rules = await w.pool.connect();
    try {
        await rules.query('SET session_replication_role=replica');
        const { rowCount } = await rules.query(`INSERT INTO platform.inventory_posting_configurations
           SELECT (jsonb_populate_record(c, jsonb_build_object('legal_entity_id',$1::text))).*
             FROM platform.inventory_posting_configurations c WHERE c.legal_entity_id=$2`, [northId, agent_world_js_1.COMPANY]);
        strict_1.default.equal(rowCount, 1);
    }
    finally {
        await rules.query('RESET session_replication_role');
        rules.release();
    }
    await (0, arrange_js_1.openingStock)(north, s.item, yard, '1');
    const fourth = (await north.create(several_units_js_1.PUMP, { name: 'P-4' }, { stock_item: s.item, kept_at: yard, out_at: s.out })).recordId;
    for (const pump of [...s.pumps, fourth])
        await w.press(verb('add'), {
            recordId: kind,
            expectedRevision: 1,
            arguments: { resourceId: pump, reason: 'Our count', asNow: true },
        });
    /** An agreed line of this company, and what it asks for by kind. */
    const lineOf = async (of, customer) => {
        const order = (await of.create(several_units_js_1.ORDER, { name: customer, currency: 'CAD' }, { customer: await w.party(customer) })).recordId;
        const line = (await of.create(several_units_js_1.UNIT, {
            line_number: '1',
            what: 'Unit 1',
            starts_at: (0, proof_world_js_1.when)(kind_count_world_js_1.FROM),
            ends_at: (0, proof_world_js_1.when)(kind_count_world_js_1.TO),
        }, { parent: order })).recordId;
        const press = async (operation, args) => (0, billing_drafts_world_js_1.outcome)(of.invoke(operation, {
            recordId: line,
            expectedRevision: (await of.read(several_units_js_1.UNIT, line)).revision,
            ...(args && { arguments: args }),
        }));
        strict_1.default.equal(await press(`${several_units_js_1.UNIT}_action_agree`), 'succeeded');
        const booked = async () => {
            const { rows } = await w.pool.query(`SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (owner_key)
              WHERE o.record_id=$1 AND f.slot_id=$2 AND f.state IN ('hold','confirmed')`, [line, kind_count_steps_js_1.BY_KIND]);
            return {
                bookingId: rows[0].id,
                bookingRevision: Number(rows[0].revision),
            };
        };
        return {
            hold: (quantity) => press(verb('hold'), {
                resourceId: kind,
                quantity,
                interval: { kind: 'time', start: kind_count_world_js_1.FROM, end: kind_count_world_js_1.TO },
            }),
            confirm: async () => press(verb('confirm'), await booked()),
            cancel: async () => press(verb('cancel'), { ...(await booked()), reason: null }),
        };
    };
    const { runtime } = w.app;
    const { tenantId, environmentId } = runtime.identity;
    const scope = { tenantId, environmentId };
    await (0, daily_stock_world_js_1.openDailyStock)(w.pool, scope, ['pickList']);
    await (0, daily_stock_world_js_1.managerIsOwner)({ app: w.app }, w.pool, scope);
    const { dailyStock } = runtime;
    const as = (work) => runtime.entry.run(manager, (view) => work(view));
    for (const said of [
        await as((view) => dailyStock.setPart(view, {
            company: agent_world_js_1.COMPANY,
            part: 'pickList',
            itemId: null,
            on: true,
        })),
        await as((view) => dailyStock.sheet.setSource(view, agent_world_js_1.COMPANY, {
            entityId: (0, proof_world_js_1.entity)(several_units_js_1.ORDER),
            stages: [`${proof_world_js_1.N}state.${several_units_js_1.ORDER}_agreed`],
            dayField: null,
            unitPlaces: {},
        }, true)),
    ])
        strict_1.default.equal(said, null);
    const sale = await s.order(await w.party('Sale'));
    await w.create(lost_of_several_steps_js_1.LOSS, {
        line_number: '1',
        what: 'One pump',
        quantity: '1',
        unit: 'EA',
        charge: '10',
    }, { parent: sale.id, product: s.item, location: s.depot });
    await sale.move('agree');
    const goods = async () => {
        const read = await as((view) => dailyStock.sheet.sheet(view, agent_world_js_1.COMPANY, {
            from: kind_count_world_js_1.FROM.slice(0, 10),
            to: kind_count_world_js_1.FROM.slice(0, 10),
            undated: true,
        }));
        strict_1.default.ok(!('withheld' in read), JSON.stringify(read));
        return read.groups.flatMap((group) => group.items.map((item) => [item.what, item.needed, item.there]));
    };
    /** One piece of South's stock leaves its depot. */
    let refusedFor;
    const goes = () => (0, billing_drafts_world_js_1.outcome)((async () => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const stamp = new Date().toISOString();
        await south.create('inventory_transaction', {
            actor_id: 'batch-277',
            recorded_at: stamp,
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${proof_world_js_1.N}option.inventory_transaction_state_draft`,
            effective_at: stamp,
            reason_code: 'MOVE',
            reason_narrative: 'Lent out',
            type: `${proof_world_js_1.N}option.inventory_transaction_type_transfer`,
        }, {}, recordId);
        await south.create('inventory_transaction_line', {
            from_location_id: s.depot,
            to_location_id: s.out,
            item_id: s.item,
            line_number: '1',
            quantity: '1',
            unit_id: 'EA',
        }, { transaction: recordId });
        return south
            .invoke('inventory_transaction_post', {
            recordId,
            expectedRevision: await w.revision('inventory_transaction', recordId),
        })
            .catch((error) => {
            refusedFor = error.details?.asked;
            throw error;
        });
    })());
    const [plain] = (await goods());
    await t.test('North asks: South reads nothing, and its goods go', async () => {
        const birk = await lineOf(north, 'Birk');
        strict_1.default.equal(await birk.hold('1'), 'succeeded');
        strict_1.default.equal(await birk.confirm(), 'succeeded');
        strict_1.default.deepEqual(await goods(), [plain]);
        strict_1.default.doesNotMatch(plain[0], /asked for by kind/u);
        strict_1.default.equal(await goes(), 'succeeded');
        strict_1.default.equal(await s.pieces(), '2/1');
    });
    await t.test('South asks itself: it is said, and the goods stay', async () => {
        const alder = await lineOf(south, 'Alder');
        strict_1.default.equal(await alder.hold('2'), 'succeeded');
        strict_1.default.equal(await alder.confirm(), 'succeeded');
        strict_1.default.deepEqual(await goods(), [
            [
                `${plain[0]}, some are asked for by kind, so Take may be refused`,
                '1',
                '2',
            ],
        ]);
        strict_1.default.match(await goes(), /asks for things of this kind without saying which ones/u);
        // Two of its own, and not the one that North asks for as well.
        strict_1.default.equal(refusedFor, '2');
        strict_1.default.equal(await s.pieces(), '2/1');
        strict_1.default.equal(await alder.cancel(), 'succeeded');
        strict_1.default.equal((await goods())[0][0], plain[0]);
    });
}));
(0, node_test_1.default)('BATCH-277: machines of a lot that is past its day', { timeout: 900_000 }, () => (0, proof_world_js_1.withProofWorld)('batch-277-kind-lot', (0, kind_count_steps_js_1.KIND_STEPS)('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await (0, kind_count_world_js_1.kindYard)(w, '', { numbered: 'lot', stocked: '3' });
    const { tenantId, environmentId } = w.app.runtime.identity;
    const scope = { tenantId, environmentId };
    await (0, daily_stock_world_js_1.openDailyStock)(w.pool, scope, ['lotExpiry']);
    const owner = await (0, daily_stock_world_js_1.managerIsOwner)({ app: w.app }, w.pool, scope);
    // As the owner's own pages write it: followed, ended, never let out.
    const row = [tenantId, environmentId, agent_world_js_1.COMPANY, y.item, owner];
    await w.pool.query(`INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
         VALUES ($1,$2,$3,'lotExpiry',$4,true,$5)`, row);
    await w.pool.query(`INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,principal_id,lot,expires_on)
         VALUES ($1,$2,$3,$4,$5,'L-7','2020-01-31')`, row);
    await w.pool.query(`INSERT INTO platform.stock_lot_rules(tenant_id,environment_id,company_id,refuse_expired,soon_days,principal_id)
         VALUES ($1,$2,$3,true,30,$4)`, [tenantId, environmentId, agent_world_js_1.COMPANY, owner]);
    // The day is about goods that are used up. A machine goes out and comes
    // home, so all three are free, and all three can be handed over.
    strict_1.default.equal(await y.free(), 3);
    const alder = await y.lineOf('Alder');
    const birk = await y.lineOf('Birk');
    const cedar = await y.lineOf('Cedar');
    strict_1.default.equal(await alder.asks.hold('1'), 'succeeded');
    strict_1.default.equal(await alder.asks.confirm(), 'succeeded');
    strict_1.default.equal(await alder.asks.choose(y.pumps[0]), 'succeeded');
    for (const [one, pump] of [
        [birk, y.pumps[1]],
        [cedar, y.pumps[2]],
    ]) {
        await one.unit.hold(pump);
        await one.unit.confirm();
    }
    strict_1.default.equal(await y.free(), 0);
    await w.clock(kind_count_world_js_1.FROM);
    for (const one of [alder, birk, cedar]) {
        await y.handOver(one.unit.line, 'start');
        strict_1.default.equal((await y.live(one.unit.line, several_units_js_1.SLOT))?.state, 'inUse');
    }
    strict_1.default.equal(await y.pieces(), '0/3');
}));
