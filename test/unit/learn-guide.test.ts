/**
 * LEARN-1 S1: the per-role guide generated from the compiled release.
 * Claims and controls: docs/execution/packets/LEARN-1-S1.md;
 * expected reds: test/evidence/LEARN-1-S1.expected-red.json.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { renderRoleGuidePage } from '../../apps/web/src/surface-runtime.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  buildRoleGuide,
  compileInSandbox,
  guideOperationIds,
  GUIDE_STEP_ID_MAXIMUM,
  openRoleGuide,
  parseCustomizationPatch,
  parseSerializedRelease,
  serializeRelease,
  staffRoleGrants,
  type CompiledCustomization,
  type CustomizationPatch,
  type GuideAudience,
} from '../../packages/customization/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { operationRoleNarrowing } from '../../packages/postgres-provider/src/current-policy.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const compiledPath = resolve('apps/web/release/app.compiled');
const authoredPath = resolve('apps/web/release/app.authored.json');
const lineage = parseCompiledApplication(
  readCompiledRelease(compiledPath) as unknown,
);
const release = lineage.applications.at(-1)!;
const predecessor = lineage.applications.at(-2) ?? null;
const LEGAL_ENTITY_READ = 'northstar.app:permission.legal_entity_read';

const nobody: GuideAudience = {
  heldRoles: [],
  managesStaff: false,
  grantedPermissionIds: new Set(),
};

function definitionOf(entry: CompiledCustomization) {
  return JSON.parse(
    new TextDecoder().decode(entry.normalizedDefinitionBytes),
  ) as {
    operations: {
      operationId: string;
      lifecycle: string;
      permission: { targetId: string };
    }[];
    staffRoles: { roleKey: string }[];
  };
}

function operationCatalog(entry: CompiledCustomization) {
  const compiled = entry.compiled;
  const reference = compiled.bundle.releaseManifest.projections.find(
    (projection) =>
      projection.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!;
  const read = (hash: string) =>
    JSON.parse(
      new TextDecoder().decode(
        compiled.bundle.artifacts.find((a) => a.contentHash === hash)!
          .canonicalBytes,
      ),
    ) as { chunks: { contentHash: string }[] };
  const manifest = read(reference.artifactRoot);
  return parsePinnedOperationCatalog(read(manifest.chunks[0]!.contentHash));
}

/** C1b's reference: the gateway's own narrowing rule, per (role, operation). */
function narrowingAgrees(entry: CompiledCustomization) {
  const catalog = operationCatalog(entry);
  const definition = definitionOf(entry);
  for (const { roleKey } of definition.staffRoles) {
    const granted = new Set(
      staffRoleGrants(entry, roleKey)!.grants.map(([permission]) => permission),
    );
    const listed = new Set(guideOperationIds(entry, roleKey));
    for (const operation of catalog) {
      const narrowing = operationRoleNarrowing(
        catalog,
        operation.permissionId,
        operation.operationId,
      );
      const gatewayAllows =
        operation.lifecycle === 'active' &&
        granted.has(operation.permissionId) &&
        !narrowing.deny &&
        !(narrowing.excluded ?? []).includes(roleKey);
      if (listed.has(operation.operationId))
        assert.ok(
          gatewayAllows,
          `${roleKey} is shown ${operation.operationId}, which the gateway refuses`,
        );
    }
  }
}

