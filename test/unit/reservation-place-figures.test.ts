/**
 * BUILDER-RESERVE-PLACE-1: the stock figures of a read line's item at its
 * place, through the release's own stock read model and reservation queries.
 *
 * The view carries the real compiled application's catalogs. The gateway
 * double serves those queries as the policy gateway and interpreter do:
 * the read grant per query, one company per scoped read, archiving, exact
 * field filters echoed in list coverage, paging by cursor, values only for
 * the query's selections. The stock read model is answered by the real
 * `fulfillmentReadModel`, re-entering the double for its dependency reads.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import {
  lowerQueryPredicate,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { fulfillmentProjectionIdentity } from '../../packages/postgres-provider/src/fulfillment.js';
import { fulfillmentReadModel } from '../../packages/postgres-provider/src/fulfillment-read-model.js';
import { reservationCapacity } from '../../packages/postgres-provider/src/reservation-capacity.js';
import type { ReservationLineRead } from '../../packages/postgres-provider/src/reservation-line-read.js';
import {
  readReservationPlaceFigures,
  type ReservationPlaceFiguresInput,
} from '../../packages/postgres-provider/src/reservation-place-figures.js';
import { SHARED_LIST_RESULT_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { REQUEST_RUNTIME_PROJECTION_FAMILIES } from '../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
type View = ReservationPlaceFiguresInput['view'];
const NS = 'northstar.app';
const f_ = (local: string) => `${NS}:field.${local}`;
const STATE = (s: string) => `${NS}:option.reservation_state_${s}`;
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const OTHER_COMPANY = id(2);
const ITEM = id(20);
const OTHER_ITEM = id(21);
const PLACE = id(30);
const OTHER_PLACE = id(31);
const BALANCE = id(40);

const LINE: ReservationLineRead = Object.freeze({
  releaseId: 'release-1',
  legalEntityId: COMPANY,
  orderId: id(10),
  orderRevision: 2,
  lineId: id(11),
  lineRevision: 1,
  itemId: ITEM,
  locationId: PLACE,
  unit: 'EA',
  quantity: '10',
  availability: 'notEvaluated',
});

const catalogs = (() => {
  const app = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  ).application;
  const projection = (familyId: string, family: string) => {
    const payload = projectionPayload<Row>(app.compiled, family as never);
    return {
      artifactRoot: 'root',
      familyId,
      instanceId: 'instance',
      payload,
      payloadSchemaVersion: String(payload.schemaVersion),
    };
  };
  return {
    operation: projection(
      REQUEST_RUNTIME_PROJECTION_FAMILIES.operation,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ),
    surface: projection(
      REQUEST_RUNTIME_PROJECTION_FAMILIES.surface,
      PROJECTION_FAMILY_IDS.surfaceManifest,
    ),
    query: projection(
      REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
      PROJECTION_FAMILY_IDS.queryCatalog,
    ),
  };
})();

interface Stored {
  entity: string;
  recordId: string;
  company: string | null;
  archived: boolean;
  revision: number;
  values: Row;
}
const VIEW_BASE = {
  tenantId: id(90),
  environmentId: id(91),
  principalId: 'principal',
  requestId: 'request',
  entryPolicyVersion: 'policy',
  pointer: { fence: 1, pointerId: 'pointer' },
  schemaVersion: 'northstar.request-runtime-view/v1',
  release: { releaseId: 'release-1', contentHash: 'hash-1' },
};
const reservation = (
  n: number,
  state: string,
  remaining: string | null,
  change: {
    company?: string;
    item?: string;
    place?: string;
    unit?: string;
  } = {},
): Stored[] => {
  const recordId = id(100 + n);
  const company = change.company ?? COMPANY;
  return [
    {
      entity: 'reservation',
      recordId,
      company,
      archived: false,
      revision: 1,
      values: {
        [f_('reservation_number')]: `R-${n}`,
        [f_('reservation_state')]: STATE(state),
        [f_('reservation_item_id')]: change.item ?? ITEM,
        [f_('reservation_location_id')]: change.place ?? PLACE,
        [f_('reservation_quantity')]: '5',
        [f_('reservation_unit_id')]: change.unit ?? 'EA',
        // Which order line it covers is not part of the place's figures.
        [f_('reservation_reason')]: `line ${n}`,
      },
    },
    ...(remaining === null
      ? []
      : [
          {
            entity: 'reservation_balance',
            recordId: fulfillmentProjectionIdentity(
              VIEW_BASE,
              company,
              'reservation',
              recordId,
            ),
            company,
            archived: false,
            revision: 1,
            values: {
              [f_('reservation_balance_remaining_quantity')]: remaining,
              [f_('reservation_balance_unit_id')]: change.unit ?? 'EA',
            },
          },
        ]),
  ];
};
/** One place's stock, and reservations of every kind around it. */
function world(): Stored[] {
  return [
    {
      entity: 'posted_stock_balance',
      recordId: BALANCE,
      company: COMPANY,
      archived: false,
      revision: 7,
      values: {
        [f_('posted_stock_balance_item_id')]: ITEM,
        [f_('posted_stock_balance_location_id')]: PLACE,
        [f_('posted_stock_balance_posted_quantity')]: '12',
        [f_('posted_stock_balance_unit_id')]: 'EA',
      },
    },
    {
      entity: 'location',
      recordId: PLACE,
      company: null,
      archived: false,
      revision: 1,
      values: {
        [f_('location_status')]: `${NS}:option.location_status_usable`,
      },
    },
    ...reservation(1, 'active', '3'), // a competing line
    ...reservation(2, 'draft', null), // not yet held
    ...reservation(3, 'released', '0'),
    ...reservation(4, 'consumed', '0'),
    ...reservation(5, 'active', '1.5'), // partly consumed
    // Not at this place, or not this company's: never counted.
    ...reservation(6, 'active', '100', { company: OTHER_COMPANY }),
    ...reservation(7, 'active', '100', { item: OTHER_ITEM }),
    ...reservation(8, 'active', '100', { place: OTHER_PLACE }),
  ];
}

