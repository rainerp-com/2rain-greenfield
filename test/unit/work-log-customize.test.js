"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WORK-LOG slice 1 (docs/design-notes/WORK-LOG.md §5.1, §6.2, §8): the
 * Customize member that puts a work log on a record type built in Customize,
 * compiled into a release. A repair order is a test case only: nothing in the
 * member is repair-specific.
 */
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const at = (local) => `${NS}:${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const repairOrderId = at('entity.custom_repair_order');
const own = 'custom_repair_order';
const repairTypes = [
    {
        kind: 'addRecordType',
        label: 'Repair order',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Status', type: 'choice', options: ['Open', 'Done'] },
        ],
    },
];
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
    strict_1.default.equal(code, 'CUSTOMIZE_WORK_LOG_INVALID', message);
    return message;
}
const compile = (chain) => (0, index_js_2.compileInSandbox)({
    acknowledgement,
    base,
    chain,
    tip: (0, index_js_2.serializeRelease)(tip),
});
const answers = {
    entityId: repairOrderId,
    categories: { required: true, labels: ['Found', 'Did', 'Next'] },
    writers: 'permitted',
};
const block = (0, index_js_2.draftWorkLog)(authored(repairTypes), answers, repairTypes);
const chain = [...repairTypes, block];
(0, node_test_1.default)('the member is a patch kind, parses, and is excepted from the drafter until slice 4', () => {
    strict_1.default.ok(index_js_2.CUSTOMIZATION_PATCH_KINDS.includes('addWorkLog'));
    strict_1.default.equal(index_js_2.DRAFTER_EXCEPTIONS.addWorkLog?.owner, 'WORK-LOG slice 4');
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(JSON.parse(JSON.stringify(block))).status, 'parsed');
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({ ...block, extra: true }).status, 'invalid');
});
(0, node_test_1.default)('the draft records the derived IDs and the owner’s rules; nothing is stored that nobody chose', () => {
    strict_1.default.equal(block.blockId, at(`worklog.${own}`));
    strict_1.default.equal(block.revision, (0, index_js_2.workLogRevision)(block.blockId, block.choices));
    strict_1.default.match(block.revision, /^northstar\.app:revision\.wl_[0-9a-f]{64}$/u);
    strict_1.default.deepEqual(block.choices.operationIds, {
        add: at(`operation.${own}_log_add`),
        correct: null,
    });
    strict_1.default.deepEqual(block.choices.permissions, {
        write: at(`permission.${own}_log_write`),
        correct: null,
    });
    strict_1.default.deepEqual(block.choices.rules, {
        categories: {
            required: true,
            options: ['Found', 'Did', 'Next'].map((label) => ({
                categoryId: at(`category.${own}_${label.toLowerCase()}`),
                label,
                retired: false,
            })),
        },
        writers: 'permitted',
        corrections: null,
        photos: null,
    });
    const plain = (0, index_js_2.draftWorkLog)(authored(repairTypes), { ...answers, categories: null, writers: 'permittedLinkedWorkers' }, repairTypes);
    strict_1.default.equal(plain.choices.rules.categories, null);
    strict_1.default.notEqual(plain.revision, block.revision);
    strict_1.default.deepEqual((0, index_js_2.workLogIds)(repairOrderId).entries, block.choices.entries);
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
    strict_1.default.deepEqual((0, index_js_2.workLogTargets)(authored(shared)).map((t) => t.entityId), [repairOrderId]);
    for (const entityId of [at('entity.custom_truck'), at('entity.item')])
        strict_1.default.throws(() => (0, index_js_2.draftWorkLog)(authored(shared), { ...answers, entityId }, shared), { message: index_js_2.WORK_LOG_SENTENCES.notOffered + ` (${entityId})` });
});
(0, node_test_1.default)('apply writes the block: capabilities, permissions, the log read, the operation and the Task', () => {
    const before = authored(repairTypes);
    const d = authored(chain);
    const added = (table, key) => d[table].filter((row) => !before[table].some((old) => old[key] === row[key]));
    strict_1.default.deepEqual(added('capabilityRequirements', 'capabilityId').map((r) => [
        r.capabilityId,
        r.declaredEffects,
    ]), [
        [index_js_1.WORK_LOG_CAPABILITY, ['recordMutation']],
        [index_js_1.WORK_LOG_READ_CAPABILITY, ['read']],
    ]);
    const update = before.permissions.find((p) => p.permissionId === at(`permission.${own}_update`));
    const read = before.permissions.find((p) => p.permissionId === at(`permission.${own}_read`));
    strict_1.default.deepEqual(added('permissions', 'permissionId'), [
        {
            ...update,
            permissionId: at(`permission.${own}_log_write`),
            label: 'Add to Repair order work logs',
        },
        {
            ...read,
            permissionId: at(`permission.${own}_work_log`),
            label: 'See Repair order work logs',
        },
    ]);
    const [query] = added('queries', 'queryId');
    strict_1.default.equal(query.queryId, at(`query.${own}_work_log`));
    strict_1.default.equal(query.tier, 'q2');
    strict_1.default.deepEqual(query.readModel.binding, index_js_1.WORK_LOG_READ_BINDING);
    strict_1.default.deepEqual(query.readModel.resultFields, {
        entries: at(`metric.${own}_work_log`),
    });
    const [operation] = added('operations', 'operationId');
    strict_1.default.equal(operation.tier, 'o1');
    strict_1.default.equal(operation.confirmation, 'none');
    strict_1.default.equal(operation.permission.targetId, at(`permission.${own}_log_write`));
    // The read-back is the record's own get, one record (amendment 8).
    strict_1.default.equal(operation.readBack.targetId, at(`query.${own}_get`));
    strict_1.default.deepEqual(operation.workLog, {
        bindingVersion: 'worklog.entry/v1',
        operation: 'add',
        blockId: block.blockId,
        entityId: repairOrderId,
        recordReadPermission: at(`permission.${own}_read`),
        logReadPermission: at(`permission.${own}_work_log`),
        rules: block.choices.rules,
        sectionLabel: block.choices.label,
    });
    const page = d.surfaces.find((s) => s.surfaceId === at(`surface.${own}_detail`));
    const actions = page.composition.actions;
    const add = actions.find((a) => a.actionId === block.choices.taskIds.add);
    strict_1.default.equal(add.label, 'Add log entry as {viewer.displayName}');
    strict_1.default.deepEqual(add.conditions, []);
    const kind = at(`input.${own}_log_kind`);
    const body = at(`input.${own}_log_body`);
    strict_1.default.deepEqual(add.inputs, [
        {
            inputId: kind,
            label: 'Kind',
            orderKey: 1,
            type: 'text',
            required: true,
            presentation: {
                kind: 'choice',
                options: ['Found', 'Did', 'Next'].map((label) => ({
                    value: at(`category.${own}_${label.toLowerCase()}`),
                    label,
                })),
            },
        },
        {
            inputId: body,
            label: 'Text',
            orderKey: 2,
            type: 'text',
            required: true,
            presentation: { kind: 'multiline' },
        },
    ]);
    // No expectedRevision: adding to the log changes no record field.
    strict_1.default.deepEqual(add.steps[0].bindings.map((b) => [
        b.path.join('.'),
        b.value,
    ]), [
        ['recordId', { source: 'record', field: 'recordId' }],
        ['arguments.categoryId', { source: 'input', inputId: kind }],
        ['arguments.body', { source: 'input', inputId: body }],
    ]);
});
(0, node_test_1.default)('without categories the Task has no Kind input and sends no categoryId', () => {
    const plain = (0, index_js_2.draftWorkLog)(authored(repairTypes), { ...answers, categories: null }, repairTypes);
    const d = authored([...repairTypes, plain]);
    const page = d.surfaces.find((s) => s.surfaceId === at(`surface.${own}_detail`));
    const add = page.composition.actions.find((a) => a.actionId === plain.choices.taskIds.add);
    strict_1.default.equal(add.inputs.length, 1);
    strict_1.default.equal(add.steps[0].bindings.length, 2);
});
(0, node_test_1.default)('replay is byte-equal', () => {
    const recorded = JSON.parse(JSON.stringify(chain));
    strict_1.default.equal((0, index_js_1.canonicalize)(authored(recorded)), (0, index_js_1.canonicalize)(authored(chain)));
});
(0, node_test_1.default)('refusals: second block, stale or edited member, later pieces, full page', () => {
    strict_1.default.equal(refusalOf([...chain, block]), 'Repair order already has a work log.');
    strict_1.default.throws(() => (0, index_js_2.draftWorkLog)(authored(chain), answers, chain), {
        message: 'Repair order already has a work log.',
    });
    const edited = { ...block, choices: { ...block.choices, label: 'Notes' } };
    strict_1.default.equal(refusalOf([...repairTypes, edited]), 'This change was drafted against an older version of Repair order; draft it again.');
    const correcting = {
        ...block.choices,
        rules: { ...block.choices.rules, corrections: 'ownOnly' },
    };
    strict_1.default.equal(refusalOf([
        ...repairTypes,
        {
            ...block,
            choices: correcting,
            revision: (0, index_js_2.workLogRevision)(block.blockId, correcting),
        },
    ]), index_js_2.WORK_LOG_SENTENCES.later);
    const d = authored(repairTypes);
    const page = d.surfaces.find((s) => s.surfaceId === at(`surface.${own}_detail`));
    page.composition = {
        kind: 'surfaceComposition',
        actions: Array.from({ length: 24 }, (_, i) => ({
            actionId: at(`action.${own}_filler_${String(i)}`),
        })),
    };
    const outcome = (0, apply_js_1.applyOne)(d, block, []);
    strict_1.default.equal(outcome && 'message' in outcome ? outcome.message : null, 'The Repair order page already shows 24 actions; a work log needs 1 more.');
});
(0, node_test_1.default)('the chain compiles; the binding, the log read and the floors reach the release', () => {
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    const full = (0, without_line_numbers_js_1.withoutNumberInputs)(authored(chain));
    full.package = base.package;
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled')), full, (0, index_js_3.customPermissionBindings)(full))).application;
    const decoder = new TextDecoder();
    const payloads = release.compiled.stagedArtifacts.flatMap((artifact) => {
        try {
            return [JSON.parse(decoder.decode(artifact.canonicalBytes))];
        }
        catch {
            return [];
        }
    });
    const catalog = payloads.find((p) => p.kind === 'operationCatalogPayload');
    const logs = catalog.operations.filter((op) => op.workLog);
    strict_1.default.deepEqual(logs.map((op) => op.operationId), [at(`operation.${own}_log_add`)]);
    (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(logs[0]);
    strict_1.default.deepEqual(logs[0].workLog.rules, block.choices.rules);
    const floors = payloads.find((p) => Array.isArray(p.projections))
        .projections;
    const floor = (family) => floors.find((p) => p.familyId.endsWith(family)).requiredRuntimeCapability
        .minimumVersion;
    strict_1.default.equal(floor('operation-catalog'), index_js_1.WORK_LOG_OPERATION_READER);
    strict_1.default.equal(floor('surface-manifest'), index_js_1.WORK_LOG_SURFACE_READER);
});
(0, node_test_1.default)('the compiler refuses rules slice 1 does not implement', async () => {
    const refused = await compile([
        ...repairTypes,
        JSON.parse(JSON.stringify({
            ...block,
            revision: 'unused',
        })),
    ]);
    strict_1.default.notEqual(refused.status, 'compiled');
});
(0, node_test_1.default)('the pinned catalog parser admits the binding on o1 only', () => {
    const op = {
        operationId: at(`operation.${own}_log_add`),
        lifecycle: 'active',
        tier: 'o1',
        confirmation: 'none',
        effect: {
            kind: 'registeredCapabilityEffect',
            capability: { targetId: index_js_1.WORK_LOG_CAPABILITY },
        },
        workLog: {
            bindingVersion: 'worklog.entry/v1',
            operation: 'add',
            blockId: block.blockId,
            entityId: repairOrderId,
            recordReadPermission: at(`permission.${own}_read`),
            logReadPermission: at(`permission.${own}_work_log`),
            rules: block.choices.rules,
            sectionLabel: block.choices.label,
        },
    };
    // A malformed binding or tier is refused (the shape check runs first).
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({ ...op, tier: 'o0' }));
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({
        ...op,
        workLog: { ...op.workLog, operation: 'void' },
    }));
});
(0, node_test_1.default)('the rungs are the next above TIME-CLOCK’s', () => {
    strict_1.default.equal(index_js_1.WORK_LOG_OPERATION_READER, 105);
    strict_1.default.equal(index_js_1.WORK_LOG_SURFACE_READER, 106);
    strict_1.default.equal(reader_rungs_js_1.OPERATION_READER_RUNGS.WORK_LOG_OPERATION_READER, index_js_1.WORK_LOG_OPERATION_READER);
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_RUNGS.WORK_LOG_SURFACE_READER, index_js_1.WORK_LOG_SURFACE_READER);
});
(0, node_test_1.default)('the preview states what slice 1 does and says mistakes cannot be fixed yet', () => {
    const lines = (0, index_js_2.workLogChangeSentences)(authored(repairTypes), authored(chain));
    strict_1.default.deepEqual(lines, [
        'Adds to the Repair order page: Add log entry and a Work log, newest first.',
        'Each entry records the name of the person who adds it and the time it was saved. Entries are never edited or deleted.',
        "Mistakes can't be fixed yet. A wrong entry stays, and a new entry says what was wrong.",
        'New permissions: Add to Repair order work logs; See Repair order work logs. Roles with every permission receive them; no other role does.',
        'Every entry is one of: Found, Did, Next.',
        'Anyone with the permission can add entries; the worker is shown when their sign-in is linked.',
        'Customers never see the work log.',
    ]);
    for (const line of lines)
        strict_1.default.doesNotMatch(line, /\bsigned\b/u);
});
(0, node_test_1.default)('D1: two kinds that would be stored the same way are refused at draft, apply and compile', () => {
    const pairs = [
        [
            ['Найдено', 'Сделано', 'Дальше'],
            'The kinds "Найдено" and "Сделано" would be stored the same way. Give them different names.',
        ],
        [
            ['Follow up', 'Follow-up'],
            'The kinds "Follow up" and "Follow-up" would be stored the same way. Give them different names.',
        ],
        [
            ['Did', 'Did!'],
            'The kinds "Did" and "Did!" would be stored the same way. Give them different names.',
        ],
    ];
    for (const [labels, sentence] of pairs) {
        strict_1.default.throws(() => (0, index_js_2.draftWorkLog)(authored(repairTypes), { ...answers, categories: { required: true, labels } }, repairTypes), { message: sentence });
    }
    // A hand-built patch (not drafted) is refused at apply with the same words.
    const labels = ['Follow up', 'Follow-up'];
    const rules = {
        ...block.choices.rules,
        categories: {
            required: true,
            options: labels.map((label) => ({
                categoryId: (0, index_js_2.workLogIds)(repairOrderId).categoryId(label),
                label,
                retired: false,
            })),
        },
    };
    const choices = { ...block.choices, rules };
    const handBuilt = {
        ...block,
        choices,
        revision: (0, index_js_2.workLogRevision)(block.blockId, choices),
    };
    strict_1.default.equal(refusalOf([...repairTypes, handBuilt]), pairs[1][1]);
    // A hand-written release is refused by the compiler's declaration check.
    const full = JSON.parse(JSON.stringify(authored(chain)));
    full.package = base.package;
    const op = full.operations.find((o) => o.workLog);
    const options = op.workLog.rules.categories.options;
    options[1].categoryId = options[0].categoryId;
    strict_1.default.throws(() => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled')), full, (0, index_js_3.customPermissionBindings)(full)), /would be stored the same way/u);
});
(0, node_test_1.default)('D3: the owner’s section label is stored on the binding and survives replay', () => {
    const named = (0, index_js_2.draftWorkLog)(authored(repairTypes), { ...answers, label: 'Shop notes' }, repairTypes);
    strict_1.default.equal(named.choices.label, 'Shop notes');
    const full = authored([...repairTypes, named]);
    const op = full.operations.find((o) => o.workLog);
    strict_1.default.equal(op.workLog.sectionLabel, 'Shop notes');
    strict_1.default.deepEqual(authored([...repairTypes, named]), full);
    const plain = authored(chain).operations.find((o) => o.workLog);
    strict_1.default.equal(plain.workLog.sectionLabel, 'Work log');
});
