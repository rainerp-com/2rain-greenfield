// postgres-suite: postgres-805 (estimate 119 s)
/**
 * EXCEL-IN-1: what a company says of its rows, and what a person says of a file:
 * names that become records, rows that change what is there, columns that read
 * two ways, sheets, rows that are the same, a design that changes on the way.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  jobRelease,
  LANTERN,
  lanternPage,
  MAKER,
  of,
  sheet,
  voyagePage,
  withFileJobs,
} from '../helpers/file-jobs-world.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { NS } from '../helpers/change-history-fixture.js';
import { PARTY, said } from '../helpers/file-import-world.js';
import { workbook, type Cell } from '../helpers/workbook.js';

const LIST = 'custom_lantern';
const HEAD: Cell[] = ['Code', 'Name', 'Price', 'Maker'];
const CAD = { 'currency-3': 'CAD' };
const column = (entity: string, name: string) =>
  physicalNameFor('column', of(entity, 'field', name));

test('what a company says of its rows, and a person of a file', async (t) => {
  await withFileJobs(
    async (w) => {
      const lanterns = async (mark: string) =>
        (await w.live(LANTERN))
          .map((row) => ({
            id: String(row.record_id),
            revision: Number(row.revision),
            code: String(row[column(LANTERN, 'code')]),
            name: String(row[column(LANTERN, 'name')]),
            price: row[column(LANTERN, 'price')],
            share: row[column(LANTERN, 'share')],
            maker:
              row[
                physicalNameFor(
                  'column',
                  of(LANTERN, 'relation', 'maker') + '/target-record-id',
                )
              ],
          }))
          .filter(({ code }) => code.startsWith(mark))
          .sort((a, b) => a.code.localeCompare(b.code));
      const makers = async () =>
        (await w.live(MAKER)).map((row) => ({
          id: String(row.record_id),
          name: String(row[column(MAKER, 'name')]),
        }));
      const addMaker = async (name: string, code: string | null = null) => {
        const recordId = randomUUID();
        const made = await w.f.invoke(
          'custom_lantern_maker_create',
          {
            recordId,
            legalEntityId: w.f.scope,
            values: {
              [of(MAKER, 'field', 'name')]: name,
              [of(MAKER, 'field', 'short_code')]: code,
            },
          },
          randomUUID(),
          'manager',
        );
        assert.equal(made.outcome, 'succeeded');
        return recordId;
      };

      await t.test(
        'a link by name or code; two that fit are not chosen between; one that is missing is made once, and goes again',
        async () => {
          const bright = await addMaker('Bright Works', 'BW');
          await addMaker('Twin Lamps');
          await addMaker('Twin Lamps');
          const rows: Cell[][] = [
            ['A-1', 'By name', { n: '1' }, 'Bright Works'],
            ['A-2', 'By code', { n: '2' }, 'BW'],
            ['A-3', 'Two fit', { n: '3' }, 'Twin Lamps'],
            ['A-4', 'New', { n: '4' }, 'Glow House'],
            ['A-5', 'New too', { n: '5' }, 'glow  house'],
          ];
          const page = await w.review(LIST, sheet([HEAD, ...rows]), CAD);
          const words = said(page.html);
          assert.match(words, /New 4 records/u);
          assert.match(words, /New because a row names it: Maker 1 record/u);
          assert.match(
            words,
            /4 Maker: More than one Maker is called "Twin Lamps"/u,
          );
          assert.equal((await makers()).length, 3, 'a check made a maker');
          const done = await w.settle(
            LIST,
            await w.pressJob(LIST, page, 'begin'),
          );
          assert.match(said(done.html), /Saved: 4\. Not saved: 1\./u);
          const made = (await makers()).filter(({ name }) =>
            /glow/iu.test(name),
          );
          assert.equal(made.length, 1);
          assert.deepEqual(
            (await lanterns('A-')).map(({ maker }) => maker),
            [bright, bright, made[0]!.id, made[0]!.id],
          );
          const undo = await w.settle(
            LIST,
            await w.pressJob(
              LIST,
              await w.pressJob(LIST, done, 'undo'),
              'begin',
            ),
          );
          assert.match(said(undo.html), /Taken back: 4\. Stay: 0\./u);
          assert.deepEqual(
            (await makers()).map(({ name }) => name).sort(),
            ['Bright Works', 'Twin Lamps', 'Twin Lamps'],
            'the maker that only these rows named',
          );
        },
      );

      await t.test(
        'rows that change what is there: read first, and put back in one press but for what somebody changed since',
        async () => {
          const first = await w.settle(
            LIST,
            await w.pressJob(
              LIST,
              await w.review(
                LIST,
                sheet([
                  HEAD,
                  ['B-1', 'One', { n: '10' }, null],
                  ['B-2', 'Two', { n: '20' }, null],
                  ['B-3', 'Three', { n: '30' }, null],
                ]),
                CAD,
              ),
              'begin',
            ),
          );
          assert.match(said(first.html), /Saved: 3\./u);
          const page = await w.review(
            LIST,
            sheet([
              HEAD,
              ['B-1', 'One', { n: '11.5' }, null],
              ['B-2', 'Two more', { n: '20' }, null],
              ['B-3', 'Three', { n: '30' }, null],
              ['B-4', 'Four', { n: '40' }, null],
            ]),
            CAD,
          );
          const words = said(page.html);
          assert.match(words, /New 1 record /u);
          assert.match(words, /Change 2 records/u);
          assert.match(words, /In already, not added again 1 record/u);
          assert.match(words, /Price 10\.00 Price 11\.50/u);
          const done = await w.settle(
            LIST,
            await w.pressJob(LIST, page, 'begin'),
          );
          assert.match(said(done.html), /Saved: 3\./u);
          const after = await lanterns('B-');
          assert.deepEqual(
            after.map(({ name, price }) => [name, Number(price)]),
            [
              ['One', 11.5],
              ['Two more', 20],
              ['Three', 30],
              ['Four', 40],
            ],
          );
          const touched = await w.f.invoke('custom_lantern_update', {
            recordId: after[1]!.id,
            expectedRevision: after[1]!.revision,
            patch: { [of(LANTERN, 'field', 'name')]: 'By hand' },
          });
          assert.equal(touched.outcome, 'succeeded');
          const undo = await w.settle(
            LIST,
            await w.pressJob(
              LIST,
              await w.pressJob(LIST, done, 'undo'),
              'begin',
            ),
          );
          assert.match(said(undo.html), /Taken back: 2\. Stay: 1\./u);
          assert.match(said(undo.html), /It was changed after the import/u);
          assert.deepEqual(
            (await lanterns('B-')).map(({ name, price }) => [
              name,
              Number(price),
            ]),
            [
              ['One', 10],
              ['By hand', 20],
              ['Three', 30],
            ],
          );
        },
      );

      await t.test(
        'the sheet, the row of names, and one question for a column',
        async () => {
          const read = await w.upload(
            LIST,
            workbook([
              { name: 'Read me', rows: [['Nothing'], ['here']] },
              {
                name: 'Prices',
                rows: [
                  ['Lanterns in May'],
                  ['Code', 'Name', 'Price', 'Share'],
                  ['C-1', 'One', '1,234', { n: '0.05', format: '0%' }],
                  ['C-2', 'Two', '2,500', { n: '0.125', format: '0.0%' }],
                ],
              },
            ]),
          );
          assert.match(read.html, /<option value="1" selected>Read me/u);
          const sheets = {
            importAction: 'match',
            importJob: /name="importJob" value="([^"]+)"/u.exec(read.html)![1]!,
            fileName: 'lanterns.xlsx',
            sheetBefore: '1',
            sheet: '2',
            headerRow: '1',
          };
          const prices = await w.postForm(LIST, sheets);
          assert.match(prices.html, /name="headerRow"[^>]* value="2"/u);
          // Another row of names is the person's to choose, and said when wrong.
          const wrong = await w.postForm(LIST, {
            ...sheets,
            sheetBefore: '2',
            headerRow: '9',
          });
          assert.match(said(wrong.html), /Row 9 of “Prices” names no column/u);
          const columns = { ...w.columnsOf(prices.html), ...CAD };
          const asked = await w.postForm(LIST, columns);
          assert.match(
            said(asked.html),
            /“1,234” stands there as text and can be read two ways/u,
          );
          assert.match(said(asked.html), /“5%” is a percentage/u);
          const page = await w.settle(
            LIST,
            await w.postForm(LIST, {
              ...columns,
              'numbers-3': 'dot',
              'percent-4': 'fraction',
            }),
          );
          assert.match(said(page.html), /New 2 records/u);
          const done = await w.settle(
            LIST,
            await w.pressJob(LIST, page, 'begin'),
          );
          assert.match(said(done.html), /Saved: 2\./u);
          assert.deepEqual(
            (await lanterns('C-')).map(({ price, share }) => [
              Number(price),
              Number(share),
            ]),
            [
              [1234, 0.05],
              [2500, 0.125],
            ],
          );
        },
      );

      await t.test(
        'a CSV of more rows than one transaction holds is a job too, and customers get their role',
        async () => {
          const text =
            'Party number,Name\n' +
            Array.from(
              { length: 130 },
              (_, at) => `Q-${String(at + 1)},Quay ${String(at + 1)}`,
            ).join('\n') +
            '\nQ-7,Quay 7\n';
          const parties = async () =>
            (await w.live(PARTY)).filter((row) =>
              Object.values(row).some((value) => /^Quay /u.test(String(value))),
            ).length;
          const read = await w.upload('party', Buffer.from(text), 'quays.csv');
          const columns = {
            ...w.columnsOf(read.html),
            [`kind:${NS}:option.customer`]: 'yes',
          };
          const page = await w.settle(
            'party',
            await w.postForm('party', columns),
          );
          assert.match(said(page.html), /New 130 records/u);
          assert.match(
            said(page.html),
            /132 Party number: Row 8 has “Q-7” too/u,
          );
          const done = await w.settle(
            'party',
            await w.pressJob('party', page, 'begin'),
          );
          assert.match(said(done.html), /Saved: 130\. Not saved: 1\./u);
          assert.equal(await parties(), 130);
          const roles = async () =>
            (await w.live(`${NS}:entity.party_role`)).length;
          const with_ = await roles();
          const undo = await w.settle(
            'party',
            await w.pressJob(
              'party',
              await w.pressJob('party', done, 'undo'),
              'begin',
            ),
          );
          assert.match(said(undo.html), /Taken back: 130\. Stay: 0\./u);
          assert.equal(await parties(), 0);
          assert.equal(await roles(), with_ - 130);
        },
      );

      await t.test('a file above 16 MB is told in words', async () => {
        const page = await w.upload(LIST, Buffer.alloc(17 * 1024 * 1024, 'a'));
        assert.equal(page.status, 413);
        assert.match(
          said(page.html),
          /The file is larger than 16 MB\. Split it/u,
        );
      });

      await t.test(
        'rows that are the same in every cell are asked about',
        async () => {
          const list = 'custom_lantern_maker';
          const names = sheet([['Name'], ['Fen'], ['Moor'], ['Fen'], ['Fen']]);
          const read = await w.upload(list, workbook(names));
          const columns = w.columnsOf(read.html);
          const asked = await w.postForm(list, columns);
          assert.match(said(asked.html), /rows 2, 4, 5/u);
          for (const [repeats, words] of [
            ['one', /New 2 records .*row 4, the same as row 2; row 5/u],
            ['each', /New 4 records/u],
          ] as const)
            assert.match(
              said(
                (
                  await w.settle(
                    list,
                    await w.postForm(list, { ...columns, repeats }),
                  )
                ).html,
              ),
              words,
            );
        },
      );

      await t.test(
        'the design changes on the way: it waits, and the rest is read and checked anew',
        async () => {
          const jobs = w.f.app.runtime.bulkJobs!;
          const as = <T>(run: (view: RequestRuntimeView) => Promise<T>) =>
            w.f.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              run as never,
            ) as Promise<T>;
          // Only the test does a piece here, not the worker of the application.
          const advance = jobs.advance.bind(jobs);
          jobs.advance = (view, company, jobId) =>
            jobs.look(view, company, jobId);
          try {
            const text = Array.from({ length: 120 }, (_, at): Cell[] => [
              `E-${String(at + 1)}`,
              'Late',
              { n: '1' },
              null,
            ]);
            const read = await w.upload(LIST, workbook(sheet([HEAD, ...text])));
            const page = await w.postForm(LIST, {
              ...w.columnsOf(read.html),
              ...CAD,
            });
            const jobId = /importJob=([0-9a-f-]{36})/u.exec(page.html)![1]!;
            for (let state = 'gathering'; state === 'gathering';)
              ({ state } = await as((view) =>
                advance(view, w.f.scope, jobId, 2_000),
              ));
            await as((view) =>
              jobs.begin(view, w.f.scope, jobId, randomUUID()),
            );
            const first = await as((view) =>
              advance(view, w.f.scope, jobId, 1),
            );
            assert.ok(first.done > 0 && first.done < 120, String(first.done));
            // As if another release said something else of the type.
            await w.f.pool.query(
              'ALTER TABLE platform.bulk_jobs DISABLE TRIGGER USER',
            );
            await w.f.pool.query(
              'UPDATE platform.bulk_jobs SET contract = $2 WHERE job_id = $1',
              [jobId, '0'.repeat(64)],
            );
            await w.f.pool.query(
              'ALTER TABLE platform.bulk_jobs ENABLE TRIGGER USER',
            );
            const waits = await as((view) =>
              advance(view, w.f.scope, jobId, 5_000),
            );
            assert.deepEqual(
              [waits.state, waits.why, waits.done],
              ['paused', 'changed', first.done],
            );
            const stuck = await w.look(LIST, jobId);
            assert.match(said(stuck.html), /Go on with the rest/u);
            jobs.advance = advance;
            const rest = await w.settle(
              LIST,
              await w.pressJob(LIST, stuck, 'rest'),
            );
            assert.match(
              said(rest.html),
              new RegExp(`New ${String(120 - first.done)} records`, 'u'),
            );
            const done = await w.settle(
              LIST,
              await w.pressJob(LIST, rest, 'begin'),
            );
            assert.match(
              said(done.html),
              new RegExp(`Saved: ${String(120 - first.done)}\\.`, 'u'),
            );
            const all = await lanterns('E-');
            assert.equal(all.length, 120);
            assert.equal(new Set(all.map(({ code }) => code)).size, 120);
          } finally {
            jobs.advance = advance;
          }
        },
      );
    },
    jobRelease([
      lanternPage({
        same: [of(LANTERN, 'field', 'code')],
        ifSame: 'replace',
        makeMissing: [of(LANTERN, 'relation', 'maker')],
      }),
      voyagePage(),
      { kind: 'declareFileImport', entity: PARTY, take: true },
      { kind: 'declareFileImport', entity: MAKER, take: true },
    ]),
  );
});
