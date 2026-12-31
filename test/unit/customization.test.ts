import '../helpers/use-orders-design.js';
import { popupOperationId } from '../../packages/canonical-model/src/popup-actions.js';
import { pricedValues } from '../../packages/canonical-model/src/starting-value-schema.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation.js';
import {
  withoutLineNumbers,
  withoutNumberInputs,
} from '../helpers/without-line-numbers.js';
import { STOCK_NUMBER_OPERATION_READER } from '../../packages/canonical-model/src/inventory-document-posting.js';
import type { LineStockBinding } from '../../packages/canonical-model/src/line-stock.js';
import type { CompiledPopup } from '../../packages/canonical-model/src/popup-actions.js';
import { STAGED_CHANGE_WRITER_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { CONTEXT_OPERAND_IDS } from '../../packages/canonical-model/src/index.js';
import { draftingSystemPrompt } from '../../packages/customization/src/ai-draft.js';
import { DRAFTER_KINDS } from '../../packages/customization/src/ai-draft-kinds.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import type pg from 'pg';
import { applicationBeforeStockCountWorkflow } from '../helpers/application-before-stock-count-workflow.js';
import { acknowledgementForBase } from '../helpers/reports-preceding-release.js';
import { renderCompositionFields } from '../../apps/web/src/surface-composition.js';
import {
  declaredListArguments,
  declaredListCsv,
  declaredViewFilters,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import type { CompiledSurfaceDefinition } from '../../apps/web/src/surface-contract.js';
import {
  canonicalize,
  CanonicalModelError,
  LIST_FILTER_SURFACE_READER,
  listNeedsListFilterReader,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
  type V6NormalizedApplicationPackage,
  type SurfaceDocumentEditor,
  type SurfaceList,
  type SurfaceComposition,
  type SurfaceLayout,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  lowerStorageTargetV1,
  type StorageTransitionEnvelope,
  type StorageTargetPayloadV1,
  resolveStockLineColumns,
  expectedActiveReleaseFrom,
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  applyCustomizationPatches,
  draftLayoutRevision,
  draftLinkedDocument,
  draftCustomerReceipt,
  draftProgressChain,
  staffProgressTargets,
  draftSupplierSettlement,
  savedSupplierSettlement,
  staffLineReferenceTargets,
  staffReceiptTargets,
  draftLineStock,
  lineStockTargets,
  matchesLinkedDocument,
  preparePatchForRecording,
  pinCompiledPostings,
  receiptLineSource,
  layoutCommand,
  compileCustomizationCandidate,
  customizationTargets,
  CUSTOMIZATION_PATCH_KINDS,
  CustomizationPatchSchema,
  customizationMemberKind,
  compileInSandbox,
  MAX_CUSTOMIZATION_CHANGE_PATCHES,
  parseCustomizationPatch,
  parseSerializedRelease,
  SandboxFailure,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  assertAgentOperationsPlannable,
  parseCompiledApplication,
  provisionInventoryScope,
  ReleaseRoutingOperationGateway,
  ReleaseRoutingQueryGateway,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { SemanticOperationGateway } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SemanticQueryGateway } from '../../packages/runtime/src/semantic-query-gateway.js';
import { unsupportedRuntimeCapability } from '../../packages/runtime/src/request-runtime-view.js';
import {
  authorizeSharedListFields,
  parseSharedListArguments,
} from '../../packages/runtime/src/list-behavior/index.js';
import { DOCUMENT_POSTING_OPERATION_READER } from '../../packages/canonical-model/src/document-posting.js';

import { runSandboxRequest } from '../../packages/customization/src/sandbox.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { pricedVisitPatch } from '../helpers/price-source-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const authoredPath = resolve('apps/web/release/app.authored.json');
const authored = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
  string,
  unknown
>;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);

type PricedRule = Exclude<
  NonNullable<V6NormalizedApplicationPackage['resolvedValues']>[number],
  { kind: 'start' }
>;

/** Names lines may have of their own; "Order lines" ends like the usual ID. */
const OWN_ENDINGS = ['_goods', '_order_lines'] as const;
/** The same design with the lines of `type` under a name of their own. */
const renamedLines = <T>(
  design: T,
  type: string,
  ending: (typeof OWN_ENDINGS)[number] = '_goods',
): T => {
  const lines = `${type.split(':entity.')[1]!}_lines`;
  return JSON.parse(
    JSON.stringify(design).replaceAll(
      new RegExp(`${lines}(?![a-z0-9])`, 'gu'),
      lines.replace(/_lines$/u, ending),
    ),
  ) as T;
};

test('two catalog priced documents built in Customize share lookups and keep separate prices', async () => {
  const one = pricedVisitPatch();
  const two = pricedVisitPatch('Callout');
  const compiled = await compileInSandbox(sandboxRequest([one, two]));
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status !== 'compiled' && compiled).slice(0, 4000),
  );
  assert.equal(compiled.steps.length, 2);
  for (const step of compiled.steps) {
    assert.match(
      step.rendered.text,
      /This change grants no permission to override a price/u,
    );
  }
  const custom = parseNormalizedApplicationPackageJson(
    parseSerializedRelease(compiled.steps[1]!.release)
      .normalizedDefinitionBytes,
  );
  assert.ok(custom.languageVersion === 'v6');
  assert.equal(custom.resolvedValues?.length, 3);
  for (const local of ['custom_site_visit', 'custom_callout']) {
    const rules: V6NormalizedApplicationPackage['resolvedValues'] =
      custom.resolvedValues;
    const r: PricedRule | undefined = pricedValues(rules).find(
      ({ entityId }) => entityId === `northstar.app:entity.${local}_lines`,
    );
    assert.ok(r?.selectionPolicy);
    const editor: SurfaceDocumentEditor | undefined = custom.surfaces.find(
      (s) => s.surfaceId === 'northstar.app:surface.' + local + '_form',
    )?.documentEditor;
    const party: SurfaceDocumentEditor['headerFields'][number]['reference'] =
      editor?.headerFields.find(
        (f) => f.fieldId === r.tiers.tables.assignment.headerFieldId,
      )?.reference;
    assert.deepEqual(
      party?.eligibility,
      {
        queryId: 'northstar.app:query.party_role_list',
        relationId: 'northstar.app:relation.party_role_party',
        filters: [
          {
            fieldId: 'northstar.app:field.party_role_kind',
            value: 'northstar.app:option.customer',
          },
          {
            fieldId: 'northstar.app:field.party_role_status',
            value: 'northstar.app:option.active',
          },
        ],
      },
      'customer eligibility was lost',
    );
    assert.deepEqual(
      party?.detailFieldIds,
      ['northstar.app:field.party_number'],
      'the picker dropped the distinguishing party number',
    );
    assert.equal(party?.create, undefined);
    assert.equal(party?.details, undefined);
    const item: SurfaceDocumentEditor['lineFields'][number]['reference'] =
      editor?.lineFields.find(
        (f) => f.fieldId === r.referenceFieldId,
      )?.reference;
    assert.deepEqual(item?.detailFieldIds, [
      'northstar.app:field.item_sku',
      'northstar.app:field.item_base_unit',
    ]);
    assert.equal(item?.create, undefined);
    assert.equal(item?.details, undefined);
    const currency: SurfaceDocumentEditor['headerFields'][number] | undefined =
      editor?.headerFields.find(
        (f) => f.fieldId === r.sourceByHeader.headerFieldId,
      );
    assert.deepEqual(
      currency?.defaultFrom,
      {
        referenceFieldId: r.tiers.tables.assignment.headerFieldId,
        sourceFieldId: 'northstar.app:field.party_default_currency',
      },
      'customer currency default was lost',
    );
    assert.equal(
      r.tiers.tables.assignment.headerFieldId,
      'northstar.app:field.' + local + '_customer',
    );
    assert.equal(
      r.tiers.rows.quantityFieldId,
      'northstar.app:field.' + local + '_lines_hours',
    );
    assert.equal(
      r.selectionPolicy.overridePermissionId,
      'northstar.app:permission.' + local + '_lines_catalog_override',
    );
    assert.deepEqual(
      custom.createOnlyFields
        ?.filter((f) => f.entityId === 'northstar.app:entity.' + local)
        .map((f) => f.fieldId)
        .sort(),
      ['currency', 'customer', 'pricing_date'].map(
        (name) => 'northstar.app:field.' + local + '_' + name,
      ),
      'saved pricing inputs are mutable',
    );
    const amount = custom.fields.find(
      (f) => f.fieldId === r.fieldId,
    )?.fieldType;
    assert.ok(
      amount?.kind === 'exactDecimalFieldType' &&
        amount.precision === 38 &&
        amount.scale === 18,
    );
    const scoped: V6NormalizedApplicationPackage['queries'] =
      custom.queries.filter((q) => q.sourceEntity.targetId === r.entityId);
    assert.equal(scoped.length, 4);
    assert.ok(
      scoped.every(
        (q) =>
          'legalEntityScope' in q &&
          q.legalEntityScope?.cardinality === 'exactlyOne',
      ),
    );
  }
});

test('catalog pricing protects the captured day even after removing move approval', async () => {
  const entity = 'northstar.app:entity.custom_visit';
  const approval = { kind: 'requireApproval', entity, action: 'Reopen' };
  const compile = (field: string, remove: boolean) =>
    compileInSandbox(
      sandboxRequest([
        patch({
          kind: 'changeSet',
          patches: [
            pricedVisitPatch('Visit'),
            {
              kind: 'declareLifecycle',
              entity,
              initial: 'Draft',
              states: [{ label: 'Draft' }, { label: 'Done' }],
              transitions: [
                { from: 'Draft', to: 'Done', label: 'Finish' },
                { from: 'Done', to: 'Draft', label: 'Reopen' },
              ],
            },
            {
              ...approval,
              argumentFields: ['northstar.app:field.custom_visit_' + field],
            },
            ...(remove ? [{ ...approval, required: false }] : []),
          ],
        }),
      ]),
    );
  const permitted = await compile('name', true);
  assert.equal(
    permitted.status,
    'compiled',
    JSON.stringify(permitted.status === 'compiled' ? null : permitted).slice(
      0,
      1000,
    ),
  );
  for (const remove of [true, false]) {
    const result = await compile('captured_day', remove);
    const diagnostics =
      result.status === 'compiled' ? '' : JSON.stringify(result);
    assert.ok(
      diagnostics.includes('custom_visit_action_reopen') &&
        diagnostics.includes(
          'A move argument must be writable after creation.',
        ),
      'a lifecycle action could overwrite the captured pricing day: ' +
        diagnostics.slice(0, 1000),
    );
  }
});

test('catalog pricing refuses ambiguous sources, colliding roles and drafter-supplied grants', () => {
  const member = pricedVisitPatch();
  assert.ok(member.kind === 'addRecordType' && member.pricedLines);
  const withChoice = (change: Record<string, unknown>) => ({
    ...member,
    pricedLines: { ...member.pricedLines, ...change },
  });
  for (const change of [
    {
      overridePermissionId:
        'northstar.app:permission.custom_site_visit_lines_update',
    },
    { referenceQueryId: 'northstar.app:query.party_get' },
    { allowOverride: true },
  ]) {
    assert.equal(
      DRAFTER_KINDS.addRecordType.input.safeParse(withChoice(change)).success,
      false,
    );
    assert.equal(
      CustomizationPatchSchema.safeParse(withChoice(change)).success,
      false,
    );
  }
  assert.equal(
    DRAFTER_KINDS.addRecordType.input.safeParse(member).success,
    true,
  );
  assert.equal(
    CustomizationPatchSchema.safeParse({
      ...member,
      companyOwnership: 'tenantShared',
    }).success,
    false,
  );
  const invalid = applyCustomizationPatches(authored, [
    patch(withChoice({ quantityLabel: 'Unit price' })),
  ]);
  assert.ok(
    invalid.status === 'refused' &&
      invalid.code === 'CUSTOMIZE_DUPLICATE_LABEL',
  );
  const origins = [{ differentBase: true, patchId: '1', parent: authored }];
  assert.equal(
    replayCustomizationPatches(authored, [member], origins).status,
    'applied',
  );
  const changed = structuredClone(authored);
  const policy = (
    changed.resolvedValues as {
      selectionPolicy: { maximumReductionPercent: number };
    }[]
  )[0]!.selectionPolicy;
  policy.maximumReductionPercent = 20;
  const replay = replayCustomizationPatches(changed, [member], origins);
  assert.ok(
    'findings' in replay &&
      replay.findings.some(
        (f) =>
          f.code === 'INCOMPATIBLE_TYPE' &&
          f.subject ===
            'northstar.app:field.custom_site_visit_lines_unit_price',
      ),
    'catalog replay accepted a changed policy',
  );
  const sources = authored.resolvedValues as unknown[];
  for (const resolvedValues of [[], [...sources, ...sources]])
    assert.equal(
      applyCustomizationPatches({ ...authored, resolvedValues }, [member])
        .status,
      'unsupported',
    );
});

const equipment = patch({
  fields: [
    { label: 'Name', required: true, type: 'text' },
    { label: 'Serial number', type: 'text' },
    { label: 'Purchase date', type: 'date' },
    {
      label: 'Status',
      options: ['In service', 'Under repair', 'Retired'],
      type: 'choice',
    },
  ],
  kind: 'addRecordType',
  label: 'Equipment',
});

test('an active action must be exposed with its exact read-back when its module is activated', () => {
  assert.doesNotThrow(() => assertAgentOperationsPlannable(tip));
  const { compiled } = tip;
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
    ) as { operations: { operationId: string }[] };
    profile.operations = profile.operations.filter(
      (op) => op.operationId !== 'northstar.app:operation.item_create',
    );
    return {
      ...artifact,
      canonicalBytes: new TextEncoder().encode(JSON.stringify(profile)),
    };
  });
  assert.throws(
    () =>
      assertAgentOperationsPlannable({
        ...tip,
        compiled: { ...compiled, bundle: { ...compiled.bundle, artifacts } },
      }),
    /cannot plan and read back declared operation northstar.app:operation.item_create/u,
  );
});

test('the v1 patch vocabulary is add-only', () => {
  const releasedKinds = [
    'addRecordType',
    'addField',
    'addChoice',
    'arrangeLayout',
    'saveListView',
    'addLink',
    'addLineTable',
    'declareLifecycle',
    'addMetricCard',
    'narrowPermission',
    'unNarrowPermission',
    'changeSet',
  ];
  const [singlePatch, changeSet] = CustomizationPatchSchema.options;
  const schemaKinds = [
    ...singlePatch.options.map(customizationMemberKind),
    changeSet.shape.kind.value,
  ];
  assert.deepEqual([...CUSTOMIZATION_PATCH_KINDS].sort(), schemaKinds.sort());
  for (const kind of releasedKinds)
    assert.ok(
      schemaKinds.some((current) => current === kind),
      kind,
    );
});

test('action permission changes require the standalone authoring path', () => {
  for (const kind of ['narrowPermission', 'unNarrowPermission']) {
    const permission = {
      kind,
      roleKey: 'viewer',
      target: { kind: 'operation', id: 'northstar.app:operation.party_update' },
    };
    assert.equal(parseCustomizationPatch(permission).status, 'parsed');
    assert.deepEqual(
      parseCustomizationPatch({
        kind: 'changeSet',
        patches: [equipment, permission],
      }),
      {
        status: 'unsupported',
        missingCapability: 'action permission changes in a grouped draft',
        message: 'Action permission changes need their own draft.',
        // PUBLISH-SET-1: the refusal names the member.
        memberIndex: 1,
        memberTitle:
          kind === 'narrowPermission'
            ? 'Restricts an action to a role'
            : 'Lifts an action restriction',
      },
    );
  }
});

test('an unknown patch kind is unsupported and named, including inside a change set', () => {
  const outcome = parseCustomizationPatch({
    kind: 'addWorkflow',
    label: 'Approve equipment purchases',
  });
  assert.equal(outcome.status, 'unsupported');
  assert.equal(
    outcome.status === 'unsupported' && outcome.missingCapability,
    'addWorkflow',
  );
  const malformed = parseCustomizationPatch({
    fields: [{ label: 'Status', type: 'choice' }],
    kind: 'addRecordType',
    label: 'Equipment',
  });
  assert.equal(malformed.status, 'invalid');
  const batch = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [equipment, { kind: 'subscribeToGoodsReceipt' }],
  });
  assert.equal(batch.status, 'unsupported');
  assert.equal(
    batch.status === 'unsupported' && batch.missingCapability,
    'subscribeToGoodsReceipt',
  );
  for (const patches of [
    [],
    [equipment],
    // PUBLISH-SET-1: the shared cap is 100 members.
    Array(MAX_CUSTOMIZATION_CHANGE_PATCHES + 1).fill(equipment),
    [equipment, { kind: 'changeSet', patches: [equipment, equipment] }],
  ]) {
    assert.equal(
      parseCustomizationPatch({ kind: 'changeSet', patches }).status,
      'invalid',
    );
  }
});

test('patch application refuses the §10.6 boundary with stable codes, never partially', () => {
  const refusals: Array<[CustomizationPatch, string]> = [
    [
      patch({
        entity: 'northstar.app:entity.inventory_movement',
        field: { label: 'Note', type: 'text' },
        kind: 'addField',
      }),
      'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
    ],
    [
      patch({
        enumField: 'northstar.app:field.location_status',
        kind: 'addChoice',
        option: 'Lost',
      }),
      'CUSTOMIZE_CHOICE_PLATFORM_OWNED',
    ],
    [
      patch({
        entity: 'northstar.app:entity.party',
        field: { label: 'Party name', type: 'text' },
        kind: 'addField',
      }),
      'CUSTOMIZE_DUPLICATE_LABEL',
    ],
  ];
  for (const [candidate, code] of refusals) {
    const outcome = applyCustomizationPatches(authored, [candidate]);
    assert.equal(outcome.status, 'refused', code);
    assert.equal(outcome.status === 'refused' && outcome.code, code);
  }
  const twice = applyCustomizationPatches(authored, [equipment, equipment]);
  assert.equal(
    twice.status === 'refused' && twice.code,
    'CUSTOMIZE_RECORD_TYPE_EXISTS',
  );
  assert.equal(twice.status === 'refused' && twice.patchIndex, 1);
  const page = applyCustomizationPatches(authored, [
    patch({
      hide: ['northstar.app:field.location_code'],
      kind: 'arrangeLayout',
      surface: 'northstar.app:surface.location_form',
    }),
  ]);
  assert.equal(page.status, 'unsupported');
});

test('a tenant-authored definition compiles only in the isolated worker', () => {
  const inProcess = compileCustomizationCandidate({
    acknowledgement,
    base: authored,
    chain: [equipment],
    parent: tip,
  });
  assert.equal(inProcess.status, 'rejected');
  assert.ok(
    inProcess.status === 'rejected' &&
      JSON.stringify(inProcess.diagnostics).includes(
        'COMPILER_UNTRUSTED_INPUT_GATE_REQUIRED',
      ),
    'without the worker attestation the compiler keeps refusing tenant input',
  );
});

test('the worker refuses to compile without an explicit heap ceiling', async () => {
  await assert.rejects(
    compileInSandbox(sandboxRequest([equipment]), {
      launch: (path, execArgv, environment) =>
        fork(path, [], {
          env: environment,
          execArgv: execArgv.filter(
            (argument) => !argument.startsWith('--max-old-space-size='),
          ),
          serialization: 'advanced',
          stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        }),
    }),
    (error: unknown) =>
      error instanceof SandboxFailure &&
      error.code === 'SANDBOX_REFUSED_ENVIRONMENT',
  );
});

test('the runner kills the worker at its wall clock', async () => {
  await assert.rejects(
    compileInSandbox(sandboxRequest([equipment]), {
      startTimer: (_milliseconds, onExpiry) => {
        queueMicrotask(onExpiry);
        return () => undefined;
      },
    }),
    (error: unknown) =>
      error instanceof SandboxFailure && error.code === 'SANDBOX_TIMED_OUT',
  );
});

test('a worker that never comes up is stopped and started once more', async () => {
  const launched: ReturnType<typeof fork>[] = [];
  const starts: number[] = [];
  const run = (silent: number) =>
    compileInSandbox(sandboxRequest([equipment]), {
      launch: (path, execArgv, environment) => {
        const child = fork(
          launched.length < silent ? resolve('test/helpers/silent.mjs') : path,
          [],
          {
            env: environment,
            execArgv: launched.length < silent ? [] : [...execArgv],
            serialization: 'advanced',
            stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
          },
        );
        launched.push(child);
        return child;
      },
      startTimer: (milliseconds, onExpiry) => {
        starts.push(milliseconds);
        // The time to come up runs out at once for the silent one, and so does
        // the whole limit of a second silent one.
        const now =
          launched.length <= silent &&
          milliseconds === (launched.length === 1 ? 30_000 : 90_000);
        const handle = setTimeout(onExpiry, now ? 50 : milliseconds);
        return () => {
          clearTimeout(handle);
        };
      },
    });
  assert.equal((await run(1)).status, 'compiled');
  assert.equal(launched.length, 2);
  assert.equal(launched[0]!.killed, true, 'the silent one is stopped');
  assert.deepEqual(starts, [90_000, 30_000, 90_000], 'started again only once');
  launched.length = 0;
  await assert.rejects(
    run(2),
    (error: unknown) =>
      error instanceof SandboxFailure && error.code === 'SANDBOX_TIMED_OUT',
  );
  assert.equal(launched.length, 2);
});

test('each of the three workers says first that it came up', async () => {
  for (const kind of [
    'compile',
    'verifyWorkflowDraft',
    'verifyLogicBlock',
  ] as const) {
    const messages: unknown[] = [];
    // What is asked is no request: only the first word counts here.
    await runSandboxRequest(
      kind,
      {},
      {
        launch: (path, execArgv, environment) => {
          const child = fork(path, [], {
            env: environment,
            execArgv: [...execArgv],
            serialization: 'advanced',
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
          });
          child.on('message', (message) => messages.push(message));
          return child;
        },
      },
      { heapLimitMegabytes: 512, wallClockLimitMilliseconds: 60_000 },
      (value) => value,
    ).catch(() => undefined);
    assert.equal(
      (messages[0] as { started?: unknown } | undefined)?.started,
      true,
      kind,
    );
  }
});

test('Equipment drafts deterministically into a new table and a plain diff naming only its own constructs', async () => {
  const first = await compileInSandbox(sandboxRequest([equipment]));
  const second = await compileInSandbox(sandboxRequest([equipment]));
  assert.equal(first.status, 'compiled');
  assert.equal(second.status, 'compiled');
  if (first.status !== 'compiled' || second.status !== 'compiled') return;
  const [step] = first.steps;
  assert.ok(step);
  assert.equal(
    step.release.releaseRoot,
    second.steps[0]!.release.releaseRoot,
    're-applying the same patch to the same base reproduces the release',
  );
  assert.notEqual(step.release.releaseRoot, tip.compiled.releaseRoot);
  // The package itself changes only by becoming tenant-authored.
  const subjects = step.diff.changes
    .filter(
      (change) =>
        change.constructKind !== 'projection' &&
        change.constructKind !== 'packageDefinition',
    )
    .map((change) => change.subjectId);
  assert.ok(subjects.length > 0);
  for (const subject of subjects) {
    // Besides its own constructs, the first record type adds the one Custom
    // menu group every record type is listed under (LOOK-1 round 2).
    if (subject === 'northstar.app:module.custom_record-types') continue;
    assert.match(subject, /:[a-z_-]+\.custom_equipment/u, subject);
  }
  assert.ok(
    subjects.includes('northstar.app:module.custom_record-types'),
    'the first record type declares the Custom group',
  );
  assert.ok(
    step.diff.changes.every(
      (change) =>
        change.changeKind !== 'removed' ||
        change.constructKind === 'projection',
    ),
  );
  assert.match(
    step.rendered.text,
    /New record type "Equipment" with 4 fields/u,
  );
  assert.match(
    step.rendered.text,
    /Status \(one of "In service", "Under repair", "Retired"\)/u,
  );
  assert.match(step.rendered.text, /Stored data: a new table, a new index\./u);
  assert.match(step.diff.canonicalDiffDigest, /^[0-9a-f]{64}$/u);
  assert.match(step.rendered.renderedDigest, /^[0-9a-f]{64}$/u);
  const candidate = parseSerializedRelease(step.release);
  assert.equal(candidate.compiled.releaseRoot, step.release.releaseRoot);
});

test('a company-owned tenant record compiles scoped queries and explains the choice in the diff', async () => {
  const outcome = await compileInSandbox(
    sandboxRequest([
      patch({
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
        kind: 'addRecordType',
        label: 'Site review',
      }),
    ]),
  );
  assert.equal(
    outcome.status,
    'compiled',
    JSON.stringify(outcome.status === 'compiled' ? [] : outcome),
  );
  if (outcome.status !== 'compiled') return;
  assert.match(
    outcome.steps[0]!.rendered.text,
    /each record belongs to one company/iu,
  );
});

test('a tenant-shared source cannot compile a link to a company-owned receipt', async () => {
  const relationId = 'northstar.app:relation.custom_site_review_receipt';
  const reference = (targetId: string) => ({
    kind: 'entityReference',
    schemaVersion: 'v6',
    targetId,
  });
  const base = structuredClone(authored);
  (base.relations as unknown[]).push({
    archiveBehavior: 'retainReference',
    cardinality: 'manyToOne',
    joinEligibility: 'query',
    kind: 'relationDefinition',
    orderKey: 10,
    ownership: 'reference',
    relationId,
    required: false,
    schemaVersion: 'v6',
    sourceEntity: reference('northstar.app:entity.custom_site_review'),
    targetEntity: reference('northstar.app:entity.goods_receipt'),
  });
  const compile = (companyOwnership: 'entityOwned' | 'tenantShared') =>
    compileInSandbox({
      ...sandboxRequest([
        patch({
          companyOwnership,
          fields: [{ label: 'Name', type: 'text' }],
          kind: 'addRecordType',
          label: 'Site review',
        }),
      ]),
      base,
    });
  const [accepted, rejected] = await Promise.all([
    compile('entityOwned'),
    compile('tenantShared'),
  ]);
  assert.equal(
    accepted.status,
    'compiled',
    JSON.stringify(accepted.status === 'compiled' ? [] : accepted),
  );
  assert.match(
    JSON.stringify(rejected),
    /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u,
  );
  assert.match(JSON.stringify(rejected), new RegExp(relationId, 'u'));
});

test('a tenant lifecycle compiles guarded operations and refuses an undeclared state', async () => {
  const lifecycle = {
    entity: 'northstar.app:entity.custom_equipment',
    initial: 'Pending',
    kind: 'declareLifecycle',
    states: [{ label: 'Pending' }, { label: 'Passed' }],
    transitions: [{ from: 'Pending', label: 'Pass', to: 'Passed' }],
  };
  const accepted = await compileInSandbox(
    sandboxRequest([
      patch({ kind: 'changeSet', patches: [equipment, lifecycle] }),
    ]),
  );
  assert.equal(
    accepted.status,
    'compiled',
    JSON.stringify(accepted.status === 'compiled' ? [] : accepted),
  );
  const refused = applyCustomizationPatches(authored, [
    equipment,
    patch({ ...lifecycle, initial: 'Undeclared' }),
  ]);
  assert.equal(refused.status, 'unsupported');
});

