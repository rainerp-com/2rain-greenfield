// postgres-suite: postgres-862 (estimate 60 s)
/**
 * BOOKS-HANDS-1: what a person books by clicking, the assistant books with its
 * five tools, on papers a company made itself: a bill, a journal, a payment
 * from the second of two bank accounts, and that payment on two bills. Each
 * stands beside a person's own, equal to the cent.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  assistantOf,
  DOCKET,
  handsChanges,
  offersNoCurrency,
  PAID,
  PUT,
} from '../helpers/books-hands-world.js';
import {
  NS,
  today,
  withMonthlyBooks,
  type Json,
  type MonthlyBooksWorld,
} from '../helpers/monthly-books-world.js';

const op = (local: string) => `${NS}:operation.${local}`;
const DRAFT = 'bookkeeping_draft';
const noon = () => `${today()}T00:00:00.000Z`;

/** What a record booked: account, side and cents, in one order. */
const legs = async (w: MonthlyBooksWorld, recordId: string) =>
  (
    await w.pool.query<{ leg: string }>(
      `SELECT a.account_code || ' ' || l.side || ' ' || l.amount || ' ' || l.currency_code AS leg
         FROM platform.ledger_entries e
         JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
         JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
        WHERE e.record_id = $1 ORDER BY 1`,
      [recordId],
    )
  ).rows.map(({ leg }) => leg);

