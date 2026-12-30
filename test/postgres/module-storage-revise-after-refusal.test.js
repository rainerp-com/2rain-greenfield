"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-202 (estimate 54 s)
// STORAGE-RETIRE-2: an approver says No, the author changes the design and
// sends it again. Each ordinary form of that goes live over what the refused
// change left behind, and the check stays exact.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
const module_storage_gateway_write_js_1 = require("../helpers/module-storage-gateway-write.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const tenantA = 'a1000000-0000-4000-8000-0000000000e1';
const environmentA = 'a2000000-0000-4000-8000-0000000000e2';
function roleTarget(staged) {
    return (0, module_storage_retire_harness_js_1.projectionPayload)(staged.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget).entities.find((entity) => entity.entityId === definitions_js_1.FIXTURE_IDS.entityIds.child);
}
async function roleCheckOptions(harness, staged) {
    const entity = roleTarget(staged);
    const check = entity.checkConstraints.find((candidate) => candidate.canonicalFieldId === definitions_js_1.FIXTURE_IDS.fieldIds.childRole);
    const definition = await harness.admin.query(`SELECT pg_get_constraintdef(constraint_record.oid) AS definition
       FROM pg_constraint AS constraint_record
       JOIN pg_class AS relation_record
         ON relation_record.oid = constraint_record.conrelid
      WHERE relation_record.relname = $1 AND constraint_record.conname = $2`, [entity.physicalTableName, check.physicalName]);
    return [
        ...definition.rows[0].definition.matchAll(/'((?:[^']|'')*)'::text/gu),
    ]
        .map((match) => match[1])
        .toSorted();
}
/** A row written the way the application's compiled create does: only the
 *  columns the live release names, through the module runtime login. */
