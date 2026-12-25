/**
 * HISTORY-1 test fixture (rule 17: a test case only): an order with a price in
 * its own currency and lines, a second type nobody asked the list for, and the
 * built-in items, whose page lists its changes too.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { rentalApplication } from './line-totals-fixture.js';

type Json = Record<string, unknown>;
export const NS = 'northstar.app';
export const ORDER = `${NS}:entity.custom_order`;
export const LINES = `${NS}:entity.custom_order_lines`;
export const PLAIN = `${NS}:entity.custom_plain`;
export const ITEM_TYPE = `${NS}:entity.item`;
const stored = { kind: 'stored', fieldLabel: 'Currency' };

export const orderTypes = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Price', type: 'money', currency: stored },
    ],
  },
  {
    kind: 'addLineTable',
    entity: ORDER,
    label: 'Lines',
    fields: [
      { label: 'Item', type: 'text' },
      { label: 'Quantity', type: 'decimal', scale: 2 },
      { label: 'Unit price', type: 'money', currency: stored },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Plain',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
];
export const shows = (entity: string, show = true): Json => ({
  kind: 'declareChangeHistory',
  entity,
  show,
});
export const baseAuthored = () =>
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Json;
export function applyChain(chain: readonly Json[], from = baseAuthored()) {
  return applyCustomizationPatches(
    from,
    chain.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
}
export function authoredWith(chain: readonly Json[]): Json {
  const applied = applyChain(chain);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Json;
}
/** The compiled application, ready to install. */
export function historyRelease(
  chain = [...orderTypes(), shows(ORDER), shows(ITEM_TYPE)],
) {
  const authored = authoredWith(chain);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}
