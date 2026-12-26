// postgres-suite: postgres-678 (estimate 330 s)
/**
 * BILL-PRICE-1: arrivals, takes, goods put back, bills at the same, a dearer or
 * a cheaper price for all or a part of an arrival, bills made void, and goods
 * sent back to the supplier, in a random order over six days and with prices in
 * thirds, on documents a person confirms. After every step stock on EVERY day,
 * cost of sales, what is received and not billed and what the supplier is owed
 * equal a model written apart from the product (`stock-cost-model`), no item is
 * worth less than nothing at the end of any day, and both checks of the books
 * hold. The model also judges every refusal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withBillPrice } from '../helpers/bill-price-world.js';
import {
  ModelItem,
  type ModelLine,
  type ModelSlip,
} from '../helpers/stock-cost-model.js';
import { dayOf, T } from '../helpers/supplier-credit-world.js';

const STEPS = 72;
const SEED = 7;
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
/** Ten-thousandths, or cents, as a decimal without closing zeros. */
const decimal = (value: bigint, scale: bigint) => {
  const text = String(value % scale).padStart(String(scale).length - 1, '0');
  return `${String(value / scale)}.${text}`.replace(/\.?0+$/u, '');
};
const halfUp = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);

test(
  'BILL-PRICE-1: bills at other prices in a random order hold the books of an independent model',
  { timeout: 900_000 },
  async () =>
    withBillPrice('bill-price-random', async (w) => {
      const { operation: op } = w;
      const pick = generator(SEED);
      const DAYS = 6;
      const instants = Array.from(
        { length: DAYS },
        (_, i) => new Date(Date.now() - (DAYS - 1 - i) * 86_400_000),
      );
      const days = instants.map((at) => dayOf(at));
      let clock = 0;
      const today = () => days[clock]!;
      /** A little later at each step, so the order of a day is the order here. */
      let tick = 0;
      const now = () =>
        clock === DAYS - 1
          ? new Date()
          : new Date(instants[clock]!.valueOf() + ++tick * 1000);
      type Lot = Awaited<ReturnType<typeof w.lot>>;
      interface Bill {
        readonly id: string;
        readonly line: Line;
        readonly quantity: bigint;
        /** The arrival's own cost it cleared, and what the supplier is owed. */
        readonly cleared: bigint;
        readonly cents: bigint;
        readonly stocked: bigint;
        readonly day: string;
        readonly place: number;
      }
      interface Line {
        readonly item: number;
        readonly model: ModelLine;
        readonly lot: Lot;
        readonly day: string;
        readonly bills: Bill[];
        /** Sent back while billed: what a credit is expected for. */
        due: bigint;
        dueCents: bigint;
      }
      const items: { id: string; model: ModelItem }[] = [];
      for (let i = 0; i < 3; i++)
        items.push({
          id: await w.item(`R${String(i)}`),
          model: new ModelItem(),
        });
      const lines: Line[] = [];
      const slips: { slip: string; model: ModelSlip; item: number }[] = [];
      const books = { clearing: 0n, owed: 0n, sales: 0n };
      const stockDays = items.map(() => new Map<string, bigint>());
      const stock = (item: number, day: string, cents: bigint) =>
        stockDays[item]!.set(day, (stockDays[item]!.get(day) ?? 0n) + cents);
      /** Whether an item stands below zero at the end of a day, `cents` more on `on`. */
      const below = (item: number, cents = 0n, on = today()) => {
        const changes = new Map(stockDays[item]);
        changes.set(on, (changes.get(on) ?? 0n) + cents);
        let stands = 0n;
        return [...changes]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .some(([, minor]) => (stands += minor) < 0n);
      };
      const counts: Record<string, number> = {};
      const count = (name: string) => {
        counts[name] = (counts[name] ?? 0) + 1;
      };
      const tried = (run: Promise<unknown>) =>
        run.then(
          () => null,
          (error: unknown) => String(error),
        );
      const billedOf = (line: Line) =>
        line.bills.reduce(
          (sum, b) => ({
            units: sum.units + b.quantity,
            cleared: sum.cleared + b.cleared,
            cents: sum.cents + b.cents,
          }),
          { units: 0n, cleared: 0n, cents: 0n },
        );
      /** A bill whose difference these goods would carry counts from a later day. */
      const cheaperVoid = new Set<number>();
      /** A void is of the real day: from there a cheaper bill's goods cost more again. */
      const tooEarly = (item: number) =>
        (cheaperVoid.has(item) && clock < DAYS - 1) ||
        lines.some(
          (l) =>
            l.item === item &&
            l.bills.some((b) => b.stocked !== 0n && b.day > today()),
        );
      const receive = async (item: number) => {
        const quantity = BigInt(1 + pick(9));
        const cost = BigInt(20_000 + pick(180_000));
        const { id, model } = items[item]!;
        const lot = await w.lot(
          id,
          String(quantity),
          decimal(cost, 10_000n),
          now(),
        );
        const line: Line = {
          item,
          lot,
          model: model.receive(lot.receipt, quantity, cost, today()),
          day: today(),
          bills: [],
          due: 0n,
          dueCents: 0n,
        };
        books.clearing -= line.model.cents;
        stock(item, today(), line.model.cents);
        lines.push(line);
      };
      const steps: Record<string, () => Promise<boolean>> = {
        receive: async () => {
          await receive(pick(items.length));
          return true;
        },
        take: async () => {
          const item = pick(items.length);
          const { id, model } = items[item]!;
          if (model.onHand === 0n) return false;
          const quantity = pick(4)
            ? BigInt(1 + pick(Number(model.onHand)))
            : model.onHand;
          const { slip } = await w.slipAt(id, String(quantity), now());
          const refusal = await tried(w.confirm(slip, op.takeOut));
          if (tooEarly(item)) {
            assert.match(
              refusal ?? 'went through',
              /The price of .+ counts from|was made void on/u,
            );
            count('takeRefused');
            return true;
          }
          assert.equal(refusal, null);
          const taken = model.take(quantity, today());
          books.sales += taken.cents;
          stock(item, today(), -taken.cents);
          slips.push({ slip, model: taken, item });
          return true;
        },
        putBack: async () => {
          const open = slips.filter((s) => s.model.back === 0n);
          const one = open[pick(open.length || 1)];
          if (!one) return false;
          await w.backAt(one.slip, now());
          const cents = items[one.item]!.model.putBack(
            one.model,
            one.model.quantity,
            today(),
          );
          books.sales -= cents;
          stock(one.item, today(), cents);
          return true;
        },
        bill: async () => {
          const open = lines.filter(
            (l) => billedOf(l).units < l.model.quantity - l.model.sent + l.due,
          );
          const line = open[pick(open.length || 1)];
          if (!line) return false;
          const { model } = items[line.item]!;
          const before = billedOf(line);
          // What went back unbilled is off the arrival; what went back billed stays billed.
          const unbilledGone = line.model.sent - line.due;
          const left = line.model.quantity - before.units - unbilledGone;
          const leftCents =
            line.model.cents -
            before.cleared -
            (line.model.sentCents - line.dueCents);
          const quantity = pick(2) ? left : BigInt(1 + pick(Number(left)));
          const cleared =
            quantity === left ? leftCents : halfUp(leftCents * quantity, left);
          const price = pick(5)
            ? pick(2)
              ? line.model.unitCost + BigInt(1 + pick(40_000))
              : line.model.unitCost -
                BigInt(1 + pick(Number(line.model.unitCost) - 1))
            : line.model.unitCost;
          const cents = halfUp(quantity * price, 100n);
          if (cents <= 0n || leftCents <= 0n) return false;
          const back = pick(5);
          const at = back < 3 ? clock : Math.max(0, clock - (back - 2));
          const day = days[pick(8) === 0 ? Math.min(clock + 1, DAYS - 1) : at]!;
          const amount = cents - cleared;
          const size = amount < 0n ? -amount : amount;
          const stays = size && model.staying(line.model.id, size);
          const stocked = amount < 0n ? -stays : stays;
          const id = await w.draftBill(
            line.lot,
            [
              {
                quantity: String(quantity),
                price: decimal(price, 10_000n),
                amount: decimal(cents, 100n),
              },
            ],
            { document_date: day },
          );
          const refusal = await tried(w.confirm(id, op.issueBill));
          if (amount !== 0n) {
            const why =
              line.model.sent > 0n
                ? /went back to the supplier before it was billed/u
                : day < line.day
                  ? /its goods came in on/u
                  : below(line.item, stocked, day)
                    ? /cheaper than its goods came in at/u
                    : null;
            if (why) {
              assert.match(refusal ?? 'went through', why);
              count('billRefused');
              return true;
            }
          }
          assert.equal(refusal, null);
          model.cents += stocked;
          stock(line.item, day, stocked);
          books.sales += amount - stocked;
          books.clearing += cleared;
          books.owed -= cents;
          line.bills.push({
            id,
            line,
            quantity,
            cleared,
            cents,
            stocked,
            day,
            place: model.events.length,
          });
          count(amount > 0n ? 'dearer' : amount < 0n ? 'cheaper' : 'samePrice');
          if (quantity < left) count('partBilled');
          return true;
        },
        voidBill: async () => {
          const all = lines.flatMap((l) => l.bills);
          const bill = all[pick(all.length || 1)];
          if (!bill) return false;
          const { line } = bill;
          const { model } = items[line.item]!;
          const refusal = await tried(w.voidIt(T.bill, bill.id));
          const why =
            bill.stocked !== 0n && model.outSince(bill.place)
              ? /left stock after it was issued/u
              : model.cents < bill.stocked
                ? /would be worth less than nothing/u
                : line.due > 0n
                  ? /Goods of this bill went back/u
                  : null;
          if (why) {
            assert.match(refusal ?? 'went through', why);
            count('voidRefused');
            return true;
          }
          assert.equal(refusal, null);
          if (bill.stocked < 0n) cheaperVoid.add(line.item);
          model.cents -= bill.stocked;
          stock(line.item, dayOf(), -bill.stocked);
          books.sales -= bill.cents - bill.cleared - bill.stocked;
          books.clearing -= bill.cleared;
          books.owed += bill.cents;
          line.bills.splice(line.bills.indexOf(bill), 1);
          return true;
        },
        sendBack: async () => {
          const open = lines.filter(
            (l) =>
              items[l.item]!.model.onHand > 0n &&
              l.model.sent < l.model.quantity,
          );
          // Often an arrival billed in part: there two costs lie side by side.
          const partly = open.filter((l) => {
            const { units } = billedOf(l);
            return units > 0n && units + l.model.sent < l.model.quantity;
          });
          const from = partly.length && pick(3) ? partly : open;
          const line = from[pick(from.length || 1)];
          if (!line) return false;
          const { model } = items[line.item]!;
          const { units, cents: whole, cleared } = billedOf(line);
          const gone = line.model.sent - line.due;
          // What is not billed goes first, at its own cost; then what is billed,
          // at what the bills say, by the cents due so far.
          const unbilled = line.model.quantity - units - gone;
          const can = line.model.quantity - line.model.sent;
          const most = can < model.onHand ? can : model.onHand;
          const part = BigInt(1 + pick(Number(most)));
          const billed = unbilled === 0n;
          if (!billed && part > unbilled) {
            const mixed = await w.draftReturn(
              line.lot,
              [{ quantity: String(part) }],
              now(),
            );
            const refusal = await tried(w.confirm(mixed.id, op.sendBack));
            await w.dropReturn(mixed);
            assert.match(
              refusal ?? 'went through',
              units
                ? /not billed yet, and what is not billed goes back first/u
                : /can still be sent back/u,
            );
            count('sendBackMixed');
            return true;
          }
          const openCents =
            line.model.cents - cleared - (line.model.sentCents - line.dueCents);
          const stays = halfUp((unbilled - part) * line.model.unitCost, 100n);
          const cents = billed
            ? halfUp(whole * (line.due + part), units) - line.dueCents
            : unbilled === part || stays < openCents
              ? openCents - (unbilled === part ? 0n : stays)
              : 0n;
          const sent = await w.draftReturn(
            line.lot,
            [{ quantity: String(part) }],
            now(),
          );
          const refusal = await tried(w.confirm(sent.id, op.sendBack));
          if (
            tooEarly(line.item) ||
            !model.sound(model.onHand - part, model.cents - cents)
          ) {
            assert.match(
              refusal ?? 'went through',
              /counts from|was made void on|on goods that are no longer there/u,
            );
            await w.dropReturn(sent);
            count('sendBackRefused');
            return true;
          }
          assert.equal(refusal, null);
          line.model.sent += part;
          line.model.sentCents += cents;
          if (billed) {
            line.due += part;
            line.dueCents += cents;
            count('billedSentBack');
          }
          model.onHand -= part;
          model.cents -= cents;
          model.events.push({
            kind: 'sent',
            line: line.model,
            part,
            day: today(),
          });
          books.clearing += cents;
          stock(line.item, today(), -cents);
          return true;
        },
      };
      const order = [
        'receive',
        'receive',
        'take',
        'take',
        'take',
        'putBack',
        'putBack',
        'bill',
        'bill',
        'bill',
        'bill',
        'bill',
        'voidBill',
        'voidBill',
        'sendBack',
        'sendBack',
        'sendBack',
      ];
      /** What each day changed in the stock account, in cents. */
      const byDay = async () => {
        const { rows } = await w.pool.query<{ day: string; minor: string }>(
          `SELECT x.accounting_date::text AS day,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS minor
             FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
            WHERE l.role_id='northstar.ledger:role.inventory_asset' GROUP BY 1
            HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`,
        );
        return rows;
      };
      const holds = async (where: string) => {
        const rows = await byDay();
        const together = new Map<string, bigint>();
        for (const [item, own] of stockDays.entries()) {
          assert.ok(!below(item), `item ${String(item)} below zero ${where}`);
          for (const [day, cents] of own)
            together.set(day, (together.get(day) ?? 0n) + cents);
        }
        assert.deepEqual(
          rows.map((r) => [r.day, r.minor]),
          [...together]
            .filter(([, cents]) => cents !== 0n)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([day, cents]) => [day, String(cents)]),
          where,
        );
        const balances: Record<string, string> = await w.balances();
        const total = items.reduce((sum, i) => sum + i.model.cents, 0n);
        assert.deepEqual(
          [
            balances.inventory_asset,
            balances.cost_of_sales,
            balances.accrued_liability,
            balances.payable,
          ].map((cents) => cents ?? '0'),
          [total, books.sales, books.clearing, books.owed].map(String),
          where,
        );
        await w.agree(where);
      };
      for (const item of items.keys()) await receive(item);
      await holds('at the start');
      for (let step = 1; step <= STEPS; step++) {
        // The days pass in the first half; the rest is all on the last one.
        clock = Math.min(DAYS - 1, Math.floor((2 * step * DAYS) / STEPS));
        const name = order[pick(order.length)]!;
        const where = `step ${String(step)} (${name}) of seed ${String(SEED)}`;
        const ran = await steps[name]!().catch((error: Error) => {
          error.message = `${where}: ${error.message}`;
          throw error;
        });
        if (!ran) continue;
        count(name);
        await holds(where);
      }
      for (const name of [
        ...new Set(order),
        'dearer',
        'cheaper',
        'partBilled',
        'billRefused',
        'voidRefused',
        'billedSentBack',
        'sendBackMixed',
      ])
        assert.ok(counts[name], `${name} never ran: ${JSON.stringify(counts)}`);
      // The value page says the same cents, item by item.
      for (const { id, model } of items)
        assert.deepEqual((await w.told(id)).slice(0, 2), [
          String(model.onHand),
          model.onHand === 0n
            ? '0.00'
            : `CAD ${String(model.cents / 100n)}.${String(model.cents % 100n).padStart(2, '0')}`,
        ]);
    }),
);
