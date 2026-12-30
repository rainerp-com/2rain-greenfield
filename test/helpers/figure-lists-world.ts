/**
 * LIST-SPEED-1: a company with 10,000 records in lists that work figures out:
 * its own kilns with their firings, and the built-in items with their stock and,
 * on the frozen design, the retired orders. Kilns are a test case only: no runtime code knows them. The rows are
 * written straight into the tables the design was given, with triggers off, and
 * the list is read as its page reads it.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type pg from 'pg';

import {
  declaredListArguments,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { firstPartyAuthored } from './customization-fixture.js';
import { keyedRelease } from './keyed-release.js';
import {
  entity,
  field,
  hide,
  relation,
  shopOf,
  technicianRole,
} from './role-reads-fixture.js';
import { writableColumns } from './unit-stock-world.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
export const KILN = 'custom_kilns';
export const FIRING = 'custom_firings';
export const LOAD = `${FIRING}_lines`;
export const KILNS = `${N}surface.${KILN}_list`;
export const STOCK = `${N}surface.item_stock_list`;
export const SALES = `${N}surface.sales_order_list`;
export const BUYING = `${N}surface.item_buying_list`;

const number = (label: string) => ({ label, type: 'decimal', scale: 2 });
const type = (label: string, more: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
/** A type with more texts than a search key takes: its last one stands outside
 * the key, and has no folded copy. */
export const GLAZE = 'custom_glazes';
export const NICKNAME = 'Nickname';
const texts = Array.from({ length: 12 }, (_, at) => ({
  label: `Remark ${String(at + 1)}`,
  type: 'text',
}));
const state = (local: string) => `${N}state.${local}`;

const DESIGN: readonly unknown[] = [
  {
    kind: 'changeSet',
    patches: [
      type('Kilns', [number('Level'), { label: 'Promised', type: 'date' }]),
      link(KILN, 'Keeper', 'party'),
      {
        kind: 'declareLifecycle',
        entity: entity(KILN),
        initial: 'Cold',
        states: [{ label: 'Cold' }, { label: 'Hot' }],
        transitions: [
          { label: 'Heat', from: 'Cold', to: 'Hot' },
          { label: 'Cool', from: 'Hot', to: 'Cold' },
        ],
      },
      type('Firings'),
      {
        kind: 'addLineTable',
        entity: entity(FIRING),
        label: 'Loads',
        fields: [
          { label: 'What', type: 'text', required: true },
          { ...number('Quantity'), required: true },
          number('Used'),
        ],
      },
      link(LOAD, 'Kiln', KILN),
      type('Glazes', [...texts, { label: NICKNAME, type: 'text' }]),
      {
        kind: 'declareLifecycle',
        entity: entity(FIRING),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Burning' }, { label: 'Done' }],
        transitions: [
          { label: 'Light', from: 'Planned', to: 'Burning' },
          { label: 'Finish', from: 'Burning', to: 'Done' },
        ],
      },
    ],
  },
];
const lateKilns = {
  kind: 'declareStepDeadline',
  entity: entity(KILN),
  state: state(`${KILN}_hot`),
  dayField: field(`${KILN}_promised`),
};
/** Whoever has the role sees the kilns they keep, and no other. */
const ownKilns = { ...hide(KILN), ownBy: relation(`${KILN}_keeper`) };

/** A figure an engine works out for every kiln, which a list may be sorted by. */
export const DAYS_LATE = `northstar.steps:figure.late_${KILN}`;
export const FIGURE = (name: string) => `${N}list_figure.${KILN}_list_${name}`;
const BAND = (name: string) => `${N}list_band.${KILN}_list_${name}`;

