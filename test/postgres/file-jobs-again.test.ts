// postgres-suite: postgres-358 (estimate 203 s)
/**
 * EXCEL-IN-1: a file that was taken back, corrected and brought again gives
 * exactly what it says now, as often as one likes; what a person archived or
 * removed by hand stays as that person left it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { NS } from '../helpers/change-history-fixture.js';
import { PARTY, said } from '../helpers/file-import-world.js';
import {
  jobRelease,
  LANTERN,
  lanternPage,
  MAKER,
  of,
  sheet,
  STOPS,
  VOYAGE,
  voyagePage,
  withFileJobs,
  type JobWorld,
  type Page,
} from '../helpers/file-jobs-world.js';
import type { Cell } from '../helpers/workbook.js';

const column = (entity: string, name: string) =>
  physicalNameFor('column', of(entity, 'field', name));
const BUOY = `${NS}:entity.custom_buoy`;
const ROLE = `${NS}:entity.party_role`;

const ARCHIVED =
  /Its record “[^”]*” is archived, and not because an import was taken back/u;
/** Where a page has no key: what a corrected row becomes. */
const BESIDE = /both will be there/u;

const uses = (w: JobWorld) => {
  const yes = async (list: string, page: Page) =>
    w.settle(list, await w.pressJob(list, page, 'begin'));
  return {
    yes,
    /** In, or as far as the review goes when it has no yes. */
    bring: async (
      list: string,
      rows: readonly (readonly Cell[])[],
      more: Record<string, string> = {},
    ) => {
      const review = await w.review(list, sheet(rows), more);
      return { review: said(review.html), page: review };
    },
    back: async (list: string, done: Page) =>
      said((await yes(list, await w.pressJob(list, done, 'undo'))).html),
    archive: async (entity: string, row: Record<string, unknown>) => {
      const done = await w.f.invoke(
        `${entity.replace(`${NS}:entity.`, '')}_archive`,
        {
          recordId: String(row.record_id),
          expectedRevision: Number(row.revision),
        },
      );
      assert.equal(done.outcome, 'succeeded');
    },
  };
};

