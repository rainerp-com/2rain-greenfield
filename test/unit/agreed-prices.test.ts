/**
 * EXT-FIELDS-1: which fields of a release show a price agreed with a
 * customer: the amount on the built-in record, and what the platform works
 * out or copies from it. Read from the projections a running release has, as
 * the gateways read them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { namesField } from '../../packages/canonical-model/src/item-costs.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { projectionBinding } from '../../packages/postgres-provider/src/serving-gateways.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { agreedPriceFieldIds } from '../../packages/runtime/src/agreed-prices.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  CUSTOMER_RATE,
  customerRateRelease,
  HOUR_AMOUNT,
  LIST_RATE,
  OWN_RATE,
  RATE_NUMBER,
  SHEET_RATE,
  SHEET_TOTAL,
  SOLD_AT,
  TOTAL_DUE,
} from '../helpers/customer-rate-fixture.js';

function viewOf(release: unknown): RequestRuntimeView {
  const { compiled } = parseCompiledApplication(release).application;
  const of = (family: string) => projectionBinding(compiled, family);
  return {
    projections: {
      operation: of(PROJECTION_FAMILY_IDS.operationCatalog),
      query: of(PROJECTION_FAMILY_IDS.queryCatalog),
      surface: of(PROJECTION_FAMILY_IDS.surfaceManifest),
    },
  } as unknown as RequestRuntimeView;
}

test('an agreed price is followed through formulas, stored totals and the button that copies it, and never onto an invoice', () => {
  const guarded = agreedPriceFieldIds(viewOf(customerRateRelease()));
  assert.ok(guarded.has(OWN_RATE));
  for (const copy of [CUSTOMER_RATE, SOLD_AT, SHEET_RATE, RATE_NUMBER])
    assert.ok(guarded.has(copy), `a formula gives the rate away: ${copy}`);
  assert.ok(guarded.has(HOUR_AMOUNT));
  assert.ok(guarded.has(SHEET_TOTAL), 'a stored total gives the rate away');
  assert.ok(guarded.has(TOTAL_DUE), 'a button gives the rate away');
  assert.ok(!guarded.has(LIST_RATE), 'the price list’s own rate is hidden');
  assert.deepEqual(
    [...guarded].filter((id) => id.includes('customer_bill')),
    [],
    'an invoice hides its own prices',
  );
});

test('a deferred price stays hidden through the last earlier copy and its calculations', () => {
  const entityId = 'northstar.app:entity.custom_row';
  const sourceEntityId = 'northstar.app:entity.party';
  const id = (key: string) => 'northstar.app:field.custom_row_' + key;
  const source = { queryType: 'get', lifecycle: 'active', sourceEntityId };
  const projections = {
    query: { payload: { queries: [source] } },
    operation: { payload: {} },
    surface: { payload: {} },
  };
  for (const count of [0, 1, 6, 7, 8, 80]) {
    const formerUnread = Array.from({ length: count }, (_, i) => ({
      entityId,
      fieldId: id(String(i)),
    }));
    const input = formerUnread.at(-1)?.fieldId ?? OWN_RATE;
    const copy = (fieldId: string, from: unknown) => ({
      fieldId,
      entityId,
      from,
      by: 'a calculation',
      prices: [],
    });
    const formerCopies = [
      ...formerUnread.map(({ fieldId }) => copy(fieldId, id('unused'))),
      copy(id('last'), id('via')),
      copy(id('via'), [id('first'), id('last')]),
      copy(id('longer'), input + '_other'),
      copy(id('words'), JSON.stringify([input])),
      copy(id('loop'), id('other')),
      copy(id('other'), id('loop')),
      {
        ...copy(id('first'), { nested: [{ fieldId: input }] }),
        prices: [{ entityId: sourceEntityId, fieldId: OWN_RATE }],
      },
    ];
    const guarded = agreedPriceFieldIds({
      projections,
      formerUnread,
      formerCopies,
    } as unknown as RequestRuntimeView);
    assert.ok(guarded.has(id('last')), 'a late calculation disclosed the rate');
    assert.ok(
      !guarded.has(id('words')) &&
        !guarded.has(id('longer')) &&
        !guarded.has(id('loop')),
      'a label or an unrelated calculation was hidden',
    );
    // Compare the exact order to the original runtime check.
    const direct = new Set([
      OWN_RATE,
      ...formerUnread.map((one) => one.fieldId),
    ]);
    for (let size = -1; size !== direct.size;) {
      size = direct.size;
      for (const { fieldId, from } of formerCopies)
        if (namesField(from, direct)) direct.add(fieldId);
    }
    assert.deepEqual([...guarded], [...direct]);
  }
});
