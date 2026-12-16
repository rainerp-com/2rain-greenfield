/**
 * BUILDER-STAFF-ACCESS-READ-1: the stock setup plan decided for the current
 * caller. The database-backed evaluator is not run here: these tests pin
 * that an unissued view is refused before any read, and drive the decision
 * core with a recording evaluator over normalized owner-built designs, so
 * the exact checks asked and how their answers combine are fixed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { Pool } from 'pg';

import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
  parseCustomizationPatch,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { publishedStockAccess } from '../../packages/customization/src/published-stock-access.js';
import {
  evaluateStockAccess,
  readPublishedStockAccess,
  type StockAccessEvaluator,
} from '../../packages/postgres-provider/src/published-stock-access-read.js';
import {
  CURRENT_POLICY_DECISION_VERSION,
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  type CurrentPolicyDecision,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  QUERY_BOUNDARY_PERMISSION_ID,
  QUERY_POLICY_INPUT_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';

type Model = VersionedNormalizedApplicationPackage;
type Row = Record<string, unknown>;
const ns = 'northstar.app:';
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Row;
const product = { target: ns + 'entity.item', label: 'Product' };
const COMPANY = '7b0f3f1e-8f6a-4d3c-9a51-2f4b7e9c1d20';
const VERSION = 'northstar.current-policy/7';

function apply(authored: Row, draft: unknown): Row {
  const parsed = parseCustomizationPatch(draft);
  assert.equal(parsed.status, 'parsed');
  const saved = preparePatchForRecording(
    (parsed as { patch: Parameters<typeof preparePatchForRecording>[0] }).patch,
  );
  const result = applyCustomizationPatches(authored, [saved], undefined, true);
  assert.equal(result.status, 'applied');
  return (result as { authored: Row }).authored;
}
const outModel = normalizeApplicationPackage(
  apply(
    base,
    draftLinkedDocument(
      base,
      ns + 'entity.location',
      'Dispatch orders',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: product,
        headerReference: { label: 'Customer', target: ns + 'entity.party' },
        stock: 'demandAndTake',
      },
    ),
  ),
) as Model;
const planned = apply(
  base,
  draftLinkedDocument(
    base,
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
const inModel = normalizeApplicationPackage(
  apply(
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
        stock: 'receiveAgainstSupply',
      },
    ),
  ),
) as Model;
const TAKE = ns + 'operation.custom_dispatch_orders_lines_stock_draft_take';
const RECEIVE = ns + 'operation.custom_arrivals_action_receive_stock';

interface Ask {
  readonly permissionId: string;
  readonly input: ImmutableJsonValue;
}
/**
 * A recording stand-in for the evaluator: it answers from a table of held
 * permissions and records every check asked, nothing more.
 */
function recorder(
  model: Model,
  held: ReadonlySet<string>,
  options: {
    eligible?: (operationId: string) => boolean;
    version?: (permissionId: string) => string;
    narrowed?: ReadonlySet<string>;
    pinned?: (
      queryId: string,
    ) => ReturnType<StockAccessEvaluator['pinnedQuery']>;
  } = {},
) {
  const asked: Ask[] = [];
  const operations: string[] = [];
  const decision = (permissionId: string): CurrentPolicyDecision => ({
    decision: held.has(permissionId) ? 'ALLOW' : 'DENY',
    decisionVersion: CURRENT_POLICY_DECISION_VERSION,
    policyVersion: options.version?.(permissionId) ?? VERSION,
    ...(options.narrowed?.has(permissionId)
      ? { companyListLegalEntityIds: [COMPANY] }
      : {}),
  });
  const evaluator: StockAccessEvaluator = {
    requestId: 'request-1',
    async operationEligible(operationId) {
      operations.push(operationId);
      if (options.eligible) return options.eligible(operationId);
      const op = model.operations.find((o) => o.operationId === operationId)!;
      return held.has(op.permission.targetId);
    },
    async query(permissionId, input) {
      asked.push({ permissionId, input });
      return decision(permissionId);
    },
    async companyScope() {
      return decision(LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID);
    },
    pinnedQuery(queryId) {
      if (options.pinned) return options.pinned(queryId);
      const q = model.queries.find((x) => x.queryId === queryId);
      if (!q) return null;
      const scope = (q as { legalEntityScope?: Row }).legalEntityScope;
      return {
        permissionId: q.permission.targetId,
        companyParameterId: scope
          ? (scope.operand as { parameterId: string }).parameterId
          : null,
      };
    },
  };
  return { evaluator, asked, operations };
}

