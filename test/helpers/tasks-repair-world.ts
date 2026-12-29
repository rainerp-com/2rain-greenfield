/**
 * TASKS-REPAIR: the company of `tasks-repair-steps.ts`, live on a database by
 * its own drafts, and its people. Nora, Ilse and Priya are three staff
 * accounts, and each press below runs with that person's own rights. A press
 * that posts is reviewed first, as on its page. The test's own: the days, the
 * account rows, the two roles as rows (the form of a role takes both as they
 * are; made live, each would be approved as long as the whole company), and a
 * file scanner that finds every photo clean.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import { roleChoiceGrants } from '../../packages/canonical-model/src/index.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { TIME_SOURCES } from '../../packages/canonical-model/src/index.js';
import { readyList } from './source-lists.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import {
  N,
  ZONE,
  at,
  entity,
  field,
  relation,
  words,
  type Json,
} from './proof-world.js';
import { withStaffOwner } from './staff-role-assignment.js';
import { nameStockSetupForDemoManager } from './stock-setup-fixture.js';
import {
  OFFICE,
  READY_MADE,
  ROLES,
  SHOP_STEPS,
  TECHNICIAN,
} from './tasks-repair-steps.js';
import { composeSteps, initialOf } from './three-in-one-setup.js';

/** What every role that is given to somebody lets them do: open the program. */
const SIGNED_IN = [
  ['semantic-query-boundary', 'gateway.semantic-query'],
  ['semantic-operation-boundary', 'gateway.semantic-operation'],
  ['legal-entity-read-scope', 'scope.legal-entity'],
].map(
  ([permission, resource]) =>
    [
      `northstar.runtime:permission.${permission!}`,
      `northstar.runtime:${resource!}`,
    ] as const,
);
type Run = <T>(work: (view: RequestRuntimeView) => Promise<T>) => Promise<T>;
const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];

/**
 * Stock can be written down 7 days late by the computer's own clock, which no
 * test moves, so day 12 of the month is today: the arrival of day 8 is typed
 * four days late, and what the shelf gives and takes is of today.
 */
export const DAY_OF_STOCK = 12;
export const dayOf = (n: number) =>
  new Date(Date.now() + (n - DAY_OF_STOCK) * 86_400_000).toLocaleDateString(
    'en-CA',
    { timeZone: ZONE },
  );
const plain = (error: unknown) => {
  const { code, message } = error as { code?: string; message?: string };
  return `${String(code ?? '')} ${String(message)}`;
};

type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

/** The company with the ready-made steps, then the owner's own change: each
 * step drafted as its form sends it, saved, approved and made live as one. */
