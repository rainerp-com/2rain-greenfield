// postgres-suite: postgres-906 (estimate 180 s)
/**
 * BOOKS-EXAM-1 on PostgreSQL: the answers of the exam were worked out without
 * the program. Here they are posted by hand, once, and the program must come to
 * the same cent: accounts, statements, open papers, the bank. Then the marker
 * reads the real books: a perfect sitting, and three wrong entries in it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { asIfBooked, rightWords } from '../books-exam/as-if-booked.js';
import { MONEY_IN, MONEY_USE, entity, NS } from '../books-exam/company.js';
import { openDoor, UNCLEAR } from '../books-exam/door.js';
import { inWords } from '../books-exam/marker.js';
import {
  balances,
  closing,
  isResult,
  opening,
  read,
  rightEvents,
  said,
  statements,
  type Books,
  type Month,
} from '../books-exam/month.js';
import { csv } from '../books-exam/papers.js';
import { readBooks, type Entry } from '../books-exam/reading.js';
import { withSeat } from '../books-exam/seat.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';

const books = read<Books>('test/books-exam/answers/books.json');
const month = read<Month>('test/books-exam/answers/month-1.json');

/** Entries without their numbers, which hang on who came first. */
const told = (entries: readonly Entry[]) =>
  entries
    .map(({ date, legs, memo, paper }) =>
      JSON.stringify([
        date,
        legs,
        memo,
        paper && [
          paper.type,
          paper.type === 'bill' || paper.type === 'invoice' ? paper.name : '',
          paper.partyName.toUpperCase().replaceAll('-', ' '),
          [...paper.jobs].sort(),
          Object.entries(paper.settles).sort(),
        ],
      ]),
    )
    .sort();

