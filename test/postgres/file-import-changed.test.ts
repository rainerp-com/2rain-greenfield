// postgres-suite: postgres-818 (estimate 110 s)
/**
 * IMPORT-FILE-1, after its review: somebody's work on an imported record never
 * goes with the import, also when it is done while the import goes back; and
 * an amount the design fills in is told, and stops nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { NS } from '../helpers/change-history-fixture.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import {
  PART,
  PARTY,
  PUMP,
  pumpField,
  said,
  shopRelease,
  takesFile,
  withShop,
} from '../helpers/file-import-world.js';

const CAD = { 'currency-2': 'CAD' };

test('what was changed since stays, and what the design fills in is said', async (t) => {
  await withShop(async (w) => {
    const takeBack = async (list: string, importId: string) =>
      said((await w.post(list, { importAction: 'takeBack', importId })).html);

    await t.test(
      'a customer put on credit hold after the import stays, with the hold',
      async () => {
        const made = await w.bring(
          'party',
          'Party number,Party name\nC-1,Maple Farm\nC-2,Elm Yard\n',
          { [`kind:${NS}:option.customer`]: 'yes' },
          { name: 'customers.csv' },
        );
        const maple = (await w.live(PARTY)).find((row) =>
          Object.values(row).includes('Maple Farm'),
        )!;
        const held = await w.f.invoke('party_update', {
          recordId: String(maple.record_id),
          expectedRevision: Number(maple.revision),
          patch: {
            [`${NS}:field.party_credit_hold`]: true,
            [`${NS}:field.party_credit_limit`]: '500',
          },
        });
        assert.equal(held.outcome, 'succeeded');
        const words = await takeBack('party', made.importId!);
        assert.match(words, /Taken back: 1 record archived/u, words);
        assert.match(
          words,
          /1 record stays.*Maple Farm \(C-1\) It was changed after the import\./u,
          words,
        );
        const names = (await w.live(PARTY)).flatMap((row) =>
          Object.values(row),
        );
        assert.ok(names.includes('Maple Farm') && !names.includes('Elm Yard'));
        const now = (await w.live(PARTY)).find((row) =>
          Object.values(row).includes('Maple Farm'),
        )!;
        assert.equal(
          now[physicalNameFor('column', `${NS}:field.party_credit_hold`)],
          true,
        );
        assert.equal(
          Number(
            now[physicalNameFor('column', `${NS}:field.party_credit_limit`)],
          ),
          500,
        );
      },
    );

    await t.test(
      'what is written while the import goes back keeps its record',
      async () => {
        const made = await w.bring(
          'custom_pump',
          'Code,Name\n' +
            Array.from(
              { length: 30 },
              (_, i) => `W-${String(i + 1)},Pump ${String(i + 1)}\n`,
            ).join(''),
          {},
          { name: 'thirty.csv' },
        );
        const code = physicalNameFor('column', pumpField('code'));
        const pumps = new Map(
          (await w.live(PUMP)).map((row) => [String(row[code]), row]),
        );
        // The first part of twenty waits for the first pump; the last pump, of
        // the second part, is changed meanwhile.
        const client = await w.f.pool.connect();
        let press: Promise<string>;
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT FROM north_star_module.${physicalNameFor('table', PUMP)} WHERE record_id=$1 FOR UPDATE`,
            [pumps.get('W-1')!.record_id],
          );
          press = takeBack('custom_pump', made.importId!);
          for (let waits = false; !waits;) {
            const { rows } = await w.f.pool.query<{ n: number }>(
              "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND state='active'",
            );
            waits = rows[0]!.n > 0;
          }
          const last = pumps.get('W-30')!;
          await w.edit(
            'custom_pump',
            {
              recordId: String(last.record_id),
              revision: Number(last.revision),
            },
            { name: 'Repaired since' },
            'buyer',
          );
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
        const words = await press;
        assert.match(words, /Taken back: 29 records archived/u, words);
        assert.match(
          words,
          /31 W-30 It was changed after the import\./u,
          words,
        );
        assert.deepEqual(
          (await w.live(PUMP)).map((row) => row[code]),
          ['W-30'],
        );
      },
    );

    await t.test(
      'a price the design fills in is told beside the total, and the file is saved',
      async () => {
        await w.add(
          'custom_maker',
          { name: 'Hale Works', standard_price: '80' },
          {},
          'manager',
        );
        const file =
          'Name,Price,Maker\nHose,10.00,\nClamp,20.00,\nValve,,Hale Works\n';
        const check = said(
          (await w.press('custom_part', 'check', file, CAD)).html,
        );
        assert.match(check, /Ready to add 3 records/u, check);
        assert.match(check, /30\.00 CAD 30(?:\.00)? CAD/u, check);
        assert.match(
          check,
          /1 record has no Price in the file and starts at 80(?:\.00)? CAD\./u,
          check,
        );
        assert.doesNotMatch(check, /differs/u);
        const done = await w.bring('custom_part', file, CAD);
        assert.match(said(done.html), /Added 3 records/u, said(done.html));
        const price = physicalNameFor(
          'column',
          `${NS}:field.custom_part_price`,
        );
        assert.deepEqual(
          (await w.live(PART))
            .map((row) => Number(row[price]))
            .sort((a, b) => a - b),
          [10, 20, 80],
        );
      },
    );
  });
});

test('BATCH-281: a record whose link was changed later stays when its import goes back', async () => {
  await withShop(
    async (w) => {
      const { runtime } = w.f.app;
      const makers = await w.bring(
        'party',
        'Party number,Party name\nS-1,Harbour Supply\nS-2,Twin Parts\n',
        { [`kind:${NS}:option.supplier`]: 'yes' },
        { name: 'suppliers.csv' },
      );
      assert.match(said(makers.html), /Added 2 records/u);
      const made = await w.bring(
        'custom_pump',
        'Code,Name,Supplier\nP-1,Pump 1,Harbour Supply\nP-2,Pump 2,Harbour Supply\n',
        {},
        { name: 'two.csv' },
      );
      assert.match(said(made.html), /Added 2 records/u, said(made.html));
      const code = physicalNameFor('column', pumpField('code'));
      const one = (await w.live(PUMP)).find((row) => row[code] === 'P-1')!;
      const twin = (await w.live(PARTY)).find((row) =>
        Object.values(row).includes('Twin Parts'),
      )!;
      const pages = linkLaterPages({
        run: (actor, body) =>
          runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            body,
          ),
        gateway: runtime.linkChanges,
      });
      const changed = await pages.change(
        pages.ask(
          'custom_pump',
          'supplier',
          String(one.record_id),
          String(twin.record_id),
          w.f.scope,
        ),
      );
      assert.equal(changed.kind, 'changed', JSON.stringify(changed));
      const words = said(
        (
          await w.post('custom_pump', {
            importAction: 'takeBack',
            importId: made.importId!,
          })
        ).html,
      );
      assert.match(words, /Taken back: 1 record archived/u, words);
      assert.match(
        words,
        /Pump 1 \(P-1\) It was changed after the import\./u,
        words,
      );
      assert.deepEqual(
        (await w.live(PUMP)).map((row) => row[code]),
        ['P-1'],
        'a pump whose supplier was changed since went with its import',
      );
    },
    shopRelease([
      takesFile(PUMP),
      takesFile(PARTY),
      takesFile(PART),
      mayChange('custom_pump', ['supplier']),
    ]),
  );
});
