// postgres-suite: postgres-65 (estimate 140 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { request } from 'node:https';
import test from 'node:test';
import { csrf, digest, secret } from '../../apps/api/src/staff-protocol.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import {
  grantPreview,
  previewPaths,
} from '../helpers/staff-builder-preview.js';
import { holding, settle, waiters } from '../helpers/write-fence-race.js';

// The separate Playwright journey enrolls and authenticates with a passkey.
// Use the same two TLS listeners and the same protected staff session path here.
async function ownerSession({ pool, realm }: BrowserStaffFixture) {
  const handle = secret();
  const { rows } = await pool.query<{ principal_id: string }>(
    "UPDATE platform.staff_accounts SET status='active' WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Pilot owner' RETURNING principal_id",
    [realm.tenantId, realm.environmentId],
  );
  assert.equal(rows.length, 1);
  await pool.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
      identity_digest,application_digest,handoff_deadline,browser_binding)
      VALUES($1,$2,$3,$4,'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$5,$6,now(),$7)`,
    [
      realm.tenantId,
      realm.environmentId,
      rows[0]!.principal_id,
      randomUUID(),
      digest(secret()),
      digest(handle),
      randomBytes(32),
    ],
  );
  return handle;
}

function transport({ realm, ca }: BrowserStaffFixture, handle: string) {
  const url = new URL(realm.erpOrigin);
  return (
    path: string,
    form?: URLSearchParams,
    headers: Record<string, string> = {},
  ) =>
    new Promise<{ status: number; html: string; instance: string }>(
      (resolve, reject) => {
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
              }),
            );
          },
        );
        call.on('error', reject);
        call.end(form?.toString());
      },
    );
}

// Compare actual physical row identities and versions, including changed rows
// whose values were put back. Exclude authentication activity and read audit.
async function snapshot({ pool, locationTable }: BrowserStaffFixture) {
  assert.match(locationTable, /^nsm_t_[a-z2-7]+$/u);
  const result: Record<string, unknown[]> = {};
  for (const name of [
    'north_star_module.' + locationTable,
    'platform.customization_patches',
    'platform.app_package_revisions',
    'platform.tenant_releases',
    'platform.tenant_release_admissions',
    'platform.release_activation_preparations',
    'platform.release_activation_attempts',
    'platform.release_approvals',
    'platform.release_activation_history',
    'platform.active_release_pointers',
    'platform.current_policy_permission_grants',
    'platform.current_policy_memberships',
  ]) {
    result[name] = (
      await pool.query(
        `SELECT xmin::text, ctid::text FROM ${name} ORDER BY 1, 2`,
      )
    ).rows;
  }
  assert.ok(result['north_star_module.' + locationTable]!.length > 0);
  assert.ok(result['platform.active_release_pointers']!.length > 0);
  return result;
}

