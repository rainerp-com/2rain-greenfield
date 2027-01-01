// postgres-suite: postgres-680 (estimate 65 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-2: seventeen older papers worked out by hand, the press, and seven later acts. */
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  ledgerOf,
  PASS,
  withHarbour,
} from '../helpers/older-papers-harbour.js';
import {
  BILL,
  BILL_PAYMENT,
  CREDIT,
  EVE,
  INVOICE,
  LINE_CREDIT,
  NS,
  OLD,
  PAYMENT,
  START,
} from '../helpers/older-papers-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

test('fourteen older papers by the button', { timeout: 900_000 }, async (t) => {
  await withHarbour('read-adopt-money', async (w) => {
    const l = ledgerOf(t);
    const at = await w.company('FOUR');
    const [ash, birch, cedar, dune, elm] = [
      await w.supplier('Ash'),
      await w.supplier('Birch'),
      await w.supplier('Cedar'),
      await w.supplier('Dune'),
      await w.supplier('Elm'),
    ];
    const p = async (type: string, who: string, amount: string, more = {}) =>
      [type, await w.paper(at, type, who, amount, more)] as const;
    const p1 = await p(INVOICE, ash, '400');
    const p2 = await p(INVOICE, ash, '120.35');
    const p3 = await p(PAYMENT, ash, '200');
    const p4 = await p(CREDIT, ash, '45.35');
    const oldUse = await w.use(p3, [p1[1], '150']);
    await w.use(p3, [p2[1], '50']);
    await w.use(p4, [p2[1], '20.35']);
    const p5 = await p(INVOICE, birch, '99.99');
    const p6 = await p(LINE_CREDIT, birch, '10', { credits: p5[1] });
    const use6 = await w.use(p6, [p5[1], '10']);
    const p7 = await p(BILL, elm, '310.1');
    const p8 = await p(BILL_PAYMENT, elm, '160.1');
    const use8 = await w.use(p8, [p7[1], '110.1']);
    const p9 = await p(INVOICE, dune, '111.11', { currency: 'USD' });
    const p10 = await p(INVOICE, dune, '80', { currency: 'USD' });
    const p11 = await p(PAYMENT, dune, '30', { currency: 'USD' });
    await w.use(p11, [p10[1], '30']);
    const p12 = await w.lined(at, PASS, birch, [['Season', '1200']], {
      lines_recognize_from: '2026-11-01',
      lines_recognition_periods: '12',
    });
    const p13 = await p(INVOICE, birch, '113');
    await w.taxOn(p13, at);
    const p14 = await w.lined(at, INVOICE, birch, [
      ['Berth', '100'],
      ['Sales tax 5%', '5'],
    ]);
    const p15 = await p(INVOICE, cedar, '60');
    await w.party(cedar, true);
    const paid = await p(INVOICE, ash, '20');
    await w.use(await p(PAYMENT, ash, '20'), [paid[1], '20']);
    const today = w.today();
    const customers = { ash, birch };
    const suppliers = { elm };
    l.told(
      'before the books, customers',
      await w.figures(at, 'receivable', today, customers),
    );
    const without = await w.list(at);
    l.told(
      'the list without books',
      without.rows.map((r) => `${r.number} ${r.left} ${r.stays}`),
    );
    l.told('the button without books', await w.look(at));
    await w.begin(at);
    await useOtherCurrencies(w.pool, at, { USD: [[EVE, '1.35']] });
    await w.typedBalance(
      at,
      '1300',
      'other_current_asset',
      'Still to come from customers',
      40_000,
    );
    const before = {
      c: await w.figures(at, 'receivable', today, customers),
      e: await w.figures(at, 'receivable', EVE, customers),
      o: await w.figures(at, 'receivable', OLD, customers),
      s: await w.figures(at, 'payable', today, suppliers),
    };
    l.told('before the press', before);
    const opened = await w.look(at, null);
    l.told('opened', opened.lines);
    l.same(
      (await w.look(at, { tax: 'yes', same: 'no' })).kind,
      'refused',
      'a tax line: stop',
    );
    l.same(
      (await w.look(at, { tax: 'no', same: 'yes' })).kind,
      'refused',
      'the same debt: stop',
    );
    const answers = { tax: 'no', same: 'no' };
    const review = await w.look(at, answers);
    const all = review.lines.join('\n');
    for (const [what, words] of Object.entries({
      eleven: /Coming into the books: 11 papers/u,
      four: /Staying out: 4 papers/u,
      customers: /on the 8 papers that come in: CAD 1,?669\.99/u,
      usd: /on the 1 paper that come in: USD 111\.11/u,
      suppliers: /on the 2 papers that come in: CAD 150/u,
      paid: /2 papers of 0\.00 or with everything paid/u,
      months: /spread over months comes in whole/u,
      out: /CAD 173\.00/u,
      outUsd: /USD 50\.00/u,
    }))
      l.same(words.test(all), true, `the review says ${what}`);
    for (const [name, paper] of Object.entries({ p10, p11, p13, p15 })) {
      const n = await w.number(paper);
      l.told(
        `${name} stays`,
        review.lines.filter((x) => x.startsWith(n)),
      );
    }
    const key = randomUUID();
    const { done, left } = await w.goOn(
      at,
      await w.say(at, review, { key, answers }),
      key,
      answers,
    );
    l.told('said', [done, left]);
    l.same(
      await w.held(at),
      {
        '1100 CAD': '166999',
        '1100 USD': '11111 (home 15000)',
        '1300 CAD': '40000',
        '2000 CAD': '-15000',
        '3900 CAD': '-191999',
        '3900 USD': '-11111 (home -15000)',
      },
      'the books',
    );
    l.same(
      await w.all(at, 'receivable'),
      { papers: 166_999, account: 166_999 },
      'customers',
    );
    l.same(
      await w.all(at, 'payable'),
      { papers: -15_000, account: -15_000 },
      'suppliers',
    );
    const after = {
      c: await w.figures(at, 'receivable', today, customers),
      e: await w.figures(at, 'receivable', EVE, customers),
      o: await w.figures(at, 'receivable', OLD, customers),
      s: await w.figures(at, 'payable', today, suppliers),
    };
    l.told('after the press', after);
    for (const k of ['c', 'e', 'o', 's'] as const)
      l.same(
        [after[k].ageing, after[k].by],
        [before[k].ageing, before[k].by],
        `who owes what, ${k}, has not changed`,
      );
    l.told(
      'the first day',
      await w.figures(at, 'receivable', START, customers),
    );
    l.same((await w.list(at)).rows.length, 4, 'the list holds what stayed');
    const check = async (cad: number, sup: number, ob: number, what: string) =>
      l.same(
        [
          await w.all(at, 'receivable'),
          await w.all(at, 'payable'),
          (await w.held(at))['3900 CAD'],
        ],
        [
          { papers: cad, account: cad },
          { papers: sup, account: sup },
          String(ob),
        ],
        what,
      );
    const money = await p(PAYMENT, ash, '30', { day: today });
    await w.use(money, [p1[1], '30']);
    await check(163_999, -15_000, -191_999, 'new money on 1');
    await oldUse();
    await check(163_999, -15_000, -191_999, 'the old use off 1');
    await use6();
    await w.voidIt(p6);
    await check(164_999, -15_000, -192_999, '6 void');
    await w.voidIt(p14);
    await check(154_499, -15_000, -182_499, '14 void');
    await w.voidIt(p12);
    await check(34_499, -15_000, -62_499, '12 void');
    await w.voidIt(p9);
    l.same(
      await w.all(at, 'receivable', 'USD'),
      { papers: 0, account: 0 },
      '9 void',
    );
    await use8();
    await w.voidIt(p7);
    await check(34_499, 16_010, -93_509, '7 void');
    l.told('at the end', [
      await w.figures(at, 'receivable', today, customers),
      await w.figures(at, 'receivable', EVE, customers),
      await w.figures(at, 'payable', today, suppliers),
    ]);
    // The way the plan names for 10 and 11, as a person goes it: the use off, both in, on again.
    const t10 = w.table(`${NS}:entity.custom_payment_use`);
    const use = (
      await w.pool.query<{ id: string }>(
        `SELECT record_id AS id FROM ${t10.name} WHERE ${w.ends('custom_payment_use')[0]}=$1 AND archived_at IS NULL`,
        [p11[1]],
      )
    ).rows[0]!.id;
    const off = await w.world.invoke('custom_payment_use_archive', {
      recordId: p11[1],
      expectedRevision: await w.revision(...p11),
      arguments: { applicationIds: [use] },
    } as never);
    l.same(off.outcome, 'succeeded', 'the USD use comes off');
    await w.party(cedar, false);
    const rest = await w.bringAll(at, answers);
    l.told('the rest', rest.done);
    l.same(
      await w.all(at, 'receivable', 'USD'),
      { papers: 5_000, account: 5_000 },
      '10 and 11 in, USD',
    );
    await w.use(p11, [p10[1], '30']);
    l.same(
      await w.all(at, 'receivable', 'USD'),
      { papers: 5_000, account: 5_000 },
      'and the use on again',
    );
    l.same(
      await w.all(at, 'receivable'),
      { papers: 40_499, account: 40_499 },
      'Cedar is back: 60.00 in',
    );
    l.told('books', await w.held(at));
    l.done();
  });
});
