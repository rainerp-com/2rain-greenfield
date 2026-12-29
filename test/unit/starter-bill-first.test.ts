/**
 * BILL-FIRST-1: "The bill comes first" and "No orders" are more steps of the
 * starter, as data. A company takes them on purpose, gives them its own names,
 * and changes them afterwards; another business with other names for everything
 * takes the same steps.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { starterSections } from '../../apps/web/src/customize-starter.js';
import {
  builderStarter,
  customPermissionBindings,
  starterNames,
  type StarterDefinition,
} from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { changed } from '../helpers/part-for-record-designs.js';
import { REEDS } from '../helpers/starter-reeds.js';
import { company, takeAll } from '../helpers/starter-rounds.js';

const SHOP: StarterDefinition = DISTRIBUTION_STARTER;
const BASE = ['purchase-orders', 'goods-receipts', 'supplier-bills'];
const WAYS = ['supplier-papers', 'paper-once', 'bill-first', 'no-orders'];
type Company = ReturnType<typeof company>;
const ask = (starter: StarterDefinition, id: string, names = {}) => ({
  step: id,
  ...starterNames(starter.steps.find((step) => step.id === id)!),
  ...names,
});
/** The steps that make what is bought, and nothing else. */
const bought = (starter: StarterDefinition) => {
  const shop = company(starter);
  takeAll(
    shop,
    starter.steps.map(({ id }) => id).filter((id) => !BASE.includes(id)),
  );
  return shop;
};
const take = (shop: Company, ...asked: ReturnType<typeof ask>[]) => {
  const set = shop.draft(asked);
  assert.ok('change' in set, JSON.stringify(set));
  shop.put(set.change);
  return set.change;
};
/** What each action of the papers does, by its name. */
const lists = (shop: Company, papers: string) =>
  Object.fromEntries(
    (
      shop.design() as unknown as {
        stateMachines: {
          entity: { targetId: string };
          transitions: { label: string; linkedSteps?: unknown[] }[];
        }[];
      }
    ).stateMachines
      .find(({ entity }) => entity.targetId.endsWith(`.custom_${papers}`))!
      .transitions.flatMap(({ label, linkedSteps }) =>
        linkedSteps ? [[label, linkedSteps.length]] : [],
      ),
  );

for (const [what, starter, names, papers] of [
  ['under the starter’s own names', SHOP, {}, 'supplier_papers'],
  [
    'under names a person gives them',
    SHOP,
    { name: 'Letters from suppliers' },
    'letters_from_suppliers',
  ],
  ['in a business of other names', REEDS, {}, 'grower_letters'],
] as const)
  test(`both ways of buying, ${what}`, () => {
    const shop = bought(starter);
    // Offered, and taken for nobody.
    assert.equal(shop.state('supplier-papers'), 'open');
    assert.ok(!shop.ticked().some(({ id }) => WAYS.includes(id)));
    const named = ask(starter, 'supplier-papers', names);
    const set = shop.draft([named]);
    assert.ok('change' in set, JSON.stringify(set));
    // Saved and not approved yet, it is known as this step under this name.
    shop.changes.push({ patchId: 'saved', change: set.change, live: false });
    const saved = shop
      .progress()
      .steps.find(({ id }) => id === 'supplier-papers')!;
    assert.deepEqual([saved.state, saved.names.name], ['saved', named.name]);
    shop.changes.pop();
    shop.put(set.change);
    take(shop, ask(starter, 'bill-first'), ask(starter, 'no-orders'));
    take(shop, ask(starter, 'paper-once'));
    assert.deepEqual(
      WAYS.map((id) => shop.state(id)),
      WAYS.map(() => 'live'),
    );
    assert.deepEqual(lists(shop, papers), {
      'Book it': 9,
      'Book without an order': 7,
    });
    const compiled = compileRental(
      shop.design() as never,
      customPermissionBindings(shop.design()),
    );
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify('diagnostics' in compiled && compiled.diagnostics),
    );
  });

test('a taken name is refused, and a company may change what it took', () => {
  const shop = bought(REEDS);
  const taken = shop.draft([
    ask(REEDS, 'supplier-papers', { name: 'Reed carts' }),
  ]);
  assert.match('refusal' in taken ? taken.refusal : '', /already used/u);
  take(shop, ask(REEDS, 'supplier-papers'));
  take(shop, ask(REEDS, 'bill-first'));
  // The list ends at the drafted bill, for a company whose bills need a yes.
  const operation = (local: string) =>
    `northstar.app:operation.custom_${local}`;
  assert.ok(
    changed(shop.design(), {
      kind: 'addLinkedStep',
      entity: 'northstar.app:entity.custom_grower_letters',
      action: 'Book it',
      operation: operation('grower_notes_action_issue'),
      madeBy: operation('reed_carts_grower_notes_generate'),
      remove: true,
    }),
  );
});

test('they are offered with no tick, and closed in the signed-in Builder', () => {
  const shop = bought(REEDS);
  const page = () =>
    starterSections([{ ...REEDS, steps: shop.progress().steps }] as never);
  assert.match(page(), /Every step is live/u);
  assert.match(
    page(),
    /name="step:supplier-papers" value="yes"> Grower letters<\/label> \(another way of working/u,
  );
  // Once a company took the papers, that none is taken twice is ticked; which
  // way they go is the company's to say.
  take(shop, ask(REEDS, 'supplier-papers'));
  assert.match(page(), /name="step:paper-once" value="yes" checked>/u);
  assert.match(page(), /name="step:bill-first" value="yes">/u);
  assert.match(
    page(),
    /name="name:no-orders"[^>]*value="Reeds brought along"/u,
  );
  assert.match(page(), /Name of the bills <input name="second:no-orders"/u);
  assert.ok(!builderStarter(SHOP).steps.some(({ id }) => WAYS.includes(id)));
});
