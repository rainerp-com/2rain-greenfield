// postgres-suite: postgres-679 (estimate 220 s)
/**
 * LINK-SET-LATER S3, C1 and C4: a repair whose parts are priced for "Prices
 * as", the chain of its customer. Another customer brings another chain, and
 * with it other prices; and another chain by itself is asked against the
 * customer's limit as any other write that makes the repair count for more.
 * 12 pieces at 8.50 are 102.00, at 9.00 108.00, at 8.00 96.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import {
  BUY_LINES,
  BUYS,
  CHAIN_STEPS,
  CHAINS,
  openLinkLaterShop,
  PARTS,
  REPAIRS,
} from '../helpers/link-later-shop.js';
import { effects, readIn, reasonOf } from '../helpers/link-later-world.js';

test('prices by a link that follows the customer', async (t) => {
  const s = await openLinkLaterShop('link-later-chain', CHAIN_STEPS);
  const { prices: p, pages } = s;
  const [low, middle, high] = [
    await s.party('Chain at 8.00'),
    await s.party('Chain at 8.50'),
    await s.party('Chain at 9.00'),
  ];
  const cad = `${NS}:option.party_default_currency_cad`;
  const customer = async (name: string, limit: string, as: string) =>
    s.party(
      name,
      { credit_limit: limit, default_currency: cad },
      {
        custom_party_chain: await s.create(CHAINS, { name }, { prices_of: as }),
      },
    );
  const maple = await customer('Maple Farm', '105', middle);
  const oak = await customer('Oak Hill', '1000', high);
  const belt = await p.item('Belt', { price_cad: '11' });
  for (const [name, price, of] of [
    ['L', '8', low],
    ['M', '8.5', middle],
    ['H', '9', high],
  ] as const)
    await p.priceList(name, {
      of: belt,
      prices: [['1', price]],
      customers: [of],
    });
  const repair = async (of: string) => {
    const id = await s.create(REPAIRS, { name: 'Baler' }, { customer: of });
    return {
      id,
      part: await p.line(id, belt, '12', {}, PARTS),
      typed: await p.line(id, belt, '2', { price: '9.75' }, PARTS),
    };
  };
  const amounts = async (one: { part: string; typed: string }) => [
    (await p.shown(one.part, PARTS))[1],
    (await p.shown(one.typed, PARTS))[1],
  ];
  const chainOf = (id: string) => s.names(REPAIRS, id, 'prices_as');

  await t.test('C4: the chain follows, and the parts with it', async () => {
    const one = await repair(maple);
    assert.equal(await chainOf(one.id), middle);
    assert.deepEqual(await amounts(one), ['102.00', '19.50']);
    const at = pages.ask(REPAIRS, 'customer', one.id, oak);
    const seen = await pages.look(at);
    const told = effects(seen);
    assert.deepEqual(told['Prices as'], [
      'Chain at 8.50 (K-2)',
      'Chain at 9.00 (K-3)',
    ]);
    assert.match(
      JSON.stringify(told),
      /102.*108/u,
      'the review does not tell the new amount',
    );
    assert.ok(seen.kind === 'preview');
    assert.equal(reasonOf(await pages.yes(at, seen)), 'changed');
    assert.equal(await chainOf(one.id), high);
    assert.deepEqual(
      await amounts(one),
      ['108.00', '19.50'],
      'the parts stayed at the prices of the old chain',
    );
    assert.equal(
      reasonOf(
        await pages.change(pages.ask(REPAIRS, 'customer', one.id, maple)),
      ),
      'changed',
    );
    assert.deepEqual(await amounts(one), ['102.00', '19.50']);
  });

  await t.test('two equal prices refuse; the old one never stays', async () => {
    const [first, other, twice] = [
      await s.party('Supplier at 5.00'),
      await s.party('Supplier at 5.50'),
      await s.party('Supplier with two offers'),
    ];
    for (const [of, price] of [
      [first, '5'],
      [other, '5.5'],
      [twice, '5.11'],
      [twice, '6.22'],
    ] as const)
      await p.supplierPrice(belt, of, '1', price);
    const bought = await p.order(first, '2026-07-02', 'CAD', BUYS);
    const line = await p.line(bought, belt, '12', {}, BUY_LINES);
    const comes = async () => (await p.shown(line, BUY_LINES))[1];
    assert.equal(await comes(), '60.00');
    const said = await pages.look(pages.ask(BUYS, 'supplier', bought, twice));
    assert.equal(reasonOf(said), 'said', JSON.stringify(said));
    assert.doesNotMatch(readIn(said), /5\.11|6\.22/u);
    assert.equal(await comes(), '60.00');
    assert.equal(await s.names(BUYS, bought, 'supplier'), first);
    // An order has no starting rule of its own: its lines are priced again.
    assert.equal(
      reasonOf(await pages.change(pages.ask(BUYS, 'supplier', bought, other))),
      'changed',
    );
    assert.equal(await comes(), '66.00');
  });

  await t.test('C1: another chain is asked against the limit', async () => {
    const id = await s.create(REPAIRS, { name: 'Pump' }, { customer: maple });
    const part = await p.line(id, belt, '12', {}, PARTS);
    const opened = await s.press(`${REPAIRS}_action_open`, {
      recordId: id,
      expectedRevision: (await s.read(REPAIRS, id)).revision,
    });
    assert.equal(opened.outcome, 'succeeded', JSON.stringify(opened));
    const past = await pages.look(pages.ask(REPAIRS, 'prices_as', id, high));
    assert.equal(reasonOf(past), 'said', '108.00 went past a limit of 105.00');
    assert.match((past as { sentence: string }).sentence, /limit/u);
    assert.equal((await p.shown(part, PARTS))[1], '102.00');
    // Less than before asks nobody.
    assert.equal(
      reasonOf(await pages.change(pages.ask(REPAIRS, 'prices_as', id, low))),
      'changed',
    );
    assert.equal((await p.shown(part, PARTS))[1], '96.00');
  });
});
