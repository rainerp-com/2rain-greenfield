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

export async function roleReadsWorld(
  name: string,
  ...changes: readonly unknown[]
) {
  const w = await timeWorld(name, roleReadsRelease(...changes));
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
  ) => {
    const recordId = randomUUID();
    const result = await invoke(who, `${local}_create`, {
      recordId,
      legalEntityId: COMPANY,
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
  ): Promise<SemanticRecordDto | null> =>
    (await ask(who, `${local}_get`, { recordId, [SCOPE(local)]: COMPANY }))
      .records[0] ?? null;
  const list = (
    who: Person,
    local: string,
    more: Record<string, unknown> = {},
  ) =>
    ask(who, `${local}_list`, {
      [`${NS}:parameter.${local}_list_legal_entity_scope`]: COMPANY,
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
  return { ...w, roleKey, made, ask, get, list, said, act, invokeAs: invoke };
}
export const names = (result: SemanticQueryResultEnvelope, local: string) =>
  result.records.map((one) => one.values[field(`${local}_name`)]).sort();
export { COMPANY, JOB, MACHINE, TASK, VISIT };
