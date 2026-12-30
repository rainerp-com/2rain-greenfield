/**
 * BUILDER-RESERVE-READ-1: read one live line of an owner-built order for a
 * proposed reservation, through the pinned view's gateway only. The release
 * is a real compiled one (a dispatch order with renamed fields, a test case
 * only). The gateway double applies what the policy gateway applies: the
 * actor's read grant per query, the selected company, archiving, revisions.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  compileInSandbox,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { parseSerializedRelease } from '../../packages/customization/src/release-envelope.js';
import {
  ReservationLineReadError,
  readReservationOrderLine,
  type ReservationLineReadInput,
} from '../../packages/postgres-provider/src/reservation-line-read.js';
import { REQUEST_RUNTIME_PROJECTION_FAMILIES } from '../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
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
type View = ReservationLineReadInput['view'];
const LINES = rel('dispatch_order_lines_parent');
const ORDER = ent('dispatch_order');
const LINE = ent('dispatch_order_lines');
const ITEM = `${NS}:entity.item`;
const LOCATION = `${NS}:entity.location`;
const STATE = `${NS}:derived_state_field.machine.custom_dispatch_order`;
const RELEASED = `${NS}:state.custom_dispatch_order_released`;
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const OTHER_COMPANY = id(2);
const ORDER_ID = id(10);
const LINE_ID = id(11);
const OTHER_ORDER_ID = id(12);
const ITEM_ID = id(20);
const LOCATION_ID = id(30);

// Every role renamed: Product, Requested, Measure, Ship from, Entries.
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

// The same order with its place on the header instead of each line.
const HEADER_PLACE = rel('dispatch_order_ship_from');
const headerChain = chain.map((step) =>
  step.kind === 'changeSet'
    ? {
        ...step,
        patches: step.patches!.map((patch) =>
          patch.label === 'Ship from' ? { ...patch, entity: ORDER } : patch,
        ),
      }
    : step.kind === 'declareLineStock'
      ? { ...step, location: { on: 'header', link: HEADER_PLACE } }
      : step,
);

const compiled = new Map<
  boolean,
  Promise<{ storage: StorageTargetPayloadV1; projections: Row }>
>();
function release(header = false) {
  if (!compiled.has(header))
    compiled.set(
      header,
      (async () => {
        const result = await compileInSandbox({
          acknowledgement: acknowledgement(),
          base: base(),
          chain: (header ? headerChain : chain)
            .map(parse)
            .map((p) => preparePatchForRecording(p)),
          tip: serializeRelease(tip()),
        });
        assert.ok(
          result.status === 'compiled',
          JSON.stringify(result).slice(0, 1500),
        );
        const last = parseSerializedRelease(result.steps.at(-1)!.release);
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
      })(),
    );
  return compiled.get(header)!;
}

interface Stored {
  entityId: string;
  recordId: string;
  company: string | null;
  archived: boolean;
  revision: number;
  /** Stored columns, keyed by field (the lifecycle state among them). */
  fields: Row;
  /** Stored link targets, keyed by relation; a get never puts them in values. */
  links: Record<string, string | null>;
}
const PRODUCT = rel('dispatch_order_lines_product');
const PLACE = rel('dispatch_order_lines_ship_from');
const QTY = fld('dispatch_order_lines_requested');
const MEASURE = fld('dispatch_order_lines_measure');
const BASE_UNIT = `${NS}:field.item_base_unit`;
/** One live order, line, item and location, as a person entered them. */
function world(): Stored[] {
  return [
    {
      entityId: ORDER,
      recordId: ORDER_ID,
      company: COMPANY,
      archived: false,
      revision: 3,
      fields: { [fld('dispatch_order_name')]: 'D-1', [STATE]: RELEASED },
      links: {},
    },
    {
      entityId: LINE,
      recordId: LINE_ID,
      company: COMPANY,
      archived: false,
      revision: 2,
      fields: {
        [fld('dispatch_order_lines_line_number')]: 1,
        [QTY]: '4.500',
        [MEASURE]: 'ea',
      },
      links: { [LINES]: ORDER_ID, [PRODUCT]: ITEM_ID, [PLACE]: LOCATION_ID },
    },
    {
      entityId: ITEM,
      recordId: ITEM_ID,
      company: null,
      archived: false,
      revision: 1,
      fields: {
        [`${NS}:field.item_sku`]: 'SKU-1',
        [BASE_UNIT]: 'ea',
        [`${NS}:field.item_inventory_policy`]: `${NS}:option.item_inventory_policy_stocked`,
      },
      links: {},
    },
    {
      entityId: LOCATION,
      recordId: LOCATION_ID,
      company: null,
      archived: false,
      revision: 1,
      fields: {
        [`${NS}:field.location_status`]: `${NS}:option.location_status_usable`,
      },
      links: {},
    },
  ];
}
/** The same records with the place stored on the order. */
function headerWorld(): Stored[] {
  const records = world();
  delete records[1]!.links[PLACE];
  records[0]!.links[HEADER_PLACE] = LOCATION_ID;
  return records;
}

