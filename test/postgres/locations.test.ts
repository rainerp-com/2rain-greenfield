// postgres-suite: postgres-38 (estimate 165 s)
import { randomUUID } from 'node:crypto';
import { lockWaiters } from '../helpers/line-totals-suite.js';
import { readFileSync } from 'node:fs';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { provisionInventoryScope } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { SurfaceListSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  declaredListArguments,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { copyRelationFixtureRow } from '../helpers/composed-application-suite.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fulfillmentColumn,
  fulfillmentProjectionIdentity,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const option = (local: string) => `${ns}:option.${local}`;
const status = (local: string) => option(`location_status_${local}`);

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];

interface Scenario {
  readonly notebook: string;
  readonly warehouse: string;
  readonly hold: string;
  readonly order: string;
  readonly line: string;
}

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
const scoped = (fixture: Fixture, query: string) => ({
  [`${ns}:parameter.${query}_legal_entity_scope`]: fixture.scope,
});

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

/** A declared List's rows, or a page dataset's, read as a person reads them. */
function rows(html: string, dataset?: string) {
  const section = dataset
    ? (new RegExp(
        `<section id="${ns}:dataset\\.${dataset}"[\\s\\S]*?</section>`,
        'u',
      ).exec(html)?.[0] ?? '')
    : html;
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

/** Stored rows of one entity, read directly, never through a List. */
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

/**
 * Independent figures for one item: on hand everywhere, and usable and
 * available only at a live location whose stored status is usable --
 * computed here from stored rows, never through the list statement.
 */
async function truth(fixture: Fixture, item: string) {
  const usableLocations = new Set(
    (await stored(fixture, 'location', { status: 'location_status' }))
      .filter((row) => row.status === status('usable'))
      .map((row) => row.record_id!),
  );
  const balances = (
    await stored(fixture, 'posted_stock_balance', {
      item: 'posted_stock_balance_item_id',
      location: 'posted_stock_balance_location_id',
      quantity: 'posted_stock_balance_posted_quantity',
    })
  ).filter((row) => row.item === item);
  const reservations = (
    await stored(fixture, 'reservation', {
      item: 'reservation_item_id',
      location: 'reservation_location_id',
    })
  ).filter((row) => row.item === item);
  const remaining = await stored(fixture, 'reservation_balance', {
    reservation: 'relation.reservation_balance_reservation',
    quantity: 'reservation_balance_remaining_quantity',
  });
  const sum = (values: readonly bigint[]) =>
    values.reduce((total, value) => total + value, 0n);
  const held = (rows: typeof reservations) =>
    sum(
      rows.flatMap((row) =>
        remaining
          .filter((entry) => entry.reservation === row.record_id)
          .map((entry) => units(entry.quantity)),
      ),
    );
  const usable = sum(
    balances
      .filter((row) => usableLocations.has(row.location!))
      .map((row) => units(row.quantity)),
  );
  return {
    onHand: decimal(sum(balances.map((row) => units(row.quantity)))),
    usable: decimal(usable),
    reserved: decimal(held(reservations)),
    available: decimal(
      usable -
        held(reservations.filter((row) => usableLocations.has(row.location!))),
    ),
  };
}

test(
  'LOCATIONS: a quarantined location holds stock that is on hand but neither usable nor available, until its status changes back through its page with a reason',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const scenario = (await fixture.measure(
        'locations',
      )) as unknown as Scenario;
      // Stored: the location the seed created reads usable, the declared
      // default of a location released before its status existed; the hold
      // states its status, reason and instant.
      const locations = new Map(
        (
          await stored(fixture, 'location', {
            code: 'location_code',
            type: 'location_type',
            status: 'location_status',
            reason: 'location_status_reason',
            changed: 'location_status_changed_at',
          })
        ).map((row) => [row.record_id, row]),
      );
      assert.equal(locations.get(scenario.warehouse)!.status, status('usable'));
      assert.equal(locations.get(scenario.warehouse)!.reason, null);
      assert.deepEqual(
        [
          locations.get(scenario.hold)!.type,
          locations.get(scenario.hold)!.status,
          locations.get(scenario.hold)!.reason,
        ],
        [
          option('location_type_quarantine'),
          status('quarantine'),
          'Water damage on an inbound pallet',
        ],
      );
      assert.notEqual(locations.get(scenario.hold)!.changed, null);

      // Stock by item: the notebook's 10 on hand, 6 of them usable at
      // CAL-WH; nothing reserved, so 6 available; 8 still to ship, so
      // projected 6 - 8 = -2: a shortage the quarantined 4 does not hide.
      const stockList = async () =>
        rows(
          (
            await read(
              url(
                fixture,
                'item_stock_list',
                scoped(fixture, 'item_stock_list'),
              ),
            )
          ).html,
        ).get(scenario.notebook)!;
      const before = await truth(fixture, scenario.notebook);
      assert.deepEqual(before, {
        onHand: '10',
        usable: '6',
        reserved: '0',
        available: '6',
      });
      const stock = await stockList();
      assert.deepEqual(
        [
          stock['On hand'],
          stock.Usable,
          stock.Reserved,
          stock.Available,
          stock['Open demand'],
          stock.Projected,
          stock.Status,
        ],
        [
          before.onHand,
          before.usable,
          before.reserved,
          before.available,
          '8',
          '-2',
          'Shortage',
        ],
      );
      const buying = rows(
        (
          await read(
            url(
              fixture,
              'item_buying_list',
              scoped(fixture, 'item_buying_list'),
            ),
          )
        ).html,
      ).get(scenario.notebook);
      // The notebook has no reorder point: it is never on the worklist.
      assert.equal(buying, undefined);

      // The Location List: its status filter keeps the hold alone, with its
      // type, status and reason.
      const quarantined = rows(
        (
          await read(
            url(fixture, 'location_list', {
              [`${ns}:list_filter.location_list_status`]: status('quarantine'),
            }),
          )
        ).html,
      );
      assert.deepEqual([...quarantined.keys()], [scenario.hold]);
      const held = quarantined.get(scenario.hold)!;
      assert.deepEqual(
        [
          held.Code,
          held.Name,
          held.Type,
          held['Inventory status'],
          held['Status reason'],
        ],
        [
          'QA-HOLD',
          'Quality hold',
          'Quarantine',
          'Quarantine',
          'Water damage on an inbound pallet',
        ],
      );

      // The item page: each location's status beside its stock, and nothing
      // available at the hold.
      const itemStock = async () =>
        rows(
          (
            await read(
              url(fixture, 'item_detail', {
                record: scenario.notebook,
                ...scoped(fixture, 'posted_stock_balance_list'),
              }),
            )
          ).html,
          'item_stock',
        );
      const pageRows = [...(await itemStock()).values()].map((row) => [
        row.Location,
        row.Status,
        row['On hand'],
        row.Reserved,
        row.Available,
      ]);
      assert.deepEqual(pageRows, [
        ['CAL-WH', 'Usable', '6', '0', '6'],
        ['QA-HOLD', 'Quarantine', '4', '0', '0'],
      ]);

      // The order's line: free stock now is the usable 6, so it is short 2.
      // Short is a quantity cell; free stock now one of its supporting
      // details.
      const orderLine = async () => {
        const html = (
          await read(
            url(fixture, 'sales_order_detail', {
              record: scenario.order,
              ...scoped(fixture, 'commercial_order_get'),
            }),
          )
        ).html;
        // The order lists the line again among its priced lines: read the
        // Fulfillment section's row alone.
        const section =
          new RegExp(
            `<section id="${ns}:dataset\\.fulfillment_lines"[\\s\\S]*?</section>`,
            'u',
          ).exec(html)?.[0] ?? '';
        const row =
          new RegExp(
            `<tr data-compact-card="true" data-presented-row="true" data-record-id="${scenario.line}"[^>]*>([\\s\\S]*?)</tr>`,
            'u',
          ).exec(section)?.[1] ?? '';
        return [
          rows(html, 'fulfillment_lines').get(scenario.line)?.Short,
          /<span class="composition-cell-label">Free stock now<\/span> ([^<]*)<\/span>/u.exec(
            row,
          )?.[1],
        ];
      };
      assert.deepEqual(await orderLine(), ['2', '6']);

      // "Change status" on the hold's page: inspected and released, with a
      // reason, through the real served Task.
      const page = url(fixture, 'location_detail', { record: scenario.hold });
      const shown = await read(page);
      assert.equal(shown.status, 200);
      assert.match(
        shown.html,
        /<span class="composition-business-status"(?: data-status-role="[a-zA-Z]+")?>Quarantine<\/span>/u,
      );
      const action = `${ns}:action.location_change_status`;
      const started = await post(page, { compositionAction: action });
      const token = hidden(started.html, 'taskToken');
      const review = await post(page, {
        taskToken: token,
        compositionAction: action,
        taskStage: 'prepare',
        [`${ns}:input.location_status`]: status('usable'),
        [`${ns}:input.location_status_reason`]: 'Inspected and released',
      });
      assert.match(review.html, /name="preparedId"/u, review.html.slice(-4000));
      await post(page, {
        taskToken: token,
        compositionAction: action,
        taskStage: 'confirm',
        preparedId: hidden(review.html, 'preparedId'),
      });
      const released = (
        await stored(fixture, 'location', {
          status: 'location_status',
          reason: 'location_status_reason',
          changed: 'location_status_changed_at',
        })
      ).find((row) => row.record_id === scenario.hold)!;
      assert.equal(released.status, status('usable'));
      assert.equal(released.reason, 'Inspected and released');
      assert.ok(
        Date.parse(String(released.changed)) >=
          Date.parse(String(locations.get(scenario.hold)!.changed)),
      );

      // Every figure follows: all 10 usable and available, no longer short.
      const after = await truth(fixture, scenario.notebook);
      assert.deepEqual(after, {
        onHand: '10',
        usable: '10',
        reserved: '0',
        available: '10',
      });
      const restocked = await stockList();
      assert.deepEqual(
        [restocked.Usable, restocked.Available, restocked.Projected],
        [after.usable, after.available, '2'],
      );
      assert.deepEqual(
        [...(await itemStock()).values()].map((row) => [
          row.Location,
          row.Status,
          row.Available,
        ]),
        [
          ['CAL-WH', 'Usable', '6'],
          ['QA-HOLD', 'Usable', '4'],
        ],
      );
      assert.deepEqual(await orderLine(), ['0', '10']);

      // The generic form leaves the status to the page, and a location it
      // creates reads usable; a widened type is admitted by the released
      // constraint.
      const form = await read(url(fixture, 'location_form'));
      assert.match(
        form.html,
        new RegExp(`name="value:${ns}:field\\.location_code"`, 'u'),
      );
      assert.doesNotMatch(form.html, /name="value:[^"]*location_status/u);
      const yard = await fixture.create(
        'location',
        {
          code: 'YARD-1',
          name: 'Outdoor yard',
          type: option('location_type_yard'),
        },
        {},
        false,
      );
      const created = (
        await stored(fixture, 'location', {
          type: 'location_type',
          status: 'location_status',
        })
      ).find((row) => row.record_id === yard.recordId)!;
      assert.deepEqual(
        [created.type, created.status],
        [option('location_type_yard'), status('usable')],
      );

      // Slice 2: a bin inside Calgary warehouse, placed when it is created.
      const bin = await fixture.create(
        'location',
        {
          code: 'CAL-A1',
          name: 'Aisle 1',
          type: option('location_type_storage'),
        },
        { parent: scenario.warehouse },
        false,
      );
      const parents = new Map(
        (
          await stored(fixture, 'location', {
            parent: 'relation.location_parent',
          })
        ).map((row) => [row.record_id, row.parent]),
      );
      assert.equal(parents.get(bin.recordId), scenario.warehouse);
      assert.equal(parents.get(scenario.warehouse), null);
      // The bin names its warehouse; the warehouse lists the bin inside it.
      const binPage = await read(
        url(fixture, 'location_detail', { record: bin.recordId }),
      );
      assert.match(
        binPage.html,
        /<dt>Inside<\/dt><dd>Calgary warehouse<\/dd>/u,
      );
      const inside = rows(
        (
          await read(
            url(fixture, 'location_detail', { record: scenario.warehouse }),
          )
        ).html,
        'location_children',
      );
      assert.deepEqual(
        [...inside.values()].map((row) => [row.Code, row.Type]),
        [['CAL-A1', 'Storage']],
      );
      // Containment never loops: a location names only one that exists when
      // it is created -- not itself, not one that is not there -- and never
      // changes it after.
      const refused = (input: Record<string, unknown>) =>
        fixture.invoke('location_create', input as never).then(
          (result) => result.outcome,
          () => 'refused',
        );
      const self = '72000000-0000-4000-8000-0000000000aa';
      for (const target of [self, '72000000-0000-4000-8000-0000000000ab'])
        assert.notEqual(
          await refused({
            recordId: self,
            values: {
              [`${ns}:field.location_code`]: `LOOP-${target.slice(-2)}`,
              [`${ns}:field.location_name`]: 'Loop',
              [`${ns}:field.location_type`]: option('location_type_storage'),
            },
            relations: { [`${ns}:relation.location_parent`]: target },
          }),
          'succeeded',
        );
      // A warehouse holding a location cannot be archived first.
      const warehouseRevision = Number(
        (
          await fixture.pool.query<{ revision: string }>(
            `SELECT revision::text AS revision FROM ${fulfillmentTable(
              (await governedStorageTarget()).entities.find(
                (value) => value.entityId === `${ns}:entity.location`,
              )!,
            )} WHERE record_id = $1`,
            [scenario.warehouse],
          )
        ).rows[0]!.revision,
      );
      assert.notEqual(
        await fixture
          .invoke('location_archive', {
            recordId: scenario.warehouse,
            expectedRevision: warehouseRevision,
          })
          .then(
            (result) => result.outcome,
            () => 'refused',
          ),
        'succeeded',
      );
    });
  },
);

