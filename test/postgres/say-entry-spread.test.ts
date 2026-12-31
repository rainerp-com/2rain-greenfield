// postgres-suite: postgres-454 (estimate 60 s)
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

      // BATCH-298: the same bill, made with its lines in one step.
      await t.test(
        'nor beside one that is made with its lines at once',
        async () => {
          const [make, one] = bill('720', '6') as [Json, Json];
          const [made] = await a.does({
            ...make,
            lines: [
              { operationId: one.operationId, rows: [{ values: one.values }] },
            ],
          } as Json);
          assert.ok(made);
          assert.match(
            await a.refused(journals('720', 6)),
            /would count the cost twice/u,
          );
          // The other order.
          await a.does(journals('840', 6));
          const [late, its] = bill('840', '6') as [Json, Json];
          assert.match(
            await a.refused({
              ...late,
              lines: [
                {
                  operationId: its.operationId,
                  rows: [{ values: its.values }],
                },
              ],
            } as Json),
            /the cost would count twice/u,
          );
        },
      );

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

      const spreadLine = (target: string, months: string): Json => ({
        operationId: op(`${BILL}_lines_update`),
        target,
        patch: { recognize_from: '2024-04-01', recognition_periods: months },
      });
      await t.test('nor where its months were filled in later', async () => {
        const [, row] = await a.does(...bill('2640'));
        await a.does(spreadLine(row!, '12'));
        // Expense 5,280.00 instead of 2,640.00.
        assert.match(
          await a.refused(journals('2640', 12)),
          /would count the cost twice/u,
        );
        // Taken out again, the journals are the only ones.
        await a.does({
          operationId: op(`${BILL}_lines_update`),
          target: row,
          patch: { recognize_from: null, recognition_periods: null },
        });
        await a.planned(journals('2640', 12));
      });

      /** A bill of two lines, each with its months. */
      const twoLines = (one: string, other: string): Json[] => {
        const [top, first] = bill(one, '12') as [Json, Json];
        const [, second] = bill(other, '12') as [Json, Json];
        return [
          top,
          first,
          {
            ...second,
            values: { ...(second.values as Json), line_number: '2' },
          },
        ];
      };
      await t.test('the lines of one bill count together', async () => {
        const b = assistantOf({ app: { runtime: w.app } }, { company });
        b.session.noteRequest('Spread 4,800 over 12 months, in CAD');
        await b.look('custom_account', w.supplier);
        await b.does(journals('4800', 12));
        const there = /4,800\.00 as papers of their own already/u;
        assert.match(await b.refused(...twoLines('3000', '1800')), there);
        await b.planned(...twoLines('3000', '1900'));
        // One line first, and the other in a plan after it.
        const [top] = await b.does(...bill('3000', '12'));
        const second = (amount: string): Json => ({
          ...twoLines('1', amount)[2]!,
          relations: { parent: top },
        });
        assert.match(await b.refused(second('1800')), there);
        await b.planned(second('1700'));
        // The bill first, and the journals after it.
        const c = assistantOf({ app: { runtime: w.app } }, { company });
        c.session.noteRequest('Enter the bill of 5,200, in CAD');
        await c.look('custom_account', w.supplier);
        await c.does(...twoLines('3000', '2200'));
        assert.match(
          await c.refused(journals('5200', 12)),
          /would count the cost twice/u,
        );
        await c.planned(journals('5300', 12));
      });

      await t.test('what cannot be read is not taken for away', async () => {
        const query = (local: string) =>
          op(local).replace(':operation.', ':query.');
        let away: readonly string[] = [];
        const { queryGateway } = w.app;
        const b = assistantOf(
          {
            app: {
              runtime: {
                ...w.app,
                queryGateway: new Proxy(queryGateway, {
                  get(target, key) {
                    const own: unknown = Reflect.get(target, key, target);
                    if (typeof own !== 'function') return own;
                    return (...asked: unknown[]) => {
                      const { queryId } = (asked[1] ?? {}) as Json;
                      if (key === 'invoke' && away.includes(String(queryId)))
                        return Promise.reject(new Error('the read failed'));
                      return Reflect.apply(own, target, asked) as unknown;
                    };
                  },
                }),
              },
            },
          },
          { company },
        );
        b.session.noteRequest('Spread 7,200 over 12 months, in CAD');
        await b.look('custom_account', w.supplier);
        await b.does(journals('7200', 12));
        const unread = /could not be read just now.*count twice/u;
        // Neither the paper nor its lines.
        away = [`${DRAFT}_get`, `${DRAFT}_line_get`].map(query);
        assert.match(await b.refused(...bill('7200', '12')), unread);
        away = [];
        await b.does(...bill('8400', '12'));
        away = [query(`${BILL}_lines_get`)];
        assert.match(await b.refused(journals('8400', 12)), unread);
        away = [];
        assert.match(
          await b.refused(journals('8400', 12)),
          /would count the cost twice/u,
        );
      });

      await t.test('nor a bill with months beside such journals', async () => {
        const b = assistantOf({ app: { runtime: w.app } }, { company });
        b.session.noteRequest('Spread 3,600 over 12 months, in CAD');
        await b.look('custom_account', w.supplier);
        const ids = await b.does(journals('3600', 12));
        assert.match(
          b.cards.at(-1)!.steps[0]!.effect,
          /No bill was named\. If a bill books these months by itself, the cost counts twice/u,
        );
        // Another session of the same chat knows it as well.
        const next = assistantOf({ app: { runtime: w.app } }, { company });
        next.session.learnNews(b.session.takeNews()!);
        for (const { planId, results } of b.session.executedPlans())
          next.session.restorePlan(
            JSON.parse(
              JSON.stringify(b.session.keptPlan(planId)),
            ) as NonNullable<ReturnType<typeof b.session.keptPlan>>,
            {
              status: 'approved',
              byPerson: true,
              results,
              over: true,
              verified: true,
            },
          );
        next.session.noteRequest('And enter the bill of 3,600, in CAD');
        const there = /3,600\.00 as papers of their own already/u;
        for (const one of [b, next])
          assert.match(await one.refused(...bill('3600', '12')), there);
        // The bill first, and its months in a plan after it.
        const [, row] = await b.does(...bill('3600'));
        assert.match(await b.refused(spreadLine(row!, '12')), there);
        // Another amount is another cost; and with the journals away it goes.
        await b.planned(...bill('3700', '12'));
        const heads = ids.filter((_, at) => at % 3 === 0);
        await b.does(
          ...ids
            .filter((id) => !heads.includes(id))
            .map((target) => ({
              operationId: op(`${DRAFT}_line_archive`),
              target,
            })),
          ...heads.map((target) => ({
            operationId: op(`${DRAFT}_archive`),
            target,
          })),
        );
        await b.planned(spreadLine(row!, '12'));
      });

      await t.test('a bill with months on one of its lines alone', async () => {
        const mixed = await w.bill(company, '2024-04-02', [
          {
            amount: '1200',
            from: '2024-04-01',
            months: 12,
            account: '6000',
          },
          { amount: '500', account: '6000' },
        ]);
        await mixed.issue('1700');
        const paper = mixed.recordId;
        const b = assistantOf({ app: { runtime: w.app } }, { company });
        b.session.noteRequest('Spread the rest of that bill, in CAD');
        await b.look(BILL, paper);
        assert.match(
          await b.refused(journals('1200', 12, { paper })),
          /would count the cost twice/u,
        );
        assert.match(
          await b.refused(journals('1700', 12, { paper })),
          /the others do not\. Divide the amount of the lines without months/u,
        );
        const whole = /whole that was divided came from the assistant/u;
        await b.planned(journals('500', 5, { paper }));
        const card = () => JSON.stringify(b.cards.at(-1)!.steps);
        // Its whole stands on the paper, and nobody has to say it.
        assert.doesNotMatch(card(), whole);
        assert.doesNotMatch(card(), /No bill was named/u);
        // Of two lines, the card says which one is meant.
        assert.match(
          card(),
          /these lines have no months of their own, and only they are meant: [^;]*500\.00\. The others book theirs/u,
        );
        // Nobody said over how many months.
        assert.match(card(), /number of months was chosen by the assistant/u);
        await b.planned(journals('510', 5));
        assert.match(card(), whole);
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
