/**
 * ROLE-SHARED-1: one application with two companies. Nora is the installed
 * owner (the demo's manager). Priya is the demo's second sign-in; she holds one
 * role in ONE company, with the grants the platform's own functions derive from
 * its rights and ticks, and nothing else.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { issueAccountGuidance } from '../../apps/web/src/ledger-refusals.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import type {
  RoleChoice,
  SharedPressList,
} from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/ledger-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from './customization-fixture.js';
import { openItemApplication, openItemAuthored } from './open-item-fixture.js';
import { formWith } from './page-form.js';
import { withEphemeralPostgres } from './postgres.js';
import { pageText } from './visible-text.js';

export const NS = 'northstar.app:';
export const NORA = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const PRIYA = { headers: { cookie: 'northstar-demo-actor=buyer' } };
export type Who = typeof NORA;
export const permission = (name: string) => `${NS}permission.${name}`;
export const field = (name: string) => `${NS}field.${name}`;
export const ledgerRole = (name: string) => `northstar.ledger:role.${name}`;

export type RoleSharedWorld = Awaited<ReturnType<typeof open>>;

const books = {
  posting: true,
  payable: true,
  spreadCosts: 'prepaid_expense',
} as const;
/** A company that made more in Customize, and what a tick may write of it: the
 * gateway and the database get the same list, as they have the contacts'. */
interface MadeByCompany {
  readonly design: readonly unknown[];
  /** Changes made on top of what that design shows. */
  readonly then?: (authored: unknown) => readonly unknown[];
  readonly list: SharedPressList;
}