test('staff field preview requires a live environment author and a readable record and leaves no stored changes', async () => {
  await withStaffBrowser(async (f) => {
    const { pool, realm } = f;
    const session = await ownerSession(f);
    const visit = transport(f, session);
    const { record, builder } = previewPaths(f);
    const denied = async (path: string, reason: string) => {
      const page = await visit(path);
      assert.equal(page.status, 404, reason);
      assert.doesNotMatch(page.html, /previewBase|North depot/u);
    };
    const ordinary = await visit(record);
    assert.equal(
      ordinary.status,
      200,
      'staff owner could not read the test record',
    );
    assert.match(ordinary.html, /North depot/u);
    assert.doesNotMatch(
      ordinary.html,
      /location_detail_preview/u,
      'non-author was offered the preview',
    );
    await denied(builder, 'non-author opened the preview');
    const grant = await grantPreview(f, f.company);
    await denied(builder, 'company grant opened the preview');
    assert.equal((await grant.widen()).rowCount, 1);
    const allowed = await visit(record);
    assert.match(allowed.html, /location_detail_preview/u);
    const before = await snapshot(f);
    const opened = await visit(builder);
    assert.equal(
      opened.status,
      200,
      'authorized staff could not open the builder',
    );
    assert.match(opened.html, /North depot/u);
    const base = opened.html.match(
      /name="previewBase" value="([a-f0-9]{64})"/u,
    )?.[1];
    assert.ok(base);
    const form = (label = 'Dock instructions', baseValue = base) =>
      new URLSearchParams({
        _csrf: csrf(session),
        previewBase: baseValue,
        previewLabel: label,
      });
    const preview = await visit(builder, form());
    assert.equal(preview.status, 200, 'staff preview was not accepted');
    assert.match(preview.html, /Add Dock instructions as optional text/u);
    assert.doesNotMatch(
      preview.html,
      /desired_state|customize_author|app_package_revision_id/u,
    );
    assert.deepEqual(
      new Set([opened.instance, preview.instance]),
      new Set(['0', '1']),
    );
    const escaped = await visit(builder, form('Dock <west>'));
    assert.equal(escaped.status, 200);
    assert.match(escaped.html, /Dock &lt;west&gt;/u);
    assert.doesNotMatch(escaped.html, /Dock <west>/u);
    const conflict = await visit(builder, form('Location name'));
    assert.equal(
      conflict.status,
      422,
      'the builder proposed an existing field',
    );
    const invalid = await visit(builder, form('  '));
    assert.equal(invalid.status, 422);
    assert.match(invalid.html, /Choose a different field name/u);
    const stale = await visit(
      builder,
      form('Dock instructions', '0'.repeat(64)),
    );
    assert.equal(stale.status, 409, 'a stale preview was offered');
    assert.doesNotMatch(stale.html, /Dock instructions/u);
    const noCsrf = form();
    noCsrf.delete('_csrf');
    const duplicate = form();
    duplicate.append('previewLabel', 'Other');
    const mixed = form();
    mixed.append('intent', 'archive');
    const spoofed = form();
    spoofed.append('principalId', randomUUID());
    for (const response of [
      await visit(builder, noCsrf),
      await visit(builder, form(), { origin: 'null' }),
      await visit(builder, duplicate),
      await visit(builder, mixed),
      await visit(builder, spoofed),
      await visit(builder, form(), { 'x-rain-fragment': '1' }),
      await visit(builder, form(), {
        origin: realm.identityOrigin,
        'sec-fetch-site': 'cross-site',
      }),
      await visit(builder, form(), { 'x-tenant-id': randomUUID() }),
      await visit(builder + '&tenant_id=' + randomUUID(), form()),
      await visit(record, form()),
      await visit(builder + '&record=' + randomUUID(), form()),
    ]) {
      assert.ok(
        [400, 403, 404].includes(response.status),
        'malformed staff preview passed ' + response.status,
      );
      assert.doesNotMatch(response.html, /Dock instructions/u);
    }
    assert.deepEqual(
      await snapshot(f),
      before,
      'preview changed persistent business, grant or release rows',
    );

    // A genuine query waits for the location table with a snapshot already
    // open. Revoke the author grant before the record read can return.
    await holding(
      pool,
      (c) =>
        c.query(
          'LOCK TABLE north_star_module.' +
            f.locationTable +
            ' IN ACCESS EXCLUSIVE MODE',
        ),
      async (release) => {
        const pending = settle(visit(builder, form()));
        assert.ok(
          await waiters(pool, 1, pending),
          'the record read never reached the barrier',
        );
        const locked = await pool.query(
          "SELECT FROM pg_locks WHERE relation=$1::regclass AND mode='AccessShareLock' AND NOT granted",
          ['north_star_module.' + f.locationTable],
        );
        assert.equal(locked.rowCount, 1, 'wrong lock at preview barrier');
        assert.equal((await grant.revoke()).rowCount, 1);
        await release();
        const response = await pending;
        assert.ok(response.ok);
        assert.ok(
          [403, 404, 409].includes(response.value.status),
          'revoked preview escaped the snapshot',
        );
        assert.doesNotMatch(response.value.html, /Dock instructions/u);
      },
    );
    await denied(builder, 'revoked author could still preview');
    const restored = await pool.query(
      `UPDATE platform.current_policy_permission_grants AS g SET revoked_at=NULL
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='preview-author'`,
      [realm.tenantId, realm.environmentId],
    );
    assert.equal(restored.rowCount, 1);
    assert.equal((await visit(builder)).status, 200);
    assert.equal(
      (await visit(builder, form())).status,
      409,
      'an obsolete policy revision passed the preview guard',
    );
    const removed = await pool.query(
      `UPDATE platform.current_policy_permission_grants AS g SET revoked_at=now()
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
           AND g.permission_id='northstar.app:permission.location_read'`,
      [realm.tenantId, realm.environmentId],
    );
    assert.equal(removed.rowCount, 1);
    const noRead = await visit(builder);
    assert.ok(
      [403, 404].includes(noRead.status),
      'author access bypassed the record read',
    );
    assert.doesNotMatch(noRead.html, /previewBase|North depot/u);
  });
});
