// postgres-suite: postgres-821 (estimate 120 s)
/**
 * IMPORT-BOOKS-1: rows that replace, where money could go wrong in silence:
 * two people with one list, a value changed between the check and the yes, a
 * person who may add but not edit, two records of one key, another company.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { hidden, said, withShop } from '../helpers/file-import-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  field,
  harbour,
  LIST,
  MOORING,
  rowsOf,
} from '../helpers/mooring-rows.js';

test('a row that replaces: once, by right, in one company, as it was read', async (t) => {
  await withShop(async (w) => {
    const second = await w.secondCompany();
    const { paste, keep, rows, sum } = rowsOf(w);
    const may = (html: string) => hidden(html, 'confirmToken') !== undefined;
    const add = (berth: string, month: string, fee: string) =>
      w.f.invoke(
        `${LIST}_create`,
        {
          recordId: randomUUID(),
          legalEntityId: w.f.scope,
          values: {
            [field('berth')]: berth,
            [field('month')]: month,
            [field('fee')]: fee,
          },
          relations: {},
        },
        randomUUID(),
        'manager',
      );

    await t.test('two presses of two checks add a list once', async () => {
      const list = 'A-1\t2027-01\t2000.00\nA-1\t2027-02\t2000.00';
      const checks = [await paste(list), await paste(list)];
      const done = await Promise.all(checks.map(({ html }) => keep(html)));
      assert.equal(
        done.filter(({ html }) => /Added 2 records/u.test(said(html))).length,
        1,
        done.map(({ html }) => said(html).slice(0, 300)).join('\n'),
      );
      assert.equal(await sum(), 4_000);
    });

    await t.test(
      'a value changed since the check is not replaced',
      async () => {
        const old = await paste('A-1\t2027-01\t2100.00');
        const other = await paste('A-1\t2027-01\t2500.00');
        assert.match(said((await keep(other.html)).html), /Changed 1 record/u);
        const late = await keep(old.html);
        assert.equal(late.status, 409, said(late.html));
        assert.equal(await sum(), 4_500, 'another person’s amount was lost');
      },
    );

    await t.test('who may add but not edit replaces nothing', async () => {
      const buyer = await rolesOf(
        w.f.pool,
        w.f.app.runtime.identity,
        w.principals.buyer,
      );
      await buyer({ company: w.f.scope, without: [`${LIST}_update`] });
      const at = { actor: 'buyer' as const };
      const list = 'A-1\t2027-01\t1.00\nA-1\t2027-03\t2000.00';
      const check = await paste(list, {}, at);
      assert.equal(check.status, 200, said(check.html));
      assert.doesNotMatch(check.html, /data-import-changes/u);
      if (may(check.html)) await keep(check.html, at);
      assert.equal(
        (await rows()).find(({ month }) => month === '2027-01')?.fee,
        2_500,
      );
    });

    await t.test('where two records fit, none is chosen', async () => {
      for (const fee of ['10', '20'])
        assert.equal(
          (await add('B-7', '2027-05-01', fee)).outcome,
          'succeeded',
        );
      const before = await sum();
      const check = await paste('b-7\t2027-05\t99.00');
      assert.match(said(check.html), /2 records have this Place and Month/u);
      assert.equal(may(check.html), false);
      assert.equal(await sum(), before);
    });

    await t.test('the same berth of another company is another', async () => {
      const before = await sum();
      const at = { company: second };
      const check = await paste('A-1\t2027-01\t7.00', {}, at);
      assert.doesNotMatch(check.html, /data-import-changes|2,500/u);
      const done = await keep(check.html, at);
      assert.match(said(done.html), /Added 1 record/u, said(done.html));
      assert.equal(await sum(), before + 7);
      assert.equal((await w.live(MOORING)).length > 0, true);
    });
  }, harbour());
});
