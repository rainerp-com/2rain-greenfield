// postgres-suite: postgres-252 (estimate 80 s)
/**
 * MARK-SENT-1 on PostgreSQL, over a fee note and a receipt a person built in
 * Customize (test cases only): who sent an issued document, how, to whom and
 * when, as facts of their own under the permission of the document's own
 * Issue. One install; every subtest makes its own documents.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  DOCUMENT_SEND_REFUSALS,
  DOCUMENT_SEND_SUFFIX,
  documentSendNamed,
  type DocumentSend,
  type ShownDocumentSend,
} from '../../packages/canonical-model/src/document-send.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { documentSendOf } from '../../packages/runtime/src/document-send-operations.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  line,
  NOTE,
  note,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
  openItemApplication,
  receipt,
  RECEIPT,
  RECEIPT_ACCOUNT,
} from '../helpers/open-item-fixture.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';
const SENT = ISSUE + DOCUMENT_SEND_SUFFIX.sent;
const NOT_SENT = ISSUE + DOCUMENT_SEND_SUFFIX.notSent;
const LIST_QUERY = `${NS}query.custom_fee_note_list`;
const LIST_SCOPE = `${NS}parameter.custom_fee_note_list_legal_entity_scope`;
const GET_SCOPE = `${NS}parameter.custom_fee_note_get_legal_entity_scope`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const FACT = {
  sentOn: '2026-06-03',
  way: 'email',
  sentTo: 'Accounts, Harbour',
};

/** The manager may see every customer, so each send says to whom. */
const named = (send: DocumentSend) =>
  documentSendNamed(send as ShownDocumentSend);

const outcome = (promise: Promise<{ outcome: string }>) =>
  promise.then(
    (result) =>
      result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );

test(
  'MARK-SENT-1: an issued document is marked as sent once, by whoever may issue it',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'document-sends',
      async ({ connection, pool }) => {
        const app = await startComposedApplication({
          compiledApplication: openItemApplication(),
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'document-sends',
          port: 0,
        });
        const { runtime } = app;
        try {
          const world = worldOver(runtime, String(connection.database));
          const scope = await runtime.entry.run(MANAGER, (view) =>
            Promise.resolve([
              view.tenantId,
              view.environmentId,
              view.principalId,
            ]),
          );
          const invoke = async (local: string, input: ImmutableJsonValue) => {
            const result = await world.invoke(local, input);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const companyB = randomUUID();
          await invoke('legal_entity_create', {
            recordId: companyB,
            relations: {},
            values: {
              [`${NS}field.legal_entity_name`]: 'Second company',
              [`${NS}field.legal_entity_code`]: 'OPENB',
              [`${NS}field.legal_entity_is_default`]: false,
              [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
            },
          });
          const account = (
            await invoke('custom_account_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
            })
          ).recordId;
          const read = (recordId: string, company: string = COMPANY) =>
            runtime.entry.run(MANAGER, async (view) => {
              const found = await runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}query.custom_fee_note_get`,
                arguments: { recordId, [GET_SCOPE]: company },
              });
              return found.records[0]!;
            });
          const draft = async (name = 'Visit', company: string = COMPANY) => {
            const { recordId } = await invoke('custom_fee_note_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: { [note('name')]: name, [note('currency')]: 'CAD' },
              relations: { [NOTE_ACCOUNT]: account },
            });
            const row = await invoke('custom_fee_note_lines_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [line('line_number')]: '1',
                [line('item')]: 'Service',
                [line('amount')]: '40',
              },
              relations: { [NOTE_LINES_PARENT]: recordId },
            });
            return { recordId, lines: [row] };
          };
          const issued = async (name?: string, company: string = COMPANY) => {
            const { recordId, lines } = await draft(name, company);
            await invoke(ISSUE, {
              recordId,
              expectedRevision: (await read(recordId, company)).revision,
              arguments: {
                total: '40.00',
                lineSetDigest: openItemLineSetDigest(lines),
              },
            });
            return recordId;
          };
          const voided = async (recordId: string) =>
            invoke('custom_fee_note_action_void', {
              recordId,
              expectedRevision: (await read(recordId)).revision,
              arguments: {},
            });
          const mark = async (
            recordId: string,
            fact: ImmutableJsonValue = FACT,
            options: Parameters<typeof world.invoke>[2] = {},
            company: string = COMPANY,
          ) =>
            outcome(
              world.invoke(
                SENT,
                {
                  recordId,
                  expectedRevision: (await read(recordId, company)).revision,
                  arguments: fact,
                },
                options,
              ),
            );
          /** What the page reads: the send that stands now, if any. */
          const standing = async (recordId: string) => {
            const sendings = await runtime.entry.run(MANAGER, (view) =>
              runtime.documentSends(view, NOTE, [COMPANY], [recordId]),
            );
            return sendings
              .get(recordId)
              ?.sends.find(({ withdrawn }) => withdrawn === null);
          };
          const NOBODY = {
            sendNo: 1,
            sentOn: FACT.sentOn,
            way: 'email',
            sentTo: FACT.sentTo,
            recordedBy: '',
          };
          const takeBack = async (
            recordId: string,
            reason: string,
            other?: ImmutableJsonValue,
          ) => {
            const now = await standing(recordId);
            return outcome(
              world.invoke(NOT_SENT, {
                recordId,
                expectedRevision: (await read(recordId)).revision,
                arguments: {
                  reason,
                  ...((other ?? (now ? named(now) : NOBODY)) as object),
                },
              }),
            );
          };
          const recordPath = (recordId: string) =>
            `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_detail`, record: recordId, [GET_SCOPE]: COMPANY }).toString()}`;
          /** A page of the running application, as the manager's browser has it. */
          const page = async (
            path: string,
            form?: Readonly<Record<string, string>>,
          ) => {
            const response = await fetch(app.baseUrl + path, {
              headers: {
                cookie: MANAGER.headers.cookie,
                origin: app.baseUrl,
                'sec-fetch-site': 'same-origin',
              },
              redirect: 'manual',
              ...(form
                ? { method: 'POST', body: new URLSearchParams(form) }
                : {}),
            });
            return { status: response.status, html: await response.text() };
          };
          /** The hidden inputs of a page's one form, as a browser posts them. */
          const hidden = (html: string) =>
            Object.fromEntries(
              [
                ...html.matchAll(
                  /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                ),
              ].map(([, name, value]) => [
                name!,
                value!
                  .replaceAll('&quot;', '"')
                  .replaceAll('&#39;', "'")
                  .replaceAll('&lt;', '<')
                  .replaceAll('&gt;', '>')
                  .replaceAll('&amp;', '&'),
              ]),
            );
          const facts = async (recordId: string) =>
            (
              await pool.query(
                `SELECT s.send_no AS n, s.sent_on::text AS day, s.way, s.sent_to AS "to", s.recorded_by = $2 AS mine,
                      s.company_id::text AS company, w.reason
                 FROM platform.open_item_sends s LEFT JOIN platform.open_item_send_withdrawals w
                   USING (tenant_id,environment_id,entity_id,record_id,send_no)
                WHERE s.record_id = $1 ORDER BY s.send_no`,
                [recordId, scope[2]],
              )
            ).rows;
          /** The list as the page asks it. */
          const notSent = (company: string = COMPANY) =>
            runtime.entry.run(MANAGER, async (view) => {
              const result = await runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: LIST_QUERY,
                arguments: {
                  includeArchived: false,
                  [LIST_SCOPE]: company,
                  list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 100,
                    relationLabels: [],
                    schemaVersion: SHARED_LIST_QUERY_VERSION,
                    search: '',
                    sending: 'notSent',
                    sort: [],
                  },
                },
              });
              assert.equal(
                result.listCoverage!.totalCount,
                result.records.length,
              );
              return result.records.map(({ recordId }) => recordId);
            });

          await t.test(
            'two people at once make one fact; the document does not change',
            async () => {
              const id = await issued();
              const before = await read(id);
              const both = await Promise.all([
                mark(id),
                mark(id, { ...FACT, way: 'post' }),
              ]);
              assert.equal(
                both.filter((one) => one === 'succeeded').length,
                1,
                'two people marked one document as sent twice: ' +
                  both.join(' | '),
              );
              assert.match(both.join(), /openItem\.sendAlready/u);
              const rows = await facts(id);
              assert.equal(
                rows.length,
                1,
                'one document has two standing sends',
              );
              assert.deepEqual(
                { ...rows[0], way: 'either' },
                {
                  n: 1,
                  day: '2026-06-03',
                  way: 'either',
                  to: FACT.sentTo,
                  mine: true,
                  company: COMPANY,
                  reason: null,
                },
              );
              assert.deepEqual(await read(id), before);
              // The same confirmed press again answers, and records nothing.
              const key = randomUUID();
              const other = await issued();
              const input = {
                recordId: other,
                expectedRevision: (await read(other)).revision,
                arguments: FACT,
              };
              for (let press = 0; press < 2; press++)
                assert.equal(
                  await outcome(
                    world.invoke(SENT, input, { idempotencyKey: key }),
                  ),
                  'succeeded',
                );
              assert.equal((await facts(other)).length, 1);
              const audit = await pool.query(
                `SELECT d.changes FROM platform.open_item_sends s
               JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
               JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id)
              WHERE s.record_id=$1::uuid AND i.outcome='SUCCEEDED' AND d.record_id=$1::text`,
                [other],
              );
              assert.equal(
                audit.rowCount,
                1,
                'a send has no audit row of its own',
              );
            },
          );

          await t.test(
            'undo is a fact of its own, with a reason; then it can be sent again',
            async () => {
              const id = await issued();
              assert.match(await takeBack(id, 'x'), /openItem\.sendNone/u);
              assert.equal(await mark(id), 'succeeded');
              assert.match(await takeBack(id, '  '), /openItem\.sendInput/u);
              assert.equal(await takeBack(id, 'It bounced'), 'succeeded');
              assert.match(await takeBack(id, 'Again'), /openItem\.sendNone/u);
              assert.ok(
                (await notSent()).includes(id),
                'a document whose send was taken back is missing from Issued, not sent',
              );
              assert.equal(
                await mark(id, { ...FACT, way: 'byHand' }),
                'succeeded',
              );
              assert.deepEqual(
                (await facts(id)).map(({ n, way, reason }) => [n, way, reason]),
                [
                  [1, 'email', 'It bounced'],
                  [2, 'byHand', null],
                ],
              );
              await assert.rejects(
                pool.query(
                  'UPDATE platform.open_item_sends SET way=$2 WHERE record_id=$1',
                  [id, 'post'],
                ),
                /openItem\.sendImmutable/u,
              );
              await assert.rejects(
                pool.query(
                  'DELETE FROM platform.open_item_send_withdrawals WHERE record_id=$1',
                  [id],
                ),
                /openItem\.sendImmutable/u,
              );
            },
          );

          await t.test(
            'BATCH-257: marking and taking back each take one connection',
            async () => {
              const id = await issued('One connection');
              assert.equal(
                await onPoolOfOne('marking as sent', () => mark(id)),
                'succeeded',
              );
              assert.equal(
                await onPoolOfOne('taking a send back', () =>
                  takeBack(id, 'It bounced'),
                ),
                'succeeded',
              );
              assert.deepEqual(
                (await facts(id)).map(({ reason }) => reason),
                ['It bounced'],
              );
            },
          );

          await t.test(
            'a confirmation takes back only the send it showed, never a later true one',
            async () => {
              const id = await issued();
              assert.equal(
                await mark(id, { ...FACT, sentTo: 'the wrong address' }),
                'succeeded',
              );
              const first = named((await standing(id))!);
              // Ann reads send 1 and stops at the confirm page.
              const review = await page(recordPath(id), {
                sendAction: 'review',
                sendKind: 'notSent',
                expectedRevision: String((await read(id)).revision),
                sendNo: '1',
                reason: 'Wrong address',
              });
              assert.equal(review.status, 200, review.html);
              assert.match(
                review.html,
                /Sent by email on 2026-06-03 to the wrong address, recorded by /u,
              );
              const ann = hidden(review.html);
              assert.equal(ann.sendNo, '1');
              // Bob takes it back, sends the invoice again and records it.
              assert.equal(await takeBack(id, 'Wrong address'), 'succeeded');
              assert.equal(
                await mark(id, { ...FACT, way: 'post' }),
                'succeeded',
              );
              const stands = [
                [1, 'Wrong address'],
                [2, null],
              ];
              const now = async () =>
                (await facts(id)).map(({ n, reason }) => [n, reason]);
              const late = await page(recordPath(id), ann);
              assert.deepEqual(
                await now(),
                stands,
                'a confirmation took back a send it never showed',
              );
              assert.equal(late.status, 422);
              assert.match(
                late.html,
                /This was already changed by somebody else\./u,
              );
              // Directly, for send 1 and for send 2 under other words.
              for (const wrong of [
                first,
                { ...first, sendNo: 2 },
                { ...first, sendNo: 2, way: 'post', sentTo: 'Somebody' },
              ])
                assert.match(
                  await takeBack(id, 'Wrong address', wrong),
                  /openItem\.sendChanged/u,
                );
              assert.deepEqual(await now(), stands);
              assert.equal(await takeBack(id, 'It came back'), 'succeeded');
            },
          );

          await t.test(
            'no page or state offers either action as an ordinary button',
            async () => {
              const open = await issued('Offered open');
              const marked = await issued('Offered marked');
              assert.equal(await mark(marked), 'succeeded');
              const gone = await issued('Offered void');
              await voided(gone);
              const { recordId: early } = await draft('Offered draft');
              const list = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: COMPANY }).toString()}`;
              for (const [state, path, own, form] of [
                ['draft', recordPath(early), ISSUE, null],
                [
                  'open',
                  recordPath(open),
                  'custom_fee_note_action_void',
                  'sent',
                ],
                [
                  'marked',
                  recordPath(marked),
                  'custom_fee_note_action_void',
                  'notSent',
                ],
                ['void', recordPath(gone), null, null],
                ['list', list, null, null],
              ] as const) {
                const { status, html } = await page(path);
                assert.equal(status, 200, state);
                // The page does carry its ordinary actions.
                if (own)
                  assert.ok(
                    html.includes(`data-operation-id="${NS}operation.${own}"`),
                    state,
                  );
                assert.ok(
                  !/\.mark_(?:not_)?sent/u.test(html),
                  'an ordinary button offers a sending action: ' + state,
                );
                assert.deepEqual(
                  [...html.matchAll(/name="sendKind" value="(\w+)"/gu)].map(
                    ([, kind]) => kind,
                  ),
                  form ? [form] : [],
                  state,
                );
              }
            },
          );

          await t.test(
            'a draft and a voided document are refused; a void after sending keeps the fact',
            async () => {
              const { recordId } = await draft();
              const early = await mark(recordId);
              assert.match(
                early,
                /openItem\.sendDraft/u,
                'a draft was marked as sent: ' + early,
              );
              const gone = await issued();
              await voided(gone);
              assert.match(await mark(gone), /openItem\.sendVoid/u);
              const late = await issued();
              assert.equal(await mark(late), 'succeeded');
              await voided(late);
              assert.equal((await facts(late)).length, 1);
              const listed = await notSent();
              for (const id of [recordId, gone, late])
                assert.ok(!listed.includes(id));
            },
          );

          await t.test(
            'what was typed is checked: no later day, a known way, plain words',
            async () => {
              const id = await issued();
              const later = new Date(Date.now() + 3 * 86_400_000)
                .toISOString()
                .slice(0, 10);
              assert.match(
                await mark(id, { ...FACT, sentOn: later }),
                /openItem\.sendFuture/u,
              );
              for (const sentOn of ['0026-06-03', '0000-01-01', '1999-12-31'])
                assert.match(
                  await mark(id, { ...FACT, sentOn }),
                  /openItem\.sendDay\b/u,
                );
              for (const wrong of [
                { ...FACT, sentOn: '2026-02-31' },
                { ...FACT, way: 'pigeon' },
                { ...FACT, sentTo: ' ' },
                { ...FACT, sentTo: 'A\u202eB' },
                { ...FACT, sentTo: '\u200b' },
                { ...FACT, sentTo: 'A\u00adB' },
                { ...FACT, sentTo: 'x'.repeat(201) },
                { sentOn: FACT.sentOn, way: FACT.way },
                { ...FACT, by: 'somebody else' },
              ])
                assert.match(await mark(id, wrong), /openItem\.sendInput/u);
              assert.deepEqual(await facts(id), []);
            },
          );

          await t.test(
            "another company's document is refused, and its list is its own",
            async () => {
              const mine = await issued();
              const theirs = await issued('Visit B', companyB);
              assert.deepEqual(await notSent(companyB), [theirs]);
              assert.ok(!(await notSent()).includes(theirs));
              const memberships = (
                await pool.query<{ id: string; company: string | null }>(
                  `SELECT membership_id::text AS id, legal_entity_id::text AS company FROM platform.current_policy_memberships
                WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`,
                  scope,
                )
              ).rows;
              const { revision } = await read(mine);
              await pool.query(
                `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
              WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`,
                [...scope, companyB],
              );
              let across: string;
              try {
                across = await outcome(
                  world.invoke(SENT, {
                    recordId: mine,
                    expectedRevision: revision,
                    arguments: FACT,
                  }),
                );
                assert.equal(
                  await mark(theirs, FACT, {}, companyB),
                  'succeeded',
                );
              } finally {
                for (const { id, company } of memberships)
                  await pool.query(
                    'UPDATE platform.current_policy_memberships SET legal_entity_id = $2 WHERE membership_id = $1',
                    [id, company],
                  );
              }
              assert.notEqual(
                across,
                'succeeded',
                "a person of company B marked company A's document as sent",
              );
              assert.deepEqual(await facts(mine), []);
            },
          );

          await t.test(
            'the database itself asks for the right to issue, in the document’s company',
            async () => {
              const id = await issued();
              const input = {
                recordId: id,
                expectedRevision: (await read(id)).revision,
                arguments: FACT,
              };
              // Straight to the writer, past every check in front of it: a
              // confirmation spent in the same transaction, by somebody whose
              // only membership is in the other company.
              const direct = async (company: string | null) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                    scope,
                  );
                  await client.query(
                    `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                  WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`,
                    [...scope, company],
                  );
                  const { rows } = await client.query<{
                    release_id: string;
                    fence: string;
                  }>(
                    'SELECT release_id, fence FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
                    scope.slice(0, 2),
                  );
                  const grant = randomUUID();
                  const key = randomUUID();
                  const call = [
                    grant,
                    'northstar.openitem:capability.open_item_send',
                  ];
                  const rest = [
                    rows[0]!.release_id,
                    rows[0]!.fence,
                    NS + 'operation.' + SENT,
                    key,
                    JSON.stringify(input),
                    'UI',
                  ];
                  await client.query(
                    'SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11)',
                    [...call, ...scope, ...rest],
                  );
                  await client.query(
                    'SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7,$8)',
                    [...call, ...rest],
                  );
                  await client.query(
                    'SELECT platform.open_item_send_apply($1,$2)',
                    [grant, id],
                  );
                  return 'recorded';
                } catch (error) {
                  return (error as Error).message;
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              assert.equal(await direct(null), 'recorded');
              assert.equal(await direct(COMPANY), 'recorded');
              assert.equal(
                await direct(companyB),
                'openItem.sendNotPermitted',
                'the database let another company’s person record a send',
              );
            },
          );

          await t.test(
            'no right to issue: refused, and the page offers nothing',
            async () => {
              const id = await issued();
              const revision = (await read(id)).revision;
              const issue = await runtime.entry.run(MANAGER, (view) =>
                Promise.resolve(
                  parsePinnedOperationCatalog(
                    view.projections.operation.payload,
                  ).find((op) => op.operationId === `${NS}operation.${ISSUE}`)!,
                ),
              );
              const revoke = (at: string) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = ${at}
                WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)`,
                  [scope[0], scope[1], issue.permissionId],
                );
              await revoke('clock_timestamp()');
              try {
                assert.match(
                  await outcome(
                    world.invoke(SENT, {
                      recordId: id,
                      expectedRevision: revision,
                      arguments: FACT,
                    }),
                  ),
                  /PERMISSION_DENIED|POLICY_DENIED/u,
                );
              } finally {
                await revoke('NULL');
              }
              assert.deepEqual(await facts(id), []);
              assert.equal(await mark(id), 'succeeded');
            },
          );

          await t.test(
            'every type we issue has it under its own Issue’s right; the release is unchanged',
            async () => {
              await runtime.entry.run(MANAGER, (view) => {
                const { payload } = view.projections.operation;
                const operations = parsePinnedOperationCatalog(payload);
                for (const entity of [NOTE, RECEIPT])
                  for (const action of ['sent', 'notSent'] as const) {
                    const derived = documentSendOf(operations, entity, action)!;
                    const own = operations.find(
                      (op) =>
                        op.operationId ===
                        derived.documentSend.issueOperationId,
                    )!;
                    assert.equal(derived.permissionId, own.permissionId);
                    assert.equal(derived.confirmation, 'humanRequired');
                  }
                assert.ok(!JSON.stringify(payload).includes('mark_sent'));
                return Promise.resolve();
              });
              const { recordId } = await invoke('custom_receipt_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [receipt('name')]: 'Transfer',
                  [receipt('currency')]: 'CAD',
                  [receipt('amount')]: '5',
                },
                relations: { [RECEIPT_ACCOUNT]: account },
              });
              await invoke('custom_receipt_action_issue', {
                recordId,
                expectedRevision: 1,
                arguments: { total: '5.00' },
              });
              assert.equal(
                await outcome(
                  world.invoke('custom_receipt_action_issue.mark_sent', {
                    recordId,
                    expectedRevision: 2,
                    arguments: FACT,
                  }),
                ),
                'succeeded',
              );
            },
          );

          await t.test(
            'the assistant prepares it; nothing is recorded until a person says yes',
            async () => {
              const id = await issued('For the assistant');
              for (const yes of [false, true]) {
                const shown: string[] = [];
                const agent = new OperationsAgentSession({
                  runtime,
                  companyId: COMPANY,
                  personHeaders: { cookie: 'northstar-demo-actor=manager' },
                  immediateEdits: [],
                  approve: (card) => {
                    shown.push(JSON.stringify(card));
                    return Promise.resolve(yes);
                  },
                });
                const contract = await agent.call('erp_discover', {
                  mode: 'contracts',
                  canonicalIds: [NS + 'operation.' + SENT],
                });
                assert.match(JSON.stringify(contract), /it sends nothing/u);
                await agent.call('erp_query', {
                  queryId: 'custom_fee_note_get',
                  arguments: { recordId: id },
                });
                const planned = await agent.call('erp_plan', {
                  intents: [{ operationId: SENT, target: id, arguments: FACT }],
                });
                const { planId } = planned.content as { planId?: string };
                assert.equal(shown.length, 1, JSON.stringify(planned));
                assert.ok(shown[0]!.includes(FACT.sentTo), shown[0]);
                const executed = await agent.call('erp_execute', {
                  planId: planId ?? randomUUID(),
                  executionIdempotencyKey: 'mark-' + String(yes),
                });
                assert.equal(
                  (await facts(id)).length,
                  yes ? 1 : 0,
                  JSON.stringify(executed),
                );
              }
              assert.equal(
                (
                  await pool.query(
                    `SELECT FROM platform.open_item_sends s JOIN platform.trust_action_invocations i
                   USING (tenant_id,environment_id,invocation_id) WHERE s.record_id=$1 AND i.channel='AGENT'`,
                    [id],
                  )
                ).rowCount,
                1,
              );
            },
          );

          await t.test(
            'the assistant takes back the send it shows, not one the model names',
            async () => {
              const id = await issued('Assistant undo');
              const shown: string[] = [];
              const agent = new OperationsAgentSession({
                runtime,
                companyId: COMPANY,
                personHeaders: { cookie: 'northstar-demo-actor=manager' },
                immediateEdits: [],
                approve: (card) => {
                  shown.push(JSON.stringify(card));
                  return Promise.resolve(true);
                },
              });
              await agent.call('erp_query', {
                queryId: 'custom_fee_note_get',
                arguments: { recordId: id },
              });
              const plan = async (args: ImmutableJsonValue) =>
                agent.call('erp_plan', {
                  intents: [
                    { operationId: NOT_SENT, target: id, arguments: args },
                  ],
                });
              assert.match(
                JSON.stringify(await plan({ reason: 'x' })),
                /not marked as sent/u,
              );
              assert.equal(await mark(id), 'succeeded');
              await plan({ reason: 'x', sendNo: 1 });
              assert.equal(shown.length, 0);
              const planned = await plan({ reason: 'It bounced' });
              assert.equal(shown.length as number, 1, JSON.stringify(planned));
              const card = shown.join();
              for (const said of [FACT.sentOn, FACT.sentTo, 'It bounced'])
                assert.ok(card.includes(said), card);
              const { planId } = planned.content as { planId?: string };
              const executed = await agent.call('erp_execute', {
                planId: planId ?? randomUUID(),
                executionIdempotencyKey: 'take-back',
              });
              assert.deepEqual(
                (await facts(id)).map(({ reason }) => reason),
                ['It bounced'],
                JSON.stringify(executed),
              );
            },
          );

          await t.test(
            'clicked: not sent yet, mark, the list, not sent after all, void',
            async () => {
              const id = await issued('Clicked');
              const browser = await chromium.launch(
                existsSync('/usr/bin/google-chrome')
                  ? { channel: 'chrome' }
                  : {},
              );
              try {
                const context = await browser.newContext({
                  baseURL: app.baseUrl,
                  viewport: { width: 1280, height: 900 },
                });
                await context.addCookies([
                  {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                  },
                ]);
                const page = await context.newPage();
                const list = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: COMPANY }).toString()}`;
                const record = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_detail`, record: id, [GET_SCOPE]: COMPANY }).toString()}`;
                const waiting = (await notSent()).length;
                await page.goto(list);
                await page
                  .getByRole('link', {
                    name: `Issued, not sent (${String(waiting)})`,
                  })
                  .click();
                assert.equal(
                  await page.locator('tr[data-record-id]').count(),
                  waiting,
                );
                assert.equal(
                  await page
                    .locator(
                      `tr[data-record-id="${id}"] td[data-column-id="sent"]`,
                    )
                    .innerText(),
                  'Not sent yet',
                );
                await page
                  .locator(`tr[data-record-id="${id}"] a.record-link`)
                  .click();
                const panel = page.getByRole('region', { name: 'Sent' });
                assert.match(await panel.innerText(), /Not sent yet\./u);
                await panel.getByLabel('Sent on').fill('2026-06-03');
                await panel.getByLabel('How it was sent').selectOption('Post');
                await panel.getByLabel('Sent to').fill('Ann <Harbour>');
                await panel
                  .getByRole('button', { name: 'Mark as sent' })
                  .click();
                assert.match(
                  await page.locator('main').innerText(),
                  /Ann <Harbour>/u,
                );
                assert.deepEqual(await facts(id), []);
                await page
                  .getByRole('button', { name: 'Confirm mark as sent' })
                  .click();
                assert.match(
                  await panel.innerText(),
                  /Sent on 2026-06-03, by post, to Ann <Harbour>\. Recorded by /u,
                );
                await page.goto(list);
                assert.match(
                  await page
                    .locator(
                      `tr[data-record-id="${id}"] td[data-column-id="sent"]`,
                    )
                    .innerText(),
                  /^2026-06-03, by post$/u,
                );
                await page.goto(record);
                await panel
                  .getByText('Not sent after all', { exact: true })
                  .click();
                await panel
                  .getByLabel('Why it was not sent')
                  .fill('Wrong address');
                await panel
                  .getByRole('button', { name: 'Review not sent after all' })
                  .click();
                assert.match(
                  await page.locator('main').innerText(),
                  /Sent by post on 2026-06-03 to Ann <Harbour>, recorded by /u,
                );
                await page
                  .getByRole('button', { name: 'Confirm not sent after all' })
                  .click();
                assert.match(await panel.innerText(), /Not sent yet\./u);
                await panel
                  .getByText('Recorded earlier and taken back')
                  .click();
                assert.match(await panel.innerText(), /Wrong address/u);
                assert.equal(await mark(id), 'succeeded');
                await voided(id);
                await page.goto(record);
                assert.match(
                  await panel.innerText(),
                  /This document was voided after it was sent\./u,
                );
                assert.equal(
                  await panel
                    .getByRole('button', { name: 'Mark as sent' })
                    .count(),
                  0,
                );
                // A draft says nothing about sending.
                const { recordId } = await draft('Still a draft');
                await page.goto(record.replace(id, recordId));
                assert.equal(await panel.count(), 0);
              } finally {
                await browser.close();
              }
            },
          );

          await t.test(
            'whoever sees "not shown to you" for the customer does not see to whom',
            async () => {
              const id = await issued('Withheld');
              const to = 'Harbour Clinic, Ms Okafor';
              assert.equal(
                await mark(id, { ...FACT, sentTo: 'Harbour, first try' }),
                'succeeded',
              );
              assert.equal(await takeBack(id, 'It bounced'), 'succeeded');
              assert.equal(
                await mark(id, { ...FACT, sentTo: to }),
                'succeeded',
              );
              const list = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: COMPANY, view: 'all' }).toString()}`;
              const whole = await page(recordPath(id));
              assert.ok(whole.html.includes(to));
              assert.ok(whole.html.includes('Harbour, first try'));
              const undo = {
                sendAction: 'review',
                sendKind: 'notSent',
                expectedRevision: String((await read(id)).revision),
                sendNo: '2',
                reason: 'x',
              };
              const member = (company: string | null) =>
                pool.query(
                  `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`,
                  [...scope, company],
                );
              // A role in one company may issue the note; its customer is a
              // record every company shares, so the name is withheld.
              await member(COMPANY);
              try {
                const record = await page(recordPath(id));
                const rows = await page(list);
                const file = await page(`${list}&export=csv`);
                const review = await page(recordPath(id), undo);
                const shown: string[] = [];
                const agent = new OperationsAgentSession({
                  runtime,
                  companyId: COMPANY,
                  personHeaders: { cookie: 'northstar-demo-actor=manager' },
                  immediateEdits: [],
                  approve: (card) => {
                    shown.push(JSON.stringify(card));
                    return Promise.resolve(true);
                  },
                });
                const asked = await agent.call('erp_query', {
                  queryId: 'custom_fee_note_get',
                  arguments: { recordId: id },
                });
                const planned = await agent.call('erp_plan', {
                  intents: [
                    {
                      operationId: NOT_SENT,
                      target: id,
                      arguments: { reason: 'x' },
                    },
                  ],
                });
                assert.equal(record.status, 200);
                assert.match(record.html, /not shown to you/u);
                assert.match(rows.html, /2026-06-03, by email/u);
                for (const [at, said] of Object.entries({
                  page: record.html,
                  list: rows.html,
                  export: file.html,
                  'confirm page': review.html,
                  assistant: JSON.stringify([asked, planned, shown]),
                }))
                  assert.ok(
                    !/Okafor|Harbour/u.test(said),
                    'to whom it was sent is told where the customer is withheld: ' +
                      at,
                  );
                assert.match(
                  record.html,
                  /Sent on 2026-06-03, by email, to \(not shown to you\)\. Recorded by /u,
                );
                // The undo is refused in words, never shown by halves.
                const sentence =
                  DOCUMENT_SEND_REFUSALS['openItem.sendNotShown']!;
                assert.ok(record.html.includes(sentence));
                assert.ok(!record.html.includes('Review not sent after all'));
                assert.equal(review.status, 422);
                assert.ok(review.html.includes(sentence));
                assert.ok(JSON.stringify(planned).includes(sentence));
                assert.deepEqual(shown, []);
              } finally {
                await member(null);
              }
              assert.equal((await facts(id)).at(-1)!.reason, null);
            },
          );

          await t.test(
            'a person with a staff name is named, and so is who took it back',
            async () => {
              await pool.query(
                `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
              VALUES ($1,$2,$3::uuid,sha256(convert_to($3::uuid::text,'UTF8')),'Ann Whitfield','local','active')`,
                scope,
              );
              const id = await issued('Named');
              assert.equal(await mark(id), 'succeeded');
              assert.match(
                (await page(recordPath(id))).html,
                /to Accounts, Harbour\. Recorded by Ann Whitfield on /u,
              );
              const review = await page(recordPath(id), {
                sendAction: 'review',
                sendKind: 'notSent',
                expectedRevision: String((await read(id)).revision),
                sendNo: '1',
                reason: 'Wrong month',
              });
              assert.match(
                review.html,
                /Sent by email on 2026-06-03 to Accounts, Harbour, recorded by Ann Whitfield/u,
              );
              assert.equal(
                (await page(recordPath(id), hidden(review.html))).status,
                303,
              );
              assert.match(
                (await page(recordPath(id))).html,
                /recorded by Ann Whitfield on [\d-]+(?: \(UTC\))?\. Taken back by Ann Whitfield on [\d-]+(?: \(UTC\))?: Wrong month/u,
              );
            },
          );
          assert.ok(DOCUMENT_SEND_REFUSALS['openItem.sendDraft']);
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
