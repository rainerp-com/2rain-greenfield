import { ordersDesign as composedApplicationDefinition } from '../helpers/use-orders-design.js';
import { withoutCommerceReaders } from '../helpers/without-stated-total.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import { STOCK_ACCOUNTING_OPERATION_READER } from '../../packages/canonical-model/src/stock-accounting.js';
import { ENGINE_TRANSITION_TRIGGER_READER } from '../../packages/canonical-model/src/workflows.js';
import assert from 'node:assert/strict';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import test from 'node:test';
import {
  openItemAuthored,
  compileOpenItems,
  NOTE,
  line,
  note,
  type Authored,
} from '../helpers/open-item-fixture.js';

import {
  DOCUMENT_POSTING_OPERATION_READER,
  documentPostingDeclarationProblem,
  type DocumentPostingContext,
} from '../../packages/canonical-model/src/document-posting.js';
import { DOCUMENT_POSTING_ENGINES } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  bindOpenItems,
  DATE_MATHS_OPERATION_READER,
  MAPPED_POSTING_OPERATION_READER,
  OPEN_ITEM_POSTING_READER,
  PAYABLE_POSTING_OPERATION_READER,
  openItemPostingCatalogMatches,
  CanonicalModelError,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  PROJECTION_FAMILY_IDS,
  compileApplication,
} from '../../packages/compiler/src/index.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  compilerInput,
  mustCompile,
  normalizedBytes,
  projectionPayload,
} from './helpers.js';

// DOCUMENT-POSTING slice 1: the general document-posting block on Books'
// post. The compiler checks every block against its registered engine; the
// Customize candidate compiles through the same compiler, so a customized
// package that would unfreeze a posted document is refused there too.

type Json = Record<string, unknown> & {
  operations: Json[];
  fields: Json[];
  relations: Json[];
  stateMachines: Json[];
  capabilityRequirements: Json[];
  surfaces: Json[];
};
const NS = 'northstar.app';
const id = (kind: string, local: string) => `${NS}:${kind}.${local}`;
const POST = id('operation', 'bookkeeping_draft_post');

function source(): Json {
  // X30 (X17): the post's floor is measured without the purchase order's
  // declared capability moves, whose reader tops the ladder.
  return withoutCapabilityMoves(
    structuredClone(composedApplicationDefinition()),
  ) as Json;
}
const post = (app: Json) => app.operations.find((o) => o.operationId === POST)!;
const block = (app: Json) =>
  post(app).documentPosting as Json & {
    roles: Record<string, string>;
    options: Record<string, string>;
  };
const machine = (app: Json) =>
  app.stateMachines.find(
    (m) => m.machineId === id('machine', 'bookkeeping_draft_lifecycle'),
  )! as Json & { transitions: Json[] };

/** `memo equals "x"`: true for some stored rows whatever the state. */
const memoEqualsX = {
  field: {
    kind: 'fieldReference',
    schemaVersion: 'v6',
    targetId: id('field', 'bookkeeping_draft_memo'),
  },
  kind: 'fieldComparisonPredicate',
  operator: 'equals',
  schemaVersion: 'v6',
  value: { kind: 'textValue', schemaVersion: 'v6', value: 'x' },
};
const context = (companyScoped = true): DocumentPostingContext => ({
  engines: DOCUMENT_POSTING_ENGINES,
  companyOwnedEntity: () => companyScoped,
  storedLink: () => true,
  companyScopedRelation: () => companyScoped,
  targetFamily: () => null,
});
function problem(
  mutate: (app: Json) => void,
  companyScoped = true,
): string | undefined {
  const app = source();
  // The journal's document editor names the line relation; the binding's
  // own refusals are measured without it.
  for (const surface of app.surfaces as Json[]) delete surface.documentEditor;
  mutate(app);
  let normalized: VersionedNormalizedApplicationPackage;
  try {
    normalized = normalizeApplicationPackage(
      app as never,
    ) as unknown as VersionedNormalizedApplicationPackage;
  } catch (error) {
    // Refused before the binding is checked: the language's own rule.
    if (!(error instanceof CanonicalModelError)) throw error;
    return `canonical.${error.diagnostics[0]?.code}`;
  }
  return documentPostingDeclarationProblem(normalized, context(companyScoped))
    ?.reason;
}

