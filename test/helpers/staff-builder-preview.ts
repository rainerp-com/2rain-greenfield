import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Page, Response } from '@playwright/test';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { parseServerTiming } from '../../packages/postgres-provider/src/request-work-meter.js';

type PreviewFixture = Pick<
  BrowserStaffFixture,
  'realm' | 'pool' | 'locationId'
>;

export function previewPaths(f: PreviewFixture) {
  const location = (surface: string) =>
    '/?' +
    new URLSearchParams({
      surface: 'northstar.app:surface.' + surface,
      record: f.locationId,
    });
  return {
    record: location('location_detail'),
    builder: location('location_detail_preview'),
  };
}

// An author grant is distinct from having an owner account or a readable record.
/**
 * OWNER-SEAT-1 (owner ruling 3): the install seat gives the owner the
 * Customize author grant tenant-wide. A test that must first observe a
 * NON-author revokes that one seat row (disclosed fixture state; the seat
 * sync never revives a revoked row) before `grantPreview` scopes one.
 */
export async function withoutSeatAuthor(f: PreviewFixture) {
  const revoked = await f.pool.query(
    `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
       FROM platform.current_policy_roles r
      WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
        AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
        AND g.permission_id='northstar.runtime:permission.customize_author' AND g.revoked_at IS NULL`,
    [f.realm.tenantId, f.realm.environmentId],
  );
  assert.equal(revoked.rowCount, 1, 'the owner seat had no author grant');
}

