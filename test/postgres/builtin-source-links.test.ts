// postgres-suite: postgres-37 (estimate 300 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { PostgresModuleStorageMaterializer } from '../../packages/postgres-provider/src/module-storage-materializer.js';
import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  COMPANY,
  NS,
  worldOver,
  type AgentWorld,
} from '../agent/agent-world.js';
import { f, q } from '../agent/arrange.js';
import { runOrders } from '../helpers/builtin-order-journey.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const entity = (name: string) => NS + ':entity.' + name;
const orders = [
  {
    source: 'purchase_order',
    target: 'job',
    label: 'Job',
    page: 'commercial_purchase_order_get',
    list: 'commercial_purchase_order_list',
  },
  {
    source: 'sales_order',
    target: 'deposit',
    label: 'Deposit',
    page: 'commercial_order_get',
    list: 'sales_order_list',
  },
] as const;
const declaration = (
  label: string,
  companyOwnership: 'entityOwned' | 'tenantShared',
) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (source: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(source),
  target: entity('custom_' + target),
  label,
});
const headers = { cookie: 'northstar-demo-actor=manager' };

async function install(
  databaseUrl: string,
  tenantSlug: string,
  patches: object[],
) {
  const opened = await openCustomizeService({ databaseUrl, tenantSlug });
  try {
    const draft = await opened.service.draft(
      { kind: 'changeSet', patches },
      'visualBuilder',
    );
    assert.ok(draft.status === 'drafted', JSON.stringify(draft));
    await opened.service.approve(draft.patchId);
    await opened.service.activate(draft.patchId);
  } finally {
    await opened.close();
  }
}

function surfaceUrl(
  base: string,
  surface: string,
  query: string,
  company: string = COMPANY,
) {
  const url = new URL('/', base);
  url.searchParams.set('surface', NS + ':surface.' + surface);
  url.searchParams.set(
    NS + ':parameter.' + query + '_legal_entity_scope',
    company,
  );
  return url;
}

async function readPage(url: URL, body?: URLSearchParams) {
  const response = await fetch(url, {
    headers,
    ...(body ? { method: 'POST', body } : {}),
  });
  const text = await response.text();
  assert.equal(response.status, 200, text.slice(-1200));
  if (url.searchParams.has('export'))
    assert.match(response.headers.get('content-type') ?? '', /^text\/csv/u);
  return text;
}

async function checkPicker(
  base: string,
  company: string,
  label: string,
  other: string,
) {
  const url = surfaceUrl(
    base,
    'purchase_order_form',
    'purchase_order_get',
    company,
  );
  const page = await readPage(url);
  const value = (name: string) => {
    const m = page.match(
      new RegExp('name="' + name + '" value="([^"]+)"', 'u'),
    );
    assert.ok(m, name);
    return m[1]!;
  };
  const search = page.match(
    /name="draftAction" value="(search:[a-f0-9-]+:northstar\.app:relation\.purchase_order_job)"/u,
  );
  assert.ok(search, 'PO create form offers the job picker');
  const results = await readPage(
    url,
    new URLSearchParams({
      draftSession: value('draftSession'),
      draftVersion: value('draftVersion'),
      draftAction: search[1]!,
    }),
  );
  assert.ok(results.includes(label), 'job picker withheld its own company');
  assert.ok(!results.includes(other), 'job picker exposed another company');
}

