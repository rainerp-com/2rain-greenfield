/**
 * SAY-2-CURE: no refusal of stock is left out. For every act that is stated: each
 * code and each sentence in the code it runs, each trigger on what that writes, and
 * each code of the database behind it is stated, “not known” by its own name, or
 * explained in one line. It reads the code and the database as they stand, so a new
 * refusal is red here until somebody states it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  together,
  unstated,
} from '../../packages/canonical-model/src/config-check.js';
import { configBlocks } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { theDatabase } from '../helpers/config-guards.js';
import { operation } from '../helpers/config-made-up.js';
import {
  CONFIRMS,
  gapsIn,
  ON_MOVEMENTS,
  reachedFrom,
  SAYS,
  saysGaps,
  STOCK_LOOKS,
} from '../helpers/config-stock-guards.js';
import {
  dealsDesign,
  listDesign,
  takenDesign,
} from '../helpers/config-taken.js';

const db = theDatabase();
const opened = new Set(
  configBlocks().flatMap(({ open }) => Object.keys(open ?? {})),
);
const BY = {
  issue: 'wick_deals_lines_stock_slip_take',
  return: 'wick_deals_lines_stock_return_put_back',
  receive: 'oil_arrivals_action_receive_stock',
  sendBack: 'oil_returned_action_move_goods',
  takeBack: 'oil_again_action_move_goods',
} as const;

const DEALS = dealsDesign();
/** The confirmation of a slip, with a key that no design here has. */
const slipWith = (path: readonly string[]): Row => {
  const op = structuredClone(
    (DEALS.operations as Row[]).find(
      ({ operationId }) => operationId === operation(BY.issue),
    )!,
  );
  const last = path.at(-1)!;
  const at = path.slice(0, -1).reduce<Row>((one, key) => one[key] as Row, op);
  at[last] = 'northstar.app:relation.something';
  return { operations: [op] };
};
/** A key that a block says it cannot state yet, or one that no block names. */
const known = new Map<string, boolean>();
const isOpen = (key: string): boolean => {
  if (!known.has(key)) known.set(key, looked(key));
  return known.get(key)!;
};
const looked = (key: string): boolean => {
  if (opened.has(key)) return true;
  const [section, ...path] = key.split('.') as [string, ...string[]];
  return unstated(
    path.length ? slipWith(path) : { [section]: [{ some: 'thing' }] },
  ).some(({ subject }) => subject === key);
};

type Acts = ReturnType<typeof together>['acts'];
const [deals, taken, listed] = [...[DEALS, takenDesign(), listDesign()]].map(
  (design: Row) => together(design).acts,
) as [Acts, Acts, Acts];
const statedOf = (acts: Acts, ids: readonly string[]) =>
  JSON.stringify(
    ids.map((id) => {
      const act = acts.get(id);
      assert.ok(act, id);
      return [act.needs, act.inside];
    }),
  );
const confirmed = reachedFrom(db, CONFIRMS, ON_MOVEMENTS);
type Effect = keyof typeof BY;
const EFFECTS = Object.keys(BY) as Effect[];
const said = (effect: Effect) => statedOf(deals, [operation(BY[effect])]);

test('each refusal of every act that moves goods is stated, not known by its name, or explained', () => {
  for (const effect of EFFECTS)
    assert.deepEqual(
      gapsIn(confirmed, STOCK_LOOKS[effect], said(effect), isOpen),
      [],
      effect,
    );
});

/** Whose sentences each list is held against. */
const SAID = {
  slips: () =>
    statedOf(
      taken,
      ['wick_sales', 'wick_calls', 'wick_waits'].flatMap((one) =>
        ['take', 'put_back'].map((does) =>
          operation(`${one}_lines_stock_draft_${does}`),
        ),
      ),
    ),
  around: () =>
    statedOf(taken, [
      ...['wick_sales', 'wick_waits'].flatMap((one) =>
        [
          ...['action_open', 'action_change', 'archive'],
          ...['lines_create', 'lines_update', 'lines_archive'],
        ].map((does) => operation(`${one}_${does}`)),
      ),
      operation('oil_orders_lines_create'),
    ]),
  credit: () =>
    statedOf(deals, [
      operation('wick_deals_deal_credits_generate'),
      operation('deal_credits_action_issue'),
    ]),
  list: () =>
    statedOf(
      listed,
      [...listed.keys()].filter((id) => id.startsWith('orders into')),
    ),
} as const;

test('each sentence that a slip, a hold, a credit or a list refuses with is stated, or explained', () => {
  for (const [act, look] of Object.entries(SAYS))
    assert.deepEqual(
      saysGaps(look, SAID[act as keyof typeof SAID](), isOpen),
      [],
      act,
    );
});

test('red: a new guard on what stock writes, a new code in the code, a sentence taken out', () => {
  const more = {
    ...db,
    triggers: [
      ...db.triggers,
      {
        ...{ schema: 'platform', relation: 'inventory_movement_facts' },
        name: 'lamp_guard',
        definition:
          'CREATE TRIGGER lamp_guard BEFORE INSERT ON platform.inventory_movement_facts FOR EACH ROW EXECUTE FUNCTION north_star_internal.lamp_guard()',
      },
    ],
    routines: [
      ...db.routines,
      {
        name: 'lamp_guard',
        definition: `BEGIN RAISE EXCEPTION 'stock.lampLit'; END`,
      },
    ],
  };
  const planted = reachedFrom(more, CONFIRMS, ON_MOVEMENTS);
  for (const effect of EFFECTS) {
    assert.deepEqual(
      gapsIn(planted, STOCK_LOOKS[effect], said(effect), isOpen),
      [
        'a new guard: inventory_movement_facts lamp_guard (lamp_guard)',
        'stock.lampLit (lamp_guard) is told by nobody',
      ],
    );
    // A code that the code of the engine gives from now on.
    const worse = {
      ...confirmed,
      codes: new Map([...confirmed.codes, ['INVENTORY_LAMP_LIT', 'a lamp']]),
    };
    assert.deepEqual(gapsIn(worse, STOCK_LOOKS[effect], said(effect), isOpen), [
      'INVENTORY_LAMP_LIT (a lamp) is told by nobody',
    ]);
  }
  for (const effect of EFFECTS)
    assert.notDeepEqual(
      gapsIn(
        ...([confirmed, STOCK_LOOKS[effect]] as const),
        said(effect).replaceAll('"INVENTORY_FOLLOWED_LATER"', ''),
        isOpen,
      ),
      [],
      effect,
    );
  // What the read found left out: each is red again without its sentence.
  for (const [effect, words] of [
    ['issue', '"FULFILLMENT_RESERVATION_SHORTAGE"'],
    ['issue', '"INVENTORY_STOCK_BOOKED"'],
    ['issue', '"INVENTORY_STOCK_HELD"'],
    ['issue', '"INVENTORY_LOT_EXPIRED"'],
    ['issue', 'nothing of that ware may wait for them'],
    ['return', 'the slip that the goods left with may not wait'],
    ['sendBack', 'may not be one that they are closed for'],
    ['takeBack', 'have to be in use'],
  ] as const)
    assert.notDeepEqual(
      gapsIn(
        ...([confirmed, STOCK_LOOKS[effect]] as const),
        said(effect).replaceAll(words, ''),
        isOpen,
      ),
      [],
      `${effect}: ${words}`,
    );
});
