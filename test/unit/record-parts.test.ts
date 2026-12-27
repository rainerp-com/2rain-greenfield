/**
 * RECORD-PARTS-1: a part of a record page that an engine fills and the company
 * names, narrows, places and takes off. The record type and the engine here are
 * made up: nothing in the code names either.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderKnownPart,
  renderPlacedPart,
} from '../../apps/web/src/component-registry.js';
import {
  custodyAnswers,
  dueAnswer,
  orderedForAnswer,
} from '../../apps/web/src/record-part-answers.js';
import {
  DEFAULT_RECORD_PARTS,
  defaultPartsFor,
  LAYOUT_PARTS_SURFACE_READER,
  layoutDigest,
  registerEngineSourceProvider,
  type RecordPart,
  type RecordPartAnswer,
} from '../../packages/canonical-model/src/index.js';
import { sourceOfOneRecord } from '../../packages/canonical-model/src/engine-source-shape.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  CustomizationPatchSchema,
  layoutCommand,
  type LayoutTarget,
} from '../../packages/customization/src/index.js';
import { DRAFTER_SELECTION_SCHEMAS } from '../../packages/customization/src/ai-draft-kinds.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import {
  knownPartLines,
  partInWords,
} from '../../packages/customization/src/layout-revision.js';
import { layoutBindingsProblem } from '../../packages/postgres-provider/src/layout-admission.js';
import { layoutOf, VISIT, visitPatches } from '../helpers/fill-form-fixture.js';

const PAGE = 'northstar.app:surface.custom_site_visit_detail';
const TIDES = 'test.tides:source.tides';
const HIGH = 'test.tides:column.high';
const LOW = 'test.tides:column.low';
let asked = 0;
let running = true;
registerEngineSourceProvider({
  provider: 'test.tides',
  sources: (revision) => {
    asked += 1;
    return running
      ? sourceOfOneRecord(revision, {
          sourceId: TIDES,
          label: 'Tides',
          row: 'One tide at the site.',
          columns: [
            { columnId: HIGH, label: 'High water' },
            { columnId: LOW, label: 'Low water' },
          ],
          typeIds: [VISIT],
        })
      : [];
  },
});

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
/** The design after these changes, without compiling it. */
const designed = (patches: readonly unknown[] = []): unknown => {
  const result = applyCustomizationPatches(
    base,
    [...visitPatches, ...patches].map((patch) =>
      CustomizationPatchSchema.parse(patch),
    ),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored;
};
const authored = designed();
type Definition = Parameters<typeof customizationTargets>[0];
const targetIn = (definition: unknown): LayoutTarget => {
  const target = layoutOf(definition, PAGE, 'detail');
  return {
    ...target,
    known: knownForPages(definition)(
      (definition as Definition).surfaces.find(
        (one) => one.surfaceId === PAGE,
      ) as never,
    ),
  };
};
const tides = (
  columns = [{ columnId: LOW, label: 'Ebb' }, { columnId: HIGH }],
) => ({
  source: TIDES,
  show: 'table' as const,
  columns,
});
/** The design after these commands, each on the page the one before left. */
const arranged = (
  ...commands: ((target: LayoutTarget) => Parameters<typeof layoutCommand>[1])[]
) => {
  const patches: unknown[] = [];
  let built = authored;
  for (const command of commands) {
    const target = targetIn(built);
    patches.push(layoutCommand(target, command(target)));
    built = designed(patches);
  }
  return built;
};
const bodyOf = (definition: unknown) =>
  layoutOf(definition, PAGE, 'detail').body;

test('a company adds a part of an engine nobody named, narrows it, moves it and takes it off', () => {
  const added = arranged(() => ({
    action: 'addPart',
    part: { label: 'Water at the site', entries: [tides()] },
  }));
  const [part] = bodyOf(added).parts!;
  assert.equal(part!.label.text, 'Water at the site');
  assert.equal(bodyOf(added).order.at(-1), part!.id);
  const add = () =>
    ({
      action: 'addPart',
      part: { label: 'Water at the site', entries: [tides()] },
    }) as const;
  const member = (target: LayoutTarget) => target.body.parts![0]!.id;
  const moved = arranged(
    add,
    (target) => ({ action: 'up', member: member(target) }),
    (target) => ({ action: 'rename', member: member(target), label: 'Tide' }),
    (target) => ({
      action: 'changePart',
      member: member(target),
      part: { entries: [{ ...tides(), columns: [{ columnId: HIGH }] }] },
    }),
  );
  const body = bodyOf(moved);
  assert.equal(body.order.at(0), body.parts![0]!.id);
  assert.equal(body.parts![0]!.label.text, 'Tide');
  assert.deepEqual(body.parts![0]!.entries[0]!.columns, [{ columnId: HIGH }]);
  const off = bodyOf(
    arranged(add, (target) => ({
      action: 'removePart',
      member: member(target),
    })),
  );
  assert.deepEqual([off.parts, off.partsOff], [[], [TIDES]]);
});

test('a design without a part keeps its bytes, and an older reader refuses one with it', () => {
  const plain = bodyOf(authored);
  assert.ok(!('parts' in plain) && !('partsOff' in plain));
  // A change of a section writes no part.
  const section = plain.order[0]!;
  const renamed = bodyOf(
    arranged(() => ({ action: 'rename', member: section, label: 'Visit' })),
  );
  assert.ok(!('parts' in renamed) && !('partsOff' in renamed));
  const { surfaces } = arranged(() => ({
    action: 'addPart',
    part: { entries: [tides()] },
  })) as { surfaces: readonly unknown[] };
  assert.match(
    layoutBindingsProblem(
      { surfaces },
      LAYOUT_PARTS_SURFACE_READER - 1,
      {},
      {},
    )!,
    /reader floor/u,
  );
});

test('an engine that is turned off leaves its part idle and stops no later change', () => {
  const add = () =>
    ({ action: 'addPart', part: { entries: [tides()] } }) as const;
  const definition = arranged(add);
  running = false;
  try {
    const target = targetIn(definition);
    assert.deepEqual(target.known!.sources, []);
    const section = target.body.order[0]!;
    const next = layoutCommand(target, {
      action: 'rename',
      member: section,
      label: 'Visit',
    });
    assert.equal(next.edits.length, 1);
    assert.match(
      partInWords(target.body.parts![0]!, definition),
      /something no longer known/u,
    );
  } finally {
    running = true;
  }
});

test('the first change of a default part writes the defaults as ordinary parts, once', () => {
  const [changes, due] = [
    'northstar.history:source.changes',
    'northstar.due:source.due',
  ];
  const target: LayoutTarget = {
    ...targetIn(authored),
    known: {
      sources: DEFAULT_RECORD_PARTS.filter(({ entries }) =>
        [changes, due].includes(entries[0]!.source),
      ).map(({ entries, title }) => ({
        sourceId: entries[0]!.source,
        label: title,
        row: 'One row.',
        columns: entries[0]!.columns.map(({ columnId }) => ({
          columnId,
          label: columnId,
        })),
      })),
      stages: [],
    },
  };
  const patch = layoutCommand(target, {
    action: 'removePart',
    member: `default/${changes!}`,
  });
  assert.deepEqual(
    patch.edits.map(({ kind }) => kind),
    ['placePart', 'placePart', 'removePart'],
  );
  const { parts, partsOff } = bodyOf(designed([patch]));
  assert.deepEqual(
    parts!.map((part) => part.label.text),
    ['Due'],
  );
  assert.deepEqual(partsOff, [changes]);
  // An engine that is turned on later still speaks by its default.
  const left = defaultPartsFor({ parts, partsOff });
  assert.equal(left.length, DEFAULT_RECORD_PARTS.length - 2);
  assert.ok(left.every(({ title }) => !['Due', 'Changes'].includes(title)));
});

test('what is not offered for the record is refused, and the assistant says the same member', () => {
  const target = targetIn(authored);
  const add = (part: object) => () =>
    layoutCommand(target, { action: 'addPart', part });
  assert.throws(
    add({ entries: [{ ...tides(), source: 'test.tides:source.moon' }] }),
    /something the system knows/u,
  );
  assert.throws(
    add({
      entries: [{ ...tides(), columns: [{ columnId: 'test.tides:column.x' }] }],
    }),
    /columns that Tides has/u,
  );
  assert.throws(add({ entries: [tides()], stages: ['x'] }), /stages/u);
  assert.throws(add({ entries: [] }), /at least one column/u);
  const layoutEdit = { action: 'addPart', part: { entries: [tides()] } };
  assert.ok(
    DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
      kind: 'addLayoutRevision',
      surface: PAGE,
      mode: 'detail',
      layoutEdit,
    }).success,
  );
  assert.match(
    knownPartLines(target).join('\n'),
    /may show test\.tides:source\.tides "Tides"/u,
  );
});

