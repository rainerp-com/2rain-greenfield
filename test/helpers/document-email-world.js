"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.testSender = testSender;
exports.openEmailWorld = openEmailWorld;
/**
 * SEND-MAIL-1 on PostgreSQL: one running application over the fee note, the
 * credit note and the quote of document-email-fixture.ts, its pages as a
 * person's browser posts them, and the worker with senders of the tests' own.
 * No sender here is reachable from product code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const document_email_js_1 = require("../../packages/postgres-provider/src/document-email.js");
const mail_sender_js_1 = require("../../packages/runtime/src/mail-sender.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const as_saved_js_1 = require("./as-saved.js");
const email_forms_js_1 = require("./email-forms.js");
const document_email_fixture_js_1 = require("./document-email-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const field = (local) => `${open_item_fixture_js_1.NS}:field.custom_${local}`;
/** A sender of the tests: it answers what it is told, and counts. */
function testSender(answer = () => ({
    outcome: 'sent',
    reference: 'test-1',
}), id = mail_sender_js_1.NO_MAIL_SERVICE.id) {
    const handed = [];
    const sender = {
        id,
        nothingLeaves: null,
        async send(email) {
            handed.push(email);
            return answer(email);
        },
    };
    return { sender, handed };
}
async function openEmailWorld(input) {
    const { connection, pool } = input;
    const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const options = {
        compiledApplication: input.application ??
            (0, open_item_fixture_js_1.openItemApplication)({
                customize: [
                    ...(0, document_email_fixture_js_1.emailTypes)(),
                    ...(input.emails ?? [(0, document_email_fixture_js_1.noteEmail)(), (0, document_email_fixture_js_1.creditEmail)(), (0, document_email_fixture_js_1.quoteEmail)()]),
                ],
            }, (0, as_saved_js_1.placeEvery)('emailPaper')),
        databaseUrl,
        tenantSlug: input.slug,
        port: 0,
        documentDemoScanner: true,
    };
    const app = await (0, composition_root_js_1.startComposedApplication)(options);
    const { runtime } = app;
    const workerPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
    const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
    const scope = await runtime.entry.run(MANAGER, (view) => Promise.resolve([view.tenantId, view.environmentId, view.principalId]));
    const invoke = async (local, value) => {
        const result = await world.invoke(local, value);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    const read = (type, recordId, company = agent_world_js_1.COMPANY) => runtime.entry.run(MANAGER, async (view) => {
        const found = await runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${open_item_fixture_js_1.NS}:query.custom_${type}_get`,
            arguments: {
                recordId,
                [`${open_item_fixture_js_1.NS}:parameter.custom_${type}_get_legal_entity_scope`]: company,
            },
        });
        return found.records[0];
    });
    const account = async (name, email) => (await invoke('custom_account_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        relations: {},
        values: {
            [field('account_name')]: name,
            [field('account_email')]: email,
        },
    })).recordId;
    const setAccount = async (recordId, values) => {
        const revision = await runtime.entry.run(MANAGER, async (view) => {
            const found = await runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${open_item_fixture_js_1.NS}:query.custom_account_get`,
                arguments: { recordId },
            });
            return found.records[0].revision;
        });
        await invoke('custom_account_update', {
            recordId,
            expectedRevision: revision,
            patch: values,
        });
    };
    const draftNote = async (accountId, name = 'Visit', company = agent_world_js_1.COMPANY, amount = '40', more = {}) => {
        const { recordId } = await invoke('custom_fee_note_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: { [(0, open_item_fixture_js_1.note)('name')]: name, [(0, open_item_fixture_js_1.note)('currency')]: 'CAD', ...more },
            relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: accountId },
        });
        const row = await invoke('custom_fee_note_lines_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: {
                [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                [(0, open_item_fixture_js_1.line)('amount')]: amount,
            },
            relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: recordId },
        });
        return { recordId, lines: [row] };
    };
    const issuedNote = async (accountId, name, company = agent_world_js_1.COMPANY, amount = '40', more = {}) => {
        const { recordId, lines } = await draftNote(accountId, name, company, amount, more);
        await invoke('custom_fee_note_action_issue', {
            recordId,
            expectedRevision: (await read('fee_note', recordId, company)).revision,
            arguments: {
                total: `${amount}.00`,
                lineSetDigest: (0, index_js_1.openItemLineSetDigest)(lines),
            },
        });
        return recordId;
    };
    const move = async (type, recordId, action) => invoke(`custom_${type}_action_${action}`, {
        recordId,
        expectedRevision: (await read(type, recordId)).revision,
        arguments: {},
    });
    const path = (type, recordId, company = agent_world_js_1.COMPANY) => `/?${new URLSearchParams({
        surface: `${open_item_fixture_js_1.NS}:surface.custom_${type}_detail`,
        record: recordId,
        [`${open_item_fixture_js_1.NS}:parameter.custom_${type}_get_legal_entity_scope`]: company,
    }).toString()}`;
    const page = async (at, form, cookie = MANAGER.headers.cookie) => {
        const response = await fetch(app.baseUrl + at, {
            headers: {
                cookie,
                origin: app.baseUrl,
                'sec-fetch-site': 'same-origin',
            },
            redirect: 'manual',
            ...(form
                ? { method: 'POST', body: new URLSearchParams((0, email_forms_js_1.emailBody)(form)) }
                : {}),
        });
        const answer = { status: response.status, html: await response.text() };
        return { ...answer, sent: (0, email_forms_js_1.emailSent)(answer) };
    };
    const formOf = email_forms_js_1.emailForm;
    /** Press "Send by email": the page with the address, words and PDF. */
    const prepare = async (at) => page(at, formOf((await page(at)).html, 'prepare'));
    /** Up to the page that shows it as it will go. */
    const review = async (at, change = {}) => {
        const form = await prepare(at);
        strict_1.default.equal(form.status, 200, form.html);
        return page(at, { ...formOf(form.html, 'review'), ...change });
    };
    /** The whole way, with the yes. */
    const send = async (at, change = {}) => {
        const read_ = await review(at, change);
        strict_1.default.equal(read_.status, 200, read_.html);
        return page(at, formOf(read_.html, 'confirm'));
    };
    /** What stands in the outbox for a document. */
    const outbox = async (recordId) => (await pool.query(`SELECT m.message_id::text AS id, m.email_no AS no, m.to_address AS "to", m.to_field_id AS field, m.subject, m.words,
                m.digest, m.company_id::text AS company, m.approved_by = $2 AS mine,
                ARRAY(SELECT v.state || coalesce(':' || v.reason,'') FROM platform.document_email_events v
                       WHERE v.message_id = m.message_id ORDER BY v.event_no) AS events
           FROM platform.document_emails m WHERE m.record_id = $1 ORDER BY m.email_no`, [recordId, scope[2]])).rows;
    const sends = async (recordId) => (await pool.query(`SELECT send_no AS n, way, sent_to AS "to" FROM platform.open_item_sends WHERE record_id=$1 ORDER BY 1`, [recordId])).rows;
    const logs = [];
    /** One pass of the product's worker with this sender. */
    const work = (sender = mail_sender_js_1.NO_MAIL_SERVICE, seconds) => (0, document_email_js_1.registerDocumentEmailWork)(sender, (text) => logs.push(text), seconds)(workerPool).poll();
    return {
        app,
        runtime,
        pool,
        workerPool,
        world,
        scope,
        invoke,
        read,
        account,
        setAccount,
        draftNote,
        issuedNote,
        move,
        path,
        page,
        formOf,
        prepare,
        review,
        send,
        outbox,
        sends,
        logs,
        work,
        customize: () => (0, composition_root_js_1.openCustomizeService)(options),
        async close() {
            await workerPool.end();
            await app.close();
        },
    };
}