test('DOCUMENT-POSTING: the product post compiles, its catalog carries the block and the release needs reader 11', () => {
  const compiled = mustCompile(
    compilerInput(normalizedBytes(withoutCommerceReaders(source()))),
  );
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const payload = projectionPayload<{ operations: Json[] }>(compiled, family);
  const declared = payload.operations.find((o) => o.operationId === POST)!;
  assert.deepEqual(declared.documentPosting, block(source()));
  assertPinnedOperationDefinition(declared);
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )!.requiredRuntimeCapability.minimumVersion,
    DOCUMENT_POSTING_OPERATION_READER,
  );
  // A block on a record effect is refused by the runtime's catalog parser.
  const update = payload.operations.find(
    (o) => o.operationId === id('operation', 'bookkeeping_draft_update'),
  )!;
  assert.throws(
    () =>
      assertPinnedOperationDefinition({
        ...update,
        documentPosting: declared.documentPosting,
      }),
    /document-posting operation requires its engine capability/u,
  );
});

const transferBinding = {
  bindingVersion: 'stockAccounting/v1',
  familyId: id('entity', 'inventory_transaction'),
  effect: 'transfer',
  assetRole: 'northstar.ledger:role.inventory_asset',
  counterRole: 'northstar.ledger:role.inventory_asset',
};
test('X22 refuses a journal operation carrying a second stock binding', () => {
  const app = source();
  post(app).stockBinding = transferBinding;
  const result = compileApplication(compilerInput(normalizedBytes(app)));
  assert.ok(
    result.status === 'failed' &&
      result.diagnostics.some((d) => d.rule === 'exclusivePostingBinding'),
    'dual binding escaped its explicit exclusivity check',
  );
});

test('a declared transfer carries its binding and requires the stock accounting reader', () => {
  const app = withoutCommerceReaders(source());
  app.operations.find(
    (o) => o.operationId === id('operation', 'inventory_transaction_post'),
  )!.stockBinding = transferBinding;
  const compiled = mustCompile(compilerInput(normalizedBytes(app)));
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const catalog = projectionPayload<{ operations: Json[] }>(compiled, family);
  const transfer = catalog.operations.find((o) => o.stockBinding)!;
  assert.deepEqual(transfer.stockBinding, transferBinding);
  assert.deepEqual((transfer.inputContract as Json).closedArgumentKeys, [
    'arguments',
    'expectedRevision',
    'recordId',
  ]);
  assertPinnedOperationDefinition(transfer);
  const journal = catalog.operations.find((o) => o.operationId === POST)!;
  assert.throws(
    () =>
      assertPinnedOperationDefinition({
        ...journal,
        stockBinding: transferBinding,
      }),
    /exclusivePostingBinding/u,
  );
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )!.requiredRuntimeCapability.minimumVersion,
    STOCK_ACCOUNTING_OPERATION_READER,
  );
});

test('DOCUMENT-POSTING: Customize cannot unfreeze a posted document; the compiler refuses by name', () => {
  // Retiring the header's update operation removes the guard the lines
  // inherit; a transition into Posted lets anyone but the engine post.
  for (const [label, mutate, reason] of [
    [
      'a header update guard that leaves Ready editable',
      (app: Json) => {
        const update = app.operations.find(
          (o) => o.operationId === id('operation', 'bookkeeping_draft_update'),
        )!;
        const guard = update.precondition as Json & { terms: Json[] };
        update.precondition = { ...guard, terms: guard.terms.slice(1) };
      },
      'freeze',
    ],
    [
      'a transition into Posted',
      (app: Json) => {
        machine(app).transitions.push({
          ...machine(app).transitions[0],
          transitionId: id('transition', 'bookkeeping_draft_force'),
          orderKey: 30,
          toState: {
            kind: 'stateReference',
            schemaVersion: 'v6',
            targetId: id('state', 'bookkeeping_draft_state_posted'),
          },
          fromState: {
            kind: 'stateReference',
            schemaVersion: 'v6',
            targetId: id('state', 'bookkeeping_draft_state_ready'),
          },
        } as never);
      },
      'postedReachable',
    ],
  ] as const) {
    const app = source();
    mutate(app);
    const result = compileApplication(compilerInput(normalizedBytes(app)));
    const refusal =
      result.status === 'failed'
        ? result.diagnostics.find(
            (d) => d.code === 'COMPILER_DOCUMENT_POSTING_INVALID',
          )
        : undefined;
    assert.equal(
      refusal?.rule,
      reason,
      `a customized package with ${label} compiled: ${result.status}`,
    );
  }
  // Retiring the header's update operation is refused before the binding is
  // checked: every company-owned entity needs its update projection.
  const retired = source();
  retired.operations.find(
    (o) => o.operationId === id('operation', 'bookkeeping_draft_update'),
  )!.lifecycle = 'retired';
  assert.equal(
    compileApplication(compilerInput(normalizedBytes(retired))).status,
    'failed',
    'a customized package with the header update retired compiled',
  );
});

