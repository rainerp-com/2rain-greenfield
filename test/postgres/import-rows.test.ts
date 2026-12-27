// postgres-suite: postgres-821 (estimate 120 s)
/**
 * IMPORT-BOOKS-1 on PostgreSQL, over the page's own forms: the moorings of a
 * harbour, a record type no code knows. Rows are pasted, one column for each
 * month; the total of the old list is typed; June again replaces June.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { NS } from '../helpers/change-history-fixture.js';
import {
  hidden,
  said,
  shopRelease,
  withShop,
} from '../helpers/file-import-world.js';

const MOORING = `${NS}:entity.custom_mooring`;
const field = (name: string) => `${NS}:field.custom_mooring_${name}`;
const LIST = 'custom_mooring';
const design = {
  kind: 'declareFileImport',
  entity: MOORING,
  take: true,
  title: 'Paste the moorings',
  button: 'Keep these moorings',
  columns: [field('berth'), field('month'), field('fee')],
  names: 'Berth = Place',
  months: [field('month')],
  across: field('month'),
  totals: [field('fee')],
  same: [field('berth'), field('month')],
  ifSame: 'replace',
};
const harbour = () =>
  shopRelease([
    {
      kind: 'addRecordType',
      label: 'Mooring',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Berth', type: 'text', required: true },
        { label: 'Month', type: 'date', required: true },
        {
          label: 'Fee',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
          required: true,
        },
        { label: 'Remark', type: 'text' },
      ],
    },
    design,
  ]);
const MONTHS = Array.from(
  { length: 12 },
  (_, at) => `2027-${String(at + 1).padStart(2, '0')}`,
);
const YEAR = [
  ['Place', ...MONTHS],
  ['A-1', ...MONTHS.map(() => '2,000.00')],
]
  .map((cells) => cells.join('\t'))
  .join('\n');
const total = `total:${field('fee')}`;
const CAD = { [`currency:${field('fee')}`]: 'CAD' };

test('rows pasted, typed and compared with their total, on a type nobody knows', async () => {
  await withShop(async (w) => {
    const paste = (
      pasted: string,
      more: Record<string, string> = {},
      at = {},
    ) =>
      w.post(
        LIST,
        { importAction: 'paste', pasted, ...CAD, ...more },
        ...(Object.values(at) as []),
      );
    /** Everything the check carries, sent as its button sends it. */
    const yes = (html: string) => {
      const form =
        /<form method="post">(?:(?!<\/form>)[\s\S])*name="confirmToken"[\s\S]*?<\/form>/u
          .exec(html)?.[0]
          .split('<form method="post">')
          .at(-1);
      assert.ok(form, said(html));
      return Object.fromEntries(
        [...form.matchAll(/name="([^"]+)" value="([^"]*)"/gu)].map((m) => [
          m[1]!,
          m[2]!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
        ]),
      );
    };
    const keep = (html: string) => w.post(LIST, yes(html));
    const rows = async () =>
      (await w.live(MOORING))
        .map((row) => ({
          berth: String(row[physicalNameFor('column', field('berth'))]),
          month: String(
            (row[physicalNameFor('column', field('month'))] as
              Date | string) instanceof Date
              ? (
                  row[physicalNameFor('column', field('month'))] as Date
                ).toISOString()
              : row[physicalNameFor('column', field('month'))],
          ).slice(0, 7),
          fee: Number(row[physicalNameFor('column', field('fee'))]),
        }))
        .sort((a, b) => (a.month < b.month ? -1 : 1));
    const sum = async () =>
      (await rows()).reduce((all, { fee }) => all + fee, 0);

    const list = await w.get(w.listPath(LIST));
    assert.match(list.html, />Paste the moorings</u);
    const page = await w.get(w.importPath(LIST));
    assert.equal(page.status, 200, said(page.html));
    assert.match(
      said(page.html),
      /These columns, in this order: Place, Month, Fee/u,
    );

    // The figures of the brief: twelve times 2,000.00 are 24,000.00.
    const wrong = await paste(YEAR, { [total]: '25,000.00' });
    assert.match(
      said(wrong.html),
      /The rows add up to 24,000\.00 CAD, and the total you typed is 25,000\.00 CAD: 1,000\.00 CAD is missing\. Nothing is saved/u,
    );
    assert.equal(hidden(wrong.html, 'confirmToken'), undefined);
    const year = await paste(YEAR, { [total]: '24,000.00' });
    assert.match(
      said(year.html),
      /Keep these moorings: 12 rows/u,
      said(year.html),
    );
    assert.match(said(year.html), /A-1 2027-06 2,000\.00/u);
    assert.equal(await sum(), 0, 'a check saved rows');
    const kept = await keep(year.html);
    assert.match(said(kept.html), /Added 12 records/u, said(kept.html));
    assert.equal(await sum(), 24_000);

    // The same list again, also under another heading and without one.
    for (const again of [
      YEAR,
      YEAR.replaceAll('A-1', ' a-1 '),
      MONTHS.map((month) => `A-1\t${month}\t2000`).join('\n'),
    ]) {
      const seen = said((await paste(again)).html);
      assert.match(seen, /Nothing to add/u, seen);
      assert.match(seen, /not added again 12/u, seen);
    }

    // June again at 2,100.00: both amounts are read, then 24,100.00.
    const june = await paste('A-1\tJune 2027\t2,100.00', {
      style: 'dot',
      [total]: '2100',
    });
    assert.match(
      said(june.html),
      /Fee 2,000\.00 Fee 2,100\.00/u,
      said(june.html),
    );
    assert.equal(await sum(), 24_000);
    const changed = await keep(june.html);
    assert.match(said(changed.html), /Changed 1 record/u, said(changed.html));
    assert.equal(await sum(), 24_100);
    assert.equal((await rows()).length, 12);
    // Sent once more: nothing changes, and nothing is added.
    const twice = await keep(june.html);
    assert.equal(twice.status, 409, said(twice.html));
    assert.equal(await sum(), 24_100);

    // What can be read two ways is asked or refused by its row.
    const asked = await paste('B-1\t2027-01\t1,200');
    assert.match(
      asked.html,
      /data-import-style|both|two ways|comma or the point/u,
      said(asked.html),
    );
    assert.equal(hidden(asked.html, 'confirmToken'), undefined);
    const month = said((await paste('B-1\tJan-27\t5.00')).html);
    assert.match(month, /can be read two ways/u, month);
    const both = said(
      (await paste('B-1\t2027-01\t5.00\nB-1\tJanuary 2027\t6.00')).html,
    );
    assert.match(both, /The same Place and Month as row 2/u, both);
    const four = said((await paste('B-1\t2027-01\t5.00\t7')).html);
    assert.match(four, /Pasted line 1 has 4 columns, not 3/u, four);
    assert.equal(await sum(), 24_100);

    // Taken back: what it made goes, what it changed is named and stays.
    const importId = /name="importId" value="([^"]+)"/u.exec(changed.html)?.[1];
    assert.ok(importId, said(changed.html));
    const back = said(
      (await w.post(LIST, { importAction: 'takeBack', importId })).html,
    );
    assert.match(back, /Before that stood on it: Fee: 2,000\.00/u, back);
    assert.equal(await sum(), 24_100);
  }, harbour());
});
