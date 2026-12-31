/**
 * STARTER-2, what the first review found: a step is known whichever others
 * its change carries; what a company chose itself stays; two starters stand
 * beside each other; and a page that cannot read its changes says so.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { STRUCTURAL_LIMITS_V0 } from '../../packages/canonical-model/src/index.js';
import {
  customPermissionBindings,
  lineStockEditTargets,
  starterNames,
  type StarterDefinition,
} from '../../packages/customization/src/index.js';
import {
  DISTRIBUTION_STARTER,
  SMALL_SHOP_STARTER,
} from '../../packages/domain/src/starters/index.js';
import { starterSections } from '../../apps/web/src/customize-starter.js';
import { normalizedBytes } from '../compiler/helpers.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { COUNTER } from '../helpers/starter-counter.js';
import { company, takeAll } from '../helpers/starter-rounds.js';

const SHOP: StarterDefinition = DISTRIBUTION_STARTER;
const ORDERS = 'northstar.app:entity.custom_sales_orders';
type Company = ReturnType<typeof company>;
const ask = (starter: StarterDefinition, ...ids: readonly string[]) =>
  ids.map((id) => ({
    step: id,
    ...starterNames(starter.steps.find((step) => step.id === id)!),
  }));
function take(shop: Company, starter: StarterDefinition, ...ids: string[]) {
  const set = shop.draft(ask(starter, ...ids));
  assert.ok('change' in set, `${ids.join()}: ${JSON.stringify(set)}`);
  shop.put(set.change);
}
/** An order takes goods at their cost, so what brings them in comes first. */
const BUYS = ['purchase-orders', 'goods-receipts'];
const sells = (shop: Company) => {
  for (const id of [...BUYS, 'sales-orders']) take(shop, SHOP, id);
};
const compiles = (shop: Company, what: string) => {
  const compiled = compileRental(
    shop.design() as never,
    customPermissionBindings(shop.design()),
  );
  assert.equal(
    compiled.status,
    'compiled',
    what + JSON.stringify('diagnostics' in compiled && compiled.diagnostics),
  );
};
const stock = (shop: Company) => {
  const found = lineStockEditTargets(shop.design()).find(
    (one) => one.recordType === ORDERS,
  )!;
  return {
    lines: found.lines,
    take: found.states.filter((one) => one.take).map((one) => one.label),
    moves: Object.fromEntries(
      found.moves.map(({ label, does }) => [label, does]),
    ),
    early: found.beforeApproval,
    waits: found.waits?.from,
  };
};

test('a step is known as live whichever other steps its change carried', () => {
  // What is live already, and what then goes into one change.
  const goes: readonly (readonly [readonly string[], readonly string[]])[] = [
    [[], ['purchase-orders']],
    [['purchase-orders'], ['goods-receipts', 'buying-list']],
    [
      [...BUYS, 'sales-orders'],
      ['customer-returns', 'supplier-bills'],
    ],
    [
      [...BUYS, 'sales-orders'],
      [
        'customer-payments',
        'list-price',
        'approve-changes',
        'over-limit',
        'billed-and-open',
        'customer-returns',
        'credit-notes',
      ],
    ],
    [
      [...BUYS, 'sales-orders', 'customer-returns', 'credit-notes'],
      ['supplier-bills', 'return-credit', 'customer-refunds'],
    ],
    [
      ['purchase-orders', 'goods-receipts'],
      ['sales-orders', 'supplier-bills', 'goods-back'],
    ],
    [
      [...BUYS, 'sales-orders'],
      ['supplier-bills', 'goods-back', 'hold-stock', 'papers'],
    ],
    [
      ['purchase-orders', 'goods-receipts', 'supplier-bills', 'goods-back'],
      ['sales-orders', 'supplier-payments', 'supplier-credits'],
    ],
  ];
  for (const [before, together] of goes) {
    const shop = company(SHOP);
    for (const id of before) take(shop, SHOP, id);
    take(shop, SHOP, ...together);
    for (const id of [...before, ...together])
      assert.equal(shop.state(id), 'live', `${id} after ${together.join()}`);
    const named = shop.progress().steps;
    for (const id of [...before, ...together])
      assert.equal(
        named.find((step) => step.id === id)!.names.name,
        SHOP.steps.find((step) => step.id === id)!.name,
      );
  }
  // What leans on the returns alone opens.
  const shop = company(SHOP);
  sells(shop);
  take(shop, SHOP, 'customer-returns');
  take(shop, SHOP, 'credit-notes');
  assert.equal(shop.state('return-credit'), 'open');
  assert.equal(shop.state('supplier-bills'), 'open');
});

