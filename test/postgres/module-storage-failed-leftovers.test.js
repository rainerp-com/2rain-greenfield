"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-201 (estimate 54 s)
// STORAGE-ON-1 step 2, on the materializer: a go-live that failed for good
// after it added a rule (a choice check, a unique index) over a column no live
// design names. Every live write leaves that column empty and each such rule
// admits an empty value, so the leftover stops nobody. Only a design that names
// the column with other rules is refused, for every company, in a plain
// sentence; the same rules are taken over; a leftover that no longer is what
// the failed design declared is refused as before. Nothing is dropped. (Rules
// over live columns and backfilled values stay refused:
// module-storage-in-flight-guard.test.ts.) An index that is not unique
// enforces nothing: a failed date-time field (its window index ends in the
// record ID) and a failed index over a live column stop nobody either, nor does
// a failed field unique within its parent (the parent link is live). And a
// go-live that finished its storage is made live by its own approval only.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
const memo = { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) };
const gate = (options) => ({
    local: 'gate',
    label: 'Gate',
    type: {
        kind: 'enumFieldType',
        options: options.map((option, index) => ({
            kind: 'enumOption',
            label: option,
            optionId: `${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_${option.toLowerCase()}`,
            orderKey: 10 * (index + 1),
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        })),
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
    },
});
const badge = { local: 'badge', label: 'Badge', type: (0, module_storage_retire_harness_js_1.textType)(40) };
const inV6 = (definition) => JSON.parse(JSON.stringify(definition)
    .replaceAll(`"${index_js_1.LANGUAGE_VERSIONS.v3}"`, `"${index_js_1.LANGUAGE_VERSIONS.v6}"`)
    .replaceAll(`"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3}"`, `"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v6}"`));
