"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-183 (estimate 7 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const READ = 'northstar.app:permission.custom_example_read';
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const recordType = {
    kind: 'addRecordType',
    label: 'Example',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
};
const mark = {
    kind: 'declarePermissionByName',
    permission: READ,
    mark: 'byName',
};
function definitionOf(chain) {
    const result = customization.applyCustomizationPatches(base, chain.map((input) => {
        const parsed = customization.parseCustomizationPatch(input);
        strict_1.default.equal(parsed.status, 'parsed');
        return parsed.patch;
    }));
    strict_1.default.equal(result.status, 'applied');
    const authored = structuredClone(result.authored);
    authored.staffRoles.push({
        roleKey: 'pay-clerk',
        label: 'Pay clerk',
        applicationPermissions: [READ],
        manageStaff: false,
    });
    return (0, index_js_1.normalizeApplicationPackage)(authored);
}
(0, node_test_1.default)('staff_selected_grants keeps a by-name permission out of "all" and matches its TypeScript mirror', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('permission-by-name', async ({ pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            admin.release();
        }
        const resolveGrants = async (definition, selection, manage = false) => (await pool.query('SELECT north_star_internal.staff_selected_grants($1::jsonb,$2::jsonb,$3) AS grants', [JSON.stringify(definition), JSON.stringify(selection), manage])).rows[0].grants;
        const marked = definitionOf([recordType, mark]);
        const plain = definitionOf([recordType]);
        const has = (grants) => grants.some(([p]) => p === READ);
        strict_1.default.equal(has(await resolveGrants(marked, 'all')), false, 'an "all" role received a by-name permission');
        strict_1.default.equal(has(await resolveGrants(marked, [READ])), true);
        // Absent means unchanged: unmarked, "all" holds it, and a naming
        // selection resolves the same either way.
        strict_1.default.equal(has(await resolveGrants(plain, 'all')), true);
        strict_1.default.deepEqual(await resolveGrants(marked, [READ]), await resolveGrants(plain, [READ]));
        // "all" loses exactly the marked record type's permissions (owner
        // ruling 4: the mark covers the record type), nothing else.
        const markedAll = await resolveGrants(marked, 'all');
        const plainAll = await resolveGrants(plain, 'all');
        const family = new Set(marked.permissions
            .filter((p) => p.byNameOnly === true)
            .map((p) => String(p.permissionId)));
        strict_1.default.ok(family.has(READ) && family.size >= 5, [...family].join(', '));
        for (const id of family)
            strict_1.default.ok(id.startsWith('northstar.app:permission.custom_example_'), `the mark reached ${id}`);
        strict_1.default.deepEqual(plainAll.filter(([p]) => !family.has(p)), markedAll);
        // The TypeScript mirror derives the same grants for each role.
        const release = {
            normalizedDefinitionBytes: new TextEncoder().encode(JSON.stringify(marked)),
        };
        for (const [roleKey, selection, manage] of [
            ['admin', 'all', true],
            ['pay-clerk', [READ], false],
        ]) {
            const mirror = customization.staffRoleGrants(release, roleKey);
            strict_1.default.deepEqual(mirror.grants, await resolveGrants(marked, selection, manage), `${roleKey}: the TypeScript mirror disagrees with SQL`);
        }
    });
});
