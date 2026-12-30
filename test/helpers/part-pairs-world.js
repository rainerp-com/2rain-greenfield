"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.plus = exports.pairsRelease = exports.LIVE_PARTS = void 0;
exports.releaseOf = releaseOf;
exports.pairsReleaseWith = pairsReleaseWith;
exports.hoursWorld = hoursWorld;
exports.secondWayIn = secondWayIn;
exports.priceAfterAgreed = priceAfterAgreed;
exports.partPairsWorld = partPairsWorld;
exports.worldOn = worldOn;
/**
 * PAIRS-1, step 3: the company of `part-pairs-company.ts` with the parts that
 * touch money, stock and bookings on one installed release. Each action below
 * is pressed on one order (or its job), says exactly what it adds to the
 * figures, and takes it back. Two that work together add up.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const posting_entrances_js_1 = require("../../packages/canonical-model/src/posting-entrances.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const builder_stock_books_js_1 = require("./builder-stock-books.js");
const inventory_valuation_fixture_js_1 = require("./inventory-valuation-fixture.js");
const part_pairs_company_js_1 = require("./part-pairs-company.js");
const part_pairs_run_js_1 = require("./part-pairs-run.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const LINES = `${part_pairs_company_js_1.ORDER}_lines`;
/** Every part of the installed release, in the order an owner adds them. */
exports.LIVE_PARTS = [
    'stage.plain',
    'cost.order',
    'stock.cost',
    'books.bill',
    'raise.bill',
    'booking.tracked',
    'booking.stock',
    'time.job',
    'raise.once',
    'owed.payment',
    'calc.amount',
    'calc.total',
    'books.order',
    'price.once',
    'owed.credit',
    'step.unit',
    'raise.billTime',
];
function releaseOf(ids) {
    const tried = (0, part_pairs_run_js_1.tryParts)(ids.map(part_pairs_run_js_1.partOf));
    strict_1.default.equal(tried.stage, 'worked', `${tried.at ?? ''}: ${tried.said ?? ''}`);
    return releaseFrom(tried.authored);
}
function releaseFrom(design) {
    // The built-in receipt also books its cost, as a company in stock
    // accounting needs.
    const authored = (0, builder_stock_books_js_1.withReceiptBooks)(design);
    authored.package = (0, part_pairs_company_js_1.shipped)().package;
    return {
        authored,
        release: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)),
    };
}
const pairsRelease = () => releaseOf(exports.LIVE_PARTS);
exports.pairsRelease = pairsRelease;
/** LINK-SET-LATER S3: the same company, and changes made after its parts. */
function pairsReleaseWith(more, parts = []) {
    const tried = (0, part_pairs_run_js_1.tryParts)([...exports.LIVE_PARTS, ...parts].map(part_pairs_run_js_1.partOf));
    strict_1.default.equal(tried.stage, 'worked', `${tried.at ?? ''}: ${tried.said ?? ''}`);
    const applied = (0, apply_js_1.applyCustomizationPatches)(tried.authored, more);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return releaseFrom(applied.authored);
}
/**
 * One unit and two records that may book it, an order and a job, in a company
 * whose units are booked from Monday to Friday, 08:00 to 17:00. `book` answers
 * 'booked' or the refusal's code.
 */
