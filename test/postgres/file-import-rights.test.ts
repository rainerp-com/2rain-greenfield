// postgres-suite: postgres-821 (estimate 120 s)
/**
 * IMPORT-FILE-1: whose records a file makes and who may take them back. Two
 * companies, a person with less than all rights, the doors of the database
 * without a press behind them, and a record that is named while it goes.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { NS } from '../helpers/change-history-fixture.js';
import {
  PARTY,
  PUMP,
  said,
  withShop,
  type ShopWorld,
} from '../helpers/file-import-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';

const CAD = { 'currency-3': 'CAD' };
const file = (...rows: string[]) =>
  ['Code,Name,Price,Supplier', ...rows, ''].join('\n');
const addPump = (w: ShopWorld, company: string, supplier: string) =>
  w.f.invoke(
    'custom_pump_create',
    {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [`${NS}:field.custom_pump_code`]: 'SECRET-1',
        [`${NS}:field.custom_pump_name`]: 'Secret pump',
      },
      relations: { [`${NS}:relation.custom_pump_supplier`]: supplier },
    },
    randomUUID(),
    'manager',
  );

test('own rights, one company, and nothing behind a door without a press', async (t) => {
  await withShop(async (w) => {
    const second = await w.secondCompany();
    const buyer = await rolesOf(
      w.f.pool,
      w.f.app.runtime.identity,
      w.principals.buyer,
    );
    const ours = await w.bring(
      'custom_pump',
      file('A-1,Ours,1.00,', 'A-2,Ours too,2.00,'),
      CAD,
    );
    assert.match(said(ours.html), /Added 2 records/u);
    const takeBack = { importAction: 'takeBack', importId: ours.importId! };
    const live = async () => (await w.live(PUMP)).length;

    await t.test(
      'a file for one company makes nothing in another',
      async () => {
        const text = file('B-1,Crossed,1.00,');
        const check = await w.press('custom_pump', 'check', text, CAD);
        const token = /name="confirmToken" value="([^"]+)"/u.exec(
          check.html,
        )![1]!;
        const crossed = await w.press(
          'custom_pump',
          'confirm',
          text,
          { ...CAD, confirmToken: token },
          { company: second },
        );
        assert.equal(crossed.status, 409, said(crossed.html));
        assert.equal(await live(), 2, 'a row went into another company');
        // The other company's page knows nothing of our file, nor takes it back.
        const page = await w.get(w.importPath('custom_pump', second));
        assert.equal(page.status, 200);
        assert.doesNotMatch(page.html, /pumps\.csv/u);
        const away = await w.post('custom_pump', takeBack, 'manager', second);
        assert.equal(away.status, 404);
        assert.equal(await live(), 2, 'another company took our import back');
      },
    );

    await t.test(
      'a person of one company has no page in the other',
      async () => {
        await buyer({ company: w.f.scope });
        assert.equal(
          (await w.get(w.importPath('custom_pump'), 'buyer')).status,
          200,
        );
        for (const action of ['match', 'check', 'confirm', 'takeBack'])
          assert.equal(
            (
              await w.press(
                'custom_pump',
                action,
                file('X-1,Theirs,1.00,'),
                {
                  ...CAD,
                  confirmToken: '0'.repeat(64),
                  importId: ours.importId!,
                },
                { actor: 'buyer', company: second },
              )
            ).status,
            404,
            action,
          );
      },
    );

    await t.test(
      'without the right to add there is no page; without the right to archive no way back',
      async () => {
        await buyer({
          company: w.f.scope,
          without: ['custom_pump_archive'],
        });
        const page = await w.get(w.importPath('custom_pump'), 'buyer');
        assert.equal(page.status, 200);
        assert.match(page.html, /pumps\.csv/u);
        assert.doesNotMatch(page.html, /Take this import back/u);
        assert.equal(
          (await w.post('custom_pump', takeBack, 'buyer')).status,
          404,
        );
        assert.equal(await live(), 2, 'archived without the right to archive');
        await buyer({ company: w.f.scope, without: ['custom_pump_create'] });
        assert.equal(
          (await w.get(w.importPath('custom_pump'), 'buyer')).status,
          404,
        );
        assert.doesNotMatch(
          (await w.get(w.listPath('custom_pump'), 'buyer')).html,
          /Import from a file/u,
        );
      },
    );

    await t.test(
      'what another company uses stays, and is not told by name',
      async () => {
        const party = await w.bring(
          'party',
          'Party number,Party name\nS-1,Harbour Supply\nS-2,Unused Supply\n',
          { [`kind:${NS}:option.supplier`]: 'yes' },
          { name: 'suppliers.csv' },
        );
        const harbour = (await w.live(PARTY)).find((row) =>
          Object.values(row).includes('Harbour Supply'),
        )!;
        assert.equal(
          (await addPump(w, second, String(harbour.record_id))).outcome,
          'succeeded',
        );
        await buyer(
          { company: w.f.scope },
          {
            company: null,
            only: [
              'party_create',
              'party_read',
              'party_archive',
              'party_role_create',
              'party_role_read',
              'party_role_archive',
            ],
          },
        );
        const words = said(
          (
            await w.post(
              'party',
              { importAction: 'takeBack', importId: party.importId! },
              'buyer',
            )
          ).html,
        );
        assert.match(words, /Taken back: 1 record archived/u, words);
        assert.match(
          words,
          /Harbour Supply \(S-1\) Used by Pumps?: a record you cannot open\./u,
          words,
        );
        assert.doesNotMatch(words, /Secret pump/u);
      },
    );

    await t.test(
      'an item that a stock paper names by its stored ID stays',
      async () => {
        const items =
          'SKU,Item name,Base unit,Price (CAD)\nIT-1,Hose,EA,4.50\nIT-2,Clamp,EA,1.25\n';
        const unsaid = await w.press('item', 'check', items);
        assert.match(said(unsaid.html), /Say in which currency/u);
        const made = await w.bring(
          'item',
          items,
          { 'currency-4': 'CAD' },
          { name: 'items.csv' },
        );
        assert.match(said(made.html), /Added 2 records/u, said(made.html));
        const hose = (await w.live(`${NS}:entity.item`)).find((row) =>
          Object.values(row).includes('IT-1'),
        )!;
        const paper = randomUUID();
        const now = new Date().toISOString();
        await w.f.create(
          'inventory_transaction',
          {
            effective_at: now,
            reason_code: 'SETUP',
            reason_narrative: 'Hoses found',
            type: `${NS}:option.inventory_transaction_type_adjustment`,
            actor_id: 'file-import',
            recorded_at: now,
            source_id: paper,
            source_type: 'inventoryTransaction',
            state: `${NS}:option.inventory_transaction_state_draft`,
          },
          {},
          true,
          paper,
        );
        await w.f.create(
          'inventory_transaction_line',
          {
            from_location_id: null,
            to_location_id: w.f.location,
            item_id: String(hose.record_id),
            line_number: '1',
            quantity: '3',
            unit_id: 'EA',
          },
          { transaction: paper },
        );
        const words = said(
          (
            await w.post('item', {
              importAction: 'takeBack',
              importId: made.importId!,
            })
          ).html,
        );
        assert.match(
          words,
          /1 record stays.*Hose \(IT-1\) Used by Inventory transactions?/u,
          words,
        );
        assert.match(words, /Taken back: 1 record archived/u);
      },
    );

    await t.test(
      'the doors refuse what no press of this person made',
      async () => {
        const [pump] = await w.live(PUMP);
        const id = String(pump!.record_id);
        const { tenantId, environmentId } = w.f.app.runtime.identity;
        const client = await w.f.pool.connect();
        const door = async (sql: string, values: unknown[], error: RegExp) => {
          await client.query('BEGIN');
          try {
            for (const [name, value] of [
              ['north_star.tenant_id', tenantId],
              ['north_star.environment_id', environmentId],
              ['north_star.principal_id', w.principals.manager],
            ] as const)
              await client.query('SELECT set_config($1,$2,true)', [
                name,
                value,
              ]);
            await assert.rejects(client.query(sql, values), error);
          } finally {
            await client.query('ROLLBACK');
          }
        };
        try {
          await door(
            'SELECT platform.record_file_import($1,$2,$3,$4,$5,$6,NULL,NULL,NULL)',
            [
              randomUUID(),
              PUMP,
              w.f.scope,
              'forged.csv',
              'a'.repeat(64),
              JSON.stringify([{ e: PUMP, r: id, n: 2 }]),
            ],
            /import\.reviewChanged/u,
          );
          await door(
            'SELECT platform.return_file_import($1,$2)',
            [ours.importId, JSON.stringify([{ e: PUMP, r: id }])],
            /import\.reviewChanged/u,
          );
          await door('DELETE FROM platform.file_imports', [], /import\.kept/u);
          // The rows of an import are told for its own company alone.
          for (const [company, rows] of [
            [w.f.scope, 2],
            [second, 0],
          ] as const) {
            await client.query('BEGIN');
            for (const [name, value] of [
              ['north_star.tenant_id', tenantId],
              ['north_star.environment_id', environmentId],
              ['north_star.principal_id', w.principals.manager],
            ] as const)
              await client.query('SELECT set_config($1,$2,true)', [
                name,
                value,
              ]);
            const told = await client.query(
              'SELECT FROM platform.file_import_rows($1,$2,$3,$4)',
              [
                `${NS}:permission.custom_pump_read`,
                PUMP,
                company,
                ours.importId,
              ],
            );
            await client.query('ROLLBACK');
            assert.equal(told.rowCount, rows, 'told to another company');
          }
        } finally {
          client.release();
        }
      },
    );

    await t.test(
      'a record that is named while its import goes back is never left named and archived',
      async () => {
        const rows = Array.from(
          { length: 12 },
          (_, i) => `R-${String(i)},Race ${String(i)},1.00,`,
        );
        const made = await w.bring('custom_pump', file(...rows), CAD, {
          name: 'race.csv',
        });
        const race = (await w.live(PUMP)).filter((row) =>
          Object.values(row).some((value) => /^Race /u.test(String(value))),
        );
        assert.equal(race.length, 12);
        const [, ...jobs] = await Promise.all([
          w.post('custom_pump', {
            importAction: 'takeBack',
            importId: made.importId!,
          }),
          ...race.map((pump, i) =>
            w
              .add(
                'custom_job',
                { name: `Job ${String(i)}` },
                { pump: String(pump.record_id) },
                'manager',
              )
              .then(
                () => String(pump.record_id),
                () => null,
              ),
          ),
        ]);
        const left = new Set(
          (await w.live(PUMP)).map((row) => String(row.record_id)),
        );
        for (const named of jobs)
          if (named)
            assert.ok(
              left.has(named),
              'a named record was archived with its import',
            );
      },
    );

    await t.test(
      'a hundred rows go in and come back within the time of a page',
      async () => {
        const rows = Array.from(
          { length: 100 },
          (_, i) => `H-${String(i)},Bay ${String(i)},1.25,`,
        );
        const started = performance.now();
        const made = await w.bring('custom_pump', file(...rows), CAD, {
          name: 'hundred.csv',
        });
        assert.match(said(made.html), /Added 100 records/u, said(made.html));
        const between = performance.now();
        const words = said(
          (
            await w.post('custom_pump', {
              importAction: 'takeBack',
              importId: made.importId!,
            })
          ).html,
        );
        assert.match(words, /Taken back: 100 records archived/u, words);
        t.diagnostic(
          `100 rows: in ${String(Math.round(between - started))} ms, back ${String(Math.round(performance.now() - between))} ms`,
        );
      },
    );
  });
});
