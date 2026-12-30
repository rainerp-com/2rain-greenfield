// postgres-suite: postgres-868 (estimate 150 s)
/**
 * CARD-1, the whole way of a statement that owes: 2,310.40 comes in, is booked and
 * matched, its papers are on its lines, and paying it counts no cost twice, by the day
 * it was bought and by when it was paid. The same on a tab at a quarry, which is no card.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  HELD,
  KEPT_BY,
  RECONCILE,
  SLIP,
  withCards,
  type CardWorld,
} from '../helpers/card-lines-world.js';
import { asking, askingParts, ASKING } from '../helpers/card-asked-design.js';
import { firstOf, NS } from '../helpers/monthly-books-world.js';
import { whenPaid } from '../helpers/when-paid-world.js';

const month = firstOf(-1).slice(0, 8);
const day = (of: number) => `${month}${String(of).padStart(2, '0')}`;
const cents = (amount: number) =>
  (amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
const plain = (amount: number) => (amount / 100).toFixed(2);
/** Sixteen purchases of 2,310.40 together; no two alike. */
const BOUGHT = [
  8000, 9640, 1275, 4410, 23050, 610, 15500, 2999, 7825, 31000, 1840, 12065,
  45230, 5550, 38846, 23200,
];

/** Buys on an account that owes, books and matches it all, and pays it whole. */
async function paidWhole(
  w: CardWorld,
  on: string,
  code: string,
  bought: readonly number[],
) {
  const total = bought.reduce((sum, one) => sum + one, 0);
  await w.takesLines(on, code);
  const rows = bought.map(
    (amount, at) =>
      `${day(at + 1)},Shop ${code} ${String(at)},${plain(amount)},`,
  );
  const balances = { opening: '0', closing: plain(total) };
  const short = await w.bringIn(on, code, rows.slice(1), balances);
  assert.equal(short.done, null);
  assert.match(
    short.review.text,
    new RegExp(`${cents(bought[0]!)} is missing between them`, 'u'),
  );
  const came = await w.bringIn(on, code, rows, balances);
  assert.match(
    came.done?.text ?? '',
    new RegExp(`${String(bought.length)} lines came in`, 'u'),
    came.review.text.slice(-900),
  );
  for (const [at, amount] of bought.entries()) {
    await w.f.write(COMPANY, day(at + 1), [
      ['6000', 'D', amount],
      [code, 'C', amount],
    ]);
    const said = await w.match(await w.lineOf(`Shop ${code} ${String(at)}`), [
      `-${cents(amount)}`,
    ]);
    assert.match(said, /The line is matched/u);
  }
  const { review, done } = await w.agreed(w.press(HELD, 'moveMoney', on), {
    company: COMPANY,
    from: '1010',
    to: code,
    amount: plain(total),
    currency: 'CAD',
    day: day(28),
  });
  assert.match(review.text, /then owes that much less/u);
  assert.match(done.text, /is booked/u);
  await w.bringIn(on, code, [`${day(28)},Paid ${code},,${plain(total)}`], {
    opening: plain(total),
    closing: '0',
  });
  assert.match(
    await w.match(await w.lineOf(`Paid ${code}`), [cents(total)]),
    /The line is matched/u,
  );
  return total;
}

