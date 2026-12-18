// postgres-suite: postgres-63 (estimate 100 s)
/**
 * ACCT-DOC-COVERAGE (slice S0 of ACCT-DOC-POSTING): the one generic count of
 * issued money documents with no journal entry, by reason, on PostgreSQL.
 * The population is the active release's open-item declarations (the fixture
 * declares three types; the credit note has no posting rule). Each subtest is
 * one claim; test/evidence/ACCT-DOC-COVERAGE.expected-red.json names the
 * control that turns it red.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { escapeIdentifier } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import {
  readPostingCoverage,
  type PostingCoverageAnswer,
} from '../../packages/postgres-provider/src/ledger-posting-coverage.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  CREDIT,
  NOTE,
  openItemApplication,
  RECEIPT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const FROM = '2020-01-01';
const TO = '2099-12-31';
/** A UTC civil day `days` from now; windows around it absorb a calendar zone. */
const offset = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test(
  'ACCT-DOC-COVERAGE: issued documents with no journal entry',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'ledger-posting-coverage',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'ledger-posting-coverage';
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          // The credit note is declared an open item with no posting rule.
          compiledApplication: openItemApplication({
            posting: ['fee_note', 'receipt'],
          }),
          databaseUrl,
          tenantSlug,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        const reader = new pg.Pool({
          ...connection,
          user: 'north_star_runtime',
          max: 1,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const ctx = (
            await pool.query<{
              tenant: string;
              environment: string;
              release: string;
              fence: string;
            }>(
              'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release,p.fence::text AS fence FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
              [tenantSlug],
            )
          ).rows[0]!;
          const scope = [ctx.tenant, ctx.environment];
          const ns = 'northstar.app:';
          const role = (name: string) => `northstar.ledger:role.${name}`;
          const ok = async (pending: ReturnType<typeof world.invoke>) => {
            const result = await pending;
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
          };
          const party = randomUUID();
          await ok(
            world.invoke('custom_account_create', {
              recordId: party,
              values: { [`${ns}field.custom_account_name`]: 'Account' },
              relations: {},
            }),
          );
          const company = async (code: string) => {
            const id = randomUUID();
            await ok(
              world.invoke('legal_entity_create', {
                recordId: id,
                relations: {},
                values: {
                  [`${ns}field.legal_entity_name`]: `Company ${code}`,
                  [`${ns}field.legal_entity_code`]: code,
                  [`${ns}field.legal_entity_is_default`]: false,
                  [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
              }),
            );
            return id;
          };
          const second = await company('COVB');
          const unbooked = await company('COVC');
          const dense = await company('COVD');
          const odd = await company('COVE');
          for (const [id, books] of [
            [COMPANY, '2000-01-01'],
            [second, '2000-01-01'],
            [unbooked, null],
            [dense, '2000-01-01'],
            [odd, '2000-01-01'],
          ] as const) {
            await pool.query(
              "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start,home_currency,home_currency_source) VALUES ($1,$2,$3,$4,'CAD','default')",
              [...scope, id, books],
            );
            await pool.query(
              'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
              [...scope, id],
            );
            for (const [code, kind] of [
              ['1100', 'receivable'],
              ['1050', 'undeposited_funds'],
              ['4000', 'revenue'],
              ['4100', 'other_income'],
            ] as const)
              await pool.query(
                'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
                [...scope, id, code, role(kind)],
              );
          }

          // Readers: `books` holds the Books read grant only; `full` may also
          // read the three declared types; `stranger` may read the credit note
          // but holds no Books read grant.
          const books = randomUUID(),
            full = randomUUID(),
            stranger = randomUUID();
          const grantRole = async (
            principal: string,
            grants: readonly [string, string][],
          ) => {
            const id = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [...scope, id, 'coverage_' + id.replaceAll('-', '')],
            );
            for (const [permission, resource] of grants)
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [...scope, id, permission, resource],
              );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
              [...scope, principal, id],
            );
          };
          const catalog = async (family: string) =>
            (
              await pool.query<{ payload: Record<string, unknown> }>(
                `SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb AS payload FROM platform.tenant_release_projection_links p
                 JOIN platform.tenant_release_chunk_links k USING(tenant_id,environment_id,release_id,projection_instance_id)
                 JOIN platform.release_artifact_blobs b ON b.content_hash=k.chunk_hash AND b.artifact_kind='projectionChunk'
                 WHERE (p.tenant_id,p.environment_id,p.release_id)=($1,$2,$3) AND p.projection_family_id=$4`,
                [
                  ...scope,
                  ctx.release,
                  `northstar.compiler:projection-family.${family}`,
                ],
              )
            ).rows.map((r) => r.payload);
          const queries = (await catalog('query-catalog')).find(
            (p) => p.kind === 'queryCatalogPayload',
          )!.queries as {
            sourceEntityId: string;
            queryType: string;
            tier: string;
            permissionId: string;
            readModel?: unknown;
          }[];
          const readOf = (entity: string) =>
            queries.find(
              (q) =>
                q.sourceEntityId === entity &&
                q.queryType === 'get' &&
                q.tier === 'q0' &&
                !q.readModel,
            )!.permissionId;
          const journal: [string, string] = [
            'northstar.ledger:permission.journal_read',
            'northstar.ledger:capability.journal',
          ];
          await grantRole(books, [journal]);
          await grantRole(full, [
            journal,
            [readOf(CREDIT), CREDIT],
            [readOf(NOTE), NOTE],
            [readOf(RECEIPT), RECEIPT],
          ]);
          await grantRole(stranger, [[readOf(CREDIT), CREDIT]]);
          const epoch = async () =>
            (
              await pool.query<{ epoch: string }>(
                "SELECT 'northstar.current-policy/'||policy_version AS epoch FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)",
                scope,
              )
            ).rows[0]?.epoch ?? 'northstar.current-policy/0';

          // The stored shape of one declared type, from the release.
          const storage = (await catalog('storage-target'))[0]!.entities as {
            entityId: string;
            physicalTableName: string;
            recordIdentity: { column: string };
            columns: { canonicalFieldId: string; physicalName: string }[];
          }[];
          const operations = (await catalog('operation-catalog'))[0]!
            .operations as {
            openItem?: {
              item?: {
                entityId: string;
                stateFieldId: string;
                numberFieldId: string;
                states: Record<string, string>;
              };
            };
          }[];
          const shape = (entity: string) => {
            const item = operations.find(
              (o) => o.openItem?.item?.entityId === entity,
            )!.openItem!.item!;
            const header = storage.find((e) => e.entityId === entity)!;
            const column = (id: string) =>
              escapeIdentifier(
                header.columns.find((c) => c.canonicalFieldId === id)!
                  .physicalName,
              );
            return {
              column,
              columnName: (id: string) =>
                header.columns.find((c) => c.canonicalFieldId === id)!
                  .physicalName,
              table: `north_star_module.${escapeIdentifier(header.physicalTableName)}`,
              record: escapeIdentifier(header.recordIdentity.column),
              recordName: header.recordIdentity.column,
              state: column(item.stateFieldId),
              number: column(item.numberFieldId),
              numberName: header.columns.find(
                (c) => c.canonicalFieldId === item.numberFieldId,
              )!.physicalName,
              states: item.states,
            };
          };
          /** An import or a future writer that bypasses the core and its triggers. */
          const bypass = async (sql: string, values: unknown[]) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SET LOCAL session_replication_role = replica',
              );
              await client.query(sql, values);
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          };

          const draft = async (
            kind: 'receipt' | 'fee_note' | 'credit_note',
            amount: string,
            options: { company?: string; currency?: string } = {},
          ) => {
            const owner = options.company ?? COMPANY;
            const field = (suffix: string) =>
              `${ns}field.custom_${kind}_${suffix}`;
            const recordId = randomUUID();
            await ok(
              world.invoke(`custom_${kind}_create`, {
                recordId,
                legalEntityId: owner,
                values: {
                  [field('name')]: 'Document',
                  [field('currency')]: options.currency ?? 'CAD',
                  [field('document_date')]: '2020-05-03',
                  ...(kind === 'receipt' && { [field('amount')]: amount }),
                },
                relations: { [`${ns}relation.custom_${kind}_account`]: party },
              }),
            );
            const ids: { recordId: string; revision: number }[] = [];
            if (kind !== 'receipt') {
              const id = randomUUID();
              await ok(
                world.invoke(`custom_${kind}_lines_create`, {
                  recordId: id,
                  legalEntityId: owner,
                  values: {
                    [field('lines_line_number')]: '1',
                    [field('lines_amount')]: amount,
                    ...(kind === 'fee_note' && {
                      [field('lines_item')]: role('revenue'),
                    }),
                  },
                  relations: {
                    [`${ns}relation.custom_${kind}_lines_parent`]: recordId,
                  },
                }),
              );
              ids.push({ recordId: id, revision: 1 });
            }
            return {
              recordId,
              issue: async () =>
                ok(
                  world.invoke(
                    `custom_${kind}_action_issue`,
                    {
                      recordId,
                      expectedRevision: 1,
                      arguments: {
                        total: amount,
                        ...(kind !== 'credit_note' && {
                          postingDigest: (
                            await previewPosting(
                              pool,
                              world,
                              `custom_${kind}_action_issue`,
                              recordId,
                              owner,
                            )
                          ).postingDigest,
                        }),
                        ...(kind !== 'receipt' && {
                          lineSetDigest: openItemLineSetDigest(ids),
                        }),
                      },
                    },
                    { idempotencyKey: randomUUID() },
                  ),
                ),
              withdraw: () =>
                ok(
                  world.invoke(`custom_${kind}_action_void`, {
                    recordId,
                    expectedRevision: 2,
                    arguments: {},
                  }),
                ),
            };
          };

          type Answered = Exclude<
            PostingCoverageAnswer,
            { kind: 'narrow' } | { kind: 'unavailable' }
          >;
          const read = async (
            principal: string,
            owner: string,
            window: {
              from?: string;
              to?: string;
              firstPageOnly?: boolean;
              pageSize?: number;
            } = {},
          ): Promise<PostingCoverageAnswer & { all?: Answered['rows'] }> => {
            const client = await reader.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                [...scope, principal],
              );
              const ask = {
                company: owner,
                releaseId: ctx.release,
                fence: ctx.fence,
                epoch: await epoch(),
                from: window.from ?? FROM,
                to: window.to ?? TO,
                pageSize: window.pageSize ?? 50,
              };
              let page = await readPostingCoverage(client, ask);
              if (page.kind !== 'coverage' || window.firstPageOnly) return page;
              const all = [...page.rows];
              while (page.kind === 'coverage' && page.next) {
                page = await readPostingCoverage(client, {
                  ...ask,
                  after: page.next,
                });
                assert.equal(page.kind, 'coverage');
                if (page.kind === 'coverage') all.push(...page.rows);
              }
              return { ...page, all };
            } finally {
              client.release();
            }
          };
          const covered = async (
            principal: string,
            owner: string,
            window?: { from?: string; to?: string; pageSize?: number },
          ) => {
            const answer = await read(principal, owner, window);
            assert.equal(answer.kind, 'coverage', JSON.stringify(answer));
            return answer as Answered & { all: Answered['rows'] };
          };
          const missing = (answer: Answered, currency = 'CAD') =>
            answer.missing.find((m) => m.currency_code === currency)?.count ??
            0;
          const counted = (
            answer: Answered,
            reason: string,
            currency = 'CAD',
          ) =>
            answer.totals.find(
              (r) => r.currency_code === currency && r.reason === reason,
            )?.count ?? 0;
          const reasonOf = (
            answer: { all: Answered['rows'] },
            recordId: string,
          ) =>
            answer.all.find((r) => !r.withheld && r.record_id === recordId)
              ?.reason ?? 'not listed';

          await t.test(
            'an issued document with no posting rule counts once; a posted or zero one is not missing',
            async () => {
              const before = await covered(full, COMPANY);
              const unruled = await draft('credit_note', '3');
              await unruled.issue();
              const ruled = await draft('fee_note', '4');
              await ruled.issue();
              const zero = await draft('receipt', '0');
              await zero.issue();
              const after = await covered(full, COMPANY);
              assert.equal(reasonOf(after, unruled.recordId), 'undeclared');
              assert.equal(reasonOf(after, ruled.recordId), 'not listed');
              assert.equal(reasonOf(after, zero.recordId), 'not listed');
              assert.equal(
                counted(after, 'posted') - counted(before, 'posted'),
                1,
              );
              assert.equal(
                counted(after, 'zeroTotal') - counted(before, 'zeroTotal'),
                1,
              );
              assert.equal(
                missing(after) - missing(before),
                1,
                'a zero-total or posted document was counted as missing',
              );
            },
          );

          await t.test(
            'a document issued before books start counts as not posted',
            async () => {
              const early = await draft('receipt', '5', { company: unbooked });
              await early.issue();
              const answer = await covered(full, unbooked);
              assert.equal(reasonOf(answer, early.recordId), 'booksNotStarted');
              assert.equal(
                missing(answer),
                1,
                'the unbooked company’s count included another company',
              );
            },
          );

          await t.test(
            'an issued record with no disposition at all is counted',
            async () => {
              const before = await covered(full, COMPANY);
              const note = await draft('fee_note', '6');
              const s = shape(NOTE);
              await bypass(
                `UPDATE ${s.table} SET ${s.state}=$2, ${s.number}='FN-IMPORT-1' WHERE ${s.record}=$1`,
                [note.recordId, s.states.open],
              );
              const after = await covered(full, COMPANY);
              assert.equal(
                reasonOf(after, note.recordId),
                'noDisposition',
                'an issued record with no disposition was not counted',
              );
              assert.equal(missing(after) - missing(before), 1);
            },
          );

          await t.test(
            'another company’s documents never count here',
            async () => {
              const before = await covered(full, COMPANY);
              const elsewhere = await draft('credit_note', '7', {
                company: second,
              });
              await elsewhere.issue();
              const here = await covered(full, COMPANY);
              assert.equal(reasonOf(here, elsewhere.recordId), 'not listed');
              assert.equal(
                missing(here),
                missing(before),
                'another company’s document counted in this company',
              );
              const there = await covered(full, second);
              assert.equal(reasonOf(there, elsewhere.recordId), 'undeclared');
            },
          );

          await t.test(
            'a void keeps an unposted document in its period',
            async () => {
              const doc = await draft('credit_note', '8');
              await doc.issue();
              const before = await covered(full, COMPANY);
              await doc.withdraw();
              const after = await covered(full, COMPANY);
              assert.equal(
                reasonOf(after, doc.recordId),
                'undeclared',
                'a voided document dropped out of its period',
              );
              assert.equal(
                missing(after),
                missing(before),
                'a void changed the count of its period',
              );
            },
          );

          await t.test(
            'a posted issue voided without a reversing entry is counted; a reversed one is not',
            async () => {
              const reversed = await draft('fee_note', '2');
              await reversed.issue();
              await reversed.withdraw();
              const stranded = await draft('fee_note', '9');
              await stranded.issue();
              const before = await covered(full, COMPANY);
              const s = shape(NOTE);
              await bypass(
                `UPDATE ${s.table} SET ${s.state}=$2 WHERE ${s.record}=$1`,
                [stranded.recordId, s.states.void],
              );
              const after = await covered(full, COMPANY);
              assert.equal(reasonOf(after, reversed.recordId), 'not listed');
              assert.equal(
                reasonOf(after, stranded.recordId),
                'voidNotReversed',
                'a void without a reversing entry left the count unchanged',
              );
              assert.equal(missing(after) - missing(before), 1);
            },
          );

          await t.test(
            'a document in another currency is counted under its own currency',
            async () => {
              const before = await covered(full, COMPANY);
              const foreign = await draft('credit_note', '5', {
                currency: 'USD',
              });
              await foreign.issue();
              const after = await covered(full, COMPANY);
              assert.equal(
                missing(after, 'USD') - missing(before, 'USD'),
                1,
                'a document in another currency was dropped',
              );
              assert.equal(missing(after), missing(before));
              assert.equal(
                after.all.find(
                  (r) => !r.withheld && r.record_id === foreign.recordId,
                )?.currency_code,
                'USD',
              );
            },
          );

          await t.test(
            'a reader who may not read a type sees its rows withheld and still counted',
            async () => {
              const seen = await covered(full, COMPANY);
              const blind = await covered(books, COMPANY);
              assert.deepEqual(blind.totals, seen.totals);
              assert.deepEqual(blind.missing, seen.missing);
              assert.equal(blind.all.length, seen.all.length);
              assert.ok(seen.all.some((r) => !r.withheld));
              assert.ok(
                blind.all.every(
                  (r) =>
                    r.withheld &&
                    !('record_id' in r) &&
                    !('number' in r) &&
                    !('day' in r),
                ),
                'a row named a document its reader may not read',
              );
              // The cursor names nothing either: no record, type or date of any
              // row, on a page or as the next page's seek.
              const first = await read(books, COMPANY, {
                firstPageOnly: true,
                pageSize: 1,
              });
              assert.ok(first.kind === 'coverage' && first.next !== null);
              const exposed = JSON.stringify([
                blind.all,
                first.rows,
                first.next,
              ]);
              for (const name of [
                CREDIT,
                NOTE,
                RECEIPT,
                ...seen.all.flatMap((r) =>
                  r.withheld
                    ? []
                    : [
                        r.record_id,
                        r.record_id.replaceAll('-', ''),
                        r.source_type_id,
                        ...(r.day ? [r.day] : []),
                      ],
                ),
              ])
                assert.ok(
                  !exposed.includes(name),
                  `a withheld row's cursor named a document (${name})`,
                );
              // Paging by the opaque cursor loses and repeats nothing.
              const paged = await covered(full, COMPANY, { pageSize: 2 });
              const ids = (rows: Answered['rows']) =>
                rows.map((r) => JSON.stringify(r.seek)).sort();
              assert.deepEqual(ids(paged.all), ids(seen.all));
            },
          );

          await t.test('no Books read grant, no answer', async () => {
            assert.deepEqual(
              await read(stranger, COMPANY),
              { kind: 'unavailable' },
              'a reader without the Books read grant got an answer',
            );
          });

          await t.test(
            'the period is the document date, or the issue day when the release names none',
            async () => {
              const doc = await draft('fee_note', '1');
              await doc.issue();
              const s = shape(NOTE);
              await bypass(
                `UPDATE ${s.table} SET ${s.state}=$2 WHERE ${s.record}=$1`,
                [doc.recordId, s.states.void],
              );
              const may = await covered(full, COMPANY, {
                from: '2020-05-01',
                to: '2020-05-31',
              });
              assert.equal(
                reasonOf(may, doc.recordId),
                'voidNotReversed',
                'the document was not counted in the period of its document date',
              );
              const june = await covered(full, COMPANY, {
                from: '2020-06-01',
                to: '2020-06-30',
              });
              assert.equal(
                reasonOf(june, doc.recordId),
                'not listed',
                'a document was counted outside its period',
              );
              // The credit note's release names no document date: by issue day.
              assert.equal(
                june.all.filter((r) => r.reason === 'undeclared').length,
                0,
              );
              const unruled = await draft('credit_note', '1');
              await unruled.issue();
              const around = await covered(full, COMPANY, {
                from: offset(-1),
                to: offset(1),
              });
              assert.equal(
                reasonOf(around, unruled.recordId),
                'undeclared',
                'a document with no posting rule was not counted on its issue day',
              );
              const mayAgain = await covered(full, COMPANY, {
                from: '2020-05-01',
                to: '2020-05-31',
              });
              assert.equal(
                reasonOf(mayAgain, unruled.recordId),
                'not listed',
                'a document was counted outside its period',
              );
            },
          );

          await t.test(
            'a record with neither a date nor a disposition is counted in every period',
            async () => {
              const doc = await draft('credit_note', '2');
              const s = shape(CREDIT);
              await bypass(
                `UPDATE ${s.table} SET ${s.state}=$2, ${s.number}='CN-IMPORT-1' WHERE ${s.record}=$1`,
                [doc.recordId, s.states.open],
              );
              for (const window of [
                { from: '2020-06-01', to: '2020-06-30' },
                { from: offset(0), to: offset(0) },
              ])
                assert.equal(
                  reasonOf(await covered(full, COMPANY, window), doc.recordId),
                  'noDisposition',
                  'an undated record with no disposition dropped out of a period',
                );
            },
          );

          await t.test(
            'a stored currency that is not a code is counted, not lost',
            async () => {
              const note = await draft('fee_note', '3', { company: odd });
              const s = shape(NOTE);
              await bypass(
                `UPDATE ${s.table} SET ${s.state}=$2, ${s.number}='FN-IMPORT-ODD', ${s.column(`${ns}field.custom_fee_note_currency`)}='cad' WHERE ${s.record}=$1`,
                [note.recordId, s.states.open],
              );
              const answer = await read(full, odd);
              assert.ok(
                answer.kind === 'coverage',
                'one record with an unrecognised currency made the count unavailable',
              );
              assert.equal(
                answer.missing.find((m) => m.currency_code === null)?.count,
                1,
                'the document with an unrecognised currency was not counted',
              );
              assert.equal(
                answer.all?.find(
                  (r) => !r.withheld && r.record_id === note.recordId,
                )?.currency_code,
                null,
              );
            },
          );

          await t.test(
            'an archived unposted document is still counted',
            async () => {
              const doc = await draft('credit_note', '4');
              await doc.issue();
              const before = await covered(full, COMPANY);
              const s = shape(CREDIT);
              await bypass(
                `UPDATE ${s.table} SET archived_at=statement_timestamp() WHERE ${s.record}=$1`,
                [doc.recordId],
              );
              const after = await covered(full, COMPANY);
              assert.equal(
                missing(after),
                missing(before),
                'archiving removed an unposted document from the count',
              );
              // 0106 withholds an archived record's identity from every reader
              // (filed for the mount round): listed, counted, not named.
              assert.equal(
                reasonOf(after, doc.recordId),
                'not listed',
                'an archived document was named (0106 withholds it)',
              );
              assert.equal(after.all.length, before.all.length);
            },
          );

          await t.test(
            'a company with no calendar answers unavailable, never an error',
            async () => {
              const saved = (
                await pool.query<{ name: string; rows: unknown[] }>(
                  `SELECT 'business_calendars' AS name, coalesce(jsonb_agg(to_jsonb(c)),'[]') AS rows
                     FROM platform.business_calendars c WHERE c.tenant_id=$1
                   UNION ALL SELECT 'business_calendar_versions', coalesce(jsonb_agg(to_jsonb(v)),'[]')
                     FROM platform.business_calendar_versions v WHERE v.tenant_id=$1`,
                  [ctx.tenant],
                )
              ).rows;
              for (const name of [
                'business_calendar_versions',
                'business_calendars',
              ])
                await bypass(
                  `DELETE FROM platform.${name} WHERE tenant_id=$1`,
                  [ctx.tenant],
                );
              try {
                const answer = await read(full, COMPANY).catch(
                  (error: unknown) => ({ kind: `threw: ${String(error)}` }),
                );
                assert.equal(
                  answer.kind,
                  'unavailable',
                  'a company with no calendar made the read raise',
                );
              } finally {
                for (const { name, rows } of saved)
                  await bypass(
                    `INSERT INTO platform.${name} SELECT * FROM jsonb_populate_recordset(NULL::platform.${name}, $1)`,
                    [JSON.stringify(rows)],
                  );
              }
              assert.equal((await read(full, COMPANY)).kind, 'coverage');
            },
          );

          await t.test(
            'past its budget the read answers narrow, never a partial count',
            async () => {
              const seed = await draft('credit_note', '1', { company: second });
              await seed.issue();
              const s = shape(CREDIT);
              const stored = (
                await pool.query<{ name: string }>(
                  "SELECT attname AS name FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum",
                  [s.table],
                )
              ).rows.map((r) => r.name);
              const copied = stored.map((name) =>
                name === s.recordName
                  ? 'gen_random_uuid()'
                  : name === s.numberName
                    ? `'CN-COPY-' || g`
                    : `h.${escapeIdentifier(name)}`,
              );
              await bypass(
                `INSERT INTO ${s.table} (${stored.map((n) => escapeIdentifier(n)).join(',')})
                 SELECT ${copied.join(',')} FROM ${s.table} h, generate_series(1,10000) g WHERE h.${s.record}=$1`,
                [seed.recordId],
              );
              // Compare the kind alone: a failing diff of ten thousand rows
              // would exhaust the runner's memory before it reported.
              const answer = await read(full, second, { firstPageOnly: true });
              assert.ok(
                answer.kind === 'narrow',
                `a truncated population returned a count (${answer.kind})`,
              );
            },
          );

          await t.test(
            'a narrower window is a smaller ask: the budget counts the window only',
            async () => {
              const seed = await draft('fee_note', '1', { company: dense });
              await seed.issue();
              const s = shape(NOTE);
              const dated = s.columnName(
                `${ns}field.custom_fee_note_document_date`,
              );
              const stored = (
                await pool.query<{ name: string; type: string }>(
                  "SELECT attname AS name, format_type(atttypid,atttypmod) AS type FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum",
                  [s.table],
                )
              ).rows;
              const copied = stored.map(({ name, type }) =>
                name === s.recordName
                  ? 'gen_random_uuid()'
                  : name === s.numberName
                    ? `'FN-COPY-' || g`
                    : name === dated
                      ? `CAST('2021-01-01' AS ${type})`
                      : `h.${escapeIdentifier(name)}`,
              );
              await bypass(
                `INSERT INTO ${s.table} (${stored.map((c) => escapeIdentifier(c.name)).join(',')})
                 SELECT ${copied.join(',')} FROM ${s.table} h, generate_series(1,10000) g WHERE h.${s.record}=$1`,
                [seed.recordId],
              );
              // Compare kinds first: a failing diff of ten thousand rows
              // would exhaust the runner's memory before it reported.
              const day = await read(full, dense, {
                from: '2020-05-03',
                to: '2020-05-03',
                firstPageOnly: true,
              });
              assert.ok(
                day.kind === 'coverage',
                `a one-day window answered ${day.kind}: the budget counted documents outside it`,
              );
              assert.equal(counted(day, 'posted'), 1);
              assert.equal(missing(day), 0);
              const whole = await read(full, dense, { firstPageOnly: true });
              assert.ok(
                whole.kind === 'narrow',
                `the whole window past its budget answered ${whole.kind}`,
              );
            },
          );
          await t.test(
            'TRAIN-8 (CLOSE-1 landing 5): Close reads the real count: every missing document is an exception bound by the digest',
            async () => {
              // CLOSE-1's findings (0152 ledger_close_findings) over THIS
              // world's real count, where documents are missing: the count,
              // the exception keys and the digest Close compares with the
              // person's acknowledgement come from the real answer's
              // missing[].count and rows[].seek.
              const day = offset(0);
              const client = await pool.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                  [...scope, full],
                );
                const ask = [COMPANY, ctx.release, ctx.fence, await epoch()];
                const raw = (
                  await client.query<{
                    answer: {
                      kind: string;
                      missing: { count: number }[];
                      rows: { seek: unknown }[];
                    } | null;
                  }>(
                    'SELECT platform.ledger_posting_coverage($1,$2,$3,$4,$5::date,$6::date,NULL,50) AS answer',
                    [...ask, FROM, day],
                  )
                ).rows[0]!.answer;
                assert.equal(raw?.kind, 'coverage', JSON.stringify(raw));
                const count = raw!.missing.reduce((n, m) => n + m.count, 0);
                assert.ok(
                  count >= 1 && count <= 50,
                  `the world has ${count} missing documents; the test needs 1 to 50`,
                );
                const keys = raw!.rows.map((row) => row.seek);
                assert.equal(
                  keys.length,
                  count,
                  'the real count and its listed missing documents disagree',
                );
                for (const key of keys)
                  assert.ok(
                    Array.isArray(key) && key.length === 2,
                    `a real seek key is not the two-part key Close binds: ${JSON.stringify(key)}`,
                  );
                const findings = (
                  await client.query<{ findings: Record<string, unknown> }>(
                    'SELECT north_star_internal.ledger_close_findings($1,$2,$3,$4,NULL,$5::date,$6::date) AS findings',
                    [...ask, FROM, day],
                  )
                ).rows[0]!.findings;
                assert.equal(
                  findings.coverage,
                  'known',
                  `Close did not read the real count as known: ${JSON.stringify(findings)}`,
                );
                assert.equal(findings.exceptionCount, count);
                assert.deepEqual(
                  findings.exceptions,
                  keys,
                  'Close did not list the real missing documents as its exceptions',
                );
                const expected = (
                  await client.query<{ digest: string }>(
                    "SELECT encode(sha256(convert_to(jsonb_build_object('company',$1::uuid,'from',$2::date,'through',$3::date,'exceptions',$4::jsonb)::text,'UTF8')),'hex') AS digest",
                    [COMPANY, FROM, day, JSON.stringify(keys)],
                  )
                ).rows[0]!.digest;
                assert.equal(
                  findings.digest,
                  expected,
                  'the digest Close asks the person to acknowledge does not bind the real exception keys',
                );
              } finally {
                await client.query('RESET ALL').catch(() => undefined);
                client.release();
              }
            },
          );
        } finally {
          await reader.end();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
