/**
 * OUTSIDE-1-B3 on PostgreSQL: things of two kinds, one with prices of its own and
 * one of no kind, a customer with a price list and one with their own prices, and
 * every sort of price there is. Types, prices and names are a test case only
 * (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import { hireInvoices, publishedEarlier } from './hire-invoices.js';
import { confirm, named, publish } from './price-kind.js';
import { controls, type Hires } from './rate-hires.js';
import {
  askerOf,
  lineFor,
  linesOf,
  publishAll,
  type AskedLine,
} from './try-price-world.js';
import { CAVILS, SET_UP } from './try-things-design.js';

const N = 'northstar.app:';
export const FROM = '2026-06-01T09:00';
export const cad = (amount: string) => `CAD ${amount} before tax`;
/** A line that says what it is about. */
export const thingLine = (
  from: string,
  length: number,
  one: string,
): AskedLine => {
  const [start, end] = lineFor(from, length);
  return [start, end, '', one];
};

export async function openThings(w: Hires) {
  const { pool, world } = w;
  const ask = askerOf(w);
  const thing = async (type: string, name: string, kind?: string) => {
    const made = await world.invoke(`custom_${type}_create`, {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      relations: kind ? { [`${N}relation.custom_${type}_kind`]: kind } : {},
      values: { [`${N}field.custom_${type}_name`]: name },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return made.readBack!.recordId;
  };
  /** One row put back in time, past the checks that keep it as it is. */
  const asOwner = async (sql: string, ...values: string[]) => {
    const client = await pool.connect();
    try {
      await client.query('SET session_replication_role = replica');
      assert.equal((await client.query(sql, values)).rowCount, 1);
      await client.query('RESET session_replication_role');
    } finally {
      client.release();
    }
  };
  const small = await named(w, 'cavsorts', 'Small');
  const large = await named(w, 'cavsorts', 'Large');
  const plain = await thing('cavs', 'Plain one', small);
  const seven = await thing('cavs', 'Number seven', small);
  const big = await thing('cavs', 'Big one', large);
  const bare = await thing('cavs', 'Bare one');
  const told = async (
    type: { readonly local: string },
    one: string,
    length: number,
    customer = '',
    from = FROM,
  ) => {
    const [start, end] = lineFor(from, length);
    const [said] = linesOf(
      await ask(type, [[start, end, '', one]], { customer }),
    );
    return said!.split(' | ')[0]!;
  };

  /** Every price there is. */
  const prices = async () => {
    const gold = await w.customer('On the gold list');
    const own = await w.customer('Own prices');
    await publishAll(w, [[CAVILS, SET_UP, ['10']]]);
    const on = async (unit: string, party?: string) => {
      const made = await w.hire(CAVILS, '2026-05-04T09:00', 3, party);
      made.next.unit = unit;
      await made.book();
      return made;
    };
    // The one is on its record from here on, so each is asked once more
    // from another day.
    await publish(await on(plain), null, ['70', '300']);
    await publish(await on(big), 'group', ['', '600']);
    const second = await w.hire(CAVILS, '2026-05-11T09:00', 3, own);
    second.next.unit = seven;
    await second.book();
    await publish(second, 'group', ['90', '330']);
    await publish(second, 'item', ['100', '']);
    await publish(second, 'customerGroup', ['80', '']);
    await publish(second, 'customerItem', ['50', '']);
    const third = await w.hire(CAVILS, '2026-05-18T09:00', 3, gold);
    third.next.unit = seven;
    await third.book();
    await publish(third, 'list', ['60', ''], { priceList: 'gold' });
    await publish(third, 'listGroup', ['55', ''], { priceList: 'gold' });
    await confirm(
      third,
      await third.post({
        ...controls(await third.get(true), 'value="assign"'),
        priceList: 'gold',
        priceFrom: '2026-01-01',
      }),
    );
    await publishedEarlier(w, '2026-01-01');
    // The list was given to its customer then too: given after the hand-over
    // it would not count for that bill, though it does for a new question.
    await asOwner(
      "UPDATE platform.billing_list_assignments SET published_at='2026-01-01'",
    );
    await hireInvoices(w);

    return { gold, own };
  };
  return { ask, thing, told, asOwner, prices, small, plain, seven, big, bare };
}
