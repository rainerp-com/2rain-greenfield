/**
 * BUILDER-RESERVE-LINE-FIGURES-1: the line's own figures for a proposed
 * reservation of an owner-built line. Shipped is read through the release's
 * own slip line, slip and return queries; held is stated unavailable, since
 * the release's reservations cannot refer to an owner-built line.
 *
 * The release is a real compiled one (a dispatch order with take, a test
 * case only). The gateway double serves its queries as the policy gateway
 * and interpreter do: the read grant per query, one company per read,
 * archiving, values only for the query's selections, links only when
 * requested (`relationLabels`), a list's reference scope applied and echoed,
 * paging by cursor.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { stockSettlementRead } from '../../packages/canonical-model/src/item-flow.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import {
  lowerQueryPredicate,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  compileInSandbox,
  customPermissionBindings,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { parseSerializedRelease } from '../../packages/customization/src/release-envelope.js';
import {
  readReservationLineFigures,
  type ReservationLineFiguresInput,
} from '../../packages/postgres-provider/src/reservation-line-figures.js';
import type { ReservationLineRead } from '../../packages/postgres-provider/src/reservation-line-read.js';
import { SHARED_LIST_RESULT_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { REQUEST_RUNTIME_PROJECTION_FAMILIES } from '../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withPartReturns } from '../helpers/part-return-design.js';
import {
  NS,
  acknowledgement,
  base,
  ent,
  fld,
  parse,
  rel,
  serializeRelease,
  tip,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
type View = ReservationLineFiguresInput['view'];
const LINES = rel('dispatch_order_lines_parent');
const ORDER = ent('dispatch_order');
const LINE = ent('dispatch_order_lines');
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const ORDER_ID = id(10);
const LINE_ID = id(11);
const OTHER_ORDER_ID = id(12);
const OTHER_LINE_ID = id(13);
const ITEM_ID = id(20);
const OTHER_ITEM_ID = id(21);

const chain = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Dispatch order',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLineTable',
        entity: ORDER,
        label: 'Entries',
        fields: [
          { label: 'Requested', type: 'decimal', scale: 3 },
          { label: 'Measure', type: 'text' },
        ],
      },
      {
        kind: 'addLink',
        entity: LINE,
        label: 'Product',
        target: `${NS}:entity.item`,
      },
      {
        kind: 'addLink',
        entity: LINE,
        label: 'Ship from',
        target: `${NS}:entity.location`,
      },
      {
        kind: 'declareLifecycle',
        entity: ORDER,
        initial: 'Open',
        states: [
          { label: 'Open' },
          { label: 'Released', role: 'inProgress' },
          { label: 'Done', role: 'success' },
        ],
        transitions: [
          { label: 'Release', from: 'Open', to: 'Released' },
          { label: 'Finish', from: 'Released', to: 'Done' },
          { label: 'Reopen', from: 'Released', to: 'Open' },
        ],
      },
    ],
  },
  {
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: ORDER,
    lines: LINES,
    item: rel('dispatch_order_lines_product'),
    quantity: fld('dispatch_order_lines_requested'),
    unit: fld('dispatch_order_lines_measure'),
    location: { on: 'line', link: rel('dispatch_order_lines_ship_from') },
    take: { when: 'button' },
    costing: 'quantityOnly',
  },
  {
    kind: 'declareItemFlow',
    schemaVersion: 'v6',
    label: 'Dispatch orders',
    direction: 'demand',
    recordType: ORDER,
    lines: LINES,
    item: rel('dispatch_order_lines_product'),
    quantity: fld('dispatch_order_lines_requested'),
    settled: { kind: 'lineStock' },
    states: [`${NS}:state.custom_dispatch_order_released`],
  },
];

interface Released {
  storage: StorageTargetPayloadV1;
  projections: Row;
  definition: Uint8Array;
}
const compiled = new Map<boolean, Promise<Released>>();
/** RETURN-PART-1: `part` gives the return its own lines (documentStock/v7). */
async function partReturnRelease() {
  const applied = applyCustomizationPatches(
    firstPartyAuthored,
    chain.map(parse).map((p) => preparePatchForRecording(p)),
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied');
  const authored = withPartReturns(applied.authored, LINE, 3);
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  ).application;
}
function release(part = false) {
  const known = compiled.get(part);
  if (known) return known;
  const made = (async () => {
    const steps = async () => {
      const result = await compileInSandbox({
        acknowledgement: acknowledgement(),
        base: base(),
        chain: chain.map(parse).map((p) => preparePatchForRecording(p)),
        tip: serializeRelease(tip()),
      });
      assert.ok(
        result.status === 'compiled',
        JSON.stringify(result).slice(0, 900),
      );
      return result.steps.at(-1)!.release;
    };
    const last = parseSerializedRelease(
      part ? await partReturnRelease() : await steps(),
    );
    const payload = (family: string) =>
      projectionPayload<Row>(last.compiled, family as never);
    const projection = (familyId: string, family: string) => {
      const p = payload(family);
      return {
        artifactRoot: 'root',
        familyId,
        instanceId: 'instance',
        payload: p,
        payloadSchemaVersion: String(p.schemaVersion),
      };
    };
    return {
      definition: last.normalizedDefinitionBytes,
      storage: payload(
        PROJECTION_FAMILY_IDS.storageTarget,
      ) as unknown as StorageTargetPayloadV1,
      projections: {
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
      },
    };
  })();
  compiled.set(part, made);
  return made;
}

