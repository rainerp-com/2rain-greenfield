"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-249 (estimate 82 s)
// STORAGE-ON-1 (BATCH-250C review N1), on the materializer: two companies on
// the same shared tables. A prepared review is a live root before its go-live
// runs its checks, indexes, folded columns and search-key rebuild. Until then
// those are optional for every company, in a preparation and in the final
// check inside a go-live; one that is there is still compared.
//  A. company A's undecided review does not refuse B's preparation or go-live,
//     and A's own go-live still works afterwards;
//  B. B's approved change, prepared before A's review, still goes live;
//  C. what was applied and is gone, or is there and wrong, is still refused;
//  D. a choice check two companies share is widened by the later go-live;
//  E. a search key without a live field, or with one nobody names, is refused;
//  F. a company that goes live between two steps of another's go-live keeps its
//     field in the shared search key;
//  G. a choice check that holds an option of a refused design is widened by a
//     go-live too, and never narrowed.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const search_key_js_1 = require("../../packages/canonical-model/src/search-key.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
const memo = { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) };
const note = { local: 'note', label: 'Note', type: (0, module_storage_retire_harness_js_1.textType)(80) };
const weight = { local: 'weight', label: 'Weight', type: module_storage_retire_harness_js_1.decimalType };
const choice = (local, label, options) => ({
    local,
    label,
    type: {
        kind: 'enumFieldType',
        options: options.map((option, index) => ({
            kind: 'enumOption',
            label: option,
            optionId: `${definitions_js_1.FIXTURE_IDS.namespace}:option.${local}_${option.toLowerCase()}`,
            orderKey: 10 * (index + 1),
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        })),
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
    },
});
const gate = choice('gate', 'Gate', ['Open', 'Shut']);
const bay = choice('bay', 'Bay', ['Free', 'Taken']);
const badge = { local: 'badge', label: 'Badge', type: (0, module_storage_retire_harness_js_1.textType)(40) };
/** The definition in the language that has scoped uniqueness. */
const inV6 = (definition) => JSON.parse(JSON.stringify(definition)
    .replaceAll(`"${index_js_1.LANGUAGE_VERSIONS.v3}"`, `"${index_js_1.LANGUAGE_VERSIONS.v6}"`)
    .replaceAll(`"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3}"`, `"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v6}"`));