test('DOCUMENT-POSTING: each misbound block is refused with its reason', () => {
  const cases: readonly (readonly [
    string,
    (app: Json) => void,
    string | RegExp,
  ])[] = [
    [
      'an unregistered engine',
      (app) => {
        block(app).engine = 'northstar.ledger:capability.other_engine';
      },
      'engineUnregistered',
    ],
    [
      'an engine other than the effect capability',
      (app) => {
        (post(app).effect as Json).capability = {
          kind: 'capabilityReference',
          schemaVersion: 'v6',
          targetId: 'northstar.ledger:capability.ledger_books_start',
        };
      },
      'effect',
    ],
    [
      'a missing role',
      (app) => {
        delete block(app).roles.memo;
      },
      'roles',
    ],
    [
      'a reverse-on date bound to a text field',
      (app) => {
        block(app).roles.reverseOn = id('field', 'bookkeeping_draft_memo');
      },
      'role.reverseOn',
    ],
    [
      'an extra role',
      (app) => {
        block(app).roles.extra = id('field', 'bookkeeping_draft_memo');
      },
      'roles',
    ],
    [
      'an amount of scale 2',
      (app) => {
        const amount = app.fields.find(
          (f) => f.fieldId === id('field', 'bookkeeping_draft_line_amount'),
        )!;
        amount.fieldType = { ...(amount.fieldType as Json), scale: 2 };
      },
      'role.amount',
    ],
    [
      'an amount stored as text',
      (app) => {
        block(app).roles.amount = id(
          'field',
          'bookkeeping_draft_line_account_code',
        );
      },
      'role.amount',
    ],
    [
      'an unbound option',
      (app) => {
        delete block(app).options.credit;
      },
      'option.credit',
    ],
    [
      'a reference relation',
      (app) => {
        app.relations.find(
          (r) =>
            r.relationId === id('relation', 'bookkeeping_draft_line_draft'),
        )!.ownership = 'reference';
      },
      /^(lines|canonical\.CANON_RELATION_PARENT_SCOPE_INVALID)$/u,
    ],
    [
      'an optional relation',
      (app) => {
        app.relations.find(
          (r) =>
            r.relationId === id('relation', 'bookkeeping_draft_line_draft'),
        )!.required = false;
      },
      /^(lines|canonical\.CANON_RELATION_PARENT_SCOPE_INVALID)$/u,
    ],
    [
      'a Posted state that is not terminal',
      (app) => {
        (machine(app).states as Json[]).find(
          (s) => s.stateId === id('state', 'bookkeeping_draft_state_posted'),
        )!.terminal = false;
      },
      'state',
    ],
    [
      'a header guard that leaves Ready editable',
      (app) => {
        const update = app.operations.find(
          (o) => o.operationId === id('operation', 'bookkeeping_draft_update'),
        )!;
        const guard = update.precondition as Json & { terms: Json[] };
        update.precondition = { ...guard, terms: guard.terms.slice(1) };
      },
      'freeze',
    ],
    [
      'a header guard on another field (memo equals x)',
      (app) => {
        app.operations.find(
          (o) => o.operationId === id('operation', 'bookkeeping_draft_update'),
        )!.precondition = memoEqualsX;
      },
      'freeze',
    ],
    [
      'a header guard that another field can open (any(Draft-only, memo equals x))',
      (app) => {
        const update = app.operations.find(
          (o) => o.operationId === id('operation', 'bookkeeping_draft_update'),
        )!;
        update.precondition = {
          kind: 'anyPredicate',
          schemaVersion: 'v6',
          terms: [update.precondition, memoEqualsX],
        };
      },
      'freeze',
    ],
    [
      'no confirmation',
      (app) => {
        post(app).confirmation = 'none';
      },
      'confirmation',
    ],
  ];
  assert.equal(
    problem(() => undefined),
    undefined,
  );
  // REVERSE-1: only an omittable role may be left out; an earlier binding
  // without `reverseOn` stays valid, a missing required role never does.
  assert.equal(
    problem((app) => {
      delete block(app).roles.reverseOn;
    }),
    undefined,
    'a binding without the omittable reverse-on role was refused',
  );
  assert.equal(
    problem((app) => {
      delete block(app).roles.amount;
    }),
    'roles',
    'a binding without its required amount role was admitted',
  );
  for (const [label, mutate, reason] of cases)
    if (typeof reason === 'string')
      assert.equal(problem(mutate), reason, `${label} was not refused`);
    else
      assert.match(problem(mutate) ?? '', reason, `${label} was not refused`);
  assert.equal(
    problem(() => undefined, false),
    'lines',
    'a relation whose key does not carry the company was not refused',
  );
});

