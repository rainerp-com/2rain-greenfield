// postgres-suite: postgres-64 (estimate 90 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const option = (local: string) => `${ns}:option.${local}`;

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];

function url(
  fixture: Fixture,
  surface: string,
  parameters: Record<string, string> = {},
): string {
  const target = new URL(fixture.app.baseUrl);
  target.searchParams.set('surface', `${ns}:surface.${surface}`);
  for (const [name, value] of Object.entries(parameters))
    target.searchParams.set(name, value);
  return target.href;
}
async function read(target: string) {
  const response = await fetch(target, { redirect: 'manual' });
  return { status: response.status, html: await response.text() };
}
async function post(target: string, form: Record<string, string>) {
  const response = await fetch(target, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    redirect: 'manual',
  });
  return { status: response.status, html: await response.text() };
}
function hidden(html: string, name: string): string {
  const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(
    html,
  )?.[1];
  assert.ok(value, `no ${name}`);
  return value;
}

/** A page dataset's rows, read as a person reads them. */
function rows(html: string, dataset: string) {
  const section =
    new RegExp(
      `<section id="${ns}:dataset\\.${dataset}"[\\s\\S]*?</section>`,
      'u',
    ).exec(html)?.[0] ?? '';
  return new Map(
    [
      ...section.matchAll(
        /<tr data-compact-card="true"(?: data-presented-row="true")? data-record-id="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/gu,
      ),
    ].map((match) => [
      match[1]!,
      Object.fromEntries(
        [
          ...match[2]!.matchAll(
            /<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu,
          ),
        ].map((cell) => [cell[1]!, cell[2]!.replace(/<[^>]+>/gu, '').trim()]),
      ) as Record<string, string>,
    ]),
  );
}

const byRow = (a: readonly string[], b: readonly string[]) =>
  a.join('|') < b.join('|') ? -1 : a.join('|') > b.join('|') ? 1 : 0;
/** Rows compared as sets: both sides in one order. */
const sorted = (table: string[][]) => [...table].sort(byRow);

/** Exact decimals as units of 10^-18, the scale every quantity column has. */
function units(value: unknown): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(String(value));
  assert.ok(match, `not an exact decimal: ${String(value)}`);
  const magnitude = BigInt(`${match[2]!}${(match[3] ?? '').padEnd(18, '0')}`);
  return match[1] ? -magnitude : magnitude;
}
function decimal(value: bigint): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(19, '0');
  const fraction = digits.slice(-18).replace(/0+$/u, '');
  return `${negative ? '-' : ''}${digits.slice(0, -18)}${fraction ? `.${fraction}` : ''}`;
}

/** Stored rows of one entity in the fixture's company, read directly. */
async function stored(
  fixture: Fixture,
  local: string,
  columns: Record<string, string>,
) {
  const target = await governedStorageTarget();
  const entity = target.entities.find(
    (value) => value.entityId === `${ns}:entity.${local}`,
  )!;
  const column = (name: string) =>
    name.startsWith('relation.')
      ? target.relations.find((value) => value.relationId === `${ns}:${name}`)!
          .relationColumn.physicalName
      : fulfillmentColumn(entity, name);
  return (
    await fixture.pool.query<Record<string, string | null>>(
      `SELECT record_id::text AS record_id, ${Object.entries(columns)
        .map(([alias, name]) => `"${column(name)}"::text AS "${alias}"`)
        .join(', ')}
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND archived_at IS NULL${entity.legalEntity ? ` AND "${entity.legalEntity.column}" = $3` : ''}`,
      [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
        ...(entity.legalEntity ? [fixture.scope] : []),
      ],
    )
  ).rows;
}

/** The item's posted stock by location, from stored rows (never a List). */
async function postedAt(fixture: Fixture, item: string) {
  const at = new Map<string, bigint>();
  for (const row of await stored(fixture, 'posted_stock_balance', {
    item: 'posted_stock_balance_item_id',
    location: 'posted_stock_balance_location_id',
    quantity: 'posted_stock_balance_posted_quantity',
  }))
    if (row.item === item)
      at.set(
        row.location!,
        (at.get(row.location!) ?? 0n) + units(row.quantity),
      );
  return at;
}

