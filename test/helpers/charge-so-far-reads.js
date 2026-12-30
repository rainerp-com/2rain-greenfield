"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cents = exports.buyer = exports.QUOTE = void 0;
exports.cellsOf = cellsOf;
exports.chargeReads = chargeReads;
exports.permissionGrant = permissionGrant;
exports.chargeRentals = chargeRentals;
exports.chargePages = chargePages;
/** RUNNING-CHARGE-2: the reads its PostgreSQL scenarios share. */
const strict_1 = __importDefault(require("node:assert/strict"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_fixture_js_1 = require("./billing-drafts-fixture.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const role_binding_fixture_js_1 = require("./role-binding-fixture.js");
const NS = 'northstar.app:';
exports.QUOTE = `${NS}query.custom_agreement_billing_quote`;
exports.buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const cents = (amount) => BigInt(amount.replace('.', ''));
exports.cents = cents;
/** The cells of one page, or a failure that prints what came back. */
function cellsOf(read) {
    strict_1.default.equal(read.status, 'read', JSON.stringify(read));
    return read.status === 'read' ? read.cells : {};
}
function chargeReads(w) {
    const agreements = w.physical(role_binding_fixture_js_1.AGREEMENT).table;
    const read = async (recordIds, company = agent_world_js_1.COMPANY) => {
        const { rows } = await w.pool.query(`SELECT record_id::text AS id, revision::int AS revision FROM ${agreements} WHERE record_id = ANY($1::uuid[])`, [recordIds]);
        const revisions = new Map(rows.map((row) => [row.id, row.revision]));
        const { runtime } = w.world;
        return runtime.entry.run(exports.buyer, (view) => runtime.chargesSoFar.read(view, {
            quoteQueryId: exports.QUOTE,
            records: recordIds.map((recordId) => ({
                recordId,
                revision: revisions.get(recordId) ?? 1,
            })),
            company,
        }));
    };
    return {
        read,
        /** One record's charge so far, as a person who may see it reads it. */
        async charge(recordId) {
            const cell = cellsOf(await read([recordId]))[recordId];
            strict_1.default.ok(cell?.status === 'charge', JSON.stringify(cell));
            return cell;
        },
        drafted: async (service) => (await service.lines()).reduce((sum, line) => sum + (0, exports.cents)(line.amount), 0n),
    };
}
/** Take a permission from the everyday role, or give it back. */
async function permissionGrant(w, permission, revoked) {
    const changed = await w.pool.query(`UPDATE platform.current_policy_permission_grants g
        SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
       FROM platform.current_policy_roles r
      WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
        AND r.role_key = 'local-demo-full-release'
        AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`, [w.tenant, w.environment, `${NS}permission.${permission}`]);
    strict_1.default.equal(changed.rowCount, 1, permission);
}
const HOUR = 3_600_000;
/** Rentals of the possession fixture, with Booking's clock held by the test. */
async function chargeRentals(w) {
    await w.pool.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
    await w.pool.query('INSERT INTO public.booking_test_clock VALUES (now())');
    await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
    const clock = async (days, offset = 0) => {
        const value = (0, billing_drafts_world_js_1.civil)(days, true);
        await w.pool.query("UPDATE public.booking_test_clock SET instant = ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond'", [value.civil, value.zone, offset]);
    };
    const day = (days) => (0, billing_drafts_world_js_1.civil)(days, true).civil;
    // Agreed for five days from `ago` days ago, back after `held` days.
    return async (name, held, ago = 20) => {
        const s = await w.service(name, undefined, {
            starts: -ago,
            ends: 5 - ago,
            midnight: true,
        });
        const unit = await s.equipment();
        await clock(-ago, -HOUR);
        const hold = await s.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: { kind: 'time', start: day(-ago), end: day(5 - ago) },
        });
        const confirmed = await s.book('confirm', {
            bookingId: hold.bookingId,
            bookingRevision: hold.revision,
        });
        const start = async () => {
            await clock(-ago);
            return s.book('start', {
                bookingId: confirmed.bookingId,
                bookingRevision: confirmed.revision,
                reason: null,
            });
        };
        const back = async (out) => {
            await clock(held - ago);
            return s.book('return', {
                bookingId: out.bookingId,
                bookingRevision: out.revision,
                reason: null,
            });
        };
        return { s, start, back };
    };
}
/** The pages a person opens, over HTTP. */
async function chargePages(w) {
    const { runtime } = w.world;
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
        chargesSoFar: runtime.chargesSoFar,
        queryGateway: runtime.queryGateway,
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
    });
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const address = server.address();
    strict_1.default.ok(address && typeof address === 'object');
    const get = async (parameters) => {
        const url = new URL(`http://127.0.0.1:${String(address.port)}`);
        for (const [key, value] of Object.entries(parameters))
            url.searchParams.set(key, value);
        const response = await fetch(url, { headers: exports.buyer.headers });
        const html = await response.text();
        strict_1.default.equal(response.status, 200, html.slice(0, 800));
        return html;
    };
    return {
        /** Where the pages are served, for a test that opens them in a browser. */
        baseUrl: `http://127.0.0.1:${String(address.port)}`,
        list: (page = '1') => get({
            surface: billing_drafts_fixture_js_1.AGREEMENT_LIST,
            view: billing_drafts_fixture_js_1.CHARGE_VIEW,
            page,
            [`${NS}parameter.custom_agreement_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }),
        record: (recordId) => get({
            surface: `${NS}surface.custom_agreement_detail`,
            record: recordId,
            [`${NS}parameter.custom_agreement_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }),
        close: () => new Promise((resolve) => server.close(resolve)),
    };
}