/** Figures on the kilns' own list, in the words every list has for them. */
function withFigures(authored: Row): Row {
  const query = (local: string) => ({
    kind: 'queryReference',
    schemaVersion: 'v6',
    targetId: `${N}query.${local}`,
  });
  const rows = {
    query: query(`${LOAD}_list`),
    match: relation(`${LOAD}_kiln`),
    relation: true,
    quantity: field(`${LOAD}_quantity`),
  };
  const within = (...states: string[]) => ({
    relation: relation(`${LOAD}_parent`),
    query: query(`${FIRING}_list`),
    field: `${N}derived_state_field.machine.${FIRING}`,
    values: states.map((one) => state(`${FIRING}_${one}`)),
  });
  const figures = {
    sums: [
      { figureId: FIGURE('loaded'), rows, sum: 'rows' },
      {
        figureId: FIGURE('done'),
        rows,
        within: within('done'),
        sum: 'rows',
      },
      {
        figureId: FIGURE('open'),
        rows,
        within: within('burning'),
        settled: field(`${LOAD}_used`),
        sum: 'remaining',
      },
    ],
    totals: [
      {
        figureId: FIGURE('left'),
        plus: [{ field: field(`${KILN}_level`) }],
        minus: [{ figure: FIGURE('open') }],
      },
    ],
    bands: [
      {
        figureId: FIGURE('state'),
        of: FIGURE('left'),
        cases: [
          { value: BAND('short'), label: 'Too much', below: { value: '0' } },
        ],
        otherwise: { value: BAND('fine'), label: 'Fine' },
      },
    ],
  };
  const surfaces = (authored.surfaces as Row[]).map((surface) => {
    if (surface.surfaceId !== KILNS) return surface;
    const list = surface.list as Row & { columns: Row[]; views: Row[] };
    const shown = (['loaded', 'done', 'open', 'left'] as const).map(
      (name, index) => ({
        columnId: `${N}list_column.${KILN}_list_${name}`,
        field: FIGURE(name),
        label: name,
        orderKey: 500 + index,
        role: 'value',
        priority: 50 + index,
        sortable: false,
      }),
    );
    const slots = surface.slots as Row[];
    return {
      ...surface,
      slots: slots.some(({ slot }) => slot === 'savedViews')
        ? slots
        : [
            ...slots,
            {
              ...slots[0]!,
              slot: 'savedViews',
              slotId: `${N}slot.${KILN}_list_saved_views`,
              orderKey: 15,
            },
          ],
      list: {
        ...list,
        columns: [
          ...list.columns,
          ...shown,
          {
            columnId: DAYS_LATE,
            field: DAYS_LATE,
            figure: true,
            label: 'Days late',
            orderKey: 600,
            role: 'value',
            priority: 60,
            sortable: true,
          },
        ],
        figures,
        views: [
          ...(list.views.length
            ? list.views
            : [
                {
                  viewId: `${N}list_view.${KILN}_list_all`,
                  label: 'All',
                  orderKey: 10,
                  filters: [],
                },
              ]),
          {
            viewId: `${N}list_view.${KILN}_list_short`,
            label: 'Too much',
            orderKey: 900,
            filters: [],
            band: { figure: FIGURE('state'), values: [BAND('short')] },
          },
        ],
      },
    };
  });
  return { ...authored, surfaces };
}

export function figureListsRelease(...more: readonly unknown[]) {
  const { authored, said } = shopOf(
    DESIGN,
    (made: Row) => technicianRole(made),
    lateKilns,
    ownKilns,
    ...more,
  );
  assert.equal(said, null);
  // Installed as a next version of the shipped application.
  return keyedRelease({
    ...withFigures(authored),
    package: (firstPartyAuthored as Row).package,
  });
}

export interface ListAsk {
  readonly surface: string;
  readonly view?: string;
  readonly search?: string;
  readonly sort?: { readonly field: string; readonly descending?: true };
  readonly pageSize?: number;
  /** Narrowed to these records, or to those that hold one by a link. */
  readonly narrow?: Readonly<Record<string, unknown>>;
  readonly matchMode?: 'begins' | 'exactly' | 'nearly';
}

/** The cursor of another page of the same list, `offset` rows from its start. */
export function cursorAt(cursor: string, offset: number): string {
  const { checksum, ...page } = JSON.parse(
    Buffer.from(cursor, 'base64url').toString('utf8'),
  ) as Row;
  assert.ok(checksum);
  const moved = { ...page, offset };
  return Buffer.from(
    canonicalize({
      ...moved,
      checksum: createHash('sha256').update(canonicalize(moved)).digest('hex'),
    }),
  ).toString('base64url');
}