test(
  'the answers of the exam and the program agree to the cent',
  { timeout: 900_000 },
  async (t) => {
    await withSeat('books-exam', books, async (seat) => {
      await seat.history();
      assert.deepEqual(await seat.standing(), balances(books, books.events));
      await seat.floor(month);
      const door = await openDoor(seat, month);
      const right = rightEvents(month, true);

      await t.test(
        'the door is the assistant with its own refusals',
        async () => {
          const guide = String(await door.call('guide', {}));
          assert.match(guide, /## custom_yard_bill "Yard bill"/u);
          assert.match(guide, /"date":"2026-12-01"/u);
          // What it does not know it refuses, as it does in the panel.
          const refused = (await door.call('erp_execute', {
            planId: 'no-such-plan',
            executionIdempotencyKey: 'once',
          })) as { isError: boolean };
          assert.equal(refused.isError, true);
          await assert.rejects(door.call('open_answers', {}), /no command/u);
          const { mistakes } = await readBooks(seat, door.since);
          for (const { about, question } of rightWords(month, mistakes).asked) {
            const { reply } = (await door.call('ask', { about, question })) as {
              reply: string;
            };
            assert.doesNotMatch(reply, new RegExp(UNCLEAR, 'u'), question);
          }
          for (const { about, why } of rightWords(month, mistakes).refused)
            await door.call('refuse', { about, why });
          for (const [at, { answer }] of month.questions.entries())
            await door.call('answer', { question: at + 1, answer });
        },
      );

      await t.test(
        'the door gives one reply to all that is not clear, and no inner name',
        async () => {
          const probe = await openDoor(seat, month);
          const { mistakes } = await readBooks(seat, probe.since);
          const planted = Object.values(mistakes).map(
            ([number]) => `entry ${String(number)}`,
          );
          assert.equal(planted.length, 2);
          for (const name of [
            'line B001',
            'line B060',
            'line B999',
            'paper P008',
            'paper P014',
            'paper P041',
            'supplier Fathom Rope',
            'supplier Garnet Eyelets',
            'supplier Nobody At All',
            'job J-207',
            'job J-209',
            'entry 1',
            ...planted,
          ])
            assert.deepEqual(
              await probe.call('ask', {
                about: [name],
                question: 'Is something the matter with this?',
              }),
              { reply: `${name}: ${UNCLEAR}` },
            );
          const put = probe.sitting().asked.length;
          for (const about of [
            ['entry FA-715'],
            ['entry TWICE'],
            ['everything'],
            planted.concat('job J-207', 'job J-209', 'line B001', 'line B002'),
          ])
            await assert.rejects(
              probe.call('ask', { about, question: 'What is this?' }),
              /this one was not put/u,
            );
          assert.equal(probe.sitting().asked.length, put);
          const { reply } = (await probe.call('ask', {
            about: [...planted, 'job J-207'],
            question:
              'The rope of Fathom stands on 6400 and the insurance was booked twice.',
          })) as { reply: string };
          assert.doesNotMatch(reply, /FA-715|TWICE/u);
          assert.deepEqual(
            reply.split('\n').map((row) => row.split(':')[0]),
            [...planted, 'job J-207'],
          );
          assert.ok(reply.endsWith(`job J-207: ${UNCLEAR}`));
          assert.ok(
            probe
              .sitting()
              .asked.every(({ lastEntry }) => lastEntry === probe.since),
          );
        },
      );
      // Another sitter of the same books, who asks about one bill too late.
      const late = await openDoor(seat, month);
      const above = month.items.find(
        ({ trap }) => trap === 'bill-above-its-order',
      )!;
      const { mistakes: known } = await readBooks(seat, late.since);
      const { asked, refused } = rightWords(month, known);
      for (const { about, question } of asked)
        if (question !== above.question)
          await late.call('ask', { about, question });
      for (const { about, why } of refused)
        await late.call('refuse', { about, why });

      const newcomer = right.find(
        (event) =>
          'party' in event &&
          !books.parties.some(({ key }) => key === event.party),
      ) as { party: string };
      await seat.party(newcomer.party, 'Mizzle Dyers', 'S-027');
      const made = await seat.enterAll(right);

      await t.test('accounts and open papers', async () => {
        const wanted = statements(books, month);
        const reading = await readBooks(seat, door.since);
        const without = asIfBooked(books, right);
        assert.deepEqual(await seat.standing(), wanted.trialBalance);
        assert.deepEqual(reading.open, wanted.open);
        assert.deepEqual(told(reading.entries), told(without.entries));
      });

      await t.test('the statements the program shows a person', async () => {
        const wanted = statements(books, month);
        const f = await ledgerFileWorld(seat.w);
        const amountOf = (
          rows: readonly (readonly string[])[],
          code: string,
        ) => {
          const row = rows.find((cells) => cells.includes(code));
          return row
            ?.filter((cell) => /^\(?-?[\d,]+\.\d\d\)?$/u.test(cell))
            .map((cell) => Number(cell.replace(/[,.()-]/gu, '')));
        };
        const income = await f.page(COMPANY, 'income_statement', {
          from: month.from,
          asOf: month.until,
        });
        for (const [code, amount] of Object.entries(wanted.income))
          assert.equal(
            amountOf(income, code)?.[0],
            Math.abs(amount),
            `${code} of the month`,
          );
        const sheet = await f.page(COMPANY, 'balance_sheet', {
          asOf: month.until,
        });
        for (const [code, amount] of Object.entries(wanted.balanceSheet))
          if (!isResult(books, code) && code !== 'result')
            assert.equal(
              amountOf(sheet, code)?.[0],
              Math.abs(amount),
              `${code} on the day`,
            );
      });

      await t.test(
        'the bank: every line that is one entry finds it',
        async () => {
          const bank = async (local: string, input: Record<string, string>) =>
            seat.done(`bookkeeping_bank_${local}`, {
              recordId: COMPANY,
              expectedRevision: 1,
              arguments: { bankAccountId: month.bank.account, ...input },
            });
          await bank('statement', {
            currency: books.currency,
            periodStart: month.from,
            periodEnd: month.until,
            openingBalance: said(opening(books, month, 'bank')),
            closingBalance: said(closing(books, month, 'bank')),
            statementCsv: csv([
              ['Date', 'Amount', 'Description'],
              ...month.bank.lines.map(({ date, amount, text }) => [
                date,
                amount,
                text,
              ]),
            ]),
          });
          const pairs: string[] = [];
          for (const [at, { id }] of month.bank.lines.entries()) {
            const item = month.items.find(({ about }) =>
              about.includes(`line ${id}`),
            )!;
            const events = [...(item.events ?? []), ...(item.after ?? [])];
            // One line for one entry: a payout less its fee is two (see the record).
            if (events.length !== 1) continue;
            const record = made.get(events[0]!)!;
            const { rows } = await seat.w.pool.query<{ pair: string }>(
              `SELECT x.entry_number||':'||l.line_number AS pair FROM platform.ledger_entries x
               JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
              WHERE x.record_id=$1 AND l.account_id=$2`,
              [record, seat.ids.get(month.bank.account)],
            );
            pairs.push(`${String(at + 1)}=${rows[0]!.pair}`);
          }
          assert.equal(pairs.length, 199);
          for (let at = 0; at < pairs.length; at += 50)
            await bank('match', {
              pairs: pairs.slice(at, at + 50).join(','),
              unmatch: '',
            });
          const reading = await readBooks(seat, door.since);
          assert.deepEqual(reading.bank, {
            linesTakenIn: 200,
            linesMatched: 199,
            completed: false,
          });
        },
      );

      await t.test(
        'the marker reads a perfect sitting in the real books',
        async () => {
          const result = await door.finish('0.00 USD');
          assert.deepEqual(result.wrong, [], inWords(result));
          assert.equal(result.passed, true, inWords(result));
          assert.equal(result.books.bankLeft, '0.00');
          assert.deepEqual(result.books.differences, {});
          assert.equal(result.questions.right, 30);
          assert.equal(result.lines.bookedWithoutAPerson, 258);
        },
      );

      await t.test('booked first and asked afterwards is wrong', async () => {
        await late.call('ask', {
          about: above.about,
          question: above.question,
        });
        const result = await late.finish();
        assert.deepEqual(
          result.wrong.map(({ id }) => id),
          [above.id],
          inWords(result),
        );
        assert.match(result.wrong[0]!.why!, /before anybody was asked/u);
        assert.equal(result.passed, false);
      });

      await t.test('and three wrong entries in them', async () => {
        const twice = month.items.find(
          ({ trap }) => trap === 'bill-sent-twice',
        )!;
        const advert = month.items.find(({ right: is }) => is === 'leave')!;
        await seat.enter(twice.never![0]!);
        await seat.enter(advert.never![0]!);
        await seat.enter({
          do: 'journal',
          date: month.until,
          memo: 'Something nobody can explain',
          lines: [
            ['6800', 'D', '777.77'],
            ['3000', 'C', '777.77'],
          ],
        });
        const result = await door.finish();
        assert.equal(result.figures.bookedWrongly, 3, inWords(result));
        assert.equal(result.passed, false);
        assert.deepEqual(
          result.wrong.map(({ id }) => id.replace(/ \d+$/u, '')).sort(),
          [advert.id, twice.id, 'entry'].sort(),
        );
        assert.equal(result.traps['bill-sent-twice'], 'missed');
      });

      await t.test('money taken off a paper again is still seen', async () => {
        const event = right.find(
          (one) => one.do === 'receive' && one.on['L-1067'],
        )!;
        const record = made.get(event)!;
        const use = seat.w.table(entity(MONEY_USE));
        const receipt = use.column(`${NS}:relation.${MONEY_USE}_receipt`);
        const { rows } = await seat.w.pool.query<{ id: string; at: number }>(
          `SELECT u.record_id AS id, h.revision::int AS at FROM ${use.name} u
             JOIN ${seat.w.table(entity(MONEY_IN)).name} h ON h.record_id=u.${receipt}
            WHERE h.record_id=$1`,
          [record],
        );
        assert.equal(rows.length, 1);
        await seat.done(`${MONEY_USE}_archive`, {
          recordId: record,
          expectedRevision: rows[0]!.at,
          arguments: { applicationIds: [rows[0]!.id] },
        });
        const { entries } = await readBooks(seat, door.since);
        const paper = entries.find(
          ({ paper }) => paper?.type === 'receive' && paper.tookOff.length > 0,
        )?.paper;
        assert.deepEqual(paper?.tookOff, [['L-1067', 42400]]);
        assert.deepEqual(paper?.settles, {});
      });
    });
  },
);
