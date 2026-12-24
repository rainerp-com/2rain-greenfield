/**
 * TIME-CLOCK slice 1 (docs/design-notes/TIME-CLOCK.md §5.1, §5.2, §6.2;
 * confirm read A3, A5): the Customize members that let people clock in and
 * out on a record type built in Customize, compiled into a release. A repair
 * order and a delivery are test cases only: nothing in the members is
 * repair-specific.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  TIME_CAPABILITY,
  TIME_CLOCK_OPERATION_READER,
  TIME_CLOCK_SURFACE_READER,
  TIME_ENTRIES_READ_BINDING,
  TIME_ENTRIES_READ_CAPABILITY,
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
  RECOMMENDED_TIME_CLOCK_RULES,
  TIME_CLOCK_SENTENCES,
  applyCustomizationPatches,
  compileInSandbox,
  draftTimeClockRules,
  draftTimeEntries,
  parseCustomizationPatch,
  serializeRelease,
  timeClockChangeSentences,
  timeClockRulesRevision,
  timeEntriesIds,
  timeEntriesRevision,
  timeEntriesTargets,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  deliveryId,
  repairOrderId,
  timeClockChain,
  timeClockReleaseWithoutNumbers,
  timeClockTypes,
} from '../helpers/time-clock-fixture.js';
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
  assert.equal(code, 'CUSTOMIZE_TIME_CLOCK_INVALID', message);
  return message;
}
async function compile(chain: readonly CustomizationPatch[]) {
  return compileInSandbox({
    acknowledgement,
    base,
    chain,
    tip: serializeRelease(tip),
  });
}
const types = timeClockTypes;
const repairTypes = [types[0]!];
const [block, rules] = draftTimeEntries(
  authored(repairTypes) as never,
  { entityId: repairOrderId },
  repairTypes,
) as readonly [
  Extract<SingleCustomizationPatch, { kind: 'addTimeEntries' }>,
  Extract<SingleCustomizationPatch, { kind: 'setTimeClockRules' }>,
];
const repairChain: CustomizationPatch[] = [
  ...repairTypes,
  { kind: 'changeSet', patches: [block, rules!] },
];
const own = 'custom_repair_order';

// ------------------------------------------------------------- parse, draft

test('both members are patch kinds, parse, and are excepted from the drafter until slice 3', () => {
  for (const kind of ['addTimeEntries', 'setTimeClockRules'] as const) {
    assert.ok(CUSTOMIZATION_PATCH_KINDS.includes(kind), kind);
    const exception = DRAFTER_EXCEPTIONS[kind];
    assert.equal(exception?.since, '2026-12-08', kind);
    assert.equal(exception?.owner, 'TIME-CLOCK slice 3', kind);
  }
  for (const member of [block, rules!, repairChain[1]!])
    assert.equal(
      parseCustomizationPatch(JSON.parse(JSON.stringify(member))).status,
      'parsed',
    );
  // A later slice's correction IDs and an unknown key are refused by shape.
  assert.equal(
    parseCustomizationPatch({ ...block, extra: true }).status,
    'invalid',
  );
});

test('the draft records the derived IDs and brings the recommended rules once', () => {
  assert.deepEqual(block, {
    kind: 'addTimeEntries',
    entityId: repairOrderId,
    blockId: at(`time.${own}`),
    revision: timeEntriesRevision(at(`time.${own}`), block.choices),
    choices: {
      label: 'Time',
      operationIds: {
        clockIn: at(`operation.${own}_clock_in`),
        clockOut: at(`operation.${own}_clock_out`),
        correct: null,
      },
      taskIds: {
        clockIn: at(`action.${own}_clock_in`),
        clockOut: at(`action.${own}_clock_out`),
        correct: null,
      },
      entries: {
        queryId: at(`query.${own}_time_entries`),
        readPermission: at(`permission.${own}_time_entries`),
      },
      permissions: { clock: at(`permission.${own}_clock`), correct: null },
    },
  });
  assert.match(block.revision, /^northstar\.app:revision\.te_[0-9a-f]{64}$/u);
  assert.deepEqual(rules, {
    kind: 'setTimeClockRules',
    revision: timeClockRulesRevision(NS, RECOMMENDED_TIME_CLOCK_RULES),
    choices: { overlap: 'refuse', flagOpenAfterHours: 12, selfCorrect: 'none' },
  });
  assert.match(rules!.revision, /^northstar\.app:revision\.tcr_[0-9a-f]{64}$/u);
  // A second block, drafted after the first, brings no second rules member,
  // whether the rules are in the chain or already in the release.
  const both = [...types];
  const afterRules = [...both, { kind: 'changeSet', patches: [block, rules!] }];
  const second = draftTimeEntries(
    authored(afterRules as CustomizationPatch[]) as never,
    { entityId: deliveryId },
    afterRules as CustomizationPatch[],
  );
  assert.equal(second.length, 1);
  assert.equal(second[0].blockId, at('time.custom_delivery'));
  // A custom heading is recorded in choices and changes the revision only.
  const [headed] = draftTimeEntries(
    authored(repairTypes) as never,
    { entityId: repairOrderId, label: 'Hours' },
    repairTypes,
  );
  assert.equal(headed.choices.label, 'Hours');
  assert.notEqual(headed.revision, block.revision);
  assert.equal(headed.blockId, block.blockId);
  assert.deepEqual(
    timeEntriesIds(repairOrderId).taskIds,
    block.choices.taskIds,
  );
});

/**
 * OWNER-REPAIR-1 (review N5): a stored change is applied again on every later
 * design and upgrade, and must give the same bytes. This chain, its words and
 * the digest were recorded at 817c849c7, before that packet.
 */
