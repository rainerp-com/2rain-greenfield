"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.billingReads = billingReads;
exports.staffBillingCommands = staffBillingCommands;
exports.staffIssuedInvoice = staffIssuedInvoice;
exports.issueInvoiceOnPages = issueInvoiceOnPages;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
/** Reads only: the company's stored records and journal (no command). */
function billingReads(f) {
    const ns = 'northstar.app:';
    const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
    const table = (local) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + local);
    const link = (name) => (0, storage_js_1.physicalNameFor)('column', ns + 'relation.' + name + '/target-record-id');
    const live = 'tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL';
    const ledger = async () => (await f.pool.query(`SELECT x.entry_id, x.record_id, x.reason_code, x.entry_kind, x.currency_code, l.role_id, l.side, l.amount::text
       FROM platform.ledger_entries x LEFT JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
      WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
      ORDER BY x.entry_id,l.role_id,l.line_number`, scope)).rows;
    return { scope, table, link, live, ledger };
}
async function staffBillingCommands(f, handle) {
    const ns = 'northstar.app:';
    const { entry, operationGateway, operationMediation } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
    const request = (local, input) => entry.run({}, async (view) => {
        const operationId = ns + 'operation.' + local;
        const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === operationId);
        strict_1.default.ok(operation, 'missing published operation ' + local);
        return {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operation.confirmation === 'humanRequired'
                ? operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        };
    });
    const invoke = async (command) => {
        const result = await entry.run({}, (view) => operationGateway.invoke(view, command, operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(result.outcome, 'succeeded', command.operationId + ' ' + JSON.stringify(result));
        strict_1.default.ok(result.trust?.invocationId);
        return result;
    };
    const { scope, table, link, live, ledger } = billingReads(f);
    return {
        entry,
        operationGateway,
        request,
        invoke,
        scope,
        table,
        link,
        live,
        ledger,
    };
}
// Every write goes through the published operations under the staff session.
// Inspect the stored source, invoice and journal independently of the previews.
async function staffIssuedInvoice(f, handle, recordId, customer) {
    const ns = 'northstar.app:';
    const order = 'custom_dispatch_orders';
    const bill = 'custom_customer_bill';
    const { entry, operationGateway, request, invoke, scope, table, link, live, ledger, } = await staffBillingCommands(f, handle);
    const field = (name) => ns + 'field.' + bill + '_' + name;
    const column = (name) => (0, storage_js_1.physicalNameFor)('column', field(name));
    const source = await f.pool.query(`SELECT record_id AS id, revision::int FROM ${table(order + '_lines')}
      WHERE ${live} AND ${link(order + '_lines_parent')}=$4`, [...scope, recordId]);
    strict_1.default.equal(source.rowCount, 1);
    const headers = async () => (await f.pool.query(`SELECT record_id AS id, revision::int, ${link(bill + '_customer')} AS customer,
       ${column('currency')} AS currency, ${column('number')} AS number,
       trim_scale(${column('subtotal')})::text AS subtotal, trim_scale(${column('total')})::text AS total,
       trim_scale(${column('applied')})::text AS applied, trim_scale(${column('balance')})::text AS balance
       FROM ${table(bill)} WHERE ${live}`, scope)).rows;
    const lines = async () => (await f.pool.query(`SELECT record_id AS id, revision::int, ${link(bill + '_lines_parent')} AS parent,
      trim_scale(${column('lines_amount')})::text AS amount
       FROM ${table(bill + '_lines')} WHERE ${live}`, scope)).rows;
    const initial = await ledger();
    const generate = () => request(order + '_customer_bill_generate', {
        recordId,
        expectedRevision: 2,
    });
    const command = await generate();
    const draft = await invoke(command);
    strict_1.default.equal(draft.readBack?.recordId, recordId);
    const { documentId: invoice, drafted } = draft.capabilityResult;
    strict_1.default.ok(invoice);
    strict_1.default.equal(drafted, 1);
    const before = await headers();
    strict_1.default.equal(before.length, 1);
    strict_1.default.equal(before[0].id, invoice);
    strict_1.default.equal(before[0].customer, customer);
    strict_1.default.equal(before[0].currency, 'CAD');
    const generated = await lines();
    strict_1.default.equal(generated.length, 1);
    strict_1.default.equal(generated[0].parent, invoice);
    strict_1.default.equal(generated[0].amount, '33.06', 'the generated invoice did not use the selected money field');
    const retry = await invoke(command);
    strict_1.default.deepEqual(retry.trust, draft.trust);
    strict_1.default.deepEqual(retry.capabilityResult, draft.capabilityResult);
    await strict_1.default.rejects(async () => invoke(await generate()), /Nothing new to bill/u);
    strict_1.default.deepEqual(await headers(), before);
    strict_1.default.deepEqual(await lines(), generated);
    const today = await f.pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone]);
    await invoke(await request(bill + '_update', {
        recordId: invoice,
        expectedRevision: before[0].revision,
        patch: { [field('document_date')]: today.rows[0].day },
    }));
    const operationId = ns + 'operation.' + bill + '_action_issue';
    const { review, grant } = await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, invoice, f.company));
    strict_1.default.match(review.summary, /^Total CAD 33\.06\./u);
    strict_1.default.deepEqual(review.rows.map((row) => row.slice(1)).sort(), [
        ['receivable', '', '33.06', ''],
        ['revenue', '', '', '33.06'],
    ]);
    strict_1.default.deepEqual(await ledger(), initial, 'draft or review changed the books');
    const issue = {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: review.input,
        confirmationGrant: grant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
    };
    const posted = await invoke(issue);
    strict_1.default.equal(posted.readBack?.recordId, invoice);
    const issued = await headers();
    strict_1.default.equal(issued.length, 1);
    strict_1.default.match(issued[0].number, /^CB-0*1$/u);
    strict_1.default.deepEqual(issued, [
        {
            ...before[0],
            number: issued[0].number,
            revision: posted.readBack.revision,
            subtotal: '33.06',
            total: '33.06',
            applied: '0',
            balance: '33.06',
        },
    ]);
    const books = await ledger();
    strict_1.default.deepEqual(books.filter((row) => row.record_id !== invoice), initial);
    const journal = books.filter((row) => row.record_id === invoice);
    const expected = {
        entry_id: journal[0]?.entry_id,
        record_id: invoice,
        reason_code: 'openItem.issue',
        entry_kind: 'posting',
        currency_code: 'CAD',
        amount: '3306',
    };
    strict_1.default.deepEqual(journal, [
        { ...expected, role_id: 'northstar.ledger:role.receivable', side: 'D' },
        { ...expected, role_id: 'northstar.ledger:role.revenue', side: 'C' },
    ]);
    strict_1.default.deepEqual((await invoke(issue)).trust, posted.trust);
    await strict_1.default.rejects(async () => invoke(await generate()), /Nothing new to bill/u);
    strict_1.default.deepEqual(await ledger(), books);
    strict_1.default.deepEqual(await headers(), issued);
    strict_1.default.deepEqual(await lines(), generated);
    const supplied = await f.pool.query(`SELECT item_id, line_id, sources, issued_at IS NOT NULL AS issued
       FROM platform.open_item_supplied_lines
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND released_at IS NULL`, scope);
    strict_1.default.deepEqual(supplied.rows, [
        {
            item_id: invoice,
            line_id: generated[0].id,
            issued: true,
            sources: [
                {
                    entityId: ns + 'entity.' + order + '_lines',
                    recordId: source.rows[0].id,
                    revision: source.rows[0].revision,
                },
            ],
        },
    ]);
    return invoice;
}
/**
 * OWNER-JOURNEYS-3. The same invoice made on the signed-in pages: the order's
 * "Bill lines" Task drafts it, a second press finds nothing new to bill, the
 * owner sets its date with Edit and issues it from its record page; the
 * preview is read from the page. The stored invoice, its line, the journal
 * and the supplied-line ledger are checked as in `staffIssuedInvoice`.
 */
