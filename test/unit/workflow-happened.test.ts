/**
 * HAPPENED-1: an engine says that something happened, and an automation may
 * listen. The compiled release of one record type an owner built (its lines
 * take stock, its people clock in) is asked which moves an automation may name.
 * The business words are of this test only.
 */
// BOOKS-PARTS-1: the journals are there once the part "Books" is placed.
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BANK_MATCHED_FACT,
  BANK_MATCHED_VALUES,
} from '../../packages/canonical-model/src/bank-matched.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { BANK_MATCHED_OPERATION_READER } from '../../packages/canonical-model/src/move-condition.js';
import {
  engineTransitionMoves,
  type EngineTransitionMove,
} from '../../packages/canonical-model/src/engine-transition-moves.js';
import { WorkflowDefinitionSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  ENGINE_HAPPENED_TRIGGER_READER,
  ENGINE_TRANSITION_TRIGGER_READER,
} from '../../packages/canonical-model/src/workflows.js';
import {
  TIME_CLOCK_STATE_FACT,
  TIME_CLOCK_VALUES,
} from '../../packages/canonical-model/src/time-clock.js';
import { workflowTriggerReaderFloor } from '../../packages/canonical-model/src/workflow-trigger-events.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  assertWorkflowTriggers,
  workflowEngineFactTargets,
  workflowTransitionTargets,
  type MachineSource,
} from '../../packages/compiler/src/workflows.js';
import {
  customPermissionBindings,
  draftTimeEntries,
} from '../../packages/customization/src/index.js';
import { workflowStartWords } from '../../packages/customization/src/workflow-start-words.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { projectionPayload } from '../compiler/helpers.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  applyChain,
  base,
  ent,
  hostChange,
  lineStockMember,
} from '../helpers/line-stock-fixture.js';

type Compiled = Parameters<typeof projectionPayload>[0];
const JOB = ent('repair_order');
const SLIP = ent('repair_order_lines_stock_slip');
const RETURN = ent('repair_order_lines_stock_return');
const state = (machine: string, name: string) =>
  `${machine.replace(':entity.', ':state.')}_${name}`;

