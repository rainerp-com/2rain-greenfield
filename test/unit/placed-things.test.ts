/**
 * BOOKS-PARTS-1: what of an engine's part is not placed is not in the release,
 * each thing by itself, on a design whose books pages are asked for.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  engineParts,
  registerEnginePart,
} from '../../packages/canonical-model/src/engine-parts.js';
import { asWhole } from '../../packages/compiler/src/unplaced.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { unplacedThings } from '../../packages/canonical-model/src/placed-things.js';
import { buttonEntry } from '../../packages/canonical-model/src/step-catalog.js';
import { shippedApplication } from '../helpers/design-in-use.js';
import { placeButtons } from '../helpers/as-saved.js';

const id = (kind: string, name: string) => `northstar.app:${kind}.${name}`;
/** The application without its Tasks on the company's page. */
const bare = (placedThings: readonly string[] = []) => {
  const design = shippedApplication();
  for (const surface of design.surfaces as Record<string, unknown>[])
    if (surface.surfaceId === id('surface', 'legal_entity_detail'))
      surface.composition = {
        ...(surface.composition as object),
        actions: [],
      };
  return { ...design, placedThings };
};

test('a design of before the parts has everything', () => {
  assert.equal(unplacedThings(shippedApplication()).size, 0);
});

test('without the books nothing of them is there: buttons, journals, statements', () => {
  const closed = unplacedThings(bare());
  for (const one of [
    id('operation', 'bookkeeping_bank_deposit'),
    id('operation', 'bookkeeping_draft_post'),
    id('operation', 'bookkeeping_draft_create'),
    id('operation', 'bookkeeping_draft_line_create'),
    id('surface', 'bookkeeping_draft_list'),
    id('surface', 'bookkeeping_draft_form'),
    id('surface', 'bookkeeping_draft_detail'),
    id('query', 'bookkeeping_draft_list'),
    id('query', 'bookkeeping_income_statement'),
  ])
    assert.ok(closed.has(one), one);
  for (const one of closed) assert.match(one, /\.bookkeeping_/u);
});

test('“Put account” alone brings neither journals nor statements', () => {
  const design = bare();
  placeButtons(['legal_entity', 'putAccount'])(design);
  const closed = unplacedThings(design);
  assert.ok(!closed.has(id('operation', 'bookkeeping_account_put')));
  assert.ok(closed.has(id('operation', 'bookkeeping_chart_setup')));
  assert.ok(closed.has(id('surface', 'bookkeeping_draft_list')));
  assert.ok(closed.has(id('query', 'bookkeeping_trial_balance')));
});

test('a page that is placed brings its form, its lines and its acts, and no statement', () => {
  const closed = unplacedThings(
    bare([id('surface', 'bookkeeping_draft_list')]),
  );
  assert.ok(![...closed].some((one) => one.includes('bookkeeping_draft')));
  assert.ok(closed.has(id('query', 'bookkeeping_balance_sheet')));
});

test('the parts name acts that are there, and what they need of another', () => {
  for (const { partId, acts = [], needs = [] } of engineParts())
    for (const act of [...acts, ...needs])
      assert.ok(buttonEntry(act), `${partId}: ${act}`);
  const part = {
    partId: 'made.up:part.kites',
    label: 'Kites',
    about: 'Kites that fly.',
    takenOff: ['They stay.'],
    clock: 'none' as const,
  };
  assert.throws(() => registerEnginePart(part), /has nothing in it/u);
  assert.throws(
    () => registerEnginePart({ ...part, acts: ['putAccount'] }),
    /of a part already/u,
  );
  assert.throws(
    () =>
      registerEnginePart({ ...part, acts: ['flyKite'], takenOff: ['gone'] }),
    /whole sentences/u,
  );
});

test('a release that kept what its design did not place is refused', () => {
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const closed = new Set(['a.b:operation.kept']);
  const of = (lifecycle: string) => ({
    operations: [
      { operationId: 'a.b:operation.kept', lifecycle },
      { operationId: 'a.b:operation.other', lifecycle: 'active' },
    ],
  });
  assert.equal(asWhole(family, of('active'), closed), null);
  assert.deepEqual(asWhole(family, of('retired'), closed), of('active'));
});
