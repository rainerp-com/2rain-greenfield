// postgres-suite: postgres-883 (estimate 400 s)
/**
 * EXCEL-IN-1, the "done when": 5,000 rows of a workbook with 37 wrong ones go
 * into a type a company made; the program is stopped in the middle, more than
 * once, and nothing stands twice; one press takes all of it back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  LANTERN,
  of,
  sheet,
  withFileJobs,
} from '../helpers/file-jobs-world.js';
import { said } from '../helpers/file-import-world.js';
import { mortalPool } from '../helpers/mortal-pool.js';
import type { Cell } from '../helpers/workbook.js';

/** Fewer only while somebody works on this file. */
const ROWS = Number(process.env.FILE_JOB_ROWS ?? 5_000);
const LIST = 'custom_lantern';
const column = (name: string) =>
  physicalNameFor('column', of(LANTERN, 'field', name));

test('five thousand rows, 37 of them wrong, a program that dies, and one way back', async (t) => {
  await withFileJobs(async (w) => {
    const { bulkJobs } = w.f.app.runtime;
    const pool = bulkJobs!['pool'];
    const rows = Array.from({ length: ROWS }, (_, at): Cell[] => [
      `L-${String(at + 1)}`,
      `Lantern ${String(at + 1)}`,
      { n: String(46000 + (at % 300)), format: 'dd/mm/yyyy' },
      { n: `${String(at + 1)}.25` },
    ]);
    // Spread over the file: 13 without a name, 12 with an error for a price, 12
    // with the code of the row 100 before.
    const step = Math.floor(ROWS / 38);
    const wrong = Array.from({ length: 37 }, (_, at) => (at + 1) * step);
    for (const [at, row] of wrong.entries())
      if (at % 3 === 0) rows[row]![1] = null;
      else if (at % 3 === 1) rows[row]![3] = { e: '#REF!' };
      else rows[row]![0] = rows[row - 1]![0]!;
    const good = rows.filter((_, at) => !wrong.includes(at));
    // In hundredths, so that nothing is rounded.
    const cents = rows.reduce(
      (sum, _, at) => sum + (wrong.includes(at) ? 0 : (at + 1) * 100 + 25),
      0,
    );
    const live = async () =>
      (await w.live(LANTERN)).map((row) => ({
        code: String(row[column('code')]),
        cents: Math.round(Number(row[column('price')]) * 100),
      }));
    const review = await w.review(
      LIST,
      sheet([['Code', 'Name', 'Lit on', 'Price'], ...rows]),
      { 'currency-4': 'CAD' },
    );

    await t.test(
      'the 37 are named by row, column and reason, and nothing is saved',
      async () => {
        const words = said(review.html);
        assert.match(
          words,
          new RegExp(
            `${good.length.toLocaleString('en-US')} of ${ROWS.toLocaleString('en-US')} can be saved`,
            'u',
          ),
        );
        const { text } = w.givenBack(review.html);
        const lines = text.trim().split('\r\n').slice(1);
        assert.equal(lines.length, 37);
        for (const [at, row] of wrong.entries()) {
          const place = String(row + 2);
          assert.match(
            words,
            new RegExp(
              ` ${place} ${
                [
                  'Name: This value is required',
                  'Price: The spreadsheet shows an error here \\(#REF!\\)',
                  `Code: Row ${String(row + 1)} has “L-${String(row)}” too`,
                ][at % 3]!
              }`,
              'u',
            ),
          );
        }
        assert.deepEqual(await live(), []);
      },
    );

    await t.test(
      'stopped at every kind of moment, nothing stands twice',
      async () => {
        const job = review.jobId;
        const as = <T>(run: (view: never) => Promise<T>) =>
          w.f.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            run as never,
          ) as Promise<T>;
        await as((view) =>
          bulkJobs!.begin(view, w.f.scope, job, crypto.randomUUID()),
        );
        const advance = (milliseconds: number) =>
          as((view) => bulkJobs!.advance(view, w.f.scope, job, milliseconds));
        const commit = (_: number, text: string, marked: boolean) =>
          marked && /^\s*COMMIT/iu.test(text);
        for (const [name, dies, answered] of [
          [
            'a piece was taken',
            (_: number, x: string) => x.includes('bulk_job_take'),
            true,
          ],
          ['among the first rows', (n: number) => n === 90, false],
          ['later in a piece', (n: number) => n === 700, true],
          [
            'before the rows are told where they came from',
            (_: number, x: string) => x.includes('record_file_import'),
            false,
          ],
          [
            'before they are marked',
            (_: number, x: string) => x.includes('bulk_job_mark'),
            false,
          ],
          ['before they are kept', commit, false],
          ['kept, without an answer', commit, true],
        ] as const) {
          const { life, end } = mortalPool(pool, dies, answered);
          await assert.rejects(advance(60_000), name);
          assert.ok(life.dead, `it died: ${name}`);
          await end();
          const { done } = await as((view) =>
            bulkJobs!.look(view, w.f.scope, job),
          );
          assert.equal(
            (await live()).length,
            done,
            `kept and counted are one: ${name}`,
          );
        }
        const last = await advance(600_000);
        assert.deepEqual(
          [last.state, last.done, last.failed],
          ['done', good.length, 0],
        );
        const now = await live();
        assert.equal(now.length, good.length);
        assert.equal(new Set(now.map(({ code }) => code)).size, good.length);
        assert.equal(
          now.reduce((sum, one) => sum + one.cents, 0),
          cents,
        );
      },
    );

    await t.test('one press takes all of it back', async () => {
      const undo = await w.postForm(LIST, {
        importAction: 'takeBack',
        importId: review.jobId,
      });
      const done = await w.settle(LIST, await w.pressJob(LIST, undo, 'begin'));
      assert.match(
        said(done.html),
        new RegExp(
          `Taken back: ${good.length.toLocaleString('en-US')}\\. Stay: 0\\.`,
          'u',
        ),
      );
      assert.deepEqual(await live(), []);
    });
  });
});
