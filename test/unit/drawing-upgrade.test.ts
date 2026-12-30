/**
 * CODE-SCREEN-1: a drawing never stops an upgrade, a release or a page. A made-
 * up "Location" stands for a list of ours nobody arranged; the company draws
 * it, and then our next version changes it.
 */
import assert from 'node:assert/strict';
import test, { before } from 'node:test';

import { drawingOfView } from '../../apps/web/src/drawings.js';
import {
  canonicalize,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftedDrawing,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import {
  changeDays,
  drawingsOf,
} from '../../packages/postgres-provider/src/drawings.js';
import {
  evaluateApprovedLogicBlock,
  releaseLogicBlockIssues,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { startedDrawing } from '../helpers/drawing-start.js';
import { applied, patch } from '../helpers/line-host-fixture.js';
import { readApp } from '../helpers/time-totals-fixture.js';
import '../helpers/company-code-here.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const LOCATION = 'custom_location';
const LIST = `${NS}:surface.${LOCATION}_list`;
const PLACE = `${NS}:field.${LOCATION}_place`;
const ours = applied(readApp(), [
  patch({
    kind: 'addRecordType',
    label: 'Location',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Place', type: 'text' },
    ],
  }),
  patch({
    kind: 'addRecordType',
    label: 'Tool',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  }),
]);
// As most of our own lists ship: without columns written down.
delete (ours.surfaces as Row[]).find((one) => one.surfaceId === LIST)!.list;
const remark = patch({
  kind: 'addField',
  entity: `${NS}:entity.custom_tool`,
  field: { label: 'Remark', type: 'text' },
});
type Drawn = Extract<CustomizationPatch, { kind: 'saveLogicBlock' }>;
let drawn: Drawn;
let chain: readonly CustomizationPatch[];
before(async () => {
  drawn = (await startedDrawing(ours, LIST, null)) as Drawn;
  chain = [drawn, remark];
});

const listOf = (design: Row) =>
  (design.surfaces as Row[]).find((one) => one.surfaceId === LIST)!.list as
    { columns: Row[]; views: Row[] } | undefined;
const changed = (change: (design: Row) => void): Row => {
  const next = structuredClone(ours);
  change(next);
  return next;
};
const without = (design: Row, fieldId: string) => {
  const query = (design.queries as Row[]).find(
    (one) => one.queryId === `${NS}:query.${LOCATION}_list`,
  )!;
  query.selections = (query.selections as { field: Row }[]).filter(
    (one) => one.field.targetId !== fieldId,
  );
};
/** The company's changes on our next version, as an upgrade applies them. */
const upgraded = (next: Row): Row => {
  const result = replayCustomizationPatches(
    next,
    chain,
    chain.map((_, at) => ({
      parent: ours,
      differentBase: true,
      patchId: `change-${String(at)}`,
    })),
  );
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  return (result as { authored: Row }).authored;
};
const idleOf = (design: Row) =>
  customizationTargets(design as never).drawings!.map(({ idle }) => idle);

test('the columns of a list nobody arranged stand in the change, and applying it only copies them', () => {
  assert.equal(listOf(ours), undefined);
  const design = applied(ours, chain);
  assert.deepEqual(listOf(design)!.columns, drawn.arranged!.columns);
  assert.equal(drawingsOf(design).size, 1);
  assert.deepEqual(idleOf(design), [undefined]);
  // Our next version calls the field something else: the company's list keeps
  // what was approved, and the same chain gives the same bytes.
  const renamed = changed((next) => {
    for (const field of next.fields as Row[])
      if (field.fieldId === PLACE) field.label = 'Whereabouts';
  });
  const once = upgraded(renamed);
  assert.deepEqual(listOf(once)!.columns, drawn.arranged!.columns);
  assert.equal(canonicalize(once), canonicalize(upgraded(renamed)));
  assert.equal(drawingsOf(once).size, 1);
});

test('an upgrade that adds a first view, or takes a drawn column off, goes through; the drawing is idle and says why', () => {
  const viewed = applied(ours, [
    patch({
      kind: 'saveListView',
      surface: LIST,
      label: 'In use',
      columns: drawn.arranged!.columns.map(({ columnId }) => columnId),
      sort: [],
      filters: [],
    }),
  ]);
  for (const [next, why] of [
    [viewed, /^Choose one of the views of “Location”: .*“In use”/u],
    [changed((one) => without(one, PLACE)), /^“Location” has no column /u],
    [
      changed((one) => {
        for (const surface of one.surfaces as Row[])
          if (surface.surfaceId === LIST) surface.surfaceRole = 'record';
      }),
      /^Choose a list to draw\.$/u,
    ],
  ] as const) {
    const design = upgraded(next);
    assert.equal(canonicalize(design), canonicalize(upgraded(next)));
    // The other change of the company is there; the table is what is offered.
    assert.ok(
      (design.fields as Row[]).some(
        (one) => one.fieldId === `${NS}:field.custom_tool_remark`,
      ),
    );
    assert.equal(drawingsOf(design).size, 0);
    assert.match(idleOf(design)[0]!, why);
  }
});

test('a column written as a day whose field holds none any more is left out, and the upgrade goes on', () => {
  const dated: Drawn = {
    ...drawn,
    arranged: {
      ...drawn.arranged!,
      columns: drawn.arranged!.columns.map((column) =>
        column.field === PLACE ? { ...column, format: 'date' } : column,
      ),
    },
  };
  const result = applyCustomizationPatches(ours, [dated]);
  assert.ok(result.status === 'applied');
  assert.deepEqual(
    listOf(result.authored)!.columns.map(({ label }) => label),
    ['Name'],
  );
  assert.match(idleOf(result.authored)[0]!, /has no column/u);
});

test('a drawing that does not go with its list, or a second one of a view, is refused while it is drafted', () => {
  const said = (design: Row, change: CustomizationPatch) => {
    const result = draftedDrawing(design, change);
    return 'message' in result ? result.message : result.status;
  };
  const viewed = applied(ours, chain);
  assert.equal(said(viewed, drawn), 'drafted');
  assert.match(
    said(viewed, {
      ...drawn,
      block: { ...drawn.block, logicBlockId: 'another-one' },
    }),
    /is drawn by “[^”]+” already/u,
  );
  const { draws } = drawn.block;
  assert.match(
    said(viewed, {
      ...drawn,
      block: {
        ...drawn.block,
        draws: { ...draws!, viewId: `${NS}:list_view.gone` },
      },
    }),
    /Choose one of the views/u,
  );
  // Columns that an author sent along are never the ones that are kept.
  const forged = draftedDrawing(ours, {
    ...drawn,
    arranged: { columns: [], pageSize: 1 } as never,
  });
  assert.deepEqual(forged, { status: 'drafted', change: drawn });
  assert.equal(applyCustomizationPatches(ours, chain).status, 'applied');
});

test('a style that is no longer in the list stops the drawing alone, never a release', async () => {
  const { block } = drawn;
  const old: LogicBlockDefinition = {
    ...block,
    compiled: {
      executable: block.compiled!.executable.replace(
        "gap: '4px'",
        "'gone-style': '4px'",
      ),
    },
  };
  assert.notEqual(old.compiled!.executable, block.compiled!.executable);
  const run = await evaluateApprovedLogicBlock(old, block.examples[0]!.input);
  assert.equal(run.status, 'refused', JSON.stringify(run).slice(0, 400));
  assert.match(JSON.stringify(run), /gone-style/u);
  assert.deepEqual(await releaseLogicBlockIssues({ logicBlocks: [old] }), []);
});

test('a look for a drawing that fails is no drawing, and one text leaves out a day alone', async (t) => {
  const days = changeDays(
    [
      {
        block: {
          logicBlockId: 'one',
          examples: [{ input: { text: 'A\u0000B' } }],
        },
      },
      {},
      { block: { logicBlockId: 'two' } },
    ].map((payload, at) => ({
      payload: Buffer.from(JSON.stringify(payload)),
      day: `2027-03-0${String(at + 1)}`,
    })),
  );
  assert.deepEqual(
    [...days],
    [
      ['one', '2027-03-01'],
      ['two', '2027-03-03'],
    ],
  );
  const log = t.mock.method(console, 'error', () => undefined);
  const failing = {
    of: () => Promise.reject(new Error('731.25 is what Loader 1 cost')),
  } as never;
  assert.equal(await drawingOfView(failing, {} as never, LIST, null), null);
  assert.equal(await drawingOfView(undefined, {} as never, LIST, null), null);
  assert.equal(log.mock.callCount(), 1);
  assert.doesNotMatch(JSON.stringify(log.mock.calls[0]!.arguments), /731/u);
});
