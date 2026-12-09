/**
 * WORK-LOG slice 1: the PostgreSQL harness. One container per file; each
 * world is the composed application on the Customize-built Repair order and
 * Delivery time blocks. Two people: Ana Ruiz (the demo manager) and Ben Okafor
 * (the demo buyer), each a staff account linked to a Worker party. A second
 * company is created for the company-boundary checks. The clock is the
 * injectable `north_star_internal.worklog_now()`.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before } from 'node:test';
import pg from 'pg';

import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
  type AgentWorlds,
  type DemoActor,
} from '../agent/agent-world.js';
import { workLogRelease } from './work-log-fixture.js';

export type World = AgentWorld & { close(): Promise<void> };
export const REPAIR = 'custom_repair_order';
export const DELIVERY = 'custom_delivery';
export const op = (local: string) => `${local}_log_add`;
export const ENTRIES = (local: string) => `${NS}:query.${local}_work_log`;
export const ENTRIES_PERMISSION = (local: string) =>
  `${NS}:permission.${local}_work_log`;
export const ENTRIES_METRIC = (local: string) =>
  `${NS}:metric.${local}_work_log`;
export const WRITE_PERMISSION = (local: string) =>
  `${NS}:permission.${local}_log_write`;
export const SCOPE = (local: string) =>
  `${NS}:parameter.${local}_get_legal_entity_scope`;
export const headers = (actor: DemoActor) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});

let worlds!: AgentWorlds;
let release!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('work-log', async (w) => {
      worlds = w;
      ready();
      await new Promise<void>((done) => (release = done));
    }).catch(failed);
  });
});
const opened = new Set<WorkLogWorld>();
after(async () => {
  for (const w of opened) await w.close();
  release?.();
  await running;
});

export interface Person {
  readonly actor: DemoActor;
  readonly principal: string;
  readonly name: string;
  worker: string;
}

export interface WorkLogWorld {
  readonly world: World;
  readonly admin: pg.Pool;
  readonly runtimePool: pg.Pool;
  readonly tenant: string;
  readonly environment: string;
  readonly companyB: string;
  readonly ana: Person;
  readonly ben: Person;
  /** Sets the server clock (null: the real clock). */
  clock(instant: string | null): Promise<void>;
  record(
    local: string,
    name: string,
    company?: string,
    recordId?: string,
  ): Promise<string>;
  invoke(
    actor: DemoActor,
    local: string,
    input: Record<string, unknown>,
    idempotencyKey?: string,
  ): ReturnType<World['invoke']>;
  /** Adds a log entry through the serving gateway; the writer's result. */
  add(
    who: Person,
    local: string,
    recordId: string,
    arguments_: Record<string, unknown>,
    key?: string,
  ): Promise<Record<string, unknown>>;
  entries(
    actor: DemoActor,
    local: string,
    recordId: string,
    company?: string,
  ): Promise<readonly Record<string, unknown>[]>;
  run<T>(
    actor: DemoActor,
    body: (view: RequestRuntimeView) => Promise<T>,
  ): Promise<T>;
  /** Runs SQL as the serving runtime login under the actor's trusted context. */
  asRuntime<T>(
    actor: DemoActor,
    body: (client: pg.PoolClient, view: RequestRuntimeView) => Promise<T>,
  ): Promise<T>;
  /** As `asRuntime`, in the write transaction the serving writer uses (read committed). */
  asRuntimeWrite<T>(
    actor: DemoActor,
    body: (client: pg.PoolClient, view: RequestRuntimeView) => Promise<T>,
  ): Promise<T>;
  entryRows(): Promise<readonly Record<string, unknown>[]>;
  /** The worker party of a fresh Worker role, linked to the person. */
  link(who: Person): Promise<string>;
  close(): Promise<void>;
}

