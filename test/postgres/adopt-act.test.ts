// postgres-suite: postgres-978 (estimate 60 s)
/**
 * ADOPT-1, slice 2, on PostgreSQL: the button that brings older papers into the
 * books, as a person presses it. The review names what comes in, and every paper
 * that stays out with its reason; one yes brings the others in; the papers and the
 * account agree. The types are made up in the test, and no line of the program knows
 * them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftSettlement } from '../../packages/customization/src/linked-document-draft.js';
import {
  jumping,
  KEEPER,
  NO_TAX,
  withOlderPapersAct,
} from '../helpers/older-papers-act.js';
import { booksAuthored, type Json } from '../helpers/monthly-books-designs.js';
import {
  BILL,
  CREDIT,
  INVOICE,
  LINE_CREDIT,
  NS,
  olderPapersChain,
  PAYMENT,
  START,
} from '../helpers/older-papers-world.js';

/** Money that waits to be brought to the bank: with it an invoice can be paid online. */
const waiting = (() => {
  const change = draftSettlement(
    booksAuthored(olderPapersChain()),
    'Mooring cash',
    {
      target: `${NS}:entity.${INVOICE}`,
      applicationLabel: 'Cash use',
      prefix: 'MW',
    },
  );
  assert.ok(change);
  return change as unknown as Json;
})();

