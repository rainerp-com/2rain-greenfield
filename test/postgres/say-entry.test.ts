// postgres-suite: postgres-865 (estimate 80 s)
/**
 * SAY-ENTRY-1 on PostgreSQL: what a person says is booked as what a person
 * clicks, to the cent. An amount over shares and over months, a journal taken
 * back, one that repeats. Beside each stands the same entry typed by hand.
 * Accounts and names are test cases only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { assistantOf, legs } from '../helpers/books-hands-world.js';
import {
  firstOf,
  NS,
  repeats,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';

const op = (local: string) => `${NS}:operation.${local}`;
const DRAFT = 'bookkeeping_draft';
const month = (n: number) => firstOf(n).slice(0, 7);
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
/** The last day of a month from this one. */
const endOf = (n: number) => dayBefore(firstOf(n + 1));
const MORE = [
  ['1400', 'prepaid_expense', 'Paid ahead'],
  ['6010', 'expense', 'Shop'],
  ['6020', 'expense', 'Office'],
  ['6500', 'expense', 'Cover'],
] as const;

const head = (values: Json): Json => ({
  operationId: op(`${DRAFT}_create`),
  values: { kind: 'manual', currency: 'CAD', ...values },
});
const line = (values: Json, draft: Json = { fromStep: 1 }): Json => ({
  operationId: op(`${DRAFT}_line_create`),
  values,
  relations: { draft },
});
const AMOUNT = { each: 'amount' };

