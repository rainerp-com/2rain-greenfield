/**
 * HAPPENED-1: an engine says that something happened, and an automation may
 * listen. The compiled release of one record type an owner built (its lines
 * take stock) is asked which moves an automation may name.
 * The business words are of this test only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  engineTransitionMoves,
  type EngineTransitionMove,
} from '../../packages/canonical-model/src/engine-transition-moves.js';
import { WorkflowDefinitionSchema } from '../../packages/canonical-model/src/schemas.js';
import {
  ENGINE_HAPPENED_TRIGGER_READER,
  ENGINE_TRANSITION_TRIGGER_READER,
} from '../../packages/canonical-model/src/workflows.js';
import { workflowTriggerReaderFloor } from '../../packages/canonical-model/src/workflow-trigger-events.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  assertWorkflowTriggers,
  workflowTransitionTargets,
  type MachineSource,
} from '../../packages/compiler/src/workflows.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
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
const SLIP = ent('repair_order_lines_stock_slip');
const RETURN = ent('repair_order_lines_stock_return');
const state = (machine: string, name: string) =>
  `${machine.replace(':entity.', ':state.')}_${name}`;

/** One compile for the file. */
const release = (() => {
  const applied = applyChain([
    hostChange(),
    lineStockMember({ noun: 'parts' }),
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
