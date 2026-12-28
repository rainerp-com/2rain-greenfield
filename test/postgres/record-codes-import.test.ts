// postgres-suite: postgres-648 (estimate 100 s)
/**
 * SCAN-1 slice 7 on PostgreSQL, over the page's own forms: codes come in with
 * the rows of a file, by the import there is. The type is one a shop made up.
 * A row whose code is in use is not made, and the same file twice adds nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hidden,
  PART,
  said,
  shopRelease,
  withShop,
} from '../helpers/file-import-world.js';

const LIST = 'custom_part';
const release = () =>
  shopRelease([
    { kind: 'declareRecordCodes', entity: PART, codes: 'add' },
    {
      kind: 'declareFileImport',
      entity: PART,
      take: true,
      step: PART.replace(':entity.', ':operation.') + '_update',
    },
  ]);

test('codes come in with the rows of a file, each once', async () => {
  await withShop(async (w) => {
    const { recordCodes } = w.f.app.runtime;
    const find = (code: string, company: string = w.f.scope) =>
      w.as('manager', (view) => recordCodes.find(view, company, code));
    const FILE = 'Name,Code\nRed valve,RV 100\nBlue valve,5901234123457\n';
    const check = await w.press(LIST, 'check', FILE);
    assert.match(said(check.html), /RV 100/u, said(check.html));
    assert.ok(hidden(check.html, 'confirmToken'), said(check.html));
    // Reading it puts no code on anything.
    assert.deepEqual(await find('RV100'), []);
    assert.deepEqual(await find('RV 100'), []);
    const done = await w.bring(LIST, FILE);
    assert.match(said(done.html), /Added 2 records/u, said(done.html));
    const parts = await w.live(PART);
    assert.equal(parts.length, 2);
    const [red] = await find('rv 100');
    assert.ok(parts.some((row) => Object.values(row).includes(red!.recordId)));
    assert.equal((await find('5901234123457')).length, 1);

    // One code twice in the file, and one that is on another record already.
    const wrong = await w.press(
      LIST,
      'check',
      'Name,Code\nGreen valve,GV-1\nOther valve,GV-1\nOld valve,RV 100\n',
    );
    const words = said(wrong.html);
    assert.match(words, /4 This code is on another record already/u, words);
    assert.match(words, /3 The same Code as row 2\. One of the two/u, words);
    assert.match(words, /Rows ready to add 1/u, words);
    const second = await w.secondCompany();
    assert.deepEqual(await find('RV 100', second), []);
    // The same words are free in the other company.
    const there = await w.bring(
      LIST,
      'Name,Code\nTheir valve,RV 100\n',
      {},
      {
        company: second,
      },
    );
    assert.match(said(there.html), /Added 1 record/u, said(there.html));
    assert.equal((await find('RV 100')).length, 1);
    assert.equal((await find('RV 100', second)).length, 1);

    // Who may add parts and not change them brings no codes.
    const buyer = await w.rolesFor('buyer');
    await buyer({ company: w.f.scope, without: ['custom_part_update'] });
    const page = await w.get(w.importPath(LIST), 'buyer');
    assert.notEqual(page.status, 200);
  }, release());
});
