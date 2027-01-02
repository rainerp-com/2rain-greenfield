// postgres-suite: postgres-194 (estimate 111 s)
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
import { withOlderPapersAct } from '../helpers/older-papers-act.js';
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
          'an older paper keeps its company and type through review and entry',
          async () => {
            const at = await w.company('IN');
            const other = await w.company('OUT');
            await w.asOwner(
              'SELECT north_star_internal.ledger_provision_company($1)',
              [other],
            );
            const invoice = await issued(at, INVOICE, '100');
            const payment = await issued(at, PAYMENT, '40');
            await w.use(payment, [invoice[1], '40']);
            await w.begin(at);
            const entity = `${NS}:entity.${INVOICE}`;
            const to = (type: string) => `${NS}:entity.${type}`;
            const table = w.table(entity);
            const foreign = randomUUID();
            const draft = await w.world.invoke(`${INVOICE}_create`, {
              recordId: foreign,
              legalEntityId: other,
              values: {
                [`${NS}:field.${INVOICE}_name`]: 'Other draft',
                [`${NS}:field.${INVOICE}_currency`]: 'CAD',
                [`${NS}:field.${INVOICE}_document_date`]: START,
              },
              relations: { [`${NS}:relation.${INVOICE}_customer`]: party },
            });
            assert.equal(draft.outcome, 'succeeded', JSON.stringify(draft));
            // A draft has no lines and no issue. Give it the same local ID.
            const twin = await w.pool.query(
              `UPDATE ${table.name} SET record_id=$1 WHERE legal_entity_id=$2 AND record_id=$3`,
              [invoice[1], other, foreign],
            );
            assert.equal(twin.rowCount, 1);
            const list = await w.asOwner<{ record: string; amount: number }>(
              'SELECT record, total::integer AS amount FROM north_star_internal.open_item_older($1,$2) ORDER BY total DESC',
              [w.releaseId, at],
            );
            assert.deepEqual(
              list,
              [
                { record: invoice[1], amount: 100 },
                { record: payment[1], amount: 40 },
              ],
              'another company supplied an older paper',
            );
            const uses = (company: string, type: string, id: string) =>
              w.asOwner(
                'SELECT use_id FROM north_star_internal.open_item_uses_of($1,$2,$3)',
                [
                  w.releaseId,
                  company,
                  JSON.stringify([{ entity: to(type), record: id }]),
                ],
              );
            assert.equal((await uses(at, INVOICE, invoice[1])).length, 1);
            assert.equal((await uses(at, PAYMENT, payment[1])).length, 1);
            assert.equal(
              (await uses(other, INVOICE, invoice[1])).length,
              0,
              'a payment crossed companies',
            );
            assert.equal(
              (await uses(at, BILL, invoice[1])).length,
              0,
              'a payment matched another target type',
            );
            assert.equal(
              (await uses(at, BILL, payment[1])).length,
              0,
              'a payment matched another source type',
            );
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [w.tenantId, w.environmentId, w.manager],
              );
              const first = async (company: string | null) =>
                (
                  await client.query<{ begun: boolean }>(
                    'SELECT begun FROM platform.books_first_day_of($1,$2,$3,$4)',
                    [w.releaseId, entity, invoice[1], company],
                  )
                ).rows;
              assert.deepEqual(
                await first(null),
                [],
                'the first day guessed which company',
              );
              assert.deepEqual(
                await first(at),
                [{ begun: true }],
                'the first day lost the company',
              );
              assert.deepEqual(await first(other), [{ begun: false }]);
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
            const { review, done } = await w.bringAll(at);
            assert.ok(!JSON.stringify(review).includes('Other draft'));
            assert.equal(done.kind, 'done', JSON.stringify(done));
            await w.stands(at, 6000, 'the local papers alone entered');
            assert.equal(await w.entriesOf(other), 0);
            assert.deepEqual(
              await w.asOwner(
                'SELECT * FROM north_star_internal.open_item_ties($1,$2)',
                [w.releaseId, other],
              ),
              [],
            );
          },
        );

        await t.test(
          'what stays out is named with its reason, and the others go',
          async () => {
            const at = await w.company('ACT');
            const invoice = await issued(at, INVOICE, '100');
            const payment = await issued(at, PAYMENT, '40');
            await w.use(payment, [invoice[1], '40']);
            await issued(at, BILL, '80');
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
