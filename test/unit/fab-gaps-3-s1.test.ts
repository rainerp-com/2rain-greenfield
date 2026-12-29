/**
 * FAB-GAPS-3-S1 (docs/design-notes/FAB-GAPS-3.md §2-§4, design read
 * amendments 1-7): F1 the capability insert table, F2 a total over only the
 * records in given stages, F3 the drafter steers nested lines to a record.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';

import {
  CAPABILITY_INSERTS,
  capabilityInserts,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  aggregateShape,
  aggregateStageField,
  bindAggregateFilter,
  directlyWrittenEntityIds,
} from '../../packages/canonical-model/src/filtered-aggregates.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from '../../packages/canonical-model/src/line-stock.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  draftingSystemPrompt,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  DRAFTER_KINDS,
  PHASE_AS_RECORD_GUIDANCE,
} from '../../packages/customization/src/ai-draft-kinds.js';
import { draftTimeEntries } from '../../packages/customization/src/time-clock.js';
import {
  compileWorkOrders,
  LINK,
  NS,
  ORDER,
  v,
  VISIT,
  workOrderAuthored,
  type Authored,
} from '../helpers/filtered-aggregates-fixture.js';
import {
  billWorkOrder,
  DOCGEN_BILL,
  docgenBillPosting,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';
import {
  applyChain as applyLineStockChain,
  hostChange,
  lineStockMember,
} from '../helpers/line-stock-fixture.js';
import {
  materialsPatches,
  MATERIALS,
} from '../helpers/rollups-nested-fixture.js';

const TASK = `${NS}:entity.custom_task`;
const TASK_VISIT = `${NS}:relation.custom_task_visit`;
const VISIT_GET = `${NS}:query.custom_visit_get`;
const DONE_HOURS = `${NS}:field.custom_work_order_done_hours`;
const RAISE = 'Raise task';

type V6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
const v6 = (authored: Authored) =>
  normalizeApplicationPackage(authored) as unknown as V6;
const apply = (authored: Authored, patches: readonly unknown[]) => {
  const result = applyCustomizationPatches(
    authored,
    patches.map((patch) => CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
};
const total = (entity: string, value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value,
});
const lifecycle = {
  kind: 'declareLifecycle',
  entity: VISIT,
  initial: 'Planned',
  states: [{ label: 'Planned' }, { label: 'Done' }],
  transitions: [{ label: 'Finish', from: 'Planned', to: 'Done' }],
};
const doneHours = total(ORDER, {
  kind: 'total',
  label: 'Done hours',
  relationId: LINK,
  operator: 'sum',
  aggregandFieldId: v('hours'),
  stages: ['Done'],
});

/** Work order <- Visit (clock-in, Raise task) <- Task. */
function shop(): Authored {
  const authored = workOrderAuthored({
    aggregates: false,
    patches: [
      {
        kind: 'addRecordType',
        label: 'Task',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      { kind: 'addLink', entity: TASK, label: 'Visit', target: VISIT },
      {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: RAISE,
        source: VISIT,
        target: {
          kind: 'create',
          entity: TASK,
          backLink: TASK_VISIT,
          header: [{ from: v('status'), to: `${NS}:field.custom_task_name` }],
        },
      },
      ...materialsPatches.slice(0, 1),
      lifecycle,
    ],
  });
  return apply(authored, [
    {
      kind: 'changeSet',
      patches: [
        ...draftTimeEntries(authored as never, { entityId: VISIT }, []),
      ],
    },
  ]);
}

const refusalOf = (authored: Authored) => {
  const result = bindLineTotals(v6(authored));
  return result.status === 'refused'
    ? (result as { message: string }).message
    : 'bound';
};
const SERVER_WRITTEN =
  'A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum. “Raise task” makes Task itself. Total records that people add themselves, or take that action off first.';

// ---------------------------------------------------------------- F1 ----

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|json)$/u.test(name) && !/\.test\.ts$/u.test(name))
      out.push(path);
  }
  return out;
}