test('tenant line tables use the document editor with or without company scope and lifecycle', async () => {
  const entity = 'northstar.app:entity.custom_quality_review';
  const header = {
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
    kind: 'addRecordType',
    label: 'Quality review',
  };
  const lifecycle = {
    entity,
    initial: 'Pending',
    kind: 'declareLifecycle',
    states: [
      { label: 'Pending', role: 'inProgress' },
      { label: 'Passed', role: 'success' },
    ],
    transitions: [{ from: 'Pending', label: 'Pass', to: 'Passed' }],
  };
  const lines = {
    entity,
    fields: [
      { label: 'Characteristic', required: true, type: 'text' },
      { label: 'Measured value', type: 'number' },
      { label: 'Pass', type: 'yesNo' },
    ],
    kind: 'addLineTable',
    label: 'Results',
  };
  const change = (members: object[]) =>
    patch({ kind: 'changeSet', patches: members });
  const link = {
    entity,
    kind: 'addLink',
    label: 'Goods receipt',
    target: 'northstar.app:entity.goods_receipt',
  };
  const links = [
    link,
    ...(['party', 'item', 'location'] as const).map((target) => ({
      ...link,
      label: target,
      target: `northstar.app:entity.${target}`,
    })),
  ];
  const sharedTarget = {
    ...header,
    companyOwnership: 'tenantShared',
    label: 'Review source',
  };
  const accepted = await compileInSandbox(
    surfaceCompatibilityRequest([change([header, lifecycle, lines])]),
  );
  assert.equal(
    accepted.status,
    'compiled',
    JSON.stringify(accepted.status === 'compiled' ? [] : accepted),
  );
  if (accepted.status === 'compiled') {
    const family = PROJECTION_FAMILY_IDS.surfaceManifest;
    const surfaceRequirement = parseSerializedRelease(
      accepted.steps[0]!.release,
    ).compiled.bundle.releaseManifest.projections.find(
      (projection) => projection.familyId === family,
    )!.requiredRuntimeCapability;
    const reader23 = {
      [family]: {
        capabilityId: surfaceRequirement.capabilityId,
        maximumSupportedVersion: 23,
      },
    };
    assert.equal(surfaceRequirement.minimumVersion, 23);
    assert.equal(
      unsupportedRuntimeCapability(family, surfaceRequirement, reader23),
      null,
    );
    const projections = accepted.steps[0]!.release.artifacts.map(
      (artifact) =>
        JSON.parse(
          Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString(
            'utf8',
          ),
        ) as {
          kind: string;
          surfaces?: CompiledSurfaceDefinition[];
        },
    );
    const surfaces = projections.find(
      (artifact) => artifact.kind === 'surfaceManifestPayload',
    )!.surfaces!;
    const form = surfaces.find((surface) =>
      surface.surfaceId.endsWith('.custom_quality_review_form'),
    )!;
    assert.equal(
      form.documentEditor?.parentRelationId,
      'northstar.app:relation.custom_quality_review_lines_parent',
    );
    assert.deepEqual(form.documentEditor?.editableStateIds, [
      'northstar.app:state.custom_quality_review_pending',
    ]);
    const detail = surfaces.find((surface) =>
      surface.surfaceId.endsWith('.custom_quality_review_detail'),
    )!;
    assert.equal(detail.composition?.children[0]?.label, 'Results');
    assert.deepEqual(
      detail.composition?.presentation?.progression?.steps.map(
        (step) => step.label,
      ),
      ['Pending', 'Passed'],
    );
  }
  for (const members of [
    [header, lines],
    [{ ...header, companyOwnership: 'tenantShared' }, lifecycle, lines],
    [
      sharedTarget,
      { ...header, companyOwnership: 'tenantShared' },
      {
        ...link,
        target: 'northstar.app:entity.custom_review_source',
        label: 'Source',
      },
      lines,
    ],
    [header, ...links, lines, lifecycle],
  ]) {
    const extended = await compileInSandbox(
      surfaceCompatibilityRequest([change(members)]),
    );
    assert.equal(
      extended.status,
      'compiled',
      JSON.stringify(extended.status === 'compiled' ? [] : extended),
    );
    if (extended.status !== 'compiled') continue;
    const family = PROJECTION_FAMILY_IDS.surfaceManifest;
    const requirement = parseSerializedRelease(
      extended.steps[0]!.release,
    ).compiled.bundle.releaseManifest.projections.find(
      (projection) => projection.familyId === family,
    )!.requiredRuntimeCapability;
    for (const maximumSupportedVersion of [25, 24, 23, 22]) {
      assert.match(
        unsupportedRuntimeCapability(family, requirement, {
          [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion,
          },
        }) ?? '',
        /26/u,
      );
    }
    assert.equal(requirement.minimumVersion, 26);
    assert.equal(unsupportedRuntimeCapability(family, requirement), null);
  }
  const visual = await compileInSandbox(
    surfaceCompatibilityRequest([
      patch(header),
      change([...links, lines, lifecycle]),
    ]),
  );
  // CUSTOMIZE-LINK-LATER: an optional link on a published type is accepted;
  // a required one is refused with the declared rule.
  assert.equal(visual.status, 'compiled');
  const requiredLater = await compileInSandbox(
    surfaceCompatibilityRequest([
      patch(header),
      patch({ ...link, required: true }),
    ]),
  );
  assert.deepEqual(requiredLater, {
    message:
      'A link added to a record type that already exists is optional; existing records keep it empty and cannot be given it yet. Add it without "required".',
    missingCapability: 'a required link on a published record type',
    patchIndex: 1,
    status: 'unsupported',
  });
  const uncovered = applyCustomizationPatches(authored, [
    change([header, { ...link, required: true }, lines]),
  ]);
  assert.equal(uncovered.status, 'applied');
  const form = (uncovered.authored.surfaces as Record<string, unknown>[]).find(
    (surface) =>
      String(surface.surfaceId).endsWith('.custom_quality_review_form'),
  )!;
  delete (form.documentEditor as Record<string, unknown>).headerRelations;
  assert.throws(
    () => normalizeApplicationPackage(uncovered.authored),
    (error: unknown) =>
      /picker for each required header relation/u.test(JSON.stringify(error)),
  );
});

test('a lifecycle on a line table applies, never a crash (GAP-DISCOVERY R3e; LINE-ROWS-1 G6)', () => {
  const header = {
    fields: [{ label: 'Name', type: 'text' }],
    kind: 'addRecordType',
    label: 'Service visit',
  };
  const lines = {
    entity: 'northstar.app:entity.custom_service_visit',
    fields: [{ label: 'Task', type: 'text' }],
    kind: 'addLineTable',
    label: 'Tasks',
  };
  const lineLifecycle = {
    entity: 'northstar.app:entity.custom_service_visit_lines',
    initial: 'Booked',
    kind: 'declareLifecycle',
    states: [{ label: 'Booked' }, { label: 'Done' }],
    transitions: [{ from: 'Booked', label: 'Finish', to: 'Done' }],
  };
  for (const chain of [
    [patch({ kind: 'changeSet', patches: [header, lines, lineLifecycle] })],
    [
      patch({ kind: 'changeSet', patches: [header, lines] }),
      patch(lineLifecycle),
    ],
  ]) {
    const outcome = applyCustomizationPatches(authored, chain);
    assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  }
});

test('a chain re-applies its recorded prefix exactly and the next patch builds on it', async () => {
  const choice = patch({
    enumField: 'northstar.app:field.custom_equipment_status',
    kind: 'addChoice',
    option: 'Lost',
  });
  const single = await compileInSandbox(sandboxRequest([equipment]));
  const chained = await compileInSandbox(sandboxRequest([equipment, choice]));
  assert.equal(single.status, 'compiled');
  assert.equal(chained.status, 'compiled');
  if (single.status !== 'compiled' || chained.status !== 'compiled') return;
  assert.equal(
    chained.steps[0]!.release.releaseRoot,
    single.steps[0]!.release.releaseRoot,
  );
  assert.match(
    chained.steps[1]!.rendered.text,
    /Equipment "Status" gains the choice "Lost"/u,
  );
  assert.match(
    chained.steps[1]!.rendered.text,
    /a wider list of allowed choices/u,
  );
});

function sandboxRequest(chain: readonly CustomizationPatch[]) {
  return {
    acknowledgement,
    base: authored,
    chain,
    tip: serializeRelease(tip),
  };
}

function surfaceCompatibilityRequest(chain: readonly CustomizationPatch[]) {
  const { authored: base, release } = applicationBeforeStockCountWorkflow();
  return {
    acknowledgement: acknowledgementForBase(base),
    base,
    chain,
    tip: release.application,
  };
}

test('line formats preserve selected codes and precision through stock column binding', () => {
  const entity = 'northstar.app:entity.custom_ticket';
  const change = patch({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Ticket',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLineTable',
        entity,
        label: 'Entries',
        fields: [
          { type: 'text', label: 'Description', required: true },
          {
            type: 'code',
            label: 'Resource',
            maximumLength: 80,
            required: true,
          },
          { type: 'code', label: 'Measure', maximumLength: 32, required: true },
          {
            type: 'exactDecimal',
            label: 'Amount',
            precision: 38,
            scale: 18,
            required: true,
          },
          { type: 'decimal', label: 'Cost', scale: 2 },
          { type: 'code', label: 'Category', maximumLength: 13 },
          { type: 'exactDecimal', label: 'Factor', precision: 16, scale: 4 },
        ],
      },
    ],
  });
  const applied = applyCustomizationPatches(
    authored,
    [change],
    undefined,
    true,
  );
  assert.equal(applied.status, 'applied');
  const normalized = normalizeApplicationPackage(applied.authored);
  const target = lowerStorageTargetV1(normalized);
  const line = target.entities.find((e) => e.entityId === entity + '_lines');
  assert.ok(line);
  const prefix = 'northstar.app:field.custom_ticket_lines_';
  const fields = {
    item_id: prefix + 'resource',
    unit_id: prefix + 'measure',
    quantity: prefix + 'amount',
  };
  const resolved = resolveStockLineColumns(target, line, fields);
  assert.ok(
    resolved,
    'the configured codes and decimal must bind to the selected stock roles',
  );
  for (const key of ['item_id', 'unit_id', 'quantity'] as const)
    assert.equal(
      line.columns.find((c) => c.physicalName === resolved[key])
        ?.canonicalFieldId,
      fields[key],
    );
  assert.equal(
    resolveStockLineColumns(target, line, {
      ...fields,
      unit_id: fields.item_id,
    }),
    null,
  );
  const column = (name: string) => {
    const c = line.columns.find(
      (candidate) => candidate.canonicalFieldId === prefix + name,
    );
    assert.ok(c);
    return [c.postgresqlType, c.collation, c.nullable];
  };
  assert.deepEqual(
    column('category'),
    ['varchar(13)', 'binary', true],
    'owner supplied code length',
  );
  assert.deepEqual(
    column('factor'),
    ['numeric(16,4)', 'binary', true],
    'owner supplied precision and scale',
  );
  assert.deepEqual(column('description'), [
    'varchar(240)',
    'unicodeCaseInsensitive',
    false,
  ]);
  assert.deepEqual(column('cost'), ['numeric(18,2)', 'binary', true]);
  const model = normalized as unknown as V6NormalizedApplicationPackage;
  assert.deepEqual(
    model.logicalFields
      ?.filter((f) => f.entityId === line.entityId)
      .map((f) => [f.fieldId, f.logicalType]),
    [[prefix + 'cost', 'decimal']],
    'logical field attached to the wrong column',
  );
});

test('line formats reject invalid bounds and keep existing line constraints', () => {
  const entity = 'northstar.app:entity.custom_ticket';
  const table = { kind: 'addLineTable', entity, label: 'Entries' };
  const description = { label: 'Description', type: 'text' };
  const code = { label: 'Reference', type: 'code', maximumLength: 80 };
  const amount = {
    label: 'Amount',
    type: 'exactDecimal',
    precision: 38,
    scale: 18,
  };
  const parse = (field: object) =>
    parseCustomizationPatch({ ...table, fields: [description, field] }).status;
  for (const maximumLength of [0, 4001, 1.5, undefined])
    assert.equal(
      parse({ ...code, maximumLength }),
      'invalid',
      'invalid code length',
    );
  for (const extra of [
    { precision: 0, scale: 0 },
    { precision: 39 },
    { precision: 20.1 },
    { precision: undefined },
    { scale: -1 },
    { scale: 19 },
    { scale: 1.5 },
    { scale: undefined },
    { maximumLength: 80 },
    { currency: { kind: 'fixed', code: 'USD' } },
  ])
    assert.equal(
      parse({ ...amount, ...extra }),
      'invalid',
      'invalid exact decimal format',
    );
  assert.equal(
    parse({ ...amount, precision: 3, scale: 4 }),
    'invalid',
    'scale exceeds precision',
  );
  assert.equal(parse({ ...code, scale: 1 }), 'invalid');
  assert.equal(parse({ ...code, unique: 'parent' }), 'invalid');
  assert.equal(parse({ ...amount, type: 'decimal' }), 'invalid');
  assert.equal(parse({ label: 'Cost', type: 'decimal', scale: 10 }), 'invalid');
  assert.equal(parse({ ...code, maximumLength: 4000 }), 'parsed');
  assert.equal(parse({ ...amount, precision: 1, scale: 0 }), 'parsed');
  assert.equal(
    parseCustomizationPatch({
      ...table,
      fields: [description, ...Array(15).fill(code)],
    }).status,
    'invalid',
  );
  const apply = (fields: object[]) =>
    applyCustomizationPatches(authored, [
      patch({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Ticket',
            fields: [{ label: 'Name', type: 'text' }],
          },
          { ...table, fields },
        ],
      }),
    ]);
  assert.equal(apply([code, amount]).status, 'unsupported');
  const duplicate = apply([description, { ...code, label: 'Description' }]);
  assert.equal(duplicate.status, 'refused');
  assert.equal(duplicate.code, 'CUSTOMIZE_DUPLICATE_LABEL');
});

test('a linked document uses a required parent link and typed editable lines', () => {
  const target = 'northstar.app:entity.location';
  const change = patch(
    draftLinkedDocument(authored, target, 'Request', 'number', {
      linesLabel: 'Entries',
      valueLabel: 'Count',
    }),
  );
  assert.ok(matchesLinkedDocument(authored, preparePatchForRecording(change)));
  const applied = applyCustomizationPatches(
    authored,
    [change],
    undefined,
    true,
  );
  assert.equal(applied.status, 'applied');
  const model = normalizeApplicationPackage(
    applied.authored,
  ) as unknown as V6NormalizedApplicationPackage;
  assert.equal(model.languageVersion, 'v6');
  const header = 'northstar.app:entity.custom_request';
  const child = 'northstar.app:entity.custom_request_lines';
  assert.ok(
    model.relations.some(
      (relation) =>
        relation.sourceEntity.targetId === header &&
        relation.targetEntity.targetId === target &&
        relation.ownership === 'reference' &&
        relation.required,
    ),
  );
  assert.ok(
    model.relations.some(
      (relation) =>
        relation.sourceEntity.targetId === child &&
        relation.targetEntity.targetId === header &&
        relation.ownership === 'parentScopedChild' &&
        relation.required,
    ),
  );
  const count = model.fields.find(
    (field) => field.entity.targetId === child && field.label === 'Count',
  );
  assert.equal(count?.fieldType.kind, 'integerFieldType');
  assert.equal(count?.presence, 'optional');
});

test('a linked document with an Item reference compiles its own stock issue and return', async () => {
  const header = 'northstar.app:entity.custom_request';
  const line = 'northstar.app:entity.custom_request_lines';
  const location = 'northstar.app:entity.location';
  const document = patch(
    draftLinkedDocument(authored, location, 'Request', 'number', {
      linesLabel: 'Entries',
      valueLabel: 'Count',
    }),
  );
  assert.ok(document.kind === 'changeSet');
  const targets = (change: CustomizationPatch) => {
    const result = applyCustomizationPatches(
      authored,
      [change],
      undefined,
      true,
    );
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result.status === 'applied' ? null : result),
    );
    return lineStockTargets(result.authored).filter(
      (t) => t.recordType === header,
    );
  };
  assert.deepEqual(
    targets(document),
    [],
    'lines without an Item link must not offer stock actions',
  );
  const reference = { target: 'northstar.app:entity.item', label: 'Material' };
  const draft = (link: typeof reference) =>
    draftLinkedDocument(authored, location, 'Request', 'number', {
      linesLabel: 'Entries',
      valueLabel: 'Count',
      reference: link,
    });
  const linked = patch(draft(reference));
  assert.ok(linked.kind === 'changeSet');
  assert.deepEqual(
    linked.patches[3],
    {
      kind: 'addLink',
      entity: line,
      required: true,
      ...reference,
    },
    'the required reference did not belong to the new line',
  );
  assert.ok(matchesLinkedDocument(authored, preparePatchForRecording(linked)));
  for (const changed of [
    { required: false },
    { entity: location },
    { target: line },
  ]) {
    assert.equal(
      matchesLinkedDocument(authored, {
        ...linked,
        patches: [
          ...linked.patches.slice(0, 3),
          { ...linked.patches[3], ...changed },
        ],
      }),
      false,
      'a changed line link reached staff review',
    );
  }
  assert.equal(
    draft({ ...reference, target: line }),
    null,
    'unavailable line target accepted',
  );
  const offered = targets(linked);
  assert.equal(offered.length, 1);
  const choice = {
    kind: 'declareLineStock',
    lineTable: 'northstar.app:relation.custom_request_lines_parent',
    item: 'northstar.app:relation.custom_request_lines_material',
    quantity: 'northstar.app:field.custom_request_lines_count',
    location: {
      on: 'header',
      link: 'northstar.app:relation.custom_request_location',
    },
  };
  const stock = preparePatchForRecording(
    patch(draftLineStock(offered, choice)),
  );
  assert.ok(stock.kind === 'declareLineStock' && stock.ids);
  const inputs = {
    linesLabel: 'Entries',
    valueLabel: 'Count',
    reference,
    stock: true as const,
  };
  for (const invalid of [
    draftLinkedDocument(authored, location, 'Request', 'text', inputs),
    draftLinkedDocument(authored, location, 'Request', 'number', {
      ...inputs,
      reference: { ...reference, target: location },
    }),
    draftLinkedDocument(
      authored,
      reference.target,
      'Request',
      'number',
      inputs,
    ),
  ])
    assert.equal(invalid, null, 'offered stock for incompatible roles');
  const bundle = patch(
    draftLinkedDocument(authored, location, 'Request', 'number', inputs),
  );
  assert.ok(bundle.kind === 'changeSet');
  const persisted = preparePatchForRecording(bundle);
  assert.ok(persisted.kind === 'changeSet');
  assert.deepEqual(
    persisted.patches,
    [...linked.patches, { ...stock, returnPanel: true }],
    'one reviewed change must pin the chosen stock roles',
  );
  assert.ok(
    matchesLinkedDocument(authored, persisted),
    'stock proposal did not replay',
  );
  assert.ok(
    matchesLinkedDocument(authored, {
      ...persisted,
      patches: [...linked.patches, stock],
    }),
    'older stock proposals must replay without adding a panel',
  );
  for (const changed of [
    { quantity: 'northstar.app:field.custom_request_lines_line_number' },
    { ids: { ...stock.ids, issuePermissionId: stock.ids.returnPermissionId } },
    { costing: 'unsupported' },
    {
      costing: 'withCost',
      unit: 'northstar.app:field.custom_request_lines_description',
    },
  ]) {
    assert.equal(
      matchesLinkedDocument(authored, {
        ...persisted,
        patches: [...linked.patches, { ...stock, ...changed }],
      }),
      false,
      'a changed stock binding reached staff review',
    );
  }
  const valued = preparePatchForRecording(
    patch(
      draftLinkedDocument(authored, location, 'Request', 'number', {
        ...inputs,
        stock: 'withCost',
      }),
    ),
  );
  assert.ok(valued.kind === 'changeSet');
  assert.deepEqual(
    valued.patches,
    [...linked.patches, { ...stock, costing: 'withCost', returnPanel: true }],
    'the explicit valuation must preserve the declared roles',
  );
  assert.ok(
    matchesLinkedDocument(authored, valued),
    'a valued stock proposal did not replay',
  );
  const valuedRelease = await compileInSandbox(sandboxRequest([valued]));
  assert.equal(
    valuedRelease.status,
    'compiled',
    JSON.stringify(
      valuedRelease.status === 'compiled' ? null : valuedRelease,
    ).slice(0, 1400),
  );
  const compiled = await compileInSandbox(sandboxRequest([persisted]));
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(
      0,
      2000,
    ),
  );
  const release = parseSerializedRelease(compiled.steps.at(-1)!.release);
  const { projectionPayload } = await import('../compiler/helpers.js');
  const { operations } = projectionPayload<{
    operations: {
      operationId: string;
      lineStock?: LineStockBinding;
      documentPosting?: {
        bindingVersion: string;
        effect: string;
        costing: string;
        header: { entity: string };
        issueOperation?: string;
      };
    }[];
  }>(release.compiled, PROJECTION_FAMILY_IDS.operationCatalog);
  const operation = (id: string) =>
    operations.find((op) => op.operationId === id);
  const { ids } = stock;
  const take = operation(ids.takeOperationId)?.lineStock;
  assert.ok(take);
  assert.equal(take.bindingVersion, 'lineStock/v1');
  assert.equal(take.slip.issueOperation, ids.issueOperationId);
  assert.equal(take.return.returnOperation, ids.returnOperationId);
  assert.deepEqual(take.host, {
    entity: header,
    lineEntity: line,
    lines: choice.lineTable,
    item: choice.item,
    quantity: choice.quantity,
    location: { on: 'header', relation: choice.location.link },
    reopenMoves: [],
  });
  const issue = operation(take.slip.issueOperation)?.documentPosting;
  const restore = operation(take.return.returnOperation)?.documentPosting;
  assert.equal(issue?.bindingVersion, 'documentStock/v3');
  assert.equal(issue?.effect, 'issue');
  assert.equal(issue?.costing, 'quantityOnly');
  assert.equal(issue?.header.entity, ids.slipEntityId);
  assert.equal(restore?.bindingVersion, 'documentStock/v3');
  assert.equal(restore?.effect, 'return');
  assert.equal(restore?.costing, 'quantityOnly');
  assert.equal(restore?.header.entity, ids.returnEntityId);
  assert.equal(restore?.issueOperation, ids.issueOperationId);
});

test('a linked document binds its chosen required columns after storage lowering', () => {
  const change = patch(
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Request',
      'date',
      {
        linesLabel: 'Entries',
        valueLabel: 'Due',
        columns: [
          { label: ' Units ', format: 'exactDecimal' },
          { label: 'Measure', format: 'shortCode' },
          { label: 'Resource', format: 'code' },
        ],
      },
    ),
  );
  assert.ok(matchesLinkedDocument(authored, preparePatchForRecording(change)));
  assert.ok(change.kind === 'changeSet');
  const lines = change.patches[2];
  assert.ok(lines?.kind === 'addLineTable');
  assert.deepEqual(
    lines.fields.map((f) => f.label),
    ['Description', 'Due', 'Units', 'Measure', 'Resource'],
    'required columns lost their order or label',
  );
  const applied = applyCustomizationPatches(
    authored,
    [change],
    undefined,
    true,
  );
  assert.equal(applied.status, 'applied');
  const storage = lowerStorageTargetV1(
    normalizeApplicationPackage(applied.authored),
  );
  const line = storage.entities.find(
    (e) => e.entityId === 'northstar.app:entity.custom_request_lines',
  );
  assert.ok(line);
  const prefix = 'northstar.app:field.custom_request_lines_';
  const roles = {
    item_id: prefix + 'resource',
    unit_id: prefix + 'measure',
    quantity: prefix + 'units',
  };
  assert.ok(
    resolveStockLineColumns(storage, line, roles),
    'Builder columns must bind to all three stock roles',
  );
  assert.equal(
    resolveStockLineColumns(storage, line, {
      ...roles,
      quantity: prefix + 'due',
    }),
    null,
  );
});

test('a linked document refuses required columns outside the offered formats', () => {
  const columns = [
    { label: 'Measure', format: 'shortCode' },
    { label: 'Amount', format: 'exactDecimal' },
  ] as const;
  const draft = (
    choices: NonNullable<Parameters<typeof draftLinkedDocument>[4]['columns']>,
  ) =>
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Request',
      'date',
      {
        linesLabel: 'Entries',
        valueLabel: 'Due',
        columns: choices,
      },
    );
  const change = patch(draft(columns));
  assert.ok(change.kind === 'changeSet');
  assert.ok(matchesLinkedDocument(authored, change));
  const [header, link, lines] = change.patches;
  assert.ok(lines?.kind === 'addLineTable');
  const [description, value, code, amount] = lines.fields;
  assert.ok(code?.type === 'code' && amount?.type === 'exactDecimal');
  const accepts = (...extra: object[]) =>
    matchesLinkedDocument(
      authored,
      patch({
        ...change,
        patches: [
          header,
          link,
          { ...lines, fields: [description, value, ...extra] },
        ],
      }),
    );
  for (const field of [
    { ...code, maximumLength: 33 },
    { ...code, required: false },
    { ...amount, precision: 37 },
    { ...amount, scale: 17 },
    { ...amount, required: false },
    { type: 'number', label: 'Amount', required: true },
    { type: 'code', label: 'Measure', maximumLength: 32 },
  ]) {
    assert.equal(
      accepts(field),
      false,
      'unsupported required field admitted ' + JSON.stringify(field),
    );
  }
  const extra = { label: 'Tag', format: 'code' } as const;
  const fourth = { label: 'Account', format: 'code' } as const;
  assert.equal(
    draft([...columns, extra, fourth]),
    null,
    'Builder accepted a fourth required column',
  );
  assert.equal(
    accepts(
      code,
      amount,
      { ...code, label: extra.label },
      { ...code, label: fourth.label },
    ),
    false,
    'review accepted a fourth required column',
  );
  const altered = { ...extra, maximumLength: 40 };
  assert.equal(draft([altered]), null, 'Builder accepted a raw field setting');
});

test('a linked document accepts only the complete change offered by the Builder', () => {
  const change = patch(
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Request',
      'date',
      {
        linesLabel: 'Entries',
        valueLabel: 'Due',
      },
    ),
  );
  assert.ok(change.kind === 'changeSet');
  const [header, link, lines] = change.patches;
  assert.ok(
    header?.kind === 'addRecordType' &&
      link?.kind === 'addLink' &&
      lines?.kind === 'addLineTable',
  );
  assert.ok(matchesLinkedDocument(authored, change));
  for (const patches of [
    [header, link],
    [header, lines, link],
    [header, link, lines, equipment],
    [header, { ...link, required: false }, lines],
    [header, { ...link, label: 'Other' }, lines],
    [header, link, { ...lines, entity: link.target }],
    [
      header,
      link,
      {
        ...lines,
        fields: [lines.fields[0], { label: 'Due', type: 'longText' }],
      },
    ],
    [{ ...header, fields: [{ label: 'Title', type: 'text' }] }, link, lines],
  ]) {
    const other = patch({ ...change, patches });
    assert.equal(
      matchesLinkedDocument(authored, other),
      false,
      'wrong document admitted ' + JSON.stringify(other),
    );
  }
  assert.equal(
    matchesLinkedDocument(authored, { ...change, extra: true }),
    false,
  );
  assert.equal(
    matchesLinkedDocument({ ...authored, entities: [] }, change),
    false,
  );
  const surfaces = authored.surfaces as Record<string, unknown>[];
  const builder = surfaces.find((surface) => surface.archetype === 'builder')!;
  const others = surfaces.filter((surface) => surface !== builder);
  for (const unavailable of [
    others,
    [...others, { ...builder, lifecycle: 'retired' }],
    [
      ...others,
      { ...builder, module: { targetId: 'northstar.app:module.other' } },
    ],
    [...surfaces, builder],
  ])
    assert.equal(
      matchesLinkedDocument({ ...authored, surfaces: unavailable }, change),
      false,
      'missing or ambiguous builder accepted',
    );
});

test('a change set compiles only its final definition and refuses a broken dependency order', async () => {
  const addSerial = patch({
    entity: 'northstar.app:entity.custom_equipment',
    field: { label: 'Inspection date', type: 'date' },
    kind: 'addField',
    screens: 'record',
  });
  const change = patch({ kind: 'changeSet', patches: [equipment, addSerial] });
  const result = await compileInSandbox(sandboxRequest([change]));
  assert.equal(result.status, 'compiled');
  if (result.status !== 'compiled') return;
  assert.equal(result.steps.length, 1);
  const step = result.steps[0]!;
  assert.match(step.rendered.text, /Equipment/u);
  const definition = parseSerializedRelease(
    step.release,
  ).normalizedDefinitionBytes;
  assert.match(
    new TextDecoder().decode(definition),
    /custom_equipment_inspection_date/u,
  );
  const reversed = patch({
    kind: 'changeSet',
    patches: [addSerial, equipment],
  });
  assert.deepEqual(await compileInSandbox(sandboxRequest([reversed])), {
    code: 'CUSTOMIZE_TARGET_NOT_FOUND',
    message:
      'There is no record type northstar.app:entity.custom_equipment to add a field to.',
    patchIndex: 0,
    // PUBLISH-SET-1: the refusal names the member.
    memberIndex: 0,
    memberTitle: 'Adds the field “Inspection date”',
    status: 'refused',
  });
});

function patch(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed') {
    throw new Error(`test patch did not parse: ${JSON.stringify(parsed)}`);
  }
  return parsed.patch;
}

test('every public method of both gateways is routed by the release a view names', () => {
  const publicMethods = (prototype: object) =>
    Object.getOwnPropertyNames(prototype)
      .filter((name) => name !== 'constructor')
      .sort();
  for (const [base, routing] of [
    [SemanticQueryGateway, ReleaseRoutingQueryGateway],
    [SemanticOperationGateway, ReleaseRoutingOperationGateway],
  ] as const) {
    const methods = publicMethods(base.prototype);
    assert.ok(methods.length > 0);
    assert.deepEqual(
      methods.filter((name) => !Object.hasOwn(routing.prototype, name)),
      [],
      `${routing.name} must override every public method of ${base.name}`,
    );
  }
});

