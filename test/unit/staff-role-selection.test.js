"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-ROLE-SELECTION-1: proposing one additional staff role from an
 * owner's explicit selection of published permissions. The definition is the
 * actual released application definition (`apps/web/release`), decoded the
 * way the runtime reads it; nothing here is a supplied catalog.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const learn_guide_js_1 = require("../../packages/customization/src/learn-guide.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const staff_role_selection_js_1 = require("../../packages/customization/src/staff-role-selection.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const ns = 'northstar.app:';
const release = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).applications.at(-1);
const releasedBytes = release.normalizedDefinitionBytes;
/** A private copy: the parser caches and shares its result. */
function released() {
    return structuredClone((0, index_js_1.parseNormalizedApplicationPackageJson)(releasedBytes));
}
function permission(model, id) {
    const found = model.permissions.find((entry) => entry.permissionId === id);
    strict_1.default.ok(found, `the release has no ${id}`);
    return found;
}
function proposed(result) {
    strict_1.default.equal(result.status, 'proposed', JSON.stringify(result).slice(0, 400));
    return result;
}
/** The same role read through the runtime's current-policy bindings. */
function bindingPairs(model, role) {
    const listed = new Set(role.applicationPermissions === 'all' ? [] : role.applicationPermissions);
    return (0, current_policy_js_1.currentPolicyBindingsFromPermissions)(model.permissions.filter((entry) => entry.lifecycle === 'active' && listed.has(entry.permissionId)))
        .map((binding) => [binding.permissionId, binding.resourceId])
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
const read = ns + 'permission.party_read';
const update = ns + 'permission.party_update';
const create = ns + 'permission.party_create';
(0, node_test_1.default)('the released definition carries the two first-party roles', () => {
    const model = released();
    strict_1.default.equal(model.languageVersion, 'v6');
    strict_1.default.deepEqual(model.staffRoles?.map((role) => [
        role.roleKey,
        role.manageStaff,
    ]), [
        ['admin', true],
        ['mechanic-driver', false],
    ]);
    for (const id of [read, update, create])
        strict_1.default.equal(permission(model, id).lifecycle, 'active');
});
(0, node_test_1.default)('two selected permissions exclude a third under either mapping', () => {
    const model = released();
    const before = JSON.stringify(model);
    const existing = structuredClone(model.staffRoles);
    const resource = permission(model, read).resource.targetId;
    strict_1.default.equal(permission(model, update).resource.targetId, resource);
    strict_1.default.equal(permission(model, create).resource.targetId, resource);
    for (const [selected, excluded] of [
        [[update, read], create],
        [[create, read], update],
    ]) {
        const result = proposed((0, staff_role_selection_js_1.proposeStaffRole)(model, {
            roleKey: 'party-desk',
            label: 'Party desk',
            permissionIds: [...selected],
        }));
        strict_1.default.deepEqual(result.role, {
            roleKey: 'party-desk',
            label: 'Party desk',
            applicationPermissions: [...selected].sort(),
            manageStaff: false,
        });
        // The existing roles are returned unchanged, in normalized order.
        strict_1.default.deepEqual(result.staffRoles.map((role) => role.roleKey), ['admin', 'mechanic-driver', 'party-desk']);
        strict_1.default.deepEqual(result.staffRoles.filter((role) => role.roleKey !== 'party-desk'), existing);
        const expected = [...selected].sort().map((id) => [id, resource]);
        const proposal = {
            ...release,
            normalizedDefinitionBytes: Buffer.from(JSON.stringify({ ...model, staffRoles: result.staffRoles })),
        };
        const grants = (0, learn_guide_js_1.staffRoleGrants)(proposal, result.role.roleKey).grants;
        const catalog = grants.filter(([id]) => !id.startsWith('northstar.runtime:'));
        strict_1.default.deepEqual(grants
            .filter(([id]) => id.startsWith('northstar.runtime:'))
            .map(([id]) => id), [
            'northstar.runtime:permission.legal-entity-read-scope',
            'northstar.runtime:permission.semantic-operation-boundary',
            'northstar.runtime:permission.semantic-query-boundary',
        ]);
        strict_1.default.equal(result.staffRoles.find((entry) => entry.roleKey === result.role.roleKey), result.role);
        strict_1.default.ok(Object.isFrozen(result.role.applicationPermissions));
        const bindings = bindingPairs(model, result.role);
        strict_1.default.deepEqual(catalog, expected);
        strict_1.default.deepEqual(bindings, expected);
        for (const pairs of [catalog, bindings])
            strict_1.default.ok(!pairs.some(([id]) => id === excluded), `${excluded} leaked into the proposed role`);
    }
    strict_1.default.equal(JSON.stringify(model), before, 'the definition was changed');
});
(0, node_test_1.default)('the released schema reads the proposed roles in normalized order', () => {
    const model = released();
    const result = proposed((0, staff_role_selection_js_1.proposeStaffRole)(model, {
        roleKey: 'a-first',
        label: 'Counter',
        permissionIds: [update, read],
    }));
    // Sorts before the first-party roles, as normalization orders them.
    strict_1.default.deepEqual(result.staffRoles.map((role) => role.roleKey), ['a-first', 'admin', 'mechanic-driver']);
    const reparsed = (0, index_js_1.parseNormalizedApplicationPackageJson)(JSON.stringify({ ...model, staffRoles: result.staffRoles }));
    strict_1.default.deepEqual(reparsed.staffRoles, result.staffRoles);
});
(0, node_test_1.default)('refuses empty, repeated, unknown, inactive and non-ID selections', () => {
    const model = released();
    // The shipped application has no retired permission; one is retired here.
    const retired = model.permissions.find((entry) => entry.lifecycle === 'active' && entry.permissionId !== read);
    retired.lifecycle = 'retired';
    const cases = [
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
        strict_1.default.deepEqual((0, staff_role_selection_js_1.proposeStaffRole)(model, {
            roleKey: 'party-desk',
            label: 'Party desk',
            permissionIds,
        }), { status: 'refused', ...refusal }, JSON.stringify(permissionIds));
});
(0, node_test_1.default)('cannot select staff management or the runtime boundaries', () => {
    const model = released();
    for (const id of [
        'northstar.runtime:permission.staff_company_manage',
        'northstar.runtime:permission.semantic-operation-boundary',
        'northstar.runtime:permission.semantic-query-boundary',
        'northstar.runtime:permission.legal-entity-read-scope',
    ]) {
        strict_1.default.ok(!model.permissions.some((entry) => entry.permissionId === id));
        // Even if a runtime permission appears in the application list.
        const mixed = structuredClone(model);
        const entry = permission(mixed, read);
        Object.assign(entry, { permissionId: id });
        strict_1.default.deepEqual((0, staff_role_selection_js_1.proposeStaffRole)(mixed, {
            roleKey: 'party-desk',
            label: 'Party desk',
            permissionIds: [update, id],
        }), { status: 'refused', reason: 'selection.unknown', permissionId: id });
    }
});
(0, node_test_1.default)('refuses a role key or label that collides with an existing role', () => {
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
    ])
        strict_1.default.deepEqual((0, staff_role_selection_js_1.proposeStaffRole)(model, { roleKey, label, permissionIds: [read] }), { status: 'refused', ...refusal });
});
(0, node_test_1.default)('the released schema refuses a bad key, label or a role over the cap', () => {
    const model = released();
    for (const [roleKey, label] of [
        ['Party desk', 'Party desk'],
        ['-desk', 'Party desk'],
        ['a'.repeat(65), 'Party desk'],
        ['party-desk', ''],
        ['party-desk', '    '],
    ]) {
        const result = (0, staff_role_selection_js_1.proposeStaffRole)(model, {
            roleKey,
            label,
            permissionIds: [read],
        });
        strict_1.default.equal(result.status, 'refused');
        strict_1.default.equal(result.reason, 'role.invalid');
        strict_1.default.ok(result.issues.every((issue) => issue.startsWith('staffRoles.')), JSON.stringify(result));
    }
    const full = released();
    for (let index = full.staffRoles.length; index < 32; index += 1)
        full.staffRoles.push({
            roleKey: `r${String(index).padStart(2, '0')}`,
            label: `Role ${index}`,
            applicationPermissions: [read],
            manageStaff: false,
        });
    const over = (0, staff_role_selection_js_1.proposeStaffRole)(full, {
        roleKey: 'party-desk',
        label: 'Party desk',
        permissionIds: [read],
    });
    strict_1.default.equal(over.reason, 'role.invalid');
});
(0, node_test_1.default)('refuses a definition without a released role list or not in v6', () => {
    const model = released();
    delete model.staffRoles;
    strict_1.default.deepEqual((0, staff_role_selection_js_1.proposeStaffRole)(model, {
        roleKey: 'party-desk',
        label: 'Party desk',
        permissionIds: [read],
    }), { status: 'refused', reason: 'definition.noStaffRoles' });
    strict_1.default.deepEqual((0, staff_role_selection_js_1.proposeStaffRole)({ ...released(), languageVersion: 'v5' }, {
        roleKey: 'party-desk',
        label: 'Party desk',
        permissionIds: [read],
    }), { status: 'refused', reason: 'definition.notV6' });
});
// ROLE-PUBLISH-SIGNED-1: the generic Customize change and the signed-in
// composer that builds it. Both read the released application definition.
const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const saveRole = (applicationPermissions, roleKey = 'count-desk') => patch_js_1.CustomizationPatchSchema.parse({
    kind: 'saveStaffRole',
    role: { roleKey, label: 'Count desk', applicationPermissions },
});
(0, node_test_1.default)('a saved staff role may contain only permissions the definition declares', () => {
    const declared = (0, apply_js_1.applyCustomizationPatches)(authored, [
        saveRole([
            ns + 'permission.inventory_transaction_read',
            ns + 'permission.inventory_transaction_create',
        ]),
    ]);
    strict_1.default.equal(declared.status, 'applied', JSON.stringify(declared));
    strict_1.default.deepEqual((declared.status === 'applied'
        ? declared.authored.staffRoles
        : []).find((role) => role.roleKey === 'count-desk'), {
        roleKey: 'count-desk',
        label: 'Count desk',
        applicationPermissions: [
            ns + 'permission.inventory_transaction_create',
            ns + 'permission.inventory_transaction_read',
        ],
        manageStaff: false,
    });
    for (const undeclared of [
        ns + 'permission.inventory_transaction_approve_all',
        'northstar.runtime:permission.staff_company_manage',
    ]) {
        const refused = (0, apply_js_1.applyCustomizationPatches)(authored, [
            saveRole([ns + 'permission.inventory_transaction_read', undeclared]),
        ]);
        strict_1.default.equal(refused.status, 'refused', 'an undeclared permission was accepted: ' + undeclared);
        strict_1.default.equal(refused.status === 'refused' && refused.code, 'CUSTOMIZE_TARGET_NOT_FOUND');
    }
    // Admin (all permissions, staff management) is never rewritten here.
    const admin = (0, apply_js_1.applyCustomizationPatches)(authored, [
        saveRole([ns + 'permission.inventory_transaction_read'], 'admin'),
    ]);
    strict_1.default.equal(admin.status, 'refused');
});
(0, node_test_1.default)('the composer offers and accepts only declared permissions the author holds', () => {
    const model = released();
    const held = new Set([
        ns + 'permission.inventory_transaction_create',
        ns + 'permission.inventory_transaction_read',
        'northstar.runtime:permission.staff_company_manage',
    ]);
    strict_1.default.deepEqual((0, staff_role_selection_js_1.staffRoleChoices)(model, held).map((choice) => choice.permissionId), [
        ns + 'permission.inventory_transaction_create',
        ns + 'permission.inventory_transaction_read',
    ]);
    const composed = (0, staff_role_selection_js_1.composeStaffRole)(model, held, {
        label: ' Stock count desk ',
        permissionIds: [
            ns + 'permission.inventory_transaction_read',
            ns + 'permission.inventory_transaction_create',
        ],
    });
    strict_1.default.equal(composed.status, 'proposed', JSON.stringify(composed));
    strict_1.default.deepEqual(composed.status === 'proposed' && composed.change, {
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
    const reason = (ids, label = 'Desk') => {
        const result = (0, staff_role_selection_js_1.composeStaffRole)(model, held, {
            label,
            permissionIds: ids,
        });
        return result.status === 'refused' ? result.reason : result.status;
    };
    strict_1.default.equal(reason([ns + 'permission.inventory_transaction_update']), 'selection.notDelegable');
    strict_1.default.equal(reason([ns + 'permission.inventory_transaction_approve_all']), 'selection.unknown');
    strict_1.default.equal(reason(['northstar.runtime:permission.staff_company_manage']), 'selection.unknown');
    strict_1.default.equal(reason([]), 'selection.empty');
    strict_1.default.equal(reason([ns + 'permission.inventory_transaction_read'], 'Admin'), 'role.notSelectable');
    strict_1.default.equal(reason([ns + 'permission.inventory_transaction_read'], 'mechanic driver'), 'proposed');
});