test('a design stored for a type named in the plural replays to the same bytes', () => {
  const own = 'custom_jobs';
  const rows = authored([
    {
      kind: 'addRecordType',
      label: 'Jobs',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addTimeEntries',
          entityId: at(`entity.${own}`),
          blockId: at(`time.${own}`),
          revision: at(
            'revision.te_80925e87ffa518a0c0c0635a6d9a61c3608892651ab3c7049ecd9c3c37e490cc',
          ),
          choices: {
            label: 'Time',
            operationIds: {
              clockIn: at(`operation.${own}_clock_in`),
              clockOut: at(`operation.${own}_clock_out`),
              correct: null,
            },
            taskIds: {
              clockIn: at(`action.${own}_clock_in`),
              clockOut: at(`action.${own}_clock_out`),
              correct: null,
            },
            entries: {
              queryId: at(`query.${own}_time_entries`),
              readPermission: at(`permission.${own}_time_entries`),
            },
            permissions: {
              clock: at(`permission.${own}_clock`),
              correct: null,
            },
          },
        },
        {
          kind: 'setTimeClockRules',
          revision: at(
            'revision.tcr_fd42b7f6684d3e0d65f8187166d2ab9cf9a7939267a1e23d2756ee83f3db1dc1',
          ),
          choices: {
            overlap: 'refuse',
            flagOpenAfterHours: 12,
            selfCorrect: 'none',
          },
        },
      ],
    },
  ] as unknown as CustomizationPatch[]);
  const written = (key: string, idKey: string) =>
    (rows[key] as Row[]).filter((row) => String(row[idKey]).includes(own));
  const permissions = written('permissions', 'permissionId');
  assert.deepEqual(
    permissions.slice(-2).map((row) => row.label),
    ['Clock in on Jobss', 'See Jobs time'],
    'a stored design is applied with other words than before',
  );
  assert.equal(
    createHash('sha256')
      .update(
        canonicalize({
          permissions,
          operations: written('operations', 'operationId'),
          queries: written('queries', 'queryId'),
          rules: rows.timeClockRules,
        } as never),
      )
      .digest('hex'),
    '83ee35075fb83967c3b404bac3b873ab8052a54951fd67972a0814b84938a9f2',
  );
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
  const offered = timeEntriesTargets(authored(shared) as never).map(
    (t) => t.entityId,
  );
  assert.deepEqual(offered, [repairOrderId]);
  for (const entityId of [at('entity.custom_truck'), at('entity.item')])
    assert.throws(
      () => draftTimeEntries(authored(shared) as never, { entityId }, shared),
      { message: TIME_CLOCK_SENTENCES.notOffered + ` (${entityId})` },
    );
});

