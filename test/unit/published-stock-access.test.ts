/**
 * BUILDER-STAFF-ACCESS-1: the read-only access preflight for an owner-built
 * stock choice. Designs are built the way the signed-in builder builds them
 * (`draftLinkedDocument`), saved, applied and normalized; nothing here is a
 * supplied catalog. A dispatch order and a source request are test cases only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { itemFlowsOf } from '../../packages/canonical-model/src/item-flow.js';
import {
  costReads,
  documentStockDependencies,
} from '../../packages/compiler/src/document-stock-dependencies.js';
import {
  applyCustomizationPatches,
  deriveLineStockIds,
  draftLinkedDocument,
  parseCustomizationPatch,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  publishedStockAccess,
  type PublishedStockAccess,
  type StockAccessDecision,
  type StockAccessRequirement,
} from '../../packages/customization/src/published-stock-access.js';
import {
  base as shipped,
  baseWithArrivals,
} from '../helpers/line-stock-fixture.js';

// Tests mutate deep model nodes to build refusals.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Model = VersionedNormalizedApplicationPackage;
const ns = 'northstar.app:';
const base = shipped() as Row;
/** The company says how goods come in at a cost; then lines can take at it. */
const costed = baseWithArrivals() as Row;
const product = { target: ns + 'entity.item', label: 'Product' };

function apply(authored: Row, draft: unknown): Row {
  const parsed = parseCustomizationPatch(draft);
  assert.equal(parsed.status, 'parsed', 'the builder offered no change');
  const saved = preparePatchForRecording(
    (parsed as { patch: Parameters<typeof preparePatchForRecording>[0] }).patch,
  );
  const result = applyCustomizationPatches(authored, [saved], undefined, true);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result).slice(0, 600),
  );
  return (result as { authored: Row }).authored;
}

function outgoing(
  authored: Row,
  stock: 'demandAndTake' | 'demandAndTakeWithCost' | true | 'withCost',
  label = 'Dispatch orders',
) {
  return apply(
    authored,
    draftLinkedDocument(
      authored,
      ns + 'entity.location',
      label,
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: product,
        headerReference: { label: 'Customer', target: ns + 'entity.party' },
        stock,
      },
    ),
  );
}

function incoming(
  authored: Row,
  stock:
    | 'receiveAgainstSupply'
    | 'receiveAgainstSupplyWithCost'
    | 'receiveAgainstLines',
) {
  const planned = apply(
    authored,
    draftLinkedDocument(
      authored,
      ns + 'entity.location',
      'Source requests',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: product,
        columns: [{ label: 'Unit', format: 'shortCode' }],
        stock: 'supply',
      },
    ),
  );
  return apply(
    planned,
    draftLinkedDocument(
      planned,
      ns + 'entity.location',
      'Arrivals',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference: product,
        headerReference: {
          target: ns + 'entity.custom_source_requests',
          label: 'Source',
        },
        stock,
      },
    ),
  );
}

const normalized = (authored: Row) =>
  normalizeApplicationPackage(authored) as Model;
const settledActions = (model: Model) =>
  itemFlowsOf(model).flatMap((f) =>
    f.settledStockOperationId ? [f.settledStockOperationId] : [],
  );

const p = (local: string) => ns + 'permission.' + local;
const TAKE = ns + 'operation.custom_dispatch_orders_lines_stock_draft_take';
const RECEIVE = ns + 'operation.custom_arrivals_action_receive_stock';

const OUT_READ = [
  'custom_dispatch_orders_lines_read',
  'custom_dispatch_orders_lines_stock_return_read',
  'custom_dispatch_orders_lines_stock_slip_lines_read',
  'custom_dispatch_orders_lines_stock_slip_read',
  'custom_dispatch_orders_read',
  'item_read',
  'location_read',
].map(p);
const OUT_EXECUTE = [
  'custom_dispatch_orders_lines_stock_draft',
  'custom_dispatch_orders_lines_stock_slip_take',
].map(p);
const OUT_RETURN = [
  'custom_dispatch_orders_lines_stock_draft',
  'custom_dispatch_orders_lines_stock_return_put_back',
].map(p);
const IN_READ = [
  'custom_arrivals_lines_read',
  'custom_arrivals_read',
  'custom_source_requests_lines_read',
  'custom_source_requests_read',
  'item_read',
  'location_read',
].map(p);
const IN_EXECUTE = [
  'custom_arrivals_action_mark_ready',
  'custom_arrivals_action_receive_stock',
].map(p);

