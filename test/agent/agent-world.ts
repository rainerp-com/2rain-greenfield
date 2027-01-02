/**
 * The arranged world the operations agent is tested and measured in: a fresh,
 * uniquely named PostgreSQL container running the composed application on the
 * `distributor` seed (the profile `pnpm dev` serves), plus the governed
 * arrange steps the ten pre-registered tasks start from.
 *
 * Arrangement goes through the same operation gateway the UI uses, on channel
 * `UI`, as the demo manager. It never goes through the agent, so a task's
 * starting state cannot depend on the thing being measured.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import {
  migrate,
  type ComposedApplicationRuntime,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';

import {
  openComposedApplicationRuntime,
  startComposedApplication,
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
} from '../../apps/api/src/composition-root.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationResultEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { priceDemoNotebook } from '../helpers/price-demo-notebook.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  databaseFingerprint,
  migrationsDigest,
  plainJsonDigest,
  preparedTemplateKey,
  preparedTemplates,
} from '../helpers/prepared-template.js';

export const NS = 'northstar.app';
export const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;

export const BUSINESS_CALENDAR = COMPOSED_APPLICATION_INVENTORY_SCOPE;

export type DemoActor = 'buyer' | 'manager';

/** A seeded master's record id, by the name it is seeded with. */
export function seededId(name: string): string {
  const found = composedApplicationSeed('distributor').find((record) =>
    Object.values(record.values).includes(name),
  );
  if (!found) throw new Error(`no seeded record named ${name}`);
  return found.recordId;
}

export interface AgentWorld {
  readonly compiledApplication?: unknown;
  /**
   * CI-SPEED-1: the prepared template this world's database was cloned from
   * (test/helpers/prepared-template.ts), or undefined when the world opened
   * its release itself (the first world over an application, a fresh
   * install, the seeded release, or an application that is not plain JSON).
   */
  readonly preparedFrom?: string;
  /**
   * CI-SPEED-2: true on the first world over given compiled application
   * bytes, which opened (installed) the release in its own database and runs
   * on that same runtime; its template is made on the next request.
   */
  readonly installedInPlace?: true;
  readonly runtime: ComposedApplicationRuntime;
  readonly databaseName: string;
  readonly databaseUrl: string;
  readonly tenantSlug: string;
  invoke(
    local: string,
    input: ImmutableJsonValue,
    options?: {
      actor?: DemoActor;
      channel?: 'AGENT' | 'UI';
      recordCompanyId?: string;
      idempotencyKey?: string;
      /** Runs after the request's view is admitted, before it is invoked. */
      afterAdmission?: () => Promise<void>;
    },
  ): Promise<SemanticOperationResultEnvelope>;
  create(
    local: string,
    values: Record<string, ImmutableJsonValue>,
    relations?: Record<string, string>,
    recordId?: string,
  ): Promise<SemanticRecordDto>;
  read(local: string, recordId: string): Promise<SemanticRecordDto>;
  list(
    queryId: string,
    filters?: {
      fieldFilters?: readonly { fieldId: string; value: string }[];
      parentScope?: { recordId: string; relationId: string };
    },
  ): Promise<readonly SemanticRecordDto[]>;
}

export interface AgentWorlds {
  /** A uniquely named copy of the seeded or migration-only template. */
  fresh(
    name: string,
    compiledApplication?: unknown,
    options?: { readonly freshInstall?: boolean },
  ): Promise<AgentWorld & { close(): Promise<void> }>;
}

const MIGRATED_DATABASE = 'agent_migrated';
const BASE_DATABASE = 'agent_base';
const TENANT_SLUG = 'agent-world';

/**
 * One PostgreSQL container, with a migration-only template for fresh installs
 * and a seeded descendant for normal worlds. Migration roles are cluster-wide,
 * so both templates share the same migration history.
 */
