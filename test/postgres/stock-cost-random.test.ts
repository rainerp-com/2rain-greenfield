// postgres-suite: postgres-207 (estimate 120 s)
/**
 * FREIGHT-COST-1: receive, sell, give back, send back to the supplier, void an
 * arrival or a bill, freight, second freight and undo in a random order and on
 * different days, with costs in thirds of a cent. After every step the stock
 * account of EVERY day, cost of sales, what is received and not billed, the
 * bills' expense account, payables and the trial balance equal a model written
 * apart from the product, stock is below zero at no day's end, and the stock
 * book agrees with the journal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { inventoryValueReader } from '../helpers/inventory-value-reader.js';
import { partReturns, type Slip } from '../helpers/part-return-world.js';
import {
  ModelItem,
  modelSplit,
  type ModelLine,
  type ModelSlip,
} from '../helpers/stock-cost-model.js';
import { goodsBack, type Arrival } from '../helpers/stock-cost-goods-back.js';
import { stockCosts } from '../helpers/stock-cost-world.js';

const STEPS = 110;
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

/** Every reason the ledger may give for a move the model says cannot be. */
const LEAVES =
  /counts from|later cost was added|on goods that are no longer there|before reversing the receipt/u;

test(
  'stock value, cost of sales, clearing, expense and payables stay equal to an independent model over a random order',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await stockCosts(w, p);
        const g = goodsBack(w, p);
        const pick = generator(SEED);
        interface Line {
          readonly item: number;
          readonly model: ModelLine;
          readonly arrival: Arrival;
          readonly day: string;
        }
        interface Bill {
          readonly id: string;
          readonly total: bigint;
          readonly day: string;
          left: bigint;
        }
        // Received goods may be dated a week back at most; the last day of the
        // goods is yesterday, so that a moment is never ahead of the clock.
        const days: string[] = [];
        for (let back = -8; back <= 1; back++) days.push(await c.dayFrom(back));
        const [FIRST, LAST] = [2, 7];
        const moments = new Map<string, string>();
        for (const day of days) moments.set(day, await c.moment(day));
        let clock = FIRST;
        const now = () => days[clock]!;
        const at = () => moments.get(now())!;
        const items: { id: string; model: ModelItem }[] = [];
        for (let i = 0; i < 3; i++)
          items.push({ id: await p.newItem(), model: new ModelItem() });
        const lines: Line[] = [];
        const slips: { slip: Slip; model: ModelSlip; item: number }[] = [];
        const bills: Bill[] = [];
        const added: {
          bill: Bill;
          id: string;
          amount: bigint;
          day: string;
          parts: { line: Line; stocked: bigint; place: number }[];
          undone: boolean;
        }[] = [];
        const books = { sales: 0n, clearing: 0n, freight: 0n, owed: 0n };
        const stockDays = new Map<string, bigint>();
        const stock = (day: string, cents: bigint) =>
          stockDays.set(day, (stockDays.get(day) ?? 0n) + cents);
        const counts: Record<string, number> = {};
        const count = (name: string) => {
          counts[name] = (counts[name] ?? 0) + 1;
        };
        const standing = () => added.filter((a) => !a.undone);
        /** A cost these goods would carry counts from a later day than now. */
        const tooEarly = (item: number) =>
          standing().some(
            (a) =>
              a.day > now() &&
              a.parts.some((x) => x.line.item === item && x.stocked > 0n),
          );
        const carries = (line: Line) =>
          standing().some((a) => a.parts.some((x) => x.line === line));
        const receive = async (item: number) => {
          const { id, model } = items[item]!;
          const quantity = BigInt(1 + pick(9));
          const cost = BigInt(1 + pick(99_999));
          const arrival = await g.arrive(
            id,
            String(quantity),
            decimal(cost),
            at(),
          );
          const line = model.receive(arrival.movement, quantity, cost, now());
          books.clearing -= line.cents;
          stock(now(), line.cents);
          lines.push({ item, model: line, arrival, day: now() });
        };
        for (const item of items.keys()) await receive(item);
        /** Goods of one arrival leave again: some to the supplier, or all because it is void. */
        const leave = async (
          name: string,
          line: Line,
          part: bigint,
          allowed: boolean,
          run: () => Promise<string | null>,
        ) => {
          const { model } = items[line.item]!;
          const cents = model.leaving(line.model, part);
          const refusal = await run();
          if (
            !allowed ||
            tooEarly(line.item) ||
            carries(line) ||
            !model.sound(model.onHand - part, model.cents - cents)
          ) {
            assert.match(refusal ?? `${name} went through`, LEAVES);
            count(name + 'Refused');
            return true;
          }
          assert.equal(refusal, null, name);
          model.send(line.model, part, now());
          books.clearing += cents;
          stock(now(), -cents);
          return true;
        };
        const least = (a: bigint, b: bigint) => (a < b ? a : b);
        const steps: Record<string, () => Promise<boolean>> = {
          day: async () => {
            if (clock === LAST) return false;
            clock += 1;
            return true;
          },
          receive: async () => {
            await receive(pick(items.length));
            return true;
          },
          sell: async () => {
            const item = pick(items.length);
            const { id, model } = items[item]!;
            if (model.onHand === 0n) return false;
            const quantity = BigInt(1 + pick(Number(model.onHand)));
            if (tooEarly(item)) {
              await assert.rejects(
                p.take(id, String(quantity), at()),
                /counts from/u,
              );
              count('sellRefused');
              return true;
            }
            const slip = await p.take(id, String(quantity), at());
            const taken = model.take(quantity, now());
            books.sales += taken.cents;
            stock(now(), -taken.cents);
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
            await p.putBack(one.slip, String(part), at());
            const cents = items[one.item]!.model.putBack(
              one.model,
              part,
              now(),
            );
            books.sales -= cents;
            stock(now(), cents);
            return true;
          },
          sendBack: async () => {
            const open = lines.filter(
              (l) =>
                l.model.sent < l.model.quantity &&
                items[l.item]!.model.onHand > 0n,
            );
            const line = open[pick(open.length || 1)];
            if (!line) return false;
            const most = least(
              line.model.quantity - line.model.sent,
              items[line.item]!.model.onHand,
            );
            // Often all there is: that is where a cost could stay behind.
            const part = pick(2) ? most : BigInt(1 + pick(Number(most)));
            return leave('sendBack', line, part, true, () =>
              g.sendBack(line.arrival, String(part), at()),
            );
          },
          voidArrival: async () => {
            const open = lines.filter(
              (l) =>
                l.model.sent === 0n &&
                items[l.item]!.model.onHand >= l.model.quantity,
            );
            const line = open[pick(open.length || 1)];
            if (!line) return false;
            const { model } = items[line.item]!;
            const place = model.events.findIndex(
              (e) => e.kind === 'in' && e.line === line.model,
            );
            return leave(
              'voidArrival',
              line,
              line.model.quantity,
              !model.outSince(place),
              () => g.takeBack(line.arrival, at()),
            );
          },
          voidBill: async () => {
            const bill = bills[pick(bills.length || 1)];
            if (!bill) return false;
            if (standing().some((a) => a.bill === bill)) {
              await assert.rejects(c.voidBill(bill.id), /sourceInUse/u);
              count('voidBillRefused');
              return true;
            }
            await c.voidBill(bill.id);
            books.freight -= bill.total;
            books.owed += bill.total;
            bills.splice(bills.indexOf(bill), 1);
            return true;
          },
          freight: async () => {
            let bill = bills.find((b) => b.left > 0n && pick(2) === 0);
            if (!bill) {
              const cents = 1 + pick(5000);
              // Before the goods, among them, and now and then ahead of them.
              const day =
                days[pick(3) === 0 ? clock + 1 + pick(2) : pick(clock + 1)]!;
              bill = {
                id: await c.bill(cents, day),
                total: BigInt(cents),
                left: BigInt(cents),
                day,
              };
              bills.push(bill);
              books.freight += BigInt(cents);
              books.owed -= BigInt(cents);
            }
            const offered = lines.filter((l) => l.model.sent === 0n);
            const chosen = offered.filter(() => pick(3) === 0).slice(0, 5);
            if (!chosen.length) {
              const one = offered[pick(offered.length || 1)];
              if (!one) return false;
              chosen.push(one);
            }
            const amount = BigInt(1 + pick(Number(bill.left)));
            const split = pick(2) ? 'value' : 'quantity';
            const weights = chosen.map((l) =>
              split === 'value' ? l.model.cents : l.model.quantity,
            );
            if (weights.every((x) => x === 0n)) return false;
            const shares = modelSplit(amount, weights);
            const day = [bill.day, ...chosen.map((l) => l.day)].sort().at(-1)!;
            const done = await c.add(bill.id, {
              amount: `${String(amount / 100n)}.${String(amount % 100n).padStart(2, '0')}`,
              split,
              receipts: [...chosen]
                .reverse()
                .map((l) => l.model.id)
                .join(','),
            });
            assert.equal(done.plan.date, day);
            const parts = chosen.map((line, i) => {
              const { model } = items[line.item]!;
              return {
                line,
                stocked: model.staying(line.model.id, shares[i]!),
                place: model.events.length,
              };
            });
            for (const part of parts)
              items[part.line.item]!.model.cents += part.stocked;
            const stocked = parts.reduce((sum, x) => sum + x.stocked, 0n);
            books.sales += amount - stocked;
            books.freight -= amount;
            stock(day, stocked);
            bill.left -= amount;
            added.push({
              bill,
              id: done.id,
              amount,
              day,
              parts,
              undone: false,
            });
            return true;
          },
          undo: async () => {
            const live = standing();
            const one = live[pick(live.length || 1)];
            if (!one) return false;
            const inStock = one.parts.filter((part) => part.stocked > 0n);
            const reason = inStock.some((part) =>
              items[part.line.item]!.model.outSince(part.place),
            )
              ? /stockLeftSince/u
              : inStock.some(({ line: { item } }) => {
                    const { model } = items[item]!;
                    const out = inStock
                      .filter((x) => x.line.item === item)
                      .reduce((sum, x) => sum + x.stocked, 0n);
                    return !model.sound(model.onHand, model.cents - out);
                  })
                ? /undoLeavesLess/u
                : null;
            if (reason) {
              await assert.rejects(c.undo(one.bill.id, one.id), reason);
              count('undoRefused');
              return true;
            }
            await c.undo(one.bill.id, one.id);
            one.undone = true;
            const stocked = inStock.reduce((sum, x) => sum + x.stocked, 0n);
            // On its own day, or on the day the last goods that left with it were back.
            const day = [
              one.day,
              ...inStock.flatMap((part) =>
                items[part.line.item]!.model.events.slice(part.place)
                  .filter((e) => e.kind === 'back' || e.kind === 'sent')
                  .map((e) => e.day),
              ),
            ]
              .sort()
              .at(-1)!;
            for (const part of inStock)
              items[part.line.item]!.model.cents -= part.stocked;
            books.sales -= one.amount - stocked;
            books.freight += one.amount;
            stock(day, -stocked);
            one.bill.left += one.amount;
            return true;
          },
        };
        const order = [
          'day',
          'receive',
          'receive',
          'receive',
          'sell',
          'sell',
          'sell',
          'giveBack',
          'giveBack',
          'sendBack',
          'sendBack',
          'voidArrival',
          'voidBill',
          'freight',
          'freight',
          'freight',
          'freight',
          'undo',
          'undo',
        ];
        for (let step = 1; step <= STEPS; step++) {
          // The days are spread over the run, never used up at its start.
          const due = FIRST + Math.floor(((LAST - FIRST + 1) * step) / STEPS);
          const name =
            clock < due && clock < LAST
              ? 'day'
              : order[1 + pick(order.length - 1)]!;
          if (!(await steps[name]!())) continue;
          count(name);
          const where = `step ${String(step)} (${name}) of seed ${String(SEED)}`;
          const total = items.reduce((sum, i) => sum + i.model.cents, 0n);
          const [balances, byDay] = await Promise.all([
            c.balances(),
            c.stockByDay(),
          ]);
          assert.deepEqual(
            balances,
            {
              stock: Number(total),
              sales: Number(books.sales),
              clearing: Number(books.clearing),
              freight: Number(books.freight),
              owed: Number(books.owed),
            },
            where,
          );
          assert.deepEqual(
            byDay,
            [...stockDays]
              .filter(([, cents]) => cents !== 0n)
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(([day, cents]) => [day, String(cents)]),
            where,
          );
          let stands = 0n;
          for (const [day, cents] of byDay) {
            stands += BigInt(cents);
            assert.ok(stands >= 0n, `stock below zero on ${day} at ${where}`);
          }
          await p.agrees(`at ${where}`);
        }
        for (const name of [
          ...new Set(order),
          'undoRefused',
          'sellRefused',
          'sendBackRefused',
          'voidArrivalRefused',
          'voidBillRefused',
        ])
          assert.ok(
            (counts[name] ?? 0) > 1,
            `${name} hardly ran: ${JSON.stringify(counts)}`,
          );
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
      'purchases',
    ),
);