test('boot scope provisioning reads and writes only on the release-scope lock client (review B1b)', async () => {
  const existingRoot = 'cd'.repeat(32);
  const statements: { readonly sql: string; readonly values: unknown[] }[] = [];
  const client = {
    query: (sql: string, values: unknown[] = []) => {
      statements.push({ sql: sql.replace(/\s+/gu, ' ').trim(), values });
      return Promise.resolve({
        rows: sql.includes('contract_release_root')
          ? [{ contract_release_root: existingRoot }]
          : [],
      });
    },
    release: () => undefined,
  };
  const adminPool = {
    connect: () => Promise.resolve(client),
    query: () => {
      throw new Error('the admin pool was used outside the held client');
    },
  } as unknown as pg.Pool;
  const provisioning = {
    legalEntityId: 'legal-entity',
  } as unknown as Parameters<typeof provisionInventoryScope>[3];
  await provisionInventoryScope(
    adminPool,
    {
      environmentId: 'environment',
      principalId: 'principal',
      tenantId: 'tenant',
    } as unknown as Parameters<typeof provisionInventoryScope>[1],
    'ab'.repeat(32),
    provisioning,
  );
  assert.deepEqual(
    statements.map(
      (statement) =>
        /^SELECT (\S+?)\(/u.exec(statement.sql)?.[1] ??
        statement.sql.slice(0, 40),
    ),
    [
      'pg_advisory_lock',
      'SELECT contract_release_root FROM platfo',
      'platform.provision_inventory_scope',
      'pg_advisory_unlock',
    ],
  );
  assert.equal(
    statements[2]!.values[7],
    existingRoot,
    'an existing scope keeps its root',
  );
});

test('Purchase order binds the new field to both draft editors, Details and the governed write contracts', async () => {
  const fieldId = 'northstar.app:field.custom_purchase_order_person_ordering';
  const change = patch({
    kind: 'addField',
    entity: 'northstar.app:entity.purchase_order',
    field: { label: 'Person ordering', type: 'text' },
  });
  const result = await compileInSandbox(sandboxRequest([change]));
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? '' : result),
  );
  if (result.status !== 'compiled') return;
  const artifacts = result.steps[0]!.release.artifacts.map(
    (artifact) =>
      JSON.parse(
        Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString(
          'utf8',
        ),
      ) as {
        kind: string;
        surfaces?: CompiledSurfaceDefinition[];
        operations?: {
          operationId: string;
          inputContract: {
            fields: { fieldId: string; required: boolean }[];
            writableFieldIds: string[];
          };
        }[];
      },
  );
  const surfaces = artifacts.find(
    (a) => a.kind === 'surfaceManifestPayload',
  )!.surfaces!;
  for (const role of ['form', 'detail']) {
    const surface = surfaces.find((s) =>
      s.surfaceId.endsWith('.purchase_order_' + role),
    )!;
    assert.equal(
      surface.documentEditor!.headerFields.find((f) => f.fieldId === fieldId)
        ?.disclosure,
      'more',
      role,
    );
    assert.ok(surface.fieldIds.includes(fieldId), surface.surfaceId);
    if (role === 'detail') {
      const record = {
        archived: false,
        entityId: 'northstar.app:entity.purchase_order',
        recordId: 'existing',
        revision: 1,
        values: {},
      };
      const details = renderCompositionFields(surface, {
        fields: { record, cells: {} },
        fieldsFailed: false,
      });
      assert.match(details, /<dt>Person ordering<\/dt><dd>—<\/dd>/u);
      assert.equal(
        surface.composition!.fields.find((f) => f.field === fieldId)?.label,
        'Person ordering',
      );
    }
  }
  const ops = artifacts.find(
    (a) => a.kind === 'operationCatalogPayload',
  )!.operations!;
  assert.deepEqual(
    ops
      .filter((op) => op.inputContract.writableFieldIds.includes(fieldId))
      .map((op) => op.operationId)
      .sort(),
    [
      'northstar.app:operation.purchase_order_create',
      'northstar.app:operation.purchase_order_update',
    ],
  );
  for (const intent of ['create', 'update']) {
    const op = ops.find((o) =>
      o.operationId.endsWith('.purchase_order_' + intent),
    )!;
    assert.ok(op.inputContract.writableFieldIds.includes(fieldId));
    assert.equal(
      op.inputContract.fields.find((f) => f.fieldId === fieldId)?.required,
      false,
    );
  }
});

test('every offered record type exposes its field in layout choices, on the form and on the page', () => {
  for (const local of [
    'purchase_order',
    'sales_order',
    'item',
    'party',
    'location',
    'custom_equipment',
  ]) {
    const fieldId = `northstar.app:field.${local.startsWith('custom_') ? local : 'custom_' + local}_buyer_note`;
    const surface = (role: string) =>
      'northstar.app:surface.' + local + '_' + role;
    const changes = [
      ...(local === 'custom_equipment' ? [equipment] : []),
      patch({
        kind: 'addField',
        entity: 'northstar.app:entity.' + local,
        field: { label: 'Buyer note', type: 'text' },
      }),
    ];
    const model = (extra: CustomizationPatch[] = []) => {
      const result = applyCustomizationPatches(authored, [
        ...changes,
        ...extra,
      ]);
      assert.equal(result.status, 'applied');

      const normalized = normalizeApplicationPackage(result.authored);
      return normalized as unknown as Parameters<
        typeof customizationTargets
      >[0];
    };
    const original = model();
    const choices = customizationTargets(original);
    const listChoice = choices.lists
      .find((l) => l.surfaceId === surface('list'))
      ?.columns.find((c) => c.fieldId === fieldId);
    assert.ok(listChoice, local);
    if (local !== 'custom_equipment') assert.equal(listChoice.hidden, true);
    assert.equal(
      choices.forms
        ?.find((f) => f.surfaceId === surface('form'))
        ?.fields.find((f) => f.fieldId === fieldId)?.upFront,
      local === 'custom_equipment',
    );
    const record = original.surfaces.find(
      (s) => s.surfaceId === surface('detail'),
    )!;
    const get = original.queries.find(
      (q) => q.queryId === (record.dataSource as { targetId: string }).targetId,
    )!;
    assert.ok(
      (get.selections as { field: { targetId: string } }[]).some(
        (s) => s.field.targetId === fieldId,
      ),
      local,
    );
    if (record.composition)
      assert.ok(
        (record.composition as { fields: { field: string }[] }).fields.some(
          (f) => f.field === fieldId,
        ),
        local,
      );
    const arranged = customizationTargets(
      model([
        patch({
          kind: 'arrangeLayout',
          surface: surface('form'),
          upFront: [fieldId],
        }),
        patch({
          kind: 'arrangeLayout',
          surface: surface('list'),
          order: [fieldId],
        }),
      ]),
    );
    assert.deepEqual(
      arranged.lists.find((l) => l.surfaceId === surface('list'))?.columns[0],
      { fieldId, label: 'Buyer note' },
    );
    assert.equal(
      arranged.forms
        ?.find((f) => f.surfaceId === surface('form'))
        ?.fields.find((f) => f.fieldId === fieldId)?.upFront,
      true,
    );
  }
});

test('arranging a list can add any field of its entity and refuses a field of another entity', async () => {
  const fieldId = 'northstar.app:field.item_standard_cost_usd';
  const surfaceId = 'northstar.app:surface.item_list';
  const targets = customizationTargets(
    normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof customizationTargets
    >[0],
  );
  assert.deepEqual(
    targets.lists
      .find((list) => list.surfaceId === surfaceId)
      ?.columns.find((column) => column.fieldId === fieldId),
    { fieldId, label: 'Standard cost (USD)', hidden: true },
  );
  const arrangement = patch({
    kind: 'arrangeLayout',
    surface: surfaceId,
    order: [fieldId],
  });
  const result = await compileInSandbox(sandboxRequest([arrangement]));
  assert.equal(result.status, 'compiled', JSON.stringify(result));
  if (result.status !== 'compiled') return;
  assert.match(result.steps[0]!.rendered.text, /Standard cost \(USD\)/u);

  const base = structuredClone(authored);
  const queries = base.queries as {
    queryId: string;
    selections: { field: { targetId: string } }[];
  }[];
  const query = queries.find(
    (q) => q.queryId === 'northstar.app:query.item_list',
  )!;
  query.selections = query.selections.filter(
    (s) => s.field.targetId !== fieldId,
  );
  const applied = applyCustomizationPatches(base, [arrangement]);
  assert.equal(applied.status, 'applied');
  if (applied.status !== 'applied') return;
  const normalized = normalizeApplicationPackage(applied.authored);
  assert.ok(
    normalized.queries
      .find((q) => q.queryId === query.queryId)!
      .selections.some((s) => s.field.targetId === fieldId),
  );
  const refused = applyCustomizationPatches(authored, [
    patch({
      kind: 'arrangeLayout',
      surface: surfaceId,
      order: ['northstar.app:field.party_credit_limit'],
    }),
  ]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    refused.status === 'refused' && refused.code,
    'CUSTOMIZE_FIELD_NOT_ON_LIST',
  );
});

test('a generic Party list can be arranged through the same declared list runtime', () => {
  const surfaceId = 'northstar.app:surface.party_list';
  assert.ok(
    customizationTargets(
      normalizeApplicationPackage(authored) as unknown as Parameters<
        typeof customizationTargets
      >[0],
    ).lists.some((list) => list.surfaceId === surfaceId),
  );
  const result = applyCustomizationPatches(authored, [
    patch({
      kind: 'arrangeLayout',
      surface: surfaceId,
      order: ['northstar.app:field.party_credit_limit'],
    }),
  ]);
  assert.equal(result.status, 'applied');
  if (result.status !== 'applied') return;
  const model = normalizeApplicationPackage(result.authored);
  const surface = model.surfaces.find((s) => s.surfaceId === surfaceId)!;
  assert.equal(
    'list' in surface && (surface.list as SurfaceList).columns[0]?.field,
    'northstar.app:field.party_credit_limit',
  );
});

test('permission narrowing compiles an exact active action on one role', async () => {
  const action = 'northstar.app:operation.purchase_order_close';
  const restriction = patch({
    kind: 'narrowPermission',
    roleKey: 'local-demo-full-release',
    target: { kind: 'operation', id: action },
  });
  assert.equal(
    applyCustomizationPatches(authored, [restriction, restriction]).status,
    'refused',
  );
  assert.equal(
    applyCustomizationPatches(authored, [
      patch({
        kind: 'narrowPermission',
        roleKey: 'local-demo-full-release',
        target: {
          kind: 'operation',
          id: 'northstar.app:operation.nonexistent',
        },
      }),
    ]).status,
    'refused',
  );
  const exactKey = ' local-demo-full-release ';
  const spacedRole = parseCustomizationPatch({
    kind: 'narrowPermission',
    roleKey: exactKey,
    target: { kind: 'operation', id: action },
  });
  assert.ok(
    spacedRole.status === 'parsed' &&
      spacedRole.patch.kind === 'narrowPermission',
  );
  assert.equal(spacedRole.patch.roleKey, exactKey);
  const removal = patch({
    kind: 'unNarrowPermission',
    roleKey: 'local-demo-full-release',
    target: { kind: 'operation', id: action },
  });
  assert.equal(
    applyCustomizationPatches(authored, [removal]).status,
    'refused',
  );
  const restored = applyCustomizationPatches(authored, [restriction, removal]);
  assert.equal(restored.status, 'applied');
  assert.ok(
    restored.status === 'applied' &&
      !('operationRoleNarrowings' in restored.authored),
  );
  assert.throws(
    () =>
      normalizeApplicationPackage({
        ...authored,
        operationRoleNarrowings: [
          {
            operationId: 'northstar.app:operation.customize_approve',
            roleKey: 'local-demo-full-release',
          },
        ],
      }),
    (error: unknown) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some(
        ({ code, path }) =>
          code === 'CANON_SCHEMA_INVALID' &&
          path === '$.operationRoleNarrowings[0].operationId',
      ),
  );
  const compiled = await compileInSandbox(sandboxRequest([restriction]));
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const step = compiled.steps[0]!;
  assert.match(
    step.rendered.text,
    /Role "local-demo-full-release" can no longer grant access/u,
  );
  const release = parseSerializedRelease(step.release);
  const catalog = release.compiled.bundle.releaseManifest.projections.find(
    (projection) =>
      projection.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!;
  // The narrowing reader is 2; the composed base also carries Books'
  // document-posting block (DOCUMENT-POSTING) and the purchase order's
  // declared staged amendment (X30, X9), whose reader tops the ladder.
  assert.ok(
    DOCUMENT_POSTING_OPERATION_READER < STAGED_CHANGE_WRITER_OPERATION_READER,
  );
  assert.equal(
    catalog.requiredRuntimeCapability.minimumVersion,
    STAGED_CHANGE_WRITER_OPERATION_READER,
  );
  assert.equal(
    unsupportedRuntimeCapability(
      catalog.familyId,
      catalog.requiredRuntimeCapability,
    ),
    null,
  );
  assert.deepEqual(
    JSON.parse(Buffer.from(release.normalizedDefinitionBytes).toString('utf8'))
      .operationRoleNarrowings,
    [{ operationId: action, roleKey: 'local-demo-full-release' }],
  );
});

test('Today compiles only declared numeric measures of a direct List', async () => {
  const card = {
    kind: 'addMetricCard',
    surface: 'northstar.app:surface.item_list',
    label: 'Catalog prices in CAD',
    sumField: 'northstar.app:field.item_price_cad',
  };
  const compiled = await compileInSandbox(
    surfaceCompatibilityRequest([patch(card)]),
  );
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
  assert.match(compiled.steps[0]!.rendered.text, /sums Price \(CAD\) in/u);
  const { projections } = parseSerializedRelease(compiled.steps[0]!.release)
    .compiled.bundle.releaseManifest;
  for (const [family, floor] of [
    [PROJECTION_FAMILY_IDS.surfaceManifest, 25],
    [PROJECTION_FAMILY_IDS.agentDiscovery, 4],
    [PROJECTION_FAMILY_IDS.queryCatalog, 3],
  ] as const) {
    const requirement = projections.find(
      (projection) => projection.familyId === family,
    )!.requiredRuntimeCapability;
    assert.equal(requirement.minimumVersion, floor);
    assert.equal(unsupportedRuntimeCapability(family, requirement), null);
  }
  const invalidCard = patch({
    ...card,
    sumField: 'northstar.app:field.item_name',
  });
  const rejected = applyCustomizationPatches(authored, [invalidCard]);
  assert.equal(rejected.status, 'refused');
  const malformed = structuredClone(authored);
  const query = (malformed.queries as Record<string, unknown>[]).find(
    (query) => query.queryId === 'northstar.app:query.item_list',
  )!;
  query.listSumFields = ['northstar.app:field.item_name'];
  assert.throws(
    () => normalizeApplicationPackage(malformed),
    /CANON_LIST_SUM_FIELD_INVALID/u,
  );
});

test('a saved Location view compiles its own columns, sort and declared filter', async () => {
  const baseView = {
    kind: 'saveListView',
    surface: 'northstar.app:surface.location_list',
    label: 'Warehouses',
    columns: [
      'northstar.app:list_column.location_list_name',
      'northstar.app:list_column.location_list_code',
    ],
    sort: [
      {
        column: 'northstar.app:list_column.location_list_name',
        direction: 'descending',
      },
    ],
    filters: [
      {
        field: 'northstar.app:field.location_type',
        value: 'northstar.app:option.warehouse',
      },
    ],
  };
  const saved = patch(baseView);
  const compiled = await compileInSandbox(surfaceCompatibilityRequest([saved]));
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
  const { projections } = parseSerializedRelease(compiled.steps[0]!.release)
    .compiled.bundle.releaseManifest;
  for (const [familyId, version] of [
    [PROJECTION_FAMILY_IDS.surfaceManifest, 24],
    [PROJECTION_FAMILY_IDS.agentDiscovery, 3],
  ] as const) {
    const requirement = projections.find(
      (projection) => projection.familyId === familyId,
    )!.requiredRuntimeCapability;
    assert.equal(requirement.minimumVersion, version);
    assert.equal(unsupportedRuntimeCapability(familyId, requirement), null);
    assert.match(
      unsupportedRuntimeCapability(familyId, requirement, {
        [familyId]: {
          capabilityId: requirement.capabilityId,
          maximumSupportedVersion: version - 1,
        },
      }) ?? '',
      /requires version/u,
    );
  }
  assert.match(
    compiled.steps[0]!.rendered.text,
    /Columns in order: Name, Code\./u,
  );
  assert.match(
    compiled.steps[0]!.rendered.text,
    /Filter: Type is Warehouse\./u,
  );

  const result = applyCustomizationPatches(authored, [saved]);
  assert.equal(result.status, 'applied');
  const normalized = normalizeApplicationPackage(result.authored);
  const surface = normalized.surfaces.find(
    (s) => s.surfaceId === baseView.surface,
  )!;
  const list = ('list' in surface && surface.list) as SurfaceList;
  assert.deepEqual(
    list.views.map((view) => view.label),
    ['All', 'Warehouses'],
  );
  assert.deepEqual(list.views[1]?.layout?.columns, baseView.columns);
  assert.deepEqual(list.views[1]?.layout?.sort, [
    { columnId: baseView.sort[0]!.column, direction: 'descending' },
  ]);
  const all = list.views[0]!;
  const warehouses = list.views[1]!;
  const filterId = list.filters.find(
    (filter) => filter.field === baseView.filters[0]!.field,
  )!.filterId;
  const url = new URL('http://local/');
  url.searchParams.set('view', warehouses.viewId);
  url.searchParams.set(filterId, 'northstar.app:option.store');
  const state = readDeclaredListState(list, url);
  const queryId = 'northstar.app:query.location_list';
  const read = {
    mode: 'page' as const,
    now: new Date('2026-11-18T00:00:00Z'),
    queryId,
    scopeArguments: {},
  };
  const limits = { declaredParameterIds: [], maximumResultCount: 100, queryId };
  const selected = parseSharedListArguments(
    declaredListArguments(list, state, read),
    limits,
  )!;
  assert.deepEqual(selected.fieldFilters, [
    { fieldId: baseView.filters[0]!.field, value: baseView.filters[0]!.value },
  ]);
  assert.deepEqual(selected.sort, [
    { fieldId: 'northstar.app:field.location_name', direction: 'descending' },
  ]);
  assert.deepEqual(declaredViewFilters(list, state, all), [
    {
      fieldId: baseView.filters[0]!.field,
      value: 'northstar.app:option.store',
    },
  ]);
  assert.equal(
    declaredListCsv(
      list,
      [
        {
          archived: false,
          entityId: 'northstar.app:entity.location',
          recordId: 'location',
          revision: 1,
          values: {
            'northstar.app:field.location_name': 'Main warehouse',
            'northstar.app:field.location_code': 'W-1',
            [baseView.filters[0]!.field]: baseView.filters[0]!.value,
          },
        },
      ],
      (_record, _field, value) => String(value),
      warehouses.viewId,
    ),
    '\uFEFFName,Code\r\nMain warehouse,W-1\r\n',
  );
  assert.throws(
    () =>
      authorizeSharedListFields(
        {
          ...selected,
          sort: [],
          viewCounts: [
            { viewId: warehouses.viewId, filters: selected.fieldFilters! },
          ],
        },
        { selectedFieldIds: new Set() },
      ),
    /list query selects/u,
  );

  const refused = await compileInSandbox(
    surfaceCompatibilityRequest([
      patch({
        ...baseView,
        filters: [
          { ...baseView.filters[0], value: 'northstar.app:option.invalid' },
        ],
      }),
    ]),
  );
  assert.equal(refused.status, 'refused');
  assert.equal(refused.code, 'CUSTOMIZE_LIST_VIEW_INVALID');

  const invalidLayout = structuredClone(result.authored);
  const edited = (
    invalidLayout.surfaces as { surfaceId: string; list?: SurfaceList }[]
  ).find((s) => s.surfaceId === baseView.surface)!;
  edited.list!.views[1]!.layout!.columns.splice(1, 1);
  assert.throws(
    () => normalizeApplicationPackage(invalidLayout),
    (error) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some((entry) => entry.rule.includes('keeps its title')),
  );
});

test('the adopted form language accepts an optional field under More details and refuses a required or unrelated field there', () => {
  const candidate = structuredClone(authored);
  const party = (
    candidate.surfaces as { surfaceId: string; form?: unknown }[]
  ).find((s) => s.surfaceId.endsWith('.party_form'))!;
  const field = {
    fieldId: 'northstar.app:field.party_contact_summary',
    label: 'Contact',
    disclosure: 'more',
  };
  party.form = { kind: 'surfaceForm', schemaVersion: 'v6', fields: [field] };
  assert.doesNotThrow(() => normalizeApplicationPackage(candidate));
  const po = (
    candidate.surfaces as {
      surfaceId: string;
      composition?: { fields: Record<string, unknown>[] };
    }[]
  ).find((s) => s.surfaceId.endsWith('.purchase_order_detail'))!;
  const column = po.composition!.fields[0]!;
  column.showWhenEmpty = true;
  assert.doesNotThrow(() => normalizeApplicationPackage(candidate));
  column.showWhenEmpty = false;
  assert.throws(() => normalizeApplicationPackage(candidate));
  delete column.showWhenEmpty;
  field.fieldId = 'northstar.app:field.party_name';
  assert.throws(
    () => normalizeApplicationPackage(candidate),
    (err: unknown) =>
      JSON.stringify(err).includes('required field cannot wait'),
  );
  field.fieldId = 'northstar.app:field.location_name';
  assert.throws(
    () => normalizeApplicationPackage(candidate),
    (err: unknown) => JSON.stringify(err).includes('visible selected field'),
  );
});

test('an owner can publish screens for a previously live query-only field while keeping its original column', () => {
  const change = patch({
    kind: 'addField',
    entity: 'northstar.app:entity.purchase_order',
    field: { label: 'Person ordering', type: 'text' },
  });
  assert.equal(change.kind, 'addField');
  const old = { ...change, legacy: true as const };
  const form = (chain: CustomizationPatch[]) => {
    const result = applyCustomizationPatches(authored, chain);
    assert.equal(result.status, 'applied');
    const normalized = normalizeApplicationPackage(result.authored);
    return normalized as unknown as Parameters<typeof customizationTargets>[0];
  };
  assert.equal(customizationTargets(form([old])).forms?.length, 0);
  const live = form([old, change]);
  assert.equal(
    live.fields.filter(
      (field) =>
        field.fieldId ===
        'northstar.app:field.custom_purchase_order_person_ordering',
    ).length,
    1,
  );
  assert.equal(customizationTargets(live).forms?.length, 1);
  assert.equal(
    applyCustomizationPatches(authored, [old, change, change]).status,
    'refused',
  );
});

test('upgrade diagnostics name the missing tenant target and the new first-party base deterministically', async () => {
  const base = structuredClone(authored);
  const surface = 'northstar.app:surface.item_list';
  base.surfaces = (base.surfaces as { surfaceId: string }[]).filter(
    (entry) => entry.surfaceId !== surface,
  );
  const request = {
    acknowledgement,
    base,
    chain: [
      patch({
        kind: 'arrangeLayout',
        surface,
        relabel: [
          { field: 'northstar.app:field.item_name', label: 'Warehouse name' },
        ],
      }),
    ],
    tip: serializeRelease(tip),
    upgradeBaseRoot: tip.compiled.releaseRoot,
  };
  const first = await compileInSandbox(request);
  const second = await compileInSandbox(request);
  assert.deepEqual(first, second);
  assert.equal(first.status, 'rejected');
  assert.ok(first.status === 'rejected');
  assert.equal(first.code, 'RETIRED_TARGET');
  assert.match(JSON.stringify(first.diagnostics), /RETIRED_TARGET.*item_list/u);
});

test('an upgrade compiles field, layout and metric intent as one transition from the prior live tenant release', async () => {
  const chain = [
    patch({
      kind: 'addField',
      entity: 'northstar.app:entity.item',
      screens: 'record',
      field: { label: 'Shelf code', type: 'text' },
    }),
    patch({
      kind: 'arrangeLayout',
      surface: 'northstar.app:surface.item_list',
      relabel: [
        { field: 'northstar.app:field.item_name', label: 'Warehouse name' },
      ],
    }),
    patch({
      kind: 'addMetricCard',
      surface: 'northstar.app:surface.item_list',
      label: 'Catalog prices in CAD',
      sumField: 'northstar.app:field.item_price_cad',
    }),
  ];
  const original = await compileInSandbox(sandboxRequest(chain));
  assert.ok(original.status === 'compiled');
  const source = original.steps.at(-1)!.release;
  const base = structuredClone(authored);
  (base.fields as { fieldId: string; label: string }[]).find(
    (field) => field.fieldId === 'northstar.app:field.item_sku',
  )!.label = 'Stock number';
  const normalized = normalizeApplicationPackage(base);
  const normalizedDefinitionBytes = new TextEncoder().encode(
    canonicalize(normalized),
  );
  const compiled = compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(tip.compiled),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    acknowledgement,
  );
  assert.ok(compiled.status === 'compiled');
  const replay = await compileInSandbox({
    acknowledgement,
    base,
    chain,
    tip: source,
    upgradeBaseRoot: compiled.releaseRoot,
  });
  assert.ok(replay.status === 'compiled', JSON.stringify(replay));
  assert.equal(replay.steps.length, 1);
  assert.equal(replay.steps[0]!.diff.fromManifestRoot, source.releaseRoot);
  const next = JSON.parse(
    Buffer.from(
      replay.steps[0]!.release.normalizedDefinitionBytesBase64,
      'base64',
    ).toString('utf8'),
  ) as {
    fields: { label: string }[];
    surfaces: {
      surfaceId: string;
      list?: { columns: { label: string }[] };
      launcher?: { metrics?: { label: string; sumField: string }[] };
    }[];
  };
  assert.ok(next.fields.some((field) => field.label === 'Stock number'));
  assert.ok(next.fields.some((field) => field.label === 'Shelf code'));
  assert.ok(
    next.surfaces
      .find(
        (surface) => surface.surfaceId === 'northstar.app:surface.item_list',
      )
      ?.list?.columns.some((column) => column.label === 'Warehouse name'),
  );
  const card = next.surfaces.find(
    (surface) => surface.surfaceId === 'northstar.app:surface.inventory_today',
  )?.launcher?.metrics?.[0];
  assert.equal(card?.label, 'Catalog prices in CAD');
  assert.equal(card?.sumField, 'northstar.app:field.item_price_cad');
});

test('a whole-package upgrade rejection keeps the compiler subject without attributing a patch', async () => {
  const request = sandboxRequest([
    patch({
      kind: 'arrangeLayout',
      surface: 'northstar.app:surface.item_list',
      relabel: [
        {
          field: 'northstar.app:field.item_name',
          label: 'Private tenant heading',
        },
      ],
    }),
  ]);
  // BATCH-301: a right that no design declares is cut from the list before it
  // is compiled; one that is declared and stands on no list is refused.
  const [{ permissionId }, ...others] = acknowledgement.evaluatorBindings! as [
    { permissionId: string },
    ...NonNullable<typeof acknowledgement.evaluatorBindings>,
  ];
  const response = await compileInSandbox({
    ...request,
    upgradeBaseRoot: tip.compiled.releaseRoot,
    acknowledgement: { ...acknowledgement, evaluatorBindings: others },
  });
  assert.ok(response.status === 'rejected', JSON.stringify(response));
  assert.equal('patchIndex' in response, false);
  const diagnostics = response.diagnostics as {
    subject?: string;
    tenantPatch?: unknown;
    patchIndex?: number;
  }[];
  assert.ok(
    diagnostics.some((d) => d.subject === permissionId),
    JSON.stringify(diagnostics),
  );
  assert.ok(
    diagnostics.every((d) => !('tenantPatch' in d) && !('patchIndex' in d)),
  );
});