test(
  'INV-BINS-1: stock reads by warehouse and bin to the unit; a warehouse without bins reads exactly as before; put away moves stock to the default bin with a posted transfer',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const item = fixture.item;
      const warehouse = fixture.location;
      const page = (extra: Record<string, string> = {}) =>
        url(fixture, 'item_detail', {
          record: item,
          [`${ns}:parameter.posted_stock_balance_list_legal_entity_scope`]:
            fixture.scope,
          ...extra,
        });
      const datasets = async () => {
        const html = (await read(page())).html;
        return {
          byLocation: rows(html, 'item_stock'),
          byBin: rows(html, 'item_bin_stock'),
          defaults: rows(html, 'item_default_bins'),
        };
      };
      const view = (
        table: Map<string, Record<string, string>>,
        ...columns: string[]
      ) =>
        [...table.values()]
          .map((row) => columns.map((column) => row[column] ?? ''))
          .sort(byRow);

      // Before any bin: the seeded 10 at CAL-WH. The warehouse is its own
      // warehouse, it has no bin, and In warehouse is exactly its posted
      // quantity; Stock by location reads as it always has.
      const before = await datasets();
      const truth = await postedAt(fixture, item);
      assert.deepEqual([...truth.entries()], [[warehouse, units('10')]]);
      assert.deepEqual(view(before.byLocation, 'Location', 'On hand'), [
        ['CAL-WH', '10'],
      ]);
      assert.deepEqual(
        view(
          before.byBin,
          'Warehouse',
          'Bin',
          'On hand',
          'In warehouse',
          'Default bin',
        ),
        [['CAL-WH', '—', '10', '10', '—']],
      );

      // Bins inside CAL-WH -- one nested in another -- a second warehouse
      // with no bins, and a store with a shelf (no warehouse on its chain).
      const location = (
        code: string,
        type: string,
        parent?: string,
      ): Promise<{ recordId: string }> =>
        fixture.create(
          'location',
          { code, name: code, type: option(type) },
          parent ? { parent } : {},
          false,
        );
      const aisle = (
        await location('CAL-A1', 'location_type_storage', warehouse)
      ).recordId;
      const shelf = (
        await location('CAL-A1-S1', 'location_type_storage', aisle)
      ).recordId;
      const pick = (
        await location('CAL-B2', 'location_type_storage', warehouse)
      ).recordId;
      const north = (await location('NOR-WH', 'warehouse')).recordId;
      // A warehouse inside a yard, with a bin: the warehouse is the nearest
      // location of the warehouse type, not the outermost one.
      const yard = (await location('YARD-1', 'location_type_yard')).recordId;
      const yardWarehouse = (await location('YARD-WH', 'warehouse', yard))
        .recordId;
      const yardBin = (
        await location('YARD-B1', 'location_type_storage', yardWarehouse)
      ).recordId;
      const store = (await location('STORE-1', 'store')).recordId;
      const counter = (
        await location('STORE-1-C', 'location_type_storage', store)
      ).recordId;

      // Stock moves through the transfer and adjustment documents as it
      // always has: 3.25 to the aisle, 0.000000000000000001 to its shelf,
      // 4 opened at NOR-WH and 2 at the store's counter.
      const document = async (
        type: 'transfer' | 'adjustment',
        lines: {
          from: string | null;
          to: string;
          quantity: string;
        }[],
        company: string = fixture.scope,
      ) => {
        const id = crypto.randomUUID();
        const header = await fixture.create(
          'inventory_transaction',
          {
            actor_id: 'inv-bins-test',
            effective_at: new Date().toISOString(),
            reason_code: type === 'transfer' ? 'RELOCATION' : 'FOUND',
            reason_narrative: 'INV-BINS-1',
            recorded_at: new Date().toISOString(),
            source_id: id,
            source_type: 'inventoryTransaction',
            state: option('inventory_transaction_state_draft'),
            type: option(`inventory_transaction_type_${type}`),
          },
          {},
          true,
          id,
          company,
        );
        for (const [index, line] of lines.entries())
          await fixture.create(
            'inventory_transaction_line',
            {
              from_location_id: line.from,
              to_location_id: line.to,
              item_id: item,
              line_number: String(index + 1),
              quantity: line.quantity,
              unit_id: 'EA',
            },
            { transaction: header.recordId },
            true,
            randomUUID(),
            company,
          );
        const posted = await fixture.invoke('inventory_transaction_post', {
          recordId: header.recordId,
          expectedRevision: header.revision,
        });
        assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
      };
      const tiny = '0.000000000000000001';
      await document('transfer', [
        { from: warehouse, to: aisle, quantity: '3.25' },
        { from: warehouse, to: shelf, quantity: tiny },
      ]);
      await document('adjustment', [
        { from: null, to: north, quantity: '4' },
        { from: null, to: counter, quantity: '2' },
        { from: null, to: yardBin, quantity: '1' },
      ]);

      const posted = await postedAt(fixture, item);
      const inCalgary = [warehouse, aisle, shelf, pick].reduce(
        (total, at) => total + (posted.get(at) ?? 0n),
        0n,
      );
      assert.equal(decimal(inCalgary), '10');
      assert.equal(decimal(posted.get(warehouse)!), '6.749999999999999999');
      const middle = await datasets();
      assert.deepEqual(
        view(middle.byBin, 'Warehouse', 'Bin', 'On hand', 'In warehouse'),
        sorted([
          ['CAL-WH', '—', '6.749999999999999999', '10'],
          ['CAL-WH', 'CAL-A1', '3.25', '10'],
          ['CAL-WH', 'CAL-A1-S1', tiny, '10'],
          // A warehouse with no bins: exactly its own posted quantity.
          ['NOR-WH', '—', '4', '4'],
          // No warehouse on the chain: the store is the outermost location.
          ['STORE-1', 'STORE-1-C', '2', '2'],
          // A warehouse inside a yard is the bin's warehouse, not the yard.
          ['YARD-WH', 'YARD-B1', '1', '1'],
        ]),
        'stock by warehouse and bin is not exact to the unit',
      );
      // Stock by location is unchanged by bins: one row per location.
      assert.deepEqual(
        view(middle.byLocation, 'Location', 'On hand'),
        sorted([
          ['CAL-A1', '3.25'],
          ['CAL-A1-S1', tiny],
          ['CAL-WH', '6.749999999999999999'],
          ['NOR-WH', '4'],
          ['STORE-1-C', '2'],
          ['YARD-B1', '1'],
        ]),
      );

      // Another company holds 5 of the same item in the same bin: this
      // company's warehouse still holds exactly 10.
      const other = randomUUID();
      await fixture.pool.query(
        `SELECT platform.provision_inventory_scope($1,$2,$3,'BIN-B','BIN B',$5,$6,$4,1::smallint,'reject',0,'codeAndNarrative','codeOnly','codeAndNarrative','codeAndNarrative','codeAndNarrative',NULL,NULL,NULL,NULL,NULL)`,
        [
          fixture.app.runtime.identity.tenantId,
          fixture.app.runtime.identity.environmentId,
          other,
          fixture.app.runtime.releaseRoot,
          COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
          COMPOSED_APPLICATION_INVENTORY_SCOPE.businessDayBoundary,
        ],
      );
      const company = await fixture.invoke('legal_entity_create', {
        recordId: other,
        values: {
          [`${ns}:field.legal_entity_code`]: 'BIN-B',
          [`${ns}:field.legal_entity_name`]: 'Bins B company',
          [`${ns}:field.legal_entity_is_default`]: false,
          [`${ns}:field.legal_entity_status`]: `${ns}:option.legal_entity_status_active`,
        },
      });
      assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
      await document(
        'adjustment',
        [{ from: null, to: aisle, quantity: '5' }],
        other,
      );
      assert.deepEqual(
        view(
          (await datasets()).byBin,
          'Warehouse',
          'Bin',
          'On hand',
          'In warehouse',
        ).filter((row) => row[0] === 'CAL-WH'),
        sorted([
          ['CAL-WH', '—', '6.749999999999999999', '10'],
          ['CAL-WH', 'CAL-A1', '3.25', '10'],
          ['CAL-WH', 'CAL-A1-S1', tiny, '10'],
        ]),
        "another company's stock was counted in this company's warehouse",
      );

      // A bin that holds stock is not archived: a movement names it, and a
      // location a movement names is never archived (restrict).
      const locations = (await governedStorageTarget()).entities.find(
        (value) => value.entityId === `${ns}:entity.location`,
      )!;
      // CAL-A1-S1 contains nothing, so only its stock's movements stand in
      // the way.
      await assert.rejects(
        fixture.invoke('location_archive', {
          recordId: shelf,
          expectedRevision: Number(
            (
              await fixture.pool.query<{ revision: string }>(
                `SELECT "${locations.optimisticRevision.column}"::text AS revision
                   FROM ${fulfillmentTable(locations)} WHERE record_id = $1`,
                [shelf],
              )
            ).rows[0]!.revision,
          ),
        }),
        /record has active dependent records/u,
        'a location holding stock was archived',
      );

      // Default bins, through the item page's Task: CAL-B2 in CAL-WH, and
      // CAL-A1 named for NOR-WH -- not inside it, so never used.
      const task = async (
        action: string,
        inputs: Record<string, string>,
        selected?: { dataset: string; recordId: string },
      ) => {
        const target = page(
          selected
            ? {
                dataset: `${ns}:dataset.${selected.dataset}`,
                selected: selected.recordId,
                [`select:${ns}:dataset.${selected.dataset}`]: selected.recordId,
              }
            : {},
        );
        const actionId = `${ns}:action.${action}`;
        const started = await post(target, { compositionAction: actionId });
        const token = hidden(started.html, 'taskToken');
        const review = await post(target, {
          taskToken: token,
          compositionAction: actionId,
          taskStage: 'prepare',
          ...Object.fromEntries(
            Object.entries(inputs).map(([name, value]) => [
              `${ns}:input.${name}`,
              value,
            ]),
          ),
        });
        if (!/name="preparedId"/u.test(review.html)) return review.html;
        const done = await post(target, {
          taskToken: token,
          compositionAction: actionId,
          taskStage: 'confirm',
          preparedId: hidden(review.html, 'preparedId'),
        });
        return done.html;
      };
      await task('item_add_default_bin', {
        item_default_bin_warehouse: warehouse,
        item_default_bin_bin: pick,
      });
      await task('item_add_default_bin', {
        item_default_bin_warehouse: north,
        item_default_bin_bin: aisle,
      });
      const defaultsStored = async () =>
        (
          await stored(fixture, 'item_default_bin', {
            item: 'relation.item_default_bin_item',
            warehouse: 'item_default_bin_warehouse_id',
            bin: 'item_default_bin_bin_id',
          })
        )
          .map((row) => [row.item!, row.warehouse!, row.bin!])
          .sort(byRow);
      assert.deepEqual(
        await defaultsStored(),
        sorted([
          [item, warehouse, pick],
          [item, north, aisle],
        ]),
      );
      // One default bin per warehouse: with a second for CAL-WH, the
      // warehouse names none -- never a guess between them -- and nothing is
      // offered a put-away, until one is removed.
      await task('item_add_default_bin', {
        item_default_bin_warehouse: warehouse,
        item_default_bin_bin: aisle,
      });
      const twice = await datasets();
      assert.deepEqual(
        view(twice.byBin, 'Warehouse', 'Bin', 'Default bin').filter(
          (row) => row[0] === 'CAL-WH',
        ),
        sorted([
          ['CAL-WH', '—', '—'],
          ['CAL-WH', 'CAL-A1', '—'],
          ['CAL-WH', 'CAL-A1-S1', '—'],
        ]),
        'a default bin outside its warehouse, or one of two for a warehouse, was used',
      );
      const second = [...twice.defaults.entries()].find(
        ([, row]) => row.Warehouse === 'CAL-WH' && row.Bin === 'CAL-A1',
      )![0];
      await task(
        'item_remove_default_bin',
        {},
        { dataset: 'item_default_bins', recordId: second },
      );
      assert.deepEqual(
        await defaultsStored(),
        sorted([
          [item, warehouse, pick],
          [item, north, aisle],
        ]),
      );
      const withDefaults = await datasets();
      assert.deepEqual(
        view(withDefaults.byBin, 'Warehouse', 'Bin', 'Default bin'),
        sorted([
          ['CAL-WH', '—', 'CAL-B2'],
          ['CAL-WH', 'CAL-A1', 'CAL-B2'],
          ['CAL-WH', 'CAL-A1-S1', 'CAL-B2'],
          ['NOR-WH', '—', '—'],
          ['STORE-1', 'STORE-1-C', '—'],
          ['YARD-WH', 'YARD-B1', '—'],
        ]),
        'a default bin outside its warehouse, or one of two for a warehouse, was used',
      );

      // Put away 2.5 of CAL-WH's own stock: a posted transfer to CAL-B2.
      const rowAt = (code: string, bin = '—') =>
        [...withDefaults.byBin.entries()].find(
          ([, row]) => row.Warehouse === code && row.Bin === bin,
        )![0];
      await task(
        'item_put_away',
        { item_put_away_quantity: '2.5' },
        { dataset: 'item_bin_stock', recordId: rowAt('CAL-WH') },
      );
      const moved = await postedAt(fixture, item);
      assert.equal(decimal(moved.get(warehouse)!), '4.249999999999999999');
      assert.equal(decimal(moved.get(pick)!), '2.5');
      const transfers = (
        await stored(fixture, 'inventory_transaction', {
          type: 'inventory_transaction_type',
          state: 'inventory_transaction_state',
          source: 'inventory_transaction_source_id',
          reason: 'inventory_transaction_reason_narrative',
        })
      ).filter((row) => row.reason === 'Put away to its default bin');
      assert.equal(transfers.length, 1);
      assert.deepEqual(
        [transfers[0]!.type, transfers[0]!.state, transfers[0]!.source],
        [
          option('inventory_transaction_type_transfer'),
          option('inventory_transaction_state_posted'),
          transfers[0]!.record_id,
        ],
      );
      const movements = (
        await stored(fixture, 'inventory_movement', {
          location: 'inventory_movement_location_id',
          delta: 'inventory_movement_quantity_delta',
          source: 'inventory_movement_source_id',
          actor: 'inventory_movement_actor_id',
        })
      ).filter((row) => row.source === transfers[0]!.record_id);
      assert.deepEqual(
        movements
          .map((row) => [row.location, decimal(units(row.delta))])
          .sort(),
        [
          [warehouse, '-2.5'],
          [pick, '2.5'],
        ].sort(),
      );
      // The movements carry the person who posted, not the Task's literal.
      for (const row of movements)
        assert.ok(
          row.actor && row.actor !== 'put-away',
          `a put-away movement carries the actor ${String(row.actor)}`,
        );

      // More than is there: the kernel refuses, nothing moves.
      const afterPut = await datasets();
      await task(
        'item_put_away',
        { item_put_away_quantity: '100' },
        { dataset: 'item_bin_stock', recordId: rowAt('CAL-WH') },
      );
      assert.deepEqual(await postedAt(fixture, item), moved);
      // The refused put-away's transfer stays a draft, as a refused Post of
      // any transfer document does: visible, never posted.
      assert.deepEqual(
        (
          await stored(fixture, 'inventory_transaction', {
            state: 'inventory_transaction_state',
            reason: 'inventory_transaction_reason_narrative',
          })
        )
          .filter((row) => row.reason === 'Put away to its default bin')
          .map((row) => row.state)
          .sort(),
        [
          option('inventory_transaction_state_draft'),
          option('inventory_transaction_state_posted'),
        ],
      );
      // Stock already in the default bin is not offered a put-away, nor is a
      // warehouse whose named default bin is not inside it.
      const pickRow = [...afterPut.byBin.entries()].find(
        ([, row]) => row.Bin === 'CAL-B2',
      )!;
      const offered = async (recordId: string) =>
        (
          await read(
            page({
              dataset: `${ns}:dataset.item_bin_stock`,
              selected: recordId,
              [`select:${ns}:dataset.item_bin_stock`]: recordId,
            }),
          )
        ).html.includes(`value="${ns}:action.item_put_away"`);
      assert.equal(await offered(rowAt('CAL-WH')), true);
      assert.equal(
        await offered(pickRow[0]),
        false,
        'put away was offered where the stock already is',
      );
      assert.equal(
        await offered(rowAt('NOR-WH')),
        false,
        'put away was offered to a bin outside its warehouse',
      );
      // The whole warehouse still holds exactly 10.
      assert.deepEqual(
        view(afterPut.byBin, 'Warehouse', 'Bin', 'On hand', 'In warehouse')
          .filter((row) => row[0] === 'CAL-WH')
          .map((row) => row[3]),
        ['10', '10', '10', '10'],
      );
    });
  },
);
