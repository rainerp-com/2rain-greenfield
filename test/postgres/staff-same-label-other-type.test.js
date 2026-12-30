"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-93 (estimate 567 s)
// FIELD-ID-CHOICE-1, through the staff path (the owner's Builder preview, the
// review request, the staff worker's preparation, approval and go-live). The
// staff review admits one added field at a time (a new record type or a
// decimal is not reviewable there yet), so the record type and the decimal
// are shown on the storage harness (field-id-choice-shared.test.ts).
//  1. "Amount" as text on Item is prepared and its review lapses. "Amount" is
//     sent again as a number: it is stored with the key amount_2 (the label
//     stays "Amount"), a replayed draft stores the same bytes, and it goes
//     live. The text column is untouched. A third "Amount" on Item is refused
//     with today's sentence.
//  2. "Count" as text on Location is prepared and withdrawn; sent again as a
//     number it takes count_2, goes live and holds a value.
//  3. A choice "Dock state" (Open, On hold) lapses; sent again with one more
//     option it keeps its identity (same shape: its column is reused) and the
//     first option is still held.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
const item = `${ns}entity.item`;
const location = `${ns}entity.location`;
const field = (entity, label, rest) => ({
    kind: 'addField',
    entity,
    field: { label, ...rest },
    screens: 'record',
});
(0, node_test_1.default)('the same label with another type goes live under a numbered identity after a lapsed or withdrawn review', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        strict_1.default.ok(review);
        const { pool, realm } = f;
        const { tenantId, environmentId } = realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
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
        const stored = async (patch) => JSON.parse((await pool.query('SELECT payload FROM platform.customization_patches WHERE patch_id=$1', [patch])).rows[0].payload.toString('utf8'));
        const request = async (patch) => review.drafting.requestStaffReview(patch, owner, await base());
        const pass = async () => (await review.prepareRequested()).map((outcome) => outcome.status === 'REFUSED' ? outcome.code : outcome.status);
        const requestRow = async (patch) => (await pool.query(`SELECT request_id, generation_id, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`, [patch])).rows[0];
        const prepared = async (patch) => {
            await request(patch);
            strict_1.default.deepEqual(await pass(), ['PREPARED'], 'not prepared');
        };
        const goesLive = async (patch) => {
            await prepared(patch);
            const row = await requestRow(patch);
            strict_1.default.ok(row.preparation_id, 'no review was prepared');
            await review.approve(row.preparation_id, owner.principalId);
            strict_1.default.deepEqual((await review.activations()).map((outcome) => outcome.status), ['SWAPPED_VERIFIED'], 'the change did not go live');
        };
        const lapse = async (patch) => {
            const row = await requestRow(patch);
            await pool.query(`UPDATE platform.staff_customize_review_requests
              SET updated_at = clock_timestamp() - interval '24 hours'
            WHERE request_id = $1`, [row.request_id]);
            await pool.query(`UPDATE north_star_internal.module_storage_generations
              SET created_at = clock_timestamp() - interval '25 hours',
                  expires_at = clock_timestamp() - interval '1 hour'
            WHERE generation_id = $1`, [row.generation_id]);
            // The next pass releases its storage (the generation is EXPIRED).
            strict_1.default.deepEqual(await pass(), []);
        };
        const columnType = async (entity, fieldId) => (await pool.query(`SELECT format_type(a.atttypid, a.atttypmod) AS type
               FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
               JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'north_star_module' AND c.relname = $1
                AND a.attname = $2 AND NOT a.attisdropped`, [
            (0, index_js_1.physicalNameFor)('table', entity),
            (0, index_js_1.physicalNameFor)('column', fieldId),
        ])).rows[0]?.type;
        /** Writes `value` into `fieldId` on every location, on the module
         *  runtime login, reads the distinct values back, and leaves nothing
         *  behind. */
        const holds = async (fieldId, value) => {
            const writer = new pg_1.default.Pool({
                connectionString: review.databaseUrl('north_star_module_runtime'),
                max: 1,
            });
            const table = (0, index_js_1.physicalNameFor)('table', location);
            const column = (0, index_js_1.physicalNameFor)('column', fieldId);
            try {
                const client = await writer.connect();
                try {
                    await client.query('BEGIN');
                    await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
                      set_config('north_star.environment_id', $2, true)`, [tenantId, environmentId]);
                    const updated = await client.query(`UPDATE north_star_module."${table}" SET "${column}" = $1
                WHERE tenant_id = $2 AND environment_id = $3
                RETURNING "${column}"::text AS value`, [value, tenantId, environmentId]);
                    await client.query('ROLLBACK');
                    return [...new Set(updated.rows.map((row) => row.value))];
                }
                finally {
                    client.release();
                }
            }
            finally {
                await writer.end();
            }
        };
        // 1. Lapsed: "Amount" as text, then as a number.
        const amountText = await drafted(field(item, 'Amount', { type: 'text' }));
        strict_1.default.equal((await stored(amountText.patchId)).key, undefined);
        await prepared(amountText.patchId);
        await lapse(amountText.patchId);
        const amountId = `${ns}field.custom_item_amount`;
        strict_1.default.equal(await columnType(item, amountId), 'character varying(240)');
        const amountNumber = field(item, 'Amount', { type: 'number' });
        const revised = await drafted(amountNumber);
        const revisedBytes = await stored(revised.patchId);
        strict_1.default.equal(revisedBytes.key, 'amount_2');
        strict_1.default.equal(revisedBytes.field.label, 'Amount');
        // A replayed draft (the same request again) stores the same bytes.
        const replay = await drafted(amountNumber);
        strict_1.default.equal(replay.patchId, revised.patchId);
        strict_1.default.equal(replay.reused, true);
        await goesLive(revised.patchId);
        strict_1.default.equal(await columnType(item, `${amountId}_2`), 'numeric');
        strict_1.default.equal(await columnType(item, amountId), 'character varying(240)', 'the abandoned column is never retyped, dropped or renamed');
        // A third "Amount" on the same record is refused, plainly.
        const again = await draftOf(field(item, 'Amount', { type: 'date' }));
        strict_1.default.equal(again.status, 'refused', JSON.stringify(again));
        strict_1.default.equal(again.message, 'Item already has a field called "Amount".');
        // 2. Withdrawn: "Count" as text on Location, then as a number.
        const countText = await drafted(field(location, 'Count', { type: 'text' }));
        await prepared(countText.patchId);
        strict_1.default.equal(await review.drafting.withdrawStaffReview(countText.patchId, owner), true);
        strict_1.default.deepEqual(await pass(), []);
        const countNumber = await drafted(field(location, 'Count', { type: 'number' }));
        strict_1.default.equal((await stored(countNumber.patchId)).key, 'count_2');
        await goesLive(countNumber.patchId);
        const countId = `${ns}field.custom_location_count`;
        strict_1.default.equal(await columnType(location, `${countId}_2`), 'numeric');
        strict_1.default.equal(await columnType(location, countId), 'character varying(240)');
        strict_1.default.deepEqual(await holds(`${countId}_2`, '1250'), ['1250'], 'the numbered field holds a value');
        // 3. A choice option: same shape, identity kept, its column reused.
        const dock = (options) => field(location, 'Dock state', { type: 'choice', options });
        const dockFirst = await drafted(dock(['Open', 'On hold']));
        await prepared(dockFirst.patchId);
        await lapse(dockFirst.patchId);
        const dockAgain = await drafted(dock(['Open', 'On hold', 'Closed']));
        strict_1.default.equal((await stored(dockAgain.patchId)).key, undefined);
        await goesLive(dockAgain.patchId);
        const onHold = `${ns}option.custom_location_dock_state_on_hold`;
        strict_1.default.deepEqual(await holds(`${ns}field.custom_location_dock_state`, onHold), [onHold]);
    }, { drafts: true });
});
