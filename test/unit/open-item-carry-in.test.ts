/**
 * OO-2a (OPENING-OPEN-ITEMS note §2, design read amendment 11): the declared
 * carry-in on the tenant-named fixture (fee notes; no first-party name). The
 * declaration half only: schema, binding, compile refusals, the Customize
 * member and the older-reader refusal. The executor is OO-2b's, so until then
 * nothing executes the binding.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  known,
  olderPaperKey,
} from '../../packages/postgres-provider/src/older-papers.js';

import {
  bindOpenItems,
  CARRY_IN_OPERATION_READER,
  normalizeApplicationPackage,
  OPEN_ITEM_CARRY_IN_CAPABILITY,
  OPEN_ITEM_ISSUE_CAPABILITY as ISSUE_CAPABILITY,
} from '../../packages/canonical-model/src/index.js';
import { engineTransitionMoves } from '../../packages/canonical-model/src/engine-transition-moves.js';
import {
  AGENT_WITHHELD_NOT_YET_EXECUTABLE,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  capabilityMediationAuthority,
  createRegisteredCapabilityExecutors,
  registeredCapabilityIdsFromOperationCatalog,
} from '../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import {
  assertAgentOperationsPlannable,
  parseCompiledApplication,
  type ParsedRelease,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  unsupportedRuntimeCapability,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeProjectionFamily,
  type RuntimeProjection,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  NoSuchRegisteredCapabilityError,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationGateway,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  CARRY_IN_NOTE,
  compileOpenItems,
  ISSUE_NOTE,
  NOTE,
  NOTE_ORIGINAL_GROSS,
  note,
  operation,
  installableOpenItems,
  openItemApplication,
  openItemAuthored,
  openItemCustomized,
  type Authored,
} from '../helpers/open-item-fixture.js';

test('older papers with the same ID cannot share visibility or the reason a payment waits', () => {
  const initial = {
    revision: 1,
    start: '2026-01-01',
    eve: '2025-12-31',
    problem: null,
    accounts: [],
    ties: [],
    beside: [],
    whys: [],
    uses: [],
  };
  const invoice = {
    entity: 'fee',
    record: 'one',
    revision: 1,
    number: 'F-1',
    party: 'first',
    day: '2025-12-11',
    currency: 'CAD',
    total: '35',
    left: '30',
    direction: 'receivable',
    side: 'debit',
    waits: true,
    known: true,
  } as const;
  const payment = {
    ...invoice,
    entity: 'deposit',
    number: 'Hidden payment',
    side: 'credit',
  } as const;
  const seen = new Set([olderPaperKey('east', invoice)]);
  const tell = (paper: typeof invoice | typeof payment, company: string) =>
    known(company, { ...initial, papers: [paper] }, seen);
  assert.equal(tell(invoice, 'east').groups.length, 1);
  assert.equal(
    tell(invoice, 'west').papers.length,
    0,
    'a different company shared the number',
  );
  assert.equal(
    tell(payment, 'east').papers.length,
    0,
    'a different kind shared the number',
  );
  const no = known(
    'east',
    {
      ...initial,
      papers: [invoice, payment],
      whys: [{ record: 'one', why: 'openItemAdopt.taxInside' }],
      uses: [['one', 'one']],
    },
    seen,
  );
  assert.ok(no.problem, 'ambiguous stored paper IDs were accepted');
  assert.deepEqual(no.papers, []);
  assert.deepEqual(no.groups, []);
  assert.doesNotMatch(JSON.stringify(no), /Hidden payment|Sales tax/u);
});

const RELEASE_ID = 'a3000000-0000-4000-8000-000000000001';
const POINTER_ID = 'a2000000-0000-4000-8000-000000000001';
const IDENTITY = Object.freeze({
  environmentId: 'a1000000-0000-4000-8000-000000000001',
  principalId: 'aa000000-0000-4000-8000-000000000001',
  tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
});
const allowAll = (): CurrentPolicyGateway => ({
  readCurrentVersion: async () => ({ policyVersion: 'fixture-policy/1' }),
  authorize: async () => ({
    decision: 'ALLOW',
    decisionVersion: CURRENT_POLICY_DECISION_VERSION,
    policyVersion: 'fixture-policy/1',
  }),
});
const runtimeProjection = <TFamily extends RequestRuntimeProjectionFamily>(
  familyId: TFamily,
  payload: Authored,
): RuntimeProjection<TFamily> => ({
  artifactRoot: 'b'.repeat(64),
  familyId,
  instanceId: `northstar.bootstrap:projection.${familyId.split('.').at(-1)}`,
  payload: payload as ImmutableJsonValue,
  payloadSchemaVersion: payload.schemaVersion as string,
  semanticDigest: 'c'.repeat(64),
});

const bound = (authored: Authored) => {
  const result = bindOpenItems(normalizeApplicationPackage(authored));
  assert.equal(result.status, 'bound', JSON.stringify(result));
  return result.status === 'bound' ? result.binding : undefined!;
};
const refusal = (authored: Authored) => {
  const result = bindOpenItems(normalizeApplicationPackage(authored));
  assert.equal(result.status, 'refused', 'the binder accepted it');
  return result.status === 'refused' ? result : undefined!;
};
const compiled = (authored: Authored, bindings: readonly unknown[]) => {
  const result = compileOpenItems(authored, bindings);
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
  );
  return result.status === 'compiled' ? result : undefined!;
};
const operationFloor = (authored: Authored, bindings: readonly unknown[]) =>
  compiled(authored, bindings).bundle.releaseManifest.projections.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!.requiredRuntimeCapability;
const catalogOperations = (
  authored: Authored,
  bindings: readonly unknown[],
): Authored[] => {
  const bundle = compiled(authored, bindings).bundle as unknown as {
    artifacts: { canonicalBytes: Uint8Array }[];
  };
  const catalog = bundle.artifacts
    .map(
      (artifact) =>
        JSON.parse(
          new TextDecoder().decode(artifact.canonicalBytes),
        ) as Authored,
    )
    .find((payload) => payload.kind === 'operationCatalogPayload')!;
  return catalog.operations as Authored[];
};

test('a declared carry-in binds openItem.carryIn/v1 on the type’s own item binding', () => {
  const { authored } = openItemAuthored({
    posting: true,
    carryIn: 'originalGross',
  });
  const binding = bound(authored);
  const carry = binding.operations.get(CARRY_IN_NOTE);
  const issue = binding.operations.get(ISSUE_NOTE);
  const voiding = binding.operations.get(operation('fee_note_action_void'));
  assert.equal(carry?.bindingVersion, 'openItem.carryIn/v1');
  if (carry?.bindingVersion !== 'openItem.carryIn/v1') return;
  assert.ok(issue && 'item' in issue);
  assert.deepEqual(carry.item, issue.item);
  assert.ok(carry.item.posting, 'the carry-in carries its posting rule');
  assert.ok(voiding?.bindingVersion === 'openItem.void/v1');
  assert.deepEqual(carry.ledger, voiding.ledger);
  assert.equal(carry.documentDateFieldId, note('document_date'));
  assert.equal(carry.legacyGrossFieldId, NOTE_ORIGINAL_GROSS);
  assert.ok(!('tax' in carry), 'a carry-in never carries a tax block');
  // The original gross is core-written: out of every create and update.
  assert.ok(
    binding.protectedFields.get(NOTE)?.has(NOTE_ORIGINAL_GROSS),
    'the original gross is writable outside the carry-in',
  );
});

test('the original gross leaves the fee note’s create and update', () => {
  const writes = (carryIn: boolean) => {
    const { authored, bindings } = openItemAuthored({
      posting: true,
      carryIn: 'originalGross',
    });
    if (!carryIn) {
      const fee = authored.openItems.find(
        (item: Authored) => item.entityId === NOTE,
      );
      delete fee.carryIn;
      authored.operations = authored.operations.filter(
        (entry: Authored) => entry.operationId !== CARRY_IN_NOTE,
      );
    }
    return catalogOperations(authored, bindings)
      .filter((entry) =>
        [operation('fee_note_create'), operation('fee_note_update')].includes(
          entry.operationId,
        ),
      )
      .map((entry) => JSON.stringify(entry).includes(NOTE_ORIGINAL_GROSS));
  };
  assert.deepEqual(writes(false), [true, true]);
  assert.deepEqual(
    writes(true),
    [false, false],
    'a generic write offers the original gross',
  );
});

test('a release without a carry-in keeps its bindings and reader floor; one with it floors at 115', () => {
  const plain = openItemAuthored({ posting: true });
  const carried = openItemAuthored({ posting: true, carryIn: true });
  const before = bound(plain.authored);
  const after = bound(carried.authored);
  for (const [operationId, binding] of before.operations)
    assert.deepEqual(after.operations.get(operationId), binding, operationId);
  assert.deepEqual(
    [...after.operations.keys()].filter((id) => !before.operations.has(id)),
    [CARRY_IN_NOTE],
  );
  assert.ok(
    operationFloor(plain.authored, plain.bindings).minimumVersion <
      CARRY_IN_OPERATION_READER,
  );
  assert.equal(
    operationFloor(carried.authored, carried.bindings).minimumVersion,
    CARRY_IN_OPERATION_READER,
    'the carry-in release does not floor at its reader',
  );
});

test('a runtime below reader 115 refuses the carry-in release by name', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    carryIn: true,
  });
  const requirement = operationFloor(authored, bindings);
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const reader = (maximumSupportedVersion: number) => ({
    [family]: {
      capabilityId: requirement.capabilityId,
      maximumSupportedVersion,
    },
  });
  assert.match(
    unsupportedRuntimeCapability(
      family,
      requirement,
      reader(CARRY_IN_OPERATION_READER - 1),
    ) ?? '',
    new RegExp(
      `requires version ${String(CARRY_IN_OPERATION_READER)} and this runtime supports ${String(CARRY_IN_OPERATION_READER - 1)}`,
      'u',
    ),
    'an older runtime admits the carry-in release',
  );
  assert.equal(
    unsupportedRuntimeCapability(
      family,
      requirement,
      reader(CARRY_IN_OPERATION_READER),
    ),
    null,
  );
});

test('compile refuses a carry-in without the type’s posting rule', () => {
  const { authored, bindings } = openItemAuthored({
    posting: ['receipt', 'credit_note'],
    carryIn: true,
  });
  const fee = authored.openItems.find(
    (item: Authored) => item.entityId === NOTE,
  );
  fee.documentDateFieldId = note('document_date');
  const refused = refusal(authored);
  assert.equal(refused.subjectId, CARRY_IN_NOTE);
  assert.match(refused.message, /^openItem\.carryInWithoutPosting/u);
  const result = compileOpenItems(authored, bindings);
  assert.equal(result.status, 'failed');
  assert.match(
    JSON.stringify('diagnostics' in result ? result.diagnostics : []),
    /openItem\.carryInWithoutPosting/u,
  );
});

test('the carry-in is its own active, person-confirmed operation on the carry-in capability', () => {
  const reuse = openItemAuthored({ posting: true, carryIn: true }).authored;
  reuse.openItems.find((item: Authored) => item.entityId === NOTE).carryIn = {
    operationId: ISSUE_NOTE,
  };
  assert.match(refusal(reuse).message, /^Carry-in is its own/u);
  const unconfirmed = openItemAuthored({ posting: true, carryIn: true });
  unconfirmed.authored.operations.find(
    (entry: Authored) => entry.operationId === CARRY_IN_NOTE,
  ).confirmation = 'none';
  assert.equal(refusal(unconfirmed.authored).subjectId, CARRY_IN_NOTE);
  const wrongCapability = openItemAuthored({ posting: true, carryIn: true });
  wrongCapability.authored.operations.find(
    (entry: Authored) => entry.operationId === CARRY_IN_NOTE,
  ).effect.capability.targetId =
    'northstar.openitem:capability.open_item_issue';
  assert.equal(refusal(wrongCapability.authored).subjectId, CARRY_IN_NOTE);
});

test('a carry-in operation no declaration names is refused', () => {
  const { authored } = openItemAuthored({ posting: true, carryIn: true });
  delete authored.openItems.find((item: Authored) => item.entityId === NOTE)
    .carryIn;
  const refused = refusal(authored);
  assert.equal(refused.subjectId, CARRY_IN_NOTE);
  assert.match(refused.message, /named by an open-item declaration/u);
});

test('the original gross is its own optional money field at the item’s scale', () => {
  for (const [label, fieldId] of [
    ['a role field', note('total')],
    ['a text field', note('name')],
    ['another type’s field', 'northstar.app:field.custom_receipt_amount'],
  ] as const) {
    const { authored } = openItemAuthored({
      posting: true,
      carryIn: 'originalGross',
    });
    authored.openItems.find(
      (item: Authored) => item.entityId === NOTE,
    ).carryIn.legacyGrossFieldId = fieldId;
    assert.match(refusal(authored).message, /original gross/u, label);
  }
  const required = openItemAuthored({
    posting: true,
    carryIn: 'originalGross',
  }).authored;
  required.fields.find(
    (entry: Authored) => entry.fieldId === NOTE_ORIGINAL_GROSS,
  ).presence = 'required';
  assert.equal(refusal(required).subjectId, NOTE_ORIGINAL_GROSS);
});

test('a carry-in moves no state across a transition', () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    carryIn: true,
  });
  const moves = engineTransitionMoves({
    operations: catalogOperations(authored, bindings),
  });
  assert.ok(moves.some((move) => move.operationId === ISSUE_NOTE));
  assert.ok(!moves.some((move) => move.operationId === CARRY_IN_NOTE));
});

test('Customize declares the same carry-in after the posting rule, once', () => {
  const posting = {
    kind: 'declareOpenItemPosting',
    entity: NOTE,
    defaultRoleId: 'northstar.ledger:role.revenue',
    allowedRoleIds: ['northstar.ledger:role.revenue'],
  };
  const withDate = (authored: Authored) => {
    authored.openItems.find(
      (item: Authored) => item.entityId === NOTE,
    ).documentDateFieldId = note('document_date');
    return authored;
  };
  const apply = (base: Authored, patches: readonly unknown[]) =>
    customization.applyCustomizationPatches(
      base,
      patches.map((patch) =>
        customization.CustomizationPatchSchema.parse(patch),
      ),
    );
  const declared = withDate(openItemCustomized().authored);
  const gross = {
    kind: 'addField',
    entity: NOTE,
    field: {
      label: 'Original gross',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  };
  const carryIn = {
    kind: 'declareOpenItemCarryIn',
    entity: NOTE,
    legacyGrossField: NOTE_ORIGINAL_GROSS,
  };
  const result = apply(declared, [gross, posting, carryIn]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  const carryOperation = authored.operations.find(
    (entry: Authored) => entry.operationId === CARRY_IN_NOTE,
  );
  assert.equal(
    carryOperation.effect.capability.targetId,
    OPEN_ITEM_CARRY_IN_CAPABILITY,
  );
  assert.equal(carryOperation.confirmation, 'humanRequired');
  const binding = bound(authored).operations.get(CARRY_IN_NOTE);
  assert.equal(binding?.bindingVersion, 'openItem.carryIn/v1');
  assert.ok(
    binding?.bindingVersion === 'openItem.carryIn/v1' &&
      binding.legacyGrossFieldId === NOTE_ORIGINAL_GROSS,
  );
  for (const surface of authored.surfaces)
    assert.ok(
      !JSON.stringify(surface.documentEditor ?? {}).includes(
        NOTE_ORIGINAL_GROSS,
      ),
      'no editor offers the original gross',
    );
  // Before the posting rule: refused by name, nothing applied.
  const early = apply(withDate(openItemCustomized().authored), [carryIn]);
  assert.equal(early.status, 'refused');
  assert.match(JSON.stringify(early), /openItem\.carryInWithoutPosting/u);
  // Twice: the second is a collision.
  const twice = apply(declared, [
    posting,
    { kind: carryIn.kind, entity: NOTE },
    { kind: carryIn.kind, entity: NOTE },
  ]);
  assert.equal(twice.status, 'refused');
  assert.match(JSON.stringify(twice), /already has its carry-in/u);
});

/** The carry-in fixture compiled, its payloads by kind. */
const carryInRelease = () => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    carryIn: true,
  });
  const payloads = (
    compiled(authored, bindings).bundle as unknown as {
      artifacts: { canonicalBytes: Uint8Array }[];
    }
  ).artifacts.map(
    (artifact) =>
      JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)) as Authored,
  );
  return (kind: string) => payloads.find((entry) => entry.kind === kind)!;
};
/** A pinned request view over the compiled release, as the runtime issues it. */
const viewOf = (
  payload: (kind: string) => Authored,
  policy: CurrentPolicyGateway,
) =>
  new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => IDENTITY),
    {
      load: async (context) => ({
        environmentId: context.environmentId,
        pointer: { fence: 1, pointerId: POINTER_ID },
        projections: {
          agent: runtimeProjection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.agent,
            payload('agentDiscoveryPayload'),
          ),
          catalog: runtimeProjection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog,
            payload('semanticModelPayload'),
          ),
          operation: runtimeProjection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.operation,
            payload('operationCatalogPayload'),
          ),
          query: runtimeProjection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
            payload('queryCatalogPayload'),
          ),
          surface: runtimeProjection(
            REQUEST_RUNTIME_PROJECTION_FAMILIES.surface,
            payload('surfaceManifestPayload'),
          ),
        },
        release: { contentHash: 'a'.repeat(64), releaseId: RELEASE_ID },
        tenantId: context.tenantId,
      }),
    },
    policy,
  ).run({ headers: {} }, (value) => Promise.resolve(value));

