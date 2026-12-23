/**
 * QUANTITY-1: the figures each block has today beside the one account, for one
 * record, read as the signed-in person and as the application's own login.
 * `differences` names every figure that is not the same; it judges none.
 */
import type { Pool } from 'pg';

import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  loadServingRelease,
  readVerifiedServing,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';

import {
  accountsToOrder,
  lineAccounts,
  type LineAccount,
} from '../../packages/canonical-model/src/line-account.js';
import type { RecordSupply } from '../../packages/canonical-model/src/ordered-for.js';
import {
  decimalUnits,
  unitsDecimal,
  type LineStockFigure,
} from '../../packages/canonical-model/src/line-stock.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import {
  readAccountStock,
  readLineAccounts,
} from '../../packages/postgres-provider/src/line-account-read.js';
import { frozenLineStockBindings } from '../../packages/postgres-provider/src/line-stock-guard.js';
import {
  freeOnShelves,
  lineStockHoldIdentityKey,
} from '../../packages/postgres-provider/src/line-stock-hold.js';
import { moduleRead } from '../../packages/postgres-provider/src/stock-numbers-read.js';
import type { LineStockPositionGateway } from '../../apps/web/src/line-position.js';
import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';

export interface Beside {
  readonly page: readonly LineStockFigure[];
  readonly accounts: readonly LineAccount[];
}