async function issueInvoiceOnPages(f, session, pages, recordId, customer) {
    const ns = 'northstar.app:';
    const order = 'custom_dispatch_orders';
    const bill = 'custom_customer_bill';
    const { scope, table, link, live, ledger } = billingReads(f);
    const field = (name) => ns + 'field.' + bill + '_' + name;
    const column = (name) => (0, storage_js_1.physicalNameFor)('column', field(name));
    const source = await f.pool.query(`SELECT record_id AS id, revision::int FROM ${table(order + '_lines')}
      WHERE ${live} AND ${link(order + '_lines_parent')}=$4`, [...scope, recordId]);
    strict_1.default.equal(source.rowCount, 1);
    const headers = async () => (await f.pool.query(`SELECT record_id AS id, revision::int, ${link(bill + '_customer')} AS customer,
       ${column('currency')} AS currency, ${column('number')} AS number,
       trim_scale(${column('subtotal')})::text AS subtotal, trim_scale(${column('total')})::text AS total,
       trim_scale(${column('applied')})::text AS applied, trim_scale(${column('balance')})::text AS balance
       FROM ${table(bill)} WHERE ${live}`, scope)).rows;
    const lines = async () => (await f.pool.query(`SELECT record_id AS id, revision::int, ${link(bill + '_lines_parent')} AS parent,
      trim_scale(${column('lines_amount')})::text AS amount
       FROM ${table(bill + '_lines')} WHERE ${live}`, scope)).rows;
    const initial = await ledger();
    const generate = ns + 'action.' + order + '_customer_bill_generate';
    await pages.record('Dispatch orders', recordId);
    const billed = await pages.task('Bill lines', generate);
    // OWNER-JOURNEYS-4 (review M3): the review page is read before it is
    // confirmed, and the last page says the Task is done.
    strict_1.default.match(billed.shown[1] ?? '', /Bill this Dispatch orders's lines onto an Customer bill\./u, 'the Bill lines review page did not say what it bills');
    strict_1.default.match(billed.shown.at(-1) ?? '', /Bill lines: done/u);
    const before = await headers();
    strict_1.default.equal(before.length, 1, 'Bill lines did not draft one invoice');
    const invoice = before[0].id;
    strict_1.default.equal(before[0].customer, customer);
    strict_1.default.equal(before[0].currency, 'CAD');
    const generated = await lines();
    strict_1.default.equal(generated.length, 1);
    strict_1.default.equal(generated[0].parent, invoice);
    strict_1.default.equal(generated[0].amount, '33.06', 'the generated invoice did not use the selected money field');
    // Pressed again, the Task is refused and drafts nothing. (The page names
    // the refusal only as unavailable, not as "Nothing new to bill".)
    const nothingNew = async () => {
        await pages.record('Dispatch orders', recordId);
        const { steps } = await pages.task('Bill lines', generate);
        strict_1.default.match(steps.at(-1), /data-diagnostic-code="OPERATION_UNAVAILABLE"|Nothing new to bill/u, 'a second Bill lines was not refused');
    };
    await nothingNew();
    strict_1.default.deepEqual(await headers(), before);
    strict_1.default.deepEqual(await lines(), generated);
    const today = await f.pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone]);
    await pages.record('Customer bill', invoice);
    await pages.edit({ [bill + '_document_date']: today.rows[0].day });
    const dated = await headers();
    strict_1.default.deepEqual(withoutRevision(dated), withoutRevision(before), 'Edit changed more than the date');
    strict_1.default.deepEqual(await ledger(), initial, 'draft or review changed the books');
    const issued = await (0, from_blank_journey_js_1.issueThroughForm)(f, session, pages, 'Customer bill', bill, invoice, (shown) => {
        strict_1.default.match(shown.summary, /^Total CAD 33\.06\./u);
        // OWNER-JOURNEYS-4 (review M2): whole rows, the account a person
        // reads included.
        strict_1.default.deepEqual([...shown.rows].sort(), [
            ['1100 Accounts receivable', 'receivable', '', '33.06', ''],
            ['4000 Revenue', 'revenue', '', '', '33.06'],
        ], 'the invoice page did not move CAD 33.06 from revenue to the receivable');
    }, { retry: true });
    strict_1.default.match(issued.number, /^CB-0*1$/u);
    const stored = await headers();
    strict_1.default.deepEqual(stored, [
        {
            ...dated[0],
            number: stored[0].number,
            revision: stored[0].revision,
            subtotal: '33.06',
            total: '33.06',
            applied: '0',
            balance: '33.06',
        },
    ]);
    const books = await ledger();
    strict_1.default.deepEqual(books.filter((row) => row.record_id !== invoice), initial);
    const journal = books.filter((row) => row.record_id === invoice);
    const expected = {
        entry_id: journal[0]?.entry_id,
        record_id: invoice,
        reason_code: 'openItem.issue',
        entry_kind: 'posting',
        currency_code: 'CAD',
        amount: '3306',
    };
    strict_1.default.deepEqual(journal, [
        { ...expected, role_id: 'northstar.ledger:role.receivable', side: 'D' },
        { ...expected, role_id: 'northstar.ledger:role.revenue', side: 'C' },
    ]);
    await nothingNew();
    strict_1.default.deepEqual(await ledger(), books);
    strict_1.default.deepEqual(await headers(), stored);
    strict_1.default.deepEqual(await lines(), generated);
    const supplied = await f.pool.query(`SELECT item_id, line_id, sources, issued_at IS NOT NULL AS issued
       FROM platform.open_item_supplied_lines
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND released_at IS NULL`, scope);
    strict_1.default.deepEqual(supplied.rows, [
        {
            item_id: invoice,
            line_id: generated[0].id,
            issued: true,
            sources: [
                {
                    entityId: ns + 'entity.' + order + '_lines',
                    recordId: source.rows[0].id,
                    revision: source.rows[0].revision,
                },
            ],
        },
    ]);
    return invoice;
}
/** A header without the fields an Edit of the date may move. */
const withoutRevision = (rows) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'revision')));
