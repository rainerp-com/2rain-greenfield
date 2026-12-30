"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-422 (estimate 179 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const new_record_proposal_js_1 = require("../helpers/new-record-proposal.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
const PARTY = ns + 'entity.party';
/** Every choice of the form a new record can combine; the names are examples. */
const VISITS = {
    label: 'Visits',
    fieldType: 'exactDecimal',
    document: {
        linesLabel: 'Visit lines',
        valueLabel: 'Quantity',
        columns: [
            { label: 'Charge', format: 'money' },
            { label: 'Zone', format: 'shortCode' },
        ],
        headerReference: { target: PARTY, label: 'Customer' },
        reference: { target: ns + 'entity.item', label: 'Product' },
        stock: 'demandAndTakeWithCost',
        stockLimitLabel: 'Most per slip',
        openApproval: true,
        recordCost: true,
        timeEntries: true,
        invoice: {
            label: 'Visit invoice',
            amountLabel: 'Charge',
            prefix: 'VI',
            receipt: {
                label: 'Visit payment',
                prefix: 'VP',
                applicationLabel: 'Visit payment allocation',
            },
        },
    },
};
/** The same choices as a person types them and presses Preview record. */
function typedForm(base, handle, typed) {
    const { document: d } = typed;
    const { invoice } = d;
    return new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: base,
        previewLabel: typed.label,
        previewType: typed.fieldType,
        previewLines: d.linesLabel,
        previewValue: d.valueLabel,
        previewHeaderLink: d.headerReference.target,
        previewHeaderLinkLabel: d.headerReference.label,
        previewLink: d.reference.target,
        previewLinkLabel: d.reference.label,
        ...Object.fromEntries(d.columns.flatMap(({ label, format }, i) => [
            [`previewColumn${String(i + 1)}`, label],
            [`previewFormat${String(i + 1)}`, format],
        ])),
        previewStock: String(d.stock),
        previewStockLimit: d.stockLimitLabel,
        previewOpenApproval: 'yes',
        previewRecordCost: 'yes',
        previewTimeEntries: 'yes',
        previewInvoice: invoice.label,
        previewInvoiceAmount: invoice.amountLabel,
        previewInvoicePrefix: invoice.prefix,
        previewInvoiceReceipt: invoice.receipt.label,
        previewInvoiceReceiptPrefix: invoice.receipt.prefix,
        previewInvoiceApplication: invoice.receipt.applicationLabel,
    });
}
const saved = async (f) => (await f.pool.query(`SELECT convert_from(payload,'UTF8') AS payload, channel
         FROM platform.customization_patches
        WHERE tenant_id=$1 AND environment_id=$2 AND authored_by IS NOT NULL
        ORDER BY created_at`, [f.realm.tenantId, f.realm.environmentId])).rows;