async function liveCompany({ connection, pool }: Database, slug: string) {
  const ready = composeSteps(READY_MADE);
  const drafts: Json[] = [];
  const whole = composeSteps([
    ...READY_MADE,
    ...[
      ...SHOP_STEPS,
      {
        name: 'The list of clocked time',
        draft: readyList(TIME_SOURCES.entries),
      },
    ].map(({ name, draft }) => ({
      name,
      draft: (authored: Json) => {
        const made = draft(authored) as Json;
        drafts.push(made);
        return made;
      },
    })),
  ]);
  const options = {
    compiledApplication: initialOf(ready).compiled,
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
  };
  const app = await startComposedApplication({ ...options, port: 0 });
  const customize = await openCustomizeService(options);
  const close = async () => {
    await customize.close();
    await app.close();
  };
  try {
    const { service } = customize;
    const patches = drafts.flatMap((one) =>
      one.kind === 'changeSet' ? (one.patches as Json[]) : [one],
    );
    const change = await service.draft(
      { kind: 'changeSet', patches } as never,
      'visualBuilder',
    );
    assert.ok(change.status === 'drafted', JSON.stringify(change));
    await service.approve(change.patchId);
    const live = await service.activate(change.patchId);
    assert.equal(live.status, 'activated', JSON.stringify(live));

    // Every "today" of the books and of what is due is the test's own.
    await pool.query(
      'CREATE TABLE public.repair_clock(instant timestamptz NOT NULL)',
    );
    await pool.query('INSERT INTO public.repair_clock VALUES (now())');
    await pool.query('GRANT SELECT ON public.repair_clock TO PUBLIC');
    const { rows } = await pool.query<{ sql: string }>(
      `SELECT pg_get_functiondef(p.oid) AS sql
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
          AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp'`,
    );
    assert.ok(rows.length, 'no function of the books reads the day');
    for (const { sql } of rows)
      await pool.query(
        sql.replace(
          /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu,
          '(SELECT instant FROM public.repair_clock)',
        ),
      );
    /** The record's own page, as words, as the owner's screen shows it. */
    const page = async (type: string, id: string) => {
      const url = new URL('/', app.baseUrl);
      url.searchParams.set('surface', `${N}surface.${type}_detail`);
      url.searchParams.set('record', id);
      url.searchParams.set(
        `${N}parameter.${type}_get_legal_entity_scope`,
        COMPANY,
      );
      const headers = { cookie: 'northstar-demo-actor=manager' };
      return words(await (await fetch(url, { headers })).text());
    };
    return {
      app,
      service,
      installed: options.compiledApplication,
      authored: () => whole.authored,
      page,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
type Live = Omit<Awaited<ReturnType<typeof liveCompany>>, 'close'>;

async function open(
  database: Database,
  slug: string,
  work: (shop: Shop) => Promise<void>,
) {
  const { connection, pool } = database;
  const { close, ...w } = await liveCompany(database, slug);
  try {
    // The form of a role takes both as they are.
    for (const one of ROLES) assert.ok(one.draft(w.authored() as Json));
    await shopOf(connection, pool, slug, w, work);
  } finally {
    await close();
  }
}

async function shopOf(
  connection: pg.PoolConfig,
  pool: pg.Pool,
  slug: string,
  w: Live,
  work: (shop: Shop) => Promise<void>,
) {
  const manager: Run = (run) =>
    w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      run,
    );
  const realm = await manager((view) =>
    Promise.resolve({
      tenantId: view.tenantId,
      environmentId: view.environmentId,
      principal: view.principalId as string,
    }),
  );
  const { tenantId, environmentId } = realm;
  await nameStockSetupForDemoManager(pool, realm, realm.principal);
  const { permissions } = w.authored() as unknown as {
    permissions: { permissionId: string; resource: { targetId: string } }[];
  };
  /** A person has this role in this company, and no other. */
  const given = async (
    principal: string,
    role: typeof OFFICE | typeof TECHNICIAN,
  ) => {
    const named: readonly string[] = role.permissions;
    const grants = [
      ...SIGNED_IN,
      ...permissions
        .filter(({ permissionId }) => named.includes(permissionId))
        .map((one) => [one.permissionId, one.resource.targetId] as const),
      ...roleChoiceGrants(
        w.authored() as never,
        {
          applicationPermissions: named,
          choices: role.ticks,
        } as never,
      ),
    ];
    const key = randomUUID();
    await pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
      [
        tenantId,
        environmentId,
        key,
        `staff-business:${role.name.toLowerCase()}:${key}`,
      ],
    );
    for (const [permission, resource] of grants)
      await pool.query(
        'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
        [tenantId, environmentId, key, permission, resource],
      );
    await pool.query(
      'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
      [tenantId, environmentId, principal, key, COMPANY],
    );
  };
  // A second process over the same release, which takes files.
  await pool.query(
    `ALTER DATABASE "${String(connection.database)}" SET north_star.isolated_document_demo='on'`,
  );
  const files = await openComposedApplicationRuntime({
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
    documentDemoScanner: true,
    compiledApplication: w.installed,
  });
  const runtimePool = new pg.Pool({
    ...connection,
    max: 6,
    user: 'north_star_runtime',
  });
  runtimePool.on('error', () => undefined);
  try {
    await withStaffOwner(
      pool,
      connection,
      { tenantId, environmentId },
      async ({ account, erpHandle, owner }) => {
        await account('Nora Vale', owner);
        const ilse = await account('Ilse Crane');
        const priya = await account('Priya Holt');
        await given(ilse, TECHNICIAN);
        await given(priya, OFFICE);
        const views = new PostgresRequestRuntimeViewService(runtimePool);
        const policy = new PostgresCurrentPolicyGateway(runtimePool, []);
        const seat = new AuthenticatedRequestRuntimeEntryAdapter(
          staffRequestEntry(runtimePool, () => ({
            tenantId,
            environmentId,
            digest: digest(erpHandle),
            foreground: true,
          })),
          views,
          policy,
        );
        const signedIn = (principalId: string): Run => {
          const entry = new AuthenticatedRequestRuntimeEntryAdapter(
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })),
            views,
            policy,
          );
          return (run) => entry.run({}, run);
        };
        const { runtime } = w.app;
        /** What one person presses and reads. */
        const person = (run: Run) => {
          const invoke = async (operation: string, input: Json) => {
            const done = await run((view) => {
              const operationId = `${N}operation.${operation}`;
              const known = parsePinnedOperationCatalog(
                view.projections.operation.payload,
              ).find((one) => one.operationId === operationId);
              assert.ok(known, `no operation ${operation}`);
              return runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: input as never,
                  idempotencyKey: randomUUID(),
                  confirmationGrant:
                    known.confirmation === 'humanRequired'
                      ? runtime.operationMediation.issueConfirmationGrant(
                          view,
                          operationId,
                          input as never,
                        )
                      : null,
                },
                runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
              );
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
          };
          const query = (queryId: string, args: Json) =>
            run((view) =>
              runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${N}query.${queryId}`,
                arguments: args as never,
              }),
            );
          const read = async (type: string, id: string) => {
            const { records } = await query(`${type}_get`, {
              recordId: id,
              [`${N}parameter.${type}_get_legal_entity_scope`]: COMPANY,
            });
            assert.ok(records[0], `no ${type} ${id}`);
            return records[0];
          };
          const list = async (type: string, parent?: string) =>
            (
              await query(`${type}_list`, {
                includeArchived: false,
                [`${N}parameter.${type}_list_legal_entity_scope`]: COMPANY,
                list: {
                  cursor: null,
                  matchMode: 'substring',
                  pageSize: 100,
                  relationLabels: [],
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  search: '',
                  sort: [],
                  ...(parent && {
                    parentScope: {
                      recordId: parent,
                      relationId: relation(`${type}_parent`),
                    },
                  }),
                },
              })
            ).records;
          const onRecord = async (type: string, id: string, args?: Json) => ({
            recordId: id,
            expectedRevision: (await read(type, id)).revision,
            ...(args && { arguments: args }),
          });
          const values = (type: string, kind: typeof field, given: Json) =>
            Object.fromEntries(
              Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]),
            );
          const create = async (
            type: string,
            given: Json,
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            await invoke(`${type}_create`, {
              recordId,
              ...(!SHARED.includes(type) && { legalEntityId: COMPANY }),
              values: values(type, field, given),
              relations: values(type, relation, links),
            });
            return recordId;
          };
          const edit = async (type: string, id: string, given: Json) =>
            invoke(`${type}_update`, {
              ...(await onRecord(type, id)),
              patch: values(type, field, given),
            });
          const move = async (type: string, id: string, action: string) =>
            invoke(`${type}_action_${action}`, await onRecord(type, id));
          /** Reviewed, then confirmed, as the page of a posting action. */
          const post = async (
            operation: string,
            id: string,
            from?: { applicationId: string; source: string },
          ) => {
            const operationId = `${N}operation.${operation}`;
            const done = await run(async (view) => {
              const { review, grant } =
                await runtime.operationGateway.prepareIssueConfirmation(
                  view,
                  operationId,
                  id,
                  COMPANY,
                  from,
                );
              return runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: review.input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant: grant,
                },
                runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
              );
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
          };
          const voided = async (type: string, id: string) =>
            invoke(`${type}_action_void`, await onRecord(type, id, {}));
          /** Money or a credit used on a bill, and taken off it again. */
          const use = async (
            uses: string,
            type: string,
            source: string,
            target: string,
            amount: string,
          ) => {
            const applicationId = randomUUID();
            await invoke(
              `${uses}_create`,
              await onRecord(type, source, {
                lines: [{ applicationId, target, amount }],
              }),
            );
            return applicationId;
          };
          const release = async (
            uses: string,
            type: string,
            source: string,
            applicationId: string,
          ) =>
            invoke(
              `${uses}_archive`,
              await onRecord(type, source, { applicationIds: [applicationId] }),
            );
          return {
            run,
            invoke,
            read,
            list,
            onRecord,
            create,
            edit,
            move,
            post,
            voided,
            use,
            release,
            value: async (type: string, id: string, name: string) =>
              (await read(type, id)).values[field(`${type}_${name}`)] ?? null,
            state: async (type: string, id: string) =>
              String(
                (await read(type, id)).values[
                  `${N}derived_state_field.machine.${type}`
                ],
              ).split(`state.${type}_`)[1],
          };
        };

        // The owner's screen of the company: books, chart, stock accounts.
        const books = person(manager);
        const company = (args: Json) =>
          books.onRecord('legal_entity', COMPANY, args);
        await books.invoke(
          'bookkeeping_books_start_set',
          await company({ date: '2020-01-01', expectedPrior: '' }),
        );
        await books.invoke(
          'bookkeeping_chart_setup',
          await company({
            starter: 'canada',
            version: '3',
            jurisdiction: 'CA',
          }),
        );
        await books.invoke(
          'bookkeeping_account_put',
          await company({
            code: '1000',
            kind: 'cash',
            label: 'Cash on hand',
            active: 'no',
            expectedLabel: 'Cash on hand',
            expectedActive: 'yes',
          }),
        );
        /** What each account holds, debit less credit; nothing is left out. */
        const ledger = async () => {
          const { rows } = await pool.query<{ code: string; net: string }>(
            `SELECT a.account_code AS code, (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::numeric(20,2)::text AS net
               FROM platform.ledger_lines l
               JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
              WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
              GROUP BY 1 ORDER BY 1`,
            [tenantId, environmentId, COMPANY],
          );
          return Object.fromEntries(
            rows.filter(({ net }) => Number(net)).map((r) => [r.code, r.net]),
          ) as Record<string, string>;
        };
        /** What a step changed in the books, account by account. */
        const booked = async (step: () => Promise<unknown>) => {
          const before = await ledger();
          await step();
          const after = await ledger();
          return Object.fromEntries(
            [...new Set([...Object.keys(before), ...Object.keys(after)])]
              .sort()
              .map((code): [string, string] => [
                code,
                (Number(after[code] ?? 0) - Number(before[code] ?? 0)).toFixed(
                  2,
                ),
              ])
              .filter(([, net]) => Number(net)),
          );
        };
        /** Pieces on the shelf, and what they are worth. */
        const shelf = async (item: string) => {
          const { rows } = await pool.query<{ units: string; value: string }>(
            `SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text AS units,
                    (coalesce(sum(k.minor_delta),0)/100.0)::numeric(20,2)::text AS value
               FROM platform.inventory_movement_facts m
               LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
              WHERE m.company_id=$1 AND m.item_id=$2 AND m.disposition='complete'`,
            [COMPANY, item],
          );
          return `${rows[0]!.units} / ${rows[0]!.value}`;
        };
        /** The time clock, the books and what is due stand at this moment. */
        const on = async (day: number, time = '10:00') => {
          const instant = new Date(at(`${dayOf(day)}T${time}`)).toISOString();
          await pool.query('UPDATE public.repair_clock SET instant=$1', [
            instant,
          ]);
          await pool.query(
            `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${instant}'::timestamptz $$`,
          );
        };
        let parties = 0;
        const party = (name: string) =>
          books.create('party', {
            number: `C-${String((parties += 1))}`,
            name,
          });
        /** This person is this worker, as the owner's page of accounts says. */
        const worker = async (principal: string, name: string) => {
          const record = await party(name);
          await books.create(
            'party_role',
            { kind: `${N}option.worker`, status: `${N}option.active` },
            { party: record },
          );
          await pool.query(
            `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by,linked_at)
             VALUES($1,$2,$3,$4,$5,$6,$7)`,
            [
              tenantId,
              environmentId,
              principal,
              entity('party'),
              record,
              owner,
              new Date(at(`${dayOf(1)}T08:00`)).toISOString(),
            ],
          );
          return record;
        };
        await work({
          w,
          pool,
          files,
          company,
          books,
          nora: person((run) => seat.run({}, run)),
          ilse: Object.assign(person(signedIn(ilse)), { principal: ilse }),
          priya: Object.assign(person(signedIn(priya)), { principal: priya }),
          party,
          worker,
          ledger,
          booked,
          shelf,
          on,
        });
      },
    );
  } finally {
    await runtimePool.end();
    await files.close();
  }
}
/** What a press is refused with, or 'done'. */
export const refusal = (run: Promise<unknown>) => run.then(() => 'done', plain);