async function hoursWorld(name, parts) {
    const time = await (0, time_clock_world_js_1.timeWorld)(name, releaseOf(parts).release);
    const { world } = time;
    const made = async (kind, values) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await world.invoke(`${kind}_create`, {
            recordId,
            values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                `${agent_world_js_1.NS}:field.${kind}_${key}`,
                value,
            ])),
            relations: {},
        });
        return recordId;
    };
    const place = (code, label) => made('location', {
        code,
        name: label,
        type: `${agent_world_js_1.NS}:option.warehouse`,
    });
    const customer = await made('party', { name: 'Customer', number: 'C-PAIRS' });
    const [yard, out] = [
        await place('P-YARD', 'Yard'),
        await place('P-OUT', 'Out'),
    ];
    const item = await made('item', {
        sku: 'P-UNIT',
        name: 'Unit',
        description: null,
        base_unit: 'EA',
        price_cad: '25',
    });
    const unit = (await world.create(part_pairs_company_js_1.UNIT, { name: 'Unit one', places: '1' }, { stock_item: item, kept_at: yard, out_at: out })).recordId;
    const at = (day) => ({
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${day}T09:00`,
        zone: 'America/Edmonton',
    });
    const hosts = {
        order: async () => (await world.create(part_pairs_company_js_1.ORDER, {
            name: 'Order',
            currency: 'CAD',
            day: '2031-03-02',
            fee: '7',
            priority: `${agent_world_js_1.NS}:option.${part_pairs_company_js_1.ORDER}_priority_normal`,
            starts_at: at('2031-03-02'),
            ends_at: at('2031-03-03'),
        }, { customer })).recordId,
        job: async () => (await world.create(part_pairs_company_js_1.JOB, { name: 'Job', currency: 'CAD' }, { customer }))
            .recordId,
    };
    const book = async (from, start, end) => {
        const [local, role] = from === 'order' ? [part_pairs_company_js_1.ORDER, 'unit'] : [part_pairs_company_js_1.JOB, 'helper'];
        const recordId = await hosts[from]();
        try {
            const result = await world.invoke(`${local}_${role}_hold`, {
                recordId,
                expectedRevision: (await world.read(local, recordId)).revision,
                arguments: {
                    resourceId: unit,
                    quantity: '1',
                    interval: { kind: 'time', start, end },
                },
            });
            return result.outcome === 'succeeded' ? 'booked' : result.outcome;
        }
        catch (error) {
            return said(error);
        }
    };
    return { book };
}
/** The price an order carries for a plan of one release, ready to publish. */
const proposalOf = (authored, id, amount) => {
    const plan = billing_js_1.BillingPlanSchema.parse(authored.billingPlans.find((p) => p.id === id));
    return JSON.stringify({
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'a',
        currency: 'CAD',
        selector: { kind: 'base' },
        planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
        effectiveFrom: '2020-01-01T00:00:00.000Z',
        values: { [plan.slots[0].id]: amount },
    });
};
const said = (error) => {
    const { code, details } = error;
    return [code, details?.reason, error.message]
        .filter(Boolean)
        .join(' ');
};
const moment = (day) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${day}T09:00`,
    zone: 'America/Edmonton',
});
/** One order on a small release, and a press on it. */
async function orderOn(name, release, more = {}) {
    const time = await (0, time_clock_world_js_1.timeWorld)(name, release);
    const { world } = time;
    const customer = (0, node_crypto_1.randomUUID)();
    await world.invoke('party_create', {
        recordId: customer,
        values: {
            [`${agent_world_js_1.NS}:field.party_name`]: 'Customer',
            [`${agent_world_js_1.NS}:field.party_number`]: 'C-PAIRS',
        },
        relations: {},
    });
    const { recordId } = await world.create(part_pairs_company_js_1.ORDER, {
        name: 'Order',
        currency: 'CAD',
        day: '2026-03-02',
        fee: '7',
        priority: `${agent_world_js_1.NS}:option.${part_pairs_company_js_1.ORDER}_priority_normal`,
        starts_at: moment('2026-03-02'),
        ends_at: moment('2026-03-03'),
        ...more,
    }, { customer });
    const press = async (action) => {
        try {
            const { outcome } = await world.invoke(`${part_pairs_company_js_1.ORDER}_${action}`, {
                recordId,
                expectedRevision: (await world.read(part_pairs_company_js_1.ORDER, recordId)).revision,
            });
            return outcome;
        }
        catch (error) {
            return said(error);
        }
    };
    const stage = async () => String((await world.read(part_pairs_company_js_1.ORDER, recordId)).values[`${agent_world_js_1.NS}:derived_state_field.machine.${part_pairs_company_js_1.ORDER}`]).slice(`${agent_world_js_1.NS}:state.${part_pairs_company_js_1.ORDER}_`.length);
    return { ...time, recordId, press, stage };
}
/**
 * An app from before JOB-RIGHT-1: an order posts its fee when it is agreed, and
 * a second action into the same stage was accepted. Such a design is applied
 * again as it was recorded. What the action says and does, and how many
 * journal entries there are.
 */