// MOVE-IN-1 registers the executor (OO-2b). An installation that does not have
// it, an older one for instance, still answers with a refusal and nothing else.
const answersCarryIn = CAPABILITY_EXECUTOR_FACTORIES.filter(
  ({ capabilityId }) => capabilityId === OPEN_ITEM_CARRY_IN_CAPABILITY,
);
const withoutCarryIn = CAPABILITY_EXECUTOR_FACTORIES.filter(
  (factory) => factory !== answersCarryIn.at(-1),
);

test('one executor of this program answers the carry-in', () => {
  assert.equal(answersCarryIn.length, 1);
  assert.equal(answersCarryIn[0]!.singleUseConfirmation, true);
});

test('invoking the carry-in is refused at the gateway: no executor is registered on its capability', async () => {
  const payload = carryInRelease();
  const operationCatalog = payload('operationCatalogPayload');
  const required =
    registeredCapabilityIdsFromOperationCatalog(operationCatalog);
  assert.ok(required.has(OPEN_ITEM_CARRY_IN_CAPABILITY));
  // The product's real registry, built for this release as serving builds it.
  const reached: string[] = [];
  const executors = createRegisteredCapabilityExecutors(
    withoutCarryIn,
    required,
    Object.freeze({
      actorIssuer: undefined as never,
      currentInstant: () => new Date().toISOString(),
      pool: undefined as never,
      queryGateway: undefined as never,
      releaseContentHash: 'a'.repeat(64),
      releaseId: RELEASE_ID,
      projection: (familyId: string) => ({
        contentHash: 'b'.repeat(64),
        payload:
          familyId === PROJECTION_FAMILY_IDS.storageTarget
            ? payload('storageTargetPayload')
            : familyId === PROJECTION_FAMILY_IDS.operationCatalog
              ? operationCatalog
              : payload('queryCatalogPayload'),
      }),
    }),
  ).map((executor) =>
    Object.freeze({
      capabilityId: executor.capabilityId,
      prepareAuthorization: (
        ...args: Parameters<typeof executor.prepareAuthorization>
      ) => {
        reached.push(executor.capabilityId);
        return executor.prepareAuthorization(...args);
      },
      execute: (...args: Parameters<typeof executor.execute>) => {
        reached.push(executor.capabilityId);
        return executor.execute(...args);
      },
    }),
  );
  assert.ok(
    executors.some(({ capabilityId }) => capabilityId === ISSUE_CAPABILITY),
    'the registry built no open-item executor at all',
  );
  const mediation = capabilityMediationAuthority(withoutCarryIn);
  const policy = allowAll();
  const gateway = new SemanticOperationGateway(
    policy,
    undefined,
    mediation,
    undefined,
    executors,
  );
  const view = await viewOf(payload, policy);
  const input = Object.freeze({
    expectedRevision: 1,
    recordId: 'ab000000-0000-4000-8000-000000000002',
    arguments: {},
  });
  await assert.rejects(
    gateway.invoke(
      view,
      {
        confirmationGrant: mediation.issueConfirmationGrant(
          view,
          CARRY_IN_NOTE,
          input,
        ),
        idempotencyKey: 'ab000000-0000-4000-8000-000000000003',
        input,
        operationId: CARRY_IN_NOTE,
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      },
      mediation.issueInvocation(view, 'UI'),
    ),
    (error: unknown) => {
      assert.ok(
        error instanceof NoSuchRegisteredCapabilityError,
        `an executor answered the carry-in: ${String(error)}`,
      );
      assert.equal(error.capabilityId, OPEN_ITEM_CARRY_IN_CAPABILITY);
      return true;
    },
  );
  assert.deepEqual(reached, [], 'an executor answered the carry-in');
  assert.ok(
    !withoutCarryIn.some(
      ({ capabilityId }) => capabilityId === OPEN_ITEM_CARRY_IN_CAPABILITY,
    ),
    'an executor answered the carry-in: a factory registers its capability',
  );
});

