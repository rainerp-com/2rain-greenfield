/**
 * BUILDER-ROLE-SELECTION-1: proposing one additional staff role from an
 * owner's explicit selection of published permissions. The definition is the
 * actual released application definition (`apps/web/release`), decoded the
 * way the runtime reads it; nothing here is a supplied catalog.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  parseNormalizedApplicationPackageJson,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { staffRoleGrants } from '../../packages/customization/src/learn-guide.js';
import { currentPolicyBindingsFromPermissions } from '../../packages/postgres-provider/src/current-policy.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/patch.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import {
  composeStaffRole,
  staffRoleChoices,
  proposeStaffRole,
  type StaffRole,
  type StaffRoleProposal,
} from '../../packages/customization/src/staff-role-selection.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Model = VersionedNormalizedApplicationPackage;
const ns = 'northstar.app:';
const release = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).applications.at(-1)!;
const releasedBytes = release.normalizedDefinitionBytes;
/** A private copy: the parser caches and shares its result. */
function released(): Model {
  return structuredClone(parseNormalizedApplicationPackageJson(releasedBytes));
}

function permission(model: Model, id: string) {
  const found = model.permissions.find((entry) => entry.permissionId === id);
  assert.ok(found, `the release has no ${id}`);
  return found;
}

function proposed(result: StaffRoleProposal) {
  assert.equal(result.status, 'proposed', JSON.stringify(result).slice(0, 400));
  return result as Extract<StaffRoleProposal, { status: 'proposed' }>;
}