interface Fixture {
  records: Stored[];
  denied: Set<string>;
  calls: { queryId: string; arguments: Row }[];
  afterRead?: (count: number, f: Fixture) => void;
  /** Requested links a faulty gateway leaves out of relationLabels. */
  unstated?: Set<string>;
  /** Change the pinned query catalog before reading. */
  catalog?: (queries: Row[]) => void;
}
async function setup(change: (f: Fixture) => void = () => {}, header = false) {
  const { storage, projections } = await release(header);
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
  const f: Fixture = {
    records: header ? headerWorld() : world(),
    denied: new Set(),
    calls: [],
  };
  change(f);
  f.catalog?.(
    (view.projections.query.payload as unknown as Row).queries as Row[],
  );
  const gateway = {
    async invoke(v: View, request: { queryId: string; arguments: unknown }) {
      const args = request.arguments as Row;
      f.calls.push({ queryId: request.queryId, arguments: args });
      const query = registeredSemanticQueryFromPinnedView(v, request.queryId)!;
      if (f.denied.has(query.permissionId))
        throw new SemanticQueryPolicyDeniedError(request.queryId, v);
      // As the gateway and interpreter rule relationTargets: one to four
      // distinct compiled relations whose source is the queried entity.
      const targets = args.relationTargets;
      if (
        targets !== undefined &&
        (!Array.isArray(targets) ||
          targets.length === 0 ||
          targets.length > 4 ||
          new Set(targets).size !== targets.length ||
          targets.some(
            (t) =>
              !storage.relations.some(
                (r) =>
                  r.relationId === t &&
                  r.sourceEntityId === query.sourceEntityId,
              ),
          ))
      )
        throw new Error(
          `malformed relation targets ${JSON.stringify(targets)}`,
        );
      // The pinned catalog row's selections are the only values a get states.
      const row = ((v.projections.query.payload as Row).queries as Row[]).find(
        (q) => q.queryId === request.queryId,
      )!;
      const selected = new Set(
        (row.selections as Row[]).map((sel) => sel.fieldId as string),
      );
      const scope = query.legalEntityScope?.operand.parameterId;
      const found = f.records.filter(
        (r) =>
          r.entityId === query.sourceEntityId &&
          r.recordId === args.recordId &&
          (scope ? r.company === args[scope] : true) &&
          (args.includeArchived === true || !r.archived),
      );
      f.afterRead?.(f.calls.length, f);
      return {
        kind: 'semanticQueryResult',
        outcome: found.length ? 'exact' : 'not-found',
        queryId: request.queryId,
        records: found.map((r) => ({
          entityId: r.entityId,
          recordId: r.recordId,
          archived: r.archived,
          revision: r.revision,
          values: Object.fromEntries(
            Object.entries(structuredClone(r.fields)).filter(([k]) =>
              selected.has(k),
            ),
          ),
          ...(Array.isArray(targets)
            ? {
                relationLabels: Object.fromEntries(
                  (targets as string[])
                    .filter((t) => !f.unstated?.has(t))
                    .map((t) => [
                      t,
                      { label: null, recordId: r.links[t] ?? null },
                    ]),
                ),
              }
            : {}),
        })),
        schemaVersion: 'northstar.semantic-query-result/v1',
        unsupportedReason: null,
      };
    },
  } as unknown as ReservationLineReadInput['gateway'];
  const input: ReservationLineReadInput = {
    gateway,
    view,
    release: { releaseId: 'release-1', contentHash: 'hash-1', storage },
    lines: LINES,
    orderId: ORDER_ID,
    lineId: LINE_ID,
    legalEntityId: COMPANY,
  };
  return { f, input };
}
const record = (f: Fixture, entityId: string) =>
  f.records.find((r) => r.entityId === entityId)!;