/** v1 plus fields; Badge, when among them, unique or not. */
function design(fields, unique = true) {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), fields);
    for (const field of definition.fields)
        if (String(field.fieldId).endsWith('field.master_badge')) {
            field.collation = 'unicodeCaseInsensitive';
            if (unique)
                field.businessKey = { scope: 'everywhere' };
        }
    return inV6(definition);
}
async function live(harness) {
    const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)()), null);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
    const v1 = await (0, module_storage_retire_harness_js_1.stage)(harness, design([]), empty.compiled);
    await (0, module_storage_retire_harness_js_1.prepare)(harness, v1);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, v1);
    return v1;
}
/** A go-live that ran its storage and then failed for good. */
async function failed(harness, definition, parent) {
    const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, definition, parent.compiled);
    const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged, undefined, { failBeforeSwap: true });
    await (0, module_storage_retire_harness_js_1.failedForGood)(harness, generationId);
    return staged;
}
const check = (harness) => harness.materializer.verifyLiveCatalog(harness.context).then((result) => result.drift.join('; '), (error) => String(error.message));
/** Two records written as the live design writes them: its own columns only. */
async function writesTwoRecords(harness, of) {
    const entity = (0, module_storage_retire_harness_js_1.masterTarget)(of);
    const { rows } = await harness.admin.query(`SELECT attname AS name, format_type(atttypid, atttypmod) AS type FROM pg_attribute
      WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
        AND attnotnull AND NOT atthasdef`, [`north_star_module."${entity.physicalTableName}"`]);
    const known = new Set(entity.columns.map((column) => column.physicalName));
    const optional = entity.columns.find((column) => column.nullable);
    strict_1.default.ok(optional || known.size > 0);
    for (const label of ['one', 'two']) {
        const values = rows.map(({ name, type }) => name === 'tenant_id'
            ? harness.context.tenantId
            : name === 'environment_id'
                ? harness.context.environmentId
                : type === 'uuid'
                    ? (0, node_crypto_1.randomUUID)()
                    : /^(?:numeric|integer)/u.test(type)
                        ? '1'
                        : type === 'boolean'
                            ? 'true'
                            : /^(?:date|time)/u.test(type)
                                ? '2026-01-02'
                                : `${label}-${name.slice(-6)}`);
        await harness.admin.query(`INSERT INTO north_star_module."${entity.physicalTableName}"
         (${rows.map(({ name }) => `"${name}"`).join(', ')})
       VALUES (${rows.map((_, index) => `$${String(index + 1)}`).join(', ')})`, values);
    }
}
(0, node_test_1.default)('what a failed go-live left over a column no live design names stops no company', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('failed-leftovers-harmless', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const lost = await failed(harness, design([gate(['Open', 'Shut']), badge, memo]), v1A);
        strict_1.default.equal(await check(harness), '', 'a rule over a column no live design names still stops its own company');
        strict_1.default.equal(await check(other), '', 'a rule over a column no live design names still stops other companies');
        const weight = { local: 'note', label: 'Note', type: (0, module_storage_retire_harness_js_1.textType)(30) };
        for (const [company, parent] of [
            [harness, v1A],
            [other, v1B],
        ])
            await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(company, await (0, module_storage_retire_harness_js_1.stage)(company, design([weight]), parent.compiled));
        // The leftover rules are still there, and refuse no live write.
        await writesTwoRecords(harness, v1A);
        const { physicalTableName } = (0, module_storage_retire_harness_js_1.masterTarget)(lost);
        for (const local of ['gate', 'badge', 'memo'])
            strict_1.default.ok(await (0, module_storage_retire_harness_js_1.columnType)(harness, physicalTableName, (0, module_storage_retire_harness_js_1.columnOf)(lost, local)), 'a leftover column was dropped');
        strict_1.default.equal(await check(harness), '');
    });
});
(0, node_test_1.default)('only a design that names the column with other rules is refused, with its way out', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('failed-leftovers-other-rules', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        await failed(harness, design([gate(['Open', 'Shut']), badge]), v1A);
        const label = /^INERT_STORAGE_CONFLICT: .*another label/u;
        for (const [what, definition] of [
            ['other options', design([gate(['Open', 'Ajar'])])],
            ['no uniqueness', design([badge], false)],
        ])
            for (const [company, parent] of [
                [harness, v1A],
                [other, v1B],
            ])
                strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(company, await (0, module_storage_retire_harness_js_1.stage)(company, definition, parent.compiled))), label, `a design with ${what} was prepared over a rule it does not declare`);
        strict_1.default.equal(await check(harness), '');
        // The way out the sentence names.
        const relabelled = structuredClone(gate(['Open', 'Ajar']));
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, await (0, module_storage_retire_harness_js_1.stage)(harness, design([{ ...relabelled, local: 'gate_state', label: 'Gate state' }]), v1A.compiled)));
        // The same rules, in a different design: taken over, live, and searchable
        // by nobody else's leftovers once it is refused in turn.
        const same = await (0, module_storage_retire_harness_js_1.stage)(other, design([gate(['Open', 'Shut']), memo]), v1B.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, same);
        strict_1.default.equal(await check(other), '');
        const lapsed = await (0, module_storage_retire_harness_js_1.stage)(harness, design([gate(['Open', 'Shut']), badge, memo]), v1A.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, lapsed));
        strict_1.default.equal(await check(harness), '');
    });
});
(0, node_test_1.default)('a leftover that is no longer what the failed design declared is refused', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('failed-leftovers-changed', async (harness) => {
        const v1 = await live(harness);
        const lost = await failed(harness, design([gate(['Open', 'Shut'])]), v1);
        const entity = (0, module_storage_retire_harness_js_1.masterTarget)(lost);
        const table = `north_star_module."${entity.physicalTableName}"`;
        const column = (0, module_storage_retire_harness_js_1.columnOf)(lost, 'gate');
        const name = entity.checkConstraints.find((item) => item.enumOptionIds.some((id) => id.endsWith('gate_open'))).physicalName;
        await harness.admin.query(`ALTER TABLE ${table} DROP CONSTRAINT "${name}",
         ADD CONSTRAINT "${name}" CHECK ("${column}" IS NOT NULL) NOT VALID`);
        strict_1.default.match(await check(harness), new RegExp(`surplus managed constraint ${entity.physicalTableName}\\.${name}`, 'u'), 'a leftover rule that refuses every live write was accepted');
    });
});
/** The record types as a company's own (only those hold a date-time field). */
const asOwnType = (definition) => JSON.parse(JSON.stringify(definition).replaceAll(':entity.master', ':entity.custom_master'));
const due = {
    local: 'due',
    label: 'Due at',
    type: {
        kind: 'dateTimeFieldType',
        precision: 'millisecond',
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        timezoneSemantics: 'utcInstant',
    },
};
/** The own type: a live Plate that `search` makes searchable (an index over a
 *  live column), and the date-time field Due at. */