const outModel = normalized(outgoing(base, 'demandAndTake'));
const inModel = normalized(incoming(base, 'receiveAgainstSupply'));

function listed(result: PublishedStockAccess) {
  assert.equal(
    result.status,
    'listed',
    JSON.stringify(result.status === 'listed' ? null : result),
  );
  return result as Extract<PublishedStockAccess, { status: 'listed' }>;
}
const ids = (list: readonly StockAccessRequirement[] | undefined) =>
  (list ?? []).map((r) => r.permissionId);
const all = (r: ReturnType<typeof listed>) => [
  ...r.requirements.read,
  ...r.requirements.execute,
  ...(r.requirements.return ?? []),
];
const allowAll = (r: ReturnType<typeof listed>, version = 'policy-1') => {
  const seen = new Map<string, StockAccessDecision>();
  for (const q of all(r))
    seen.set(q.permissionId + ' ' + q.resourceId, {
      permissionId: q.permissionId,
      resourceId: q.resourceId,
      decision: 'ALLOW',
      policyVersion: version,
    });
  return [...seen.values()];
};

/** Every requirement is backed by the released node it names. */
function assertProvenance(model: Model, r: ReturnType<typeof listed>) {
  const byId = (list: Row[], key: string, id: string) =>
    list.find((x) => x[key] === id);
  for (const group of ['read', 'execute', 'return'] as const)
    for (const q of r.requirements[group] ?? []) {
      const permission = byId(
        model.permissions,
        'permissionId',
        q.permissionId,
      )!;
      assert.equal(permission.lifecycle, 'active');
      assert.equal(permission.resource.targetId, q.resourceId);
      assert.equal(permission.action, q.action);
      if (group === 'read') assert.equal(q.action, 'read');
      for (const node of q.because) {
        if (node.includes(':operation.')) {
          assert.notEqual(group, 'read');
          const op = byId(model.operations, 'operationId', node)!;
          assert.equal(op.lifecycle, 'active');
          assert.equal(op.permission.targetId, q.permissionId);
        } else if (node.includes(':query.')) {
          assert.equal(group, 'read');
          const query = byId(model.queries, 'queryId', node)!;
          assert.equal(query.lifecycle, 'active');
          assert.equal(query.permission.targetId, q.permissionId);
          assert.equal(query.sourceEntity.targetId, q.resourceId);
        } else {
          assert.equal(group, 'read');
          const relation = byId(model.relations, 'relationId', node)!;
          assert.equal(relation.targetEntity.targetId, q.resourceId);
        }
      }
    }
}

test('an owner-built outgoing stock action lists exactly its own access by group', () => {
  assert.deepEqual(settledActions(outModel), [TAKE]);
  const r = listed(publishedStockAccess(outModel, TAKE, []));
  assert.equal(r.direction, 'demand');
  assert.equal(r.policyVersion, null);
  assert.deepEqual(ids(r.requirements.read), OUT_READ, 'outgoing reads differ');
  assert.deepEqual(
    ids(r.requirements.execute),
    OUT_EXECUTE,
    'outgoing actions differ',
  );
  assert.deepEqual(
    ids(r.requirements.return),
    OUT_RETURN,
    'outgoing return actions differ',
  );
  assert.deepEqual(r.missing, {
    read: OUT_READ,
    execute: OUT_EXECUTE,
    return: OUT_RETURN,
  });
  assert.ok(all(r).every((q) => q.decision === 'notEvaluated'));
  assertProvenance(outModel, r);
  // Coverage of what the hand-assembled staff grants supplied
  // (test/helpers/staff-fulfilled-sale.ts grantStock and the record reads).
  const stock = deriveLineStockIds(ns + 'entity.custom_dispatch_orders_lines');
  const listedIds = new Set(ids(all(r)));
  for (const id of [
    stock.draftPermissionId,
    stock.issuePermissionId,
    stock.returnPermissionId,
    p('custom_dispatch_orders_read'),
    p('custom_dispatch_orders_lines_read'),
  ])
    assert.ok(listedIds.has(id), 'missed a hand-assembled grant ' + id);
  // Record authoring and every other action stay out.
  for (const local of [
    'create',
    'lines_create',
    'action_open',
    'action_close',
    'action_cancel',
    'update',
    'archive',
  ])
    assert.ok(!listedIds.has(p('custom_dispatch_orders_' + local)));
  assert.ok(
    ids(all(r)).every(
      (id) =>
        id.startsWith(p('custom_dispatch_orders')) ||
        id === p('item_read') ||
        id === p('location_read'),
    ),
    'an unrelated permission was listed',
  );
});

