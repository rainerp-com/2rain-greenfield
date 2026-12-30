"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.at = exports.UNDO = exports.REPORT = void 0;
exports.lostRelease = lostRelease;
exports.lostWorld = lostWorld;
exports.lostOver = lostOver;
/**
 * LOST-UNIT-1B: the company of `lost-unit-design.ts` opened on PostgreSQL: with
 * its books, one unit at 9,400.00 in stock, and prices of 25.00 an hour, 100.00
 * a day, 400.00 a week, 1,000.00 a month and 25.00 for a delivery.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const arrange_js_1 = require("../agent/arrange.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const builder_stock_books_js_1 = require("./builder-stock-books.js");
const ledger_closed_through_fixture_js_1 = require("./ledger-closed-through-fixture.js");
const inventory_valuation_fixture_js_1 = require("./inventory-valuation-fixture.js");
const says_steps_js_1 = require("./says-steps.js");
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const lost_unit_design_js_2 = require("./lost-unit-design.js");
const RENTAL = three_in_one_setup_js_1.TYPES.rental;
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
exports.REPORT = (0, booking_edges_world_js_1.op)(`${RENTAL}_action_report_lost`);
exports.UNDO = (0, booking_edges_world_js_1.op)(`${RENTAL}_action_undo_report_lost`);
/** A wall time some days from today, as the company counts its days: another
 * day than elsewhere for some hours of each. */