test('the assistant is not offered the carry-in until it can execute (OO-2b)', async () => {
  const payload = carryInRelease();
  const discovery = payload('agentDiscoveryPayload');
  const offered = (discovery.operations as Authored[]).map(
    ({ operationId }) => operationId as string,
  );
  assert.ok(
    offered.includes(ISSUE_NOTE),
    'discovery offers no fee-note action',
  );
  assert.ok(
    !offered.includes(CARRY_IN_NOTE),
    'agent discovery offers the carry-in',
  );
  assert.ok(
    !JSON.stringify(discovery.reversibility ?? {}).includes(CARRY_IN_NOTE),
    'agent discovery offers the carry-in',
  );
  const catalog = pinnedCatalog(await viewOf(payload, allowAll()));
  assert.ok(catalog.operation(ISSUE_NOTE));
  assert.equal(
    catalog.operation(CARRY_IN_NOTE),
    undefined,
    'agent discovery offers the carry-in',
  );
  assert.ok(
    (payload('operationCatalogPayload').operations as Authored[]).some(
      ({ operationId }) => operationId === CARRY_IN_NOTE,
    ),
    'the declared carry-in left the operation catalog',
  );
});

/** The carry-in fixture as activation parses it (install, swap, Customize). */
const carryInParsed = (): ParsedRelease => {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    carryIn: true,
  });
  return parseCompiledApplication(installableOpenItems(authored, bindings))
    .application;
};
/** The release with its agent discovery payload rewritten (unit-only forgery). */
const withDiscovery = (
  release: ParsedRelease,
  edit: (profile: Authored) => void,
): ParsedRelease => {
  const { compiled } = release;
  const family = compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.agentDiscovery,
  )!;
  const manifest = compiled.bundle.artifacts.find(
    (a) => a.contentHash === family.artifactRoot,
  )!;
  const chunk = (
    JSON.parse(new TextDecoder().decode(manifest.canonicalBytes)) as {
      chunks: { contentHash: string }[];
    }
  ).chunks[0]!;
  const artifacts = compiled.bundle.artifacts.map((artifact) => {
    if (artifact.contentHash !== chunk.contentHash) return artifact;
    const profile = JSON.parse(
      new TextDecoder().decode(artifact.canonicalBytes),
    ) as Authored;
    edit(profile);
    return {
      ...artifact,
      canonicalBytes: new TextEncoder().encode(JSON.stringify(profile)),
    };
  });
  return {
    ...release,
    compiled: { ...compiled, bundle: { ...compiled.bundle, artifacts } },
  };
};