interface Fixture {
  records: Stored[];
  denied: Set<string>;
  calls: { queryId: string; arguments: Row }[];
  /** Change a result before it is returned (a faulty source). */
  tamper?: (queryId: string, result: Row, call: number) => void;
}

function gatewayFor(f: Fixture) {
  const gateway = {
    async invoke(view: View, request: { queryId: string; arguments: unknown }) {
      const args = request.arguments as Row;
      f.calls.push({ queryId: request.queryId, arguments: args });
      const query = registeredSemanticQueryFromPinnedView(
        view,
        request.queryId,
      )!;
      assert.ok(query && query.queryType !== 'aggregate', request.queryId);
      if (f.denied.has(query.permissionId))
        throw new SemanticQueryPolicyDeniedError(request.queryId, view);
      const row = (
        (view.projections.query.payload as Row).queries as Row[]
      ).find((q) => q.queryId === request.queryId)!;
      const selected = new Set(
        (row.selections as Row[]).map((s) => s.fieldId as string),
      );
      const entity = query.sourceEntityId.split(':entity.')[1];
      const scope = query.legalEntityScope?.operand.parameterId;
      if (scope) assert.equal(typeof args[scope], 'string', 'unscoped read');
      const list = args.list as Row | undefined;
      const filters = (list?.fieldFilters ?? []) as {
        fieldId: string;
        value: string;
      }[];
      const found = f.records.filter(
        (r) =>
          r.entity === entity &&
          (scope ? r.company === args[scope] : true) &&
          (args.includeArchived === true || !r.archived) &&
          (query.queryType === 'get'
            ? r.recordId === args.recordId
            : filters.every((x) => r.values[x.fieldId] === x.value)),
      );
      const dto = (r: Stored) => ({
        entityId: query.sourceEntityId,
        recordId: r.recordId,
        archived: r.archived,
        revision: r.revision,
        values: Object.fromEntries(
          Object.entries(structuredClone(r.values)).filter(([k]) =>
            selected.has(k),
          ),
        ),
      });
      let result: Row;
      if (query.queryType === 'get') {
        result = {
          kind: 'semanticQueryResult',
          outcome: found.length ? 'exact' : 'not-found',
          queryId: request.queryId,
          records: found.map(dto),
          schemaVersion: 'northstar.semantic-query-result/v1',
        };
      } else {
        const pageSize = Number(list!.pageSize);
        const offset = list!.cursor === null ? 0 : Number(list!.cursor);
        const page = found
          .sort((a, b) => (a.recordId < b.recordId ? -1 : 1))
          .slice(offset, offset + pageSize);
        const hasMore = offset + page.length < found.length;
        result = {
          kind: 'semanticQueryResult',
          outcome: 'exact',
          queryId: request.queryId,
          records: page.map(dto),
          schemaVersion: 'northstar.semantic-query-result/v1',
          listCoverage: {
            schemaVersion: SHARED_LIST_RESULT_VERSION,
            effectivePageSize: pageSize,
            requestedPageSize: pageSize,
            hasMore,
            nextCursor: hasMore ? String(offset + page.length) : null,
            includeArchived: false,
            matchMode: 'substring',
            pageOffset: offset,
            parentScope: null,
            ...(filters.length ? { fieldFilters: filters } : {}),
            projectedSearchValueCount: 0,
            returnedCount: page.length,
            totalCount: found.length,
            truncatedByMaximum: false,
            search: '',
            sort: [],
          },
        };
      }
      if ('readModel' in query && query.readModel)
        result = (await fulfillmentReadModel(() =>
          Promise.resolve((free) => free),
        )({
          view,
          definition: query,
          arguments: args as never,
          result: result as never,
          gateway: gateway as unknown as SemanticQueryGateway,
        })) as unknown as Row;
      f.tamper?.(request.queryId, result, f.calls.length);
      return result;
    },
  };
  return gateway;
}