/** One page of a list, asked for with the page's own arguments. */
export function listAsker(
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string = COMPANY,
) {
  return async (ask: ListAsk, cursor: string | null = null) => {
    const surface = readCompiledSurfaceManifest(view).surfaces.find(
      (one) => one.surfaceId === ask.surface,
    );
    assert.ok(surface?.list, `no list ${ask.surface}`);
    const binding = readCompiledSurfaceDataBinding(view, surface);
    const list = { ...surface.list, pageSize: ask.pageSize ?? 100 };
    const url = new URL('http://list.local/');
    if (ask.view) {
      const chosen = list.views.find(({ label }) => label === ask.view);
      assert.ok(chosen, `no view ${ask.view}`);
      url.searchParams.set('view', chosen.viewId);
    }
    if (ask.search) url.searchParams.set('q', ask.search);
    const args = declaredListArguments(list, readDeclaredListState(list, url), {
      mode: 'page',
      now: new Date(),
      queryId: binding.query.queryId,
      scopeArguments: {
        [binding.query.legalEntityScope!.operand.parameterId]: company,
      },
    } as never) as unknown as { list: Row };
    const answer = await gateway.invoke(
      view as never,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: binding.query.queryId,
        arguments: {
          ...args,
          list: {
            ...args.list,
            ...ask.narrow,
            ...(ask.matchMode && { matchMode: ask.matchMode }),
            ...(ask.search !== undefined && { search: ask.search }),
            ...(ask.sort && {
              sort: [
                {
                  fieldId: ask.sort.field,
                  direction: ask.sort.descending ? 'descending' : 'ascending',
                },
              ],
            }),
            cursor,
          },
        },
      } as never,
    );
    return {
      records: answer.records,
      total: answer.listCoverage!.totalCount,
      next: answer.listCoverage!.nextCursor,
    };
  };
}

type Table = ReturnType<typeof tableOf>;
export const tableOf = (storage: StorageTargetPayloadV1, local: string) => {
  const found = storage.entities.find((e) => e.entityId === entity(local));
  assert.ok(found, `no table for ${local}`);
  return {
    name: `north_star_module.${found.physicalTableName}`,
    found,
    column: (fieldId: string) => {
      const column =
        found.columns.find((c) => c.canonicalFieldId === fieldId) ??
        found.derivedStateFields.find((c) => c.fieldId === fieldId);
      assert.ok(column, `no column ${fieldId}`);
      return column.physicalName;
    },
    link: (relationId: string) =>
      storage.relations.find((r) => r.relationId === relationId)!.relationColumn
        .physicalName,
  };
};

type Database = { query: pg.Pool['query'] };
export const RECORDS = 10_000;
/** Of them, those anything is said about: ten lines each. */
const USED = 1_500;

/**
 * Fills both lists. Each row is a copy of one the start of the application made
 * and put away, so it holds whatever its table asks for; only what is said here
 * differs. `writer` has its triggers off.
 */