test('FAB-GAPS-3-S1 F1: every capability the code base registers has a row (amendment 4)', () => {
  const found = new Set<string>();
  const literal = /northstar\.[a-z_]+:capability\.[A-Za-z0-9_.-]+/gu;
  for (const pkg of readdirSync('packages')) {
    const dir = join('packages', pkg, 'src');
    try {
      statSync(dir);
    } catch {
      continue;
    }
    for (const file of sources(dir))
      for (const match of readFileSync(file, 'utf8').matchAll(literal))
        found.add(match[0].replace(/[.]+$/u, ''));
  }
  for (const operation of (
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as {
      operations: {
        effect: { kind: string; capability?: { targetId: string } };
      }[];
    }
  ).operations)
    if (operation.effect.kind === 'registeredCapabilityEffect')
      found.add(operation.effect.capability!.targetId);
  const missing = [...found].filter(
    (id) => !Object.hasOwn(CAPABILITY_INSERTS, id),
  );
  assert.deepEqual(
    missing,
    [],
    'classify each capability in packages/canonical-model/src/capability-inserts.ts',
  );
  assert.ok(found.size >= 40, `only ${String(found.size)} capabilities found`);
});

test('FAB-GAPS-3-S1 F1: a clock, a work log and a booking insert nothing; Raise inserts its record type; the default is module-wide', () => {
  const authored = shop();
  const revision = v6(authored);
  const ops = revision.operations.filter(
    (op) => op.effect.kind === 'registeredCapabilityEffect',
  );
  const byCapability = (id: string) =>
    ops.filter(
      (op) =>
        op.effect.kind === 'registeredCapabilityEffect' &&
        op.effect.capability.targetId === id,
    );
  const clock = byCapability('northstar.time:capability.entries');
  assert.ok(clock.length > 0, 'the clock declares no operation');
  for (const op of clock)
    assert.deepEqual(capabilityInserts(op, revision), { kind: 'none' });
  const [raise] = byCapability('northstar.docgen:capability.generate');
  assert.ok(raise, 'Raise task declares no operation');
  // C-F1a: docgen create inserts the generated record type (and its lines).
  assert.deepEqual(
    capabilityInserts(raise, revision),
    { kind: 'entities', ids: [TASK] },
    'Raise does not insert the record type it creates',
  );
  // Amendment 2: by (capability, variant); an unlisted variant is unknown.
  const billVariant = {
    ...revision,
    documentGenerations: (
      revision as unknown as { documentGenerations: { target: object }[] }
    ).documentGenerations.map((g) => ({
      ...g,
      target: { ...g.target, kind: 'forged' },
    })),
  } as unknown as typeof revision;
  assert.deepEqual(
    capabilityInserts(raise, billVariant),
    { kind: 'unknown' },
    'an unlisted docgen variant is not module-wide',
  );
  // C-F1b: a line-stock draft inserts the slip it reads back and its lines.
  const draft = {
    ...raise,
    readBack: { ...raise.readBack, targetId: VISIT_GET },
    effect: {
      ...raise.effect,
      capability: {
        ...(raise.effect as { capability: object }).capability,
        targetId: LINE_STOCK_DRAFT_CAPABILITY,
      },
    },
  } as typeof raise;
  assert.deepEqual(
    capabilityInserts(draft, revision),
    { kind: 'entities', ids: [VISIT, MATERIALS] },
    'a line-stock draft does not insert its slip and slip lines',
  );
  // C-F1c: a capability without a row stays module-wide (fail closed).
  const posting = {
    ...draft,
    effect: {
      ...draft.effect,
      capability: {
        ...(draft.effect as { capability: object }).capability,
        targetId: 'northstar.purchasing:capability.receiving',
      },
    },
  } as typeof raise;
  const withoutRow = { ...CAPABILITY_INSERTS };
  delete (withoutRow as Record<string, unknown>)[
    'northstar.purchasing:capability.receiving'
  ];
  assert.deepEqual(
    capabilityInserts(posting, revision, withoutRow),
    { kind: 'unknown' },
    'a capability without a row is not module-wide',
  );
  const written = directlyWrittenEntityIds({
    ...revision,
    operations: [...revision.operations, posting],
  });
  // Its target's module (Visit) and every type relating into it stay written.
  for (const id of [VISIT, MATERIALS, TASK])
    assert.ok(written.has(id), `an unclassified writer narrowed ${id}`);
  // The real revision: Task is server-written, the rest of the module is not.
  const real = directlyWrittenEntityIds(revision);
  assert.ok(real.has(TASK));
  for (const id of [ORDER, VISIT, MATERIALS])
    assert.ok(!real.has(id), `${id} is marked server-written`);
});