async function shelf(f: Fixture, code: string) {
  return f.create(
    'location',
    { code, name: code, type: option('location_type_storage') },
    {},
    false,
  );
}
test('opposing moves commit a single edge', { timeout: 300_000 }, async () => {
  await withOrderEntryFixture(async (f) => {
    const a = await shelf(f, 'OPPOSE-A');
    const b = await shelf(f, 'OPPOSE-B');
    const entity = (await governedStorageTarget()).entities.find(
      (e) => e.entityId === ns + ':entity.location',
    )!;
    const blocker = await f.pool.connect();
    const move = (from: typeof a, to: typeof b) =>
      f.invoke('location_move', {
        recordId: from.recordId,
        expectedRevision: from.revision,
        targetId: to.recordId,
      });
    try {
      await blocker.query('BEGIN');
      await blocker.query(
        'SELECT record_id FROM ' +
          fulfillmentTable(entity) +
          ' WHERE record_id=ANY($1::uuid[]) FOR NO KEY UPDATE',
        [[a.recordId, b.recordId]],
      );
      const racing = Promise.allSettled([move(a, b), move(b, a)]);
      try {
        await lockWaiters(f.pool, 2);
      } finally {
        await blocker.query('COMMIT');
      }
      const outcomes = await racing;
      assert.equal(
        outcomes.filter(
          (r) => r.status === 'fulfilled' && r.value.outcome === 'succeeded',
        ).length,
        1,
        'opposing moves commit a single edge: ' + JSON.stringify(outcomes),
      );
      const edges = (
        await stored(f, 'location', { edge: 'relation.location_parent' })
      ).filter((r) => [a.recordId, b.recordId].includes(r.record_id!));
      assert.equal(edges.filter((r) => r.edge !== null).length, 1);
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
    }
  });
});