test('the catalogue is asked once for a design, however many pages it has', () => {
  const definition = authored as Definition;
  asked = 0;
  const { layouts } = customizationTargets(definition);
  assert.ok(layouts!.filter((one) => one.known).length > 3);
  assert.equal(asked, 1);
  // Applying a change asks nothing at all.
  const patch = layoutCommand(targetIn(authored), {
    action: 'addPart',
    part: { entries: [tides()] },
  });
  asked = 0;
  assert.equal(
    layoutDigest(bodyOf(designed([patch]))),
    patch.resultLayoutDigest,
  );
  assert.equal(asked, 0);
});

const context = (known: readonly RecordPartAnswer[]) =>
  ({
    data: { status: 'READY', records: [], known },
    surfaces: [],
    view: {},
  }) as unknown as Parameters<typeof renderKnownPart>[0];
const text = (html: string) =>
  html
    .replaceAll(/<[^>]*>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();

test('a rental order with two units still out shows two rows under the company’s own title', () => {
  const line = (name: string, since: string) => ({
    other: { entityId: 'x:entity.unit', recordId: name, name },
    clock: false,
    forgotten: false,
    since,
    until: '2026-07-10 17:00',
  });
  const known = custodyAnswers({
    who: [],
    has: [
      line('Tent 4', '2026-07-01 09:00'),
      line('Heater 2', '2026-07-02 09:00'),
    ],
    waiting: 0,
  });
  const part: RecordPart = {
    id: 'part/7f2ba6a0-3f1e-4d0f-9a3a-0a1b2c3d4e5f',
    label: { schemaVersion: 'v6', text: 'Still with the customer' },
    entries: [
      {
        source: 'northstar.custody:source.still_has',
        show: 'table',
        columns: [
          { columnId: 'northstar.custody:column.held', label: 'Unit' },
          { columnId: 'northstar.custody:column.since' },
        ],
      },
    ],
    stages: ['x:state.out'],
  };
  const at = (stage: string) =>
    renderPlacedPart(context(known), part, { values: { s: stage } } as never);
  assert.equal(
    text(at('x:state.out')),
    'Still with the customer Unit Since Tent 4 2026-07-01 09:00 Heater 2 2026-07-02 09:00',
  );
  assert.equal(at('x:state.closed'), '');
  // Nothing out: the part is not there at all.
  assert.equal(
    renderPlacedPart(context([]), { ...part, stages: undefined }, {
      values: {},
    } as never),
    '',
  );
});

test('narrowing a part hides no notice, and what is withheld stays withheld', () => {
  const render = (answer: RecordPartAnswer, column: string) =>
    text(
      renderKnownPart(
        context([answer]),
        'Part',
        [
          {
            source: answer.source,
            show: 'table',
            columns: [{ columnId: column }],
          },
        ],
        'p',
      ),
    );
  const due = dueAnswer(
    {
      kind: 'due',
      today: '2026-07-01',
      rows: [],
      more: 0,
      withheld: 2,
    } as never,
    'r',
  );
  assert.match(
    render(due, 'northstar.due:column.status'),
    /2 other kinds of due work are not shown/u,
  );
  const supply = orderedForAnswer(
    {
      orderEntityId: 'x:entity.order',
      offered: false,
      status: 'withheld',
    },
    { entityId: 'x:entity.job', recordId: 'r' },
  )!;
  assert.equal(
    render(supply, 'northstar.supply:column.order'),
    'Part Not shown to you.',
  );
});
