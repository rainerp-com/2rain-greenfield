"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-596 (estimate 240 s)
/**
 * ROLE-SEND-1 on PostgreSQL: "May send customers the papers it can open" by
 * email. The desk issues an invoice of 160.00 and sends it once, to the
 * address on the customer's record, which it is not shown. What a role does
 * not see it does not send, whatever the page was made to say.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const email_forms_js_1 = require("../helpers/email-forms.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const document_email_js_1 = require("../../packages/canonical-model/src/document-email.js");
const document_send_js_1 = require("../../packages/canonical-model/src/document-send.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const reminder_source_js_1 = require("../../packages/canonical-model/src/reminder-source.js");
const tick_pages_js_1 = require("../helpers/tick-pages.js");
const document_email_signer_js_1 = require("../helpers/document-email-signer.js");
const document_email_world_js_1 = require("../helpers/document-email-world.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const role_papers_js_1 = require("../helpers/role-papers.js");
const role_sends_js_1 = require("../helpers/role-sends.js");
const BUYER = 'northstar-demo-actor=buyer';
const OFFICE = 'office@brightwater.example';
const FINISH = `${role_sends_js_1.N}operation.custom_work_action_finish`;
// A role names the read of its own company to work in it at all.
const NOTES = ['custom_fee_note', 'custom_fee_note_lines', 'legal_entity'];
const WORKS = ['custom_work', 'legal_entity'];
const TICKS = ['customers', 'makePapers', 'sendPapers'];
(0, node_test_1.default)('a role sends customers the papers it can open, by email', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('role-sends-email', async ({ connection, pool }) => {
    const fixture = (0, role_sends_js_1.sendingApplication)();
    const w = await (0, document_email_world_js_1.openEmailWorld)({
        connection,
        pool,
        slug: 'role-sends-email',
        application: (0, open_item_fixture_js_1.installableOpenItems)(fixture.authored, fixture.bindings),
    });
    const opened = await w.customize();
    try {
        const draft = await opened.service.draft(role_sends_js_1.sendingChange, 'visualBuilder');
        strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
        await opened.service.approve(draft.patchId);
        await opened.service.activate(draft.patchId);
        // TICK-ACT-1: the reminders that are due are a list the company makes,
        // with one press on its ready-made design.
        const ready = (await opened.service.targets()).lists.find(({ surfaceId }) => surfaceId === reminder_source_js_1.REMINDERS_SOURCE)?.ofSource?.ready?.[0];
        strict_1.default.ok(ready, 'Customize does not offer the list of reminders');
        const listed = await opened.service.draft({ kind: 'changeSet', patches: ready.patches }, 'visualBuilder');
        strict_1.default.equal(listed.status, 'drafted', JSON.stringify(listed));
        await opened.service.approve(listed.patchId);
        await opened.service.activate(listed.patchId);
        const { runtime, world } = w;
        const papers = await (0, role_papers_js_1.rolePapers)({ pool, runtime, world });
        const { as, hold, party, person, tenantId, environmentId } = papers;
        const issues = (await pool.query('SELECT platform.document_app($1,$2) AS app', [tenantId, environmentId])).rows[0].app.operations.filter(({ operationId }) => [
            open_item_fixture_js_1.ISSUE_NOTE,
            FINISH,
            `${role_sends_js_1.N}operation.custom_visit_action_finish`,
        ].includes(operationId));
        const may = issues.map(({ permission }) => permission.targetId);
        const desk = (over = {}) => hold(NOTES, TICKS, { key: 'desk', may, ...over });
        const customer = async (name, address) => {
            const recordId = await party(name);
            await w.invoke('party_update', {
                recordId,
                expectedRevision: 1,
                patch: { [role_sends_js_1.ADDRESS]: address },
            });
            return recordId;
        };
        const readdress = async (recordId, address) => w.invoke('party_update', {
            recordId,
            expectedRevision: await revisionOf(recordId),
            patch: { [role_sends_js_1.ADDRESS]: address },
        });
        const revisionOf = async (recordId) => Number((await pool.query(`SELECT platform.document_record_revision($1,$2,platform.document_storage($1,$2),'${role_sends_js_1.PARTY}','shared',$3)::text AS rev`, [tenantId, environmentId, recordId])).rows[0].rev);
        const brightwater = await customer('Brightwater Farm', OFFICE);
        const issued = async (amount = '160', company = agent_world_js_1.COMPANY, more = {}, whom = brightwater) => w.issuedNote(whom, 'Yard rent', company, amount, more);
        const finished = async (name, technician) => {
            const type = technician ? 'visit' : 'work';
            const { recordId } = await world.create(`custom_${type}`, { name, ...(technician ? {} : { rate: '30.25' }) }, { customer: brightwater, ...(technician && { technician }) });
            await w.invoke(`custom_${type}_action_finish`, {
                recordId,
                expectedRevision: (await w.read(type, recordId)).revision,
            });
            return recordId;
        };
        const page = (at, form) => w.page(at, form, BUYER);
        const press = async (at, action, html) => page(at, w.formOf(html ?? (await page(at)).html, action));
        /** Up to the page with the yes, as the person of the role. */
        const review = async (at) => {
            const form = await press(at, 'prepare');
            strict_1.default.equal(form.status, 200, form.html);
            const shown = await press(at, 'review', form.html);
            strict_1.default.equal(shown.status, 200, shown.html);
            return { form: form.html, shown: shown.html };
        };
        const send = async (at) => {
            const { shown } = await review(at);
            return press(at, 'confirm', shown);
        };
        const refused = (answer, words) => {
            strict_1.default.ok(!(0, email_forms_js_1.emailSent)(answer), answer.html.slice(0, 3000));
            strict_1.default.ok(!answer.html.includes(' data-step-review'));
            strict_1.default.match(answer.html, words);
            strict_1.default.ok(!answer.html.includes(OFFICE), 'the address was told');
        };
        const { sender, handed } = (0, document_email_world_js_1.testSender)();
        /** The two functions of the press alone, with no page before them. */
        const atTheDatabase = async (input) => {
            // The person came from the page, which asked what opens for them.
            if (!input.unread)
                await as((view) => runtime.documents.read(view, input.at, input.paper.linkId, input.paper.versionId, () => undefined)).catch(() => undefined);
            const { rows } = await pool.query(`SELECT p.release_id AS release, p.fence::text, v.digest, v.record_revision::text AS revision
               FROM platform.active_release_pointers p JOIN platform.document_versions v USING (tenant_id,environment_id)
              WHERE v.version_id=$1`, [input.paper.versionId]);
            const [row] = rows;
            const said = { to: input.to, subject: 'Paper', words: 'Attached.' };
            const principal = input.principal ?? person;
            const channel = input.channel ?? 'UI';
            const grant = (0, node_crypto_1.randomUUID)();
            const terms = [
                row.release,
                row.fence,
                input.operation,
                (0, node_crypto_1.randomUUID)(),
                JSON.stringify({
                    recordId: input.recordId,
                    expectedRevision: Number(row.revision),
                    arguments: {
                        saidDigest: (0, document_email_js_1.emailSaidDigest)(said),
                        toFieldId: input.fieldId ?? null,
                        customerRevision: input.customerAt ?? (await revisionOf(brightwater)),
                        versionId: input.paper.versionId,
                        digest: row.digest,
                        earlier: 0,
                        earlierGone: 0,
                        standingSend: 0,
                        reminder: null,
                        owed: null,
                        sender: sender.id,
                    },
                }),
                channel,
            ];
            await pool.query('SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [
                grant,
                document_send_js_1.DOCUMENT_EMAIL_CAPABILITY,
                tenantId,
                environmentId,
                principal,
                input.human ?? principal,
                ...terms,
            ]);
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)", [tenantId, environmentId, principal]);
                await client.query('SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7,$8)', [grant, document_send_js_1.DOCUMENT_EMAIL_CAPABILITY, ...terms]);
                await client.query('SELECT platform.document_email_apply($1,$2,$3)', [grant, input.recordId, said]);
                return 'approved';
            }
            catch (error) {
                return error.message;
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        const workAt = (recordId, companyId = agent_world_js_1.COMPANY) => papers.at('work', recordId, companyId);
        const sheet = { templateId: `${role_sends_js_1.N}template.custom_work_pdf` };
        await t.test('the desk issues 160.00 and sends its email once, to an address it is not shown', async () => {
            await desk();
            const { recordId, lines } = await w.draftNote(brightwater, 'Yard rent', agent_world_js_1.COMPANY, '160');
            const done = await world.invoke('custom_fee_note_action_issue', {
                recordId,
                expectedRevision: (await w.read('fee_note', recordId))
                    .revision,
                arguments: {
                    total: '160.00',
                    lineSetDigest: (0, index_js_1.openItemLineSetDigest)(lines),
                },
            }, { actor: 'buyer' });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const at = w.path('fee_note', recordId);
            const { form, shown } = await review(at);
            for (const html of [form, shown]) {
                strict_1.default.match(html, /Brightwater Farm/u);
                strict_1.default.match(html, /which is not shown to you/u);
                strict_1.default.ok(!html.includes(OFFICE), 'the address was shown');
            }
            strict_1.default.match(shown, /Fee note PDF FN-\d+\.pdf/u);
            strict_1.default.ok(!form.includes('name="ask:address"'), 'an address is asked for');
            const yes = w.formOf(shown, 'confirm');
            const both = await Promise.all([page(at, yes), page(at, yes)]);
            strict_1.default.ok(both.some((one) => one.sent));
            // Told again, never done again.
            strict_1.default.match((await page(at, yes)).html, /This was done already by this very form/u);
            const outbox = await w.outbox(recordId);
            strict_1.default.equal(outbox.length, 1, 'a double press sent it twice');
            strict_1.default.deepEqual([outbox[0].to, outbox[0].field], [OFFICE, role_sends_js_1.ADDRESS]);
            await w.work(sender);
            await w.work(sender);
            strict_1.default.equal(handed.length, 1);
            strict_1.default.equal(handed[0].to, OFFICE);
            strict_1.default.match((0, document_pdf_text_js_1.documentPdfText)(Buffer.from(handed[0].file.bytes)), /160\.00/u);
            strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
                .update(handed[0].file.bytes)
                .digest('hex'), outbox[0].digest);
            // The history names who, what and to whom; the address to who sees it.
            const after = (await page(at)).html;
            strict_1.default.match(after, /Approved by [^<]* on \d{4}-\d\d-\d\d[^<]*, to the email address on the customer’s record, which is not shown to you, with Fee note PDF/u);
            strict_1.default.ok(!after.includes(OFFICE), 'the history told the address');
            strict_1.default.ok((await w.page(at)).html.includes(OFFICE));
        });
        await t.test('who opens the paper without the tick as well, but may not issue, sends it', async () => {
            await hold([...NOTES, 'legal_entity'], [...TICKS, 'openFiles'], {
                key: 'desk',
                at: null,
            });
            const recordId = await issued();
            const sent = await send(w.path('fee_note', recordId));
            strict_1.default.equal(sent.sent, true, 'who opens the paper anyway could not send it by the tick');
            const outbox = await w.outbox(recordId);
            strict_1.default.deepEqual(outbox.map(({ to }) => to), [OFFICE]);
            await w.work(sender);
        });
        await t.test('no typed address, on the page or behind it, and no statement', async () => {
            await desk();
            const recordId = await issued();
            const at = w.path('fee_note', recordId);
            const form = await press(at, 'prepare');
            const typed = {
                ...w.formOf(form.html, 'review'),
                to: 'elsewhere@else.example',
            };
            refused(await page(at, typed), /only to the address on the customer/u);
            const paper = await papers.make(papers.at('fee_note', recordId), {
                templateId: `${role_sends_js_1.N}template.custom_fee_note_pdf`,
            });
            const operation = open_item_fixture_js_1.ISSUE_NOTE + document_email_js_1.PAPER_EMAIL_SUFFIX;
            const told = {
                operation,
                recordId,
                paper,
                at: papers.at('fee_note', recordId),
            };
            strict_1.default.equal(await atTheDatabase({
                ...told,
                to: null,
                fieldId: role_sends_js_1.ADDRESS,
                unread: true,
            }), 'openItem.emailRightsChanged', 'a paper nobody found to open was sent');
            strict_1.default.equal(await atTheDatabase({ ...told, to: null, fieldId: role_sends_js_1.ADDRESS }), 'approved');
            strict_1.default.equal(await atTheDatabase({
                ...told,
                to: null,
                fieldId: role_sends_js_1.ADDRESS,
                customerAt: (await revisionOf(brightwater)) + 1,
            }), 'openItem.emailCustomerChanged', 'an address nobody was shown had changed, and was used');
            strict_1.default.equal(await atTheDatabase({ ...told, to: 'elsewhere@else.example' }), 'openItem.emailTyped', 'a typed address was taken');
            strict_1.default.equal(await atTheDatabase({
                ...told,
                to: 'elsewhere@else.example',
                fieldId: role_sends_js_1.ADDRESS,
            }), 'openItem.emailAddressChanged');
            // By the Issue's own right the paper is not this person's to send.
            strict_1.default.equal(await atTheDatabase({
                ...told,
                operation: open_item_fixture_js_1.ISSUE_NOTE + document_email_js_1.DOCUMENT_EMAIL_SUFFIX,
                to: 'elsewhere@else.example',
            }), 'openItem.emailFile');
            for (const [who, reason] of [
                [{ human: w.scope[2] }, 'openItem.emailPerson'],
                [{ channel: 'AGENT' }, 'openItem.emailPerson'],
            ])
                strict_1.default.equal(await atTheDatabase({
                    ...told,
                    ...who,
                    to: null,
                    fieldId: role_sends_js_1.ADDRESS,
                }), reason);
            const statement = await pool.query(`SELECT north_star_internal.document_email_stored($1,$2,p.release_id,$3) IS NOT NULL AS found
                 FROM platform.active_release_pointers p`, [tenantId, environmentId, `${role_sends_js_1.N}surface.any.send_paper`]);
            strict_1.default.equal(statement.rows[0].found, false);
            strict_1.default.deepEqual(await w.outbox(recordId), []);
        });
        await t.test('the address changed while the page was open: refused, and neither is told', async () => {
            await desk();
            const whom = await customer('Cedar Yard', 'one@cedar.example');
            const at = w.path('fee_note', await issued('20', agent_world_js_1.COMPANY, {}, whom));
            const { shown } = await review(at);
            await readdress(whom, 'two@cedar.example');
            const answer = await press(at, 'confirm', shown);
            strict_1.default.equal(answer.sent, false, 'the changed address was used');
            refused(answer, /its customer or its emails changed since you looked/u);
            strict_1.default.ok(!answer.html.includes('cedar.example'));
            const none = await customer('Dune Works', null);
            const bare = w.path('fee_note', await issued('20', agent_world_js_1.COMPANY, {}, none));
            const { shown: read } = await review(bare);
            refused(await press(bare, 'confirm', read), /holds no single email address/u);
        });
        await t.test('a total made of a hidden rate is not sent, by the tick or by the ordinary right', async () => {
            const recordId = await finished('Fence');
            const paper = await papers.make(workAt(recordId), sheet, 'manager');
            const asked = { recordId, paper, at: workAt(recordId) };
            const byTick = {
                ...asked,
                operation: FINISH + document_email_js_1.PAPER_EMAIL_SUFFIX,
                to: null,
                fieldId: role_sends_js_1.ADDRESS,
            };
            await hold(WORKS, TICKS, { key: 'counter', may });
            strict_1.default.equal(await atTheDatabase(byTick), 'openItem.emailPaperNotShown', 'a total made of a hidden rate was sent');
            const work = w.path('work', recordId);
            refused(await press(work, 'review', (await press(work, 'prepare')).html), /something you may not see|cannot be made or read/u);
            // The ordinary right, everywhere, with files and an own address.
            const role = await hold([...WORKS, 'party'], ['addFiles', 'openFiles'], { key: 'counter', may, at: null });
            const ordinary = {
                ...asked,
                operation: FINISH + document_email_js_1.DOCUMENT_EMAIL_SUFFIX,
                to: 'elsewhere@else.example',
            };
            strict_1.default.equal(await atTheDatabase(ordinary), 'openItem.emailPaperNotShown', 'a manager’s paper was mailed to a typed address');
            await pool.query('UPDATE platform.current_policy_roles SET role_key=$2 WHERE role_id=$1', [role, `staff-business:desk:${role}`]);
            strict_1.default.equal(await atTheDatabase(ordinary), 'approved');
            // Two roles, of which one shows the rate.
            await hold(WORKS, TICKS, { key: 'counter', may });
            await hold(WORKS, [], { key: 'desk', alone: false });
            strict_1.default.equal(await atTheDatabase(byTick), 'approved');
        });
        await t.test('own records only: another’s work is not sent', async () => {
            const me = await party('Sam Own', true);
            const mine = await finished('Gate', me);
            const theirs = await finished('Shed', await party('Robin Other'));
            const other = await papers.make(papers.at('visit', theirs), { templateId: `${role_sends_js_1.N}template.custom_visit_pdf` }, 'manager');
            await hold(['custom_visit', 'legal_entity'], TICKS, {
                key: 'technician',
                may,
            });
            const at = w.path('visit', mine);
            strict_1.default.equal((await send(at)).sent, true);
            strict_1.default.equal((await w.outbox(mine)).length, 1);
            strict_1.default.equal(await atTheDatabase({
                operation: `${role_sends_js_1.N}operation.custom_visit_action_finish` +
                    document_email_js_1.PAPER_EMAIL_SUFFIX,
                recordId: theirs,
                paper: other,
                at: papers.at('visit', theirs),
                to: null,
                fieldId: role_sends_js_1.ADDRESS,
            }), 'openItem.emailPaperNotShown', 'another’s work was sent');
            const posted = await page(w.path('visit', theirs), {
                stepButton: (0, engine_press_js_1.placedButton)('emailPaper', 'custom_visit', 'detail'),
            });
            strict_1.default.notEqual(posted.status, 200);
            strict_1.default.deepEqual(await w.outbox(theirs), []);
            await w.work(sender);
        });
        await t.test('two companies: a role of one sends nothing of the other', async () => {
            const otherId = (0, node_crypto_1.randomUUID)();
            await w.invoke('legal_entity_create', {
                recordId: otherId,
                relations: {},
                values: {
                    [`${role_sends_js_1.N}field.legal_entity_name`]: 'East company',
                    [`${role_sends_js_1.N}field.legal_entity_code`]: 'EAST',
                    [`${role_sends_js_1.N}field.legal_entity_is_default`]: false,
                    [`${role_sends_js_1.N}field.legal_entity_status`]: `${role_sends_js_1.N}option.legal_entity_status_active`,
                },
            });
            const east = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), '', 'role-sends-email', otherId);
            const { recordId } = await east.create('custom_work', { name: 'East', rate: '10' }, { customer: brightwater });
            await w.invoke('custom_work_action_finish', {
                recordId,
                expectedRevision: (await w.read('work', recordId, otherId))
                    .revision,
            });
            const paper = await papers.make(workAt(recordId, otherId), sheet, 'manager');
            const asked = {
                operation: FINISH + document_email_js_1.PAPER_EMAIL_SUFFIX,
                recordId,
                paper,
                at: workAt(recordId, otherId),
                to: null,
                fieldId: role_sends_js_1.ADDRESS,
            };
            await hold(WORKS, TICKS, { key: 'desk', may });
            strict_1.default.equal(await atTheDatabase(asked), 'openItem.emailNotPermitted', 'the right to issue sent it in another company');
            await hold(WORKS, TICKS, { key: 'desk', may, at: otherId });
            strict_1.default.equal(await atTheDatabase(asked), 'approved');
        });
        await t.test('the tick taken off counts at once, also after the yes', async () => {
            const off = (role) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
                WHERE role_id=$1 AND permission_id LIKE '%:permission.document_send_%'`, [role]);
            const before = handed.length;
            const waiting = await issued('30');
            const open = await issued('31');
            const role = await desk();
            strict_1.default.equal((await send(w.path('fee_note', waiting))).sent, true);
            const { shown } = await review(w.path('fee_note', open));
            await off(role);
            const late = await press(w.path('fee_note', open), 'confirm', shown);
            strict_1.default.equal(late.sent, false, String(late.status));
            strict_1.default.deepEqual(await w.outbox(open), []);
            await w.work(sender);
            strict_1.default.equal(handed.length, before, 'it went after the tick was off');
            strict_1.default.deepEqual((await w.outbox(waiting))[0].events, [
                'stopped:notPermitted',
            ]);
        });
        await t.test('a reminder by the tick, and the sixth in 15 minutes waits', async () => {
            await pool.query('ALTER TABLE platform.document_emails DISABLE TRIGGER document_emails_immutable');
            await pool.query("UPDATE platform.document_emails SET approved_at=approved_at-interval '16 minutes'");
            await pool.query('ALTER TABLE platform.document_emails ENABLE TRIGGER document_emails_immutable');
            await desk();
            const day = new Date(Date.now() - 9 * 86_400_000)
                .toISOString()
                .slice(0, 10);
            const late = await issued('160', agent_world_js_1.COMPANY, { [role_sends_js_1.DUE]: day });
            const at = `/?${new URLSearchParams({
                surface: `${role_sends_js_1.N}surface.custom_reminders_to_send_list`,
                [`${role_sends_js_1.N}parameter.custom_fee_note_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`;
            const list = await page(at);
            strict_1.default.match((0, tick_pages_js_1.pageText)(list.html), /not shown to you/u);
            strict_1.default.ok(!list.html.includes(OFFICE), 'the list told it');
            const reminders = (0, tick_pages_js_1.tickPresses)((form) => page(at, form), 'Send a reminder');
            const asked = await reminders.tick([late]);
            strict_1.default.equal(asked.status, 200, asked.html);
            strict_1.default.match((0, tick_pages_js_1.pageText)(asked.html), /to no other/u);
            // An address that is typed goes nowhere, also from here.
            const typed = await reminders.review(asked, {
                [`row_0_${late}`]: 'someone@else.test',
            });
            strict_1.default.match((0, tick_pages_js_1.pageText)(typed.html), /only to the address on the customer’s record/u);
            strict_1.default.deepEqual(await w.outbox(late), []);
            const read = await reminders.review(asked);
            strict_1.default.equal(read.status, 200, read.html);
            strict_1.default.match((0, tick_pages_js_1.pageText)(read.html), /160\.00/u);
            strict_1.default.match((0, tick_pages_js_1.pageText)(read.html), /the email address on the customer’s record, which is not shown to you/u);
            strict_1.default.ok(!read.html.includes(OFFICE), 'the review told it');
            const done = await reminders.press(read);
            strict_1.default.equal(done.status, 200, done.html);
            strict_1.default.ok(!done.html.includes(OFFICE), 'the answer told it');
            const [first] = await w.outbox(late);
            strict_1.default.equal(first?.to, OFFICE);
            for (let n = 0; n < 4; n++)
                strict_1.default.equal((await send(w.path('fee_note', await issued('1')))).sent, true);
            const sixth = await issued('6');
            const more = await send(w.path('fee_note', sixth));
            strict_1.default.equal(more.sent, false, 'a sixth email was approved');
            refused(more, /You approved five emails in the last 15 minutes/u);
            strict_1.default.deepEqual(await w.outbox(sixth), []);
            await w.work(sender);
        });
        await t.test('where people sign in: the passkey reads no address, and it goes once', async () => {
            await pool.query('ALTER TABLE platform.document_emails DISABLE TRIGGER document_emails_immutable');
            await pool.query("UPDATE platform.document_emails SET approved_at=approved_at-interval '16 minutes'");
            await pool.query("INSERT INTO north_star_internal.staff_store_mode(mode) VALUES('pilot') ON CONFLICT DO NOTHING");
            await pool.query("UPDATE north_star_internal.staff_store_mode SET mode='pilot'");
            await desk();
            const signer = await (0, document_email_signer_js_1.openSigner)(connection, pool, [
                tenantId,
                environmentId,
                person,
            ]);
            try {
                const recordId = await issued('160');
                const before = handed.length;
                strict_1.default.equal((await send(w.path('fee_note', recordId))).sent, true);
                const [email] = await w.outbox(recordId);
                await w.work(sender);
                strict_1.default.equal(handed.length, before, 'it went without its passkey');
                const terms = await signer.review(agent_world_js_1.COMPANY, email.id);
                strict_1.default.ok(!JSON.stringify(terms).includes(OFFICE), 'the passkey told the address');
                strict_1.default.match(terms.label, /^Send Fee note PDF FN-\d+\.pdf to Brightwater Farm, the email address on the customer’s record, which you may not see$/u);
                await signer.sign(agent_world_js_1.COMPANY, email.id);
                await w.work(sender);
                await w.work(sender);
                strict_1.default.equal(handed.length, before + 1);
                strict_1.default.deepEqual((await w.outbox(recordId))[0].events, [
                    'handing',
                    'sent',
                ]);
                strict_1.default.equal((await w.sends(recordId))[0].to, OFFICE);
                const html = (await page(w.path('fee_note', recordId))).html;
                strict_1.default.ok(!html.includes(OFFICE), '“Sent” told the address');
            }
            finally {
                await signer.close();
                await pool.query("UPDATE north_star_internal.staff_store_mode SET mode='demo'");
            }
        });
    }
    finally {
        await opened.close();
        await w.close();
    }
}, { dataSizeMegabytes: 2048 }));