async function receive(
  f: Fixture,
  place: string,
  quantity: string,
  company = f.scope,
) {
  const recordId = randomUUID();
  const instant = new Date().toISOString();
  const doc = await f.create(
    'inventory_transaction',
    {
      effective_at: instant,
      actor_id: 'receipt',
      recorded_at: instant,
      source_id: recordId,
      source_type: 'inventoryTransaction',
      state: option('inventory_transaction_state_draft'),
      type: option('inventory_transaction_type_adjustment'),
      reason_code: 'OPEN',
      reason_narrative: 'Opening balance',
    },
    {},
    true,
    recordId,
    company,
  );
  await f.create(
    'inventory_transaction_line',
    {
      from_location_id: null,
      to_location_id: place,
      item_id: f.item,
      line_number: '1',
      quantity,
      unit_id: 'EA',
    },
    { transaction: recordId },
    true,
    randomUUID(),
    company,
  );
  const result = await f.invoke('inventory_transaction_post', {
    recordId,
    expectedRevision: doc.revision,
  });
  assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
}

async function stockRows(f: Fixture, root?: string, company = f.scope) {
  const response = await read(
    url(f, 'item_stock_list', {
      [ns + ':parameter.item_stock_list_legal_entity_scope']: company,
      ...(root ? { root } : {}),
    }),
  );
  assert.equal(response.status, 200);
  return rows(response.html);
}