async function secondWayIn(name) {
    const { authored: before } = (0, part_pairs_run_js_1.tryParts)(['stage.plain', 'books.order'].map(part_pairs_run_js_1.partOf));
    const applied = (0, apply_js_1.applyCustomizationPatches)(before, [SECOND_WAY], undefined, false, undefined, undefined, undefined, true);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const on = await orderOn(name, releaseFrom(applied.authored).release);
    const entries = async () => (await on.admin.query('SELECT FROM platform.ledger_entries WHERE tenant_id=$1 AND record_id=$2', [on.tenant, on.recordId])).rowCount;
    const says = (action) => on.run('manager', (view) => Promise.resolve((0, posting_entrances_js_1.unpostedMoveSentence)(view.projections.query.payload, view.projections.operation.payload, `${agent_world_js_1.NS}:operation.${part_pairs_company_js_1.ORDER}_action_${action}`)));
    return {
        says: await says('agree_by_phone'),
        agreeSays: await says('agree'),
        phone: await on.press('action_agree_by_phone'),
        stage: await on.stage(),
        entries: await entries(),
        reopen: await on.press('action_reopen'),
        after: await on.stage(),
    };
}
const SECOND_WAY = {
    kind: 'extendLifecycle',
    entity: `${agent_world_js_1.NS}:entity.${part_pairs_company_js_1.ORDER}`,
    states: [],
    transitions: [{ label: 'Agree by phone', from: 'Draft', to: 'Agreed' }],
};
/**
 * The fee of an order published from the order after it was agreed, on a
 * release whose stages came before or after the price rule: 'succeeded', or
 * the refusal.
 */
