import { ordersDesign as composedApplicationDefinition } from '../helpers/use-orders-design.js';
import { readFileSync } from 'node:fs';
import {
  DocumentPostingBinding,
  type LegacyPostingOperation,
} from '../../packages/canonical-model/src/document-posting.js';
import { postingReaderMatches } from '../../packages/canonical-model/src/document-posting-engines.js';
import { QUANTITY_ENTRY_OPERATION_READER } from '../../packages/canonical-model/src/quantity-entry-schema.js';
import {
  DOCUMENT_RECEIVE_DEPENDENCY_ROOT,
  DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT,
  DOCUMENT_VALUED_DEPENDENCY_ROOT,
} from '../../packages/compiler/src/document-stock-dependencies.js';
import { documentPostingReleaseProblem } from '../../packages/compiler/src/document-posting-admission.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addFullReturn,
  stockIssueApplication,
  stockIssueFixture,
} from '../helpers/document-stock-fixture.js';
import type { Authored } from '../helpers/open-item-fixture.js';
import {
  compilerInput,
  mustCompile,
  normalizedBytes,
  projectionPayload,
} from '../compiler/helpers.js';
import {
  compileApplication,
  expectedActiveReleaseFrom,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { engineTransitionMoves } from '../../packages/canonical-model/src/engine-transition-moves.js';
import {
  legacyInventoryRoute,
  STOCK_ISSUE_OPERATION_READER,
  STOCK_RETURN_OPERATION_READER,
  STOCK_VALUED_OPERATION_READER,
} from '../../packages/canonical-model/src/inventory-document-posting.js';

import {
  canonicalize,
  type VersionedNormalizedApplicationPackage,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { inventoryModuleDefinition } from '../../packages/domain/src/inventory/index.js';
import { assertComposedInventoryCollection } from '../helpers/assert-composed-inventory.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Field = Record<string, unknown> & {
  fieldId: string;
  presence: string;
  defaultSemantics: string;
  numbering?: Record<string, unknown>;
  fieldType: { kind: string; options?: { optionId: string }[] };
};
const ns = 'northstar.app';
const fields = (definition: Record<string, unknown>) =>
  new Map(
    (definition.fields as Field[]).map((value) => [value.fieldId, value]),
  );
const transaction = (name: string) =>
  `${ns}:field.inventory_transaction_${name}`;
/**
 * The four fields a stock document never has typed (owner ruling R5'). They
 * stay required: the editor's first save writes them, because a released
 * field's NOT NULL is not a storage transition the planner admits.
 */
const WRITTEN_AT_FIRST_SAVE = [
  'source_type',
  'source_id',
  'recorded_at',
  'actor_id',
];

test('INVENTORY-PARITY: the product mounts stock documents numbered STK-000001, their source, recorded time and actor still required', () => {
  const composed = inventoryModuleDefinition(ns, { documentEntry: true });
  assert.doesNotThrow(() => normalizeApplicationPackage(composed));
  const declared = fields(composed);
  assert.deepEqual(declared.get(transaction('number'))!.numbering, {
    kind: 'documentSequence',
    sequenceId: `${ns}:document_sequence.inventory_transaction`,
    prefix: 'STK',
    minimumDigits: 6,
    start: 1,
  });
  for (const name of WRITTEN_AT_FIRST_SAVE) {
    assert.equal(declared.get(transaction(name))!.presence, 'required', name);
    assert.equal(
      declared.get(transaction(name))!.defaultSemantics,
      'none',
      name,
    );
  }
  // Release verification's probe draft takes the first type option, a goods
  // receipt, so the route's declared refusal is the first one it meets.
  assert.equal(
    declared.get(transaction('type'))!.fieldType.options?.[0]?.optionId,
    `${ns}:option.inventory_transaction_type_goods_receipt`,
  );
});

test('INVENTORY-PARITY: the standalone kernel harness keeps the module it has always compiled', () => {
  const standalone = inventoryModuleDefinition(ns);
  assert.deepEqual(inventoryModuleDefinition(ns, {}), standalone);
  const declared = fields(standalone);
  assert.equal(declared.get(transaction('number'))!.numbering, undefined);
  // Document entry adds numbering and the stock count workflow's evidence.
  const composed = fields(
    inventoryModuleDefinition(ns, { documentEntry: true }),
  );
  const differing = [...composed.keys()].filter(
    (fieldId) =>
      JSON.stringify(composed.get(fieldId)) !==
      JSON.stringify(declared.get(fieldId)),
  );
  assert.deepEqual(differing, [
    transaction('number'),
    `${ns}:field.stock_count_number`,
    `${ns}:field.stock_count_state`,
    `${ns}:field.stock_count_count_type`,
    `${ns}:field.stock_count_counting_mode`,
    `${ns}:field.stock_count_line_physical_quantity`,
    // LOT-SERIAL-2: the number each count line speaks for.
    `${ns}:field.stock_count_line_tracking_number`,
  ]);
});

test('STOCK-COUNTS: the product mounts stock counts numbered CNT-000001 with Start counting, Review, Post, Return to counting and Cancel count on the posting route; a reviewed or cancelled count is frozen and the companion relations are retired', () => {
  type Operation = Record<string, unknown> & {
    operationId: string;
    label?: string;
    tier: string;
    confirmation: string;
    effect: { kind: string; capability?: { targetId: string } };
    precondition?: Record<string, unknown>;
  };
  const composed = inventoryModuleDefinition(ns, { documentEntry: true });
  assert.doesNotThrow(() => normalizeApplicationPackage(composed));
  assert.deepEqual(
    fields(composed).get(`${ns}:field.stock_count_number`)!.numbering,
    {
      kind: 'documentSequence',
      sequenceId: `${ns}:document_sequence.stock_count`,
      prefix: 'CNT',
      minimumDigits: 6,
      start: 1,
    },
  );
  const state = (local: string) => ({
    field: {
      kind: 'fieldReference',
      schemaVersion: 'v6',
      targetId: `${ns}:field.stock_count_state`,
    },
    kind: 'fieldComparisonPredicate',
    operator: 'equals',
    schemaVersion: 'v6',
    value: {
      kind: 'textValue',
      schemaVersion: 'v6',
      value: `${ns}:option.stock_count_state_${local}`,
    },
  });
  const operations = composed.operations as Operation[];
  const operation = (local: string) =>
    operations.find(
      (value) => value.operationId === `${ns}:operation.${local}`,
    );
  // Each command acts in its states, on the posting capability's route.
  const either = (...locals: string[]) => ({
    kind: 'anyPredicate',
    schemaVersion: 'v6',
    terms: locals.map(state),
  });
  // A reversal is never returned to counting (review round 1, SC-6).
  const notReversal = {
    kind: 'notPredicate',
    schemaVersion: 'v6',
    term: {
      field: {
        kind: 'fieldReference',
        schemaVersion: 'v6',
        targetId: `${ns}:field.stock_count_kind`,
      },
      kind: 'fieldComparisonPredicate',
      operator: 'equals',
      schemaVersion: 'v6',
      value: {
        kind: 'textValue',
        schemaVersion: 'v6',
        value: `${ns}:option.stock_count_kind_reversal`,
      },
    },
  };
  assert.deepEqual(
    operation('stock_count_reopen')!.precondition,
    {
      kind: 'allPredicate',
      schemaVersion: 'v6',
      terms: [state('reviewed'), notReversal],
    },
    'Return to counting is declared for a reviewed count that is not a reversal (SC-6)',
  );
  assert.deepEqual(
    ['start', 'review', 'post', 'reopen', 'cancel'].map((action) => {
      const value = operation(`stock_count_${action}`)!;
      return [
        value.label,
        value.tier,
        value.effect.kind,
        value.effect.capability?.targetId,
        value.confirmation,
        value.precondition,
      ];
    }),
    (
      [
        ['Start counting', state('draft'), 'none'],
        ['Review', state('counting'), 'none'],
        ['Post', state('reviewed'), 'humanRequired'],
        [
          'Return to counting',
          {
            kind: 'allPredicate',
            schemaVersion: 'v6',
            terms: [state('reviewed'), notReversal],
          },
          'none',
        ],
        [
          'Cancel count',
          either('draft', 'counting', 'reviewed'),
          'humanRequired',
        ],
      ] as const
    ).map(([label, precondition, confirmation]) => [
      label,
      'o1',
      'registeredCapabilityEffect',
      'northstar.inventory:capability.posting',
      confirmation,
      precondition,
    ]),
  );
  // The standalone kernel harness has no count route.
  assert.equal(
    (inventoryModuleDefinition(ns).operations as Operation[]).some((value) =>
      /:operation\.stock_count_(start|review|post|reopen|cancel)$/u.test(
        value.operationId,
      ),
    ),
    false,
  );
  // A count and its lines change generically only while a draft or counting.
  for (const action of ['create', 'update', 'archive', 'restore'])
    assert.deepEqual(operation(`stock_count_${action}`)!.precondition, {
      kind: 'allPredicate',
      schemaVersion: 'v6',
      terms: ['reviewed', 'posted', 'cancelled'].map((local) => ({
        kind: 'notPredicate',
        schemaVersion: 'v6',
        term: state(local),
      })),
    });
  // The posting kernel's companions are retired from every generic input.
  const relations = composed.relations as (Record<string, unknown> & {
    relationId: string;
  })[];
  for (const local of [
    'stock_count_transaction',
    'stock_count_line_transaction_line',
  ])
    assert.equal(
      relations.find((value) => value.relationId === `${ns}:relation.${local}`)!
        .lifecycle,
      'retired',
      local,
    );
});

test('INTERACT-1: composed stock tasks retain the governed posting operation', () => {
  const application = composedApplicationDefinition();
  const inventory = inventoryModuleDefinition(ns, {
    companyReorderRule: true,
    listPricingPolicy: true,
    documentEntry: true,
  });
  const surfaces = application.surfaces as Record<string, unknown>[];
  const check = (candidate: readonly unknown[]) =>
    assertComposedInventoryCollection(
      'surfaces',
      candidate,
      inventory.surfaces as unknown[],
      ns,
    );
  assert.doesNotThrow(() => check(surfaces));
  const changed = structuredClone(surfaces);
  const document = changed.find(
    (surface) =>
      surface.surfaceId === `${ns}:surface.inventory_transaction_detail`,
  )!;
  const composition = document.composition as {
    actions: { steps: { operation: { targetId: string } }[] }[];
  };
  composition.actions[0]!.steps[0]!.operation.targetId = `${ns}:operation.inventory_transaction_update`;
  assert.throws(() => check(changed), /stock task is one governed Post/u);
});

test('X9 compiles a quantity-only issue with its required cost link on either scope', () => {
  for (const [name, scope] of [
    ['custom_material_slip', 'line'],
    ['custom_kit_draw', 'header'],
  ] as const) {
    const { app, block, operation } = stockIssueFixture(name, scope);
    delete app.staffRoles;
    const result = mustCompile(compilerInput(normalizedBytes(app)));
    const operations = projectionPayload<{ operations: Authored[] }>(
      result,
      PROJECTION_FAMILY_IDS.operationCatalog,
    );
    if (name === 'custom_material_slip') {
      // Pin the composed fixture (re-pinned at TRAIN-10: the draft gained its reversal date; at batch-244: the comparative statements and the three company Tasks; at batch-245: STOCK-ACCOUNT-SETUP-1's stock setup task, the recognition and bank Tasks; at batch-246: the reservation's held-for record and line; at batch-247A: ACCOUNTING-WIRING-1/2's bank Complete Task confirmation, review reference and page inputs, the Match description and the optional intercompany post preview code; at batch-247: the four fixed-asset Tasks; at batch-253: the stock setup task's description; at LOT-SERIAL-2: the tracking member on item, movement and every stock line, and the number inputs of the Tasks; at SUPPLIER-CREDIT-1: the sentences of Put account and Set up chart; at batch-257: the numbers of LOT-SERIAL-2's two readers, 154 and 155).
      assert.equal(
        result.releaseRoot,
        '6d0bc231a9bdee9bc69d567994d8c733c7b6f3d7043028a3175115fbcfb0d5c8',
      );
    }
    const issued = operations.operations.find(
      (o) => o.operationId === operation.operationId,
    )!;
    assert.deepEqual(issued.documentPosting, block);
    assertPinnedOperationDefinition(issued);
    assert.equal(
      result.bundle.releaseManifest.projections.find(
        (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
      )?.requiredRuntimeCapability.minimumVersion,
      STOCK_ISSUE_OPERATION_READER,
    );
    assert.deepEqual(
      engineTransitionMoves(operations).filter(
        (move) => move.operationId === operation.operationId,
      ),
      [
        {
          operationId: operation.operationId,
          recordTypeId: block.header.entity,
          fieldId: block.state.field,
          from: block.state.from,
          to: block.state.to,
          via: 'command',
        },
      ],
    );
  }
});

test('X9 compile, activation and request admission refuse the same invalid declarations', () => {
  const { app, operation } = stockIssueFixture();
  const bytes = normalizedBytes(app);
  const result = mustCompile(compilerInput(bytes));
  const originalCatalog = projectionPayload<{ operations: Authored[] }>(
    result,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queries = projectionPayload<{ queries: Authored[] }>(
    result,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload<{
    entities: Authored[];
    relations: Authored[];
  }>(result, PROJECTION_FAMILY_IDS.storageTarget);

  const checks: [
    string,
    (state: Authored, post: Authored, roles: Authored) => void,
    string,
  ][] = [
    [
      'shared cost target',
      (s, _p, roles) => {
        s.relations.find(
          (r: Authored) => r.relationId === roles.costObject,
        ).targetEntity.targetId = ns + ':entity.item';
      },
      'role.costObject',
    ],
    [
      'optional cost link',
      (s, _p, roles) => {
        s.relations.find(
          (r: Authored) => r.relationId === roles.costObject,
        ).required = false;
      },
      'role.costObject',
    ],
    [
      'missing cost role',
      (_s, _p, roles) => {
        delete roles.costObject;
      },
      'roles',
    ],
    [
      'two cost scopes',
      (_s, _p, roles) => {
        roles.headerCostObject = roles.costObject;
      },
      'roles',
    ],
    [
      'cost link outside document',
      (_s, _p, roles) => {
        roles.costObject = ns + ':relation.shipment_order';
      },
      'role.costObject',
    ],
    [
      'wrong item type',
      (s, _p, roles) => {
        s.relations.find(
          (r: Authored) => r.relationId === roles.item,
        ).targetEntity.targetId = ns + ':entity.location';
      },
      'role.item',
    ],
    [
      'line location bound on header',
      (s, p, roles) => {
        s.relations.find(
          (r: Authored) => r.relationId === roles.location,
        ).sourceEntity.targetId = p.documentPosting.header.entity;
      },
      'role.location',
    ],
    [
      'civil date in instant role',
      (_s, p, roles) => {
        roles.effectiveAt =
          p.documentPosting.header.entity.replace(':entity.', ':field.') +
          '_date';
      },
      'role.effectiveAt',
    ],
    [
      'quantity with more than twenty integer digits',
      (s, _p, roles) => {
        s.fields.find(
          (f: Authored) => f.fieldId === roles.quantity,
        ).fieldType.precision = 38;
      },
      'role.quantity',
    ],
    [
      'text quantity',
      (_s, _p, roles) => {
        roles.quantity = roles.unit;
      },
      'role.quantity',
    ],
    [
      'blockless alias',
      (_s, p) => {
        delete p.documentPosting;
        p.readBack.targetId = ns + ':query.inventory_transaction_get';
      },
      'legacyRoute',
    ],
    [
      'retired blockless alias',
      (_s, p) => {
        delete p.documentPosting;
        p.lifecycle = 'retired';
      },
      'legacyRoute',
    ],
    [
      'old wire on stock capability',
      (_s, p) => {
        p.documentPosting.bindingVersion = 'documentPosting/v1';
        delete p.documentPosting.effect;
        delete p.documentPosting.costing;
      },
      'bindingVersion',
    ],
  ];
  for (const [label, mutate, reason] of checks) {
    const authored = structuredClone(app);
    const authoredPost = authored.operations.find(
      (op: Authored) => op.operationId === operation.operationId,
    );
    mutate(authored, authoredPost, authoredPost.documentPosting.roles);
    const state: Authored = normalizeApplicationPackage(authored);
    const post = state.operations.find(
      (op: Authored) => op.operationId === operation.operationId,
    );
    const catalog = structuredClone(originalCatalog);
    const entry = catalog.operations.find(
      (op) => op.operationId === post.operationId,
    )!;
    if (post.documentPosting) entry.documentPosting = post.documentPosting;
    else delete entry.documentPosting;
    entry.readBackQueryId = post.readBack.targetId;
    entry.lifecycle = post.lifecycle;
    const failure = compileApplication(
      compilerInput(Buffer.from(canonicalize(state))),
    );
    assert.equal(failure.status, 'failed', label);
    assert.ok(
      failure.diagnostics.some((d) => d.rule === reason),
      label + ' ' + JSON.stringify(failure.diagnostics),
    );
    for (const plan of [storage, undefined]) {
      const problem = documentPostingReleaseProblem(
        state as VersionedNormalizedApplicationPackage,
        catalog,
        queries,
        plan,
      );
      assert.equal(problem?.reason, reason, label);
    }
  }
  for (const unsupported of [{ effect: 'reserve' }, { costing: 'average' }]) {
    const { app: changed, block } = stockIssueFixture();
    Object.assign(block, unsupported);
    assert.throws(() => normalizedBytes(changed), /CANON_SCHEMA_INVALID/u);
    const state: Authored = JSON.parse(new TextDecoder().decode(bytes));
    const post = state.operations.find(
      (op: Authored) => op.operationId === operation.operationId,
    );
    Object.assign(post.documentPosting, unsupported);
    const catalog = structuredClone(originalCatalog);
    catalog.operations.find(
      (op) => op.operationId === post.operationId,
    )!.documentPosting = post.documentPosting;
    for (const plan of [storage, undefined])
      assert.equal(
        documentPostingReleaseProblem(
          state as VersionedNormalizedApplicationPackage,
          catalog,
          queries,
          plan,
        )?.reason,
        'binding',
      );
  }
  const state = JSON.parse(
    new TextDecoder().decode(bytes),
  ) as VersionedNormalizedApplicationPackage;
  const costLinkId = operation.documentPosting.roles.costObject;
  const misclassified = structuredClone(storage);
  const relation = misclassified.relations.find(
    (r) => r.relationId === costLinkId,
  )!;
  misclassified.entities.find(
    (e) => e.entityId === relation.targetEntityId,
  )!.legalEntity.familyClassification = 'tenantShared';
  const nullable = structuredClone(storage);
  nullable.relations.find(
    (r) => r.relationId === costLinkId,
  )!.relationColumn.nullable = true;
  for (const invalid of [misclassified, nullable]) {
    assert.equal(
      documentPostingReleaseProblem(state, originalCatalog, queries, invalid)
        ?.reason,
      'role.costObject',
    );
  }
  const missingReadBack = {
    queries: queries.queries.filter(
      (query) => query.queryId !== operation.readBack.targetId,
    ),
  };
  const forged = structuredClone(originalCatalog);
  delete forged.operations.find(
    (op) => op.operationId === operation.operationId,
  )!.documentPosting;
  for (const plan of [storage, undefined]) {
    assert.equal(
      documentPostingReleaseProblem(state, originalCatalog, queries, plan),
      undefined,
    );
    assert.equal(
      documentPostingReleaseProblem(state, forged, queries, plan)?.reason,
      'catalog',
    );
    assert.equal(
      documentPostingReleaseProblem(
        state,
        originalCatalog,
        missingReadBack,
        plan,
      )?.reason,
      'catalog',
    );
  }
});

test('X9 takes precedence over every legacy command before preparation or execution touches storage', async () => {
  const current = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  ).application.compiled;
  const catalogs = projectionPayload<{ operations: Authored[] }>(
    current,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queries = projectionPayload<{ queries: Authored[] }>(
    current,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const { block } = stockIssueFixture();
  const state: Authored = JSON.parse(
    new TextDecoder().decode(current.normalizedDefinitionBytes),
  );
  const hasField = (id: string, entityId: string) =>
    state.fields.some(
      (f: Authored) =>
        f.fieldId === id &&
        f.entity.targetId === entityId &&
        f.lifecycle === 'active',
    );
  let reads = 0;
  const executor = INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.create({
    releaseContentHash: current.releaseRoot,
    releaseId: '00000000-0000-4000-8000-000000000001',
    projection: (family: string) => {
      reads++;
      if (family === PROJECTION_FAMILY_IDS.operationCatalog)
        return { payload: catalogs, contentHash: 'b'.repeat(64) };
      return {
        payload: projectionPayload(
          current,
          PROJECTION_FAMILY_IDS.storageTarget,
        ),
        contentHash: 'a'.repeat(64),
      };
    },
  } as never);
  // Made once: the storage plan and the operations; and for the posting kernel
  // the operations and the pages again, which name who holds stock
  // (WAITING-STOCK-1). No command below reads any of them.
  assert.equal(reads, 4);
  const routes = [];
  for (const op of catalogs.operations.filter(
    (o) => o.effect.capability?.targetId === block.engine,
  )) {
    const readBackDefinition = queries.queries.find(
      (q) => q.queryId === op.readBackQueryId,
    )!;
    routes.push(
      legacyInventoryRoute(
        op as LegacyPostingOperation,
        readBackDefinition.sourceEntityId,
        hasField,
      ),
    );
    const request = {
      definition: { ...op, documentPosting: block },
      readBackDefinition,
    };
    for (const invoke of [
      executor.prepareAuthorization.bind(executor),
      executor.execute.bind(executor),
    ])
      await assert.rejects(invoke(request as never), {
        code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
      });
  }
  assert.deepEqual(routes.sort(), [
    'cancel',
    'document',
    'post',
    'reopen',
    'review',
    'start',
  ]);
  assert.equal(reads, 4, 'a command read the release before it was refused');
  const legacy = catalogs.operations.find((o) =>
    o.operationId.endsWith(':operation.inventory_transaction_post'),
  )!;
  const readBackDefinition = queries.queries.find(
    (q) => q.queryId === legacy.readBackQueryId,
  )!;
  const request = {
    definition: { ...legacy, operationId: ns + ':operation.unknown' },
    readBackDefinition,
  };
  for (const invoke of [
    executor.prepareAuthorization.bind(executor),
    executor.execute.bind(executor),
  ])
    await assert.rejects(
      invoke(request as never),
      /the posting capability route is not the admitted operation/u,
    );
});

test('X9 preserves the shipped application and shell release roots and catalog bytes', () => {
  const stored = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const parent = stored.applications.at(-2) ?? stored.bootstrap;
  const head = stored.application;
  const input = compilerInput(
    head.normalizedDefinitionBytes,
    expectedActiveReleaseFrom(parent.compiled),
  );
  const compiled = mustCompile({
    ...input,
    profile: {
      ...input.profile,
      compilerSemanticProfileVersion:
        head.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
    },
  });
  assert.equal(compiled.releaseRoot, head.compiled.releaseRoot);
  assert.deepEqual(
    compiled.bundle.artifacts.map((a) => Buffer.from(a.canonicalBytes)),
    head.compiled.bundle.artifacts.map((a) => Buffer.from(a.canonicalBytes)),
  );
  const shell = mustCompile(
    compilerInput(
      normalizedBytes(
        JSON.parse(
          readFileSync('apps/web/release/shell.authored.json', 'utf8'),
        ),
      ),
    ),
  );
  assert.equal(
    shell.releaseRoot,
    JSON.parse(readFileSync('apps/web/release/shell.compiled.json', 'utf8'))
      .releaseRoot,
  );
});

test('a full return names the posted issue operation and raises the operation reader', () => {
  const fixture = stockIssueApplication(true);
  const release = parseCompiledApplication(fixture.application).application;
  const projection = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  );
  assert.equal(
    projection?.requiredRuntimeCapability.minimumVersion,
    STOCK_RETURN_OPERATION_READER,
  );
  assert.equal(fixture.storage.documentStock?.version, 6);
  const fullReturn = fixture.fullReturn!;
  assert.equal(fullReturn.block.issueOperation, fixture.operation.operationId);
  assert.deepEqual(
    fixture.storage.documentStock.operations.find(
      (o) => o.operationId === fullReturn.operation.operationId,
    )?.block,
    fullReturn.block,
  );
});

test('a cumulative v2 issue is admitted and a return requires its own typed issue reference', () => {
  const f = stockIssueFixture();
  f.block.bindingVersion = 'documentStock/v2';
  const reverse = addFullReturn(f, 'custom_material_slip');
  const valid = mustCompile(compilerInput(normalizedBytes(f.app)));
  const catalog = projectionPayload<{ operations: Authored[] }>(
    valid,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queries = projectionPayload<{ queries: Authored[] }>(
    valid,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload(valid, PROJECTION_FAMILY_IDS.storageTarget);
  const moves = engineTransitionMoves(catalog);
  assert.ok(
    moves.some(
      (m) =>
        m.operationId === reverse.operation.operationId &&
        m.recordTypeId === reverse.block.header.entity,
    ),
  );
  reverse.block.issueOperation = reverse.operation.operationId;
  const invalid = normalizedBytes(f.app);
  const result = compileApplication(compilerInput(invalid));
  assert.equal(result.status, 'failed');
  assert.ok(result.diagnostics.some((d) => d.rule === 'originalIssue'));
  catalog.operations.find(
    (o) => o.operationId === reverse.operation.operationId,
  )!.documentPosting.issueOperation = reverse.operation.operationId;
  const revision = JSON.parse(Buffer.from(invalid).toString());
  for (const plan of [storage, undefined])
    assert.equal(
      documentPostingReleaseProblem(revision, catalog, queries, plan)?.reason,
      'originalIssue',
    );
});

test('valued issue and return require the next operation reader and the pinned cost reads', () => {
  const f = stockIssueApplication(true, true);
  const release = parseCompiledApplication(f.application).application;
  const catalog = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  );
  assert.equal(
    catalog?.requiredRuntimeCapability.minimumVersion,
    STOCK_VALUED_OPERATION_READER,
  );
  const route = f.storage.documentStock;
  assert.ok(route && 'members' in route && 'reversalField' in route.members);
  assert.equal(route.version, 7);
  assert.equal(route.dependencySetRoot, DOCUMENT_VALUED_DEPENDENCY_ROOT);
  for (const member of [route.members.movement, route.members.transaction]) {
    assert.equal(
      Object.hasOwn(member, 'receive'),
      false,
      'v3 acquired a fresh inflow role',
    );
    const physical = f.storage.entities
      .flatMap((e) => e.columns)
      .find((c) => c.canonicalFieldId === member.field)!;
    assert.ok(
      !physical.fieldContract.enumOptionIds.some((id) =>
        id.endsWith('_receive'),
      ),
      'v3 storage gained a receive option',
    );
  }
  for (const o of route.operations) {
    assert.equal(o.block.costing, 'movingAverage');
    assert.ok(
      o.reads.some((r) => r.queryId === 'northstar.app:query.vendor_bill_list'),
    );
  }
});

test('a valued declaration refuses a cost operand withheld by its dependency query', () => {
  const { app, block } = stockIssueFixture();
  block.bindingVersion = 'documentStock/v3';
  block.costing = 'movingAverage';
  const source = app.queries.find(
    (q: Authored) =>
      q.queryId === 'northstar.app:query.goods_receipt_line_list',
  );
  const unitCost = 'northstar.app:field.goods_receipt_line_unit_cost';
  const visible = source.selections.filter(
    (s: Authored) => s.field.targetId !== unitCost,
  );
  assert.equal(visible.length, source.selections.length - 1);
  source.selections = visible;
  const result = compileApplication(compilerInput(normalizedBytes(app)));
  assert.equal(result.status, 'failed');
  assert.ok(result.diagnostics.some((d) => d.rule === 'dependencies'));
});

test('fresh receive pins its own reader, operation, grants and physical roles', () => {
  const f = stockIssueApplication(false, false, false, 'receive');
  const { compiled, normalizedDefinitionBytes } = parseCompiledApplication(
    f.application,
  ).application;
  const state = JSON.parse(
    Buffer.from(normalizedDefinitionBytes).toString(),
  ) as VersionedNormalizedApplicationPackage;
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const catalog = projectionPayload<{ operations: Authored[] }>(
    compiled,
    family,
  );
  const queries = projectionPayload(
    compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const op = catalog.operations.find(
    (o) => o.operationId === f.operation.operationId,
  )!;
  assert.deepEqual(op.documentPosting, f.block);
  assertPinnedOperationDefinition(op);
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )?.requiredRuntimeCapability.minimumVersion,
    123,
    'fresh receive requires reader 123',
  );
  // Older quantity-entry catalogs allowed a range of compatible floors.
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 122),
    false,
    'quantity entry admitted an old receive reader',
  );
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 123),
    true,
  );

  const route = f.storage.documentStock;
  assert.ok(
    route?.version === 8,
    'receive requires a distinct dependency version',
  );
  assert.equal(route.dependencySetRoot, DOCUMENT_RECEIVE_DEPENDENCY_ROOT);
  assert.equal(route.extends, DOCUMENT_VALUED_DEPENDENCY_ROOT);
  const entry = route.operations.find(
    (o) => o.operationId === f.operation.operationId,
  )!;
  assert.deepEqual(entry.block, f.block);
  assert.equal(entry.block.effect, 'receive');
  assert.equal(entry.block.costing, 'quantityOnly');
  const problem = (storage: typeof f.storage) =>
    documentPostingReleaseProblem(state, catalog, queries, storage)?.reason;
  assert.equal(problem(f.storage), undefined);
  const oldRoot = structuredClone(f.storage);
  oldRoot.documentStock!.dependencySetRoot = DOCUMENT_VALUED_DEPENDENCY_ROOT;
  assert.equal(
    problem(oldRoot),
    'dependencies',
    'receive accepted the previous dependency root',
  );
  for (const [key, id] of [
    ['movement', 'inventory_posting_role_receive'],
    ['transaction', 'inventory_transaction_type_receive'],
  ] as const) {
    const member: { field: string; issue: string; receive: string } =
      route.members[key];
    assert.equal(member.receive, ns + ':option.' + id);
    const forged = structuredClone(f.storage);
    const changed = forged.documentStock;
    assert.ok(changed?.version === 8);
    changed.members[key].receive = member.issue;
    assert.equal(
      problem(forged),
      'dependencies',
      'receive trusted a substituted ' + key + ' role',
    );
    const drift = structuredClone(f.storage);
    const col = drift.entities
      .flatMap((e) => e.columns)
      .find((c) => c.canonicalFieldId === member.field)!;
    const ids = col.fieldContract.enumOptionIds;
    assert.equal(ids.filter((value) => value === member.receive).length, 1);
    col.fieldContract.enumOptionIds = ids.filter(
      (value) => value !== member.receive,
    );
    assert.equal(
      problem(drift),
      'dependencies',
      'receive ignored the missing ' + key + ' option',
    );
  }
  const item = entry.reads.find((r) => r.entityId === ns + ':entity.item')!;
  const location = entry.reads.find(
    (r) => r.entityId === ns + ':entity.location',
  )!;
  assert.ok(item.queryId && item.permissionId && location.permissionId);
  const switched = structuredClone(f.storage);
  const read = switched
    .documentStock!.operations.find((o) => o.operationId === entry.operationId)!
    .reads.find((r) => r.queryId === item.queryId)!;
  read.permissionId = location.permissionId;
  assert.equal(
    problem(switched),
    'dependencies',
    'receive accepted a different read permission',
  );
  // The confirmation follows the released get before the write checks run.
  const line = entry.reads.find(
    (r) => r.entityId === f.block.header.entity + '_line',
  )!;
  assert.ok(line.queryId && line.permissionId !== location.permissionId);
  const catalogWith = (change: Record<string, string> | 'duplicate') => {
    const copy = structuredClone(queries) as {
      queries: Record<string, string>[];
    };
    const get = copy.queries.find((q) => q.queryId === line.queryId)!;
    if (change === 'duplicate') copy.queries.push({ ...get });
    else Object.assign(get, change);
    return copy;
  };
  const withheld: Authored = structuredClone(state);
  const lineGet = withheld.queries.find(
    (q: Authored) => q.queryId === line.queryId,
  );
  assert.equal(lineGet.filter.kind, 'booleanPredicate');
  assert.equal(lineGet.filter.value, true);
  lineGet.filter.value = false;
  for (const storage of [undefined, f.storage]) {
    assert.equal(
      documentPostingReleaseProblem(
        withheld as VersionedNormalizedApplicationPackage,
        catalog,
        queries,
        storage,
      )?.reason,
      'dependencies',
      'receive widened a withheld line read',
    );
    assert.equal(
      documentPostingReleaseProblem(state, catalog, queries, storage),
      undefined,
    );
    for (const change of [
      { permissionId: location.permissionId },
      { sourceEntityId: location.entityId! },
      { tier: 'q1' },
      { lifecycle: 'retired' },
      { queryType: 'list' },
      'duplicate',
    ] as const) {
      assert.equal(
        documentPostingReleaseProblem(
          state,
          catalog,
          catalogWith(change),
          storage,
        )?.reason,
        'dependencies',
        'receive accepted a crossed compiled get ' + JSON.stringify(change),
      );
    }
  }
  // Check the declaration without a storage projection so an independent
  // comparison of the compiled catalog cannot hide a missing grant check.
  const altered: Authored = structuredClone(state);
  const permission = altered.permissions.find(
    (p: Authored) => p.permissionId === item.permissionId,
  );
  permission.resource.targetId = location.entityId;
  assert.equal(
    documentPostingReleaseProblem(
      altered as VersionedNormalizedApplicationPackage,
      catalog,
      queries,
    )?.reason,
    'dependencies',
    'receive accepted a crossed item grant',
  );
  const missing: Authored = structuredClone(state);
  missing.queries = missing.queries.filter(
    (q: Authored) => q.queryId !== item.queryId,
  );
  assert.equal(
    documentPostingReleaseProblem(
      missing as VersionedNormalizedApplicationPackage,
      catalog,
      queries,
    )?.reason,
    'dependencies',
    'receive admitted a missing item read',
  );
});