test('FAB-GAPS-3-S1 F1: totals beside a clock compile; a total over raised records compiles since their maker asks it', () => {
  const authored = shop();
  assert.equal(
    refusalOf(
      apply(authored, [
        total(ORDER, {
          kind: 'total',
          label: 'Visit hours',
          relationId: LINK,
          operator: 'sum',
          aggregandFieldId: v('hours'),
        }),
      ]),
    ),
    'bound',
  );
  assert.equal(
    refusalOf(
      apply(authored, [
        total(VISIT, {
          kind: 'total',
          label: 'Tasks',
          relationId: TASK_VISIT,
          operator: 'count',
        }),
      ]),
    ),
    // TOTALS-RULE-1 (ruling of 29 December): their lines are held and counted by
    // the ordinary create that Raise uses (totals-rule-made.test.ts).
    'bound',
    'a total over records Raise makes was refused',
  );
  // A credit inserts them past that create, so there the refusal stands.
  const revision = v6(shop());
  const byCredit = {
    ...revision,
    documentGenerations: (
      revision as unknown as { documentGenerations: { target: object }[] }
    ).documentGenerations.map((g) => ({
      ...g,
      target: { ...g.target, kind: 'credit' },
    })),
  } as unknown as typeof revision;
  const link = revision.relations.find(
    ({ sourceEntity }) => sourceEntity.targetId === TASK,
  );
  assert.ok(link);
  assert.deepEqual(
    aggregateShape(byCredit, {
      entityId: link.targetEntity.targetId,
      relationId: link.relationId,
      operator: 'count',
      maximumLines: 1000,
    } as never),
    { status: 'refused', message: SERVER_WRITTEN },
    'a total over records a credit inserts was admitted',
  );
});

// ---------------------------------------------------------------- F2 ----

test('the stage total form uses the current link and actor, rejects stale stages and drafts only the selected records', async () => {
  const authored = workOrderAuthored({
    aggregates: false,
    patches: [lifecycle],
  });
  const offers = customizationTargets(authored as never);
  let current = offers;
  const actor = Object.freeze({ principalId: 'owner' }) as Parameters<
    typeof renderCustomizeScreen
  >[4];
  const drafts: unknown[] = [];
  const service = {
    targets: (who: unknown) => {
      assert.equal(who, actor);
      return Promise.resolve(current);
    },
    draft: (input: unknown, channel: string, signal: unknown, who: unknown) => {
      assert.equal(who, actor);
      assert.equal(channel, 'visualBuilder');
      assert.equal(signal, undefined);
      drafts.push(input);
      return Promise.resolve({
        status: 'drafted',
        patchId: 'p',
        renderedDiff: 'New total',
      });
    },
  } as unknown as CustomizeScreenService;
  const url = '/?customize&stageTotal=' + encodeURIComponent(LINK);
  const form = await renderCustomizeScreen(service, url, null, '', actor);
  assert.match(form.html, /Sum of Hours/u);
  assert.doesNotMatch(form.html, /Sum of Status/u);
  const submit = (values: Record<string, string>) =>
    renderCustomizeScreen(
      service,
      url,
      {
        action: 'draft',
        kind: 'addStageTotal',
        relationId: LINK,
        label: 'Done hours',
        measure: v('hours'),
        ...values,
      },
      '',
      actor,
    );
  const selected = { 'stage:Done': 'on' };
  const invalid: Record<string, string>[] = [
    {},
    { 'stage:Done': 'off' },
    { ...selected, 'stage:Removed': 'on' },
    { ...selected, relationId: TASK_VISIT },
    { ...selected, measure: v('status') },
    { ...selected, label: '  ' },
  ];
  for (const bad of invalid)
    assert.equal((await submit(bad)).statusCode, 409, JSON.stringify(bad));
  current = { ...offers, childLifecycles: [] };
  assert.equal((await submit(selected)).statusCode, 409);
  current = { ...offers, reports: [] };
  assert.equal((await submit(selected)).statusCode, 409);
  assert.equal(drafts.length, 0);
  current = offers;
  const result = await submit(selected);
  assert.match(result.html, /only in “Done”/u);
  await submit({
    ...selected,
    measure: 'count',
    label: 'Visits',
    'stage:Planned': 'on',
  });
  assert.deepEqual(drafts, [
    doneHours,
    total(ORDER, {
      kind: 'total',
      label: 'Visits',
      relationId: LINK,
      operator: 'count',
      stages: ['Done', 'Planned'],
    }),
  ]);
  assert.equal(bindLineTotals(v6(apply(authored, drafts))).status, 'bound');
});