// --------------------------------------------------------------- apply

test('apply writes the block: capabilities, permissions, the Time read, operations and Tasks', () => {
  const before = authored(repairTypes);
  const d = authored(repairChain);
  const added = <T extends Row>(table: string, key: string) =>
    (d[table] as T[]).filter(
      (row) => !(before[table] as T[]).some((old) => old[key] === row[key]),
    );
  assert.deepEqual(
    added('capabilityRequirements', 'capabilityId').map((r) => [
      r.capabilityId,
      r.declaredEffects,
    ]),
    [
      [TIME_CAPABILITY, ['recordMutation']],
      [TIME_ENTRIES_READ_CAPABILITY, ['read']],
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
      permissionId: at(`permission.${own}_clock`),
      label: 'Clock in on Repair orders',
    },
    {
      ...read,
      permissionId: at(`permission.${own}_time_entries`),
      label: 'See Repair order time',
    },
  ]);
  const [query] = added('queries', 'queryId');
  assert.equal(query!.queryId, at(`query.${own}_time_entries`));
  assert.equal(query!.tier, 'q2');
  assert.equal(query!.queryType, 'get');
  assert.deepEqual(query!.readModel, {
    capability: {
      kind: 'capabilityReference',
      targetId: TIME_ENTRIES_READ_CAPABILITY,
      schemaVersion: 'v6',
    },
    binding: TIME_ENTRIES_READ_BINDING,
    queries: {
      owner: {
        kind: 'queryReference',
        targetId: at(`query.${own}_get`),
        schemaVersion: 'v6',
      },
    },
    resultFields: { entries: at(`metric.${own}_time_entries`) },
  });
  const operations = added('operations', 'operationId');
  assert.deepEqual(
    operations.map((op) => [
      op.operationId,
      op.tier,
      op.confirmation,
      (op.permission as Row).targetId,
      (op.readBack as Row).targetId,
      ((op.effect as Row).capability as Row).targetId,
      op.timeClock,
    ]),
    (['clockIn', 'clockOut'] as const).map((operation) => [
      block.choices.operationIds[operation],
      'o1',
      'none',
      at(`permission.${own}_clock`),
      at(`query.${own}_get`),
      TIME_CAPABILITY,
      {
        bindingVersion: 'time.entry/v1',
        operation,
        blockId: block.blockId,
        entityId: repairOrderId,
        recordReadPermission: at(`permission.${own}_read`),
      },
    ]),
  );
  const page = (d.surfaces as Row[]).find(
    (s) => s.surfaceId === at(`surface.${own}_detail`),
  )!;
  const actions = (page.composition as Row).actions as Row[];
  const clockIn = actions.find(
    (a) => a.actionId === block.choices.taskIds.clockIn,
  )!;
  const clockOut = actions.find(
    (a) => a.actionId === block.choices.taskIds.clockOut,
  )!;
  assert.equal(clockIn.label, 'Clock in as {timeClock.myName}');
  assert.equal(clockOut.label, 'Clock out as {timeClock.myName}');
  const mine = (field: string) => ({ source: 'timeClock', field });
  assert.deepEqual(clockIn.conditions, [
    { value: mine('myOpenEntryId'), operator: 'equals', compare: null },
  ]);
  assert.deepEqual(clockOut.conditions, [
    { value: mine('myOpenEntryId'), operator: 'notEquals', compare: null },
  ]);
  assert.deepEqual(clockIn.inputs, []);
  // Clock in sends exactly {recordId}: no arguments, no expectedRevision.
  assert.deepEqual(
    (clockIn.steps as Row[]).map((s) => s.bindings),
    [[{ path: ['recordId'], value: { source: 'record', field: 'recordId' } }]],
  );
  const note = at(`input.${own}_clock_out_note`);
  assert.deepEqual(clockOut.inputs, [
    {
      inputId: note,
      label: 'Note',
      orderKey: 1,
      type: 'text',
      required: false,
      presentation: { kind: 'multiline' },
    },
  ]);
  assert.deepEqual(
    ((clockOut.steps as Row[])[0]!.bindings as Row[]).map((b) => [
      (b.path as string[]).join('.'),
      b.value,
    ]),
    [
      ['recordId', { source: 'record', field: 'recordId' }],
      ['arguments.entryId', mine('myOpenEntryId')],
      ['arguments.entryRevision', mine('myOpenRevision')],
      ['arguments.note', { source: 'input', inputId: note }],
    ],
  );
  assert.deepEqual(d.timeClockRules, {
    revision: rules!.revision,
    ...RECOMMENDED_TIME_CLOCK_RULES,
  });
});