const OWN_STAGE = {
  kind: 'extendLifecycle',
  entity: ORDERS,
  states: [{ label: 'Picking' }],
  transitions: [
    { label: 'Pick', from: 'Open', to: 'Picking' },
    { label: 'Finish', from: 'Picking', to: 'Closed' },
  ],
};
const THREE = ['hold-stock', 'approve-changes', 'over-limit', 'credit-limit'];

test('the stages a company takes goods at stay when stock is held', () => {
  const started = () => {
    const shop = company(SHOP);
    sells(shop);
    return shop;
  };
  const { lines } = stock(started());
  for (const [what, takeIn, expected] of [
    ['chosen both', ['Open', 'Picking'], ['Open', 'Picking']],
    ['chosen its own alone', ['Picking'], ['Picking']],
    // It never chose: every stage but the three the starter named.
    ['never chosen', undefined, ['Open', 'Picking']],
  ] as const)
    for (const order of [THREE, [THREE[1]!, THREE[2]!, THREE[0]!, THREE[3]!]]) {
      const shop = started();
      shop.put({ ...OWN_STAGE, ...(takeIn && { stock: { lines, takeIn } }) });
      for (const id of order) take(shop, SHOP, id);
      const now = stock(shop);
      assert.deepEqual(now.take, expected, `${what}: ${order.join()}`);
      assert.equal(now.waits, 'Open', what);
      assert.deepEqual(
        now.moves,
        {
          Open: 'holds',
          'Open over the limit': 'holds',
          Close: 'releases',
          Cancel: 'releases',
          Change: 'releases',
          Pick: 'leaves',
          Finish: 'releases',
        },
        what,
      );
      assert.deepEqual(now.early.take, expected, what);
      compiles(shop, what);
    }
  // From where its lines wait stays as chosen, too.
  const shop = started();
  shop.put(OWN_STAGE);
  take(shop, SHOP, 'hold-stock');
  shop.put({
    kind: 'extendLifecycle',
    entity: ORDERS,
    states: [],
    transitions: [],
    stock: { lines, waitsFrom: 'Draft' },
  });
  take(shop, SHOP, 'approve-changes');
  assert.equal(stock(shop).waits, 'Draft');
});

test('an approval the company has on Open stays, and the steps go beside it', () => {
  const shop = company(SHOP);
  sells(shop);
  const { lines } = stock(shop);
  shop.put({
    kind: 'extendLifecycle',
    entity: ORDERS,
    states: [],
    transitions: [],
    stock: { lines, takeIn: ['Open'] },
  });
  shop.put({ kind: 'requireApproval', entity: ORDERS, action: 'Open' });
  take(shop, SHOP, 'hold-stock');
  take(shop, SHOP, 'approve-changes');
  const approved = (
    shop.design().stateMachines as {
      entity: { targetId: string };
      transitions: { label: string; approval?: unknown }[];
    }[]
  )
    .find((one) => one.entity.targetId === ORDERS)!
    .transitions.filter((one) => one.approval)
    .map((one) => one.label);
  assert.deepEqual(approved, ['Open', 'Change']);
  // Nothing is held and nothing leaves before that approval.
  assert.deepEqual(stock(shop).early, { take: [], hold: [] });
  assert.deepEqual(stock(shop).take, ['Open']);
  // A second way to open would go round it: the person is told what to do.
  const over = shop.draft(ask(SHOP, 'over-limit'));
  assert.match(
    (over as { refusal: string }).refusal,
    /“Open” needs an approval here, and “Open over the limit” would go round it\. Leave this step out, or first add the action/u,
  );
  take(shop, SHOP, 'credit-limit');
  compiles(shop, 'an approval on Open');
});