test('FAB-GAPS-3-S1 F2: a stage total stores state IDs, binds, and its stage move takes the parent lock', () => {
  const authored = apply(shop(), [doneHours]);
  const rollup = (authored.rollups as Authored[]).find(
    (entry) => entry.fieldId === DONE_HOURS,
  )!;
  const machine = (authored.stateMachines as Authored[]).find(
    (entry) => entry.entity.targetId === VISIT,
  )!;
  const done = (machine.states as Authored[]).find((s) => s.label === 'Done')!;
  assert.deepEqual(
    rollup.filter.right.scalar,
    { kind: 'text', value: done.stateId },
    'the stage is not stored as its state ID',
  );
  const bound = bindLineTotals(v6(authored));
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  const compiled = bound.binding.rollups
    .get(ORDER)!
    .find((entry) => entry.fieldId === DONE_HOURS)!;
  assert.deepEqual(Object.values(compiled.filter!.fields), [{ kind: 'text' }]);
  // Amendment 5: the generic Finish of a Visit locks its Work order.
  assert.ok(
    bound.binding.transitionLocked
      .get(VISIT)
      ?.some((entry) => entry.relationId === LINK),
    'a Visit transition does not lock its Work order',
  );
  // The whole release compiles (its own permission bindings, no clock).
  const result = compileWorkOrders(
    workOrderAuthored({ aggregates: false, patches: [lifecycle, doneHours] }),
  );
  assert.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 800));
});

test('FAB-GAPS-3-S1 F2: a stage moved outside the record’s own actions is refused, and a stage it no longer has (amendment 5, 6)', () => {
  const authored = apply(shop(), [doneHours]);
  const revision = v6(authored);
  const stage = aggregateStageField(revision, VISIT, 'Done hours')!;
  assert.ok(stage && !stage.movedBy);
  // A capability declaring a move of the Visit machine (X30 transitions).
  const machine = revision.stateMachines.find(
    (m) => m.entity.targetId === VISIT,
  )!;
  const mover = revision.operations.find(
    (op) => op.effect.kind === 'registeredCapabilityEffect',
  )!;
  const moved = {
    ...revision,
    operations: [
      ...revision.operations,
      {
        ...mover,
        operationId: `${NS}:operation.custom_visit_mover`,
        effect: {
          ...mover.effect,
          transitions: [
            {
              kind: 'transitionReference',
              schemaVersion: 'v6',
              targetId: machine.transitions[0]!.transitionId,
            },
          ],
        },
      },
    ],
  } as typeof revision;
  const movedStage = aggregateStageField(moved, VISIT, 'Done hours')!;
  assert.equal(
    movedStage.movedBy,
    (mover.effect as { capability: { targetId: string } }).capability.targetId,
    'a capability moving the stage was not named',
  );
  const rollup = (authored.rollups as Authored[]).find(
    (entry) => entry.fieldId === DONE_HOURS,
  )!;
  const fields = new Map(
    revision.fields
      .filter((f) => f.entity.targetId === VISIT)
      .map((f) => [f.fieldId, f]),
  );
  const refused = bindAggregateFilter(
    rollup.filter,
    fields,
    new Set(),
    () => null,
    movedStage,
  );
  assert.deepEqual(refused, {
    status: 'refused',
    message: `A total cannot count Visit by stage: the ${movedStage.movedBy!.split(':capability.').pop()!.replaceAll('_', ' ')} action moves its stage outside its own actions.`,
  });
  // Amendment 6: a stage the type no longer has refuses, never counts zero.
  const gone = structuredClone(authored);
  const goneRollup = (gone.rollups as Authored[]).find(
    (entry) => entry.fieldId === DONE_HOURS,
  )!;
  goneRollup.filter.right.scalar.value = `${NS}:state.custom_visit_cancelled`;
  assert.equal(
    refusalOf(gone),
    '“Done hours” counts Visit in “custom_visit_cancelled”, a stage it no longer has. Remove it from the total first.',
    'a stage the type no longer has was admitted',
  );
});

test('FAB-GAPS-3-S1 F2: refusals in words, and the drafter is offered the stages', () => {
  const authored = shop();
  const refused = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(
      total(ORDER, {
        ...doneHours.value,
        label: 'Closed hours',
        stages: ['Closed'],
      }),
    ),
  ]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { message: string }).message,
    'Visit has no stage "Closed". Its stages are: Planned, Done.',
  );
  const noStages = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse(
      total(VISIT, {
        kind: 'total',
        label: 'Done tasks',
        relationId: TASK_VISIT,
        operator: 'count',
        stages: ['Done'],
      }),
    ),
  ]);
  assert.equal(
    (noStages as { message: string }).message,
    'Task has no stages to count by.',
  );
  const targets = customizationTargets(authored as never);
  assert.deepEqual(
    targets.childLifecycles?.find((offer) => offer.entityId === VISIT),
    { entityId: VISIT, label: 'Visit', stages: ['Planned', 'Done'] },
  );
  assert.match(
    draftingSystemPrompt(targets),
    /Stages a total may count by[^\n]*\n(?:[^\n]*\n)*- northstar\.app:entity\.custom_visit — Visit: Planned, Done/u,
  );
});