/** v1 plus fields; Badge, when among them, is one no two records share. */
function design(...fields) {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), fields);
    for (const field of definition.fields)
        if (String(field.fieldId).endsWith('field.master_badge')) {
            field.businessKey = { scope: 'everywhere' };
            field.collation = 'unicodeCaseInsensitive';
        }
    return inV6(definition);
}
async function live(harness) {
    const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)()), null);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
    const v1 = await (0, module_storage_retire_harness_js_1.stage)(harness, design(), empty.compiled);
    await (0, module_storage_retire_harness_js_1.prepare)(harness, v1);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, v1);
    return v1;
}
/** A review prepared and waiting for a decision nobody takes. */
async function undecided(harness, definition, parent) {
    const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, definition, parent.compiled);
    const ready = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(harness, staged);
    await (0, module_storage_retire_harness_js_1.recordPreparation)(harness, staged, ready);
    return { ready, staged };
}
const decided = (harness, review) => (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, review.staged, review.ready, {
    recorded: true,
});
const check = (harness) => harness.materializer.verifyLiveCatalog(harness.context).then((result) => result.drift.join('; '), (error) => String(error.message));
/** The names the shared table holds: checks and indexes by exact name. */
async function stored(harness, table) {
    const { rows } = await harness.admin.query(`SELECT conname::text AS name FROM pg_constraint WHERE conrelid = $1::regclass
     UNION SELECT indexrelid::regclass::text FROM pg_index WHERE indrelid = $1::regclass`, [`north_star_module."${table}"`]);
    return new Set(rows.map((row) => row.name.replace('north_star_module.', '')));
}
(0, node_test_1.default)("one company's undecided review refuses no other company's change (scenario A)", async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('undecided-a', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const review = await undecided(harness, design(gate, badge, memo), v1A);
        const entity = (0, module_storage_retire_harness_js_1.masterTarget)(review.staged);
        const waiting = [
            ...entity.checkConstraints.map((item) => item.physicalName),
            ...entity.indexes
                .filter((index) => !(0, module_storage_retire_harness_js_1.masterTarget)(v1A).indexes.some((known) => known.physicalName === index.physicalName))
                .map((index) => index.physicalName),
        ];
        const before = await stored(harness, entity.physicalTableName);
        strict_1.default.ok(waiting.some((name) => !before.has(name)), 'the review left nothing to its go-live, so it tests nothing');
        const second = await (0, module_storage_retire_harness_js_1.stage)(other, design(bay, note, weight), v1B.compiled);
        let ready;
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepareForAttempt)(other, second).then((value) => {
            ready = value;
        })), 'ACCEPTED', "another company's undecided review refused this company's change");
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, second, ready);
        strict_1.default.equal(await check(harness), '');
        strict_1.default.equal(await check(other), '');
        // The review is approved after all; its own go-live adds what waited.
        await decided(harness, review);
        const after = await stored(harness, entity.physicalTableName);
        strict_1.default.deepEqual(waiting.filter((name) => !after.has(name)), [], 'a release went live without its own checks and indexes');
        strict_1.default.equal(await check(harness), '');
        strict_1.default.equal(await check(other), '');
    });
});
(0, node_test_1.default)('an approved change prepared before another company sent its review still goes live (scenario B)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('undecided-b', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const number = await undecided(other, design(weight, note), v1B);
        await undecided(harness, design(gate, badge, memo), v1A);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)(decided(other, number)), 'ACCEPTED', "another company's undecided review stopped an approved go-live");
        strict_1.default.equal(await check(other), '');
    });
});
(0, node_test_1.default)('what was applied and is gone, or is there and wrong, is still refused (C)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('undecided-c', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const review = await undecided(harness, design(gate, badge), v1A);
        const liveB = await (0, module_storage_retire_harness_js_1.stage)(other, design(bay), v1B.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, liveB);
        const entity = (0, module_storage_retire_harness_js_1.masterTarget)(review.staged);
        const table = `north_star_module."${entity.physicalTableName}"`;
        const gateColumn = (0, module_storage_retire_harness_js_1.columnOf)(review.staged, 'gate');
        const checkOf = (staged, column) => (0, module_storage_retire_harness_js_1.masterTarget)(staged).checkConstraints.find((item) => (0, module_storage_retire_harness_js_1.masterTarget)(staged).columns.find((candidate) => candidate.canonicalFieldId === item.canonicalFieldId)?.physicalName === column).physicalName;
        const next = await (0, module_storage_retire_harness_js_1.stage)(other, design(bay, weight), liveB.compiled);
        // The review's own check, stored with another rule before its go-live.
        const gateCheck = checkOf(review.staged, gateColumn);
        await harness.admin.query(`ALTER TABLE ${table} ADD CONSTRAINT "${gateCheck}" CHECK ("${gateColumn}" = 'x') NOT VALID`);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(other, next)), new RegExp(`^CATALOG_DRIFT: .*altered managed constraint .*${gateCheck}`, 'u'), 'a wrong check under a waiting name was accepted');
        await harness.admin.query(`ALTER TABLE ${table} DROP CONSTRAINT "${gateCheck}"`);
        // An index of the review's, stored over another column.
        const waitingIndex = entity.indexes.find((index) => index.indexKind === 'scopedUnique' &&
            !(0, module_storage_retire_harness_js_1.masterTarget)(v1A).indexes.some((known) => known.physicalName === index.physicalName)).physicalName;
        await harness.admin.query(`CREATE UNIQUE INDEX "${waitingIndex}" ON ${table} ("${gateColumn}")`);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(other, next)), new RegExp(`^CATALOG_DRIFT: .*altered managed index .*${waitingIndex}`, 'u'), 'a wrong index under a waiting name was accepted');
        await harness.admin.query(`DROP INDEX north_star_module."${waitingIndex}"`);
        // The live release's own check is gone.
        const bayCheck = checkOf(liveB, (0, module_storage_retire_harness_js_1.columnOf)(liveB, 'bay'));
        await harness.admin.query(`ALTER TABLE ${table} DROP CONSTRAINT "${bayCheck}"`);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(other, next)), new RegExp(`^CATALOG_DRIFT: .*missing managed constraint .*${bayCheck}`, 'u'), 'a live check that is gone was read as not applied yet');
        await harness.admin.query(`ALTER TABLE ${table} ADD CONSTRAINT "${bayCheck}"
         CHECK ("${(0, module_storage_retire_harness_js_1.columnOf)(liveB, 'bay')}" = ANY (ARRAY[${(0, module_storage_retire_harness_js_1.masterTarget)(liveB)
            .checkConstraints.find((item) => item.physicalName === bayCheck)
            .enumOptionIds.map((id) => `'${id}'`)
            .join(', ')}])) NOT VALID`);
        strict_1.default.equal(await check(other), '');
        // The review is approved and its go-live has added its check, but has not
        // switched yet; then the check is gone.
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, review.staged, review.ready, {
            failBeforeSwap: true,
            recorded: true,
        });
        strict_1.default.equal(await check(other), '');
        await harness.admin.query(`ALTER TABLE ${table} DROP CONSTRAINT "${gateCheck}"`);
        strict_1.default.match(await check(other), new RegExp(`missing managed constraint .*${gateCheck}`, 'u'), 'a check a running go-live already added was read as not applied yet');
    });
});
(0, node_test_1.default)('a waiting choice field with more options than the one that went live widens the shared check (D)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('undecided-d', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const wide = await undecided(harness, design(choice('gate', 'Gate', ['Open', 'Shut', 'Locked'])), v1A);
        const narrow = await (0, module_storage_retire_harness_js_1.stage)(other, design(gate), v1B.compiled);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, narrow)), 'ACCEPTED', "another company's wider undecided choice field stopped a go-live");
        strict_1.default.equal(await check(other), '');
        await decided(harness, wide);
        const entity = (0, module_storage_retire_harness_js_1.masterTarget)(wide.staged);
        const { rows } = await harness.admin.query(`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conrelid = $1::regclass AND conname = $2`, [
            `north_star_module."${entity.physicalTableName}"`,
            entity.checkConstraints.find((item) => item.enumOptionIds.some((id) => id.endsWith('gate_locked'))).physicalName,
        ]);
        strict_1.default.match(rows[0].definition, /gate_locked/u, 'a choice field went live without one of its options');
        strict_1.default.equal(await check(harness), '');
        strict_1.default.equal(await check(other), '');
        // The stored check loses an option both live designs offer.
        const name = entity.checkConstraints.find((item) => item.enumOptionIds.some((id) => id.endsWith('gate_locked'))).physicalName;
        const table = `north_star_module."${entity.physicalTableName}"`;
        await harness.admin.query(`ALTER TABLE ${table} DROP CONSTRAINT "${name}", ADD CONSTRAINT "${name}"
         CHECK ("${(0, module_storage_retire_harness_js_1.columnOf)(wide.staged, 'gate')}" = ANY (ARRAY['${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_open'::text])) NOT VALID`);
        strict_1.default.match(await check(harness), new RegExp(`altered managed constraint .*${name}`, 'u'), 'a stored check that refuses an option of a live design was accepted');
    });
});
(0, node_test_1.default)('a search key without a live field, or with a field no design names, is refused (E)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('undecided-e', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const liveB = await (0, module_storage_retire_harness_js_1.stage)(other, design(note), v1B.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, liveB);
        await undecided(harness, design(memo), v1A);
        strict_1.default.equal(await check(other), '');
        const entity = (0, module_storage_retire_harness_js_1.masterTarget)(liveB);
        const table = `north_star_module."${entity.physicalTableName}"`;
        const key = entity.searchKey.physicalName;
        const { rows } = await harness.admin.query(`SELECT pg_get_expr(d.adbin, d.adrelid) AS expression FROM pg_attrdef d
         JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
        WHERE d.adrelid = $1::regclass AND a.attname = $2`, [table, key]);
        const built = rows[0].expression;
        const rebuild = (expression) => harness.admin.query(`ALTER TABLE ${table} DROP COLUMN "${key}",
           ADD COLUMN "${key}" text COLLATE "C" GENERATED ALWAYS AS (${expression}) STORED`);
        // The key as version 1 had it: Note cannot be found by search.
        const v1Key = (0, module_storage_retire_harness_js_1.masterTarget)(v1B).searchKey.segments;
        strict_1.default.ok(!v1Key.some((segment) => segment.sourceColumn === (0, module_storage_retire_harness_js_1.columnOf)(liveB, 'note')));
        await rebuild((0, search_key_js_1.searchKeyExpressionSql)(v1Key, (name) => `"${name}"`));
        strict_1.default.match(await check(other), new RegExp(`altered managed column ${entity.physicalTableName}\\.${key}`, 'u'), 'a search key that misses a live field was accepted');
        // The key with a segment over a column no design searches by.
        const stray = entity.recordIdentity.column;
        await rebuild(`${built} || ("${stray}")::text`.replace('("record_id")::text', `''::text`));
        strict_1.default.match(await check(other), new RegExp(`altered managed column ${entity.physicalTableName}\\.${key}`, 'u'), 'a search key no design describes was accepted');
    });
});
/** The definition with a text field on the second record type (its roles). */
function withRoleText(definition, local) {
    const roles = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
        { local, label: local, type: (0, module_storage_retire_harness_js_1.textType)(40) },
    ]);
    const added = roles.fields.at(-1);
    added.fieldId = `${definitions_js_1.FIXTURE_IDS.namespace}:field.master_role_${local}`;
    added.entity = {
        ...added.entity,
        targetId: definitions_js_1.FIXTURE_IDS.entityIds.child,
    };
    const { fields } = inV6(roles);
    return {
        ...definition,
        fields: [...definition.fields, fields.at(-1)],
    };
}
(0, node_test_1.default)('a field another company made live between two steps stays in the shared search key (review note 1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('undecided-f', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        // A's go-live grows two search keys: the record type's and its roles'.
        const both = await undecided(harness, withRoleText(design(memo), 'code'), v1A);
        const dock = await (0, module_storage_retire_harness_js_1.stage)(other, withRoleText(design(), 'dock'), v1B.compiled);
        let between;
        harness.faults.afterStepCommitted = async () => {
            if (between !== undefined)
                return;
            between = 'RUNNING';
            between = await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, dock));
        };
        const outcome = await (0, module_storage_retire_harness_js_1.refusal)(decided(harness, both));
        delete harness.faults.afterStepCommitted;
        strict_1.default.equal(between, 'ACCEPTED', 'the other company could not go live between two steps');
        strict_1.default.equal(await check(other), '', 'a search key was rebuilt without a field another company made live meanwhile');
        strict_1.default.equal(outcome, 'ACCEPTED');
        strict_1.default.equal(await check(harness), '');
    });
});
(0, node_test_1.default)('a go-live widens a choice check that holds a refused option (G, review note 3)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('undecided-g', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const small = choice('gate', 'Gate', ['Open', 'Shut']);
        const liveA = await (0, module_storage_retire_harness_js_1.stage)(harness, design(small), v1A.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, liveA);
        // A proposes Zoned too; its preparation widens the shared check. Refused.
        const zoned = await (0, module_storage_retire_harness_js_1.stage)(harness, design(choice('gate', 'Gate', ['Open', 'Shut', 'Zoned'])), liveA.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, zoned));
        // B brings its own Gate, without Zoned and with an option of its own.
        const own = await (0, module_storage_retire_harness_js_1.stage)(other, design(choice('gate', 'Gate', ['Open', 'Shut', 'Broken'])), v1B.compiled);
        const ready = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(other, own);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(other, own, ready)), 'ACCEPTED', 'an approved choice field could not go live beside a refused option');
        const entity = (0, module_storage_retire_harness_js_1.masterTarget)(own);
        const { rows } = await harness.admin.query(`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conrelid = $1::regclass AND conname = $2`, [
            `north_star_module."${entity.physicalTableName}"`,
            entity.checkConstraints.find((item) => item.enumOptionIds.some((id) => id.endsWith('gate_broken'))).physicalName,
        ]);
        for (const option of ['open', 'shut', 'zoned', 'broken'])
            strict_1.default.match(rows[0].definition, new RegExp(`gate_${option}'`, 'u'), 'widening the shared check dropped an option');
        strict_1.default.equal(await check(harness), '');
        strict_1.default.equal(await check(other), '');
    });
});
