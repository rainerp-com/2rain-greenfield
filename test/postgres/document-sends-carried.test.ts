// postgres-suite: postgres-264 (estimate 94 s)
/**
 * MARK-SENT-1, review round 1, over the posted fee note (test cases only):
 * documents taken over from an old system beside ones issued here, the
 * document's own date, and a company without a business calendar. The
 * carry-in is the kernel's (0155), written by hand as in
 * `open-item-carry-in.test.ts`; what was issued here enters whole (ADOPT-1).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { placeButtons } from '../helpers/as-saved.js';
import { engineHttp, placedButton } from '../helpers/engine-press.js';
import { escapeIdentifier } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { DOCUMENT_SEND_SUFFIX } from '../../packages/canonical-model/src/document-send.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { adoptByHand } from '../helpers/adopt-by-hand.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  issuedPapersApplication,
  NOTES_WITH_SENDING,
  papersNotSent,
} from '../helpers/issued-papers.js';
import {
  CARRY_IN_NOTE,
  line,
  NOTE,
  note,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';
const SENT = ISSUE + DOCUMENT_SEND_SUFFIX.sent;
const LIST_SCOPE = `${NS}parameter.custom_fee_note_list_legal_entity_scope`;
const GET_SCOPE = `${NS}parameter.custom_fee_note_get_legal_entity_scope`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const CARRIED = 'Taken over from your old system; sending is not recorded here';
/**
 * Days around the start of the books, a month ago: the list "Issued, not sent"
 * reaches back 400 days, so days that stand still grow too old for it.
 */
const BOOKS_START = Date.now() - 30 * 86_400_000;
const day = (fromStart: number) =>
  new Date(BOOKS_START + fromStart * 86_400_000).toISOString().slice(0, 10);
const FACT = { sentOn: day(-5), way: 'post', sentTo: 'Accounts' };

const MARK = placedButton('markSent', 'custom_fee_note', 'detail');