/** The same role read through the runtime's current-policy bindings. */
function bindingPairs(model: Model, role: StaffRole) {
  const listed = new Set(
    role.applicationPermissions === 'all' ? [] : role.applicationPermissions,
  );
  return currentPolicyBindingsFromPermissions(
    model.permissions.filter(
      (entry) => entry.lifecycle === 'active' && listed.has(entry.permissionId),
    ),
  )
    .map((binding) => [binding.permissionId, binding.resourceId] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

const read = ns + 'permission.party_read';
const update = ns + 'permission.party_update';
const create = ns + 'permission.party_create';

test('the released definition carries the two first-party roles', () => {
  const model = released();
  assert.equal(model.languageVersion, 'v6');
  assert.deepEqual(
    (model as { staffRoles?: StaffRole[] }).staffRoles?.map((role) => [
      role.roleKey,
      role.manageStaff,
    ]),
    [
      ['admin', true],
      ['mechanic-driver', false],
    ],
  );
  for (const id of [read, update, create])
    assert.equal(permission(model, id).lifecycle, 'active');
});

test('two selected permissions exclude a third under either mapping', () => {
  const model = released();
  const before = JSON.stringify(model);
  const existing = structuredClone(
    (model as { staffRoles: StaffRole[] }).staffRoles,
  );
  const resource = permission(model, read).resource.targetId;
  assert.equal(permission(model, update).resource.targetId, resource);
  assert.equal(permission(model, create).resource.targetId, resource);

  for (const [selected, excluded] of [
    [[update, read], create],
    [[create, read], update],
  ] as const) {
    const result = proposed(
      proposeStaffRole(model, {
        roleKey: 'party-desk',
        label: 'Party desk',
        permissionIds: [...selected],
      }),
    );
    assert.deepEqual(result.role, {
      roleKey: 'party-desk',
      label: 'Party desk',
      applicationPermissions: [...selected].sort(),
      manageStaff: false,
    });
    // The existing roles are returned unchanged, in normalized order.
    assert.deepEqual(
      result.staffRoles.map((role) => role.roleKey),
      ['admin', 'mechanic-driver', 'party-desk'],
    );
    assert.deepEqual(
      result.staffRoles.filter((role) => role.roleKey !== 'party-desk'),
      existing,
    );

    const expected = [...selected].sort().map((id) => [id, resource] as const);
    const proposal = {
      ...release,
      normalizedDefinitionBytes: Buffer.from(
        JSON.stringify({ ...model, staffRoles: result.staffRoles }),
      ),
    };
    const grants = staffRoleGrants(proposal, result.role.roleKey)!.grants;
    const catalog = grants.filter(
      ([id]) => !id.startsWith('northstar.runtime:'),
    );
    assert.deepEqual(
      grants
        .filter(([id]) => id.startsWith('northstar.runtime:'))
        .map(([id]) => id),
      [
        'northstar.runtime:permission.legal-entity-read-scope',
        'northstar.runtime:permission.semantic-operation-boundary',
        'northstar.runtime:permission.semantic-query-boundary',
      ],
    );
    assert.equal(
      result.staffRoles.find((entry) => entry.roleKey === result.role.roleKey),
      result.role,
    );
    assert.ok(Object.isFrozen(result.role.applicationPermissions));
    const bindings = bindingPairs(model, result.role);
    assert.deepEqual(catalog, expected);
    assert.deepEqual(bindings, expected);
    for (const pairs of [catalog, bindings])
      assert.ok(
        !pairs.some(([id]) => id === excluded),
        `${excluded} leaked into the proposed role`,
      );
  }
  assert.equal(JSON.stringify(model), before, 'the definition was changed');
});

test('the released schema reads the proposed roles in normalized order', () => {
  const model = released();
  const result = proposed(
    proposeStaffRole(model, {
      roleKey: 'a-first',
      label: 'Counter',
      permissionIds: [update, read],
    }),
  );
  // Sorts before the first-party roles, as normalization orders them.
  assert.deepEqual(
    result.staffRoles.map((role) => role.roleKey),
    ['a-first', 'admin', 'mechanic-driver'],
  );
  const reparsed = parseNormalizedApplicationPackageJson(
    JSON.stringify({ ...model, staffRoles: result.staffRoles }),
  ) as { staffRoles: StaffRole[] };
  assert.deepEqual(reparsed.staffRoles, result.staffRoles);
});

test('refuses empty, repeated, unknown, inactive and non-ID selections', () => {
  const model = released();
  // The shipped application has no retired permission; one is retired here.
  const retired = model.permissions.find(
    (entry) => entry.lifecycle === 'active' && entry.permissionId !== read,
  )!;
  (retired as { lifecycle: string }).lifecycle = 'retired';
  const cases: [unknown, Record<string, unknown>][] = [
    [[], { reason: 'selection.empty' }],
    ['all', { reason: 'selection.notList' }],
    [undefined, { reason: 'selection.notList' }],
    [{ 0: read }, { reason: 'selection.notList' }],
    [[read, 7], { reason: 'selection.notId', index: 1 }],
    [[''], { reason: 'selection.notId', index: 0 }],
    [['all'], { reason: 'selection.unknown', permissionId: 'all' }],
    [
      [ns + 'permission.*'],
      { reason: 'selection.unknown', permissionId: ns + 'permission.*' },
    ],
    [
      [read, update, read],
      { reason: 'selection.repeated', permissionId: read },
    ],
    [
      [ns + 'permission.no_such'],
      { reason: 'selection.unknown', permissionId: ns + 'permission.no_such' },
    ],
    [
      [read, retired.permissionId],
      { reason: 'selection.inactive', permissionId: retired.permissionId },
    ],
  ];
  for (const [permissionIds, refusal] of cases)
    assert.deepEqual(
      proposeStaffRole(model, {
        roleKey: 'party-desk',
        label: 'Party desk',
        permissionIds,
      }),
      { status: 'refused', ...refusal },
      JSON.stringify(permissionIds),
    );
});

test('cannot select staff management or the runtime boundaries', () => {
  const model = released();
  for (const id of [
    'northstar.runtime:permission.staff_company_manage',
    'northstar.runtime:permission.semantic-operation-boundary',
    'northstar.runtime:permission.semantic-query-boundary',
    'northstar.runtime:permission.legal-entity-read-scope',
  ]) {
    assert.ok(!model.permissions.some((entry) => entry.permissionId === id));
    // Even if a runtime permission appears in the application list.
    const mixed = structuredClone(model);
    const entry = permission(mixed, read);
    Object.assign(entry, { permissionId: id });
    assert.deepEqual(
      proposeStaffRole(mixed, {
        roleKey: 'party-desk',
        label: 'Party desk',
        permissionIds: [update, id],
      }),
      { status: 'refused', reason: 'selection.unknown', permissionId: id },
    );
  }
});

test('refuses a role key or label that collides with an existing role', () => {
  const model = released();
  for (const [roleKey, label, refusal] of [
    ['admin', 'Party desk', { reason: 'role.keyTaken', roleKey: 'admin' }],
    [
      'mechanic-driver',
      'X',
      { reason: 'role.keyTaken', roleKey: 'mechanic-driver' },
    ],
    ['party-desk', 'Admin', { reason: 'role.labelTaken', label: 'Admin' }],
    [
      'party-desk',
      ' mechanic/DRIVER ',
      { reason: 'role.labelTaken', label: ' mechanic/DRIVER ' },
    ],
  ] as const)
    assert.deepEqual(
      proposeStaffRole(model, { roleKey, label, permissionIds: [read] }),
      { status: 'refused', ...refusal },
    );
});

test('the released schema refuses a bad key, label or a role over the cap', () => {
  const model = released();
  for (const [roleKey, label] of <[string, string][]>[
    ['Party desk', 'Party desk'],
    ['-desk', 'Party desk'],
    ['a'.repeat(65), 'Party desk'],
    ['party-desk', ''],
    ['party-desk', '    '],
  ]) {
    const result = proposeStaffRole(model, {
      roleKey,
      label,
      permissionIds: [read],
    });
    assert.equal(result.status, 'refused');
    assert.equal((result as { reason: string }).reason, 'role.invalid');
    assert.ok(
      (result as unknown as { issues: string[] }).issues.every((issue) =>
        issue.startsWith('staffRoles.'),
      ),
      JSON.stringify(result),
    );
  }

  const full = released() as Model & { staffRoles: StaffRole[] };
  for (let index = full.staffRoles.length; index < 32; index += 1)
    full.staffRoles.push({
      roleKey: `r${String(index).padStart(2, '0')}`,
      label: `Role ${index}`,
      applicationPermissions: [read],
      manageStaff: false,
    } as StaffRole);
  const over = proposeStaffRole(full, {
    roleKey: 'party-desk',
    label: 'Party desk',
    permissionIds: [read],
  });
  assert.equal((over as { reason?: string }).reason, 'role.invalid');
});

test('refuses a definition without a released role list or not in v6', () => {
  const model = released() as Model & { staffRoles?: StaffRole[] };
  delete model.staffRoles;
  assert.deepEqual(
    proposeStaffRole(model, {
      roleKey: 'party-desk',
      label: 'Party desk',
      permissionIds: [read],
    }),
    { status: 'refused', reason: 'definition.noStaffRoles' },
  );
  assert.deepEqual(
    proposeStaffRole(
      { ...released(), languageVersion: 'v5' } as unknown as Model,
      {
        roleKey: 'party-desk',
        label: 'Party desk',
        permissionIds: [read],
      },
    ),
    { status: 'refused', reason: 'definition.notV6' },
  );
});

// ROLE-PUBLISH-SIGNED-1: the generic Customize change and the signed-in
// composer that builds it. Both read the released application definition.
const authored = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Record<string, unknown>;
const saveRole = (applicationPermissions: string[], roleKey = 'count-desk') =>
  CustomizationPatchSchema.parse({
    kind: 'saveStaffRole',
    role: { roleKey, label: 'Count desk', applicationPermissions },
  });

test('a saved staff role may contain only permissions the definition declares', () => {
  const declared = applyCustomizationPatches(authored, [
    saveRole([
      ns + 'permission.inventory_transaction_read',
      ns + 'permission.inventory_transaction_create',
    ]),
  ]);
  assert.equal(declared.status, 'applied', JSON.stringify(declared));
  assert.deepEqual(
    (declared.status === 'applied'
      ? (declared.authored.staffRoles as StaffRole[])
      : []
    ).find((role) => role.roleKey === 'count-desk'),
    {
      roleKey: 'count-desk',
      label: 'Count desk',
      applicationPermissions: [
        ns + 'permission.inventory_transaction_create',
        ns + 'permission.inventory_transaction_read',
      ],
      manageStaff: false,
    },
  );
  for (const undeclared of [
    ns + 'permission.inventory_transaction_approve_all',
    'northstar.runtime:permission.staff_company_manage',
  ]) {
    const refused = applyCustomizationPatches(authored, [
      saveRole([ns + 'permission.inventory_transaction_read', undeclared]),
    ]);
    assert.equal(
      refused.status,
      'refused',
      'an undeclared permission was accepted: ' + undeclared,
    );
    assert.equal(
      refused.status === 'refused' && refused.code,
      'CUSTOMIZE_TARGET_NOT_FOUND',
    );
  }
  // Admin (all permissions, staff management) is never rewritten here.
  const admin = applyCustomizationPatches(authored, [
    saveRole([ns + 'permission.inventory_transaction_read'], 'admin'),
  ]);
  assert.equal(admin.status, 'refused');
});

test('the composer offers and accepts only declared permissions the author holds', () => {
  const model = released();
  const held = new Set([
    ns + 'permission.inventory_transaction_create',
    ns + 'permission.inventory_transaction_read',
    'northstar.runtime:permission.staff_company_manage',
  ]);
  assert.deepEqual(
    staffRoleChoices(model, held).map((choice) => choice.permissionId),
    [
      ns + 'permission.inventory_transaction_create',
      ns + 'permission.inventory_transaction_read',
    ],
  );
  const composed = composeStaffRole(model, held, {
    label: ' Stock count desk ',
    permissionIds: [
      ns + 'permission.inventory_transaction_read',
      ns + 'permission.inventory_transaction_create',
    ],
  });
  assert.equal(composed.status, 'proposed', JSON.stringify(composed));
  assert.deepEqual(composed.status === 'proposed' && composed.change, {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'stock-count-desk',
      label: 'Stock count desk',
      applicationPermissions: [
        ns + 'permission.inventory_transaction_create',
        ns + 'permission.inventory_transaction_read',
      ],
    },
  });
  const reason = (ids: string[], label = 'Desk') => {
    const result = composeStaffRole(model, held, {
      label,
      permissionIds: ids,
    });
    return result.status === 'refused' ? result.reason : result.status;
  };
  assert.equal(
    reason([ns + 'permission.inventory_transaction_update']),
    'selection.notDelegable',
  );
  assert.equal(
    reason([ns + 'permission.inventory_transaction_approve_all']),
    'selection.unknown',
  );
  assert.equal(
    reason(['northstar.runtime:permission.staff_company_manage']),
    'selection.unknown',
  );
  assert.equal(reason([]), 'selection.empty');
  assert.equal(
    reason([ns + 'permission.inventory_transaction_read'], 'Admin'),
    'role.notSelectable',
  );
  assert.equal(
    reason([ns + 'permission.inventory_transaction_read'], 'mechanic driver'),
    'proposed',
  );
});