test(
  'archived bins withhold only matching subtree contributions',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (f) => {
      const bin = (code: string) =>
        f.create(
          'location',
          { code, name: code, type: option('location_type_storage') },
          { parent: f.location },
          false,
        );
      const empty = await bin('EMPTY-BIN');
      const stocked = await bin('STOCKED-BIN');
      const other = '71000000-0000-4000-8000-000000000013'; // Task lamp, EA
      await receive({ ...f, item: other }, f.location, '2');
      await receive(f, stocked.recordId, '3');
      const archived = await f.invoke('location_archive', {
        recordId: empty.recordId,
        expectedRevision: empty.revision,
      });
      assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
      const figures = (
        result: Awaited<ReturnType<typeof stockRows>>,
        item: string,
      ) => {
        const row = result.get(item);
        assert.ok(row);
        return [row['On hand'], row.Usable, row.Reserved, row.Available];
      };
      assert.deepEqual(
        figures(await stockRows(f, f.location), f.item),
        ['13', '13', '0', '13'],
        'an empty archived bin leaves the warehouse figures intact',
      );
      // Movement references restrict a governed archive. Reproduce the legacy
      // stocked-and-archived row directly while keeping its facts intact.
      const places = (await governedStorageTarget()).entities.find(
        (e) => e.entityId === ns + ':entity.location',
      )!;
      const legacy = await f.pool.query(
        `UPDATE ${fulfillmentTable(places)} SET archived_at=transaction_timestamp() WHERE record_id=$1`,
        [stocked.recordId],
      );
      assert.equal(legacy.rowCount, 1);
      const result = await stockRows(f, f.location);
      assert.deepEqual(
        figures(result, f.item),
        ['—', '—', '0', '—'],
        'an archived stocked bin cannot disappear from the reported total',
      );
      assert.deepEqual(figures(result, other), ['2', '2', '0', '2']);
      const second = (await f.measure('second_company')).companyId as string;
      assert.deepEqual(
        figures(await stockRows(f, f.location, second), f.item),
        ['0', '0', '0', '0'],
      );
    });
  },
);