export async function grantPreview(
  f: PreviewFixture,
  company: string | null = null,
) {
  const { pool, realm: r } = f;
  // The fixture role becomes the owner's only author grant: the seat's row
  // is revoked first (if `withoutSeatAuthor` has not already), so each
  // narrowing below is observed exactly as before the seat existed.
  await pool.query(
    `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
       FROM platform.current_policy_roles sr
      WHERE (sr.tenant_id,sr.environment_id,sr.role_id)=(g.tenant_id,g.environment_id,g.role_id)
        AND sr.tenant_id=$1 AND sr.environment_id=$2 AND sr.role_key='staff-owner'
        AND g.permission_id='northstar.runtime:permission.customize_author' AND g.revoked_at IS NULL`,
    [r.tenantId, r.environmentId],
  );
  const ids = [r.tenantId, r.environmentId, randomUUID()];
  await pool.query(
    "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'preview-author')",
    ids,
  );
  const membership = await pool.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id)
      SELECT tenant_id,environment_id,$3,gen_random_uuid(),principal_id,$4
      FROM platform.staff_accounts WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Pilot owner'`,
    [...ids, company],
  );
  assert.equal(membership.rowCount, 1);
  await pool.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
      VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`,
    ids,
  );
  return {
    widen: () =>
      pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3',
        ids,
      ),
    retireMembership: () =>
      pool.query(
        'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3',
        ids,
      ),
    revoke: () =>
      pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3',
        ids,
      ),
  };
}

export async function previewJourney(page: Page, f: PreviewFixture) {
  await withoutSeatAuthor(f);
  const { record } = previewPaths(f);
  const open = () => page.goto(f.realm.erpOrigin + record);
  const customize = page.getByRole('link', { name: 'Customize', exact: true });
  const due = async () => {
    await f.pool.query(
      "UPDATE platform.staff_sessions SET authenticated_at=now()-interval '3 minutes',last_activity=now()-interval '2 minutes',absolute_deadline=now()+interval '1 hour'",
    );
  };
  const budget = async (res: Response | null, method: string) => {
    assert.equal(res?.status(), 200, method + ' staff preview response');
    assert.equal(res!.request().method(), method);
    assert.equal(
      (
        await f.pool.query(
          "SELECT FROM platform.staff_sessions WHERE last_activity>now()-interval '1 minute' AND application_digest IS NOT NULL",
        )
      ).rowCount,
      1,
      'due activity refresh was skipped',
    );
    const timing = parseServerTiming(res!.headers()['server-timing'] ?? null);
    assert.ok(
      timing && timing.transactions <= 3 && timing.statements <= 40,
      method + ' ' + JSON.stringify(timing),
    );
    process.stdout.write(
      'Staff preview ' + method + ' ' + JSON.stringify(timing) + '\n',
    );
    return res!.headers()['x-test-instance'];
  };

  assert.equal((await open())?.status(), 200);
  assert.equal(
    await page.locator('a[href*="location_detail_preview"]').count(),
    0,
  );
  const grant = await grantPreview(f);
  await open();
  await page.locator('summary[aria-label="More record actions"]').click();
  await due();
  const opening = page.waitForResponse(
    (res) =>
      res.request().isNavigationRequest() &&
      res.url().includes('location_detail_preview'),
  );
  await customize.click();
  const get = await budget(await opening, 'GET');
  const builder = page.url();
  assert.ok(builder.includes('location_detail_preview'));
  assert.ok(
    await page
      .getByText('Preview only. Nothing is saved or published.')
      .isVisible(),
  );
  assert.ok(
    await page
      .locator('.builder-selection')
      .getByText('North depot')
      .isVisible(),
  );
  const field = page.getByLabel('Field name', { exact: true });
  await field.fill('Dock instructions');
  await due();
  const posted = page.waitForResponse(
    (res) => res.url() === builder && res.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const response = await posted;
  assert.equal(
    await response.request().headerValue('origin'),
    f.realm.erpOrigin,
  );
  const post = await budget(response, 'POST');
  assert.deepEqual(new Set([get, post]), new Set(['0', '1']));
  const output = page.locator('.preview-field dt');
  await output.filter({ hasText: 'Dock instructions' }).waitFor();
  assert.match(
    await page.locator('.builder-diff').innerText(),
    /Add Dock instructions as optional text/u,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await output.isVisible());
  assert.ok(await field.isHidden());
  assert.ok(
    await page
      .getByText('Open Customize on a larger screen to edit the field.')
      .isVisible(),
  );
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  assert.ok(await save.isHidden());
  await page.setViewportSize({ width: 1280, height: 720 });
  await save.waitFor();
  const saved = page.waitForResponse(
    (res) => res.url() === builder && res.request().method() === 'POST',
    { timeout: 90_000 },
  );
  await save.click({ timeout: 90_000 });
  assert.equal((await saved).status(), 200);
  await page.getByRole('heading', { name: 'Draft saved for review' }).waitFor();
  assert.equal(
    (await f.pool.query('SELECT FROM platform.customization_patches')).rowCount,
    1,
    'the staff draft must be persisted exactly once',
  );
  await page.getByRole('link', { name: 'Back to record' }).click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get('surface') ===
        'northstar.app:surface.location_detail' &&
      url.searchParams.get('record') === f.locationId,
  );
  assert.equal(await page.getByText('Dock instructions').count(), 0);
  // Preview a new linked document with the same signed-in account. Returning
  // to the record must not implicitly save it or publish the earlier draft.
  await page.locator('summary[aria-label="More record actions"]').click();
  await customize.click();
  await page.getByText('New record with lines', { exact: true }).click();
  // The starter app's panel asks for a record type name in its own form.
  const recordName = page
    .locator('form:not([data-starter-form])')
    .getByLabel('Record type name', { exact: true });
  await recordName.fill('Work log');
  await page.getByLabel('Line table name', { exact: true }).fill('Entries');
  await page.getByLabel('Line field name', { exact: true }).fill('Units');
  await page
    .getByRole('combobox', { name: 'Line field type', exact: true })
    .selectOption('number');
  await page
    .getByRole('button', { name: 'Preview record', exact: true })
    .click();
  const selection = page.locator('.builder-selection');
  await selection
    .getByRole('heading', { name: 'Work log', exact: true })
    .waitFor();
  assert.ok(await selection.getByText('Entries', { exact: true }).isVisible());
  assert.match(await selection.innerText(), /Optional whole number/u);
  assert.match(
    await page.locator('.builder-diff').innerText(),
    /required link to Location/u,
  );
  // A fractional value uses the same primary field, but is required on
  // every line. Previewing either type leaves the live record untouched.
  await page
    .getByRole('combobox', { name: 'Line field type', exact: true })
    .selectOption('exactDecimal');
  await page
    .getByRole('button', { name: 'Preview record', exact: true })
    .click();
  await selection
    .getByText(
      'Required decimal (up to 20 whole digits and 9 decimal places)',
      { exact: true },
    )
    .waitFor();
  assert.match(
    await page.locator('.builder-diff').innerText(),
    /required Units \(decimal/u,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await recordName.isHidden());
  assert.ok(
    await page
      .getByText('Open Customize on a larger screen to edit the record type.')
      .isVisible(),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: 'Back to record' }).click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get('surface') ===
        'northstar.app:surface.location_detail' &&
      url.searchParams.get('record') === f.locationId,
  );
  assert.equal(
    (await f.pool.query('SELECT FROM platform.customization_patches')).rowCount,
    1,
    'document preview saved another draft',
  );
  await grant.revoke();
  assert.equal((await page.goto(builder))?.status(), 404);
  assert.equal(await field.count(), 0);
  await grant.retireMembership();
}

export async function staffPreviewSnapshot({
  pool,
  locationTable,
}: BrowserStaffFixture) {
  assert.match(locationTable, /^nsm_t_[a-z2-7]+$/u);
  const result: Record<string, unknown[]> = {};
  for (const name of [
    'north_star_module.' + locationTable,
    'platform.customization_patches',
    'platform.app_package_revisions',
    'platform.tenant_releases',
    'platform.tenant_release_admissions',
    'north_star_internal.module_storage_generations',
    'platform.transition_preparation_receipts',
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
