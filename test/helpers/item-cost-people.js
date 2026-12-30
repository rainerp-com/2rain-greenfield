"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.marginField = exports.costField = exports.ITEM = void 0;
exports.applicationShowingCosts = applicationShowingCosts;
exports.rolesOf = rolesOf;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const calculated_display_draft_js_1 = require("../../packages/customization/src/calculated-display-draft.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const ns = 'northstar.app';
exports.ITEM = '71000000-0000-4000-8000-000000000011';
exports.costField = `${ns}:field.item_standard_cost_cad`;
const priceField = `${ns}:field.item_price_cad`;
const valueType = { precision: 38, scale: 18, currency: 'CAD', unit: null };
const margin = (0, calculated_display_draft_js_1.calculatedDisplayDraft)({
    entityId: `${ns}:entity.item`,
    label: 'Item',
    recordSurfaceId: `${ns}:surface.item_detail`,
    fields: [
        { fieldId: priceField, label: 'Price (CAD)', valueType },
        { fieldId: exports.costField, label: 'Standard cost (CAD)', valueType },
    ],
    lists: [
        {
            surfaceId: `${ns}:surface.item_list`,
            label: 'Items',
            fields: [priceField, exports.costField],
        },
    ],
}, {
    label: 'Margin CAD',
    operator: 'subtract',
    leftFieldId: priceField,
    rightFieldId: exports.costField,
    listSurfaceId: `${ns}:surface.item_list`,
});
exports.marginField = margin.field.fieldId;
/** The app where the owner put the standard cost, and price less cost, on
 * the Items list through Customize. */
function applicationShowingCosts() {
    const result = (0, index_js_1.applyCustomizationPatches)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [
        {
            kind: 'arrangeLayout',
            surface: `${ns}:surface.item_list`,
            order: [
                `${ns}:field.item_sku`,
                `${ns}:field.item_name`,
                priceField,
                exports.costField,
            ],
        },
        margin,
    ].map((change) => index_js_1.CustomizationPatchSchema.parse(change)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return (0, line_totals_fixture_js_1.rentalApplication)(result.authored, result.permissionBindings);
}
/**
 * Gives a person exactly these roles and no other: each holds what the
 * person's roles held at the start, less `without`, in one company or (null)
 * in every company.
 */
async function rolesOf(pool, identity, principalId) {
    const at = [identity.tenantId, identity.environmentId];
    const first = await pool.query(`SELECT DISTINCT g.permission_id, g.resource_id
       FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_memberships m
         USING (tenant_id, environment_id, role_id)
      WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3
        AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [...at, principalId]);
    strict_1.default.ok(first.rows.length > 20);
    return async (...roles) => {
        await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
          AND revoked_at IS NULL`, [...at, principalId]);
        for (const { company, without = [], only } of roles) {
            const { rows } = await pool.query(`INSERT INTO platform.current_policy_roles
           (tenant_id, environment_id, role_id, role_key)
         VALUES ($1, $2, gen_random_uuid(), 'clerk-' || gen_random_uuid())
         RETURNING role_id`, [...at]);
            const role = rows[0].role_id;
            const local = (id) => id.slice(`${ns}:permission.`.length);
            const held = first.rows.filter(({ permission_id: id }) => only ? only.includes(local(id)) : !without.includes(local(id)));
            for (const id of only ?? without)
                strict_1.default.ok(first.rows.some((row) => local(row.permission_id) === id), id);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants
           (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, * FROM unnest($4::text[], $5::text[])`, [
                ...at,
                role,
                held.map((row) => row.permission_id),
                held.map((row) => row.resource_id),
            ]);
            await pool.query(`INSERT INTO platform.current_policy_memberships
           (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [...at, principalId, role, company]);
        }
    };
}