async function refused(
  name: string,
  change: (f: Fixture) => void,
  reason: string,
  input: (i: ReservationLineReadInput) => ReservationLineReadInput = (i) => i,
) {
  const { input: base_ } = await setup(change);
  try {
    await readReservationOrderLine(input(base_));
  } catch (error) {
    assert.ok(
      error instanceof ReservationLineReadError,
      `${name}: ${String(error)}`,
    );
    assert.equal(
      error.reason,
      reason,
      `${name}: refused for ${error.reason}: ${error.message}`,
    );
    return;
  }
  assert.fail(`${name}: read a line it should have refused`);
}

test('a live released line reads as the subject of a proposed reservation', async () => {
  const { f, input } = await setup();
  const read = await readReservationOrderLine(input);
  assert.deepEqual(read, {
    releaseId: 'release-1',
    legalEntityId: COMPANY,
    orderId: ORDER_ID,
    orderRevision: 3,
    lineId: LINE_ID,
    lineRevision: 2,
    itemId: ITEM_ID,
    locationId: LOCATION_ID,
    unit: 'ea',
    quantity: '4.500',
    availability: 'notEvaluated',
  });
  // Only the release's own get queries; the company only on scoped reads.
  assert.deepEqual(
    f.calls.map((c) => c.queryId),
    [
      `${NS}:query.custom_dispatch_order_get`,
      `${NS}:query.custom_dispatch_order_lines_get`,
      `${NS}:query.item_get`,
      `${NS}:query.location_get`,
      `${NS}:query.custom_dispatch_order_get`,
      `${NS}:query.custom_dispatch_order_lines_get`,
    ],
  );
  for (const call of f.calls)
    for (const key of Object.keys(call.arguments))
      assert.match(
        key,
        /^(?:recordId|includeArchived|relationTargets|northstar\.app:parameter\..+_legal_entity_scope)$/u,
      );
  // The line's get asks for its order, product and place links; the order
  // (whose place is on the line), product and place gets ask for none.
  assert.deepEqual(
    f.calls.map((c) => c.arguments.relationTargets),
    [
      undefined,
      [LINES, PRODUCT, PLACE],
      undefined,
      undefined,
      undefined,
      [LINES, PRODUCT, PLACE],
    ],
  );
  assert.ok(f.calls.every((c) => c.arguments.includeArchived === false));
  // Reading wrote nothing.
  assert.deepEqual(f.records, world());
});

test('access is required to the order, its lines, the product and the place', async () => {
  for (const [name, permission] of [
    ['no order grant', 'custom_dispatch_order_read'],
    ['no lines grant', 'custom_dispatch_order_lines_read'],
    ['no product grant', 'item_read'],
    ['no place grant', 'location_read'],
  ] as const)
    await refused(
      name,
      (f) => f.denied.add(`${NS}:permission.${permission}`),
      'access',
    );
  // A grant withdrawn between the first reads and the recheck.
  await refused(
    'lines grant withdrawn mid-read',
    (f) =>
      (f.afterRead = (n, g) => {
        if (n === 4)
          g.denied.add(`${NS}:permission.custom_dispatch_order_lines_read`);
      }),
    'access',
  );
});