test('an owner-built incoming stock action lists its receipt access and no return', () => {
  assert.deepEqual(settledActions(inModel), [RECEIVE]);
  const r = listed(publishedStockAccess(inModel, RECEIVE, []));
  assert.equal(r.direction, 'supply');
  assert.deepEqual(ids(r.requirements.read), IN_READ, 'incoming reads differ');
  assert.deepEqual(
    ids(r.requirements.execute),
    IN_EXECUTE,
    'incoming actions differ',
  );
  assert.equal('return' in r.requirements, false);
  assert.equal('return' in r.missing, false);
  assertProvenance(inModel, r);
  const listedIds = new Set(ids(all(r)));
  for (const local of [
    'custom_arrivals_create',
    'custom_arrivals_lines_create',
    'custom_arrivals_action_reopen',
    'custom_source_requests_create',
    'custom_source_requests_action_open',
  ])
    assert.ok(!listedIds.has(p(local)), 'listed authoring ' + local);
});

test('valued choices add exactly the posting engine cost inputs', () => {
  for (const [model, action, plain] of [
    [normalized(outgoing(costed, 'demandAndTakeWithCost')), TAKE, OUT_READ],
    [
      normalized(incoming(base, 'receiveAgainstSupplyWithCost')),
      RECEIVE,
      IN_READ,
    ],
  ] as const) {
    const r = listed(publishedStockAccess(model, action, []));
    const costs = costReads(model).map((c) => c.permissionId!);
    assert.ok(costs.length > 0 && costs.every(Boolean));
    assert.deepEqual(
      ids(r.requirements.read),
      [...new Set([...plain, ...costs])].sort(),
    );
    assertProvenance(model, r);
  }
});

test('nothing is taken from labels: a renamed design lists the renamed nodes', () => {
  const kits = normalized(outgoing(base, 'demandAndTake', 'Field kits'));
  const [action] = settledActions(kits);
  assert.ok(action && action !== TAKE);
  const renamed = listed(publishedStockAccess(kits, action, []));
  const original = listed(publishedStockAccess(outModel, TAKE, []));
  const swap = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value).replaceAll('dispatch_orders', 'field_kits'),
    );
  assert.deepEqual(renamed, swap(original));
  assert.equal(
    publishedStockAccess(kits, TAKE, []).status,
    'refused',
    'an action from another design was accepted',
  );
});

test('two published choices in one release each list only their own access', () => {
  const both = normalized(
    outgoing(incoming(base, 'receiveAgainstSupply'), 'demandAndTake'),
  );
  assert.deepEqual(settledActions(both).sort(), [RECEIVE, TAKE].sort());
  const out = listed(publishedStockAccess(both, TAKE, []));
  const into = listed(publishedStockAccess(both, RECEIVE, []));
  assert.deepEqual(out, listed(publishedStockAccess(outModel, TAKE, [])));
  assert.deepEqual(into, listed(publishedStockAccess(inModel, RECEIVE, [])));
});

