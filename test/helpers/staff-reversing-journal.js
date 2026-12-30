"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLOSE_BOOKS = exports.panelText = exports.journalPage = exports.RULED = exports.JOURNAL_POST = void 0;
exports.reversingJournalInitial = reversingJournalInitial;
exports.reversingJournals = reversingJournals;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const ledger_cost_object_fixture_js_1 = require("./ledger-cost-object-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const staff_books_start_js_1 = require("./staff-books-start.js");
const NS = 'northstar.app:';
exports.JOURNAL_POST = NS + 'operation.bookkeeping_draft_post';
exports.RULED = 'reversals@2026-12-23/9';
/** The journal's own page, as its link names it. */
const journalPage = (company, recordId) => '/?' +
    new URLSearchParams({
        surface: NS + 'surface.bookkeeping_draft_detail',
        record: recordId,
        [NS + 'parameter.bookkeeping_draft_get_legal_entity_scope']: company,
    }).toString();
exports.journalPage = journalPage;
/** The words of one panel of a page, without its tags; null when absent. */
const panelText = (html, attribute) => new RegExp(`<section[^>]*${attribute}[^>]*>([\\s\\S]*?)</section>`, 'u')
    .exec(html)?.[1]
    ?.replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ') ?? null;
exports.panelText = panelText;
exports.CLOSE_BOOKS = NS + 'action.bookkeeping_books_close';
/** SIGNIN-CARE-1: a company whose manual journal carries a cost column, as
 * the first record type that collects costs gives it. */
function reversingJournalInitial() {
    const definition = (0, ledger_cost_object_fixture_js_1.manualRepairDefinition)();
    return {
        authored: definition.authored,
        compiled: (0, open_item_fixture_js_1.applicationFromFixture)(definition),
    };
}
/** The signed-in person's own commands: every one goes through the staff
 * entry and gateways of the deployed ERP, with the grant a page would carry. */
async function reversingJournals(f, handle, principal) {
    const { entry, operationGateway, operationMediation } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
    const invoke = (name, input) => entry.run({}, async (view) => {
        const operationId = NS + 'operation.' + name;
        const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === operationId);
        strict_1.default.ok(definition, 'not published: ' + operationId);
        const result = await operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: null,
        }, operationMediation.issueInvocation(view, 'UI'));
        strict_1.default.equal(result.outcome, 'succeeded', name);
        return result.readBack;
    });
    const books = (date) => (0, staff_books_start_js_1.staffStartBooks)(f, handle, principal, f.company, date, [
        { code: '1000', kind: 'cash', label: 'Bank' },
        { code: '6000', kind: 'expense', label: 'Repairs' },
    ]);
    const unit = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke('custom_unit_create', {
            recordId,
            legalEntityId: f.company,
            relations: {},
            values: { [NS + 'field.custom_unit_name']: name },
        });
        return recordId;
    };
    /** The review of the journal's Post, and the confirmed press of it. */
    const review = (recordId) => entry.run({}, async (view) => operationGateway.prepareIssueConfirmation(view, exports.JOURNAL_POST, recordId, f.company));
    const press = (prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => entry
        .run({}, async (view) => operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: exports.JOURNAL_POST,
        input: prepared.review.input,
        idempotencyKey,
        confirmationGrant: prepared.grant,
    }, operationMediation.issueInvocation(view, 'UI')))
        .then((result) => result.outcome, (error) => error.message);
    /** What each journal's posting review said, in the order of posting. */
    const cards = [];
    /** A posted journal dated `date` that is to be reversed on `reverseOn`. */
    const post = async (date, reverseOn, costTo, amount = '350') => {
        const draft = (0, node_crypto_1.randomUUID)();
        await invoke('bookkeeping_draft_create', {
            recordId: draft,
            legalEntityId: f.company,
            relations: {},
            values: {
                [NS + 'field.bookkeeping_draft_kind']: NS + 'option.bookkeeping_draft_kind_manual',
                [NS + 'field.bookkeeping_draft_currency']: 'CAD',
                [NS + 'field.bookkeeping_draft_date']: date,
                [NS + 'field.bookkeeping_draft_reverse_on']: reverseOn,
                [NS + 'field.bookkeeping_draft_memo']: 'Repairs not billed yet',
            },
        });
        for (const [i, account, side] of [
            [1, '6000', 'debit'],
            [2, '1000', 'credit'],
        ])
            await invoke('bookkeeping_draft_line_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: f.company,
                relations: {
                    [NS + 'relation.bookkeeping_draft_line_draft']: draft,
                    ...(i === 1 ? { [ledger_cost_object_fixture_js_1.UNIT_LINK]: costTo } : {}),
                },
                values: {
                    [NS + 'field.bookkeeping_draft_line_number']: String(i),
                    [NS + 'field.bookkeeping_draft_line_account_code']: account,
                    [NS + 'field.bookkeeping_draft_line_side']: NS + 'option.bookkeeping_draft_line_side_' + side,
                    [NS + 'field.bookkeeping_draft_line_amount']: amount,
                },
            });
        await invoke('bookkeeping_draft_ready', {
            recordId: draft,
            expectedRevision: 1,
        });
        const card = await review(draft);
        cards.push(card.review.summary);
        strict_1.default.equal(await press(card), 'succeeded');
        return draft;
    };
    /** What the books hold for one journal: its lines, and its reversal's. */
    const stored = async (draft) => (await f.pool.query(`SELECT x.entry_kind AS kind, to_char(x.accounting_date,'YYYY-MM-DD') AS day,
                (SELECT jsonb_agg(a.account_code || ' ' || l.side || ' ' || l.amount || ' ' ||
                          coalesce(l.dimension_set_id::text,'-') ORDER BY l.line_number)
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                  WHERE l.entry_id = x.entry_id) AS lines
           FROM platform.ledger_entries x
          WHERE x.entry_id IN (SELECT o.entry_id FROM platform.ledger_entries o WHERE o.record_id = $1)
             OR x.reverses_entry_id IN (SELECT o.entry_id FROM platform.ledger_entries o WHERE o.record_id = $1)
          ORDER BY x.entry_number`, [draft])).rows;
    const closedThrough = async () => (await f.pool.query(`SELECT to_char(closed_through,'YYYY-MM-DD') AS day FROM platform.ledger_companies WHERE company_id=$1`, [f.company])).rows[0].day;
    return {
        cards,
        books,
        unit,
        review,
        press,
        post,
        stored,
        closedThrough,
        UNIT: ledger_cost_object_fixture_js_1.UNIT,
    };
}