async function open(
  c: pg.PoolConfig,
  pool: pg.Pool,
  tenantSlug: string,
  made?: MadeByCompany,
) {
  const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
  const app = await createComposedApplicationRuntime({
    capabilityOperationExecutorFactories: [
      INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
      RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
      ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
      ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
    ],
    compiledApplication: openItemApplication({
      ...books,
      ...(made && {
        extraPatches: [
          ...made.design,
          ...(made.then?.(
            openItemAuthored({ ...books, extraPatches: made.design }).authored,
          ) ?? []),
        ],
      }),
    }),
    ...(made && { sharedPressList: made.list }),
    databaseUrl,
    tenantSlug,
    migrationsDirectory,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    localDemoIdentity: true,
    // A list over an engine asks the plan of the storage, as a served app has it.
    documents: {},
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
  if (made)
    await pool.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.role_press_list() RETURNS jsonb
         LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $list$ SELECT '${JSON.stringify(made.list)}'::jsonb $list$`,
    );
  const world = worldOver(app, String(c.database), databaseUrl, tenantSlug);
  const { rows: tenants } = await pool.query<{ t: string; e: string }>(
    'SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
    [tenantSlug],
  );
  const scope = [tenants[0]!.t, tenants[0]!.e];
  const principalOf = (who: Who) =>
    app.entry.run(who, (view) => Promise.resolve(view.principalId));
  const priyaId = await principalOf(PRIYA);

  /** Statements as the database itself sees the tenant, and a person. */
  const trusted = async <T>(
    work: (client: pg.PoolClient) => Promise<T>,
    principal?: string,
  ): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [...scope, principal ?? ''],
      );
      const value = await work(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** The sentence or name of a refusal, or 'done'. */
  const said = (work: Promise<unknown>) =>
    work.then(
      () => 'done',
      (error: unknown) =>
        plainRefusalSentence(error) ??
        issueAccountGuidance(error) ??
        (error as { code?: string }).code ??
        (error as Error).message,
    );
  const ok = async (local: string, input: ImmutableJsonValue) => {
    const done = await world.invoke(local, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };

  let codes = 0;
  const company = async (name: string) => {
    const id = randomUUID();
    await ok('legal_entity_create', {
      recordId: id,
      relations: {},
      values: {
        [field('legal_entity_name')]: name,
        [field('legal_entity_code')]: `CO${String(++codes)}`,
        [field('legal_entity_is_default')]: false,
        [field('legal_entity_status')]:
          `${NS}option.legal_entity_status_active`,
      },
    });
    await trusted(async (client) => {
      await client.query(
        'SELECT north_star_internal.ledger_provision_company($1)',
        [id],
      );
      await client.query(
        'SELECT north_star_internal.ledger_set_books_start($1,$2)',
        [id, '2026-01-01'],
      );
      for (const [code, kind, label] of [
        ['1010', 'cash', 'Bank'],
        ['1400', 'prepaid_expense', 'Prepaid expenses'],
        ['2000', 'payable', 'Payables'],
        ['4000', 'revenue', 'Sales'],
        ['6000', 'expense', 'Expenses'],
        ['6100', 'bank_fees', 'Bank fees'],
      ] as const)
        await client.query(
          'SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),$2,$3,$4,true)',
          [id, code, ledgerRole(kind), label],
        );
    });
    return id;
  };

  /** Priya now holds exactly this role, in exactly this company. */
  const giveRole = async (
    companyId: string,
    rights: readonly string[],
    choices: readonly RoleChoice[],
    /** Beside what she holds in another company. */
    beside = false,
    /** Its own key, where the design says something of that role. */
    roleKey?: string,
  ) => {
    if (!beside)
      await pool.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=now()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
        [...scope, priyaId],
      );
    const roleId = randomUUID();
    await pool.query(
      `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)`,
      [...scope, roleId, roleKey ?? `role-${roleId}`],
    );
    await pool.query(
      `WITH app AS (SELECT platform.document_app($1,$2,release_id) AS d FROM platform.active_release_pointers
           WHERE (tenant_id,environment_id)=($1,$2)),
         role AS (SELECT jsonb_build_object('applicationPermissions',$4::jsonb,'choices',$5::jsonb) AS r)
       INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,pair->>0,pair->>1 FROM app,role,LATERAL (
         SELECT value AS pair FROM jsonb_array_elements(north_star_internal.staff_selected_grants(d,$4::jsonb,false))
         UNION ALL SELECT value FROM jsonb_array_elements(north_star_internal.staff_choice_grants(d,r))) x`,
      [
        ...scope,
        roleId,
        JSON.stringify(rights.map(permission)),
        JSON.stringify([...choices].sort()),
      ],
    );
    await pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`,
      [...scope, priyaId, roleId, companyId],
    );
    return roleId;
  };
  /** Priya also reads these types, by a right of her own that names no
   * company. It presses nothing. */
  const alsoReads = async (types: readonly string[]) => {
    const roleId = randomUUID();
    await pool.query(
      `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)`,
      [...scope, roleId, `role-${roleId}`],
    );
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT $1,$2,$3,'${NS}permission.'||t||'_read','${NS}entity.'||t FROM unnest($4::text[]) t`,
      [...scope, roleId, types],
    );
    await pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
         VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
      [...scope, priyaId, roleId],
    );
  };
  /** The tick is taken off: its grants, and no other, are gone. */
  const untick = (roleId: string, mark: string) =>
    pool.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE (tenant_id,environment_id,role_id)=($1,$2,$3) AND permission_id=$4 AND revoked_at IS NULL`,
      [...scope, roleId, `northstar.roles:permission.${mark}`],
    );

  /** A press, as a page sends it, for the company it names; or with none. */
  const press = (
    who: Who,
    local: string,
    input: ImmutableJsonValue,
    options: {
      /** A page's own press by a tick, for this company. */
      readonly tick?: string;
      readonly company?: string;
      readonly channel?: 'UI' | 'IMPORT' | 'AGENT' | 'API';
    } = {},
  ) =>
    app.entry.run(who, async (view) => {
      const operationId = `${NS}operation.${local}`;
      const { operations } = view.projections.operation.payload as unknown as {
        operations: { operationId: string; confirmation: string }[];
      };
      const definition = operations.find(
        (one) => one.operationId === operationId,
      );
      assert.ok(definition, local);
      const done = await app.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant:
            definition.confirmation === 'humanRequired'
              ? app.operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                )
              : null,
        },
        options.tick
          ? app.operationMediation.issueTickPress(view, options.tick)
          : app.operationMediation.issueInvocation(
              view,
              options.channel ?? 'UI',
              options.company,
            ),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      return done;
    });
  const read = (who: Who, type: string, recordId: string) =>
    app.entry.run(who, (view) =>
      app.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${NS}query.${type}_get`,
        arguments: { recordId },
      }),
    );
  const gateways = {
    queryGateway: app.queryGateway,
    operationGateway: app.operationGateway,
    operationMediation: app.operationMediation,
    taskInputReview: app.taskInputReview,
    recordMerges: app.recordMerges as never,
  };
  const page = (
    who: Who,
    parameters: Record<string, string>,
    form?: Record<string, string>,
  ) =>
    app.entry.run(who, (view) => {
      const url = '/?' + String(new URLSearchParams(parameters));
      return form
        ? submitSurfaceRuntimeIntent(view, url, form, gateways)
        : renderSurfaceRuntimeWithData(view, url, gateways);
    });
  /** A Task of the company's own page, typed, reviewed and confirmed by the
   * forms the page sends; what stood before the yes, and after it. */
  const task = async (
    who: Who,
    companyId: string,
    name: string,
    inputs: Readonly<Record<string, string>>,
  ): Promise<{ readonly review: string; readonly done: string }> => {
    const at = {
      surface: `${NS}surface.legal_entity_detail`,
      record: companyId,
    };
    const action = `${NS}action.bookkeeping_${name}`;
    const opened = await page(who, at);
    const started = await page(
      who,
      at,
      formWith(opened.html, `name="compositionAction" value="${action}"`),
    );
    const typed = formWith(started.html, 'name="taskToken"');
    for (const [key, given] of Object.entries(inputs))
      typed[`${NS}input.bookkeeping_${name}_${key}`] = given;
    const review = await page(who, at, { ...typed, taskStage: 'prepare' });
    if (!review.html.includes('name="preparedId"'))
      return { review: pageText(review.html), done: '' };
    const done = await page(who, at, {
      ...formWith(review.html, 'name="preparedId"'),
      taskStage: 'confirm',
    });
    return { review: pageText(review.html), done: pageText(done.html) };
  };
  return {
    task,
    gateways,
    app,
    pool,
    scope,
    world,
    trusted,
    said,
    ok,
    company,
    giveRole,
    untick,
    alsoReads,
    press,
    read,
    page,
    priyaId,
    noraId: await principalOf(NORA),
  };
}

export function withRoleSharedWorld(
  name: string,
  work: (world: RoleSharedWorld) => Promise<void>,
  made?: MadeByCompany,
): Promise<void> {
  return withEphemeralPostgres(name, async ({ connection, pool }) => {
    const world = await open(connection, pool, name, made);
    try {
      await work(world);
    } finally {
      await world.app.close();
    }
  });
}