/** The same papers by a person's own clicks. */
function person(w: MonthlyBooksWorld) {
  const made = async (local: string, input: Json) => {
    const done = await w.world.invoke(local, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  const own = (type: string, all: Json) =>
    Object.fromEntries(
      Object.entries(all).map(([k, v]) => [`${NS}:field.${type}_${k}`, v]),
    );
  return {
    async docket(supplier: string, name: string, ...amounts: string[]) {
      const recordId = randomUUID();
      await made(`${DOCKET}_create`, {
        recordId,
        legalEntityId: COMPANY,
        values: own(DOCKET, { name, currency: 'CAD', document_date: today() }),
        relations: { [`${NS}:relation.${DOCKET}_supplier`]: supplier },
      });
      for (const [at, amount] of amounts.entries())
        await made(`${DOCKET}_lines_create`, {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: own(`${DOCKET}_lines`, {
            line_number: String(at + 1),
            item: `Stone ${String(at + 1)}`,
            amount,
          }),
          relations: { [`${NS}:relation.${DOCKET}_lines_parent`]: recordId },
        });
      await w.issue(DOCKET, recordId);
      return recordId;
    },
    async payment(supplier: string, amount: string, account: string) {
      const recordId = randomUUID();
      await made(`${PAID}_create`, {
        recordId,
        legalEntityId: COMPANY,
        values: own(PAID, {
          name: 'By hand',
          currency: 'CAD',
          document_date: today(),
          amount,
        }),
        relations: { [`${NS}:relation.${PAID}_supplier`]: supplier },
      });
      await w.issue(PAID, recordId, w.accounts.get(`${COMPANY} ${account}`));
      return recordId;
    },
    use: (recordId: string, on: readonly (readonly [string, string])[]) =>
      made(`${PUT}_create`, {
        recordId,
        expectedRevision: 2,
        arguments: {
          lines: on.map(([target, amount]) => ({
            applicationId: randomUUID(),
            target,
            amount,
          })),
        },
      }),
  };
}

test('the assistant books on made-up papers what a person books, to the cent', async (t) => {
  await withMonthlyBooks(
    'books-hands',
    handsChanges(),
    async (w) => {
      const supplier = await w.supplier('Slate Hollow');
      const hand = person(w);
      const a = assistantOf(w);
      await a.look('party', supplier);
      const docket = (currency: string, name = 'Asked'): Json => ({
        operationId: op(`${DOCKET}_create`),
        values: { name, currency, document_date: noon() },
        relations: { supplier },
      });

      // Nothing is booked yet: no currency is known, and none is made up.
      const context = async (of = a) =>
        (await of.call('erp_discover', { mode: 'context' })).currency as {
          default: string | null;
          offered: string[];
        };
      assert.deepEqual((await context()).default, null);
      assert.match(await a.refused(docket('CAD')), /ask the person/u);
      // The person's word is enough for a real code, never for a made-up one.
      a.session.noteRequest('Book this in ABC');
      assert.match(await a.refused(docket('ABC')), /not a currency code/u);
      a.session.noteRequest('Book this in CAD');
      assert.equal(typeof (await a.plan(docket('CAD'))).planId, 'string');

      // A person's own papers. From now on the books hold a currency.
      const theirs = [
        await hand.docket(supplier, 'Hand 1', '500', '300'),
        await hand.docket(supplier, 'Hand 2', '243'),
      ];
      const b = assistantOf(w);
      const told = await context(b);
      assert.deepEqual([told.default, told.offered], ['CAD', ['CAD']]);
      await b.look('party', supplier);
      assert.match(await b.refused(docket('GBP')), /GBP is not/u);

      // 1. A bill, with its lines in the same plan.
      const bill = async (name: string, ...amounts: string[]) => {
        const [id] = await b.does(
          docket('CAD', name),
          ...amounts.map((amount, at) => ({
            operationId: op(`${DOCKET}_lines_create`),
            values: {
              line_number: String(at + 1),
              item: `Stone ${String(at + 1)}`,
              amount,
            },
            relations: { parent: { fromStep: 1 } },
          })),
        );
        await b.does({ operationId: op(`${DOCKET}_action_issue`), target: id });
        return id!;
      };
      const ours = [
        await bill('Said 1', '500', '300'),
        await bill('Said 2', '243'),
      ];
      for (const [at, id] of ours.entries()) {
        const booked = await legs(w, id);
        assert.equal(booked.length, 2);
        assert.deepEqual(booked, await legs(w, theirs[at]!));
      }

      // 2. A journal.
      const journal = async (
        lines: readonly (readonly [string, string, string])[],
      ) => {
        const [id] = await b.does(
          {
            operationId: op(`${DRAFT}_create`),
            values: {
              kind: 'manual',
              currency: 'CAD',
              date: noon(),
              memo: 'Rent',
            },
          },
          ...lines.map(([account_code, side, amount], at) => ({
            operationId: op(`${DRAFT}_line_create`),
            values: { number: String(at + 1), account_code, side, amount },
            relations: { draft: { fromStep: 1 } },
          })),
        );
        await b.does({ operationId: op(`${DRAFT}_ready`), target: id });
        return { operationId: op(`${DRAFT}_post`), target: id! };
      };
      const byHand = await w.journal(today(), 'Rent by hand', [
        ['6000', 'D', '850'],
        ['1010', 'C', '850'],
      ]);
      for (const [step, expectedRevision] of [
        ['ready', 1],
        ['post', 2],
      ] as const)
        await w.world.invoke(`${DRAFT}_${step}`, {
          recordId: byHand,
          expectedRevision,
        });
      const said = await journal([
        ['6000', 'debit', '850'],
        ['1010', 'credit', '850'],
      ]);
      await b.does(said);
      assert.deepEqual(await legs(w, said.target), await legs(w, byHand));
      assert.deepEqual(await legs(w, byHand), [
        '1010 C 85000 CAD',
        '6000 D 85000 CAD',
      ]);
      const uneven = await journal([
        ['6000', 'debit', '850'],
        ['1010', 'credit', '800'],
      ]);
      const planned = await b.plan(uneven);
      const failed = planned.planId
        ? await b.call('erp_execute', {
            planId: planned.planId,
            executionIdempotencyKey: 'uneven',
          })
        : planned;
      assert.match(JSON.stringify(failed), /debit/iu);
      assert.match(JSON.stringify(failed), /same|equal|balance/iu);
      assert.deepEqual(await legs(w, uneven.target), []);

      // 3. A payment from the second of two bank accounts.
      const [paid] = await b.does({
        operationId: op(`${PAID}_create`),
        values: {
          name: 'Said',
          currency: 'CAD',
          document_date: noon(),
          amount: '1100',
        },
        relations: { supplier },
      });
      const issue = (account?: string): Json => ({
        operationId: op(`${PAID}_action_issue`),
        target: paid,
        ...(account !== undefined && { arguments: { account } }),
      });
      const contract = (
        await b.call('erp_discover', {
          mode: 'contracts',
          canonicalIds: [op(`${PAID}_action_issue`)],
        })
      ).contracts as { accounts: string[] }[];
      assert.deepEqual(contract[0]!.accounts, ['1000 Till', '1010 Bank']);
      const open = await b.refused(issue());
      assert.match(open, /"1000 Till", "1010 Bank"/u);
      assert.match(open, /Ask the person/u);
      assert.match(await b.refused(issue('2500 Loan')), /none of the choices/u);
      assert.match(
        await b.refused({
          operationId: op(`${DOCKET}_action_issue`),
          target: (
            await b.does(docket('CAD', 'One line'), {
              operationId: op(`${DOCKET}_lines_create`),
              values: { line_number: '1', item: 'Stone', amount: '1' },
              relations: { parent: { fromStep: 1 } },
            })
          )[0],
          arguments: { account: '1010' },
        }),
        /nothing to choose/u,
      );
      assert.deepEqual(await legs(w, paid!), []);
      await b.does(issue('bank'));
      const card = b.cards.at(-1)!.steps[0]!;
      assert.match(JSON.stringify(card.review), /1010 Bank/u);
      const theirPayment = await hand.payment(supplier, '1100', '1010');
      assert.deepEqual(await legs(w, paid!), await legs(w, theirPayment));
      assert.ok((await legs(w, paid!)).includes('1010 C 110000 CAD'));

      // 4. That payment on the two bills.
      const use = (...lines: (readonly [string, string])[]): Json => ({
        operationId: op(`${PUT}_create`),
        target: paid,
        arguments: {
          lines: lines.map(([target, amount]) => ({ target, amount })),
        },
      });
      const [one, two] = ours as [string, string];
      for (const [step, words] of [
        [use([one, '800.01']), /Only CAD 800\.00 is open on QD-\d+/u],
        [
          use([one, '800'], [two, '243'], [theirs[0]!, '100']),
          /is left of QP-/u,
        ],
        [use([one, '1'], [one, '2']), /named twice/u],
        [use([one, '0']), /more than nothing/u],
        [use([one, '1.005']), /at most 2 decimals/u],
        [use([randomUUID(), '1']), /did not come from a lookup/u],
        [use(), /takes arguments \{"lines"/u],
        [
          {
            ...use(),
            arguments: {
              lines: [
                { target: one, amount: '1', applicationId: randomUUID() },
              ],
            },
          },
          /takes arguments/u,
        ],
        [
          {
            operationId: op(`${DOCKET}_action_issue`),
            target: one,
            arguments: { lines: [] },
          },
          /flat object/u,
        ],
      ] as const) {
        for (const id of [...ours, ...theirs]) await b.look(DOCKET, id);
        assert.match(await b.refused(step), words);
      }
      await b.does(use([one, '800'], [two, '243']));
      const names = b.cards.at(-1)!.steps[0]!;
      assert.match(
        names.effect,
        /CAD 1043\.00 of QP-\d+.* on 2 documents.*CAD 57\.00 is left/u,
      );
      assert.deepEqual(
        names.review!.rows.map(([, ...rest]) => rest),
        [
          ['CAD 800.00', 'CAD 800.00'],
          ['CAD 243.00', 'CAD 243.00'],
        ],
      );
      await hand.use(theirPayment, [
        [theirs[0]!, '800'],
        [theirs[1]!, '243'],
      ]);
      const stand = async (type: string) =>
        new Map(
          (await w.documents(`${NS}:entity.${type}`)).map((d) => [
            d.id,
            [d.total, d.balance, d.state],
          ]),
        );
      const papers = await stand(DOCKET);
      for (const [at, id] of ours.entries()) {
        assert.deepEqual(papers.get(id), papers.get(theirs[at]!));
        assert.equal(papers.get(id)![1], '0');
      }
      const money = await stand(PAID);
      assert.deepEqual(money.get(paid!), money.get(theirPayment));
      assert.equal(money.get(paid!)![1], '57');

      // And off one of them again, by the line that put it there.
      const lines = (await b.call('erp_query', {
        queryId: `${NS}:query.${PUT}_list`,
      })) as { records: { recordId: string }[] };
      assert.equal(lines.records?.length, 4, JSON.stringify(lines));
      const off = (...applicationIds: string[]): Json => ({
        operationId: op(`${PUT}_unapply`),
        target: paid,
        arguments: { applicationIds },
      });
      const { rows: put } = await w.pool.query<{ id: string }>(
        `SELECT record_id AS id FROM ${w.table(`${NS}:entity.${PUT}`).name}
        WHERE ${w.table(`${NS}:entity.${PUT}`).column(`${NS}:relation.${PUT}_target`)} = ANY($1) ORDER BY 1`,
        [[two, theirs[1]!]],
      );
      const mine: string[] = [];
      for (const { id } of put) {
        const said = await b.plan(off(id));
        if (said.planId) mine.push(id);
        else assert.match(JSON.stringify(said), /no line of this money/u);
      }
      assert.equal(mine.length, 1);
      assert.match(
        b.cards.at(-1)!.steps[0]!.effect,
        /Takes CAD 243\.00 of QP-/u,
      );
      await b.does(off(mine[0]!));
      assert.equal((await stand(DOCKET)).get(two)![1], '243');
      assert.equal((await stand(PAID)).get(paid!)![1], '300');
      assert.match(await b.refused(off(mine[0]!)), /taken back before/u);
    },
    { design: offersNoCurrency },
  );
});