test('unrelated, missing, retired and mismatched bindings refuse instead of listing', () => {
  const refused = (model: Model, action: string, why = action) => {
    const r = publishedStockAccess(model, action, []);
    assert.equal(r.status, 'refused', 'listed despite ' + why);
    return r.status === 'refused' ? `${r.reason} ${r.nodeId}` : '';
  };
  const edit = (model: Model, change: (m: Row) => void) => {
    const copy = structuredClone(model) as Row;
    change(copy);
    return copy as Model;
  };
  const find = (m: Row, list: string, key: string, id: string) =>
    (m[list] as Row[]).find((x) => x[key] === id)!;
  const op = (local: string) => ns + 'operation.' + local;
  const issue = op('custom_dispatch_orders_lines_stock_slip_take');
  const back = op('custom_dispatch_orders_lines_stock_return_put_back');

  // Unrelated or unknown choices.
  for (const action of [
    op('custom_dispatch_orders_action_open'),
    issue,
    back,
    op('custom_arrivals_action_mark_ready'),
  ])
    assert.match(
      refused(action.includes('arrivals') ? inModel : outModel, action),
      /^choice\.notStockAction /u,
    );
  assert.equal(
    refused(outModel, op('custom_nothing')),
    'operation.missing ' + op('custom_nothing'),
  );
  assert.equal(refused(outModel, RECEIVE), 'operation.missing ' + RECEIVE);

  // Retired nodes.
  const retire = (list: string, key: string, id: string) => (m: Row) => {
    find(m, list, key, id).lifecycle = 'retired';
  };
  assert.equal(
    refused(edit(outModel, retire('operations', 'operationId', TAKE)), TAKE),
    'operation.retired ' + TAKE,
  );
  assert.match(
    refused(edit(outModel, retire('operations', 'operationId', issue)), TAKE),
    /^binding\.unreadable /u,
  );
  assert.match(
    refused(
      edit(inModel, retire('operations', 'operationId', RECEIVE)),
      RECEIVE,
    ),
    /^operation\.retired /u,
  );
  const slipRead = p('custom_dispatch_orders_lines_stock_slip_read');
  assert.equal(
    refused(
      edit(outModel, retire('permissions', 'permissionId', slipRead)),
      TAKE,
    ),
    'permission.retired ' + slipRead,
  );
  const receiptGet = ns + 'query.custom_arrivals_get';
  assert.equal(
    refused(edit(inModel, retire('queries', 'queryId', receiptGet)), RECEIVE),
    'query.unbound ' + receiptGet,
  );
  const returnRead = p('custom_dispatch_orders_lines_stock_return_read');
  assert.equal(
    refused(
      edit(outModel, (m) => {
        m.permissions = (m.permissions as Row[]).filter(
          (x) => x.permissionId !== returnRead,
        );
      }),
      TAKE,
    ),
    'permission.missing ' + returnRead,
  );

  // A retired link or type the stock views need.
  const hostLine = (outModel.operations as Row[]).find(
    (o) => o.operationId === TAKE,
  )!.lineStock.slip.hostLine as string;
  assert.equal(
    refused(edit(outModel, retire('relations', 'relationId', hostLine)), TAKE),
    'binding.mismatch ' + hostLine,
  );
  const returned = ns + 'entity.custom_dispatch_orders_lines_stock_return';
  assert.equal(
    refused(
      edit(outModel, retire('entities', 'entityId', returned)),
      TAKE,
      'a retired return type',
    ),
    'entity.retired ' + returned,
  );
  // A preparation move that reads back another type.
  const otherGet = ns + 'query.custom_source_requests_get';
  assert.equal(
    refused(
      edit(inModel, (m) => {
        find(
          m,
          'operations',
          'operationId',
          op('custom_arrivals_action_mark_ready'),
        ).readBack.targetId = otherGet;
      }),
      RECEIVE,
      'a preparation move reading back another type',
    ),
    'query.unbound ' + otherGet,
    'a preparation read-back on another type was not refused as unbound',
  );

  // Mismatched bindings.
  assert.equal(
    refused(
      edit(outModel, (m) => {
        find(m, 'permissions', 'permissionId', slipRead).resource.targetId =
          ns + 'entity.custom_dispatch_orders';
      }),
      TAKE,
      'a read permission on another resource',
    ),
    'permission.mismatch ' + slipRead,
  );
  assert.match(
    refused(
      edit(outModel, (m) => {
        const block = find(
          m,
          'operations',
          'operationId',
          issue,
        ).documentPosting;
        block.roles.costObject = block.roles.location;
      }),
      TAKE,
    ),
    /^binding\.unreadable /u,
  );
  assert.match(
    refused(
      edit(outModel, (m) => {
        find(
          m,
          'operations',
          'operationId',
          back,
        ).documentPosting.issueOperation = op(
          'custom_dispatch_orders_action_close',
        );
      }),
      TAKE,
    ),
    /^binding\.unreadable /u,
  );
  assert.equal(
    refused(
      edit(outModel, (m) => {
        find(m, 'operations', 'operationId', TAKE).lineStock.host.quantity =
          ns + 'field.custom_dispatch_orders_lines_line_number';
      }),
      TAKE,
      'a stock action counting another quantity than its plan',
    ),
    'binding.mismatch ' + itemFlowsOf(outModel)[0]!.figureId,
  );
  assert.match(
    refused(
      edit(inModel, (m) => {
        const block = find(
          m,
          'operations',
          'operationId',
          RECEIVE,
        ).documentPosting;
        block.roles.item = block.roles.location;
      }),
      RECEIVE,
    ),
    /^binding\.unreadable /u,
  );
  assert.equal(
    refused(
      edit(outModel, (m) => {
        find(m, 'operations', 'operationId', TAKE).permission.targetId = p(
          'custom_dispatch_orders_create',
        );
      }),
      TAKE,
      'a draft running under the record permission',
    ),
    'permission.mismatch ' + p('custom_dispatch_orders_create'),
    'a draft under the record permission was refused for another reason',
  );
  // A second put-back draft on the same return is ambiguous, never merged.
  assert.match(
    refused(
      edit(outModel, (m) => {
        const twin = structuredClone(
          find(
            m,
            'operations',
            'operationId',
            op('custom_dispatch_orders_lines_stock_draft_put_back'),
          ),
        );
        twin.operationId = op(
          'custom_dispatch_orders_lines_stock_draft_put_back_2',
        );
        (m.operations as Row[]).push(twin);
      }),
      TAKE,
    ),
    /^operation\.ambiguous /u,
  );
  // The return needs its one put-back draft under the take's permission.
  const putBack = op('custom_dispatch_orders_lines_stock_draft_put_back');
  assert.equal(
    refused(
      edit(outModel, (m) => {
        m.operations = (m.operations as Row[]).filter(
          (o) => o.operationId !== putBack,
        );
      }),
      TAKE,
      'a removed put-back draft',
    ),
    'operation.missing ' + returned,
  );
  assert.equal(
    refused(
      edit(outModel, retire('operations', 'operationId', putBack)),
      TAKE,
      'a retired put-back draft',
    ),
    'operation.retired ' + putBack,
  );
  const slipCreate = p('custom_dispatch_orders_lines_stock_slip_create');
  assert.equal(
    refused(
      edit(outModel, (m) => {
        find(m, 'operations', 'operationId', putBack).permission.targetId =
          slipCreate;
      }),
      TAKE,
      'a put-back draft under another permission',
    ),
    'permission.mismatch ' + slipCreate,
  );
});