const READ_LINE: ReservationLineRead = Object.freeze({
  releaseId: 'release-1',
  legalEntityId: COMPANY,
  orderId: ORDER_ID,
  orderRevision: 2,
  lineId: LINE_ID,
  lineRevision: 1,
  itemId: ITEM_ID,
  locationId: id(30),
  unit: 'EA',
  quantity: '10',
  availability: 'notEvaluated',
});

// The release's own names, from its stock settlement.
const S = async (part = false) => {
  const { projections } = await release(part);
  const payload = (projections.operation as { payload: Row }).payload;
  const take = (payload.operations as Row[]).find((op) => op.lineStock)!;
  const s = stockSettlementRead(payload, String(take.operationId));
  assert.ok(s && s.direction === 'demand');
  return s;
};
const UNIT = fld('dispatch_order_lines_stock_slip_lines_unit');

interface Stored {
  entityId: string;
  recordId: string;
  company: string;
  archived: boolean;
  revision: number;
  fields: Row;
  links: Record<string, string | null>;
}
async function world(): Promise<Stored[]> {
  const s = await S();
  const rec = (
    entityId: string,
    recordId: string,
    fields: Row,
    links: Record<string, string | null>,
    revision = 1,
  ): Stored => ({
    entityId,
    recordId,
    company: COMPANY,
    archived: false,
    revision,
    fields,
    links,
  });
  const slip = (n: number, state: string, order = ORDER_ID) =>
    rec(
      s.slipEntityId,
      id(100 + n),
      { [s.slipStateFieldId]: state },
      { [s.slipHostRelationId]: order },
    );
  const slipLine = (
    n: number,
    slipN: number,
    quantity: string | null,
    origin = LINE_ID,
  ) =>
    rec(
      s.lineEntityId,
      id(200 + n),
      { [s.lineQuantityFieldId]: quantity, [UNIT]: 'EA' },
      {
        [s.lineParentRelationId]: id(100 + slipN),
        [s.lineOriginRelationId]: origin,
        [s.lineItemRelationId]: ITEM_ID,
      },
    );
  const back = (n: number, slipN: number, state: string) =>
    rec(
      s.returnEntityId,
      id(300 + n),
      { [s.returnStateFieldId]: state },
      {
        [s.returnSlipRelationId]: id(100 + slipN),
        [s.returnHostRelationId]: ORDER_ID,
      },
    );
  const notReturned = s.returnedState.replace(/_returned$/u, '_draft');
  return [
    rec(ORDER, ORDER_ID, { [fld('dispatch_order_name')]: 'D-1' }, {}, 2),
    rec(LINE, LINE_ID, {}, { [LINES]: ORDER_ID }),
    // Slip 1, taken: two lines of this line, one of another line.
    slip(1, s.takenState),
    slipLine(1, 1, '2'),
    slipLine(2, 1, '1.5'),
    slipLine(3, 1, '7', OTHER_LINE_ID),
    // Slip 2, taken and then returned in full: cancelled.
    slip(2, s.takenState),
    slipLine(4, 2, '4'),
    back(1, 2, s.returnedState),
    // Slip 3, taken; its return is not yet returned: still counted.
    slip(3, s.takenState),
    slipLine(5, 3, '0.5'),
    back(2, 3, notReturned),
    // Slip 4, prepared but not taken.
    slip(4, s.takenState.replace(/_taken$/u, '_ready')),
    slipLine(6, 4, '9'),
  ];
}

