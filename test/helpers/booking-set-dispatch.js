"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setDay = void 0;
exports.withSetDispatch = withSetDispatch;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_release_js_1 = require("./booking-release.js");
const postgres_js_1 = require("./postgres.js");
const business_calendar_seed_js_1 = require("./business-calendar-seed.js");
const dispatch_definition_js_1 = require("./dispatch-definition.js");
const resource_rows_fixture_js_1 = require("./resource-rows-fixture.js");
exports.setDay = '2030-11-05';
const manager = { cookie: 'northstar-demo-actor=manager' };
async function withSetDispatch(chain, units, owners, run) {
    const base = (0, resource_rows_fixture_js_1.readBase)();
    const applied = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? null : applied).slice(0, 400));
    const authored = applied.authored;
    authored.package = base.package;
    const envelope = (0, dispatch_definition_js_1.dispatchRelease)(authored);
    await (0, booking_release_js_1.withBookingApplication)(envelope, async ({ app, databaseUrl }) => {
        const admin = new pg_1.default.Pool({ connectionString: databaseUrl });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            compiledApplication: envelope,
            tenantSlug: 'booking-serving',
        });
        try {
            await run(await fixture(app, databaseUrl, admin, opened.service, units, owners));
        }
        finally {
            await opened.close?.();
            await admin.end();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function fixture(app, databaseUrl, admin, service, units, owners) {
    const { tenantId, environmentId } = app.runtime.identity;
    await (0, business_calendar_seed_js_1.seedBusinessCalendar)(admin, {
        tenantId,
        timeZone: 'UTC',
        boundary: '00:00',
    });
    const calendarId = (0, node_crypto_1.randomUUID)();
    await admin.query('INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)', [calendarId, tenantId, environmentId, agent_world_js_1.COMPANY]);
    await admin.query("INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','UTC','00:00')", [tenantId, calendarId]);
    const world = (0, agent_world_js_1.worldOver)(app.runtime, 'booking-serving', databaseUrl, 'booking-serving');
    const unitIds = {};
    for (const [type, name, values] of units) {
        const recordId = (0, node_crypto_1.randomUUID)();
        const created = await world.invoke(type + '_create', {
            recordId,
            values: { [`${resource_rows_fixture_js_1.NS}:field.${type}_name`]: name, ...values },
            relations: {},
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        unitIds[name] = recordId;
    }
    const ownerIds = {};
    for (const name of owners)
        ownerIds[name] = (await world.create('custom_delivery_work_order', { name })).recordId;
    const recordSurface = `${resource_rows_fixture_js_1.NS}:surface.custom_delivery_work_order_detail`;
    const recordUrl = (owner) => app.runtime.entry.run({ headers: manager }, (view) => {
        const record = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceId === recordSurface);
        return new URL((0, component_registry_js_1.surfaceHref)(record, ownerIds[owner], false, {
            view,
            legalEntitySelection: [agent_world_js_1.COMPANY],
        }), app.baseUrl);
    });
    const page = async (owner) => {
        const res = await fetch(await recordUrl(owner), { headers: manager });
        strict_1.default.equal(res.status, 200);
        return res.text();
    };
    const post = async (owner, fields) => {
        const url = await recordUrl(owner);
        const res = await fetch(url, {
            method: 'POST',
            headers: { ...manager, origin: url.origin },
            body: new URLSearchParams(fields),
        });
        const html = await res.text();
        return { status: res.status, html };
    };
    const decode = (value) => value
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&amp;', '&');
    /** Review the Task with these fields, then approve what was reviewed. */
    const approve = async (owner, fields) => {
        const reviewed = await post(owner, { ...fields, review: 'yes' });
        strict_1.default.equal(reviewed.status, 200, reviewed.html.slice(-1600));
        const form = /<form method="post">((?:(?!<form)[\s\S])*?)<button>Approve [^<]*<\/button><\/form>/u.exec(reviewed.html);
        strict_1.default.ok(form, 'no approval form: ' + reviewed.html.slice(-1600));
        const submitted = Object.fromEntries([
            ...form[1].matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
        ].map((m) => [m[1], decode(m[2])]));
        return post(owner, submitted);
    };
    const button = (operationId) => '<button name="bookingSet" value="' + operationId + '">';
    /** The set's groups on an owner record: group ID to member states. */
    const groups = async (owner) => {
        const rows = (await admin.query('SELECT c.group_id,c.state FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=$1 AND c.group_id IS NOT NULL ORDER BY c.slot_id', [ownerIds[owner]])).rows;
        const out = new Map();
        for (const r of rows)
            out.set(r.group_id, [...(out.get(r.group_id) ?? []), r.state]);
        return out;
    };
    /** Draft, approve and activate one change through Customize. */
    const publish = async (change) => {
        const draft = await service.draft(change, 'declarativeEditor');
        strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft).slice(0, 600));
        const patchId = draft.patchId;
        await service.approve(patchId);
        const activation = await service.activate(patchId);
        strict_1.default.equal(activation.status, 'activated', JSON.stringify(activation));
        return patchId;
    };
    return {
        app,
        admin,
        world,
        service,
        units: unitIds,
        owners: ownerIds,
        page,
        post,
        approve,
        button,
        groups,
        publish,
    };
}