// ---------------------------------------------------------------- F3 ----

test('FAB-GAPS-3-S1 F3: the drafter steers phases to a record linked to its parent', () => {
  assert.match(
    PHASE_AS_RECORD_GUIDANCE,
    /record type linked to its parent, never a line table/u,
  );
  for (const kind of ['addLineTable', 'addRecordType'] as const)
    assert.ok(
      DRAFTER_KINDS[kind].guidance.includes(PHASE_AS_RECORD_GUIDANCE),
      `${kind} does not steer to a record`,
    );
  // The steered shape applies; the nested shape is refused at apply in words.
  const authored = apply(shop(), [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Phase',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLink',
          entity: `${NS}:entity.custom_phase`,
          label: 'Work order',
          target: ORDER,
          required: true,
        },
        {
          kind: 'addLineTable',
          entity: `${NS}:entity.custom_phase`,
          label: 'Materials',
          fields: [{ label: 'Part', type: 'text' }],
        },
      ],
    },
  ]);
  const nested = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse({
      kind: 'addLineTable',
      entity: MATERIALS,
      label: 'Parts',
      fields: [{ label: 'Part', type: 'text' }],
    }),
  ]);
  assert.equal(
    (nested as { message: string }).message,
    'A line table cannot have its own line table: make it a record type that links here, and add its lines there.',
  );
});

// ------------------------------------------- review follow-ups (2026-12-11) ----

const CHANGE_ORDER = `${NS}:entity.custom_change_order`;
const CHANGE_ORDER_LINK = `${NS}:relation.custom_change_order_work_order`;

test('FAB-GAPS-3-S1 F1 (follow-up 2): a Project with a Bill button keeps its stage totals; Bill inserts its invoice and lines', () => {
  const b = DOCGEN_BILL;
  const recorded = (members: readonly unknown[], on: Authored) => {
    const outcome = applyCustomizationPatches(
      on,
      members.map((member) =>
        preparePatchForRecording(CustomizationPatchSchema.parse(member)),
      ),
    );
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return outcome.authored as Authored;
  };
  let authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored;
  authored = recorded(
    [
      {
        kind: 'changeSet',
        patches: [...docgenBillTypes().patches, ...docgenBillPosting()],
      },
    ],
    authored,
  );
  authored = recorded([billWorkOrder()], authored);
  authored = recorded(
    [
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Change order',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              {
                label: 'Price change',
                type: 'decimal',
                scale: 2,
                required: true,
              },
            ],
          },
          {
            kind: 'addLink',
            entity: CHANGE_ORDER,
            label: 'Work order',
            target: b.order,
          },
          {
            kind: 'declareLifecycle',
            entity: CHANGE_ORDER,
            initial: 'Requested',
            states: [
              { label: 'Requested' },
              { label: 'Approved' },
              { label: 'Rejected' },
            ],
            transitions: [
              { label: 'Approve', from: 'Requested', to: 'Approved' },
              { label: 'Reject', from: 'Requested', to: 'Rejected' },
            ],
          },
          total(b.order, {
            kind: 'total',
            label: 'Approved changes',
            relationId: CHANGE_ORDER_LINK,
            operator: 'sum',
            aggregandFieldId: `${NS}:field.custom_change_order_price_change`,
            stages: ['Approved'],
          }),
        ],
      },
    ],
    authored,
  );
  // Without the bill row the Work order module is server-written and the
  // Change order total refuses.
  assert.equal(
    refusalOf(authored),
    'bound',
    'a Bill button put the billed record’s stage totals under the server-written rule',
  );
  const revision = v6(authored);
  const billOp = revision.operations.find(
    (op) => op.operationId === b.operation,
  )!;
  assert.ok(billOp, 'the Bill button declares no operation');
  assert.deepEqual(
    capabilityInserts(billOp, revision),
    { kind: 'entities', ids: [b.invoice, b.invoiceLines] },
    'Bill does not insert exactly its invoice and the invoice lines',
  );
  const written = directlyWrittenEntityIds(revision);
  assert.ok(written.has(b.invoice) && written.has(b.invoiceLines));
});

