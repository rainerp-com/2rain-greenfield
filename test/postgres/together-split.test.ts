// postgres-suite: postgres-553 (estimate 179 s)
/**
 * TOGETHER-1 on PostgreSQL: one bill over several companies. The company that
 * got the bill says on each line whom it is meant for; one press makes a draft
 * for each of them, all or none, once; then the ways that are there make the
 * other half. The link and the button are made in Customize; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationResultEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { booksAuthored, NS } from '../helpers/monthly-books-designs.js';
import { ownBillsDesign } from '../helpers/own-company-bills-design.js';
import {
  BILL,
  INVOICE,
  today,
  withOwnBills,
} from '../helpers/own-company-bills-world.js';

type Json = Record<string, unknown>;
const LINES = `${BILL}_lines`;
const MEANT = `${NS}:relation.${LINES}_meant_for`;
const LABEL = 'Pass on to whom it is meant for';
const link: Json = {
  kind: 'addLink',
  label: 'Meant for',
  entity: `${NS}:entity.${LINES}`,
  target: `${NS}:entity.party`,
};
/** As a person chooses it on the form, out of what Customize lists. */
const button = (() => {
  const offers = lineBillingTargets(
    booksAuthored([
      ...ownBillsDesign().changes.map((c) => c.patch as unknown as Json),
      link,
    ] as never),
  ).filter(
    (one) =>
      one.customer === MEANT &&
      one.document === `${NS}:entity.${INVOICE}` &&
      one.amount === `${NS}:field.${LINES}_amount` &&
      !one.share,
  );
  assert.equal(offers.length, 1, 'one way to bill whom a line is meant for');
  assert.match(offers[0]!.description, /of each line, one draft for each/u);
  return draftLineBilling(offers, lineBillingKey(offers[0]!), LABEL)
    .member as unknown as Json;
})();