export async function fillFigureLists(
  writer: Database,
  storage: StorageTargetPayloadV1,
  at: {
    readonly tenant: string;
    readonly environment: string;
    /** The company the records are of, where it is not the test's own. */
    readonly company?: string;
    readonly otherCompany: string;
    /** The person records of whoever sees all, and of whoever sees their own. */
    readonly keepers: readonly [string, string];
  },
  records = RECORDS,
) {
  const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
  // A made-up ID of the kind the product gives out.
  const id = (seed: string, n = 'g') =>
    `overlay(overlay(md5('${seed}' || (${n})) placing '4' from 13) placing '8' from 17)::uuid`;
  // Every other sixth record is used, so that they lie across the whole list.
  const used = (n: string) =>
    `((${n}) % ${String(Math.min(USED, records))}) * ${String(Math.max(1, Math.floor(records / USED)))} + 1`;
  const copy = async (
    local: string,
    count: number,
    changes: Readonly<Record<string, string>>,
    company: string = at.company ?? COMPANY,
  ) => {
    const { name, found } = tableOf(storage, local);
    const columns = (await writableColumns(writer, name)).split(',');
    const set: Record<string, string> = {
      tenant_id: `${text(at.tenant)}::uuid`,
      environment_id: `${text(at.environment)}::uuid`,
      legal_entity_id: `${text(company)}::uuid`,
      revision: '1',
      archived_at: 'NULL',
      ...changes,
    };
    const template = await writer.query(`SELECT 1 FROM ${name} LIMIT 1`);
    // A table nothing was ever written to has all its columns said here.
    const from = template.rowCount
      ? `(SELECT * FROM ${name} ORDER BY record_id LIMIT 1) r CROSS JOIN`
      : '';
    await writer.query(
      `INSERT INTO ${name} (${columns.join(', ')})
       SELECT ${columns
         .map((column) => {
           const bare = column.replaceAll('"', '');
           assert.ok(from || set[bare], `${local} ${bare} has no value`);
           return set[bare] ?? `r.${column}`;
         })
         .join(', ')}
         FROM ${from} generate_series(1, ${String(count)}) g`,
    );
    assert.ok(found);
  };
  const option = (name: string) => text(`${N}option.${name}`);
  const [kiln, firing, load] = [KILN, FIRING, LOAD].map((local) =>
    tableOf(storage, local),
  ) as [Table, Table, Table];
  const kilns = (seed: string) => ({
    record_id: id(seed),
    [kiln.column(field(`${KILN}_name`))]: `'Kiln ' || lpad(g::text, 6, '0')`,
    [kiln.column(field(`${KILN}_level`))]: '(g % 50)::numeric',
    [kiln.column(`${N}derived_state_field.machine.${KILN}`)]:
      `CASE WHEN g % 3 = 0 THEN ${text(state(`${KILN}_hot`))} ELSE ${text(state(`${KILN}_cold`))} END`,
    [kiln.column(field(`${KILN}_promised`))]:
      "CASE WHEN g % 5 > 0 THEN date '2026-01-01' + g % 300 END",
    [kiln.link(relation(`${KILN}_keeper`))]:
      `(CASE WHEN g % 20 = 1 THEN ${text(at.keepers[1])} ELSE ${text(at.keepers[0])} END)::uuid`,
  });
  const firings = (seed: string) => ({
    record_id: id(seed),
    [firing.column(field(`${FIRING}_name`))]: `'Firing ' || g`,
    [firing.column(`${N}derived_state_field.machine.${FIRING}`)]:
      `(ARRAY[${['planned', 'burning', 'done'].map((one) => text(state(`${FIRING}_${one}`))).join(', ')}])[g % 3 + 1]`,
  });
  const loads = (seed: string, of: string, parent: string) => ({
    record_id: id(seed),
    archived_at: 'CASE WHEN g % 97 = 0 THEN now() END',
    [load.column(field(`${LOAD}_line_number`))]: '(g % 10 + 1)::numeric',
    [load.column(field(`${LOAD}_what`))]: `'Load ' || g`,
    [load.column(field(`${LOAD}_quantity`))]: '(g % 7 + 1)::numeric',
    [load.column(field(`${LOAD}_used`))]:
      'CASE WHEN g % 4 = 0 THEN 9 WHEN g % 4 = 1 THEN 1 END::numeric',
    [load.link(relation(`${LOAD}_kiln`))]: id(of, used('g')),
    [load.link(relation(`${LOAD}_parent`))]: id(parent, '(g - 1) / 10 + 1'),
  });
  const lines = Math.min(USED, records) * 10;
  await copy(KILN, records, kilns('kiln'));
  await copy(FIRING, lines / 10, firings('firing'));
  await copy(LOAD, lines, loads('load', 'kiln', 'firing'));
  // Another company has its own, which count nowhere here.
  await copy(KILN, 1_000, kilns('far-kiln'), at.otherCompany);
  await copy(FIRING, 100, firings('far-firing'), at.otherCompany);
  await copy(
    LOAD,
    1_000,
    loads('far', 'far-kiln', 'far-firing'),
    at.otherCompany,
  );

  const item = tableOf(storage, 'item');
  const its = (name: string) => item.column(field(`item_${name}`));
  await copy('item', records, {
    record_id: id('item'),
    [its('sku')]: `'S-' || lpad(g::text, 6, '0')`,
    [its('name')]: `'Sample ' || g`,
    [its('reorder_rule')]: option('item_reorder_rule_manual'),
    [its('inventory_policy')]: option('item_inventory_policy_stocked'),
    [its('reorder_point')]: 'CASE WHEN g % 8 = 1 THEN 5 END::numeric',
    [its('reorder_up_to')]: 'CASE WHEN g % 8 = 1 THEN 20 END::numeric',
  });
  const place = tableOf(storage, 'location');
  for (const [seed, status] of [
    ['here', 'usable'],
    ['aside', 'quarantine'],
  ] as const)
    await copy('location', 1, {
      record_id: id(seed),
      [place.column(field('location_code'))]: text(`LS-${seed}`),
      [place.column(field('location_status'))]: option(
        `location_status_${status}`,
      ),
    });
  const placed = (n: string) =>
    `(CASE WHEN (${n}) % 2 = 0 THEN ${id('here', '1')} ELSE ${id('aside', '1')} END)::text`;
  const balance = tableOf(storage, 'posted_stock_balance');
  const has = (name: string) =>
    balance.column(field(`posted_stock_balance_${name}`));
  await copy('posted_stock_balance', Math.min(USED, records) * 2, {
    record_id: id('balance'),
    [has('item_id')]: `${id('item', used('g / 2'))}::text`,
    [has('location_id')]: placed('g'),
    [has('posted_quantity')]: '(g % 30)::numeric',
    [has('unit_id')]: `'EA'`,
  });
  // Items are shared: another company's stock of the same ones counts nowhere.
  await copy(
    'posted_stock_balance',
    Math.min(USED, records),
    {
      record_id: id('far-balance'),
      [has('item_id')]: `${id('item', used('g'))}::text`,
      [has('location_id')]: `${id('here', '1')}::text`,
      [has('posted_quantity')]: '1000::numeric',
      [has('unit_id')]: `'EA'`,
    },
    at.otherCompany,
  );
  const hold = tableOf(storage, 'reservation');
  const held = (name: string) => hold.column(field(`reservation_${name}`));
  const kept = tableOf(storage, 'reservation_balance');
  await copy('reservation', Math.min(USED, records), {
    record_id: id('hold'),
    [held('number')]: `'H-LS-' || g`,
    [held('state')]: option('reservation_state_active'),
    [held('item_id')]: `${id('item', used('g'))}::text`,
    [held('location_id')]: placed('g'),
    [held('quantity')]: '2',
  });
  await copy('reservation_balance', Math.min(USED, records), {
    record_id: id('kept'),
    [kept.column(field('reservation_balance_remaining_quantity'))]:
      '(g % 3)::numeric',
    [kept.column(field('reservation_balance_unit_id'))]: `'EA'`,
    [kept.link(relation('reservation_balance_reservation'))]: id('hold'),
  });
  // Only the frozen design has the retired orders (BUILT-IN-OUT-1).
  const retired = storage.entities.some(
    (e) => e.entityId === entity('sales_order_line'),
  );
  for (const [order, done, amount] of retired
    ? ([
        ['purchase_order', 'purchase_order_received', 'received'],
        ['sales_order', 'sales_order_shipped', 'shipped'],
      ] as const)
    : []) {
    const [head, line, part] = [order, `${order}_line`, done].map((local) =>
      tableOf(storage, local),
    ) as [Table, Table, Table];
    await copy(order, lines / 20, {
      record_id: id(order),
      [head.column(field(`${order}_number`))]: `'LS-${order}-' || g`,
      [head.column(`${N}derived_state_field.machine.${order}_lifecycle`)]:
        `CASE WHEN g % 3 = 0 THEN ${text(state(`${order}_draft`))} ELSE ${text(state(`${order}_released`))} END`,
    });
    await copy(`${order}_line`, lines / 2, {
      record_id: id(`${order}_line`),
      [line.column(field(`${order}_line_line_number`))]:
        '(g % 10 + 1)::numeric',
      [line.column(field(`${order}_line_item_id`))]:
        `${id('item', used('g'))}::text`,
      [line.column(field(`${order}_line_ordered_quantity`))]:
        order === 'sales_order'
          ? '(CASE WHEN g % 100 < 25 THEN 60 ELSE g % 9 + 1 END)::numeric'
          : '(g % 9 + 1)::numeric',
      [line.link(relation(`${order}_line_order`))]: id(
        order,
        '(g - 1) / 10 + 1',
      ),
    });
    await copy(done, lines / 4, {
      record_id: id(done),
      [part.column(field(`${done}_${amount}_quantity`))]:
        '(g % 4 + 1)::numeric',
      [part.column(field(`${done}_unit_id`))]: `'EA'`,
      [part.link(relation(`${done}_order_line`))]: id(`${order}_line`, 'g * 2'),
    });
  }
  await writer.query('ANALYZE');
}