test('a release declaring the carry-in passes the activation parity check: the withholding is a declared marker', () => {
  // Without the marker (the round-1 tree) this refuses activation: the skip
  // is the marker's, not the operation name's (control oo-2a-withheld-marker).
  const release = carryInParsed();
  assert.doesNotThrow(
    () => assertAgentOperationsPlannable(release),
    'activation refuses the carry-in release',
  );
  const discovery = carryInRelease()('agentDiscoveryPayload');
  assert.deepEqual(
    discovery.withheldOperations,
    [
      {
        operationId: CARRY_IN_NOTE,
        reason: AGENT_WITHHELD_NOT_YET_EXECUTABLE,
      },
    ],
    'agent discovery declares no withholding of the carry-in',
  );
  // A release without a carry-in declares no marker: its payload is unchanged.
  const { authored, bindings } = openItemAuthored({ posting: true });
  const plain = (
    compiled(authored, bindings).bundle as unknown as {
      artifacts: { canonicalBytes: Uint8Array }[];
    }
  ).artifacts
    .map(
      (artifact) =>
        JSON.parse(
          new TextDecoder().decode(artifact.canonicalBytes),
        ) as Authored,
    )
    .find((payload) => payload.kind === 'agentDiscoveryPayload')!;
  assert.equal(Object.hasOwn(plain, 'withheldOperations'), false);
});

