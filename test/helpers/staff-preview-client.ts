import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { request } from 'node:https';
import { csrf, digest, secret } from '../../apps/api/src/staff-protocol.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
// The separate Playwright journey enrolls and authenticates with a passkey.
// Use the same two TLS listeners and the same protected staff session path here.
export async function ownerSession(f: BrowserStaffFixture) {
  const { pool, realm } = f;
  const { rows } = await pool.query<{ principal_id: string }>(
    "UPDATE platform.staff_accounts SET status='active' WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Pilot owner' RETURNING principal_id",
    [realm.tenantId, realm.environmentId],
  );
  assert.equal(rows.length, 1);
  return sessionFor(f, rows[0]!.principal_id);
}

export async function sessionFor(
  { pool, realm }: BrowserStaffFixture,
  principal: string,
) {
  const handle = secret();
  await pool.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
      identity_digest,application_digest,handoff_deadline,browser_binding)
      VALUES($1,$2,$3,$4,'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$5,$6,now(),$7)`,
    [
      realm.tenantId,
      realm.environmentId,
      principal,
      randomUUID(),
      digest(secret()),
      digest(handle),
      randomBytes(32),
    ],
  );
  return handle;
}

export function transport({ realm, ca }: BrowserStaffFixture, handle: string) {
  const url = new URL(realm.erpOrigin);
  return (
    path: string,
    form?: URLSearchParams,
    headers: Record<string, string> = {},
  ) =>
    new Promise<{
      status: number;
      html: string;
      instance: string;
      /** What the page may run. */
      policy: string;
      location?: string;
    }>((resolve, reject) => {
      const call = request(
        {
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
        },
        (res) => {
          let html = '';
          res.setEncoding('utf8');
          res.on('data', (part: string) => {
            html += part;
          });
          res.on('error', reject);
          res.on('end', () =>
            resolve({
              status: res.statusCode!,
              html,
              instance: String(res.headers['x-test-instance']),
              policy: String(res.headers['content-security-policy']),
              ...(res.headers.location
                ? { location: res.headers.location }
                : {}),
            }),
          );
        },
      );
      call.on('error', reject);
      call.end(form?.toString());
    });
}

export const field = (html: string, key: string) => {
  const value = html.match(
    new RegExp('name="' + key + '" value="([^"]+)"', 'u'),
  )?.[1];
  assert.ok(value, 'missing Builder field ' + key);
  return value;
};

// This fixture starts with a Location but no catalog rows. Create the Item
// using the owner's normal form, including all rendered optional controls.
export async function createMaterial(f: BrowserStaffFixture, handle: string) {
  const visit = transport(f, handle);
  const path =
    '/?' + new URLSearchParams({ surface: 'northstar.app:surface.item_form' });
  const opened = await visit(path);
  assert.equal(opened.status, 200, 'Item form unavailable');
  const html = opened.html.match(
    /<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u,
  )?.[1];
  assert.ok(html, 'missing Item creation form');
  const recordId = field(html, 'recordId');
  const form = new URLSearchParams({
    _csrf: csrf(handle),
    operationId: field(html, 'operationId'),
    idempotencyKey: field(html, 'idempotencyKey'),
    recordId,
    'value:northstar.app:field.item_sku': 'PART-AX19',
    'value:northstar.app:field.item_name': 'Seal kit',
    'value:northstar.app:field.item_base_unit': 'EA',
  });
  for (const match of html.matchAll(/name="empty:([^"]+)" value="nothing"/gu)) {
    const id = match[1]!;
    form.set('empty:' + id, 'nothing');
    form.set('value:' + id, '');
  }
  const policy = 'northstar.app:field.item_inventory_policy';
  const stocked = 'northstar.app:option.item_inventory_policy_stocked';
  assert.ok(html.includes(stocked), 'Item form must offer inventory tracking');
  assert.equal(
    form.get('empty:' + policy),
    'nothing',
    'missing optional inventory policy control',
  );
  form.set('value:' + policy, stocked);
  const saved = await visit(path, form);
  assert.equal(saved.status, 200, 'staff owner could not create the Item');
  assert.match(saved.html, /Seal kit/u, 'missing Item read-back');
  return recordId;
}

/**
 * OWNER-JOURNEYS-2: a blank company has no location. The seated owner creates
 * the first one on the ordinary Location form (the install seat holds
 * `location_create`); the Builder then opens from that location's page.
 */
export async function createLocation(f: BrowserStaffFixture, handle: string) {
  const visit = transport(f, handle);
  const path =
    '/?' +
    new URLSearchParams({ surface: 'northstar.app:surface.location_form' });
  const opened = await visit(path);
  assert.equal(opened.status, 200, 'Location form unavailable');
  const html = opened.html.match(
    /<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u,
  )?.[1];
  assert.ok(html, 'missing Location creation form');
  const recordId = field(html, 'recordId');
  const form = new URLSearchParams({
    _csrf: csrf(handle),
    operationId: field(html, 'operationId'),
    idempotencyKey: field(html, 'idempotencyKey'),
    recordId,
  });
  for (const match of html.matchAll(/name="empty:([^"]+)" value="nothing"/gu)) {
    form.set('empty:' + match[1]!, 'nothing');
    form.set('value:' + match[1]!, '');
  }
  // OWNER-JOURNEYS-5: the long Type list offers each option by its words.
  const type = 'Warehouse';
  assert.ok(
    html.includes('<option value="Warehouse">'),
    'Location form must offer a warehouse',
  );
  for (const [key, value] of [
    ['location_code', 'NORTH'],
    ['location_name', 'North depot'],
    ['location_type', type],
  ] as const) {
    form.delete('empty:northstar.app:field.' + key);
    form.set('value:northstar.app:field.' + key, value);
  }
  const saved = await visit(path, form);
  assert.equal(saved.status, 200, 'staff owner could not create the Location');
  assert.match(saved.html, /North depot/u, 'missing Location read-back');
  const stored = await f.pool.query(
    `SELECT FROM north_star_module.${f.locationTable}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
    [f.realm.tenantId, f.realm.environmentId, recordId],
  );
  assert.equal(stored.rowCount, 1, 'the Location was not stored');
  return recordId;
}
