/**
 * BUILT-IN-OUT-1: what the stock engine lists, in a company that has only the
 * application as it ships and documents of its own. What is free is offered
 * there, and every way its goods can move has a word under "What for".
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  MOVED_BY_ROLE,
  STOCK_FREE_SOURCE,
} from '../../packages/canonical-model/src/stock-sources.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { projectionPayload } from '../compiler/helpers.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { ownStockDesign } from '../helpers/own-stock-design.js';
import { withGoodsBack } from '../helpers/part-for-record-designs.js';

test('what is free is a source of the application as it ships', () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as unknown;
  assert.ok(engineCatalogue(shipped).sources.has(STOCK_FREE_SOURCE));
});

test('every role under which a company’s own documents move goods has a word', () => {
  const design = withGoodsBack(ownStockDesign());
  const compiled = compileRental(
    design as never,
    customPermissionBindings(design),
  );
  assert.ok(compiled.status === 'compiled');
  const roles = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  )
    .entities.find(({ entityId }) =>
      entityId.endsWith(':entity.inventory_movement'),
    )!
    .columns.find(({ canonicalFieldId }) =>
      canonicalFieldId?.endsWith(':field.inventory_movement_posting_role'),
    )!
    .fieldContract.enumOptionIds.map(
      (one) => one.split(':option.inventory_posting_role_')[1]!,
    );
  for (const own of ['receive', 'issue', 'send_back', 'take_back'])
    assert.ok(roles.includes(own), `${own} is not in this design`);
  assert.deepEqual(
    roles.filter((role) => !MOVED_BY_ROLE[role]),
    [],
    'goods move under a role that “What for” does not name',
  );
});