test('a field-only chain reproduces with historical bindings and upgrades onto an added permission', async () => {
  const request = sandboxRequest([
    patch({
      kind: 'addField',
      entity: 'northstar.app:entity.item',
      field: { label: 'Shelf code', type: 'text' },
      screens: 'record',
    }),
  ]);
  const old = await compileInSandbox(request);
  assert.ok(old.status === 'compiled');
  const base = structuredClone(authored);
  const permissions = base.permissions as { permissionId: string }[];
  const permission = {
    ...permissions.find(
      (p) =>
        p.permissionId === acknowledgement.evaluatorBindings![0]!.permissionId,
    )!,
    permissionId: 'northstar.app:permission.future_create',
  };
  permissions.push(permission);
  const additional = {
    ...acknowledgement.evaluatorBindings![0]!,
    permissionId: permission.permissionId,
  };
  const obsolete = {
    ...permission,
    permissionId: 'northstar.app:permission.unbound_legacy',
  };
  permissions.push(obsolete);
  const nextAcknowledgement = {
    ...acknowledgement,
    entries: [
      ...acknowledgement.entries,
      { permissionId: obsolete.permissionId, resource: additional.resource },
    ],
    evaluatorBindings: [
      ...(acknowledgement.evaluatorBindings ?? []),
      additional,
    ],
  };
  const history = await compileInSandbox({
    ...request,
    acknowledgement: nextAcknowledgement,
    historical: true,
  });
  assert.ok(
    history.status === 'compiled',
    JSON.stringify(history.status !== 'compiled' && history.diagnostics),
  );
  assert.equal(
    history.steps[0]!.release.releaseRoot,
    old.steps[0]!.release.releaseRoot,
  );
  const upgraded = await compileInSandbox({
    ...request,
    base,
    acknowledgement: nextAcknowledgement,
    tip: history.steps[0]!.release,
    upgradeBaseRoot: tip.compiled.releaseRoot,
  });
  assert.ok(
    upgraded.status === 'compiled',
    JSON.stringify(upgraded.status !== 'compiled' && upgraded.diagnostics),
  );
  const reproduced = await compileInSandbox({
    ...request,
    base,
    acknowledgement,
    stepAcknowledgements: [nextAcknowledgement],
    tip: history.steps[0]!.release,
    upgradeBaseRoot: tip.compiled.releaseRoot,
  });
  assert.ok(
    reproduced.status === 'compiled',
    'removed permissions require their recorded acknowledgement and evaluator binding',
  );
  assert.equal(
    reproduced.steps[0]!.release.releaseRoot,
    upgraded.steps[0]!.release.releaseRoot,
  );
});

test('layout inventory derives stable slots on existing first-party and tenant releases', () => {
  const original = canonicalize(authored);
  const base = normalizeApplicationPackage(authored);
  assert.equal(
    canonicalize(base),
    new TextDecoder().decode(tip.normalizedDefinitionBytes),
  );
  const layouts = customizationTargets(base).layouts;
  assert.ok(layouts?.length);
  const order = layouts.filter((t) =>
    t.body.surfaceId.endsWith('purchase_order_form'),
  );
  assert.deepEqual(
    order.map((t) => t.body.mode),
    ['create', 'edit'],
  );
  assert.ok(
    order.every((t) =>
      t.body.sections[0]!.fields.some(
        (f) =>
          f.id.endsWith('supplier_party_id') &&
          f.required &&
          f.tier === 'always',
      ),
    ),
  );
  assert.ok(!layouts.some((t) => t.body.surfaceId.includes('_line_form')));
  // RECORD-PARTS-1: a goods receipt takes parts of what the system knows; its
  // fields are still nobody's to arrange, and its form is not offered at all.
  assert.deepEqual(
    layouts
      .filter((t) => t.body.surfaceId.includes('goods_receipt'))
      .map((t) => [t.body.mode, t.closed]),
    [
      ['detail', true],
      ['detail', true],
    ],
  );
  const renamed = structuredClone(authored);
  const surface = (renamed.surfaces as Record<string, unknown>[]).find(
    (s) => s.surfaceId === order[0]!.body.surfaceId,
  )!;
  surface.label = 'Buy';
  const renamedLayouts = customizationTargets(
    normalizeApplicationPackage(renamed),
  ).layouts!;
  assert.deepEqual(
    renamedLayouts.find(
      (t) => t.body.surfaceId === surface.surfaceId && t.body.mode === 'create',
    )!.body,
    order[0]!.body,
  );
  const tenant = applyCustomizationPatches(authored, [equipment]);
  assert.equal(tenant.status, 'applied');
  if (tenant.status !== 'applied') return;
  const definition = normalizeApplicationPackage(tenant.authored);
  const tenantLayouts = customizationTargets(definition).layouts!.filter((t) =>
    t.body.surfaceId.includes('custom_equipment'),
  );
  assert.deepEqual(tenantLayouts.map((t) => t.body.mode).sort(), [
    'create',
    'detail',
    'edit',
  ]);
  assert.ok(definition.surfaces.every((s) => !('layouts' in s)));
  assert.equal(canonicalize(authored), original);
});

test('layout revision replays an ordered first revision, binds each member and refuses a second layout writer', async () => {
  const mod = await import('../../packages/customization/src/index.js');
  const entity = 'northstar.app:entity.purchase_order';
  const surface = 'northstar.app:surface.purchase_order_form';
  const custom = 'northstar.app:field.custom_purchase_order_delivery_note';
  const add = patch({
    kind: 'addField',
    entity,
    field: { label: 'Delivery note', type: 'text' },
    screens: 'record',
  });
  const initial = applyCustomizationPatches(authored, [add]);
  assert.equal(initial.status, 'applied');
  if (initial.status !== 'applied') return;
  const addedId =
    (initial.authored.fields as { fieldId: string; label: string }[]).find(
      (f) => f.label === 'Delivery note',
    )?.fieldId ?? custom;
  const legacy = patch({ kind: 'arrangeLayout', surface, upFront: [addedId] });
  const prior = applyCustomizationPatches(authored, [add, legacy]);
  assert.equal(prior.status, 'applied');
  if (prior.status !== 'applied') return;
  const target = customizationTargets(
    normalizeApplicationPackage(prior.authored),
  ).layouts?.find(
    (t) => t.body.surfaceId === surface && t.body.mode === 'create',
  );
  assert.ok(target);
  const base = target.body.sections[0]!;
  assert.equal(base.fields.find((f) => f.id === addedId)?.tier, 'always');
  const supplier = base.fields.find((f) =>
    f.id.endsWith('_supplier_party_id'),
  )!;
  const section = 'tenant-section/3c02d328-d170-471c-923d-9606f802a5f9';
  const revision = mod.draftLayoutRevision(target, [
    {
      schemaVersion: 'v6',
      kind: 'createSection',
      id: section,
      parent: target.body.slotId,
      label: { schemaVersion: 'v6', text: 'Delivery' },
      position: { edge: 'first' },
    },
    {
      schemaVersion: 'v6',
      kind: 'move',
      id: supplier.id,
      parent: base.id,
      destination: section,
      position: { edge: 'last' },
    },
    {
      schemaVersion: 'v6',
      kind: 'move',
      id: addedId,
      parent: base.id,
      destination: section,
      position: { before: supplier.id },
    },
    {
      schemaVersion: 'v6',
      kind: 'rename',
      id: section,
      parent: target.body.slotId,
      label: { schemaVersion: 'v6', text: 'Shipping' },
    },
    {
      schemaVersion: 'v6',
      kind: 'rename',
      id: addedId,
      parent: section,
      label: { schemaVersion: 'v6', text: 'Instructions' },
    },
  ]);
  assert.equal(parseCustomizationPatch(revision).status, 'parsed');
  assert.equal(
    parseCustomizationPatch({
      ...revision,
      edits: [{ ...revision.edits[0], schemaVersion: 'v5' }],
    }).status,
    'invalid',
  );
  const chain = [add, legacy, revision];
  const applied = applyCustomizationPatches(authored, chain);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied),
  );
  if (applied.status !== 'applied') return;
  const effective = customizationTargets(
    normalizeApplicationPackage(applied.authored),
  ).layouts!.find(
    (t) => t.body.surfaceId === surface && t.body.mode === 'create',
  )!;
  assert.deepEqual(
    effective.body.sections[0]?.fields.map((f) => f.id),
    [addedId, supplier.id],
  );
  assert.equal(
    effective.body.sections[0]?.fields[1]?.binding,
    supplier.binding,
  );
  assert.equal(effective.body.sections[0]?.label.text, 'Shipping');
  assert.equal(effective.body.sections[0]?.id, section);
  assert.equal(
    applyCustomizationPatches(authored, [...chain, legacy]).status,
    'refused',
  );
  assert.equal(
    applyCustomizationPatches(authored, [...chain, revision]).status,
    'refused',
  );
  assert.equal(
    applyCustomizationPatches(authored, [
      add,
      legacy,
      { ...revision, resultLayoutDigest: 'a'.repeat(64) },
    ]).status,
    'refused',
  );
  assert.equal(
    applyCustomizationPatches(authored, [
      add,
      legacy,
      {
        ...revision,
        edits: [{ ...revision.edits[0]!, expected: 'a'.repeat(64) }],
      },
    ]).status,
    'refused',
  );
  const next = mod.layoutCommand(effective, {
    action: 'down',
    member: section,
  });
  assert.equal(next.predecessor, revision.revisionId);
  const compiled = await compileInSandbox({
    ...surfaceCompatibilityRequest(chain),
    startAt: 2,
  });
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
  assert.match(
    compiled.steps[0]!.rendered.text,
    /Previously [^\n]+\bVendor\b/u,
  );
  assert.match(compiled.steps[0]!.rendered.text, /Shipping \(Instructions, /u);
  const replay = await compileInSandbox({
    ...surfaceCompatibilityRequest(chain),
    startAt: 2,
  });
  assert.ok(replay.status === 'compiled');
  assert.equal(
    canonicalize(replay.steps[0]!.release),
    canonicalize(compiled.steps[0]!.release),
  );
  const release = parseSerializedRelease(compiled.steps[0]!.release);
  assert.equal(
    release.compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )?.requiredRuntimeCapability.minimumVersion,
    28,
  );
});

function purchaseOrderCreateLayout(source = authored) {
  return customizationTargets(
    normalizeApplicationPackage(source),
  ).layouts!.find(
    (t) =>
      t.body.surfaceId.endsWith(':surface.purchase_order_form') &&
      t.body.mode === 'create',
  )!;
}

test('an undeclared document editor input cannot move to Delivery', () => {
  const target = purchaseOrderCreateLayout();
  const section = target.body.sections[0]!;
  const field = section.fields.find(
    (f) => f.label.text === 'Supplier reference',
  )!;
  assert.equal(field.editorInput, false);
  const delivery = 'tenant-section/20730a1c-3a2f-4f69-b248-d1c3d1586098';
  const revision = draftLayoutRevision(target, [
    {
      schemaVersion: 'v6',
      kind: 'createSection',
      id: delivery,
      parent: target.body.slotId,
      label: { schemaVersion: 'v6', text: 'Delivery' },
      position: { edge: 'last' },
    },
    {
      schemaVersion: 'v6',
      kind: 'move',
      id: field.id,
      parent: section.id,
      destination: delivery,
      position: { edge: 'last' },
    },
  ]);
  const result = applyCustomizationPatches(authored, [revision]);
  assert.ok(
    result.status === 'refused',
    'Supplier reference has no document editor input',
  );
  assert.equal(result.code, 'CUSTOMIZE_LAYOUT_CONFLICT');
  assert.match(result.message, /Supplier reference.*document editor/u);
});

test('a reorder that only crosses More details cannot reach approval', () => {
  const target = purchaseOrderCreateLayout();
  const section = target.body.sections[0]!;
  const expected = section.fields.find(
    (f) => f.label.text === 'Expected date',
  )!;
  const currency = section.fields.find((f) => f.label.text === 'Currency')!;
  const revision = draftLayoutRevision(target, [
    {
      schemaVersion: 'v6',
      kind: 'move',
      id: expected.id,
      parent: section.id,
      destination: section.id,
      position: { after: currency.id },
    },
  ]);
  const result = applyCustomizationPatches(authored, [revision]);
  assert.ok(result.status === 'refused', 'the visible order has not changed');
  assert.equal(result.code, 'CUSTOMIZE_LAYOUT_CONFLICT');
  assert.match(result.message, /More details/u);
  const down = layoutCommand(target, { action: 'down', member: expected.id });
  const moved = applyCustomizationPatches(authored, [down]);
  assert.ok(moved.status === 'applied');
  const more = purchaseOrderCreateLayout(
    moved.authored,
  ).body.sections[0]!.fields.filter((f) => f.tier === 'progressive');
  assert.deepEqual(
    more.slice(0, 2).map((f) => f.label.text),
    ['Payment terms', 'Expected date'],
  );
});

test('adding a field before or after a layout keeps its bound placement and replays', async () => {
  const add = patch({
    kind: 'addField',
    entity: 'northstar.app:entity.purchase_order',
    field: { label: 'Dock note', type: 'text' },
    screens: 'record',
  });
  const added = applyCustomizationPatches(authored, [add]);
  assert.ok(added.status === 'applied');
  const targetWithField = purchaseOrderCreateLayout(added.authored);
  const fields = targetWithField.body.sections[0]!.fields;
  const i = fields.findIndex((f) => f.label.text === 'Dock note');
  assert.ok(i > 0);
  const predecessor = fields[i - 1]!;
  const delivery = 'tenant-section/20730a1c-3a2f-4f69-b248-d1c3d1586098';
  for (const addFirst of [false, true]) {
    const target = addFirst ? targetWithField : purchaseOrderCreateLayout();
    const section = target.body.sections[0]!;
    const revision = draftLayoutRevision(target, [
      {
        schemaVersion: 'v6',
        kind: 'createSection',
        id: delivery,
        parent: target.body.slotId,
        label: { schemaVersion: 'v6', text: 'Delivery' },
        position: { edge: 'last' },
      },
      {
        schemaVersion: 'v6',
        kind: 'move',
        id: predecessor.id,
        parent: section.id,
        destination: delivery,
        position: { edge: 'last' },
      },
    ]);
    const chain = addFirst ? [add, revision] : [revision, add];
    const result = applyCustomizationPatches(authored, chain);
    assert.ok(result.status === 'applied');
    const effective = purchaseOrderCreateLayout(result.authored);
    const placed = effective.body.sections.find((s) =>
      s.fields.some((f) => f.id === fields[i]!.id),
    )!;
    assert.equal(placed.id, addFirst ? section.id : delivery);
    if (!addFirst)
      assert.deepEqual(
        placed.fields.map((f) => f.id),
        [predecessor.id, fields[i]!.id],
      );
    assert.deepEqual(
      placed.fields.find((f) => f.id === fields[i]!.id),
      fields[i],
    );
    assert.equal(effective.predecessor, revision.revisionId);
    const successor = layoutCommand(effective, {
      action: 'rename',
      member: fields[i]!.id,
      label: 'Receiving note',
    });
    const compiled = await compileInSandbox({
      ...sandboxRequest([...chain, successor]),
      startAt: 2,
    });
    assert.ok(
      compiled.status === 'compiled',
      JSON.stringify(compiled.status === 'compiled' ? null : compiled),
    );
  }
});

test('detail layout moves whole protected blocks, preserves read-only bindings and refuses missing content or a false floor', async () => {
  const def = normalizeApplicationPackage(authored);
  const target = customizationTargets(def).layouts?.find((t) =>
    t.body.surfaceId.endsWith('purchase_order_detail'),
  );
  assert.ok(target);
  const { draftLayoutRevision } =
    await import('../../packages/customization/src/layout-revision.js');
  const { layoutDigest, layoutProblem } =
    await import('../../packages/canonical-model/src/layout.js');
  const { layoutBindingsProblem, layoutDeclarationProblem } =
    await import('../../packages/postgres-provider/src/layout-admission.js');
  const detail = target.body.sections[0]!,
    end = target.body.blocks.find((b) => b.kind === 'progression')!;
  const children = target.body.blocks.find((b) => b.kind === 'children')!;
  const revision = draftLayoutRevision(target, [
    {
      schemaVersion: 'v6',
      kind: 'move',
      id: end.id,
      parent: target.body.slotId,
      destination: target.body.slotId,
      position: { after: detail.id },
    },
  ]);
  const applied = applyCustomizationPatches(authored, [revision]);
  assert.ok(applied.status === 'applied');
  const source = applied.authored.surfaces as (Record<string, unknown> & {
    layouts?: SurfaceLayout[];
  })[];
  const surface = source.find((s) => s.surfaceId === revision.surface)!;
  const layout = surface.layouts![0]!;
  assert.deepEqual(layout.body.order, [children.id, detail.id, end.id]);
  assert.equal(layoutProblem(layout, target.body), null);
  const corrupt = structuredClone(layout);
  corrupt.body.order.splice(0, 1);
  corrupt.resultLayoutDigest = layoutDigest(corrupt.body);
  assert.match(layoutProblem(corrupt, target.body) ?? '', /protected block/u);
  const duplicate = structuredClone(layout);
  duplicate.body.sections[0]!.fields.push(
    duplicate.body.sections[0]!.fields[0]!,
  );
  duplicate.resultLayoutDigest = layoutDigest(duplicate.body);
  assert.match(layoutProblem(duplicate, target.body) ?? '', /one placement/u);
  const missing = structuredClone(layout);
  missing.body.sections[0]!.fields.shift();
  missing.resultLayoutDigest = layoutDigest(missing.body);
  assert.match(layoutProblem(missing, target.body) ?? '', /bound field/u);
  const manifest = {
    surfaces: [{ ...surface, dataSourceQueryId: 'detail-query' }],
  };
  const queries = { queries: [{ queryId: 'detail-query' }] };
  assert.equal(layoutDeclarationProblem(applied.authored, manifest, 28), null);
  assert.equal(layoutBindingsProblem(manifest, 28, {}, queries), null);
  assert.ok(layoutDeclarationProblem(applied.authored, manifest, 27));
  assert.ok(layoutDeclarationProblem(authored, manifest, 28));
  assert.ok(layoutDeclarationProblem(applied.authored, { surfaces: [] }, 28));
  assert.ok(layoutBindingsProblem(manifest, 27, {}, queries));
  assert.ok(layoutBindingsProblem(manifest, 28, {}, { queries: [] }));
  const unbound = {
    surfaces: [{ ...manifest.surfaces[0], composition: { fields: [] } }],
  };
  assert.match(
    layoutBindingsProblem(unbound, 28, {}, queries) ?? '',
    /bound read/u,
  );
  layout.placementRuleVersion = 1;
  assert.equal(layoutDeclarationProblem(applied.authored, manifest, 34), null);
  assert.equal(layoutBindingsProblem(manifest, 34, {}, queries), null);
  assert.match(
    layoutDeclarationProblem(applied.authored, manifest, 33) ?? '',
    /reader floor/u,
  );
  assert.match(
    layoutBindingsProblem(manifest, 33, {}, queries) ?? '',
    /reader floor/u,
  );
  const altered = structuredClone(layout);
  altered.body.sections[0]!.fields[0]!.binding = 'other-column';
  altered.resultLayoutDigest = layoutDigest(altered.body);
  assert.match(layoutProblem(altered, target.body) ?? '', /bound field/u);
});

test('tenant inspection edit sections share the extended header bindings and the higher reader floor', async () => {
  const { inspectionChange } =
    await import('../fixtures/inspection-customization.js');
  const change = patch(inspectionChange);
  const applied = applyCustomizationPatches(authored, [change]);
  assert.ok(applied.status === 'applied');
  const targets = customizationTargets(
    normalizeApplicationPackage(applied.authored),
  ).layouts;
  const edit = targets?.find(
    (t) =>
      t.body.surfaceId.endsWith('custom_goods_receipt_inspection_form') &&
      t.body.mode === 'edit',
  );
  assert.ok(edit);
  const create = targets!.find(
    (t) => t.body.surfaceId === edit.body.surfaceId && t.body.mode === 'create',
  )!;
  assert.ok(
    create.body.sections[0]!.fields.some(
      (f) => f.bindingType.startsWith('relation:') && f.editorInput,
    ),
  );
  assert.ok(
    !edit.body.sections[0]!.fields.some((f) =>
      f.bindingType.startsWith('relation:'),
    ),
  );
  const { layoutCommand } =
    await import('../../packages/customization/src/layout-revision.js');
  const revision = layoutCommand(edit, {
    action: 'rename',
    member: edit.body.sections[0]!.id,
    label: 'Inspection details',
  });
  const result = await compileInSandbox(
    surfaceCompatibilityRequest([change, revision]),
  );
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result),
  );
  const floor = (i: number) =>
    parseSerializedRelease(
      result.steps[i]!.release,
    ).compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.deepEqual([floor(0), floor(1)], [26, 28]);
});

test('composed detail keeps calculated display values readable and outside edit and create inputs', async () => {
  const record = 'northstar.app:surface.item_detail';
  const { calculatedDisplayDraft, layoutCommand } =
    await import('../../packages/customization/src/index.js');
  const { projectionPayload } = await import('../compiler/helpers.js');
  const target = customizationTargets(
    normalizeApplicationPackage(authored),
  ).calculatedDisplayTargets?.find((t) => t.recordSurfaceId === record);
  assert.ok(target);
  const patch = calculatedDisplayDraft(target, {
    label: 'Margin CAD',
    operator: 'subtract',
    leftFieldId: 'northstar.app:field.item_price_cad',
    rightFieldId: 'northstar.app:field.item_standard_cost_cad',
    listSurfaceId: 'northstar.app:surface.item_list',
  });
  const applied = applyCustomizationPatches(authored, [patch]);
  assert.ok(applied.status === 'applied');
  const normalized = normalizeApplicationPackage(applied.authored);
  const layouts = customizationTargets(normalized).layouts!;
  const detail = layouts.find(({ body }) => body.surfaceId === record)!;
  const section = detail.body.sections.find((s) =>
    s.fields.some((f) => f.id === patch.field.fieldId),
  )!;
  assert.ok(section, 'the calculated value has a stable detail placement');
  assert.ok(
    layouts
      .filter((l) => l.body.mode !== 'detail')
      .every((l) =>
        l.body.sections.every((s) =>
          s.fields.every((f) => f.id !== patch.field.fieldId),
        ),
      ),
  );
  const relabel = layoutCommand(detail, {
    action: 'rename',
    member: patch.field.fieldId,
    label: 'Margin shown',
  });
  const result = await compileInSandbox(
    surfaceCompatibilityRequest([patch, relabel]),
  );
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result),
  );
  const mixed = parseSerializedRelease(result.steps[1]!.release).compiled;
  const mixedRefs = mixed.bundle.releaseManifest.projections;
  assert.equal(
    mixedRefs.find((r) => r.familyId === PROJECTION_FAMILY_IDS.surfaceManifest)
      ?.requiredRuntimeCapability.minimumVersion,
    28,
  );
  assert.equal(
    mixedRefs.find((r) => r.familyId === PROJECTION_FAMILY_IDS.queryCatalog)
      ?.requiredRuntimeCapability.minimumVersion,
    4,
  );
  const mixedPage = projectionPayload<{
    surfaces: CompiledSurfaceDefinition[];
  }>(mixed, PROJECTION_FAMILY_IDS.surfaceManifest).surfaces.find(
    (s) => s.surfaceId === record,
  )!;
  const placed = mixedPage.layouts?.[0]?.body.sections
    .flatMap((s) => s.fields)
    .find((f) => f.id === patch.field.fieldId);
  assert.equal(placed?.label.text, 'Margin shown');
  assert.ok(
    mixedPage.composition?.fields.some(
      (c) => c.columnId === placed?.binding && c.field === patch.field.fieldId,
    ),
  );
});

test('record layout retains the file catalog and raises the Surface floor above attachments', async () => {
  const file = patch({
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    entityId: 'northstar.app:entity.item',
    fieldId: 'northstar.app:field.custom_item_evidence',
    label: 'Evidence',
    type: 'files',
    maxCount: 1,
    required: false,
    allowedCategoryIds: [],
  });
  const record = 'northstar.app:surface.item_detail';
  const withFile = applyCustomizationPatches(authored, [file]);
  assert.ok(withFile.status === 'applied');
  const target = customizationTargets(
    normalizeApplicationPackage(withFile.authored),
  ).layouts?.find(
    (t) => t.body.surfaceId === record && t.body.mode === 'detail',
  );
  assert.ok(target);
  const { layoutCommand } =
    await import('../../packages/customization/src/layout-revision.js');
  const layout = layoutCommand(target, {
    action: 'rename',
    member: target.body.sections[0]!.id,
    label: 'Item identification',
  });
  const result = await compileInSandbox(
    surfaceCompatibilityRequest([file, layout]),
  );
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result),
  );
  const { projectionPayload } = await import('../compiler/helpers.js');
  for (const [index, expected] of [27, 28].entries()) {
    const compiled: ReturnType<typeof parseSerializedRelease>['compiled'] =
      parseSerializedRelease(result.steps[index]!.release).compiled;
    const reference = compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    assert.equal(reference.requiredRuntimeCapability.minimumVersion, expected);
    const manifest = projectionPayload<{
      surfaces: CompiledSurfaceDefinition[];
      documentBindings: unknown;
    }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest);
    const files = projectionPayload<{
      fields: { fieldId: string }[];
      bindings: unknown;
    }>(compiled, PROJECTION_FAMILY_IDS.documents);
    assert.ok(
      files.fields.some(
        (f) => f.fieldId === 'northstar.app:field.custom_item_evidence',
      ),
    );
    assert.deepEqual(manifest.documentBindings, files.bindings);
    assert.equal(
      manifest.surfaces.find((s) => s.surfaceId === record)?.layouts?.[0]?.body
        .sections[0]?.label.text,
      index === 1 ? 'Item identification' : undefined,
    );
  }
});

