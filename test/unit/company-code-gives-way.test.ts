/**
 * BATCH-284: a company's query, a list of its rows, a drawing over them and a
 * workflow that reads the same query, all in one company. Our next version takes
 * the field away that the query reads: the upgrade goes on, and so does whatever
 * the company changes after it. A program that decides something still stops it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalize,
  companyQueries,
  companyQuerySourceId,
  engineCatalogue,
  givesWay,
} from '../../packages/canonical-model/src/index.js';
import { workflowRestsBecause } from '../../packages/canonical-model/src/workflow-rests.js';
import {
  customizationTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { settleEngineParts } from '../../packages/customization/src/apply/engine-written.js';
import {
  replayCustomizationPatches,
  replayReferencedIds,
} from '../../packages/customization/src/upgrade-replay.js';
import {
  compiledQuery,
  ownWorth,
  SKIFF,
} from '../helpers/company-query-fixture.js';
import { startedDrawing } from '../helpers/drawing-start.js';
import { applied, patch } from '../helpers/line-host-fixture.js';
import { readApp } from '../helpers/time-totals-fixture.js';
import '../helpers/company-code-here.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const YAWL = 'custom_yawl';
const entity = `${NS}:entity.${YAWL}`;
const WORTH = `${NS}:field.${YAWL}_worth`;
const SOURCE = companyQuerySourceId('my-worth');
const type = (label: string, ...fields: readonly Row[]) =>
  patch({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
  });
/** A version of ours, with a type of ours and one of the company. */
const ours = applied(readApp(), [
  type('Yawl', { label: 'Worth', type: 'decimal', scale: 2 }),
  type('Tool'),
]);
const { compiled, ...skiffs } = ownWorth();
void compiled;
const block = compiledQuery(
  JSON.parse(JSON.stringify(skiffs).replaceAll(SKIFF, YAWL)),
);
const query = patch({ kind: 'saveLogicBlock', block });
const asked = patch({
  kind: 'saveListView',
  surface: SOURCE,
  listLabel: 'What they are worth',
  label: 'All',
  columns: engineCatalogue(applied(ours, [query]))
    .sources.get(SOURCE)!
    .columns.filter(({ value }) => value.kind !== 'record')
    .map(({ columnId }) => columnId),
  sort: [],
  filters: [],
});
// As it is recorded: with what it takes over of the source written into it.
const settled = settleEngineParts(
  applied(ours, [query]) as never,
  asked as never,
);
assert.ok('patch' in settled);
const listed = settled.patch as CustomizationPatch;
const workflow = patch({
  kind: 'saveWorkflow',
  workflow: {
    schemaVersion: 'v6',
    workflowId: 'when-dear',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity,
    },
    bodyDigest: 'a'.repeat(64),
    grants: {
      operations: [],
      queries: [],
      proposes: [`${NS}:operation.${YAWL}_update`],
      reads: [SOURCE],
    },
  },
});
const remark = patch({
  kind: 'addField',
  entity: `${NS}:entity.custom_tool`,
  field: { label: 'Remark', type: 'text' },
});

/** Our next version: nobody keeps the worth of a yawl any more. */
const next = (() => {
  const design = structuredClone(ours);
  const names = (row: unknown) => JSON.stringify(row).includes(WORTH);
  const drop = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.filter((one) => typeof one === 'string' || !leaf(one)).map(drop)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value).map(([key, one]) => [key, drop(one)]),
          )
        : value;
  /** The smallest row that names it goes, and nothing around it. */
  const leaf = (one: unknown): boolean =>
    names(one) &&
    !Object.values(one as Row).some(
      (part) => Array.isArray(part) && part.some((row) => names(row)),
    );
  return drop(design) as Row;
})();
const upgraded = (chain: readonly CustomizationPatch[]) =>
  replayCustomizationPatches(
    next,
    chain,
    chain.map((_, at) => ({
      parent: ours,
      differentBase: true,
      patchId: `change-${String(at)}`,
    })),
  );

test('a query, its list, a drawing and a workflow give way together; an upgrade and every later change go on', async () => {
  assert.ok(!JSON.stringify(next).includes(WORTH));
  const before = applied(ours, [query, listed]);
  const surface = (
    before.surfaces as { surfaceId: string; label: string }[]
  ).find(({ label }) => label === 'What they are worth')!;
  const drawing = await startedDrawing(before, surface.surfaceId, 'All');
  const chain = [query, listed, drawing, workflow, remark];
  const now = applied(ours, chain);
  assert.equal(typeof companyQueries(now).of('my-worth'), 'object');
  assert.equal(
    workflowRestsBecause(now, (now.workflows as { grants: unknown }[])[0]!),
    null,
  );

  const result = upgraded(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const { authored } = result as unknown as { authored: Row };
  // Each says why it is idle, and the company's words are all still there.
  assert.equal(typeof companyQueries(authored).of('my-worth'), 'string');
  assert.deepEqual(customizationTargets(authored as never).idlePrograms, [
    'my-worth',
  ]);
  assert.match(
    String(
      workflowRestsBecause(
        authored,
        (authored.workflows as { grants: unknown }[])[0]!,
      ),
    ),
    /no engine of this design gives that/u,
  );
  assert.equal((authored.logicBlocks as unknown[]).length, 2);
  assert.ok(
    (authored.surfaces as Row[]).some(
      ({ surfaceId }) => surfaceId === surface.surfaceId,
    ),
  );
  assert.ok(JSON.stringify(authored.fields).includes('"Remark"'));
  const again = upgraded(chain) as unknown as { authored: Row };
  assert.equal(canonicalize(authored), canonicalize(again.authored));
  // And a change that has nothing to do with them goes on after it.
  const later = applied(authored, [
    patch({
      kind: 'addField',
      entity: `${NS}:entity.custom_tool`,
      field: { label: 'Bought on', type: 'date' },
    }),
  ]);
  assert.ok(JSON.stringify(later.fields).includes('"Bought on"'));
});

test('a program that decides never gives way, whatever else it has', () => {
  const use = { uses: [{ kind: 'check', field: WORTH }] };
  const decides = { kind: 'saveLogicBlock', block: { ...block, ...use } };
  assert.ok(!givesWay(decides.block));
  assert.ok(replayReferencedIds(decides).has(WORTH));
  // The same reads without it bind nothing, nor does what a workflow may do.
  assert.ok(givesWay(block));
  assert.ok(!replayReferencedIds(query).has(WORTH));
  assert.deepEqual([...replayReferencedIds(workflow)], []);
});
