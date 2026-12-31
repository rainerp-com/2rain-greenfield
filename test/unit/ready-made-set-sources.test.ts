/**
 * BUILT-IN-OUT-1: what the engines tell every block (search over everything,
 * reports from the books and from stock, open bills, what is owed) is told in a
 * company that has the ready-made set of orders, arrivals and bills, which is
 * its own records and nothing else. The frozen design of before is only what it
 * is compared with: nothing it was told may be missing.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/index.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import { billPriceDesign } from '../helpers/bill-price-design.js';

const read = (path: string) =>
  JSON.parse(readFileSync(path, 'utf8')) as unknown;
const before = read('test/fixtures/orders-design/app.authored.json');
const shipped = read('apps/web/release/app.authored.json');
const engineButtons = (design: unknown) =>
  new Set(
    allPopupOptions(design as never).flatMap(({ engine }) =>
      engine ? [engine.kind] : [],
    ),
  );

/** CARD-1: they stand on a type with a link to a person. The design ships without
 * one now, so there they come with the first a company makes; a set has some. */
const NEED_A_LINK_TO_A_PERSON = ['sayHolder', 'unsayHolder'];
/** HAND-SCREENS-1: told on what stock is kept for. The design ships without any
 * such record; an order of the set is one. */
const NEEDS_WHAT_STOCK_IS_KEPT_FOR = ['northstar.numbers:source.kept_on_hold'];

test('no engine source and no engine button went with the built-in orders', () => {
  const was = [...engineCatalogue(before).sources.keys()];
  assert.ok(was.length > 5);
  const wasButtons = [...engineButtons(before)];
  assert.ok(wasButtons.length > 1);
  for (const [name, design] of [
    ['as it ships', shipped],
    ['with the ready-made set', billPriceDesign()],
  ] as const) {
    const now = engineCatalogue(design);
    assert.deepEqual(now.problems, [], name);
    assert.deepEqual(
      was.filter((id) => !now.sources.has(id)),
      design === shipped ? NEEDS_WHAT_STOCK_IS_KEPT_FOR : [],
      `${name}: an engine tells less than before`,
    );
    const buttons = engineButtons(design);
    assert.deepEqual(
      wasButtons.filter((kind) => !buttons.has(kind)),
      design === shipped ? NEED_A_LINK_TO_A_PERSON : [],
      `${name}: an engine offers less than before`,
    );
  }
});

test('the open bills, what is owed and what a bill was made from are told of the ready-made set', () => {
  const { sources } = engineCatalogue(billPriceDesign());
  for (const id of [
    'northstar.documents:source.open',
    'northstar.origin:source.raised_from',
    'northstar.outstanding:source.taken_and_owed',
    'northstar.outstanding:source.credit_expected',
    'northstar.costing:source.invoiced',
  ])
    assert.ok(sources.has(id), id);
});
