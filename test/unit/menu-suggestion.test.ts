/**
 * ARRANGE-MENU-1: the menu that is suggested, for two trades with names of
 * their own. It is worked out from what the engines do with a type; the names
 * stand in the test alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  arrangedMenu,
  linkedEntries,
} from '../../packages/canonical-model/src/index.js';
import { suggestedMenu } from '../../packages/customization/src/menu-suggestion.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { REPAIR_SHOP } from '../helpers/starter-repair-shop.js';
import { company, takeAll } from '../helpers/starter-rounds.js';

for (const [trade, starter, expected] of [
  [
    'a trading company',
    DISTRIBUTION_STARTER,
    {
      Sales: ['Sales orders', 'Customer invoices', 'Credit notes'],
      Purchasing: ['Purchase orders', 'Supplier bills', 'Goods receipts'],
      Payments: ['Customer payments', 'Customer refunds', 'Supplier payments'],
      off: ['Customer payment uses', 'Supplier payment uses', 'Refund uses'],
    },
  ],
  [
    'a repair shop under names of its own',
    REPAIR_SHOP,
    {
      Sales: ['Repairs', 'Counter invoices'],
      Purchasing: ['Parts orders', 'Parts bills', 'Parts received'],
      Payments: ['Counter payments', 'Parts payments'],
      off: ['Counter payment uses', 'Parts payment uses'],
    },
  ],
] as const)
  test(`a menu is suggested for ${trade} from what its engines do`, () => {
    const made = company(starter as never);
    takeAll(made);
    const design = made.design() as Record<string, unknown>;
    const now = arrangedMenu(design);
    const menu = suggestedMenu(design);
    const labels = (ids: readonly string[]) =>
      ids.map((id) => now.entries.get(id)!.label);
    const names = Object.fromEntries(
      menu.groups.map((one) => [one.label, labels(one.entries)]),
    );
    if (process.env.SHOW_MENU) console.log(names, labels(menu.noLink));
    for (const group of ['Sales', 'Purchasing', 'Payments'] as const) {
      const missing = expected[group].filter(
        (name) => !names[group]?.includes(name),
      );
      assert.deepEqual(missing, [], group);
    }
    // What comes first in the work comes first in the group.
    assert.equal(names.Sales![0], expected.Sales[0]);
    assert.equal(names.Purchasing![0], expected.Purchasing[0]);
    // What only stands under another record has no link.
    const off = labels(menu.noLink);
    for (const name of expected.off) assert.ok(off.includes(name), name);
    // The way back stays, and every entry stands once.
    assert.ok(now.toCustomize.length > 0);
    assert.ok(now.toCustomize.every((id) => !menu.noLink.includes(id)));
    assert.deepEqual(
      [...linkedEntries(menu), ...menu.noLink].sort(),
      [...now.entries.keys()].sort(),
    );
  });
