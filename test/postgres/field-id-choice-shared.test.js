"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-194 (estimate 49 s)
// FIELD-ID-CHOICE-1 (storage harness; the rule over the real catalog).
// 1. One company's abandoned label on a shared record type does not refuse
//    another company's. Company B proposes "Amount" as text on the shared
//    record type twice (the second time already numbered) and both changes
//    are abandoned; company A then proposes "Amount" as a decimal. The one
//    authoring rule, reading PostgreSQL's catalog on the runtime login, gives
//    A the next identity nothing physical holds, A's change goes live, and
//    A's column holds an exact decimal. B's columns are untouched.
// 2. A record type prepared with Plate as text and abandoned is sent again
//    with Plate as a decimal: the rule gives it vehicle_2, it goes live and
//    holds a value; the abandoned table is untouched.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const label_key_choice_js_1 = require("../../packages/postgres-provider/src/label-key-choice.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
const ns = definitions_js_1.FIXTURE_IDS.namespace;
const notCompiled = () => Promise.reject(new Error('a field never needs a compile under a number'));
const parent = definitions_js_1.FIXTURE_IDS.entityIds.parent;
/** v1 plus one optional field as `addField` names it: identity is the
 *  label's, or the key the authoring rule chose. */
function withAdded(identity, label, type) {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
        { local: 'unused', label, type },
    ]);
    definition.fields.at(-1).fieldId = (0, index_js_1.addedFieldId)(ns, parent, identity);
    return definition;
}
/** v1 plus several optional fields as `addField` names them. */
function withAddedAll(added) {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), added.map(([identity, label, type]) => ({ local: identity, label, type })));
    added.forEach(([identity], i) => {
        definition.fields.at(i - added.length).fieldId = (0, index_js_1.addedFieldId)(ns, parent, identity);
    });
    return definition;
}
/** The fixture record type as Customize names a record type it adds: every
 *  ID's local part follows the record type's identity. */
function vehicle(identity, plate) {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
        { local: 'plate', label: 'Plate', type: plate },
    ]);
    return JSON.parse(JSON.stringify(definition).replaceAll('.master', `.${identity}`));
}
function parsed(input) {
    const outcome = (0, index_js_1.parseCustomizationPatch)(input);
    strict_1.default.equal(outcome.status, 'parsed', JSON.stringify(outcome));
    return outcome.patch;
}
function storageOf(compiled, entityId) {
    return (0, module_storage_retire_harness_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget).entities.find((entity) => entity.entityId === entityId);
}
async function abandon(harness, live, identity, type) {
    const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, withAdded(identity, 'Amount', type), live.compiled);
    await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, staged));
    return staged;
}
/** One row written as the application writes (module runtime login, only
 *  the release's columns), with 12.50 in `fieldId`; its value read back. */