interface Person {
  readonly run: Run;
  invoke(
    operation: string,
    input: Json,
  ): Promise<{
    readonly readBack?: { readonly recordId: string } | null;
    readonly capabilityResult?: unknown;
  }>;
  read(
    type: string,
    id: string,
  ): Promise<{ readonly revision: number; readonly values: Json }>;
  list(
    type: string,
    parent?: string,
  ): Promise<
    readonly {
      readonly recordId: string;
      readonly revision: number;
      readonly values: Json;
    }[]
  >;
  onRecord(type: string, id: string, args?: Json): Promise<Json>;
  create(
    type: string,
    values: Json,
    links?: Record<string, string>,
  ): Promise<string>;
  edit(type: string, id: string, values: Json): Promise<unknown>;
  move(type: string, id: string, action: string): Promise<unknown>;
  post(
    operation: string,
    id: string,
    from?: { applicationId: string; source: string },
  ): Promise<unknown>;
  voided(type: string, id: string): Promise<unknown>;
  use(
    uses: string,
    type: string,
    source: string,
    target: string,
    amount: string,
  ): Promise<string>;
  release(
    uses: string,
    type: string,
    source: string,
    applicationId: string,
  ): Promise<unknown>;
  value(type: string, id: string, name: string): Promise<unknown>;
  state(type: string, id: string): Promise<string | undefined>;
}
export interface Shop {
  readonly w: Live;
  readonly pool: pg.Pool;
  readonly files: Awaited<ReturnType<typeof openComposedApplicationRuntime>>;
  readonly books: Person;
  readonly nora: Person;
  readonly ilse: Person & { readonly principal: string };
  readonly priya: Person & { readonly principal: string };
  company(args: Json): Promise<Json>;
  party(name: string): Promise<string>;
  worker(principal: string, name: string): Promise<string>;
  ledger(): Promise<Record<string, string>>;
  booked(step: () => Promise<unknown>): Promise<Record<string, string>>;
  shelf(item: string): Promise<string>;
  on(day: number, time?: string): Promise<void>;
}

export const withShop = (slug: string, work: (shop: Shop) => Promise<void>) =>
  withEphemeralPostgres(
    slug,
    (database) => open(database, slug, work),
    LINEAGE_INSTALL_VOLUME,
  );