const at = (days, time = '09:00') => {
    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Edmonton',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
    const day = new Date(Date.parse(`${today}T00:00Z`) + days * 86_400_000);
    return `${day.toISOString().slice(0, 10)}T${time}`;
};
exports.at = at;
function lostRelease(options = {}) {
    const company = (0, lost_unit_design_js_1.composeLost)(options.steps ??
        (options.says ? says_steps_js_1.SAYS_STEPS : undefined) ??
        (options.ahead
            ? lost_unit_design_js_2.LOST_AHEAD_STEPS
            : options.dates
                ? lost_unit_design_js_2.LOST_DATES_STEPS
                : options.bare
                    ? lost_unit_design_js_2.LOST_BARE_STEPS
                    : options.undoLeft
                        ? lost_unit_design_js_2.LOST_STEPS.slice(0, -1)
                        : options.told
                            ? lost_unit_design_js_2.LOST_TOLD_STEPS
                            : options.taxed
                                ? lost_unit_design_js_2.LOST_TAXED_STEPS
                                : lost_unit_design_js_2.LOST_STEPS));
    return {
        company,
        release: (0, booking_edges_world_js_1.edgesRelease)(options.more?.(company.authored) ?? [], undefined, (authored) => Object.assign(authored, (0, builder_stock_books_js_1.withReceiptBooks)(authored)), company),
    };
}
async function lostWorld(name, options = {}) {
    const { company, release } = lostRelease(options);
    const { world } = await (0, booking_edges_world_js_1.edgesWorld)(name, release);
    return lostOver(world, { company, options });
}
/** The same over a world that stands; `made`: what it was set up with. */
async function lostOver(world, { company, options = {}, made, }) {
    const w = { world, ...(0, booking_edges_world_js_1.edgesOver)(world) };
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    admin.on('error', () => undefined);
    const scope = (await admin.query('SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers LIMIT 1')).rows[0];
    const scoped = async (sql, args) => {
        const client = await admin.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [scope.t, scope.e]);
            const result = await client.query(sql, [...args]);
            await client.query('COMMIT');
            return result;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    const account = async (code) => (await admin.query('SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2', [agent_world_js_1.COMPANY, code])).rows[0].id;
    /** FIXTURE: a hire of weeks is told in one test, so stock may be written down
     * as late as that. A release opens only on its own 7 days. */
    const backdate = async (days) => {
        const wide = await admin.connect();
        await wide.query('SET session_replication_role=replica');
        await wide.query('UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=$1', [days]);
        await wide.query('RESET session_replication_role');
        wide.release();
    };
    await backdate(90);
    const set = await w.setting(made ? `S${(0, node_crypto_1.randomUUID)().slice(0, 6)}` : 'LOST');
    let uncosted = made?.uncosted;
    if (!made) {
        await scoped('SELECT north_star_internal.ledger_provision_company($1)', [
            agent_world_js_1.COMPANY,
        ]);
        await scoped("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [agent_world_js_1.COMPANY]);
        for (const [code, role] of [
            ['1050', 'undeposited_funds'],
            ['1100', 'receivable'],
            ['1200', 'inventory_asset'],
            ['2150', 'accrued_liability'],
            ['4000', 'revenue'],
            ['5000', 'cost_of_sales'],
        ])
            await scoped('SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),$2,$3,$2,true)', [agent_world_js_1.COMPANY, code, `northstar.ledger:role.${role}`]);
        const slipsOf = (type) => company.authored.operations
            .map((one) => one.lineStock)
            .find((one) => one?.host
            .entity === `${agent_world_js_1.NS}:entity.${type}`);
        const slipOps = [
            slipsOf(RENTAL),
            ...(options.says ? [slipsOf(three_in_one_setup_js_1.TYPES.job)] : []),
        ];
        if (options.bare) {
            // One item whose cost nobody knows; the books would not take it.
            uncosted = (await w.setting('UNKNOWN')).item;
            await (0, arrange_js_1.openingStock)(world, uncosted, set.kept, '1');
        }
        else {
            const enrolled = await (0, builder_stock_books_js_1.enrolBuilderBooks)(admin, [scope.t, scope.e, agent_world_js_1.COMPANY], false, 'receipt', {
                asset: await account('1200'),
                clearing: await account('2150'),
                expense: await account('5000'),
            });
            for (const { slip, return: back } of slipOps) {
                await enrolled.enable(slip.issueOperation);
                await enrolled.enable(back.returnOperation);
            }
        }
    }
    const make = { ...set, ...made };
    const revision = async (type, recordId) => (await world.read(type, recordId)).revision;
    const receive = (costs, item = make.item) => (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item,
        location: make.kept,
        customer: make.customer,
        scope: agent_world_js_1.COMPANY,
        invoke: world.invoke,
        create: (local, values, relations) => world.create(local, values, relations),
    }, {
        costs,
        effectiveAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    });
    if (!made) {
        // Prices, published once from an order made for it.
        const { recordId: priced } = await make.rental('Prices', (0, exports.at)(1), (0, exports.at)(2));
        for (const plan of company.authored.billingPlans) {
            await world.invoke(`${RENTAL}_update`, {
                recordId: priced,
                expectedRevision: await revision(RENTAL, priced),
                patch: {
                    [plan.bindings.termsFieldId]: JSON.stringify({
                        schemaVersion: 'northstar.billing-rate-table/v1',
                        version: `prices ${plan.id}`,
                        currency: 'CAD',
                        selector: { kind: 'base' },
                        planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                        effectiveFrom: '2020-01-01T00:00:00.000Z',
                        values: plan.id.startsWith('Time')
                            ? options.dates
                                ? { price: '100.00' }
                                : {
                                    day: options.day ?? '100.00',
                                    week: '400.00',
                                    ...(!options.bare &&
                                        !options.daily && { hour: '25.00', month: '1000.00' }),
                                }
                            : { price: plan.id === 'Rent ahead' ? '900.00' : '25.00' },
                    }),
                },
            });
            await world.invoke(plan.bindings.publishOperationId.split('.').at(-1), {
                recordId: priced,
                expectedRevision: await revision(RENTAL, priced),
            });
        }
        await admin.query("SET session_replication_role=replica; UPDATE platform.billing_rate_tables SET published_at='2026-01-02'; RESET session_replication_role");
    }
    const table = async (type) => {
        const { rows } = await admin.query(`SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
          jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') ent
        WHERE ent->>'entityId'=$1 LIMIT 1`, [`${agent_world_js_1.NS}:entity.${type}`]);
        return `north_star_module.${pg_1.default.escapeIdentifier(rows[0].name)}`;
    };
    /** The booking of an order in one of its roles, the live one first. */
    const booking = async (rental, role = 'unit') => (await admin.query(`SELECT f.booking_id::text AS id,f.state,f.revision FROM platform.booking_commitments f
           JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE o.record_id=$1 AND f.slot_id=$2 ORDER BY f.state='cancelled',upper(f.agreed_interval) DESC LIMIT 1`, [rental, `${agent_world_js_1.NS}:slot.${RENTAL}_${role}`])).rows[0];
    const press = async (rental, verb, args) => world.invoke(`${RENTAL}_unit_${verb}`, {
        recordId: rental,
        expectedRevision: await revision(RENTAL, rental),
        arguments: args,
    });
    /** Hand over or Return, reviewed first, now or at a stated moment. */
    const moveUnit = async (rental, verb, effectiveAt) => {
        const b = await booking(rental);
        const reviewed = options.bare
            ? undefined
            : await world.runtime.entry.run(as('manager'), (view) => world.runtime.operationGateway.previewUnitStock(view, (0, booking_edges_world_js_1.op)(`${RENTAL}_unit_${verb}`), rental, b.id, agent_world_js_1.COMPANY));
        return press(rental, verb, {
            bookingId: b.id,
            bookingRevision: b.revision,
            reason: effectiveAt ? 'Written down late.' : null,
            ...(effectiveAt && { effectiveAt }),
            ...reviewed?.arguments,
        });
    };
    const unit = async (label, price = '11300', more = {}) => {
        const { recordId } = await world.create(three_in_one_setup_js_1.TYPES.unit, { name: label, ...(price === null ? {} : { replacement_price: price }) }, {
            stock_item: make.item,
            kept_at: make.kept,
            out_at: make.out,
            ...more,
        });
        return recordId;
    };
    /** FIXTURE: `run` with the booking engine's clock some days back. */
    const daysBack = async (days, run) => {
        const { rows } = await admin.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql");
        await admin.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp()-interval '${String(days)} days' $$`);
        try {
            return await run();
        }
        finally {
            await admin.query(rows[0].sql);
        }
    };
    const instant = async (civil) => (await admin.query(`SELECT ($1::timestamp AT TIME ZONE time_zone) AS at FROM platform.inventory_tenant_calendars LIMIT 1`, [civil])).rows[0].at.toISOString();
    /** A hire of `unit` that went out at a wall time some days ago. */
    const out = async (label, unitId, daysAgo, until = 5, currency = 'CAD', 
    /** Another booking of the unit, made before this one went out. */
    next, wall = '09:00', 
    /** Fields of the order that are filled before it is agreed. */
    fields = {}, 
    /** What else is done to the order before that. */
    before) => {
        const [starts, ends] = [(0, exports.at)(-daysAgo, wall), (0, exports.at)(until, wall)];
        const rental = await w.agreedRental({
            ...make,
            rental: async (name, from, to) => {
                const made = await make.rental(name, from, to, {
                    customer: make.customer,
                });
                const patch = {
                    ...fields,
                    ...(currency === 'CAD' ? {} : { currency }),
                };
                if (Object.keys(patch).length)
                    await world.invoke(`${RENTAL}_update`, {
                        recordId: made.recordId,
                        expectedRevision: made.revision,
                        patch: Object.fromEntries(Object.entries(patch).map(([name, value]) => [
                            `${agent_world_js_1.NS}:field.${RENTAL}_${name}`,
                            value,
                        ])),
                    });
                await before?.(made.recordId);
                return world.read(RENTAL, made.recordId);
            },
        }, label, starts, ends);
        await daysBack(daysAgo + 1, async () => {
            await w.book(rental, unitId, starts, ends);
            if (next)
                await w.book(next.rental, unitId, (0, exports.at)(next.from), (0, exports.at)(next.until));
        });
        // With another booking waiting it was written down on the day itself.
        if (next)
            await daysBack(daysAgo - 0.5, () => moveUnit(rental, 'start'));
        else
            await moveUnit(rental, 'start', await instant(starts));
        return rental;
    };
    const day = (days) => (0, exports.at)(days).slice(0, 10);
    const review = (operationId, recordId, given, actor = 'manager', company = agent_world_js_1.COMPANY) => world.runtime.entry.run(as(actor), (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), operationId, recordId, company, given));
    const confirm = (operationId, reviewed, idempotencyKey = (0, node_crypto_1.randomUUID)(), actor = 'manager') => world.runtime.entry.run(as(actor), (view) => world.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.input ?? null,
        idempotencyKey,
        confirmationGrant: reviewed.grant ?? null,
    }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
    const lostOn = (date) => ({
        [`${agent_world_js_1.NS}:field.${RENTAL}_lost_on`]: date,
    });
    /** Every word a review says, its refusal included. */
    const said = (reviewed) => {
        const lines = reviewed.review.actionLines ?? [];
        return [
            ...lines.flatMap((line) => [
                ...(line.notes ?? []),
                line.figures?.summary ?? '',
                ...(line.figures?.rows.map((row) => row.join(' | ')) ?? []),
                line.outcome === 'run'
                    ? ''
                    : `${line.outcome}: ${(0, plain_refusals_js_1.plainRefusalSentence)(line.refusal) ?? String(line.refusal?.message)}`,
            ]),
            String(reviewed.review.stopped?.message ?? ''),
        ]
            .filter(Boolean)
            .join('\n');
    };
    const report = async (rental, date, key) => {
        const reviewed = await review(exports.REPORT, rental, lostOn(date));
        strict_1.default.ok(reviewed.grant, said(reviewed));
        const done = await confirm(exports.REPORT, reviewed, key);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done).slice(0, 900));
        return reviewed;
    };
    const undo = async (rental, key) => {
        const reviewed = await review(exports.UNDO, rental);
        strict_1.default.ok(reviewed.grant, said(reviewed));
        const done = await confirm(exports.UNDO, reviewed, key);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done).slice(0, 900));
        return reviewed;
    };
    /** A posting button, reviewed and pressed. */
    const post = async (type, recordId, verb = 'issue') => {
        const operationId = (0, booking_edges_world_js_1.op)(`${type}_action_${verb}`);
        const shown = await world.runtime.entry.run(as('manager'), (view) => world.runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY));
        const done = await confirm(operationId, {
            input: shown.review.input,
            grant: shown.grant,
        });
        strict_1.default.equal(done.outcome, 'succeeded');
    };
    /** Another unit goes out in its place, some days ago at 09:00. */
    const exchange = async (rental, unitId, daysAgo) => {
        const b = await booking(rental);
        return press(rental, 'exchange', {
            bookingId: b.id,
            bookingRevision: b.revision,
            replacementResourceId: unitId,
            effectiveAt: await instant((0, exports.at)(-daysAgo)),
            reason: 'Written down late.',
        });
    };
    /** A document date on a draft invoice, which the books need. */
    const date = async (invoice) => world.invoke(`${three_in_one_setup_js_1.TYPES.invoice}_update`, {
        recordId: invoice,
        expectedRevision: await revision(three_in_one_setup_js_1.TYPES.invoice, invoice),
        patch: { [`${agent_world_js_1.NS}:field.${three_in_one_setup_js_1.TYPES.invoice}_document_date`]: day(0) },
    });
    /** A second unit booked by the order, in its role of a spare. */
    const spare = async (rental, unitId, start, end, 
    /** Or the one that nobody hands over. */
    role = 'spare') => {
        const pressed = async (verb, args) => (await world.invoke(`${RENTAL}_${role}_${verb}`, {
            recordId: rental,
            expectedRevision: await revision(RENTAL, rental),
            arguments: args,
        })).capabilityResult;
        const held = await pressed('hold', {
            resourceId: unitId,
            quantity: '1',
            interval: { kind: 'time', start, end },
        });
        await pressed('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        /** It goes out, or comes back, at a wall time that is past. */
        return async (verb, civil) => {
            const b = await booking(rental, role);
            await pressed(verb, {
                bookingId: b.id,
                bookingRevision: b.revision,
                reason: 'Written down late.',
                effectiveAt: await instant(civil),
            });
        };
    };
    /** Which units the live bookings of a record have that are lost. */
    const marked = async (recordId) => {
        const { bookings, lapsed } = await live(recordId);
        return [...bookings, ...(lapsed ?? [])].flatMap(({ unitLost, resourceId }) => (unitLost ? [resourceId] : []));
    };
    const live = (recordId) => world.runtime.entry.run(as('manager'), async (view) => {
        const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${agent_world_js_1.NS}:query.${RENTAL}_bookings`);
        const { records } = await world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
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
        return booking_binding_schema_js_1.BookingOwnerLiveSchema.parse(Object.values(records[0].values).find((value) => !!value && typeof value === 'object' && 'bookings' in value));
    });
    const numberOf = async (type, recordId) => String((await world.read(type, recordId)).values[`${agent_world_js_1.NS}:field.${type}_number`]);
    const newItem = async (sku = `SKU-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`) => (await w.setting(sku)).item;
    const generate = async (rental) => world.invoke(`${RENTAL}_billing_generate`, {
        recordId: rental,
        expectedRevision: await revision(RENTAL, rental),
    });
    /** Money received and used on an invoice. */
    const pay = async (invoice, amount) => {
        const { recordId } = await world.create(three_in_one_setup_js_1.TYPES.payment, { name: 'Paid', currency: 'CAD', document_date: day(0), amount }, { customer: make.customer });
        await post(three_in_one_setup_js_1.TYPES.payment, recordId);
        const applicationId = (0, node_crypto_1.randomUUID)();
        await world.invoke('custom_customer_payment_uses_create', {
            recordId,
            expectedRevision: await revision(three_in_one_setup_js_1.TYPES.payment, recordId),
            arguments: { lines: [{ applicationId, target: invoice, amount }] },
        });
        return {
            number: await numberOf(three_in_one_setup_js_1.TYPES.payment, recordId),
            release: async () => world.invoke('custom_customer_payment_uses_archive', {
                recordId,
                expectedRevision: await revision(three_in_one_setup_js_1.TYPES.payment, recordId),
                arguments: { applicationIds: [applicationId] },
            }),
        };
    };
    /** A credit note of one line of an invoice, issued. */
    const credit = async (invoice, line, amount) => {
        const { recordId } = await world.create(three_in_one_setup_js_1.TYPES.credit, { name: 'Less', currency: 'CAD', document_date: day(0) }, { customer: make.customer, invoice });
        await world.create(`${three_in_one_setup_js_1.TYPES.credit}_lines`, { line_number: '1', amount }, { parent: recordId, invoice_line: line });
        await post(three_in_one_setup_js_1.TYPES.credit, recordId);
        return recordId;
    };
    /** An issued credit used on an invoice, some time after it was given. */
    const useCredit = async (recordId, invoice, amount) => world.invoke('custom_credit_uses_create', {
        recordId,
        expectedRevision: await revision(three_in_one_setup_js_1.TYPES.credit, recordId),
        arguments: {
            lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target: invoice, amount }],
        },
    });
    /** The live invoices that are not among those known: each with its lines. */
    const bills = async (known = new Set()) => {
        const column = (name) => pg_1.default.escapeIdentifier((0, storage_js_1.physicalNameFor)('column', `${agent_world_js_1.NS}:${name}${name.startsWith('relation.') ? '/target-record-id' : ''}`));
        const type = three_in_one_setup_js_1.TYPES.invoice;
        const { rows } = await admin.query(`SELECT h.record_id::text AS id,h.${column(`field.${type}_number`)} AS number,
              regexp_replace(h.${column(`derived_state_field.machine.${type}`)},'^.*_','') AS state,
              h.${column(`field.${type}_total`)}::text AS total,
              (SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.record_id,'amount',l.${column(`field.${type}_lines_amount`)}::text,'note',to_jsonb(l)::text)
                  ORDER BY l.${column(`field.${type}_lines_amount`)} DESC),'[]') FROM ${await table(`${type}_lines`)} l
                WHERE l.${column(`relation.${type}_lines_parent`)}=h.record_id AND l.archived_at IS NULL) AS lines
         FROM ${await table(type)} h WHERE h.archived_at IS NULL ORDER BY h.${column(`field.${type}_number`)} NULLS LAST`);
        return rows.filter(({ id }) => !known.has(id));
    };
    /** Every journal entry by its number, with its lines by account. */
    const journal = async () => (await admin.query(`SELECT x.entry_number::int AS n,x.reason_code AS reason,x.accounting_date::text AS day,
                array_agg(a.account_code||' '||l.side||' '||l.amount ORDER BY a.account_code,l.side,l.amount) AS lines
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON a.account_id=l.account_id
          GROUP BY 1,2,3 ORDER BY 1`)).rows;
    /** How many of the unit's item stock counts at home and out. */
    const stock = async (item = make.item) => Object.fromEntries(await Promise.all([
        ['home', make.kept],
        ['out', make.out],
    ].map(async ([place, location]) => [
        place,
        Number((await admin.query('SELECT coalesce(sum(quantity_delta),0)::text AS n FROM platform.inventory_movement_facts WHERE item_id=$1 AND location_id=$2', [item, location])).rows[0].n),
    ])));
    return {
        ...w,
        admin,
        make,
        receive,
        unit,
        out,
        day,
        booking,
        moveUnit,
        press,
        review,
        confirm,
        lostOn,
        said,
        report,
        undo,
        bills,
        generate,
        marked,
        backdate,
        uncosted: uncosted ?? '',
        /** The company's books are closed through this day. */
        closed: (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(admin, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [agent_world_js_1.COMPANY, through]),
        exchange,
        daysBack,
        instant,
        spare,
        date,
        live,
        numberOf,
        newItem,
        pay,
        credit,
        useCredit,
        post,
        journal,
        stock,
        table,
        revision,
        account,
        scoped,
        company: agent_world_js_1.COMPANY,
        close: async () => {
            await admin.end();
            await world.close();
        },
    };
}