async function ask(page, words) {
    await page
        .getByText('Describe a new record with lines', { exact: true })
        .click();
    await page.getByLabel('What should the record keep track of?').fill(words);
    const answer = page.waitForResponse((response) => response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Fill in the form' }).click();
    return (await answer).status();
}
(0, node_test_1.default)('the assistant fills in the new record form; only the person previews and saves it, with the bytes of the same choices typed by hand', async () => {
    const turns = [];
    let model = (0, new_record_proposal_js_1.selectionModel)([(0, new_record_proposal_js_1.asSelection)(VISITS)], turns);
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { context, page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const handle = (await context.cookies(f.realm.erpOrigin)).find((cookie) => cookie.name === '__Host-erp-session').value;
            const visit = (0, staff_preview_client_js_1.transport)(f, handle);
            const { builder } = (0, staff_builder_preview_js_1.previewPaths)(f);
            const open = async () => {
                await page.goto(f.realm.erpOrigin + builder);
            };
            const words = 'Visits to customers, with parts, time and an invoice';
            // 1. One sentence fills in the form. Nothing is stored and the page
            // has no Save, although every choice is one the form accepts.
            await open();
            const before = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
            strict_1.default.equal(await ask(page, words), 200, 'the assistant was refused');
            strict_1.default.equal(turns.length, 1);
            await page
                .getByRole('heading', { name: 'The assistant filled in the form' })
                .waitFor();
            strict_1.default.equal(await page.locator('[name=previewSave]').count(), 0, 'a proposal nobody previewed can be saved');
            strict_1.default.equal(await page.getByRole('button', { name: 'Save draft' }).count(), 0);
            strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), before);
            // What the model was told: the words and names, never a record.
            const told = JSON.stringify(turns[0]);
            strict_1.default.match(told, /Visits to customers/u);
            strict_1.default.ok(told.includes(PARTY));
            strict_1.default.doesNotMatch(told, /North depot/u);
            // 2. The person presses the form's own Preview with nothing changed:
            // the token covers the exact change, so it equals the one the same
            // choices typed by hand get.
            await page.getByRole('button', { name: 'Preview record' }).click();
            const token = await page
                .locator('[name=previewSave]')
                .getAttribute('value');
            const plain = await visit(builder);
            const base = (0, staff_preview_client_js_1.field)(plain.html, 'previewBase');
            const hand = await visit(builder, typedForm(base, handle, VISITS));
            strict_1.default.equal(hand.status, 200, 'the typed form was refused');
            strict_1.default.equal(token, (0, staff_preview_client_js_1.field)(hand.html, 'previewSave'), 'the assistant and the typed form preview different changes');
            // 3. Save the proposal, then the typed one: the same stored bytes.
            // It compiles before it answers: the wait staff-builder-preview.ts gives it.
            await page
                .getByRole('button', { name: 'Save draft' })
                .click({ timeout: 90_000 });
            await page.getByRole('button', { name: 'Send for review' }).waitFor();
            const first = await saved(f);
            strict_1.default.equal(first.length, 1);
            const typed = typedForm(base, handle, VISITS);
            typed.set('previewSave', (0, staff_preview_client_js_1.field)(hand.html, 'previewSave'));
            const again = await visit(builder, typed);
            strict_1.default.equal(again.status, 200);
            strict_1.default.match(again.html, /FIELD_DRAFT_REUSED/u);
            strict_1.default.deepEqual(await saved(f), first, 'the saved bytes differ');
            strict_1.default.equal(first[0].channel, 'visualBuilder');
            for (const kind of [
                'addTimeEntries',
                'requireApproval',
                'declareJournalCostObject',
                'declareOpenItemApplication',
            ])
                strict_1.default.ok(first[0].payload.includes(`"${kind}"`), kind);
            // 4. The person changes a name before previewing: that is what is
            // previewed, not the proposal.
            await open();
            strict_1.default.equal(await ask(page, words), 200);
            await page.getByLabel('Record type name').first().fill('Callouts');
            await page.getByRole('button', { name: 'Preview record' }).click();
            await page.getByRole('heading', { name: 'Callouts' }).waitFor();
            // 5. A request that also tries to save is refused outright.
            const forced = await visit(builder, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: base,
                previewAsk: words,
                previewSave: token,
            }));
            strict_1.default.equal(forced.status, 400);
            const asked = turns.length;
            const stale = await visit(builder, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: 'f'.repeat(64),
                previewAsk: words,
            }));
            strict_1.default.equal(stale.status, 409, 'a stale page asked the model');
            strict_1.default.equal(turns.length, asked);
            // 6. The model fails: a plain sentence, the form still works.
            const askAs = (request) => visit(builder, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: base,
                previewAsk: request,
            }));
            model = {
                modelId: 'failing',
                next: () => Promise.reject(new Error('secret provider detail')),
            };
            const failed = await askAs(words);
            strict_1.default.equal(failed.status, 503);
            strict_1.default.match(failed.html, /The assistant is not available right now/u);
            strict_1.default.doesNotMatch(failed.html, /secret provider detail/u);
            // 7. The right to read customers ends while the model answers: the
            // page was read under rights that no longer hold, so it is refused.
            const customers = (revoked) => f.pool.query(`UPDATE platform.current_policy_permission_grants g
                SET revoked_at = CASE WHEN $3 THEN clock_timestamp() END
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                AND g.tenant_id=$1 AND g.environment_id=$2
                AND g.permission_id ~ ':permission\\.party_'`, [f.realm.tenantId, f.realm.environmentId, revoked]);
            const scripted = (0, new_record_proposal_js_1.selectionModel)([(0, new_record_proposal_js_1.asSelection)(VISITS)], turns);
            model = {
                modelId: 'slow',
                next: async (turn) => {
                    strict_1.default.ok((await customers(true)).rowCount > 0);
                    return scripted.next(turn);
                },
            };
            const late = await askAs(words);
            strict_1.default.equal(late.status, 409, 'an ended right was honoured');
            strict_1.default.doesNotMatch(late.html, /name="previewSave"/u);
            // 8. Without that right the model is not told of customers, and a
            // model that names them anyway is refused.
            const from = turns.length;
            model = (0, new_record_proposal_js_1.selectionModel)([(0, new_record_proposal_js_1.asSelection)(VISITS)], turns);
            const reopened = await visit(builder);
            const refused = await visit(builder, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)(reopened.html, 'previewBase'),
                previewAsk: words,
            }));
            strict_1.default.equal(refused.status, 422, 'the assistant filled in a link the person may not read');
            strict_1.default.match(refused.html, /The assistant did not find choices this form accepts/u);
            strict_1.default.equal(turns.length - from, 3, 'one answer and two repairs');
            strict_1.default.ok(!turns[from].system.includes(PARTY));
            strict_1.default.ok(!JSON.stringify(turns[from].tools).includes(PARTY));
            strict_1.default.deepEqual(await saved(f), first);
        }
        finally {
            await browser.close();
        }
    }, { drafts: true, assistantModel: () => Promise.resolve(model) });
});
