import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import {
  TAX_CATALOG_BINDINGS,
  TAX_CATALOG_RESOURCE_ID,
} from '../../packages/postgres-provider/src/tax-catalog.js';

// TAX-2: the policy bindings name exactly the permissions the catalog and
// document-tax SQL check, on the one resource the SQL's tax_granted reads.
const sql = ['0072_tax_catalog.sql', '0081_document_tax.sql']
  .map((name) => readFileSync(`db/migrations/${name}`, 'utf8'))
  .join('\n');

test('every tax binding is a permission the SQL checks, on its resource', () => {
  assert.ok(
    sql.includes(
      `(g.permission_id, g.resource_id) = (permission, '${TAX_CATALOG_RESOURCE_ID}')`,
    ),
  );
  const checked = new Set(
    [...sql.matchAll(/'(northstar\.tax:permission\.[a-z_]+)'/gu)].map(
      (match) => match[1],
    ),
  );
  assert.deepEqual(
    [...TAX_CATALOG_BINDINGS.map((b) => b.permissionId)].sort(),
    [...checked].sort(),
  );
  for (const binding of TAX_CATALOG_BINDINGS)
    assert.equal(binding.resourceId, TAX_CATALOG_RESOURCE_ID);
});

test('the tax bindings register beside the runtime bindings without a duplicate', () => {
  assert.doesNotThrow(
    () =>
      new PostgresCurrentPolicyGateway(
        undefined as never,
        TAX_CATALOG_BINDINGS,
      ),
  );
});
