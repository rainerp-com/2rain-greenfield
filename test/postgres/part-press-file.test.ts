// postgres-suite: postgres-901 (estimate 60 s)
/**
 * PARTS-2 PRESS by a file: each row of it makes its record as a press of its own, so
 * a file for a company without the part makes nothing, and one that was checked
 * before the ending makes nothing after it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../helpers/change-history-fixture.js';
import { hidden, PUMP, said, withShop } from '../helpers/file-import-world.js';
import { lendingPart } from '../helpers/part-press-world.js';

const act = (name: string) => `${NS}:operation.custom_pump_${name}`;
const CAD = { 'currency-3': 'CAD' };
const file = (...rows: string[]) =>
  ['Code,Name,Price,Supplier', ...rows, ''].join('\n');

test('a file begins nothing of a part that is away or ending', () =>
  withShop(async (w) => {
    const { tenantId, environmentId } = w.f.app.runtime.identity;
    const second = await w.secondCompany();
    const parts = await lendingPart(
      w.f.pool,
      { tenantId, environmentId },
      { acts: [act('create'), act('archive')], finishes: [act('archive')] },
    );
    const live = async () => (await w.live(PUMP)).length;
    await parts.row(w.f.scope, 'begun');
    const ours = await w.bring(
      'custom_pump',
      file('A-1,Ours,1.00,', 'A-2,Ours too,2.00,'),
      CAD,
    );
    assert.match(said(ours.html), /Added 2 records/u);

    // The other company has it not: its file is checked by trying it, and told.
    const theirs = await w.press(
      'custom_pump',
      'check',
      file('B-1,Theirs,1.00,'),
      CAD,
      { company: second },
    );
    assert.equal(hidden(theirs.html, 'confirmToken'), undefined);
    assert.equal(await live(), 2);

    // Checked while it was there, and the yes comes after the ending.
    const text = file('C-1,Late,1.00,');
    const check = await w.press('custom_pump', 'check', text, CAD);
    const confirmToken = hidden(check.html, 'confirmToken');
    assert.ok(confirmToken, said(check.html));
    await parts.row(w.f.scope, 'ending');
    const late = await w.press('custom_pump', 'confirm', text, {
      ...CAD,
      confirmToken,
    });
    assert.doesNotMatch(said(late.html), /Added 1 record/u);
    assert.equal(await live(), 2, 'a row went in after the ending');
    assert.match(said(late.html), /“Lending” is ending/u);

    // What came in by the file goes by the file: that ends it.
    const back = await w.post('custom_pump', {
      importAction: 'takeBack',
      importId: ours.importId!,
    });
    assert.equal(back.status, 200, said(back.html));
    assert.equal(await live(), 0);
  }));
