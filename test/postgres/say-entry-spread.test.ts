// postgres-suite: postgres-872 (estimate 60 s)
/**
 * SAY-ENTRY-1 on PostgreSQL: a cost over several months has one way. On a bill
 * of a type made up here the two fields of its line are filled and the bill books
 * its months; without them there is a journal for each month. Both give the same
 * days and cents, and both together are refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Json } from '../helpers/monthly-books-world.js';
import { assistantOf } from '../helpers/books-hands-world.js';
import { saidAccountWorld } from '../helpers/said-account-world.js';
import { DRAFT, head, line, op } from '../helpers/say-entry-world.js';

const BILL = 'custom_fee_note';
const EXPENSE = 'northstar.ledger:role.expense';

test(
  'a cost over several months, on its bill or by journals, never both',
  { timeout: 600_000 },
  async (t) => {
    await saidAccountWorld('say-entry-spread', async (w) => {
      const company = await w.company();
      const a = assistantOf({ app: { runtime: w.app } }, { company });
      a.session.noteRequest(
        'Spread 18,000 of insurance over 12 months from April, in CAD',
      );
      await a.look('custom_account', w.supplier);
      const bill = (amount: string, months?: string): Json[] => [
        {
          operationId: op(`${BILL}_create`),
          values: {
            name: 'Cover',
            currency: 'CAD',
            document_date: '2024-04-02',
          },
          relations: { account: w.supplier },
        },
        {
          operationId: op(`${BILL}_lines_create`),
          values: {
            line_number: '1',
            amount,
            item: EXPENSE,
            account_number: '6000',
            ...(months && {
              recognize_from: '2024-04-01',
              recognition_periods: months,
            }),
          },
          relations: { parent: { fromStep: 1 } },
        },
      ];
      const journals = (
        divide: string,
        months: number,
        more: Json = {},
      ): Json => ({
        each: { divide, currency: 'CAD', months, from: '2024-04', ...more },
        steps: [
          head({ date: { each: 'day' }, memo: `Over ${divide}` }),
          ...(['debit', 'credit'] as const).map((side, at) =>
            line(
              {
                number: String(at + 1),
                account_code: at ? '1400' : '6000',
                side,
                amount: { each: 'amount' },
              },
              { inStep: 1 },
            ),
          ),
        ],
      });
      /** The months an issued bill will book, as the books froze them. */
      const months = async (recordId: string) =>
        (
          await w.pool.query<{ said: string }>(
            `SELECT accounting_date || ' ' || amount_minor AS said FROM platform.ledger_recognition_schedule
              WHERE record_id = $1 ORDER BY period_index`,
            [recordId],
          )
        ).rows.map(({ said }) => said);
      /** The journals of a plan: the day and cents of each. */
      const written = async (ids: readonly string[]) => {
        const found: string[] = [];
        for (const id of ids) {
          const { records } = (await a.look(DRAFT, id)) as {
            records?: { values: Record<string, string> }[];
          };
          const day = records?.[0]?.values[`northstar.app:field.${DRAFT}_date`];
          if (day) found.push(day.slice(0, 10));
        }
        return found;
      };

      let dated = '';
      for (const [whole, count, each] of [
        ['18000', '12', ['150000']],
        ['1000', '3', ['33333', '33333', '33334']],
      ] as const)
        await t.test(`${whole} over ${count} months on its bill`, async () => {
          const [id] = await a.does(...bill(whole, count));
          await a.does({ operationId: op(`${BILL}_action_issue`), target: id });
          assert.match(
            JSON.stringify(a.cards.at(-1)!.steps[0]),
            new RegExp(`${count} monthly shares`, 'u'),
          );
          const byHand = await w.bill(company, '2024-04-02', [
            {
              amount: whole,
              from: '2024-04-01',
              months: Number(count),
              account: '6000',
            },
          ]);
          await byHand.issue(whole);
          const said = await months(id!);
          assert.equal(said.length, Number(count));
          assert.deepEqual(said, await months(byHand.recordId));
          assert.deepEqual(
            said.map((one) => one.split(' ')[1]),
            each.length === 1
              ? Array.from({ length: 12 }, () => each[0])
              : each,
          );
          dated ||= id!;
        });

      await t.test('beside such a bill no journals are written', async () => {
        const twice = /would count the cost twice/u;
        assert.match(
          await a.refused(...bill('600', '6'), journals('600', 6)),
          twice,
        );
        // Its bill was made in this chat, or is named.
        assert.match(await a.refused(journals('18000', 12)), twice);
        const fresh = assistantOf({ app: { runtime: w.app } }, { company });
        fresh.session.noteRequest('Spread 18,000 over 12 months, in CAD');
        await fresh.look(BILL, dated);
        assert.match(
          await fresh.refused(journals('18000', 12, { paper: dated })),
          twice,
        );
        const [draft] = await a.does(...bill('2400'));
        assert.match(
          await a.refused(journals('2400', 12, { paper: draft })),
          /not issued yet: fill in the first day and the number of months/u,
        );
      });

      await t.test(
        'issued without months: the same days and cents by journals',
        async () => {
          const plain = await w.bill(company, '2024-04-02', [
            { amount: '18000', account: '6000' },
          ]);
          await plain.issue('18000');
          const b = assistantOf({ app: { runtime: w.app } }, { company });
          b.session.noteRequest(
            'Spread the 18,000 over 12 months from April, in CAD',
          );
          await b.look(BILL, plain.recordId);
          const ids = await b.does(
            journals('18000', 12, { paper: plain.recordId }),
          );
          const table = b.cards.at(-1)!.steps[0]!.review!;
          const booked = await months(dated);
          assert.deepEqual(
            table.rows.slice(0, -1).map(([, day, amount]) => [day, amount]),
            booked.map((one) => [one.split(' ')[0], '1,500.00']),
          );
          assert.deepEqual(
            await written(ids),
            booked.map((one) => one.split(' ')[0]),
          );
        },
      );
    });
  },
);