test('addPopupActionRevision replay accepts a compatible base move and refuses a changed operation contract', async () => {
  const entryPopup = (base: Record<string, unknown>) => {
    const model = normalizeApplicationPackage(base);
    const targets = customizationTargets(
      model as unknown as Parameters<typeof customizationTargets>[0],
    );
    const option = targets.popupActions?.find(
      (o) => o.target.kind === 'operation' && o.label === 'Place order',
    );
    assert.ok(
      option,
      'The purchase-order Record declares an eligible Place order Task',
    );
    const revision = patch({
      kind: 'addPopupActionRevision',
      schemaVersion: 'v6',
      surface: option.surface,
      slot: option.slot,
      actionId: 'northstar.app:action.custom_place',
      revisionId: '342fb85d-3a18-49d8-820a-48b205338922',
      predecessor: null,
      status: 'active',
      label: { schemaVersion: 'v6', text: 'Send to vendor' },
      target: option.target,
      inputs: option.fields.map((f) => ({
        schemaVersion: 'v6',
        contractVersion: f.contractVersion,
        binding: f.id,
        source: { schemaVersion: 'v6', kind: 'userEntry' },
      })),
    });
    assert.ok(revision.kind === 'addPopupActionRevision');
    return { option, revision };
  };
  const { option, revision } = entryPopup(authored);
  const compiled = await compileInSandbox(sandboxRequest([revision]));
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const step = compiled.steps[0]!;
  const { projectionPayload } = await import('../compiler/helpers.js');
  const release = parseSerializedRelease(step.release);
  const { POPUP_READER } =
    await import('../../packages/canonical-model/src/popup-actions.js');
  const surface = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  // The first-party base already carries its own reader floor (REPORTS-1's
  // Invoice source binding), so a pop-up raises the floor to at least its rung.
  const surfaceFloorOf = (compiled: typeof release.compiled) =>
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(
    surface.requiredRuntimeCapability.minimumVersion,
    Math.max(surfaceFloorOf(tip.compiled), POPUP_READER),
  );
  // On a base below the pop-up rung the pop-up alone sets the floor.
  const oldSource = applicationBeforeStockCountWorkflow().authored;
  const older = await compileInSandbox(
    surfaceCompatibilityRequest([entryPopup(oldSource).revision]),
  );
  assert.ok(older.status === 'compiled', JSON.stringify(older));
  const olderBase = applicationBeforeStockCountWorkflow().release.application;
  assert.ok(
    surfaceFloorOf(parseSerializedRelease(olderBase).compiled) < POPUP_READER,
  );
  assert.equal(
    surfaceFloorOf(parseSerializedRelease(older.steps[0]!.release).compiled),
    POPUP_READER,
  );
  const manifest = projectionPayload(
    release.compiled,
    PROJECTION_FAMILY_IDS.surfaceManifest,
  ) as {
    surfaces: {
      surfaceId: string;
      popupActions?: CompiledPopup[];
    }[];
  };
  const button = manifest.surfaces.find((s) => s.surfaceId === option.surface)!
    .popupActions![0]!;
  const { popupDeclarationProblem, popupBindingsProblem } =
    await import('../../packages/postgres-provider/src/popup-admission.js');
  const operationCatalog = projectionPayload(
    release.compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queryCatalog = projectionPayload(
    release.compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  assert.equal(
    popupBindingsProblem(
      manifest,
      POPUP_READER,
      operationCatalog,
      queryCatalog,
    ),
    null,
  );
  assert.match(
    popupBindingsProblem(
      manifest,
      POPUP_READER - 1,
      operationCatalog,
      queryCatalog,
    ) ?? '',
    /floor/,
  );
  assert.match(
    popupBindingsProblem(
      manifest,
      POPUP_READER,
      { operations: [] },
      queryCatalog,
    ) ?? '',
    /bound operation/,
  );
  assert.match(
    popupDeclarationProblem(
      JSON.parse(new TextDecoder().decode(release.normalizedDefinitionBytes)),
      { surfaces: [] },
      POPUP_READER,
    ) ?? '',
    /floor/,
  );
  assert.deepEqual(button.task?.conditions, option.task?.conditions);
  assert.deepEqual(button.task?.steps, option.task?.steps);
  assert.equal(button.task?.description, option.task?.description);
  assert.match(step.rendered.text, /Send to vendor/u);
  assert.equal(
    applyCustomizationPatches(authored, [
      revision,
      { ...revision, revisionId: 'b90ad679-317a-4866-a8e8-7c70d82a2278' },
    ]).status,
    'refused',
  );
  const moved = structuredClone(authored);
  (moved.fields as { fieldId: string; label: string }[]).find((f) =>
    f.fieldId.endsWith('item_sku'),
  )!.label = 'Stock number';
  const replay = (base: typeof moved) =>
    compileInSandbox({
      ...sandboxRequest([revision]),
      base,
      tip: step.release,
      upgradeBaseRoot: tip.compiled.releaseRoot,
    });
  const compatible = await replay(moved);
  assert.ok(compatible.status === 'compiled', JSON.stringify(compatible));
  const recordPage = (
    moved.surfaces as {
      surfaceId: string;
      composition: SurfaceComposition;
    }[]
  ).find((s) => s.surfaceId === revision.surface)!;
  recordPage.composition.actions.find(
    (a) => a.actionId === option.task!.actionId,
  )!.inputs[0]!.required = true;
  assert.doesNotThrow(() => normalizeApplicationPackage(moved));
  const conflict = await replay(moved);
  assert.ok(
    conflict.status === 'rejected' && conflict.code === 'INCOMPATIBLE_TYPE',
    JSON.stringify(conflict),
  );
  assert.partialDeepStrictEqual(conflict.diagnostics?.[0], {
    subject: popupOperationId(revision),
    expected: revision.target.contractVersion,
    code: 'INCOMPATIBLE_TYPE',
  });
});

test('addAddressField and addMapPlacement replay on a compatible base and identify each conflicting change', async () => {
  const entity = 'northstar.app:entity.item';
  const surfaceId = 'northstar.app:surface.item_detail';
  const fieldId = 'northstar.app:field.custom_item_delivery_site';
  const compatibility = applicationBeforeStockCountWorkflow();
  const compatibilityTip = parseSerializedRelease(
    compatibility.release.application,
  ).compiled;
  const add = patch({
    kind: 'addAddressField',
    schemaVersion: 'v6',
    entity,
    fieldId,
    label: 'Delivery site',
    required: false,
  });
  const variant = (label: string, moveSection: boolean) => {
    const base = structuredClone(compatibility.authored);
    const sku = (base.fields as { fieldId: string; label: string }[]).find(
      (f) => f.fieldId === 'northstar.app:field.item_sku',
    )!;
    sku.label = label;
    const surface = (
      base.surfaces as {
        surfaceId: string;
        slots: { slot: string; slotId: string }[];
      }[]
    ).find((s) => s.surfaceId === surfaceId)!;
    const section = surface.slots.find((s) => s.slot === 'sections')!;
    if (moveSection)
      section.slotId = 'northstar.app:slot.item_detail_delivery_sections';
    const normalized = normalizeApplicationPackage(base);
    const result = compileApplicationRelease(
      {
        kind: 'compilerInput',
        dependencies: [],
        limits: { ...DEFAULT_COMPILER_LIMITS },
        expectedActiveRelease: expectedActiveReleaseFrom(compatibilityTip),
        normalizedDefinitionBytes: new TextEncoder().encode(
          canonicalize(normalized),
        ),
        profile: {
          ...MODULE_COMPILER_PROFILE,
          languageVersion: normalized.languageVersion,
          normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
      },
      acknowledgementForBase(compatibility.authored),
    );
    assert.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
    return {
      base,
      root: result.releaseRoot,
      sectionId: [surfaceId, 'detail', section.slotId, 'details'].join('/'),
    };
  };
  const compatible = variant('Stock number', false);
  const map = patch({
    kind: 'addMapPlacement',
    schemaVersion: 'v6',
    placementId: 'northstar.app:placement.custom_delivery_map',
    surfaceId,
    sectionId: compatible.sectionId,
    fieldId,
  });
  const chain = [add, map];
  const original = await compileInSandbox(surfaceCompatibilityRequest(chain));
  assert.ok(original.status === 'compiled', JSON.stringify(original));
  const family = PROJECTION_FAMILY_IDS.surfaceManifest;
  const floors = original.steps.map(({ release }) => {
    const manifest =
      parseSerializedRelease(release).compiled.bundle.releaseManifest;
    const requirement = manifest.projections.find(
      (p) => p.familyId === family,
    )!.requiredRuntimeCapability;
    assert.equal(unsupportedRuntimeCapability(family, requirement), null);
    assert.match(
      unsupportedRuntimeCapability(family, requirement, {
        [family]: {
          capabilityId: requirement.capabilityId,
          maximumSupportedVersion: requirement.minimumVersion - 1,
        },
      }) ?? '',
      /requires version/u,
    );
    return requirement.minimumVersion;
  });
  assert.deepEqual(floors, [31, 32]);
  const source = original.steps.at(-1)!.release;
  const replay = (next: typeof compatible) =>
    compileInSandbox({
      acknowledgement: acknowledgementForBase(compatibility.authored),
      base: next.base,
      chain,
      tip: source,
      upgradeBaseRoot: next.root,
    });
  const moved = await replay(compatible);
  assert.ok(moved.status === 'compiled', JSON.stringify(moved));
  assert.equal(moved.steps[0]?.diff.fromManifestRoot, source.releaseRoot);
  const data = JSON.parse(
    Buffer.from(
      moved.steps[0]!.release.normalizedDefinitionBytesBase64,
      'base64',
    ).toString(),
  ) as {
    connectorBindings: { fieldId: string }[];
    mapPlacements: { sectionId: string }[];
  };
  assert.deepEqual(
    data.connectorBindings.map((b) => b.fieldId),
    [fieldId],
  );
  assert.deepEqual(
    data.mapPlacements.map((p) => p.sectionId),
    [compatible.sectionId],
  );
  for (const [base, code, subject] of [
    [
      variant('Delivery site', false),
      'FIELD_COLLISION',
      'northstar.app:field.item_sku',
    ],
    [variant('Stock number', true), 'RETIRED_TARGET', compatible.sectionId],
  ] as const) {
    const rejected = await replay(base);
    assert.ok(rejected.status === 'rejected', JSON.stringify(rejected));
    assert.equal(rejected.code, code);
    assert.equal(rejected.replayDiagnostics?.findings[0]?.subject, subject);
    assert.partialDeepStrictEqual(rejected.diagnostics?.[0], {
      firstPartyBase: base.root,
      code,
      subject,
    });
  }
});

test('Board revisions bind the tenant and purchase-order machines, cap facts, and preserve a boardless release', async () => {
  const { defaultBoardChoices, draftBoardRevision } =
    await import('../../packages/customization/src/board-revision.js');
  const { BOARD_READER } =
    await import('../../packages/canonical-model/src/board.js');
  const tenant = patch({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Opportunity',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Contact', type: 'text' },
          { label: 'Channel', type: 'text' },
          { label: 'Reference', type: 'text' },
          { label: 'Territory', type: 'text' },
        ],
      },
      {
        kind: 'declareLifecycle',
        entity: 'northstar.app:entity.custom_opportunity',
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Won', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Won', label: 'Mark won' }],
      },
    ],
  });
  const before = applyCustomizationPatches(authored, [tenant]);
  assert.ok(before.status === 'applied');
  const def = normalizeApplicationPackage(before.authored);
  const targets = customizationTargets(def).boards ?? [];
  const po = targets.find(
    (t) =>
      t.frame.listSurfaceId === 'northstar.app:surface.purchase_order_list',
  );
  const opportunity = targets.find(
    (t) => t.frame.entityId === 'northstar.app:entity.custom_opportunity',
  );
  assert.ok(
    po && opportunity,
    'both first-party and tenant record types offer Board',
  );
  assert.deepEqual(
    po.moves.map((m) => m.operationId),
    [
      'northstar.app:operation.purchase_order_draft_cancel',
      'northstar.app:operation.purchase_order_release',
    ],
  );
  assert.deepEqual(
    opportunity.moves.map((m) => m.label),
    ['Mark won'],
  );
  for (const t of [po, opportunity]) {
    assert.equal(t.frame.grouping.version, 2);
    assert.equal(t.frame.grouping.kind, 'lifecycleState');
    assert.ok(t.defaultFacts.length <= 3);
  }
  const boards = [po, opportunity].map((t) =>
    draftBoardRevision(t, t.listLabel + ' board', defaultBoardChoices(t)),
  );
  const built = applyCustomizationPatches(authored, [tenant, ...boards]);
  assert.ok(
    built.status === 'applied',
    JSON.stringify(built.status === 'applied' ? null : built),
  );
  const after = normalizeApplicationPackage(built.authored);
  for (const list of [po, opportunity]) {
    assert.equal(
      canonicalize(
        after.surfaces.find((s) => s.surfaceId === list.frame.listSurfaceId),
      ),
      canonicalize(
        def.surfaces.find((s) => s.surfaceId === list.frame.listSurfaceId),
      ),
    );
  }
  const compiled = await compileInSandbox({
    ...surfaceCompatibilityRequest([tenant, ...boards]),
    startAt: 2,
  });
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
  const release = parseSerializedRelease(compiled.steps[0]!.release);
  const { projectionPayload } = await import('../compiler/helpers.js');
  const { boardDeclarationProblem, boardBindingsProblem } =
    await import('../../packages/postgres-provider/src/board-admission.js');
  const manifest = projectionPayload<{
    surfaces: {
      surfaceId: string;
      board?: { body: { grouping: { moves: { operationId: string }[] } } };
    }[];
  }>(release.compiled, PROJECTION_FAMILY_IDS.surfaceManifest);
  const operations = projectionPayload(
    release.compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queries = projectionPayload(
    release.compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  assert.equal(boardDeclarationProblem(after, manifest, BOARD_READER), null);
  assert.equal(
    boardBindingsProblem(manifest, BOARD_READER, operations, queries),
    null,
  );
  assert.match(
    boardDeclarationProblem(after, manifest, BOARD_READER - 1) ?? '',
    /Board declarations/u,
  );
  const forged = structuredClone(manifest);
  forged.surfaces.find(
    (s) => s.surfaceId === boards[0]!.surfaceId,
  )!.board!.body.grouping.moves[0]!.operationId =
    'northstar.app:operation.purchase_order_cancel';
  assert.match(
    boardBindingsProblem(forged, BOARD_READER, operations, queries) ?? '',
    /Board/u,
  );
  const surface = release.compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  assert.equal(surface.requiredRuntimeCapability.minimumVersion, BOARD_READER);
  assert.match(
    unsupportedRuntimeCapability(
      surface.familyId,
      surface.requiredRuntimeCapability,
      {
        [surface.familyId]: {
          capabilityId: surface.requiredRuntimeCapability.capabilityId,
          maximumSupportedVersion: BOARD_READER - 1,
        },
      },
    ) ?? '',
    /requires version/u,
  );
  assert.equal(
    canonicalize(normalizeApplicationPackage(authored)),
    new TextDecoder().decode(tip.normalizedDefinitionBytes),
  );
});

// ---- LIST-FILTERS-1: a saved view filters by "mine" through a worker link, or by a choice or status ----
const JOB = 'northstar.app:entity.custom_job';
const jobSetup = [
  patch({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Site',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'tenantShared',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Kind', type: 'choice', options: ['Rush', 'Normal'] },
        ],
      },
      {
        kind: 'addLink',
        entity: JOB,
        label: 'Technician',
        target: 'northstar.app:entity.party',
        required: false,
      },
      {
        kind: 'addLink',
        entity: JOB,
        label: 'Driver',
        target: 'northstar.app:entity.party',
        required: false,
      },
      {
        kind: 'addLink',
        entity: JOB,
        label: 'Site',
        target: 'northstar.app:entity.custom_site',
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: JOB,
        initial: 'Booked',
        states: ['Booked', 'Out', 'Back'].map((label) => ({ label })),
        transitions: [
          { label: 'Send out', from: 'Booked', to: 'Out' },
          { label: 'Return', from: 'Out', to: 'Back' },
        ],
      },
    ],
  }),
];
const jobView = (
  label: string,
  filters: readonly unknown[],
  surface = 'northstar.app:surface.custom_job_list',
) => {
  const target = customizationTargets(
    (
      applyCustomizationPatches(authored, jobSetup) as unknown as {
        authored: never;
      }
    ).authored,
  ).lists.find((list) => list.surfaceId === surface)!;
  return {
    kind: 'saveListView',
    surface,
    label,
    columns: target.savedView!.columns.map((column) => column.columnId),
    sort: [],
    filters,
  };
};
const jobApply = (extra: unknown[]) =>
  applyCustomizationPatches(authored, [
    ...jobSetup,
    ...extra.map((input) => patch(input)),
  ]);
const jobRefusal = (filters: readonly unknown[]) => {
  const result = jobApply([jobView('Probe', filters)]);
  if (result.status !== 'refused')
    assert.fail(
      `C4: a view was saved that no list can honour: ${JSON.stringify(filters)}`,
    );
  return result.status === 'refused' ? `${result.code}: ${result.message}` : '';
};
const JOB_STATUS = 'northstar.app:derived_state_field.machine.custom_job';

test('LIST-FILTERS-1: Customize offers the worker links, the choices and the status of a list, and never a reserved ID', () => {
  const applied = applyCustomizationPatches(authored, jobSetup);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const targets = customizationTargets(
    (applied as unknown as { authored: never }).authored,
  );
  const view = targets.lists.find(
    (list) => list.surfaceId === 'northstar.app:surface.custom_job_list',
  )!.savedView!;
  // P1: any link to the worker entity is offered; the Site link is not.
  assert.deepEqual(view.mine?.map((link) => link.label).sort(), [
    'Driver',
    'Technician',
  ]);
  assert.deepEqual(
    view.choices?.map((choice) => [choice.label, choice.status]).sort(),
    [
      ['Kind', false],
      ['Status', true],
    ],
  );
  assert.ok(!JSON.stringify(view).includes('current_linked_record'));
});

test('LIST-FILTERS-1: the patch takes a value or "mine", and says each refusal in plain words', () => {
  // The old shape parses unchanged, the new one parses, an unknown key does not.
  const base = jobView('Shape', []);
  for (const filters of [
    [{ field: 'northstar.app:field.custom_job_kind', value: 'y' }],
    [{ field: 'northstar.app:field.custom_job_kind', viewer: 'linkedRecord' }],
  ])
    assert.equal(
      parseCustomizationPatch({ ...base, filters }).status,
      'parsed',
    );
  for (const filters of [
    [{ field: 'northstar.app:field.custom_job_kind', viewer: 'currentUser' }],
    [
      {
        field: 'northstar.app:field.custom_job_kind',
        viewer: 'linkedRecord',
        value: 'a',
      },
    ],
    [{ field: 'northstar.app:field.custom_job_kind' }],
  ])
    assert.notEqual(
      parseCustomizationPatch({ ...base, filters }).status,
      'parsed',
    );
  const link = (name: string) => `northstar.app:relation.custom_job_${name}`;
  const kind = 'northstar.app:field.custom_job_kind';
  const name = 'northstar.app:field.custom_job_name';
  const mine = (field: string) => ({ field, viewer: 'linkedRecord' });
  // P1: a link to anything but the workers is refused by name.
  assert.equal(
    jobRefusal([mine(link('site'))]),
    "CUSTOMIZE_LIST_VIEW_INVALID: Only a link to your workers can mean 'mine'. Site is not one.",
  );
  // "Mine" on a choice is not a link to a worker.
  assert.equal(
    jobRefusal([mine(kind)]),
    "CUSTOMIZE_LIST_VIEW_INVALID: 'Mine' needs a link to a worker. Add one first, then choose it here.",
  );
  // A literal on a link, a text field: nothing else yet.
  for (const field of [link('technician'), name])
    assert.equal(
      jobRefusal([{ field, value: 'x' }]),
      "CUSTOMIZE_LIST_VIEW_INVALID: A view can filter on a choice or on status, or on 'mine' through a worker link. Nothing else yet.",
    );
  // W3, C8: the apply-level sentence for a value the field does not have.
  assert.equal(
    jobRefusal([{ field: JOB_STATUS, value: 'Lost' }]),
    "CUSTOMIZE_LIST_VIEW_INVALID: 'Lost' is not a status of Job. Choose one of: Booked, Out, Back.",
    'C8: the apply status sentence',
  );
  assert.equal(
    jobRefusal([{ field: kind, value: 'Slow' }]),
    "CUSTOMIZE_LIST_VIEW_INVALID: 'Slow' is not an option of Kind of Job. Choose one of: Rush, Normal.",
  );
  // W6: the reserved ID is never accepted as a value.
  assert.equal(
    jobRefusal([
      {
        field: link('technician'),
        value: 'northstar.runtime:field.current_linked_record',
      },
    ]),
    "CUSTOMIZE_LIST_VIEW_INVALID: Say 'mine' by choosing a worker link, not with a reserved value.",
  );
  // W1: two "mine" entries are AND-ed, so a view takes one.
  assert.equal(
    jobRefusal([mine(link('technician')), mine(link('driver'))]),
    "CUSTOMIZE_LIST_VIEW_INVALID: Choose one 'mine' filter for a view.",
  );
  assert.equal(
    jobRefusal([
      { field: kind, value: 'Rush' },
      { field: kind, value: 'Normal' },
    ]),
    'CUSTOMIZE_LIST_VIEW_INVALID: Choose each filter field once, up to three.',
  );
  assert.match(
    jobRefusal([{ field: 'northstar.app:field.item_name', value: 'x' }]),
    /has no column for that field\./u,
  );
});

test('LIST-FILTERS-1: "My jobs" and "On rent" save, compile at the list-filter reader, and read in plain words', async () => {
  const mineView = jobView('My jobs', [
    {
      field: 'northstar.app:relation.custom_job_technician',
      viewer: 'linkedRecord',
    },
  ]);
  const statusView = jobView('Out now', [{ field: JOB_STATUS, value: 'Out' }]);
  const kindView = jobView('Rush', [
    {
      field: 'northstar.app:field.custom_job_kind',
      value: 'northstar.app:option.custom_job_kind_rush',
    },
  ]);
  for (const view of [mineView, statusView, kindView]) {
    const result = jobApply([view]);
    assert.equal(result.status, 'applied', JSON.stringify(result));
  }
  // The label of a status is accepted as well as its ID, and is stored as the ID.
  const byLabel = jobApply([statusView]);
  const stored = JSON.stringify(
    (byLabel as unknown as { authored: unknown }).authored,
  );
  assert.ok(stored.includes('"value":"northstar.app:state.custom_job_out"'));
  assert.ok(!stored.includes('"value":"Out"'));
  // Rung 94 is judged from the saved view alone; a release without one keeps its floor.
  const floorOf = async (views: unknown[]) => {
    const compiled = await compileInSandbox(
      // LOT-SERIAL-2 raised the shipped pages' own floor above this rung.
      {
        ...sandboxRequest([...jobSetup, ...views.map((v) => patch(v))]),
        base: withoutNumberInputs(authored),
      },
    );
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(compiled).slice(0, 1500),
    );
    if (compiled.status !== 'compiled') throw new Error('not compiled');
    const last = compiled.steps.at(-1)!;
    const { projections } = parseSerializedRelease(last.release).compiled.bundle
      .releaseManifest;
    return {
      floor: projections.find(
        (projection) =>
          projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
      )!.requiredRuntimeCapability.minimumVersion,
      text: last.rendered.text,
    };
  };
  const without = await floorOf([]);
  assert.ok(
    without.floor < LIST_FILTER_SURFACE_READER,
    'C6: a release without the feature moved its floor',
  );
  const mine = await floorOf([mineView]);
  assert.equal(
    mine.floor,
    LIST_FILTER_SURFACE_READER,
    'C7: a viewer-bound link must lift the reader to 94',
  );
  assert.match(
    mine.text,
    /Filter: Technician is the person looking \(the signed-in person's linked record\)\./u,
  );
  const status = await floorOf([statusView]);
  assert.equal(
    status.floor,
    LIST_FILTER_SURFACE_READER,
    'W2: a pin the list declares no filter for must lift the reader to 94',
  );
  // P5: words, never identifiers.
  assert.match(status.text, /Filter: Status is Out\./u);
  assert.doesNotMatch(status.text, /derived_state_field|:state\./u);
  const kind = await floorOf([kindView]);
  assert.match(kind.text, /Filter: Kind is Rush\./u);
});

test("LIST-FILTERS-1: the canonical rule refuses what apply would also refuse, and counts a view's pins with the list filters (P2)", () => {
  const choice = (label: string, options: string[]) => ({
    label,
    type: 'choice',
    options,
  });
  const setup = patch({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Task',
        companyOwnership: 'tenantShared',
        fields: [
          { label: 'Name', type: 'text', required: true },
          choice('Kind', ['A', 'B']),
          choice('Size', ['S', 'L']),
          choice('Zone', ['North', 'South']),
          choice('Rank', ['High', 'Low']),
        ],
      },
      {
        kind: 'addLink',
        entity: 'northstar.app:entity.custom_task',
        label: 'Technician',
        target: 'northstar.app:entity.party',
        required: false,
      },
      {
        kind: 'addLink',
        entity: 'northstar.app:entity.custom_task',
        label: 'Site',
        target: 'northstar.app:entity.party',
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: 'northstar.app:entity.custom_task',
        initial: 'Open',
        states: ['Open', 'Done'].map((label) => ({ label })),
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      },
    ],
  });
  const surface = 'northstar.app:surface.custom_task_list';
  const applied = applyCustomizationPatches(authored, [setup]);
  assert.equal(applied.status, 'applied');
  const columns = customizationTargets(
    (applied as unknown as { authored: never }).authored,
  )
    .lists.find((list) => list.surfaceId === surface)!
    .savedView!.columns.map((column) => column.columnId);
  const view = (label: string, filters: unknown[]) =>
    patch({ kind: 'saveListView', surface, label, columns, sort: [], filters });
  const field = (name: string) => `northstar.app:field.custom_task_${name}`;
  const technician = 'northstar.app:relation.custom_task_technician';
  const normalized = (
    patches: CustomizationPatch[],
    mutate?: (
      list: Record<string, unknown>,
      whole: {
        relations: { relationId: string; targetEntity: { targetId: string } }[];
      },
    ) => void,
  ) => {
    const result = applyCustomizationPatches(authored, [setup, ...patches]);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    const copy = structuredClone(
      (
        result as unknown as {
          authored: { surfaces: Record<string, unknown>[] };
        }
      ).authored,
    );
    mutate?.(
      copy.surfaces.find((s) => s.surfaceId === surface)!.list as Record<
        string,
        unknown
      >,
      copy as never,
    );
    return () => normalizeApplicationPackage(copy as never);
  };
  const declare =
    (specs: [string, string, string][]) => (list: Record<string, unknown>) => {
      list.filters = specs.map(([fieldId, value, label], index) => ({
        filterId: `northstar.app:list_filter.custom_task_f${String(index)}`,
        field: fieldId,
        label,
        orderKey: (index + 1) * 10,
        options: [{ value, label }],
      }));
    };
  const mine = view('Mine', [{ field: technician, viewer: 'linkedRecord' }]);
  assert.doesNotThrow(normalized([mine]));
  // C4, at the canonical layer: a viewer-bound link must run to the worker entity.
  assert.throws(
    normalized([mine], (_list, whole) => {
      whole.relations.find(
        (relation) => relation.relationId === technician,
      )!.targetEntity.targetId = 'northstar.app:entity.custom_task';
    }),
    CanonicalModelError,
  );
  // The current-user operand cannot read a link.
  assert.throws(
    normalized([mine], (list) => {
      for (const v of list.views as { filters: { value: string }[] }[])
        for (const f of v.filters)
          if (f.value === CONTEXT_OPERAND_IDS.currentRecord)
            f.value = CONTEXT_OPERAND_IDS.currentUser;
    }),
    CanonicalModelError,
  );
  // The link must be a column of the list (the reader floor is judged from it).
  assert.throws(
    normalized([mine], (list) => {
      list.columns = (list.columns as { field: string }[]).filter(
        (column) => column.field !== technician,
      );
    }),
    CanonicalModelError,
  );
  // P2: three declared filters plus two pins the list does not declare is five
  // exact filters in one request, which the gateway refuses.
  const pins = view('Pins', [
    {
      field: field('zone'),
      value: 'northstar.app:option.custom_task_zone_north',
    },
    {
      field: field('rank'),
      value: 'northstar.app:option.custom_task_rank_high',
    },
  ]);
  const kindA: [string, string, string] = [
    field('kind'),
    'northstar.app:option.custom_task_kind_a',
    'A',
  ];
  const sizeS: [string, string, string] = [
    field('size'),
    'northstar.app:option.custom_task_size_s',
    'S',
  ];
  const statusOpen: [string, string, string] = [
    'northstar.app:derived_state_field.machine.custom_task',
    'northstar.app:state.custom_task_open',
    'Open',
  ];
  assert.doesNotThrow(normalized([pins], declare([kindA, sizeS])));
  assert.throws(
    normalized([pins], declare([kindA, sizeS, statusOpen])),
    CanonicalModelError,
  );
});

test('LIST-FILTERS-1: the live (normalized) release offers each choice once, a link a view reads as mine cannot be hidden (W4), and the drafter is told "mine" is not a permission (W5)', () => {
  const applied = applyCustomizationPatches(authored, jobSetup);
  assert.equal(applied.status, 'applied');
  const live = normalizeApplicationPackage(
    (applied as unknown as { authored: never }).authored,
  );
  const targets = customizationTargets(live as never);
  const view = targets.lists.find(
    (list) => list.surfaceId === 'northstar.app:surface.custom_job_list',
  )!.savedView!;
  assert.deepEqual(view.choices?.map((choice) => choice.label).sort(), [
    'Kind',
    'Status',
  ]);
  assert.equal(view.mine?.length, 2);
  // A field the list declares a filter for is offered once, as that filter (the
  // saved-view form posts one value per field).
  const location = customizationTargets(
    normalizeApplicationPackage(authored) as never,
  ).lists.find((list) =>
    list.surfaceId.endsWith(':surface.location_list'),
  )!.savedView!;
  assert.ok(location.filters.some((f) => f.field.endsWith('location_type')));
  assert.ok(
    !location.choices?.some((choice) => choice.field.endsWith('location_type')),
  );
  // W4: hiding the link column behind a saved "mine" view is refused.
  const technician = 'northstar.app:relation.custom_job_technician';
  const hide = applyCustomizationPatches(authored, [
    ...jobSetup,
    patch({
      ...jobView('My jobs', [{ field: technician, viewer: 'linkedRecord' }]),
      // The view omits the Technician column, so the older "keep the columns
      // used by" guard does not apply; only the link-column guard can refuse.
      columns: view.columns
        .filter((column) => column.label !== 'Technician')
        .map((column) => column.columnId),
    }),
    patch({
      kind: 'arrangeLayout',
      surface: 'northstar.app:surface.custom_job_list',
      hide: [technician],
    }),
  ]);
  assert.equal(
    hide.status === 'refused' ? hide.message : JSON.stringify(hide),
    'Keep the link column used by the "My jobs" view.',
    'W4: hiding a link column behind a "mine" view must say so',
  );
  // W5: the drafter sees the mine link and the rule that a view is no permission.
  const prompt = draftingSystemPrompt(targets);
  assert.match(
    prompt,
    /Mine link northstar\.app:relation\.custom_job_technician "Technician"/u,
  );
  assert.match(
    DRAFTER_KINDS.saveListView.guidance,
    /it is not a permission[\s\S]*only their own records[\s\S]*cannot restrict who may open the list[\s\S]*addLink to People first/u,
  );
});