test('a settlement list read under its own permission is listed and decided', () => {
  for (const [model, action, queryLocal] of [
    [outModel, TAKE, 'custom_dispatch_orders_lines_stock_slip_list'],
    [outModel, TAKE, 'custom_dispatch_orders_lines_stock_slip_lines_list'],
    [outModel, TAKE, 'custom_dispatch_orders_lines_stock_return_list'],
    [inModel, RECEIVE, 'custom_arrivals_list'],
    [inModel, RECEIVE, 'custom_arrivals_lines_list'],
  ] as const) {
    const before = listed(publishedStockAccess(model, action, []));
    const queryId = ns + 'query.' + queryLocal;
    const changed = structuredClone(model) as Row;
    const query = (changed.queries as Row[]).find(
      (q) => q.queryId === queryId,
    )!;
    const own = structuredClone(
      (changed.permissions as Row[]).find(
        (x) => x.permissionId === query.permission.targetId,
      )!,
    );
    own.permissionId = p(queryLocal + '_read');
    (changed.permissions as Row[]).push(own);
    query.permission.targetId = own.permissionId;
    const after = listed(publishedStockAccess(changed as Model, action, []));
    const listedOwn = after.requirements.read.find(
      (q) => q.permissionId === own.permissionId,
    );
    assert.deepEqual(
      listedOwn?.because,
      [queryId],
      'a distinct settlement list permission was omitted',
    );
    const r = listed(
      publishedStockAccess(changed as Model, action, allowAll(before)),
    );
    assert.deepEqual(
      r.missing.read,
      [own.permissionId],
      'a distinct settlement list permission was not missing',
    );
    const denied = listed(
      publishedStockAccess(changed as Model, action, [
        ...allowAll(before),
        {
          permissionId: own.permissionId,
          resourceId: listedOwn!.resourceId,
          decision: 'DENY',
          policyVersion: 'policy-1',
        },
      ]),
    );
    assert.deepEqual(
      denied.missing.read,
      [own.permissionId],
      'a DENY on a distinct settlement list was allowed',
    );
  }
});