interface Fixture {
  records: Stored[];
  denied: Set<string>;
  calls: { queryId: string; arguments: Row }[];
  /** Requested links a faulty source leaves out. */
  unstated?: Set<string>;
  tamper?: (queryId: string, result: Row, call: number, f: Fixture) => void;
}

async function setup(change: (f: Fixture) => void = () => {}, part = false) {
  const { storage, projections } = await release(part);
  const view = {
    tenantId: 'tenant',
    environmentId: 'environment',
    principalId: 'principal',
    requestId: 'request',
    entryPolicyVersion: 'policy',
    pointer: { fence: 1, pointerId: 'pointer' },
    schemaVersion: 'northstar.request-runtime-view/v1',
    release: { releaseId: 'release-1', contentHash: 'hash-1' },
    projections: structuredClone(projections),
  } as unknown as View;
  const f: Fixture = { records: await world(), denied: new Set(), calls: [] };
  change(f);
  const gateway = {
    async invoke(v: View, request: { queryId: string; arguments: unknown }) {
      const args = request.arguments as Row;
      f.calls.push({ queryId: request.queryId, arguments: args });
      const query = registeredSemanticQueryFromPinnedView(v, request.queryId)!;
      assert.ok(query && query.queryType !== 'aggregate');
      if (f.denied.has(query.permissionId))
        throw new SemanticQueryPolicyDeniedError(request.queryId, v);
      const row = ((v.projections.query.payload as Row).queries as Row[]).find(
        (q) => q.queryId === request.queryId,
      )!;
      const selected = new Set(
        (row.selections as Row[]).map((x) => x.fieldId as string),
      );
      const scope = query.legalEntityScope?.operand.parameterId;
      assert.ok(scope && typeof args[scope] === 'string', 'unscoped read');
      const targets = args.relationTargets as string[] | undefined;
      if (targets !== undefined)
        assert.ok(
          query.queryType === 'get' &&
            targets.length >= 1 &&
            targets.length <= 4 &&
            new Set(targets).size === targets.length &&
            targets.every((t) =>
              storage.relations.some(
                (r) =>
                  r.relationId === t &&
                  r.sourceEntityId === query.sourceEntityId,
              ),
            ),
          'malformed relation targets',
        );
      const list = args.list as Row | undefined;
      const reference = list?.referenceScope as
        { relationId: string; recordId: string } | undefined;
      if (reference)
        assert.ok(
          storage.relations.some(
            (r) =>
              r.relationId === reference.relationId &&
              r.sourceEntityId === query.sourceEntityId &&
              r.ownership === 'reference',
          ),
          'reference scope is not a reference of the queried entity',
        );
      const parent = list?.parentScope as
        { relationId: string; recordId: string } | undefined;
      if (parent)
        assert.ok(
          storage.relations.some(
            (r) =>
              r.relationId === parent.relationId &&
              r.sourceEntityId === query.sourceEntityId &&
              r.ownership === 'parentScopedChild',
          ),
          'parent scope is not the parent of the queried entity',
        );
      const within = reference ?? parent;
      const found = f.records
        .filter(
          (r) =>
            r.entityId === query.sourceEntityId &&
            r.company === args[scope] &&
            (args.includeArchived === true || !r.archived) &&
            (query.queryType === 'get'
              ? r.recordId === args.recordId
              : !within || r.links[within.relationId] === within.recordId),
        )
        .sort((a, b) => (a.recordId < b.recordId ? -1 : 1));
      const dto = (r: Stored) => ({
        entityId: r.entityId,
        recordId: r.recordId,
        archived: r.archived,
        revision: r.revision,
        values: Object.fromEntries(
          Object.entries(structuredClone(r.fields)).filter(([k]) =>
            selected.has(k),
          ),
        ),
        ...(targets
          ? {
              relationLabels: Object.fromEntries(
                targets
                  .filter((t) => !f.unstated?.has(t))
                  .map((t) => [
                    t,
                    { label: null, recordId: r.links[t] ?? null },
                  ]),
              ),
            }
          : {}),
      });
      let result: Row;
      if (query.queryType === 'get')
        result = {
          kind: 'semanticQueryResult',
          outcome: found.length ? 'exact' : 'not-found',
          queryId: request.queryId,
          records: found.map(dto),
          schemaVersion: 'northstar.semantic-query-result/v1',
        };
      else {
        const pageSize = Number(list!.pageSize);
        const offset = list!.cursor === null ? 0 : Number(list!.cursor);
        const page = found.slice(offset, offset + pageSize);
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
            parentScope: parent ?? null,
            ...(reference ? { referenceScope: reference } : {}),
            projectedSearchValueCount: 0,
            returnedCount: page.length,
            totalCount: found.length,
            truncatedByMaximum: false,
            search: '',
            sort: [],
          },
        };
      }
      f.tamper?.(request.queryId, result, f.calls.length, f);
      return result;
    },
  } as unknown as ReservationLineFiguresInput['gateway'];
  const input: ReservationLineFiguresInput = {
    gateway,
    view,
    release: { releaseId: 'release-1', contentHash: 'hash-1', storage },
    lines: LINES,
    line: READ_LINE,
    queryPolicyNarrowing: 'none',
  };
  return { f, input };
}
const stored = (f: Fixture, recordId: string) =>
  f.records.find((r) => r.recordId === recordId)!;