export async function besideOf(
  view: RequestRuntimeView,
  reader: Pool,
  positions: LineStockPositionGateway,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<Beside> {
  const catalog = view.projections.operation.payload;
  const bound = frozenLineStockBindings(catalog).filter(
    ({ binding }) => binding.host.entity === record.entityId,
  );
  if (bound.length !== 1) throw new Error('expected one stock line table');
  const [page] = await positions(view, company, record);
  if (page?.status !== 'ready') throw new Error('the page shows no figures');
  const target = await storageOf(reader, view);
  const context = trustedContextForRequestRuntimeView(view);
  const accounts = await withTrustedRequestRead(reader, context, (client) =>
    readLineAccounts(
      client,
      { view, target, catalog, ...bound[0]!, scope: context, company },
      record.recordId,
      true,
    ),
  );
  return { page: page.lines, accounts };
}

const less = (a: string | null, b: string | null) =>
  a === null || b === null
    ? null
    : unitsDecimal(decimalUnits(a) - decimalUnits(b));

/** "figure: page 7, account 0", for every line and figure both have. */
export function differences({ page, accounts }: Beside): string[] {
  return page.flatMap((old) => {
    const now = accounts.find((a) => a.lineId === old.lineId);
    if (!now) return [`line ${String(old.lineNumber)}: no account`];
    const pairs: [string, string | null, string | null][] = [
      ['ordered', old.ordered, now.asked.quantity],
      ['taken', old.taken, now.taken.quantity],
      ['putBack', old.putBack, now.putBack.quantity],
      ['out', less(old.taken, old.putBack), now.out.quantity],
      ['notAgain', old.notAgain ?? '0', now.closed.quantity],
      ['owed', old.owed, now.toTake.quantity],
      // The page has taken off what credits took back already.
      ...(old.billed === undefined
        ? []
        : ([
            [
              'billed',
              old.billed,
              less(now.billed.quantity, now.credited.quantity),
            ],
            ['toBill', old.toBill ?? null, now.toBill.quantity],
            ['kept', old.credit?.stillOut ?? '0', now.kept.quantity ?? '0'],
          ] as [string, string | null, string | null][])),
    ];
    return pairs.flatMap(([name, was, is]) =>
      was === is ? [] : [`${name}: page ${String(was)}, account ${String(is)}`],
    );
  });
}

/** "Ordered for this record" beside the account: what each line still needs,
 * what is held for it and what is still to order. No bookings are asked. */
export async function orderDifferences(
  view: RequestRuntimeView,
  reader: Pool,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
  supply: RecordSupply & { readonly status: 'ready' },
): Promise<string[]> {
  const catalog = view.projections.operation.payload;
  const bound = frozenLineStockBindings(catalog).find(
    ({ binding }) => binding.host.entity === record.entityId,
  )!;
  const target = await storageOf(reader, view);
  const scope = trustedContextForRequestRuntimeView(view);
  const { stock, free } = await moduleRead(reader, view, async (client) => {
    const stock = await readAccountStock(
      client,
      { view, target, catalog, ...bound, scope, company },
      { hostIds: [record.recordId] },
      true,
    );
    const free = await freeOnShelves(
      client,
      target,
      scope,
      company,
      stock.lines.flatMap(({ item, location }) =>
        item && location ? [{ item, location }] : [],
      ),
    );
    return { stock, free };
  });
  const shelf = new Map(
    stock.lines.map((l) => [
      l.id,
      l.item && l.location
        ? lineStockHoldIdentityKey(l.item, l.location)
        : null,
    ]),
  );
  // Lines share a shelf in the order the page shows them.
  const all = lineAccounts(stock.facts);
  const accounts = supply.lines.map((line) =>
    all.find((a) => a.lineId === line.lineId)!,
  );
  const toOrder = accountsToOrder(
    accounts,
    new Map(
      supply.lines.map((line) => [
        line.lineId,
        {
          fromStock: line.fromStock,
          toCome: line.owed,
          orders: line.orders,
          shelf: shelf.get(line.lineId) ?? null,
        },
      ]),
    ),
    free,
  );
  return supply.lines.flatMap((line, k) => {
    const { toTake, booked } = accounts[k]!;
    const need = toTake.quantity?.startsWith('-') ? '0' : toTake.quantity;
    return (
      [
        ['owed', line.owed, line.fromStock ? need : line.owed],
        ['held', line.held, booked.quantity],
        ['toOrder', line.toOrder, toOrder[k]!.quantity],
      ] as const
    ).flatMap(([name, was, is]) =>
      was === is ? [] : [`${name}: page ${String(was)}, account ${String(is)}`],
    );
  });
}

/** The account of a record's lines in a company that people run on the staff
 * pages: read from its database as the application's own login. */
export async function accountsInCompany(
  f: BrowserStaffFixture,
  entityId: string,
  recordId: string,
): Promise<readonly LineAccount[]> {
  const pool = f.review!.runtime;
  const service = await new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId: f.realm.tenantId,
    environmentId: f.realm.environmentId,
    principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
  })).enter({});
  const pointer = await readVerifiedServing(pool, service);
  const serving = await loadServingRelease(pool, service, pointer!.releaseId);
  const payload = (family: string) =>
    serving.projection(family).payload as unknown;
  const catalog = payload(PROJECTION_FAMILY_IDS.operationCatalog);
  const bound = frozenLineStockBindings(catalog).find(
    ({ binding }) => binding.host.entity === entityId,
  )!;
  // Every family of the serving release a request's view has.
  const of = (family: Parameters<typeof serving.projection>[0]) =>
    serving.projection(family) as never;
  const view = {
    projections: {
      agent: of(PROJECTION_FAMILY_IDS.agentDiscovery),
      catalog: of(PROJECTION_FAMILY_IDS.semanticModel),
      operation: of(PROJECTION_FAMILY_IDS.operationCatalog),
      query: of(PROJECTION_FAMILY_IDS.queryCatalog),
      surface: of(PROJECTION_FAMILY_IDS.surfaceManifest),
    },
  };
  return withTrustedRequestRead(pool, service, (client) =>
    readLineAccounts(
      client,
      {
        view,
        target: payload(
          PROJECTION_FAMILY_IDS.storageTarget,
        ) as StorageTargetPayloadV1,
        catalog,
        ...bound,
        scope: service,
        company: f.company,
      },
      recordId,
      true,
    ),
  );
}