/** A refused operation's reason, or 'succeeded'. */
export async function outcome(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return 'succeeded';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export async function workLogWorld(
  name: string,
  compiled: unknown = workLogRelease(),
): Promise<WorkLogWorld> {
  const world = (await worlds.fresh(name, compiled)) as World;
  const url = new URL(world.databaseUrl);
  const admin = new pg.Pool({ connectionString: world.databaseUrl, max: 4 });
  const runtimePool = new pg.Pool({
    host: url.hostname,
    port: Number(url.port),
    database: url.pathname.slice(1),
    user: 'north_star_runtime',
    max: 2,
  });
  runtimePool.on('error', () => undefined);
  const run = <T>(
    actor: DemoActor,
    body: (view: RequestRuntimeView) => Promise<T>,
  ) => world.runtime.entry.run(headers(actor), body);
  const principalOf = (actor: DemoActor) =>
    run(actor, async (view) => view.principalId);
  const scope = await run('manager', async (view) => ({
    tenant: view.tenantId,
    environment: view.environmentId,
  }));
  const tenant = scope.tenant;
  const environment = scope.environment;
  const companyB = randomUUID();
  const created = await world.invoke('legal_entity_create', {
    recordId: companyB,
    values: {
      [`${NS}:field.legal_entity_code`]: 'TC-B',
      [`${NS}:field.legal_entity_name`]: 'Company B',
      [`${NS}:field.legal_entity_is_default`]: false,
      [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
    },
  });
  if (created.outcome !== 'succeeded')
    throw new Error('company B was not created');
  await admin.query(
    `CREATE TABLE IF NOT EXISTS public.worklog_test_clock (instant timestamptz, gate boolean NOT NULL DEFAULT false);
     GRANT SELECT ON public.worklog_test_clock TO PUBLIC;
     INSERT INTO public.worklog_test_clock VALUES (NULL, false);
     CREATE OR REPLACE FUNCTION north_star_internal.worklog_now() RETURNS timestamptz LANGUAGE plpgsql VOLATILE
       SET search_path = pg_catalog, pg_temp AS $$
       DECLARE i timestamptz; g boolean; BEGIN
         SELECT instant, gate INTO i, g FROM public.worklog_test_clock;
         IF g THEN PERFORM pg_advisory_lock_shared(4242); PERFORM pg_advisory_unlock_shared(4242); END IF;
         RETURN coalesce(i, clock_timestamp()); END $$;`,
  );
  const person = async (actor: DemoActor, display: string): Promise<Person> => {
    const principal = await principalOf(actor);
    await admin.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`,
      [tenant, environment, principal, randomBytes(32), display],
    );
    return { actor, principal, name: display, worker: '' };
  };
  const ana = await person('manager', 'Ana Ruiz');
  const ben = await person('buyer', 'Ben Okafor');
  const party = async (label: string) => {
    const recordId = randomUUID();
    const made = await world.invoke('party_create', {
      recordId,
      values: {
        [`${NS}:field.party_name`]: label,
        [`${NS}:field.party_number`]: `W-${recordId.slice(0, 8)}`,
      },
      relations: {},
    });
    if (made.outcome !== 'succeeded') throw new Error('party not created');
    const role = await world.invoke('party_role_create', {
      recordId: randomUUID(),
      values: {
        [`${NS}:field.party_role_kind`]: `${NS}:option.worker`,
        [`${NS}:field.party_role_status`]: `${NS}:option.active`,
      },
      relations: { [`${NS}:relation.party_role_party`]: recordId },
    });
    if (role.outcome !== 'succeeded')
      throw new Error('worker role not created');
    return recordId;
  };
  const link = async (who: Person) => {
    const worker = await party(
      `${who.name} worker ${randomUUID().slice(0, 4)}`,
    );
    await admin.query(
      `UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$4
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL`,
      [tenant, environment, who.principal, ana.principal],
    );
    await admin.query(
      `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [
        tenant,
        environment,
        who.principal,
        `${NS}:entity.party`,
        worker,
        ana.principal,
      ],
    );
    who.worker = worker;
    return worker;
  };
  const invoke: WorkLogWorld['invoke'] = (
    actor,
    local,
    input,
    idempotencyKey,
  ) =>
    world.invoke(local, input as never, {
      actor,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });
  const result = (r: Awaited<ReturnType<World['invoke']>>) =>
    r.capabilityResult as Record<string, unknown>;
  const made: WorkLogWorld = {
    world,
    admin,
    runtimePool,
    tenant,
    environment,
    companyB,
    ana,
    ben,
    async clock(instant) {
      await admin.query('UPDATE public.worklog_test_clock SET instant=$1', [
        instant,
      ]);
    },
    async record(local, label, company = COMPANY, recordId = randomUUID()) {
      const made = await world.invoke(`${local}_create`, {
        recordId,
        legalEntityId: company,
        values: { [`${NS}:field.${local}_name`]: label },
        relations: {},
      });
      if (made.outcome !== 'succeeded') throw new Error(`no ${local} created`);
      return recordId;
    },
    invoke,
    async add(who, local, recordId, arguments_, key) {
      return result(
        await invoke(
          who.actor,
          op(local),
          { recordId, arguments: arguments_ },
          key,
        ),
      );
    },
    async entries(actor, local, recordId, company = COMPANY) {
      return run(actor, async (view) => {
        const read = await world.runtime.queryGateway.invoke(view, {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: ENTRIES(local),
          arguments: { recordId, [SCOPE(local)]: company },
        } as never);
        return (read.records[0]?.values[ENTRIES_METRIC(local)] ?? []) as Record<
          string,
          unknown
        >[];
      });
    },
    run,
    asRuntime(actor, body) {
      return run(actor, (view) =>
        withTrustedRequestRead(
          runtimePool,
          trustedContextForRequestRuntimeView(view),
          (client) => body(client, view),
        ),
      );
    },
    asRuntimeWrite(actor, body) {
      return run(actor, (view) =>
        withTrustedRequestTransaction(
          runtimePool,
          trustedContextForRequestRuntimeView(view),
          (client) => body(client, view),
          'read committed',
        ),
      );
    },
    async entryRows() {
      return (
        await admin.query(
          'SELECT * FROM platform.work_log_entries WHERE tenant_id=$1 ORDER BY entry_no, entry_id',
          [tenant],
        )
      ).rows;
    },
    link,
    async close() {
      if (!opened.delete(made)) return;
      await admin.end();
      await runtimePool.end();
      await world.close();
    },
  };
  opened.add(made);
  return made;
}

/** Moves the person's demo membership to exactly these companies (null: tenant-wide). */
export async function memberships(
  w: WorkLogWorld,
  who: Person,
  companies: readonly (string | null)[],
) {
  const { rows } = await w.admin.query<{ role_id: string }>(
    `SELECT m.role_id FROM platform.current_policy_memberships m
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND r.role_key LIKE 'local-demo%'
      ORDER BY m.granted_at LIMIT 1`,
    [w.tenant, w.environment, who.principal],
  );
  const role = rows[0]!.role_id;
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, who.principal],
  );
  for (const company of companies)
    await w.admin.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)
       ON CONFLICT (tenant_id,environment_id,principal_id,role_id,legal_entity_id) DO UPDATE SET revoked_at=NULL`,
      [w.tenant, w.environment, who.principal, role, company],
    );
}
