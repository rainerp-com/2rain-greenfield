// P2P-2 PROGRESS-CHAIN suite setup shared by test/postgres/progress-chain*.test.ts:
// one ephemeral database per declared chain (design read amendment 2), the
// chain fixture installed, and the gateway and SQL helpers the subtests use.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import type { Pool } from 'pg';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import {
  type EphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from './postgres.js';
import {
  type ChainNames,
  FABRICATOR_CHAIN,
  local,
  progressChainFixture,
  SALES_CHAIN,
} from '../fixtures/progress-chain.js';

export const id = (kind: string, name: string) =>
  'northstar.app:' + kind + '.' + name;
export const field = (name: string) => id('field', name);
export const relation = (name: string) => id('relation', name);
export const errorBody = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (err: { code?: string; message: string; subjectId?: string }) =>
      JSON.stringify({
        code: err.code,
        message: err.message,
        subjectId: err.subjectId,
      }),
  );

type Runtime = Awaited<ReturnType<typeof startRuntime>>;

async function openSuite(
  t: TestContext,
  names: ChainNames,
  label: string,
  pool: Pool,
  c: EphemeralPostgres['connection'],
  authored = progressChainFixture(names),
) {
  const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
  const initial = rentalApplication(
    authored,
    customPermissionBindings(authored),
  );
  const runtime = await startRuntime(databaseUrl, 'progress-chain', {
    compiledApplication: initial,
  });
  const runtimes = [runtime];
  let world = worldOver(runtime, String(c.database));
  const sourceType = local(names.source);
  const kinds = {
    receive: local(names.receive),
    giveBack: local(names.giveBack),
    bill: local(names.bill),
    credit: local(names.credit),
    reverse: local(names.reverse),
  };
  const table = (type: string) =>
    'north_star_module.' + physicalNameFor('table', id('entity', type));
  const createCompany = async (code: string) => {
    const recordId = randomUUID();
    const created = await world.invoke('legal_entity_create', {
      recordId,
      values: {
        [field('legal_entity_code')]: code,
        [field('legal_entity_name')]: code,
        [field('legal_entity_status')]: id(
          'option',
          'legal_entity_status_active',
        ),
        [field('legal_entity_is_default')]: false,
      },
    });
    assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
    return recordId;
  };
  const create = async (
    type: string,
    values: Record<string, string>,
    relations: Record<string, string> = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const result = await world.invoke(type + '_create', {
      recordId,
      legalEntityId: company,
      values,
      relations,
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return recordId;
  };
  const header = (type: string, company: string = COMPANY) =>
    create(type, { [field(type + '_name')]: randomUUID() }, {}, company);
  const line = (
    type: string,
    parent: string,
    qty: string,
    authority?: string,
    company: string = COMPANY,
    unit = 'each',
  ) =>
    create(
      type + '_lines',
      {
        [field(type + '_lines_line_number')]: '1',
        [field(type + '_lines_hours')]: qty,
        [field(type + '_lines_unit')]: unit,
      },
      {
        [relation(type + '_lines_parent')]: parent,
        ...(authority && {
          [relation(type + '_lines_authority')]: authority,
        }),
      },
      company,
    );
  const order = async (qty = '100', company: string = COMPANY) =>
    line(
      sourceType,
      await header(sourceType, company),
      qty,
      undefined,
      company,
    );
  type Doc = { type: string; recordId: string; revision: number };
  const draft = async (
    type: string,
    src: string,
    qty: string,
    company: string = COMPANY,
    unit = 'each',
  ): Promise<Doc> => {
    const recordId = await header(type, company);
    await line(type, recordId, qty, src, company, unit);
    return { type, recordId, revision: 1 };
  };
  const move = async (d: Doc, action: 'issue' | 'reopen') => {
    const result = await world.invoke(
      d.type + '_action_' + action,
      { recordId: d.recordId, expectedRevision: d.revision },
      { idempotencyKey: randomUUID(), channel: 'UI' },
    );
    d.revision += 1;
    return result;
  };
  // Issue a new document of `type` for `qty` against `src`.
  const post = async (type: string, src: string, qty: string) => {
    const d = await draft(type, src, qty);
    const refused = await errorBody(move(d, 'issue'));
    assert.equal(refused, null, type + ' ' + qty);
    return d;
  };
  const refusedPost = async (type: string, src: string, qty: string) => {
    const d = await draft(type, src, qty);
    const refused = await errorBody(move(d, 'issue'));
    return refused ?? '';
  };
  const nets = async (src: string) =>
    Object.fromEntries(
      (
        await pool.query<{ measure: string; net: string }>(
          `SELECT split_part(measure_id,'measure.',2) AS measure, trim_scale(sum(quantity))::text AS net
                     FROM platform.progress_allocations WHERE source_line_id=$1 GROUP BY 1`,
          [src],
        )
      ).rows.map((r) => [r.measure, r.net]),
    );
  const manager = {
    headers: { cookie: 'northstar-demo-actor=manager' },
  };
  const staged = (measure: string, recordId: string) =>
    remaining(sourceType + '_' + measure + '_remaining', recordId);
  const readRemaining = (key: string, recordId: string) =>
    runtime.entry.run(manager, (view) =>
      runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: id('query', key),
        arguments: {
          recordId,
          [id('parameter', key + '_legal_entity_scope')]: COMPANY,
        },
      }),
    );
  const remaining = async (key: string, recordId: string) => {
    const result = await readRemaining(key, recordId);
    assert.equal(result.outcome, 'exact', JSON.stringify(result));
    const { cap, consumed, remaining } = result.records[0]!.values[
      field(key)
    ] as Record<string, string>;
    return { cap, consumed, remaining };
  };
  const pinOf = (of: typeof runtime) =>
    of.entry.run(manager, async (view) => ({
      tenant: view.tenantId,
      environment: view.environmentId,
      actor: view.principalId,
      release: view.release.releaseId,
      fence: view.pointer.fence,
    }));
  const pin = await pinOf(runtime);
  // The callable definer, independently of gateway filtering.
  const sqlRead = async (
    measure: string,
    recordId: string,
    company: string = COMPANY,
    probe: {
      at?: { release: string; fence: unknown };
      revoke?: string;
    } = {},
  ) => {
    const { release, fence } = probe.at ?? pin;
    const conn = await pool.connect();
    try {
      await conn.query('BEGIN');
      if (probe.revoke) {
        const revoked = await conn.query(
          'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL',
          [pin.tenant, pin.environment, probe.revoke],
        );
        assert.ok(revoked.rowCount, probe.revoke);
      }
      await conn.query('SET LOCAL ROLE north_star_runtime');
      await conn.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [pin.tenant, pin.environment, pin.actor],
      );
      const query = [
        release,
        fence,
        id('query', sourceType + '_' + measure + '_remaining'),
        company,
      ];
      const answer = (
        await conn.query<{
          answer: Record<string, string> | null;
        }>('SELECT platform.progress_remaining($1,$2,$3,$4,$5) AS answer', [
          ...query,
          recordId,
        ])
      ).rows[0]!.answer;
      // FACTS-1: asked for its whole record at once, the line reads the same.
      const parent = (
        await pool.query<{ id: string }>(
          `SELECT ${physicalNameFor('column', relation(sourceType + '_lines_parent') + '/target-record-id')} AS id
             FROM ${table(sourceType + '_lines')} WHERE record_id = $1`,
          [recordId],
        )
      ).rows[0]?.id;
      const whole = parent
        ? (
            await conn.query<{
              answer: Record<string, Record<string, string> | null> | null;
            }>(
              'SELECT platform.progress_remaining($1,$2,$3,$4,$5,0) AS answer',
              [...query, parent],
            )
          ).rows[0]!.answer
        : null;
      const { cap, consumed, remaining: left, unit } = answer ?? {};
      assert.deepEqual(
        whole?.[recordId] ?? null,
        answer && { cap, consumed, remaining: left, unit },
        'a line asked with its whole record reads otherwise than asked alone',
      );
      return answer;
    } finally {
      await conn.query('ROLLBACK');
      conn.release();
    }
  };
  const withoutReadGrant = async (type: string, check: () => Promise<void>) => {
    const permission = id('permission', type + '_read');
    const revoked = await pool.query<{ role_id: string }>(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id',
      [pin.tenant, pin.environment, permission],
    );
    try {
      assert.ok(revoked.rowCount, permission);
      await check();
    } finally {
      await pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
        [
          pin.tenant,
          pin.environment,
          permission,
          revoked.rows.map((r) => r.role_id),
        ],
      );
    }
  };

  return {
    t,
    label,
    names,
    pool,
    authored,
    initial,
    databaseUrl,
    runtime,
    get world() {
      return world;
    },
    sourceType,
    kinds,
    table,
    createCompany,
    header,
    line,
    order,
    draft,
    move,
    post,
    refusedPost,
    nets,
    staged,
    remaining,
    readRemaining,
    pin,
    pinOf,
    sqlRead,
    withoutReadGrant,
    // Later calls go through `next` (a successor release).
    use: (next: Runtime) => {
      runtimes.push(next);
      world = worldOver(next, String(c.database));
    },
    close: async () => {
      for (const open of runtimes.reverse()) await open.close();
    },
  };
}

export type ChainSuite = Awaited<ReturnType<typeof openSuite>>;

export const CHAINS: readonly ChainNames[] = [SALES_CHAIN, FABRICATOR_CHAIN];
export const chainLabel = (names: ChainNames) =>
  names === SALES_CHAIN ? 'sales chain' : 'fabricator chain';

// The caller declares the node:test test (evidence is attributed to the file
// that declares it); this runs one chain's database and body inside it.
export async function inChain(
  t: TestContext,
  names: ChainNames,
  body: (suite: ChainSuite) => Promise<void>,
  authored?: ReturnType<typeof progressChainFixture>,
) {
  await withEphemeralPostgres(
    'progress-chain',
    async ({ connection: c, pool }) => {
      const suite = await openSuite(
        t,
        names,
        chainLabel(names),
        pool,
        c,
        authored,
      );
      try {
        await body(suite);
      } finally {
        await suite.close();
      }
    },
    // TRAIN-8: each chain installs the release lineage and successor
    // releases; the train's longer lineage filled the default 256 MB (CI).
    LINEAGE_INSTALL_VOLUME,
  );
}