test(
  'a draft leaves active holds counted and a missing active balance withholds availability',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (f) => {
      const scenario = (await f.measure('locations')) as unknown as Scenario;
      const draft = (number: string, place = f.location) =>
        f.create(
          'reservation',
          {
            number,
            item_id: f.item,
            location_id: place,
            quantity: '2',
            unit_id: 'EA',
            state: option('reservation_state_draft'),
            reason: 'Customer collection',
          },
          { order_line: scenario.line },
        );
      const active = await draft('RSV-ACTIVE');
      const reserved = await f.invoke('reservation_reserve', {
        recordId: active.recordId,
        expectedRevision: active.revision,
      });
      assert.equal(reserved.outcome, 'succeeded', JSON.stringify(reserved));
      const emptyBin = await f.create(
        'location',
        {
          code: 'DRAFT-BIN',
          name: 'Draft bin',
          type: option('location_type_storage'),
        },
        { parent: f.location },
        false,
      );
      await draft('RSV-DRAFT', emptyBin.recordId);
      const holds = async (root?: string) => {
        const row = (await stockRows(f, root)).get(f.item);
        assert.ok(row);
        return [row.Reserved, row.Available];
      };
      assert.deepEqual(await holds(), ['2', '4']);
      assert.deepEqual(await holds(f.location), ['2', '4']);
      const archived = await f.invoke('location_archive', {
        recordId: emptyBin.recordId,
        expectedRevision: emptyBin.revision,
      });
      assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
      assert.deepEqual(
        await holds(f.location),
        ['2', '4'],
        'a draft had no stock to withhold at the retired bin',
      );
      const storage = await governedStorageTarget();
      const balances = storage.entities.find(
        (e) => e.entityId === ns + ':entity.reservation_balance',
      )!;
      const relation = storage.relations.find(
        (r) =>
          r.relationId === ns + ':relation.reservation_balance_reservation',
      )!;
      // Reproduce a stale projection at the same usable location as the active hold.
      const stale = await draft('RSV-STALE');
      const staleBalance = await f.pool.query(
        `INSERT INTO ${fulfillmentTable(balances)}
          (tenant_id, environment_id, "${balances.legalEntity!.column}", record_id, revision,
           "${relation.relationColumn.physicalName}", "${fulfillmentColumn(balances, 'reservation_balance_remaining_quantity')}",
           "${fulfillmentColumn(balances, 'reservation_balance_unit_id')}")
         VALUES ($1, $2, $3, $4, 1, $5, 2, 'EA')`,
        [
          f.app.runtime.identity.tenantId,
          f.app.runtime.identity.environmentId,
          f.scope,
          fulfillmentProjectionIdentity(
            f.app.runtime.identity,
            f.scope,
            'reservation',
            stale.recordId,
          ),
          stale.recordId,
        ],
      );
      assert.equal(staleBalance.rowCount, 1);
      for (const root of [f.location, undefined]) {
        assert.deepEqual(
          await holds(root),
          ['2', '4'],
          'only the active hold counts alongside a draft with a positive balance',
        );
      }
      // A stale draft balance cannot stand in for the active hold's missing balance.
      const missing = await f.pool.query(
        `UPDATE ${fulfillmentTable(balances)} SET archived_at=transaction_timestamp() WHERE "${relation.relationColumn.physicalName}"=$1`,
        [active.recordId],
      );
      assert.equal(missing.rowCount, 1);
      assert.deepEqual(await holds(f.location), ['—', '—']);
      assert.deepEqual(await holds(), ['—', '—']);
    });
  },
);