test(
  'older papers come into the books by one button',
  { timeout: 600_000 },
  async (t) => {
    await withOlderPapersAct(
      'adopt-act',
      async (w) => {
        const party = await w.supplier('Party A');
        const issued = async (
          at: string,
          type: string,
          amount: string,
          more: Parameters<typeof w.paper>[4] = {},
          who = party,
        ) => [type, await w.paper(at, type, who, amount, more)] as const;
        const numberOf = async ([type, id]: readonly [string, string]) => {
          const table = w.table(`northstar.app:entity.${type}`);
          return (
            await w.one<{ n: string }>(
              `SELECT ${table.column(`northstar.app:field.${type}_number`)} AS n FROM ${table.name} WHERE record_id=$1`,
              [id],
            )
          ).n;
        };

        await t.test(
          'what stays out is named with its reason, and the others go',
          async () => {
            const at = await w.company('ACT');
            const invoice = await issued(at, INVOICE, '100');
            const payment = await issued(at, PAYMENT, '40');
            await w.use(payment, [invoice[1], '40']);
            const bill = await issued(at, BILL, '80');
            const inside = await issued(at, INVOICE, '7', { day: START });
            const gone = await w.supplier('Party Gone');
            const nameless = await issued(at, INVOICE, '11', {}, gone);
            const taxed = await issued(at, INVOICE, '13');
            const withTaxed = await issued(at, PAYMENT, '5');
            await w.use(withTaxed, [taxed[1], '5']);
            const paid = await issued(at, INVOICE, '20');
            await w.use(await issued(at, PAYMENT, '20'), [paid[1], '20']);
            await w.pool.query(
              `UPDATE ${w.table('northstar.app:entity.party').name} SET archived_at=now() WHERE record_id=$1`,
              [gone],
            );
            await w.taxOn(taxed, at);

            const early = await w.list(at);
            assert.match(
              early.rows[0]!.stays!,
              /have not started/u,
              'a company without books is not told what the papers wait for',
            );
            await w.begin(at);
            const listed = await w.list(at);
            assert.equal(listed.rows.length, 7, 'what is all paid is listed');
            const opened = await w.look(at, null);
            assert.equal(opened.kind, 'ask');
            assert.deepEqual(
              opened.kind === 'ask' && opened.asks.map(({ id }) => id),
              ['tax'],
              'it asks about balances although none were typed',
            );
            const review = await w.look(at);
            assert.equal(review.kind, 'review', JSON.stringify(review));
            const all = review.lines.join('\n');
            const reasons = {
              [await numberOf(inside)]: /on or after|before the first day/u,
              [await numberOf(nameless)]: /was removed/u,
              [await numberOf(taxed)]: /Sales tax is inside/u,
              [await numberOf(withTaxed)]: new RegExp(
                `only together with ${await numberOf(taxed)}`,
                'u',
              ),
            };
            for (const [number, why] of Object.entries(reasons)) {
              const line = review.lines.find((one) => one.startsWith(number));
              assert.match(line ?? all, why, `${number} is not named with why`);
              assert.match(
                listed.rows.find((row) => row.number === number)!.stays!,
                why,
                'the list says something else than the act',
              );
            }
            assert.match(all, /Coming into the books: 3 papers/u);
            assert.match(all, /Staying out: 4 papers/u);
            assert.match(all, /on the 2 papers that come in: CAD 60/u);
            assert.match(all, /on the 1 paper that come in: CAD 80/u);
            assert.match(all, /2 papers of 0\.00 or with everything paid are/u);
            assert.match(all, /typed as an ordinary line is not seen/u);
            assert.equal(await w.entriesOf(at), 0, 'reading booked something');

            const { done } = await w.bringAll(at);
            assert.equal(done.kind, 'done', JSON.stringify(done));
            assert.match(
              JSON.stringify(done),
              /3 papers of 3 are in the books/u,
            );
            await w.stands(at, 6000, 'brought in by the button');
            await w.stands(at, -8000, 'the bill', '2000');
            assert.equal(await w.entriesOf(at), 3);
            const left = await w.list(at);
            assert.deepEqual(
              left.rows.map(({ number }) => number).sort(),
              Object.keys(reasons).sort(),
              'the list does not hold exactly what stayed out',
            );
            const none = await w.look(at);
            assert.equal(none.kind, 'refused');
            assert.match(none.lines.join('\n'), /Staying out: 4 papers/u);
          },
        );

        await t.test(
          'who sees only their own is told of the others by their number alone',
          async () => {
            const at = await w.company('OWN');
            const person = await w.warden('buyer', at);
            const mine = await issued(at, INVOICE, '30', {
              links: { [KEEPER]: person },
            });
            const theirs = await issued(at, INVOICE, '50');
            const bound = await issued(at, INVOICE, '60', {
              links: { [KEEPER]: person },
            });
            const other = await issued(at, INVOICE, '70');
            const payment = await issued(at, PAYMENT, '90');
            await w.use(payment, [bound[1], '45'], [other[1], '45']);
            await w.begin(at);
            const [hidden, alsoHidden] = [
              await numberOf(theirs),
              await numberOf(other),
            ];

            const listed = await w.listFor('buyer', at, w.ownInvoices);
            assert.deepEqual(
              listed.rows.map(({ rowId }) => rowId.split(' ')[1]).sort(),
              [mine[1], bound[1], payment[1]].sort(),
              'the list shows a paper this person may not see',
            );
            assert.equal(listed.partly, true, 'it passes for all there is');
            const engine = w.engineFor(w.ownInvoices);
            const key = randomUUID();
            const done = await w.as('buyer', async (view) => {
              const review = await engine.read(
                view,
                w.thing(at),
                { tax: 'no' },
                { filled: true, search: {} },
              );
              assert.ok(review.kind === 'review', JSON.stringify(review));
              const all = JSON.stringify(review);
              for (const secret of [theirs[1], other[1], hidden, alsoHidden])
                assert.ok(
                  !all.includes(secret),
                  'the act tells of a paper this person may not see',
                );
              assert.match(
                all,
                /2 more that you may not see; ask whoever may/u,
              );
              assert.match(
                all,
                /comes in only together with 1 more that you may not see/u,
              );
              return review.run({
                requestKey: key,
                proof: null,
                carry: null,
                stillAgreed: () => true,
              });
            });
            assert.equal(done.kind, 'done', JSON.stringify(done));
            await w.stands(at, 3000, 'only what this person may see came in');
            // Whoever sees them all brings in the rest.
            await w.bringAll(at);
            await w.stands(at, 3000 + 5000 + 4000, 'the rest came in');
          },
        );

        await t.test(
          'a kind that a role may not read is a number too, by the real button',
          async () => {
            const at = await w.company('KIND');
            await w.warden('buyer', at);
            const invoice = await issued(at, INVOICE, '30');
            const bill = await issued(at, BILL, '80');
            await w.begin(at);
            const listed = await w.list(at, 'buyer');
            assert.deepEqual(
              listed.rows.map(({ recordId }) => recordId),
              [invoice[1]],
            );
            assert.match(listed.untold ?? '', /^1 more that you may not see/u);
            const { review, done } = await w.bringAll(at, NO_TAX, 'buyer');
            assert.ok(!JSON.stringify(review).includes(bill[1]));
            assert.match(
              review.lines.join(' '),
              /1 more that you may not see/u,
            );
            assert.equal(done.kind, 'done', JSON.stringify(done));
            await w.stands(at, 3000, 'the invoice');
            await w.stands(at, 0, 'a bill nobody saw came in', '2000');
          },
        );

        await t.test(
          'a right that goes between two presses: the paper is a number again',
          async () => {
            const at = await w.company('LATER');
            const person = await w.warden('buyer', at);
            const paper = await issued(at, INVOICE, '30', {
              links: { [KEEPER]: person },
            });
            await w.begin(at);
            const key = randomUUID();
            const press = (now?: () => number) =>
              w.as('buyer', async (view) => {
                const seen = await w
                  .engineFor(w.ownInvoices, now)
                  .read(
                    view,
                    w.thing(at),
                    { tax: 'no' },
                    { filled: true, search: {}, requestKey: key },
                  );
                assert.ok(seen.kind === 'review', JSON.stringify(seen));
                return seen.run({
                  requestKey: key,
                  proof: null,
                  carry: null,
                  stillAgreed: () => true,
                });
              });
            // The yes alone, as if the page had been closed behind it.
            const first = await press(jumping());
            assert.ok(first.kind === 'done' && first.carry, 'it did not stop');
            assert.equal(await w.entriesOf(at), 0);
            await w.pool.query(
              'UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(),unlinked_by=principal_id WHERE record_id=$1',
              [person],
            );
            const done = await press();
            assert.equal(done.kind, 'done', JSON.stringify(done));
            assert.equal(
              await w.entriesOf(at),
              0,
              'an unseen paper was entered',
            );
            const said = JSON.stringify(done);
            assert.match(said, /1 more that you may not see/u);
            assert.ok(!said.includes(await numberOf(paper)), 'it was named');
          },
        );

        await t.test(
          'what changed since the yes, and an answer that says stop',
          async () => {
            const at = await w.company('CHANGED');
            const invoice = await issued(at, INVOICE, '100');
            const second = await issued(
              at,
              INVOICE,
              '10',
              {},
              await w.supplier('Party B'),
            );
            const credit = await issued(at, CREDIT, '30');
            await w.begin(at);
            const review = await w.look(at);
            await w.use(credit, [invoice[1], '30']);
            const late = await w.say(at, review);
            assert.equal(
              late.kind,
              'refused',
              'a list nobody read was agreed to',
            );
            assert.equal(late.kind === 'refused' && late.reason, 'changed');
            assert.equal(await w.entriesOf(at), 0);

            const tax = await w.look(at, { tax: 'yes' });
            assert.equal(tax.kind === 'refused' && tax.reason, 'tax');
            const unsaid = await w.look(at, {});
            assert.equal(unsaid.kind, 'ask', 'nobody asked about typed tax');

            // Behind the yes the customer of one is removed: it alone stays out.
            const again = await w.look(at);
            const key = randomUUID();
            await w.agreeAs('manager', at, again, key);
            await w.pool.query(
              `UPDATE ${w.table('northstar.app:entity.party').name} SET archived_at=now() WHERE record_id=(SELECT ${w.table(`northstar.app:entity.${INVOICE}`).column(`northstar.app:relation.${INVOICE}_customer`)} FROM ${w.table(`northstar.app:entity.${INVOICE}`).name} WHERE record_id=$1)`,
              [second[1]],
            );
            const done = await w.say(at, again, { key });
            assert.equal(done.kind, 'done', JSON.stringify(done));
            await w.stands(at, 7000, 'the others did not go');
            assert.match(JSON.stringify(done), /1 paper stayed out/u);
            // The same form again does nothing a second time.
            const twice = await w.say(at, again, { key });
            assert.equal(twice.kind, 'done', JSON.stringify(twice));
            assert.equal(await w.entriesOf(at), 2, 'a paper came in twice');
          },
        );

        await t.test(
          'afterwards: posted, paid online, and lines of it not credited',
          async () => {
            const at = await w.company('AFTER');
            const invoice = await issued(at, INVOICE, '100');
            await w.begin(at);
            assert.equal(await w.coverage(at, invoice), 'booksNotStarted');
            assert.equal(await w.payStand(at, invoice), 'pay.books');
            await w.bringAll(at);
            assert.equal(await w.coverage(at, invoice), 'posted');
            assert.equal(await w.payStand(at, invoice), null);
            assert.equal(
              await w.openingBills(at, INVOICE),
              0,
              'it stands among the bills of another program',
            );
            await assert.rejects(
              issued(at, LINE_CREDIT, '10', {
                credits: invoice[1],
                day: w.today(),
              }),
              (error: Error) => {
                assert.match(error.message, /a credit that stands by itself/u);
                assert.doesNotMatch(error.message, /journal entry/u);
                return true;
              },
            );
            await w.voidIt(invoice);
            await w.stands(at, 0, 'made void');
            assert.equal(await w.coverage(at, invoice), 'posted');
          },
        );
      },
      [waiting],
    );
  },
);
