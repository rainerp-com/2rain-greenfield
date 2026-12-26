/**
 * HOLDS-HOME-1: the shipped application as it will be once the built-in orders
 * are gone. The sales and purchasing modules and all that names them are taken
 * out of the authored definition; the hold and its balance stay, listed in the
 * stock module. No product code does this: it is the experiment that says what
 * still leans on the built-in orders, and the ground the holds are tested on.
 */
import {
  composedListSpecs,
  declareLists,
  ITEM_BUYING_LIST,
  ITEM_STOCK_LIST,
} from '../../packages/domain/src/app/list-declarations.js';
import {
  BUILT_IN_COSTS,
  itemCostSources,
} from '../../packages/domain/src/inventory/valuation.js';
import { linePricing } from '../../packages/domain/src/app/builder.js';
import { customerCreditQueries } from '../../packages/domain/src/party/credit.js';
import { dropDanglingReadModels } from './drop-dangling-read-models.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const HOLDS = new Set([
  `${NS}:entity.reservation`,
  `${NS}:entity.reservation_balance`,
]);
const HOME = `${NS}:module.inventory`;

/** Each collection of an application and the key that names its members. */
const KEYS = {
  entities: 'entityId',
  relations: 'relationId',
  fields: 'fieldId',
  stateMachines: 'machineId',
  storageMappings: 'storageMappingId',
  permissions: 'permissionId',
  queries: 'queryId',
  operations: 'operationId',
  surfaces: 'surfaceId',
  assertions: 'assertionId',
} as const;

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const target = (value: unknown) =>
  isRow(value) ? String(value.targetId) : undefined;

/** Every ID a definition gives out: its own, and those of definitions in it. */
function idsOf(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) for (const one of value) idsOf(one, into);
  if (!isRow(value)) return;
  const kind = String(value.kind);
  if (kind.endsWith('Definition')) {
    const own = Object.entries(value).filter(
      ([key, id]) =>
        typeof id === 'string' &&
        id.startsWith(`${NS}:`) &&
        kind.toLowerCase().includes(key.slice(0, -2).toLowerCase()) &&
        key.endsWith('Id'),
    );
    for (const [, id] of own) into.add(String(id));
  }
  for (const inner of Object.values(value)) idsOf(inner, into);
}
const CUT = Symbol('cut');
const NOTHING_LEFT = Symbol('nothing left');
/** `value` without the list members that name something gone; or CUT. */
function trimmed(value: unknown, gone: ReadonlySet<string>): unknown {
  if (typeof value === 'string') return gone.has(value) ? CUT : value;
  if (Array.isArray(value)) {
    const left = value
      .map((one) => trimmed(one, gone))
      .filter((one): boolean => one !== CUT);
    return value.length > 0 && left.length === 0 ? NOTHING_LEFT : left;
  }
  if (!isRow(value)) return value;
  const kept: Row = {};
  for (const [key, inner] of Object.entries(value)) {
    const left = trimmed(inner, gone);
    if (left === CUT) return CUT;
    // A list of which nothing is left is left out, as one never declared.
    if (left !== NOTHING_LEFT) kept[key] = left;
  }
  return kept;
}

export interface WithoutOrders {
  readonly authored: Row;
  /** Definitions of other modules that went too, for they named what is gone. */
  readonly cut: readonly string[];
  /** Definitions of the holds that had to be mended by hand to stay. */
  readonly mended: readonly string[];
}