test('every operation the marker does not name is still checked, and a marker is only a declared not-yet-executable withholding', () => {
  const release = carryInParsed();
  // Another operation missing from discovery still refuses activation.
  assert.throws(
    () =>
      assertAgentOperationsPlannable(
        withDiscovery(release, (profile) => {
          profile.operations = (profile.operations as Authored[]).filter(
            ({ operationId }) => operationId !== ISSUE_NOTE,
          );
        }),
      ),
    new RegExp(
      `cannot plan and read back declared operation ${ISSUE_NOTE.replaceAll('.', '\\.')}`,
      'u',
    ),
    'an operation outside the marker went unchecked',
  );
  // A marker with another reason is refused.
  assert.throws(
    () =>
      assertAgentOperationsPlannable(
        withDiscovery(release, (profile) => {
          profile.withheldOperations = [
            { operationId: CARRY_IN_NOTE, reason: 'hidden' },
          ];
        }),
      ),
    /not a declared not-yet-executable withholding/u,
    'a marker with another reason was honoured',
  );
  // A marker on an operation the assistant is still offered is refused.
  assert.throws(
    () =>
      assertAgentOperationsPlannable(
        withDiscovery(release, (profile) => {
          profile.withheldOperations = [
            ...((profile.withheldOperations as Authored[] | undefined) ?? []),
            {
              operationId: ISSUE_NOTE,
              reason: AGENT_WITHHELD_NOT_YET_EXECUTABLE,
            },
          ];
        }),
      ),
    /not a declared not-yet-executable withholding/u,
    'a marker on an operation the assistant is offered was honoured',
  );
});