test('one bill over several companies', { timeout: 900_000 }, async (t) => {
  await withOwnBills(
    'together-split',
    async (w) => {
      const isle = randomUUID();
      await w.company(isle, 'Isle Works');
      await w.openBooks(isle);
      const quayside = await w.supplier('Quayside');
      const isleHere = await w.supplier('Isle');
      const yard = await w.supplier('Yard');
      const shopThere = await w.supplier('Harbour Repairs');
      await w.nameThem(w.shop, quayside, null);
      await w.nameThem(w.shop, isleHere, null, isle);
      await w.nameThem(w.rental, null, shopThere);
      await w.nameThem(isle, null, shopThere, w.shop);

      const heads = w.table(w.id('entity', INVOICE));
      const rowsOf = w.table(w.id('entity', `${INVOICE}_lines`));
      /** Every invoice of the shop that stands: whom it is for, its lines. */
      const drafts = async () =>
        (
          await w.pool.query<{ id: string; party: string; lines: string[] }>(
            `SELECT h.record_id::text AS id, h.${heads.column(w.id('relation', `${INVOICE}_customer`))}::text AS party,
                    (SELECT array_agg(l.${rowsOf.column(w.id('field', `${INVOICE}_lines_amount`))}::numeric(18,2)::text ORDER BY 1)
                       FROM ${rowsOf.name} l WHERE l.${rowsOf.column(w.id('relation', `${INVOICE}_lines_parent`))}=h.record_id AND l.archived_at IS NULL) AS lines
               FROM ${heads.name} h WHERE h.archived_at IS NULL AND h.legal_entity_id=$1 ORDER BY h.record_id`,
            [w.shop],
          )
        ).rows;
      const revision = async (type: string, id: string) =>
        (
          await w.pool.query<{ r: number }>(
            `SELECT revision::int AS r FROM ${w.table(w.id('entity', type)).name} WHERE record_id=$1`,
            [id],
          )
        ).rows[0]!.r;
      const press = async (bill: string) =>
        w.as(async (view) => {
          const { documentGenerations } = view.projections.surface.payload as {
            documentGenerations: { label: string; operationId: string }[];
          };
          const { operationId } = documentGenerations.find(
            (one) => one.label === LABEL,
          )!;
          const input = {
            recordId: bill,
            expectedRevision: await revision(BILL, bill),
          };
          const { operationGateway, operationMediation } = w.app.runtime;
          return operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: randomUUID(),
              confirmationGrant: operationMediation.issueConfirmationGrant(
                view,
                operationId,
                input,
              ),
            },
            operationMediation.issueInvocation(view, 'UI', w.shop),
          );
        });
      const said = (done: SemanticOperationResultEnvelope) =>
        (
          (done as { capabilityResult?: { notes?: string[] } }).capabilityResult
            ?.notes ?? []
        ).join(' ');
      const refused = (bill: string) =>
        press(bill).then(
          (done) => assert.fail(JSON.stringify(done)),
          (error: Error) => error.message,
        );
      /** The line is meant for somebody else, as a later change of its link. */
      const point = async (line: string, party: string) => {
        const client = await w.pool.connect();
        try {
          await client.query("SET session_replication_role='replica'");
          const of = w.table(w.id('entity', LINES));
          await client.query(
            `UPDATE ${of.name} SET ${of.column(MEANT)}=$2, revision=revision+1 WHERE record_id=$1`,
            [line, party],
          );
        } finally {
          await client.query("SET session_replication_role='origin'");
          client.release();
        }
      };
      const own = await w.paper(BILL, w.shop, { supplier: yard }, [
        { item: 'Nails', amount: '12' },
      ]);
      /** 1,000.00 from the yard: 400.00 is the shop's own. */
      const bill = await w.paper(BILL, w.shop, { supplier: yard }, [
        { item: 'Paint', amount: '400' },
        { item: 'Rope', amount: '350', links: { [MEANT]: quayside } },
        { item: 'Fuel', amount: '250', links: { [MEANT]: isleHere } },
      ]);
      const rope = bill.lineIds[1]!;

      await t.test('a bill for nobody else makes nothing', async () => {
        assert.match(
          await refused(own.recordId),
          /No line of this record names/u,
        );
        assert.deepEqual(await drafts(), []);
      });

      await t.test(
        'one press: a draft for each, and nothing is posted',
        async () => {
          const before = await w.books(w.shop);
          const done = await press(bill.recordId);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          assert.match(
            said(done),
            /2 drafts were made, one for each customer/u,
          );
          assert.match(said(done), /Billed to nobody.*Paint/u);
          assert.deepEqual(
            (await drafts()).map(({ party, lines }) => [party, lines]).sort(),
            [
              [quayside, ['350.00']],
              [isleHere, ['250.00']],
            ].sort(),
          );
          assert.deepEqual(await w.books(w.shop), before);
        },
      );
      await t.test(
        'pressed again, and by two at once: billed once',
        async () => {
          assert.match(await refused(bill.recordId), /Nothing new to bill/u);
          await Promise.allSettled([
            press(bill.recordId),
            press(bill.recordId),
          ]);
          assert.equal((await drafts()).length, 2);
        },
      );
      await t.test(
        'meant for somebody else since: refused, until it is off its bill',
        async () => {
          await point(rope, isleHere);
          const why = await refused(bill.recordId);
          assert.match(
            why,
            /Rope stands on a bill of another customer\. Void that bill/u,
          );
          assert.equal((await drafts()).length, 2);
          await point(rope, quayside);
        },
      );
      await t.test(
        'the ways that are there make the other half: both sides',
        async () => {
          for (const draft of await drafts()) {
            // The line was changed and changed back: the press looks again.
            await press(bill.recordId).catch(() => undefined);
            // The person who issues it says its day.
            await w.succeeded(`${INVOICE}_update`, {
              recordId: draft.id,
              expectedRevision: await revision(INVOICE, draft.id),
              patch: { [w.id('field', `${INVOICE}_document_date`)]: today() },
            });
            await w.issue(INVOICE, draft.id, undefined, w.shop);
            w.drafted(await w.confirm(draft.id, await w.review(draft.id)));
          }
          const { rows } = await w.pool.query<{ n: number }>(
            'SELECT count(DISTINCT buying_company_id)::int AS n FROM platform.intercompany_bills WHERE selling_company_id=$1',
            [w.shop],
          );
          assert.equal(rows[0]!.n, 2);
          const books = await w.books(w.shop);
          // The whole bill is a cost, and what is passed on an income.
          assert.equal(books['6000'], '101200');
          assert.equal(books['4000'], '-60000');
        },
      );

      const fresh = (lines: Parameters<typeof w.paper>[3], issue = true) =>
        w.paper(BILL, w.shop, { supplier: yard }, lines, {
          issue,
          date: today(),
        });
      await t.test(
        'nothing to bill for one of them: the other is billed, and it is said',
        async () => {
          const some = await fresh([
            { item: 'Mast', amount: '350', links: { [MEANT]: quayside } },
            { item: 'Freight', amount: '0', links: { [MEANT]: isleHere } },
          ]);
          const before = (await drafts()).map(({ id }) => id);
          const done = await press(some.recordId);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          assert.match(said(done), /1 draft was made/u);
          assert.match(said(done), /Freight .*is 0\.00 and was not billed/u);
          assert.deepEqual(
            (await drafts())
              .filter(({ id }) => !before.includes(id))
              .map(({ party, lines }) => [party, lines]),
            [[quayside, ['350.00']]],
          );
        },
      );
      await t.test(
        'a new bill pressed by two at once: billed once',
        async () => {
          const both = await fresh([
            { item: 'Sail', amount: '80', links: { [MEANT]: quayside } },
            { item: 'Pump', amount: '20', links: { [MEANT]: isleHere } },
          ]);
          const before = (await drafts()).length;
          const done = await Promise.allSettled([
            press(both.recordId),
            press(both.recordId),
          ]);
          assert.ok(done.some(({ status }) => status === 'fulfilled'));
          const now = await drafts();
          assert.equal(now.length, before + 2);
          for (const amount of ['80.00', '20.00'])
            assert.equal(
              now.filter(({ lines }) => lines?.includes(amount)).length,
              1,
              amount,
            );
        },
      );

      const next = await w.paper(
        BILL,
        w.shop,
        { supplier: yard },
        [
          { item: 'Tar', amount: '70', links: { [MEANT]: quayside } },
          { item: 'Oil', amount: '30', links: { [MEANT]: isleHere } },
        ],
        { issue: false, date: today() },
      );
      await t.test(
        'one company is registered for tax: refused whole, no draft is left',
        async () => {
          const free = await w.register(isle);
          const before = await drafts();
          const why = await refused(next.recordId);
          assert.match(why, /registered for sales tax/u);
          assert.deepEqual(await drafts(), before);
          await free();
          assert.equal((await press(next.recordId)).outcome, 'succeeded');
          assert.equal((await drafts()).length, before.length + 2);
        },
      );
      await t.test(
        'one of them cannot be billed: nobody is, and no draft changes',
        async () => {
          await w.press(LINES, next.lineIds[0]!, 'archive');
          for (const [item, amount, party] of [
            ['Rebate', '-20', quayside],
            ['Keel', '250', isleHere],
          ] as const)
            await w.succeeded(`${LINES}_create`, {
              recordId: randomUUID(),
              legalEntityId: w.shop,
              values: {
                [w.id('field', `${LINES}_line_number`)]: '9',
                [w.id('field', `${LINES}_item`)]: item,
                [w.id('field', `${LINES}_amount`)]: amount,
              },
              relations: {
                [w.id('relation', `${LINES}_parent`)]: next.recordId,
                [MEANT]: party,
              },
            });
          const before = await drafts();
          assert.match(await refused(next.recordId), /Rebate/u);
          assert.deepEqual(await drafts(), before);
        },
      );
    },
    [link, button],
  );
});