function setup(change: (f: Fixture) => void = () => {}) {
  const f: Fixture = { records: world(), denied: new Set(), calls: [] };
  change(f);
  const input: ReservationPlaceFiguresInput = {
    gateway: gatewayFor(
      f,
    ) as unknown as ReservationPlaceFiguresInput['gateway'],
    view: { ...VIEW_BASE, projections: catalogs } as unknown as View,
    line: LINE,
    queryPolicyNarrowing: 'none',
  };
  return { f, input };
}
const stored = (f: Fixture, entity: string, recordId: string) =>
  f.records.find((r) => r.entity === entity && r.recordId === recordId)!;
const balanceOf = (f: Fixture, n: number) =>
  stored(
    f,
    'reservation_balance',
    fulfillmentProjectionIdentity(
      VIEW_BASE,
      COMPANY,
      'reservation',
      id(100 + n),
    ),
  );

async function unavailable(
  name: string,
  change: (f: Fixture) => void,
  reason: string,
  input: (i: ReservationPlaceFiguresInput) => ReservationPlaceFiguresInput = (
    i,
  ) => i,
) {
  const { input: base } = setup(change);
  const result = await readReservationPlaceFigures(input(base));
  assert.equal(
    result.status,
    'unavailable',
    `${name}: stated figures it should have withheld`,
  );
  assert.equal(
    result.status === 'unavailable' && result.reason,
    reason,
    `${name}: unavailable for ${JSON.stringify(result)}`,
  );
}

test('the place’s figures count every reservation of the item there', async () => {
  const { f, input } = setup();
  const result = await readReservationPlaceFigures(input);
  // 12 on hand; held: 3 (another line) + 1.5 (partly consumed); a draft,
  // a released and a consumed reservation hold nothing.
  assert.deepEqual(
    result,
    {
      status: 'available',
      figures: {
        releaseId: 'release-1',
        legalEntityId: COMPANY,
        itemId: ITEM,
        locationId: PLACE,
        unit: 'EA',
        usable: true,
        onHand: '12',
        held: '4.5',
      },
    },
    'figures of the place',
  );
  // Only the release's own queries, each scoped to the line's company.
  assert.deepEqual([...new Set(f.calls.map((c) => c.queryId))].sort(), [
    `${NS}:query.item_stock_positions`,
    `${NS}:query.location_get`,
    `${NS}:query.reservation_balance_get`,
    `${NS}:query.workspace_stock_reservations`,
  ]);
  // The figures feed the capacity calculation unchanged.
  assert.equal(
    reservationCapacity({
      line: LINE,
      place: result.status === 'available' ? result.figures : undefined,
      lineFigures: {
        releaseId: 'release-1',
        legalEntityId: COMPANY,
        orderId: LINE.orderId,
        orderRevision: 2,
        lineId: LINE.lineId,
        lineRevision: 1,
        itemId: ITEM,
        unit: 'EA',
        shipped: '0',
        held: '0',
      },
    }).reservable,
    '7.5',
  );
});