export function withoutBuiltInOrders(
  shipped: Row,
  /** Sales alone, where a test needs receipts at cost (COST-HOME-1). */
  modules: readonly ('sales' | 'purchasing')[] = ['sales', 'purchasing'],
): WithoutOrders {
  const GONE = new Set(modules.map((name) => `${NS}:module.${name}`));
  const app = structuredClone(shipped);
  const rows = (name: string) => app[name] as Row[];
  const names = Object.entries(KEYS);
  const mended: string[] = [];
  const gone = new Set<string>(GONE);
  const goneEntities = new Set(
    rows('entities')
      .filter(
        (e) => GONE.has(target(e.module)!) && !HOLDS.has(String(e.entityId)),
      )
      .map((e) => String(e.entityId)),
  );
  const drop = (name: keyof typeof KEYS, out: (row: Row) => boolean) => {
    app[name] = rows(name).filter((row) => {
      if (!out(row)) return true;
      gone.add(String(row[KEYS[name]]));
      idsOf(row, gone);
      return false;
    });
  };
  /** The record a definition is about, by whichever key says so. */
  const about = (row: Row): string | undefined =>
    target(row.entity) ??
    target(row.sourceEntity) ??
    target(row.resource) ??
    target((row.effect as Row | undefined)?.entity);
  drop('entities', (e) => goneEntities.has(String(e.entityId)));
  drop(
    'relations',
    (r) =>
      goneEntities.has(target(r.sourceEntity)!) ||
      goneEntities.has(target(r.targetEntity)!),
  );
  for (const name of [
    'fields',
    'stateMachines',
    'storageMappings',
    'permissions',
    'queries',
    'operations',
  ] as const)
    drop(name, (row) => goneEntities.has(about(row)!));
  // What the two modules give out beside their records, but for the holds.
  for (const name of ['queries', 'operations', 'surfaces'] as const)
    drop(
      name,
      (row) =>
        GONE.has(target(row.module)!) &&
        !HOLDS.has(about(row)!) &&
        !/:(?:surface|operation)\.reservation_/u.test(String(row[KEYS[name]])),
    );
  drop('assertions', (row) =>
    [...goneEntities].some((id) =>
      String(row.assertionId).startsWith(id.replace(':entity.', ':assertion.')),
    ),
  );
  // The holds join the stock module, after what it lists already.
  for (const [name] of names)
    for (const row of rows(name))
      if (GONE.has(target(row.module)!)) {
        (row.module as Row).targetId = HOME;
        if (typeof row.orderKey === 'number') row.orderKey += 1000;
      }
  app.modules = rows('modules').filter((m) => !GONE.has(String(m.moduleId)));
  // The holds' pages stand under Sales orders; here under the stock documents.
  for (const page of rows('surfaces'))
    if (/:surface\.reservation/u.test(String(page.surfaceId))) {
      mended.push(String(page.surfaceId));
      const workspace = page.workspace as Row;
      workspace.ownerSurfaceId = `${NS}:surface.inventory_transaction_list`;
      (workspace.entry as Row).authorizationQueryId =
        `${NS}:query.inventory_transaction_list`;
    }
  // A plain list of the holds stays where its figures of what was shipped go.
  const kept = new Set(rows('queries').map((q) => String(q.queryId)));
  for (const query of rows('queries'))
    if (
      HOLDS.has(about(query)!) &&
      Object.values(
        (query.readModel as { queries: Row } | undefined)?.queries ?? {},
      ).some((read) => !kept.has(target(read)!))
    ) {
      mended.push(String(query.queryId));
      delete query.readModel;
    }
  // As the product declares what an item costs for what is left (COST-HOME-1).
  const costs = new Set(itemCostSources(NS, rows('queries')));
  for (const query of rows('queries')) {
    const model = query.readModel as
      { binding: string; queries: Row } | undefined;
    // The value of an item, and the cost of a shipment, an invoice and an order.
    if (model && 'inventory_movement' in model.queries)
      model.queries = Object.fromEntries(
        Object.entries(model.queries).filter(
          ([local]) => costs.has(local) || !BUILT_IN_COSTS.includes(local),
        ),
      );
  }
  // The customer's page reads as the product declares it for what is left.
  const [credit] = customerCreditQueries(NS, rows('queries'));
  app.queries = rows('queries').map((query) =>
    credit && query.queryId === credit.queryId ? credit : query,
  );
  // So does what prices a line: the sales order, or the catalog itself.
  delete app.resolvedValues;
  Object.assign(app, linePricing(NS, rows('entities')));
  const asked = new Set(rows('queries').map((q) => String(q.queryId)));
  dropDanglingReadModels(app);
  for (const { queryId } of rows('queries')) asked.delete(String(queryId));
  for (const queryId of asked) gone.add(queryId);

  // The two stock lists as the product declares them for what is left.
  const lists = composedListSpecs(
    NS,
    new Set(rows('queries').map((q) => String(q.queryId))),
  );
  app.surfaces = declareLists(NS, rows('surfaces'), {
    [ITEM_STOCK_LIST]: lists[ITEM_STOCK_LIST]!,
    [ITEM_BUYING_LIST]: lists[ITEM_BUYING_LIST]!,
  });

  const cut: string[] = [...asked];
  const own = new Set(gone);
  for (let changed = true; changed;) {
    changed = false;
    for (const [name, key] of names)
      app[name] = rows(name).flatMap((row) => {
        const left = trimmed(row, gone);
        if (left !== CUT) return [left as Row];
        gone.add(String(row[key]));
        idsOf(row, gone);
        if (!own.has(String(row[key]))) cut.push(String(row[key]));
        changed = true;
        return [];
      });
  }
  return { authored: app, cut: cut.sort(), mended: mended.sort() };
}