export async function withAgentWorlds<T>(
  label: string,
  run: (worlds: AgentWorlds) => Promise<T>,
  prepare?: (base: AgentWorld) => Promise<void>,
): Promise<T> {
  return withEphemeralPostgres(
    label,
    async ({ connection, pool }) => {
      const url = (database: string) =>
        `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
      await pool.query(`CREATE DATABASE ${MIGRATED_DATABASE}`);
      const migrated = new pg.Pool({
        ...connection,
        database: MIGRATED_DATABASE,
      });
      try {
        await migrate(migrated, 'db/migrations');
      } finally {
        await migrated.end();
      }
      await pool.query(
        `CREATE DATABASE ${BASE_DATABASE} TEMPLATE ${MIGRATED_DATABASE}`,
      );
      const base = await startComposedApplication({
        databaseUrl: url(BASE_DATABASE),
        port: 0,
        seedProfile: 'distributor',
        tenantSlug: TENANT_SLUG,
      });
      try {
        await priceDemoNotebook(base.runtime);
        await prepare?.(
          worldOver(
            base.runtime,
            BASE_DATABASE,
            url(BASE_DATABASE),
            TENANT_SLUG,
          ),
        );
      } finally {
        await base.close();
      }
      // CI-SPEED-1: later worlds over the same compiled application bytes
      // are clones of a prepared template. CI-SPEED-2 (review M1): the first
      // world of each key is opened the old way, in place, so its test runs on
      // the very runtime that installed the release; the template is made on
      // the second request for that key.
      const migrations = migrationsDigest('db/migrations');
      const keysSeen = new Set<string>();
      const templates = preparedTemplates({
        admin: pool,
        base: BASE_DATABASE,
        fingerprintOf: async (databaseName) => {
          const reader = new pg.Pool({ ...connection, database: databaseName });
          try {
            return await databaseFingerprint(reader);
          } finally {
            await reader.end();
          }
        },
      });
      return run({
        async fresh(name, compiledApplication, { freshInstall = false } = {}) {
          const databaseName = `agent_${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '_')}_${randomUUID().slice(0, 8)}`;
          const applicationDigest =
            compiledApplication === undefined || freshInstall
              ? undefined
              : plainJsonDigest(compiledApplication);
          const key =
            applicationDigest === undefined
              ? undefined
              : preparedTemplateKey(applicationDigest, migrations);
          const firstOfKey = key !== undefined && !keysSeen.has(key);
          if (key !== undefined) keysSeen.add(key);
          let preparedFrom: string | undefined;
          if (key === undefined || firstOfKey) {
            const template = freshInstall ? MIGRATED_DATABASE : BASE_DATABASE;
            await pool.query(
              `CREATE DATABASE ${databaseName} TEMPLATE ${template}`,
            );
          } else {
            preparedFrom = (
              await templates.clone(key, databaseName, async (templateName) => {
                const opened = await openComposedApplicationRuntime({
                  compiledApplication,
                  databaseUrl: url(templateName),
                  tenantSlug: TENANT_SLUG,
                });
                await opened.close();
                await settleConnections(pool, templateName);
              })
            ).databaseName;
          }
          const runtime = await openComposedApplicationRuntime({
            compiledApplication,
            databaseUrl: url(databaseName),
            tenantSlug: TENANT_SLUG,
          });
          // A world is dropped when closed: the development set makes about
          // seventy, and the container's volume holds only a few dozen.
          return Object.assign(
            worldOver(runtime, databaseName, url(databaseName), TENANT_SLUG),
            {
              compiledApplication,
              ...(preparedFrom === undefined ? {} : { preparedFrom }),
              ...(firstOfKey ? { installedInPlace: true } : {}),
              close: async () => {
                await runtime.close();
                await dropWorldDatabase(pool, databaseName);
              },
            },
          );
        },
      });
    },
    { dataSizeMegabytes: 2048 },
  );
}

/**
 * CI-FLAKES-1 (class C): `pg.Pool.end()` resolves once it has *asked* each
 * client to end, not once the backend has gone; a test's own pool (`new
 * pg.Pool({ connectionString: world.databaseUrl })`, no 'error' listener) can
 * still hold a half-closed socket here. Dropping WITH (FORCE) at that moment
 * terminates the departing backend, its FATAL 57P01 reaches the pool's idle
 * listener, and the pool re-emits it as an uncaught exception in whichever
 * test is running (booking-slot-tracked, run 48558661314). So the drop first
 * lets the backends that are already leaving leave (the race needs
 * milliseconds, so the wait is bounded at 2 s, below pg-pool's default
 * idleTimeoutMillis of 10 s: a test that never ends its pool must not have its
 * idle client time out by itself inside the wait). FORCE stays the last
 * resort for a connection that is genuinely still open, which still surfaces.
 */
async function dropWorldDatabase(
  pool: pg.Pool,
  databaseName: string,
): Promise<void> {
  await waitForDepartures(pool, databaseName);
  await pool.query(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
}

/** Lets backends that are already leaving a database leave (at most 2 s). */
async function waitForDepartures(
  pool: pg.Pool,
  databaseName: string,
): Promise<number> {
  const settleBy = performance.now() + 2_000;
  for (;;) {
    const { rows } = await pool.query<{ live: number }>(
      'SELECT count(*)::int AS live FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
      [databaseName],
    );
    if (rows[0]!.live === 0 || performance.now() >= settleBy)
      return rows[0]!.live;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/**
 * CI-SPEED-1: a template is copied only with no session connected to it. The
 * runtime that prepared it is closed; a backend still open after the bounded
 * wait is an error, never silently terminated.
 */
async function settleConnections(
  pool: pg.Pool,
  databaseName: string,
): Promise<void> {
  const live = await waitForDepartures(pool, databaseName);
  if (live !== 0)
    throw new Error(
      `PREPARED_TEMPLATE_BUSY: ${String(live)} session(s) still connected to ${databaseName} after its runtime closed`,
    );
}

export function worldOver(
  runtime: ComposedApplicationRuntime,
  databaseName: string,
  databaseUrl = '',
  tenantSlug = TENANT_SLUG,
  companyId: string = COMPANY,
): AgentWorld {
  const headers = (actor: DemoActor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
  });
  const invoke: AgentWorld['invoke'] = (local, input, options = {}) =>
    runtime.entry.run(headers(options.actor ?? 'manager'), async (view) => {
      await options.afterAdmission?.();
      const operationId = `${NS}:operation.${local}`;
      const operation = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((value) => value.operationId === operationId);
      if (!operation) throw new Error(`no operation ${operationId}`);
      return runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: options.idempotencyKey ?? randomUUID(),
          confirmationGrant:
            operation.confirmation === 'humanRequired'
              ? runtime.operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                )
              : null,
        },
        runtime.operationMediation.issueInvocation(
          view,
          options.channel ?? 'UI',
          options.recordCompanyId,
        ),
      );
    });
  const create: AgentWorld['create'] = async (
    local,
    values,
    relations = {},
    recordId = randomUUID(),
  ) => {
    const result = await invoke(`${local}_create`, {
      recordId,
      legalEntityId: companyId,
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          `${NS}:field.${local}_${name}`,
          value,
        ]),
      ),
      relations: Object.fromEntries(
        Object.entries(relations).map(([name, value]) => [
          `${NS}:relation.${local}_${name}`,
          value,
        ]),
      ),
    });
    if (result.outcome !== 'succeeded' || !result.readBack)
      throw new Error(`arrange create ${local} withheld`);
    return result.readBack;
  };
  const read: AgentWorld['read'] = (local, recordId) =>
    runtime.entry.run(headers('manager'), async (view) => {
      const result = await runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${NS}:query.${local}_get`,
        arguments: {
          recordId,
          [`${NS}:parameter.${local}_get_legal_entity_scope`]: companyId,
        },
      });
      const record = result.records[0];
      if (!record) throw new Error(`no ${local} ${recordId}`);
      return record;
    });
  const list: AgentWorld['list'] = (queryId, filters = {}) =>
    runtime.entry.run(headers('manager'), async (view) => {
      const local = queryId.split(':query.')[1]!;
      const rows: SemanticRecordDto[] = [];
      let cursor: string | null = null;
      do {
        const result: SemanticQueryResultEnvelope =
          await runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
              includeArchived: false,
              [`${NS}:parameter.${local}_legal_entity_scope`]: companyId,
              list: {
                cursor,
                matchMode: 'substring',
                pageSize: 100,
                relationLabels: [],
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
                ...(filters.fieldFilters && filters.fieldFilters.length > 0
                  ? { fieldFilters: [...filters.fieldFilters] }
                  : {}),
                ...(filters.parentScope
                  ? { parentScope: filters.parentScope }
                  : {}),
              },
            },
          });
        rows.push(...result.records);
        cursor = result.listCoverage?.nextCursor ?? null;
      } while (cursor);
      return rows;
    });
  return {
    runtime,
    databaseName,
    databaseUrl,
    tenantSlug,
    invoke,
    create,
    read,
    list,
  };
}