test('every page of reservations is counted, and an incomplete list withholds the figures', async () => {
  const many = () => (f: Fixture) => {
    for (let n = 0; n < 150; n += 1)
      f.records.push(...reservation(1000 + n, 'active', '0.01'));
  };
  const { f, input } = setup(many());
  const result = await readReservationPlaceFigures(input);
  assert.equal(
    result.status === 'available' && result.figures.held,
    '6',
    'paged reservations: wrong held',
  );
  const pages = f.calls.filter(
    (c) =>
      c.queryId === `${NS}:query.workspace_stock_reservations` &&
      (c.arguments.list as Row).cursor !== null,
  );
  assert.ok(pages.length >= 1, 'only the first page was read');
  await unavailable(
    'overlapping pages with the same total',
    (f) => {
      many()(f);
      let previous: Row;
      f.tamper = (queryId, r) => {
        if (queryId !== `${NS}:query.workspace_stock_reservations`) return;
        const offset = (r.listCoverage as Row).pageOffset;
        const rows = r.records as Row[];
        // Repeat the overlap on every pass without changing any page counts.
        if (offset === 0) previous = rows.at(-1)!;
        if (offset === 100) rows[0] = previous;
      };
    },
    'incomplete',
  );
  await unavailable(
    'a page that drops a row',
    (g) => {
      many()(g);
      g.tamper = (queryId, r, call) => {
        const coverage = r.listCoverage as Row | undefined;
        if (
          queryId === `${NS}:query.workspace_stock_reservations` &&
          coverage?.pageOffset === 100 &&
          call < 10
        ) {
          (r.records as Row[]).pop();
          coverage.returnedCount = Number(coverage.returnedCount) - 1;
          coverage.totalCount = Number(coverage.totalCount) - 1;
        }
      };
    },
    'incomplete',
  );
  await unavailable(
    'a filter the source ignored',
    (g) =>
      // Only the adapter's own first read: the read model's reads are sound.
      (g.tamper = (queryId, r, call) => {
        if (
          queryId === `${NS}:query.workspace_stock_reservations` &&
          call === 1
        )
          delete (r.listCoverage as Row).fieldFilters;
      }),
    'incomplete',
  );
  await unavailable(
    'a truncated list',
    (g) =>
      (g.tamper = (queryId, r) => {
        if (queryId === `${NS}:query.workspace_stock_reservations`)
          (r.listCoverage as Row).truncatedByMaximum = true;
      }),
    'incomplete',
  );
});

test('a denied or narrowed read states no figures', async () => {
  for (const [name, permission] of [
    ['no stock grant', 'posted_stock_balance_read'],
    ['no reservation grant', 'reservation_read'],
    ['no reservation balance grant', 'reservation_balance_read'],
    ['no place grant', 'location_read'],
  ] as const)
    await unavailable(
      name,
      (f) => f.denied.add(`${NS}:permission.${permission}`),
      'access',
    );
  for (const narrowing of ['configured', undefined] as const)
    await unavailable(
      `narrowing ${String(narrowing)}`,
      () => {},
      'narrowed',
      (i) => ({ ...i, queryPolicyNarrowing: narrowing }),
    );
});

