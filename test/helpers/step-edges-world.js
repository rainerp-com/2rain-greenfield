"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stepEdgesWorld = stepEdgesWorld;
/**
 * STEPS-1, review round 1: the company the edges of a list are tried in, on
 * the release of `step-edges-fixture.ts`. Ana (the demo manager) presses.
 */
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const step_edges_fixture_js_1 = require("./step-edges-fixture.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const operationId = (local) => `${agent_world_js_1.NS}:operation.custom_${local}`;
const headers = { headers: { cookie: 'northstar-demo-actor=manager' } };
async function stepEdgesWorld(name, 
/** STEPS-2: another installed release, for its own lists. */
release = (0, step_edges_fixture_js_1.stepEdgesRelease)()) {
    const time = await (0, time_clock_world_js_1.timeWorld)(name, release);
    await time.link(time.ana);
    const { world, admin, tenant } = time;
    await admin.query(`CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL);
     INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z');
     CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE
       SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$`);
    const create = async (local, values, links = {}, company = agent_world_js_1.COMPANY) => company === agent_world_js_1.COMPANY
        ? (await world.create(`custom_${local}`, values, links)).recordId
        : (await world.invoke(`custom_${local}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: Object.fromEntries(Object.entries(values).map(([field, value]) => [
                `${agent_world_js_1.NS}:field.custom_${local}_${field}`,
                value,
            ])),
            relations: {},
        })).readBack.recordId;
    const revisionOf = async (local, recordId) => (await world.read(`custom_${local}`, recordId)).revision;
    const press = async (local, action, recordId, more = {}) => world.invoke(`custom_${local}_${action}`, {
        recordId,
        expectedRevision: await revisionOf(local, recordId),
        ...more,
    });
    const stateOf = async (local, recordId) => String((await world.read(`custom_${local}`, recordId)).values[`${agent_world_js_1.NS}:derived_state_field.machine.custom_${local}`])
        .split('_')
        .at(-1);
    /** A visit whose unit is out on it. */
    const visitOut = async (label) => {
        const unit = await world.create('custom_equipment', {
            name: `U-${label}`,
            status: (0, booking_rule_fixture_js_1.statusValue)('ready'),
            zone: 'East',
        });
        const visit = await create('visit', { name: label });
        await admin.query("UPDATE public.booking_test_clock SET instant='2031-03-04T00:00:00Z'");
        const book = async (verb, args) => (await press('visit', `rental_${verb}`, visit, { arguments: args }))
            .capabilityResult;
        const held = await book('hold', {
            resourceId: unit.recordId,
            quantity: '1',
            interval: {
                kind: 'time',
                start: '2031-03-04T09:00',
                end: '2031-03-04T17:00',
            },
        });
        const confirmed = await book('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        await admin.query(`UPDATE public.booking_test_clock SET instant=(SELECT lower(agreed_interval)+interval '1 hour'
         FROM platform.booking_commitments WHERE booking_id=$1)`, [held.bookingId]);
        await book('start', {
            bookingId: held.bookingId,
            bookingRevision: confirmed.revision,
        });
        return { visit, bookingId: held.bookingId };
    };
    const booking = async (bookingId) => (await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [bookingId])).rows[0].state;
    const job = (label, crew = 'Ada') => create('job', { name: label, ...(crew === null ? {} : { crew }) });
    let client;
    /** A work order with one line of each amount. */
    const order = async (label, jobId, amounts = ['120']) => {
        // A client belongs to every company, so it is made without one.
        client ??= world
            .invoke('custom_client_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: {},
            values: { [`${agent_world_js_1.NS}:field.custom_client_name`]: 'Acme' },
        })
            .then((made) => made.readBack.recordId);
        const id = await create('work_order', { name: label, currency: 'CAD', po_number: 'PO-1' }, { client: await client, job: jobId });
        const lines = [];
        for (const [at, amount] of amounts.entries())
            lines.push(await create('work_order_lines', {
                line_number: String(at + 1),
                part: `${label} ${String(at + 1)}`,
                amount,
                done_on: '2026-01-05',
            }, { parent: id }));
        return { id, lines };
    };
    const review = (host, action, recordId, company = agent_world_js_1.COMPANY) => world.runtime.entry.run(headers, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), operationId(`${host}_action_${action}`), recordId, company));
    const confirm = async (host, action, prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => {
        try {
            const result = await world.runtime.entry.run(headers, (view) => world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: operationId(`${host}_action_${action}`),
                input: prepared.input ?? null,
                idempotencyKey,
                confirmationGrant: prepared.grant ?? null,
            }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
            return { outcome: 'done', result };
        }
        catch (error) {
            const { code, details, cause } = error;
            return {
                outcome: `${String(code)}${details?.reason ? `:${details.reason}` : ''}`,
                why: `${error.message} ${cause?.message ?? ''}`,
            };
        }
    };
    /** Reviewed and confirmed at once. */
    const doBoth = async (host, action, recordId) => {
        const prepared = await review(host, action, recordId);
        return prepared.grant
            ? confirm(host, action, prepared)
            : {
                outcome: 'no yes is offered',
                why: JSON.stringify(prepared.review),
                result: undefined,
            };
    };
    const count = async (sql, args = []) => Number((await admin.query(sql, [...args])).rows[0].n);
    /** Every row of the tables a review might write, counted. */
    const written = async () => {
        const tables = (await admin.query(`SELECT format('%I.%I',n.nspname,c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE c.relkind='r' AND n.nspname IN ('platform','north_star_module') ORDER BY 1`)).rows;
        const { rows } = await admin.query(tables
            .map(({ name }) => `SELECT '${name}' AS name, count(*)::text AS n FROM ${name}`)
            .join(' UNION ALL '));
        return Object.fromEntries(rows.map(({ name, n }) => [name, n]));
    };
    /** The moves that were named for automations: [action, record], in order. */
    const moved = async (records) => (await admin.query(`SELECT o.record_id::text AS record, o.request_id::text AS request,
                EXISTS (SELECT FROM platform.record_creation_batches b
                         WHERE (b.tenant_id,b.environment_id,b.writer_xid,b.request_id,b.action_id)
                             = (o.tenant_id,o.environment_id,o.writer_xid,o.request_id,o.action_id)) AS sealed
           FROM platform.record_creation_occurrences o
          WHERE o.tenant_id=$1 AND o.kind='transitioned' AND o.record_id=ANY($2::uuid[])
          ORDER BY o.record_id`, [tenant, [...records]])).rows;
    /** How many live invoice lines the lines of one order are on. */
    const billed = (lines) => count(`SELECT count(*) AS n FROM platform.open_item_supplied_lines s
        WHERE s.sources->0->>'recordId' = ANY($1::text[])`, [[...lines]]);
    return {
        time,
        world,
        admin,
        tenant,
        create,
        press,
        stateOf,
        revisionOf,
        visitOut,
        booking,
        job,
        order,
        review,
        confirm,
        doBoth,
        count,
        written,
        moved,
        billed,
    };
}
