/**
 * PRICES-HOME-1 without a database: the price finder and the customer's page
 * are declared by the catalog and the customer, so the application, which
 * has no orders of its own, has both.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalAuthoredProjection,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
} from '../../packages/customization/src/index.js';
import { shippedApplication } from '../helpers/design-in-use.js';
import { compileRental } from '../helpers/line-totals-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const without = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
/** A wholesaler's order sheet and a workshop's parts sheet. */
const sheet = (label: string, lines: string, quantityLabel: string) =>
  CustomizationPatchSchema.parse({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
    pricedLines: { label: lines, quantityLabel },
  });
const SHEETS = [
  sheet('Trade orders', 'Goods', 'Cases'),
  sheet('Parts sheets', 'Parts', 'Count'),
];
const applied = (app: Row) => {
  const result = applyCustomizationPatches(app, SHEETS, undefined, true);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as unknown as { authored: Row }).authored;
};
const query = (app: Row, name: string) =>
  (app.queries as Row[]).find((q) => q.queryId === `${NS}query.${name}`);

test('PRICES-HOME-1: a priced line needs no order of the application’s own', () => {
  const app = applied(without);
  assert.equal((app.resolvedValues as unknown[]).length, 2);
  // The customer of either is picked by the role of a customer: a party that
  // is only a supplier is refused, and no customer's price is found for it.
  // Read from the source of the application, where a fault would be made.
  const made = applied(shippedApplication());
  for (const local of ['trade_orders', 'parts_sheets']) {
    const form = (made.surfaces as Row[]).find(
      (one) => one.surfaceId === `${NS}surface.custom_${local}_form`,
    )!.documentEditor as {
      headerFields: { fieldId: string; reference?: { eligibility: unknown } }[];
    };
    const customer = form.headerFields.find(
      ({ fieldId }) => fieldId === `${NS}field.custom_${local}_customer`,
    );
    assert.deepEqual(
      customer?.reference?.eligibility,
      {
        queryId: `${NS}query.party_role_list`,
        relationId: `${NS}relation.party_role_party`,
        filters: [
          {
            fieldId: `${NS}field.party_role_kind`,
            value: `${NS}option.customer`,
          },
          {
            fieldId: `${NS}field.party_role_status`,
            value: `${NS}option.active`,
          },
        ],
      },
      `the customer of ${local} is not picked by the role of a customer`,
    );
  }
  const compiled = compileRental(app as never, customPermissionBindings(app));
  assert.equal(
    compiled.status,
    'compiled',
    compiled.status === 'compiled' ? '' : JSON.stringify(compiled.diagnostics),
  );
});

test('PRICES-HOME-1: a catalog that lacks a part of the finder prices no line', () => {
  for (const [name, key, id] of [
    ['fields', 'fieldId', 'field.price_list_entry_valid_from'],
    ['queries', 'queryId', 'query.price_list_assignment_list'],
    ['relations', 'relationId', 'relation.price_list_entry_price_list'],
    ['fields', 'fieldId', 'field.legal_entity_lists_only'],
  ] as const) {
    const app = {
      ...without,
      [name]: (without[name] as Row[]).filter((row) => row[key] !== NS + id),
    };
    const result = applyCustomizationPatches(app, SHEETS, undefined, true);
    assert.equal(result.status, 'unsupported', id);
    assert.match(
      JSON.stringify(result),
      /one supplied catalog with dated prices/u,
    );
  }
  const { catalogPricing, ...unsaid } = without;
  assert.ok(catalogPricing);
  assert.equal(
    applyCustomizationPatches(unsaid, SHEETS, undefined, true).status,
    'unsupported',
    'prices were guessed from the lists that are there',
  );
  // A declaration that names what is not there never becomes a release.
  const wrong = JSON.parse(
    JSON.stringify(without).replace(
      '"fromFieldId":"northstar.app:field.price_list_entry_valid_from"',
      '"fromFieldId":"northstar.app:field.price_list_entry_not_there"',
    ),
  ) as Row;
  const compiled = compileRental(
    wrong as never,
    customPermissionBindings(wrong),
  );
  assert.equal(compiled.status, 'failed');
  assert.match(JSON.stringify(compiled), /catalogPricing/u);
});

test('PRICES-HOME-1: a stored release says how its catalog prices, to the next change', () => {
  const read = canonicalAuthoredProjection(
    normalizeApplicationPackage(applied(without) as never),
  ) as unknown as Row;
  assert.deepEqual(read.catalogPricing, without.catalogPricing);
  const next = applyCustomizationPatches(
    read,
    [sheet('Repair sheets', 'Parts', 'Count')],
    undefined,
    true,
  );
  assert.equal(next.status, 'applied', JSON.stringify(next));
});

test('PRICES-HOME-1: an owner’s own priced type is never the source of another', () => {
  // Its own declaration stands there; the second still takes the catalog's.
  const [first, second] = SHEETS;
  const one = applyCustomizationPatches(without, [first!], undefined, true);
  assert.equal(one.status, 'applied');
  const app = structuredClone(
    (one as unknown as { authored: Row }).authored,
  ) as { resolvedValues: { selectionPolicy: Row }[] } & Row;
  app.resolvedValues[0]!.selectionPolicy.maximumReductionPercent = 20;
  const two = applyCustomizationPatches(app, [second!], undefined, true);
  assert.equal(two.status, 'applied', JSON.stringify(two));
  const rules = (two as unknown as { authored: typeof app }).authored
    .resolvedValues;
  assert.deepEqual(
    rules.map((r) => r.selectionPolicy.maximumReductionPercent),
    [20, 0],
  );
});

test('PRICES-HOME-1: the customer’s page is there without the sales module and names nothing of it', () => {
  const read = (app: Row) =>
    Object.keys(
      (
        query(app, 'party_credit_get')?.readModel as
          { queries: Row } | undefined
      )?.queries ?? {},
    );
  assert.deepEqual(read(without), ['companies']);
  const page = (app: Row) =>
    (app.surfaces as Row[]).find(
      (s) => s.surfaceId === `${NS}surface.party_detail`,
    ) as { dataSource: Row; composition: { fields: Row[] } };
  assert.equal(
    page(without).dataSource.targetId,
    `${NS}query.party_credit_get`,
  );
});
