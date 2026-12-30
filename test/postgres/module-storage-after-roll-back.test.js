"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-190 (estimate 90 s)
// ROLLBACK-DRIFT-1, on the materializer: "Roll back" makes the parent release
// live again and drops nothing, so what the rolled back design stored stays on
// the tables all companies share. That stops nobody: the design's own stored
// plan explains optional columns, their indexes, rules that admit an empty
// value, extra search-key segments and whole record types no live design has.
// It never explains a live design's own object, a required column or a missing
// object; those are refused and named, another company's never by its release.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const search_key_js_1 = require("../../packages/canonical-model/src/search-key.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
const memo = { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) };
const note = { local: 'note', label: 'Note', type: (0, module_storage_retire_harness_js_1.textType)(80) };
const weight = {
    local: 'weight',
    label: 'Weight',
    type: module_storage_retire_harness_js_1.decimalType,
};
const badge = { local: 'badge', label: 'Badge', type: (0, module_storage_retire_harness_js_1.textType)(40) };
const gate = (...options) => ({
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
const inV6 = (definition) => JSON.parse(JSON.stringify(definition)
    .replaceAll(`"${index_js_1.LANGUAGE_VERSIONS.v3}"`, `"${index_js_1.LANGUAGE_VERSIONS.v6}"`)
    .replaceAll(`"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3}"`, `"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v6}"`));
/** v1 plus fields. Badge, when among them, is one no two records share. */
function design(fields, change = () => undefined) {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), fields);
    for (const field of definition.fields)
        if (String(field.fieldId).endsWith('field.master_badge')) {
            field.businessKey = { scope: 'everywhere' };
            field.collation = 'unicodeCaseInsensitive';
        }
    change(definition.fields);
    return inV6(definition);
}
async function live(harness, definition = design([])) {
    const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)()), null);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
    const v1 = await (0, module_storage_retire_harness_js_1.stage)(harness, definition, empty.compiled);
    await (0, module_storage_retire_harness_js_1.prepare)(harness, v1);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, v1);
    return v1;
}
const check = (harness) => harness.materializer.verifyLiveCatalog(harness.context).then((result) => result.drift.join('; '), (error) => String(error.message));
/** A change goes live the whole way; returns the refusal, or ACCEPTED. */
async function change(harness, definition, parent) {
    const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, definition, parent.compiled);
    return (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged).then(({ generationId }) => (0, module_storage_retire_harness_js_1.recordSwitched)(harness, generationId)));
}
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
/** The master as a company's own record type: only one holds a date-time. */
const own = (definition) => JSON.parse(JSON.stringify(definition).replaceAll(':entity.master', ':entity.custom_master'));
/** `design` with a date-time field: nine columns, one check, one index. */
const withDue = (more = []) => ({
    ...design([due, ...more]),
    dateTimeFields: [
        {
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v6,
            fieldId: `${definitions_js_1.FIXTURE_IDS.namespace}:field.master_due`,
            entityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
            logicalType: 'dateTime',
            zoneSource: { kind: 'perRecordIana', version: 'v1' },
        },
    ],
});
/** `design` with an optional link from a role record to another master. */
function withLink(target = definitions_js_1.FIXTURE_IDS.entityIds.parent) {
    const definition = design([]);
    definition.relations.push({
        ...definition.relations[0],
        orderKey: 20,
        ownership: 'reference',
        relationId: `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_second`,
        required: false,
        targetEntity: {
            ...definition.relations[0].targetEntity,
            targetId: target,
        },
    });
    return definition;
}
const relationsOf = (staged) => (0, module_storage_retire_harness_js_1.projectionPayload)(staged.compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget).relations.length;
/** The choice rule of Gate: its name and its column. */
function gateCheck(staged) {
    const column = (0, module_storage_retire_harness_js_1.columnOf)(staged, 'gate');
    const rule = (0, module_storage_retire_harness_js_1.masterTarget)(staged).checkConstraints.find((item) => item.canonicalFieldId.endsWith('field.master_gate'));
    return { check: rule.physicalName, column };
}
/** That rule as the database holds it. */
const gateRule = async (harness, staged) => (await harness.admin.query(`SELECT pg_get_constraintdef(oid) AS rule FROM pg_constraint
        WHERE conname = $1`, [gateCheck(staged).check])).rows[0].rule;