test('both the generic and posting edges of a subscribed document need the engine writer rung', () => {
  const app = source();
  delete app.staffRoles;
  const draft = id('entity', 'bookkeeping_draft');
  const ready = id('state', 'bookkeeping_draft_state_ready');
  const posted = id('state', 'bookkeeping_draft_state_posted');
  const trigger = {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: draft,
    toStateId: ready,
  };
  app.workflows = [
    {
      schemaVersion: 'v6',
      workflowId: 'after-ready',
      trigger,
      bodyDigest: 'a'.repeat(64),
      grants: { queries: [], operations: [] },
    },
  ];
  for (const to of [ready, posted]) {
    trigger.toStateId = to;
    // LOT-SERIAL-2: without the later rung its number inputs need.
    const compiled = mustCompile(
      compilerInput(normalizedBytes(withoutNumberInputs(app))),
    );
    assert.equal(
      compiled.bundle.releaseManifest.projections.find(
        (ref) => ref.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
      )?.requiredRuntimeCapability.minimumVersion,
      ENGINE_TRANSITION_TRIGGER_READER,
    );
  }
  post(app).lifecycle = 'retired';
  const retired = compileApplication(compilerInput(normalizedBytes(app)));
  assert.equal(retired.status, 'failed');
  assert.match(JSON.stringify(retired.diagnostics), new RegExp(posted, 'u'));
});

test('G12 binds one untaxed posting to a dated receivable and fences its catalog', () => {
  const fixture = openItemAuthored({ posting: true });
  const authored = withoutCapabilityMoves(
    withoutCommerceReaders(fixture.authored),
  );
  const { bindings } = fixture;
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )?.requiredRuntimeCapability.minimumVersion,
    MAPPED_POSTING_OPERATION_READER,
  );
  const normalized = normalizeApplicationPackage(authored);
  const checks: readonly [string, (definition: Authored) => void][] = [
    [
      'duplicate type',
      (v) =>
        v.openItemPostings.push(
          v.openItemPostings.find((p: Authored) => p.openItemEntityId === NOTE),
        ),
    ],
    [
      'foreign field',
      (v) =>
        (v.openItemPostings.find(
          (p: Authored) => p.openItemEntityId === NOTE,
        ).counterRole.lineRoleFieldId = note('name')),
    ],
    [
      'non-text field',
      (v) =>
        (v.openItemPostings.find(
          (p: Authored) => p.openItemEntityId === NOTE,
        ).counterRole.lineRoleFieldId = line('amount')),
    ],
    [
      'unknown role',
      (v) =>
        v.openItemPostings[0].counterRole.allowedRoleIds.push(
          'example.test:role.foreign',
        ),
    ],
    [
      'control role',
      (v) =>
        v.openItemPostings[0].counterRole.allowedRoleIds.push(
          'northstar.ledger:role.customer_credit',
        ),
    ],
    [
      'tax role',
      (v) =>
        v.openItemPostings[0].counterRole.allowedRoleIds.push(
          'northstar.ledger:role.tax_payable',
        ),
    ],
    [
      'missing date',
      (v) =>
        delete v.openItems.find((i: Authored) => i.entityId === NOTE)
          .documentDateFieldId,
    ],
    [
      'documentPosting',
      (v) =>
        (v.operations.find(
          (op: Authored) => op.documentPosting,
        ).documentPosting.header.entity = NOTE),
    ],
  ];
  for (const [name, mutate] of checks) {
    const changed = structuredClone(normalized);
    mutate(changed);
    assert.equal(bindOpenItems(changed).status, 'refused', name);
  }
  // POSTING-RULES-1 fix round (orchestrator brief): a type with a posting
  // rule keeps its open-item posting (the rule posts other named steps and
  // may not touch a subledger role), where this check refused it before.
  const withRule = structuredClone(normalized) as typeof normalized & {
    postingRules?: unknown;
  };
  withRule.postingRules = [{ sourceTypeId: NOTE }];
  assert.equal(
    bindOpenItems(withRule).status,
    'bound',
    'a posting rule disabled the type’s open-item posting',
  );
});

