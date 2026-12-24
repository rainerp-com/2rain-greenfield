// postgres-suite: postgres-214 (estimate 15 s)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// LABOUR-COST-1 part 1: the SQL resolver of published roles
// (north_star_internal.staff_selected_grants, redefined by migration 0216)
// never gives a permission declared given by name only to an "all"
// selection, gives it to a selection that names it, and resolves an unmarked
// release exactly as before. Its TypeScript mirror (the role guide's
// staffRoleGrants) derives byte-identical grants and role versions.

type Json = Record<string, unknown>;
type Grants = [string, string][];
const READ = 'northstar.app:permission.custom_example_read';
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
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
function definitionOf(chain: unknown[]): Json {
  const result = customization.applyCustomizationPatches(
    base,
    chain.map((input) => {
      const parsed = customization.parseCustomizationPatch(input);
      assert.equal(parsed.status, 'parsed');
      return (parsed as { patch: customization.CustomizationPatch }).patch;
    }),
  );
  assert.equal(result.status, 'applied');
  const authored = structuredClone((result as { authored: Json }).authored);
  (authored.staffRoles as Json[]).push({
    roleKey: 'pay-clerk',
    label: 'Pay clerk',
    applicationPermissions: [READ],
    manageStaff: false,
  });
  return normalizeApplicationPackage(authored) as unknown as Json;
}

test('staff_selected_grants keeps a by-name permission out of "all" and matches its TypeScript mirror', async () => {
  await withEphemeralPostgres('permission-by-name', async ({ pool }) => {
    const admin = await pool.connect();
    try {
      await runMigrations(admin, await loadMigrations('db/migrations'));
    } finally {
      admin.release();
    }
    const resolveGrants = async (
      definition: Json,
      selection: 'all' | string[],
      manage = false,
    ) =>
      (
        await pool.query<{ grants: Grants }>(
          'SELECT north_star_internal.staff_selected_grants($1::jsonb,$2::jsonb,$3) AS grants',
          [JSON.stringify(definition), JSON.stringify(selection), manage],
        )
      ).rows[0]!.grants;
    const marked = definitionOf([recordType, mark]);
    const plain = definitionOf([recordType]);
    const has = (grants: Grants) => grants.some(([p]) => p === READ);

    assert.equal(
      has(await resolveGrants(marked, 'all')),
      false,
      'an "all" role received a by-name permission',
    );
    assert.equal(has(await resolveGrants(marked, [READ])), true);
    // Absent means unchanged: unmarked, "all" holds it, and a naming
    // selection resolves the same either way.
    assert.equal(has(await resolveGrants(plain, 'all')), true);
    assert.deepEqual(
      await resolveGrants(marked, [READ]),
      await resolveGrants(plain, [READ]),
    );
    // "all" loses exactly the marked record type's permissions (owner
    // ruling 4: the mark covers the record type), nothing else.
    const markedAll = await resolveGrants(marked, 'all');
    const plainAll = await resolveGrants(plain, 'all');
    const family = new Set(
      (marked.permissions as Json[])
        .filter((p) => p.byNameOnly === true)
        .map((p) => String(p.permissionId)),
    );
    assert.ok(family.has(READ) && family.size >= 5, [...family].join(', '));
    for (const id of family)
      assert.ok(
        id.startsWith('northstar.app:permission.custom_example_'),
        `the mark reached ${id}`,
      );
    assert.deepEqual(
      plainAll.filter(([p]) => !family.has(p)),
      markedAll,
    );

    // The TypeScript mirror derives the same grants for each role.
    const release = {
      normalizedDefinitionBytes: new TextEncoder().encode(
        JSON.stringify(marked),
      ),
    } as never;
    for (const [roleKey, selection, manage] of [
      ['admin', 'all', true],
      ['pay-clerk', [READ], false],
    ] as const) {
      const mirror = customization.staffRoleGrants(release, roleKey)!;
      assert.deepEqual(
        mirror.grants,
        await resolveGrants(marked, selection as 'all' | string[], manage),
        `${roleKey}: the TypeScript mirror disagrees with SQL`,
      );
    }
  });
});