// OO-1 (review finding 6): OO-2a withholds a declared carry-in from agent
// discovery until OO-2b's executor exists. The boot and Customize-activation
// plannable check skips exactly those operations, and nothing else.
test('OO-1: a release declaring a carry-in passes the plannable check; an ordinary unexposed operation still refuses', () => {
  const release = customization.parseSerializedRelease(
    openItemApplication({ posting: true, carryIn: true }).application,
  );
  assert.doesNotThrow(() => assertAgentOperationsPlannable(release));
  const { compiled } = release;
  const family = compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.agentDiscovery,
  )!;
  const manifest = compiled.bundle.artifacts.find(
    (a) => a.contentHash === family.artifactRoot,
  )!;
  const chunk = (
    JSON.parse(new TextDecoder().decode(manifest.canonicalBytes)) as {
      chunks: { contentHash: string }[];
    }
  ).chunks[0]!;
  const profile = JSON.parse(
    new TextDecoder().decode(
      compiled.bundle.artifacts.find(
        (a) => a.contentHash === chunk.contentHash,
      )!.canonicalBytes,
    ),
  ) as { operations: { operationId: string }[] };
  assert.ok(
    !profile.operations.some((op) => op.operationId === CARRY_IN_NOTE),
    'the carry-in is offered to the assistant before it executes',
  );
  const artifacts = compiled.bundle.artifacts.map((artifact) =>
    artifact.contentHash === chunk.contentHash
      ? {
          ...artifact,
          canonicalBytes: new TextEncoder().encode(
            JSON.stringify({
              ...profile,
              operations: profile.operations.filter(
                (op) => op.operationId !== ISSUE_NOTE,
              ),
            }),
          ),
        }
      : artifact,
  );
  assert.throws(
    () =>
      assertAgentOperationsPlannable({
        ...release,
        compiled: { ...compiled, bundle: { ...compiled.bundle, artifacts } },
      }),
    new RegExp(
      `cannot plan and read back declared operation ${ISSUE_NOTE}`,
      'u',
    ),
  );
});