test('FAB-GAPS-3-S1 F2 (follow-up 3): two stages and a condition store one all of the condition and any of the stages, and bind', () => {
  const billed = apply(
    workOrderAuthored({
      aggregates: false,
      patches: [
        {
          kind: 'declareLifecycle',
          entity: VISIT,
          initial: 'Planned',
          states: [
            { label: 'Planned' },
            { label: 'Done' },
            { label: 'Billed' },
          ],
          transitions: [
            { label: 'Finish', from: 'Planned', to: 'Done' },
            { label: 'Bill', from: 'Done', to: 'Billed' },
          ],
        },
      ],
    }),
    [
      total(ORDER, {
        kind: 'total',
        label: 'Long finished hours',
        relationId: LINK,
        operator: 'sum',
        aggregandFieldId: v('hours'),
        where: [{ fieldId: v('hours'), operator: 'greaterThan', value: '5' }],
        stages: ['Done', 'Billed'],
      }),
    ],
  );
  const field = `${NS}:field.custom_work_order_long_finished_hours`;
  const rollup = (billed.rollups as Authored[]).find(
    (entry) => entry.fieldId === field,
  )!;
  const machine = (billed.stateMachines as Authored[]).find(
    (entry) => entry.entity.targetId === VISIT,
  )!;
  const id = (label: string) =>
    (machine.states as Authored[]).find((s) => s.label === label)!.stateId;
  assert.equal(rollup.filter.kind, 'all', JSON.stringify(rollup.filter));
  const [condition, stages] = rollup.filter.terms as Authored[];
  assert.equal(condition!.kind, 'comparison');
  assert.equal(condition!.left.fieldId, v('hours'));
  assert.equal(stages!.kind, 'any', 'two stages are not one any group');
  assert.deepEqual(
    (stages!.terms as Authored[]).map((term) => term.right.scalar.value),
    [id('Done'), id('Billed')],
  );
  const bound = bindLineTotals(v6(billed));
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  const compiled = compileWorkOrders(billed);
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled).slice(0, 800),
  );
});

test('FAB-GAPS-3-S1 F1 (follow-up 3): a row narrows only when it states its stage moves; a real line-stock draft inserts its slip and slip lines', () => {
  // The rule in capability-inserts.ts: every narrowed row states `moves`.
  for (const [id, row] of Object.entries(CAPABILITY_INSERTS))
    if (Object.values(row.variants).some((rule) => rule !== 'unknown'))
      assert.ok(row.moves, `${id} is narrowed without stating its moves`);
  const authored = shop();
  const revision = v6(authored);
  const clock = revision.operations.find(
    (op) =>
      op.effect.kind === 'registeredCapabilityEffect' &&
      op.effect.capability.targetId === 'northstar.time:capability.entries',
  )!;
  const silent = {
    ...CAPABILITY_INSERTS,
    'northstar.time:capability.entries': {
      variants: { '*': 'none' },
      why: 'a row that does not state its moves',
    },
  } as typeof CAPABILITY_INSERTS;
  assert.deepEqual(
    capabilityInserts(clock, revision, silent),
    { kind: 'unknown' },
    'a row that does not state its moves was narrowed',
  );
  // A real release with "Lines take stock" (C-F1b on a real declareLineStock).
  const chained = applyLineStockChain([hostChange(), lineStockMember()]);
  assert.ok(chained.status === 'applied', JSON.stringify(chained));
  const stock = v6(chained.authored as Authored);
  const take = stock.operations.find(
    (op) =>
      op.operationId ===
      `${NS}:operation.custom_repair_order_lines_stock_draft_take`,
  )!;
  assert.ok(take, 'the line-stock draft declares no take operation');
  const slip = `${NS}:entity.custom_repair_order_lines_stock_slip`;
  assert.deepEqual(
    capabilityInserts(take, stock),
    { kind: 'entities', ids: [slip, `${slip}_lines`] },
    'a real line-stock draft does not insert its slip and slip lines',
  );
  const written = directlyWrittenEntityIds(stock);
  for (const id of [slip, `${slip}_lines`])
    assert.ok(written.has(id), `${id} is not server-written`);
  // Every stage it moves is declared, so a stage total over its slip names it.
  const stage = aggregateStageField(stock, slip, 'Ready slips');
  assert.equal(stage?.movedBy, LINE_STOCK_DRAFT_CAPABILITY);
});
