/**
 * GOODS-ODD-1, refused goods on the lines of an arrival, without a database: who
 * is offered the choice, what the approver reads, and the cents. The formulas are
 * run over odd quantities and prices and set beside a slow plain sum.
 */
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindLineTotals,
  evaluateDerivedChain,
} from '../../packages/canonical-model/src/line-totals.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  pricedArrivals,
  saysRefused,
} from '../../packages/canonical-model/src/worked-arrival.js';
import { stockCostsKind } from '../../packages/customization/src/change-kinds/declare-stock-costs.js';
import * as customization from '../../packages/customization/src/index.js';
import { billPriceDesign } from '../helpers/bill-price-design.js';
import { oddDesign } from '../helpers/goods-odd-design.js';
import {
  ARRIVALS,
  refusedGoodsDesign,
} from '../helpers/refused-goods-design.js';

type Json = Record<string, unknown>;
const patch = { kind: 'declareStockCosts', entity: ARRIVALS, refused: true };
const base = billPriceDesign() as Json;
const said = refusedGoodsDesign() as Json;
const normal = (a: Json) =>
  normalizeApplicationPackage(structuredClone(a) as never);
const apply = (from: Json, change: unknown) => {
  const parsed = customization.parseCustomizationPatch(change);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return customization.applyCustomizationPatches(
    structuredClone(from) as never,
    [(parsed as { patch: unknown }).patch] as never,
  );
};

test('an arrival at a price is offered it once, and nobody types the two that are worked out', () => {
  const offers = (a: Json) =>
    customization
      .changeKindOffers(
        stockCostsKind,
        customization.customizationTargets(normal(a) as never),
      )
      .filter((one) => (one as { refused?: true }).refused);
  const [only, ...more] = offers(base);
  assert.deepEqual(more, []);
  assert.deepEqual(
    customization.changeKindFormInput(stockCostsKind, only, {}),
    patch,
  );
  assert.match(
    stockCostsKind.builder.offerLabel!(only),
    /how many arrived, how many are refused, and whether those are paid/u,
  );
  assert.deepEqual(offers(said), []);
  assert.match(
    JSON.stringify(apply(said, patch)),
    /already say what is refused/u,
  );
  // A bill is no arrival, and the two choices are never one.
  assert.match(
    JSON.stringify(
      apply(base, { ...patch, entity: 'northstar.app:entity.custom_nothing' }),
    ),
    /an arrival you built/u,
  );
});

test('a line that counts what arrived under that very name keeps it, and gets the rest beside it', () => {
  // This company calls the quantity of its arrival lines “Arrived” already.
  const own = oddDesign() as Json;
  const [host] = pricedArrivals(own);
  const next = refusedGoodsDesign(own as never, host!.entityId) as Json;
  assert.ok(saysRefused(next, pricedArrivals(next)[0]!));
  const labels = (next.fields as Json[])
    .filter(({ fieldId }) =>
      String(fieldId).includes(`${host!.lineEntityId.split('.').at(-1)!}_`),
    )
    .map(({ label }) => label);
  for (const label of [
    'Arrived',
    'Arrived in all',
    'Refused, not paid',
    'Price of one',
  ])
    assert.ok(labels.includes(label), `${label}: ${JSON.stringify(labels)}`);
});

test('the approver reads what the choice does', () => {
  const { text } = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normal(base) as never,
    to: normal(said) as never,
    storage: [],
  });
  assert.match(
    text,
    /10 at 9\.00 with 1 refused and borne by them are 9 at 10\.00/u,
  );
  assert.match(text, /nobody types them any more/u);
});

const arrival = pricedArrivals(said).find((one) => saysRefused(said, one))!;
const field = (name: string) =>
  `${arrival.lineEntityId.replace(':entity.', ':field.')}_${name}`;
const totals = bindLineTotals(normal(said) as never);
assert.ok(totals.status === 'bound', JSON.stringify(totals));
const chain = [...totals.binding.derived.get(arrival.lineEntityId)!];
const worked = (
  arrived: string,
  price: string,
  refused?: string,
  borne?: string,
) => {
  const { values } = evaluateDerivedChain(chain, {
    [field('arrived')]: arrived,
    [field('price_of_one')]: price,
    ...(refused !== undefined && { [field('refused_not_paid')]: refused }),
    ...(borne !== undefined && {
      [field('refused_borne_by_the_good_ones')]: borne,
    }),
  } as never);
  return {
    good: String(values[arrival.quantity]),
    cost: String(values[arrival.unitCost]),
  };
};
/** A decimal as a fraction: two whole numbers. */
const parts = (text: string): readonly [bigint, bigint] => {
  const [whole, part = ''] = text.split('.');
  return [BigInt(whole! + part), 10n ** BigInt(part.length)];
};
/** x * y in cents, half away from nought, as an arrival is booked. */
const cents = (x: string, y: string) => {
  const [a, b] = parts(x);
  const [c, d] = parts(y);
  return (2n * 100n * a * c + b * d) / (2n * b * d);
};

test('10 at 9.00, 1 refused: 9 at 10.00 or 9 at 9.00', () => {
  const said = (...of: Parameters<typeof worked>) => {
    const { good, cost } = worked(...of);
    return [Number(good), Number(cost), cents(good, cost)];
  };
  assert.deepEqual(said('10', '9', undefined, '1'), [9, 10, 9000n]);
  assert.deepEqual(said('10', '9', '1'), [9, 9, 8100n]);
  assert.deepEqual(said('10', '9'), [10, 9, 9000n]);
  assert.deepEqual(said('10', '9', '0', '0'), [10, 9, 9000n]);
  assert.deepEqual(said('10', '9', '2', '1').slice(0, 1), [7]);
});

test('what the good ones cost together is what is paid, to the last cent', () => {
  // The same odd figures each run, from one small rule.
  let seed = 20261230;
  const next = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  let halves = 0;
  for (let k = 0; k < 4000; k += 1) {
    const arrived = 2 + next(k % 3 ? 40 : 5000);
    const refused = 1 + next(arrived - 1);
    const price = `${String(next(k % 5 ? 90 : 9000))}.${String(next(1000000))
      .padStart(6, '0')
      .slice(0, 2 + next(5))}`;
    const [n, d] = parts(price);
    if (
      (200n * BigInt(arrived) * n) % d === 0n &&
      (100n * BigInt(arrived) * n) % d !== 0n
    )
      halves += 1;
    // Of the refused so many are borne by the good ones, the others not paid.
    const borne = next(refused + 1);
    const line = worked(
      String(arrived),
      price,
      String(refused - borne),
      String(borne),
    );
    assert.equal(Number(line.good), arrived - refused);
    assert.equal(
      cents(line.good, line.cost),
      cents(String(arrived - refused + borne), price),
      `${String(arrived)} at ${price}, ${String(refused)} refused, ${String(borne)} borne`,
    );
  }
  assert.ok(halves > 5, 'exactly half a cent was never tried');
});
