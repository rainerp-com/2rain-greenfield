// postgres-suite: postgres-923 (estimate 250 s)
/**
 * PICK-2: billing what the lines of a record took from stock, as choices, held
 * against the button as it is. On PostgreSQL, through the gateway that a person
 * presses at. Before every press the blocks say from the pages what will stand
 * on the bill, and with what it is marked; then it is pressed.
 * 1. Every way: what each slip took is a line of its own, times its price, to
 *    the cent, and nothing is billed twice.
 * 2. What came home: of a draft it is less, or goes; of an issued bill nothing
 *    more of that line is billed until the bill is void.
 * 3. What cannot be billed, and what is told: no price, another unit, a ware
 *    that changed, one that is not from stock, another total.
 * 4. By the stage of the record, for whom, and in which money.
 * 5. Cases from a fixed seed: taken, back, billed, issued, void, changed.
 */
import assert from 'node:assert/strict';

import { heldBehaviors } from '../../packages/canonical-model/src/act-behavior.js';
import { PAPER_BILL_LINES } from '../../packages/canonical-model/src/paper-bill-lines-behavior.js';
import { field, id } from '../helpers/config-made-up.js';
import { at, type Desk } from '../helpers/config-taken-world.js';
import { amountsOf } from '../helpers/paper-bill-lines-world.js';
import {
  billTakenDesign,
  paperBillTakenWorld,
  SPOOL_LINE,
  spoolOf,
  TAKEN_WAYS,
  type Spool,
} from '../helpers/paper-bill-taken-world.js';
import type { Plain, Values } from '../helpers/paper-pages-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';