test(
  'rooted stock reconciles after a move and isolates companies on the same shelf',
  { timeout: 300_000 },
  async () => {
    await withOrderEntryFixture(async (f) => {
      const east = await shelf(f, 'EAST'),
        west = await shelf(f, 'WEST'),
        aisle = await shelf(f, 'EAST-AISLE'),
        a = await shelf(f, 'SHELF-A'),
        b = await shelf(f, 'SHELF-B');
      const move = async (
        child: typeof a,
        parent: typeof east,
        key = randomUUID(),
      ) => {
        const result = await f.invoke(
          'location_move',
          {
            recordId: child.recordId,
            expectedRevision: child.revision,
            targetId: parent.recordId,
          },
          key,
        );
        assert.ok(result.readBack, JSON.stringify(result));
        return result.readBack;
      };
      const originalKey = randomUUID();
      const moved = await move(a, east, originalKey);
      await move(aisle, east);
      const contained = await move(b, aisle);
      await receive(f, aisle.recordId, '2');
      await receive(f, a.recordId, '7');
      await receive(f, b.recordId, '3');
      const now = new Date().toISOString();
      const order = await f.create('sales_order', {
        customer_party_id: f.customer,
        order_date: now,
        requested_date: now,
        currency: 'CAD',
        notes: null,
        ship_to_name: 'Receiving',
        ship_to_street: '100 Industrial Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
      });
      const line = await f.create(
        'sales_order_line',
        {
          item_id: f.item,
          line_number: '1',
          ordered_quantity: '3',
          unit_id: 'EA',
          unit_price: '12.5',
        },
        { order: order.recordId },
      );
      assert.equal(
        (
          await f.invoke('sales_order_release', {
            recordId: order.recordId,
            expectedRevision: order.revision,
          })
        ).outcome,
        'succeeded',
      );
      const hold = await f.create(
        'reservation',
        {
          item_id: f.item,
          location_id: a.recordId,
          number: 'RSV-TREE',
          quantity: '3',
          reason: 'Customer collection',
          state: option('reservation_state_draft'),
          unit_id: 'EA',
        },
        { order_line: line.recordId },
      );
      assert.equal(
        (
          await f.invoke('reservation_reserve', {
            recordId: hold.recordId,
            expectedRevision: hold.revision,
          })
        ).outcome,
        'succeeded',
      );
      assert.equal(
        (
          await f.invoke('location_update', {
            recordId: b.recordId,
            expectedRevision: contained.revision,
            patch: {
              [ns + ':field.location_status']: status('quarantine'),
              [ns + ':field.location_status_reason']: 'Inspection',
              [ns + ':field.location_status_changed_at']: now,
            },
          })
        ).outcome,
        'succeeded',
      );
      const figures = async (root?: string, company = f.scope) => {
        const row = (await stockRows(f, root, company)).get(f.item);
        assert.ok(row, 'expected the fixture item in Stock by item');
        return row;
      };
      const amount = async (root?: string, company = f.scope) =>
        (await figures(root, company))['On hand'];
      assert.equal(
        await amount(east.recordId),
        '12',
        'the intermediate place contributes its own stock exactly once',
      );
      assert.equal(await amount(west.recordId), '0');
      assert.equal(await amount(), '22');
      const movementEntity = (await governedStorageTarget()).entities.find(
        (e) => e.entityId === ns + ':entity.inventory_movement',
      )!;
      const movement = async () =>
        (
          await f.pool.query(
            'SELECT to_jsonb(m) AS movement FROM ' +
              fulfillmentTable(movementEntity) +
              ' AS m WHERE tenant_id=$1 AND environment_id=$2 ORDER BY record_id',
            [
              f.app.runtime.identity.tenantId,
              f.app.runtime.identity.environmentId,
            ],
          )
        ).rows;
      const original = await movement();
      await move(moved, west);
      assert.deepEqual(await movement(), original);
      assert.equal(await amount(east.recordId), '5');
      assert.equal(await amount(west.recordId), '7');
      assert.equal(
        units(await amount()),
        units(await amount(east.recordId)) +
          units(await amount(west.recordId)) +
          units(await amount(f.location)),
      );
      const stock = await figures(west.recordId);
      assert.deepEqual(
        [stock.Unit, stock.Usable, stock.Reserved, stock.Available],
        ['EA', '7', '3', '4'],
      );
      const remainder = await figures(east.recordId);
      assert.deepEqual(
        [remainder.Usable, remainder.Reserved, remainder.Available],
        ['2', '0', '2'],
      );
      assert.deepEqual(
        [stock.Incoming, stock.Projected],
        ['—', '—'],
        'an unbound input withholds the projection',
      );
      const secondary = (await f.measure('second_company')).companyId as string;
      const releaseRoot = await f.app.runtime.entry.run(
        { headers: {} },
        (view) => view.release.contentHash,
      );
      await provisionInventoryScope(
        f.pool,
        f.app.runtime.identity,
        releaseRoot,
        {
          ...COMPOSED_APPLICATION_INVENTORY_SCOPE,
          legalEntityId: secondary,
          entityCode: 'ENTRY-SECOND',
          entityName: 'Second company',
        },
      );
      await receive(f, a.recordId, '11', secondary);
      assert.equal(
        await amount(west.recordId),
        '7',
        'a second company on the same shelf is isolated',
      );
      assert.equal(await amount(west.recordId, secondary), '11');
      const authored = JSON.parse(
        readFileSync(
          new URL('../../apps/web/release/app.authored.json', import.meta.url),
          'utf8',
        ),
      ) as { surfaces: { surfaceId: string; list?: unknown }[] };
      const list = SurfaceListSchema.parse(
        authored.surfaces.find(
          (s) => s.surfaceId === ns + ':surface.item_stock_list',
        )!.list,
      );
      const readRoot = (root: string) =>
        f.app.runtime.entry.run({ headers: {} }, (view) =>
          f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: ns + ':query.item_stock_list',
            arguments: declaredListArguments(
              list,
              {
                ...readDeclaredListState(list, new URL(f.app.baseUrl)),
                rootRecordId: root,
              },
              {
                mode: 'page',
                now: new Date(),
                queryId: ns + ':query.item_stock_list',
                scopeArguments: scoped(f, 'item_stock_list'),
              },
            ),
          }),
        );
      const active = await readRoot(west.recordId);
      assert.equal(active.outcome, 'exact');
      const unknown = await readRoot(randomUUID());
      assert.equal(unknown.outcome, 'unsupported');
      const target = (await governedStorageTarget()).entities.find(
        (e) => e.entityId === ns + ':entity.location',
      )!;
      // Reproduce a legacy archived descendant with a posted contribution.
      const archived =
        'UPDATE ' +
        fulfillmentTable(target) +
        ' SET archived_at=transaction_timestamp() WHERE record_id=$1';
      await f.pool.query(archived, [b.recordId]);
      assert.equal(
        (await figures(east.recordId))['On hand'],
        '—',
        'archived contributors withhold subtree totals',
      );
      await f.pool.query(
        'UPDATE ' +
          fulfillmentTable(target) +
          ' SET archived_at=NULL WHERE record_id=$1',
        [b.recordId],
      );
      const balances = (await governedStorageTarget()).entities.find(
        (e) => e.entityId === ns + ':entity.posted_stock_balance',
      )!;
      const unitColumn = fulfillmentColumn(
        balances,
        'posted_stock_balance_unit_id',
      );
      const placeColumn = fulfillmentColumn(
        balances,
        'posted_stock_balance_location_id',
      );
      const companyColumn = balances.legalEntity!.column;
      const changeUnit = (unit: string) =>
        f.pool.query(
          'UPDATE ' +
            fulfillmentTable(balances) +
            ' SET "' +
            unitColumn +
            '"=$1 WHERE "' +
            placeColumn +
            '"=$2 AND "' +
            companyColumn +
            '"=$3',
          [unit, aisle.recordId, f.scope],
        );
      assert.equal((await changeUnit('BOX')).rowCount, 1);
      assert.equal(
        (await figures(east.recordId))['On hand'],
        '—',
        'quantities in incompatible units withhold the total',
      );
      await changeUnit('EA');
      const foreign = randomUUID();
      await copyRelationFixtureRow(
        f.pool,
        target.physicalTableName,
        west.recordId,
        { tenant_id: randomUUID(), record_id: foreign },
      );
      assert.equal(
        JSON.stringify(await readRoot(foreign)),
        JSON.stringify(unknown),
        'foreign root refusal bytes',
      );
      await f.measure('deny', undefined, undefined, 'location_read');
      assert.equal(
        JSON.stringify(await readRoot(west.recordId)),
        JSON.stringify(unknown),
        'unreadable root refusal bytes',
      );
      await f.measure('allow', undefined, undefined, 'location_read');
      await f.measure(
        'deny',
        undefined,
        undefined,
        'posted_stock_balance_read',
      );
      assert.equal(
        JSON.stringify(await readRoot(west.recordId)),
        JSON.stringify(unknown),
        'withheld contributor withholds all derived totals',
      );
      await f.measure(
        'allow',
        undefined,
        undefined,
        'posted_stock_balance_read',
      );
      const firstCompany = (
        await stored(f, 'legal_entity', { status: 'legal_entity_status' })
      )
        .filter((r) => r.status === option('legal_entity_status_active'))
        .map((r) => r.record_id!)
        .sort()[0]!;
      const narrowed = await f.pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=$1 WHERE tenant_id=$2 AND environment_id=$3 AND legal_entity_id IS NULL AND revoked_at IS NULL',
        [
          firstCompany,
          f.app.runtime.identity.tenantId,
          f.app.runtime.identity.environmentId,
        ],
      );
      assert.ok(narrowed.rowCount);
      const retry = () =>
        f.invoke(
          'location_move',
          {
            recordId: a.recordId,
            expectedRevision: a.revision,
            targetId: east.recordId,
          },
          originalKey,
        );
      await assert.rejects(
        retry,
        /denied/i,
        'a replay checks current authority for every active company',
      );
    });
  },
);