const HELD_GAP = {
  status: 'unavailable',
  reason: 'reservationsCannotReferenceLine',
  message:
    'Reservations in this release cannot refer to this line, so what they hold for it is not known.',
};

async function unavailable(
  name: string,
  change: (f: Fixture) => void,
  reason: string,
  input: (i: ReservationLineFiguresInput) => ReservationLineFiguresInput = (
    i,
  ) => i,
) {
  const { input: base_ } = await setup(change);
  const result = await readReservationLineFigures(input(base_));
  assert.equal(
    result.shipped.status,
    'unavailable',
    `${name}: stated shipped it should have withheld`,
  );
  assert.equal(
    result.shipped.status === 'unavailable' && result.shipped.reason,
    reason,
    `${name}: unavailable for ${JSON.stringify(result.shipped)}`,
  );
  assert.equal(result.figures, null, `${name}: stated figures`);
}

test('net shipped counts taken slips of this line, less full returns', async () => {
  const { f, input } = await setup();
  const result = await readReservationLineFigures(input);
  // 2 + 1.5 (slip 1) + 0.5 (slip 3); slip 2 was returned, slip 4 not taken,
  // and the 7 on slip 1 was taken for another line.
  assert.deepEqual(
    result.shipped,
    { status: 'available', quantity: '4' },
    'net shipped of the line',
  );
  // Held is never guessed: the release cannot link a reservation here.
  assert.deepEqual(result.held, HELD_GAP, 'held of the line');
  assert.equal(result.figures, null);
  // Only the release's own get and list queries, each in the line's company.
  const s = await S();
  const used = new Set(f.calls.map((c) => c.queryId));
  for (const queryId of used)
    assert.match(
      queryId,
      /custom_dispatch_order(?:_lines)?(?:_stock_\w+)?_(?:get|list)$/u,
    );
  assert.ok(used.has(s.lineQueryId) && used.has(s.returnQueryId));
  assert.ok(
    f.calls.every((c) => c.arguments.includeArchived === false),
    'an archived record was read',
  );
});

test('held stays unavailable even when a release could link reservations', async () => {
  const { input } = await setup();
  const { storage } = input.release;
  const relation = storage.relations.find(
    (r) => r.relationId === `${NS}:relation.reservation_order_line`,
  )!;
  const result = await readReservationLineFigures({
    ...input,
    release: {
      ...input.release,
      storage: {
        ...storage,
        relations: [
          ...storage.relations,
          { ...relation, targetEntityId: LINE },
        ],
      },
    },
  });
  assert.equal(result.held.status, 'unavailable');
  assert.equal(
    result.held.status === 'unavailable' && result.held.reason,
    'binding',
    'a linkable release read held as known',
  );
  assert.equal(result.figures, null);
});