/** One compile for the file. */
const release = (() => {
  const chain: unknown[] = [hostChange(), lineStockMember({ noun: 'parts' })];
  const before = applyChain(chain);
  assert.ok(before.status === 'applied', JSON.stringify(before));
  const clock = draftTimeEntries(
    before.authored as never,
    { entityId: JOB },
    chain as never,
  );
  const applied = applyChain([
    ...chain,
    { kind: 'changeSet', patches: [...clock] },
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Record<string, unknown>;
  authored.package = base().package;
  const compiled = parseCompiledApplication(
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ),
  ).application.compiled as Compiled;
  return {
    revision: normalizeApplicationPackage(
      structuredClone(authored) as never,
    ) as unknown as MachineSource,
    operations: projectionPayload<unknown>(
      compiled,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ),
    storage: projectionPayload<unknown>(
      compiled,
      PROJECTION_FAMILY_IDS.storageTarget,
    ),
  };
})();

const definition = (trigger: unknown) =>
  WorkflowDefinitionSchema.parse({
    schemaVersion: 'v6',
    workflowId: 'follow-up',
    trigger,
    bodyDigest: 'a'.repeat(64),
    grants: { queries: [], operations: [] },
  });
const moved = (recordTypeId: string, to: string, from?: string) => ({
  kind: 'recordTransitioned',
  triggerVersion: 'v1',
  recordTypeId,
  toStateId: state(recordTypeId, to),
  ...(from && { fromStateId: state(recordTypeId, from) }),
});
const admit = (trigger: unknown) =>
  assertWorkflowTriggers(
    [definition(trigger)],
    release.storage,
    release.operations,
    release.revision,
  );

test('an automation may listen to "Taken" and "Returned", and an older runtime refuses the release', () => {
  for (const trigger of [
    moved(SLIP, 'taken'),
    moved(SLIP, 'taken', 'ready'),
    moved(RETURN, 'returned'),
  ])
    assert.equal(admit(trigger), ENGINE_HAPPENED_TRIGGER_READER);
});

test('a slip offers exactly the states somebody moves it into, each from where it comes', () => {
  const targets = workflowTransitionTargets(
    release.revision,
    engineTransitionMoves(release.operations),
  );
  for (const [type, done] of [
    [SLIP, 'taken'],
    [RETURN, 'returned'],
  ] as const) {
    const offered = targets.get(type);
    assert.ok(offered, `${type} offers no state`);
    assert.deepEqual(
      Object.fromEntries(
        [...offered.states].map(([to, s]) => [to, [...s.fromStateIds]]),
      ),
      {
        [state(type, 'ready')]: [state(type, 'draft')],
        [state(type, done)]: [state(type, 'ready')],
        [state(type, 'discarded')]: [state(type, 'ready')],
      },
    );
  }
  // Nothing moves a slip back into Draft, or from Draft straight to Taken.
  assert.throws(() => admit(moved(SLIP, 'draft')));
  assert.throws(() => admit(moved(SLIP, 'taken', 'draft')));
});

test('only the draft step is heard through its declared moves; another capability stays unknown', () => {
  const catalog = structuredClone(release.operations) as {
    operations: {
      effect: { moves?: unknown; capability?: { targetId: string } };
    }[];
  };
  const drafts = catalog.operations.filter(
    (o) => o.effect.moves && o.effect.capability?.targetId.includes('draft'),
  );
  assert.ok(drafts.length >= 2, 'Take and Put back declare their moves');
  for (const draft of drafts)
    draft.effect.capability!.targetId = 'northstar.other:capability.silent';
  assert.equal(
    workflowTransitionTargets(
      release.revision,
      engineTransitionMoves(catalog),
    ).has(SLIP),
    false,
  );
});

test('a type the draft step does not move keeps the floor it had', () => {
  const trigger = definition(moved(SLIP, 'taken')).trigger;
  const old: Pick<EngineTransitionMove, 'recordTypeId'>[] = [
    { recordTypeId: SLIP },
  ];
  assert.equal(
    workflowTriggerReaderFloor([trigger], old),
    ENGINE_TRANSITION_TRIGGER_READER,
  );
});

const clocked = (toValueId: string, fromValueId?: string) => ({
  kind: 'engineFactChanged',
  triggerVersion: 'v1',
  factId: TIME_CLOCK_STATE_FACT,
  recordTypeId: JOB,
  toValueId,
  ...(fromValueId && { fromValueId }),
});

const banked = (toValueId: string, fromValueId?: string) => ({
  ...clocked(toValueId, fromValueId),
  factId: BANK_MATCHED_FACT,
  recordTypeId: 'northstar.app:entity.bookkeeping_draft',
});

test('an automation may listen to "Clocked in" and "Clocked out" where people clock, nowhere else', () => {
  const { notStarted, clockedIn, clockedOut } = TIME_CLOCK_VALUES;
  for (const trigger of [
    clocked(clockedIn),
    clocked(clockedOut),
    clocked(clockedOut, clockedIn),
  ])
    assert.equal(admit(trigger), ENGINE_HAPPENED_TRIGGER_READER);
  for (const trigger of [
    clocked(notStarted),
    clocked(clockedOut, notStarted),
    clocked('northstar.time:value.paused'),
    { ...clocked(clockedOut), recordTypeId: SLIP },
  ])
    assert.throws(() => admit(trigger));
  // BANK-MATCH-1: an entry in the books is shown by the bank, or is not any more; only a runtime
  // that knows the fact serves such an automation.
  const { matched, not } = BANK_MATCHED_VALUES;
  assert.equal(admit(banked(matched)), BANK_MATCHED_OPERATION_READER);
  assert.equal(admit(banked(not, matched)), BANK_MATCHED_OPERATION_READER);
  assert.throws(() => admit({ ...banked(matched), recordTypeId: JOB }));
  const offered = [...workflowEngineFactTargets(release.revision).values()];
  assert.deepEqual(
    offered.map(({ factId, recordTypeId, values }) => [
      factId,
      recordTypeId,
      [...values].map(([to, v]) => [to, v.label, v.fromValueIds]),
    ]),
    [
      [
        BANK_MATCHED_FACT,
        'northstar.app:entity.bookkeeping_draft',
        [
          [not, 'Not matched with the bank', [matched]],
          [matched, 'Matched with the bank', [not]],
        ],
      ],
      [
        TIME_CLOCK_STATE_FACT,
        JOB,
        [
          [clockedIn, 'Clocked in', [notStarted]],
          [clockedOut, 'Clocked out', [clockedIn]],
        ],
      ],
    ],
  );
});

test('the approver reads what starts the automation, in the words of the screen', () => {
  const words = (trigger: unknown) =>
    workflowStartWords(definition(trigger).trigger, release.revision);
  assert.equal(
    words('goodsReceiptPosted'),
    'Nothing here starts it: this version posts no goods receipt of its own.',
  );
  assert.equal(
    words(moved(SLIP, 'taken', 'ready')),
    'Each “Repair order parts slip” record that moves from “Ready” to “Taken” starts it.',
  );
  assert.equal(
    words(clocked(TIME_CLOCK_VALUES.clockedOut)),
    'Each time “Clocked out” is recorded on a “Repair order” record, it starts. Whoever may read what it makes learns that somebody left that record, and when, but not who.',
    'the approver is not told what a follow-up gives away',
  );
  assert.match(
    words(clocked(TIME_CLOCK_VALUES.clockedIn)),
    /learns that somebody began work on that record, and when, but not who\.$/u,
  );
  assert.match(
    words(banked(BANK_MATCHED_VALUES.matched)),
    /^Each time “Matched with the bank” is recorded on a “.+” record, it starts\. Whoever may read what it makes learns that the bank showed that record, and when, but not which line\.$/u,
  );
  assert.match(
    words(banked(BANK_MATCHED_VALUES.not)),
    /learns that the bank does not show that record any more, and when/u,
  );
});
