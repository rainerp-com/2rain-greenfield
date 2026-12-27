/**
 * MANY-MAKERS-1: a company with books, a client and work orders, on the design
 * of `many-makers-fixture.ts`; each command is the operation a person's page
 * uses, and every figure is read as the test's own owner.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { Pool, PoolClient } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import * as customization from '../../packages/customization/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  linkedRows,
  type LinkedMaking,
} from '../../packages/postgres-provider/src/docgen-per-linked.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { migrationsDirectory } from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { designed, manyMakersDesign, PRESS } from './many-makers-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
export const MANAGER = {
  headers: { cookie: 'northstar-demo-actor=manager' },
};

export type ManyMakersWorld = Awaited<ReturnType<typeof arranged>>;

export async function withManyMakers(
  name: string,
  run: (world: ManyMakersWorld) => Promise<void>,
  members: readonly Json[] = manyMakersDesign(),
): Promise<void> {
  const authored = designed(members);
  const compiledApplication = rentalApplication(
    authored as never,
    customization.customPermissionBindings(authored),
  );
  await withEphemeralPostgres(
    name,
    async ({ pool, connection }) => {
      const runtime = await createComposedApplicationRuntime({
        compiledApplication,
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: name,
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        await run(await arranged(runtime, pool, String(connection.database)));
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

/** The same world for a file of tests: opened once, closed after the last. */
export function sharedManyMakers(
  name: string,
  members?: readonly Json[],
): { open(): Promise<ManyMakersWorld>; close(): Promise<void> } {
  let finished = () => {};
  let running: Promise<void> = Promise.resolve();
  return {
    open: () =>
      new Promise((opened, failed) => {
        running = withManyMakers(
          name,
          (world) => {
            opened(world);
            return new Promise((done) => {
              finished = done;
            });
          },
          members,
        );
        running.catch(failed);
      }),
    close: () => {
      finished();
      return running;
    },
  };
}

