// postgres-suite: postgres-207 (estimate 90 s)
/**
 * FREIGHT-COST-1: receive, sell, give back, freight, second freight and undo
 * in a random order, with costs in thirds of a cent. After every step the
 * stock account, cost of sales, what is received and not billed, the bills'
 * expense account, payables and the trial balance equal a model written apart
 * from the product, and the stock book agrees with the journal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { inventoryValueReader } from '../helpers/inventory-value-reader.js';
import { partReturns, type Slip } from '../helpers/part-return-world.js';
import {
  ModelItem,
  modelSplit,
  type ModelSlip,
} from '../helpers/stock-cost-model.js';
import { stockCosts } from '../helpers/stock-cost-world.js';

const STEPS = 90;
const SEED = 20_261_222;
/** A small repeatable generator (mulberry32); a failure names its step. */
function generator(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

/** Ten-thousandths as a decimal without closing zeros. */
const decimal = (units: bigint) =>
  `${String(units / 10_000n)}.${String(units % 10_000n).padStart(4, '0')}`
    .replace(/0+$/u, '')
    .replace(/\.$/u, '');

test(
  'stock value, cost of sales, clearing, expense and payables stay equal to an independent model over a random order',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await stockCosts(w, p);
        const pick = generator(SEED);
        interface Line {
          readonly id: string;
          readonly item: number;
          readonly cents: bigint;
          readonly quantity: bigint;
        }
        const items: { id: string; model: ModelItem }[] = [];
        for (let i = 0; i < 3; i++)
          items.push({ id: await p.newItem(), model: new ModelItem() });
        const lines: Line[] = [];
        const slips: { slip: Slip; model: ModelSlip; item: number }[] = [];
        const bills: { id: string; left: bigint }[] = [];
        const added: {
          bill: { id: string; left: bigint };
          id: string;
          amount: bigint;
          parts: { item: number; stocked: bigint; at: number }[];
          undone: boolean;
        }[] = [];
        const books = { sales: 0n, clearing: 0n, freight: 0n, owed: 0n };
        const counts: Record<string, number> = {};
        const receive = async (item: number) => {
          const at = items[item]!;
          const quantity = BigInt(1 + pick(9));
          const cost = BigInt(1 + pick(99_999));
          await p.receive(at.id, [
            [
              String(quantity),
              decimal(cost),
            ],
          ]);
          const id = (await c.received(at.id)).at(-1)!;
          const cents = at.model.receive(id, quantity, cost);
          books.clearing -= cents;
          lines.push({ id, item, cents, quantity });
        };
        for (const item of items.keys()) await receive(item);
        const steps: Record<string, () => Promise<boolean>> = {
          receive: async () => {
            await receive(pick(items.length));
            return true;
          },
          sell: async () => {
            const item = pick(items.length);
            const { id, model } = items[item]!;
            if (model.onHand === 0n) return false;
            const quantity = BigInt(1 + pick(Number(model.onHand)));
            const slip = await p.take(id, String(quantity));
            const taken = model.take(quantity);
            books.sales += taken.cents;
            slips.push({ slip, model: taken, item });
            return true;
          },
          giveBack: async () => {
            const open = slips.filter((s) => s.model.back < s.model.quantity);
            const one = open[pick(open.length || 1)];
            if (!one) return false;
            const part = BigInt(
              1 + pick(Number(one.model.quantity - one.model.back)),
            );
            await p.putBack(one.slip, String(part));
            books.sales -= items[one.item]!.model.putBack(one.model, part);
            return true;
          },
          freight: async () => {
            let bill = bills.find((b) => b.left > 0n && pick(2) === 0);
            if (!bill) {
              const cents = 1 + pick(5000);
              bill = { id: await c.bill(cents), left: BigInt(cents) };
              bills.push(bill);
              books.freight += BigInt(cents);
              books.owed -= BigInt(cents);
            }
            const chosen = lines.filter(() => pick(3) === 0).slice(0, 5);
            if (!chosen.length) chosen.push(lines[pick(lines.length)]!);
            const amount = BigInt(1 + pick(Number(bill.left)));
            const split = pick(2) ? 'value' : 'quantity';
            const weights = chosen.map((l) =>
              split === 'value' ? l.cents : l.quantity,
            );
            if (weights.every((x) => x === 0n)) return false;
            const shares = modelSplit(amount, weights);
            const done = await c.add(bill.id, {
              amount: `${String(amount / 100n)}.${String(amount % 100n).padStart(2, '0')}`,
              split,
              receipts: [...chosen]
                .reverse()
                .map((l) => l.id)
                .join(','),
            });
            const parts = chosen.map((line, i) => {
              const { model } = items[line.item]!;
              return {
                item: line.item,
                stocked: model.staying(line.id, shares[i]!),
                at: model.slips.length,
              };
            });
            for (const part of parts)
              items[part.item]!.model.cents += part.stocked;
            const stocked = parts.reduce((sum, x) => sum + x.stocked, 0n);
            books.sales += amount - stocked;
            books.freight -= amount;
            bill.left -= amount;
            added.push({ bill, id: done.id, amount, parts, undone: false });
            return true;
          },
          undo: async () => {
            const live = added.filter((a) => !a.undone);
            const one = live[pick(live.length || 1)];
            if (!one) return false;
            const blocked = one.parts.some(
              (part) =>
                part.stocked > 0n &&
                items[part.item]!.model.slips.slice(part.at).some(
                  (s) => s.back < s.quantity,
                ),
            );
            if (blocked) {
              await assert.rejects(
                c.undo(one.bill.id, one.id),
                /stockLeftSince/u,
              );
              counts.undoRefused = (counts.undoRefused ?? 0) + 1;
              return true;
            }
            await c.undo(one.bill.id, one.id);
            one.undone = true;
            const stocked = one.parts.reduce((sum, x) => sum + x.stocked, 0n);
            for (const part of one.parts)
              items[part.item]!.model.cents -= part.stocked;
            books.sales -= one.amount - stocked;
            books.freight += one.amount;
            one.bill.left += one.amount;
            return true;
          },
        };
        const order = [
          'receive',
          'sell',
          'sell',
          'giveBack',
          'freight',
          'freight',
          'undo',
        ];
        for (let step = 1; step <= STEPS; step++) {
          const name = order[pick(order.length)]!;
          if (!(await steps[name]!())) continue;
          counts[name] = (counts[name] ?? 0) + 1;
          const stock = items.reduce((sum, i) => sum + i.model.cents, 0n);
          assert.deepEqual(
            await c.balances(),
            {
              stock: Number(stock),
              sales: Number(books.sales),
              clearing: Number(books.clearing),
              freight: Number(books.freight),
              owed: Number(books.owed),
            },
            `step ${String(step)} (${name}) of seed ${String(SEED)}`,
          );
          await p.agrees(`at step ${String(step)} (${name})`);
        }
        for (const name of [...new Set(order), 'undoRefused'])
          assert.ok((counts[name] ?? 0) > 2, `${name} hardly ran`);
        // The value page reads the same cents, item by item.
        for (const { id, model } of items) {
          const page = inventoryValueReader({ ...w, item: id });
          const cents = String(model.cents).padStart(3, '0');
          assert.equal(
            (await page.shown())[0],
            model.onHand === 0n
              ? '0.00'
              : `CAD ${cents.slice(0, -2)}.${cents.slice(-2)}`,
          );
          assert.match(await page.coverage(), /Includes the costs added/u);
        }
      },
      true,
      'enrol',
    ),
);
