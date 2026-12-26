/**
 * STARTER-2: three steps change what one record does to held stock: they fit
 * together whichever is taken first, and none undoes what another says.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  customPermissionBindings,
  lineStockEditTargets,
  starterNames,
  type StarterDefinition,
} from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { company } from '../helpers/starter-rounds.js';

const SHOP: StarterDefinition = DISTRIBUTION_STARTER;
const ask = (starter: StarterDefinition, ...ids: string[]) =>
  ids.map((id) => ({
    step: id,
    ...starterNames(starter.steps.find((step) => step.id === id)!),
  }));
const refusal = (set: object) => (set as { refusal?: string }).refusal ?? '';

test('hold, change and over the limit fit together in every order they are taken', () => {
  const three = ['hold-stock', 'approve-changes', 'over-limit'];
  const facts = (order: readonly string[]) => {
    const shop = company(SHOP);
    const base = shop.draft(ask(SHOP, 'purchase-orders', 'sales-orders'));
    assert.ok('change' in base);
    shop.put(base.change);
    for (const id of order) {
      const set = shop.draft(ask(SHOP, id));
      assert.ok('change' in set, `${order.join()} ${id}: ${refusal(set)}`);
      shop.put(set.change);
    }
    const compiled = compileRental(
      shop.design() as never,
      customPermissionBindings(shop.design()),
    );
    assert.equal(compiled.status, 'compiled', order.join());
    const [found] = lineStockEditTargets(shop.design());
    const approvals = (
      shop.design().stateMachines as {
        entity: { targetId: string };
        transitions: { label: string; approval?: unknown }[];
      }[]
    )
      .find((one) => one.entity.targetId === found!.recordType)!
      .transitions.filter((one) => one.approval)
      .map((one) => one.label);
    return {
      live: order.filter((id) => shop.state(id) === 'live'),
      approvals,
      moves: Object.fromEntries(
        found!.moves.map(({ label, does }) => [label, does]),
      ),
      take: found!.states.filter((one) => one.take).map((one) => one.label),
      early: found!.beforeApproval,
      waits: found!.waits?.from,
    };
  };
  const orders = three.flatMap((a) =>
    three
      .filter((b) => b !== a)
      .map((b) => [a, b, three.find((c) => c !== a && c !== b)!]),
  );
  for (const order of orders) {
    const found = facts(order);
    assert.deepEqual(
      found.approvals,
      ['Change'],
      'an open order goes back to a draft without an approval',
    );
    assert.equal(
      found.moves['Open over the limit'],
      found.moves.Open,
      'the way over the limit does not hold as Open does',
    );
    assert.deepEqual(
      found,
      {
        live: order,
        approvals: ['Change'],
        moves: {
          Open: 'holds',
          'Open over the limit': 'holds',
          Close: 'releases',
          Cancel: 'releases',
          Change: 'releases',
        },
        take: ['Open'],
        early: {
          take: ['Open'],
          hold: ['Open', 'Open over the limit'],
        },
        waits: 'Open',
      },
      order.join(),
    );
  }
});
