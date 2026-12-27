import { randomBytes, randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { COMPANY } from '../agent/agent-world.js';
import { MANAGER, type prepareLineStockWorld } from './line-stock-world.js';
import { words } from './tracked-stock-world.js';

type World = Awaited<ReturnType<typeof prepareLineStockWorld>>;

/** Opened or closed by name with a ruling, as the installer's command does it. */
export async function openDailyStock(
  pool: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  kinds: readonly ('lotExpiry' | 'pickList')[],
  opened = true,
): Promise<void> {
  await pool.query(
    "INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING",
    [scope.tenantId, scope.environmentId],
  );
  await recordStaffKinds(pool, scope as never, opened, {
    kinds,
    ruling: 'test ruling: the owner on daily stock',
  });
}

/** The demo manager also holds the owner seat, under a name of their own. */
export async function managerIsOwner(
  w: Pick<World, 'app'>,
  pool: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
): Promise<string> {
  const principal = await w.app.runtime.entry.run(MANAGER, (view) =>
    Promise.resolve(view.principalId),
  );
  const { rows } = await pool.query<{ role: string }>(
    "SELECT role_id AS role FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL",
    [scope.tenantId, scope.environmentId],
  );
  const role = rows[0]?.role ?? randomUUID();
  if (!rows[0])
    await pool.query(
      "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'staff-owner')",
      [scope.tenantId, scope.environmentId, role],
    );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
    [scope.tenantId, scope.environmentId, principal, role],
  );
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Kim Specimen','attended handoff','active')`,
    [scope.tenantId, scope.environmentId, principal, randomBytes(32)],
  );
  return principal;
}

/** The pick list's own address, with what a person chose on it. */
export const pickListUrl = (
  baseUrl: string,
  asked: Readonly<Record<string, string | readonly string[]>> = {},
) => {
  const { company = COMPANY, ...rest } = asked;
  const query = new URLSearchParams({ pickList: '', company: String(company) });
  for (const [name, value] of Object.entries(rest))
    for (const one of [value].flat()) query.append(name, one);
  return `${baseUrl}/?${query.toString()}`;
};

/** [place, take, what, for, here, short, which first] of every row shown. */
export const pickRows = (html: string) =>
  html
    .split('data-pick-place="')
    .slice(1)
    .flatMap((section) =>
      [
        ...section
          .split('</section>')[0]!
          .matchAll(/<tr data-pick-for[^]*?<\/tr>/gu),
      ].map(([row]) => [
        section.slice(0, section.indexOf('"')),
        ...[...row.matchAll(/<td[^>]*>([^]*?)<\/td>/gu)]
          .slice(0, 6)
          .map(([, cell]) => words(cell!).trim()),
      ]),
    );

/** PICK-LIST-1. [place, what, needed, there, short, for] of every item shown. */
export const sheetRows = (html: string) =>
  html
    .split('data-pick-place="')
    .slice(1)
    .flatMap((section) =>
      [
        ...section
          .split('</section>')[0]!
          .matchAll(/<tr data-pick-item[^]*?<\/tr>/gu),
      ].map(([row]) => [
        section.slice(0, section.indexOf('"')),
        ...[...row.matchAll(/<td[^>]*>([^]*?)<\/td>/gu)].map(([, cell]) =>
          words(cell!).trim(),
        ),
      ]),
    );

/** The owner's choice for one record type, as its form on the page sends it. */
export const choosePicks = (
  baseUrl: string,
  type: string,
  choice: { readonly stages: readonly string[]; readonly by?: string } | null,
  {
    cookie = MANAGER.headers.cookie,
    company = COMPANY,
  }: { readonly cookie?: string; readonly company?: string } = {},
) =>
  fetch(pickListUrl(baseUrl, { choose: '1', company }), {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie, origin: baseUrl },
    body: new URLSearchParams({
      act: choice ? 'source' : 'sourceOff',
      type,
      ...(choice && {
        by: choice.by ?? '',
        ...Object.fromEntries(
          choice.stages.map((stage) => [`stage:${stage}`, 'on']),
        ),
      }),
    }),
  });