test('G12-S2 admission binds the legacy issue and the confirmed map to their released floors', () => {
  const { authored } = openItemAuthored({ posting: true });
  const definition = normalizeApplicationPackage(authored);
  for (const [floor, other] of [
    [OPEN_ITEM_POSTING_READER, MAPPED_POSTING_OPERATION_READER],
    [MAPPED_POSTING_OPERATION_READER, OPEN_ITEM_POSTING_READER],
  ] as const) {
    const bound = bindOpenItems(definition, floor);
    assert.ok(bound.status === 'bound');
    const catalog = {
      operations: [...bound.binding.operations].map(
        ([operationId, openItem]) => ({ operationId, openItem }),
      ),
    };
    assert.equal(
      openItemPostingCatalogMatches(definition, catalog, floor),
      true,
    );
    assert.equal(
      openItemPostingCatalogMatches(definition, catalog, other),
      false,
    );
  }
  const taxed = normalizeApplicationPackage(
    openItemAuthored({ posting: true, tax: 'receivable' }).authored,
  );
  assert.equal(
    bindOpenItems(taxed, OPEN_ITEM_POSTING_READER).status,
    'refused',
  );
  // A legacy catalog can also carry date maths without supporting taxed posting.
  assert.equal(
    bindOpenItems(taxed, DATE_MATHS_OPERATION_READER).status,
    'refused',
  );
  assert.equal(
    bindOpenItems(taxed, MAPPED_POSTING_OPERATION_READER).status,
    'bound',
  );
  const payable = normalizeApplicationPackage(
    openItemAuthored({ posting: true, tax: 'payable' }).authored,
  );
  assert.equal(
    bindOpenItems(payable, MAPPED_POSTING_OPERATION_READER).status,
    'refused',
  );
});

test('G12-S3 posting a payable requires the input-tax operation floor', () => {
  const { authored: composed, bindings } = openItemAuthored({
    posting: true,
    tax: 'payable',
  });
  const authored = withoutCapabilityMoves(composed);
  const result = compileOpenItems(withoutCommerceReaders(authored), bindings);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
  );
  assert.equal(
    result.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )?.requiredRuntimeCapability.minimumVersion,
    PAYABLE_POSTING_OPERATION_READER,
  );
  const normalized = normalizeApplicationPackage(authored);
  const bound = bindOpenItems(normalized, PAYABLE_POSTING_OPERATION_READER);
  assert.ok(bound.status === 'bound');
  const catalog = {
    operations: [...bound.binding.operations].map(
      ([operationId, openItem]) => ({ operationId, openItem }),
    ),
  };
  assert.ok(
    openItemPostingCatalogMatches(
      normalized,
      catalog,
      PAYABLE_POSTING_OPERATION_READER,
    ),
  );
  assert.equal(
    openItemPostingCatalogMatches(
      normalized,
      catalog,
      MAPPED_POSTING_OPERATION_READER,
    ),
    false,
  );
});

test('G12-S3 payable declarations refuse both inventory counter roles', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    tax: 'payable',
  });
  for (const name of ['cost_of_sales', 'inventory_asset']) {
    const changed = structuredClone(authored);
    const roleId = 'northstar.ledger:role.' + name;
    changed.openItemPostings[0].counterRole.allowedRoleIds.push(roleId);
    const result = compileOpenItems(changed, bindings);
    assert.ok(
      result.status !== 'compiled',
      'a payable declaration admitted an inventory counter role',
    );
    assert.ok(
      result.diagnostics.some(
        (d) => d.code === 'COMPILER_TYPE_INVALID' && d.rule?.includes(roleId),
      ),
    );
  }
});

test('receivable posting refuses both protected stock counter roles', () => {
  const { authored, bindings } = openItemAuthored({ posting: true });
  for (const name of ['inventory_asset', 'cost_of_sales']) {
    const changed = structuredClone(authored);
    const role = 'northstar.ledger:role.' + name;
    changed.openItemPostings[0].counterRole.allowedRoleIds.push(role);
    const result = compileOpenItems(changed, bindings);
    assert.ok(
      result.status === 'failed' &&
        result.diagnostics.some(
          (d) =>
            d.rule ===
            `Receivable counter role ${role} requires inventory posting.`,
        ),
    );
  }
});