function ownType(options) {
    const definition = design([
        { local: 'plate', label: 'Plate', type: (0, module_storage_retire_harness_js_1.textType)(40) },
        ...(options.due ? [due] : []),
        ...(options.more ?? []),
    ]);
    const plate = definition.fields.find((field) => String(field.fieldId).endsWith('field.master_plate'));
    plate.collation = 'unicodeCaseInsensitive';
    plate.searchable = options.search === true;
    if (options.slot) {
        const slot = structuredClone(plate);
        slot.fieldId = `${definitions_js_1.FIXTURE_IDS.namespace}:field.master_role_slot`;
        slot.label = 'Slot';
        slot.orderKey = 900;
        slot.entity = {
            ...slot.entity,
            targetId: definitions_js_1.FIXTURE_IDS.entityIds.child,
        };
        slot.businessKey = { scope: 'parent' };
        definition.fields.push(slot);
    }
    if (options.due)
        definition.dateTimeFields = [
            {
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v6,
                fieldId: `${definitions_js_1.FIXTURE_IDS.namespace}:field.master_due`,
                entityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
                logicalType: 'dateTime',
                zoneSource: { kind: 'perRecordIana', version: 'v1' },
            },
        ];
    return asOwnType(definition);
}
/** Every index a design declares, with its table. */
const declaredIndexes = (staged) => (0, module_storage_retire_harness_js_1.projectionPayload)(staged.compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget).entities.flatMap(({ indexes, physicalTableName }) => indexes.map((index) => ({ ...index, table: physicalTableName })));
(0, node_test_1.default)('an index a failed go-live left that refuses no live write stops no company (review L1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('failed-leftovers-plain-index', async (harness) => {
        const other = harness.otherCompany;
        const start = async (company) => {
            const empty = await (0, module_storage_retire_harness_js_1.stage)(company, asOwnType(inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)())), null);
            await (0, module_storage_retire_harness_js_1.goLive)(company, empty);
            const v1 = await (0, module_storage_retire_harness_js_1.stage)(company, ownType({}), empty.compiled);
            await (0, module_storage_retire_harness_js_1.prepare)(company, v1);
            await (0, module_storage_retire_harness_js_1.goLive)(company, v1);
            return v1;
        };
        const v1A = await start(harness);
        const v1B = await start(other);
        const known = new Set(declaredIndexes(v1A).map((index) => index.physicalName));
        for (const [what, kind, definition] of [
            ['a date-time field', 'dateTimeWindow', ownType({ due: true })],
            [
                'an index over a live column',
                'foldedAccess',
                ownType({ search: true }),
            ],
            [
                'a field unique within its parent',
                'scopedUnique',
                ownType({ slot: true }),
            ],
        ]) {
            const lost = await failed(harness, definition, v1A);
            const added = declaredIndexes(lost).filter((index) => !known.has(index.physicalName));
            strict_1.default.deepEqual(added.map((index) => index.indexKind), [kind]);
            const { rows } = await harness.admin.query('SELECT to_regclass($1) IS NOT NULL AS present', [`north_star_module."${added[0].physicalName}"`]);
            strict_1.default.equal(rows[0].present, true, `${what}: no index was left`);
            for (const company of [harness, other])
                strict_1.default.equal(await check(company), '', `${what} that failed to go live stops a company`);
            if (kind === 'scopedUnique')
                continue;
            // Its shape is still compared: a unique one under that name refuses.
            const { rows: stored } = await harness.admin.query('SELECT pg_get_indexdef(to_regclass($1)) AS sql', [`north_star_module."${added[0].physicalName}"`]);
            const drop = `DROP INDEX north_star_module."${added[0].physicalName}"`;
            await harness.admin.query(drop);
            await harness.admin.query(stored[0].sql.replace('CREATE INDEX', 'CREATE UNIQUE INDEX'));
            strict_1.default.match(await check(other), new RegExp(`surplus managed index ${added[0].table}\\.${added[0].physicalName}`, 'u'), 'a unique index under the name of a plain one was accepted');
            await harness.admin.query(drop);
            await harness.admin.query(stored[0].sql);
            strict_1.default.equal(await check(other), '');
        }
        const next = await (0, module_storage_retire_harness_js_1.stage)(other, ownType({ more: [memo] }), v1B.compiled);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, next)), 'ACCEPTED', "another company's failed date-time field stopped this company's change");
        strict_1.default.equal(await check(harness), '');
    });
});
(0, node_test_1.default)('storage one approval finished is refused to a second approval, in plain words (review note 2)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('failed-leftovers-second-approval', async (harness) => {
        const v1 = await live(harness);
        const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, design([memo]), v1.compiled);
        const ready = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(harness, staged);
        await (0, module_storage_retire_harness_js_1.recordPreparation)(harness, staged, ready);
        const again = { failBeforeSwap: true, recorded: true };
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged, ready, again);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged, ready, again)), /^ATTEMPT_READY_EVIDENCE_MISSING: .*approving it again does not help\. Send another change/u);
    });
});
