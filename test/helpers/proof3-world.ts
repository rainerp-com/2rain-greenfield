/**
 * PROOF-3: the company of `proof3-company.ts`, live on a database by its own
 * drafts, as the workshop of PROOF-2 reads it: the presses of the pages, and
 * the one other person of the demo in one of the two roles of the company. A
 * person's roles are the test's own: a deployment assigns them.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { outcome } from './billing-drafts-world.js';
import {
  COMPANY_STEPS,
  STATION,
  type OFFICE,
  type TECHNICIAN,
} from './proof3-company.js';
import type { Step } from './three-in-one-setup.js';
import {
  N,
  entity,
  field,
  relation,
  withProofWorld,
  words,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import type { CompanyWorld } from './proof2-repair-world.js';

const as = (actor: DemoActor) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
/** Record types that every company of the business shares. */
const SHARED = [
  'party',
  'party_role',
  'item',
  'location',
  'legal_entity',
  STATION,
];

/** What every role that is given to somebody lets them do: open the program. */
const SIGNED_IN = [
  'legal-entity-read-scope',
  'semantic-operation-boundary',
  'semantic-query-boundary',
].map((one) => `northstar.runtime:permission.${one}`);

/** What the days of PROOF-2's workshop ask of a company, over this one. */
export function companyOver(w: ProofWorld) {
  const { app, pool, world } = w;
  const { runtime } = app;
  const named = (type: string, kind: typeof field, given: Json) =>
    Object.fromEntries(
      Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]),
    );
  const press = async (operation: string, input: Json, actor?: DemoActor) => {
    const done = await world.invoke(operation, input as never, {
      ...(actor && { actor }),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const tried = (operation: string, input: Json, actor?: DemoActor) =>
    outcome(
      world.invoke(operation, input as never, { ...(actor && { actor }) }),
    );
  /** What a form of a new record sends. */
  const made = (
    type: string,
    values: Json,
    links: Record<string, string> = {},
  ) => ({
    recordId: randomUUID(),
    ...(!SHARED.includes(type) && { legalEntityId: COMPANY }),
    values: named(type, field, values),
    relations: named(type, relation, links),
  });
  const create = async (
    type: string,
    values: Json,
    links: Record<string, string> = {},
  ) => {
    const input = made(type, values, links);
    await press(`${type}_create`, input);
    return input.recordId;
  };
  /** What an edit form sends. */
  const edited = async (type: string, recordId: string, values: Json) => ({
    ...(await w.onRecord(type, recordId)),
    patch: named(type, field, values),
  });
  const edit = async (type: string, recordId: string, values: Json) =>
    press(`${type}_update`, await edited(type, recordId, values));
  /** Reviewed, then confirmed, as the page of a posting action does it. */
  const post = async (operation: string, recordId: string) => {
    const operationId = `${N}operation.${operation}`;
    const reviewed = await runtime.entry.run(as('manager'), (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        COMPANY,
      ),
    );
    const done = await runtime.entry.run(as('manager'), (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const values = async (type: string, id: string) =>
    (await world.read(type, id)).values;
  const who = (actor: DemoActor) =>
    runtime.entry.run(as(actor), (one) =>
      Promise.resolve({
        t: one.tenantId,
        e: one.environmentId,
        p: one.principalId,
      }),
    );
  const seat = async (actor: DemoActor, name: string) => {
    const person = await w.party(name);
    await create(
      'party_role',
      { kind: `${N}option.worker`, status: `${N}option.active` },
      { party: person },
    );
    const { t, e, p } = await who(actor);
    await pool.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
      [t, e, p, randomBytes(32), name],
    );
    await pool.query(
      `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$3)`,
      [t, e, p, entity('party'), person],
    );
    return person;
  };
  const page = async (
    surface: string,
    parameters: Readonly<Record<string, string>>,
    actor: DemoActor = 'manager',
  ) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${N}surface.${surface}`);
    for (const [name, value] of Object.entries(parameters))
      url.searchParams.set(name, value);
    return words(await (await fetch(url, as(actor))).text());
  };
  const list = (type: string, parent?: string) =>
    world.list(
      `${N}query.${type}_list`,
      parent
        ? {
            parentScope: {
              recordId: parent,
              relationId: relation(`${type}_parent`),
            },
          }
        : {},
    );
  const company = {
    company: COMPANY,
    app,
    pool,
    seat,
    page,
    world,
    authored: w.authored(),
    clock: w.clock,
    press,
    tried,
    create,
    revision: w.revision,
    onRecord: w.onRecord,
    edit,
    move: w.move,
    post,
    values,
    value: async (type: string, id: string, name: string) =>
      (await values(type, id))[field(`${type}_${name}`)] ?? null,
    state: w.state,
    all: (type: string) => list(type),
    linesOf: list,
    party: w.party,
    archive: async (type: string, id: string) =>
      tried(`${type}_archive`, await w.onRecord(type, id)),
  } as unknown as CompanyWorld;

  /** The demo's other person has this role of the company and no other. */
  const role = async (given: typeof OFFICE | typeof TECHNICIAN) => {
    const { t, e, p } = await who('buyer');
    const key = `proof3-${given.name}-${randomUUID()}`;
    await pool.query(
      `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
      [t, e, p],
    );
    await pool.query(
      `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3)`,
      [t, e, key],
    );
    const { rowCount } = await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT r.tenant_id,r.environment_id,r.role_id,g.permission_id,g.resource_id
         FROM platform.current_policy_roles r
         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id)
        WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,$3)
          AND g.permission_id = ANY($4) AND g.revoked_at IS NULL`,
      [t, e, key, [...given.permissions, ...SIGNED_IN]],
    );
    assert.equal(
      rowCount,
      given.permissions.length + SIGNED_IN.length,
      given.name,
    );
    await pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       SELECT tenant_id,environment_id,gen_random_uuid(),$4,role_id,$5 FROM platform.current_policy_roles
        WHERE (tenant_id,environment_id,role_key)=($1,$2,$3)`,
      [t, e, key, p, COMPANY],
    );
  };
  /** What the service answers when this change is saved; it is not made live. */
  const saved = async (step: Step) => {
    const change = await w.service.draft(
      step.draft(w.authored()) as never,
      'visualBuilder',
    );
    return change.status === 'drafted' ? 'drafted' : JSON.stringify(change);
  };
  return { w, company, made, edited, role, saved };
}
export type Company = ReturnType<typeof companyOver>;

export const withCompany = (
  slug: string,
  run: (company: Company) => Promise<void>,
) => withProofWorld(slug, COMPANY_STEPS, (w) => run(companyOver(w)));