const requirementsOf = (model: Model, action: string) => {
  const plan = publishedStockAccess(model, action, []);
  assert.equal(plan.status, 'listed');
  return plan as Extract<typeof plan, { status: 'listed' }>;
};
const everything = (model: Model, action: string) => {
  const plan = requirementsOf(model, action);
  return new Set([
    QUERY_BOUNDARY_PERMISSION_ID,
    LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
    ...[
      ...plan.requirements.read,
      ...plan.requirements.execute,
      ...(plan.requirements.return ?? []),
    ].map((r) => r.permissionId),
  ]);
};
const evaluated = async (
  model: Model,
  action: string,
  evaluator: StockAccessEvaluator,
) => {
  const r = await evaluateStockAccess(
    model,
    action,
    COMPANY,
    VERSION,
    evaluator,
  );
  assert.equal(r.status, 'evaluated', JSON.stringify(r));
  return r as Extract<typeof r, { status: 'evaluated' }>;
};

test('an unissued view is refused before the database is touched', async () => {
  const pool = new Proxy(
    {},
    {
      get() {
        throw new Error('the pool was used');
      },
    },
  ) as unknown as Pool;
  const unused = new Proxy(
    {},
    {
      get() {
        throw new Error('an evaluator was used');
      },
    },
  );
  const forged = Object.freeze({
    environmentId: 'e',
    principalId: 'p',
    tenantId: 't',
    requestId: 'r',
    release: { releaseId: 'x', contentHash: 'y' },
    pointer: { pointerId: 'z', fence: 1 },
  }) as unknown as RequestRuntimeView;
  await assert.rejects(
    readPublishedStockAccess(
      {
        pool,
        currentPolicy: unused as CurrentPolicyGateway,
        operations: unused as never,
      },
      forged,
      TAKE,
      COMPANY,
    ),
    (error: Error) =>
      /must be issued/u.test(error.message) &&
      !/pool was used|evaluator was used/u.test(error.message),
    'a forged caller reached the database or the evaluator',
  );
});

test('every requirement is decided by the evaluator, as the gateways ask', async () => {
  for (const [model, action] of [
    [outModel, TAKE],
    [inModel, RECEIVE],
  ] as const) {
    const { evaluator, asked, operations } = recorder(
      model,
      everything(model, action),
    );
    const r = await evaluated(model, action, evaluator);
    assert.equal(r.policyVersion, VERSION);
    assert.equal(r.legalEntityId, COMPANY);
    assert.equal(r.companyScope, 'ALLOW');
    assert.equal(r.recordAccess, 'notGuaranteed');
    assert.deepEqual(r.plan.missing, {
      read: [],
      execute: [],
      ...(r.plan.requirements.return ? { return: [] } : {}),
    });
    // Operations through the advisory eligibility check, once each.
    const plan = requirementsOf(model, action);
    assert.deepEqual([...new Set(operations)].sort(), [
      ...new Set(
        [...plan.requirements.execute, ...(plan.requirements.return ?? [])]
          .flatMap((q) => q.because)
          .sort(),
      ),
    ]);
    // Each read: the query boundary, then the query's own permission, with
    // the gateway's input and the company on the declared operand only.
    for (const requirement of plan.requirements.read) {
      const queries = model.queries.filter(
        (q) =>
          q.lifecycle === 'active' &&
          q.permission.targetId === requirement.permissionId &&
          q.sourceEntity.targetId === requirement.resourceId,
      );
      assert.ok(queries.length > 0);
      for (const query of queries) {
        const own = asked.filter(
          (a) =>
            a.permissionId === requirement.permissionId &&
            (a.input as Row).queryId === query.queryId,
        );
        const boundary = asked.filter(
          (a) =>
            a.permissionId === QUERY_BOUNDARY_PERMISSION_ID &&
            (a.input as Row).queryId === query.queryId,
        );
        assert.equal(own.length, 1, 'query decided other than once');
        assert.equal(boundary.length, 1, 'query boundary not decided once');
        const scope = (query as { legalEntityScope?: Row }).legalEntityScope;
        const args = scope
          ? {
              [(scope.operand as { parameterId: string }).parameterId]: COMPANY,
            }
          : {};
        assert.deepEqual(
          own[0]!.input,
          {
            arguments: args,
            kind: 'registeredSemanticQueryPolicyInput',
            queryId: query.queryId,
            requestId: 'request-1',
            schemaVersion: QUERY_POLICY_INPUT_VERSION,
          },
          'a query was decided with another input than the gateway sends',
        );
        assert.deepEqual(boundary[0]!.input, {
          ...own[0]!.input,
          kind: 'semanticQueryPolicyInput',
        });
      }
    }
  }
});

test('each permission the caller lacks is reported missing, and only it', async () => {
  for (const [model, action] of [
    [outModel, TAKE],
    [inModel, RECEIVE],
  ] as const) {
    const all = everything(model, action);
    const plan = requirementsOf(model, action);
    for (const removed of all) {
      if (
        removed === QUERY_BOUNDARY_PERMISSION_ID ||
        removed === LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID
      )
        continue;
      const held = new Set([...all].filter((id) => id !== removed));
      const r = await evaluated(model, action, recorder(model, held).evaluator);
      const expected = (group: 'read' | 'execute' | 'return') =>
        (plan.requirements[group] ?? [])
          .map((q) => q.permissionId)
          .filter((id) => id === removed);
      assert.deepEqual(
        r.plan.missing,
        {
          read: expected('read'),
          execute: expected('execute'),
          ...(plan.requirements.return ? { return: expected('return') } : {}),
        },
        'missing was not exactly the denied ' + removed,
      );
    }
  }
});

