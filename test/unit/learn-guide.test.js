"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LEARN-1 S1: the per-role guide generated from the compiled release.
 * Claims and controls: docs/execution/packets/LEARN-1-S1.md;
 * expected reds: test/evidence/LEARN-1-S1.expected-red.json.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const compiledPath = (0, node_path_1.resolve)('apps/web/release/app.compiled');
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const lineage = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)(compiledPath));
const release = lineage.applications.at(-1);
const predecessor = lineage.applications.at(-2) ?? null;
const LEGAL_ENTITY_READ = 'northstar.app:permission.legal_entity_read';
const nobody = {
    heldRoles: [],
    managesStaff: false,
    grantedPermissionIds: new Set(),
};
function definitionOf(entry) {
    return JSON.parse(new TextDecoder().decode(entry.normalizedDefinitionBytes));
}
function operationCatalog(entry) {
    const compiled = entry.compiled;
    const reference = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const read = (hash) => JSON.parse(new TextDecoder().decode(compiled.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const manifest = read(reference.artifactRoot);
    return (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(read(manifest.chunks[0].contentHash));
}
/** C1b's reference: the gateway's own narrowing rule, per (role, operation). */
function narrowingAgrees(entry) {
    const catalog = operationCatalog(entry);
    const definition = definitionOf(entry);
    for (const { roleKey } of definition.staffRoles) {
        const granted = new Set((0, index_js_1.staffRoleGrants)(entry, roleKey).grants.map(([permission]) => permission));
        const listed = new Set((0, index_js_1.guideOperationIds)(entry, roleKey));
        for (const operation of catalog) {
            const narrowing = (0, current_policy_js_1.operationRoleNarrowing)(catalog, operation.permissionId, operation.operationId);
            const gatewayAllows = operation.lifecycle === 'active' &&
                granted.has(operation.permissionId) &&
                !narrowing.deny &&
                !(narrowing.excluded ?? []).includes(roleKey);
            if (listed.has(operation.operationId))
                strict_1.default.ok(gatewayAllows, `${roleKey} is shown ${operation.operationId}, which the gateway refuses`);
        }
    }
}
(0, node_test_1.default)('LEARN-1 S1: a role guide lists only what the role can see and do', () => {
    const mechanic = (0, index_js_1.buildRoleGuide)({
        release,
        predecessor,
        roleKey: 'mechanic-driver',
    });
    strict_1.default.deepEqual(mechanic.document.recordTypes.map((record) => record.entityId), ['northstar.app:entity.legal_entity']);
    strict_1.default.deepEqual(mechanic.document.tasks, []);
    strict_1.default.deepEqual(mechanic.document.places.map((place) => place.surfaceId), ['northstar.app:surface.legal_entity_list']);
    const admin = (0, index_js_1.buildRoleGuide)({ release, predecessor, roleKey: 'admin' });
    const active = definitionOf(release).operations.filter((operation) => operation.lifecycle === 'active');
    strict_1.default.ok(admin.document.tasks.length > 100);
    strict_1.default.ok(admin.document.tasks.length <= active.length);
    const steps = admin.document.tasks.flatMap((task) => task.steps);
    strict_1.default.equal(new Set(steps.map((step) => step.stepId)).size, steps.length);
    for (const step of steps) {
        strict_1.default.match(step.stepId, /^step:[a-z][^/]*\/(open|input|press|approve|result)(\/.+)?$/u);
        strict_1.default.ok(step.stepId.length <= index_js_1.GUIDE_STEP_ID_MAXIMUM);
        // Amendment 3: the role is a filter, never part of the id.
        strict_1.default.ok(!step.stepId.includes('admin'), step.stepId);
    }
    strict_1.default.equal((0, index_js_1.buildRoleGuide)({ release, predecessor, roleKey: 'nobody' }), null);
});
(0, node_test_1.default)('LEARN-1 S1 C11: same release, role and version give the same bytes, across processes', () => {
    const first = (0, index_js_1.buildRoleGuide)({ release, predecessor, roleKey: 'admin' });
    const second = (0, index_js_1.buildRoleGuide)({ release, predecessor, roleKey: 'admin' });
    strict_1.default.deepEqual(first.bytes, second.bytes);
    const child = (0, node_child_process_1.spawnSync)(process.execPath, [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        `import { readCompiledRelease } from './apps/web/scripts/compiled-release-files.ts';
       import { parseCompiledApplication } from './packages/postgres-provider/src/composed-application-runtime.ts';
       import { buildRoleGuide } from './packages/customization/src/learn-guide.ts';
       const lineage = parseCompiledApplication(readCompiledRelease(${JSON.stringify(compiledPath)}));
       const apps = lineage.applications;
       process.stdout.write(buildRoleGuide({ release: apps.at(-1), predecessor: apps.at(-2) ?? null, roleKey: 'admin' }).digest);`,
    ], {
        encoding: 'utf8',
        env: { ...process.env, TZ: 'Pacific/Kiritimati', LANG: 'tr_TR.UTF-8' },
    });
    strict_1.default.equal(child.status, 0, child.stderr);
    strict_1.default.equal(child.stdout, first.digest);
    strict_1.default.match(first.digest, /^[0-9a-f]{64}$/u);
});
(0, node_test_1.default)('LEARN-1 S1 C1b: the guide never shows a step the narrowing rule refuses', async () => {
    narrowingAgrees(release);
    const operationId = 'northstar.app:operation.purchase_order_release';
    const parsed = (0, index_js_1.parseCustomizationPatch)({
        kind: 'narrowPermission',
        roleKey: 'admin',
        target: { kind: 'operation', id: operationId },
    });
    strict_1.default.equal(parsed.status, 'parsed');
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base: JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8')),
        chain: [parsed.patch],
        tip: (0, index_js_1.serializeRelease)(release),
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const narrowed = (0, index_js_1.parseSerializedRelease)(compiled.steps[0].release);
    narrowingAgrees(narrowed);
    strict_1.default.ok((0, index_js_1.guideOperationIds)(release, 'admin').includes(operationId));
    strict_1.default.ok(!(0, index_js_1.guideOperationIds)(narrowed, 'admin').includes(operationId));
    // What changed, first on the page, says so in the role's own words.
    const guide = (0, index_js_1.buildRoleGuide)({
        release: narrowed,
        predecessor: release,
        roleKey: 'admin',
    });
    strict_1.default.deepEqual(guide.document.changes.lines.slice(0, 1), [
        'You can no longer: Place order.',
    ]);
    const page = (0, surface_runtime_js_1.renderRoleGuidePage)({
        kind: 'guide',
        roles: [],
        guide,
        pendingRoleUpdate: false,
    }).html;
    strict_1.default.ok(page.indexOf('data-guide-changes') < page.indexOf('data-guide-places'));
    strict_1.default.ok(!page.includes(`data-guide-task="task:${operationId}"`));
    const unchanged = (0, index_js_1.buildRoleGuide)({
        release: narrowed,
        predecessor: release,
        roleKey: 'mechanic-driver',
    });
    strict_1.default.deepEqual(unchanged.document.changes.lines, []);
});
(0, node_test_1.default)('LEARN-1 S1 C2: a guide opens only for a holder, a staff manager, or someone who already has its access', () => {
    const refused = (0, index_js_1.openRoleGuide)({
        release,
        predecessor,
        audience: nobody,
        roleKey: 'mechanic-driver',
    });
    strict_1.default.equal(refused.kind, 'refused');
    strict_1.default.deepEqual(refused.roles, []);
    const page = (0, surface_runtime_js_1.renderRoleGuidePage)(refused);
    strict_1.default.equal(page.statusCode, 403);
    strict_1.default.doesNotMatch(page.html, /data-guide-task|data-guide-record/u);
    const reader = {
        ...nobody,
        grantedPermissionIds: new Set([LEGAL_ENTITY_READ]),
    };
    strict_1.default.equal((0, index_js_1.openRoleGuide)({
        release,
        predecessor,
        audience: reader,
        roleKey: 'mechanic-driver',
    }).kind, 'guide');
    strict_1.default.equal((0, index_js_1.openRoleGuide)({ release, predecessor, audience: reader, roleKey: 'admin' })
        .kind, 'refused');
    strict_1.default.deepEqual((0, index_js_1.openRoleGuide)({
        release,
        predecessor,
        audience: reader,
        roleKey: null,
    }).roles.map((role) => role.roleKey), ['mechanic-driver']);
    const mechanicVersion = (0, index_js_1.staffRoleGrants)(release, 'mechanic-driver').version;
    const holder = {
        ...nobody,
        heldRoles: [{ roleKey: 'mechanic-driver', version: mechanicVersion }],
    };
    strict_1.default.equal((0, index_js_1.openRoleGuide)({ release, predecessor, audience: holder, roleKey: 'admin' })
        .kind, 'refused');
    strict_1.default.equal((0, index_js_1.openRoleGuide)({
        release,
        predecessor,
        audience: holder,
        roleKey: 'mechanic-driver',
    }).kind, 'guide');
    const manager = { ...nobody, managesStaff: true };
    strict_1.default.deepEqual((0, index_js_1.openRoleGuide)({
        release,
        predecessor,
        audience: manager,
        roleKey: null,
    }).roles.map((role) => role.roleKey), ['admin', 'mechanic-driver']);
});
(0, node_test_1.default)('LEARN-1 S1 C1c: a held role version other than the live one is always named', () => {
    const live = (0, index_js_1.staffRoleGrants)(release, 'mechanic-driver').version;
    const open = (version) => (0, index_js_1.openRoleGuide)({
        release,
        predecessor,
        audience: {
            ...nobody,
            heldRoles: [{ roleKey: 'mechanic-driver', version }],
        },
        roleKey: 'mechanic-driver',
    });
    const current = open(live);
    strict_1.default.ok(current.kind === 'guide' && !current.pendingRoleUpdate);
    strict_1.default.doesNotMatch((0, surface_runtime_js_1.renderRoleGuidePage)(current).html, /data-guide-pending-role/u);
    const stale = open('00000000-0000-4000-8000-000000000000');
    strict_1.default.ok(stale.kind === 'guide' && stale.pendingRoleUpdate);
    strict_1.default.match((0, surface_runtime_js_1.renderRoleGuidePage)(stale).html, /data-guide-pending-role/u);
});
(0, node_test_1.default)('LEARN-1 S1: the role version mirrors the SQL text hash, escapes included', () => {
    const role = (0, index_js_1.staffRoleGrants)(release, 'mechanic-driver');
    strict_1.default.deepEqual(role.grants.slice(0, 1), [
        [LEGAL_ENTITY_READ, 'northstar.app:entity.legal_entity'],
    ]);
    strict_1.default.match(role.version, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u);
});
/** A release whose normalized definition `edit` changed (compiled part as is). */
function withDefinition(entry, edit) {
    const definition = JSON.parse(new TextDecoder().decode(entry.normalizedDefinitionBytes));
    edit(definition);
    return {
        ...entry,
        normalizedDefinitionBytes: new TextEncoder().encode(JSON.stringify(definition)),
    };
}
/** Every screen a step names is one whose query permission the role holds. */
function stepScreensReadable(entry, roleKey) {
    const definition = JSON.parse(new TextDecoder().decode(entry.normalizedDefinitionBytes));
    const granted = new Set((0, index_js_1.staffRoleGrants)(entry, roleKey).grants.map(([permission]) => permission));
    const guide = (0, index_js_1.buildRoleGuide)({ release: entry, predecessor, roleKey });
    let named = 0;
    for (const step of guide.document.tasks.flatMap((task) => task.steps)) {
        const surfaceId = step.anchor.surfaceId;
        if (!surfaceId)
            continue;
        named += 1;
        const surface = definition.surfaces.find((candidate) => candidate.surfaceId === surfaceId);
        const query = definition.queries.find((candidate) => candidate.queryId === surface?.dataSource?.targetId);
        strict_1.default.ok(query && granted.has(query.permission.targetId), `${roleKey}'s step ${step.stepId} names ${surfaceId}, a screen the role may not open`);
    }
    return { guide, named };
}
(0, node_test_1.default)('LEARN-1 S1 item 1: an Open step names only a screen the role may open', () => {
    // A role that reads Legal entity through the bookkeeping report permission
    // (resource: Legal entity) while the Companies list's query needs
    // legal_entity_read, which the role does not hold.
    const partial = withDefinition(release, (definition) => {
        definition.staffRoles.push({
            roleKey: 'report-reader',
            label: 'Report reader',
            manageStaff: false,
            applicationPermissions: [
                'northstar.app:permission.bookkeeping_report_read',
                'northstar.app:permission.legal_entity_create',
                'northstar.app:permission.legal_entity_archive',
            ],
        });
    });
    const { guide } = stepScreensReadable(partial, 'report-reader');
    strict_1.default.deepEqual(guide.document.tasks.map((task) => task.operationId), [
        'northstar.app:operation.legal_entity_archive',
        'northstar.app:operation.legal_entity_create',
    ]);
    strict_1.default.deepEqual(guide.document.places, []);
    for (const task of guide.document.tasks)
        strict_1.default.equal(task.steps[0].text, 'Open a Legal entity record.');
    strict_1.default.ok(stepScreensReadable(release, 'admin').named > 100);
    stepScreensReadable(release, 'mechanic-driver');
});
(0, node_test_1.default)('LEARN-1 S1 item 3: a task that is not a create opens the record before the press', () => {
    const admin = (0, index_js_1.buildRoleGuide)({ release, predecessor, roleKey: 'admin' });
    const byId = new Map(admin.document.tasks.map((task) => [task.taskId, task]));
    const opens = (operation) => byId
        .get(`task:northstar.app:operation.${operation}`)
        .steps.filter((step) => step.kind === 'open')
        .map((step) => [step.stepId, step.anchor.surfaceId]);
    strict_1.default.deepEqual(opens('legal_entity_create'), [
        [
            'step:northstar.app:operation.legal_entity_create/open',
            'northstar.app:surface.legal_entity_list',
        ],
    ]);
    strict_1.default.deepEqual(opens('legal_entity_archive'), [
        [
            'step:northstar.app:operation.legal_entity_archive/open',
            'northstar.app:surface.legal_entity_list',
        ],
        [
            'step:northstar.app:operation.legal_entity_archive/open/northstar.app:surface.legal_entity_detail',
            'northstar.app:surface.legal_entity_detail',
        ],
    ]);
    // An update's Save is on the record form.
    strict_1.default.equal(opens('legal_entity_update')[1][1], 'northstar.app:surface.legal_entity_form');
    for (const task of admin.document.tasks) {
        const kinds = task.steps.map((step) => step.kind);
        strict_1.default.ok(kinds.indexOf('open') < kinds.indexOf('press'), task.taskId);
        for (const step of task.steps.filter((s) => s.kind === 'open').slice(1))
            strict_1.default.equal(step.stepId, `step:${task.operationId}/open/${step.anchor.surfaceId}`);
    }
});
(0, node_test_1.default)('LEARN-1 S1 amendment 2: a classified field says its values may be hidden and stays a required input', () => {
    const codeField = 'northstar.app:field.legal_entity_code';
    const classified = withDefinition(release, (definition) => {
        const field = definition.fields.find((candidate) => candidate.fieldId === codeField);
        field.classification = 'confidential';
    });
    const guide = (0, index_js_1.buildRoleGuide)({
        release: classified,
        predecessor,
        roleKey: 'admin',
    });
    const legalEntity = guide.document.recordTypes.find((record) => record.entityId === 'northstar.app:entity.legal_entity');
    const code = legalEntity.fields.find((field) => field.fieldId === codeField);
    strict_1.default.deepEqual([code.classified, code.required], [true, true]);
    const create = guide.document.tasks.find((task) => task.operationId === 'northstar.app:operation.legal_entity_create');
    strict_1.default.ok(create.steps.some((step) => step.stepId ===
        `step:northstar.app:operation.legal_entity_create/input/${codeField}` &&
        step.text === 'Fill in Code (required).'));
    const page = (0, surface_runtime_js_1.renderRoleGuidePage)({
        kind: 'guide',
        roles: [],
        guide,
        pendingRoleUpdate: false,
    }).html;
    strict_1.default.match(page, /Code[^<]*\(values may be hidden from you\)/u);
    const plain = (0, surface_runtime_js_1.renderRoleGuidePage)({
        kind: 'guide',
        roles: [],
        guide: (0, index_js_1.buildRoleGuide)({ release, predecessor, roleKey: 'admin' }),
        pendingRoleUpdate: false,
    }).html;
    strict_1.default.doesNotMatch(plain, /values may be hidden from you/u);
});