test('LEARN-1 S1: a role guide lists only what the role can see and do', () => {
  const mechanic = buildRoleGuide({
    release,
    predecessor,
    roleKey: 'mechanic-driver',
  })!;
  assert.deepEqual(
    mechanic.document.recordTypes.map((record) => record.entityId),
    ['northstar.app:entity.legal_entity'],
  );
  assert.deepEqual(mechanic.document.tasks, []);
  assert.deepEqual(
    mechanic.document.places.map((place) => place.surfaceId),
    ['northstar.app:surface.legal_entity_list'],
  );
  const admin = buildRoleGuide({ release, predecessor, roleKey: 'admin' })!;
  const active = definitionOf(release).operations.filter(
    (operation) => operation.lifecycle === 'active',
  );
  assert.ok(admin.document.tasks.length > 100);
  assert.ok(admin.document.tasks.length <= active.length);
  const steps = admin.document.tasks.flatMap((task) => task.steps);
  assert.equal(new Set(steps.map((step) => step.stepId)).size, steps.length);
  for (const step of steps) {
    assert.match(
      step.stepId,
      /^step:[a-z][^/]*\/(open|input|press|approve|result)(\/.+)?$/u,
    );
    assert.ok(step.stepId.length <= GUIDE_STEP_ID_MAXIMUM);
    // Amendment 3: the role is a filter, never part of the id.
    assert.ok(!step.stepId.includes('admin'), step.stepId);
  }
  assert.equal(
    buildRoleGuide({ release, predecessor, roleKey: 'nobody' }),
    null,
  );
});

test('LEARN-1 S1 C11: same release, role and version give the same bytes, across processes', () => {
  const first = buildRoleGuide({ release, predecessor, roleKey: 'admin' })!;
  const second = buildRoleGuide({ release, predecessor, roleKey: 'admin' })!;
  assert.deepEqual(first.bytes, second.bytes);
  const child = spawnSync(
    process.execPath,
    [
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
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, TZ: 'Pacific/Kiritimati', LANG: 'tr_TR.UTF-8' },
    },
  );
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, first.digest);
  assert.match(first.digest, /^[0-9a-f]{64}$/u);
});

test('LEARN-1 S1 C1b: the guide never shows a step the narrowing rule refuses', async () => {
  narrowingAgrees(release);
  const operationId = 'northstar.app:operation.purchase_order_release';
  const parsed = parseCustomizationPatch({
    kind: 'narrowPermission',
    roleKey: 'admin',
    target: { kind: 'operation', id: operationId },
  });
  assert.equal(parsed.status, 'parsed');
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base: JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
      string,
      unknown
    >,
    chain: [(parsed as { patch: CustomizationPatch }).patch],
    tip: serializeRelease(release),
  });
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const narrowed = parseSerializedRelease(compiled.steps[0]!.release);
  narrowingAgrees(narrowed);
  assert.ok(guideOperationIds(release, 'admin').includes(operationId));
  assert.ok(!guideOperationIds(narrowed, 'admin').includes(operationId));
  // What changed, first on the page, says so in the role's own words.
  const guide = buildRoleGuide({
    release: narrowed,
    predecessor: release,
    roleKey: 'admin',
  })!;
  assert.deepEqual(guide.document.changes.lines.slice(0, 1), [
    'You can no longer: Place order.',
  ]);
  const page = renderRoleGuidePage({
    kind: 'guide',
    roles: [],
    guide,
    pendingRoleUpdate: false,
  }).html;
  assert.ok(
    page.indexOf('data-guide-changes') < page.indexOf('data-guide-places'),
  );
  assert.ok(!page.includes(`data-guide-task="task:${operationId}"`));
  const unchanged = buildRoleGuide({
    release: narrowed,
    predecessor: release,
    roleKey: 'mechanic-driver',
  })!;
  assert.deepEqual(unchanged.document.changes.lines, []);
});

