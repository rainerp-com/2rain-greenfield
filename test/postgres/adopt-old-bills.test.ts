// postgres-suite: postgres-187 (estimate 102 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-2: the button over papers that came in without books. */
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { type Answered, ledgerOf } from '../helpers/older-papers-harbour.js';
import { withOlderPapersAct } from '../helpers/older-papers-act.js';
import { oldBills, TAKES_OLD_BILLS } from '../helpers/old-bills.js';
import { draftSettlement } from '../../packages/customization/src/linked-document-draft.js';
import { booksAuthored, type Json } from '../helpers/monthly-books-designs.js';
import {
  BILL,
  CREDIT,
  firstBefore,
  INVOICE,
  NS,
  olderPapersChain,
  PAYMENT,
  START,
} from '../helpers/older-papers-world.js';

/** Money that waits for the bank: with it an invoice can be paid online. */
const waiting = draftSettlement(
  booksAuthored(olderPapersChain()),
  'Mooring cash',
  {
    target: `${NS}:entity.${INVOICE}`,
    applicationLabel: 'Cash use',
    prefix: 'MW',
  },
) as unknown as Json;

test(
  'the button over papers that came in without books',
  { timeout: 900_000 },
  async (t) => {
    await withOlderPapersAct(
      'read-adopt-both',
      async (w) => {
        const l = ledgerOf(t);
        const { bringOld, notes, firstDay, taxInside } = oldBills(w);
        const [ash, elm] = [await w.supplier('Ash'), await w.supplier('Elm')];
        const say = (a: Answered) => ({
          kind: a.kind,
          says: a.says,
          sentence: a.sentence,
          left: a.left,
          stopped: a.stopped,
        });
        const number = async ([type, id]: readonly [string, string]) => {
          const x = w.table(`${NS}:entity.${type}`);
          return (
            await w.one<{ n: string }>(
              `SELECT ${x.column(`${NS}:field.${type}_number`)} AS n FROM ${x.name} WHERE record_id=$1`,
              [id],
            )
          ).n;
        };
        await t.test(
          'old bills, paid, credited, voided; then the books begin and the button is pressed',
          async () => {
            const at = await w.company('BOTH');
            const o1 = await bringOld(at, INVOICE, ash, 'OLD-1', '100.25');
            const o2 = await bringOld(at, INVOICE, ash, 'OLD-2', '60');
            const o3 = await bringOld(at, INVOICE, ash, 'OLD-3', '33');
            const o4 = await bringOld(at, INVOICE, ash, 'OLD-4', '44');
            const s1 = await bringOld(at, BILL, elm, 'S-1', '80.1');
            const pay = [
              PAYMENT,
              await w.paper(at, PAYMENT, ash, '120'),
            ] as const;
            await w.use(pay, [o1[1], '100.25'], [o2[1], '10']);
            const credit = [
              CREDIT,
              await w.paper(at, CREDIT, ash, '5'),
            ] as const;
            await w.voidIt(o3);
            await taxInside(at, o4);
            l.told(
              'the list without books',
              (await w.list(at)).rows.map((r) => [r.number, r.left, r.stays]),
            );
            l.told('the button without books', say(await w.look(at)));
            await w.begin(at);
            const { review, done } = await w.bringAll(at);
            l.told('review', review.lines);
            l.told('done', say(done));
            // OLD-1 100.25, OLD-2 60.00, payment 120.00 (110.25 used), credit 5.00: 35.25. Supplier 80.10. OLD-3 void and OLD-4 taxed stay out.
            l.same(
              [await w.tie(at), await w.tie(at, '2000')],
              [
                { papers: 3_525, account: 3_525 },
                { papers: -8_010, account: -8_010 },
              ],
              'in the books',
            );
            l.same(
              (await w.list(at)).rows.map((r) => r.number),
              ['OLD-4'],
              'the list afterwards',
            );
            l.same(
              await w.openingBills(at, INVOICE),
              3,
              'the page of old bills names each once (OLD-1, 2, 4)',
            );
            l.told('coverage', await w.coverage(at, o1));
            l.same(await w.payStand(at, o2), null, 'can be paid online');
            l.told('notes', await notes(o1));
            const again = await w.agree(at, [[o4]]).then(
              () => 'ok',
              (e: unknown) => String((e as Error).message),
            );
            l.told('the taxed one by hand', again);
            let twice = 'ok';
            try {
              await bringOld(at, INVOICE, ash, 'OLD-2', '60');
            } catch (e) {
              twice = String((e as Error).message).slice(0, 250);
            }
            l.told('OLD-2 a second time', twice);
            l.same(twice === 'ok', false, 'an old number twice');
            await w.voidIt(s1);
            l.same(
              await w.tie(at, '2000'),
              { papers: 0, account: 0 },
              'the supplier bill void',
            );
            let freed = 'ok';
            try {
              await bringOld(at, BILL, elm, 'S-1', '80.1');
            } catch (e) {
              freed = String((e as Error).message).slice(0, 250);
            }
            l.same(freed, 'ok', 'its number is free again');
            l.same(
              await w.tie(at, '2000'),
              { papers: -8_010, account: -8_010 },
              'and it came in with an entry',
            );
            await w.voidIt(credit);
            const t1 = await w.tie(at);
            l.same([t1.papers, t1.account], [4_025, 4_025], 'the credit void');
            const online = [
              INVOICE,
              await w.paper(at, INVOICE, ash, '9', { day: w.today() }),
            ] as const;
            l.told('coverage of today', await w.coverage(at, online));
            void number;
          },
        );
        await t.test(
          'a first day still to come: the list, the button, then the day comes',
          async () => {
            const at = await w.company('COMING');
            const ahead =
              new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 8) +
              '01';
            await w.begin(at, ahead);
            const p = [
              INVOICE,
              await w.paper(at, INVOICE, ash, '70', { day: w.today() }),
            ] as const;
            const bad = [
              INVOICE,
              await w.paper(at, INVOICE, ash, '80'),
            ] as const;
            const o = await bringOld(at, INVOICE, ash, 'OLD-9', '12');
            await w.voidIt(bad);
            l.same(
              await w.entriesOf(at),
              0,
              'nothing is booked before the day',
            );
            const list = await w.list(at);
            l.told(
              'the list before the day',
              list.rows.map((r) => [r.number, r.stays]),
            );
            l.told('the button before the day', say(await w.look(at)));
            await firstDay(at, firstBefore(START));
            const inside = await w.look(at);
            l.told('a day before these papers', [inside.kind, inside.lines]);
            await firstDay(at, START);
            const look = await w.look(at);
            l.told('papers of today under a day before today', [
              look.kind,
              look.lines,
            ]);
            void p;
            void o;
            void randomUUID;
            l.told(
              'the books read',
              await w.toldTo<unknown>(
                w.manager,
                'SELECT to_jsonb(f) AS told FROM platform.books_first_day($1) f',
                [at],
              ),
            );
          },
        );
        l.done();
      },
      [waiting, ...TAKES_OLD_BILLS],
    );
  },
);
