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
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  CLERK,
  field,
  harbour,
  haul,
  HAUL,
  LIST,
  locker,
  LOCKER,
  MOORING,
  rowsOf,
} from '../helpers/mooring-rows.js';

test('a row that replaces: once, by right, in one company, as it was read', async (t) => {
  await withShop(async (w) => {
    const second = await w.secondCompany();
    const { paste, keep, rows, sum, pageOf } = rowsOf(w);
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

    await t.test(
      'a row whose record got another name is not made twice',
      async () => {
        const list = 'C-1\t2027-01\t700.00\nC-2\t2027-01\t30.00';
        const before = await sum();
        const first = await keep((await paste(list)).html);
        assert.match(said(first.html), /Added 2 records/u, said(first.html));
        const column = physicalNameFor('column', field('berth'));
        const made = (await w.live(MOORING)).find(
          (row) => row[column] === 'C-1',
        )!;
        const recordId = String(made.record_id);
        const edited = await w.f.invoke(
          `${LIST}_update`,
          {
            recordId,
            expectedRevision: Number(made.revision),
            patch: { [field('berth')]: 'C-1 North' },
          },
          randomUUID(),
          'manager',
        );
        assert.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
        const again = await paste(list);
        const words = said(again.html);
        if (may(again.html)) await keep(again.html);
        assert.equal(await sum(), before + 730, 'the same row came in twice');
        assert.match(
          words,
          /This row was brought in before\. Its record is there as “.*”, and somebody changed its Place and Month since/u,
        );
        assert.match(words, /not added again 1 \(rows 3\)/u, words);
      },
    );

    const count = async () => (await w.live(HAUL)).length;
    const HAULS = 'Hauls with their fees';
    const FEES = `total:${haul('fee')}`;
    const CODE = { [`currency:${haul('fee')}`]: 'CAD' };

    await t.test('each row makes its record and moves it on', async () => {
      const stage = async () =>
        (
          await w.f.pool.query<{ s: string }>(
            `SELECT DISTINCT to_state AS s FROM platform.record_creation_occurrences WHERE kind='transitioned' AND record_type=$1`,
            [HAUL],
          )
        ).rows.map(({ s }) => s.split('_').at(-1));
      // Without what makes two rows the same, a row goes by its own content.
      const plain = await pageOf('custom_haul', 'Hauls of the week');
      const list = 'Name,Fee\nSlow boat,\nOld tug,';
      const read = await plain.upload(list);
      const checked = await plain.post({
        importAction: 'check',
        artifact: Buffer.from(list).toString('base64'),
        fileName: 'rows.csv',
        'column-1': haul('name'),
        'column-2': 'ignore',
      });
      assert.equal(read.status, 200, said(read.html));
      assert.match(
        said(checked.html),
        /Ready to add 2 records/u,
        said(checked.html),
      );
      assert.equal(await count(), 0, 'a check saved rows');
      const done = await plain.keep(checked.html);
      assert.match(said(done.html), /Added 2 records/u, said(done.html));
      assert.deepEqual(await stage(), ['released']);
      const twice = await plain.keep(checked.html);
      assert.match(said(twice.html), /Already added/u, said(twice.html));
      assert.equal(await count(), 2);
    });

    await t.test('a real file, with its currency and its total', async () => {
      const page = await pageOf('custom_haul', HAULS);
      const list = 'Name,Fee\nNew tug,1200.00\nBarge,300.00';
      const wrong = await page.upload(list, { ...CODE, [FEES]: '1,600.00' });
      assert.equal(wrong.status, 200, said(wrong.html));
      assert.match(said(wrong.html), /100\.00 CAD is missing/u);
      const good = await page.upload(list, { ...CODE, [FEES]: '1,500.00' });
      assert.match(
        said(good.html),
        /The rows add up to 1,500\.00 CAD/u,
        said(good.html),
      );
      const done = await page.keep(good.html);
      assert.match(said(done.html), /Added 2 records/u, said(done.html));
      assert.equal(await count(), 4);
      const again = await page.upload(list, { ...CODE, [FEES]: '1,500.00' });
      assert.match(said(again.html), /Nothing to add/u, said(again.html));
      // What the page does not ask is no part of its form.
      const body = new FormData();
      body.append('importAction', 'upload');
      body.append('artifact', new File([list], 'rows.csv'));
      body.append('confirmToken', '0'.repeat(64));
      const odd = await fetch(w.f.app.baseUrl + w.importPath('custom_haul'), {
        method: 'POST',
        headers: {
          cookie: 'northstar-demo-actor=manager',
          'sec-fetch-site': 'same-origin',
        },
        body,
      });
      assert.equal(odd.status, 400);
    });

    await t.test('a typed total without its column saves nothing', async () => {
      const page = await pageOf('custom_haul', HAULS);
      const before = await count();
      const list = 'Name,Amout\nFerry,24000.00\nPilot,1.00';
      const read = await page.upload(list, { ...CODE, [FEES]: '24,000.00' });
      const checked = await page.post({
        importAction: 'check',
        artifact: Buffer.from(list).toString('base64'),
        fileName: 'rows.csv',
        'column-1': haul('name'),
        'column-2': 'ignore',
        [FEES]: '24,000.00',
      });
      for (const { html } of [read, checked]) {
        if (may(html)) await page.keep(html);
        assert.equal(await count(), before, 'saved without its total');
      }
      assert.match(
        said(checked.html),
        /You typed the total of “Fee”, and no column goes to it/u,
        said(checked.html),
      );
    });

    await t.test(
      'taking a list back shows no value the role does not see',
      async () => {
        const page = await pageOf('custom_locker', 'Import from a file');
        const bring = async (key: string, fee: string) => {
          const list = `Name,Key,Fee\nLocker 1,${key},${fee}`;
          const checked = await page.post({
            importAction: 'check',
            artifact: Buffer.from(list).toString('base64'),
            fileName: 'lockers.csv',
            'column-1': locker('name'),
            'column-2': locker('key'),
            'column-3': locker('fee'),
            'currency-3': 'CAD',
          });
          const done = await page.keep(checked.html);
          assert.equal(done.status, 200, said(done.html));
          return done.html;
        };
        await bring('K-1', '2000.00');
        const changed = await bring('K-2', '2100.00');
        assert.match(said(changed), /Changed 1 record/u, said(changed));
        const importId = /name="importId" value="([^"]+)"/u.exec(changed)![1]!;
        const buyer = await rolesOf(
          w.f.pool,
          w.f.app.runtime.identity,
          w.principals.buyer,
        );
        await buyer({ company: null, without: [] });
        const back = async (actor?: 'buyer') =>
          said(
            (
              await w.post(
                'custom_locker',
                { importAction: 'takeBack', importId },
                actor,
              )
            ).html,
          );
        assert.match(
          await back(),
          /Before that stood on it: Key: K-1; Fee: 2,000\.00\. It is/u,
        );
        await w.f.pool.query(
          `UPDATE platform.current_policy_roles r
              SET role_key='staff-business:'||$2||':'||r.role_id::text
             FROM platform.current_policy_memberships m
            WHERE (m.tenant_id,m.environment_id,m.role_id)=(r.tenant_id,r.environment_id,r.role_id)
              AND m.principal_id=$1 AND m.revoked_at IS NULL`,
          [w.principals.buyer, CLERK],
        );
        const clerk = await back('buyer');
        assert.doesNotMatch(clerk, /2,000|Fee/u, 'a hidden value was told');
        assert.match(
          clerk,
          /Before that stood on it: Key: K-1; something you may not see\. It is/u,
          clerk,
        );
        assert.equal((await w.live(LOCKER)).length, 1);
      },
    );
  }, harbour());
});
