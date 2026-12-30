"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-553 (estimate 236 s)
/**
 * SEND-MAIL-1 on PostgreSQL: reminders of unpaid documents on the days the
 * company chose, from the list "Reminders to send" and its button over the
 * ticked rows (TICK-ACT-1), each gone or named by itself, with the exact amount
 * that is still to pay; and a customer statement by email (test cases only).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const customer_statement_js_1 = require("../../packages/canonical-model/src/customer-statement.js");
const reminder_source_js_1 = require("../../packages/canonical-model/src/reminder-source.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const customer_statement_fixture_js_1 = require("../helpers/customer-statement-fixture.js");
const document_email_fixture_js_1 = require("../helpers/document-email-fixture.js");
const document_email_world_js_1 = require("../helpers/document-email-world.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const open_item_account_fixture_js_1 = require("../helpers/open-item-account-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const tick_pages_js_1 = require("../helpers/tick-pages.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DUE = (0, open_item_fixture_js_1.note)('due_date');
(0, node_test_1.default)('SEND-MAIL-1: reminders on the chosen days and a statement by email, each after its own yes', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('document-email-reminders', async ({ connection, pool }) => {
        const fixture = (0, open_item_account_fixture_js_1.accountFixture)();
        const w = await (0, document_email_world_js_1.openEmailWorld)({
            connection,
            pool,
            slug: 'document-email-reminders',
            application: (0, open_item_fixture_js_1.installableOpenItems)(fixture.authored, fixture.bindings),
        });
        const opened = await w.customize();
        const { service } = opened;
        try {
            const sending = {
                kind: 'changeSet',
                patches: [
                    ...(0, document_email_fixture_js_1.noteEmailTypes)(),
                    {
                        ...(0, customer_statement_fixture_js_1.customerStatementTemplate)(agent_world_js_1.COMPANY),
                        kind: 'addDocumentTemplateRevision',
                        schemaVersion: 'northstar.document-template-revision/v1',
                        previousRevisionId: null,
                    },
                    (0, document_email_fixture_js_1.noteEmail)({
                        // An ordinary email that names what is still to pay.
                        words: 'Hello {customer},\n\n{owed} of {number} is still to pay.',
                        remindDays: '7, 14, 30',
                        remindSubject: 'Reminder: {number}',
                        remindWords: 'Hello {customer},\n\n{owed} of {number} is still open. It was due on {due}.',
                    }),
                    {
                        kind: 'declareDocumentEmail',
                        entity: open_item_fixture_js_1.ACCOUNT,
                        template: (0, customer_statement_fixture_js_1.customerStatementTemplate)(agent_world_js_1.COMPANY).templateId,
                        address: document_email_fixture_js_1.ACCOUNT_EMAIL,
                        subject: 'Statement {number}',
                        words: 'Hello {customer},\n\nYour statement is attached.',
                    },
                ],
            };
            const draft = await service.draft(sending, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
            if (draft.status !== 'drafted')
                return;
            strict_1.default.match(draft.renderedDiff, /listed for a reminder 7, 14, 30 days after they were due\. A person reads and approves each/u);
            strict_1.default.match(draft.renderedDiff, /the customer whose account it states/u);
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
            // The ready list, as Customize offers it now, in one press.
            const sends = customization.applyCustomizationPatches(fixture.authored, [sending]);
            strict_1.default.ok(sends.status === 'applied', JSON.stringify(sends));
            const listed = await service.draft((0, source_lists_js_1.readyList)(reminder_source_js_1.REMINDERS_SOURCE)(sends.authored), 'visualBuilder');
            strict_1.default.ok(listed.status === 'drafted', JSON.stringify(listed));
            strict_1.default.match(listed.renderedDiff, /It sends something out of the company\. The customer of each row gets an email with the PDF/u);
            await service.approve(listed.patchId);
            await service.activate(listed.patchId);
            const companyB = (0, node_crypto_1.randomUUID)();
            await w.invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [`${open_item_fixture_js_1.NS}:field.legal_entity_name`]: 'Second company',
                    [`${open_item_fixture_js_1.NS}:field.legal_entity_code`]: 'REMB',
                    [`${open_item_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${open_item_fixture_js_1.NS}:field.legal_entity_status`]: `${open_item_fixture_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            const today = (await pool.query("SELECT ((clock_timestamp() AT TIME ZONE 'America/Edmonton')::date)::text AS day")).rows[0].day;
            const ago = (days) => new Date(Date.parse(today) - days * 86_400_000)
                .toISOString()
                .slice(0, 10);
            const late = async (name, days, amount, company = agent_world_js_1.COMPANY, email = `${name.toLowerCase()}@late.test`) => {
                const own = await w.account(name, email);
                const id = await w.issuedNote(own, name, company, amount, {
                    [DUE]: ago(days),
                });
                return { id, own };
            };
            /** A receipt of this customer, all of it applied to the note. */
            const pay = async (own, target, amount) => {
                const { recordId } = await w.invoke('custom_receipt_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.receipt)('name')]: 'Transfer',
                        [(0, open_item_fixture_js_1.receipt)('currency')]: 'CAD',
                        [(0, open_item_fixture_js_1.receipt)('amount')]: amount,
                    },
                    relations: { [open_item_fixture_js_1.RECEIPT_ACCOUNT]: own },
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
                                applicationId: (0, node_crypto_1.randomUUID)(),
                                target,
                                amount: `${amount}.00`,
                            },
                        ],
                    },
                });
            };
            strict_1.default.ok(open_item_fixture_js_1.APPLICATION_TARGET);
            const listAt = (company = agent_world_js_1.COMPANY) => `/?${new URLSearchParams({
                surface: `${open_item_fixture_js_1.NS}:surface.custom_reminders_to_send_list`,
                [`${open_item_fixture_js_1.NS}:parameter.custom_fee_note_list_legal_entity_scope`]: company,
            }).toString()}`;
            /** The rows as the page has them: who, how much, days late, day. */
            const due = async (company = agent_world_js_1.COMPANY) => {
                const { status, html } = await w.page(listAt(company));
                strict_1.default.equal(status, 200, html);
                const cell = (row, label) => (0, tick_pages_js_1.pageText)(new RegExp(`<t[dh][^>]*data-column-label="${label}"[^>]*>([\\s\\S]*?)</t[dh]>`, 'u').exec(row)?.[1] ?? '');
                return {
                    html,
                    rows: [...html.matchAll(/<tr\b[\s\S]*?<\/tr>/gu)]
                        .map(([row]) => row)
                        .filter((row) => row.includes('data-column-label="Days late"'))
                        .map((row) => [
                        'Customer',
                        'Still to pay',
                        'Days late',
                        'Reminder after',
                    ].map((label) => cell(row, label))),
                };
            };
            const reminders = (0, tick_pages_js_1.tickPresses)((form) => w.page(listAt(), form), 'Send a reminder');
            /** From the list to the page before the yes, as it starts. */
            const remind = (...ids) => reminders.read(ids);
            /** The right of the press itself, past every page. */
            const direct = async (id, days) => {
                const [last] = await w.outbox(id);
                const { rows } = await pool.query(`SELECT version_id::text AS version FROM platform.document_emails
                WHERE record_id=$1 ORDER BY email_no LIMIT 1`, [id]);
                const emails = (await w.outbox(id)).map(({ events }) => events);
                const note_ = await w.read('fee_note', id);
                const input = {
                    recordId: id,
                    expectedRevision: note_.revision,
                    arguments: {
                        to: last.to,
                        toFieldId: last.field,
                        subject: last.subject,
                        words: last.words,
                        versionId: rows[0].version,
                        digest: last.digest,
                        earlier: emails.length,
                        earlierGone: emails.filter((events) => /^(?:handing|sent|unknown)/u.test(events.at(-1) ?? '')).length,
                        standingSend: (await w.sends(id)).at(-1)?.n ?? 0,
                        reminder: { days },
                        owed: String(note_.values[(0, open_item_fixture_js_1.note)('balance')]),
                        sender: (0, document_email_world_js_1.testSender)().sender.id,
                    },
                };
                return w.world
                    .invoke('custom_fee_note_action_issue.send_email', input)
                    .then(() => 'sent', (error) => error.message);
            };
            const eight = await late('Eight', 8, '40');
            const month = await late('Month', 31, '75');
            await late('Early', 3, '10');
            const paid = await late('Paid', 20, '20');
            await pay(paid.own, paid.id, '20');
            const voided = await late('Voided', 20, '20');
            await w.move('fee_note', voided.id, 'void');
            await late('Other', 9, '99', companyB, null);
            await t.test('only unpaid documents whose chosen day has come, each company its own, and nothing goes by itself', async () => {
                strict_1.default.deepEqual((await due()).rows, [
                    ['Month', '75.00 CAD', '31', '30'],
                    ['Eight', '40.00 CAD', '8', '7'],
                ]);
                const other = await due(companyB);
                strict_1.default.deepEqual(other.rows.map(([name]) => name), ['Other'], "another company's customer is offered");
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                await w.work(sender);
                strict_1.default.deepEqual(handed, [], 'a reminder went without a yes');
            });
            await t.test('one yes sends one reminder with what is still to pay; it leaves the list', async () => {
                const asked = await reminders.tick([eight.id]);
                // It starts with the customer's own address.
                strict_1.default.equal((0, tick_pages_js_1.tickFields)(asked.html)[`row_0_${eight.id}`], 'eight@late.test');
                const review = await reminders.review(asked);
                strict_1.default.equal(review.status, 200, review.html);
                const number = String((await w.read('fee_note', eight.id)).values[(0, open_item_fixture_js_1.note)('number')]);
                const text = (0, tick_pages_js_1.pageText)(review.html);
                strict_1.default.ok(text.includes(`40.00 CAD of ${number} is still`), text);
                strict_1.default.match(text, /An email that went cannot be taken back\./u);
                // The PDF opens from the page before the yes.
                const file = /href="([^"]*)"[^>]*data-tick-file/u
                    .exec(review.html)[1]
                    .replaceAll('&amp;', '&');
                strict_1.default.equal((await w.page(file)).status, 200);
                const yes = reminders.yes(review);
                // Pressed twice at one moment, and once more after it.
                const both = await Promise.all([
                    w.page(listAt(), yes),
                    w.page(listAt(), yes),
                ]);
                for (const page of [...both, await w.page(listAt(), yes)])
                    strict_1.default.equal(page.status, 200, (0, tick_pages_js_1.pageText)(page.html));
                strict_1.default.match((0, tick_pages_js_1.pageText)((await w.page(listAt(), yes)).html), /this form did it before\. It was not done again/u);
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                await w.work(sender);
                strict_1.default.deepEqual(handed.map(({ to, subject }) => [to, subject]), [['eight@late.test', `Reminder: ${number}`]]);
                strict_1.default.deepEqual((await due()).rows.map(([name]) => name), ['Month']);
                strict_1.default.match((await w.page(w.path('fee_note', eight.id))).html, /Reminder, 7 days after it was due\. Approved by/u);
                // The same day's reminder a second time, forced: refused, on the
                // page and behind it; a day that has not come and one nobody chose.
                const again = await w.page(listAt(), {
                    tickButton: 'Send a reminder',
                    [`tick_${eight.id}`]: '1',
                });
                strict_1.default.equal(again.status, 422);
                strict_1.default.match((0, tick_pages_js_1.pageText)(again.html), /No reminder of this document/u);
                for (const day of [7, 14, 9])
                    strict_1.default.equal(await direct(eight.id, day), 'openItem.emailReminder', day === 7
                        ? 'one reminder was sent twice'
                        : `a reminder for day ${String(day)} went`);
            });
            await t.test('three ticked: one has no address, one was paid meanwhile; the third goes, and both are named', async () => {
                const none = await late('Nobody', 15, '15', agent_world_js_1.COMPANY, null);
                const gone = await late('Gone', 15, '16');
                const goes = await late('Goes', 15, '17');
                const ids = [none.id, gone.id, goes.id];
                const asked = await reminders.tick(ids);
                strict_1.default.equal((0, tick_pages_js_1.tickFields)(asked.html)[`row_0_${none.id}`], '');
                const wrong = await reminders.review(asked, {
                    [`row_0_${none.id}`]: 'nobody at home',
                });
                strict_1.default.match((0, tick_pages_js_1.pageText)(wrong.html), /type one email address/u);
                await pay(gone.own, gone.id, '16');
                const done = await reminders.press(wrong);
                const text = (0, tick_pages_js_1.pageText)(done.html);
                strict_1.default.match(text, /Done: 1 row/u);
                strict_1.default.match(text, /Approved for goes@late\.test/u);
                strict_1.default.match(text, /Gone/u);
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                await w.work(sender);
                strict_1.default.deepEqual(handed.map(({ to }) => to), ['goes@late.test']);
                strict_1.default.deepEqual(await w.outbox(gone.id), []);
                strict_1.default.deepEqual(await w.outbox(none.id), []);
                await pay(none.own, none.id, '15');
            });
            await t.test('who may not issue the document has no box and sends nothing, on a page read before too', async () => {
                const before = await remind(month.id);
                const grants = (at) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = ${at}
                    WHERE permission_id LIKE '%custom_fee_note%issue%'`);
                await grants('clock_timestamp()');
                try {
                    const shown = await w.page(listAt());
                    strict_1.default.match(shown.html, /Month/u);
                    strict_1.default.deepEqual((0, tick_pages_js_1.tickBoxes)(shown.html, [month.id]), {});
                    strict_1.default.doesNotMatch(shown.html, /name="tickButton"/u);
                    for (const forced of [
                        await reminders.press(before),
                        await w.page(listAt(), {
                            tickButton: 'Send a reminder',
                            [`tick_${month.id}`]: '1',
                        }),
                    ]) {
                        strict_1.default.equal(forced.status, 403, forced.html);
                        strict_1.default.doesNotMatch(forced.html, /month@late\.test/u);
                    }
                    strict_1.default.deepEqual(await w.outbox(month.id), []);
                }
                finally {
                    await grants('NULL');
                }
            });
            await t.test('a reminder that surely sent nothing is due again and says why; one that may have gone is not', async () => {
                const { id } = await late('Tried', 12, '60');
                const at = w.path('fee_note', id);
                const listed = async () => (await due()).rows.some(([name]) => name === 'Tried');
                const yes = async () => {
                    const review = await remind(id);
                    strict_1.default.equal(review.status, 200, review.html);
                    const done = await reminders.press(review);
                    strict_1.default.match((0, tick_pages_js_1.pageText)(done.html), /Done: 1 row/u);
                    return (0, tick_pages_js_1.pageText)(done.html);
                };
                // Refused by the mail service: it surely did not go.
                await yes();
                strict_1.default.equal(await listed(), false, 'it waits and is due');
                await w.work((0, document_email_world_js_1.testSender)(() => ({
                    outcome: 'notSent',
                    reason: 'refusedByService',
                })).sender);
                strict_1.default.ok(await listed(), 'a reminder that never went used up its day');
                strict_1.default.match((await due()).html, /did not go\. The mail service refused it\./u);
                // Never signed: an hour later it is due again.
                const mode = (value) => pool.query('UPDATE north_star_internal.staff_store_mode SET mode=$1', [value]);
                await pool.query("INSERT INTO north_star_internal.staff_store_mode(mode) VALUES('pilot') ON CONFLICT DO NOTHING");
                await mode('pilot');
                try {
                    strict_1.default.match(await yes(), /nothing has gone yet\. Open Decisions/u);
                    strict_1.default.equal(await listed(), false, 'it can still be signed');
                    await pool.query('ALTER TABLE platform.document_emails DISABLE TRIGGER document_emails_immutable');
                    await pool.query("UPDATE platform.document_emails SET approved_at = approved_at - interval '61 minutes' WHERE record_id=$1", [id]);
                    await pool.query('ALTER TABLE platform.document_emails ENABLE TRIGGER document_emails_immutable');
                    strict_1.default.ok(await listed(), 'not signed in time, and not due');
                    strict_1.default.match((await due()).html, /did not go\. Not signed in time, nothing was sent/u);
                }
                finally {
                    await mode('demo');
                }
                // Handed over and never answered: it may have gone.
                await yes();
                await w.work((0, document_email_world_js_1.testSender)(() => {
                    throw new Error('gone');
                }).sender, 1);
                await new Promise((resolve) => setTimeout(resolve, 1200));
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                await w.work(sender);
                strict_1.default.deepEqual(handed, []);
                strict_1.default.equal(await listed(), false, 'a reminder that may have gone is offered again');
                strict_1.default.match((await w.page(at)).html, /Unknown, check/u);
                strict_1.default.equal(await direct(id, 7), 'openItem.emailReminderUnknown');
                strict_1.default.deepEqual((await w.outbox(id)).map(({ events }) => events), [
                    ['handing', 'notSent:refusedByService'],
                    [],
                    ['handing', 'unknown:interrupted'],
                ]);
            });
            await t.test('an ordinary email that names what is still to pay never goes with an amount that was paid', async () => {
                const { id, own } = await late('Named', 2, '500');
                const at = w.path('fee_note', id);
                const review = await w.review(at);
                strict_1.default.match(review.html, /500\.00 CAD of/u);
                const confirm = w.formOf(review.html, 'confirm');
                // A yes to other words is none.
                strict_1.default.equal((await w.page(at, { ...confirm, words: 'Pay 1.00 CAD.' })).sent, false);
                strict_1.default.equal((await w.send(at)).sent, true);
                await pay(own, id, '500');
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                await w.work(sender);
                strict_1.default.equal(handed.length, 0, 'a customer who paid 500.00 was asked for 500.00');
                strict_1.default.deepEqual((await w.outbox(id))[0].events, [
                    'stopped:amountChanged',
                ]);
                strict_1.default.match((await w.page(at)).html, /What is still to pay changed first/u);
                // Part paid: it goes with the amount of now.
                const part = await late('Part', 2, '90');
                await pay(part.own, part.id, '30');
                strict_1.default.equal((await w.send(w.path('fee_note', part.id))).sent, true);
                await w.work(sender);
                strict_1.default.match(handed[0].words, /^Hello Part,\n\n60\.00 CAD of/u);
            });
            await t.test('one message that raises an error is put off; the others go on, and no text of it is logged', async () => {
                const bad = await late('Bad', 2, '11');
                const good = await late('Good', 2, '12');
                for (const { id } of [bad, good])
                    strict_1.default.equal((await w.send(w.path('fee_note', id))).sent, true);
                const [stuck] = await w.outbox(bad.id);
                await pool.query(`CREATE FUNCTION public.fail_one() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                   IF NEW.message_id = '${stuck.id}' THEN RAISE EXCEPTION 'bad@late.test'; END IF; RETURN NEW; END $$`);
                await pool.query('CREATE TRIGGER fail_one BEFORE INSERT ON platform.document_email_events FOR EACH ROW EXECUTE FUNCTION public.fail_one()');
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                const from = w.logs.length;
                try {
                    await w.work(sender);
                }
                finally {
                    await pool.query('DROP TRIGGER fail_one ON platform.document_email_events');
                }
                strict_1.default.deepEqual(handed.map(({ to }) => to), ['good@late.test'], 'one message that fails holds up the outbox');
                strict_1.default.deepEqual(w.logs.slice(from), [
                    `DOCUMENT_EMAIL_FAILED email=${stuck.id} reason=P0001\n`,
                ]);
                strict_1.default.deepEqual((await w.outbox(bad.id))[0].events, []);
                await pool.query('UPDATE platform.document_email_queue SET due_at=clock_timestamp() WHERE message_id=$1', [stuck.id]);
                await w.work(sender);
                strict_1.default.deepEqual(handed.map(({ to }) => to), ['good@late.test', 'bad@late.test']);
            });
            await t.test('no page has a bare button for it: a draft, an issued and a voided document, the customer and the account', async () => {
                const { recordId: draft } = await w.draftNote(eight.own);
                for (const [what, at, panel] of [
                    ['a draft', w.path('fee_note', draft), false],
                    ['an issued document', w.path('fee_note', eight.id), true],
                    ['a voided document', w.path('fee_note', voided.id), false],
                    ['the customer', w.path('account', eight.own), false],
                    [
                        'the account',
                        `/?${new URLSearchParams({
                            surface: open_item_account_fixture_js_1.balanceSurface,
                            account: eight.own,
                            currency: 'CAD',
                            collectionCompany: agent_world_js_1.COMPANY,
                        }).toString()}`,
                        null,
                    ],
                ]) {
                    const { status, html } = await w.page(at);
                    strict_1.default.equal(status, 200, what);
                    strict_1.default.doesNotMatch(html, /<form class="capability-command"[^>]*(?:open_item_email|send_email)/u, `${what} has a bare Send by email button`);
                    if (panel !== null)
                        strict_1.default.equal(html.includes(':action.custom_email_paper_custom_fee_note_detail'), panel, what);
                }
            });
            await t.test('without one list, each in turn, no other reminder', async () => {
                const { asked } = await (0, one_list_away_js_1.oneListAway)({
                    admin: pool,
                    gateway: w.runtime.queryGateway,
                    run: (work) => w.runtime.entry.run(MANAGER, (view) => work(view)),
                    company: agent_world_js_1.COMPANY,
                });
                strict_1.default.deepEqual(asked, ['northstar.reminders:source.due']);
            });
            await t.test('part paid between the page, the yes and the handing over: the old amount never goes', async () => {
                const early = await remind(month.id);
                strict_1.default.match((0, tick_pages_js_1.pageText)(early.html), /75\.00 CAD of/u);
                await pay(month.own, month.id, '25');
                const refused = await reminders.press(early);
                strict_1.default.match((0, tick_pages_js_1.pageText)(refused.html), /it changed, was done/u);
                strict_1.default.deepEqual(await w.outbox(month.id), []);
                const review = await remind(month.id);
                strict_1.default.match((0, tick_pages_js_1.pageText)(review.html), /50\.00 CAD of/u);
                strict_1.default.match((0, tick_pages_js_1.pageText)((await reminders.press(review)).html), /Done: 1 row/u);
                await pay(month.own, month.id, '10');
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                await w.work(sender);
                strict_1.default.deepEqual(handed, [], 'a reminder of 50.00 went out when 40.00 was still to pay');
                strict_1.default.deepEqual((await w.outbox(month.id)).map(({ events }) => events), [['stopped:amountChanged']]);
                // It was stopped, so it is due again, with the amount of now.
                strict_1.default.deepEqual((await due()).rows.filter(([name]) => name === 'Month'), [['Month', '40.00 CAD', '31', '30']]);
                await pay(month.own, month.id, '40');
                strict_1.default.ok(!(await due()).rows.some(([name]) => name === 'Month'));
            });
            await t.test('a statement goes to its own customer as it was issued, until a corrected one replaces it', async () => {
                const own = await w.account('Aspen', 'office@aspen.test');
                await w.issuedNote(own, 'Aspen', agent_world_js_1.COMPANY, '120', {
                    [DUE]: ago(2),
                });
                await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
                  WHERE (tenant_id,environment_id)=($1,$2) AND role_key IN ('local-demo-manager','local-demo-full-release')
                 ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE SET revoked_at=NULL`, [
                    ...w.scope.slice(0, 2),
                    (0, customer_statement_js_1.statementIssuePermission)(open_item_account_fixture_js_1.balanceSurface),
                    open_item_account_fixture_js_1.balanceSurface,
                ]);
                const issue = async (predecessor) => w.runtime.entry.run(MANAGER, async (view) => {
                    const statements = w.runtime.documents.statements;
                    const selection = {
                        surfaceId: open_item_account_fixture_js_1.balanceSurface,
                        companyId: agent_world_js_1.COMPANY,
                        partyId: own,
                        currency: 'CAD',
                        templateId: (0, customer_statement_fixture_js_1.customerStatementTemplate)(agent_world_js_1.COMPANY).templateId,
                    };
                    const { digest } = await statements.review(view, selection);
                    const id = await statements.capture(view, selection, digest, (0, node_crypto_1.randomUUID)(), predecessor, (0, document_gateway_js_1.documentDeadline)());
                    await statements.publish(view, agent_world_js_1.COMPANY, id, (0, document_gateway_js_1.documentDeadline)());
                    return id;
                });
                const first = await issue(null);
                const at = `/?${new URLSearchParams({
                    surface: open_item_account_fixture_js_1.balanceSurface,
                    account: own,
                    currency: 'CAD',
                    collectionCompany: agent_world_js_1.COMPANY,
                }).toString()}`;
                const shown = await w.page(at);
                strict_1.default.match(shown.html, /Email · Statement [\d-]+, edition 1/u);
                const prepared = await w.page(at, w.formOf(shown.html, 'prepare'));
                strict_1.default.equal(prepared.status, 200, prepared.html);
                const review = await w.page(at, w.formOf(prepared.html, 'review'));
                strict_1.default.match(review.html, /office@aspen\.test/u);
                const yes = await w.page(at, w.formOf(review.html, 'confirm'));
                strict_1.default.equal(yes.status, 303, yes.html);
                const { sender, handed } = (0, document_email_world_js_1.testSender)();
                await w.work(sender);
                strict_1.default.equal(handed.length, 1);
                strict_1.default.equal(handed[0].to, 'office@aspen.test');
                strict_1.default.match(handed[0].subject, /^Statement .* Edition 1$/u);
                strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(Buffer.from(handed[0].file.bytes)), /120\.00/u);
                const { rows } = await pool.query('SELECT digest FROM platform.document_versions WHERE (entity_id,record_id)=($1,$2)', [customer_statement_js_1.STATEMENT_ENTITY, first]);
                strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
                    .update(handed[0].file.bytes)
                    .digest('hex'), rows[0].digest);
                strict_1.default.deepEqual(await w.sends(first), []);
                strict_1.default.match((await w.page(at)).html, /<strong>Sent<\/strong>/u);
                // Approved, then corrected before it is handed over.
                const again = await w.page(at, w.formOf((await w.page(at, w.formOf((await w.page(at)).html, 'prepare'))).html, 'review'));
                strict_1.default.equal((await w.page(at, w.formOf(again.html, 'confirm'))).status, 303);
                await issue(first);
                await w.work(sender);
                strict_1.default.equal(handed.length, 1, 'a statement went out after a corrected one was issued');
                strict_1.default.deepEqual((await w.outbox(first)).map(({ events }) => events.at(-1)), ['sent', 'stopped:statementReplaced']);
            });
        }
        finally {
            await opened.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
