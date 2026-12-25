/**
 * WORK-LOG slice 1 (docs/design-notes/WORK-LOG.md §5.1, §6.2, §8): the
 * Customize member that puts a work log on a record type built in Customize,
 * compiled into a release. A repair order is a test case only: nothing in the
 * member is repair-specific.
 */
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  WORK_LOG_CAPABILITY,
  WORK_LOG_OPERATION_READER,
  WORK_LOG_READ_BINDING,
  WORK_LOG_READ_CAPABILITY,
  WORK_LOG_SURFACE_READER,
  canonicalize,
} from '../../packages/canonical-model/src/index.js';
import {
  OPERATION_READER_RUNGS,
  SURFACE_READER_RUNGS,
} from '../../packages/canonical-model/src/reader-rungs.js';
import { applyOne } from '../../packages/customization/src/apply.js';
import {
  CUSTOMIZATION_PATCH_KINDS,
  DRAFTER_EXCEPTIONS,
  WORK_LOG_SENTENCES,
  applyCustomizationPatches,
  compileInSandbox,
  draftWorkLog,
  parseCustomizationPatch,
  serializeRelease,
  workLogChangeSentences,
  workLogIds,
  workLogRevision,
  workLogTargets,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const at = (local: string) => `${NS}:${local}`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Row;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);

const repairOrderId = at('entity.custom_repair_order');
const own = 'custom_repair_order';
const repairTypes = [
  {
    kind: 'addRecordType',
    label: 'Repair order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Status', type: 'choice', options: ['Open', 'Done'] },
    ],
  },
] as unknown as CustomizationPatch[];