test('LEARN-1 S1 C2: a guide opens only for a holder, a staff manager, or someone who already has its access', () => {
  const refused = openRoleGuide({
    release,
    predecessor,
    audience: nobody,
    roleKey: 'mechanic-driver',
  });
  assert.equal(refused.kind, 'refused');
  assert.deepEqual(refused.roles, []);
  const page = renderRoleGuidePage(refused);
  assert.equal(page.statusCode, 403);
  assert.doesNotMatch(page.html, /data-guide-task|data-guide-record/u);
  const reader: GuideAudience = {
    ...nobody,
    grantedPermissionIds: new Set([LEGAL_ENTITY_READ]),
  };
  assert.equal(
    openRoleGuide({
      release,
      predecessor,
      audience: reader,
      roleKey: 'mechanic-driver',
    }).kind,
    'guide',
  );
  assert.equal(
    openRoleGuide({ release, predecessor, audience: reader, roleKey: 'admin' })
      .kind,
    'refused',
  );
  assert.deepEqual(
    openRoleGuide({
      release,
      predecessor,
      audience: reader,
      roleKey: null,
    }).roles.map((role) => role.roleKey),
    ['mechanic-driver'],
  );
  const mechanicVersion = staffRoleGrants(release, 'mechanic-driver')!.version;
  const holder: GuideAudience = {
    ...nobody,
    heldRoles: [{ roleKey: 'mechanic-driver', version: mechanicVersion }],
  };
  assert.equal(
    openRoleGuide({ release, predecessor, audience: holder, roleKey: 'admin' })
      .kind,
    'refused',
  );
  assert.equal(
    openRoleGuide({
      release,
      predecessor,
      audience: holder,
      roleKey: 'mechanic-driver',
    }).kind,
    'guide',
  );
  const manager: GuideAudience = { ...nobody, managesStaff: true };
  assert.deepEqual(
    openRoleGuide({
      release,
      predecessor,
      audience: manager,
      roleKey: null,
    }).roles.map((role) => role.roleKey),
    ['admin', 'mechanic-driver'],
  );
});

test('LEARN-1 S1 C1c: a held role version other than the live one is always named', () => {
  const live = staffRoleGrants(release, 'mechanic-driver')!.version;
  const open = (version: string) =>
    openRoleGuide({
      release,
      predecessor,
      audience: {
        ...nobody,
        heldRoles: [{ roleKey: 'mechanic-driver', version }],
      },
      roleKey: 'mechanic-driver',
    });
  const current = open(live);
  assert.ok(current.kind === 'guide' && !current.pendingRoleUpdate);
  assert.doesNotMatch(
    renderRoleGuidePage(current).html,
    /data-guide-pending-role/u,
  );
  const stale = open('00000000-0000-4000-8000-000000000000');
  assert.ok(stale.kind === 'guide' && stale.pendingRoleUpdate);
  assert.match(renderRoleGuidePage(stale).html, /data-guide-pending-role/u);
});

test('LEARN-1 S1: the role version mirrors the SQL text hash, escapes included', () => {
  const role = staffRoleGrants(release, 'mechanic-driver')!;
  assert.deepEqual(role.grants.slice(0, 1), [
    [LEGAL_ENTITY_READ, 'northstar.app:entity.legal_entity'],
  ]);
  assert.match(
    role.version,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u,
  );
});

/** A release whose normalized definition `edit` changed (compiled part as is). */
function withDefinition(
  entry: CompiledCustomization,
  edit: (definition: Record<string, unknown[]>) => void,
): CompiledCustomization {
  const definition = JSON.parse(
    new TextDecoder().decode(entry.normalizedDefinitionBytes),
  ) as Record<string, unknown[]>;
  edit(definition);
  return {
    ...entry,
    normalizedDefinitionBytes: new TextEncoder().encode(
      JSON.stringify(definition),
    ),
  };
}

/** Every screen a step names is one whose query permission the role holds. */
function stepScreensReadable(entry: CompiledCustomization, roleKey: string) {
  const definition = JSON.parse(
    new TextDecoder().decode(entry.normalizedDefinitionBytes),
  ) as {
    surfaces: { surfaceId: string; dataSource?: { targetId: string } }[];
    queries: { queryId: string; permission: { targetId: string } }[];
  };
  const granted = new Set(
    staffRoleGrants(entry, roleKey)!.grants.map(([permission]) => permission),
  );
  const guide = buildRoleGuide({ release: entry, predecessor, roleKey })!;
  let named = 0;
  for (const step of guide.document.tasks.flatMap((task) => task.steps)) {
    const surfaceId = step.anchor.surfaceId;
    if (!surfaceId) continue;
    named += 1;
    const surface = definition.surfaces.find(
      (candidate) => candidate.surfaceId === surfaceId,
    );
    const query = definition.queries.find(
      (candidate) => candidate.queryId === surface?.dataSource?.targetId,
    );
    assert.ok(
      query && granted.has(query.permission.targetId),
      `${roleKey}'s step ${step.stepId} names ${surfaceId}, a screen the role may not open`,
    );
  }
  return { guide, named };
}

