// postgres-suite: postgres-749 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: the supplier's paper is booked in one press. The
 * order, the arrival on the day the goods came with its entry, and the drafted
 * bill all stand, or nothing does. The bill's own button then issues it. And an
 * arrival that is there is taken in, or sent back, by an action of its own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BOOK_IT,
  billFirstDesign,
  bookIt,
  D,
  id,
  looseArrivals,
  looseBills,
  looseReturns,
  R,
  step,
} from '../helpers/bill-first-design.js';
import {
  ago,
  dayOf,
  instantOf,
  withBillFirst,
} from '../helpers/bill-first-world.js';
import { countBooks } from '../helpers/count-books-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';

const operation = (local: string) => id('operation', local);
const press = operation(`${R.paper}_action_book_it`);
const receive = operation(`${D.arrival}_action_receive_stock`);
const sendBack = operation(`${D.sent}_action_move_goods`);

const design = [
  [D.arrival, `${D.arrival}_action_receive_stock`] as const,
  [D.sent, `${D.sent}_action_move_goods`] as const,
].reduce(
  (of, [type, does]) => step(of, type, 'Mark ready', { operation: does }),
  looseReturns(
    looseBills(looseArrivals(bookIt(billFirstDesign(), BOOK_IT.slice(0, -1)))),
  ),
);