test(
  'built-in order links enforce company isolation across storage, editor, commercial surfaces and shared-table activation',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'builtin-links',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const options = {
          databaseUrl,
          port: 0,
          seedProfile: 'distributor',
          purchaseOrdersRequireApproval: true,
        } as const;
        const custom = await startComposedApplication({
          ...options,
          tenantSlug: 'linked',
        });
        try {
          await install(
            databaseUrl,
            'linked',
            orders.flatMap((o) => [
              declaration(o.label, 'entityOwned'),
              link(o.source, o.target, o.label),
            ]),
          );
          const plain = await startComposedApplication({
            ...options,
            tenantSlug: 'plain',
          });
          try {
            const world = worldOver(
              custom.runtime,
              String(connection.database),
              databaseUrl,
              'linked',
            );
            const control = worldOver(
              plain.runtime,
              String(connection.database),
              databaseUrl,
              'plain',
            );
            const { identity } = plain.runtime;
            const catalogPool = new pg.Pool({
              ...connection,
              user: 'north_star_module_materializer',
              max: 1,
            });
            try {
              const verifier = new PostgresModuleStorageMaterializer(
                catalogPool,
              );
              assert.deepEqual(
                (
                  await verifier.verifyLiveCatalog(
                    await trustedContext(identity),
                  )
                ).drift,
                [],
              );
            } finally {
              await catalogPool.end();
            }
            const verified = await pool.query(
              `SELECT e.result_count FROM platform.tenant_release_admissions a JOIN platform.release_verification_evidence e USING (tenant_id, environment_id, verification_evidence_id) WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.release_id=$3`,
              [
                identity.tenantId,
                identity.environmentId,
                plain.runtime.activeReleaseId,
              ],
            );
            assert.equal(verified.rowCount, 1);
            assert.ok(
              Number(verified.rows[0].result_count) > 0,
              'second tenant has serving verification evidence',
            );

            const south = randomUUID();
            assert.equal(
              (
                await world.invoke('legal_entity_create', {
                  recordId: south,
                  values: {
                    [f('legal_entity_code')]: 'SOUTH',
                    [f('legal_entity_name')]: 'South',
                    [f('legal_entity_status')]:
                      NS + ':option.legal_entity_status_active',
                    [f('legal_entity_is_default')]: false,
                  },
                })
              ).outcome,
              'succeeded',
            );
            const targets = new Map<string, string>();
            const orderIds = new Map<string, string>();
            for (const { target, label } of orders) {
              for (const [company, region] of [
                [COMPANY, 'North'],
                [south, 'South'],
              ] as const) {
                const id = randomUUID();
                const created = await world.invoke(
                  'custom_' + target + '_create',
                  {
                    recordId: id,
                    legalEntityId: company,
                    values: {
                      [f('custom_' + target + '_name')]:
                        region + ' ' + label + ' 904',
                    },
                  },
                );
                assert.equal(created.outcome, 'succeeded');
                targets.set(region + target, id);
              }
            }
            // The same manager can search both companies. The order's explicit scope selects its target list.
            await checkPicker(
              custom.baseUrl,
              COMPANY,
              'North Job 904',
              'South Job 904',
            );
            await checkPicker(
              custom.baseUrl,
              south,
              'South Job 904',
              'North Job 904',
            );
            const linkedWorld: AgentWorld = {
              ...world,
              create: async (local, values, relations = {}, recordId) => {
                const spec = orders.find((o) => o.source === local);
                const created = await world.create(
                  local,
                  values,
                  spec
                    ? {
                        ...relations,
                        [spec.target]: targets.get('North' + spec.target)!,
                      }
                    : relations,
                  recordId,
                );
                if (spec) {
                  orderIds.set(local, created.recordId);
                  const relationId =
                    NS + ':relation.' + local + '_' + spec.target;
                  const southTarget = targets.get('South' + spec.target)!;
                  const scopedInput = {
                    values: Object.fromEntries(
                      Object.entries(values).map(([key, value]) => [
                        f(local + '_' + key),
                        value,
                      ]),
                    ),
                    relations: {
                      [relationId]: southTarget,
                    },
                  };
                  const peer = await world.invoke(local + '_create', {
                    ...scopedInput,
                    recordId: randomUUID(),
                    legalEntityId: south,
                  });
                  assert.equal(
                    peer.outcome,
                    'succeeded',
                    'same manager can create the other company’s linked order',
                  );
                  for (const targetId of [southTarget, randomUUID()]) {
                    await assert.rejects(
                      () =>
                        world.invoke(local + '_create', {
                          ...scopedInput,
                          relations: { [relationId]: targetId },
                          recordId: randomUUID(),
                          legalEntityId: COMPANY,
                        }),
                      {
                        code: 'MODULE_RELATION_TARGET_NOT_FOUND',
                        subjectId: relationId,
                        message: 'relation target was not found',
                      },
                    );
                  }
                }
                if (local === 'customer_invoice')
                  assert.ok(
                    !JSON.stringify(created).includes(
                      targets.get('Northdeposit')!,
                    ),
                    'invoice inherited the deposit',
                  );
                return created;
              },
            };
            const instant = new Date().toISOString();
            const observed = await runOrders(linkedWorld, false, instant);
            assert.deepEqual(
              observed,
              await runOrders(control, false, instant),
            );

            for (const { source, target, label, page, list } of orders) {
              const relationId = NS + ':relation.' + source + '_' + target;
              const id = orderIds.get(source)!;
              const record = await world.runtime.entry.run(
                { headers },
                (view) =>
                  world.runtime.queryGateway.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: q(page),
                    arguments: {
                      recordId: id,
                      [NS + ':parameter.' + page + '_legal_entity_scope']:
                        COMPANY,
                      relationTargets: [relationId],
                    },
                  }),
              );
              assert.equal(
                record.records[0]?.relationLabels?.[relationId]?.recordId,
                targets.get('North' + target),
                'posting lost the header link',
              );
              const detail = surfaceUrl(
                custom.baseUrl,
                source + '_detail',
                page,
              );
              detail.searchParams.set('record', id);
              const listing = surfaceUrl(
                custom.baseUrl,
                source + '_list',
                list,
              );
              const csv = new URL(listing);
              csv.searchParams.set('export', 'csv');
              const otherListing = await readPage(
                surfaceUrl(custom.baseUrl, source + '_list', list, south),
              );
              assert.ok(
                otherListing.includes('South ' + label + ' 904'),
                'manager can read the other company’s linked order',
              );
              for (const url of [detail, listing, csv]) {
                const content = await readPage(url);
                assert.ok(
                  content.includes('North ' + label + ' 904'),
                  `${url.search} omitted its company label`,
                );
                assert.ok(
                  !content.includes('South ' + label + ' 904'),
                  `${url.search} exposed the other company label`,
                );
              }
            }
            const relationId = NS + ':relation.purchase_order_job';
            const constraint = physicalNameFor(
              'constraint',
              relationId + '/foreign-key',
            );
            const table = physicalNameFor('table', entity('purchase_order'));
            const column = physicalNameFor(
              'column',
              relationId + '/target-record-id',
            );
            // Observe PostgreSQL's own FK refusal and the exact constraint; there is no gateway in this check.
            const wrongCompany = () =>
              pool.query(
                `UPDATE north_star_module."${table}" SET "${column}"=$1 WHERE tenant_id=$2 AND environment_id=$3 AND record_id=$4`,
                [
                  targets.get('Southjob'),
                  world.runtime.identity.tenantId,
                  world.runtime.identity.environmentId,
                  orderIds.get('purchase_order'),
                ],
              );
            await assert.rejects(wrongCompany, { code: '23503', constraint });
            const job = await world.read(
              'custom_job',
              targets.get('Northjob')!,
            );
            await assert.rejects(
              () =>
                world.invoke('custom_job_archive', {
                  recordId: job.recordId,
                  expectedRevision: job.revision,
                }),
              { code: 'MODULE_ARCHIVE_RESTRICTED', subjectId: relationId },
            );
            await assert.rejects(
              () =>
                install(databaseUrl, 'plain', [
                  declaration('Shared job', 'tenantShared'),
                  link('purchase_order', 'shared_job', 'Job'),
                ]),
              { code: 'LIVE_SET_SHAPE_CONFLICT' },
            );
            await assert.rejects(
              wrongCompany,
              { code: '23503', constraint },
              'conflicting tenant changed the first FK',
            );
          } finally {
            await plain.close();
          }
        } finally {
          await custom.close();
        }
      },
      { dataSizeMegabytes: 2048 },
    );
  },
);