test('LEARN-1 S1 item 1: an Open step names only a screen the role may open', () => {
  // A role that reads Legal entity through the bookkeeping report permission
  // (resource: Legal entity) while the Companies list's query needs
  // legal_entity_read, which the role does not hold.
  const partial = withDefinition(release, (definition) => {
    definition.staffRoles!.push({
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
  assert.deepEqual(
    guide.document.tasks.map((task) => task.operationId),
    [
      'northstar.app:operation.legal_entity_archive',
      'northstar.app:operation.legal_entity_create',
    ],
  );
  assert.deepEqual(guide.document.places, []);
  for (const task of guide.document.tasks)
    assert.equal(task.steps[0]!.text, 'Open a Legal entity record.');
  assert.ok(stepScreensReadable(release, 'admin').named > 100);
  stepScreensReadable(release, 'mechanic-driver');
});

test('LEARN-1 S1 item 3: a task that is not a create opens the record before the press', () => {
  const admin = buildRoleGuide({ release, predecessor, roleKey: 'admin' })!;
  const byId = new Map(admin.document.tasks.map((task) => [task.taskId, task]));
  const opens = (operation: string) =>
    byId
      .get(`task:northstar.app:operation.${operation}`)!
      .steps.filter((step) => step.kind === 'open')
      .map((step) => [step.stepId, step.anchor.surfaceId]);
  assert.deepEqual(opens('legal_entity_create'), [
    [
      'step:northstar.app:operation.legal_entity_create/open',
      'northstar.app:surface.legal_entity_list',
    ],
  ]);
  assert.deepEqual(opens('legal_entity_archive'), [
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
  assert.equal(
    opens('legal_entity_update')[1]![1],
    'northstar.app:surface.legal_entity_form',
  );
  for (const task of admin.document.tasks) {
    const kinds = task.steps.map((step) => step.kind);
    assert.ok(kinds.indexOf('open') < kinds.indexOf('press'), task.taskId);
    for (const step of task.steps.filter((s) => s.kind === 'open').slice(1))
      assert.equal(
        step.stepId,
        `step:${task.operationId}/open/${step.anchor.surfaceId}`,
      );
  }
});

test('LEARN-1 S1 amendment 2: a classified field says its values may be hidden and stays a required input', () => {
  const codeField = 'northstar.app:field.legal_entity_code';
  const classified = withDefinition(release, (definition) => {
    const field = (
      definition.fields as { fieldId: string; classification?: string }[]
    ).find((candidate) => candidate.fieldId === codeField)!;
    field.classification = 'confidential';
  });
  const guide = buildRoleGuide({
    release: classified,
    predecessor,
    roleKey: 'admin',
  })!;
  const legalEntity = guide.document.recordTypes.find(
    (record) => record.entityId === 'northstar.app:entity.legal_entity',
  )!;
  const code = legalEntity.fields.find((field) => field.fieldId === codeField)!;
  assert.deepEqual([code.classified, code.required], [true, true]);
  const create = guide.document.tasks.find(
    (task) =>
      task.operationId === 'northstar.app:operation.legal_entity_create',
  )!;
  assert.ok(
    create.steps.some(
      (step) =>
        step.stepId ===
          `step:northstar.app:operation.legal_entity_create/input/${codeField}` &&
        step.text === 'Fill in Code (required).',
    ),
  );
  const page = renderRoleGuidePage({
    kind: 'guide',
    roles: [],
    guide,
    pendingRoleUpdate: false,
  }).html;
  assert.match(page, /Code[^<]*\(values may be hidden from you\)/u);
  const plain = renderRoleGuidePage({
    kind: 'guide',
    roles: [],
    guide: buildRoleGuide({ release, predecessor, roleKey: 'admin' })!,
    pendingRoleUpdate: false,
  }).html;
  assert.doesNotMatch(plain, /values may be hidden from you/u);
});
