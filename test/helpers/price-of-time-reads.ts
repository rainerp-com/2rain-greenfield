/**
 * OUTSIDE-1: the price of the agreed time as its readers give it, for a type
 * the test names. Types are a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { PriceOfTime } from '../../packages/postgres-provider/src/price-of-time.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity } from './proof-names.js';

/** Somebody with the everyday role alone, whose rights a test can take away. */
export const everyday = {
  headers: { cookie: 'northstar-demo-actor=buyer' },
};

/** What the time of one record comes to; undefined: it has no such price. */
export const askedPrice = (
  runtime: Pick<ComposedApplicationRuntime, 'entry' | 'priceOfTime'>,
  type: string,
  record: { readonly recordId: string; readonly revision: number },
  company: string = COMPANY,
): Promise<PriceOfTime | undefined> =>
  runtime.entry.run(everyday, async (view) =>
    (
      await runtime.priceOfTime.read(view, {
        entityId: entity(type),
        company,
        records: [record],
      })
    )?.get(record.recordId),
  );

export type Told = Exclude<PriceOfTime, { status: 'withheld' }>;
export function told(price: PriceOfTime | undefined): Told {
  assert.ok(price && price.status !== 'withheld', JSON.stringify(price));
  return price;
}
/** The total, or null after a look that no amount of it is told. */
export const totalOf = (price: Told): string | null => {
  if (price.status === 'price') return `${price.currency!} ${price.total!}`;
  assert.equal(price.total, undefined, 'a refused price has a total');
  return null;
};
/** What stands beside the total: the amounts it is made of, which add up to it,
 * and what no bill asks. */
export function inItOf(price: Told): readonly string[] {
  const inIt = (price.status === 'price' && price.inIt) || [];
  const cents = (text: string) => Math.round(Number(text) * 100);
  const named = inIt.find((one) => one.startsWith('In it: '));
  if (named)
    assert.equal(
      [...named.matchAll(/(\d+\.\d\d) (?:for|added)/gu)].reduce(
        (sum, [, amount]) => sum + cents(amount!),
        0,
      ),
      cents(price.total!),
      `what is named is not the total: ${named}`,
    );
  return inIt;
}
/** Each part as "name: amount" or "name: why not". */
export const partsOf = (price: Told): string[] =>
  price.parts.map(
    ({ name, amount, currency, said }) =>
      `${name ?? 'itself'}: ${amount === undefined ? said.join(' ') : `${currency!} ${amount}`}`,
  );