test('the release, company and order must be the selected ones', async () => {
  await refused(
    'stale release',
    () => {},
    'release',
    (i) => ({
      ...i,
      release: { ...i.release, contentHash: 'hash-0' },
    }),
  );
  await refused(
    'order in another company',
    (f) => (record(f, ORDER).company = OTHER_COMPANY),
    'missing',
  );
  await refused(
    'line in another company',
    (f) => (record(f, LINE).company = OTHER_COMPANY),
    'missing',
  );
  await refused(
    'company not selected',
    () => {},
    'missing',
    (i) => ({
      ...i,
      legalEntityId: OTHER_COMPANY,
    }),
  );
  await refused(
    'line of another order',
    (f) => (record(f, LINE).links[LINES] = OTHER_ORDER_ID),
    'order',
  );
  await refused(
    'archived line',
    (f) => (record(f, LINE).archived = true),
    'missing',
  );
  await refused(
    'order not released',
    (f) =>
      (record(f, ORDER).fields[STATE] =
        `${NS}:state.custom_dispatch_order_open`),
    'state',
  );
  await refused(
    'unknown lines',
    () => {},
    'binding',
    (i) => ({
      ...i,
      lines: `${NS}:relation.sales_order_line_order`,
    }),
  );
  await refused(
    'physical column as lines',
    () => {},
    'input',
    (i) => ({
      ...i,
      lines: 'nsm_c_d5ki4huhynpadbvxepvbrjb3m2w3is7g7e3t6kvnydnv5zvoz7qa',
    }),
  );
  await refused(
    'order id not an id',
    () => {},
    'input',
    (i) => ({ ...i, orderId: 'ORDER-1' }),
  );
  await refused(
    'storage of another release',
    () => {},
    'binding',
    (i) => ({
      ...i,
      release: {
        ...i.release,
        storage: {
          ...i.release.storage,
          entities: i.release.storage.entities.filter(
            (e) => e.entityId !== LINE,
          ),
        },
      },
    }),
  );
});

test('product, place, quantity and unit must be complete and valid', async () => {
  const cases: [string, (f: Fixture) => void, string][] = [
    ['no product', (f) => delete record(f, LINE).links[PRODUCT], 'item'],
    ['product gone', (f) => (record(f, ITEM).archived = true), 'missing'],
    [
      'product not stocked',
      (f) =>
        (record(f, ITEM).fields[`${NS}:field.item_inventory_policy`] =
          `${NS}:option.item_inventory_policy_not_stocked`),
      'item',
    ],
    [
      'product without unit',
      (f) => (record(f, ITEM).fields[BASE_UNIT] = ' '),
      'item',
    ],
    ['no place', (f) => (record(f, LINE).links[PLACE] = null), 'location'],
    [
      'place not usable',
      (f) =>
        (record(f, LOCATION).fields[`${NS}:field.location_status`] =
          `${NS}:option.location_status_blocked`),
      'location',
    ],
    [
      'zero quantity',
      (f) => (record(f, LINE).fields[QTY] = '0.000'),
      'quantity',
    ],
    [
      'negative quantity',
      (f) => (record(f, LINE).fields[QTY] = '-1'),
      'quantity',
    ],
    [
      'missing quantity',
      (f) => (record(f, LINE).fields[QTY] = null),
      'quantity',
    ],
    [
      'inexact quantity',
      (f) => (record(f, LINE).fields[QTY] = 4.5),
      'quantity',
    ],
    ['other unit', (f) => (record(f, LINE).fields[MEASURE] = 'box'), 'unit'],
    ['missing unit', (f) => (record(f, LINE).fields[MEASURE] = null), 'unit'],
  ];
  for (const [name, change, reason] of cases)
    await refused(name, change, reason);
});