async function insertAsApplication(harness, entity, values = {}) {
    const columns = [
        'tenant_id',
        'environment_id',
        entity.recordIdentity.column,
    ];
    const parameters = [
        harness.context.tenantId,
        harness.context.environmentId,
        (0, node_crypto_1.randomUUID)(),
    ];
    for (const column of entity.columns) {
        const supplied = values[column.canonicalFieldId];
        if (supplied === undefined && column.nullable)
            continue;
        columns.push(column.physicalName);
        parameters.push(supplied ??
            (column.postgresqlType.startsWith('numeric')
                ? '1.00'
                : column.postgresqlType === 'uuid'
                    ? (0, node_crypto_1.randomUUID)()
                    : 'x'));
    }
    const client = await harness.moduleWriter.connect();
    try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`, [harness.context.tenantId, harness.context.environmentId]);
        await client.query(`INSERT INTO north_star_module."${entity.physicalTableName}"
         (${columns.map((name) => `"${name}"`).join(', ')})
       VALUES (${parameters.map((_, index) => `$${index + 1}`).join(', ')})`, parameters);
        await client.query('COMMIT');
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}
(0, node_test_1.default)('a choice option refused, then another option proposed instead, goes live', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-choice-option', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        // "Add option On hold" is staged and refused: the live check now also
        // admits On hold (the widening is inert, prepared before the decision).
        const onHold = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['On hold']), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, onHold));
        // The author calls it Paused instead and sends it again.
        const paused = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['Paused']), v1.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, paused);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        // The database check is the union of what is live and what was
        // abandoned; nothing a live release allows was narrowed.
        strict_1.default.deepEqual(await roleCheckOptions(harness, paused), [
            definitions_js_1.FIXTURE_IDS.optionIds.buyer,
            (0, module_storage_retire_harness_js_1.roleOptionId)('On hold'),
            definitions_js_1.FIXTURE_IDS.optionIds.owner,
            (0, module_storage_retire_harness_js_1.roleOptionId)('Paused'),
        ].toSorted(), 'the live check keeps every option, live or abandoned, as the union');
        // Review F3: the check now admits On hold, so the application is the
        // guard. A person who writes On hold through the gateway (form, API,
        // import, workflow and AI writes all run through it) is refused by the
        // interpreter itself; Paused and the live options save.
        strict_1.default.equal((await (0, module_storage_gateway_write_js_1.createRoleThroughGateway)(harness, (0, module_storage_retire_harness_js_1.roleOptionId)('Paused'))).readBack
            ?.revision, 1);
        await strict_1.default.rejects((0, module_storage_gateway_write_js_1.createRoleThroughGateway)(harness, (0, module_storage_retire_harness_js_1.roleOptionId)('On hold')), (error) => {
            strict_1.default.equal(error.code, 'MODULE_ENUM_VALUE_INVALID', 'an abandoned option written through the gateway was not refused by the application');
            return true;
        }, 'an abandoned option written through the gateway was stored');
        // The check is exact: an option no plan names, hand-added to the union,
        // is refused.
        const role = roleTarget(paused);
        const check = role.checkConstraints.find((candidate) => candidate.canonicalFieldId === definitions_js_1.FIXTURE_IDS.fieldIds.childRole);
        const column = role.columns.find((candidate) => candidate.canonicalFieldId === definitions_js_1.FIXTURE_IDS.fieldIds.childRole).physicalName;
        const replaceCheck = async (options) => {
            await harness.admin.query(`ALTER TABLE north_star_module."${role.physicalTableName}"
           DROP CONSTRAINT "${check.physicalName}",
           ADD CONSTRAINT "${check.physicalName}"
           CHECK ("${column}" = ANY (ARRAY[${options
                .toSorted()
                .map((option) => `'${option}'::text`)
                .join(', ')}])) NOT VALID`);
        };
        const union = await roleCheckOptions(harness, paused);
        await replaceCheck([...union, (0, module_storage_retire_harness_js_1.roleOptionId)('Forged')]);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)(harness.materializer.verifyLiveCatalog(harness.context)), /^CATALOG_DRIFT: .*altered managed constraint/u, 'an option no live or refused plan names is drift');
        await replaceCheck(union);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
    });
});
(0, node_test_1.default)('a record type refused, then proposed again with more, fewer and changed fields, goes live', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-record-type', async (harness) => {
        const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
        // The first design has a required Code, an optional Memo and a required
        // Label.
        const first = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'code', label: 'Code', type: (0, module_storage_retire_harness_js_1.textType)(20), required: true },
            { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) },
            { local: 'label', label: 'Label', type: (0, module_storage_retire_harness_js_1.textType)(40), required: true },
        ]), empty.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, first));
        // The approver asks for a phone number and a required region, no Code,
        // Memo required and Label optional (review F7: requiredness changes on
        // kept fields); the author sends it again.
        const revised = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80), required: true },
            { local: 'label', label: 'Label', type: (0, module_storage_retire_harness_js_1.textType)(40) },
            { local: 'phone', label: 'Phone', type: (0, module_storage_retire_harness_js_1.textType)(30) },
            {
                local: 'region',
                label: 'Region',
                type: (0, module_storage_retire_harness_js_1.textType)(40),
                required: true,
            },
        ]), empty.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, revised);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(revised).physicalTableName;
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, (0, module_storage_retire_harness_js_1.columnOf)(revised, 'phone')), 'character varying');
        const required = async (local) => (await harness.admin.query(`SELECT attnotnull AS required FROM pg_attribute
            WHERE attrelid = $1::regclass AND attname = $2`, [`north_star_module."${table}"`, (0, module_storage_retire_harness_js_1.columnOf)(revised, local)])).rows[0]?.required;
        strict_1.default.equal(await required('memo'), true, 'a kept field made required stayed optional');
        strict_1.default.equal(await required('label'), false, 'a kept field made optional stayed required');
        // The application writes a record with only the live release's columns:
        // the abandoned required Code does not block it.
        await insertAsApplication(harness, (0, module_storage_retire_harness_js_1.masterTarget)(revised));
    });
});
(0, node_test_1.default)('the same label with another type is refused with a plain way out', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-same-label', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const amount = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'amount', label: 'Amount', type: module_storage_retire_harness_js_1.decimalType },
        ]), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, amount));
        const amountAsText = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'amount', label: 'Amount', type: (0, module_storage_retire_harness_js_1.textType)(30) },
        ]), v1.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, amountAsText)), /^INERT_STORAGE_CONFLICT: .*another label/u);
    });
});
(0, node_test_1.default)('a refused record type whose table holds a row is not converged, and the refusal says why', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-record-type-not-empty', async (harness) => {
        const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
        const first = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, definitions_js_1.ordinaryModuleV1)(), empty.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, first));
        // A row that no live release wrote (nothing can, by design; this stands
        // for any table that is not provably empty).
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(first).physicalTableName;
        await harness.admin.query(`ALTER TABLE north_star_module."${table}" DISABLE ROW LEVEL SECURITY`);
        await harness.admin.query(`INSERT INTO north_star_module."${table}"
         (tenant_id, environment_id, "${(0, module_storage_retire_harness_js_1.masterTarget)(first).recordIdentity.column}",
          ${(0, module_storage_retire_harness_js_1.masterTarget)(first)
            .columns.filter((column) => !column.nullable)
            .map((column) => `"${column.physicalName}"`)
            .join(', ')})
       VALUES ($1, $2, $3, ${(0, module_storage_retire_harness_js_1.masterTarget)(first)
            .columns.filter((column) => !column.nullable)
            .map(() => `'x'`)
            .join(', ')})`, [tenantA, environmentA, (0, node_crypto_1.randomUUID)()]);
        await harness.admin.query(`ALTER TABLE north_star_module."${table}" ENABLE ROW LEVEL SECURITY`);
        const revised = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'phone', label: 'Phone', type: (0, module_storage_retire_harness_js_1.textType)(30) },
        ]), empty.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, revised)), /^INERT_STORAGE_CONFLICT: .*the stored table is not empty.*another label/u, 'a table that is not provably empty is never converged');
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, (0, module_storage_retire_harness_js_1.columnOf)(revised, 'phone')), undefined);
    });
});
/** The words for a field a release that was live left: another label. */
const wasLiveBefore = /^INERT_STORAGE_CONFLICT: a design that was live before and is no longer .*another label/u;
/**
 * A choice field Gate with three choices goes live and v1 comes back; people
 * may have written with it. A refused change's choices are kept when the field
 * is proposed again with fewer; those of a release that was live are not: a
 * record may hold the third one. (Restated by ROLLBACK-DRIFT-1 and -2: what
 * such a release left stops nobody; only this difference is left to observe.)
 */
async function choiceFieldThatWasLive(harness) {
    const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
    const gate = (...labels) => (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
        {
            local: 'gate',
            label: 'Gate',
            type: {
                kind: 'enumFieldType',
                options: labels.map((label, index) => ({
                    kind: 'enumOption',
                    label,
                    optionId: `${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_${label.toLowerCase()}`,
                    orderKey: 10 * (index + 1),
                    schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
                })),
                schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
            },
        },
    ]);
    const wide = await (0, module_storage_retire_harness_js_1.stage)(harness, gate('Open', 'Shut', 'Ajar'), v1.compiled);
    const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, wide);
    await (0, module_storage_retire_harness_js_1.recordSwitched)(harness, generationId);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, v1);
    const again = await (0, module_storage_retire_harness_js_1.stage)(harness, gate('Open', 'Shut'), v1.compiled);
    const generationIs = (state) => harness.admin.query(`UPDATE north_star_internal.module_storage_generations
          SET state = $2 WHERE generation_id = $1`, [generationId, state]);
    await generationIs('EXPIRED');
    return {
        again: () => (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, again)),
        generationIs,
        wide,
    };
}
(0, node_test_1.default)('a release that was live once is never read as a refused change, even with a prepared generation', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-was-live', async (harness) => {
        const { again } = await choiceFieldThatWasLive(harness);
        strict_1.default.match(await again(), wasLiveBefore, 'a target the activation history shows was live is never inert');
    });
});
// Review F1: "retired" also matches a design another company staged seconds
// ago whose preparation row is not written yet (its worker is still
// verifying). Converging over it would add this company's required Region to
// the shared table; the other company's later go-live would then be green and
// every one of its saves refused (23502). Only a plan every generation of
// which is EXPIRED is acted on.
(0, node_test_1.default)('a design another company staged and has not yet recorded is never converged over', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-two-companies', async (harness) => {
        const other = harness.otherCompany;
        const emptyA = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, emptyA);
        const emptyB = await (0, module_storage_retire_harness_js_1.stage)(other, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(other, emptyB);
        const memo = { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) };
        // Company B stages the record type with Memo; its worker has not yet
        // written the preparation row.
        const designB = await (0, module_storage_retire_harness_js_1.stage)(other, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [memo]), emptyB.compiled);
        const stagedB = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(other, designB);
        // Company A sends the same record type with a required Region.
        const designA = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            memo,
            {
                local: 'region',
                label: 'Region',
                type: (0, module_storage_retire_harness_js_1.textType)(40),
                required: true,
            },
        ]), emptyA.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, designA)), /^INERT_STORAGE_CONFLICT: .*still being prepared for review/u, 'a design another company staged and has not recorded was converged over');
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(designA).physicalTableName;
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, (0, module_storage_retire_harness_js_1.columnOf)(designA, 'region')), undefined, 'the refused convergence left a column behind');
        // B's preparation row lands, B is approved and goes live, and B saves.
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, designB, stagedB);
        await insertAsApplication(other, (0, module_storage_retire_harness_js_1.masterTarget)(designB));
    });
});
// Review F6: the release a swap replaced was the pointer. Its own activation
// may have left no history row (a pointer set by another path); the swap away
// from it still proves it was live, so it is never read as inert.
(0, node_test_1.default)('a release the history shows was swapped away from is never read as a refused change', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-was-live-from', async (harness) => {
        const { again, generationIs, wide } = await choiceFieldThatWasLive(harness);
        // Only the swap away from it remains (rules and foreign-key triggers do
        // not fire in this session's replica role).
        const client = await harness.admin.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role = 'replica'");
            await client.query(`DELETE FROM platform.release_activation_history WHERE to_release_id = $1`, [wide.release]);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        strict_1.default.match(await again(), wasLiveBefore, 'a release a swap replaced is never inert');
        // STORAGE-ON-1: nor when its generation went through its go-live, as every
        // past go-live's did.
        await generationIs('READY_TO_SWAP');
        strict_1.default.match(await again(), wasLiveBefore, 'a past go-live is never read as one that failed');
    });
});
// Review F5 (L2): a retired plan this code can no longer read (a renderer or
// payload bump, damaged bytes) refuses nothing but itself. Its own
// generation recorded what it applied; those exact objects are not surplus
// for other changes, and a change that names one of them is compared with it.
(0, node_test_1.default)('an unreadable refused plan refuses nothing but a change that names what it left', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('revise-unreadable', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const notes = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'notes', label: 'Notes', type: (0, module_storage_retire_harness_js_1.textType)(200) },
        ]), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, notes));
        // Its release manifest is damaged, so its plan cannot be read.
        await harness.admin.query(`ALTER TABLE platform.release_artifact_blobs DISABLE RULE release_artifact_blobs_reject_update`);
        await harness.admin.query(`UPDATE platform.release_artifact_blobs AS blob
          SET canonical_bytes = set_byte(blob.canonical_bytes,
                octet_length(blob.canonical_bytes) - 2,
                get_byte(blob.canonical_bytes, octet_length(blob.canonical_bytes) - 2) # 1)
         FROM platform.tenant_releases AS release
        WHERE release.release_id = $1 AND blob.content_hash = release.content_hash`, [notes.release]);
        await harness.admin.query(`ALTER TABLE platform.release_artifact_blobs ENABLE RULE release_artifact_blobs_reject_update`);
        (0, module_storage_materializer_js_1.clearRetiredStorageCache)();
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)(harness.materializer.verifyLiveCatalog(harness.context)), 'ACCEPTED', "an unreadable refused plan's own leftovers refused the live check");
        // Another change goes live beside it.
        const phone = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'phone', label: 'Phone', type: (0, module_storage_retire_harness_js_1.textType)(30) },
        ]), v1.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, phone);
        // A change that names its column with another type is refused.
        const notesAsAmount = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'phone', label: 'Phone', type: (0, module_storage_retire_harness_js_1.textType)(30) },
            { local: 'notes', label: 'Notes', type: module_storage_retire_harness_js_1.decimalType },
        ]), phone.compiled);
        strict_1.default.notEqual(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, notesAsAmount)), 'ACCEPTED', 'a change naming what an unreadable plan left was not compared with it');
    });
});