test('a filtered reservation source cannot establish how much stock is free', async () => {
  const { input, f } = setup();
  const projections = structuredClone(catalogs);
  const queries = projections.query.payload.queries as Row[];
  const list = queries.find(
    (q) => q.queryId === NS + ':query.workspace_stock_reservations',
  )!;
  assert.equal(list.tier, 'q0');
  list.tier = 'q1';
  const app = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  ).application;
  const filter = {
    kind: 'booleanPredicate',
    schemaVersion: 'v6',
    value: false,
  } as const;
  list.filter = filter;
  list.filterPlan = lowerQueryPredicate(
    filter,
    String(list.sourceEntityId),
    parseNormalizedApplicationPackageJson(
      app.normalizedDefinitionBytes,
    ) as Parameters<typeof lowerQueryPredicate>[2],
    projectionPayload(app.compiled, PROJECTION_FAMILY_IDS.storageTarget),
  );
  const view = { ...VIEW_BASE, projections } as unknown as View;
  const filtered = registeredSemanticQueryFromPinnedView(
    view,
    String(list.queryId),
  );
  assert.equal(filtered?.tier, 'q1');
  const result = await readReservationPlaceFigures({ ...input, view });
  assert.equal(
    result.status,
    'unavailable',
    'filtered reservations gave a stock total',
  );
  assert.equal(result.reason, 'narrowed');
  assert.equal(f.calls.length, 0);
});

test('absent, duplicated or foreign facts are never counted as zero', async () => {
  await unavailable(
    'no balance at the place',
    (f) => (f.records = f.records.filter((r) => r.recordId !== BALANCE)),
    'balance',
  );
  await unavailable(
    'two balances at the place',
    (f) =>
      f.records.push({
        ...stored(f, 'posted_stock_balance', BALANCE),
        recordId: id(41),
      }),
    'balance',
  );
  await unavailable(
    'an active reservation without its balance',
    (f) => (f.records = f.records.filter((r) => r !== balanceOf(f, 1))),
    'reservation',
  );
  await unavailable(
    'balance in another unit',
    (f) =>
      (stored(f, 'posted_stock_balance', BALANCE).values[
        f_('posted_stock_balance_unit_id')
      ] = 'EA '),
    'unit',
  );
  await unavailable(
    'a reservation in another unit',
    (f) =>
      (stored(f, 'reservation', id(101)).values[f_('reservation_unit_id')] =
        'ea'),
    'unit',
  );
  await unavailable(
    'a reservation balance in another unit',
    (f) => (balanceOf(f, 5).values[f_('reservation_balance_unit_id')] = 'BOX'),
    'unit',
  );
  await unavailable(
    'a negative remaining quantity',
    (f) =>
      (balanceOf(f, 5).values[f_('reservation_balance_remaining_quantity')] =
        '-1'),
    'inconsistent',
  );
  await unavailable(
    'a source whose reserved figure disagrees',
    (f) =>
      (f.tamper = (queryId, r) => {
        if (queryId === `${NS}:query.item_stock_positions`)
          for (const record of r.records as { values: Row }[])
            record.values[`${NS}:metric.reserved`] = '4';
      }),
    'inconsistent',
  );
});

test('a stale release or a balance changed while reading withholds the figures', async () => {
  await unavailable(
    'stale release',
    () => {},
    'release',
    (i) => ({
      ...i,
      line: { ...i.line, releaseId: 'release-0' },
    }),
  );
  await unavailable(
    'balance changed',
    (f) =>
      (f.tamper = (queryId, r) => {
        if (queryId !== `${NS}:query.item_stock_positions`) return;
        const reads = f.calls.filter((c) => c.queryId === queryId).length;
        if (reads === 2)
          for (const record of r.records as { revision: number }[])
            record.revision += 1;
      }),
    'changed',
  );
  // The place is quarantined just after the adapter's own status read (the
  // read model made the first): only the stock read model's available moves.
  await unavailable(
    'place quarantined after its status was read',
    (f) =>
      (f.tamper = (queryId) => {
        if (queryId !== `${NS}:query.location_get`) return;
        const reads = f.calls.filter((c) => c.queryId === queryId).length;
        if (reads === 2)
          stored(f, 'location', PLACE).values[f_('location_status')] =
            `${NS}:option.location_status_quarantine`;
      }),
    'changed',
  );
});

test('an unusable place states its stock with nothing free', async () => {
  const { input } = setup(
    (f) =>
      (stored(f, 'location', PLACE).values[f_('location_status')] =
        `${NS}:option.location_status_quarantine`),
  );
  const result = await readReservationPlaceFigures(input);
  assert.equal(result.status, 'available', JSON.stringify(result));
  assert.equal(
    result.status === 'available' && result.figures.usable,
    false,
    'unusable place read as usable',
  );
});