test('an order or line changed while it was read refuses', async () => {
  for (const [name, entity] of [
    ['order changed', ORDER],
    ['line changed', LINE],
  ] as const)
    await refused(
      name,
      (f) =>
        (f.afterRead = (n, g) => {
          if (n === 4) record(g, entity).revision += 1;
        }),
      'changed',
    );
});

test('links come only from requested labels, fields only from selections', async () => {
  // A value keyed by the link never stands in for the stated link.
  await refused(
    'link only in values',
    (f) => {
      record(f, LINE).fields[LINES] = ORDER_ID;
      record(f, LINE).links[LINES] = OTHER_ORDER_ID;
    },
    'order',
  );
  for (const link of [LINES, PRODUCT, PLACE])
    await refused(
      `requested link ${link} not stated`,
      (f) => (f.unstated = new Set([link])),
      'binding',
    );
  const unselect = (query: string, field: string) => (f: Fixture) =>
    (f.catalog = (queries) => {
      const row = queries.find((q) => q.queryId === `${NS}:query.${query}`)!;
      row.selections = (row.selections as Row[]).filter(
        (s) => s.fieldId !== field,
      );
    });
  for (const [name, query, field] of [
    ['quantity not selected', 'custom_dispatch_order_lines_get', QTY],
    ['unit not selected', 'custom_dispatch_order_lines_get', MEASURE],
    ['state not selected', 'custom_dispatch_order_get', STATE],
    ['base unit not selected', 'item_get', BASE_UNIT],
    ['policy not selected', 'item_get', `${NS}:field.item_inventory_policy`],
    ['status not selected', 'location_get', `${NS}:field.location_status`],
  ] as const)
    await refused(name, unselect(query, field), 'binding');
  // Decided from the release before the line is read at all.
  const { f, input } = await setup(
    unselect('custom_dispatch_order_lines_get', QTY),
  );
  await assert.rejects(readReservationOrderLine(input), {
    reason: 'binding',
  });
  assert.ok(
    !f.calls.some(
      (c) => c.queryId === `${NS}:query.custom_dispatch_order_lines_get`,
    ),
    'an unselected quantity was only found after reading the line',
  );
});

test('the unit is compared exactly and the stored unit returned', async () => {
  for (const [name, line, item] of [
    ['line unit with trailing space', 'ea ', 'ea'],
    ['product unit with trailing space', 'ea', 'ea '],
    ['line unit in other case', 'EA', 'ea'],
  ] as const)
    await refused(
      name,
      (f) => {
        record(f, LINE).fields[MEASURE] = line;
        record(f, ITEM).fields[BASE_UNIT] = item;
      },
      'unit',
    );
  const { input } = await setup((f) => {
    record(f, LINE).fields[MEASURE] = 'ea ';
    record(f, ITEM).fields[BASE_UNIT] = 'ea ';
  });
  assert.equal(
    (await readReservationOrderLine(input)).unit,
    'ea ',
    'the stored unit was not returned exactly',
  );
});

test('a place on the order is requested from the order, not the line', async () => {
  const { f, input } = await setup(() => {}, true);
  const read = await readReservationOrderLine(input);
  assert.equal(read.locationId, LOCATION_ID);
  assert.deepEqual(
    f.calls.map((c) => c.arguments.relationTargets),
    [
      [HEADER_PLACE],
      [LINES, PRODUCT],
      undefined,
      undefined,
      [HEADER_PLACE],
      [LINES, PRODUCT],
    ],
  );
  const { input: noPlace } = await setup(
    (g) => (record(g, ORDER).links[HEADER_PLACE] = null),
    true,
  );
  await assert.rejects(
    readReservationOrderLine(noPlace),
    { reason: 'location' },
    'an order without a place was read',
  );
});