test('a denied boundary or company scope is never reported as access', async () => {
  const all = everything(outModel, TAKE);
  const plan = requirementsOf(outModel, TAKE);
  const noBoundary = new Set(all);
  noBoundary.delete(QUERY_BOUNDARY_PERMISSION_ID);
  const r = await evaluated(
    outModel,
    TAKE,
    recorder(outModel, noBoundary).evaluator,
  );
  assert.deepEqual(
    r.plan.missing.read,
    plan.requirements.read.map((q) => q.permissionId),
    'a read was allowed past a denied query boundary',
  );
  const ineligible = await evaluated(
    outModel,
    TAKE,
    recorder(outModel, all, {
      eligible: (id) => !id.endsWith('_stock_slip_take'),
    }).evaluator,
  );
  assert.deepEqual(
    ineligible.plan.missing.execute,
    [ns + 'permission.custom_dispatch_orders_lines_stock_slip_take'],
    'an ineligible issue was reported as allowed',
  );
  const noScope = new Set(all);
  noScope.delete(LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID);
  assert.equal(
    (await evaluated(outModel, TAKE, recorder(outModel, noScope).evaluator))
      .companyScope,
    'DENY',
    'a denied company scope was reported as allowed',
  );
});

test('mixed policy versions and a mismatched pinned catalog refuse', async () => {
  const all = everything(outModel, TAKE);
  const slipRead =
    ns + 'permission.custom_dispatch_orders_lines_stock_slip_read';
  assert.deepEqual(
    await evaluateStockAccess(
      outModel,
      TAKE,
      COMPANY,
      VERSION,
      recorder(outModel, all, {
        version: (id) =>
          id === slipRead ? 'northstar.current-policy/8' : VERSION,
      }).evaluator,
    ),
    {
      status: 'refused',
      reason: 'policy.mixed',
      nodeId: 'northstar.current-policy/7 northstar.current-policy/8',
    },
    'decisions from two policy versions were combined',
  );
  const noBoundary = new Set(all);
  noBoundary.delete(QUERY_BOUNDARY_PERMISSION_ID);
  assert.deepEqual(
    await evaluateStockAccess(
      outModel,
      TAKE,
      COMPANY,
      VERSION,
      recorder(outModel, noBoundary, {
        version: (id) =>
          id === slipRead ? 'northstar.current-policy/8' : VERSION,
      }).evaluator,
    ),
    {
      status: 'refused',
      reason: 'policy.mixed',
      nodeId: 'northstar.current-policy/7 northstar.current-policy/8',
    },
    'a denied boundary hid a decision from another policy version',
  );
  const slipGet = ns + 'query.custom_dispatch_orders_lines_stock_slip_get';
  const base = recorder(outModel, all).evaluator;
  assert.deepEqual(
    await evaluateStockAccess(
      outModel,
      TAKE,
      COMPANY,
      VERSION,
      recorder(outModel, all, {
        pinned: (id) =>
          id === slipGet
            ? {
                permissionId: ns + 'permission.custom_dispatch_orders_read',
                companyParameterId: null,
              }
            : base.pinnedQuery(id),
      }).evaluator,
    ),
    { status: 'refused', reason: 'release.mismatch', nodeId: slipGet },
    'a pinned catalog from another release was used',
  );
  assert.deepEqual(
    await evaluateStockAccess(
      outModel,
      TAKE,
      COMPANY,
      VERSION,
      recorder(outModel, all, { pinned: () => null }).evaluator,
    ),
    {
      status: 'refused',
      reason: 'release.mismatch',
      nodeId: ns + 'query.custom_dispatch_orders_lines_get',
    },
  );
  assert.deepEqual(
    await evaluateStockAccess(
      outModel,
      ns + 'operation.custom_dispatch_orders_action_open',
      COMPANY,
      VERSION,
      base,
    ),
    {
      status: 'refused',
      reason: 'choice.notStockAction',
      nodeId: ns + 'operation.custom_dispatch_orders_action_open',
    },
  );
});

test('a company-restricted read is allowed only conditionally', async () => {
  const all = everything(outModel, TAKE);
  const slipRead =
    ns + 'permission.custom_dispatch_orders_lines_stock_slip_read';
  const r = await evaluated(
    outModel,
    TAKE,
    recorder(outModel, all, { narrowed: new Set([slipRead]) }).evaluator,
  );
  assert.ok(
    r.conditionalReads.includes(slipRead),
    'a narrowed read was presented as unconditional',
  );
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.conditionalReads));
  assert.doesNotMatch(
    JSON.stringify(r),
    /effective|granted|roleId|role_key|recordId/iu,
  );
});