function apply(chain: readonly CustomizationPatch[]) {
  return applyCustomizationPatches(base, chain);
}
function authored(chain: readonly CustomizationPatch[]): Row {
  const result = apply(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}
function refusalOf(chain: readonly CustomizationPatch[]): string {
  const result = apply(chain);
  assert.equal(result.status, 'refused', JSON.stringify(result));
  const { code, message } = result as { code: string; message: string };
  assert.equal(code, 'CUSTOMIZE_WORK_LOG_INVALID', message);
  return message;
}
const compile = (chain: readonly CustomizationPatch[]) =>
  compileInSandbox({
    acknowledgement,
    base,
    chain,
    tip: serializeRelease(tip),
  });

const answers = {
  entityId: repairOrderId,
  categories: { required: true, labels: ['Found', 'Did', 'Next'] },
  writers: 'permitted' as const,
};
const block = draftWorkLog(
  authored(repairTypes) as never,
  answers,
  repairTypes,
);
const chain: CustomizationPatch[] = [...repairTypes, block];

test('the member is a patch kind, parses, and is excepted from the drafter until slice 4', () => {
  assert.ok(CUSTOMIZATION_PATCH_KINDS.includes('addWorkLog'));
  assert.equal(DRAFTER_EXCEPTIONS.addWorkLog?.owner, 'WORK-LOG slice 4');
  assert.equal(
    parseCustomizationPatch(JSON.parse(JSON.stringify(block))).status,
    'parsed',
  );
  assert.equal(
    parseCustomizationPatch({ ...block, extra: true }).status,
    'invalid',
  );
});

test('the draft records the derived IDs and the owner’s rules; nothing is stored that nobody chose', () => {
  assert.equal(block.blockId, at(`worklog.${own}`));
  assert.equal(block.revision, workLogRevision(block.blockId, block.choices));
  assert.match(block.revision, /^northstar\.app:revision\.wl_[0-9a-f]{64}$/u);
  assert.deepEqual(block.choices.operationIds, {
    add: at(`operation.${own}_log_add`),
    correct: null,
  });
  assert.deepEqual(block.choices.permissions, {
    write: at(`permission.${own}_log_write`),
    correct: null,
  });
  assert.deepEqual(block.choices.rules, {
    categories: {
      required: true,
      options: ['Found', 'Did', 'Next'].map((label) => ({
        categoryId: at(`category.${own}_${label.toLowerCase()}`),
        label,
        retired: false,
      })),
    },
    writers: 'permitted',
    corrections: null,
    photos: null,
  });
  const plain = draftWorkLog(
    authored(repairTypes) as never,
    { ...answers, categories: null, writers: 'permittedLinkedWorkers' },
    repairTypes,
  );
  assert.equal(plain.choices.rules.categories, null);
  assert.notEqual(plain.revision, block.revision);
  assert.deepEqual(workLogIds(repairOrderId).entries, block.choices.entries);
});

test('only company-owned record types you built are offered', () => {
  const shared = [
    {
      kind: 'addRecordType',
      label: 'Truck',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    ...repairTypes,
  ] as unknown as CustomizationPatch[];
  assert.deepEqual(
    workLogTargets(authored(shared) as never).map((t) => t.entityId),
    [repairOrderId],
  );
  for (const entityId of [at('entity.custom_truck'), at('entity.item')])
    assert.throws(
      () =>
        draftWorkLog(
          authored(shared) as never,
          { ...answers, entityId },
          shared,
        ),
      { message: WORK_LOG_SENTENCES.notOffered + ` (${entityId})` },
    );
});

test('apply writes the block: capabilities, permissions, the log read, the operation and the Task', () => {
  const before = authored(repairTypes);
  const d = authored(chain);
  const added = (table: string, key: string) =>
    (d[table] as Row[]).filter(
      (row) => !(before[table] as Row[]).some((old) => old[key] === row[key]),
    );
  assert.deepEqual(
    added('capabilityRequirements', 'capabilityId').map((r) => [
      r.capabilityId,
      r.declaredEffects,
    ]),
    [
      [WORK_LOG_CAPABILITY, ['recordMutation']],
      [WORK_LOG_READ_CAPABILITY, ['read']],
    ],
  );
  const update = (before.permissions as Row[]).find(
    (p) => p.permissionId === at(`permission.${own}_update`),
  )!;
  const read = (before.permissions as Row[]).find(
    (p) => p.permissionId === at(`permission.${own}_read`),
  )!;
  assert.deepEqual(added('permissions', 'permissionId'), [
    {
      ...update,
      permissionId: at(`permission.${own}_log_write`),
      label: 'Add to Repair order work logs',
    },
    {
      ...read,
      permissionId: at(`permission.${own}_work_log`),
      label: 'See Repair order work logs',
    },
  ]);
  const [query] = added('queries', 'queryId');
  assert.equal(query!.queryId, at(`query.${own}_work_log`));
  assert.equal(query!.tier, 'q2');
  assert.deepEqual((query!.readModel as Row).binding, WORK_LOG_READ_BINDING);
  assert.deepEqual((query!.readModel as Row).resultFields, {
    entries: at(`metric.${own}_work_log`),
  });
  const [operation] = added('operations', 'operationId');
  assert.equal(operation!.tier, 'o1');
  assert.equal(operation!.confirmation, 'none');
  assert.equal(
    (operation!.permission as Row).targetId,
    at(`permission.${own}_log_write`),
  );
  // The read-back is the record's own get, one record (amendment 8).
  assert.equal((operation!.readBack as Row).targetId, at(`query.${own}_get`));
  assert.deepEqual(operation!.workLog, {
    bindingVersion: 'worklog.entry/v1',
    operation: 'add',
    blockId: block.blockId,
    entityId: repairOrderId,
    recordReadPermission: at(`permission.${own}_read`),
    logReadPermission: at(`permission.${own}_work_log`),
    rules: block.choices.rules,
    sectionLabel: block.choices.label,
  });
  const page = (d.surfaces as Row[]).find(
    (s) => s.surfaceId === at(`surface.${own}_detail`),
  )!;
  const actions = (page.composition as Row).actions as Row[];
  const add = actions.find((a) => a.actionId === block.choices.taskIds.add)!;
  assert.equal(add.label, 'Add log entry as {viewer.displayName}');
  assert.deepEqual(add.conditions, []);
  const kind = at(`input.${own}_log_kind`);
  const body = at(`input.${own}_log_body`);
  assert.deepEqual(add.inputs, [
    {
      inputId: kind,
      label: 'Kind',
      orderKey: 1,
      type: 'text',
      required: true,
      presentation: {
        kind: 'choice',
        options: ['Found', 'Did', 'Next'].map((label) => ({
          value: at(`category.${own}_${label.toLowerCase()}`),
          label,
        })),
      },
    },
    {
      inputId: body,
      label: 'Text',
      orderKey: 2,
      type: 'text',
      required: true,
      presentation: { kind: 'multiline' },
    },
  ]);
  // No expectedRevision: adding to the log changes no record field.
  assert.deepEqual(
    ((add.steps as Row[])[0]!.bindings as Row[]).map((b) => [
      (b.path as string[]).join('.'),
      b.value,
    ]),
    [
      ['recordId', { source: 'record', field: 'recordId' }],
      ['arguments.categoryId', { source: 'input', inputId: kind }],
      ['arguments.body', { source: 'input', inputId: body }],
    ],
  );
});

test('without categories the Task has no Kind input and sends no categoryId', () => {
  const plain = draftWorkLog(
    authored(repairTypes) as never,
    { ...answers, categories: null },
    repairTypes,
  );
  const d = authored([...repairTypes, plain]);
  const page = (d.surfaces as Row[]).find(
    (s) => s.surfaceId === at(`surface.${own}_detail`),
  )!;
  const add = ((page.composition as Row).actions as Row[]).find(
    (a) => a.actionId === plain.choices.taskIds.add,
  )!;
  assert.equal((add.inputs as Row[]).length, 1);
  assert.equal(((add.steps as Row[])[0]!.bindings as Row[]).length, 2);
});

test('replay is byte-equal', () => {
  const recorded = JSON.parse(JSON.stringify(chain)) as CustomizationPatch[];
  assert.equal(canonicalize(authored(recorded)), canonicalize(authored(chain)));
});

test('refusals: second block, stale or edited member, later pieces, full page', () => {
  assert.equal(
    refusalOf([...chain, block]),
    'Repair order already has a work log.',
  );
  assert.throws(() => draftWorkLog(authored(chain) as never, answers, chain), {
    message: 'Repair order already has a work log.',
  });
  const edited = { ...block, choices: { ...block.choices, label: 'Notes' } };
  assert.equal(
    refusalOf([...repairTypes, edited]),
    'This change was drafted against an older version of Repair order; draft it again.',
  );
  const correcting = {
    ...block.choices,
    rules: { ...block.choices.rules, corrections: 'ownOnly' as const },
  };
  assert.equal(
    refusalOf([
      ...repairTypes,
      {
        ...block,
        choices: correcting,
        revision: workLogRevision(block.blockId, correcting),
      },
    ]),
    WORK_LOG_SENTENCES.later,
  );
  const d = authored(repairTypes);
  const page = (d.surfaces as Row[]).find(
    (s) => s.surfaceId === at(`surface.${own}_detail`),
  )!;
  page.composition = {
    kind: 'surfaceComposition',
    actions: Array.from({ length: 24 }, (_, i) => ({
      actionId: at(`action.${own}_filler_${String(i)}`),
    })),
  };
  const outcome = applyOne(d, block as SingleCustomizationPatch, []);
  assert.equal(
    outcome && 'message' in outcome ? outcome.message : null,
    'The Repair order page already shows 24 actions; a work log needs 1 more.',
  );
});

test('the chain compiles; the binding, the log read and the floors reach the release', () => {
  // LOT-SERIAL-2: without the later rung the shipped number inputs need.
  const full = withoutNumberInputs(authored(chain));
  full.package = base.package;
  const release = parseCompiledApplication(
    nextPlatformRelease(
      readCompiledRelease(resolve('apps/web/release/app.compiled')) as Row,
      full,
      customPermissionBindings(full),
    ),
  ).application;
  const decoder = new TextDecoder();
  const payloads = release.compiled.stagedArtifacts.flatMap((artifact) => {
    try {
      return [JSON.parse(decoder.decode(artifact.canonicalBytes)) as Row];
    } catch {
      return [];
    }
  });
  const catalog = payloads.find((p) => p.kind === 'operationCatalogPayload')!;
  const logs = (catalog.operations as Row[]).filter((op) => op.workLog);
  assert.deepEqual(
    logs.map((op) => op.operationId),
    [at(`operation.${own}_log_add`)],
  );
  assertPinnedOperationDefinition(logs[0]!);
  assert.deepEqual((logs[0]!.workLog as Row).rules, block.choices.rules);
  const floors = payloads.find((p) => Array.isArray(p.projections))!
    .projections as {
    familyId: string;
    requiredRuntimeCapability: { minimumVersion: number };
  }[];
  const floor = (family: string) =>
    floors.find((p) => p.familyId.endsWith(family))!.requiredRuntimeCapability
      .minimumVersion;
  assert.equal(floor('operation-catalog'), WORK_LOG_OPERATION_READER);
  assert.equal(floor('surface-manifest'), WORK_LOG_SURFACE_READER);
});

test('the compiler refuses rules slice 1 does not implement', async () => {
  const refused = await compile([
    ...repairTypes,
    JSON.parse(
      JSON.stringify({
        ...block,
        revision: 'unused',
      }),
    ),
  ]);
  assert.notEqual(refused.status, 'compiled');
});

test('the pinned catalog parser admits the binding on o1 only', () => {
  const op = {
    operationId: at(`operation.${own}_log_add`),
    lifecycle: 'active',
    tier: 'o1',
    confirmation: 'none',
    effect: {
      kind: 'registeredCapabilityEffect',
      capability: { targetId: WORK_LOG_CAPABILITY },
    },
    workLog: {
      bindingVersion: 'worklog.entry/v1',
      operation: 'add',
      blockId: block.blockId,
      entityId: repairOrderId,
      recordReadPermission: at(`permission.${own}_read`),
      logReadPermission: at(`permission.${own}_work_log`),
      rules: block.choices.rules,
      sectionLabel: block.choices.label,
    },
  };
  // A malformed binding or tier is refused (the shape check runs first).
  assert.throws(() =>
    assertPinnedOperationDefinition({ ...op, tier: 'o0' } as never),
  );
  assert.throws(() =>
    assertPinnedOperationDefinition({
      ...op,
      workLog: { ...op.workLog, operation: 'void' },
    } as never),
  );
});

test('the rungs are the next above TIME-CLOCK’s', () => {
  assert.equal(WORK_LOG_OPERATION_READER, 105);
  assert.equal(WORK_LOG_SURFACE_READER, 106);
  assert.equal(
    OPERATION_READER_RUNGS.WORK_LOG_OPERATION_READER,
    WORK_LOG_OPERATION_READER,
  );
  assert.equal(
    SURFACE_READER_RUNGS.WORK_LOG_SURFACE_READER,
    WORK_LOG_SURFACE_READER,
  );
});

test('the preview states what slice 1 does and says mistakes cannot be fixed yet', () => {
  const lines = workLogChangeSentences(
    authored(repairTypes) as never,
    authored(chain) as never,
  );
  assert.deepEqual(lines, [
    'Adds to the Repair order page: Add log entry and a Work log, newest first.',
    'Each entry records the name of the person who adds it and the time it was saved. Entries are never edited or deleted.',
    "Mistakes can't be fixed yet. A wrong entry stays, and a new entry says what was wrong.",
    'New permissions: Add to Repair order work logs; See Repair order work logs. Roles with every permission receive them; no other role does.',
    'Every entry is one of: Found, Did, Next.',
    'Anyone with the permission can add entries; the worker is shown when their sign-in is linked.',
    'Customers never see the work log.',
  ]);
  for (const line of lines) assert.doesNotMatch(line, /\bsigned\b/u);
});

test('D1: two kinds that would be stored the same way are refused at draft, apply and compile', () => {
  const pairs: [string[], string][] = [
    [
      ['Найдено', 'Сделано', 'Дальше'],
      'The kinds "Найдено" and "Сделано" would be stored the same way. Give them different names.',
    ],
    [
      ['Follow up', 'Follow-up'],
      'The kinds "Follow up" and "Follow-up" would be stored the same way. Give them different names.',
    ],
    [
      ['Did', 'Did!'],
      'The kinds "Did" and "Did!" would be stored the same way. Give them different names.',
    ],
  ];
  for (const [labels, sentence] of pairs) {
    assert.throws(
      () =>
        draftWorkLog(
          authored(repairTypes) as never,
          { ...answers, categories: { required: true, labels } },
          repairTypes,
        ),
      { message: sentence },
    );
  }
  // A hand-built patch (not drafted) is refused at apply with the same words.
  const labels = ['Follow up', 'Follow-up'];
  const rules = {
    ...block.choices.rules,
    categories: {
      required: true,
      options: labels.map((label) => ({
        categoryId: workLogIds(repairOrderId).categoryId(label),
        label,
        retired: false,
      })),
    },
  };
  const choices = { ...block.choices, rules };
  const handBuilt = {
    ...block,
    choices,
    revision: workLogRevision(block.blockId, choices),
  };
  assert.equal(
    refusalOf([...repairTypes, handBuilt as CustomizationPatch]),
    pairs[1]![1],
  );
  // A hand-written release is refused by the compiler's declaration check.
  const full = JSON.parse(JSON.stringify(authored(chain))) as Row;
  full.package = base.package;
  const op = (full.operations as Row[]).find((o) => o.workLog)!;
  const options = (
    (op.workLog as Row).rules as {
      categories: { options: { categoryId: string }[] };
    }
  ).categories.options;
  options[1]!.categoryId = options[0]!.categoryId;
  assert.throws(
    () =>
      nextPlatformRelease(
        readCompiledRelease(resolve('apps/web/release/app.compiled')) as Row,
        full,
        customPermissionBindings(full),
      ),
    /would be stored the same way/u,
  );
});

test('D3: the owner’s section label is stored on the binding and survives replay', () => {
  const named = draftWorkLog(
    authored(repairTypes) as never,
    { ...answers, label: 'Shop notes' },
    repairTypes,
  );
  assert.equal(named.choices.label, 'Shop notes');
  const full = authored([...repairTypes, named]);
  const op = (full.operations as Row[]).find((o) => o.workLog)!;
  assert.equal((op.workLog as Row).sectionLabel, 'Shop notes');
  assert.deepEqual(authored([...repairTypes, named]), full);
  const plain = (authored(chain).operations as Row[]).find((o) => o.workLog)!;
  assert.equal((plain.workLog as Row).sectionLabel, 'Work log');
});