const tableOf = (staged) => `north_star_module."${(0, module_storage_retire_harness_js_1.masterTarget)(staged).physicalTableName}"`;
(0, node_test_1.default)('a field, Roll back, another field: it goes live, in every company', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-text', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const gone = await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([memo]), v1A);
        for (const [company, whose] of [
            [harness, 'its own'],
            [other, "another company's"],
        ])
            strict_1.default.equal(await check(company), '', `${whose} rolled back text field stops a company`);
        strict_1.default.equal(await change(other, design([note]), v1B), 'ACCEPTED', "another company's rolled back field refused this company's field");
        strict_1.default.equal(await change(harness, design([weight]), v1A), 'ACCEPTED', 'a rolled back field refused the next one');
        // Nothing was dropped.
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, (0, module_storage_retire_harness_js_1.masterTarget)(gone).physicalTableName, (0, module_storage_retire_harness_js_1.columnOf)(gone, 'memo')), 'character varying');
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '');
    });
});
(0, node_test_1.default)('what a rolled back design may leave stops nobody, kind by kind', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-kinds', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        for (const [what, definition] of [
            ['a number', design([weight])],
            ['a choice field', design([gate('Open', 'Shut')])],
            ['a field no two records share', design([badge])],
        ]) {
            await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, definition, v1A);
            for (const company of [harness, other])
                strict_1.default.equal(await check(company), '', `${what} that was rolled back stops a company`);
        }
        strict_1.default.equal(await change(other, design([note]), v1B), 'ACCEPTED');
        strict_1.default.equal(await change(harness, design([memo]), v1A), 'ACCEPTED');
    });
});
// ROLLBACK-DRIFT-2 slice 2 (review D1): the check that ties a date-time
// field's columns together lists them in the database's own order.
(0, node_test_1.default)('a rolled back date-time field stops nobody, on a live type and with its type', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-due', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness, own(design([])));
        const v1B = await live(other, own(design([])));
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, own(withDue()), v1A);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '', 'a rolled back date-time field stops a company');
        strict_1.default.equal(await change(other, own(design([note])), v1B), 'ACCEPTED');
        strict_1.default.equal(await change(harness, own(design([memo])), v1A), 'ACCEPTED');
    });
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-due-type', async (harness) => {
        const other = harness.otherCompany;
        const emptyOf = async (company) => {
            const empty = await (0, module_storage_retire_harness_js_1.stage)(company, inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)()), null);
            await (0, module_storage_retire_harness_js_1.goLive)(company, empty);
            return empty;
        };
        const emptyA = await emptyOf(harness);
        const emptyB = await emptyOf(other);
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, own(withDue()), emptyA);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '', 'a rolled back record type with a date-time field stops a company');
        strict_1.default.equal(await change(other, own(withDue()), emptyB), 'ACCEPTED');
        strict_1.default.equal(await change(harness, own(withDue()), emptyA), 'ACCEPTED');
    });
});
(0, node_test_1.default)('a rolled back link stops nobody', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-link', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const gone = await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, withLink(), v1A);
        // One more foreign key than the design that is live again.
        strict_1.default.equal(relationsOf(gone), relationsOf(v1A) + 1);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '', 'a rolled back link stops a company');
        strict_1.default.equal(await change(other, design([note]), v1B), 'ACCEPTED');
        // Slice 4: the same link to another record type would read the kept IDs as
        // records of that type.
        strict_1.default.match(await change(harness, withLink(definitions_js_1.FIXTURE_IDS.entityIds.child), v1A), /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u, 'a link came back to another record type');
        strict_1.default.equal(await change(harness, design([memo]), v1A), 'ACCEPTED');
    });
});
(0, node_test_1.default)('a rolled back design that made a live field searchable stops nobody', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-search', async (harness) => {
        const other = harness.otherCompany;
        // A search key holds twelve fields: the last of these is cut from it.
        const many = Array.from({ length: 13 }, (_, index) => ({
            local: `text_${String(index)}`,
            label: `Text ${String(index)}`,
            type: (0, module_storage_retire_harness_js_1.textType)(20),
        }));
        const ordered = (last) => design(many, (fields) => {
            for (const [index, field] of fields.slice(-13).entries())
                field.orderKey = index === 12 ? last : 1_000 + 10 * index;
        });
        const hidden = ordered(1_120);
        const first = ordered(1_005);
        const v1A = await live(harness, hidden);
        const liveB = await live(other, hidden);
        const gone = await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, first, v1A);
        // No new name: only the shared search key grew.
        strict_1.default.equal((0, module_storage_retire_harness_js_1.masterTarget)(gone).searchKey.segments.length, (0, module_storage_retire_harness_js_1.masterTarget)(v1A).searchKey.segments.length + 1);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '', 'a segment only a rolled back design has stops a company');
        strict_1.default.equal(await change(other, design([weight, ...many], (fields) => {
            for (const [index, field] of fields.slice(-13).entries())
                field.orderKey = 1_000 + 10 * index;
        }), liveB), 'ACCEPTED');
    });
});
(0, node_test_1.default)('a record type that was rolled back stops nobody, and its name is taken', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-type', async (harness) => {
        const other = harness.otherCompany;
        const emptyOf = async (company) => {
            const empty = await (0, module_storage_retire_harness_js_1.stage)(company, inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)()), null);
            await (0, module_storage_retire_harness_js_1.goLive)(company, empty);
            return empty;
        };
        const emptyA = await emptyOf(harness);
        const emptyB = await emptyOf(other);
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([memo]), emptyA);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '', 'a rolled back record type stops a company');
        // The same record types with one more field: their tables are kept as they
        // are (people may have used them), so another label is asked for.
        strict_1.default.match(await change(harness, design([memo, weight]), emptyA), /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u);
        // The very same design again is taken over.
        strict_1.default.equal(await change(other, design([memo]), emptyB), 'ACCEPTED');
        strict_1.default.equal(await check(harness), '');
    });
});
(0, node_test_1.default)('a new design that gives a rolled back field another shape is refused in words', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-reuse', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([memo, gate('Open', 'Shut'), badge]), v1A);
        const words = /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u;
        for (const [what, definition] of [
            ['another type', design([{ ...memo, type: module_storage_retire_harness_js_1.decimalType }])],
            ['other options', design([gate('Open', 'Ajar')])],
            [
                'no uniqueness',
                design([badge], (fields) => {
                    delete fields.at(-1).businessKey;
                }),
            ],
        ])
            for (const [company, parent] of [
                [harness, v1A],
                [other, v1B],
            ])
                strict_1.default.match(await change(company, definition, parent), words, `a rolled back field with ${what} was not refused in words`);
        strict_1.default.equal(await check(harness), '');
        // The same shape again is taken over.
        strict_1.default.equal(await change(harness, design([gate('Open', 'Shut'), memo]), v1A), 'ACCEPTED');
    });
});
(0, node_test_1.default)('a required column a rolled back design left is refused and named', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-required', async (harness) => {
        const other = harness.otherCompany;
        const empty = async (company) => {
            const staged = await (0, module_storage_retire_harness_js_1.stage)(company, inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)()), null);
            await (0, module_storage_retire_harness_js_1.goLive)(company, staged);
            return staged;
        };
        const emptyA = await empty(harness);
        const emptyB = await empty(other);
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([{ ...memo, required: true }]), emptyA);
        strict_1.default.equal(await check(harness), '');
        // The other company brings the same record type without that field: every
        // save of it would be refused by the column.
        strict_1.default.match(await change(other, design([]), emptyB), /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u, 'a required column every live save leaves empty was accepted');
        // The same with the field, optional there: a save without it is refused.
        strict_1.default.match(await change(other, design([memo]), emptyB), /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u, 'a field that is optional here and required in the table was accepted');
    });
});
(0, node_test_1.default)('a leftover changed since is refused, and only its own company reads the release', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-changed', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        const gone = await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([weight]), v1A);
        const name = (0, module_storage_retire_harness_js_1.masterTarget)(gone).physicalTableName;
        const column = (0, module_storage_retire_harness_js_1.columnOf)(gone, 'weight');
        await harness.admin.query(`ALTER TABLE ${tableOf(gone)} ALTER COLUMN "${column}" TYPE numeric(20, 2)`);
        const own = await check(harness);
        strict_1.default.match(own, new RegExp(`surplus managed column ${name}\\.${column}`, 'u'), 'a leftover that is no longer what the design declared was accepted');
        strict_1.default.ok(own.includes(gone.release), 'the own release is not named');
        const theirs = await change(other, design([note]), v1B);
        strict_1.default.match(theirs, /^CATALOG_DRIFT: /u);
        strict_1.default.ok(!theirs.includes(gone.release), "another company's release is named to this one");
        strict_1.default.ok(theirs.includes('a release of another company that was live before'), theirs);
    });
});
// ROLLBACK-DRIFT-2 slice 3 (review N4): "Roll back" of an added choice, or of
// a stage (a lifecycle's stages are the choices of its status field), leaves
// the choice in the shared database rule. The release's own plan explains it.
(0, node_test_1.default)('a choice added to a live list and rolled back stops nobody', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-widened', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness, design([gate('Open', 'Shut')]));
        const v1B = await live(other, design([gate('Open', 'Shut')]));
        const gone = await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([gate('Open', 'Shut', 'Ajar')]), v1A);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '', 'a choice that was taken back stops a company');
        strict_1.default.equal(await change(other, design([gate('Open', 'Shut'), note]), v1B), 'ACCEPTED');
        // The next choice of the same list, in each company: the choice taken
        // back stays in the shared rule beside it, nothing is narrowed.
        strict_1.default.equal(await change(harness, design([gate('Open', 'Shut', 'Bolted')]), v1A), 'ACCEPTED', 'after a choice was taken back the list takes no other choice');
        const admitted = await gateRule(harness, gone);
        for (const option of ['open', 'shut', 'ajar', 'bolted'])
            strict_1.default.ok(admitted.includes(`gate_${option}`), admitted);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '');
    });
});
(0, node_test_1.default)('a list that lost two choices, then the field itself, stops nobody', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-twice', async (harness) => {
        const other = harness.otherCompany;
        const v0A = await live(harness);
        const v0B = await live(other);
        // Gate goes live, two choices come and go one after the other, and then
        // the field itself is taken back. The rule holds all four choices, which
        // no single release declared.
        const list = await (0, module_storage_retire_harness_js_1.stage)(harness, design([gate('Open', 'Shut')]), v0A.compiled);
        await (0, module_storage_retire_harness_js_1.recordSwitched)(harness, (await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, list)).generationId);
        for (const added of ['Ajar', 'Bolted'])
            await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([gate('Open', 'Shut', added)]), list);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, v0A);
        for (const company of [harness, other])
            strict_1.default.equal(await check(company), '', 'a list that lost two choices and then its field stops a company');
        strict_1.default.equal(await change(other, design([note]), v0B), 'ACCEPTED');
        // The field again with its first two choices: the stored rule has others,
        // and records may hold them, so another label is asked for.
        strict_1.default.match(await change(harness, design([gate('Open', 'Shut')]), v0A), /^INERT_STORAGE_CONFLICT: a design that was live before .*another label/u, 'a field came back over a rule with choices it does not have');
        // A choice nobody ever declared, in the same leftover rule: refused.
        const { check: rule, column } = gateCheck(list);
        await harness.admin.query(`ALTER TABLE ${tableOf(list)} DROP CONSTRAINT "${rule}",
         ADD CONSTRAINT "${rule}" CHECK ("${column}" IN (
           '${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_open',
           '${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_painted',
           '${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_shut')) NOT VALID`);
        strict_1.default.match(await check(other), /surplus managed constraint /u, 'a leftover rule with a choice no release had was accepted');
    });
});
(0, node_test_1.default)('a choice rule no stored plan explains is refused, wider or narrower', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-rule-drift', async (harness) => {
        const other = harness.otherCompany;
        // Two choices, then three: the first release is past, the second live.
        const two = await live(harness, design([gate('Open', 'Shut')]));
        const three = await (0, module_storage_retire_harness_js_1.stage)(harness, design([gate('Open', 'Shut', 'Ajar')]), two.compiled);
        await (0, module_storage_retire_harness_js_1.recordSwitched)(harness, (await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, three)).generationId);
        const liveB = await live(other, design([]));
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([gate('Open', 'Shut', 'Ajar', 'Bolted')]), three);
        strict_1.default.equal(await check(harness), '');
        const ruled = async (...options) => {
            const { check: rule, column } = gateCheck(three);
            await harness.admin.query(`ALTER TABLE ${tableOf(three)} DROP CONSTRAINT "${rule}",
           ADD CONSTRAINT "${rule}" CHECK ("${column}" IN (${options
                .map((option) => `'${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_${option.toLowerCase()}'`)
                .toSorted()
                .join(', ')})) NOT VALID`);
        };
        // As the check writes it: accepted, so the two refusals below are of the
        // choices and not of the spelling.
        await ruled('Open', 'Shut', 'Ajar', 'Bolted');
        strict_1.default.equal(await check(harness), '');
        await ruled('Open', 'Shut', 'Ajar', 'Painted');
        for (const company of [harness, other])
            strict_1.default.match(await check(company), /(?:altered|surplus) managed constraint /u, 'a choice no release ever had was accepted in the rule');
        strict_1.default.match(await change(other, design([note]), liveB), /^CATALOG_DRIFT: /u);
        // The rule of the older release, without a choice that is live.
        await ruled('Open', 'Shut');
        strict_1.default.match(await check(harness), /altered managed constraint /u, 'a rule that refuses a live choice was accepted');
    });
});
(0, node_test_1.default)('a live required field a rolled back design made optional stops nobody', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-relaxed', async (harness) => {
        const needed = { ...note, required: true };
        const v1 = await live(harness, design([needed]));
        const optional = design([needed], (fields) => {
            fields.at(-1).presence = 'optional';
        });
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, optional, v1);
        strict_1.default.equal(await check(harness), '', 'a field made optional and rolled back stops its company');
        strict_1.default.equal(await change(harness, design([needed, weight]), v1), 'ACCEPTED');
    });
});
(0, node_test_1.default)('a rule a rolled back design left on a field that is live is refused', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-rule', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness);
        const v1B = await live(other);
        await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([badge]), v1A);
        // Badge without its uniqueness, live in the other company. A preparation
        // refuses to come to this, so the release is pointed at directly.
        const plain = design([badge], (fields) => {
            delete fields.at(-1).businessKey;
            fields.at(-1).collation = 'binary';
        });
        await (0, module_storage_retire_harness_js_1.goLive)(other, await (0, module_storage_retire_harness_js_1.stage)(other, plain, v1B.compiled));
        strict_1.default.match(await check(other), /surplus managed index /u, 'a unique index that refuses live saves was accepted');
    });
});
(0, node_test_1.default)("a live design's own objects are never explained by a rolled back one", async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('after-roll-back-live-objects', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await live(harness, design([badge, note]));
        const liveB = await live(other, design([badge, note]));
        const gone = await (0, module_storage_retire_harness_js_1.liveThenRolledBack)(harness, design([badge, note, memo]), v1A);
        strict_1.default.equal(await check(other), '');
        const table = tableOf(gone);
        const name = (0, module_storage_retire_harness_js_1.masterTarget)(gone).physicalTableName;
        const noteColumn = (0, module_storage_retire_harness_js_1.columnOf)(liveB, 'note');
        await harness.admin.query(`ALTER TABLE ${table} ALTER COLUMN "${noteColumn}" SET NOT NULL`);
        strict_1.default.match(await check(other), new RegExp(`altered managed column ${name}\\.${noteColumn}`, 'u'), 'a tightened live column was accepted');
        await harness.admin.query(`ALTER TABLE ${table} ALTER COLUMN "${noteColumn}" DROP NOT NULL`);
        strict_1.default.equal(await check(other), '');
        // The search key without Note, which is live.
        const key = (0, module_storage_retire_harness_js_1.masterTarget)(gone).searchKey;
        const rebuild = (segments) => harness.admin.query(`ALTER TABLE ${table} DROP COLUMN "${key.physicalName}",
           ADD COLUMN "${key.physicalName}" text COLLATE "C" GENERATED ALWAYS AS (${(0, search_key_js_1.searchKeyExpressionSql)(segments, (item) => `"${item}"`)}) STORED`);
        await rebuild(key.segments.filter((segment) => segment.sourceColumn !== noteColumn));
        strict_1.default.match(await check(other), new RegExp(`altered managed column ${name}\\.${key.physicalName}`, 'u'), 'a search key that misses a live field was accepted');
    });
});
