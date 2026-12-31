// postgres-suite: postgres-853 (estimate 120 s)
/**
 * EXCEL-IN-1: a workbook of rows becomes records of a type a company made, as a
 * job: all of it is checked and shown, one yes, and one press takes it back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  LANTERN,
  of,
  sheet,
  STOPS,
  VOYAGE,
  withFileJobs,
  type JobWorld,
} from '../helpers/file-jobs-world.js';
import { said } from '../helpers/file-import-world.js';
import { workbook, type Cell } from '../helpers/workbook.js';

const HEAD: Cell[] = ['Code', 'Name', 'Lit on', 'Price', 'Share', 'Maker'];
const CAD = { 'currency-4': 'CAD' };
const column = (entity: string, name: string) =>
  physicalNameFor('column', of(entity, 'field', name));
const lanterns = async (w: JobWorld) =>
  (await w.live(LANTERN))
    .map((row) => ({
      code: String(row[column(LANTERN, 'code')]),
      name: String(row[column(LANTERN, 'name')]),
      price: row[column(LANTERN, 'price')],
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

test('a workbook goes in as a job, comes out again in one press, and is never in twice', async (t) => {
  await withFileJobs(async (w) => {
    const row = (n: number): Cell[] => [
      `L-${String(n).padStart(4, '0')}`,
      `Lantern ${String(n)}`,
      { n: String(46000 + n), format: 'dd/mm/yyyy' },
      { n: `${String(n)}.5`, format: '0.00' },
      null,
      null,
    ];
    const rows = Array.from({ length: 130 }, (_, at) => row(at + 1));
    rows[6]![1] = null;
    rows[40]![3] = { e: '#N/A' };
    rows[120]![0] = 'L-0002';
    const file = sheet([['Stock of lanterns'], HEAD, ...rows]);

    let jobId = '';
    await t.test(
      'everything is checked and shown, and nothing is saved',
      async () => {
        const page = await w.review('custom_lantern', file, CAD);
        const words = said(page.html);
        assert.match(words, /127 of 130 can be saved/u);
        assert.match(words, /Row 2 names the columns/u);
        assert.match(words, /9 Name: This value is required/u);
        assert.match(
          words,
          /43 Price: The spreadsheet shows an error here \(#N\/A\)/u,
        );
        assert.match(words, /123 Code: Row 4 has “L-0002” too/u);
        // 1.5 to 130.5 without rows 7, 41 and 121.
        assert.match(words, /Price 8,409\.50 CAD/u);
        assert.deepEqual(await lanterns(w), []);
        jobId = page.jobId;
        const back = w.givenBack(page.html);
        assert.equal(back.name, 'lanterns - to correct.csv');
        assert.equal(back.text.trim().split('\r\n').length, 4);
        const [first, second] = await Promise.all([
          w.pressJob('custom_lantern', page, 'begin'),
          w.pressJob('custom_lantern', page, 'begin'),
        ]);
        await w.settle('custom_lantern', second);
        const done = await w.settle('custom_lantern', first);
        assert.match(said(done.html), /Saved: 127\. Not saved: 3\./u);
        const all = await lanterns(w);
        assert.equal(all.length, 127);
        assert.deepEqual(all[0], {
          code: 'L-0001',
          name: 'Lantern 1',
          price: '1.50',
        });
      },
    );

    await t.test('the same file again: it was read before', async () => {
      const page = await w.review('custom_lantern', file, CAD);
      assert.match(said(page.html), /In already, not added again 127 records/u);
      assert.doesNotMatch(page.html, /name="press" value="begin"/u);
    });

    await t.test(
      'one press takes it back; what somebody changed since stays',
      async () => {
        const start = await w.get(w.importPath('custom_lantern'));
        assert.match(said(start.html), /lanterns\.xlsx .*127/u);
        const [first] = await w.live(LANTERN);
        const id = String(first!.record_id);
        const changed = await w.f.invoke('custom_lantern_update', {
          recordId: id,
          expectedRevision: Number(first!.revision),
          patch: { [of(LANTERN, 'field', 'name')]: 'By hand' },
        });
        assert.equal(changed.outcome, 'succeeded');
        const undo = await w.postForm('custom_lantern', {
          importAction: 'takeBack',
          importId: jobId,
        });
        assert.match(
          said(undo.html),
          /Take “lanterns\.xlsx” back: 127 records/u,
        );
        assert.match(said(undo.html), /can be brought back/u);
        const done = await w.settle(
          'custom_lantern',
          await w.pressJob('custom_lantern', undo, 'begin'),
        );
        assert.match(said(done.html), /Taken back: 126\. Stay: 1\./u);
        assert.match(said(done.html), /It was changed after the import/u);
        assert.deepEqual(
          (await lanterns(w)).map(({ name }) => name),
          ['By hand'],
        );
      },
    );

    await t.test(
      'after that the same file says that they went, and makes them anew',
      async () => {
        const page = await w.review('custom_lantern', file, CAD);
        assert.match(
          said(page.html),
          /126 records of this file came in before and went when that import was taken back/u,
        );
        assert.match(page.html, /name="press" value="begin"/u);
        const done = await w.settle(
          'custom_lantern',
          await w.pressJob('custom_lantern', page, 'begin'),
        );
        assert.match(said(done.html), /Saved: 126/u);
        assert.equal((await lanterns(w)).length, 127);
      },
    );
  });
});

test('records with their lines from rows that share a number', async () => {
  await withFileJobs(async (w) => {
    const file = [
      {
        name: 'Voyages',
        rows: [
          ['Number', 'Captain', 'Harbour', 'Fee'],
          ['V-1', 'Ada Example', 'Northpoint', { n: '12.5' }],
          ['V-2', 'Bo Example', 'Eastbay', { n: '3' }],
          ['V-1', null, 'Southend', { n: '7.5' }],
          ['V-3', 'Cy Example', 'Westpier', 'free'],
          ['V-3', 'Cy Example', 'Eastbay', { n: '1' }],
        ] as Cell[][],
      },
    ];
    const read = await w.upload(
      'custom_voyage',
      workbook(file),
      'voyages.xlsx',
    );
    const columns = w.columnsOf(read.html);
    // The rows of V-1 stand apart: whether they are one voyage is asked.
    const asked = await w.settle(
      'custom_voyage',
      await w.postForm('custom_voyage', { ...columns, 'currency-4': 'CAD' }),
    );
    assert.match(
      said(asked.html),
      /1 record may be there twice .+? V-1 2, 4 The rows stand apart/u,
    );
    const page = await w.settle(
      'custom_voyage',
      await w.postForm('custom_voyage', {
        ...w.columnsOf(asked.html),
        'currency-4': 'CAD',
        joined: 'one',
      }),
    );
    assert.match(said(page.html), /New 2 records with 3 lines/u);
    assert.match(said(page.html), /Row 5, Fee: "free" is not a number/u);
    const done = await w.settle(
      'custom_voyage',
      await w.pressJob('custom_voyage', page, 'begin'),
    );
    assert.match(said(done.html), /Saved: 2\. Not saved: 1\./u);
    assert.equal((await w.live(VOYAGE)).length, 2);
    assert.equal((await w.live(STOPS)).length, 3);
    const undo = await w.pressJob('custom_voyage', done, 'undo');
    const back = await w.settle(
      'custom_voyage',
      await w.pressJob('custom_voyage', undo, 'begin'),
    );
    assert.match(said(back.html), /Taken back: 2\. Stay: 0\./u);
    assert.equal((await w.live(STOPS)).length, 0);
  });
});