test('fresh receive cannot borrow issue, mirror or valued bindings', () => {
  const { block, operation } = stockIssueFixture();
  const valid = {
    ...block,
    bindingVersion: 'documentStock/v4',
    effect: 'receive',
  };
  assert.ok(DocumentPostingBinding.safeParse(valid).success);
  for (const unsupported of [
    { effect: 'issue' },
    { effect: 'return' },
    { issueOperation: operation.operationId },
    { costing: 'movingAverage' },
    { bindingVersion: 'documentStock/v1' },
    { bindingVersion: 'documentStock/v2' },
    { bindingVersion: 'documentStock/v3' },
  ])
    assert.equal(
      DocumentPostingBinding.safeParse({ ...valid, ...unsupported }).success,
      false,
      'receive accepted ' + JSON.stringify(unsupported),
    );
});

test('an actual receipt binds its price, currency and authorized cost reads to the released columns', () => {
  const f = stockIssueApplication(false, true, false, 'receive');
  const { compiled, normalizedDefinitionBytes } = parseCompiledApplication(
    f.application,
  ).application;
  const model = JSON.parse(
    Buffer.from(normalizedDefinitionBytes).toString(),
  ) as VersionedNormalizedApplicationPackage;
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const catalog = projectionPayload<{ operations: Authored[] }>(
    compiled,
    family,
  );
  const queries = projectionPayload<{ queries: Authored[] }>(
    compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const op = catalog.operations.find(
    (o) => o.operationId === f.operation.operationId,
  )!;
  assertPinnedOperationDefinition(op);
  assert.ok('documentPosting' in op);
  assert.deepEqual(op.documentPosting, f.block);
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )?.requiredRuntimeCapability.minimumVersion,
    125,
    'actual receipt did not require the priced reader',
  );
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 124),
    false,
  );
  assert.equal(
    postingReaderMatches(catalog, QUANTITY_ENTRY_OPERATION_READER, 125),
    true,
  );
  const route = f.storage.documentStock;
  assert.ok(
    route?.version === 9,
    'actual receipt used an older dependency set',
  );
  assert.equal(
    route.dependencySetRoot,
    DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT,
  );
  assert.equal(route.extends, DOCUMENT_RECEIVE_DEPENDENCY_ROOT);
  const entry = route.operations.find(
    (o) => o.operationId === f.operation.operationId,
  )!;
  assert.deepEqual(entry.block, f.block);
  assert.ok(
    'factReadQueryId' in entry &&
      entry.factReadQueryId === f.operation.readBack.targetId,
    'actual receipt lost its frozen cost read',
  );
  assert.ok(
    entry.reads.some(
      (r) =>
        r.queryId === ns + ':query.goods_receipt_line_list' && r.permissionId,
    ),
    'actual receipt lost the cost input permissions',
  );
  assert.equal(
    documentPostingReleaseProblem(model, catalog, queries, f.storage),
    undefined,
  );
  const noCurrency: Authored = structuredClone(model);
  noCurrency.logicalFields = noCurrency.logicalFields.filter(
    (d: Authored) => d.fieldId !== f.block.roles.currency,
  );
  assert.equal(
    documentPostingReleaseProblem(
      noCurrency as VersionedNormalizedApplicationPackage,
      catalog,
      queries,
    )?.reason,
    'role.currency',
    'ordinary text supplied the receipt currency',
  );
  for (const key of ['unitCost', 'currency'] as const) {
    const id: string = f.block.roles[key];
    const stripped = structuredClone(f.block);
    delete stripped.roles[key];
    assert.equal(
      DocumentPostingBinding.safeParse(stripped).success,
      false,
      'actual receipt omitted ' + key,
    );
    const without: Authored = structuredClone(model);
    const field = without.fields.find((v: Authored) => v.fieldId === id);
    const ref = entry.reads.find((r) => r.entityId === field.entity.targetId)!;
    const get = without.queries.find(
      (q: Authored) => q.queryId === ref.queryId,
    );
    const released = structuredClone(queries);
    const visible = released.queries.find((q) => q.queryId === ref.queryId)!;
    visible.selections = visible.selections.filter(
      (s: Authored) => s.fieldId !== id,
    );
    assert.equal(
      documentPostingReleaseProblem(model, catalog, released, f.storage)
        ?.reason,
      'dependencies',
      'compiled receipt get omitted ' + key,
    );
    get.selections = get.selections.filter(
      (s: Authored) => s.field.targetId !== id,
    );
    assert.equal(
      documentPostingReleaseProblem(
        without as VersionedNormalizedApplicationPackage,
        catalog,
        released,
      )?.reason,
      'dependencies',
      'declared receipt get omitted ' + key,
    );
    const substituted = structuredClone(f.storage);
    const column = substituted.entities
      .flatMap((e) => e.columns)
      .find((c) => c.canonicalFieldId === id)!;
    column.physicalName += '_other';
    assert.equal(
      documentPostingReleaseProblem(model, catalog, queries, substituted)
        ?.reason,
      'dependencies',
      'physical receipt column changed for ' + key,
    );
  }
  for (const change of [
    { effect: 'issue' },
    { effect: 'return' },
    { costing: 'movingAverage' },
    { costing: 'quantityOnly' },
    { bindingVersion: 'documentStock/v4' },
  ])
    assert.equal(
      DocumentPostingBinding.safeParse({ ...f.block, ...change }).success,
      false,
      'actual receipt accepted ' + JSON.stringify(change),
    );
});