test(
  'MARK-SENT-1: documents taken over, the document’s own date, and no calendar',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'document-sends-carried',
      async ({ connection, pool }) => {
        const tenantSlug = 'document-sends-carried';
        const app = await startComposedApplication({
          compiledApplication: issuedPapersApplication(
            { posting: true, carryIn: 'originalGross' },
            placeButtons(
              ['custom_fee_note', 'markSent'],
              ['custom_fee_note', 'takeBackSent'],
            ),
          ),
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug,
          port: 0,
        });
        const { runtime } = app;
        try {
          const world = worldOver(runtime, String(connection.database));
          const ok = async (local: string, input: ImmutableJsonValue) => {
            const result = await world.invoke(local, input);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const { tenant, environment, release } = (
            await pool.query<{
              tenant: string;
              environment: string;
              release: string;
            }>(
              'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
              [tenantSlug],
            )
          ).rows[0]!;
          const scope = [tenant, environment];
          const account = (
            await ok('custom_account_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
            })
          ).recordId;
          const read = (recordId: string) =>
            runtime.entry.run(MANAGER, async (view) => {
              const found = await runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}query.custom_fee_note_get`,
                arguments: { recordId, [GET_SCOPE]: COMPANY },
              });
              return found.records[0]!;
            });
          const draft = async (name: string, date: string) =>
            (
              await ok('custom_fee_note_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [note('name')]: name,
                  [note('currency')]: 'CAD',
                  [note('document_date')]: date,
                },
                relations: { [NOTE_ACCOUNT]: account },
              })
            ).recordId;
          const issued = async (name: string, date: string) => {
            const recordId = await draft(name, date);
            const row = await ok('custom_fee_note_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [line('line_number')]: '1',
                [line('item')]: 'northstar.ledger:role.revenue',
                [line('amount')]: '40',
              },
              relations: { [NOTE_LINES_PARENT]: recordId },
            });
            await ok(ISSUE, {
              recordId,
              expectedRevision: (await read(recordId)).revision,
              arguments: {
                total: '40.00',
                postingDigest: (
                  await previewPosting(pool, world, ISSUE, recordId)
                ).postingDigest,
                lineSetDigest: openItemLineSetDigest([row]),
              },
            });
            return recordId;
          };
          const mark = async (recordId: string, sentOn: string) =>
            world
              .invoke(SENT, {
                recordId,
                expectedRevision: (await read(recordId)).revision,
                arguments: { ...FACT, sentOn },
              })
              .then(
                (result) => String(result.outcome),
                (error: Error) => error.message,
              );
          const page = async (
            path: string,
            form?: Readonly<Record<string, string>>,
          ) =>
            (
              await fetch(app.baseUrl + path, {
                headers: {
                  cookie: MANAGER.headers.cookie,
                  origin: app.baseUrl,
                  'sec-fetch-site': 'same-origin',
                },
                redirect: 'manual',
                ...(form
                  ? { method: 'POST', body: new URLSearchParams(form) }
                  : {}),
              })
            ).text();
          const recordPath = (recordId: string) =>
            `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_detail`, record: recordId, [GET_SCOPE]: COMPANY }).toString()}`;
          const listPath = (view: string) =>
            `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: COMPANY, view }).toString()}`;
          const notSent = () =>
            runtime.entry.run(MANAGER, (view) =>
              papersNotSent(runtime, view, COMPANY),
            );

          /** The executor's carry-in transaction, by hand (0155). */
          const carry = async (recordId: string) => {
            const projection = async (family: string) =>
              (
                await pool.query<{ p: Record<string, never[]> }>(
                  "SELECT set_config('north_star.tenant_id',$3,false),set_config('north_star.environment_id',$4,false),north_star_internal.ledger_release_projection($1,$2) AS p",
                  [
                    release,
                    `northstar.compiler:projection-family.${family}`,
                    ...scope,
                  ],
                )
              ).rows[0]!.p;
            const entity = (
              (await projection('storage-target')).entities as unknown as {
                entityId: string;
                physicalTableName: string;
                columns: { canonicalFieldId: string; physicalName: string }[];
              }[]
            ).find(({ entityId }) => entityId === NOTE)!;
            const { item } = (
              (await projection('operation-catalog')).operations as unknown as {
                operationId: string;
                openItem: {
                  item: Record<string, string> & {
                    states: Record<string, string>;
                  };
                };
              }[]
            ).find(
              ({ operationId }) => operationId === CARRY_IN_NOTE,
            )!.openItem;
            const column = (fieldId: string) =>
              escapeIdentifier(
                entity.columns.find(
                  ({ canonicalFieldId }) => canonicalFieldId === fieldId,
                )!.physicalName,
              );
            const facts = `,${column(item.stateFieldId!)}='${item.states.open!}',${column(item.numberFieldId!)}='OLD-1',${[item.totalFieldId!, item.subtotalFieldId!, item.balanceFieldId!].map((id) => `${column(id)}=40`).join()},${column(item.appliedFieldId!)}=0`;
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              const principal = randomUUID();
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [...scope, principal],
              );
              const { revision } = (
                await client.query<{ revision: string }>(
                  `UPDATE north_star_module.${escapeIdentifier(entity.physicalTableName)} SET revision=revision+1${facts}
                    WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 RETURNING revision::text`,
                  [...scope, recordId],
                )
              ).rows[0]!;
              const grant = randomUUID();
              await client.query(
                `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,
                     human_id,release_id,fence,operation_id,request_key,input,channel)
                   VALUES ($1,$2,$3,'northstar.openitem:capability.open_item_carry_in',$4,$4,$5,1,$6,gen_random_uuid(),$7,'UI')`,
                [
                  ...scope,
                  grant,
                  principal,
                  release,
                  CARRY_IN_NOTE,
                  JSON.stringify({
                    recordId,
                    expectedRevision: Number(revision) - 1,
                    arguments: { mode: 'create', outstanding: '40.00' },
                  }),
                ],
              );
              await client.query(
                'UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=gen_random_uuid(),consumed_xact=pg_current_xact_id() WHERE grant_id=$1',
                [grant],
              );
              await client.query(
                'SELECT platform.open_item_carry_in($1,$2,$3,$4)',
                [grant, release, CARRY_IN_NOTE, recordId],
              );
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK').catch(() => undefined);
              throw error;
            } finally {
              client.release();
            }
          };

          // Three documents of one company: issued here before the books
          // started and later adopted, issued here, and taken over.
          const adopted = await issued('Adopted', day(-45));
          const ordinary = await issued('Ordinary', day(-10));
          const carried = await draft('Carried', day(-56));
          // The receipt row is the gateway's; this carry-in has none.
          await pool.query(
            'ALTER TABLE platform.open_item_approval_grants DISABLE TRIGGER open_item_approval_grants_receipt',
          );
          await pool.query(
            `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)
               ON CONFLICT (tenant_id,environment_id,company_id) DO UPDATE SET books_start=excluded.books_start`,
            [...scope, COMPANY, day(0)],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
            [...scope, COMPANY],
          );
          for (const [code, kind] of [
            ['1100', 'receivable'],
            ['3900', 'opening_balance'],
            ['4000', 'revenue'],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, COMPANY, code, `northstar.ledger:role.${kind!}`],
            );
          await carry(carried);
          await adoptByHand(pool, { tenant, environment, release }, COMPANY, [
            [[NOTE, adopted]],
          ]);

          await t.test(
            'a document taken over is not waiting; one adopted and one issued here are',
            async () => {
              const waiting = await notSent();
              assert.equal(
                waiting.length,
                2,
                'a document taken over from the old system counts as not sent',
              );
              assert.ok(
                (await page(listPath(NOTES_WITH_SENDING))).includes(CARRIED),
              );
              for (const [id, waits] of [
                [adopted, true],
                [ordinary, true],
                [carried, false],
              ] as const) {
                assert.equal(waiting.includes(id), waits, id);
                const own = await page(recordPath(id));
                assert.equal(own.includes('Not sent yet.'), waits);
                assert.equal(own.includes(CARRIED), !waits);
                assert.ok(own.includes(MARK));
              }
            },
          );

          await t.test(
            'the day it was sent is not before the document’s own date',
            async () => {
              assert.match(
                await mark(ordinary, day(-11)),
                /openItem\.sendBeforeDocument/u,
                'a document was recorded as sent before its own date',
              );
              const { html: refused } = await engineHttp(
                app.baseUrl,
                MANAGER.headers,
              ).review(recordPath(ordinary), MARK, {
                sentOn: day(-11),
                way: 'post',
                sentTo: 'Accounts',
              });
              assert.match(
                refused,
                /cannot be before the document’s own date/u,
              );
              assert.equal(await mark(ordinary, day(-10)), 'succeeded');
            },
          );

          await t.test(
            'a document taken over can still be marked by hand',
            async () => {
              assert.equal(await mark(carried, FACT.sentOn), 'succeeded');
              const own = await page(recordPath(carried));
              assert.match(
                own,
                new RegExp(
                  `Sent on ${FACT.sentOn}, by post, to Accounts\\.`,
                  'u',
                ),
              );
              assert.ok(!own.includes(CARRIED));
              assert.deepEqual(await notSent(), [adopted]);
            },
          );

          await t.test(
            'without a business calendar no day is offered as the company’s',
            async () => {
              const asked = async () =>
                (
                  await engineHttp(app.baseUrl, MANAGER.headers).open(
                    recordPath(adopted),
                    MARK,
                  )
                ).html;
              assert.match(
                await asked(),
                /name="ask:sentOn"[^>]* required value="\d{4}-\d{2}-\d{2}"/u,
              );
              // Test only: no released path removes a calendar.
              await pool.query(
                'ALTER TABLE platform.business_calendars DISABLE TRIGGER USER',
              );
              await pool.query(
                `UPDATE platform.business_calendars SET environment_id=$2,company_id=gen_random_uuid() WHERE tenant_id=$1 AND company_id IS NULL`,
                scope,
              );
              const own = await asked();
              assert.match(
                own,
                /name="ask:sentOn"[^>]* required [^>]*value=""/u,
              );
              assert.match(own, /By UTC it is \d{4}-\d{2}-\d{2} now/u);
              assert.equal(await mark(adopted, day(-5)), 'succeeded');
              assert.match(
                await page(recordPath(adopted)),
                /on \d{4}-\d{2}-\d{2} \(UTC\)\./u,
              );
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