test('owner choices without a planning flow list the same access', () => {
  for (const [stock, on] of [
    [true, base],
    ['withCost', costed],
  ] as const) {
    const model = normalized(outgoing(on, stock, 'Work orders'));
    const action = ns + 'operation.custom_work_orders_lines_stock_draft_take';
    // Only the company's own deliveries settle what was asked for.
    assert.deepEqual(
      settledActions(model).filter((id) => id.includes('work_orders')),
      [],
    );
    const r = listed(publishedStockAccess(model, action, []));
    const swap = (list: string[]) =>
      list.map((id) => id.replace('dispatch_orders', 'work_orders'));
    const costs =
      stock === 'withCost' ? costReads(model).map((c) => c.permissionId!) : [];
    assert.deepEqual(
      ids(r.requirements.read),
      [...new Set([...swap(OUT_READ), ...costs])].sort(),
      'flow-less outgoing reads differ',
    );
    assert.deepEqual(
      ids(r.requirements.execute),
      swap(OUT_EXECUTE),
      'flow-less outgoing actions differ',
    );
    assert.deepEqual(
      ids(r.requirements.return),
      swap(OUT_RETURN),
      'flow-less outgoing return actions differ',
    );
    assertProvenance(model, r);
    // The record lines are reached only through the slip line's link, so
    // their one read permission must be unambiguous.
    const lines = ns + 'entity.custom_work_orders_lines';
    const twin = structuredClone(
      (model.queries as Row[]).find(
        (q) => q.queryId === ns + 'query.custom_work_orders_lines_get',
      )!,
    );
    twin.queryId = ns + 'query.custom_work_orders_lines_get_2';
    twin.permission.targetId = p('custom_work_orders_read');
    const ambiguous = structuredClone(model) as Row;
    (ambiguous.queries as Row[]).push(twin);
    assert.deepEqual(
      publishedStockAccess(ambiguous as Model, action, []),
      { status: 'refused', reason: 'read.ambiguous', nodeId: lines },
      'an ambiguous record line read was listed',
    );
  }
  const matched = normalized(incoming(base, 'receiveAgainstLines'));
  assert.deepEqual(settledActions(matched), []);
  const r = listed(publishedStockAccess(matched, RECEIVE, []));
  assert.deepEqual(
    ids(r.requirements.read),
    IN_READ,
    'flow-less incoming reads differ',
  );
  assert.deepEqual(
    ids(r.requirements.execute),
    IN_EXECUTE,
    'flow-less incoming actions differ',
  );
  assert.equal('return' in r.requirements, false);
  assertProvenance(matched, r);
});

test('a record get under its own permission is refused, not missed', () => {
  // An earlier-sorting get keeps the usual read; the original get, which
  // the drafts use, moves to its own permission.
  const hostGet = ns + 'query.custom_dispatch_orders_get';
  const split = outgoing(base, 'demandAndTake');
  const original = (split.queries as Row[]).find((q) => q.queryId === hostGet)!;
  const earlier = structuredClone(original);
  earlier.queryId = ns + 'query.custom_dispatch_orders_aaa_get';
  for (const selection of earlier.selections as Row[])
    selection.selectionId = selection.selectionId.replace('_get_', '_aaa_get_');
  (split.queries as Row[]).push(earlier);
  const own = structuredClone(
    (split.permissions as Row[]).find(
      (x) => x.permissionId === p('custom_dispatch_orders_read'),
    )!,
  );
  own.permissionId = p('custom_dispatch_orders_get_read');
  (split.permissions as Row[]).push(own);
  original.permission.targetId = own.permissionId;
  const model = normalized(split) as Row;
  const engine = documentStockDependencies(model as Model)!.operations.find(
    (o) =>
      o.operationId ===
      ns + 'operation.custom_dispatch_orders_lines_stock_slip_take',
  )!;
  assert.ok(
    engine.reads.some((r) => r.queryId === earlier.queryId),
    'the posting engine no longer reads the earlier get',
  );
  const decisions = [
    ...allowAll(listed(publishedStockAccess(outModel, TAKE, []))),
    {
      permissionId: own.permissionId,
      resourceId: ns + 'entity.custom_dispatch_orders',
      decision: 'DENY' as const,
      policyVersion: 'policy-1',
    },
  ];
  assert.deepEqual(
    publishedStockAccess(model as Model, TAKE, decisions),
    {
      status: 'refused',
      reason: 'read.ambiguous',
      nodeId: ns + 'entity.custom_dispatch_orders',
    },
    'a denied record get the drafts use was missed',
  );
});

