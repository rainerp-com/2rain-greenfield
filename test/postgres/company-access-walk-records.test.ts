// postgres-suite: postgres-64 (estimate 170 s)
/**
 * ME-2a COMPANY-ACCESS-WALK, part 2 (design read amendment 7; design note §5
 * invariant 1, §7 O1): the generic record path over an entity-owned family,
 * two companies in one tenant, and the four fixture principals of note §7 --
 * pa (A only), pb (B only), pab (A and B), pall (every company) -- plus a
 * revoked membership. One principal (the local manager) is re-scoped between
 * cases, so every case runs through the real gateway, current policy and
 * interpreter.
 *
 * Every surface class answers the same question: does a principal without a
 * permission in company B ever learn that a B row exists? "Not yours" and "not
 * there" must be one byte-identical answer: a B record id reads exactly as an
 * unknown id, and a B scope refuses exactly as an unknown company.
 *
 * The two membershipOnly bindings (the query and operation gateway boundaries,
 * current-policy.ts) admit on any membership; each case here also proves the
 * executor then checks the row's stored company.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const scope = (local: string) => `${NS}:parameter.${local}_legal_entity_scope`;
const ORDER_NOTE = (company: 'A' | 'B') => `walk order of company ${company}`;
// A company-owned type added by Customize (review finding 6): a site, and an
// asset that links to one, so a joined company-owned value is read too.
const SITE = `${NS}:entity.custom_walk_site`;
const ASSET = `${NS}:entity.custom_walk_asset`;
const SITE_NAME = `${NS}:field.custom_walk_site_name`;
const ASSET_NAME = `${NS}:field.custom_walk_asset_name`;
const SITE_NOTE = (company: 'A' | 'B') => `walk site of company ${company}`;

/** The whole answer of one read, serialized: a value or the refusal. */
async function answer(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify({ ok: await run() });
  } catch (error) {
    const e = error as {
      name?: unknown;
      code?: unknown;
      message?: unknown;
      subjectId?: unknown;
    };
    return JSON.stringify({
      refused: [e.name ?? null, e.code ?? null, e.message, e.subjectId ?? null],
    });
  }
}

