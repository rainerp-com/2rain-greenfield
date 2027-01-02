// postgres-suite: postgres-205 (estimate 122 s)
/**
 * BOOKS-HANDS-1: what a person books by clicking, the assistant books with its
 * five tools, on papers a company made itself: a bill, a journal, a payment
 * from the second of two bank accounts, and that payment on two bills. Each
 * stands beside a person's own, equal to the cent.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  assistantOf,
  byHand,
  DOCKET,
  handsChanges,
  legs,
  PAID,
  priceChanges,
  PUT,
} from '../helpers/books-hands-world.js';
import { typeRate, useOtherCurrencies } from '../helpers/other-currency.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';

const op = (local: string) => `${NS}:operation.${local}`;
const DRAFT = 'bookkeeping_draft';
const noon = () => `${today()}T00:00:00.000Z`;

test('the assistant books on made-up papers what a person books, to the cent', async () => {
  await withMonthlyBooks(
    'books-hands',
    [...handsChanges(), ...priceChanges()],
    async (w) => {
      const supplier = await w.supplier('Slate Hollow');
      const hand = byHand(w);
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
      // A price list says one, for as long as it is there.
      const list = randomUUID();
      await hand.made('price_list_create', {
        recordId: list,
        relations: {},
        values: hand.own('price_list', {
          code: 'A',
          name: 'Quarry prices',
          currency: 'USD',
          priority: '10',
          status: `${NS}:option.price_list_status_active`,
        }),
      });
      const priced = assistantOf(w);
      await priced.look('party', supplier);
      assert.deepEqual(await context(priced).then((c) => c.default), 'USD');
      assert.equal(typeof (await priced.plan(docket('USD'))).planId, 'string');
      assert.match(await priced.refused(docket('CAD')), /CAD is not/u);
      await hand.made('price_list_archive', {
        recordId: list,
        expectedRevision: 1,
      });
      // The person's word is enough for a real code, never for a made-up one.
      a.session.noteRequest('Book this in ABC');
      assert.match(await a.refused(docket('ABC')), /not a currency code/u);
      a.session.noteRequest('Book this in CAD');
      assert.equal(typeof (await a.plan(docket('CAD'))).planId, 'string');

      // A person's own papers. From now on the books hold a currency.
      const theirs = [
        await hand.docket(supplier, 'Hand 1', ['500', '300']),
        await hand.docket(supplier, 'Hand 2', ['243']),
      ];
      const b = assistantOf(w);
      const told = await context(b);
      assert.deepEqual([told.default, told.offered], ['CAD', ['CAD']]);
      await b.look('party', supplier);
      assert.match(await b.refused(docket('USD')), /USD is not/u);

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
      const theirJournal = await w.journal(today(), 'Rent by hand', [
        ['6000', 'D', '850'],
        ['1010', 'C', '850'],
      ]);
      for (const [step, expectedRevision] of [
        ['ready', 1],
        ['post', 2],
      ] as const)
        await w.world.invoke(`${DRAFT}_${step}`, {
          recordId: theirJournal,
          expectedRevision,
        });
      const said = await journal([
        ['6000', 'debit', '850'],
        ['1010', 'credit', '850'],
      ]);
      await b.does(said);
      assert.deepEqual(await legs(w, said.target), await legs(w, theirJournal));
      assert.deepEqual(await legs(w, theirJournal), [
        '1010 C 85000 CAD',
        '6000 D 85000 CAD',
      ]);
      // BOOKS-READ-1: its number in the books, as the person's page has it.
      const {
        rows: [numbered],
      } = await w.pool.query<{ number: string }>(
        'SELECT entry_number::text AS number FROM platform.ledger_entries WHERE record_id=$1',
        [said.target],
      );
      assert.equal(b.done.at(-1)!.entryNumber, numbered!.number);
      const itself = (await b.look(DRAFT, said.target)) as Json;
      assert.equal(itself.entryNumber, numbered!.number);
      // Its number cannot be read just now: the journal is told without it.
      const broken = assistantOf({
        app: {
          ...w.app,
          runtime: {
            ...w.app.runtime,
            journalNumber: () =>
              Promise.reject(new Error('canceling statement')),
          },
        },
      });
      const alone = (await broken.look(DRAFT, said.target)) as Json;
      assert.equal(alone.outcome, 'exact', JSON.stringify(alone));
      assert.equal(alone.entryNumber, undefined);
      // A colleague is told no more of the books than they may read.
      const ledger = `${NS}:query.bookkeeping_gl_detail`;
      assert.ok(b.session.used().includes(ledger));

      // BOOKS-READ-1: a plan too long for one answer keeps what it needs.
      const months = Array.from({ length: 12 }, (_, at) => ({
        operationId: op(`${DRAFT}_create`),
        values: {
          kind: 'manual',
          currency: 'CAD',
          date: noon(),
          memo: `Rent ${String(at + 1)} `.repeat(45).trim(),
        },
      }));
      const brief = assistantOf(w, { letters: 8_000 });
      const long = await brief.plan(...months);
      assert.ok(JSON.stringify(long).length <= 8_000);
      assert.equal(long.truncated, undefined);
      assert.equal(long.approval, 'approved by the person');
      assert.match(String(long.shortened), /inputs of the steps are left out/u);
      assert.deepEqual(
        (long.steps as Json[]).map(({ step, operationId, effect }) => [
          step,
          operationId,
          typeof effect,
        ]),
        months.map(({ operationId }, at) => [at + 1, operationId, 'string']),
      );
      // Too long even without its details: nobody is asked for a yes.
      const tiny = assistantOf(w, { letters: 3_000 });
      const none = await tiny.plan(...months);
      assert.equal(none.outcome, 'refused', JSON.stringify(none));
      assert.match(String(none.reason), /Make two plans/u);
      assert.equal(none.planId, undefined);
      assert.equal(tiny.cards.length, 0);
      const ran = await brief.call('erp_execute', {
        planId: long.planId,
        executionIdempotencyKey: 'months',
      });
      assert.equal(ran.outcome, 'executed', JSON.stringify(ran));
      const ids = (ran.steps as Json[]).map(({ recordId }) => recordId);
      assert.equal(new Set(ids).size, 12);
      const back = await brief.call('erp_verify', {
        operationSessionId: long.planId,
      });
      assert.equal(back.verified, true, JSON.stringify(back).slice(0, 500));
      // One that does not add up is not even written (SAY-ENTRY-1); the Post of
      // one that a person wrote is refused by the books.
      const row = (number: string, side: string, amount: string): Json => ({
        operationId: op(`${DRAFT}_line_create`),
        values: { number, account_code: '1010', side, amount },
        relations: { draft: { fromStep: 1 } },
      });
      assert.match(
        await b.refused(
          {
            operationId: op(`${DRAFT}_create`),
            values: { kind: 'manual', currency: 'CAD', date: noon() },
          },
          row('1', 'debit', '850'),
          row('2', 'credit', '800'),
        ),
        /debit and credit are not the same/u,
      );
      const oneSided = await w.journal(today(), 'Uneven by hand', [
        ['6000', 'D', '850'],
        ['1010', 'C', '800'],
      ]);
      await w.world.invoke(`${DRAFT}_ready`, {
        recordId: oneSided,
        expectedRevision: 1,
      });
      await b.look(DRAFT, oneSided);
      const uneven = { operationId: op(`${DRAFT}_post`), target: oneSided };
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
      assert.match(open, /waits for their yes/u);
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
      // BATCH-298: a host closes a part in one place; nothing of it is done.
      const shut = assistantOf(w, {
        parts: { answers: false, moneyOnPapers: false, moneyAccount: false },
      });
      await shut.look(PAID, paid!);
      for (const id of ours) await shut.look(DOCKET, id);
      assert.match(
        await shut.refused(issue('bank')),
        /Choosing the bank account is not open/u,
      );
      assert.match(
        await shut.refused({
          operationId: op(`${PUT}_create`),
          target: paid,
          arguments: { lines: [{ target: ours[0], amount: '1' }] },
        }),
        /Putting money on documents, or taking it off, is not open/u,
      );
      const figures = {
        queryId: `${NS}:query.${DOCKET}_list`,
        arguments: {
          by: [`${NS}:field.${DOCKET}_currency`],
          figures: [`${NS}:field.${DOCKET}_total`],
        },
      };
      assert.match(
        JSON.stringify(await shut.call('erp_query', figures)),
        /Figures of reports and lists are not open/u,
      );
      assert.match(JSON.stringify(await b.call('erp_query', figures)), /CAD/u);
      await b.does(issue('bank'));
      const card = b.cards.at(-1)!.steps[0]!;
      assert.match(JSON.stringify(card.review), /1010 Bank/u);
      // Nobody said it: the card says that the assistant thought of it.
      assert.match(
        b.cards.at(-1)!.reasons!.join(' '),
        /Nobody said which account.*proposes 1010 Bank/u,
      );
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
        operationId: op(`${PUT}_archive`),
        target: paid,
        arguments: { applicationIds },
      });
      const lineOf = (
        names.inputs.arguments as { lines: { applicationId: string }[] }
      ).lines[1]!.applicationId;
      const strange = lines.records.find(
        ({ recordId }) => !JSON.stringify(names.inputs).includes(recordId),
      )!.recordId;
      assert.match(await b.refused(off(strange)), /no line of this money/u);
      await b.does(off(lineOf));
      assert.match(
        b.cards.at(-1)!.steps[0]!.effect,
        /Takes CAD 243\.00 of QP-/u,
      );
      assert.equal((await stand(DOCKET)).get(two)![1], '243');
      assert.equal((await stand(PAID)).get(paid!)![1], '300');
      assert.match(await b.refused(off(lineOf)), /taken back before/u);

      // Who may read the journal and not the books is not told its number.
      await booksGaps(w).holds('buyer', COMPANY, [
        'northstar.ledger:permission.journal_read',
      ]);
      const other = assistantOf(w, { actor: 'buyer' });
      const read = await other.look(DRAFT, said.target);
      assert.equal((read.records as Json[]).length, 1, JSON.stringify(read));
      assert.equal(read.entryNumber, undefined);
      assert.ok(!other.session.used().includes(ledger));
    },
  );
});

test('BATCH-298: money in another currency: what a use gains or loses is read on the page of the payment, never booked by the assistant', async () => {
  await withMonthlyBooks('books-hands-abroad', handsChanges(), async (w) => {
    const hand = byHand(w);
    const supplier = await w.supplier('Slate Hollow');
    // The money of the books, by their first entry; then dollars beside it.
    await hand.docket(supplier, 'First', ['10']);
    const dollars = randomUUID();
    await useOtherCurrencies(
      w.pool,
      COMPANY,
      { USD: [[today(), '1.30']] },
      { accounts: { '1020': [dollars, 'USD'] } },
    );
    w.accounts.set(`${COMPANY} 1020`, dollars);
    const abroad = { currency: 'USD' };
    const early = await hand.docket(supplier, 'At 1.30', ['100'], abroad);
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true)
           FROM platform.ledger_companies WHERE company_id=$1`,
        [COMPANY],
      );
      await typeRate(client, COMPANY, 'USD', today(), '1.40');
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const late = await hand.docket(supplier, 'At 1.40', ['50'], abroad);
    const paid = await hand.payment(supplier, '150', '1020', abroad);
    const use = (target: string, amount: string): Json => ({
      operationId: op(`${PUT}_create`),
      target: paid,
      arguments: { lines: [{ target, amount }] },
    });
    const settled = async () =>
      (
        await w.pool.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM platform.open_item_settlements',
        )
      ).rows[0]!.n;
    const ready = async (a: ReturnType<typeof assistantOf>) => {
      await a.look(PAID, paid);
      for (const id of [early, late]) await a.look(DOCKET, id);
      return a;
    };
    const a = await ready(assistantOf(w));
    const before = await settled();
    assert.match(
      await a.refused(use(early, '100')),
      /also books a gain or a loss.*page of the payment/u,
    );
    // It came after the card: the step does not run either.
    let asked = 0;
    const { runtime } = w.app;
    const later = await ready(
      assistantOf({
        app: {
          ...w.app,
          runtime: {
            ...runtime,
            operationGateway: new Proxy(runtime.operationGateway, {
              get(gateway, name) {
                if (name === 'reviewUse')
                  return (...given: Parameters<typeof gateway.reviewUse>) =>
                    (asked += 1) === 1 ? '' : gateway.reviewUse(...given);
                const own: unknown = Reflect.get(gateway, name, gateway);
                return typeof own === 'function' ? own.bind(gateway) : own;
              },
            }),
          },
        },
      }),
    );
    const { planId } = await later.plan(use(early, '100'));
    assert.equal(typeof planId, 'string');
    const ran = await later.call('erp_execute', {
      planId,
      executionIdempotencyKey: 'abroad',
    });
    assert.match(JSON.stringify(ran), /also books a gain or a loss/u);
    assert.equal(await settled(), before);
    // At one rate there is nothing to read, and it is done as in CAD.
    await a.does(use(late, '50'));
    const { rows } = await w.pool.query(
      `SELECT target_id AS paper, source_home::int AS gives, target_home::int AS takes, result_account_id AS result
         FROM platform.open_item_settlements`,
    );
    assert.deepEqual(rows, [
      { paper: late, gives: 70_00, takes: 70_00, result: null },
    ]);
  });
});