test('two starters stand beside each other, each with its own steps', () => {
  const shop = company(SHOP);
  takeAll(shop);
  const shopSteps = () => shop.progress().steps;
  const counter = company(COUNTER, shop.design());
  counter.changes.push(...shop.changes);
  assert.deepEqual(
    counter.progress().steps.map(({ id, state }) => [id, state]),
    COUNTER.steps.map(({ id }) => [
      id,
      id === 'sales-orders' ? 'open' : 'closed',
    ]),
    'nothing of the first reads as the second',
  );
  for (let round = 0; counter.ticked().length; round += 1) {
    assert.ok(round < 6, JSON.stringify(counter.states()));
    const asked = counter
      .ticked()
      .map((step) => ({ step: step.id, ...step.names }));
    if (asked.some(({ step }) => step === 'credit-notes'))
      assert.match(
        JSON.stringify(
          counter.draft(
            asked.map((one) => (one.prefix ? { ...one, prefix: 'CN' } : one)),
          ),
        ),
        /Money off: The number prefix CN is already used in this app\./u,
      );
    const set = counter.draft(asked);
    assert.ok('change' in set, JSON.stringify(set));
    counter.put(set.change);
  }
  assert.ok(Object.values(counter.states()).every((state) => state === 'live'));
  const papers = (
    counter.design().documentTemplateRevisions as { label: string }[]
  ).map((one) => one.label);
  assert.ok(papers.includes('Packing slip'));
  assert.ok(papers.includes('Repair ticket'));
  compiles(counter, 'two starters');
  // The first is as it was, and the page shows both.
  shop.changes.push(...counter.changes.slice(shop.changes.length));
  const after = company(SHOP, counter.design());
  after.changes.push(...shop.changes);
  assert.deepEqual(after.progress().steps, shopSteps());
  const page = starterSections(
    [
      [SHOP, after],
      [COUNTER, counter],
    ].map(([starter, at]) => ({
      id: (starter as StarterDefinition).id,
      label: (starter as StarterDefinition).label,
      description: (starter as StarterDefinition).description,
      steps: (at as Company).progress().steps,
    })),
  );
  assert.deepEqual(
    [...page.matchAll(/data-starter-id="([^"]+)"/gu)].map((one) => one[1]),
    ['distribution', 'counter'],
  );
  assert.equal(
    [...page.matchAll(/data-starter-state="live"/gu)].length,
    Object.keys(shop.states()).length + COUNTER.steps.length,
  );
});

test('the books of a small shop: parts on its company page, each a step, which it words and takes off', () => {
  const set: StarterDefinition = SMALL_SHOP_STARTER;
  const page = 'northstar.app:surface.legal_entity_detail';
  const labels = (shop: Company) =>
    (
      (
        shop.design().surfaces as {
          surfaceId: string;
          popupActions?: { status: string; label: { text: string } }[];
        }[]
      ).find(({ surfaceId }) => surfaceId === page)!.popupActions ?? []
    )
      .filter(({ status }) => status === 'active')
      .map(({ label }) => label.text);
  const whole = company(set);
  assert.equal(
    takeAll(whole).length,
    2,
    'the books and the bank go into one change, the old books after them',
  );
  assert.deepEqual(whole.states(), {
    books: 'live',
    old_books: 'live',
    bank: 'live',
  });
  assert.equal(labels(whole).length, 14);
  compiles(whole, 'the books of a small shop');

  // The bank alone brings two acts of the books, and that is not the books.
  const bank = company(set);
  take(bank, set, 'bank');
  assert.deepEqual(bank.states(), {
    books: 'open',
    old_books: 'closed',
    bank: 'live',
  });
  assert.equal(labels(bank).length, 10);
  // Taken off by the company, it is not offered as missing.
  bank.put({
    kind: 'declareEnginePart',
    part: 'northstar.ledger:part.bank',
    page,
    show: false,
  });
  assert.equal(labels(bank).length, 2);
  assert.equal(bank.state('bank'), 'live');
  take(bank, set, 'books');
  assert.deepEqual(bank.states(), {
    books: 'live',
    old_books: 'open',
    bank: 'live',
  });
});

