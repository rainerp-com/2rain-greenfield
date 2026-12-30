/**
 * READ-SCOPE-1 on PostgreSQL: Ana sees everything; Ben has the role
 * "Technician" and is linked to a person record. Both ask through the real
 * gateways, with the policy read live.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type {
  SemanticQueryResultEnvelope,
  SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  field,
  JOB,
  MACHINE,
  relation,
  roleReadsRelease,
  TASK,
  TECHNICIAN,
  VISIT,
} from './role-reads-fixture.js';
import { outcome, SCOPE, timeWorld, type Person } from './time-clock-world.js';

export const roleReadsWorld = (name: string, ...changes: readonly unknown[]) =>
  roleReadsWorldOf(name, roleReadsRelease(...changes));
export async function roleReadsWorldOf(
  name: string,
  release: unknown,
  /** A world the caller opened itself. */
  own?: Parameters<typeof timeWorld>[2],
) {
  const w = await timeWorld(name, release, own);
  await w.link(w.ana);
  await w.link(w.ben);
  const at = [w.tenant, w.environment];
  /** The keys of a person's roles become what the company calls them. */
  const roleKey = async (who: Person, key: string | null) =>
    w.admin.query(
      `UPDATE platform.current_policy_roles r
          SET role_key = CASE WHEN $4::text IS NULL THEN 'demo-' || r.role_id::text
                              ELSE 'staff-business:' || $4 || ':' || r.role_id::text END
         FROM platform.current_policy_memberships m
        WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
          AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`,
      [...at, who.principal, key],
    );
  await roleKey(w.ben, TECHNICIAN);
  /** One more role with all that Ana may, held in one company alone. */
  const alsoHolds = async (who: Person, key: string, company: string) => {
    const { rows } = await w.admin.query<{ role_id: string }>(
      `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       SELECT $1, $2, id, 'staff-business:' || $3 || ':' || id::text FROM (SELECT gen_random_uuid() AS id) made
       RETURNING role_id`,
      [...at, key],
    );
    const role = rows[0]!.role_id;
    await w.admin.query(
      `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
       SELECT DISTINCT g.tenant_id, g.environment_id, $3::uuid, g.permission_id, g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
        WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
          AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
      [...at, role, w.ana.principal],
    );
    await w.admin.query(
      `INSERT INTO platform.current_policy_memberships
         (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
      [...at, who.principal, role, company],
    );
  };

  /** The person holds these roles and no other, each with some of what Ana
   * may do, in every company or in one alone (`in`). */
  const holdsOnly = async (
    who: Person,
    ...roles: readonly {
      readonly key: string;
      readonly may: (permissionId: string) => boolean;
      readonly in?: string;
    }[]
  ) => {
    const { rows } = await w.admin.query<{
      permission_id: string;
      resource_id: string;
    }>(
      `SELECT DISTINCT g.permission_id, g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
        WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3
          AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
      [...at, w.ana.principal],
    );
    await w.admin.query(
      `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
      [...at, who.principal],
    );
    for (const { key, may, in: company = null } of roles) {
      const held = rows.filter((row) => may(row.permission_id));
      assert.ok(held.length > 0, key);
      const role = randomUUID();
      await w.admin.query(
        `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
         VALUES ($1, $2, $3::uuid, 'staff-business:' || $4 || ':' || $3::text)`,
        [...at, role, key],
      );
      await w.admin.query(
        `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, * FROM unnest($4::text[], $5::text[])`,
        [
          ...at,
          role,
          held.map((row) => row.permission_id),
          held.map((row) => row.resource_id),
        ],
      );
      await w.admin.query(
        `INSERT INTO platform.current_policy_memberships
           (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
        [...at, who.principal, role, company],
      );
    }
  };

  const invoke = (
    who: Person,
    local: string,
    input: Record<string, unknown>,
    key?: string,
  ) => w.invoke(who.actor, local, input, key);
  const made = async (
    local: string,
    values: Record<string, unknown>,
    links: Record<string, string> = {},
    who: Person = w.ana,
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const result = await invoke(who, `${local}_create`, {
      recordId,
      legalEntityId: company,
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${local}_${k}`), v]),
      ),
      relations: Object.fromEntries(
        Object.entries(links).map(([k, v]) => [relation(`${local}_${k}`), v]),
      ),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return recordId;
  };
  const ask = (
    who: Person,
    queryId: string,
    args: Record<string, unknown>,
  ): Promise<SemanticQueryResultEnvelope> =>
    w.run(who.actor, (view) =>
      w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${NS}:query.${queryId}`,
        arguments: args,
      } as never),
    );
  const get = async (
    who: Person,
    local: string,
    recordId: string,
    company: string = COMPANY,
  ): Promise<SemanticRecordDto | null> =>
    (await ask(who, `${local}_get`, { recordId, [SCOPE(local)]: company }))
      .records[0] ?? null;
  const list = (
    who: Person,
    local: string,
    more: Record<string, unknown> = {},
    company: string = COMPANY,
  ) =>
    ask(who, `${local}_list`, {
      [`${NS}:parameter.${local}_list_legal_entity_scope`]: company,
      includeArchived: false,
      list: {
        cursor: null,
        matchMode: 'substring',
        pageSize: 25,
        relationLabels: [],
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        search: '',
        sort: [],
        ...more,
      },
    });
  const said = (work: Promise<unknown>) => outcome(work);
  const revisionOf = async (local: string, recordId: string) =>
    (await get(w.ana, local, recordId))!.revision;
  const act = async (
    who: Person,
    local: string,
    verb: string,
    recordId: string,
    more: Record<string, unknown> = {},
    key?: string,
  ) =>
    invoke(
      who,
      `${local}_${verb}`,
      {
        recordId,
        expectedRevision: await revisionOf(local, recordId),
        ...more,
      },
      key,
    );
  return {
    ...w,
    roleKey,
    alsoHolds,
    holdsOnly,
    made,
    ask,
    get,
    list,
    said,
    act,
    invokeAs: invoke,
  };
}
export const names = (result: SemanticQueryResultEnvelope, local: string) =>
  result.records.map((one) => one.values[field(`${local}_name`)]).sort();
export { COMPANY, JOB, MACHINE, TASK, VISIT };
