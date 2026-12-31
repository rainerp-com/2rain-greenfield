// postgres-suite: postgres-553 (estimate 236 s)
/**
 * SEND-MAIL-1 on PostgreSQL: reminders of unpaid documents on the days the
 * company chose, from the list "Reminders to send" and its button over the
 * ticked rows (TICK-ACT-1), each gone or named by itself, with the exact amount
 * that is still to pay; and a customer statement by email (test cases only).
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  STATEMENT_ENTITY,
  statementIssuePermission,
} from '../../packages/canonical-model/src/customer-statement.js';
import { REMINDERS_SOURCE } from '../../packages/canonical-model/src/reminder-source.js';
import * as customization from '../../packages/customization/src/index.js';
import { NO_MAIL_SERVICE } from '../../packages/runtime/src/mail-sender.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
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
  NOTE,
  note,
  NS,
  receipt,
  RECEIPT_ACCOUNT,
} from '../helpers/open-item-fixture.js';
import { joinedOnce, startsOf } from '../helpers/engine-joined.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readyList } from '../helpers/source-lists.js';
import {
  pageText,
  tickBoxes,
  tickFields,
  tickPresses,
} from '../helpers/tick-pages.js';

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
          const sending = {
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
          };
          const draft = await service.draft(sending, 'visualBuilder');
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
          // The ready list, as Customize offers it now, in one press.
          const sends = customization.applyCustomizationPatches(
            fixture.authored,
            [sending as unknown as customization.CustomizationPatch],
          );
          assert.ok(sends.status === 'applied', JSON.stringify(sends));
          const listed = await service.draft(
            readyList(REMINDERS_SOURCE)(sends.authored as never),
            'visualBuilder',
          );
          assert.ok(listed.status === 'drafted', JSON.stringify(listed));
          assert.match(
            listed.renderedDiff,
            /It sends something out of the company\. The customer of each row gets an email with the PDF/u,
          );
          await service.approve(listed.patchId);
          await service.activate(listed.patchId);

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
              surface: `${NS}:surface.custom_reminders_to_send_list`,
              [`${NS}:parameter.custom_fee_note_list_legal_entity_scope`]:
                company,
            }).toString()}`;
          /** The rows as the page has them: who, how much, days late, day. */
          const due = async (company: string = COMPANY) => {
            const { status, html } = await w.page(listAt(company));
            assert.equal(status, 200, html);
            const cell = (row: string, label: string) =>
              pageText(
                new RegExp(
                  `<t[dh][^>]*data-column-label="${label}"[^>]*>([\\s\\S]*?)</t[dh]>`,
                  'u',
                ).exec(row)?.[1] ?? '',
              );
            return {
              html,
              rows: [...html.matchAll(/<tr\b[\s\S]*?<\/tr>/gu)]
                .map(([row]) => row)
                .filter((row) => row.includes('data-column-label="Days late"'))
                .map((row) =>
                  [
                    'Customer',
                    'Still to pay',
                    'Days late',
                    'Reminder after',
                  ].map((label) => cell(row, label)),
                ),
            };
          };
          const reminders = tickPresses(
            (form) => w.page(listAt(), form),
            'Send a reminder',
          );
          /** From the list to the page before the yes, as it starts. */
          const remind = (...ids: string[]) => reminders.read(ids);
          /** The right of the press itself, past every page. */
          const direct = async (id: string, days: number) => {
            const [last] = await w.outbox(id);
            const { rows } = await pool.query<{ version: string }>(
              `SELECT version_id::text AS version FROM platform.document_emails
                WHERE record_id=$1 ORDER BY email_no LIMIT 1`,
              [id],
            );
            const emails = (await w.outbox(id)).map(({ events }) => events);
            const note_ = await w.read('fee_note', id);
            const input = {
              recordId: id,
              expectedRevision: note_.revision,
              arguments: {
                to: last!.to,
                toFieldId: last!.field,
                subject: last!.subject,
                words: last!.words,
                versionId: rows[0]!.version,
                digest: last!.digest,
                earlier: emails.length,
                earlierGone: emails.filter((events) =>
                  /^(?:handing|sent|unknown)/u.test(events.at(-1) ?? ''),
                ).length,
                standingSend: (await w.sends(id)).at(-1)?.n ?? 0,
                reminder: { days },
                owed: String(note_.values[note('balance')]),
                sender: testSender().sender.id,
              },
            };
            return w.world
              .invoke('custom_fee_note_action_issue.send_email', input as never)
              .then(
                () => 'sent',
                (error: unknown) => (error as Error).message,
              );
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
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(handed, [], 'a reminder went without a yes');
            },
          );

          await t.test(
            'one yes sends one reminder with what is still to pay; it leaves the list',
            async () => {
              const asked = await reminders.tick([eight.id]);
              // It starts with the customer's own address.
              assert.equal(
                tickFields(asked.html)[`row_0_${eight.id}`],
                'eight@late.test',
              );
              const review = await reminders.review(asked);
              assert.equal(review.status, 200, review.html);
              const number = String(
                (await w.read('fee_note', eight.id)).values[note('number')],
              );
              const text = pageText(review.html);
              assert.ok(text.includes(`40.00 CAD of ${number} is still`), text);
              assert.match(text, /An email that went cannot be taken back\./u);
              // The PDF opens from the page before the yes.
              const file = /href="([^"]*)"[^>]*data-tick-file/u
                .exec(review.html)![1]!
                .replaceAll('&amp;', '&');
              assert.equal((await w.page(file)).status, 200);
              const yes = reminders.yes(review);
              // Pressed twice at one moment, and once more after it.
              const both = await Promise.all([
                w.page(listAt(), yes),
                w.page(listAt(), yes),
              ]);
              for (const page of [...both, await w.page(listAt(), yes)])
                assert.equal(page.status, 200, pageText(page.html));
              assert.match(
                pageText((await w.page(listAt(), yes)).html),
                /this form did it before\. It was not done again/u,
              );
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
                (await w.page(w.path('fee_note', eight.id))).html,
                /Reminder, 7 days after it was due\. Approved by/u,
              );
              // The same day's reminder a second time, forced: refused, on the
              // page and behind it; a day that has not come and one nobody chose.
              const again = await w.page(listAt(), {
                tickButton: 'Send a reminder',
                [`tick_${eight.id}`]: '1',
              });
              assert.equal(again.status, 422);
              assert.match(
                pageText(again.html),
                /No reminder of this document/u,
              );
              for (const day of [7, 14, 9])
                assert.equal(
                  await direct(eight.id, day),
                  'openItem.emailReminder',
                  day === 7
                    ? 'one reminder was sent twice'
                    : `a reminder for day ${String(day)} went`,
                );
            },
          );

          await t.test(
            'three ticked: one has no address, one was paid meanwhile; the third goes, and both are named',
            async () => {
              const none = await late('Nobody', 15, '15', COMPANY, null);
              const gone = await late('Gone', 15, '16');
              const goes = await late('Goes', 15, '17');
              const ids = [none.id, gone.id, goes.id];
              const asked = await reminders.tick(ids);
              assert.equal(tickFields(asked.html)[`row_0_${none.id}`], '');
              const wrong = await reminders.review(asked, {
                [`row_0_${none.id}`]: 'nobody at home',
              });
              assert.match(pageText(wrong.html), /type one email address/u);
              await pay(gone.own, gone.id, '16');
              const done = await reminders.press(wrong);
              const text = pageText(done.html);
              assert.match(text, /Done: 1 row/u);
              assert.match(text, /Approved for goes@late\.test/u);
              assert.match(text, /Gone/u);
              const { sender, handed } = testSender();
              await w.work(sender);
              assert.deepEqual(
                handed.map(({ to }) => to),
                ['goes@late.test'],
              );
              assert.deepEqual(await w.outbox(gone.id), []);
              assert.deepEqual(await w.outbox(none.id), []);
              await pay(none.own, none.id, '15');
            },
          );

          await t.test(
            'who may not issue the document has no box and sends nothing, on a page read before too',
            async () => {
              const before = await remind(month.id);
              const grants = (at: string) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = ${at}
                    WHERE permission_id LIKE '%custom_fee_note%issue%'`,
                );
              await grants('clock_timestamp()');
              try {
                const shown = await w.page(listAt());
                assert.match(shown.html, /Month/u);
                assert.deepEqual(tickBoxes(shown.html, [month.id]), {});
                assert.doesNotMatch(shown.html, /name="tickButton"/u);
                for (const forced of [
                  await reminders.press(before),
                  await w.page(listAt(), {
                    tickButton: 'Send a reminder',
                    [`tick_${month.id}`]: '1',
                  }),
                ]) {
                  assert.equal(forced.status, 403, forced.html);
                  assert.doesNotMatch(forced.html, /month@late\.test/u);
                }
                assert.deepEqual(await w.outbox(month.id), []);
              } finally {
                await grants('NULL');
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
                const review = await remind(id);
                assert.equal(review.status, 200, review.html);
                const done = await reminders.press(review);
                assert.match(pageText(done.html), /Done: 1 row/u);
                return pageText(done.html);
              };
              // Refused by the mail service: it surely did not go.
              await yes();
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
                assert.match(
                  await yes(),
                  /nothing has gone yet\. Open Decisions/u,
                );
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
              await yes();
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
              assert.equal(
                await direct(id, 7),
                'openItem.emailReminderUnknown',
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
              // A yes to other words is none.
              assert.equal(
                (await w.page(at, { ...confirm, words: 'Pay 1.00 CAD.' })).sent,
                false,
              );
              assert.equal((await w.send(at)).sent, true);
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
                (await w.send(w.path('fee_note', part.id))).sent,
                true,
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
                assert.equal((await w.send(w.path('fee_note', id))).sent, true);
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
                    html.includes(
                      ':action.custom_email_paper_custom_fee_note_detail',
                    ),
                    panel,
                    what,
                  );
              }
            },
          );

          await t.test(
            'without one list, each in turn, no other reminder',
            async () => {
              const { asked } = await oneListAway({
                admin: pool,
                gateway: w.runtime.queryGateway,
                run: (work) =>
                  w.runtime.entry.run(MANAGER, (view) => work(view as never)),
                company: COMPANY,
              });
              assert.deepEqual(asked, ['northstar.reminders:source.due']);
            },
          );

          await t.test(
            'part paid between the page, the yes and the handing over: the old amount never goes',
            async () => {
              const early = await remind(month.id);
              assert.match(pageText(early.html), /75\.00 CAD of/u);
              await pay(month.own, month.id, '25');
              const refused = await reminders.press(early);
              assert.match(pageText(refused.html), /it changed, was done/u);
              assert.deepEqual(await w.outbox(month.id), []);
              const review = await remind(month.id);
              assert.match(pageText(review.html), /50\.00 CAD of/u);
              assert.match(
                pageText((await reminders.press(review)).html),
                /Done: 1 row/u,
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
              assert.deepEqual(
                (await due()).rows.filter(([name]) => name === 'Month'),
                [['Month', '40.00 CAD', '31', '30']],
              );
              await pay(month.own, month.id, '40');
              assert.ok(!(await due()).rows.some(([name]) => name === 'Month'));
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
              // LOOK-ONLY-1: customers have no company of their own. Somebody who
              // may send a statement in one company alone, and is not shown the
              // customer, hears that, and not that they may not send it.
              const buyer = {
                headers: { cookie: 'northstar-demo-actor=buyer' },
              };
              const person = await w.runtime.entry.run(buyer, (view) =>
                Promise.resolve(view.principalId),
              );
              const role = randomUUID();
              await pool.query(
                'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
                [person],
              );
              await pool.query(
                'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
                [...w.scope.slice(0, 2), role, 'sends-statements'],
              );
              // The three doors everybody passes, and the right to issue.
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
                  WHERE (tenant_id,environment_id)=($1,$2) AND revoked_at IS NULL
                    AND (permission_id LIKE 'northstar.runtime:permission.%' OR permission_id=$4)`,
                [
                  ...w.scope.slice(0, 2),
                  role,
                  statementIssuePermission(balanceSurface),
                ],
              );
              await pool.query(
                'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
                [...w.scope.slice(0, 2), person, role, COMPANY],
              );
              const operationId =
                balanceSurface.replace(
                  ':surface.',
                  ':operation.issue_statement_',
                ) + '.send_email';
              const said = await w.runtime.entry.run(buyer, async (view) => {
                const input = {
                  recordId: first,
                  expectedRevision: 1,
                  arguments: {
                    to: 'office@aspen.test',
                    toFieldId: ACCOUNT_EMAIL,
                    subject: 'Statement',
                    words: 'Hello',
                    versionId: randomUUID(),
                    digest: '0'.repeat(64),
                    earlier: 0,
                    earlierGone: 0,
                    standingSend: 0,
                    reminder: null,
                    owed: null,
                    sender: NO_MAIL_SERVICE.id,
                  },
                };
                return w.runtime.operationGateway
                  .invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input,
                      idempotencyKey: randomUUID(),
                      confirmationGrant:
                        w.runtime.operationMediation.issueConfirmationGrant(
                          view,
                          operationId,
                          input,
                        ),
                    },
                    w.runtime.operationMediation.issueInvocation(view, 'UI'),
                  )
                  .then(
                    ({ outcome }) => outcome,
                    (error: Error) => error.message,
                  );
              });
              assert.match(
                said,
                /emailCustomerNotShown/u,
                'who may send in one company is told they may not',
              );
              const { rows: kept } = await pool.query<{ outcome: string }>(
                'SELECT outcome FROM platform.trust_action_invocations WHERE action_id=$1 AND execution_principal_id=$2',
                [operationId, person],
              );
              assert.deepEqual(
                kept.map(({ outcome }) => outcome),
                ['FAILED'],
              );
            },
          );

          await t.test(
            'STANDING-YES-1: a reminder is queued once inside one transaction',
            async () => {
              const { id } = await late('Whole', 8, '33');
              const thing = {
                entityId: NOTE,
                recordId: id,
                company: COMPANY,
              };
              await joinedOnce(
                w.runtime as never,
                'sendReminder',
                thing,
                await startsOf(w.runtime as never, 'sendReminder', thing),
                async () =>
                  (
                    await pool.query<{ n: number }>(
                      'SELECT count(*)::int AS n FROM platform.document_emails WHERE record_id=$1',
                      [id],
                    )
                  ).rows[0]!.n,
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
