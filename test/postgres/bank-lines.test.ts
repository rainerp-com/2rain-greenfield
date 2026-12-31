// postgres-suite: postgres-864 (estimate 60 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  line,
  RECONCILE,
  withBankLines,
  type Came,
  type Found,
} from '../helpers/bank-lines-world.js';

// BANK-LINES-1: what "the same line" is. A real line is never dropped, doubled or
// replaced in silence; what cannot be told is asked, line by line. Invented figures.

const counts = (told: Found | null) =>
  Object.fromEntries(
    Object.entries(told?.found ?? {}).map(([kind, { count }]) => [kind, count]),
  );

test(
  'the same line, however its file came',
  { timeout: 600_000 },
  async (t) => {
    await withBankLines('bank-lines', async (w) => {
      const who = await w.person([RECONCILE]);
      const books = () =>
        w.company({ '1000': 'cash', '2100': 'other_current_liability' });
      /** A company of its own for each case, and what a file does there. */
      const fresh = async () => {
        const { id, account } = await books();
        const at = account['1000']!;
        const args = (lines: readonly Came[], more = {}) =>
          w.came(lines, { bankAccountId: at, ...more });
        return {
          id,
          at,
          args,
          look: (lines: readonly Came[], more = {}) =>
            w.review(who, id, args(lines, more)),
          bring: (lines: readonly Came[], more = {}) =>
            w.bringIn(who, id, args(lines, more)),
          stand: () => w.standing(who, id),
        };
      };
      const May = (day: number) => `2026-05-${String(day).padStart(2, '0')}`;

      await t.test(
        'two equal lines are two; the same file twice brings nothing',
        async () => {
          const c = await fresh();
          const file = [
            line(May(1), -500, 'Coffee'),
            line(May(1), -500, 'Coffee'),
            line(May(3), 85000, 'Rent in'),
            line(May(5), -1200, 'Fuel'),
          ];
          const first = await c.bring(file);
          assert.deepEqual(
            [first.said, counts(first.told)],
            ['done', { new: 4 }],
          );
          const again = await c.bring(file);
          assert.deepEqual(counts(again.told), { here: 4 });
          assert.equal(again.said, 'bank.nothingNew');
          assert.equal((await c.stand()).length, 4);
        },
      );

      await t.test(
        'a file that overlaps brings only what is new, counted',
        async () => {
          const c = await fresh();
          await c.bring([
            line(May(1), -100, 'a'),
            line(May(4), -500, 'Coffee'),
            line(May(6), -200, 'b'),
          ]);
          // The 4th is shown whole by both: three there, one here, two are new.
          const next = await c.bring([
            line(May(2), -300, 'c'),
            line(May(4), -500, 'COFFEE '),
            line(May(4), -500, 'coffee'),
            line(May(4), -500, 'Coffee'),
            line(May(6), -200, 'b'),
            line(May(9), -400, 'd'),
          ]);
          assert.deepEqual(
            [next.said, counts(next.told)],
            ['done', { here: 2, new: 4 }],
          );
          assert.equal((await c.stand()).length, 7);
        },
      );

      await t.test(
        'where one file ends and the next begins, a line alike is asked, each by itself',
        async () => {
          const c = await fresh();
          await c.bring([
            line(May(1), -100, 'a'),
            line(May(4), -1200, 'Lunch'),
            line(May(4), -900, 'Taxi'),
          ]);
          await c.bring([line(May(6), -200, 'b'), line(May(10), -200, 'c')]);
          // Two days are shared, and only one of each side's edges meets on the 4th and 6th.
          const file = [
            line(May(4), -1200, 'Lunch'),
            line(May(4), -900, 'Taxi'),
            line(May(5), -700, 'e'),
            line(May(6), -200, 'b'),
          ];
          const asked = await c.bring(file);
          assert.deepEqual(counts(asked.told), { askAgain: 3, new: 1 });
          assert.equal(asked.said, 'bank.linesUnsure');
          const said = await c.bring(file, {
            says: { again: 'same', againBut: ['1'] },
          });
          assert.deepEqual(
            [said.said, counts(said.told)],
            ['done', { here: 2, new: 2 }],
          );
          assert.equal(
            (await c.stand()).filter((one) => one.endsWith('Lunch')).length,
            2,
          );
        },
      );

      await t.test(
        'other words for the same day and amount are asked, and counted: three there and two here is one new',
        async () => {
          const c = await fresh();
          await c.bring([
            line(May(1), -1, 'x'),
            line(May(5), -4500, 'POS 881'),
            line(May(5), -4500, 'POS 882'),
            line(May(9), -1, 'y'),
          ]);
          const file = [
            line(May(1), -1, 'x'),
            line(May(5), -4500, 'Paint shop'),
            line(May(5), -4500, 'Paint shop'),
            line(May(5), -4500, 'Paint shop'),
            line(May(9), -1, 'y'),
          ];
          assert.deepEqual(counts(await c.look(file)), {
            askAgain: 2,
            here: 2,
            new: 1,
          });
          const { said } = await c.bring(file, { says: { again: 'same' } });
          assert.equal(said, 'done');
          assert.equal((await c.stand()).length, 5);
        },
      );

      await t.test(
        'a number proves the same line only with its day and amount',
        async () => {
          const c = await fresh();
          // The reference of a contract is no number of a line.
          await c.bring([line(May(1), -85000, 'Lease', 'LEASE-12')]);
          const june = [line('2026-06-01', -85000, 'Lease', 'LEASE-12')];
          assert.deepEqual(counts(await c.look(june)), { askChanged: 1 });
          assert.equal((await c.bring(june)).said, 'bank.linesUnsure');
          assert.equal(
            (await c.bring(june, { says: { changed: 'other' } })).said,
            'done',
          );
          // Now two lines have it, and it says nothing any more.
          const july = [line('2026-07-01', -85000, 'Lease', 'LEASE-12')];
          assert.deepEqual(counts(await c.look(july)), { new: 1 });
          assert.equal((await c.bring(july)).said, 'done');
          assert.equal((await c.stand()).length, 3);
        },
      );

      await t.test(
        'another number, or one on one side only, never doubles a line in silence',
        async () => {
          const c = await fresh();
          await c.bring([
            line(May(2), -700, 'Oil', 'A1'),
            line(May(3), -800, 'Rope'),
            line(May(4), -5, 'z', 'A3'),
          ]);
          const other = [
            line(May(2), -700, 'Oil', 'B1'),
            line(May(3), -800, 'Rope', 'B2'),
            line(May(4), -5, 'z', 'A3'),
          ];
          assert.deepEqual(counts(await c.look(other)), {
            askAgain: 2,
            here: 1,
          });
          // Two equal lines that each have their own number are both shown: nothing is asked.
          const d = await fresh();
          await d.bring([line(May(2), -700, 'Oil', 'T1')]);
          const both = await d.bring([
            line(May(2), -700, 'Oil', 'T1'),
            line(May(2), -700, 'Oil', 'T2'),
          ]);
          assert.deepEqual(
            [both.said, counts(both.told)],
            ['done', { here: 1, new: 1 }],
          );
        },
      );

      await t.test(
        'a line that changed stands for the old one, and taking its file back puts the old one up again',
        async () => {
          const c = await fresh();
          await c.bring(
            [line(May(2), -10000, 'Hotel', 'H7'), line(May(3), -50, 'q', 'H8')],
            { fileName: 'one.csv' },
          );
          const file = [
            line(May(2), -11000, 'Hotel', 'H7'),
            line(May(3), -50, 'q', 'H8'),
          ];
          const told = await c.look(file);
          assert.deepEqual(counts(told), { askChanged: 1, here: 1 });
          assert.equal(
            told!.found!.askChanged!.lines[0]!.stands!.amount,
            '-10000',
          );
          const done = await c.bring(file, {
            fileName: 'two.csv',
            says: { changed: 'changed' },
          });
          assert.equal(done.said, 'done');
          assert.deepEqual(await c.stand(), [
            '2026-05-02 -110.00 Hotel',
            '2026-05-03 -0.50 q',
          ]);
          const [first] = (
            await w.rows<{ row_id: string; statement: string }>(
              who,
              c.id,
              'bank_source_statements',
            )
          ).filter(({ statement }) => statement === 'one.csv');
          const back = (importId: unknown) =>
            w.step(who, 'statement', c.id, {
              act: 'takeBack',
              importId,
              reason: 'wrong file',
            });
          // The first one's line is replaced: the later file goes first.
          assert.equal(
            (await back(first!.row_id)).said,
            'bank.importReplacedSince: two.csv',
          );
          assert.equal((await back(done.made!.importId)).said, 'done');
          assert.deepEqual(await c.stand(), [
            '2026-05-02 -100.00 Hotel',
            '2026-05-03 -0.50 q',
          ]);
          assert.equal(
            (await back(done.made!.importId)).said,
            'bank.importTakenBack',
          );
          assert.equal((await back(first!.row_id)).said, 'done');
          assert.deepEqual(await c.stand(), []);
          // And the same file may come again.
          assert.equal(
            (await c.bring([line(May(2), -10000, 'Hotel', 'H7')])).said,
            'done',
          );
        },
      );

      await t.test(
        'a line the file does not show any more is named: moved, gone, or it stays',
        async () => {
          const c = await fresh();
          await c.bring([
            line(May(1), -1, 'x'),
            line(May(4), -8000, 'FUEL'),
            line(May(4), -300, 'Hold'),
            line(May(4), -9, 'Kept'),
            line(May(8), -1, 'y'),
          ]);
          const file = [
            line(May(1), -1, 'x'),
            line(May(5), -8000, 'FUEL'),
            line(May(8), -1, 'y'),
          ];
          const told = await c.look(file);
          assert.deepEqual(counts(told), {
            askChanged: 1,
            askMissing: 2,
            here: 2,
          });
          const kept = told!.found!.askMissing!.lines.find(
            ({ words }) => words === 'Kept',
          ) as unknown as { lineId: string };
          const { said, made } = await c.bring(file, {
            says: {
              changed: 'changed',
              missing: 'gone',
              missingBut: [kept.lineId],
            },
          });
          assert.equal(said, 'done');
          assert.deepEqual(await c.stand(), [
            '2026-05-01 -0.01 x',
            '2026-05-04 -0.09 Kept',
            '2026-05-05 -80.00 FUEL',
            '2026-05-08 -0.01 y',
          ]);
          // Taken back, the one that moved and the one that went stand as before.
          assert.equal(
            (
              await w.step(who, 'statement', c.id, {
                act: 'takeBack',
                importId: made!.importId,
                reason: 'no',
              })
            ).said,
            'done',
          );
          assert.equal((await c.stand()).length, 5);
        },
      );

      await t.test(
        'after a file is taken back, a later one that showed its lines can bring them',
        async () => {
          const c = await fresh();
          const a = [
            line(May(1), -100, 'a'),
            line(May(5), -200, 'b'),
            line(May(10), -300, 'c'),
          ];
          const b = [
            line(May(3), -50, 'd'),
            line(May(5), -200, 'b'),
            line(May(10), -300, 'c'),
            line(May(15), -400, 'e'),
          ];
          const first = await c.bring(a, { fileName: 'a.csv' });
          await c.bring(b, { fileName: 'b.csv', says: { again: 'same' } });
          const told = (await w.review(who, c.id, {
            importId: first.made!.importId,
          })) as unknown as { again: string[] };
          assert.deepEqual(told.again, ['b.csv']);
          await w.step(who, 'statement', c.id, {
            act: 'takeBack',
            importId: first.made!.importId,
            reason: 'wrong',
          });
          const again = await c.bring(b, { fileName: 'b.csv' });
          assert.deepEqual(
            [again.said, counts(again.told)],
            ['done', { here: 2, new: 2 }],
          );
          assert.equal((await c.stand()).length, 4);
        },
      );

      await t.test(
        'taking a file back never puts a line there twice: the later file that brought it goes first',
        async () => {
          const back = (company: string, importId: unknown) =>
            w.step(who, 'statement', company, {
              act: 'takeBack',
              importId,
              reason: 'wrong file',
            });
          const told = async (company: string, importId: unknown) =>
            (await w.review(who, company, { importId })) as unknown as {
              cameAgain: string | null;
            };
          // The wrong file does not show FUEL, and it is said to be gone. The right one brings it.
          const c = await fresh();
          await c.bring([
            line(May(1), -1, 'x'),
            line(May(4), -8000, 'FUEL'),
            line(May(10), -1, 'y'),
          ]);
          const edges = [line(May(1), -1, 'x'), line(May(10), -1, 'y')];
          const wrong = await c.bring([...edges, line(May(5), -300, 'Hat')], {
            fileName: 'wrong.csv',
            says: { missing: 'gone' },
          });
          assert.equal(wrong.said, 'done');
          assert.equal(
            (await told(c.id, wrong.made!.importId)).cameAgain,
            null,
          );
          const right = [...edges, line(May(4), -8000, 'Fuel 7')];
          const came = await c.bring(right, {
            fileName: 'right.csv',
            says: { missing: 'stays' },
          });
          assert.equal(came.said, 'done');
          assert.equal(
            (await told(c.id, wrong.made!.importId)).cameAgain,
            'right.csv',
          );
          assert.equal(
            (await back(c.id, wrong.made!.importId)).said,
            'bank.importCameAgain: right.csv',
          );
          const fuel = async () =>
            (await c.stand()).filter((one) => one.includes('-80.00')).length;
          assert.equal(await fuel(), 1);
          // In the order it says, nothing is lost and nothing stands twice.
          assert.equal((await back(c.id, came.made!.importId)).said, 'done');
          assert.equal((await back(c.id, wrong.made!.importId)).said, 'done');
          assert.equal(await fuel(), 1);
          assert.equal(
            (await c.bring(right, { says: { again: 'same' } })).said,
            'bank.nothingNew',
          );

          // It changed from 100.00 to 110.00, and an older file brings 100.00 again as another line.
          const d = await fresh();
          await d.bring([line(May(2), -10000, 'Hotel', 'H7')]);
          const changed = await d.bring([line(May(2), -11000, 'Hotel', 'H7')], {
            fileName: 'changed.csv',
            says: { changed: 'changed' },
          });
          const older = await d.bring([line(May(2), -10000, 'Hotel', 'H7')], {
            fileName: 'older.csv',
            says: { changed: 'other' },
          });
          assert.deepEqual([changed.said, older.said], ['done', 'done']);
          assert.equal(
            (await back(d.id, changed.made!.importId)).said,
            'bank.importCameAgain: older.csv',
          );
          // Also where that later line was changed since: what stands for it is that line.
          const g = await fresh();
          const ends = [line(May(1), -1, 'x'), line(May(9), -1, 'y')];
          await g.bring([...ends, line(May(4), -8000, 'FUEL')]);
          const no = await g.bring([...ends, line(May(5), -2, 'z')], {
            says: { missing: 'gone' },
          });
          await g.bring([line(May(4), -8000, 'FUEL', 'F9')], {
            fileName: 'yes.csv',
          });
          const more = await g.bring([line(May(4), -8500, 'FUEL', 'F9')], {
            fileName: 'more.csv',
            says: { changed: 'changed' },
          });
          assert.equal(more.said, 'done');
          assert.equal(
            (await back(g.id, no.made!.importId)).said,
            'bank.importCameAgain: yes.csv',
          );

          // The bank's own number on another day is that line too.
          const n = await fresh();
          await n.bring([
            line(May(1), -1, 'x'),
            line(May(4), -8000, 'FUEL', 'F4'),
            line(May(9), -1, 'y'),
          ]);
          const without = await n.bring(
            [
              line(May(1), -1, 'x'),
              line(May(9), -1, 'y'),
              line(May(3), -2, 'z'),
            ],
            { says: { missing: 'gone' } },
          );
          const moved = await n.bring([line(May(6), -8000, 'FUEL', 'F4')], {
            fileName: 'moved.csv',
          });
          assert.deepEqual([without.said, moved.said], ['done', 'done']);
          assert.equal(
            (await back(n.id, without.made!.importId)).said,
            'bank.importCameAgain: moved.csv',
          );
        },
      );

      await t.test(
        'the balances of a file have to agree with its lines, also with those that stand',
        async () => {
          const c = await fresh();
          const file = [line(May(1), 124000, 'in')];
          const read = {
            way: 'read',
            openingBalance: 0,
            closingBalance: 125000,
          };
          assert.deepEqual(await c.look(file, read), {
            refused: 'bank.statementDoesNotAddUp',
            detail: '1000',
          });
          assert.equal(
            (await c.bring(file, read)).said,
            'bank.statementDoesNotAddUp: 1000',
          );
          assert.equal(
            (await c.look(file, { way: 'read' }))!.refused,
            'bank.balancesRequired',
          );
          assert.equal(
            (await c.bring(file, { ...read, closingBalance: 124000 })).said,
            'done',
          );
        },
      );

      await t.test(
        'two people bring one file at once: it comes in once',
        async () => {
          const c = await fresh();
          const args = c.args([
            line(May(1), -100, 'a'),
            line(May(2), -100, 'b'),
          ]);
          const other = await w.person([RECONCILE]);
          const [one, two] = await Promise.all([
            w.review(who, c.id, args),
            w.review(other, c.id, args),
          ]);
          assert.equal(one!.expectedPlan, two!.expectedPlan);
          const yes = (person: string) =>
            w.step(person, 'statement', c.id, {
              ...args,
              act: 'bringIn',
              expectedPlan: one!.expectedPlan,
            });
          const said = (await Promise.all([yes(who), yes(other)]))
            .map((x) => x.said)
            .sort();
          assert.deepEqual(said, ['bank.linesChanged', 'done']);
          assert.equal((await c.stand()).length, 2);
        },
      );

      await t.test(
        'a file of an account that owes comes with both balances, or with the word that it prints none',
        async () => {
          const { id, account } = await books();
          const card = account['2100']!;
          await w.step(who, 'statement', id, {
            act: 'nameAccount',
            bankAccountId: card,
            takes: 'yes',
          });
          const file = (more: Readonly<Record<string, unknown>>) =>
            w.bringIn(
              who,
              id,
              w.came([line(May(2), -231040, 'Tyres')], {
                bankAccountId: card,
                ...more,
              }),
            );
          assert.equal((await file({})).said, 'bank.balancesRequired');
          assert.equal(
            (await file({ closingBalance: -231040 })).said,
            'bank.balancesRequired',
          );
          assert.equal(
            (await file({ openingBalance: 0, closingBalance: -229040 })).said,
            'bank.statementDoesNotAddUp: 2000',
          );
          assert.deepEqual(await w.standing(who, id), []);
          // It is an answer, and never one beside a balance.
          assert.equal(
            (await file({ noBalances: true, openingBalance: 0 })).said,
            'ledger.invalidOperation',
          );
          assert.equal((await file({ noBalances: true })).said, 'done');
          assert.equal((await w.standing(who, id)).length, 1);
        },
      );

      await t.test(
        'an account of what is owed takes lines once the company says so; another company sees nothing',
        async () => {
          const { id, account } = await books();
          const card = account['2100']!;
          const args = w.came(
            [line(May(2), -231040, 'Tyres'), line(May(9), 100000, 'Paid')],
            { bankAccountId: card, openingBalance: 0, closingBalance: -131040 },
          );
          assert.equal(
            (await w.review(who, id, args))!.refused,
            'bank.accountNotBank',
          );
          const name = (person: string, company: string, takes: string) =>
            w.step(person, 'statement', company, {
              act: 'nameAccount',
              bankAccountId: card,
              takes,
            });
          const elsewhere = await books();
          assert.equal(
            (await name(who, elsewhere.id, 'yes')).said,
            'bank.accountHasNoLines',
          );
          const there = await w.person([RECONCILE], elsewhere.id);
          assert.equal(
            (await name(there, id, 'yes')).said,
            'ledger.unavailable',
          );
          assert.equal((await name(who, id, 'yes')).said, 'done');
          assert.equal((await w.bringIn(who, id, args)).said, 'done');
          assert.equal((await w.standing(who, id)).length, 2);
          assert.deepEqual(await w.standing(who, elsewhere.id), []);
          await assert.rejects(w.standing(there, id), /ledger\.unavailable/u);
          assert.equal(await w.review(there, id, args), null);
          // It takes no more, and what came stays.
          assert.equal((await name(who, id, 'no')).said, 'done');
          assert.equal(
            (await w.review(who, id, { ...args, fileSha256: '0'.repeat(64) }))!
              .refused,
            'bank.accountTakesNoLines',
          );
          assert.equal((await w.standing(who, id)).length, 2);
        },
      );
    });
  },
);
