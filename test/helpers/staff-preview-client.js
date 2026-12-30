"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.field = void 0;
exports.ownerSession = ownerSession;
exports.sessionFor = sessionFor;
exports.transport = transport;
exports.createMaterial = createMaterial;
exports.createLocation = createLocation;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_https_1 = require("node:https");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
// The separate Playwright journey enrolls and authenticates with a passkey.
// Use the same two TLS listeners and the same protected staff session path here.
async function ownerSession(f) {
    const { pool, realm } = f;
    const { rows } = await pool.query("UPDATE platform.staff_accounts SET status='active' WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Pilot owner' RETURNING principal_id", [realm.tenantId, realm.environmentId]);
    strict_1.default.equal(rows.length, 1);
    return sessionFor(f, rows[0].principal_id);
}
async function sessionFor({ pool, realm }, principal) {
    const handle = (0, staff_protocol_js_1.secret)();
    await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
      identity_digest,application_digest,handoff_deadline,browser_binding)
      VALUES($1,$2,$3,$4,'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$5,$6,now(),$7)`, [
        realm.tenantId,
        realm.environmentId,
        principal,
        (0, node_crypto_1.randomUUID)(),
        (0, staff_protocol_js_1.digest)((0, staff_protocol_js_1.secret)()),
        (0, staff_protocol_js_1.digest)(handle),
        (0, node_crypto_1.randomBytes)(32),
    ]);
    return handle;
}
function transport({ realm, ca }, handle) {
    const url = new URL(realm.erpOrigin);
    return (path, form, headers = {}) => new Promise((resolve, reject) => {
        const call = (0, node_https_1.request)({
            hostname: '127.0.0.1',
            port: url.port,
            servername: url.hostname,
            ca,
            path,
            method: form ? 'POST' : 'GET',
            headers: {
                host: url.host,
                origin: realm.erpOrigin,
                'sec-fetch-site': 'same-origin',
                cookie: '__Host-erp-session=' + handle,
                'content-type': 'application/x-www-form-urlencoded',
                ...headers,
            },
        }, (res) => {
            let html = '';
            res.setEncoding('utf8');
            res.on('data', (part) => {
                html += part;
            });
            res.on('error', reject);
            res.on('end', () => resolve({
                status: res.statusCode,
                html,
                instance: String(res.headers['x-test-instance']),
                ...(res.headers.location
                    ? { location: res.headers.location }
                    : {}),
            }));
        });
        call.on('error', reject);
        call.end(form?.toString());
    });
}
const field = (html, key) => {
    const value = html.match(new RegExp('name="' + key + '" value="([^"]+)"', 'u'))?.[1];
    strict_1.default.ok(value, 'missing Builder field ' + key);
    return value;
};
exports.field = field;
// This fixture starts with a Location but no catalog rows. Create the Item
// using the owner's normal form, including all rendered optional controls.
async function createMaterial(f, handle) {
    const visit = transport(f, handle);
    const path = '/?' + new URLSearchParams({ surface: 'northstar.app:surface.item_form' });
    const opened = await visit(path);
    strict_1.default.equal(opened.status, 200, 'Item form unavailable');
    const html = opened.html.match(/<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u)?.[1];
    strict_1.default.ok(html, 'missing Item creation form');
    const recordId = (0, exports.field)(html, 'recordId');
    const form = new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        operationId: (0, exports.field)(html, 'operationId'),
        idempotencyKey: (0, exports.field)(html, 'idempotencyKey'),
        recordId,
        'value:northstar.app:field.item_sku': 'PART-AX19',
        'value:northstar.app:field.item_name': 'Seal kit',
        'value:northstar.app:field.item_base_unit': 'EA',
    });
    for (const match of html.matchAll(/name="empty:([^"]+)" value="nothing"/gu)) {
        const id = match[1];
        form.set('empty:' + id, 'nothing');
        form.set('value:' + id, '');
    }
    const policy = 'northstar.app:field.item_inventory_policy';
    const stocked = 'northstar.app:option.item_inventory_policy_stocked';
    strict_1.default.ok(html.includes(stocked), 'Item form must offer inventory tracking');
    strict_1.default.equal(form.get('empty:' + policy), 'nothing', 'missing optional inventory policy control');
    form.set('value:' + policy, stocked);
    const saved = await visit(path, form);
    strict_1.default.equal(saved.status, 200, 'staff owner could not create the Item');
    strict_1.default.match(saved.html, /Seal kit/u, 'missing Item read-back');
    return recordId;
}
/**
 * OWNER-JOURNEYS-2: a blank company has no location. The seated owner creates
 * the first one on the ordinary Location form (the install seat holds
 * `location_create`); the Builder then opens from that location's page.
 */
async function createLocation(f, handle) {
    const visit = transport(f, handle);
    const path = '/?' +
        new URLSearchParams({ surface: 'northstar.app:surface.location_form' });
    const opened = await visit(path);
    strict_1.default.equal(opened.status, 200, 'Location form unavailable');
    const html = opened.html.match(/<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u)?.[1];
    strict_1.default.ok(html, 'missing Location creation form');
    const recordId = (0, exports.field)(html, 'recordId');
    const form = new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        operationId: (0, exports.field)(html, 'operationId'),
        idempotencyKey: (0, exports.field)(html, 'idempotencyKey'),
        recordId,
    });
    for (const match of html.matchAll(/name="empty:([^"]+)" value="nothing"/gu)) {
        form.set('empty:' + match[1], 'nothing');
        form.set('value:' + match[1], '');
    }
    // OWNER-JOURNEYS-5: the long Type list offers each option by its words.
    const type = 'Warehouse';
    strict_1.default.ok(html.includes('<option value="Warehouse">'), 'Location form must offer a warehouse');
    for (const [key, value] of [
        ['location_code', 'NORTH'],
        ['location_name', 'North depot'],
        ['location_type', type],
    ]) {
        form.delete('empty:northstar.app:field.' + key);
        form.set('value:northstar.app:field.' + key, value);
    }
    const saved = await visit(path, form);
    strict_1.default.equal(saved.status, 200, 'staff owner could not create the Location');
    strict_1.default.match(saved.html, /North depot/u, 'missing Location read-back');
    const stored = await f.pool.query(`SELECT FROM north_star_module.${f.locationTable}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [f.realm.tenantId, f.realm.environmentId, recordId]);
    strict_1.default.equal(stored.rowCount, 1, 'the Location was not stored');
    return recordId;
}