test('LIST-FILTERS-1: a standard view bound to a link lifts the reader floor like a saved one', () => {
  const columns = [
    { field: 'f:status' },
    { field: 'r:technician', relation: true },
  ];
  const list = (view: Record<string, unknown>) => ({
    columns,
    filters: [],
    views: [view],
  });
  const bound = {
    field: 'r:technician',
    value: CONTEXT_OPERAND_IDS.currentRecord,
  };
  // No layout: the view is a standard tab, not a saved one.
  assert.equal(
    listNeedsListFilterReader(list({ filters: [bound] })),
    true,
    'C11: a standard link view must lift the reader to the list-filter rung',
  );
  assert.equal(
    listNeedsListFilterReader(list({ filters: [bound], layout: {} })),
    true,
  );
  // A standard undeclared pin is allowed by older readers; it does not lift.
  assert.equal(
    listNeedsListFilterReader(
      list({ filters: [{ field: 'f:status', value: 'x' }] }),
    ),
    false,
  );
  assert.ok(LIST_FILTER_SURFACE_READER > 0);
});
test('signed-in line plans compile together and count only open supply and demand', async () => {
  const { itemFlowsOf } =
    await import('../../packages/canonical-model/src/item-flow.js');
  const names = [
    ['supply', 'Inbound requests', 'Material', 'Expected units'],
    ['demand', 'Outbound requests', 'Product', 'Requested units'],
  ] as const;
  const chain: CustomizationPatch[] = [];
  let base = authored;
  for (const [direction, label, item, quantity] of names) {
    const input = {
      linesLabel: 'Entries',
      valueLabel: quantity,
      reference: { label: item, target: 'northstar.app:entity.item' },
      stock: direction,
    };
    const draft = draftLinkedDocument(
      base,
      'northstar.app:entity.location',
      label,
      'number',
      input,
    );
    assert.ok(draft, 'no proposal for ' + direction);
    const saved = preparePatchForRecording(patch(draft));
    assert.ok(saved.kind === 'changeSet');
    const [header, link, lines, ref, lifecycle, flow] = saved.patches;
    assert.ok(
      lifecycle?.kind === 'declareLifecycle' &&
        flow?.kind === 'declareItemFlow',
    );
    assert.equal(saved.patches.length, 6, 'a stock plan must not take stock');
    assert.equal(flow.direction, direction, 'supply and demand were swapped');
    assert.ok(
      matchesLinkedDocument(base, saved),
      'a stock plan could not be replayed',
    );
    const local =
      direction === 'supply'
        ? 'custom_inbound_requests'
        : 'custom_outbound_requests';
    const line = local + '_lines';
    const open = 'northstar.app:state.' + local + '_open';
    assert.deepEqual(
      flow.states,
      [open],
      'a stock plan counted the wrong state',
    );
    assert.equal(
      flow.quantity,
      'northstar.app:field.' +
        line +
        '_' +
        (direction === 'supply' ? 'expected_units' : 'requested_units'),
      'a stock plan did not use the named quantity',
    );
    assert.equal(
      flow.item,
      'northstar.app:relation.' + line + '_' + item.toLowerCase(),
    );
    for (const changed of [
      { states: ['northstar.app:state.' + local + '_draft'] },
      { quantity: 'northstar.app:field.' + line + '_line_number' },
      { settled: { kind: 'field', field: flow.quantity } },
    ])
      assert.equal(
        matchesLinkedDocument(base, {
          ...saved,
          patches: [
            header,
            link,
            lines,
            ref,
            lifecycle,
            { ...flow, ...changed },
          ],
        }),
        false,
        'a changed stock plan reached staff review',
      );
    const applied = applyCustomizationPatches(base, [saved], undefined, true);
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify(applied.status === 'applied' ? null : applied),
    );
    const observed = itemFlowsOf(applied.authored).find(
      (f) => f.direction === direction,
    );
    assert.equal(observed?.itemRelationId, flow.item);
    assert.equal(observed?.quantityFieldId, flow.quantity);
    assert.deepEqual(observed?.states, [open]);
    base = applied.authored as typeof authored;
    chain.push(saved);
  }
  assert.equal(
    itemFlowsOf(base).length,
    2,
    'adding the other direction replaced the first flow',
  );
  const release = await compileInSandbox(sandboxRequest(chain));
  assert.equal(
    release.status,
    'compiled',
    JSON.stringify(release.status === 'compiled' ? null : release).slice(
      0,
      1300,
    ),
  );
});

test('a signed-in document keeps a second required header link apart from its stock lines', async () => {
  const target = 'northstar.app:entity.location';
  const headerReference = {
    target: 'northstar.app:entity.party',
    label: 'Partner',
  };
  const reference = { target: 'northstar.app:entity.item', label: 'Material' };
  const details = {
    linesLabel: 'Entries',
    valueLabel: 'Units',
    headerReference,
  };
  const entity = 'northstar.app:entity.custom_request';
  const make = (options: Parameters<typeof draftLinkedDocument>[4]) =>
    draftLinkedDocument(authored, target, 'Request', 'number', options);
  const first = patch(make(details));
  assert.ok(first.kind === 'changeSet');
  const expected = {
    kind: 'addLink',
    entity,
    required: true,
    ...headerReference,
  };
  assert.deepEqual(
    first.patches[3],
    expected,
    'missing required partner on the document',
  );
  assert.ok(
    matchesLinkedDocument(authored, preparePatchForRecording(first)),
    'cannot replay a header link without a line link',
  );
  for (const stock of [true, 'withCost', 'supply', 'demand'] as const) {
    const saved = preparePatchForRecording(
      patch(make({ ...details, reference, stock })),
    );
    assert.ok(saved.kind === 'changeSet');
    assert.deepEqual(saved.patches[3], expected);
    assert.deepEqual(saved.patches[4], {
      kind: 'addLink',
      entity: entity + '_lines',
      required: true,
      ...reference,
    });
    assert.ok(
      matchesLinkedDocument(authored, saved),
      'cannot replay the header and line links together',
    );
    for (const change of [
      { required: false },
      { entity: entity + '_lines' },
      { target: entity },
    ]) {
      assert.equal(
        matchesLinkedDocument(authored, {
          ...saved,
          patches: saved.patches.map((p, i) =>
            i === 3 ? { ...p, ...change } : p,
          ),
        }),
        false,
        'changed header link reached review',
      );
    }
    if (stock === 'supply') {
      const built = await compileInSandbox(sandboxRequest([saved]));
      assert.equal(
        built.status,
        'compiled',
        JSON.stringify(built.status === 'compiled' ? null : built).slice(
          0,
          1300,
        ),
      );
    }
  }
  for (const invalid of [
    { target: entity, label: 'Other' },
    { ...headerReference, label: ' ' },
    { ...headerReference, required: false },
  ])
    assert.equal(
      make({ ...details, headerReference: invalid }),
      null,
      'accepted an invalid second header link',
    );
  assert.equal(
    make({
      ...details,
      reference,
      stock: true,
      headerReference: { target, label: 'Second depot' },
    }),
    null,
    'ambiguous stock location reached review',
  );
});

test('an additional header link cannot silently become the stock location', () => {
  const surfaces = authored.surfaces as Record<string, unknown>[];
  const partyBuilder = {
    ...authored,
    surfaces: [
      ...surfaces,
      ...['location_detail', 'location_detail_preview'].map((id) => {
        const original = surfaces.find(
          (s) => s.surfaceId === 'northstar.app:surface.' + id,
        )!;
        return {
          ...original,
          surfaceId: 'northstar.app:surface.partner_' + id,
          dataSource: {
            ...(original.dataSource as object),
            targetId: 'northstar.app:query.party_get',
          },
          module: {
            ...(original.module as object),
            targetId: 'northstar.app:module.party',
          },
        };
      }),
    ],
  };
  const make = (stock?: true | 'withCost') =>
    draftLinkedDocument(
      partyBuilder,
      'northstar.app:entity.party',
      'Request',
      'number',
      {
        linesLabel: 'Entries',
        valueLabel: 'Units',
        headerReference: {
          target: 'northstar.app:entity.location',
          label: 'Warehouse',
        },
        reference: { target: 'northstar.app:entity.item', label: 'Material' },
        ...(stock && { stock }),
      },
    );
  assert.ok(make(), 'expected a linked document for this parent');
  for (const method of [true, 'withCost'] as const)
    assert.equal(
      make(method),
      null,
      'an extra Location replaced the reviewed parent',
    );
});

test('signed-in money columns share one required document currency and preserve the exact amount roles', async () => {
  const document = {
    linesLabel: 'Entries',
    valueLabel: 'Units',
    columns: [
      { label: 'Charge', format: 'money' },
      { label: 'Discount', format: 'money' },
      { label: 'Factor', format: 'exactDecimal' },
    ],
    headerReference: { label: 'Account', target: 'northstar.app:entity.party' },
    reference: { label: 'Material', target: 'northstar.app:entity.item' },
    stock: 'demand',
  } as const;
  const draft = draftLinkedDocument(
    authored,
    'northstar.app:entity.location',
    'Estimate',
    'number',
    document,
  );
  assert.ok(draft, 'missing the signed-in money choice');
  const saved = preparePatchForRecording(patch(draft));
  assert.ok(saved.kind === 'changeSet');
  const [header, link, lines, ...rest] = saved.patches;
  assert.ok(header?.kind === 'addRecordType' && lines?.kind === 'addLineTable');
  assert.deepEqual(
    header.fields.filter((field) => field.type === 'currency'),
    [{ label: 'Currency', type: 'currency', required: true }],
    'every amount needs the same required header currency',
  );
  assert.ok(
    matchesLinkedDocument(authored, saved),
    'amount proposal did not replay',
  );
  const fields = lines.fields.map((field) =>
    field.type === 'money'
      ? { ...field, currency: { kind: 'fixed', code: 'CAD' } }
      : field,
  );
  assert.equal(
    matchesLinkedDocument(authored, {
      ...saved,
      patches: [header, link, { ...lines, fields }, ...rest],
    }),
    false,
    'accepted a fixed currency substitution',
  );
  assert.equal(
    matchesLinkedDocument(authored, {
      ...saved,
      patches: [
        { ...header, fields: header.fields.slice(0, 1) },
        link,
        lines,
        ...rest,
      ],
    }),
    false,
    'accepted a missing currency',
  );
  const applied = applyCustomizationPatches(authored, [saved], undefined, true);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied).slice(0, 650),
  );
  const entities = applied.authored.entities as Array<{
    entityId: string;
    reportSource?: { amounts: unknown[] };
  }>;
  const amounts = entities.find(
    (e) => e.entityId === 'northstar.app:entity.custom_estimate_lines',
  )?.reportSource?.amounts;
  assert.deepEqual(
    amounts,
    ['charge', 'discount'].map((role) => ({
      fieldId: 'northstar.app:field.custom_estimate_lines_' + role,
      currency: {
        kind: 'stored',
        fieldId: 'northstar.app:field.custom_estimate_currency',
        via: ['northstar.app:relation.custom_estimate_lines_parent'],
        codes: ['CAD', 'USD', 'EUR'],
      },
    })),
    'the amount roles did not bind the shared currency',
  );
  // Feed the signed-in source to the same chooser used to wire a billing action.
  const { docgenBillTypes } = await import('../helpers/docgen-fixture.js');
  const { draftLineBilling, lineBillingKey } =
    await import('../../packages/customization/src/document-generation-draft.js');
  const invoice = patch({
    kind: 'changeSet',
    patches: docgenBillTypes()
      .patches.slice(1, 6)
      .map((member) =>
        member.kind === 'addLink'
          ? { ...member, target: document.headerReference.target }
          : member,
      ),
  });
  const ready = applyCustomizationPatches(
    authored,
    [saved, invoice],
    undefined,
    true,
  );
  assert.equal(
    ready.status,
    'applied',
    JSON.stringify(ready.status === 'applied' ? null : ready).slice(0, 850),
  );
  const choices = (
    customizationTargets(normalizeApplicationPackage(ready.authored) as never)
      .lineBilling ?? []
  ).filter(
    (choice) => choice.source === 'northstar.app:entity.custom_estimate',
  );
  assert.deepEqual(
    choices.map((choice) => choice.amount).sort(),
    [
      'northstar.app:field.custom_estimate_lines_charge',
      'northstar.app:field.custom_estimate_lines_discount',
    ],
    'billing must offer only the declared money columns',
  );
  const charge = choices.find((choice) => choice.amount.endsWith('_charge'))!;
  assert.equal(
    charge.customer,
    'northstar.app:relation.custom_estimate_account',
  );
  assert.deepEqual(charge.currency, {
    fieldId: 'northstar.app:field.custom_estimate_currency',
  });
  const { member } = draftLineBilling(
    choices,
    lineBillingKey(charge),
    'Bill charges',
  );
  const compiled = await compileInSandbox(
    sandboxRequest([saved, invoice, preparePatchForRecording(patch(member))]),
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(
      0,
      1200,
    ),
  );
  const { projectionPayload } = await import('../compiler/helpers.js');
  const final = parseSerializedRelease(compiled.steps.at(-1)!.release);
  const manifest = projectionPayload<{
    documentGenerations: readonly DocumentGenerationDeclaration[];
  }>(final.compiled, PROJECTION_FAMILY_IDS.surfaceManifest);
  const bills = manifest.documentGenerations.filter(
    (entry) =>
      entry.target.kind === 'bill' &&
      entry.target.documentEntityId === 'northstar.app:entity.custom_invoice',
  );
  assert.equal(bills.length, 1, 'expected one compiled billing action');
  const action = bills[0]!.target;
  assert.ok(action.kind === 'bill' && action.lines.kind === 'relation');
  assert.equal(action.counterpartyRelationId, charge.customer);
  assert.deepEqual(action.currency, charge.currency);
  assert.equal(
    action.lines.amountFieldId,
    charge.amount,
    'charge was replaced in the compiled billing action',
  );
});

test('a demand plan can add a separately confirmed stock action on exactly its own lines', () => {
  const make = (
    stock: 'demandAndTake' | 'demandAndTakeWithCost' | 'demand',
    progressLabel?: string,
  ) =>
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Orders',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        headerReference: {
          label: 'Customer',
          target: 'northstar.app:entity.party',
        },
        columns: [{ label: 'Charge', format: 'money' }],
        stock,
        ...(progressLabel && { progressLabel }),
      },
    );
  const saved = preparePatchForRecording(patch(make('demandAndTake')));
  assert.ok(saved.kind === 'changeSet');
  const plain = preparePatchForRecording(patch(make('demand')));
  assert.ok(plain.kind === 'changeSet');
  const base = plain.patches.slice(0, -1);
  assert.deepEqual(saved.patches.slice(0, -2), base);
  const plainFlow = plain.patches.at(-1);
  assert.ok(plainFlow?.kind === 'declareItemFlow');
  assert.deepEqual(plainFlow.settled, { kind: 'none' });
  const issue = saved.patches.at(-2);
  const flow = saved.patches.at(-1);
  assert.deepEqual(
    flow,
    { ...plainFlow, settled: { kind: 'lineStock' } },
    'combined demand must count confirmed stock against the plan',
  );
  assert.ok(flow?.kind === 'declareItemFlow' && flow.direction === 'demand');
  assert.ok(
    issue?.kind === 'declareLineStock',
    'missing the separate issue action',
  );
  assert.deepEqual(
    [issue.recordType, issue.lines, issue.item, issue.quantity],
    [flow.recordType, flow.lines, flow.item, flow.quantity],
  );
  assert.equal(
    issue.costing,
    'quantityOnly',
    'the combined option changed stock valuation',
  );
  assert.equal(issue.returnPanel, true);
  assert.deepEqual(issue.take, { when: 'button' });
  assert.ok(
    matchesLinkedDocument(authored, saved),
    'combined approval cannot be reconstructed',
  );
  for (const patches of [
    [...plain.patches, issue],
    [...base, issue, plainFlow],
    [...base, issue, { ...flow, direction: 'supply' }],
  ])
    assert.equal(
      matchesLinkedDocument(authored, { ...saved, patches }),
      false,
      'obsolete or substituted planning terms were accepted',
    );
  const valued = preparePatchForRecording(patch(make('demandAndTakeWithCost')));
  assert.ok(valued.kind === 'changeSet');
  assert.deepEqual(
    valued.patches,
    [...base, { ...issue, costing: 'withCost' }, flow],
    'valued demand must retain the issue and add costing',
  );
  assert.ok(
    matchesLinkedDocument(authored, valued),
    'the chosen valuation cannot be reconstructed',
  );
  assert.equal(make('demandAndTakeWithCost', 'Dispatch'), null);
  for (const replacement of [
    { ...issue, returnPanel: undefined },
    {
      ...issue,
      quantity: 'northstar.app:field.custom_orders_lines_line_number',
    },
  ])
    assert.equal(
      matchesLinkedDocument(authored, {
        ...saved,
        patches: [...base, replacement, flow],
      }),
      false,
      'a substituted posting action was accepted',
    );
  assert.equal(make('demandAndTake', 'Dispatch'), null);
});

test('an owner can limit each demand slip with a separate exact quantity on each line', () => {
  const make = (
    stock: 'demandAndTake' | 'demandAndTakeWithCost' | 'supply' | 'demand',
    stockLimitLabel: string,
    type: 'number' | 'exactDecimal' = 'exactDecimal',
  ) =>
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Orders',
      type,
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        columns: [{ label: 'Price', format: 'exactDecimal' }],
        stock,
        stockLimitLabel,
      },
    );
  for (const stock of ['demandAndTake', 'demandAndTakeWithCost'] as const) {
    const saved = preparePatchForRecording(patch(make(stock, 'Batch size')));
    assert.ok(saved.kind === 'changeSet');
    const action = saved.patches.at(-2);
    assert.ok(action?.kind === 'declareLineStock');
    assert.equal(
      action.limitPerSlip,
      'northstar.app:field.custom_orders_lines_batch_size',
      'the selected slip limit was not recorded',
    );
    assert.ok(
      matchesLinkedDocument(authored, saved),
      'approval could not reproduce the chosen slip limit',
    );
    assert.equal(
      matchesLinkedDocument(authored, {
        ...saved,
        patches: saved.patches.map((member) =>
          member === action
            ? { ...action, limitPerSlip: action.quantity }
            : member,
        ),
      }),
      false,
      'accepted demand quantity as the limit',
    );
    const applied = applyCustomizationPatches(
      authored,
      [saved],
      undefined,
      true,
    );
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify(applied.status === 'applied' ? null : applied),
    );
    if (applied.status !== 'applied') return;
    const operations = applied.authored.operations as {
      lineStock?: { host: { limitPerSlip?: string } };
    }[];
    assert.ok(
      operations.some(
        (op) => op.lineStock?.host.limitPerSlip === action.limitPerSlip,
      ),
      'the applied action silently dropped the slip limit',
    );
    const slipField = (
      applied.authored.fields as {
        fieldId: string;
        fieldType: { precision: number; scale: number };
      }[]
    ).find(
      (field) =>
        field.fieldId ===
        action.ids!.slipLineEntityId.replace(':entity.', ':field.') +
          '_quantity',
    );
    assert.deepEqual(
      [slipField?.fieldType.precision, slipField?.fieldType.scale],
      [29, 9],
      'the slip cannot hold the selected exact quantity',
    );
  }
  assert.equal(make('supply', 'Batch size'), null);
  assert.equal(make('demand', 'Batch size'), null);
  assert.equal(make('demandAndTake', 'Batch size', 'number'), null);
  assert.equal(make('demandAndTake', '  '), null);
  assert.equal(make('demandAndTake', 'Requested'), null);
});
test('a demand document bills only the chosen money column into a new receivable', () => {
  const invoice = {
    label: 'Customer bill',
    amountLabel: 'Charge',
    prefix: 'CB',
  };
  const options = {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTakeWithCost',
    reference: { label: 'Goods', target: 'northstar.app:entity.item' },
    headerReference: { label: 'Buyer', target: 'northstar.app:entity.party' },
    columns: [
      { label: 'Discount', format: 'money' },
      { label: 'Charge', format: 'money' },
      { label: 'Factor', format: 'exactDecimal' },
    ],
    invoice,
  } as const;
  const make = (input: Parameters<typeof draftLinkedDocument>[4]) =>
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Orders',
      'exactDecimal',
      input,
    );
  for (const stock of ['demandAndTake', 'demandAndTakeWithCost'] as const) {
    const change = preparePatchForRecording(patch(make({ ...options, stock })));
    assert.ok(change.kind === 'changeSet');
    const item = change.patches.find((m) => m.kind === 'declareOpenItem');
    assert.equal(
      item?.numbering.prefix,
      invoice.prefix,
      'the invoice ignored the chosen number prefix',
    );
    const generation = change.patches.at(-1);
    assert.ok(
      generation?.kind === 'declareDocumentGeneration' &&
        generation.target.kind === 'bill' &&
        generation.target.lines.kind === 'relation',
    );
    assert.equal(
      generation.target.lines.amount,
      'northstar.app:field.custom_orders_lines_charge',
      'the invoice used another money column',
    );
    assert.equal(
      generation.target.counterparty,
      'northstar.app:relation.custom_orders_buyer',
    );
    assert.equal(
      generation.target.document,
      'northstar.app:entity.custom_customer_bill',
    );
    const result = applyCustomizationPatches(
      authored,
      [change],
      undefined,
      true,
    );
    assert.ok(
      result.status === 'applied',
      JSON.stringify(result.status === 'applied' ? null : result),
    );
    const model = normalizeApplicationPackage(result.authored);
    const saved = pinCompiledPostings(change, model);
    assert.ok(saved?.kind === 'changeSet');
    assert.ok(
      matchesLinkedDocument(authored, saved),
      'approval did not reproduce the pinned invoice',
    );
    assert.equal(
      matchesLinkedDocument(authored, change),
      false,
      'accepted a missing posting pin',
    );
    const posting = saved.patches.at(-2);
    assert.ok(posting?.kind === 'declareOpenItemPosting' && posting.shape);
    const extra = {
      ...posting,
      allowedRoleIds: [posting.defaultRoleId, 'northstar.ledger:role.expense'],
    };
    assert.equal(
      matchesLinkedDocument(authored, {
        ...saved,
        patches: saved.patches.map((m) => (m === posting ? extra : m)),
      }),
      false,
      'accepted another posting option',
    );
  }
  // Change only the binding. A hard-wired Charge would still pass the
  // posting and replay checks above.
  const rebound = preparePatchForRecording(
    patch(
      make({ ...options, invoice: { ...invoice, amountLabel: 'Discount' } }),
    ),
  );
  assert.ok(rebound.kind === 'changeSet');
  const generation = rebound.patches.at(-1);
  assert.ok(
    generation?.kind === 'declareDocumentGeneration' &&
      generation.target.kind === 'bill' &&
      generation.target.lines.kind === 'relation',
  );
  assert.equal(
    generation.target.lines.amount,
    'northstar.app:field.custom_orders_lines_discount',
    'the invoice ignored the first money column',
  );
  const { headerReference, ...noBuyer } = options;
  assert.equal(
    make({
      ...options,
      headerReference: {
        ...headerReference,
        target: 'northstar.app:entity.missing',
      },
    }),
    null,
  );
  assert.equal(make(noBuyer), null);
  assert.equal(
    make({ ...options, stock: 'demand' }),
    null,
    'accepted billing on planning alone',
  );
  for (const invalid of [
    { amountLabel: 'Factor' },
    { amountLabel: 'Missing' },
    { prefix: 'a4' },
    { label: 'Orders' },
    { label: '' },
  ]) {
    assert.equal(
      make({ ...options, invoice: { ...invoice, ...invalid } }),
      null,
      'accepted an invalid invoice choice',
    );
  }
});
test('a customer receipt settles a posted invoice type through a named application', () => {
  const source = preparePatchForRecording(
    patch(
      draftLinkedDocument(
        authored,
        'northstar.app:entity.location',
        'Dispatch orders',
        'exactDecimal',
        {
          linesLabel: 'Entries',
          valueLabel: 'Requested',
          stock: 'demandAndTake',
          reference: { label: 'Goods', target: 'northstar.app:entity.item' },
          headerReference: {
            label: 'Buyer',
            target: 'northstar.app:entity.party',
          },
          columns: [{ label: 'Gross', format: 'money' }],
          invoice: {
            label: 'Customer bill',
            prefix: 'CB',
            amountLabel: 'Gross',
          },
        },
      ),
    ),
  );
  const result = applyCustomizationPatches(authored, [source], undefined, true);
  assert.ok(result.status === 'applied');
  const base = result.authored;
  const target = 'northstar.app:entity.custom_customer_bill';
  const options = {
    target,
    prefix: 'RC',
    applicationLabel: 'Payment allocation',
  };
  const references = staffLineReferenceTargets(base);
  const choices = staffReceiptTargets(base, references);
  assert.deepEqual(
    choices.map((c) => [c.target, c.customer]),
    [[target, 'northstar.app:entity.party']],
    'the posted invoice did not offer a receipt',
  );
  for (const id of [target, 'northstar.app:entity.party']) {
    assert.deepEqual(
      staffReceiptTargets(
        base,
        references.filter((r) => r.target !== id),
      ),
      [],
      'a missing invoice or customer read still offered receipts',
    );
  }
  const draft = draftCustomerReceipt(base, 'Customer receipt', options);
  const change = preparePatchForRecording(patch(draft));
  const next = applyCustomizationPatches(base, [change], undefined, true);
  assert.ok(
    next.status === 'applied',
    JSON.stringify(next.status === 'applied' ? null : next),
  );
  const saved = pinCompiledPostings(
    change,
    normalizeApplicationPackage(next.authored),
  );
  assert.ok(saved?.kind === 'changeSet');
  const posting = saved.patches.find(
    (m) => m.kind === 'declareOpenItemPosting',
  );
  assert.equal(
    posting?.defaultRoleId,
    'northstar.ledger:role.undeposited_funds',
    'the receipt posted to the wrong account role',
  );
  const apply = saved.patches.at(-1);
  assert.ok(apply?.kind === 'declareOpenItemApplication');
  assert.equal(
    apply.target,
    'northstar.app:relation.custom_payment_allocation_invoice',
  );
  assert.ok(
    matchesLinkedDocument(base, saved),
    'a saved receipt could not be approved',
  );
  assert.equal(
    matchesLinkedDocument(base, change),
    false,
    'receipt approval accepted an unpinned posting',
  );
  assert.equal(
    matchesLinkedDocument(base, {
      ...saved,
      patches: saved.patches.map((m) =>
        m === apply ? { ...apply, target: apply.source } : m,
      ),
    }),
    false,
    'a receipt could apply to itself',
  );
  assert.equal(
    draftCustomerReceipt(base, 'Customer receipt', {
      ...options,
      target: 'northstar.app:entity.party',
    }),
    null,
  );
  assert.equal(draftCustomerReceipt(base, 'Payment allocation', options), null);
});
test('a supplier expense uses separate bill, cash payment and allocation declarations', () => {
  const choice = {
    target: 'northstar.app:entity.party',
    prefix: 'SB',
    paymentLabel: 'Supplier payment',
    paymentPrefix: 'SP',
    applicationLabel: 'Supplier allocation',
  };
  const make = (changes: Partial<typeof choice> = {}) =>
    draftSupplierSettlement(authored, 'Supplier bill', {
      ...choice,
      ...changes,
    });
  const change = preparePatchForRecording(patch(make()));
  assert.ok(change.kind === 'changeSet');
  const items = change.patches.filter((m) => m.kind === 'declareOpenItem');
  assert.deepEqual(
    items.map((item) => [
      item.direction,
      item.side,
      item.numbering.prefix,
      item.counterparty,
    ]),
    [
      [
        'payable',
        'debit',
        'SB',
        'northstar.app:relation.custom_supplier_bill_supplier',
      ],
      [
        'payable',
        'credit',
        'SP',
        'northstar.app:relation.custom_supplier_payment_supplier',
      ],
    ],
    'incorrect supplier terms',
  );
  const roles = change.patches.filter(
    (m) => m.kind === 'declareOpenItemPosting',
  );
  assert.deepEqual(
    roles.map((m) => [m.defaultRoleId, ...m.allowedRoleIds]),
    ['expense', 'cash'].map((name) =>
      Array(2).fill('northstar.ledger:role.' + name),
    ),
    'incorrect supplier posting roles',
  );
  assert.deepEqual(
    change.patches.at(-1),
    {
      kind: 'declareOpenItemApplication',
      entity: 'northstar.app:entity.custom_supplier_allocation',
      source: 'northstar.app:relation.custom_supplier_allocation_payment',
      target: 'northstar.app:relation.custom_supplier_allocation_bill',
      amountField: 'northstar.app:field.custom_supplier_allocation_amount',
    },
    'supplier allocation missing the chosen endpoints',
  );
  const applied = applyCustomizationPatches(
    authored,
    [change],
    undefined,
    true,
  );
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied),
  );
  const saved = pinCompiledPostings(
    change,
    normalizeApplicationPackage(applied.authored),
  );
  assert.ok(saved?.kind === 'changeSet');
  assert.ok(
    matchesLinkedDocument(authored, saved),
    'supplier approval did not reproduce both posting pins',
  );
  for (const role of roles) {
    const edited: unknown = {
      ...saved,
      patches: saved.patches.map((m) =>
        m.kind === 'declareOpenItemPosting' && m.entity === role.entity
          ? role
          : m,
      ),
    };
    assert.equal(
      matchesLinkedDocument(authored, edited),
      false,
      'approval accepted a missing supplier posting pin',
    );
    assert.equal(
      savedSupplierSettlement(authored, edited),
      undefined,
      'reopened a settlement without both supplier posting pins',
    );
  }
  const otherParty = {
    ...saved,
    patches: saved.patches.map((m) =>
      m.kind === 'addLink' &&
      m.entity === 'northstar.app:entity.custom_supplier_payment'
        ? { ...m, target: 'northstar.app:entity.item' }
        : m,
    ),
  };
  assert.equal(
    matchesLinkedDocument(authored, otherParty),
    false,
    'approval let payment change counterparty type',
  );
  for (const invalid of [
    { prefix: 'SP' },
    { target: 'northstar.app:entity.missing' },
    { paymentLabel: 'Supplier bill' },
    { applicationLabel: 'Supplier payment' },
    { paymentPrefix: '-' },
  ])
    assert.equal(make(invalid), null, 'accepted invalid supplier terms');
});
test('a saved supplier settlement reopens only with the terms that rebuild it exactly', () => {
  const choice = {
    target: 'northstar.app:entity.party',
    prefix: 'SB',
    paymentLabel: 'Supplier payment',
    paymentPrefix: 'SP',
    applicationLabel: 'Supplier allocation',
  };
  const save = (label: string, terms: typeof choice) => {
    const change = preparePatchForRecording(
      patch(draftSupplierSettlement(authored, label, terms)),
    );
    const applied = applyCustomizationPatches(
      authored,
      [change],
      undefined,
      true,
    );
    assert.ok(applied.status === 'applied');
    const saved = pinCompiledPostings(
      change,
      normalizeApplicationPackage(applied.authored),
    );
    assert.ok(saved?.kind === 'changeSet');
    return saved;
  };
  const saved = save('Supplier bill', choice);
  assert.deepEqual(savedSupplierSettlement(authored, saved), {
    label: 'Supplier bill',
    ...choice,
  });
  // The terms come from the saved change, not from fixed values.
  const other = {
    target: 'northstar.app:entity.location',
    prefix: 'EX',
    paymentLabel: 'Expense payment',
    paymentPrefix: 'EP',
    applicationLabel: 'Expense allocation',
  };
  assert.deepEqual(
    savedSupplierSettlement(authored, save('Site expense', other)),
    { label: 'Site expense', ...other },
  );
  const members = saved.patches;
  const swap = (i: number, j: number) => {
    const next = [...members];
    [next[i], next[j]] = [next[j]!, next[i]!];
    return { ...saved, patches: next };
  };
  const edit = (
    pick: (m: (typeof members)[number]) => boolean,
    change: Record<string, unknown>,
  ) => {
    assert.equal(members.filter(pick).length, 1, 'ambiguous test edit');
    return {
      ...saved,
      patches: members.map((m) => (pick(m) ? { ...m, ...change } : m)),
    };
  };
  const application = members.at(-1)!;
  assert.ok(application.kind === 'declareOpenItemApplication');
  const altered: [string, unknown][] = [
    [
      'allocation label',
      edit(
        (m) => m.kind === 'addRecordType' && m.label === 'Supplier allocation',
        { label: 'Other allocation' },
      ),
    ],
    [
      'application endpoints',
      edit((m) => m.kind === 'declareOpenItemApplication', {
        source: application.target,
        target: application.source,
      }),
    ],
    [
      'application amount',
      edit((m) => m.kind === 'declareOpenItemApplication', {
        amountField: 'northstar.app:field.custom_supplier_bill_amount',
      }),
    ],
    ['application moved', swap(members.length - 1, members.length - 2)],
    ['payment before bill', swap(0, 4)],
    ['extra member', { ...saved, patches: [...members, members.at(-1)] }],
    ['missing member', { ...saved, patches: members.slice(0, -1) }],
    [
      'bill linked to another target',
      edit(
        (m) =>
          m.kind === 'addLink' &&
          m.entity === 'northstar.app:entity.custom_supplier_bill',
        { target: 'northstar.app:entity.location' },
      ),
    ],
  ];
  for (const [name, change] of altered) {
    assert.equal(
      savedSupplierSettlement(authored, change),
      undefined,
      'reopened an altered supplier settlement: ' + name,
    );
    assert.equal(
      matchesLinkedDocument(authored, change),
      false,
      'replay accepted an altered supplier settlement: ' + name,
    );
  }
  // Other change kinds never reopen as a supplier settlement.
  const linked = preparePatchForRecording(
    patch(
      draftLinkedDocument(
        authored,
        'northstar.app:entity.location',
        'Request',
        'number',
        { linesLabel: 'Entries', valueLabel: 'Count' },
      ),
    ),
  );
  assert.ok(matchesLinkedDocument(authored, linked));
  for (const change of [
    linked,
    members[0],
    { kind: 'changeSet', patches: [] },
    null,
    'Supplier bill',
  ])
    assert.equal(savedSupplierSettlement(authored, change), undefined);
});
test('a signed progress chain counts only net quantities on the original plan line', async () => {
  const source = preparePatchForRecording(
    patch(
      draftLinkedDocument(
        authored,
        'northstar.app:entity.location',
        'Incoming requests',
        'exactDecimal',
        {
          linesLabel: 'Entries',
          valueLabel: 'Ordered',
          reference: { label: 'Material', target: 'northstar.app:entity.item' },
          progressLabel: 'Intake',
          progressRateLabel: 'Received rate',
          progressBaseUnit: true,
          stock: 'supply',
        },
      ),
    ),
  );
  const result = applyCustomizationPatches(authored, [source], undefined, true);
  assert.ok(result.status === 'applied');
  const base = result.authored;
  const plan = 'northstar.app:entity.custom_incoming_requests';
  const target = 'northstar.app:entity.custom_intake';
  const givenBack = 'northstar.app:entity.custom_send_back';
  const next = 'northstar.app:entity.custom_bill_quantity';
  const choice = { target, nextLabel: 'Bill quantity' };
  const references = staffLineReferenceTargets(base);
  const offered = staffProgressTargets(base, references);
  assert.deepEqual(
    offered.map((c) => [c.target, c.label, c.sourceLabel]),
    [[target, 'Intake', 'Incoming requests']],
    'the first count did not offer a progress chain',
  );
  for (const [id, subject] of [
    [plan, 'source'],
    [target, 'progress'],
  ] as const) {
    assert.deepEqual(
      staffProgressTargets(
        base,
        references.filter((r) => r.target !== id),
      ),
      [],
      'a progress chain was offered without its ' + subject + ' read',
    );
  }
  const make = (label: string, options = choice) =>
    draftProgressChain(base, label, options);
  assert.equal(
    make('Send back', { ...choice, target: plan }),
    null,
    'a plan was accepted as a progress target',
  );
  assert.equal(
    make('Bill quantity'),
    null,
    'the progress chain accepted colliding labels',
  );
  for (const bad of [' ', 'x'.repeat(81)]) {
    assert.equal(make(bad), null, 'the give-back name was invalid');
    assert.equal(
      make('Send back', { ...choice, nextLabel: bad }),
      null,
      'the next count name was invalid',
    );
  }
  const saved = preparePatchForRecording(patch(make('Send back')));
  assert.ok(saved.kind === 'changeSet');
  assert.equal(saved.patches.length, 8);
  const giveBack = saved.patches[3];
  const count = saved.patches[7];
  assert.ok(
    giveBack?.kind === 'declareLifecycle' && count?.kind === 'declareLifecycle',
  );
  assert.deepEqual(
    giveBack.progress?.cap,
    { kind: 'net', from: target },
    'the give-back was not capped by the first count',
  );
  assert.deepEqual(
    count.progress?.cap,
    { kind: 'net', from: target, minus: givenBack },
    'the next cap omitted the give-back',
  );
  assert.ok(
    matchesLinkedDocument(base, saved),
    'the signed progress chain could not be reproduced',
  );
  const altered = (index: number, replacement: object) => {
    return matchesLinkedDocument(base, {
      ...saved,
      patches: saved.patches.map((m, i) =>
        i === index ? { ...m, ...replacement } : m,
      ),
    });
  };
  assert.equal(
    altered(7, {
      progress: { ...count.progress, cap: { kind: 'net', from: target } },
    }),
    false,
    'approval accepted a missing subtraction',
  );
  assert.equal(
    altered(6, { target: target + '_lines' }),
    false,
    'approval accepted a crossed source',
  );
  assert.equal(
    altered(3, {
      progress: { ...giveBack.progress, cap: { kind: 'net', from: plan } },
    }),
    false,
    'approval accepted a changed progress target',
  );
  const applied = applyCustomizationPatches(base, [saved], undefined, true);
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied),
  );
  assert.deepEqual(
    staffProgressTargets(
      applied.authored,
      staffLineReferenceTargets(applied.authored),
    ),
    [],
    'a second chain was offered on the same progress',
  );
  assert.equal(
    draftProgressChain(applied.authored, 'Other return', {
      target,
      nextLabel: 'Other count',
    }),
    null,
    'the progress chain reused an existing target',
  );
  const built = await compileInSandbox(sandboxRequest([source, saved]));
  assert.ok(
    built.status === 'compiled',
    JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1500),
  );
  const model = parseNormalizedApplicationPackageJson(
    parseSerializedRelease(built.steps[1]!.release).normalizedDefinitionBytes,
  );
  assert.ok(model.languageVersion === 'v6');
  const link = (header: string) => {
    const found = model.progressLinks?.find(
      (l) => l.targetHeaderType === header,
    );
    assert.ok(found);
    const measure = model.progressMeasures?.find(
      (m) => m.id === found.measureId,
    );
    assert.ok(measure);
    assert.equal(measure.sourceLineType, plan + '_lines');
    assert.equal(
      measure.unitField,
      'northstar.app:field.custom_incoming_requests_lines_unit',
    );
    return { id: found.id, cap: measure.cap };
  };
  const first = link(target);
  const returns = link(givenBack);
  assert.deepEqual(returns.cap, { kind: 'link', linkIds: [first.id] });
  assert.deepEqual(
    link(next).cap,
    { kind: 'link', linkIds: [first.id], reduceLinkIds: [returns.id] },
    'the released next count ignored give-backs',
  );
});

