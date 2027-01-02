// postgres-suite: postgres-710 (estimate 103 s)
/**
 * ADOPT-1, slice 2, on PostgreSQL: who brings older papers in is asked of each paper
 * whether they may see it, at the list and at every press, and is told of the others
 * by their number alone. The functions of the database behind it ask the right to set
 * up the books again, and tell of nobody else's yes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  olderNames,
  olderPaperKey,
  stillSeen,
} from '../../packages/postgres-provider/src/older-papers.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import type { Json } from '../helpers/monthly-books-designs.js';

import {
  jumping,
  KEEPER,
  NO_TAX,
  withOlderPapersAct,
  type OlderPapersActWorld,
} from '../helpers/older-papers-act.js';
import {
  ACT,
  BILL,
  INVOICE,
  NS,
  issueRight,
  PAYMENT,
  saidBy,
} from '../helpers/older-papers-world.js';

const withFees = (run: (w: OlderPapersActWorld) => Promise<void>) =>
  withOlderPapersAct('adopt-seen', run, [
    {
      kind: 'addRecordType',
      label: 'Signal keeper',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    ...(openDocument(
      `${NS}:entity.custom_signal_fees`,
      'Signal fees',
      `${NS}:entity.custom_signal_keeper`,
      'SF',
    ) as unknown as Json[]),
  ]);

test(
  'older papers a person may not see are a number and no more',
  { timeout: 600_000 },
  async (t) => {
    await withFees(async (w) => {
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
            assert.match(all, /2 more that you may not see; ask whoever may/u);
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
          assert.match(review.lines.join(' '), /1 more that you may not see/u);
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
          assert.equal(await w.entriesOf(at), 0, 'an unseen paper was entered');
          const said = JSON.stringify(done);
          assert.match(said, /1 more that you may not see/u);
          assert.ok(!said.includes(await numberOf(paper)), 'it was named');
        },
      );

      await t.test(
        'the same record ID in another company gives no ownership here',
        async () => {
          const at = await w.company('EAST');
          const other = await w.company('WEST');
          const person = await w.warden('buyer', at);
          const record = await w.paper(at, INVOICE, party, '70', {
            links: { [KEEPER]: person },
          });
          const invoice = { entity: `${NS}:entity.${INVOICE}`, record };
          const payment = { entity: `${NS}:entity.${PAYMENT}`, record };
          const own = w.ownInvoices().own.get(`${NS}:query.${INVOICE}_list`)!;
          const rights = new Map([[invoice.entity, own]]);
          await w.as('buyer', async (view) => {
            const read = (company: string) =>
              stillSeen(
                w.runtimePool,
                view,
                company,
                [invoice, payment],
                rights,
              );
            const known = await read(at);
            assert.ok(known.has(olderPaperKey(at, invoice)));
            assert.ok(!known.has(olderPaperKey(at, payment)));
            assert.equal(
              (await read(other)).size,
              0,
              'the ownership read matched the wrong company',
            );
          });
        },
      );

      await t.test(
        'an equal party ID on a different type carries no label across',
        async () => {
          const company = await w.company('LABELS');
          const invoice = {
            entity: `${NS}:entity.${INVOICE}`,
            record: randomUUID(),
            party,
          };
          const other = {
            entity: `${NS}:entity.custom_signal_fees`,
            record: randomUUID(),
            party,
          };
          const many = Array.from({ length: 20 }, () => ({
            ...invoice,
            record: randomUUID(),
            party: randomUUID(),
          }));
          const names = await w.as('manager', (view) =>
            olderNames(
              w.runtimePool,
              w.app.runtime.queryGateway,
              view,
              company,
              [invoice, ...many, other],
            ),
          );
          assert.ok(
            names.get(olderPaperKey(company, invoice))?.includes('Party A') &&
              !names.get(olderPaperKey(company, other))?.includes('Party A'),
            'the label of a party crossed record types',
          );
        },
      );

      await t.test(
        'without the right to set up the books nothing is told, and of the yes of another neither',
        async () => {
          const at = await w.company('RIGHT');
          const invoice = await issued(at, INVOICE, '30');
          await w.begin(at);
          const by = await w.person(at, [issueRight(INVOICE)]);
          const { fence } = await w.one<{ fence: string }>(
            'SELECT fence FROM platform.active_release_pointers WHERE tenant_id=$1',
            [w.tenantId],
          );
          const reading = (who: string, reads: string) =>
            saidBy(
              w.toldTo(
                who,
                `SELECT platform.open_item_adopt_${reads}($1,$2,$3) AS told`,
                [w.releaseId, fence, at],
              ),
            );
          for (const reads of ['plan', 'ties']) {
            assert.equal(await reading(w.manager, reads), 'ok');
            assert.match(
              await reading(by, reads),
              /ledger\.unavailable/u,
              `the ${reads} was told to somebody without the right`,
            );
          }
          const yes = await w.agree(at, [[invoice]]);
          const { key } = await w.one<{ key: string }>(
            'SELECT g.request_key AS key FROM platform.open_item_adopt_yeses y JOIN platform.ledger_approval_grants g USING (tenant_id, environment_id, grant_id) WHERE y.yes_id=$1',
            [yes],
          );
          const kept = (who: string) =>
            w.toldTo<{ yes: string } | null>(
              who,
              'SELECT platform.open_item_adopt_yes($1,$2) AS told',
              [ACT, key],
            );
          assert.equal((await kept(w.manager))?.yes, yes);
          assert.equal(await kept(by), null, 'the yes of another was told');
          const count = (who: string) =>
            saidBy(
              w.toldTo(
                who,
                'SELECT platform.open_item_adopt_count($1) AS told',
                [yes],
              ),
            );
          assert.equal(await count(w.manager), 'ok');
          assert.match(await count(by), /openItemAdopt\.yesUnavailable/u);
        },
      );
    });
  },
);