test('taken back, corrected and brought again', async (t) => {
  await withFileJobs(
    async (w) => {
      const { yes, bring, back, archive } = uses(w);

      await t.test('customers are customers again, each time', async () => {
        const head: Cell[] = ['Party number', 'Name'];
        const kind = { [`kind:${NS}:option.customer`]: 'yes' };
        const before = (await w.live(ROLE)).length;
        const quays = async () =>
          (await w.live(PARTY))
            .flatMap((row) =>
              Object.values(row).filter((value) =>
                /^Quay /u.test(String(value)),
              ),
            )
            .sort();
        for (const last of ['Quay three', 'Quay 3', 'Quay 3']) {
          const { review, page } = await bring(
            'party',
            [head, ['Q-1', 'Quay 1'], ['Q-2', 'Quay 2'], ['Q-3', last]],
            kind,
          );
          assert.match(review, /New 3 records/u);
          const done = await yes('party', page);
          assert.match(said(done.html), /Saved: 3\. Not saved: 0\./u);
          assert.deepEqual(await quays(), ['Quay 1', 'Quay 2', last]);
          assert.equal((await w.live(ROLE)).length, before + 3, 'their kinds');
          assert.match(await back('party', done), /Taken back: 3\. Stay: 0\./u);
          assert.equal((await w.live(ROLE)).length, before);
        }
      });

      await t.test(
        'a voyage has the fee and the stops of the file as it is now',
        async () => {
          const list = 'custom_voyage';
          const file = (fee: string, last: string): Cell[][] => [
            ['Number', 'Captain', 'Harbour', 'Fee'],
            ['V-1', 'Ada Example', 'Northpoint', { n: fee }],
            ['V-1', 'Ada Example', last, { n: '7.5' }],
            ['V-2', 'Bo Example', 'Eastbay', { n: '3' }],
          ];
          const stops = async () =>
            (await w.live(STOPS))
              .map(
                (row) =>
                  `${String(row[column(STOPS, 'harbour')])} ${String(Number(row[column(STOPS, 'fee')]))}`,
              )
              .sort();
          const money = { 'currency-4': 'CAD' };
          for (const [fee, last] of [
            ['12.5', 'Southend'],
            ['21.5', 'Westpier'],
            ['21.5', 'Westpier'],
          ] as const) {
            const { review, page } = await bring(list, file(fee, last), money);
            assert.match(review, /New 2 records with 3 lines/u);
            const done = await yes(list, page);
            assert.match(said(done.html), /Saved: 2\. Not saved: 0\./u);
            assert.deepEqual(await stops(), [
              'Eastbay 3',
              `Northpoint ${fee}`,
              `${last} 7.5`,
            ]);
            assert.match(await back(list, done), /Taken back: 2\. Stay: 0\./u);
            assert.deepEqual(await stops(), []);
          }
          // A person takes a stop off, and then archives the voyage.
          await yes(
            list,
            (await bring(list, file('21.5', 'Westpier'), money)).page,
          );
          const gone = (await w.live(STOPS)).find(
            (row) => row[column(STOPS, 'harbour')] === 'Westpier',
          )!;
          await archive(STOPS, gone);
          for (const row of (await w.live(STOPS)).filter(
            (row) => row[column(STOPS, 'harbour')] === 'Northpoint',
          ))
            await archive(STOPS, row);
          const first = (await w.live(VOYAGE)).find(
            (row) => row[column(VOYAGE, 'number')] === 'V-1',
          )!;
          await archive(VOYAGE, first);
          const { review } = await bring(list, file('21.5', 'Westpier'), money);
          assert.match(
            review,
            /Its record “V-1” is archived, and not because an import was taken back/u,
          );
          assert.match(review, /In already, not added again 1 record/u);
          assert.equal((await w.live(VOYAGE)).length, 1);
          assert.deepEqual(await stops(), ['Eastbay 3']);
        },
      );

      await t.test(
        'a lantern has the maker of the file as it is now, and one archived by hand is named and left',
        async () => {
          const list = 'custom_lantern';
          const file = (maker: string): Cell[][] => [
            ['Code', 'Name', 'Price', 'Maker'],
            ['A-1', 'One', { n: '1' }, maker],
            ['A-2', 'Two', { n: '2' }, null],
          ];
          const money = { 'currency-3': 'CAD' };
          const makers = async () => {
            const names = new Map(
              (await w.live(MAKER)).map((row) => [
                String(row.record_id),
                String(row[column(MAKER, 'name')]),
              ]),
            );
            return (await w.live(LANTERN))
              .map(
                (row) =>
                  `${String(row[column(LANTERN, 'code')])} ${String(
                    names.get(
                      String(
                        row[
                          physicalNameFor(
                            'column',
                            of(LANTERN, 'relation', 'maker') +
                              '/target-record-id',
                          )
                        ],
                      ),
                    ),
                  )}`,
              )
              .sort();
          };
          let done: Page | undefined;
          for (const maker of ['Glow House', 'Bright Works', 'Glow House']) {
            if (done)
              assert.match(
                await back(list, done),
                /Taken back: 2\. Stay: 0\./u,
              );
            const { review, page } = await bring(list, file(maker), money);
            assert.match(review, /New 2 records/u);
            if (done)
              assert.match(review, /2 records of this file came in before/u);
            done = await yes(list, page);
            assert.match(said(done.html), /Saved: 2\. Not saved: 0\./u);
            assert.deepEqual(await makers(), [`A-1 ${maker}`, 'A-2 undefined']);
            assert.equal((await w.live(MAKER)).length, 1);
          }
          const two = (await w.live(LANTERN)).find(
            (row) => row[column(LANTERN, 'code')] === 'A-2',
          )!;
          await archive(LANTERN, two);
          const { review } = await bring(list, file('Glow House'), money);
          assert.match(
            review,
            /3 Its record “.*” is archived, and not because an import was taken back/u,
          );
          assert.equal((await w.live(LANTERN)).length, 1);
        },
      );

      await t.test(
        'a small CSV and a workbook answer the same for a record that a person archived',
        async () => {
          const list = 'custom_buoy';
          const head = ['Code', 'Name'];
          const text = (rows: readonly (readonly string[])[]) =>
            [head, ...rows].map((cells) => `${cells.join(',')}\n`).join('');
          const first = [
            ['B-1', 'One'],
            ['B-2', 'Two'],
          ];
          const live = async () =>
            (await w.live(BUOY))
              .map((row) => String(row[column(BUOY, 'code')]))
              .sort();
          const byCode = async (code: string) =>
            (await w.live(BUOY)).find(
              (row) => row[column(BUOY, 'code')] === code,
            )!;
          // What went when its import was taken back is made anew.
          const once = await w.bring(list, text(first));
          await w.post(list, {
            importAction: 'takeBack',
            importId: once.importId!,
          });
          assert.deepEqual(await live(), []);
          const again = await w.bring(list, text(first));
          assert.match(said(again.html), /Added 2 records/u);
          // One of a file, and one that was made by hand.
          await archive(BUOY, await byCode('B-2'));
          const { outcome } = await w.f.invoke('custom_buoy_create', {
            recordId: randomUUID(),
            legalEntityId: w.f.scope,
            values: {
              [of(BUOY, 'field', 'code')]: 'B-3',
              [of(BUOY, 'field', 'name')]: 'Three',
            },
          });
          assert.equal(outcome, 'succeeded');
          await archive(BUOY, await byCode('B-3'));
          const all = [...first, ['B-3', 'Three'], ['B-4', 'Four']];
          const small = await w.press(list, 'check', text(all));
          const words = said(small.html);
          const named = (html: string) =>
            html.match(new RegExp(ARCHIVED, 'gu'))?.length;
          assert.equal(named(words), 2, words);
          assert.match(words, /not added again 1 \(rows 2\)/u, words);
          assert.match(words, /Save the 1 good row/u, words);
          assert.match(w.givenBack(small.html).text, /"B-3".*is archived/u);
          const { review } = await bring(list, [head, ...all]);
          assert.equal(named(review), 2, review);
          assert.match(review, /New 1 record/u);
          await w.bring(list, text(all));
          assert.deepEqual(await live(), ['B-1', 'B-4']);
        },
      );

      await t.test(
        'without a key a corrected row comes in beside the record that stayed, and the page says so before the yes',
        async () => {
          const list = 'custom_lantern_maker';
          const one = await bring(list, [['Name'], ['Loch'], ['Tarn']]);
          const done = await yes(list, one.page);
          const loch = (await w.live(MAKER)).find(
            (row) => row[column(MAKER, 'name')] === 'Loch',
          )!;
          const { outcome } = await w.f.invoke('custom_lantern_maker_update', {
            recordId: String(loch.record_id),
            expectedRevision: Number(loch.revision),
            patch: { [of(MAKER, 'field', 'short_code')]: 'L' },
          });
          assert.equal(outcome, 'succeeded');
          assert.match(await back(list, done), /Taken back: 1\. Stay: 1\./u);
          const corrected = [['Name'], ['Loch Works'], ['Tarn']];
          const { review, page } = await bring(list, corrected);
          assert.match(review, BESIDE, review);
          const small = await w.press(
            list,
            'check',
            corrected.map(([name]) => `${name!}\n`).join(''),
          );
          assert.match(said(small.html), BESIDE, said(small.html));
          await yes(list, page);
          const names = (await w.live(MAKER)).map((row) =>
            String(row[column(MAKER, 'name')]),
          );
          for (const name of ['Loch', 'Loch Works', 'Tarn'])
            assert.equal(names.filter((is) => is === name).length, 1, name);
          // Nothing new, nothing to say.
          assert.doesNotMatch((await bring(list, corrected)).review, BESIDE);
          // With a key the page knows the record, and says nothing of this.
          assert.doesNotMatch(
            (
              await bring('custom_lantern', [
                ['Code', 'Name'],
                ['K-1', 'Known'],
              ])
            ).review,
            BESIDE,
          );
          for (const row of await w.live(MAKER))
            if (
              ['Loch', 'Loch Works', 'Tarn'].includes(
                String(row[column(MAKER, 'name')]),
              )
            )
              await archive(MAKER, row);
        },
      );

      await t.test(
        'the same where nothing but its content tells a row',
        async () => {
          const list = 'custom_lantern_maker';
          const file: Cell[][] = [['Name'], ['Fen'], ['Moor'], ['Fen']];
          const names = async () =>
            (await w.live(MAKER))
              .map((row) => String(row[column(MAKER, 'name')]))
              .filter((name) => name !== 'Glow House')
              .sort();
          const each = { repeats: 'each' };
          let done: Page | undefined;
          for (let times = 0; times < 3; times++) {
            if (done) await back(list, done);
            assert.deepEqual(await names(), []);
            const { page } = await bring(list, file, each);
            done = await yes(list, page);
            assert.match(said(done.html), /Saved: 3\. Not saved: 0\./u);
            assert.deepEqual(await names(), ['Fen', 'Fen', 'Moor']);
          }
          const { review } = await bring(list, file, each);
          assert.match(review, /every row of it is in already/u);
          await archive(
            MAKER,
            (await w.live(MAKER)).find(
              (row) => row[column(MAKER, 'name')] === 'Moor',
            )!,
          );
          assert.match(
            (await bring(list, file, each)).review,
            /Its record “Moor” is archived, and not because an import was taken back/u,
          );
          const small = async (rows: string) =>
            said((await w.press(list, 'check', `Name\n${rows}`, each)).html);
          const words = await small('Fen\nMoor\nFen\n');
          assert.match(words, ARCHIVED, words);
          assert.match(words, /not added again 2 \(rows 2, 4\)/u, words);
          assert.match(words, /Nothing to add/u, words);
          assert.deepEqual(await names(), ['Fen', 'Fen']);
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
      {
        kind: 'addRecordType',
        label: 'Buoy',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Code', type: 'text' },
          { label: 'Name', type: 'text', required: true },
        ],
      },
      {
        kind: 'declareFileImport',
        entity: BUOY,
        take: true,
        same: [of(BUOY, 'field', 'code')],
      },
    ]),
  );
});