test('progress can capture an independent exact unit rate and currency on either plan', () => {
  const choices = {
    linesLabel: 'Entries',
    valueLabel: 'Ordered',
    reference: { label: 'Material', target: 'northstar.app:entity.item' },
    progressLabel: 'Intake',
    progressRateLabel: 'Received rate',
    stock: 'supply',
  } as const;
  const make = (options: Parameters<typeof draftLinkedDocument>[4]) =>
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Requests',
      'exactDecimal',
      options,
    );
  for (const stock of ['supply', 'demand'] as const) {
    const saved = preparePatchForRecording(patch(make({ ...choices, stock })));
    assert.ok(saved.kind === 'changeSet');
    const record = saved.patches.at(-4);
    const lines = saved.patches.at(-3);
    assert.ok(
      record?.kind === 'addRecordType' && lines?.kind === 'addLineTable',
    );
    assert.deepEqual(
      record.fields[1],
      { label: 'Currency', type: 'currency', required: true },
      'the progress header lost its own currency',
    );
    assert.deepEqual(
      lines.fields[2],
      {
        label: 'Received rate',
        type: 'exactDecimal',
        precision: 38,
        scale: 18,
        required: true,
      },
      'the selected progress rate lost precision',
    );
    assert.ok(
      matchesLinkedDocument(authored, saved),
      'the chosen progress rate could not be reproduced',
    );
    const persisted = applyCustomizationPatches(
      authored,
      [saved],
      undefined,
      true,
    );
    assert.ok(
      persisted.status === 'applied',
      JSON.stringify(persisted.status === 'applied' ? null : persisted),
    );
    for (const wrong of [
      { ...record, fields: record.fields.slice(0, 1) },
      {
        ...lines,
        fields: lines.fields.map((c, i) => (i === 2 ? { ...c, scale: 2 } : c)),
      },
    ]) {
      assert.equal(
        matchesLinkedDocument(authored, {
          ...saved,
          patches: saved.patches.map((m): (typeof saved.patches)[number] =>
            m.kind === wrong.kind && (m === record || m === lines) ? wrong : m,
          ),
        }),
        false,
        'approval accepted different progress terms',
      );
    }
  }
  for (const label of [
    '  ',
    'Unit',
    'Quantity',
    'Line number',
    'Origin',
    'x'.repeat(81),
  ]) {
    assert.equal(
      make({ ...choices, progressRateLabel: label }),
      null,
      'expected an independent rate label',
    );
  }
  const plain = {
    linesLabel: choices.linesLabel,
    valueLabel: choices.valueLabel,
    reference: choices.reference,
    stock: choices.stock,
  };
  assert.equal(
    make({ ...plain, progressRateLabel: 'Rate' }),
    null,
    'accepted rate without progress',
  );
  const old = preparePatchForRecording(
    patch(make({ ...plain, progressLabel: 'Intake' })),
  );
  assert.ok(old.kind === 'changeSet' && matchesLinkedDocument(authored, old));
  const header = old.patches.at(-4);
  const entries = old.patches.at(-3);
  assert.ok(
    header?.kind === 'addRecordType' && entries?.kind === 'addLineTable',
  );
  assert.equal(header.fields.length, 1);
  assert.equal(entries.fields.length, 2);
});

test('the linked base unit rule protects both line writes and preserves unselected progress', async () => {
  const choices = {
    linesLabel: 'Entries',
    valueLabel: 'Ordered',
    reference: { label: 'Material', target: 'northstar.app:entity.item' },
    progressLabel: 'Intake',
    progressBaseUnit: true,
    stock: 'supply',
  } as const;
  const make = (options: Parameters<typeof draftLinkedDocument>[4]) =>
    draftLinkedDocument(
      authored,
      'northstar.app:entity.location',
      'Incoming requests',
      'exactDecimal',
      options,
    );
  for (const stock of ['supply', 'demand'] as const) {
    const candidate = make({
      ...choices,
      stock,
      ...(stock === 'supply' && { progressRateLabel: 'Rate' }),
    });
    assert.ok(candidate, 'the selected base unit check was unavailable');
    const saved = preparePatchForRecording(patch(candidate));
    assert.ok(saved.kind === 'changeSet');
    const flow = saved.patches.find((m) => m.kind === 'declareItemFlow');
    assert.ok(
      flow?.kind === 'declareItemFlow' && flow.baseUnitField,
      'the unit rule was omitted',
    );
    const applied = applyCustomizationPatches(
      authored,
      [saved],
      undefined,
      true,
    );
    assert.ok(
      applied.status === 'applied',
      applied.status === 'applied' ? '' : JSON.stringify(applied),
    );
    type UnitRule = Extract<
      CustomizationPatch,
      { kind: 'addValidation' }
    >['rule'];
    const rules = applied.authored.formulaRules as UnitRule[];
    const check = rules?.find(
      (r) =>
        r.targetId === 'northstar.app:entity.custom_incoming_requests_lines',
    );
    assert.ok(check, 'no validation rule on the planned line');
    const replay = applyCustomizationPatches(authored, [saved, flow]);
    assert.ok(
      replay.status === 'applied',
      'updating the same flow lost the base unit rule',
    );
    assert.deepEqual(
      replay.authored.formulaRules,
      rules,
      'the flow duplicated its line check',
    );
    const optional = structuredClone(saved);
    const link = optional.patches.find(
      (m) => m.kind === 'addLink' && m.target === choices.reference.target,
    );
    assert.ok(link);
    Object.assign(link, { required: false });
    assert.equal(
      applyCustomizationPatches(authored, [optional]).status,
      'refused',
      'a missing item could skip the base unit rule',
    );
    assert.deepEqual(
      [...check.boundOperationIds].sort(),
      [
        'northstar.app:operation.custom_incoming_requests_lines_create',
        'northstar.app:operation.custom_incoming_requests_lines_update',
      ],
      'the unit rule lost a line write',
    );
    assert.ok(check.predicate.kind === 'all');
    const [pred, positive] = check.predicate.terms;
    assert.ok(
      positive?.kind === 'comparison' &&
        positive.left.kind === 'field' &&
        positive.right.kind === 'literal',
    );
    assert.equal(
      positive.operator,
      'greaterThan',
      'the plan accepted zero quantity',
    );
    assert.equal(positive.left.fieldId, flow.quantity);
    assert.equal(positive.right.scalar.value, '0');
    assert.ok(
      pred?.kind === 'comparison' &&
        pred.left.kind === 'field' &&
        pred.right.kind === 'path',
    );
    assert.equal(pred.operator, 'equal', 'the unit comparison was reversed');
    assert.equal(
      pred.left.fieldId,
      'northstar.app:field.custom_incoming_requests_lines_unit',
    );
    assert.equal(
      pred.right.fieldId,
      'northstar.app:field.item_base_unit',
      'the item base unit was substituted',
    );
    assert.deepEqual(pred.right.relationIds, [
      'northstar.app:relation.custom_incoming_requests_lines_material',
    ]);
    assert.ok(
      matchesLinkedDocument(authored, saved),
      'the signed unit choice was lost',
    );
    if (stock === 'supply') {
      const built = await compileInSandbox(sandboxRequest([saved]));
      assert.equal(
        built.status,
        'compiled',
        JSON.stringify(built.status === 'compiled' ? null : built).slice(
          0,
          1500,
        ),
      );
    }
    const altered = structuredClone(saved);
    const alteredFlow = altered.patches.find(
      (m) => m.kind === 'declareItemFlow',
    );
    assert.ok(alteredFlow?.kind === 'declareItemFlow');
    Object.assign(alteredFlow, { baseUnitField: alteredFlow.quantity });
    assert.equal(
      matchesLinkedDocument(authored, altered),
      false,
      'approval accepted a different unit field',
    );
    assert.equal(
      applyCustomizationPatches(authored, [altered], undefined, true).status,
      'refused',
      'quantity could become a unit field',
    );
  }
  const { progressLabel, progressBaseUnit, ...plain } = choices;
  assert.equal(
    make({ ...plain, progressBaseUnit }),
    null,
    'accepted base unit without progress',
  );
  const legacy = preparePatchForRecording(
    patch(make({ ...plain, progressLabel })),
  );
  assert.ok(
    legacy.kind === 'changeSet' && matchesLinkedDocument(authored, legacy),
  );
  assert.equal(
    legacy.patches.some(
      (m) => m.kind === 'declareItemFlow' && m.baseUnitField !== undefined,
    ),
    false,
    'legacy proposals gained a validation',
  );
});

test('a linked receipt compiles only the approved unpriced inflow', async () => {
  const location = 'northstar.app:entity.location';
  const source = patch(
    draftLinkedDocument(authored, location, 'Source requests', 'number', {
      linesLabel: 'Entries',
      valueLabel: 'Count',
    }),
  );
  const setup = applyCustomizationPatches(authored, [source], undefined, true);
  assert.ok(setup.status === 'applied');
  const options = {
    linesLabel: 'Entries',
    valueLabel: 'Arrived',
    reference: { target: 'northstar.app:entity.item', label: 'Product' },
    headerReference: {
      target: 'northstar.app:entity.custom_source_requests',
      label: 'Source',
    },
    stock: 'receive' as const,
  };
  const make = (changes: Record<string, unknown> = {}) =>
    draftLinkedDocument(setup.authored, location, 'Intakes', 'exactDecimal', {
      ...options,
      ...changes,
    });
  for (const change of [
    { reference: undefined },
    { headerReference: undefined },
    { headerReference: { target: location, label: 'Elsewhere' } },
    { progressLabel: 'Stages' },
    { stockLimitLabel: 'Maximum' },
  ])
    assert.equal(make(change), null, 'receipt accepted incompatible fields');
  const proposal = make();
  assert.ok(proposal, 'a receipt could not be configured');
  const receipt = preparePatchForRecording(patch(proposal));
  assert.ok(receipt.kind === 'changeSet');
  const lifecycle = receipt.patches.at(-1);
  assert.ok(
    lifecycle?.kind === 'declareLifecycle' && lifecycle.receiveStock,
    'receipt lost its confirmed lifecycle',
  );
  assert.ok(
    matchesLinkedDocument(setup.authored, receipt),
    'receipt could not be reconstructed',
  );
  const forged = structuredClone(receipt);
  const last = forged.patches.at(-1)!;
  assert.ok(last.kind === 'declareLifecycle' && last.receiveStock);
  last.receiveStock.location = last.receiveStock.item;
  assert.equal(
    matchesLinkedDocument(setup.authored, forged),
    false,
    'reconstructed a substituted stock location',
  );
  const applied = applyCustomizationPatches(
    setup.authored,
    [receipt],
    undefined,
    true,
  );
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied).slice(
      0,
      1200,
    ),
  );
  const rules = applied.authored.formulaRules as {
    targetId: string;
    boundOperationIds: string[];
  }[];
  const guard = rules?.find(
    (rule) => rule.targetId === 'northstar.app:entity.custom_intakes_lines',
  );
  assert.deepEqual(
    guard?.boundOperationIds.slice().sort(),
    [
      'northstar.app:operation.custom_intakes_lines_create',
      'northstar.app:operation.custom_intakes_lines_update',
    ],
    'receipt lacked the base unit rule on both writes',
  );
  const operationsBeforeCompile = applied.authored.operations as {
    operationId: string;
    confirmation: string;
    documentPosting?: {
      effect: string;
      costing: string;
      roles: Record<string, string>;
    };
    precondition?: unknown;
  }[];
  const command = operationsBeforeCompile.find(
    (o) =>
      o.operationId ===
      'northstar.app:operation.custom_intakes_action_receive_stock',
  );
  assert.equal(
    command?.confirmation,
    'humanRequired',
    'receipt confirmation was optional',
  );
  assert.equal(
    command.documentPosting?.effect,
    'receive',
    'receipt selected a different direction',
  );
  assert.equal(
    command.documentPosting.costing,
    'quantityOnly',
    'receipt selected valuation',
  );
  for (const action of ['update', 'archive', 'restore']) {
    const edit = operationsBeforeCompile.find(
      (o) =>
        o.operationId === 'northstar.app:operation.custom_intakes_' + action,
    );
    assert.ok(edit?.precondition, 'receipt lost its draft guard on ' + action);
  }
  const wrongRole = structuredClone(applied.authored);
  const changedOp = (
    wrongRole.operations as typeof operationsBeforeCompile
  ).find((o) => o.operationId === command.operationId)!;
  changedOp.documentPosting!.roles.quantity =
    lifecycle.receiveStock.effectiveAt;
  assert.throws(
    () => normalizeApplicationPackage(wrongRole),
    (error: unknown) =>
      error instanceof CanonicalModelError &&
      JSON.stringify(error.diagnostics).includes(
        'CANON_DATE_TIME_CONSUMER_UNSUPPORTED',
      ),
    'receipt time was admitted as a quantity',
  );
  const compiled = await compileInSandbox(sandboxRequest([source, receipt]));
  assert.ok(
    compiled.status === 'compiled',
    'receipt did not compile its time and stock roles ' +
      JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(
        0,
        1700,
      ),
  );
  const release = parseSerializedRelease(compiled.steps.at(-1)!.release);
  const { projectionPayload } = await import('../compiler/helpers.js');
  const { operations } = projectionPayload<{
    operations: {
      operationId: string;
      confirmation: string;
      documentPosting?: {
        bindingVersion: string;
        effect: string;
        costing: string;
        roles: Record<string, string>;
      };
    }[];
  }>(release.compiled, PROJECTION_FAMILY_IDS.operationCatalog);
  const op = operations.find(
    (o) =>
      o.operationId ===
      'northstar.app:operation.custom_intakes_action_receive_stock',
  );
  assert.equal(
    op?.confirmation,
    'humanRequired',
    'receipt lost its human confirmation',
  );
  assert.equal(op.documentPosting?.bindingVersion, 'documentStock/v4');
  assert.equal(op.documentPosting.effect, 'receive');
  assert.equal(op.documentPosting.costing, 'quantityOnly');
  assert.equal(
    op.documentPosting.roles.location,
    'northstar.app:relation.custom_intakes_lines_stock_location',
  );
  assert.equal(
    op.documentPosting.roles.costObject,
    'northstar.app:relation.custom_intakes_source',
  );
});

test('signed stock holds never use a rate or a different planned quantity as the receipt limit', () => {
  const location = 'northstar.app:entity.location';
  const reference = { target: 'northstar.app:entity.item', label: 'Product' };
  const plan = (
    value: 'number' | 'exactDecimal',
    rate: boolean,
    planned = true,
  ) => {
    const draft = patch(
      draftLinkedDocument(authored, location, 'Source requests', value, {
        linesLabel: 'Entries',
        valueLabel: 'Expected units',
        reference,
        columns: rate
          ? [
              { label: 'Unit', format: 'shortCode' },
              { label: 'Rate', format: 'exactDecimal' },
            ]
          : [{ label: 'Unit', format: 'shortCode' }],
        ...(planned ? { stock: 'supply' as const } : {}),
      }),
    );
    assert.ok(draft.kind === 'changeSet');
    return draft;
  };
  const receipt = (source: unknown) => {
    const setup = applyCustomizationPatches(
      authored,
      [patch(source)],
      undefined,
      true,
    );
    assert.ok(setup.status === 'applied');
    return draftLinkedDocument(
      setup.authored,
      location,
      'Arrivals',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference,
        headerReference: {
          target: 'northstar.app:entity.custom_source_requests',
          label: 'Source',
        },
        stock: 'receiveAgainstLines',
      },
    );
  };
  const exact = plan('exactDecimal', false);
  assert.ok(receipt(exact), 'a matching supply quantity must be usable');
  assert.equal(
    receipt(plan('number', true)),
    null,
    'a rate became the cap for a whole-number order',
  );
  assert.equal(
    receipt(plan('exactDecimal', true)),
    null,
    'ambiguous decimal columns were allowed',
  );
  assert.equal(
    receipt(plan('number', true, false)),
    null,
    'a rate became the cap without a plan',
  );
  const flow = exact.patches.at(-1);
  assert.ok(flow?.kind === 'declareItemFlow');
  assert.equal(
    receipt({
      ...exact,
      patches: [
        ...exact.patches.slice(0, -1),
        {
          ...flow,
          quantity:
            'northstar.app:field.custom_source_requests_lines_line_number',
        },
      ],
    }),
    null,
    'a mismatched planned quantity was allowed',
  );
});

test('signed stock holds match the selected source line before posting', async () => {
  const location = 'northstar.app:entity.location';
  const reference = { target: 'northstar.app:entity.item', label: 'Product' };
  const source = patch(
    draftLinkedDocument(authored, location, 'Source requests', 'exactDecimal', {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      reference,
      columns: [{ label: 'Unit', format: 'shortCode' }],
    }),
  );
  const setup = applyCustomizationPatches(authored, [source], undefined, true);
  assert.ok(setup.status === 'applied');
  const make = (base: unknown, label = 'Arrivals') =>
    draftLinkedDocument(base, location, label, 'exactDecimal', {
      linesLabel: 'Entries',
      valueLabel: 'Arrived',
      reference,
      headerReference: {
        target: 'northstar.app:entity.custom_source_requests',
        label: 'Source',
      },
      stock: 'receiveAgainstLines',
    });
  const proposal = make(setup.authored);
  assert.ok(proposal, 'owner could not target the original quantity');
  const receipt = preparePatchForRecording(patch(proposal));
  assert.ok(receipt.kind === 'changeSet');
  assert.ok(
    matchesLinkedDocument(setup.authored, receipt),
    'matched receipt did not replay',
  );
  const lifecycle = receipt.patches.at(-1);
  assert.ok(
    lifecycle?.kind === 'declareLifecycle' &&
      lifecycle.receiveStock &&
      lifecycle.progress?.referenceMatch,
    'matched receipt lost the source comparison',
  );
  const applied = applyCustomizationPatches(
    setup.authored,
    [receipt],
    undefined,
    true,
  );
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied.status === 'applied' ? null : applied).slice(
      0,
      1200,
    ),
  );
  const links = applied.authored.progressLinks as { referenceMatch: unknown }[];
  assert.deepEqual(
    links[0]?.referenceMatch,
    {
      headerRelation: 'northstar.app:relation.custom_arrivals_source',
      sourceReference:
        'northstar.app:relation.custom_source_requests_lines_product',
      targetReference: 'northstar.app:relation.custom_arrivals_lines_product',
    },
    'wrong roles bound to receipt',
  );
  assert.equal(
    make(applied.authored, 'Further arrivals'),
    null,
    'offered a second allowance on the same line',
  );
  const compiled = await compileInSandbox(sandboxRequest([source, receipt]));
  assert.ok(
    compiled.status === 'compiled',
    'matched receipt failed to compile ' +
      JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(
        0,
        1700,
      ),
  );
  const release = parseSerializedRelease(compiled.steps.at(-1)!.release);
  const model = parseNormalizedApplicationPackageJson(
    release.normalizedDefinitionBytes,
  );
  assert.ok(model.languageVersion === 'v6');
  const { bindProgress } =
    await import('../../packages/canonical-model/src/progress.js');
  const { postingOperationReaderFloors } =
    await import('../../packages/canonical-model/src/document-posting-engines.js');
  const { documentPostingReleaseProblem } =
    await import('../../packages/compiler/src/document-posting-admission.js');
  const { projectionPayload } = await import('../compiler/helpers.js');
  const op = projectionPayload(
    release.compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const queries = projectionPayload(
    release.compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  const storage = projectionPayload<{
    relations: {
      relationId: string;
      relationColumn: { physicalName: string };
    }[];
  }>(release.compiled, PROJECTION_FAMILY_IDS.storageTarget);
  assert.deepEqual(
    postingOperationReaderFloors(withoutLineNumbers(model)),
    [124],
    'matched stock needs reader 124',
  );
  assert.equal(bindProgress(model).status, 'bound');
  assert.equal(
    documentPostingReleaseProblem(model, op, queries, storage),
    undefined,
  );
  const match = model.progressLinks![0]!.referenceMatch!;
  const changedStorage = structuredClone(storage);
  const ref = changedStorage.relations.find(
    (r) => r.relationId === match.sourceReference,
  )!;
  ref.relationColumn.physicalName += '_other';
  assert.equal(
    documentPostingReleaseProblem(model, op, queries, changedStorage)?.reason,
    'dependencies',
    'receipt accepted a changed source reference column',
  );
  const changedSubject = structuredClone(model);
  Object.assign(changedSubject.progressLinks![0]!.referenceMatch!, {
    targetReference: lifecycle.receiveStock.location,
  });
  assert.equal(
    bindProgress(changedSubject).status,
    'refused',
    'matched different subject types',
  );
  for (const role of ['costObject', 'item', 'quantity', 'unit'] as const) {
    const altered: V6NormalizedApplicationPackage = structuredClone(model);
    const receiptOp = altered.operations.find(
      (o) =>
        o.operationId ===
        'northstar.app:operation.custom_arrivals_action_receive_stock',
    )!;
    Object.assign(receiptOp.documentPosting!.roles, {
      [role]: lifecycle.receiveStock.location,
    });
    assert.equal(
      bindProgress(altered).status,
      'refused',
      'receipt changed its counted ' + role,
    );
  }
  const edited = structuredClone(receipt);
  const step = edited.patches.at(-1)!;
  assert.ok(step.kind === 'declareLifecycle' && step.progress?.referenceMatch);
  step.progress.referenceMatch.sourceReference = match.targetReference;
  assert.equal(
    matchesLinkedDocument(setup.authored, edited),
    false,
    'accepted a substituted source item',
  );
  assert.deepEqual(
    staffProgressTargets(
      applied.authored,
      staffLineReferenceTargets(applied.authored),
    ),
    [],
    'a held line was offered as confirmed progress',
  );
});