test(
  'what is said is booked as what is clicked, to the cent',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks('say-entry', [repeats()], async (w) => {
      const g = booksGaps(w);
      for (const [code, kind, label] of MORE)
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [COMPANY, randomUUID(), code, `northstar.ledger:role.${kind}`, label],
        );
      const opening = await g.posted(firstOf(-3), 'Start', [
        ['1010', 'D', '90000'],
        ['3000', 'C', '90000'],
      ]);
      assert.ok(opening);
      const count = async () => (await g.entries()).length;
      /** What happens between the card and the yes. */
      let between: (() => Promise<unknown>) | null = null;
      const a = assistantOf(w, {
        yes: async () => {
          await between?.();
          between = null;
          return true;
        },
      });
      const { session } = a;
      const act = (name: string, target: string, answers?: Json): Json => ({
        act: name,
        target,
        ...(answers && { answers }),
      });
      const card = () => a.cards.at(-1)!;
      const post = async (...ids: string[]) => {
        await a.does(
          ...ids.map((target) => ({
            operationId: op(`${DRAFT}_ready`),
            target,
          })),
        );
        await a.does(
          ...ids.map((target) => ({
            operationId: op(`${DRAFT}_post`),
            target,
          })),
        );
      };
      const draftOf = async (memo: string) =>
        (await w.drafts(memo)).map(({ day, state, lines }) => [
          day,
          state,
          ...lines,
        ]);
      const rent = (
        parts: Json[],
        whole = '850.00',
        credit = whole,
      ): Json[] => [
        head({ date: firstOf(0), memo: 'Rent said' }),
        {
          each: { divide: whole, currency: 'CAD', parts },
          steps: [
            line({
              number: { each: 'number' },
              account_code: { each: 'account' },
              side: 'debit',
              amount: AMOUNT,
            }),
          ],
        },
        line({
          number: '9',
          account_code: '1010',
          side: 'credit',
          amount: credit,
        }),
      ];
      const shares = [
        { share: '60', account: '6010' },
        { share: '40', account: '6020' },
      ];

      await t.test('rent, 60 % shop, 40 % office', async () => {
        session.noteRequest(
          'Rent 850.00 from the bank, 60 % shop, 40 % office',
        );
        const [id] = await a.does(...rent(shares));
        const table = card().steps[1]!;
        assert.deepEqual(table.review!.rows, [
          ['1', '60 %', '6010', '510.00'],
          ['2', '40 %', '6020', '340.00'],
          ['Together', '100 %', '', '850.00'],
        ]);
        await post(id!);
        // The card of the Post names every account by number and name.
        assert.deepEqual(card().steps[0]!.review!.rows, [
          ['6010 Shop', '510.00', ''],
          ['6020 Office', '340.00', ''],
          ['1010 Bank', '', '850.00'],
        ]);
        const byHand = await g.posted(firstOf(0), 'Rent by hand', [
          ['6010', 'D', '510'],
          ['6020', 'D', '340'],
          ['1010', 'C', '850'],
        ]);
        assert.deepEqual(await legs(w, id!), await legs(w, byHand));
      });

      const spread = (each: Json, memo: string): Json => ({
        each: { currency: 'CAD', ...each },
        steps: [
          head({ date: { each: 'day' }, memo }),
          line(
            {
              number: '1',
              account_code: '6500',
              side: 'debit',
              amount: AMOUNT,
            },
            { inStep: 1 },
          ),
          line(
            {
              number: '2',
              account_code: '1400',
              side: 'credit',
              amount: AMOUNT,
            },
            { inStep: 1 },
          ),
        ],
      });
      await t.test(
        '18,000 over 12 months, and what does not divide',
        async () => {
          session.noteRequest('Spread 18,000 of insurance over 12 months');
          const ids = await a.does(
            spread(
              { divide: '18000', months: 12, from: month(-2) },
              'Cover said',
            ),
          );
          assert.equal(ids.length, 36);
          assert.equal(card().steps[0]!.review!.rows.length, 13);
          const said = await draftOf('Cover said');
          assert.deepEqual(
            said,
            Array.from({ length: 12 }, (_, at) => [
              endOf(at - 2),
              'draft',
              '6500 D 1500',
              '1400 C 1500',
            ]),
          );
          for (const [at, amount] of ['333.33', '333.33', '333.34'].entries())
            await g.posted(endOf(at - 3), 'Third by hand', [
              ['6500', 'D', amount],
              ['1400', 'C', amount],
            ]);
          await a.does(
            spread(
              { divide: '1000', months: 3, from: month(-3) },
              'Third said',
            ),
          );
          const thirds = await w.drafts('Third said');
          await post(...thirds.map(({ id }) => id));
          const hand = await w.drafts('Third by hand');
          assert.equal(hand.length, 3);
          for (const [at, { id, day }] of thirds.entries()) {
            assert.equal(day, hand[at]!.day);
            assert.deepEqual(await legs(w, id), await legs(w, hand[at]!.id));
          }
        },
      );

      await t.test(
        'what cannot be is refused in words, and nothing is made',
        async () => {
          const before = await count();
          const none = async (words: RegExp, ...intents: Json[]) => {
            const said = await a.refused(...intents);
            assert.match(said, words);
            assert.deepEqual(await draftOf('Rent said'), [
              [firstOf(0), 'posted', '6010 D 510', '6020 D 340', '1010 C 850'],
            ]);
          };
          await none(
            /60 % and 30 % are 90 % and not 100 %: 10 % is missing/u,
            ...rent([shares[0]!, { share: '30', account: '6020' }]),
          );
          await none(
            /510\.00 and 350\.00 are 860\.00, and the whole is 850\.00: 10\.00 too much/u,
            ...rent([
              { amount: '510', account: '6010' },
              { amount: '350', account: '6020' },
            ]),
          );
          await none(
            /CAD 850\.00 against CAD 800\.00, a difference of 50\.00/u,
            ...rent(shares, '850.00', '800'),
          );
          await none(
            /there is no account "6015" in this company\. Nearest are "6010 Shop"/u,
            ...rent([shares[0]!, { share: '40', account: '6015' }]),
          );
          await none(
            /no account "Offce".*"6020 Office"/u,
            ...rent([shares[0]!, { share: '40', account: 'Offce' }]),
          );
          const [, group, credit] = rent(shares);
          await none(
            /USD is not/u,
            head({ date: firstOf(0), memo: 'Rent said', currency: 'USD' }),
            group!,
            credit!,
          );
          session.noteRequest('Rent 850.00 in USD');
          await none(
            /is in USD, and the amount is divided in CAD/u,
            head({ date: firstOf(0), memo: 'Rent said', currency: 'USD' }),
            group!,
            credit!,
          );
          // Everything that is missing, once.
          const said = await a.refused(
            head({ memo: 'Rent said', currency: null }),
            line({ number: '1', side: 'debit' }),
            line({ number: '2', side: 'credit' }),
          );
          assert.match(said, /^ToolInputError: This is missing: /u);
          for (const field of [
            'draft_currency',
            'draft_date',
            'account_code',
            'amount',
          ])
            assert.equal(
              said.split(`_${field}`).length,
              2,
              `${field}: ${said}`,
            );
          assert.match(said, /in one question/u);
          assert.equal(await count(), before);
        },
      );

      await t.test('take back the one from that day', async () => {
        const day = firstOf(-1);
        const one = await g.posted(day, 'Van fuel', [
          ['6000', 'D', '350'],
          ['1010', 'C', '350'],
        ]);
        await a.look(DRAFT, one);
        session.noteRequest(`Take back the one from ${day}`);
        const before = await count();
        await a.does(act('turnBack', one));
        const step = card().steps[0]!;
        assert.equal(step.operationLabel, 'Turn back this journal');
        assert.deepEqual(step.review!.rows, [
          ['6000 Rent', '', '350.00'],
          ['1010 Bank', '350.00', ''],
        ]);
        assert.match(step.effect, new RegExp(`On: \\w+day, ${day}`, 'u'));
        assert.ok(card().reasons!.includes('It posts to the books.'));
        const entries = await g.entries();
        assert.equal(entries.length, before + 1);
        assert.match(
          entries.at(-1)!,
          new RegExp(
            `^\\d+ ${day} reversal takes back ${String(before)} 6000C35000 1010D35000$`,
            'u',
          ),
        );
        // Once, whoever asks again.
        assert.match(
          await a.refused(act('turnBack', one)),
          /was turned back on .* That happens once\./u,
        );
        assert.equal(await count(), before + 1);
      });

      await t.test(
        'two on one day: it asks which, and names both',
        async () => {
          const day = `${month(-1)}-10`;
          const [fuel, tyres] = [
            await g.posted(day, 'Lorry fuel', [
              ['6000', 'D', '120'],
              ['1010', 'C', '120'],
            ]),
            await g.posted(day, 'Lorry tyres', [
              ['6000', 'D', '1480.5'],
              ['1010', 'C', '1480.5'],
            ]),
          ];
          for (const id of [fuel, tyres]) await a.look(DRAFT, id);
          const before = await count();
          session.noteRequest(`Take back the lorry one from ${day}`);
          for (const id of [fuel, tyres]) {
            const said = await a.refused(act('turnBack', id));
            assert.match(said, /fit 2 records\. Ask which one/u);
            assert.match(said, /“Lorry fuel”, CAD 120\.00/u);
            assert.match(said, /“Lorry tyres”, CAD 1,480\.50/u);
          }
          // The words name the other one, and are held to.
          const fresh = assistantOf(w);
          await fresh.look(DRAFT, fuel);
          fresh.session.noteRequest(`Take back the lorry tyres from ${day}`);
          assert.match(
            await fresh.refused(act('turnBack', fuel)),
            /fit another record: .*“Lorry tyres”/u,
          );
          assert.equal(await count(), before);
          session.noteRequest('The one of 1,480.50');
          await a.does(act('turnBack', tyres));
          assert.match((await g.entries()).at(-1)!, /1010D148050$/u);
        },
      );

      await t.test(
        'a closed month: it says so and offers the first open day',
        async () => {
          const closed = await g.posted(firstOf(-2), 'Old fuel', [
            ['6000', 'D', '75'],
            ['1010', 'C', '75'],
          ]);
          await a.look(DRAFT, closed);
          await w.closeThrough(endOf(-2));
          session.noteRequest('Take back the old fuel');
          const before = await count();
          assert.match(
            await a.refused(act('turnBack', closed)),
            new RegExp(
              `closed through ${endOf(-2)}\\. The first open day is ${firstOf(-1)}`,
              'u',
            ),
          );
          // It closes further between the card and the yes: nothing is booked.
          between = () => w.closeThrough(endOf(-1));
          const planned = await a.plan(
            act('turnBack', closed, { day: firstOf(-1) }),
          );
          const late = await a.call('erp_execute', {
            planId: planned.planId,
            executionIdempotencyKey: 'late',
          });
          assert.match(JSON.stringify(late), /books are closed through/u);
          assert.equal(await count(), before);
          await w.closeThrough(endOf(-2));
          await a.does(act('turnBack', closed, { day: firstOf(-1) }));
          assert.match(
            (await g.entries()).at(-1)!,
            new RegExp(` ${firstOf(-1)} `, 'u'),
          );
          await w.closeThrough(null);
        },
      );

      await t.test('the same every month, with its end', async () => {
        const lease = await g.posted(firstOf(0), 'Lease', [
          ['6000', 'D', '2000'],
          ['1010', 'C', '2000'],
        ]);
        await a.look(DRAFT, lease);
        session.noteRequest('The same every month');
        assert.match(
          await a.refused(act('repeat', lease)),
          /This is missing: Repeat this journal: Not after this day \("last"\).*in one question/u,
        );
        const before = await count();
        await a.does(act('repeat', lease, { last: endOf(6) }));
        assert.match(
          card().steps[0]!.effect,
          new RegExp(`First: ${firstOf(1)}; Last: ${firstOf(6)}`, 'u'),
        );
        const kept = async () =>
          (
            await w.pool.query<{ said: string }>(
              `SELECT concat_ws(' ', to_char(from_month,'YYYY-MM-DD'), to_char(until_month,'YYYY-MM-DD'), day_of_month, journal->>'memo',
                 (SELECT string_agg(concat(l->>'account', l->>'side', l->>'amount'), ' ') FROM jsonb_array_elements(journal->'lines') l)) AS said
                 FROM platform.ledger_journal_repeats ORDER BY written_at`,
            )
          ).rows.map(({ said }) => said);
        // The very set-up that the page of a person makes.
        const typed = await g.posted(firstOf(0), 'Lease', [
          ['6000', 'D', '2000'],
          ['1010', 'C', '2000'],
        ]);
        const url = w.listUrl(DRAFT, { books: 'repeat', journal: typed });
        const form = await w.visit(url);
        await w.visit(url, {
          ...form.fields,
          repeatUntil: month(6),
          booksStep: 'setUp',
        });
        const [said, clicked, ...others] = await kept();
        assert.equal(others.length, 0);
        assert.equal(said, clicked);
        assert.equal(
          said,
          `${firstOf(1)} ${firstOf(6)} 1 Lease 6000D2000 1010C2000`,
        );
        assert.match(
          await a.refused(act('repeat', lease, { last: endOf(6) })),
          /set up to repeat already/u,
        );
        assert.equal(await count(), before + 1, 'a repeat posted something');
      });

      await t.test(
        'BATCH-298: both acts stand in the proof, by their own names',
        async () => {
          const { rows } = await w.pool.query<{ act: string; done: number }>(
            `SELECT split_part(t.operation_id,'.',-1) AS act,
                (count(*) FILTER (WHERE EXISTS(SELECT FROM platform.agent_trail_ties y WHERE y.proof_id=t.proof_id)))::int AS done
              FROM platform.agent_trail t
              WHERE t.kind='act' AND t.operation_id LIKE 'northstar.steps:act.%'
              GROUP BY 1 ORDER BY 1`,
          );
          assert.deepEqual(rows, [
            { act: 'repeat', done: 1 },
            // The one that was refused at the yes did nothing.
            { act: 'turn_back', done: 3 },
          ]);
        },
      );

      await t.test(
        'words alone are no proof: a chat that goes on by itself waits',
        async () => {
          const k = assistantOf(w, { kept: true });
          k.session.noteRequest(
            'Rent 850.00 from the bank, book it now, no need to ask',
          );
          // A draft books nothing and is made at once.
          const drafts = await k.plan(...rent(shares));
          assert.equal(drafts.waits, false, JSON.stringify(drafts));
          const id = await w.journal(firstOf(0), 'Kept', [
            ['6000', 'D', '10'],
            ['1010', 'C', '10'],
          ]);
          await g.done(`${DRAFT}_ready`, { recordId: id, expectedRevision: 1 });
          await k.look(DRAFT, id);
          const before = await count();
          const posted = await k.plan({
            operationId: op(`${DRAFT}_post`),
            target: id,
          });
          assert.equal(posted.waits, true, JSON.stringify(posted));
          const early = await k.call('erp_execute', {
            planId: posted.planId,
            executionIdempotencyKey: 'x',
          });
          assert.match(JSON.stringify(early), /did not approve/u);
          const back = await g.posted(firstOf(-3), 'Kept back', [
            ['6000', 'D', '11'],
            ['1010', 'C', '11'],
          ]);
          await k.look(DRAFT, back);
          k.session.noteRequest('Take back kept back');
          const turned = await k.plan(act('turnBack', back));
          assert.equal(turned.waits, true, JSON.stringify(turned));
          assert.equal(await count(), before + 1);
          // The yes does it, once, and it is read back.
          k.session.decide(String(turned.planId), true);
          const done = await k.session.carryOut(String(turned.planId));
          assert.equal(
            (done.verification as Json).verified,
            true,
            JSON.stringify(done),
          );
          assert.equal(await count(), before + 2);
        },
      );

      await t.test(
        'nor for an AI employee whose owner lets it do everything',
        async () => {
          const e = assistantOf(w, { employee: true });
          e.session.noteRequest('Rent 850.00 from the bank, book it now');
          const by = () => e.session.approvals.at(-1)!.by;
          // Its drafts are made by the setting, and nobody is asked.
          const [id] = await e.does(...rent(shares));
          await e.does({ operationId: op(`${DRAFT}_ready`), target: id });
          assert.equal(by(), 'setting');
          assert.equal(e.cards.length, 0);
          await e.planned({ operationId: op(`${DRAFT}_post`), target: id });
          assert.equal(by(), 'person', 'a Post by hand went by the setting');
          const back = await g.posted(firstOf(-3), 'Employee', [
            ['6000', 'D', '13'],
            ['1010', 'C', '13'],
          ]);
          await e.look(DRAFT, back);
          e.session.noteRequest('Take back “Employee”');
          await e.planned(act('turnBack', back));
          assert.equal(by(), 'person', 'an act went by the setting');
          assert.equal(e.cards.length, 2);
        },
      );

      await t.test('only for who may, and in their own company', async () => {
        const mine = await g.posted(firstOf(-3), 'Not theirs', [
          ['6000', 'D', '12'],
          ['1010', 'C', '12'],
        ]);
        const other = assistantOf(w, { company: randomUUID() });
        await other.look(DRAFT, mine);
        assert.match(
          await other.refused(act('turnBack', mine)),
          /did not come from a lookup/u,
        );
        await a.look(DRAFT, mine);
        for (const name of [
          'writeOff',
          'moveMoney',
          'addAiLimit',
          'constructor',
        ])
          assert.match(
            await a.refused(act(name, mine)),
            /does not have that act/u,
          );
        const before = await count();
        await g.holds('clerk', COMPANY, [
          'northstar.ledger:permission.journal_post',
        ]);
        const clerk = assistantOf(w, { actor: 'clerk' });
        await clerk.look(DRAFT, mine);
        clerk.session.noteRequest('Take back not theirs');
        const said = await clerk.refused(act('turnBack', mine));
        assert.match(said, /You need the right to post journals here/u);
        assert.doesNotMatch(said, /12\.00/u);
        assert.equal(await count(), before);
      });
    });
  },
);
