"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-98 (estimate 555 s)
// FIELD-ID-CHOICE-1 review fixes, through the staff path (the owner's
// Builder form and preview, the review request, the staff worker's
// preparation, a lapse, approval and go-live).
//  F1. "Notes" as text on Item is prepared and its review lapses; sent
//      again it keeps its identity: no key, the same patch, one column (the
//      compiled varchar(n) and the catalog's character varying(n) are the
//      same type).
//  F2. "Amount" as text lapses; "Amount" as a number takes amount_2. It is
//      prepared, and the same request again is the same patch (reused). Its
//      review lapses too; sent again it is amount_2 again, not amount_3 (a
//      numbered column of the same type is the same identity). Going live
//      under amount_2 is staff-same-label-other-type.test.ts.
//  F4. Vehicle's table is taken by another type (another company's
//      abandoned storage, made here by hand). A Vehicle with a line table,
//      with a link, with a field of its own (the record type shared by
//      another member) and as a document set from the Builder form are each
//      refused with the one plain sentence, before any part's own.
//  The ordinary purchase and sale document sets, sent for review, lapsed and
//  drafted again, are stored with no number anywhere (byte for byte the
//  first drafts).
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const ns = 'northstar.app:';
const item = `${ns}entity.item`;
const vehicle = `${ns}entity.custom_vehicle`;
const addField = (entity, label, rest) => ({
    kind: 'addField',
    entity,
    field: { label, ...rest },
    screens: 'record',
});
(0, node_test_1.default)('review fixes: same shape keeps its identity, a numbered column is shared, two steps asked plainly, document sets get no number', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, visit, builder, handle, actor: owner } = session;
        const base = async () => {
            const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
            strict_1.default.ok(live);
            return {
                pointerId: live.pointerId,
                releaseId: live.releaseId,
                fence: live.fence,
            };
        };
        const draftOf = async (change) => review.drafting.draftStaffPreview(change, owner, await base());
        const drafted = async (change) => {
            const outcome = await draftOf(change);
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            return outcome;
        };
        /** The change as stored: what replay, the worker and upgrades read. */
        const storedText = async (patch) => (await pool.query('SELECT payload FROM platform.customization_patches WHERE patch_id=$1', [patch])).rows[0].payload.toString('utf8');
        const stored = async (patch) => JSON.parse(await storedText(patch));
        const pass = async () => (await review.prepareRequested()).map((outcome) => outcome.status === 'REFUSED' ? outcome.code : outcome.status);
        const requestRow = async (patch) => (await pool.query(`SELECT request_id, generation_id, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`, [patch])).rows[0];
        const prepared = async (patch) => {
            await review.drafting.requestStaffReview(patch, owner, await base());
            strict_1.default.deepEqual(await pass(), ['PREPARED'], 'not prepared');
        };
        const lapse = async (patch) => {
            const row = await requestRow(patch);
            strict_1.default.ok(row.generation_id, 'no storage was prepared');
            await pool.query(`UPDATE platform.staff_customize_review_requests
              SET updated_at = clock_timestamp() - interval '24 hours'
            WHERE request_id = $1`, [row.request_id]);
            await pool.query(`UPDATE north_star_internal.module_storage_generations
              SET created_at = clock_timestamp() - interval '25 hours',
                  expires_at = clock_timestamp() - interval '1 hour'
            WHERE generation_id = $1`, [row.generation_id]);
            // The next pass releases its storage (the generation is EXPIRED).
            strict_1.default.deepEqual(await pass(), []);
            // The author clears the lapsed request from the three they may have
            // waiting (its storage is already released).
            await review.drafting.withdrawStaffReview(patch, owner);
        };
        const columnType = async (entity, fieldId) => (await pool.query(`SELECT format_type(a.atttypid, a.atttypmod) AS type
               FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
               JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'north_star_module' AND c.relname = $1
                AND a.attname = $2 AND NOT a.attisdropped`, [
            (0, index_js_1.physicalNameFor)('table', entity),
            (0, index_js_1.physicalNameFor)('column', fieldId),
        ])).rows[0]?.type;
        // The ordinary purchase and sale document sets: sent for review,
        // lapsed, drafted again. No number anywhere; the same bytes.
        const form = async (fields) => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            ...fields,
        });
        const saved = async (fields, what) => {
            const proposal = await form(fields);
            const preview = await visit(builder, proposal);
            strict_1.default.equal(preview.status, 200, 'expected a ' + what + ' preview');
            proposal.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
            const save = await visit(builder, proposal);
            strict_1.default.equal(save.status, 200, 'expected a saved ' + what);
            proposal.delete('previewSave');
            const token = (0, staff_preview_client_js_1.field)(save.html, 'previewReview');
            return { proposal, patch: token.split('.')[0], token };
        };
        const sent = async (fields, what) => {
            const { proposal, patch, token } = await saved(fields, what);
            proposal.set('previewReview', token);
            const request = await visit(builder, proposal);
            strict_1.default.equal(request.status, 200, what + ': ' + (0, visible_text_js_1.visibleText)(request.html).slice(0, 1500));
            strict_1.default.match(request.html, /Sent for review/u);
            const outcomes = await pass();
            strict_1.default.ok(outcomes.every((o) => o === 'PREPARED'), JSON.stringify(outcomes));
            strict_1.default.ok((await requestRow(patch)).preparation_id, what);
            return patch;
        };
        const purchase = {
            previewLabel: 'Source requests',
            previewLines: 'Entries',
            previewValue: 'Requested',
            previewType: 'exactDecimal',
            previewLink: ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewStock: 'supply',
            previewColumn1: 'Unit',
            previewFormat1: 'shortCode',
            previewHeaderLink: ns + 'entity.party',
            previewHeaderLinkLabel: 'Supplier',
            previewColumn2: 'Unit rate',
            previewFormat2: 'exactDecimal',
            previewColumn3: 'Amount',
            previewFormat3: 'money',
        };
        const sale = {
            previewLabel: 'Dispatch orders',
            previewHeaderLink: ns + 'entity.party',
            previewHeaderLinkLabel: 'Customer',
            previewLink: ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewLines: 'Entries',
            previewValue: 'Requested',
            previewType: 'exactDecimal',
            previewStock: 'demandAndTakeWithCost',
            previewStockLimit: 'Batch size',
            previewColumn1: 'Discount',
            previewFormat1: 'money',
            previewColumn2: 'Charge',
            previewFormat2: 'money',
            previewInvoice: 'Customer bill',
            previewInvoiceAmount: 'Charge',
            previewInvoicePrefix: 'CB',
        };
        for (const [what, fields] of [
            ['purchase', purchase],
            ['sale', sale],
        ]) {
            const first = await sent(fields, what);
            const firstBytes = await storedText(first);
            strict_1.default.doesNotMatch(firstBytes, /"key"/u);
            await lapse(first);
            const again = await saved(fields, what + ' again');
            const againBytes = await storedText(again.patch);
            strict_1.default.doesNotMatch(againBytes, /"key"/u, `the ${what} document set drafted again after a lapse has no number`);
            strict_1.default.equal(againBytes, firstBytes, `the ${what} set is unchanged`);
        }
        // F1. A text field of the same shape keeps its identity after a lapse.
        const notes = addField(item, 'Notes', { type: 'text' });
        const notesFirst = await drafted(notes);
        await prepared(notesFirst.patchId);
        await lapse(notesFirst.patchId);
        const notesId = `${ns}field.custom_item_notes`;
        strict_1.default.equal(await columnType(item, notesId), 'character varying(240)');
        // Sent again after the lapse: the rule reads the catalog again and
        // the change is the same patch (reused): no key, no second column.
        // (A same-shape variant compiles to the release already submitted, so
        // the same patch is how the owner sends it again.)
        const notesAgain = await drafted(notes);
        strict_1.default.equal((await stored(notesAgain.patchId)).key, undefined, 'a text field of the same shape is never numbered');
        strict_1.default.equal(notesAgain.patchId, notesFirst.patchId);
        strict_1.default.equal(notesAgain.reused, true);
        strict_1.default.equal(await columnType(item, notesId), 'character varying(240)');
        strict_1.default.equal(await columnType(item, `${notesId}_2`), undefined, 'one column: the abandoned one is the identity');
        // F2. The numbered column of the same type is the same identity.
        const amountText = await drafted(addField(item, 'Amount', { type: 'text' }));
        await prepared(amountText.patchId);
        await lapse(amountText.patchId);
        const amountNumber = addField(item, 'Amount', { type: 'number' });
        const numbered = await drafted(amountNumber);
        strict_1.default.equal((await stored(numbered.patchId)).key, 'amount_2');
        await prepared(numbered.patchId);
        const amountId = `${ns}field.custom_item_amount`;
        strict_1.default.equal(await columnType(item, `${amountId}_2`), 'numeric');
        // Replay after the storage is prepared: the same patch, reused.
        const replay = await drafted(amountNumber);
        strict_1.default.equal(replay.patchId, numbered.patchId);
        strict_1.default.equal(replay.reused, true);
        // A lapse and a redraft give the same number, not amount_3: the
        // prepared amount_2 column is of the same type, so it is taken.
        await lapse(numbered.patchId);
        strict_1.default.equal(await columnType(item, `${amountId}_2`), 'numeric');
        const redrafted = await drafted(amountNumber);
        strict_1.default.equal((await stored(redrafted.patchId)).key, 'amount_2', 'a lapse uses up no number');
        strict_1.default.equal(redrafted.patchId, numbered.patchId);
        strict_1.default.equal(await columnType(item, `${amountId}_3`), undefined);
        strict_1.default.equal(await columnType(item, amountId), 'character varying(240)', 'the abandoned column is never retyped, dropped or renamed');
        // F4. Vehicle's table is taken by another type: made by hand as
        // another company's abandoned storage would leave it.
        await pool.query(`CREATE TABLE north_star_module."${(0, index_js_1.physicalNameFor)('table', vehicle)}"
           ("${(0, index_js_1.physicalNameFor)('column', `${ns}field.custom_vehicle_name`)}" bytea)`);
        const vehicleType = {
            kind: 'addRecordType',
            label: 'Vehicle',
            fields: [{ label: 'Name', type: 'text', required: true }],
        };
        const sentence = (0, customization_service_js_1.labelKeyTwoStepsSentence)('Vehicle');
        for (const [what, other] of [
            [
                'a line table',
                {
                    kind: 'addLineTable',
                    entity: vehicle,
                    label: 'Entries',
                    fields: [{ label: 'Description', type: 'text', required: true }],
                },
            ],
            [
                'a link',
                {
                    kind: 'addLink',
                    entity: vehicle,
                    target: `${ns}entity.location`,
                    label: 'Location',
                    required: true,
                },
            ],
            [
                'a shared record type (a field of its own)',
                addField(vehicle, 'Colour', { type: 'text' }),
            ],
        ]) {
            const outcome = await draftOf({
                kind: 'changeSet',
                patches: [vehicleType, other],
            });
            strict_1.default.deepEqual(outcome, {
                status: 'refused',
                code: 'CUSTOMIZE_LABEL_KEY_TWO_STEPS',
                message: sentence,
            }, what);
        }
        // Alone, the record type takes the next number (no other member).
        const alone = await drafted(vehicleType);
        strict_1.default.equal(JSON.parse(await storedText(alone.patchId)).key, 'vehicle_2');
        // A document set from the Builder form (the ordinary purchase set
        // named Vehicle): saving it shows the same sentence (the preview
        // itself drafts nothing).
        const setForm = await form({ ...purchase, previewLabel: 'Vehicle' });
        const setPreview = await visit(builder, setForm);
        strict_1.default.equal(setPreview.status, 200);
        setForm.set('previewSave', (0, staff_preview_client_js_1.field)(setPreview.html, 'previewSave'));
        const setSave = await visit(builder, setForm);
        const shown = (0, visible_text_js_1.visibleText)(setSave.html).replace(/\s+/gu, ' ');
        strict_1.default.ok(shown.includes(sentence), 'a document set: ' + shown.slice(-3000));
    }, { drafts: true });
});
