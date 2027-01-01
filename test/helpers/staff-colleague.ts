/**
 * OPEN-MORE-1: a colleague of the real sign-in who has every right of the
 * owner's seat but those named, under a role of the company's own design or one
 * the design does not know, in one company or in all.
 */
import { randomUUID } from 'node:crypto';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import type { Visit } from './staff-forms.js';
import { sessionFor, transport } from './staff-preview-client.js';

export const visitAs =
  (f: BrowserStaffFixture, handle: string, headers = {}): Visit =>
  (path, form) =>
    transport(f, handle)(
      path,
      form && new URLSearchParams({ _csrf: csrf(handle), ...form }),
      headers,
    );
/** A caller with no sign-in, as an app with a key of its own is here. */
export const nobody = (f: BrowserStaffFixture): Visit =>
  visitAs(f, 'x'.repeat(43), { authorization: `Bearer ${'k'.repeat(43)}` });

export async function colleagueWith(
  f: BrowserStaffFixture,
  principalId: string,
  {
    without = [],
    roleKey,
    company,
  }: {
    readonly without?: readonly string[];
    readonly roleKey?: string;
    readonly company?: string;
  } = {},
): Promise<Visit> {
  const scope = [f.realm.tenantId, f.realm.environmentId];
  const role = randomUUID();
  await f.pool.query(
    'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
    [principalId],
  );
  await f.pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
    [...scope, role, roleKey ?? `test-${role}`],
  );
  await f.pool.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT DISTINCT g.tenant_id,g.environment_id,$3::uuid,g.permission_id,g.resource_id
       FROM platform.current_policy_permission_grants g JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE (g.tenant_id,g.environment_id)=($1,$2) AND r.role_key='staff-owner' AND g.revoked_at IS NULL
        AND g.permission_id<>ALL($4)`,
    [
      ...scope,
      role,
      ['northstar.runtime:permission.ai_employee_manage', ...without],
    ],
  );
  await f.pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
    [...scope, principalId, role, company ?? null],
  );
  return visitAs(f, await sessionFor(f, principalId));
}
