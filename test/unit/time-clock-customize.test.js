"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * TIME-CLOCK slice 1 (docs/design-notes/TIME-CLOCK.md §5.1, §5.2, §6.2;
 * confirm read A3, A5): the Customize members that let people clock in and
 * out on a record type built in Customize, compiled into a release. A repair
 * order and a delivery are test cases only: nothing in the members is
 * repair-specific.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const time_clock_fixture_js_1 = require("../helpers/time-clock-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const at = (local) => `${NS}:${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
function apply(chain) {
    return (0, index_js_2.applyCustomizationPatches)(base, chain);
}
function authored(chain) {
    const result = apply(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
function refusalOf(chain) {
    const result = apply(chain);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
    const { code, message } = result;
    strict_1.default.equal(code, 'CUSTOMIZE_TIME_CLOCK_INVALID', message);
    return message;
}
async function compile(chain) {
    return (0, index_js_2.compileInSandbox)({
        acknowledgement,
        base,
        chain,
        tip: (0, index_js_2.serializeRelease)(tip),
    });
}
const types = time_clock_fixture_js_1.timeClockTypes;
const repairTypes = [types[0]];
const [block, rules] = (0, index_js_2.draftTimeEntries)(authored(repairTypes), { entityId: time_clock_fixture_js_1.repairOrderId }, repairTypes);
const repairChain = [
    ...repairTypes,
    { kind: 'changeSet', patches: [block, rules] },
];
const own = 'custom_repair_order';
// ------------------------------------------------------------- parse, draft
(0, node_test_1.default)('both members are patch kinds, parse, and are excepted from the drafter until slice 3', () => {
    for (const kind of ['addTimeEntries', 'setTimeClockRules']) {
        strict_1.default.ok(index_js_2.CUSTOMIZATION_PATCH_KINDS.includes(kind), kind);
        const exception = index_js_2.DRAFTER_EXCEPTIONS[kind];
        strict_1.default.equal(exception?.since, '2026-12-08', kind);
        strict_1.default.equal(exception?.owner, 'TIME-CLOCK slice 3', kind);
    }
    for (const member of [block, rules, repairChain[1]])
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(JSON.parse(JSON.stringify(member))).status, 'parsed');
    // A later slice's correction IDs and an unknown key are refused by shape.
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({ ...block, extra: true }).status, 'invalid');
});
(0, node_test_1.default)('the draft records the derived IDs and brings the recommended rules once', () => {
    strict_1.default.deepEqual(block, {
        kind: 'addTimeEntries',
        entityId: time_clock_fixture_js_1.repairOrderId,
        blockId: at(`time.${own}`),
        revision: (0, index_js_2.timeEntriesRevision)(at(`time.${own}`), block.choices),
        choices: {
            label: 'Time',
            operationIds: {
                clockIn: at(`operation.${own}_clock_in`),
                clockOut: at(`operation.${own}_clock_out`),
                correct: null,
            },
            taskIds: {
                clockIn: at(`action.${own}_clock_in`),
                clockOut: at(`action.${own}_clock_out`),
                correct: null,
            },
            entries: {
                queryId: at(`query.${own}_time_entries`),
                readPermission: at(`permission.${own}_time_entries`),
            },
            permissions: { clock: at(`permission.${own}_clock`), correct: null },
        },
    });
    strict_1.default.match(block.revision, /^northstar\.app:revision\.te_[0-9a-f]{64}$/u);
    strict_1.default.deepEqual(rules, {
        kind: 'setTimeClockRules',
        revision: (0, index_js_2.timeClockRulesRevision)(NS, index_js_2.RECOMMENDED_TIME_CLOCK_RULES),
        choices: { overlap: 'refuse', flagOpenAfterHours: 12, selfCorrect: 'none' },
    });
    strict_1.default.match(rules.revision, /^northstar\.app:revision\.tcr_[0-9a-f]{64}$/u);
    // A second block, drafted after the first, brings no second rules member,
    // whether the rules are in the chain or already in the release.
    const both = [...types];
    const afterRules = [...both, { kind: 'changeSet', patches: [block, rules] }];
    const second = (0, index_js_2.draftTimeEntries)(authored(afterRules), { entityId: time_clock_fixture_js_1.deliveryId }, afterRules);
    strict_1.default.equal(second.length, 1);
    strict_1.default.equal(second[0].blockId, at('time.custom_delivery'));
    // A custom heading is recorded in choices and changes the revision only.
    const [headed] = (0, index_js_2.draftTimeEntries)(authored(repairTypes), { entityId: time_clock_fixture_js_1.repairOrderId, label: 'Hours' }, repairTypes);
    strict_1.default.equal(headed.choices.label, 'Hours');
    strict_1.default.notEqual(headed.revision, block.revision);
    strict_1.default.equal(headed.blockId, block.blockId);
    strict_1.default.deepEqual((0, index_js_2.timeEntriesIds)(time_clock_fixture_js_1.repairOrderId).taskIds, block.choices.taskIds);
});
/**
 * OWNER-REPAIR-1 (review N5): a stored change is applied again on every later
 * design and upgrade, and must give the same bytes. This chain, its words and
 * the digest were recorded at 817c849c7, before that packet.
 */
(0, node_test_1.default)('a design stored for a type named in the plural replays to the same bytes', () => {
    const own = 'custom_jobs';
    const rows = authored([
        {
            kind: 'addRecordType',
            label: 'Jobs',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addTimeEntries',
                    entityId: at(`entity.${own}`),
                    blockId: at(`time.${own}`),
                    revision: at('revision.te_80925e87ffa518a0c0c0635a6d9a61c3608892651ab3c7049ecd9c3c37e490cc'),
                    choices: {
                        label: 'Time',
                        operationIds: {
                            clockIn: at(`operation.${own}_clock_in`),
                            clockOut: at(`operation.${own}_clock_out`),
                            correct: null,
                        },
                        taskIds: {
                            clockIn: at(`action.${own}_clock_in`),
                            clockOut: at(`action.${own}_clock_out`),
                            correct: null,
                        },
                        entries: {
                            queryId: at(`query.${own}_time_entries`),
                            readPermission: at(`permission.${own}_time_entries`),
                        },
                        permissions: {
                            clock: at(`permission.${own}_clock`),
                            correct: null,
                        },
                    },
                },
                {
                    kind: 'setTimeClockRules',
                    revision: at('revision.tcr_fd42b7f6684d3e0d65f8187166d2ab9cf9a7939267a1e23d2756ee83f3db1dc1'),
                    choices: {
                        overlap: 'refuse',
                        flagOpenAfterHours: 12,
                        selfCorrect: 'none',
                    },
                },
            ],
        },
    ]);
    const written = (key, idKey) => rows[key].filter((row) => String(row[idKey]).includes(own));
    const permissions = written('permissions', 'permissionId');
    strict_1.default.deepEqual(permissions.slice(-2).map((row) => row.label), ['Clock in on Jobss', 'See Jobs time'], 'a stored design is applied with other words than before');
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
        .update((0, index_js_1.canonicalize)({
        permissions,
        operations: written('operations', 'operationId'),
        queries: written('queries', 'queryId'),
        rules: rows.timeClockRules,
    }))
        .digest('hex'), '83ee35075fb83967c3b404bac3b873ab8052a54951fd67972a0814b84938a9f2');
});
(0, node_test_1.default)('only company-owned record types you built are offered', () => {
    const shared = [
        {
            kind: 'addRecordType',
            label: 'Truck',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        ...repairTypes,
    ];
    const offered = (0, index_js_2.timeEntriesTargets)(authored(shared)).map((t) => t.entityId);
    strict_1.default.deepEqual(offered, [time_clock_fixture_js_1.repairOrderId]);
    for (const entityId of [at('entity.custom_truck'), at('entity.item')])
        strict_1.default.throws(() => (0, index_js_2.draftTimeEntries)(authored(shared), { entityId }, shared), { message: index_js_2.TIME_CLOCK_SENTENCES.notOffered + ` (${entityId})` });
});
// --------------------------------------------------------------- apply
(0, node_test_1.default)('apply writes the block: capabilities, permissions, the Time read, operations and Tasks', () => {
    const before = authored(repairTypes);
    const d = authored(repairChain);
    const added = (table, key) => d[table].filter((row) => !before[table].some((old) => old[key] === row[key]));
    strict_1.default.deepEqual(added('capabilityRequirements', 'capabilityId').map((r) => [
        r.capabilityId,
        r.declaredEffects,
    ]), [
        [index_js_1.TIME_CAPABILITY, ['recordMutation']],
        [index_js_1.TIME_ENTRIES_READ_CAPABILITY, ['read']],
    ]);
    const update = before.permissions.find((p) => p.permissionId === at(`permission.${own}_update`));
    const read = before.permissions.find((p) => p.permissionId === at(`permission.${own}_read`));
    strict_1.default.deepEqual(added('permissions', 'permissionId'), [
        {
            ...update,
            permissionId: at(`permission.${own}_clock`),
            label: 'Clock in on Repair orders',
        },
        {
            ...read,
            permissionId: at(`permission.${own}_time_entries`),
            label: 'See Repair order time',
        },
    ]);
    const [query] = added('queries', 'queryId');
    strict_1.default.equal(query.queryId, at(`query.${own}_time_entries`));
    strict_1.default.equal(query.tier, 'q2');
    strict_1.default.equal(query.queryType, 'get');
    strict_1.default.deepEqual(query.readModel, {
        capability: {
            kind: 'capabilityReference',
            targetId: index_js_1.TIME_ENTRIES_READ_CAPABILITY,
            schemaVersion: 'v6',
        },
        binding: index_js_1.TIME_ENTRIES_READ_BINDING,
        queries: {
            owner: {
                kind: 'queryReference',
                targetId: at(`query.${own}_get`),
                schemaVersion: 'v6',
            },
        },
        resultFields: { entries: at(`metric.${own}_time_entries`) },
    });
    const operations = added('operations', 'operationId');
    strict_1.default.deepEqual(operations.map((op) => [
        op.operationId,
        op.tier,
        op.confirmation,
        op.permission.targetId,
        op.readBack.targetId,
        op.effect.capability.targetId,
        op.timeClock,
    ]), ['clockIn', 'clockOut'].map((operation) => [
        block.choices.operationIds[operation],
        'o1',
        'none',
        at(`permission.${own}_clock`),
        at(`query.${own}_get`),
        index_js_1.TIME_CAPABILITY,
        {
            bindingVersion: 'time.entry/v1',
            operation,
            blockId: block.blockId,
            entityId: time_clock_fixture_js_1.repairOrderId,
            recordReadPermission: at(`permission.${own}_read`),
        },
    ]));
    const page = d.surfaces.find((s) => s.surfaceId === at(`surface.${own}_detail`));
    const actions = page.composition.actions;
    const clockIn = actions.find((a) => a.actionId === block.choices.taskIds.clockIn);
    const clockOut = actions.find((a) => a.actionId === block.choices.taskIds.clockOut);
    strict_1.default.equal(clockIn.label, 'Clock in as {timeClock.myName}');
    strict_1.default.equal(clockOut.label, 'Clock out as {timeClock.myName}');
    const mine = (field) => ({ source: 'timeClock', field });
    strict_1.default.deepEqual(clockIn.conditions, [
        { value: mine('myOpenEntryId'), operator: 'equals', compare: null },
    ]);
    strict_1.default.deepEqual(clockOut.conditions, [
        { value: mine('myOpenEntryId'), operator: 'notEquals', compare: null },
    ]);
    strict_1.default.deepEqual(clockIn.inputs, []);
    // Clock in sends exactly {recordId}: no arguments, no expectedRevision.
    strict_1.default.deepEqual(clockIn.steps.map((s) => s.bindings), [[{ path: ['recordId'], value: { source: 'record', field: 'recordId' } }]]);
    const note = at(`input.${own}_clock_out_note`);
    strict_1.default.deepEqual(clockOut.inputs, [
        {
            inputId: note,
            label: 'Note',
            orderKey: 1,
            type: 'text',
            required: false,
            presentation: { kind: 'multiline' },
        },
    ]);
    strict_1.default.deepEqual(clockOut.steps[0].bindings.map((b) => [
        b.path.join('.'),
        b.value,
    ]), [
        ['recordId', { source: 'record', field: 'recordId' }],
        ['arguments.entryId', mine('myOpenEntryId')],
        ['arguments.entryRevision', mine('myOpenRevision')],
        ['arguments.note', { source: 'input', inputId: note }],
    ]);
    strict_1.default.deepEqual(d.timeClockRules, {
        revision: rules.revision,
        ...index_js_2.RECOMMENDED_TIME_CLOCK_RULES,
    });
});
(0, node_test_1.default)('replay is byte-equal: the recorded members apply to the same bytes', () => {
    const recorded = JSON.parse(JSON.stringify(repairChain));
    strict_1.default.equal((0, index_js_1.canonicalize)(authored(recorded)), (0, index_js_1.canonicalize)(authored(repairChain)));
    const chain = (0, time_clock_fixture_js_1.timeClockChain)(base);
    strict_1.default.equal((0, index_js_1.canonicalize)(authored(JSON.parse(JSON.stringify(chain)))), (0, index_js_1.canonicalize)(authored(chain)));
});
// --------------------------------------------------------------- refusals
(0, node_test_1.default)('a type not built in Customize, or shared by every company, is refused in plain words', () => {
    const shared = [
        {
            kind: 'addRecordType',
            label: 'Truck',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
    ];
    const truck = at('entity.custom_truck');
    const ids = (0, index_js_2.timeEntriesIds)(truck);
    const choices = { ...block.choices, ...pick(ids) };
    const member = {
        kind: 'addTimeEntries',
        entityId: truck,
        blockId: ids.blockId,
        revision: (0, index_js_2.timeEntriesRevision)(ids.blockId, choices),
        choices,
    };
    strict_1.default.equal(refusalOf([...shared, member]), 'Time entries need a company-owned record type you built, or its lines.');
    const item = at('entity.item');
    const itemIds = (0, index_js_2.timeEntriesIds)(item);
    const itemChoices = { ...block.choices, ...pick(itemIds) };
    strict_1.default.equal(refusalOf([
        {
            kind: 'addTimeEntries',
            entityId: item,
            blockId: itemIds.blockId,
            revision: (0, index_js_2.timeEntriesRevision)(itemIds.blockId, itemChoices),
            choices: itemChoices,
        },
    ]), 'Time entries need a company-owned record type you built, or its lines.');
});
function pick(ids) {
    return {
        operationIds: ids.operationIds,
        taskIds: ids.taskIds,
        entries: ids.entries,
        permissions: ids.permissions,
    };
}
(0, node_test_1.default)('a second block on the same type is refused', () => {
    strict_1.default.equal(refusalOf([...repairChain, block]), 'Repair order already records time.');
    // The drafter refuses it first, in the same words.
    strict_1.default.throws(() => (0, index_js_2.draftTimeEntries)(authored(repairChain), { entityId: time_clock_fixture_js_1.repairOrderId }, repairChain), { message: 'Repair order already records time.' });
});
(0, node_test_1.default)('a page with too many actions is refused with its count', () => {
    const d = authored([...repairTypes, rules]);
    const page = d.surfaces.find((s) => s.surfaceId === at(`surface.${own}_detail`));
    // Fill the page to 23 actions.
    const actions = Array.from({ length: 23 }, (_, i) => ({
        actionId: at(`action.${own}_filler_${String(i)}`),
    }));
    page.composition = { kind: 'surfaceComposition', actions };
    const outcome = (0, apply_js_1.applyOne)(d, block, []);
    strict_1.default.equal(outcome && 'message' in outcome ? outcome.message : null, 'The Repair order page already shows 23 actions; time entries need 2 more.');
});
(0, node_test_1.default)('a stale or edited member is refused, never re-derived', () => {
    const edited = { ...block, choices: { ...block.choices, label: 'Hours' } };
    strict_1.default.equal(refusalOf([...repairTypes, rules, edited]), 'This change was drafted against an older version of Repair order; draft it again.');
    const renamedChoices = {
        ...block.choices,
        operationIds: {
            ...block.choices.operationIds,
            clockIn: at(`operation.${own}_start`),
        },
    };
    strict_1.default.equal(refusalOf([
        ...repairTypes,
        rules,
        {
            ...block,
            choices: renamedChoices,
            revision: (0, index_js_2.timeEntriesRevision)(block.blockId, renamedChoices),
        },
    ]), 'This change was drafted against an older version of Repair order; draft it again.');
    const correcting = {
        ...block.choices,
        permissions: {
            ...block.choices.permissions,
            correct: at(`permission.${own}_correct`),
        },
    };
    strict_1.default.equal(refusalOf([
        ...repairTypes,
        rules,
        {
            ...block,
            choices: correcting,
            revision: (0, index_js_2.timeEntriesRevision)(block.blockId, correcting),
        },
    ]), 'Correcting time is not available yet.');
});
(0, node_test_1.default)('rules: a new member supersedes; rules nobody wrote and stale revisions are refused', () => {
    const eight = (0, index_js_2.draftTimeClockRules)(NS, {
        ...index_js_2.RECOMMENDED_TIME_CLOCK_RULES,
        flagOpenAfterHours: 8,
    });
    const d = authored([...repairChain, eight]);
    strict_1.default.deepEqual(d.timeClockRules, {
        revision: eight.revision,
        ...index_js_2.RECOMMENDED_TIME_CLOCK_RULES,
        flagOpenAfterHours: 8,
    });
    strict_1.default.equal(refusalOf([{ ...eight, revision: rules.revision }]), 'This change was drafted against older time rules; draft it again.');
    const foreign = structuredClone(base);
    foreign.timeClockRules = { ...d.timeClockRules };
    const result = (0, index_js_2.applyCustomizationPatches)(foreign, [eight]);
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.equal(result.message, 'The time rules were changed outside Customize.');
});
// ------------------------------------------------------- compile, floors
(0, node_test_1.default)('the chain compiles; operations, rules and floors reach the release', () => {
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, time_clock_fixture_js_1.timeClockReleaseWithoutNumbers)()).application;
    const decoder = new TextDecoder();
    const payloads = release.compiled.stagedArtifacts.flatMap((artifact) => {
        try {
            return [JSON.parse(decoder.decode(artifact.canonicalBytes))];
        }
        catch {
            return [];
        }
    });
    const storage = payloads.find((p) => p.kind === 'storageTargetPayload');
    const rulesMember = storage.timeClockRules;
    strict_1.default.deepEqual(Object.keys(rulesMember).sort(), [
        'flagOpenAfterHours',
        'overlap',
        'revision',
        'selfCorrect',
    ]);
    strict_1.default.equal(rulesMember.overlap, 'refuse');
    strict_1.default.equal(rulesMember.flagOpenAfterHours, 12);
    const catalog = payloads.find((p) => p.kind === 'operationCatalogPayload');
    const clocks = catalog.operations.filter((op) => op.timeClock);
    strict_1.default.deepEqual(clocks.map((op) => op.operationId).sort(), [
        at('operation.custom_delivery_clock_in'),
        at('operation.custom_delivery_clock_out'),
        at(`operation.${own}_clock_in`),
        at(`operation.${own}_clock_out`),
    ]);
    for (const op of clocks) {
        // The pinned catalog parser admits the binding and its input contract.
        const contract = op.inputContract;
        (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(op);
        strict_1.default.deepEqual(contract.closedArgumentKeys, [
            'arguments',
            'expectedRevision',
            'recordId',
        ]);
    }
    // A clock on any other tier is refused by the parser.
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({ ...clocks[0], tier: 'o0' }));
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({
        ...clocks[0],
        timeClock: { ...clocks[0].timeClock, operation: 'void' },
    }));
    const floors = payloads.find((p) => Array.isArray(p.projections))
        .projections;
    const floor = (family) => floors.find((p) => p.familyId.endsWith(family)).requiredRuntimeCapability
        .minimumVersion;
    strict_1.default.equal(floor('operation-catalog'), index_js_1.TIME_CLOCK_OPERATION_READER);
    strict_1.default.equal(floor('surface-manifest'), index_js_1.TIME_CLOCK_SURFACE_READER);
    strict_1.default.equal(reader_rungs_js_1.OPERATION_READER_RUNGS.TIME_CLOCK_OPERATION_READER, index_js_1.TIME_CLOCK_OPERATION_READER);
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_RUNGS.TIME_CLOCK_SURFACE_READER, index_js_1.TIME_CLOCK_SURFACE_READER);
});
(0, node_test_1.default)('the compiler refuses a block without rules, and rules slice 1 does not implement', async () => {
    const refused = async (chain, sentence) => {
        const result = await compile(chain);
        strict_1.default.notEqual(result.status, 'compiled');
        strict_1.default.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result).slice(0, 2000));
    };
    await refused([...repairTypes, block], 'Time rules are missing. Add them in Customize.');
    await refused([
        ...repairTypes,
        (0, index_js_2.draftTimeClockRules)(NS, {
            ...index_js_2.RECOMMENDED_TIME_CLOCK_RULES,
            overlap: 'switch',
        }),
    ], 'Moving people between jobs is not available yet.');
    await refused([
        ...repairTypes,
        (0, index_js_2.draftTimeClockRules)(NS, {
            ...index_js_2.RECOMMENDED_TIME_CLOCK_RULES,
            selfCorrect: 'ownOpenEnd',
        }),
    ], 'Correcting your own time is not available yet.');
    const compiled = await compile(repairChain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 2000));
});
// --------------------------------------------------------------- preview
(0, node_test_1.default)('the preview states what slice 1 does, the rules on their own line, and promises no fix', () => {
    const from = authored(repairTypes);
    const to = authored(repairChain);
    const lines = (0, index_js_2.timeClockChangeSentences)(from, to);
    strict_1.default.deepEqual(lines, [
        'Adds to the Repair order page: Clock in, Clock out and a Time list.',
        'New permissions: Clock in on Repair orders; See Repair order time. Roles with every permission receive them; no other role does.',
        'People clock in as the worker their sign-in is linked to. Link sign-ins on the Staff page.',
        'Time rules for the whole business: one job at a time; entries open more than 12 hours are marked.',
    ]);
    for (const line of lines)
        strict_1.default.doesNotMatch(line, /\blead\b/u);
    // A second block shows no rules line: the rules did not change.
    const chain = (0, time_clock_fixture_js_1.timeClockChain)(base);
    const second = (0, index_js_2.timeClockChangeSentences)(authored(chain.slice(0, -1)), authored(chain));
    strict_1.default.equal(second.length, 3);
    strict_1.default.match(second[0], /^Adds to the Delivery page/u);
});