test('removing each permission one by one reports exactly that one missing', () => {
  for (const [model, action] of [
    [outModel, TAKE],
    [inModel, RECEIVE],
  ] as const) {
    const full = listed(publishedStockAccess(model, action, []));
    const decisions = allowAll(full);
    const allowed = listed(publishedStockAccess(model, action, decisions));
    assert.equal(allowed.policyVersion, 'policy-1');
    assert.deepEqual(allowed.missing, {
      read: [],
      execute: [],
      ...(full.requirements.return ? { return: [] } : {}),
    });
    assert.ok(all(allowed).every((q) => q.decision === 'allowed'));
    assert.deepEqual(allowed.unrelatedDecisions, []);
    for (const removed of decisions) {
      const expected = (group: 'read' | 'execute' | 'return') =>
        ids(full.requirements[group]).filter(
          (id) => id === removed.permissionId,
        );
      for (const [rest, state] of [
        [decisions.filter((d) => d !== removed), 'notEvaluated'],
        [
          decisions.map((d) =>
            d === removed ? { ...d, decision: 'DENY' as const } : d,
          ),
          'denied',
        ],
      ] as const) {
        const r = listed(publishedStockAccess(model, action, rest));
        assert.deepEqual(
          r.missing,
          {
            read: expected('read'),
            execute: expected('execute'),
            ...(full.requirements.return ? { return: expected('return') } : {}),
          },
          'missing was not exactly the removed ' + removed.permissionId,
        );
        for (const q of all(r))
          assert.equal(
            q.decision,
            q.permissionId === removed.permissionId ? state : 'allowed',
            'wrong decision on ' + q.permissionId,
          );
      }
    }
  }
});

test('decisions are only read: unrelated, mismatched, conflicting and mixed ones', () => {
  const full = listed(publishedStockAccess(outModel, TAKE, []));
  const decisions = allowAll(full);
  const admin: StockAccessDecision = {
    permissionId: 'northstar.runtime:permission.current-policy-admin',
    resourceId: 'northstar.runtime:policy.current',
    decision: 'ALLOW',
    policyVersion: 'policy-1',
  };
  const slipRead = p('custom_dispatch_orders_lines_stock_slip_read');
  const elsewhere = decisions.map((d) =>
    d.permissionId === slipRead
      ? { ...d, resourceId: ns + 'entity.custom_dispatch_orders' }
      : d,
  );
  const r = listed(publishedStockAccess(outModel, TAKE, [...elsewhere, admin]));
  assert.deepEqual(
    r.missing.read,
    [slipRead],
    'a decision for another resource counted',
  );
  assert.deepEqual(r.unrelatedDecisions, [
    {
      permissionId: slipRead,
      resourceId: ns + 'entity.custom_dispatch_orders',
    },
    { permissionId: admin.permissionId, resourceId: admin.resourceId },
  ]);
  assert.ok(
    !ids(all(r)).includes(admin.permissionId),
    'an admin decision became a requirement',
  );
  const conflict = listed(
    publishedStockAccess(outModel, TAKE, [
      ...decisions,
      { ...decisions[0]!, decision: 'DENY' },
    ]),
  );
  assert.ok(
    all(conflict).some(
      (q) =>
        q.permissionId === decisions[0]!.permissionId &&
        q.decision === 'denied',
    ),
    'a conflicting DENY did not win',
  );
  assert.deepEqual(
    publishedStockAccess(outModel, TAKE, [
      ...decisions,
      { ...admin, policyVersion: 'policy-2' },
    ]),
    {
      status: 'refused',
      reason: 'decisions.mixedPolicy',
      nodeId: 'policy-1 policy-2',
    },
    'decisions from two policy versions were combined',
  );
  assert.equal(
    publishedStockAccess(outModel, TAKE, [
      { ...admin, decision: 'GRANT' } as unknown as StockAccessDecision,
    ]).status,
    'refused',
  );
});

test('the preflight changes nothing and claims no grant', () => {
  const before = JSON.stringify(outModel);
  const decisions = allowAll(listed(publishedStockAccess(outModel, TAKE, [])));
  const frozen = JSON.stringify(decisions);
  const r = listed(publishedStockAccess(outModel, TAKE, decisions));
  assert.equal(JSON.stringify(outModel), before);
  assert.equal(JSON.stringify(decisions), frozen);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.requirements.read[0]));
  assert.deepEqual(Object.keys(r).sort(), [
    'direction',
    'missing',
    'operationId',
    'policyVersion',
    'requirements',
    'status',
    'unrelatedDecisions',
  ]);
  assert.doesNotMatch(JSON.stringify(r), /effective|granted|roleId|role_key/iu);
});