test('a stage of the company’s own before Open: the refusal says what to choose, and where', () => {
  const own = (transitions: readonly object[]) => {
    const shop = company(SHOP);
    sells(shop);
    shop.put({
      kind: 'extendLifecycle',
      entity: ORDERS,
      states: [{ label: 'Checked' }],
      transitions,
    });
    return shop;
  };
  const refused = (shop: Company) =>
    (shop.draft(ask(SHOP, 'hold-stock')) as { refusal?: string }).refusal;
  const asked = own([
    { label: 'Check', from: 'Draft', to: 'Checked' },
    { label: 'Uncheck', from: 'Checked', to: 'Draft' },
  ]);
  assert.equal(
    refused(asked),
    'Hold stock for open lines: First choose the stages where goods are taken, under “How Sales orders holds stock for its Order lines” on the Customize page: at Checked nothing would be held for them yet.',
  );
  // Chosen there, the step goes, and the choice stays.
  asked.put({
    kind: 'extendLifecycle',
    entity: ORDERS,
    states: [],
    transitions: [],
    stock: { lines: stock(asked).lines, takeIn: ['Open'] },
  });
  take(asked, SHOP, 'hold-stock');
  assert.deepEqual(stock(asked).take, ['Open']);
  compiles(asked, 'a stage before Open');
  // Where another way leads into Open, it is that way that has to hold.
  assert.match(
    refused(
      own([
        { label: 'Check', from: 'Draft', to: 'Checked' },
        { label: 'Agree', from: 'Checked', to: 'Open' },
      ]),
    )!,
    /Name a move on that way.* Say so under “How Sales orders holds stock for its Order lines” on the Customize page, then take this step\.$/u,
  );
});

test('drafts that wait do not make the page work the steps out again', () => {
  const shop = company(SHOP);
  sells(shop);
  const { lines } = stock(shop);
  // One step cannot be drafted here at all; that is found out once, too.
  shop.put({
    kind: 'extendLifecycle',
    entity: ORDERS,
    states: [],
    transitions: [],
    stock: { lines, takeIn: ['Open'] },
  });
  shop.put({ kind: 'requireApproval', entity: ORDERS, action: 'Open' });
  const live = [...shop.changes];
  const set = shop.draft(ask(SHOP, 'papers'));
  assert.ok('change' in set);
  const design = shop.design();
  shop.put(set.change);
  const { change } = shop.changes.at(-1)!;
  const opened = (drafts: number) => {
    // Every change put on the design and every look at a part reads this.
    let reads = 0;
    const { stateMachines, ...rest } = design;
    const counted = Object.defineProperty({ ...rest }, 'stateMachines', {
      enumerable: true,
      get: () => {
        reads += 1;
        return stateMachines;
      },
    });
    const now = company(SHOP, counted);
    now.changes.push(
      ...live,
      ...Array.from({ length: drafts }, (_, index) => ({
        patchId: `draft-${String(index)}`,
        // Each is read from the database: another object of the same content.
        change: structuredClone(change),
        live: false,
      })),
    );
    const { steps } = now.progress();
    return { reads, states: steps.map(({ id, state }) => [id, state]) };
  };
  const one = opened(1);
  assert.ok(one.reads > 5, String(one.reads));
  assert.ok(
    one.states.some(([id, state]) => id === 'papers' && state === 'saved'),
  );
  assert.deepEqual(opened(20), one, 'the drafts are not free');
});

test('the design after every step is far inside the limit', () => {
  const shop = company(SHOP);
  takeAll(shop);
  // BILL-FIRST-1: and both other ways of buying.
  take(shop, SHOP, 'supplier-papers');
  take(shop, SHOP, 'bill-first', 'no-orders');
  take(shop, SHOP, 'paper-once');
  const bytes = normalizedBytes(shop.design()).byteLength;
  const limit = STRUCTURAL_LIMITS_V0.maximumNormalizedBytes;
  console.log(
    `# the design after ${String(SHOP.steps.length)} steps: ${String(bytes)} of ${String(limit)} bytes`,
  );
  assert.ok(bytes < limit / 2, String(bytes));
});

test('a page that cannot read its changes says so and offers no step', () => {
  const page = starterSections('unreadable');
  assert.match(page, /cannot be read now/u);
  assert.doesNotMatch(page, /<form/u);
});