test('a signed supply receipt changes only its published open supply after confirmation', async () => {
  const { itemFlowsOf, stockSettlementRead, RECEIVED_STOCK_SURFACE_READER } =
    await import('../../packages/canonical-model/src/item-flow.js');
  const location = 'northstar.app:entity.location';
  const reference = { target: 'northstar.app:entity.item', label: 'Product' };
  const source = patch(
    draftLinkedDocument(authored, location, 'Source requests', 'exactDecimal', {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      reference,
      columns: [{ label: 'Unit', format: 'shortCode' }],
      stock: 'supply',
    }),
  );
  assert.ok(source.kind === 'changeSet');
  const plan = source.patches.at(-1);
  assert.ok(plan?.kind === 'declareItemFlow');
  const apply = (
    base: Record<string, unknown>,
    proposal: CustomizationPatch,
  ) => {
    const result = applyCustomizationPatches(base, [proposal], undefined, true);
    assert.ok(
      result.status === 'applied',
      JSON.stringify(result.status === 'applied' ? null : result).slice(
        0,
        1200,
      ),
    );
    return result.authored;
  };
  const setup = apply(authored, source);
  const make = (
    base: unknown,
    stock:
      'receiveAgainstSupply' | 'receiveAgainstLines' = 'receiveAgainstSupply',
  ) =>
    draftLinkedDocument(base, location, 'Arrivals', 'exactDecimal', {
      linesLabel: 'Entries',
      valueLabel: 'Arrived',
      reference,
      headerReference: { target: plan.recordType, label: 'Source' },
      stock,
    });
  const replacePlan = (change: Record<string, unknown>) =>
    apply(
      authored,
      patch({
        ...source,
        patches: [...source.patches.slice(0, -1), { ...plan, ...change }],
      }),
    );
  assert.equal(
    make(replacePlan({ direction: 'demand' })),
    null,
    'a demand plan offered to settle incoming stock',
  );
  // ROLLBACK-DRIFT-2: lines with a name of their own (`addLineTable.key`) are
  // that type's lines as much as `<type>_lines`.
  assert.deepEqual(
    receiptLineSource(
      renamedLines(setup, plan.recordType),
      plan.recordType,
      true,
    ),
    renamedLines(
      receiptLineSource(setup, plan.recordType, true),
      plan.recordType,
    ),
    'lines under their own name are offered to no receipt',
  );
  // The offer reads the plan here first; both it and the draft must refuse.
  assert.ok(
    receiptLineSource(setup, plan.recordType, true),
    'the published supply plan was not read',
  );
  assert.equal(
    receiptLineSource(
      replacePlan({ direction: 'demand' }),
      plan.recordType,
      true,
    ),
    null,
    'a demand plan was read as the supply a receipt settles',
  );
  const alreadySettled = replacePlan({
    settled: {
      kind: 'field',
      field: 'northstar.app:field.custom_source_requests_lines_line_number',
    },
  });
  assert.equal(
    make(alreadySettled),
    null,
    'the receipt replaced an existing settlement field',
  );
  const [before] = itemFlowsOf(setup);
  assert.ok(before);
  const plain = patch(make(setup, 'receiveAgainstLines'));
  assert.ok(matchesLinkedDocument(setup, plain));
  assert.deepEqual(
    itemFlowsOf(apply(setup, plain)),
    [before],
    'a quantity hold silently changed supply',
  );
  const receipt = preparePatchForRecording(patch(make(setup)));
  assert.ok(receipt.kind === 'changeSet');
  assert.ok(
    matchesLinkedDocument(setup, receipt),
    'a supply receipt did not replay',
  );
  const flow = receipt.patches.at(-1);
  assert.ok(
    flow?.kind === 'declareItemFlow',
    'missing the confirmed receipt deduction',
  );
  assert.deepEqual(
    flow,
    { ...plan, settled: { kind: 'lineStock' } },
    'a receipt redefined the source plan',
  );
  const altered = structuredClone(receipt);
  Object.assign(altered.patches.at(-1)!, { settled: { kind: 'none' } });
  assert.equal(
    matchesLinkedDocument(setup, altered),
    false,
    'approval accepted a missing receipt deduction',
  );
  assert.equal(
    applyCustomizationPatches(alreadySettled, [receipt], undefined, true)
      .status,
    'refused',
    'a saved receipt replaced another settlement rule',
  );
  const applied = apply(setup, receipt);
  const action = 'northstar.app:operation.custom_arrivals_action_receive_stock';
  assert.deepEqual(
    itemFlowsOf(applied),
    [{ ...before, settledStockOperationId: action }],
    'the receipt did not update the original supply figure exactly once',
  );
  // The arrival settles an order whose lines have a name of their own as well:
  // `declareItemFlow` finds the order by the link of its lines.
  for (const ending of OWN_ENDINGS) {
    const own = <T>(design: T): T =>
      renamedLines(design, plan.recordType, ending);
    assert.deepEqual(
      itemFlowsOf(apply(own(setup), own(receipt))),
      [{ ...own(before), settledStockOperationId: action }],
      `goods cannot be received against lines called ${ending}`,
    );
  }
  const read = stockSettlementRead(applied, action);
  assert.ok(read, 'the original source was missing from the receipt');
  assert.equal(read.hostQuantityFieldId, plan.quantity);
  assert.equal(read.hostItemRelationId, plan.item);
  assert.equal(
    read.takenState,
    'northstar.app:state.custom_arrivals_received',
    'supply counted a receipt before confirmation',
  );
  // LOT-SERIAL-2 raised the shipped pages' own floor above this rung.
  const built = await compileInSandbox({
    ...sandboxRequest([source, receipt]),
    base: withoutNumberInputs(authored),
  });
  assert.ok(
    built.status === 'compiled',
    JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1500),
  );
  const { projectionPayload } = await import('../compiler/helpers.js');
  const { compiled } = parseSerializedRelease(built.steps.at(-1)!.release);
  const catalog = projectionPayload(
    compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  assert.deepEqual(
    stockSettlementRead(catalog, action),
    read,
    'compiled receipt lost its source and confirmation binding',
  );
  const { validateSurfaceLists } =
    await import('../../packages/canonical-model/src/surface-list.js');
  const model = parseNormalizedApplicationPackageJson(
    parseSerializedRelease(built.steps.at(-1)!.release)
      .normalizedDefinitionBytes,
  );
  assert.ok(model.languageVersion === 'v6');
  validateSurfaceLists(model);
  for (const [total, side] of [
    ['on_order', 'plus'],
    ['on_order', 'minus'],
    ['committed', 'plus'],
    ['committed', 'minus'],
  ] as const) {
    const changed: V6NormalizedApplicationPackage = structuredClone(model);
    const stock = changed.surfaces.find(
      (s) => s.surfaceId === 'northstar.app:surface.item_stock_list',
    );
    assert.ok(stock && 'list' in stock && stock.list?.figures);
    const figures = stock.list.figures;
    const sum = figures.sums.find((entry) => entry.settledStock === action);
    const target = figures.totals?.find(
      (entry) =>
        entry.figureId === 'northstar.app:list_figure.item_stock_list_' + total,
    );
    assert.ok(sum && target);
    target[side].push({ figure: sum.figureId });
    assert.throws(
      () => validateSurfaceLists(changed),
      (error: unknown) =>
        error instanceof Error &&
        error.name === 'CanonicalModelError' &&
        'diagnostics' in error &&
        JSON.stringify(error.diagnostics).includes(
          'a receipt can only reduce On order',
        ),
      'a confirmed receipt changed ' + total + ' ' + side,
    );
  }
  const surfaceFloor = (candidate: typeof compiled) =>
    candidate.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(RECEIVED_STOCK_SURFACE_READER, 114);
  assert.ok(
    surfaceFloor(parseSerializedRelease(built.steps[0]!.release).compiled) <
      RECEIVED_STOCK_SURFACE_READER,
    'plain supply raised the receipt reader',
  );
  assert.equal(
    surfaceFloor(compiled),
    RECEIVED_STOCK_SURFACE_READER,
    'an older reader could double count a confirmed receipt',
  );
  assert.match(
    built.steps.at(-1)!.rendered.text,
    /less confirmed receipts on each line/u,
    'approval omitted the receipt deduction',
  );
});

test('a receipt widens both existing stock domains after dispatch is published', async () => {
  const { projectionPayload } = await import('../compiler/helpers.js');
  const { stockReceiveMembers } =
    await import('../../packages/canonical-model/src/inventory-document-posting.js');
  const location = 'northstar.app:entity.location';
  const common = {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    reference: { target: 'northstar.app:entity.item', label: 'Product' },
  };
  const chain: CustomizationPatch[] = [];
  let current = authored;
  const publish = (
    label: string,
    options: Parameters<typeof draftLinkedDocument>[4],
  ) => {
    const change = preparePatchForRecording(
      patch(
        draftLinkedDocument(current, location, label, 'exactDecimal', options),
      ),
    );
    const next = applyCustomizationPatches(current, [change], undefined, true);
    assert.ok(next.status === 'applied');
    current = next.authored;
    chain.push(change);
  };
  publish('Dispatch orders', { ...common, stock: 'demandAndTakeWithCost' });
  publish('Source requests', {
    ...common,
    stock: 'supply',
    columns: [{ label: 'Unit', format: 'shortCode' }],
  });
  publish('Arrivals', {
    ...common,
    valueLabel: 'Arrived',
    stock: 'receiveAgainstSupplyWithCost',
    headerReference: {
      target: 'northstar.app:entity.custom_source_requests',
      label: 'Source',
    },
  });
  const built = await compileInSandbox(sandboxRequest(chain));
  assert.ok(
    built.status === 'compiled',
    'adding a receipt after dispatch was refused as a retype',
  );
  const projections = built.steps.map(
    (step) => parseSerializedRelease(step.release).compiled,
  );
  const transition = projectionPayload<StorageTransitionEnvelope>(
    projections[2]!,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const { movement, transaction } = stockReceiveMembers('northstar.app');
  assert.deepEqual(
    transition.elements
      .filter((e) => e.kind === 'widenEnumDomain')
      .map((e) => e.fieldId)
      .sort(),
    [movement.field, transaction.field].sort(),
    'the receipt did not widen both stock constraints',
  );
  for (const member of [movement, transaction]) {
    const options = (i: number) =>
      projectionPayload<StorageTargetPayloadV1>(
        projections[i]!,
        PROJECTION_FAMILY_IDS.storageTarget,
      )
        .entities.flatMap((e) => e.columns)
        .find((c) => c.canonicalFieldId === member.field)!.fieldContract
        .enumOptionIds;
    const before = options(1);
    assert.ok(
      before.includes(member.issue) &&
        before.includes(member.return) &&
        !before.includes(member.receive),
    );
    assert.deepEqual(
      options(2),
      [...before, member.receive].sort(),
      'the receipt changed an existing stock option',
    );
  }
});

test('a signed priced supply receipt uses its own unit cost and currency without changing quantity-only receipts', async () => {
  const { stockSettlementRead, ITEM_FLOW_LISTS } =
    await import('../../packages/canonical-model/src/item-flow.js');
  const { projectionPayload } = await import('../compiler/helpers.js');
  const location = 'northstar.app:entity.location';
  const reference = { target: 'northstar.app:entity.item', label: 'Product' };
  const source = patch(
    draftLinkedDocument(authored, location, 'Source requests', 'exactDecimal', {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      reference,
      columns: [{ label: 'Unit', format: 'shortCode' }],
      stock: 'supply',
    }),
  );
  assert.ok(source.kind === 'changeSet');
  const plan = source.patches.at(-1);
  assert.ok(plan?.kind === 'declareItemFlow');
  const setup = applyCustomizationPatches(authored, [source], undefined, true);
  assert.ok(setup.status === 'applied');
  const build = (
    stock: 'receiveAgainstSupply' | 'receiveAgainstSupplyWithCost',
  ) => {
    const proposal = draftLinkedDocument(
      setup.authored,
      location,
      'Arrivals',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference,
        columns: [{ label: 'Estimate', format: 'exactDecimal' }],
        headerReference: { target: plan.recordType, label: 'Source' },
        stock,
      },
    );
    assert.ok(proposal, 'no receipt proposal for ' + stock);
    const receipt = preparePatchForRecording(patch(proposal));
    assert.ok(receipt.kind === 'changeSet');
    const step = receipt.patches.at(-2);
    assert.ok(step?.kind === 'declareLifecycle' && step.receiveStock);
    return { receipt, roles: step.receiveStock };
  };
  const plain = build('receiveAgainstSupply');
  assert.ok(matchesLinkedDocument(setup.authored, plain.receipt));
  assert.ok(
    !('unitCost' in plain.roles) && !('currency' in plain.roles),
    'a quantity-only receipt acquired cost fields',
  );
  const { receipt, roles } = build('receiveAgainstSupplyWithCost');
  const unitCost = 'northstar.app:field.custom_arrivals_lines_unit_cost';
  const currency = 'northstar.app:field.custom_arrivals_currency';
  assert.equal(
    roles.unitCost,
    unitCost,
    'the receipt did not bind its own Unit cost',
  );
  assert.equal(
    roles.currency,
    currency,
    'the receipt did not bind its own Currency',
  );
  assert.ok(
    matchesLinkedDocument(setup.authored, receipt),
    'the priced receipt did not replay',
  );
  for (const key of ['unitCost', 'currency'] as const) {
    const changed = structuredClone(receipt);
    const step = changed.patches.at(-2);
    assert.ok(step?.kind === 'declareLifecycle' && step.receiveStock);
    Object.assign(step.receiveStock, {
      [key]:
        key === 'unitCost'
          ? 'northstar.app:field.custom_arrivals_lines_estimate'
          : roles.unit,
    });
    assert.equal(
      matchesLinkedDocument(setup.authored, patch(changed)),
      false,
      'replayed a substituted ' + key,
    );
    if (key === 'unitCost') {
      // The declarative editor can bind a different required decimal.
      // Approval must name what that operation actually reads.
      const alternative = await compileInSandbox(
        sandboxRequest([source, patch(changed)]),
      );
      assert.ok(alternative.status === 'compiled');
      const approval = alternative.steps.at(-1)!.rendered.text;
      assert.ok(
        approval.includes(
          'Each line uses its “Estimate” and the document “Currency” for stock valuation',
        ) && !approval.includes('Each line uses its “Unit cost”'),
        'approval hid the configured cost column',
      );
    }
    Reflect.deleteProperty(step.receiveStock, key);
    assert.equal(
      parseCustomizationPatch(changed).status,
      'invalid',
      'a receipt omitted only ' + key,
    );
  }
  const foreign = structuredClone(receipt);
  const foreignLines = foreign.patches.find((p) => p.kind === 'addLineTable');
  const priceIndex = foreignLines?.fields.findIndex(
    (f) => f.label === 'Unit cost',
  );
  assert.ok(foreignLines && priceIndex !== undefined && priceIndex >= 0);
  foreignLines.fields[priceIndex] = {
    label: 'Unit cost',
    required: true,
    type: 'money',
    currency: { kind: 'fixed', code: 'USD' },
  };
  const conflictingPrice = applyCustomizationPatches(
    setup.authored,
    [patch(foreign)],
    undefined,
    true,
  );
  assert.equal(
    conflictingPrice.status === 'refused' && conflictingPrice.code,
    'CUSTOMIZE_LINE_STOCK_INVALID',
    'a fixed currency amount was treated as a price in the receipt currency',
  );
  for (const change of [{ type: 'number' }, { precision: 37 }, { scale: 17 }]) {
    const changed = structuredClone(receipt);
    const lines = changed.patches.find((p) => p.kind === 'addLineTable');
    const price = lines?.fields.find((f) => f.label === 'Unit cost');
    assert.ok(price);
    if ('type' in change) {
      Reflect.deleteProperty(price, 'precision');
      Reflect.deleteProperty(price, 'scale');
    }
    Object.assign(price, change);
    assert.equal(
      matchesLinkedDocument(setup.authored, patch(changed)),
      false,
      'replayed a Unit cost with altered ' + Object.keys(change)[0],
    );
  }
  const built = await compileInSandbox(sandboxRequest([source, receipt]));
  assert.ok(
    built.status === 'compiled',
    JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1600),
  );
  const step = built.steps.at(-1)!;
  const { compiled, normalizedDefinitionBytes } = parseSerializedRelease(
    step.release,
  );
  const model = parseNormalizedApplicationPackageJson(
    normalizedDefinitionBytes,
  );
  assert.ok(model.languageVersion === 'v6');
  const definition: V6NormalizedApplicationPackage = model;
  for (const [id, label, kind] of [
    [unitCost, 'Unit cost', 'exactDecimalFieldType'],
    [currency, 'Currency', 'textFieldType'],
  ] as const) {
    const field = definition.fields.find((f) => f.fieldId === id);
    assert.equal(field?.presence, 'required', label + ' was optional');
    assert.equal(field.label, label);
    assert.equal(field.fieldType.kind, kind);
    if (field.fieldType.kind === 'exactDecimalFieldType') {
      assert.equal(field.fieldType.precision, 38);
      assert.equal(field.fieldType.scale, 18);
    }
  }
  assert.ok(
    model.logicalFields?.some(
      (f) => f.fieldId === currency && f.logicalType === 'currencyCode',
    ),
    'Currency did not use a stored currency code',
  );
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )?.requiredRuntimeCapability.minimumVersion,
    // LOT-SERIAL-2: its lines name a lot or serial, a later rung than the price.
    STOCK_NUMBER_OPERATION_READER,
    'a priced receipt used an older operation reader',
  );
  assert.deepEqual(
    (
      await import('../../packages/canonical-model/src/document-posting-engines.js')
    ).postingOperationReaderFloors(withoutLineNumbers(model)),
    [125],
    'a priced receipt used an older operation reader',
  );
  const action = 'northstar.app:operation.custom_arrivals_action_receive_stock';
  const catalog = projectionPayload<{
    operations: {
      operationId: string;
      confirmation: string;
      documentPosting?: {
        bindingVersion: string;
        effect: string;
        costing: string;
        roles: Record<string, string>;
      };
    }[];
  }>(compiled, family);
  const op = catalog.operations.find((o) => o.operationId === action);
  assert.equal(op?.confirmation, 'humanRequired');
  assert.equal(
    op.documentPosting?.bindingVersion,
    'documentStock/v5',
    'the priced receipt lost its posting version',
  );
  assert.equal(op.documentPosting.effect, 'receive');
  assert.equal(
    op.documentPosting.costing,
    'actual',
    'a priced receipt did not post actual cost',
  );
  assert.equal(
    op.documentPosting.roles.costObject,
    'northstar.app:relation.custom_arrivals_source',
  );
  assert.equal(
    op.documentPosting.roles.effectiveAt,
    'northstar.app:field.custom_arrivals_received_at',
  );
  assert.equal(op.documentPosting.roles.unitCost, unitCost);
  assert.equal(op.documentPosting.roles.currency, currency);
  const { postedDeliveryPath } =
    await import('../../packages/canonical-model/src/posted-delivery.js');
  const target = 'northstar.app:entity.custom_arrivals_lines';
  const origin = postedDeliveryPath(definition, target);
  assert.ok(origin, 'missing posted delivery path');
  assert.deepEqual(
    origin,
    {
      operationId: action,
      deliveryEntityId: 'northstar.app:entity.custom_arrivals',
      deliveryLineEntityId: target,
      deliveryParentRelationId:
        'northstar.app:relation.custom_arrivals_lines_parent',
      deliveryItemRelationId:
        'northstar.app:relation.custom_arrivals_lines_product',
      deliveryQuantityFieldId:
        'northstar.app:field.custom_arrivals_lines_arrived',
      deliveryUnitFieldId: 'northstar.app:field.custom_arrivals_lines_unit',
      deliveryUnitCostFieldId: unitCost,
      deliveryCurrencyFieldId: currency,
      measureId: 'northstar.app:measure.custom_arrivals',
      linkId: 'northstar.app:link.custom_arrivals',
      orderEntityId: plan.recordType,
      orderLineEntityId: plan.recordType + '_lines',
      orderParentRelationId:
        'northstar.app:relation.custom_source_requests_lines_parent',
      orderItemRelationId: plan.item,
      orderQuantityFieldId: plan.quantity,
      orderUnitFieldId: 'northstar.app:field.custom_source_requests_lines_unit',
      originRelationId: 'northstar.app:relation.custom_arrivals_lines_origin',
    },
    'the charge resolved a different order or delivery',
  );
  // ROLLBACK-DRIFT-2: the record type of lines with a name of their own is
  // read from the definition and from the operation catalog, never their ID.
  for (const ending of OWN_ENDINGS) {
    assert.deepEqual(
      postedDeliveryPath(
        renamedLines(definition, plan.recordType, ending),
        target,
      ),
      renamedLines(origin, plan.recordType, ending),
      `lines under their own name lost their order: ${ending}`,
    );
    assert.equal(
      stockSettlementRead(
        renamedLines(catalog, plan.recordType, ending),
        action,
      )?.hostEntityId,
      plan.recordType,
      `the released action does not know whose lines it settles: ${ending}`,
    );
  }
  assert.equal(
    postedDeliveryPath(definition, origin.orderLineEntityId),
    null,
    'order lines became posted deliveries',
  );
  const link = definition.progressLinks!.find(
    (candidate) => candidate.id === origin.linkId,
  )!;
  const withoutOrigin = {
    ...definition,
    progressLinks: definition.progressLinks!.filter(
      (candidate) => candidate !== link,
    ),
  };
  assert.equal(
    postedDeliveryPath(withoutOrigin, target),
    null,
    'a receipt without an allocation became a posted source',
  );
  assert.equal(
    postedDeliveryPath(
      { ...definition, progressLinks: [...definition.progressLinks!, link] },
      target,
    ),
    null,
    'duplicate receipt paths were accepted',
  );
  assert.equal(
    postedDeliveryPath(
      {
        ...definition,
        operations: definition.operations.filter(
          (o) => o.operationId !== action,
        ),
      },
      target,
    ),
    null,
    'a receipt without a posting operation was selected',
  );
  assert.equal(
    postedDeliveryPath({ ...definition, surfaces: [] }, target),
    null,
    'a receipt outside the supply plan was selected',
  );
  const corrupt = structuredClone(definition);
  const operation = corrupt.operations.find((o) => o.operationId === action)!;
  Object.assign(operation, { confirmation: 'none' });
  assert.equal(
    postedDeliveryPath(corrupt, target),
    null,
    'the path bypassed the progress binder',
  );
  const unpriced = structuredClone(definition);
  const unpricedBlock = unpriced.operations.find(
    (o) => o.operationId === action,
  )!.documentPosting!;
  const quantityRoles = Object.fromEntries(
    Object.entries(unpricedBlock.roles).filter(
      ([key]) => key !== 'currency' && key !== 'unitCost',
    ),
  );
  Object.assign(unpricedBlock, {
    bindingVersion: 'documentStock/v4',
    costing: 'quantityOnly',
    roles: quantityRoles,
  });
  assert.equal(stockSettlementRead(unpriced, action)?.direction, 'supply');
  assert.equal(
    postedDeliveryPath(unpriced, target),
    null,
    'a quantity-only receipt offered a posted price',
  );
  const read = stockSettlementRead(catalog, action);
  assert.ok(read && read.direction === 'supply');
  assert.equal(read.hostQuantityFieldId, plan.quantity);
  assert.equal(read.hostItemRelationId, plan.item);
  assert.equal(read.takenState, 'northstar.app:state.custom_arrivals_received');
  for (const name of ITEM_FLOW_LISTS) {
    const surface = definition.surfaces.find(
      (s) => s.surfaceId === 'northstar.app:surface.' + name,
    );
    assert.ok(surface && 'list' in surface && surface.list?.figures);
    const matches = surface.list.figures.sums.filter(
      (sum) => sum.settledStock === action,
    );
    assert.equal(
      matches.length,
      1,
      'receipt must reduce supply once on ' + name,
    );
    assert.equal(matches[0]!.rows.quantity, plan.quantity);
    assert.equal(matches[0]!.rows.match, plan.item);
    assert.equal(matches[0]!.sum, 'remaining');
  }
  assert.ok(
    step.rendered.text.includes(
      'Each line uses its “Unit cost” and the document “Currency” for stock valuation. By default, confirmation records stock without creating a supplier bill or journal entry.',
    ),
    'review omitted the cost inputs or the limit on supplier bills and journals',
  );
  assert.ok(
    step.rendered.text.includes(
      'With stock accounting, an administrator must enable this action once; it stays on until a design changes how the action works.',
    ) &&
      step.rendered.text.includes(
        'Confirmation debits inventory and credits the accrued liability for unbilled goods in one supported currency.',
      ) &&
      step.rendered.text.includes(
        'Lines with zero booked value have no journal entries.',
      ) &&
      step.rendered.text.includes(
        'Closed books or inactive accounts hold the journal. No supplier bill is created.',
      ),
    'approval omitted the separate receipt accounting decision',
  );
  assert.doesNotMatch(step.rendered.text, /without a cost or journal entry/iu);
  // A separator may be part of either field name. Keep the same fields
  // and switch only the two roles in a declarative receipt.
  const alternateTerms = async (longPrice: boolean) => {
    const other = structuredClone(receipt);
    const header = other.patches.find((p) => p.kind === 'addRecordType');
    const lines = other.patches.find((p) => p.kind === 'addLineTable');
    const lifecycle = other.patches.at(-2);
    const amount = lines?.fields.find((f) => f.label === 'Estimate');
    assert.ok(
      header?.fields &&
        amount &&
        lifecycle?.kind === 'declareLifecycle' &&
        lifecycle.receiveStock,
    );
    amount.label = 'Unit cost and the document FX';
    header.fields.push({
      label: 'FX and the document Currency',
      type: 'currency',
      required: true,
    });
    if (longPrice)
      lifecycle.receiveStock.unitCost =
        'northstar.app:field.custom_arrivals_lines_unit_cost_and_the_document_fx';
    else
      lifecycle.receiveStock.currency =
        'northstar.app:field.custom_arrivals_fx_and_the_document_currency';
    const alternate = await compileInSandbox(
      sandboxRequest([source, patch(other)]),
    );
    assert.ok(alternate.status === 'compiled');
    return alternate.steps.at(-1)!.rendered.text;
  };
  const short = await alternateTerms(false);
  const long = await alternateTerms(true);
  assert.notEqual(
    short,
    long,
    'different valuation bindings produced identical approval terms',
  );
  assert.ok(
    short.includes(
      '“Unit cost” and the document “FX and the document Currency”',
    ),
  );
  assert.ok(
    long.includes(
      '“Unit cost and the document FX” and the document “Currency”',
    ),
  );
});
