"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const unique_scope_js_1 = require("../../packages/canonical-model/src/unique-scope.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const helpers_js_1 = require("../compiler/helpers.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
delete base.staffRoles;
const entity = 'northstar.app:entity.custom_asset';
const type = {
    kind: 'addRecordType',
    label: 'Asset',
    companyOwnership: 'entityOwned',
    fields: [
        { type: 'text', label: 'Name' },
        { type: 'text', label: 'Plate', unique: 'everywhere' },
    ],
};
const lines = {
    kind: 'addLineTable',
    entity,
    label: 'Checks',
    fields: [{ type: 'text', label: 'Serial', unique: 'parent' }],
};
const add = {
    kind: 'addField',
    entity,
    field: { type: 'number', label: 'Unit', unique: 'company' },
};
const arrange = {
    kind: 'arrangeLayout',
    surface: 'northstar.app:surface.custom_asset_list',
    relabel: [
        { field: 'northstar.app:field.custom_asset_plate', label: 'Plate number' },
    ],
};
const patch = (input) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(input));
(0, node_test_1.default)('a scope applies only to new fields whose value and owner support it', () => {
    const shared = { ...type, companyOwnership: 'tenantShared' };
    for (const [changes, message] of [
        [[shared, add], 'company-owned'],
        [
            [
                type,
                { ...add, field: { type: 'text', label: 'Serial', unique: 'parent' } },
            ],
            'line table',
        ],
        [
            [
                type,
                {
                    ...lines,
                    fields: [
                        { type: 'text', label: 'Name' },
                        { type: 'yesNo', label: 'Flag', unique: 'parent' },
                    ],
                },
            ],
            'Flag',
        ],
        [[type, { ...add, field: { ...add.field, required: true } }], 'optional'],
        [
            [
                type,
                { ...add, field: { label: 'Name', type: 'text', unique: 'company' } },
            ],
            'already exists',
        ],
        [
            [
                {
                    ...type,
                    fields: [
                        type.fields[0],
                        { type: 'date', label: 'Due', unique: 'everywhere' },
                    ],
                },
            ],
            'Due',
        ],
    ]) {
        const result = (0, index_js_2.applyCustomizationPatches)(base, changes.map(patch));
        strict_1.default.ok(result.status === 'unsupported' && result.message.includes(message), JSON.stringify(result));
    }
});
(0, node_test_1.default)('the visual field controls and generated drafter schemas carry the scope', () => {
    for (const kind of ['addRecordType', 'addLineTable', 'addField'])
        strict_1.default.match((0, ai_draft_kinds_js_1.describeDrafterKind)(kind), /unique\?: "everywhere"\|"company"\|"parent"/u);
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({
        kind: 'addField',
        entity,
        field_1_type: 'text',
        field_1_label: 'Tag',
        field_1_unique: 'everywhere',
    }), {
        kind: 'addField',
        entity,
        field: { type: 'text', label: 'Tag', unique: 'everywhere' },
    });
});
(0, node_test_1.default)('the compiler uses exact scope columns and a partial index, and replays independent edits after a label change', async () => {
    const stage1 = patch({
        kind: 'changeSet',
        patches: [
            {
                ...type,
                fields: [
                    ...type.fields,
                    { type: 'number', label: 'Sequence', unique: 'company' },
                ],
            },
            lines,
        ],
    });
    const tag = {
        ...add,
        field: { type: 'text', label: 'Tag', unique: 'everywhere' },
    };
    const stage2 = patch({ kind: 'changeSet', patches: [add, tag, arrange] });
    const chain = [stage1, stage2];
    const prior = (0, index_js_2.applyCustomizationPatches)(base, [stage1]);
    strict_1.default.ok(prior.status === 'applied');
    const target = structuredClone(prior.authored);
    const plate = target.fields.find((f) => f.fieldId === 'northstar.app:field.custom_asset_plate');
    plate.label = 'Registration plate';
    const replay = (0, upgrade_replay_js_1.replayCustomizationPatches)(target, [stage2], [{ patchId: 'follow-up', differentBase: true, parent: prior.authored }]);
    strict_1.default.equal(replay.status, 'applied', JSON.stringify(replay.status === 'applied' ? null : replay));
    const response = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, reports_preceding_release_js_1.acknowledgementForBase)(base),
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        base: (0, without_line_numbers_js_1.withoutNumberInputs)(base),
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application),
        chain,
    });
    strict_1.default.ok(response.status === 'compiled', JSON.stringify(response.status === 'compiled' ? null : response));
    const { compiled } = (0, index_js_2.parseSerializedRelease)(response.steps.at(-1).release);
    const scenarios = (0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.verificationPlan).scenarios;
    const probes = scenarios
        .filter((s) => s.kind === 'uniquenessFold')
        .map((s) => s.subjectId);
    strict_1.default.ok(probes.includes('northstar.app:field.custom_asset_lines_serial'));
    strict_1.default.ok(probes.includes('northstar.app:field.custom_asset_plate'));
    strict_1.default.ok(!probes.includes('northstar.app:field.custom_asset_tag'));
    strict_1.default.deepEqual(scenarios
        .filter((s) => s.kind === 'uniquenessExact')
        .map((s) => s.subjectId), ['northstar.app:field.custom_asset_sequence']);
    const ref = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal(ref?.requiredRuntimeCapability.minimumVersion, unique_scope_js_1.UNIQUE_SCOPE_SURFACE_READER);
    const storage = (0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget);
    const header = storage.entities.find((e) => e.entityId === entity);
    const line = storage.entities.find((e) => e.entityId === entity + '_lines');
    const parent = storage.relations.find((r) => r.sourceEntityId === line.entityId && r.ownership === 'parentScopedChild');
    const unit = header.columns.find((c) => c.canonicalFieldId.endsWith('_unit'));
    strict_1.default.ok(unit.nullable);
    const wanted = [
        [
            header,
            [
                'tenant_id',
                'environment_id',
                header.foldedColumns.find((c) => c.canonicalFieldId.endsWith('_plate'))
                    .physicalName,
            ],
        ],
        [
            header,
            ['tenant_id', 'environment_id', 'legal_entity_id', unit.physicalName],
        ],
        [
            line,
            [
                ...parent.foreignKey.sourceColumns,
                line.foldedColumns.find((c) => c.canonicalFieldId.endsWith('_serial'))
                    .physicalName,
            ],
        ],
    ];
    for (const [table, columns] of wanted) {
        const index = table.indexes.find((i) => i.indexKind === 'scopedUnique' &&
            i.columnNames.at(-1) === columns.at(-1));
        strict_1.default.deepEqual(index?.columnNames, columns);
        strict_1.default.equal(index?.predicate, 'archived_at IS NULL');
    }
    const transition = (0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTransition);
    const column = transition.elements.find((e) => e.physicalObjectName === unit.physicalName);
    const key = transition.elements.find((e) => e.kind === 'createIndex' && e.fieldId === unit.canonicalFieldId);
    strict_1.default.ok(key.declaredDependencyIds.includes(column.elementId));
});