test('replay is byte-equal: the recorded members apply to the same bytes', () => {
  const recorded = JSON.parse(
    JSON.stringify(repairChain),
  ) as CustomizationPatch[];
  assert.equal(
    canonicalize(authored(recorded)),
    canonicalize(authored(repairChain)),
  );
  const chain = timeClockChain(base);
  assert.equal(
    canonicalize(authored(JSON.parse(JSON.stringify(chain)))),
    canonicalize(authored(chain)),
  );
});

// --------------------------------------------------------------- refusals

test('a type not built in Customize, or shared by every company, is refused in plain words', () => {
  const shared = [
    {
      kind: 'addRecordType',
      label: 'Truck',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  ] as unknown as CustomizationPatch[];
  const truck = at('entity.custom_truck');
  const ids = timeEntriesIds(truck);
  const choices = { ...block.choices, ...pick(ids) };
  const member = {
    kind: 'addTimeEntries' as const,
    entityId: truck,
    blockId: ids.blockId,
    revision: timeEntriesRevision(ids.blockId, choices),
    choices,
  };
  assert.equal(
    refusalOf([...shared, member]),
    'Time entries need a company-owned record type you built, or its lines.',
  );
  const item = at('entity.item');
  const itemIds = timeEntriesIds(item);
  const itemChoices = { ...block.choices, ...pick(itemIds) };
  assert.equal(
    refusalOf([
      {
        kind: 'addTimeEntries',
        entityId: item,
        blockId: itemIds.blockId,
        revision: timeEntriesRevision(itemIds.blockId, itemChoices),
        choices: itemChoices,
      },
    ]),
    'Time entries need a company-owned record type you built, or its lines.',
  );
});
function pick(ids: ReturnType<typeof timeEntriesIds>) {
  return {
    operationIds: ids.operationIds,
    taskIds: ids.taskIds,
    entries: ids.entries,
    permissions: ids.permissions,
  };
}

test('a second block on the same type is refused', () => {
  assert.equal(
    refusalOf([...repairChain, block]),
    'Repair order already records time.',
  );
  // The drafter refuses it first, in the same words.
  assert.throws(
    () =>
      draftTimeEntries(
        authored(repairChain) as never,
        { entityId: repairOrderId },
        repairChain,
      ),
    { message: 'Repair order already records time.' },
  );
});

test('a page with too many actions is refused with its count', () => {
  const d = authored([...repairTypes, rules!]);
  const page = (d.surfaces as Row[]).find(
    (s) => s.surfaceId === at(`surface.${own}_detail`),
  )!;
  // Fill the page to 23 actions.
  const actions = Array.from({ length: 23 }, (_, i) => ({
    actionId: at(`action.${own}_filler_${String(i)}`),
  }));
  page.composition = { kind: 'surfaceComposition', actions };
  const outcome = applyOne(d, block, []);
  assert.equal(
    outcome && 'message' in outcome ? outcome.message : null,
    'The Repair order page already shows 23 actions; time entries need 2 more.',
  );
});

test('a stale or edited member is refused, never re-derived', () => {
  const edited = { ...block, choices: { ...block.choices, label: 'Hours' } };
  assert.equal(
    refusalOf([...repairTypes, rules!, edited]),
    'This change was drafted against an older version of Repair order; draft it again.',
  );
  const renamedChoices = {
    ...block.choices,
    operationIds: {
      ...block.choices.operationIds,
      clockIn: at(`operation.${own}_start`),
    },
  };
  assert.equal(
    refusalOf([
      ...repairTypes,
      rules!,
      {
        ...block,
        choices: renamedChoices,
        revision: timeEntriesRevision(block.blockId, renamedChoices),
      },
    ]),
    'This change was drafted against an older version of Repair order; draft it again.',
  );
  const correcting = {
    ...block.choices,
    permissions: {
      ...block.choices.permissions,
      correct: at(`permission.${own}_correct`),
    },
  };
  assert.equal(
    refusalOf([
      ...repairTypes,
      rules!,
      {
        ...block,
        choices: correcting,
        revision: timeEntriesRevision(block.blockId, correcting),
      },
    ]),
    'Correcting time is not available yet.',
  );
});

test('rules: a new member supersedes; rules nobody wrote and stale revisions are refused', () => {
  const eight = draftTimeClockRules(NS, {
    ...RECOMMENDED_TIME_CLOCK_RULES,
    flagOpenAfterHours: 8,
  });
  const d = authored([...repairChain, eight]);
  assert.deepEqual(d.timeClockRules, {
    revision: eight.revision,
    ...RECOMMENDED_TIME_CLOCK_RULES,
    flagOpenAfterHours: 8,
  });
  assert.equal(
    refusalOf([{ ...eight, revision: rules!.revision }]),
    'This change was drafted against older time rules; draft it again.',
  );
  const foreign = structuredClone(base);
  foreign.timeClockRules = { ...(d.timeClockRules as Row) };
  const result = applyCustomizationPatches(foreign, [eight]);
  assert.equal(result.status, 'refused');
  assert.equal(
    (result as { message: string }).message,
    'The time rules were changed outside Customize.',
  );
});

// ------------------------------------------------------- compile, floors

test('the chain compiles; operations, rules and floors reach the release', () => {
  const release = parseCompiledApplication(
    timeClockReleaseWithoutNumbers(),
  ).application;
  const decoder = new TextDecoder();
  const payloads = release.compiled.stagedArtifacts.flatMap((artifact) => {
    try {
      return [JSON.parse(decoder.decode(artifact.canonicalBytes)) as Row];
    } catch {
      return [];
    }
  });
  const storage = payloads.find((p) => p.kind === 'storageTargetPayload')!;
  const rulesMember = storage.timeClockRules as Row;
  assert.deepEqual(Object.keys(rulesMember).sort(), [
    'flagOpenAfterHours',
    'overlap',
    'revision',
    'selfCorrect',
  ]);
  assert.equal(rulesMember.overlap, 'refuse');
  assert.equal(rulesMember.flagOpenAfterHours, 12);
  const catalog = payloads.find((p) => p.kind === 'operationCatalogPayload')!;
  const clocks = (catalog.operations as Row[]).filter((op) => op.timeClock);
  assert.deepEqual(clocks.map((op) => op.operationId).sort(), [
    at('operation.custom_delivery_clock_in'),
    at('operation.custom_delivery_clock_out'),
    at(`operation.${own}_clock_in`),
    at(`operation.${own}_clock_out`),
  ]);
  for (const op of clocks) {
    // The pinned catalog parser admits the binding and its input contract.
    const contract = op.inputContract as Row;
    assertPinnedOperationDefinition(op);
    assert.deepEqual(contract.closedArgumentKeys, [
      'arguments',
      'expectedRevision',
      'recordId',
    ]);
  }
  // A clock on any other tier is refused by the parser.
  assert.throws(() =>
    assertPinnedOperationDefinition({ ...clocks[0]!, tier: 'o0' }),
  );
  assert.throws(() =>
    assertPinnedOperationDefinition({
      ...clocks[0]!,
      timeClock: { ...(clocks[0]!.timeClock as Row), operation: 'void' },
    }),
  );
  const floors = payloads.find((p) => Array.isArray(p.projections))!
    .projections as {
    familyId: string;
    requiredRuntimeCapability: { minimumVersion: number };
  }[];
  const floor = (family: string) =>
    floors.find((p) => p.familyId.endsWith(family))!.requiredRuntimeCapability
      .minimumVersion;
  assert.equal(floor('operation-catalog'), TIME_CLOCK_OPERATION_READER);
  assert.equal(floor('surface-manifest'), TIME_CLOCK_SURFACE_READER);
  assert.equal(
    OPERATION_READER_RUNGS.TIME_CLOCK_OPERATION_READER,
    TIME_CLOCK_OPERATION_READER,
  );
  assert.equal(
    SURFACE_READER_RUNGS.TIME_CLOCK_SURFACE_READER,
    TIME_CLOCK_SURFACE_READER,
  );
});

test('the compiler refuses a block without rules, and rules slice 1 does not implement', async () => {
  const refused = async (chain: CustomizationPatch[], sentence: string) => {
    const result = await compile(chain);
    assert.notEqual(result.status, 'compiled');
    assert.ok(
      JSON.stringify(result).includes(sentence),
      JSON.stringify(result).slice(0, 2000),
    );
  };
  await refused(
    [...repairTypes, block],
    'Time rules are missing. Add them in Customize.',
  );
  await refused(
    [
      ...repairTypes,
      draftTimeClockRules(NS, {
        ...RECOMMENDED_TIME_CLOCK_RULES,
        overlap: 'switch',
      }),
    ],
    'Moving people between jobs is not available yet.',
  );
  await refused(
    [
      ...repairTypes,
      draftTimeClockRules(NS, {
        ...RECOMMENDED_TIME_CLOCK_RULES,
        selfCorrect: 'ownOpenEnd',
      }),
    ],
    'Correcting your own time is not available yet.',
  );
  const compiled = await compile(repairChain);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 2000),
  );
});

// --------------------------------------------------------------- preview

test('the preview states what slice 1 does, the rules on their own line, and promises no fix', () => {
  const from = authored(repairTypes);
  const to = authored(repairChain);
  const lines = timeClockChangeSentences(from as never, to as never);
  assert.deepEqual(lines, [
    'Adds to the Repair order page: Clock in, Clock out and a Time list.',
    'New permissions: Clock in on Repair orders; See Repair order time. Roles with every permission receive them; no other role does.',
    'People clock in as the worker their sign-in is linked to. Link sign-ins on the Staff page.',
    'Time rules for the whole business: one job at a time; entries open more than 12 hours are marked.',
  ]);
  for (const line of lines) assert.doesNotMatch(line, /\blead\b/u);
  // A second block shows no rules line: the rules did not change.
  const chain = timeClockChain(base);
  const second = timeClockChangeSentences(
    authored(chain.slice(0, -1)) as never,
    authored(chain) as never,
  );
  assert.equal(second.length, 3);
  assert.match(second[0]!, /^Adds to the Delivery page/u);
});