export async function arranged(
  runtime: Awaited<ReturnType<typeof createComposedApplicationRuntime>>,
  pool: Pool,
  database: string,
) {
  const world = worldOver(runtime, database);
  const scope = await runtime.entry.run(MANAGER, async (v) => [
    v.tenantId,
    v.environmentId,
    COMPANY,
  ]);
  await pool.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
    scope,
  );
  await pool.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
    scope,
  );
  for (const [code, kind] of [
    ['1100', 'receivable'],
    ['4000', 'revenue'],
  ] as const)
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
      [...scope, code, `northstar.ledger:role.${kind}`],
    );
  const table = (local: string) =>
    `north_star_module.${physicalNameFor('table', `${NS}entity.custom_${local}`)}`;
  const col = (local: string) =>
    physicalNameFor('column', `${NS}field.custom_${local}`);
  const link = (local: string) =>
    physicalNameFor('column', `${NS}relation.custom_${local}/target-record-id`);
  const revision = async (local: string, id: string) =>
    (
      await pool.query<{ revision: number }>(
        `SELECT revision::int FROM ${table(local)} WHERE tenant_id=$1 AND record_id=$2`,
        [scope[0], id],
      )
    ).rows[0]!.revision;
  const invoke = async (
    operation: string,
    input: Record<string, ImmutableJsonValue>,
    options: Parameters<typeof world.invoke>[2] = {},
  ) => {
    const result = await world.invoke(operation, input, options);
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result;
  };
  const client = (
    await invoke('custom_client_create', {
      recordId: randomUUID(),
      relations: {},
      values: { [`${NS}field.custom_client_name`]: 'Acme' },
    })
  ).readBack!.recordId;

  /** A work order with its hours [worked, rate] and its costs. */
  const order = async (
    name: string,
    hours: readonly (readonly [worked: string, rate: string])[],
    costs: readonly string[],
  ) => {
    const { recordId } = await world.create(
      'custom_work_order',
      { name, currency: 'CAD' },
      { client },
    );
    const lines = { hours: [] as string[], costs: [] as string[] };
    for (const [k, [worked, rate]] of hours.entries())
      lines.hours.push(
        (
          await world.create(
            'custom_work_order_hours',
            {
              line_number: String(k + 1),
              work: `${name} work ${String(k + 1)}`,
              worked,
              rate,
            },
            { parent: recordId },
          )
        ).recordId,
      );
    for (const [k, amount] of costs.entries())
      lines.costs.push(
        (
          await world.create(
            'custom_work_order_costs',
            {
              line_number: String(k + 1),
              what: `${name} cost ${String(k + 1)}`,
              amount,
            },
            { parent: recordId },
          )
        ).recordId,
      );
    return { id: recordId, ...lines };
  };
  const pressed = async (
    button: keyof typeof PRESS,
    recordId: string,
    idempotencyKey: string = randomUUID(),
    expectedRevision?: number,
  ) =>
    invoke(
      PRESS[button],
      {
        recordId,
        expectedRevision:
          expectedRevision ?? (await revision('work_order', recordId)),
      },
      { idempotencyKey },
    );
  /** The refusal of a press in its own words, or "accepted". */
  const refusal = async (run: Promise<unknown>) => {
    try {
      await run;
    } catch (error) {
      const said = error as Error & { lineRefusal?: { text: string } };
      return said.lineRefusal?.text ?? said.message;
    }
    return 'accepted';
  };
  /** Every live invoice with a line of this order, the hours' first: [stage, lines as [words, amount]]. */
  const invoices = async (name: string, kind = 'invoice') => {
    const { rows } = await pool.query<{
      id: string;
      state: string;
      lines: [string, string][];
    }>(
      `SELECT i.record_id::text AS id,
              split_part(i.${physicalNameFor('column', `${NS}derived_state_field.machine.custom_${kind}`)},'custom_${kind}_',2) AS state,
              jsonb_agg(jsonb_build_array(l.${col(`${kind}_lines_item`)}, l.${col(`${kind}_lines_amount`)}::numeric(20,2)::text)
                ORDER BY l.${col(`${kind}_lines_item`)}) AS lines
         FROM ${table(kind)} i JOIN ${table(`${kind}_lines`)} l
           ON (l.tenant_id,l.environment_id,l.${link(`${kind}_lines_parent`)})=(i.tenant_id,i.environment_id,i.record_id)
        WHERE i.tenant_id=$1 AND i.archived_at IS NULL AND l.archived_at IS NULL
          AND EXISTS (SELECT FROM ${table(`${kind}_lines`)} o WHERE o.${link(`${kind}_lines_parent`)}=i.record_id
            AND o.archived_at IS NULL AND o.${col(`${kind}_lines_item`)} LIKE $2)
        GROUP BY 1,2 ORDER BY min(l.${col(`${kind}_lines_item`)}) DESC, 1`,
      [scope[0], `${name} %`],
    );
    return rows;
  };
  const shown = async (name: string, kind = 'invoice') =>
    (await invoices(name, kind)).map(({ state, lines }) => [state, ...lines]);
  const today = (
    await pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const issue = async (id: string, total: string, kind = 'invoice') => {
    await invoke(`custom_${kind}_update`, {
      recordId: id,
      expectedRevision: await revision(kind, id),
      patch: { [`${NS}field.custom_${kind}_document_date`]: today },
    });
    const { rows } = await pool.query<{ id: string; revision: number }>(
      `SELECT record_id::text AS id, revision::int FROM ${table(`${kind}_lines`)}
        WHERE tenant_id=$1 AND ${link(`${kind}_lines_parent`)}=$2 AND archived_at IS NULL ORDER BY 1`,
      [scope[0], id],
    );
    const operation = `custom_${kind}_action_issue`;
    await invoke(operation, {
      recordId: id,
      expectedRevision: await revision(kind, id),
      arguments: {
        total,
        postingDigest: (await previewPosting(pool, world, operation, id))
          .postingDigest,
        lineSetDigest: openItemLineSetDigest(
          rows.map((l) => ({ recordId: l.id, revision: l.revision })),
        ),
      },
    });
  };
  const voidInvoice = async (id: string, kind = 'invoice') =>
    invoke(`custom_${kind}_action_void`, {
      recordId: id,
      expectedRevision: await revision(kind, id),
      arguments: {},
    });
  /** What the books hold as revenue, in cents. */
  const revenue = async () =>
    (
      await pool.query<{ net: string }>(
        `SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text AS net
           FROM platform.ledger_lines l WHERE l.tenant_id=$1 AND l.role_id='northstar.ledger:role.revenue'`,
        [scope[0]],
      )
    ).rows[0]!.net;
  /** The live requests of a work order, each with its lines, the shorter first. */
  const requests = async (orderId: string) =>
    (
      await pool.query<{ id: string; lines: string[] }>(
        `SELECT r.record_id::text AS id,
                (SELECT coalesce(jsonb_agg(l.${col('supply_request_lines_what')} ORDER BY l.${col('supply_request_lines_what')}),'[]') FROM ${table('supply_request_lines')} l
                  WHERE l.${link('supply_request_lines_parent')}=r.record_id AND l.archived_at IS NULL) AS lines
           FROM ${table('supply_request')} r
          WHERE r.tenant_id=$1 AND r.archived_at IS NULL AND r.${link('supply_request_work_order')}=$2
          ORDER BY 2`,
        [scope[0], orderId],
      )
    ).rows;
  const edit = async (
    local: string,
    recordId: string,
    patch: Record<string, ImmutableJsonValue>,
  ) =>
    invoke(`custom_${local}_update`, {
      recordId,
      expectedRevision: await revision(local, recordId),
      patch: Object.fromEntries(
        Object.entries(patch).map(([key, value]) => [
          `${NS}field.custom_${local}_${key}`,
          value,
        ]),
      ),
    });
  const archive = async (local: string, recordId: string, restore = false) =>
    invoke(`custom_${local}_${restore ? 'restore' : 'archive'}`, {
      recordId,
      expectedRevision: await revision(local, recordId),
    });
  /** Takes a request away, its lines first, as its page asks. */
  const dropRequest = async (id: string, type = 'supply_request') => {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(`${type}_lines`)}
        WHERE tenant_id=$1 AND ${link(`${type}_lines_parent`)}=$2 AND archived_at IS NULL`,
      [scope[0], id],
    );
    for (const line of rows) await archive(`${type}_lines`, line.id);
    await archive(type, id);
  };
  /** Takes a draft invoice away, its lines first, as its page asks. */
  const dropInvoice = async (id: string) => {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table('invoice_lines')}
        WHERE tenant_id=$1 AND ${link('invoice_lines_parent')}=$2 AND archived_at IS NULL`,
      [scope[0], id],
    );
    for (const line of rows) await archive('invoice_lines', line.id);
    await archive('invoice', id);
  };
  /** The lines the database lists as billed whole twice, one per bill. */
  const billedTwice = async (records?: readonly string[]) =>
    trusted(async (client) =>
      (
        await client.query<{ record: string }>(
          'SELECT record_id::text AS record FROM platform.open_item_billed_twice($1,$2::text[])',
          [COMPANY, records ?? null],
        )
      ).rows.map(({ record }) => record),
    );
  const trusted = async <T>(run: (client: PoolClient) => Promise<T>) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope.slice(0, 2),
      );
      await client.query('SET LOCAL ROLE north_star_runtime');
      return await run(client);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  /** A second bill of this line on the other type, from before 0275. */
  const pretendBilledAgain = (line: string) =>
    pool.query(
      `INSERT INTO platform.open_item_supplied_lines
       SELECT (jsonb_populate_record(s, jsonb_build_object('line_id', gen_random_uuid(), 'item_id', gen_random_uuid(),
         'supply_key', replace(s.supply_key, 'custom_invoice"', 'custom_final_invoice"')))).*
         FROM platform.open_item_supplied_lines s WHERE s.sources->0->>'recordId'=$1`,
      [line],
    );
  // MANY-MAKERS-1 (b): a project, its phases, and what a press on it does.
  /** A phase of a project, approved unless `stay`; with one task to do. */
  const phase = async (
    name: string,
    project: string,
    stay = false,
    tasks = true,
  ) => {
    const { recordId } = await world.create(
      'custom_phase',
      { name },
      { project },
    );
    if (tasks)
      await world.create(
        'custom_phase_lines',
        { line_number: '1', what: `${name} task` },
        { parent: recordId },
      );
    if (!stay)
      await invoke('custom_phase_action_approve', {
        recordId,
        expectedRevision: await revision('phase', recordId),
      });
    return recordId;
  };
  const project = async (name: string, phases: readonly string[] = []) => {
    const { recordId } = await world.create('custom_project', {
      name,
      site: `${name} site`,
    });
    const ids: string[] = [];
    for (const one of phases) ids.push(await phase(one, recordId));
    return { id: recordId, phases: ids };
  };
  /** The live jobs of these phases: [name, site, project, tasks]. */
  const jobs = async (phases: readonly string[]) =>
    (
      await pool.query<{
        id: string;
        name: string;
        site: string | null;
        project: string | null;
        steps: number;
      }>(
        `SELECT j.record_id::text AS id, j.${col('job_name')} AS name, j.${col('job_site')} AS site,
                j.${link('job_project')}::text AS project,
                (SELECT count(*)::int FROM ${table('job_lines')} l WHERE l.${link('job_lines_parent')}=j.record_id) AS steps
           FROM ${table('job')} j WHERE j.tenant_id=$1 AND j.archived_at IS NULL AND j.${link('job_phase')} = ANY($2::uuid[])
          ORDER BY 2`,
        [scope[0], phases],
      )
    ).rows;
  const pressOn = async (
    local: 'project' | 'phase',
    recordId: string,
    key: string = randomUUID(),
    at?: number,
  ) =>
    invoke(
      `custom_${local}_job_generate`,
      { recordId, expectedRevision: at ?? (await revision(local, recordId)) },
      { idempotencyKey: key },
    );
  const said = async (press: ReturnType<typeof pressOn>) =>
    (await press).capabilityResult as {
      readonly raised: readonly string[];
      readonly notes: readonly string[];
    };
  /** What the Task's review shows before anybody confirms. */
  const review = async (recordId: string, retryOf?: string) => {
    const expectedRevision = await revision('project', recordId);
    return runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.previewTaskStep(
        view,
        `${NS}operation.custom_project_job_generate`,
        {
          recordId,
          expectedRevision,
          company: COMPANY,
          ...(retryOf !== undefined && { retryOf }),
        },
      ),
    );
  };
  /** This record belongs to a second company from now on. */
  const toAnotherCompany = async (local: string, id: string) => {
    const other = randomUUID();
    await invoke('legal_entity_create', {
      recordId: other,
      relations: {},
      values: {
        [`${NS}field.legal_entity_name`]: 'Second company',
        [`${NS}field.legal_entity_code`]: other.slice(0, 6).toUpperCase(),
        [`${NS}field.legal_entity_is_default`]: false,
        [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
      },
    });
    // The database keeps a link inside one company; the press does not rest on
    // that alone, so it is let go for this one edit.
    const session = await pool.connect();
    try {
      await session.query('SET session_replication_role = replica');
      const moved = await session.query(
        `UPDATE ${table(local)} SET legal_entity_id=$2 WHERE record_id=$1`,
        [id, other],
      );
      assert.equal(moved.rowCount, 1);
    } finally {
      await session.query('RESET session_replication_role');
      session.release();
    }
  };
  /** Nobody holds this permission while `run` runs. */
  const without = async (permission: string, run: () => Promise<void>) => {
    const taken = await pool.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
      [permission],
    );
    assert.ok(taken.rowCount, `nobody held ${permission}`);
    try {
      await run();
    } finally {
      await pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
        [permission],
      );
    }
  };
  /** So many phases more like this one, each with its task, written at once. */
  const copyPhase = async (id: string, times: number) => {
    const columns = async (type: string) =>
      (
        await pool.query<{ name: string }>(
          `SELECT quote_ident(attname) AS name FROM pg_attribute
            WHERE attrelid='${table(type)}'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
        )
      ).rows.map(({ name }) => name);
    const names = await columns('phase');
    const { rows: made } = await pool.query<{ id: string }>(
      `INSERT INTO ${table('phase')} (${names.join(',')})
       SELECT ${names.map((name) => (name === 'record_id' ? 'gen_random_uuid()' : name === col('phase_name') ? "'N ' || lpad((n + 1)::text, 2, '0')" : name)).join(',')}
         FROM ${table('phase')} p, generate_series(1, $2::int) n WHERE p.record_id=$1 RETURNING record_id::text AS id`,
      [id, times],
    );
    const parent = link('phase_lines_parent');
    const cells = await columns('phase_lines');
    await pool.query(
      `INSERT INTO ${table('phase_lines')} (${cells.join(',')})
       SELECT ${cells.map((name) => (name === 'record_id' ? 'gen_random_uuid()' : name === parent ? 'x.id' : name)).join(',')}
         FROM ${table('phase_lines')} l, unnest($2::uuid[]) x(id) WHERE l.${parent}=$1`,
      [id, made.map((one) => one.id)],
    );
  };
  /**
   * Holds one database key while the presses of `start` run up to it, checks
   * that `waiters` of them wait there, does `meanwhile`, and lets go.
   */
  const heldAt = async <T>(
    key: string,
    waiters: number,
    start: () => readonly Promise<T>[],
    meanwhile: () => Promise<unknown> = () => Promise.resolve(),
  ): Promise<readonly PromiseSettledResult<T>[]> => {
    const holder = await pool.connect();
    let pressed: readonly Promise<T>[] = [];
    try {
      await holder.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [
        key,
      ]);
      pressed = start();
      void Promise.allSettled(pressed);
      const until = performance.now() + 20_000;
      for (;;) {
        const { rows } = await pool.query<{ waiting: number }>(
          `SELECT count(*)::int AS waiting FROM pg_locks w JOIN pg_locks h
             ON (h.locktype,h.classid,h.objid,h.objsubid)=(w.locktype,w.classid,w.objid,w.objsubid)
           WHERE w.locktype='advisory' AND NOT w.granted AND h.granted AND h.pid=$1`,
          [
            (
              await holder.query<{ pid: number }>(
                'SELECT pg_backend_pid() AS pid',
              )
            ).rows[0]!.pid,
          ],
        );
        if (rows[0]!.waiting === waiters) break;
        assert.ok(
          performance.now() < until,
          `the presses do not wait for one another at ${key.split(':')[0]!}`,
        );
        await new Promise((done) => setTimeout(done, 25));
      }
      await meanwhile();
    } finally {
      await holder.query('SELECT pg_advisory_unlock_all()');
      holder.release();
    }
    return Promise.allSettled(pressed);
  };
  /** One of the engine’s keys, in this company. */
  const keyOf = (name: string, ...parts: readonly string[]) =>
    `${name}:${JSON.stringify([...scope, ...parts])}`;
  /** Changes store rows as only an older program or release could. */
  const rewriting = async (
    table: 'docgen_raised_records' | 'open_item_supplied_lines',
    run: (client: PoolClient) => Promise<unknown>,
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`ALTER TABLE platform.${table} DISABLE TRIGGER ALL`);
      await run(client);
      await client.query(`ALTER TABLE platform.${table} ENABLE TRIGGER ALL`);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** One order's hours drafted on both types of invoice, from before 0275. */
  const onTwoDrafts = async (name: string) => {
    const made = await order(name, [['3', '90']], []);
    await pressed('hours', made.id);
    const released = (value: string) =>
      rewriting('open_item_supplied_lines', (client) =>
        client.query(
          `UPDATE platform.open_item_supplied_lines SET released_at=${value}
            WHERE sources->0->>'recordId'=$1 AND supply_key NOT LIKE '%custom_final_invoice"%'`,
          [made.hours[0]!],
        ),
      );
    await released('now()');
    await pressed('finalHours', made.id);
    await released('NULL');
    return {
      order: made,
      first: (await invoices(name))[0]!.id,
      second: (await invoices(name, 'final_invoice'))[0]!.id,
    };
  };
  /** So many lines of other records, each on an issued bill of long ago. */
  const billedLongAgo = (line: string, times: number) =>
    rewriting('open_item_supplied_lines', async (client) => {
      await client.query(
        `INSERT INTO platform.open_item_supplied_lines
         SELECT (jsonb_populate_record(NULL::platform.open_item_supplied_lines, to_jsonb(s) || jsonb_build_object('line_id', gen_random_uuid(), 'item_id', gen_random_uuid(),
           'issued_at', now(), 'supply_key', replace(s.supply_key, $1, x.id::text),
           'sources', jsonb_build_array(s.sources->0 || jsonb_build_object('recordId', x.id::text))))).*
           FROM (SELECT * FROM platform.open_item_supplied_lines WHERE sources->0->>'recordId'=$1 LIMIT 1) s,
             LATERAL (SELECT gen_random_uuid() AS id FROM generate_series(1,$2::int)) x`,
        [line, times],
      );
    }).then(() => pool.query('ANALYZE platform.open_item_supplied_lines'));
  /** What the press reads of the linked records, asked of the database. */
  const linkedNow = async (projectId: string) => {
    const client = await pool.connect();
    const of = (local: string) => ({
      physicalTableName: physicalNameFor(
        'table',
        `${NS}entity.custom_${local}`,
      ),
      legalEntity: { column: 'legal_entity_id' },
    });
    try {
      // As a press asks it: in the trusted tenant and environment.
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [scope[0], scope[1]],
      );
      return await linkedRows(
        client,
        {
          entity: of('phase'),
          created: of('job'),
          link: link('phase_project'),
          backLink: link('job_phase'),
          state: physicalNameFor(
            'column',
            `${NS}derived_state_field.machine.custom_phase`,
          ),
          stateIds: [`${NS}state.custom_phase_approved`],
          over: { column: undefined, stateIds: [] },
        } as unknown as LinkedMaking,
        [scope[0]!, scope[1]!],
        projectId,
        COMPANY,
        [],
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  /** Every one of these phases has a job the store knows and no link shows. */
  const forgetLinks = async (
    phases: number,
    projectId: string,
    job: string,
  ) => {
    const { rows } = await pool.query<{ name: string }>(
      `SELECT quote_ident(attname) AS name FROM pg_attribute
        WHERE attrelid='${table('job')}'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
    );
    const names = rows.map(({ name }) => name);
    await pool.query(
      `WITH phases AS (SELECT p.record_id AS phase, gen_random_uuid() AS made FROM ${table('phase')} p
          WHERE p.${link('phase_project')}=$1 ORDER BY 1 LIMIT $2),
        jobs AS (INSERT INTO ${table('job')} (${names.join(',')})
          SELECT ${names.map((name) => (name === 'record_id' ? 'phases.made' : name === link('job_phase') ? 'NULL' : `j.${name}`)).join(',')}
            FROM phases, ${table('job')} j WHERE j.record_id=$3 RETURNING record_id)
        INSERT INTO platform.docgen_raised_records (tenant_id, environment_id, legal_entity_id, source_entity_id,
          source_record_id, target_entity_id, target_record_id, operation_id, request_key, source_table)
        SELECT $4, $5, $6, '${NS}entity.custom_phase', phase, '${NS}entity.custom_job', made,
          '${NS}operation.custom_project_job_generate', gen_random_uuid(), '*' FROM phases`,
      [projectId, phases, job, ...scope],
    );
  };
  return {
    rewriting,
    onTwoDrafts,
    billedLongAgo,
    linkedNow,
    forgetLinks,
    heldAt,
    keyOf,
    toAnotherCompany,
    without,
    copyPhase,
    phase,
    project,
    jobs,
    pressOn,
    said,
    review,
    dropInvoice,
    billedTwice,
    pretendBilledAgain,
    trusted,
    dropRequest,
    runtime,
    pool,
    world,
    scope,
    client,
    table,
    col,
    link,
    revision,
    invoke,
    order,
    pressed,
    refusal,
    invoices,
    shown,
    issue,
    voidInvoice,
    revenue,
    requests,
    edit,
    archive,
  };
}