const work = async (desk: Desk) => {
  const w = await paperBillTakenWorld(desk);
  const { both, met } = w;
  await desk.books.start('2026-01-01');
  for (const kind of ['receivable', 'revenue', 'other_income'])
    await desk.books.account(kind);
  const [reel, bolt] = [await w.full('REEL', 60), await w.full('BOLT', 30)];
  const service = await w.ware('SERVICE', {
    inventory_policy: id('option.item_inventory_policy_non_stocked'),
  });
  const line = (more: Values = {}): Values => ({
    ...{ ...SPOOL_LINE, ware: reel, unit: 'ea' },
    ...more,
  });
  const paperIn = (rows: readonly Plain[], not: readonly string[] = []) =>
    String(rows.find(({ paperId }) => !not.includes(String(paperId)))!.paperId);
  const issue = async (n: number, paperId: string) =>
    assert.equal(await w.send(n, 'issue', paperId), 'succeeded');
  const nothing = async (one: Spool, words: string, value = 'line') => {
    const { planned } = await both(one, words);
    assert.deepEqual([planned.code, planned.value], [SAID, value], words);
  };

  // --------------------------------------------------------------- every way
  for (const [k, { chosen, tells }] of TAKEN_WAYS.entries()) {
    const n = k + 1;
    const words = `${String(n)} ${JSON.stringify(chosen)}`;
    assert.deepEqual(w.billingFor(n).chosen, chosen);
    assert.ok(heldBehaviors(PAPER_BILL_LINES, chosen).needs.length);
    const one = await w.write(n, [
      line(),
      // Half a cent goes to the even one: 3.075, and 0.005.
      line({ asked: '6', price: '1.23', total: '7.38', kind: 'cloth' }),
      line({ ware: bolt, asked: '3', price: '0.01', total: '0.03' }),
    ]);
    await nothing(one, `${words}: nothing was taken`);
    const first = await w.take(one, ['1', '2.5', '0.5']);
    const made = await both(one, words);
    assert.deepEqual(amountsOf(made.pressed.lines), ['3.08', '5.00'], words);
    assert.deepEqual(
      made.planned.plan!.notBilled.map(({ why }) => why),
      ['comesToNothing'],
      words,
    );
    const { paper } = w.billingFor(n);
    const says = made.pressed.lines.map(({ values }) =>
      Object.values(values as Record<string, string>).find((one_) =>
        one_.startsWith('2.5 ea · '),
      ),
    );
    assert.equal(says.filter(Boolean).length, tells ? 1 : 0, words);
    const bill = paperIn(made.pressed.lines);
    await nothing(one, `${words}: and again`);
    // One more slip: onto the same draft, each slip a line of its own.
    await w.take(one, ['2', undefined, undefined]);
    const more = await both(one, `${words}: one more slip`);
    assert.deepEqual(more.planned.plan!.paper, { recordId: bill }, words);
    assert.deepEqual(amountsOf(more.pressed.lines), ['10.00', '3.08', '5.00']);
    await issue(n, bill);
    await nothing(one, `${words}: issued`);
    const owed: Record<string, number> = {};
    for (const { values } of more.pressed.lines) {
      const all = values as Record<string, string>;
      const role =
        (paper.accountId && all[paper.accountId]) ??
        'northstar.ledger:role.revenue';
      owed[role] =
        (owed[role] ?? 0) + Math.round(Number(all[paper.amountId]) * 100);
    }
    const booked = (await w.entriesOf(bill)).filter(({ side }) => side === 'C');
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(Object.groupBy(booked, ({ role }) => role)).map(
          ([role, all]) => [
            role,
            all!.reduce((sum, { amount }) => sum + Number(amount), 0),
          ],
        ),
      ),
      owed,
      words,
    );
    // What is taken now is billed on a draft of its own.
    await w.take(one, [undefined, '3.5', '2.5']);
    const last = await both(one, `${words}: the rest`);
    const plan = last.planned.plan;
    assert.ok(plan?.paper, words);
    assert.ok('values' in plan.paper, words);
    assert.deepEqual(
      plan.lines.map(({ values }) => values[paper.amountId]),
      // 4.305 and 0.025: to the even one.
      ['4.30', '0.02'],
      words,
    );
    // And what came home of the issued bill holds its line up, until it is void.
    await w.home(one, first, ['1', undefined, undefined]);
    const held = await both(one, `${words}: some came home`);
    assert.equal(held.planned.value, 'line', words);
    await w.take(one, ['1', undefined, undefined]);
    const stops = await both(one, `${words}: and went again`);
    assert.equal(stops.planned.value, 'line', words);
    assert.equal(await w.send(n, 'void', bill), 'succeeded');
    const anew = await both(one, `${words}: void`);
    assert.deepEqual(
      amountsOf(anew.pressed.lines),
      ['0.02', '10.00', '3.08', '4.30', '5.00'],
      words,
    );
  }

  // --------------------------------------------- what came home of a draft
  {
    const one = await w.write(1, [line(), line({ kind: 'cloth' })]);
    const slip = await w.take(one);
    const { pressed } = await both(one, 'four of each');
    assert.deepEqual(amountsOf(pressed.lines), ['20.00', '20.00']);
    await w.home(one, slip, ['1.5', undefined]);
    const part = await both(one, 'a part of it came home');
    assert.deepEqual(amountsOf(part.pressed.lines), ['12.50', '20.00']);
    assert.equal(part.planned.plan!.takenOff.length, 1);
    await w.home(one, slip, ['2.5', '4']);
    const none = await both(one, 'all of it came home');
    assert.deepEqual(
      [none.planned.plan!.takenOff.length, none.pressed.lines.length],
      [2, 0],
    );
    await nothing(one, 'and nothing is left');
  }

  // ------------------------------------------------ what cannot be, or is told
  for (const n of [1, 2]) {
    const type = `${spoolOf(n)}_lines`;
    const price = field(`${type}_price`);
    const one = await w.write(n, [
      line({ total: '33.06' }),
      line({ ware: bolt, price: undefined }),
      line({ ware: service }),
    ]);
    await w.take(one);
    const [a, b, c] = one.lineIds as [string, string, string];
    const short = await both(one, 'no price');
    assert.deepEqual(
      [short.planned.code, short.planned.value],
      [SAID, price],
      'no price',
    );
    const set = async (recordId: string, values: Values) =>
      assert.equal(await w.store(type, recordId, values), 'succeeded');
    await set(b, { price: '-2' });
    assert.equal(
      (await both(one, 'less than nothing')).planned.value,
      'amount',
    );
    await set(b, { price: '0' });
    const free = await both(one, 'for nothing');
    assert.deepEqual(amountsOf(free.pressed.lines), ['20.00']);
    assert.deepEqual(free.planned.plan!.told, n === 1 ? [a] : []);
    assert.deepEqual(
      [...free.planned.plan!.notBilled].sort((x, y) =>
        x.why < y.why ? -1 : 1,
      ),
      [
        { recordId: b, why: 'comesToNothing' },
        { recordId: c, why: 'notFromStock' },
      ],
    );
    // Its ware is another one now: its price is none of what was taken.
    await set(b, { price: '2' });
    assert.equal(
      await w.store(type, b, {}, { ware: reel }),
      'succeeded',
      'another ware',
    );
    const moved = await both(one, 'another ware');
    assert.equal(moved.planned.value, 'line');
    assert.equal(
      await w.store(type, b, {}, { ware: bolt }),
      'succeeded',
      'its own ware',
    );
    if (n === 1) {
      await set(b, { unit: 'box' });
      const box = await both(one, 'another unit');
      assert.equal(box.planned.value, field(`${type}_unit`));
      // A line that changed waits on its draft while that stands.
      await set(a, { price: '6' });
      const waits = await both(one, 'and another price beside it');
      assert.equal(waits.planned.value, field(`${type}_unit`));
      await set(b, { unit: undefined });
      const now = await both(one, 'no unit says no other');
      assert.deepEqual(amountsOf(now.pressed.lines), ['24.00', '8.00']);
      // A kind that is missing, or what is copied, by the boxes of the line.
      const kindless = await w.write(n, [
        line({ kind: undefined, shade: undefined }),
      ]);
      await w.take(kindless);
      assert.equal((await both(kindless, 'no kind')).planned.value, 'account');
    } else {
      const now = await both(one, 'as it was');
      assert.deepEqual(amountsOf(now.pressed.lines), ['20.00', '8.00']);
    }
  }

  // ------------------------------------------- its stage, for whom, which money
  const seen = { off: 0, kept: 0, gone: 0 };
  for (const [k, { chosen }] of TAKEN_WAYS.entries()) {
    const n = k + 1;
    const spool = spoolOf(n);
    const nobody = await w.write(n, [line()], { currency: 'CAD' }, true);
    await w.take(nobody);
    assert.match((await both(nobody, 'nobody')).planned.value!, /_buyer$/u);
    if (chosen.money === 'own') {
      const without = await w.write(n, [line()], {});
      await w.take(without);
      const { planned } = await both(without, 'in no money');
      assert.match(planned.value!, /_currency$/u);
    }
    const one = await w.write(n, [line()]);
    await w.take(one, ['1']);
    await both(one, 'open');
    const fenced = await w.change(spool, one.recordId, { ticket: 'T-2' });
    assert.equal(fenced, 'succeeded');
    const ticket = await both(one, 'another ticket');
    assert.equal(ticket.planned.plan?.lines.length, n % 2 ? 1 : undefined);
    await w.move(one, 'close');
    const closed = await both(one, 'closed');
    if (chosen.stages === 'named' && chosen.holds === 'asBilled') {
      assert.equal(closed.planned.plan?.takenOff.length, 1);
      seen.gone++;
    } else {
      assert.equal(closed.pressed.lines.length, 1);
      seen.kept++;
    }
    await w.move(one, 'reopen');
    await both(one, 'open again');
    // Called off, with goods that are still out: nothing more is billed.
    const off = await w.write(n, [line()]);
    const slip = await w.take(off, ['1']);
    await both(off, 'to be called off');
    await w.home(off, slip);
    await w.move(off, 'call_off');
    const called = await both(off, 'called off');
    assert.equal(called.planned.plan?.takenOff.length, 1);
    seen.off++;
  }
  assert.deepEqual(seen, { off: 4, kept: 3, gone: 1 });

  // ------------------------------------------------------- from a fixed seed
  let seed = 41_421;
  const dice = <T>(all: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return all[Math.floor((seed / 2 ** 32) * all.length)]!;
  };
  const before = { ...met };
  for (let turn = 0; turn < 8; turn++) {
    const n = (turn % 4) + 1;
    const type = `${spoolOf(n)}_lines`;
    const one = await w.write(
      n,
      Array.from({ length: dice([1, 2]) }, () =>
        line({
          ware: dice([reel, bolt]),
          asked: '3',
          price: dice(['0.01', '0.33', '7.77', '10.05', '0']),
          total: dice(['0.03', '23.31', undefined]),
          kind: dice(['work', 'cloth']),
        }),
      ),
    );
    const slips: string[] = [];
    for (let step = 0; step < 7; step++) {
      const does = dice(['take', 'take', 'home', 'issue', 'void', 'price']);
      const held = await w.linesOf(one);
      if (does === 'take') {
        const [out] = [await w.takenOf(one)];
        const quantities = one.lineIds.map((lineId) => {
          const gone = out
            .filter((each) => each.lineId === lineId)
            .reduce((sum, each) => sum + Math.round(Number(each.out) * 10), 0);
          const some = Math.min(dice([0, 5, 10, 13]), 30 - gone);
          return some > 0 ? String(some / 10) : undefined;
        });
        if (quantities.some(Boolean)) slips.push(await w.take(one, quantities));
      } else if (does === 'home' && slips.length) {
        const slip = dice(slips);
        slips.splice(slips.indexOf(slip), 1);
        await w.home(one, slip);
      } else if (does === 'issue' && held.length) {
        // One that is out of date is refused, and stays as it was.
        await w.send(n, 'issue', String(dice(held).paperId));
      } else if (does === 'void' && held.length)
        await w.send(n, 'void', String(dice(held).paperId));
      else if (does === 'price')
        await w.store(type, dice(one.lineIds), {
          price: dice(['0.02', '1.11', '9.99']),
        });
      await both(one, `turn ${String(turn)}, step ${String(step)}: ${does}`);
    }
  }
  const drawn = Object.fromEntries(
    Object.entries(met).map(([key, all]) => [
      key,
      all - before[key as keyof typeof before],
    ]),
  );
  desk.told(`${JSON.stringify(met)}, drawn ${JSON.stringify(drawn)}`);
  assert.ok(drawn.pressed! >= 56 && drawn.lines! >= 15, JSON.stringify(drawn));
  assert.ok(
    drawn.refused! >= 10 && drawn.takenOff! >= 5,
    JSON.stringify(drawn),
  );
};

at('What was taken is billed as the blocks said', work, billTakenDesign);