async function priceAfterAgreed(name, parts) {
    const { authored, release } = releaseOf(parts);
    const on = await orderOn(name, release, {
        delivery_fee_billing_proposal: proposalOf(authored, 'Delivery fee', '25'),
    });
    strict_1.default.equal(await on.press('action_agree'), 'succeeded');
    strict_1.default.equal(await on.stage(), 'agreed');
    return on.press('delivery_fee_billing_publish');
}
const plus = (one, other) => {
    const all = {};
    for (const key of new Set([...Object.keys(one), ...Object.keys(other)])) {
        // Cents, so that no figure is compared in binary fractions.
        const sum = (Math.round((one[key] ?? 0) * 100) +
            Math.round((other[key] ?? 0) * 100)) /
            100;
        if (sum)
            all[key] = sum;
    }
    return all;
};
exports.plus = plus;
async function partPairsWorld(name) {
    const { authored, release } = (0, exports.pairsRelease)();
    return worldOn(authored, await (0, time_clock_world_js_1.timeWorld)(name, release));
}
async function worldOn(authored, time) {
    await time.link(time.ana);
    const { world, admin, tenant, environment } = time;
    const at = [tenant, environment];
    const plan = JSON.parse((await admin.query(`SELECT convert_from(blob.canonical_bytes,'UTF8') AS plan
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
          WHERE p.tenant_id=$1 AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'`, [tenant])).rows[0].plan);
    const entityOf = (local) => plan.entities.find((e) => e.entityId === `${agent_world_js_1.NS}:entity.${local}`);
    const table = (local) => `north_star_module."${entityOf(local).physicalTableName}"`;
    const column = (local, fieldId) => `"${entityOf(local).columns.find((c) => c.canonicalFieldId === fieldId).physicalName}"`;
    const relation = (local) => `"${plan.relations.find((r) => r.relationId === `${agent_world_js_1.NS}:relation.${local}`).relationColumn.physicalName}"`;
    const stage = (local) => column(local, `${agent_world_js_1.NS}:derived_state_field.machine.${local}`);
    const one = async (sql, args) => {
        const { rows } = await admin.query(sql, [...args]);
        return rows.map(({ id }) => id);
    };
    const revision = async (local, id) => Number((await admin.query(`SELECT revision::text FROM ${table(local)} WHERE record_id=$1`, [id])).rows[0].revision);
    const press = async (local, action, recordId, more = {}) => {
        const made = await world.invoke(`${local}_${action}`, {
            recordId,
            expectedRevision: await revision(local, recordId),
            ...more,
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return made;
    };
    const person = (0, time_clock_world_js_1.headers)('manager');
    const { entry, operationGateway, operationMediation } = world.runtime;
    /** What a person reads before Confirm, and the Confirm. */
    const confirm = async (local, recordId) => {
        const operationId = `${agent_world_js_1.NS}:operation.${local}`;
        const { review, grant } = await entry.run(person, (view) => operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY));
        await entry.run(person, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            confirmationGrant: grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, operationMediation.issueInvocation(view, 'UI')));
        return review;
    };
    const plain = async (local, action, id) => {
        await press(local, `action_${action}`, id);
    };
    /** An action that does a step on a linked record: read, then confirmed. */
    const move = async (local, action, recordId) => {
        const operationId = `${agent_world_js_1.NS}:operation.${local}_action_${action}`;
        const prepared = await entry.run(person, (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY));
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared));
        await entry.run(person, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: prepared.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: prepared.grant ?? null,
        }, operationMediation.issueInvocation(view, 'UI')));
    };
    // ---- The company: books, stock at cost, one price ------------------------
    await admin.query(`INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01') ON CONFLICT DO NOTHING`, [...at, agent_world_js_1.COMPANY]);
    await admin.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [...at, agent_world_js_1.COMPANY]);
    const accounts = {};
    for (const [code, role] of [
        ['1000', 'undeposited_funds'],
        ['1100', 'receivable'],
        ['1200', 'inventory_asset'],
        ['1300', 'prepaid_expense'],
        ['2150', 'accrued_liability'],
        ['4000', 'revenue'],
        ['5000', 'cost_of_sales'],
        ['6000', 'expense'],
    ]) {
        const [there] = await one('SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2', [agent_world_js_1.COMPANY, code]);
        accounts[role] = there ?? (0, node_crypto_1.randomUUID)();
        if (!there)
            await admin.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)', [...at, agent_world_js_1.COMPANY, accounts[role], code, `northstar.ledger:role.${role}`]);
    }
    await admin.query('INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [...at, agent_world_js_1.COMPANY]);
    // The owner names the two accounts an order's own posting uses.
    for (const role of ['expense', 'prepaid_expense'])
        await admin.query('INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [...at, agent_world_js_1.COMPANY, `northstar.ledger:role.${role}`, accounts[role]]);
    const master = async (kind, values) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await world.invoke(`${kind}_create`, {
            recordId,
            values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                `${agent_world_js_1.NS}:field.${kind}_${key}`,
                value,
            ])),
            relations: {},
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return recordId;
    };
    const place = (label) => master('location', {
        code: `L-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        name: label,
        type: `${agent_world_js_1.NS}:option.warehouse`,
    });
    const item = (label) => master('item', {
        sku: `I-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        name: label,
        description: null,
        base_unit: 'EA',
        price_cad: '25',
    });
    const party = () => master('party', {
        name: `Customer ${(0, node_crypto_1.randomUUID)().slice(0, 6)}`,
        number: `C-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
    });
    const shelf = await place('Shelf');
    const part = await item('Part');
    const books = await (0, builder_stock_books_js_1.enrolBuilderBooks)(admin, [tenant, environment, agent_world_js_1.COMPANY], false, 'receipt', {
        asset: accounts.inventory_asset,
        clearing: accounts.accrued_liability,
        expense: accounts.cost_of_sales,
    });
    await books.enable(`${agent_world_js_1.NS}:operation.${LINES}_stock_slip_take`);
    await books.enable(`${agent_world_js_1.NS}:operation.${LINES}_stock_return_put_back`);
    /** Received at these prices, ten each. */
    const receive = async (what, where, costs) => (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item: what,
        location: where,
        customer: await party(),
        scope: agent_world_js_1.COMPANY,
        invoke: world.invoke,
        create: (local, values, relations) => world.create(local, values, relations),
    }, { costs });
    // Every part leaves the shelf at 10.00.
    for (let lot = 0; lot < 1; lot += 1)
        await receive(part, shelf, ['5', '15']);
    // The company's own day: by UTC a bill of the evening is dated tomorrow.
    const day = (shift = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton' }).format(new Date(Date.now() + shift * 86_400_000));
    const civil = (shift) => ({
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${day(shift)}T09:00`,
        zone: 'America/Edmonton',
    });
    const order = async (customer, more = {}) => {
        const id = (await world.create(part_pairs_company_js_1.ORDER, {
            name: `Order ${(0, node_crypto_1.randomUUID)().slice(0, 6)}`,
            currency: 'CAD',
            day: day(),
            fee: '7',
            priority: `${agent_world_js_1.NS}:option.${part_pairs_company_js_1.ORDER}_priority_normal`,
            starts_at: civil(-3),
            ends_at: civil(-1),
            ...more,
        }, { customer })).recordId;
        return id;
    };
    const holder = await order(await party(), {
        delivery_fee_billing_proposal: proposalOf(authored, 'Delivery fee', '25'),
    });
    await press(part_pairs_company_js_1.ORDER, 'delivery_fee_billing_publish', holder);
    // ---- What a person reads of all of it ------------------------------------
    const figures = async (on) => {
        const out = {};
        for (const { role, net } of (await admin.query(`SELECT replace(l.role_id,'northstar.ledger:role.','') AS role,
                (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::text AS net
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
          WHERE x.tenant_id=$1 GROUP BY 1`, [tenant])).rows)
            out[role] = Number(net);
        const balance = 'posted_stock_balance';
        const cell = (local) => column(balance, `${agent_world_js_1.NS}:field.${balance}_${local}`);
        const onHand = async (of, where) => Number((await admin.query(`SELECT coalesce(sum(${cell('posted_quantity')}),0)::text AS n FROM ${table(balance)}
              WHERE ${cell('item_id')}::text=$1 AND ${cell('location_id')}::text=$2`, [of, where])).rows[0].n);
        out['parts on the shelf'] = await onHand(part, shelf);
        out['unit in the yard'] = await onHand(on.unitItem, on.yard);
        out['unit out'] = await onHand(on.unitItem, on.out);
        const count = async (sql, args) => (await one(`SELECT 'x' AS id FROM ${sql}`, args)).length;
        out['orders agreed'] = await count(`${table(part_pairs_company_js_1.ORDER)} WHERE record_id=$1 AND ${stage(part_pairs_company_js_1.ORDER)} LIKE '%_agreed'`, [on.order]);
        out['units in repair'] = await count(`${table(part_pairs_company_js_1.UNIT)} WHERE record_id=$1 AND ${stage(part_pairs_company_js_1.UNIT)} LIKE '%_in_repair'`, [on.unit]);
        out['units booked out'] = await count(`platform.booking_commitments WHERE booking_id=$1 AND state='inUse'`, [on.memory.get('booking') ?? null]);
        out['jobs of the order'] = await count(`${table(part_pairs_company_js_1.JOB)} WHERE ${relation(`${part_pairs_company_js_1.JOB}_order`)}=$1 AND archived_at IS NULL`, [on.order]);
        out['open on bills'] =
            Math.round(100 *
                Number((await admin.query(`SELECT coalesce(sum(${column(part_pairs_company_js_1.BILL, `${agent_world_js_1.NS}:field.${part_pairs_company_js_1.BILL}_balance`)}),0)::text AS n FROM ${table(part_pairs_company_js_1.BILL)}
                  WHERE ${relation(`${part_pairs_company_js_1.BILL}_customer`)}=$1 AND ${stage(part_pairs_company_js_1.BILL)} NOT LIKE '%_void' AND ${stage(part_pairs_company_js_1.BILL)} NOT LIKE '%_draft'`, [on.customer])).rows[0].n)) / 100;
        // What the order's page adds up from its lines.
        const { values } = await world.read(part_pairs_company_js_1.ORDER, on.order);
        out['lines total'] = Number(values[`${agent_world_js_1.NS}:field.${part_pairs_company_js_1.ORDER}_lines_total`]);
        return (0, exports.plus)(out, {});
    };
    /** One customer, one order with two lines, its job, a unit in the yard. */
    const start = async () => {
        const customer = await party();
        const id = await order(customer);
        for (const [index, [quantity, price]] of [
            ['2', '9.1'],
            ['1', '3.33'],
        ].entries())
            await world.create(LINES, {
                line_number: String(index + 1),
                description: `Line ${String(index + 1)}`,
                quantity: quantity,
                unit: 'EA',
                price: price,
            }, { parent: id, product: part, take_from: shelf });
        const yard = await place('Yard');
        const outside = await place('Out');
        const unitItem = await item('Unit');
        const unit = (await world.create(part_pairs_company_js_1.UNIT, { name: `U-${(0, node_crypto_1.randomUUID)().slice(0, 6)}`, places: '1' }, { stock_item: unitItem, kept_at: yard, out_at: outside })).recordId;
        await receive(unitItem, yard, ['100']);
        const job = (await world.create(part_pairs_company_js_1.JOB, {
            name: 'Job',
            currency: 'CAD',
            rate: '30',
            day: day(),
        }, { customer, unit })).recordId;
        return {
            order: id,
            job,
            unit,
            unitItem,
            yard,
            out: outside,
            customer,
            memory: new Map(),
        };
    };
    /** The one bill of a customer that waits, dated and issued. */
    const issueDraft = async (customer) => {
        const drafts = await one(`SELECT record_id::text AS id FROM ${table(part_pairs_company_js_1.BILL)} WHERE ${relation(`${part_pairs_company_js_1.BILL}_customer`)}=$1
          AND archived_at IS NULL AND ${stage(part_pairs_company_js_1.BILL)} LIKE '%_draft'`, [customer]);
        strict_1.default.equal(drafts.length, 1, 'one bill waits');
        await press(part_pairs_company_js_1.BILL, 'update', drafts[0], {
            patch: { [`${agent_world_js_1.NS}:field.${part_pairs_company_js_1.BILL}_document_date`]: day() },
        });
        await confirm(`${part_pairs_company_js_1.BILL}_action_issue`, drafts[0]);
        return drafts[0];
    };
    const voids = async (local, id) => {
        await press(local, 'action_void', id, { arguments: {} });
    };
    /** A bill by hand of one line, issued. */
    const byHand = async (customer, amount) => {
        const id = (await world.create(part_pairs_company_js_1.BILL, { name: 'By hand', currency: 'CAD', document_date: day() }, { customer })).recordId;
        await world.create(`${part_pairs_company_js_1.BILL}_lines`, { line_number: '1', what: 'Work', amount }, { parent: id });
        await confirm(`${part_pairs_company_js_1.BILL}_action_issue`, id);
        return id;
    };
    const owed = (amount) => ({
        receivable: amount,
        revenue: -amount,
        'open on bills': amount,
    });
    const PAYMENT = 'custom_payments';
    const CREDIT = 'custom_credit_notes';
    const used = async (verb, payment, given) => {
        const made = await world.invoke(`custom_payment_uses_${verb}`, {
            recordId: payment,
            expectedRevision: await revision(PAYMENT, payment),
            arguments: given,
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    };
    let clocked = Date.now() - 20 * 86_400_000;
    /** The slip or return that a button prepares, by what was there before. */
    const prepared = async (local, prepare) => {
        const ready = () => one(`SELECT record_id::text AS id FROM ${table(local)} WHERE archived_at IS NULL AND ${stage(local)} LIKE '%_ready'`, []);
        const before = await ready();
        await prepare();
        const made = (await ready()).filter((id) => !before.includes(id));
        strict_1.default.equal(made.length, 1, `one ${local} is prepared`);
        return made[0];
    };
    const actions = [
        {
            id: 'bill',
            parts: ['raise.bill', 'books.bill'],
            touches: ['money'],
            // 2 x 9.10 and 1 x 3.33
            adds: owed(21.53),
            async press(on) {
                await press(part_pairs_company_js_1.ORDER, 'bills_generate', on.order);
                on.memory.set('bill', await issueDraft(on.customer));
            },
            undo: (on) => voids(part_pairs_company_js_1.BILL, on.memory.get('bill')),
        },
        {
            id: 'take',
            parts: ['stock.cost'],
            touches: ['stock', 'money'],
            adds: {
                'parts on the shelf': -3,
                inventory_asset: -30,
                cost_of_sales: 30,
            },
            async press(on) {
                const slip = `${LINES}_stock_slip`;
                const id = await prepared(slip, () => world.invoke(`${LINES}_stock_draft_take`, { recordId: on.order }));
                await confirm(`${slip}_take`, id);
                on.memory.set('slip', id);
            },
            async undo(on) {
                const back = `${LINES}_stock_return`;
                const id = await prepared(back, () => world.invoke(`${LINES}_stock_draft_put_back`, {
                    recordId: on.memory.get('slip'),
                }));
                await confirm(`${back}_put_back`, id);
            },
        },
        {
            id: 'handOver',
            parts: ['booking.tracked', 'booking.stock'],
            touches: ['booking', 'stock'],
            adds: { 'unit in the yard': -1, 'unit out': 1, 'units booked out': 1 },
            async press(on) {
                const book = async (verb, args) => {
                    const reviewed = verb === 'start'
                        ? await entry.run(person, (view) => operationGateway.previewUnitStock(view, `${agent_world_js_1.NS}:operation.${part_pairs_company_js_1.ORDER}_unit_start`, on.order, String(args.bookingId), agent_world_js_1.COMPANY))
                        : null;
                    return (await press(part_pairs_company_js_1.ORDER, `unit_${verb}`, on.order, {
                        arguments: { ...args, ...reviewed?.arguments },
                    })).capabilityResult;
                };
                const held = await book('hold', {
                    resourceId: on.unit,
                    quantity: '1',
                    interval: { kind: 'now', end: `${day(2)}T09:00` },
                });
                const sure = await book('confirm', {
                    bookingId: held.bookingId,
                    bookingRevision: held.revision,
                });
                const gone = await book('start', {
                    bookingId: held.bookingId,
                    bookingRevision: sure.revision,
                    reason: null,
                });
                on.memory.set('booking', held.bookingId);
                on.memory.set('bookingRevision', String(gone.revision));
            },
            async undo(on) {
                const bookingId = on.memory.get('booking');
                const reviewed = await entry.run(person, (view) => operationGateway.previewUnitStock(view, `${agent_world_js_1.NS}:operation.${part_pairs_company_js_1.ORDER}_unit_return`, on.order, bookingId, agent_world_js_1.COMPANY));
                await press(part_pairs_company_js_1.ORDER, 'unit_return', on.order, {
                    arguments: {
                        bookingId,
                        bookingRevision: Number(on.memory.get('bookingRevision')),
                        reason: null,
                        ...reviewed?.arguments,
                    },
                });
            },
        },
        {
            id: 'agree',
            parts: ['stage.plain', 'books.order'],
            touches: ['money'],
            adds: { expense: 7, prepaid_expense: -7, 'orders agreed': 1 },
            press: (on) => plain(part_pairs_company_js_1.ORDER, 'agree', on.order),
            undo: (on) => plain(part_pairs_company_js_1.ORDER, 'reopen', on.order),
        },
        {
            id: 'makeJob',
            parts: ['raise.once'],
            touches: ['record'],
            adds: { 'jobs of the order': 1 },
            press: async (on) => {
                await press(part_pairs_company_js_1.ORDER, 'jobs_generate', on.order);
            },
            async undo(on) {
                const [made] = await one(`SELECT record_id::text AS id FROM ${table(part_pairs_company_js_1.JOB)} WHERE ${relation(`${part_pairs_company_js_1.JOB}_order`)}=$1 AND archived_at IS NULL`, [on.order]);
                await press(part_pairs_company_js_1.JOB, 'archive', made);
            },
        },
        {
            id: 'repair',
            parts: ['step.unit'],
            touches: ['booking'],
            adds: { 'units in repair': 1 },
            press: (on) => move(part_pairs_company_js_1.JOB, 'start', on.job),
            async undo(on) {
                await plain(part_pairs_company_js_1.UNIT, 'back_in_service', on.unit);
                await plain(part_pairs_company_js_1.JOB, 'put_back', on.job);
            },
        },
        {
            id: 'fee',
            parts: ['price.once'],
            touches: ['money'],
            adds: owed(25),
            async press(on) {
                await press(part_pairs_company_js_1.ORDER, 'billing_generate', on.order);
                on.memory.set('fee', await issueDraft(on.customer));
            },
            undo: (on) => voids(part_pairs_company_js_1.BILL, on.memory.get('fee')),
        },
        {
            id: 'pay',
            parts: ['owed.payment'],
            touches: ['money'],
            // A bill by hand of 40.00, paid in full.
            adds: { undeposited_funds: 40, revenue: -40 },
            async press(on) {
                const bill = await byHand(on.customer, '40');
                on.memory.set('paid', bill);
                const payment = (await world.create(PAYMENT, {
                    name: 'Payment',
                    currency: 'CAD',
                    amount: '40',
                    document_date: day(),
                }, { customer: on.customer })).recordId;
                await confirm(`${PAYMENT}_action_issue`, payment);
                const applicationId = (0, node_crypto_1.randomUUID)();
                await used('create', payment, {
                    lines: [{ applicationId, target: bill, amount: '40.00' }],
                });
                on.memory.set('payment', payment);
                on.memory.set('use', applicationId);
            },
            async undo(on) {
                const payment = on.memory.get('payment');
                await used('archive', payment, {
                    applicationIds: [on.memory.get('use')],
                });
                await voids(PAYMENT, payment);
                await voids(part_pairs_company_js_1.BILL, on.memory.get('paid'));
            },
        },
        {
            id: 'billTime',
            parts: ['time.job', 'raise.billTime'],
            touches: ['money'],
            // Two hours at 30.00
            adds: owed(60),
            async press(on) {
                // Each stretch lies after the one before it.
                clocked += 3 * 3_600_000;
                const from = clocked;
                await time.clock(new Date(from).toISOString());
                const opened = await time.clockIn(time.ana, part_pairs_company_js_1.JOB, on.job);
                await time.clock(new Date(from + 2 * 3_600_000).toISOString());
                await time.clockOut(time.ana, part_pairs_company_js_1.JOB, on.job, String(opened.entryId), Number(opened.entryRevision ?? 1));
                await time.clock(null);
                await press(part_pairs_company_js_1.JOB, 'bills_time_generate', on.job);
                on.memory.set('time', await issueDraft(on.customer));
            },
            undo: (on) => voids(part_pairs_company_js_1.BILL, on.memory.get('time')),
        },
        {
            id: 'credit',
            parts: ['owed.credit'],
            touches: ['money'],
            // A bill by hand of 50.00, half of it credited.
            adds: { receivable: 25, revenue: -25, 'open on bills': 50 },
            async press(on) {
                const bill = await byHand(on.customer, '50');
                on.memory.set('credited', bill);
                const [line] = await one(`SELECT record_id::text AS id FROM ${table(`${part_pairs_company_js_1.BILL}_lines`)} WHERE ${relation(`${part_pairs_company_js_1.BILL}_lines_parent`)}=$1`, [bill]);
                const note = (await world.create(CREDIT, { name: 'Credit', currency: 'CAD', document_date: day() }, { customer: on.customer, invoice: bill })).recordId;
                await world.create(`${CREDIT}_lines`, { line_number: '1', item: 'Back', amount: '25' }, { parent: note, invoice_line: line });
                await confirm(`${CREDIT}_action_issue`, note);
                on.memory.set('note', note);
            },
            async undo(on) {
                await voids(CREDIT, on.memory.get('note'));
                await voids(part_pairs_company_js_1.BILL, on.memory.get('credited'));
            },
        },
    ];
    return {
        time,
        world,
        admin,
        start,
        figures,
        actions,
        table,
        relation,
        issueDraft,
        press,
    };
}