test(
  'company access walk over the generic record path',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'company-walk-records',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'company-walk',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const customize = await openCustomizeService(options);
        try {
          const runtime = app.runtime;
          const types = await customize.service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Walk site',
                  companyOwnership: 'entityOwned',
                  fields: [{ label: 'Name', type: 'text' }],
                },
                {
                  kind: 'addRecordType',
                  label: 'Walk asset',
                  companyOwnership: 'entityOwned',
                  fields: [{ label: 'Name', type: 'text' }],
                },
                {
                  kind: 'addLink',
                  entity: ASSET,
                  label: 'Site',
                  target: SITE,
                  required: false,
                },
              ],
            },
            'declarativeEditor',
          );
          assert.ok(types.status === 'drafted', JSON.stringify(types));
          await customize.service.approve(types.patchId);
          await customize.service.activate(types.patchId);
          const siteLink = (await customize.service.targets()).validationTargets
            ?.find((candidate) => candidate.entityId === ASSET)
            ?.relatedFields?.find(({ fieldId }) => fieldId === SITE_NAME);
          assert.ok(siteLink, 'the asset links to a site');
          const world = worldOver(runtime, String(connection.database));
          const A = COMPANY;
          const B = randomUUID();
          const UNKNOWN = randomUUID();
          const created = await world.invoke('legal_entity_create', {
            recordId: B,
            values: {
              [`${NS}:field.legal_entity_code`]: 'WALK-B',
              [`${NS}:field.legal_entity_name`]: 'Walk company B',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const customer = app.seededRecords.find(
            (r) => r.operationId === `${NS}:operation.party_create`,
          )!.recordId;
          const order = async (company: string, note: string) => {
            const recordId = randomUUID();
            const result = await world.invoke('sales_order_create', {
              recordId,
              legalEntityId: company,
              values: {
                [`${NS}:field.sales_order_customer_party_id`]: customer,
                [`${NS}:field.sales_order_order_date`]:
                  '2026-11-01T00:00:00.000Z',
                [`${NS}:field.sales_order_currency`]: 'CAD',
                [`${NS}:field.sales_order_notes`]: note,
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          const orderA = await order(A, ORDER_NOTE('A'));
          const orderB = await order(B, ORDER_NOTE('B'));
          const site = async (company: string, name: string) => {
            const recordId = randomUUID();
            const result = await world.invoke('custom_walk_site_create', {
              recordId,
              legalEntityId: company,
              values: { [SITE_NAME]: name },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          await site(A, SITE_NOTE('A'));
          await site(B, SITE_NOTE('B'));
          const joinedSite = await site(A, 'walk joined site');
          const asset = randomUUID();
          const linked = await world.invoke('custom_walk_asset_create', {
            recordId: asset,
            legalEntityId: A,
            values: { [ASSET_NAME]: 'walk asset' },
            relations: { [siteLink.relationId]: joinedSite },
          });
          assert.equal(linked.outcome, 'succeeded', JSON.stringify(linked));

          // The manager's live memberships, re-scoped per case. The unique
          // index covers revoked rows (NULLS NOT DISTINCT), so a membership
          // is revived rather than inserted twice.
          const [tenantId, environmentId, principalId] =
            await runtime.entry.run(MANAGER, (view) =>
              Promise.resolve([
                view.tenantId,
                view.environmentId,
                view.principalId,
              ]),
            );
          const roles = (
            await pool.query<{ role_id: string }>(
              `SELECT DISTINCT role_id FROM platform.current_policy_memberships
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
              [tenantId, environmentId, principalId],
            )
          ).rows.map((row) => row.role_id);
          assert.ok(roles.length > 0, 'the manager holds memberships');
          const scopeTo = async (companies: readonly (string | null)[]) => {
            await pool.query(
              `UPDATE platform.current_policy_memberships SET revoked_at = transaction_timestamp()
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
              [tenantId, environmentId, principalId],
            );
            for (const role of roles)
              for (const company of companies)
                await pool.query(
                  `INSERT INTO platform.current_policy_memberships
                     (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                   VALUES ($1, $2, $3, $4, $5, $6)
                   ON CONFLICT (tenant_id, environment_id, principal_id, role_id, legal_entity_id)
                   DO UPDATE SET revoked_at = NULL`,
                  [
                    tenantId,
                    environmentId,
                    randomUUID(),
                    principalId,
                    role,
                    company,
                  ],
                );
          };
          const PRINCIPALS = {
            pa: [A],
            pb: [B],
            pab: [A, B],
            pall: [null],
            revoked: [],
          } as const;
          const sees = (who: keyof typeof PRINCIPALS, company: string) =>
            (PRINCIPALS[who] as readonly (string | null)[]).some(
              (c) => c === null || c === company,
            );

          const query = (queryId: string, args: Record<string, unknown>) =>
            runtime.entry.run(MANAGER, (view) =>
              runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: args as never,
              }),
            );
          const denials = async () =>
            (
              await pool.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM platform.trust_action_invocations
                  WHERE (tenant_id, environment_id) = ($1, $2) AND outcome = 'DENIED'
                    AND failure_code = 'SEMANTIC_QUERY_POLICY_DENIED'`,
                [tenantId, environmentId],
              )
            ).rows[0]!.n;
          const listArgs = (search = '') => ({
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search,
            sort: [],
          });
          const sites = (company: string) =>
            answer(async () =>
              (
                await query(`${NS}:query.custom_walk_site_list`, {
                  includeArchived: false,
                  [scope('custom_walk_site_list')]: company,
                  list: listArgs(),
                })
              ).records
                .map((r) => (r.values as Record<string, unknown>)[SITE_NAME])
                .filter(
                  (n) => typeof n === 'string' && n.startsWith('walk site'),
                )
                .sort(),
            );
          const notes = (records: readonly { values: object }[]) =>
            records
              .map(
                (r) =>
                  (r.values as Record<string, unknown>)[
                    `${NS}:field.sales_order_notes`
                  ],
              )
              .filter((n) => typeof n === 'string' && n.startsWith('walk '))
              .sort();
          const get = (recordId: string, company: string) =>
            answer(async () =>
              notes(
                (
                  await query(`${NS}:query.sales_order_get`, {
                    recordId,
                    [scope('sales_order_get')]: company,
                  })
                ).records,
              ),
            );
          const list = (company: string, search = '') =>
            answer(async () =>
              notes(
                (
                  await query(`${NS}:query.sales_order_list`, {
                    includeArchived: false,
                    [scope('sales_order_list')]: company,
                    list: {
                      cursor: null,
                      matchMode: 'substring',
                      pageSize: 100,
                      relationLabels: [],
                      schemaVersion: SHARED_LIST_QUERY_VERSION,
                      search,
                      sort: [],
                    },
                  })
                ).records,
              ),
            );
          // Draft numbers run tenant-wide (SO-000001 in A, SO-000002 in B):
          // search text matches both companies' orders; resolve is exact.
          const textQuery = (
            kind: 'search' | 'resolve',
            company: string,
            text = 'SO-0000',
          ) =>
            answer(async () =>
              notes(
                (
                  await query(`${NS}:query.sales_order_${kind}`, {
                    text,
                    [scope(`sales_order_${kind}`)]: company,
                  })
                ).records,
              ),
            );
          const eligible = (company: string) =>
            answer(() =>
              runtime.entry.run(MANAGER, (view) =>
                runtime.queryGateway.previewEligibility(
                  view,
                  `${NS}:query.sales_order_list`,
                  company,
                ),
              ),
            );
          const agent = (company: string) =>
            new OperationsAgentSession({
              runtime,
              personHeaders: MANAGER.headers,
              companyId: company,
              immediateEdits: firstPartyImmediateEdits(),
              approve: () => Promise.resolve(false),
            });
          const assistant = async (company: string) => {
            const session = agent(company);
            const listed = await session.call('erp_query', {
              queryId: `${NS}:query.sales_order_list`,
              arguments: { search: 'walk order' },
            });
            const found = await session.call('erp_discover', {
              mode: 'resolve',
              search: 'walk order',
              canonicalIds: [`${NS}:entity.sales_order`],
            });
            return JSON.stringify([listed, found]);
          };

          const cases: Array<{
            who: keyof typeof PRINCIPALS;
            label: 'A' | 'B';
            own: string;
            other: string;
            ownOrder: string;
            otherOrder: string;
          }> = [];
          const yieldCase = (
            who: keyof typeof PRINCIPALS,
            label: 'A' | 'B',
            c: {
              own: string;
              other: string;
              ownOrder: string;
              otherOrder: string;
            },
          ) => cases.push({ who, label, ...c });
          for (const who of Object.keys(PRINCIPALS) as Array<
            keyof typeof PRINCIPALS
          >)
            for (const [own, other, ownOrder, otherOrder] of [
              [A, B, orderA, orderB],
              [B, A, orderB, orderA],
            ] as const)
              yieldCase(who, own === A ? 'A' : 'B', {
                own,
                other,
                ownOrder,
                otherOrder,
              });

          /**
           * Runs one surface for every principal and company: a readable
           * company answers its own rows only; an unreadable one answers as
           * an unknown company, byte for byte.
           */
          const surface = async (
            name: string,
            read: (
              company: string,
              c: (typeof cases)[number],
            ) => Promise<string>,
            expectOwn: (label: 'A' | 'B') => string,
          ) => {
            let scopedTo: keyof typeof PRINCIPALS | null = null;
            for (const c of cases) {
              if (scopedTo !== c.who) {
                await scopeTo(PRINCIPALS[c.who]);
                scopedTo = c.who;
              }
              const got = await read(c.own, c);
              if (sees(c.who, c.own))
                assert.equal(
                  got,
                  expectOwn(c.label),
                  `company walk ${name}: ${c.who} read company ${c.label} wrongly`,
                );
              else
                assert.equal(
                  got,
                  await read(UNKNOWN, c),
                  `company walk ${name}: ${c.who} told company ${c.label} apart from an unknown company`,
                );
            }
            await scopeTo([null]);
          };
          const own = (label: 'A' | 'B') =>
            JSON.stringify({ ok: [ORDER_NOTE(label)] });

          await t.test(
            'an unscoped query takes no company operand but its own company',
            async () => {
              // The company master declares no company scope; reading another
              // company's master needs a global grant. A company operand must
              // not turn pa's grant in A into a read of B's record.
              const master = (args: Record<string, unknown>) =>
                answer(async () =>
                  (
                    await query(`${NS}:query.legal_entity_get`, args)
                  ).records.map(
                    (r) =>
                      (r.values as Record<string, unknown>)[
                        `${NS}:field.legal_entity_name`
                      ],
                  ),
                );
              await scopeTo(PRINCIPALS.pa);
              try {
                const before = await denials();
                const crossed = await master({ recordId: B, legalEntityId: A });
                assert.ok(
                  !crossed.includes('Walk company B'),
                  `company walk operand: pa read company B through a company A operand: ${crossed}`,
                );
                // Refused by the policy decision, never before it: the denial
                // is recorded like any other (review finding 7).
                assert.equal(
                  await denials(),
                  before + 1,
                  `company walk operand: the refusal recorded no denial: ${crossed}`,
                );
                assert.equal(
                  crossed,
                  await master({ recordId: UNKNOWN, legalEntityId: A }),
                  'company walk operand: company B told apart from an unknown company',
                );
                assert.equal(
                  await master({
                    recordId: B,
                    filter: { legalEntityId: A },
                  }),
                  crossed,
                  'company walk operand: a nested company operand is admitted',
                );
                assert.equal(
                  await master({ recordId: B }),
                  await master({ recordId: UNKNOWN }),
                );
                // The one admitted form: the company's own record, as the
                // ledger report anchors on it.
                assert.equal(
                  await master({ recordId: A, legalEntityId: A }),
                  JSON.stringify({ ok: ['Default legal entity'] }),
                );
              } finally {
                await scopeTo([null]);
              }
            },
          );

          await t.test(
            'an all-companies principal reads the company master as before',
            async () => {
              // Amendment 1 (single-company tenants unchanged): an unscoped
              // membership is every single-company tenant's shape. Each form
              // answers exactly what it answered before ME-2a.
              const master = (args: Record<string, unknown>) =>
                answer(async () =>
                  (
                    await query(`${NS}:query.legal_entity_get`, args)
                  ).records.map(
                    (r) =>
                      (r.values as Record<string, unknown>)[
                        `${NS}:field.legal_entity_name`
                      ],
                  ),
                );
              await scopeTo(PRINCIPALS.pall);
              assert.deepEqual(
                [
                  await master({ recordId: B }),
                  await master({ recordId: A, legalEntityId: A }),
                  await master({ recordId: B, legalEntityId: A }),
                ],
                [
                  JSON.stringify({ ok: ['Walk company B'] }),
                  JSON.stringify({ ok: ['Default legal entity'] }),
                  JSON.stringify({ ok: ['Walk company B'] }),
                ],
                'company walk all companies: pall no longer reads the company master as before',
              );
            },
          );

          await t.test(
            'a company-owned type added by Customize lists its own company only',
            () =>
              surface(
                'custom type',
                (company) => sites(company),
                (label) => JSON.stringify({ ok: [SITE_NOTE(label)] }),
              ),
          );

          await t.test(
            'a joined company-owned value is read in the read scope only',
            async () => {
              // The asset (company A) links a site; the site is then moved to
              // company B in storage (a stale link or a record that moved).
              // Read in company A, its label is gone, not company B's value.
              const label = async () => {
                const read = await query(`${NS}:query.custom_walk_asset_list`, {
                  includeArchived: false,
                  [scope('custom_walk_asset_list')]: A,
                  list: {
                    ...listArgs(),
                    relationLabels: [
                      {
                        fieldId: SITE_NAME,
                        queryId: `${NS}:query.custom_walk_site_list`,
                        relationId: siteLink.relationId,
                      },
                    ],
                  },
                });
                const row = read.records.find((r) => r.recordId === asset);
                assert.ok(row, 'company walk join: the asset was not listed');
                return JSON.stringify(
                  (
                    row as {
                      relationLabels?: Record<string, { label?: unknown }>;
                    }
                  ).relationLabels?.[siteLink.relationId]?.label ?? null,
                );
              };
              await scopeTo(PRINCIPALS.pall);
              assert.equal(await label(), JSON.stringify('walk joined site'));
              const table = physicalNameFor('table', SITE);
              // The same-company foreign key forbids this state, so the
              // update runs with triggers off: the read is the subject.
              const move = async (company: string) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    'SET LOCAL session_replication_role = replica',
                  );
                  await client.query(
                    `UPDATE north_star_module."${table}" SET legal_entity_id = $1 WHERE record_id = $2`,
                    [company, joinedSite],
                  );
                  await client.query('COMMIT');
                } finally {
                  client.release();
                }
              };
              await move(B);
              try {
                assert.equal(
                  await label(),
                  JSON.stringify(null),
                  'company walk join: a company B value was joined into a company A read',
                );
              } finally {
                await move(A);
              }
            },
          );

          await t.test('get reads the row in its stored company only', () =>
            surface(
              'get',
              async (company, c) => {
                const mine = await get(c.ownOrder, company);
                // The other company's id, asked in this company, is an unknown id.
                if (company !== UNKNOWN && sees(c.who, company))
                  assert.equal(
                    await get(c.otherOrder, company),
                    await get(randomUUID(), company),
                    `company walk get: ${c.who} told company ${c.label === 'A' ? 'B' : 'A'}'s id apart from an unknown id`,
                  );
                return mine;
              },
              own,
            ),
          );

          await t.test('list answers its own company only', () =>
            surface('list', (company) => list(company), own),
          );

          await t.test('list search finds its own company only', () =>
            surface('list search', (company) => list(company, 'walk'), own),
          );

          await t.test('search and resolve find their own company only', () =>
            surface(
              'search',
              async (company) =>
                JSON.stringify([
                  await textQuery('search', company),
                  await textQuery('resolve', company, 'SO-000001'),
                  await textQuery('resolve', company, 'SO-000002'),
                ]),
              (label) =>
                JSON.stringify([
                  own(label),
                  label === 'A' ? own('A') : JSON.stringify({ ok: [] }),
                  label === 'B' ? own('B') : JSON.stringify({ ok: [] }),
                ]),
            ),
          );

          await t.test('eligibility preview tells no company apart', () =>
            surface(
              'eligibility',
              (company) => eligible(company),
              () => JSON.stringify({ ok: 'eligible' }),
            ),
          );

          await t.test('the assistant tools read their own company only', () =>
            surface(
              'assistant',
              async (company, c) => {
                const said = await assistant(company);
                // A readable company: exactly its own values, from both tools.
                // Otherwise the whole answer, compared with an unknown company's.
                return sees(c.who, company)
                  ? JSON.stringify(
                      [ORDER_NOTE('A'), ORDER_NOTE('B')].filter((note) =>
                        said.includes(note),
                      ),
                    )
                  : said.replaceAll(company, '<company>');
              },
              (label) => JSON.stringify([ORDER_NOTE(label)]),
            ),
          );
        } finally {
          await customize.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