test('every page of slip lines is counted, and an incomplete list withholds shipped', async () => {
  const s = await S();
  const many = (f: Fixture) => {
    for (let n = 0; n < 150; n += 1)
      f.records.push({
        ...stored(f, id(201)),
        recordId: id(5000 + n),
        fields: { [s.lineQuantityFieldId]: '0.01', [UNIT]: 'EA' },
      });
  };
  const { input } = await setup(many);
  const result = await readReservationLineFigures(input);
  assert.deepEqual(
    result.shipped,
    { status: 'available', quantity: '5.5' },
    'paged slip lines: wrong shipped',
  );
  await unavailable(
    'overlapping pages with the same total',
    (f) => {
      many(f);
      let previous: Row;
      f.tamper = (queryId, r) => {
        if (queryId !== s.lineQueryId) return;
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
    (f) => {
      many(f);
      f.tamper = (queryId, r) => {
        const c = r.listCoverage as Row | undefined;
        if (queryId === s.lineQueryId && c?.pageOffset === 100) {
          (r.records as Row[]).pop();
          c.returnedCount = Number(c.returnedCount) - 1;
          c.totalCount = Number(c.totalCount) - 1;
        }
      };
    },
    'incomplete',
  );
  await unavailable(
    'a reference scope the source ignored',
    (f) =>
      (f.tamper = (queryId, r) => {
        if (queryId === s.lineQueryId)
          delete (r.listCoverage as Row).referenceScope;
      }),
    'incomplete',
  );
  await unavailable(
    'a truncated list',
    (f) =>
      (f.tamper = (queryId, r) => {
        if (queryId === s.returnQueryId)
          (r.listCoverage as Row).truncatedByMaximum = true;
      }),
    'incomplete',
  );
  await unavailable(
    'a requested link not stated',
    (f) => (f.unstated = new Set([s.lineParentRelationId])),
    'incomplete',
  );
});

test('a denied or narrowed read states no shipped quantity', async () => {
  const s = await S();
  const permission = (entityId: string) =>
    entityId.replace(':entity.', ':permission.') + '_read';
  for (const [name, entityId] of [
    ['no order grant', ORDER],
    ['no lines grant', LINE],
    ['no slip line grant', s.lineEntityId],
    ['no slip grant', s.slipEntityId],
    ['no return grant', s.returnEntityId],
  ] as const)
    await unavailable(
      name,
      (f) => f.denied.add(permission(entityId)),
      'access',
    );
  for (const narrowing of ['configured', undefined] as const)
    await unavailable(
      `narrowing ${String(narrowing)}`,
      () => {},
      'narrowed',
      (i) => ({
        ...i,
        queryPolicyNarrowing: narrowing,
      }),
    );
});

test('released filters cannot hide shipments or returns from a line total', async () => {
  const { definition, storage } = await release();
  const model = parseNormalizedApplicationPackageJson(definition) as Parameters<
    typeof lowerQueryPredicate
  >[2];
  const settlement = await S();
  for (const id of [settlement.lineQueryId, settlement.returnQueryId]) {
    const { input } = await setup();
    const queries = (input.view.projections.query.payload as Row)
      .queries as Row[];
    const list = queries.find((q) => q.queryId === id)!;
    assert.equal(list.tier, 'q0');
    const filter = {
      kind: 'booleanPredicate',
      schemaVersion: 'v6',
      value: false,
    } as const;
    list.tier = 'q1';
    list.filter = filter;
    list.filterPlan = lowerQueryPredicate(
      filter,
      String(list.sourceEntityId),
      model,
      storage,
    );
    assert.equal(
      registeredSemanticQueryFromPinnedView(input.view, id)?.tier,
      'q1',
    );
    const result = await readReservationLineFigures(input);
    assert.equal(
      result.shipped.status,
      'unavailable',
      'filtered sources gave a shipment total',
    );
    assert.equal(result.shipped.reason, 'narrowed');
    assert.equal(result.figures, null);
  }
});

test('stale, changed or other-release facts withhold shipped', async () => {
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
    'stale line revision',
    () => {},
    'changed',
    (i) => ({
      ...i,
      line: { ...i.line, lineRevision: 0 },
    }),
  );
  await unavailable(
    'line changed while reading',
    (f) =>
      (f.tamper = (queryId, _r, _call, g) => {
        if (queryId === `${NS}:query.custom_dispatch_order_lines_get`)
          stored(g, LINE_ID).revision += 1;
      }),
    'changed',
  );
  await unavailable(
    'unknown lines',
    () => {},
    'binding',
    (i) => ({
      ...i,
      lines: `${NS}:relation.sales_order_line_order`,
    }),
  );
});

test('a return confirmed while counting, under a stable order and line, withholds shipped', async () => {
  const s = await S();
  const A = id(107);
  const B = id(108);
  const slip = (recordId: string): Stored => ({
    entityId: s.slipEntityId,
    recordId,
    company: COMPANY,
    archived: false,
    revision: 1,
    fields: { [s.slipStateFieldId]: s.takenState },
    links: { [s.slipHostRelationId]: ORDER_ID },
  });
  const slipLine = (recordId: string, slipId: string, quantity: string) => ({
    entityId: s.lineEntityId,
    recordId,
    company: COMPANY,
    archived: false,
    revision: 1,
    fields: { [s.lineQuantityFieldId]: quantity, [UNIT]: 'EA' },
    links: {
      [s.lineParentRelationId]: slipId,
      [s.lineOriginRelationId]: LINE_ID,
      [s.lineItemRelationId]: ITEM_ID,
    },
  });
  const back = (recordId: string, slipId: string, state: string) => ({
    entityId: s.returnEntityId,
    recordId,
    company: COMPANY,
    archived: false,
    revision: 1,
    fields: { [s.returnStateFieldId]: state },
    links: {
      [s.returnSlipRelationId]: slipId,
      [s.returnHostRelationId]: ORDER_ID,
    },
  });
  const draft = s.returnedState.replace(/_returned$/u, '_draft');
  // Slips A (4) and B (2) issued; A's slip line is read first.
  const issued = (f: Fixture, extra: Stored[] = []) => {
    f.records = [
      stored(f, ORDER_ID),
      stored(f, LINE_ID),
      slip(A),
      slip(B),
      slipLine(id(207), A, '4'),
      slipLine(id(208), B, '2'),
      ...extra,
    ];
  };
  const listOf = (r: Row, slipId: string) =>
    (r.listCoverage as Row | undefined)?.referenceScope !== undefined &&
    ((r.listCoverage as Row).referenceScope as Row).recordId === slipId;
  const shippedOnce = async (change: (f: Fixture) => void) => {
    const { f, input } = await setup(change);
    return { f, result: await readReservationLineFigures(input) };
  };

  // Stable, the two slips count 6 on both passes.
  const stable = await shippedOnce((f) => issued(f));
  assert.deepEqual(
    stable.result.shipped,
    { status: 'available', quantity: '6' },
    'two issued slips: wrong shipped',
  );

  // Astra's case: A is read before its return; returns of A and then B are
  // confirmed; B is then read. Only 6 -> 2 -> 0 ever existed; 4 never did.
  // The order and line are never touched.
  let confirmed = false;
  const astra = await shippedOnce((f) => {
    issued(f);
    f.tamper = (queryId, r, _call, g) => {
      if (confirmed || queryId !== s.returnQueryId || !listOf(r, A)) return;
      confirmed = true;
      g.records.push(back(id(307), A, s.returnedState));
      g.records.push(back(id(308), B, s.returnedState));
    };
  });
  assert.ok(confirmed, 'the returns were never confirmed mid-count');
  assert.notDeepEqual(
    astra.result.shipped,
    { status: 'available', quantity: '4' },
    'returns confirmed mid-count: stated a total that never existed',
  );
  assert.equal(stored(astra.f, ORDER_ID).revision, 2);
  assert.equal(stored(astra.f, LINE_ID).revision, 1);
  assert.deepEqual(
    astra.result.shipped,
    {
      status: 'unavailable',
      reason: 'changed',
      message: 'What this line has taken changed while it was read.',
    },
    'returns confirmed mid-count: unavailable for',
  );
  assert.equal(astra.result.figures, null);

  // A draft return of A already listed and read, then confirmed: only that
  // return's state and revision move.
  let flipped = false;
  await unavailable(
    'a listed draft return confirmed after it was read',
    (f) => {
      issued(f, [back(id(307), A, draft)]);
      f.tamper = (_queryId, r, _call, g) => {
        const [record] = (r.records as Row[] | undefined) ?? [];
        if (
          flipped ||
          r.listCoverage !== undefined ||
          record?.recordId !== id(307)
        )
          return;
        flipped = true;
        const read = stored(g, id(307));
        read.fields = { [s.returnStateFieldId]: s.returnedState };
        read.revision += 1;
      };
    },
    'changed',
  );
  assert.ok(flipped, 'the draft return was never confirmed mid-count');

  // A return added after A's returns were listed, still a draft: shipped
  // itself would not move, but the facts did.
  let added = false;
  await unavailable(
    'a draft return added after the returns were listed',
    (f) => {
      issued(f);
      f.tamper = (queryId, r, _call, g) => {
        if (added || queryId !== s.returnQueryId || !listOf(r, A)) return;
        added = true;
        g.records.push(back(id(307), A, draft));
      };
    },
    'changed',
  );
  assert.ok(added, 'the draft return was never added mid-count');
});

test('mixed identity, missing and malformed facts are never counted', async () => {
  const s = await S();
  for (const [name, change, reason] of [
    [
      'line of another order',
      (f: Fixture) => (stored(f, LINE_ID).links[LINES] = OTHER_ORDER_ID),
      'identity',
    ],
    [
      'slip line of another item',
      (f: Fixture) =>
        (stored(f, id(201)).links[s.lineItemRelationId] = OTHER_ITEM_ID),
      'identity',
    ],
    [
      'slip line in another unit',
      (f: Fixture) => (stored(f, id(201)).fields[UNIT] = 'EA '),
      'identity',
    ],
    [
      'slip on another order',
      (f: Fixture) =>
        (stored(f, id(101)).links[s.slipHostRelationId] = OTHER_ORDER_ID),
      'identity',
    ],
    [
      'return to another order',
      (f: Fixture) =>
        (stored(f, id(301)).links[s.returnHostRelationId] = OTHER_ORDER_ID),
      'identity',
    ],
    [
      'archived slip',
      (f: Fixture) => (stored(f, id(101)).archived = true),
      'missing',
    ],
    [
      'slip line without quantity',
      (f: Fixture) => (stored(f, id(201)).fields[s.lineQuantityFieldId] = null),
      'quantity',
    ],
    [
      'negative slip line',
      (f: Fixture) => (stored(f, id(201)).fields[s.lineQuantityFieldId] = '-1'),
      'quantity',
    ],
    [
      'slip line beyond precision',
      (f: Fixture) =>
        (stored(f, id(201)).fields[s.lineQuantityFieldId] =
          '1.0000000000000000001'),
      'quantity',
    ],
  ] as const)
    await unavailable(name, change, reason);
});

test('a part return leaves the rest shipped; a return without lines takes all of it back', async () => {
  const s = await S(true);
  const own = s.returnLine;
  assert.ok(own, 'the settlement names no return lines');
  assert.equal(
    (await S()).returnLine,
    undefined,
    'a whole return gained lines',
  );
  const back = (n: number, state: string): Stored => ({
    entityId: s.returnEntityId,
    recordId: id(400 + n),
    company: COMPANY,
    archived: false,
    revision: 1,
    fields: { [s.returnStateFieldId]: state },
    links: {
      [s.returnSlipRelationId]: id(101),
      [s.returnHostRelationId]: ORDER_ID,
    },
  });
  const backLine = (n: number, of: number, line: number, quantity: string) => ({
    entityId: own.entityId,
    recordId: id(500 + n),
    company: COMPANY,
    archived: false,
    revision: 1,
    fields: { [own.quantityFieldId]: quantity },
    links: {
      [own.parentRelationId]: id(400 + of),
      [own.originalLineRelationId]: id(200 + line),
    },
  });
  const shipped = async (more: Stored[]) => {
    const { input } = await setup((f) => f.records.push(...more), true);
    const result = await readReservationLineFigures(input);
    return result.shipped.status === 'available'
      ? result.shipped.quantity
      : result.shipped.reason;
  };
  // Slip 1 holds 2 and 1.5 of this line, slip 3 holds 0.5.
  assert.equal(await shipped([]), '4');
  const some = [
    back(1, s.returnedState),
    backLine(1, 1, 1, '0.5'),
    backLine(2, 1, 3, '6'),
    back(2, s.returnedState),
    backLine(3, 2, 1, '1'),
  ];
  assert.equal(await shipped(some), '2.5', 'the rest of the slip is still out');
  assert.equal(
    await shipped([
      ...some,
      back(3, s.returnedState.replace(/_returned$/u, '_ready')),
      backLine(4, 3, 2, '1.5'),
    ]),
    '2.5',
    'a return still waiting put nothing back',
  );
  assert.equal(await shipped([...some, back(3, s.returnedState)]), '0.5');
  assert.equal(
    await shipped([...some, backLine(5, 2, 1, '1')]),
    'quantity',
    'more back than was taken is not a figure',
  );
});
