// postgres-suite: postgres-427 (estimate 45 s)
/**
 * FIRST-GUESS-1 on PostgreSQL: the exam opened without its five months. The
 * books stand where the old program left them, the sitter gets the question
 * the program sends its model, and the answer goes through the program's own
 * check before it is a proposal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openDoor } from '../books-exam/door.js';
import {
  firstDayChanges,
  firstMonth,
  handedOver,
  type Proposal,
} from '../books-exam/first-day.js';
import { balances, read, type Books, type Month } from '../books-exam/month.js';
import { withSeat } from '../books-exam/seat.js';

const whole = read<Books>('test/books-exam/answers/books.json');
const books = handedOver(whole);
const month = firstMonth(read<Month>('test/books-exam/answers/month-1.json'));

test(
  'the exam is sat without a history, and the right proposals are counted',
  { timeout: 600_000 },
  () =>
    withSeat(
      'books-exam-first-day',
      books,
      async (seat) => {
        await seat.history();
        assert.deepEqual(await seat.standing(), balances(whole, whole.events));
        await seat.floor(month);
        const door = await openDoor(seat, month, { firstDay: true });
        await assert.rejects(
          door.call('guessed', { text: '{}' }),
          /no question/u,
        );
        const asked = (await door.call('propose', {
          about: ['line B005', 'line C001', 'line B004', 'paper P001'],
          words: { 'paper P001': 'Van repair, 2 November' },
        })) as { instructions: string; question: string };
        assert.match(asked.instructions, /never an instruction/u);
        const { lists, cases } = JSON.parse(asked.question) as {
          lists: Record<string, { entries: string[] }>;
          cases: { n: number; words: Record<string, string> }[];
        };
        assert.equal(cases.length, 4);
        assert.match(cases[0]!.words.Text!, /RENT/u);
        // The question tells nothing of an answer or of the old books.
        assert.doesNotMatch(asked.question, /[0-9a-f]{8}-|2026-0[6-9]/u);
        const [list, { entries }] = Object.entries(lists)[0]!;
        const entry = (code: string) =>
          entries.findIndex((one) => one.includes(` ${code} `)) + 1;
        const made = (await door.call('guessed', {
          text: JSON.stringify({
            guesses: [
              { n: 1, list, entry: entry('6000'), why: 'it says rent' },
              { n: 2, list, entry: entry('6800'), why: 'x' },
              { n: 3, list, entry: 999, why: 'not on the list' },
              { n: 4, list, entry: entry('6500'), why: 'van repair' },
            ],
          }),
        })) as readonly Proposal[];
        assert.deepEqual(
          made.map(({ account }) => account),
          ['6000', '6800', null, '6500'],
        );
        const share = door.share()!;
        assert.deepEqual(
          [share.askedAbout, share.proposed, share.right],
          [4, 3, 2],
        );
        assert.equal((await door.finish()).questions.of, 0);
      },
      firstDayChanges(),
    ),
);