test(
  'a statement of 2,310.40 and what is paid on it',
  { timeout: 900_000 },
  async (t) => {
    const design = askingParts();
    await withCards(
      'card-lines',
      async (w) => {
        const a = await asking(w, design.buttons);
        const ben = await w.person('Ben Okafor', 'buyer');
        await w.g.holds('buyer', COMPANY, [RECONCILE]);
        const mine = await w.held('Card of Ben', ben);
        const on = await w.held('Harbour cards', null);
        await w.account('2150', 'other_current_liability', 'Fuel card');
        await w.account('2160', 'loan', 'Tab at the quarry');
        await w.account('2170', 'accrued_liability', 'Costs still owed');
        await w.takesLines(on, '1010').catch(() => undefined);
        const principalId = await w.principalOf('manager');
        /** What counts by when it was paid: "day account", in cents. */
        const costs = async () => {
          const counted: Record<string, number> = {};
          for (const row of await whenPaid(
            { ...w, company: COMPANY, principalId },
            'paid',
            firstOf(-2),
            firstOf(1),
          ))
            if (row.counts === 'yes') {
              const on =
                row.account === '2170' ? `${row.day} 2170` : row.account!;
              counted[on] = (counted[on] ?? 0) - row.amount;
            }
          return counted;
        };

        /** Asks for the paper of a booked line; its holder finds it and sends a photo. */
        const askedAndGiven = async (code: string, at: number) => {
          const words = `Shop ${code} ${String(at)}`;
          const line = await w.lineOf(words);
          const seen = await a.slip(line, { day: day(at + 1) });
          assert.ok(seen.offered, seen.text.slice(-1200));
          assert.match(seen.text, /Ben Okafor/u);
          assert.match(await seen.yes(), /It is made/u);
          const [{ record }] = (await a.makes(line)) as [{ record: string }];
          const stands = async () =>
            (await w.said('buyer')).find((one) => one.startsWith(`${words} |`));
          assert.match((await stands())!, /Asked for, no file yet$/u);
          const page = await fetch(w.recordUrl(SLIP, record, {}, COMPANY), {
            headers: { cookie: 'northstar-demo-actor=buyer' },
          });
          const text = w.mainOf(await page.text());
          assert.ok(text.includes(words), text.slice(0, 900));
          await w.photo(SLIP, record, 'buyer');
          assert.match((await stands())!, /There$/u);
        };

        await t.test(
          'it is booked and matched whole, 14 papers are on it, two are asked for from their holder, and paying it counts nothing twice',
          async () => {
            assert.equal(await paidWhole(w, on, '2150', BOUGHT), 231040);
            const books = await w.books();
            assert.equal(books['6000'], '231040');
            assert.equal(books['2150'], '0');
            assert.equal(books['1010'], '-231040');
            assert.deepEqual(await costs(), { 6000: 231040 });
            for (const [at, amount] of BOUGHT.entries()) {
              if (at === 3 || at === 11) continue;
              const slip = await w.slip(
                `Slip ${String(at)}`,
                day(at + 1),
                String(amount / 100),
              );
              const line = await w.lineOf(`Shop 2150 ${String(at)}`);
              await w.agreed(w.press(SLIP, 'tieToLine', slip), { line });
              await w.photo(SLIP, slip);
            }
            const said = await w.said();
            assert.equal(
              said.filter((one) => one.endsWith('| There')).length,
              14,
              said.join('\n'),
            );
            assert.deepEqual(
              said.filter((one) => one.endsWith('| Missing')),
              [
                'Shop 2150 11 | -120.65 CAD | - | Missing',
                'Shop 2150 3 | -44.10 CAD | - | Missing',
              ],
            );
            assert.ok(
              said.includes('Paid 2150 | 2,310.40 CAD | - | Needs none'),
            );
            assert.equal(
              (await w.papers('manager', COMPANY, 'Missing')).length,
              2,
            );

            // The two that are missing are asked for from whoever holds the card.
            await w.agreed(w.press(HELD, 'sayHolder', mine), {
              account: w.accounts.get(`${COMPANY} 2150`)!,
              link: KEPT_BY,
              from: day(1),
            });
            const was = await w.entries();
            for (const at of [3, 11]) await askedAndGiven('2150', at);
            const whole = await w.said();
            assert.equal(
              whole.filter((one) => one.endsWith('| There')).length,
              16,
              whole.join('\n'),
            );
            assert.equal(
              (await w.papers('manager', COMPANY, 'Missing')).length,
              0,
            );
            // Nothing was booked by it, and the card is paid with no cost twice.
            assert.equal(await w.entries(), was);
            assert.deepEqual(await w.books(), books);
            assert.deepEqual(await costs(), { 6000: 231040 });
          },
        );

        await t.test(
          'the same on a tab that is no card, and on an account for costs still owed',
          async () => {
            await paidWhole(w, on, '2160', [5500, 1235]);
            // Its papers are asked for in the same way.
            await w.agreed(w.press(HELD, 'sayHolder', mine), {
              account: w.accounts.get(`${COMPANY} 2160`)!,
              link: KEPT_BY,
              from: day(1),
            });
            await askedAndGiven('2160', 1);
            assert.deepEqual(await costs(), { 6000: 231040 + 6735 });
            await paidWhole(w, on, '2170', [700, 1300]);
            const books = await w.books();
            assert.equal(books['6000'], String(231040 + 6735 + 2000));
            assert.deepEqual([books['2160'], books['2170']], ['0', '0']);
            // Costs still owed wait for their money: once, on the day of paying.
            assert.deepEqual(await costs(), {
              6000: 231040 + 6735,
              [`${day(28)} 2170`]: 2000,
            });
          },
        );

        await t.test(
          'a supplier’s bill is paid by card: through a cash account that is at nothing after it',
          async () => {
            await w.account('1020', 'cash', 'Paid by card, passing through');
            const shop = await w.supplier('Chandler');
            const before = await w.books();
            const bill = await w.bill(shop, 'Anchor', '412.5', day(20));
            const PAID = 'custom_office_payment';
            const payment = randomUUID();
            const own = (local: string) => `${NS}:field.${PAID}_${local}`;
            await w.g.done(`${PAID}_create`, {
              recordId: payment,
              legalEntityId: COMPANY,
              values: {
                [own('name')]: 'By card',
                [own('currency')]: 'CAD',
                [own('document_date')]: day(21),
                [own('amount')]: '412.5',
              },
              relations: { [`${NS}:relation.${PAID}_supplier`]: shop },
            });
            await w.issue(PAID, payment, w.accounts.get(`${COMPANY} 1020`));
            await w.g.done('custom_office_allocation_create', {
              recordId: payment,
              expectedRevision: 2,
              arguments: {
                lines: [
                  {
                    applicationId: randomUUID(),
                    target: bill,
                    amount: '412.5',
                  },
                ],
              },
            });
            await w.bringIn(on, '2150', [`${day(21)},Chandler,412.50,`], {
              opening: 'none',
            });
            const line = await w.lineOf('Chandler');
            await w.agreed(w.press(BILL, 'tieToLine', bill), { line });
            const { review } = await w.agreed(w.press(HELD, 'moveMoney', on), {
              company: COMPANY,
              from: '2150',
              to: '1020',
              amount: '412.50',
              currency: 'CAD',
              day: day(21),
            });
            assert.match(review.text, /then owes that much more/u);
            assert.match(
              await w.match(line, ['-412.50']),
              /The line is matched/u,
            );
            const after = await w.books();
            const moved = Object.fromEntries(
              Object.entries(after).flatMap(([code, net]) => {
                const by = Number(net) - Number(before[code] ?? 0);
                return by ? [[code, by]] : [];
              }),
            );
            assert.equal(moved['2150'], -41250);
            assert.equal(after['1020'], '0');
            assert.deepEqual(
              Object.values(moved).sort((a, b) => a - b),
              [-41250, 41250],
              JSON.stringify(moved),
            );
            const [open] = (await w.documents(`${NS}:entity.${BILL}`)).filter(
              ({ id }) => id === bill,
            );
            assert.equal(open!.balance, '0');
          },
        );

        await t.test(
          'at the same moment a paper in the books is put on a line and the line is booked otherwise: one of the two',
          async () => {
            const shop = await w.supplier('Sail loft');
            const bill = await w.bill(shop, 'Sail', '77', day(22));
            await w.bringIn(on, '2150', [`${day(22)},Sail loft,77.00,`], {
              opening: 'none',
            });
            await w.f.write(COMPANY, day(22), [
              ['6000', 'D', 7700],
              ['2150', 'C', 7700],
            ]);
            const line = await w.lineOf('Sail loft');
            const tie = w.press(BILL, 'tieToLine', bill);
            const [paper, match] = [
              await tie.review({ line }),
              await w.toMatch(line, ['-77.00']),
            ];
            const [tied, matched] = await Promise.all([
              tie.yes(paper).then(({ text }) => text),
              match.yes(),
            ]);
            assert.equal(
              Number(/is on its line/u.test(tied)) +
                Number(/The line is matched/u.test(matched)),
              1,
              `${tied}\n${matched}`,
            );
          },
        );

        await t.test(
          'asked for and booked by hand at the same moment: one of the two',
          async () => {
            await w.bringIn(on, '2150', [`${day(23)},Same moment,63.00,`], {
              opening: 'none',
            });
            await w.f.write(COMPANY, day(23), [
              ['6000', 'D', 6300],
              ['2150', 'C', 6300],
            ]);
            const line = await w.lineOf('Same moment');
            const [ask, match] = [
              await a.receipt(line, { day: day(23) }),
              await w.toMatch(line, ['-63.00']),
            ];
            const [made, matched] = await Promise.all([ask.yes(), match.yes()]);
            assert.equal(
              Number(/It is made/u.test(made)) +
                Number(/The line is matched/u.test(matched)),
              1,
              `${made}\n${matched}`.slice(-2500),
            );
          },
        );

        await t.test(
          'a file is taken back and the right one comes in: the papers go along',
          async () => {
            await w.account('2180', 'other_current_liability', 'Second card');
            await w.takesLines(on, '2180');
            const file = (more: readonly string[], closing: string) =>
              w.bringIn(on, '2180', [`${day(3)},Bolts,12.40,`, ...more], {
                opening: '0',
                closing,
              });
            await file([`${day(4)},Nuts,3.00,`], '15.40');
            const slip = await w.slip('Bolts', day(3), '12.4');
            await w.agreed(w.press(SLIP, 'tieToLine', slip), {
              line: await w.lineOf('Bolts'),
            });
            const back = await w.takeBack('2180');
            assert.equal(back.checked, 'Yes');
            assert.match(back.text, /1 papers are on these lines/u);
            assert.match(await back.yes(), /2 lines were taken back/u);
            assert.ok(!(await w.said()).some((one) => one.startsWith('Bolts')));
            await file([`${day(4)},Nuts,3.50,`], '15.90');
            assert.ok(
              (await w.said()).includes(
                'Bolts | -12.40 CAD | - | Asked for, no file yet',
              ),
            );
          },
        );

        await t.test(
          '10,000 lines and their papers are read within a second',
          async (s) => {
            await w.account('2190', 'other_current_liability', 'Busy card');
            const id = w.accounts.get(`${COMPANY} 2190`)!;
            await w.asOwner(
              `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                 first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
               SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','busy.csv',repeat('a',64),$3::date,$3::date,false,10000,0,gen_random_uuid(),gen_random_uuid()
                 FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
             INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
               SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,n,$3::date,-100-n,'Busy '||n FROM i, generate_series(1,10000) n`,
              [COMPANY, id, day(10), w.releaseId],
            );
            const [record] = await w.asOwner<{ id: string }>(
              `SELECT record_id AS id FROM platform.bank_line_papers LIMIT 1`,
            );
            assert.ok(record);
            await w.asOwner(
              `INSERT INTO platform.bank_line_papers (tenant_id,environment_id,company_id,line_id,entity_id,record_id,added_by,added_key)
               SELECT l.tenant_id,l.environment_id,l.company_id,l.line_id,$1,$2,gen_random_uuid(),gen_random_uuid()
                 FROM platform.bank_lines l WHERE l.words LIKE 'Busy %' AND l.place <= 5000`,
              [`${NS}:entity.${SLIP}`, record.id],
            );
            await w.asOwner('ANALYZE platform.bank_lines');
            await w.asOwner('ANALYZE platform.bank_line_papers');
            const times: number[] = [];
            for (let at = 0; at < 3; at += 1) {
              const from = performance.now();
              const rows = await w.asOwner<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.active_release_pointers p
                 CROSS JOIN LATERAL (SELECT set_config('north_star.principal_id',$2,true)) who
                 CROSS JOIN LATERAL north_star_internal.bank_source_papers($1,p.release_id,p.fence,false) x
                WHERE p.release_id=$3`,
                [COMPANY, principalId, w.releaseId],
              );
              times.push(performance.now() - from);
              assert.ok(Number(rows[0]!.n) > 10_000, rows[0]!.n);
            }
            s.diagnostic(
              `the list: ${times.map((ms) => String(Math.round(ms))).join(', ')} ms`,
            );
            assert.ok(Math.min(...times) < 1000, String(times));
            // A press may match 500 lines: what each asks of its papers is found by keys.
            const from = performance.now();
            const [asked] = await w.asOwner<{ n: string }>(
              `SELECT count(p.paper_id)::text AS n FROM (SELECT line_id FROM platform.bank_lines WHERE words LIKE 'Busy %' ORDER BY place DESC LIMIT 500) l
               LEFT JOIN LATERAL north_star_internal.bank_papers($1,$2,ARRAY[l.line_id],NULL) p ON true`,
              [w.releaseId, COMPANY],
            );
            const each = performance.now() - from;
            s.diagnostic(
              `500 lines one by one: ${String(Math.round(each))} ms`,
            );
            assert.equal(asked!.n, '0');
            assert.ok(each < 5000, String(each));
          },
        );
      },
      {},
      ASKING,
      design.last,
    );
  },
);
