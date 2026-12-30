"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
/**
 * LINE-ROWS-1: line rows are records like any other. G3: a line carries a
 * to-one link to any record type with a list and record page -- a job's task
 * line to an asset, an invoice line to an item, a receipt line to a lot.
 * The link is a reference relation of the line, so the compiler classifies
 * its company semantics and storage keeps a company-owned line on targets of
 * its own company; it is chosen when the line is added (create-only).
 */
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const authored = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
delete authored.staffRoles;
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, `${NS}:package.application`);
const JOB = `${NS}:entity.custom_job`;
const TASKS = `${NS}:entity.custom_job_lines`;
const ASSET = `${NS}:entity.custom_asset`;
const ASSET_LINK = `${NS}:relation.custom_job_lines_asset`;
const ITEM_LINK = `${NS}:relation.custom_job_lines_item`;
const asset = (companyOwnership = 'entityOwned') => ({
    kind: 'addRecordType',
    label: 'Asset',
    companyOwnership,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const job = (companyOwnership = 'entityOwned') => ({
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const tasks = {
    kind: 'addLineTable',
    entity: JOB,
    label: 'Tasks',
    fields: [
        { label: 'Description', type: 'text' },
        { label: 'Hours', type: 'number' },
    ],
};
const assetLink = {
    kind: 'addLink',
    entity: TASKS,
    label: 'Asset',
    target: ASSET,
    required: true,
};
const itemLink = {
    kind: 'addLink',
    entity: TASKS,
    label: 'Item',
    target: `${NS}:entity.item`,
};
function patch(input) {
    const parsed = (0, index_js_3.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed')
        throw new Error(`test patch did not parse: ${JSON.stringify(parsed)}`);
    return parsed.patch;
}
const change = (...members) => patch({ kind: 'changeSet', patches: members });
/** The probe route: the applied definition compiled as the fixtures do. */
function compileApplied(applied) {
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    const normalized = (0, index_js_1.normalizeApplicationPackage)({
        ...(0, without_line_numbers_js_1.withoutNumberInputs)(applied),
        package: { ...applied.package, provenance: 'firstParty' },
    });
    return (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(tip.bootstrap.compiled),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, {
        ...acknowledgement,
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            ...(0, index_js_3.customPermissionBindings)(applied),
        ],
    });
}
function apply(...chain) {
    const applied = (0, index_js_3.applyCustomizationPatches)(authored, chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
}
const decoded = (artifact) => JSON.parse(Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString('utf8'));
(0, node_test_1.default)('a line links to a tenant record type and to a first-party one, chosen when the line is added', () => {
    const definition = apply(change(asset(), job(), tasks, assetLink, itemLink));
    const relation = definition.relations.find((value) => value.relationId === ASSET_LINK);
    strict_1.default.equal(relation.ownership, 'reference');
    strict_1.default.equal(relation.sourceEntity.targetId, TASKS);
    strict_1.default.equal(relation.targetEntity.targetId, ASSET);
    strict_1.default.equal(relation.required, true);
    const surfaces = definition.surfaces;
    const editor = surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_form`).documentEditor;
    strict_1.default.deepEqual(editor.lineRelations.map((value) => [
        value.fieldId,
        value.reference.queryId,
    ]), [
        [ASSET_LINK, `${NS}:query.custom_asset_list`],
        [ITEM_LINK, `${NS}:query.item_list`],
    ]);
    // The link is not a line field: the line's update carries no relations.
    strict_1.default.ok(!editor.lineFields.some((field) => field.fieldId === ASSET_LINK));
    const dataset = surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_detail`).composition.children[0];
    const column = dataset.columns.find((value) => value.field === ASSET_LINK);
    strict_1.default.equal(column.reference.query.targetId, `${NS}:query.custom_asset_list`);
    const compiled = compileApplied(definition);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
});
(0, node_test_1.default)('the surface floor rises to the line-link rung and an older reader refuses it by name', () => {
    const compiled = compileApplied(apply(change(asset(), job(), tasks, assetLink)));
    strict_1.default.equal(compiled.status, 'compiled');
    const family = index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest;
    const requirement = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability;
    strict_1.default.equal(requirement.minimumVersion, index_js_1.LINE_RELATION_READER);
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement), null);
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, {
        [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion: index_js_1.LINE_RELATION_READER - 1,
        },
    }) ?? '', new RegExp(`requires version ${String(index_js_1.LINE_RELATION_READER)}`, 'u'));
    strict_1.default.equal(request_runtime_view_js_1.SUPPORTED_RUNTIME_CAPABILITIES[family].maximumSupportedVersion >=
        index_js_1.LINE_RELATION_READER, true);
    // Without a line link the release keeps the floor it had.
    const plain = compileApplied(apply(change(asset(), job(), tasks)));
    strict_1.default.ok(plain.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability.minimumVersion < index_js_1.LINE_RELATION_READER);
});
(0, node_test_1.default)('a company-owned line keeps its link inside its own company and a shared line cannot reach a company-owned record', () => {
    const compiled = compileApplied(apply(change(asset(), job(), tasks, assetLink, itemLink)));
    strict_1.default.equal(compiled.status, 'compiled');
    const storage = compiled.bundle.artifacts
        .map((artifact) => JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)))
        .filter((payload) => payload.kind === 'storageTargetPayload')
        .flatMap((payload) => payload.relations);
    const link = storage.find((value) => value.relationId === ASSET_LINK);
    strict_1.default.ok(link, 'the compiled storage names the line link');
    // The foreign key carries the company column on both sides: a line of one
    // company cannot point at an asset of another (rule 2: same tenant).
    strict_1.default.deepEqual(link.foreignKey.sourceColumns.slice(0, 3), [
        'tenant_id',
        'environment_id',
        'legal_entity_id',
    ]);
    strict_1.default.deepEqual(link.foreignKey.targetColumns.slice(0, 3), [
        'tenant_id',
        'environment_id',
        'legal_entity_id',
    ]);
    const shared = compileApplied(apply(change(asset(), job('tenantShared'), tasks, assetLink)));
    strict_1.default.notEqual(shared.status, 'compiled');
    strict_1.default.match(JSON.stringify(shared), /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u);
});
(0, node_test_1.default)('a line link is created with its line table; a later one stays refused', () => {
    strict_1.default.equal((0, index_js_3.checkCreateTimeLinks)(change(asset(), job(), tasks, assetLink)), null);
    strict_1.default.equal((0, index_js_3.checkCreateTimeLinks)(patch(assetLink))?.missingCapability, 'links on a published record type');
    // A line table created earlier is published: its link is a later one.
    strict_1.default.equal((0, index_js_3.checkCreateTimeLinks)(change(asset(), assetLink))?.missingCapability, 'links on a published record type');
});
(0, node_test_1.default)('a required line link must be offered by the editor', () => {
    const definition = apply(change(asset(), job(), tasks, assetLink));
    const form = definition.surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_form`);
    delete form.documentEditor.lineRelations;
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(definition), (error) => /picker for each required line relation/u.test(JSON.stringify(error)));
});
(0, node_test_1.default)('a line link compiles through Customize and the serving binary reads the release', async () => {
    const result = await (0, index_js_3.compileInSandbox)({
        acknowledgement,
        base: authored,
        chain: [change(asset(), job(), tasks, assetLink, itemLink)],
        tip: (0, index_js_3.serializeRelease)(tip.application),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? [] : result));
    if (result.status !== 'compiled')
        return;
    const release = (0, index_js_3.parseSerializedRelease)(result.steps[0].release);
    const surfaces = release.compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, surfaces.requiredRuntimeCapability), null);
    const payload = result.steps[0].release.artifacts.map(decoded).find((artifact) => artifact.kind === 'surfaceManifestPayload');
    const form = payload.surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_form`);
    strict_1.default.deepEqual(form.documentEditor.lineRelations.map((value) => value.fieldId), [ASSET_LINK, ITEM_LINK]);
    // FAB-GAPS-2: a later link on the published lines follows the record-type
    // rule: a required one is refused before it is applied...
    const later = await (0, index_js_3.compileInSandbox)({
        acknowledgement,
        base: authored,
        chain: [change(asset(), job(), tasks), patch(assetLink)],
        tip: (0, index_js_3.serializeRelease)(tip.application),
    });
    strict_1.default.equal(later.status === 'unsupported' && later.missingCapability, 'a required link on a published record type');
    // ...and an optional one compiles.
    const optional = await (0, index_js_3.compileInSandbox)({
        acknowledgement,
        base: authored,
        chain: [
            change(asset(), job(), tasks),
            patch({ ...assetLink, required: false }),
        ],
        tip: (0, index_js_3.serializeRelease)(tip.application),
    });
    strict_1.default.equal(optional.status, 'compiled', JSON.stringify(optional));
});
// ---------------------------------------------------------------- G7
const lineStarts = {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: TASKS },
    fieldId: `${NS}:field.custom_job_lines_starts_at`,
    label: 'Starts at',
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
};
(0, node_test_1.default)('a line row carries its own date-time, entered with the line and shown in the line table', () => {
    for (const chain of [
        [change(asset(), job(), tasks, lineStarts)],
        // Added to a published line table: a nullable column.
        [change(asset(), job(), tasks), patch(lineStarts)],
    ]) {
        const definition = apply(...chain);
        const surfaces = definition.surfaces;
        const editor = surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_form`).documentEditor;
        strict_1.default.ok(editor.lineFields.some((field) => field.fieldId === lineStarts.fieldId));
        const dataset = surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_detail`).composition.children[0];
        strict_1.default.ok(dataset.columns.some((column) => column.field === lineStarts.fieldId));
        const compiled = compileApplied(definition);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.diagnostics?.slice(0, 3)));
        const family = index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest;
        const requirement = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability;
        strict_1.default.equal(requirement.minimumVersion, index_js_1.LINE_DATE_TIME_FIELD_READER);
        strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, {
            [family]: {
                capabilityId: requirement.capabilityId,
                maximumSupportedVersion: index_js_1.LINE_DATE_TIME_FIELD_READER - 1,
            },
        }) ?? '', new RegExp(`requires version ${String(index_js_1.LINE_DATE_TIME_FIELD_READER)}`, 'u'));
    }
});
// ---------------------------------------------------------------- G6a
(0, node_test_1.default)('a lifecycle takes up to twelve states and no more', () => {
    const states = (count) => Array.from({ length: count }, (_, index) => ({
        label: `Stage ${String(index + 1)}`,
    }));
    const lifecycle = (count) => ({
        kind: 'declareLifecycle',
        entity: ASSET,
        initial: 'Stage 1',
        states: states(count),
        transitions: states(count)
            .slice(1)
            .map((state, index) => ({
            label: `Advance ${String(index + 1)}`,
            from: `Stage ${String(index + 1)}`,
            to: state.label,
        })),
    });
    const compiled = compileApplied(apply(change(asset(), lifecycle(12))));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
    const thirteen = (0, index_js_3.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [asset(), lifecycle(13)],
    });
    strict_1.default.equal(thirteen.status, 'invalid');
});
// ---------------------------------------------------------------- G6b, G6c
const jobLifecycle = {
    kind: 'declareLifecycle',
    entity: JOB,
    initial: 'Planned',
    states: [
        { label: 'Planned' },
        { label: 'Active' },
        { label: 'Closed' },
        { label: 'Cancelled' },
    ],
    transitions: [
        { label: 'Start', from: 'Planned', to: 'Active' },
        { label: 'Close', from: 'Active', to: 'Closed' },
        { label: 'Cancel', from: 'Planned', to: 'Cancelled' },
    ],
};
const taskLifecycle = {
    kind: 'declareLifecycle',
    entity: TASKS,
    initial: 'Booked',
    states: [{ label: 'Booked' }, { label: 'Out' }, { label: 'Returned' }],
    transitions: [
        { label: 'Deliver', from: 'Booked', to: 'Out' },
        { label: 'Return', from: 'Out', to: 'Returned' },
    ],
};
const payloads = (compiled) => compiled.bundle.artifacts.map((artifact) => JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)));
const floorOf = (compiled, family) => compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability.minimumVersion;
(0, node_test_1.default)('each line moves on its own lifecycle while its header is in a state with an action', () => {
    const definition = apply(change(asset(), job(), tasks, jobLifecycle, taskLifecycle));
    const detail = definition.surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_detail`).composition;
    const dataset = detail.children[0];
    strict_1.default.equal(dataset.presentation.selection, 'explicit');
    strict_1.default.ok(dataset.columns.some((column) => String(column.field).endsWith('derived_state_field.machine.custom_job_lines')));
    strict_1.default.deepEqual(detail.actions
        .filter((action) => action.datasetId === dataset.datasetId)
        .map((action) => action.label), ['Deliver', 'Return']);
    const compiled = compileApplied((0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)(definition)));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
    const catalog = payloads(compiled).find((payload) => payload.kind === 'operationCatalogPayload');
    const deliver = catalog.operations.find((operation) => operation.operationId ===
        `${NS}:operation.custom_job_lines_action_deliver`);
    // Compiled into the release: Planned and Active have actions; Closed and
    // Cancelled have none, so no line moves under a closed or cancelled job.
    strict_1.default.deepEqual(deliver.parentStates, {
        relationId: `${NS}:relation.custom_job_lines_parent`,
        stateFieldId: `${NS}:derived_state_field.machine.custom_job`,
        stateIds: [
            `${NS}:state.custom_job_active`,
            `${NS}:state.custom_job_planned`,
        ],
    });
    // The header's own moves keep the header guard path (no parentStates).
    strict_1.default.equal(catalog.operations.find((operation) => operation.operationId === `${NS}:operation.custom_job_action_start`).parentStates, undefined);
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    strict_1.default.equal(floorOf(compiled, family), index_js_1.LINE_TRANSITION_OPERATION_READER);
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability, {
        [family]: {
            capabilityId: 'northstar.runtime:capability.operation-catalog',
            maximumSupportedVersion: index_js_1.LINE_TRANSITION_OPERATION_READER - 1,
        },
    }) ?? '', new RegExp(`requires version ${String(index_js_1.LINE_TRANSITION_OPERATION_READER)}`, 'u'));
});
(0, node_test_1.default)('a lifecycle id that would collide is refused, never re-pointed', () => {
    // A header state "Lines out" and a line state "Out" would share one id.
    const outcome = (0, index_js_3.applyCustomizationPatches)(authored, [
        change(asset(), job(), tasks, {
            ...jobLifecycle,
            states: [...jobLifecycle.states, { label: 'Lines out' }],
        }, taskLifecycle),
    ]);
    strict_1.default.equal(outcome.status, 'refused', JSON.stringify(outcome));
    strict_1.default.equal(outcome.status === 'refused' && outcome.code, 'CUSTOMIZE_DUPLICATE_LABEL');
});
(0, node_test_1.default)('a header lifecycle of nine states raises the surface floor to the long-lifecycle rung', () => {
    const nine = {
        kind: 'declareLifecycle',
        entity: ASSET,
        initial: 'S1',
        states: Array.from({ length: 9 }, (_, index) => ({
            label: `S${String(index + 1)}`,
        })),
        transitions: [{ label: 'Go', from: 'S1', to: 'S9' }],
    };
    const compiled = compileApplied(apply(change(asset(), nine)));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
    strict_1.default.equal(floorOf(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest), index_js_1.LONG_LIFECYCLE_READER);
    // This binary serves it: the surface reader reaches LONG_LIFECYCLE_READER.
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability), null);
});
const unitLifecycle = {
    kind: 'declareLifecycle',
    entity: ASSET,
    initial: 'Available',
    states: [{ label: 'Available' }, { label: 'On rent' }],
    transitions: [{ label: 'Send out', from: 'Available', to: 'On rent' }],
};
const softDown = {
    kind: 'extendLifecycle',
    entity: ASSET,
    states: [{ label: 'Soft down', role: 'attention' }],
    transitions: [
        { label: 'Flag soft down', from: 'Available', to: 'Soft down' },
        { label: 'Clear soft down', from: 'Soft down', to: 'Available' },
    ],
};
(0, node_test_1.default)('a published lifecycle grows add-only and the release transition admits it', async () => {
    const before = apply(change(asset(), unitLifecycle));
    const after = apply(change(asset(), unitLifecycle), patch(softDown));
    const machine = (value) => value.stateMachines.find((candidate) => candidate.entity.targetId === ASSET);
    // Every existing state and action keeps its id, label and order.
    for (const key of ['states', 'transitions'])
        for (const [index, entry] of machine(before)[key].entries()) {
            const kept = { ...machine(after)[key][index] };
            const original = { ...entry };
            delete kept.terminal;
            delete original.terminal;
            strict_1.default.deepEqual(kept, original);
        }
    strict_1.default.deepEqual(machine(after).states.map((state) => [
        state.label,
        state.orderKey,
    ]), [
        ['Available', 10],
        ['On rent', 20],
        ['Soft down', 30],
    ]);
    strict_1.default.equal(machine(after).initialState.targetId, machine(before).initialState.targetId);
    const detail = after.surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_asset_detail`).composition;
    strict_1.default.deepEqual(detail.presentation.progression.steps.map((step) => step.label), ['Available', 'On rent', 'Soft down']);
    // Compiled as a release transition from the published lifecycle: the
    // stored state field widens by one option, which storage admits.
    const result = await (0, index_js_3.compileInSandbox)({
        acknowledgement,
        base: authored,
        chain: [change(asset(), unitLifecycle), patch(softDown)],
        tip: (0, index_js_3.serializeRelease)(tip.application),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? [] : result));
});
(0, node_test_1.default)('an extension that would rename, collide or overflow is refused, typed', () => {
    const published = patch(change(asset(), unitLifecycle));
    const outcome = (extension) => (0, index_js_3.applyCustomizationPatches)(authored, [published, patch(extension)]);
    const existing = outcome({ ...softDown, states: [{ label: 'On rent' }] });
    strict_1.default.equal(existing.status === 'refused' && existing.code, 'CUSTOMIZE_DUPLICATE_LABEL');
    const action = outcome({
        ...softDown,
        transitions: [{ label: 'Send out', from: 'Available', to: 'Soft down' }],
    });
    strict_1.default.equal(action.status === 'refused' && action.code, 'CUSTOMIZE_DUPLICATE_LABEL');
    const overflow = (0, index_js_3.applyCustomizationPatches)(authored, [
        published,
        patch({
            kind: 'extendLifecycle',
            entity: ASSET,
            states: Array.from({ length: 10 }, (_, index) => ({
                label: `Extra ${String(index + 1)}`,
            })),
            transitions: [],
        }),
        patch({ ...softDown, transitions: [] }),
    ]);
    strict_1.default.equal(overflow.status === 'unsupported' && overflow.missingCapability, 'lifecycles over twelve states');
    const none = (0, index_js_3.applyCustomizationPatches)(authored, [
        patch(asset()),
        patch(softDown),
    ]);
    strict_1.default.equal(none.status === 'unsupported' && none.missingCapability, 'extending a lifecycle that does not exist');
    // Declaring again is still an edit, refused by name.
    const again = outcome({ ...unitLifecycle, initial: 'On rent' });
    strict_1.default.equal(again.status === 'unsupported' && again.missingCapability, 'editing a declared lifecycle');
});
(0, node_test_1.default)('a field added to a line table that has its own lifecycle keeps the line list status column and compiles', () => {
    // The PostgreSQL suite's change set: a line lifecycle, then a line
    // date-time (with the table, and later). The line list selects the derived
    // state field, which is no stored field; declaring that list's columns once
    // crashed the drafter (TypeError reading fieldId).
    const later = {
        kind: 'addField',
        entity: TASKS,
        field: { label: 'Notes', type: 'text' },
    };
    for (const chain of [
        [
            change(asset(), job(), tasks, assetLink, jobLifecycle, taskLifecycle, lineStarts),
        ],
        [change(asset(), job(), tasks, jobLifecycle, taskLifecycle), patch(later)],
        // A later line field labelled "Status" keeps its own column id.
        [
            change(asset(), job(), tasks, jobLifecycle, taskLifecycle),
            patch(later),
            patch({ ...later, field: { label: 'Status', type: 'text' } }),
        ],
    ]) {
        const definition = apply(...chain);
        const listing = definition.surfaces.find((surface) => surface.surfaceId === `${NS}:surface.custom_job_lines_list`).list;
        strict_1.default.ok(listing.columns.some((column) => column.field ===
            `${NS}:derived_state_field.machine.custom_job_lines` &&
            column.role === 'status'), JSON.stringify(listing.columns));
        const ids = listing.columns.map((column) => column.columnId);
        strict_1.default.equal(new Set(ids).size, ids.length, JSON.stringify(ids));
        const compiled = compileApplied(definition);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.diagnostics?.slice(0, 3)));
    }
});
(0, node_test_1.default)('a release whose only rule consumer is a line lifecycle is not read as rule-carried at its floor', async () => {
    const { operationConsumesRules } = await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
    const none = { lineTransitions: false, otherFeature: false };
    // The floor is the line-transition reader and nothing else carries it: the
    // serving check must not demand a rule projection (it was refused before).
    strict_1.default.equal(operationConsumesRules({
        ...none,
        lineTransitions: true,
        operationFloor: index_js_1.LINE_TRANSITION_OPERATION_READER,
    }), false);
    // An older floor with no line lifecycle still reads as rule-carried.
    strict_1.default.equal(operationConsumesRules({
        ...none,
        operationFloor: index_js_1.LINE_TRANSITION_OPERATION_READER,
    }), true);
    strict_1.default.equal(operationConsumesRules({ ...none, operationFloor: 0 }), false);
});
(0, node_test_1.default)('named line tables compile, arrange and replay independently of the document grid', () => {
    const parts = { ...tasks, label: 'Spare parts' };
    const partsId = JOB + '_spare_parts';
    const first = change(asset(), job(), tasks, assetLink, jobLifecycle);
    const more = change(parts, { ...assetLink, entity: partsId }, { ...tasks, label: 'Stops' });
    strict_1.default.equal((0, index_js_3.checkCreateTimeLinks)(more, [JOB]), null);
    const members = (entity) => {
        const local = entity.split(':entity.')[1];
        const surface = `${NS}:surface.${local}_list`;
        return [
            { ...taskLifecycle, entity },
            {
                kind: 'extendLifecycle',
                entity,
                states: [{ label: 'Reviewed' }],
                transitions: [{ label: 'Review', from: 'Returned', to: 'Reviewed' }],
            },
            {
                kind: 'arrangeLayout',
                surface,
                order: [`${NS}:field.${local}_description`],
            },
            {
                kind: 'saveListView',
                surface,
                label: 'Summary',
                columns: [`${NS}:list_column.${local}_list_${local}_line_number`],
                sort: [],
                filters: [],
            },
            {
                kind: 'addCalculatedDisplayField',
                field: {
                    kind: 'calculatedDisplayField',
                    schemaVersion: 'v6',
                    entityId: entity,
                    fieldId: `${NS}:field.${local}_double`,
                    label: 'Double hours',
                    expression: {
                        kind: 'decimalArithmetic',
                        schemaVersion: 'v6',
                        operator: 'add',
                        left: {
                            kind: 'field',
                            schemaVersion: 'v6',
                            fieldId: `${NS}:field.${local}_hours`,
                        },
                        right: {
                            kind: 'field',
                            schemaVersion: 'v6',
                            fieldId: `${NS}:field.${local}_hours`,
                        },
                    },
                    resultType: { precision: 20, scale: 0, currency: null, unit: null },
                    displaySinks: [
                        { kind: 'record', surfaceId: `${NS}:surface.${local}_detail` },
                        { kind: 'list', surfaceId: surface },
                    ],
                },
            },
            { kind: 'addField', entity, field: { label: 'Notes', type: 'longText' } },
            {
                ...lineStarts,
                target: { kind: 'tenantRecordType', recordTypeId: entity },
                fieldId: `${NS}:field.${local}_starts_at`,
            },
        ].map(patch);
    };
    const followup = [
        ...members(TASKS),
        ...members(partsId),
        patch({
            kind: 'arrangeLayout',
            surface: NS + ':surface.custom_job_list',
            relabel: [{ field: NS + ':field.custom_job_name', label: 'Job title' }],
        }),
    ];
    const result = apply(first, more, ...followup);
    const surface = (local) => result.surfaces.find((s) => s.surfaceId === NS + ':surface.' + local);
    const editor = surface('custom_job_form').documentEditor;
    strict_1.default.equal(editor.parentRelationId, NS + ':relation.custom_job_lines_parent');
    strict_1.default.ok(surface('custom_job_form').slots.some((slot) => slot.slot === 'childTables'));
    strict_1.default.deepEqual(editor.lineRelations.map((r) => r.fieldId), [ASSET_LINK]);
    strict_1.default.deepEqual(editor.lineFields.map((f) => f.fieldId), ['description', 'hours', 'notes', 'starts_at'].map((s) => NS + ':field.custom_job_lines_' + s));
    const composition = surface('custom_job_detail').composition;
    strict_1.default.deepEqual(composition.children.map((c) => [c.label, c.orderKey]), [
        ['Tasks', 10],
        ['Spare parts', 20],
        ['Stops', 30],
    ]);
    for (const local of ['custom_job_lines', 'custom_job_spare_parts']) {
        const dataset = composition.children.find((c) => c.parent.relationId === `${NS}:relation.${local}_parent`);
        for (const id of [
            `field.${local}_notes`,
            `field.${local}_starts_at`,
            `relation.${local}_asset`,
            `derived_state_field.machine.${local}`,
        ])
            strict_1.default.ok(dataset.columns.some((c) => c.field === NS + ':' + id), id);
        strict_1.default.ok(composition.actions.some((a) => a.datasetId === dataset.datasetId && a.label === 'Review'));
        strict_1.default.ok(surface(local + '_list').list.views.some((v) => v.label === 'Summary'));
    }
    const compiled = compileApplied(result);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.diagnostics?.slice(0, 3)));
    const before = apply(first);
    const relabelled = structuredClone(before);
    relabelled.entities.find((e) => e.entityId === TASKS).label =
        'Tasks performed';
    const replay = (0, upgrade_replay_js_1.replayCustomizationPatches)(relabelled, [more, ...followup], [{ parent: before, patchId: 'rename', differentBase: true }]);
    strict_1.default.equal(replay.status, 'applied', JSON.stringify(replay.status === 'applied' ? null : replay));
    if (replay.status === 'applied')
        strict_1.default.equal(compileApplied(replay.authored).status, 'compiled');
});
(0, node_test_1.default)('a later table can gain create-time links without reopening links on its published sibling', () => {
    const published = apply(change(asset(), job(), tasks));
    const parts = { ...tasks, label: 'Parts' };
    const applyNew = (link) => (0, index_js_3.applyCustomizationPatches)(published, [change(parts, link)], undefined, true);
    strict_1.default.equal(applyNew({ ...assetLink, entity: JOB + '_parts' }).status, 'applied');
    strict_1.default.equal(applyNew(assetLink).status, 'unsupported');
});
(0, node_test_1.default)('line tables refuse duplicate labels, existing entity IDs and the thirteenth table by name', () => {
    const result = (...members) => (0, index_js_3.applyCustomizationPatches)(authored, [change(job(), ...members)]);
    const duplicate = result(tasks, { ...tasks, label: 'tAsKs' });
    strict_1.default.equal(duplicate.status === 'refused' && duplicate.code, 'CUSTOMIZE_DUPLICATE_LABEL');
    const collision = result({ ...asset(), label: 'Job Parts' }, tasks, {
        ...tasks,
        label: 'Parts',
    });
    strict_1.default.ok(collision.status === 'refused' &&
        collision.code === 'CUSTOMIZE_RECORD_TYPE_EXISTS');
    strict_1.default.match(collision.message, /custom_job_parts/u);
    const tables = Array.from({ length: 12 }, (_, index) => ({
        ...tasks,
        label: 'Table ' + String(index + 1),
    }));
    strict_1.default.equal(result(...tables).status, 'applied');
    const over = result(...tables, { ...tasks, label: 'Thirteenth' });
    strict_1.default.ok(over.status === 'unsupported' &&
        over.missingCapability === 'line table limit');
    strict_1.default.match(over.message, /12/u);
});