test('BILL-FIRST-1: the paper that came first, in one press', async (t) => {
  await withBillFirst('bill-first-chain', design, async (w) => {
    for (const op of [w.operation.receive, receive, sendBack])
      await w.books.enable(op);
    const at = { came: dayOf(ago(5)), billed: dayOf(ago(1)), today: dayOf() };
    const checked = async (item: string, more = {}) => {
      const paper = await w.paper(item, more);
      await w.move(R.paper, paper, 'check');
      return paper;
    };
    type Looked = Awaited<ReturnType<typeof w.look>>;
    /** What the page says of each step that does something. */
    const said = ({ review }: Looked) =>
      (review.actionLines ?? []).flatMap(({ notes }) => notes ?? []);
    const why = ({ review }: Looked) =>
      [
        review.stopped,
        ...(review.actionLines ?? []).map(({ refusal }) => refusal),
      ]
        .flatMap((one) => (one instanceof Error ? [one.message] : []))
        .join(' ');
    /** The entries this wrote, and how many records of each type it made. */
    const wrote = async (run: () => Promise<unknown>) => {
      const count = async () => [
        (await w.all(R.order)).length,
        (await w.all(R.arrival)).length,
        (await w.all(R.bill)).length,
      ];
      const [entries, records] = [(await w.journal()).length, await count()];
      await run();
      const now = await count();
      return {
        entries: (await w.journal()).slice(entries),
        made: now.map((one, i) => one - records[i]!),
      };
    };
    const NOTHING = { entries: [], made: [0, 0, 0] };
    const taken = (day: string) =>
      `${day}: inventory_asset 12000, accrued_liability -12000`;

    await t.test('order, arrival and the drafted bill', async () => {
      const paper = await checked(await w.item('REED'));
      const drafts = await w.all(R.bill);
      // To look is to do nothing.
      let looked!: Looked;
      assert.deepEqual(
        await wrote(async () => (looked = await w.look(paper, press))),
        NOTHING,
      );
      assert.equal(why(looked), '');
      assert.ok(looked.grant);
      const key = randomUUID();
      assert.deepEqual(await wrote(() => w.say(looked, press, key)), {
        entries: [taken(at.came)],
        made: [1, 1, 1],
      });
      // The answer was lost and the page is sent again; then somebody else's
      // yes to what they read before.
      assert.deepEqual(await wrote(() => w.say(looked, press, key)), NOTHING);
      assert.deepEqual(
        await wrote(() => assert.rejects(w.say(looked, press))),
        NOTHING,
      );
      const [bill, ...more] = (await w.all(R.bill)).filter(
        (one) => !drafts.includes(one),
      );
      assert.deepEqual(more, []);
      assert.deepEqual(
        (await wrote(() => w.confirm(bill!, w.operation.issue))).entries,
        [`${at.billed}: accrued_liability 12000, payable -12000`],
      );
      await w.agree('one press, and the bill');
    });

    await t.test('two people press at once', async () => {
      const paper = await checked(await w.item('TWICE'));
      const [one, two] = [
        await w.look(paper, press),
        await w.look(paper, press),
      ];
      let ends: readonly PromiseSettledResult<unknown>[] = [];
      assert.deepEqual(
        await wrote(async () => {
          ends = await Promise.allSettled([
            w.say(one, press),
            w.say(two, press),
          ]);
        }),
        { entries: [taken(at.came)], made: [1, 1, 1] },
      );
      assert.deepEqual(ends.map(({ status }) => status).sort(), [
        'fulfilled',
        'rejected',
      ]);
    });

    await t.test('goods of an item that moved since', async () => {
      const item = await w.item('MOVED');
      const [early, late] = [await checked(item), await checked(item)];
      const later = await checked(item, { came: dayOf(ago(2)) });
      const before = await w.look(early, press);
      assert.ok(before.grant);
      await w.say(await w.look(later, press), press);
      // It moved after this was read: nothing happens, and it is read again.
      assert.deepEqual(
        await wrote(() =>
          assert.rejects(w.say(before, press), (error) => {
            assert.match(
              String(
                (error as { details?: { message?: string } }).details?.message,
              ),
              /changed since you read it, so nothing was done/u,
            );
            return true;
          }),
        ),
        NOTHING,
      );
      const looked = await w.look(early, press);
      assert.match(
        said(looked).join(' '),
        new RegExp(
          `moved on ${dayOf(ago(2))}, so these goods come in on ${dayOf(ago(2))}, right after that, and not on ${at.came}`,
          'u',
        ),
      );
      assert.deepEqual((await wrote(() => w.say(looked, press))).entries, [
        taken(dayOf(ago(2))),
      ]);
      await w.say(await w.look(late, press), press);
      await w.agree('after its last movement');
    });

    await t.test(
      'too far back, a closed month, a missing account',
      async () => {
        const refused = async (paper: string, words: RegExp) => {
          let looked!: Looked;
          assert.deepEqual(
            await wrote(async () => (looked = await w.look(paper, press))),
            NOTHING,
          );
          assert.equal(looked.grant, undefined, 'a yes was offered');
          assert.match(why(looked), words);
        };
        await refused(
          await checked(await w.item('EIGHT'), { came: dayOf(ago(8)) }),
          /7 day|7 days/u,
        );
        const paper = await checked(await w.item('CLOSED'));
        const books = (through: string | null) =>
          setClosedThroughAsOwner(
            w.pool,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [w.company, through],
          );
        await books(dayOf(ago(4)));
        await refused(
          paper,
          new RegExp(
            `closed through ${dayOf(ago(4))}, so these goods cannot come in on ${at.came}\\. Nothing was done`,
            'u',
          ),
        );
        await books(null);
        const account = (active: boolean) =>
          w.scoped(
            `SELECT north_star_internal.ledger_put_account(company_id,account_id,account_code,kind_role_id,label,$2)
             FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='2100'`,
            [w.company, active],
            true,
          );
        await account(false);
        await refused(paper, /not in use\. Nothing was done/u);
        await account(true);
        assert.deepEqual(
          (await wrote(async () => w.say(await w.look(paper, press), press)))
            .entries,
          [taken(at.came)],
        );
      },
    );

    await t.test('goods that a count found before their paper', async () => {
      await w.account('5200', 'stock_differences');
      const c = await countBooks(
        {
          world: w.world,
          runtime: w.runtime,
          manager: { headers: { cookie: 'northstar-demo-actor=manager' } },
          ns: 'northstar.app:',
          location: w.location,
          pool: w.pool,
        } as unknown as Parameters<typeof countBooks>[0],
        {} as Parameters<typeof countBooks>[1],
      );
      const item = await w.item('FOUND');
      const count = await c.counting([{ item, physical: '10' }]);
      const step = await c.review(count);
      await c.post(step, { [count.lines[0]!]: 'CAD 12' });
      // They came five days ago; the count put them in stock today.
      const paper = await checked(item);
      const looked = await w.look(paper, press);
      assert.ok(looked.grant, 'it is said, not refused');
      const told = said(looked).join(' ');
      assert.match(
        told,
        new RegExp(
          `Counted since ${at.came}: .+ by .+\\. If that count found these goods, they are in stock already and would stand twice\\.`,
          'u',
        ),
      );
      // One of another item that nobody counted says nothing of a count.
      const other = await w.look(await checked(await w.item('NEW')), press);
      assert.doesNotMatch(said(other).join(' '), /Counted since/u);
    });

    await t.test('goods that are there, taken in and sent back', async () => {
      const item = await w.item('OWN');
      const arrival = await w.create(
        D.arrival,
        { name: 'Loose', currency: 'CAD', received_at: instantOf(ago(3)) },
        {
          location: w.location,
          paper: await w.paper(item),
          supplier: w.supplierId,
        },
      );
      const line = await w.create(
        `${D.arrival}_lines`,
        {
          line_number: '1',
          description: 'Reeds',
          received: '10',
          unit: 'EA',
          unit_cost: '12',
          amount: '120',
        },
        { parent: arrival, product: item, stock_location: w.location },
      );
      const ready = operation(`${D.arrival}_action_mark_ready`);
      const looked = await w.look(arrival, ready);
      assert.equal(why(looked), '');
      assert.deepEqual((await wrote(() => w.say(looked, ready))).entries, [
        taken(dayOf(ago(3))),
      ]);
      const back = await w.create(
        D.sent,
        { name: 'Back', sent_back_at: instantOf(new Date()) },
        { arrival },
      );
      await w.create(
        `${D.sent}_lines`,
        { line_number: '1', description: 'Broken', quantity: '2', unit: 'EA' },
        { parent: back, arrival_line: line },
      );
      const send = operation(`${D.sent}_action_mark_ready`);
      const going = await w.look(back, send);
      assert.equal(why(going), '');
      assert.deepEqual((await wrote(() => w.say(going, send))).entries, [
        `${at.today}: accrued_liability 2400, inventory_asset -2400`,
      ]);
      await w.agree('by an action of their own');
    });
  });
});
