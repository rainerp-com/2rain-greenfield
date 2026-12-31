import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Pool } from 'pg';
import { calculatedDisplayDraft } from '../../packages/customization/src/calculated-display-draft.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { rentalApplication } from './line-totals-fixture.js';

const ns = 'northstar.app';
export const ITEM = '71000000-0000-4000-8000-000000000011';
export const costField = `${ns}:field.item_standard_cost_cad`;
const priceField = `${ns}:field.item_price_cad`;
const valueType = { precision: 38, scale: 18, currency: 'CAD', unit: null };

const margin = calculatedDisplayDraft(
  {
    entityId: `${ns}:entity.item`,
    label: 'Item',
    recordSurfaceId: `${ns}:surface.item_detail`,
    fields: [
      { fieldId: priceField, label: 'Price (CAD)', valueType },
      { fieldId: costField, label: 'Standard cost (CAD)', valueType },
    ],
    lists: [
      {
        surfaceId: `${ns}:surface.item_list`,
        label: 'Items',
        fields: [priceField, costField],
      },
    ],
  },
  {
    label: 'Margin CAD',
    operator: 'subtract',
    leftFieldId: priceField,
    rightFieldId: costField,
    listSurfaceId: `${ns}:surface.item_list`,
  },
);
export const marginField = margin.field.fieldId;

/** The app where the owner put the standard cost, and price less cost, on
 * the Items list through Customize. */
export function applicationShowingCosts() {
  const result = applyCustomizationPatches(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    [
      {
        kind: 'arrangeLayout',
        surface: `${ns}:surface.item_list`,
        order: [
          `${ns}:field.item_sku`,
          `${ns}:field.item_name`,
          priceField,
          costField,
        ],
      },
      margin,
    ].map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return rentalApplication(result.authored, result.permissionBindings);
}

/**
 * Gives a person exactly these roles and no other: each holds what the
 * person's roles held at the start, less `without`, in one company or (null)
 * in every company.
 */
export async function rolesOf(
  pool: Pool,
  identity: { readonly tenantId: string; readonly environmentId: string },
  principalId: string,
) {
  const at = [identity.tenantId, identity.environmentId] as const;
  const first = await pool.query<{
    permission_id: string;
    resource_id: string;
  }>(
    `SELECT DISTINCT g.permission_id, g.resource_id
       FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_memberships m
         USING (tenant_id, environment_id, role_id)
      WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3
        AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
    [...at, principalId],
  );
  assert.ok(first.rows.length > 20);
  return async (
    ...roles: readonly {
      readonly company: string | null;
      readonly without?: readonly string[];
      readonly only?: readonly string[];
    }[]
  ) => {
    // At once, as the program does it: in between, a worker that looks would
    // see somebody without any role, who has left.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
          AND revoked_at IS NULL`,
        [...at, principalId],
      );
      for (const { company, without = [], only } of roles) {
        const { rows } = await client.query<{ role_id: string }>(
          `INSERT INTO platform.current_policy_roles
           (tenant_id, environment_id, role_id, role_key)
         VALUES ($1, $2, gen_random_uuid(), 'clerk-' || gen_random_uuid())
         RETURNING role_id`,
          [...at],
        );
        const role = rows[0]!.role_id;
        const local = (id: string) => id.slice(`${ns}:permission.`.length);
        const held = first.rows.filter(({ permission_id: id }) =>
          only ? only.includes(local(id)) : !without.includes(local(id)),
        );
        for (const id of only ?? without)
          assert.ok(
            first.rows.some((row) => local(row.permission_id) === id),
            id,
          );
        await client.query(
          `INSERT INTO platform.current_policy_permission_grants
           (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, * FROM unnest($4::text[], $5::text[])`,
          [
            ...at,
            role,
            held.map((row) => row.permission_id),
            held.map((row) => row.resource_id),
          ],
        );
        await client.query(
          `INSERT INTO platform.current_policy_memberships
           (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`,
          [...at, principalId, role, company],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
}
