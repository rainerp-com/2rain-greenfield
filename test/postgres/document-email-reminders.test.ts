// postgres-suite: postgres-424 (estimate 236 s)
/**
 * SEND-MAIL-1 on PostgreSQL: reminders of unpaid documents on the days the
 * company chose, each read and approved by itself, with the exact amount that
 * is still to pay; and a customer statement by email (test cases only).
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  STATEMENT_ENTITY,
  statementIssuePermission,
} from '../../packages/canonical-model/src/customer-statement.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { customerStatementTemplate } from '../helpers/customer-statement-fixture.js';
import {
  ACCOUNT_EMAIL,
  noteEmail,
  noteEmailTypes,
} from '../helpers/document-email-fixture.js';
import { openEmailWorld, testSender } from '../helpers/document-email-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  accountFixture,
  balanceSurface,
} from '../helpers/open-item-account-fixture.js';
import {
  ACCOUNT,
  APPLICATION_TARGET,
  installableOpenItems,
  note,
  NS,
  receipt,
  RECEIPT_ACCOUNT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DUE = note('due_date');

test(
  'SEND-MAIL-1: reminders on the chosen days and a statement by email, each after its own yes',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'document-email-reminders',
      async ({ connection, pool }) => {
        const fixture = accountFixture();
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'document-email-reminders',
          application: installableOpenItems(fixture.authored, fixture.bindings),
        });
        const opened = await w.customize();
        const { service } = opened;
        try {
          const draft = await service.draft(
            {
              kind: 'changeSet',
              patches: [
                ...noteEmailTypes(),
                {
                  ...customerStatementTemplate(COMPANY),
                  kind: 'addDocumentTemplateRevision',
                  schemaVersion: 'northstar.document-template-revision/v1',
                  previousRevisionId: null,
                },
                noteEmail({
                  // An ordinary email that names what is still to pay.
                  words:
                    'Hello {customer},\n\n{owed} of {number} is still to pay.',
                  remindDays: '7, 14, 30',
                  remindSubject: 'Reminder: {number}',
                  remindWords:
                    'Hello {customer},\n\n{owed} of {number} is still open. It was due on {due}.',
                }),
                {
                  kind: 'declareDocumentEmail',
                  entity: ACCOUNT,
                  template: customerStatementTemplate(COMPANY).templateId,
                  address: ACCOUNT_EMAIL,
                  subject: 'Statement {number}',
                  words: 'Hello {customer},\n\nYour statement is attached.',
                },
              ],
            },
            'visualBuilder',
          );
          assert.equal(draft.status, 'drafted', JSON.stringify(draft));
          if (draft.status !== 'drafted') return;
          assert.match(
            draft.renderedDiff,
            /listed for a reminder 7, 14, 30 days after they were due\. A person reads and approves each/u,
          );
          assert.match(
            draft.renderedDiff,
            /the customer whose account it states/u,
          );
          await service.approve(draft.patchId);
          await service.activate(draft.patchId);

          const companyB = randomUUID();
          await w.invoke('legal_entity_create', {
            recordId: companyB,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_code`]: 'REMB',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          const today = (
            await pool.query<{ day: string }>(
              "SELECT ((clock_timestamp() AT TIME ZONE 'America/Edmonton')::date)::text AS day",
            )
          ).rows[0]!.day;
          const ago = (days: number) =>
            new Date(Date.parse(today) - days * 86_400_000)
              .toISOString()
              .slice(0, 10);
          const late = async (
            name: string,
            days: number,
            amount: string,
            company: string = COMPANY,
            email: string | null = `${name.toLowerCase()}@late.test`,
          ) => {
            const own = await w.account(name, email);
            const id = await w.issuedNote(own, name, company, amount, {
              [DUE]: ago(days),
            });
            return { id, own };
          };
          /** A receipt of this customer, all of it applied to the note. */
          const pay = async (own: string, target: string, amount: string) => {
            const { recordId } = await w.invoke('custom_receipt_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [receipt('name')]: 'Transfer',
                [receipt('currency')]: 'CAD',
                [receipt('amount')]: amount,
              },
              relations: { [RECEIPT_ACCOUNT]: own },
            });
            await w.invoke('custom_receipt_action_issue', {
              recordId,
              expectedRevision: (await w.read('receipt', recordId)).revision,
              arguments: { total: `${amount}.00` },
            });
            await w.invoke('custom_receipt_application_create', {
              recordId,
              expectedRevision: (await w.read('receipt', recordId)).revision,
              arguments: {
                lines: [
                  {
                    applicationId: randomUUID(),
                    target,
                    amount: `${amount}.00`,
                  },
                ],
              },
            });
          };
          assert.ok(APPLICATION_TARGET);
          const listAt = (company: string = COMPANY) =>
            `/?${new URLSearchParams({
              surface: `${NS}:surface.custom_fee_note_list`,
              [`${NS}:parameter.custom_fee_note_list_legal_entity_scope`]:
                company,
            }).toString()}`;
          const due = async (company: string = COMPANY) => {
            const { status, html } = await w.page(
              `${listAt(company)}&emailReminders=due`,
            );
            assert.equal(status, 200, html);
            return {
              html,
              rows: [
                ...html.matchAll(
                  /<tr><td><a[^>]*>([^<]*)<\/a><\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><td>(\d+) days? after/gu,
                ),
              ].map(([, , customer, owed, when, days]) => [
                customer,
                owed,
                /(\d+) days? late/u.exec(when!)?.[1],
                days,
              ]),
            };
          };
          /** Read a reminder from the list, up to the page before the yes. */
          const remind = async (id: string, days: number) => {
            const at = w.path('fee_note', id);
            const prepared = await w.page(at, {
              emailAction: 'prepare',
              expectedRevision: String((await w.read('fee_note', id)).revision),
              remind: String(days),
            });
            if (prepared.status !== 200) return { at, ...prepared };
            return {
              at,
              ...(await w.page(at, w.formOf(prepared.html, 'review'))),
            };
          };

          const eight = await late('Eight', 8, '40');
          const month = await late('Month', 31, '75');
          await late('Early', 3, '10');
          const paid = await late('Paid', 20, '20');
          await pay(paid.own, paid.id, '20');
          const voided = await late('Voided', 20, '20');
          await w.move('fee_note', voided.id, 'void');
          await late('Other', 9, '99', companyB, null);

          await t.test(
            'only unpaid documents whose chosen day has come, each company its own, and nothing goes by itself',
            async () => {
              assert.match(
                (await w.page(listAt())).html,
                /Reminders to send: some are due</u,
              );
              assert.deepEqual((await due()).rows, [
                ['Month', '75.00 CAD', '31', '30'],
                ['Eight', '40.00 CAD', '8', '7'],
              ]);
              const other = await due(companyB);
              assert.deepEqual(
                other.rows.map(([name]) => name),
                ['Other'],
                "another company's customer is offered",
              );
              assert.match(other.html, /No email address to fill in/u);
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(handed, [], 'a reminder went without a yes');
            },
          );

          await t.test(
            'one yes sends one reminder with what is still to pay; it leaves the list',
            async () => {
              const review = await remind(eight.id, 7);
              assert.equal(review.status, 200, review.html);
              const number = String(
                (await w.read('fee_note', eight.id)).values[note('number')],
              );
              assert.ok(
                review.html.includes(`40.00 CAD of ${number} is still open.`),
                review.html,
              );
              const confirm = w.formOf(review.html, 'confirm');
              assert.deepEqual([confirm.remind, confirm.owed], ['7', '40.00']);
              assert.equal((await w.page(review.at, confirm)).status, 303);
              assert.equal((await w.page(review.at, confirm)).status, 303);
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(
                handed.map(({ to, subject }) => [to, subject]),
                [['eight@late.test', `Reminder: ${number}`]],
              );
              assert.deepEqual(
                (await due()).rows.map(([name]) => name),
                ['Month'],
              );
              assert.match(
                (await w.page(review.at)).html,
                /Reminder, 7 days after it was due\. Approved by/u,
              );
              // The same day's reminder a second time, forced: refused.
              const again = await remind(eight.id, 7);
              assert.equal(
                (await w.page(again.at, w.formOf(again.html, 'confirm')))
                  .status,
                422,
                'one reminder was sent twice',
              );
              // A day that has not come, and a day nobody chose.
              for (const day of [14, 9]) {
                const early = await remind(eight.id, day);
                const answer =
                  early.status === 200
                    ? await w.page(early.at, w.formOf(early.html, 'confirm'))
                    : early;
                assert.equal(answer.status, 422, String(day));
                assert.match(answer.html, /no longer due/u);
              }
            },
          );

          await t.test(
            'a reminder that surely sent nothing is due again and says why; one that may have gone is not',
            async () => {
              const { id } = await late('Tried', 12, '60');
              const at = w.path('fee_note', id);
              const listed = async () =>
                (await due()).rows.some(([name]) => name === 'Tried');
              const yes = async () => {
                const review = await remind(id, 7);
                assert.equal(review.status, 200, review.html);
                return w.page(at, w.formOf(review.html, 'confirm'));
              };
              // Refused by the mail service: it surely did not go.
              assert.equal((await yes()).status, 303);
              assert.equal(await listed(), false, 'it waits and is due');
              await w.work(
                testSender(() => ({
                  outcome: 'notSent',
                  reason: 'refusedByService',
                })).sender,
              );
              assert.ok(
                await listed(),
                'a reminder that never went used up its day',
              );
              assert.match(
                (await due()).html,
                /did not go\. The mail service refused it\./u,
              );
              // Never signed: an hour later it is due again.
              const mode = (value: string) =>
                pool.query(
                  'UPDATE north_star_internal.staff_store_mode SET mode=$1',
                  [value],
                );
              await pool.query(
                "INSERT INTO north_star_internal.staff_store_mode(mode) VALUES('pilot') ON CONFLICT DO NOTHING",
              );
              await mode('pilot');
              try {
                assert.equal((await yes()).status, 303);
                assert.equal(await listed(), false, 'it can still be signed');
                await pool.query(
                  'ALTER TABLE platform.document_emails DISABLE TRIGGER document_emails_immutable',
                );
                await pool.query(
                  "UPDATE platform.document_emails SET approved_at = approved_at - interval '61 minutes' WHERE record_id=$1",
                  [id],
                );
                await pool.query(
                  'ALTER TABLE platform.document_emails ENABLE TRIGGER document_emails_immutable',
                );
                assert.ok(await listed(), 'not signed in time, and not due');
                assert.match(
                  (await due()).html,
                  /did not go\. Not signed in time, nothing was sent/u,
                );
              } finally {
                await mode('demo');
              }
              // Handed over and never answered: it may have gone.
              assert.equal((await yes()).status, 303);
              await w.work(
                testSender(() => {
                  throw new Error('gone');
                }).sender,
                1,
              );
              await new Promise((resolve) => setTimeout(resolve, 1200));
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(handed, []);
              assert.equal(
                await listed(),
                false,
                'a reminder that may have gone is offered again',
              );
              assert.match((await w.page(at)).html, /Unknown, check/u);
              const again = await yes();
              assert.equal(again.status, 422);
              assert.match(
                again.html,
                /An earlier reminder of this document may have gone/u,
              );
              assert.deepEqual(
                (await w.outbox(id)).map(({ events }) => events),
                [
                  ['handing', 'notSent:refusedByService'],
                  [],
                  ['handing', 'unknown:interrupted'],
                ],
              );
            },
          );

          await t.test(
            'an ordinary email that names what is still to pay never goes with an amount that was paid',
            async () => {
              const { id, own } = await late('Named', 2, '500');
              const at = w.path('fee_note', id);
              const review = await w.review(at);
              assert.match(review.html, /500\.00 CAD of/u);
              const confirm = w.formOf(review.html, 'confirm');
              // The amount left out: the words still name one.
              const { owed, ...without } = confirm;
              assert.equal(owed, '500.00');
              assert.equal((await w.page(at, without)).status, 422);
              assert.equal((await w.send(at)).status, 303);
              await pay(own, id, '500');
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.equal(
                handed.length,
                0,
                'a customer who paid 500.00 was asked for 500.00',
              );
              assert.deepEqual((await w.outbox(id))[0]!.events, [
                'stopped:amountChanged',
              ]);
              assert.match(
                (await w.page(at)).html,
                /What is still to pay changed first/u,
              );
              // Part paid: it goes with the amount of now.
              const part = await late('Part', 2, '90');
              await pay(part.own, part.id, '30');
              assert.equal(
                (await w.send(w.path('fee_note', part.id))).status,
                303,
              );
              await w.work(sender);
              assert.match(handed[0]!.words, /^Hello Part,\n\n60\.00 CAD of/u);
            },
          );

          await t.test(
            'one message that raises an error is put off; the others go on, and no text of it is logged',
            async () => {
              const bad = await late('Bad', 2, '11');
              const good = await late('Good', 2, '12');
              for (const { id } of [bad, good])
                assert.equal(
                  (await w.send(w.path('fee_note', id))).status,
                  303,
                );
              const [stuck] = await w.outbox(bad.id);
              await pool.query(
                `CREATE FUNCTION public.fail_one() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                   IF NEW.message_id = '${stuck!.id}' THEN RAISE EXCEPTION 'bad@late.test'; END IF; RETURN NEW; END $$`,
              );
              await pool.query(
                'CREATE TRIGGER fail_one BEFORE INSERT ON platform.document_email_events FOR EACH ROW EXECUTE FUNCTION public.fail_one()',
              );
              const { sender, handed } = testSender();
              const from = w.logs.length;
              try {
                await w.work(sender);
              } finally {
                await pool.query(
                  'DROP TRIGGER fail_one ON platform.document_email_events',
                );
              }
              assert.deepEqual(
                handed.map(({ to }) => to),
                ['good@late.test'],
                'one message that fails holds up the outbox',
              );
              assert.deepEqual(w.logs.slice(from), [
                `DOCUMENT_EMAIL_FAILED email=${stuck!.id} reason=P0001\n`,
              ]);
              assert.deepEqual((await w.outbox(bad.id))[0]!.events, []);
              await pool.query(
                'UPDATE platform.document_email_queue SET due_at=clock_timestamp() WHERE message_id=$1',
                [stuck!.id],
              );
              await w.work(sender);
              assert.deepEqual(
                handed.map(({ to }) => to),
                ['good@late.test', 'bad@late.test'],
              );
            },
          );

          await t.test(
            'no page has a bare button for it: a draft, an issued and a voided document, the customer and the account',
            async () => {
              const { recordId: draft } = await w.draftNote(eight.own);
              for (const [what, at, panel] of [
                ['a draft', w.path('fee_note', draft), false],
                ['an issued document', w.path('fee_note', eight.id), true],
                ['a voided document', w.path('fee_note', voided.id), false],
                ['the customer', w.path('account', eight.own), false],
                [
                  'the account',
                  `/?${new URLSearchParams({
                    surface: balanceSurface,
                    account: eight.own,
                    currency: 'CAD',
                    collectionCompany: COMPANY,
                  }).toString()}`,
                  null,
                ],
              ] as const) {
                const { status, html } = await w.page(at);
                assert.equal(status, 200, what);
                assert.doesNotMatch(
                  html,
                  /<form class="capability-command"[^>]*(?:open_item_email|send_email)/u,
                  `${what} has a bare Send by email button`,
                );
                if (panel !== null)
                  assert.equal(
                    /<button type="submit">Send by email</u.test(html),
                    panel,
                    what,
                  );
              }
            },
          );

          await t.test(
            'part paid between the page, the yes and the handing over: the old amount never goes',
            async () => {
              const early = await remind(month.id, 30);
              await pay(month.own, month.id, '25');
              const refused = await w.page(
                early.at,
                w.formOf(early.html, 'confirm'),
              );
              assert.equal(refused.status, 422);
              const review = await remind(month.id, 30);
              assert.match(review.html, /50\.00 CAD of/u);
              assert.equal(
                (await w.page(review.at, w.formOf(review.html, 'confirm')))
                  .status,
                303,
              );
              await pay(month.own, month.id, '10');
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(
                handed,
                [],
                'a reminder of 50.00 went out when 40.00 was still to pay',
              );
              assert.deepEqual(
                (await w.outbox(month.id)).map(({ events }) => events),
                [['stopped:amountChanged']],
              );
              // It was stopped, so it is due again, with the amount of now.
              assert.deepEqual((await due()).rows, [
                ['Month', '40.00 CAD', '31', '30'],
              ]);
              await pay(month.own, month.id, '40');
              assert.match((await due()).html, /No reminder is due today/u);
            },
          );

          await t.test(
            'a statement goes to its own customer as it was issued, until a corrected one replaces it',
            async () => {
              const own = await w.account('Aspen', 'office@aspen.test');
              await w.issuedNote(own, 'Aspen', COMPANY, '120', {
                [DUE]: ago(2),
              });
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants (tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
                  WHERE (tenant_id,environment_id)=($1,$2) AND role_key IN ('local-demo-manager','local-demo-full-release')
                 ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE SET revoked_at=NULL`,
                [
                  ...w.scope.slice(0, 2),
                  statementIssuePermission(balanceSurface),
                  balanceSurface,
                ],
              );
              const issue = async (predecessor: string | null) =>
                w.runtime.entry.run(MANAGER, async (view) => {
                  const statements = w.runtime.documents!.statements!;
                  const selection = {
                    surfaceId: balanceSurface,
                    companyId: COMPANY,
                    partyId: own,
                    currency: 'CAD',
                    templateId: customerStatementTemplate(COMPANY).templateId,
                  };
                  const { digest } = await statements.review(view, selection);
                  const id = await statements.capture(
                    view,
                    selection,
                    digest,
                    randomUUID(),
                    predecessor,
                    documentDeadline(),
                  );
                  await statements.publish(
                    view,
                    COMPANY,
                    id,
                    documentDeadline(),
                  );
                  return id;
                });
              const first = await issue(null);
              const at = `/?${new URLSearchParams({
                surface: balanceSurface,
                account: own,
                currency: 'CAD',
                collectionCompany: COMPANY,
              }).toString()}`;
              const shown = await w.page(at);
              assert.match(shown.html, /Email · Statement [\d-]+, edition 1/u);
              const prepared = await w.page(
                at,
                w.formOf(shown.html, 'prepare'),
              );
              assert.equal(prepared.status, 200, prepared.html);
              const review = await w.page(
                at,
                w.formOf(prepared.html, 'review'),
              );
              assert.match(review.html, /office@aspen\.test/u);
              const yes = await w.page(at, w.formOf(review.html, 'confirm'));
              assert.equal(yes.status, 303, yes.html);
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.equal(handed.length, 1);
              assert.equal(handed[0]!.to, 'office@aspen.test');
              assert.match(handed[0]!.subject, /^Statement .* Edition 1$/u);
              assert.match(
                documentPdfText(Buffer.from(handed[0]!.file.bytes)),
                /120\.00/u,
              );
              const { rows } = await pool.query<{ digest: string }>(
                'SELECT digest FROM platform.document_versions WHERE (entity_id,record_id)=($1,$2)',
                [STATEMENT_ENTITY, first],
              );
              assert.equal(
                createHash('sha256')
                  .update(handed[0]!.file.bytes)
                  .digest('hex'),
                rows[0]!.digest,
              );
              assert.deepEqual(await w.sends(first), []);
              assert.match((await w.page(at)).html, /<strong>Sent<\/strong>/u);
              // Approved, then corrected before it is handed over.
              const again = await w.page(
                at,
                w.formOf(
                  (
                    await w.page(
                      at,
                      w.formOf((await w.page(at)).html, 'prepare'),
                    )
                  ).html,
                  'review',
                ),
              );
              assert.equal(
                (await w.page(at, w.formOf(again.html, 'confirm'))).status,
                303,
              );
              await issue(first);
              await w.work(sender);
              assert.equal(
                handed.length,
                1,
                'a statement went out after a corrected one was issued',
              );
              assert.deepEqual(
                (await w.outbox(first)).map(({ events }) => events.at(-1)),
                ['sent', 'stopped:statementReplaced'],
              );
            },
          );
        } finally {
          await opened.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