async function holds(harness, entity, fieldId) {
    const writer = await harness.moduleWriter.connect();
    const recordId = (0, node_crypto_1.randomUUID)();
    const target = entity.columns.find((c) => c.canonicalFieldId === fieldId);
    try {
        await writer.query('BEGIN');
        await writer.query(`SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`, [harness.context.tenantId, harness.context.environmentId]);
        const columns = entity.columns.filter((candidate) => !candidate.nullable || candidate === target);
        await writer.query(`INSERT INTO north_star_module."${entity.physicalTableName}"
         (tenant_id, environment_id, "${entity.recordIdentity.column}",
          ${columns.map((c) => `"${c.physicalName}"`).join(', ')})
       VALUES ($1, $2, $3, ${columns.map((_, i) => `$${i + 4}`).join(', ')})`, [
            harness.context.tenantId,
            harness.context.environmentId,
            recordId,
            ...columns.map((c) => c === target ? '12.50' : `x-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`),
        ]);
        const read = await writer.query(`SELECT "${target.physicalName}"::text AS value
         FROM north_star_module."${entity.physicalTableName}"
        WHERE "${entity.recordIdentity.column}" = $1`, [recordId]);
        await writer.query('COMMIT');
        return read.rows[0]?.value;
    }
    catch (error) {
        await writer.query('ROLLBACK');
        throw error;
    }
    finally {
        writer.release();
    }
}
(0, node_test_1.default)("one company's abandoned label on a shared record type does not refuse another company's", async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('field-id-choice-shared', async (harness) => {
        const other = harness.otherCompany;
        const liveA = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const liveB = await (0, module_storage_retire_harness_js_1.liveV1)(other);
        // Company B: "Amount" as text, abandoned; then the numbered identity as
        // text too (an earlier owner's chosen key), abandoned.
        const textB = await abandon(other, liveB, 'amount', (0, module_storage_retire_harness_js_1.textType)(30));
        await abandon(other, liveB, 'amount_2', (0, module_storage_retire_harness_js_1.textType)(10));
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(textB).physicalTableName;
        const column = (identity) => (0, index_js_2.physicalNameFor)('column', (0, index_js_1.addedFieldId)(ns, parent, identity));
        for (const identity of ['amount', 'amount_2'])
            strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, column(identity)), 'character varying');
        // Company A drafts "Amount" as a decimal. As sent, its storage is taken.
        const asSent = await (0, module_storage_retire_harness_js_1.stage)(harness, withAdded('amount', 'Amount', module_storage_retire_harness_js_1.decimalType), liveA.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, asSent)), /^INERT_STORAGE_CONFLICT: /u, 'without the rule the label is refused');
        // The rule, on A's runtime login: the next identity nothing holds.
        const choose = () => (0, label_key_choice_js_1.chooseLabelKeysFromCatalog)(harness.runtime, parsed({
            kind: 'addField',
            entity: parent,
            field: { label: 'Amount', type: 'decimal', scale: 2 },
        }), { package: { namespace: ns } }, { compiled: asSent.compiled }, { compiled: liveA.compiled }, notCompiled);
        const chosen = await choose();
        strict_1.default.equal(chosen.status, 'keyed', JSON.stringify(chosen));
        const key = chosen.change.key;
        strict_1.default.equal(key, 'amount_3', 'a numbered identity whose column exists is never chosen');
        // Deterministic: a second author, or a replay, reads the same catalog.
        strict_1.default.deepEqual(await choose(), chosen);
        // A's keyed change goes live and its column holds an exact decimal.
        const keyed = await (0, module_storage_retire_harness_js_1.stage)(harness, withAdded(key, 'Amount', module_storage_retire_harness_js_1.decimalType), liveA.compiled);
        await (0, module_storage_retire_harness_js_1.prepare)(harness, keyed);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, keyed);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, column('amount_3')), 'numeric');
        strict_1.default.equal(await holds(harness, (0, module_storage_retire_harness_js_1.masterTarget)(keyed), (0, index_js_1.addedFieldId)(ns, parent, key)), '12.50');
        // B's abandoned columns are untouched: never retyped, dropped or renamed.
        for (const identity of ['amount', 'amount_2'])
            strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, column(identity)), 'character varying');
    });
});
(0, node_test_1.default)('a record type abandoned with another shape goes live again under a numbered identity', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('field-id-choice-record-type', async (harness) => {
        const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
        // "Vehicle" with Plate as text is prepared and abandoned.
        const abandoned = await (0, module_storage_retire_harness_js_1.stage)(harness, vehicle('custom_vehicle', (0, module_storage_retire_harness_js_1.textType)(20)), empty.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, abandoned));
        const table = storageOf(abandoned.compiled, `${ns}:entity.custom_vehicle`).physicalTableName;
        const plate = (0, index_js_2.physicalNameFor)('column', `${ns}:field.custom_vehicle_plate`);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, plate), 'character varying');
        // Sent again with Plate as a decimal: as sent, refused (today's rule).
        const asSent = await (0, module_storage_retire_harness_js_1.stage)(harness, vehicle('custom_vehicle', module_storage_retire_harness_js_1.decimalType), empty.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, asSent)), /^INERT_STORAGE_CONFLICT: /u);
        const addVehicle = (plateType) => parsed({
            kind: 'addRecordType',
            label: 'Vehicle',
            fields: [
                { label: 'Name', type: 'text' },
                { label: 'Plate', ...plateType },
            ],
        });
        let compiles = 0;
        const choose = async (asStaged, plate) => (0, label_key_choice_js_1.chooseLabelKeysFromCatalog)(harness.runtime, addVehicle(plate === module_storage_retire_harness_js_1.decimalType
            ? { type: 'decimal', scale: 2 }
            : { type: 'text' }), { package: { namespace: ns } }, { compiled: asStaged }, { compiled: empty.compiled }, async (keyed) => {
            compiles += 1;
            const key = keyed.key;
            return {
                compiled: (await (0, module_storage_retire_harness_js_1.stage)(harness, vehicle(`custom_${key}`, plate), empty.compiled)).compiled,
            };
        });
        // Review F1: the same shape against the real catalog (Name and Plate
        // are text: varchar(n) compiled, character varying(n) in the catalog)
        // keeps its identity.
        const sameShape = await (0, module_storage_retire_harness_js_1.stage)(harness, vehicle('custom_vehicle', (0, module_storage_retire_harness_js_1.textType)(20)), empty.compiled);
        strict_1.default.deepEqual(await choose(sameShape.compiled, (0, module_storage_retire_harness_js_1.textType)(20)), { status: 'unchanged' }, 'a record type of the same shape keeps its identity');
        const chosen = await choose(asSent.compiled, module_storage_retire_harness_js_1.decimalType);
        strict_1.default.equal(chosen.status, 'keyed', JSON.stringify(chosen));
        strict_1.default.equal(chosen.change.key, 'vehicle_2');
        strict_1.default.equal(compiles, 0, 'no numbered table exists: nothing compiled');
        // Review F2: vehicle_2 is prepared and abandoned too; sent again, its
        // table (same shape, compiled under that number) is taken, not skipped.
        const numberedAbandoned = await (0, module_storage_retire_harness_js_1.stage)(harness, vehicle('custom_vehicle_2', module_storage_retire_harness_js_1.decimalType), empty.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, numberedAbandoned));
        const again = await choose(asSent.compiled, module_storage_retire_harness_js_1.decimalType);
        strict_1.default.equal(again.change.key, 'vehicle_2', 'a numbered table of the same shape is taken: a lapse uses up no number');
        strict_1.default.equal(compiles, 1, 'one compile under the number, to compare');
        // The numbered record type goes live and holds an exact decimal.
        const keyed = await (0, module_storage_retire_harness_js_1.stage)(harness, vehicle('custom_vehicle_2', module_storage_retire_harness_js_1.decimalType), empty.compiled);
        await (0, module_storage_retire_harness_js_1.prepare)(harness, keyed);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, keyed);
        strict_1.default.equal(await holds(harness, storageOf(keyed.compiled, `${ns}:entity.custom_vehicle_2`), `${ns}:field.custom_vehicle_2_plate`), '12.50');
        // The abandoned table is untouched: never retyped, dropped or renamed.
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, plate), 'character varying');
    });
});
(0, node_test_1.default)('a second company adding a field of the same shape shares its identity, unnumbered or numbered', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('field-id-choice-same-shape', async (harness) => {
        const other = harness.otherCompany;
        const liveA = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const liveB = await (0, module_storage_retire_harness_js_1.liveV1)(other);
        const choose = (label, type, staged) => (0, label_key_choice_js_1.chooseLabelKeysFromCatalog)(harness.runtime, parsed({ kind: 'addField', entity: parent, field: { label, ...type } }), { package: { namespace: ns } }, { compiled: staged }, { compiled: liveA.compiled }, notCompiled);
        // Review F2: B's "Amount" as text is abandoned and B's amount_2
        // (decimal) is live; A's decimal "Amount" shares amount_2.
        const amountB = await abandon(other, liveB, 'amount', (0, module_storage_retire_harness_js_1.textType)(30));
        const numberedB = await (0, module_storage_retire_harness_js_1.stage)(other, withAdded('amount_2', 'Amount', module_storage_retire_harness_js_1.decimalType), liveB.compiled);
        await (0, module_storage_retire_harness_js_1.prepare)(other, numberedB);
        await (0, module_storage_retire_harness_js_1.goLive)(other, numberedB);
        const asSent = await (0, module_storage_retire_harness_js_1.stage)(harness, withAdded('amount', 'Amount', module_storage_retire_harness_js_1.decimalType), liveA.compiled);
        const chosen = await choose('Amount', { type: 'decimal', scale: 2 }, asSent.compiled);
        strict_1.default.equal(chosen.status, 'keyed', JSON.stringify(chosen));
        strict_1.default.equal(chosen.change.key, 'amount_2', 'a numbered column of the same type is shared with the other company');
        const keyed = await (0, module_storage_retire_harness_js_1.stage)(harness, withAdded('amount_2', 'Amount', module_storage_retire_harness_js_1.decimalType), liveA.compiled);
        await (0, module_storage_retire_harness_js_1.prepare)(harness, keyed);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, keyed);
        strict_1.default.equal(await holds(harness, (0, module_storage_retire_harness_js_1.masterTarget)(keyed), (0, index_js_1.addedFieldId)(ns, parent, 'amount_2')), '12.50');
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(amountB).physicalTableName;
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, (0, index_js_2.physicalNameFor)('column', (0, index_js_1.addedFieldId)(ns, parent, 'amount_3'))), undefined, 'no third column');
        // Review F1: B has "Notes" (text) live; A adds "Notes" (text): the
        // compiled varchar(240) and the catalog's character varying(240) are one
        // type, so A shares the identity (unnumbered). (A shared table's search
        // key follows one company's text fields in this harness, so A's
        // preparation is not part of this test.)
        const notesB = await (0, module_storage_retire_harness_js_1.stage)(other, withAddedAll([
            ['amount_2', 'Amount', module_storage_retire_harness_js_1.decimalType],
            ['notes', 'Notes', (0, module_storage_retire_harness_js_1.textType)(240)],
        ]), numberedB.compiled);
        await (0, module_storage_retire_harness_js_1.prepare)(other, notesB);
        await (0, module_storage_retire_harness_js_1.goLive)(other, notesB);
        const notesA = await (0, module_storage_retire_harness_js_1.stage)(harness, withAddedAll([
            ['amount_2', 'Amount', module_storage_retire_harness_js_1.decimalType],
            ['notes', 'Notes', (0, module_storage_retire_harness_js_1.textType)(240)],
        ]), keyed.compiled);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, (0, index_js_2.physicalNameFor)('column', (0, index_js_1.addedFieldId)(ns, parent, 'notes'))), 'character varying');
        strict_1.default.deepEqual(await choose('Notes', { type: 'text' }, notesA.compiled), { status: 'unchanged' }, 'a text field of the same shape is shared, never numbered');
    });
});
