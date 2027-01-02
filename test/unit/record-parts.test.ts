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
  renderRegisteredSurfaceComponent,
} from '../../apps/web/src/component-registry.js';
import { costAnswers } from '../../apps/web/src/engine-answers/costing.js';
import { timeAnswers } from '../../apps/web/src/engine-answers/time.js';
import { custodyAnswers } from '../../apps/web/src/engine-answers/custody.js';
import { dueAnswer } from '../../apps/web/src/engine-answers/due.js';
import { orderedForAnswer } from '../../apps/web/src/engine-answers/supply.js';
import {
  DEFAULT_RECORD_PARTS,
  partShows,
  defaultPartsFor,
  LAYOUT_PARTS_SURFACE_READER,
  NOTICES_MEMBER,
  layoutDigest,
  registerEngineSourceProvider,
  pageRowsOf,
  type PartRecord,
  type RecordPart,
  type RecordPartAnswer,
} from '../../packages/canonical-model/src/index.js';
import type { Condition } from '../../packages/canonical-model/src/condition.js';
import {
  ADD_TO_DRAFT_WAY,
  ORDER_WAY,
} from '../../packages/canonical-model/src/ordered-for-source.js';
import { sourceOfOneRecord } from '../../packages/canonical-model/src/engine-source-shape.js';
import { engineProviderKeys } from '../../packages/canonical-model/src/engine-sources.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  CustomizationPatchSchema,
  layoutCommand,
  renderReleaseDiff,
  type LayoutTarget,
} from '../../packages/customization/src/index.js';
import { DRAFTER_SELECTION_SCHEMAS } from '../../packages/customization/src/ai-draft-kinds.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import {
  knownPartLines,
  partInWords,
  shownPage,
} from '../../packages/customization/src/layout-revision.js';
import {
  answersOfRecord,
  registerEngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import { layoutBindingsProblem } from '../../packages/postgres-provider/src/layout-admission.js';
import { layoutOf, VISIT, visitPatches } from '../helpers/fill-form-fixture.js';

const PAGE = 'northstar.app:surface.custom_site_visit_detail';
const TIDES = 'test.tides:source.tides';
const HIGH = 'test.tides:column.high';
const LOW = 'test.tides:column.low';
let asked = 0;
let running = true;
let tideLabel = 'Tides';
registerEngineSourceProvider({
  provider: 'test.tides',
  sources: (revision) => {
    asked += 1;
    return running
      ? sourceOfOneRecord(revision, {
          sourceId: TIDES,
          label: tideLabel,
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
  assert.equal(body.order.at(-2), body.parts![0]!.id);
  assert.equal(body.parts![0]!.label.text, 'Tide');
  assert.deepEqual(body.parts![0]!.entries[0]!.columns, [{ columnId: HIGH }]);
  const off = bodyOf(
    arranged(add, (target) => ({
      action: 'removePart',
      member: member(target),
    })),
  );
  // Off for good: an arranged page shows what stands on it and no default.
  assert.deepEqual(off.parts, []);
});

test('a design without a part keeps its bytes, and an older reader refuses one with it', () => {
  const plain = bodyOf(authored);
  assert.ok(!('parts' in plain));
  // A change of a section writes no part.
  const section = plain.order[0]!;
  const renamed = bodyOf(
    arranged(() => ({ action: 'rename', member: section, label: 'Visit' })),
  );
  assert.ok(!('parts' in renamed));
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
    assert.deepEqual(
      target.known!.sources.filter(({ sourceId }) => sourceId === TIDES),
      [],
    );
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

/** A page of these defaults, before or after its company arranged fields. */
const showing = (composed: boolean): LayoutTarget => ({
  ...targetIn(authored),
  composed,
  known: {
    sources: DEFAULT_RECORD_PARTS.flatMap(({ entries, title }) =>
      entries.map(({ source, columns }) => ({
        sourceId: source,
        label: title,
        row: 'One row.',
        columns: columns.map(({ columnId }) => ({
          columnId,
          label: columnId,
        })),
      })),
    ),
    values: [],
  },
});
const DUE = 'default/northstar.service:source.due';
const CHANGES = 'default/northstar.history:source.changes';

test('the first change of a part writes exactly what the page showed, and moves nothing else', () => {
  for (const composed of [true, false]) {
    const target = showing(composed);
    const before = shownPage(target);
    const patch = layoutCommand(target, {
      action: 'rename',
      member: CHANGES,
      label: 'History',
    });
    const after = bodyOf(designed([patch]));
    const title = (id: string) =>
      before.defaults.get(id)?.title ??
      after.parts!.find((part) => part.id === id)?.label.text ??
      id;
    assert.deepEqual(
      after.order.map(title),
      before.order.map((id) => (id === CHANGES ? 'History' : title(id))),
      'the first change moved, added or dropped a part',
    );
    assert.equal(
      after.parts!.some((part) => part.label.text === 'Who has it now'),
      composed,
      'a page of fields alone gets a part it never showed',
    );
  }
});

test('every part that stands on a page nobody arranged names an engine there is', () => {
  const engines = new Set(engineProviderKeys());
  for (const { entries } of DEFAULT_RECORD_PARTS)
    for (const { source, columns } of entries) {
      const provider = source.split(':')[0]!;
      assert.ok(engines.has(provider), source);
      for (const { columnId } of columns)
        assert.equal(columnId.split(':')[0], provider, columnId);
    }
});

test('an arranged page never changes by itself: an engine turned on later is offered, not shown', () => {
  const target = showing(true);
  const patch = layoutCommand(target, { action: 'removePart', member: DUE });
  const { parts } = bodyOf(designed([patch]));
  assert.ok(parts!.every((part) => part.label.text !== 'Due'));
  assert.deepEqual(defaultPartsFor({ parts, composed: true }), []);
  // Nor when the last part is gone.
  assert.deepEqual(defaultPartsFor({ parts: [], composed: true }), []);
  assert.ok(defaultPartsFor({ composed: true }).length > 0);
});

test('whoever approves reads the parts, and on which arranged page a new engine is not seen', () => {
  const said = (from: unknown, to: unknown) =>
    renderReleaseDiff({
      diff: {
        changes: [
          {
            constructKind: 'surfaceDefinition',
            changeKind: 'changed',
            subjectId: PAGE,
          },
        ],
      } as never,
      from: from as never,
      to: to as never,
      storage: [],
    }).lines.join('\n');
  const add = () =>
    ({
      action: 'addPart',
      part: { label: 'Water', entries: [tides()] },
    }) as const;
  assert.match(
    said(authored, arranged(add)),
    /Now .*Kind\) → Pictures, files and inquiries → Water \(what the system knows: Tides as a table: Ebb, High water\)/u,
  );
  const empty = arranged(add, (target) => ({
    action: 'removePart',
    member: target.body.parts![0]!.id,
  }));
  // The changes of a visit are kept from now on; its page is arranged.
  const later = applyCustomizationPatches(empty as never, [
    CustomizationPatchSchema.parse({
      kind: 'declareChangeHistory',
      entity: VISIT,
      show: true,
    }),
  ]);
  assert.ok(later.status === 'applied');
  assert.match(
    said(empty, later.authored),
    /is arranged by your company and does not change by itself: “Changes” can be shown there now, and is not on it until somebody adds it in Customize\./u,
  );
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
  assert.throws(
    add({
      entries: [tides()],
      when: {
        kind: 'required',
        schemaVersion: 'v6',
        operand: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: 'x.y:field.z',
          select: 'value',
        },
      },
    }),
    /nothing by that name to go by/u,
  );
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

const STAGE = 'x.y:derived_state_field.machine.job';
const LEFT = 'x.y:field.left';
const CODE = 'x.y:field.currency';
const DUE_DAY = 'x.y:field.due';
const field = (fieldId: string) =>
  ({ kind: 'field', schemaVersion: 'v6', fieldId, select: 'value' }) as const;
const isStage = (stage: string): Condition => ({
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: field(STAGE),
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'text', value: stage },
  },
});
const recordOf = (
  stage: string,
  values: Record<string, unknown> = {},
  withheld: readonly string[] = [],
): PartRecord => ({
  values: { [STAGE]: stage, ...values },
  withheld: new Set(withheld),
  kindOf: (fieldId) =>
    (({ [STAGE]: 'choice', [LEFT]: 'money', [DUE_DAY]: 'moment' }) as const)[
      fieldId
    ],
  today: '2026-06-30',
  dayOf: (moment) => moment.slice(0, 10),
});
const context = (
  known: readonly RecordPartAnswer[],
  shows: ReadonlyMap<string, 'yes' | 'no' | 'withheld'> = new Map(),
) =>
  ({
    data: { status: 'READY', records: [], known, shows },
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
    when: { where: isStage('x:state.out') },
  };
  const at = (stage: string) =>
    renderPlacedPart(
      context(known, new Map([[part.id, partShows(part, recordOf(stage))]])),
      part,
    );
  assert.equal(
    text(at('x:state.out')),
    'Still with the customer Unit Since Tent 4 2026-07-01 09:00 Heater 2 2026-07-02 09:00',
  );
  assert.equal(at('x:state.closed'), '');
  // Nothing out: the part is not there at all.
  assert.equal(renderPlacedPart(context([]), { ...part, when: undefined }), '');
});

test('a made-up engine answers through the shared reading half, and a page draws it by its source alone', async () => {
  let told: () => Promise<readonly RecordPartAnswer[]> = () =>
    Promise.resolve([
      {
        source: TIDES,
        columns: [
          { columnId: HIGH, label: 'High water' },
          { columnId: LOW, label: 'Low water' },
        ],
        rows: [
          {
            rowId: '1',
            cells: { [HIGH]: { text: '06:10' }, [LOW]: { text: '12:25' } },
          },
        ],
        say: [],
      },
    ]);
  registerEngineSourceReader({
    provider: 'test.tides',
    recordSources: [TIDES],
    record: () => told(),
  });
  const page = async (placed = true) =>
    text(
      renderKnownPart(
        context(await answersOfRecord({} as never, new Set([TIDES]))),
        'Water',
        [tides()],
        'p',
        placed,
      ),
    );
  assert.equal(await page(), 'Water Ebb High water 12:25 06:10');
  assert.deepEqual(await answersOfRecord({} as never, new Set()), []);
  // A right that is missing and a read that failed never look like nothing.
  told = () => Promise.reject(new Error('no'));
  const unread = 'Water This could not be read just now. Open the page again.';
  assert.equal(await page(), unread);
  assert.equal(await page(false), unread);
  told = () =>
    Promise.resolve([
      { source: TIDES, state: 'withheld', columns: [], rows: [], say: [] },
    ]);
  assert.equal(await page(), 'Water Not shown to you.');
  assert.equal(await page(false), '');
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
    render(due, 'northstar.service:column.status'),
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

test('a part shows by the one language of conditions: a stage, an amount in its currency, the company’s day', () => {
  const amount = (currency: string): Condition => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'greaterThan',
    left: field(LEFT),
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: {
        kind: 'decimal',
        value: '0',
        precision: 38,
        scale: 18,
        currency,
        unit: null,
      },
    },
  });
  const late: Condition = {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'lessThan',
    left: field(DUE_DAY),
    right: { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 },
  };
  const owed = {
    when: {
      where: {
        kind: 'all',
        schemaVersion: 'v6',
        terms: [isStage('x:state.done'), amount('CAD'), late],
      } as Condition,
      currencies: [{ of: LEFT, by: CODE }],
    },
  };
  const values = {
    [LEFT]: '80.00',
    [CODE]: 'CAD',
    [DUE_DAY]: '2026-06-29T22:00:00.000Z',
  };
  assert.equal(partShows(owed, recordOf('x:state.done', values)), 'yes');
  assert.equal(partShows(owed, recordOf('x:state.open', values)), 'no');
  for (const other of [
    { [LEFT]: '0.00' },
    { [CODE]: 'EUR' },
    { [DUE_DAY]: '2026-06-30T00:00:00.000Z' },
    { [DUE_DAY]: null },
  ])
    assert.equal(
      partShows(owed, recordOf('x:state.done', { ...values, ...other })),
      'no',
      JSON.stringify(other),
    );
  // Who may not see the amount is told that, whatever the amount is.
  for (const left of ['80.00', '0.00'])
    assert.equal(
      partShows(
        owed,
        recordOf('x:state.done', { ...values, [LEFT]: left }, [LEFT]),
      ),
      'withheld',
    );
});

test('the page offers its own facts and the rows that link to it, by the same names everywhere', () => {
  const { sources, values } = targetIn(authored).known!;
  const facts = sources.find(({ sourceId }) => sourceId === 'page:facts')!;
  assert.ok(facts.columns.length > 1);
  assert.ok(values.length > 0);
  const patches = (): Parameters<typeof layoutCommand>[1] => ({
    action: 'addPart',
    part: {
      label: 'In short',
      entries: [
        {
          source: 'page:facts',
          show: 'figures',
          columns: [{ columnId: facts.columns[0]!.columnId }],
        },
        tides(),
      ],
    },
  });
  assert.match(
    partInWords(bodyOf(arranged(patches)).parts!.at(-1)!, arranged(patches)),
    new RegExp(
      `^In short \\(what the system knows: Facts of this record as figures: ${facts.columns[0]!.label}; Tides as a table`,
      'u',
    ),
  );
  // Every offered list of rows names a link and the list it is read by.
  const types = knownForPages(authored);
  const linked = (authored as Definition).surfaces
    .filter(({ surfaceRole }) => surfaceRole === 'record')
    .flatMap((surface) => types(surface as never).sources)
    .filter(({ sourceId }) => /^page:(?:lines|linked)/u.test(sourceId));
  assert.ok(linked.length > 5);
  for (const { sourceId, columns } of linked) {
    assert.ok(pageRowsOf(sourceId), sourceId);
    assert.ok(columns.length > 0);
  }
});

test('the links under an entry are the company’s: its words, its order, or none', () => {
  const [add, order] = [ADD_TO_DRAFT_WAY, ORDER_WAY];
  const page = {
    surfaceId: PAGE,
    dataSourceQueryId: 'northstar.app:query.custom_site_visit_get',
    lifecycle: 'active',
  };
  const at = {
    data: {
      status: 'READY',
      records: [{ recordId: 'r', archived: false }],
      known: [
        {
          source: TIDES,
          columns: [],
          rows: [],
          say: ['Two tides.'],
          ways: [
            { wayId: order, label: 'Order for this', opens: 'thisPage' },
            {
              wayId: add,
              label: 'Draft 1',
              before: 'Or add it to a draft',
              opens: 'thisPage',
            },
            { wayId: add, label: 'Draft 2', opens: 'thisPage' },
          ],
        } satisfies RecordPartAnswer,
      ],
    },
    surface: page,
    surfaces: [page],
    view: {},
  } as unknown as Parameters<typeof renderKnownPart>[0];
  const drawn = (ways?: RecordPart['entries'][number]['ways']) =>
    text(
      renderKnownPart(
        at,
        'Water',
        [{ ...tides(), ...(ways && { ways }) }],
        'p',
        true,
      ),
    );
  assert.equal(
    drawn(),
    'Water Two tides. Order for this Or add it to a draft: Draft 1 Draft 2',
  );
  assert.equal(
    drawn([
      { wayId: add, label: 'Put it with' },
      { wayId: order, label: 'Buy' },
    ]),
    'Water Two tides. Put it with: Draft 1 Draft 2 Buy',
  );
  assert.equal(drawn([]), 'Water Two tides.');
});

test('a page whose fields nobody arranges takes parts and their place, and its fields stay', () => {
  const definition = authored as Definition;
  const target = customizationTargets(definition).layouts!.find(
    ({ closed, known }) => closed && known!.sources.length > 0,
  )!;
  const surface = target.body.surfaceId;
  const { sections } = target.body;
  const facts = target.known!.sources[0]!;
  const patch = layoutCommand(target, {
    action: 'addPart',
    part: {
      label: 'In short',
      entries: [
        {
          source: facts.sourceId,
          show: 'figures',
          columns: [{ columnId: facts.columns[0]!.columnId }],
        },
      ],
    },
  });
  const built = designed([patch]);
  const { body } = layoutOf(built, surface, 'detail');
  assert.equal(body.parts!.at(-1)!.label.text, 'In short');
  assert.deepEqual(body.sections, sections);
  // Its place may change; a section, a field and their names may not.
  const again = layoutOf(built, surface, 'detail');
  designed([
    patch,
    layoutCommand(again, { action: 'up', member: body.parts!.at(-1)!.id }),
  ]);
  const refused = applyCustomizationPatches(built as never, [
    CustomizationPatchSchema.parse(
      layoutCommand(again, {
        action: 'rename',
        member: sections[0]!.id,
        label: 'Mine',
      }),
    ),
  ]);
  assert.ok(refused.status !== 'applied');
  assert.match(
    JSON.stringify(refused),
    /fields of this page stay as they are/u,
  );
});

test('a warning no press says yet is named and moved, and never taken off or hidden', () => {
  const why = 'It stays: nothing else tells it.';
  const target = targetIn(authored);
  const known = {
    ...target.known!,
    sources: target.known!.sources.map((one) =>
      one.sourceId === TIDES ? { ...one, stays: why } : one,
    ),
  };
  const add = () =>
    ({
      action: 'addPart',
      part: { label: 'Water', entries: [tides()] },
    }) as const;
  const at = { ...targetIn(arranged(add)), known };
  const member = at.body.parts![0]!.id;
  const [value] = at.known.values;
  for (const command of [
    { action: 'removePart' },
    {
      action: 'changePart',
      part: {
        when: {
          kind: 'required' as const,
          schemaVersion: 'v6' as const,
          operand: value!.operand,
        },
      },
    },
  ])
    assert.throws(
      () => layoutCommand(at, { ...command, member }),
      new RegExp(why, 'u'),
      command.action,
    );
  layoutCommand(at, { action: 'rename', member, label: 'Tide' });
  layoutCommand(at, { action: 'up', member });
});

test('the page of a line can be arranged', () => {
  const definition = authored as Definition;
  const lines = new Set(
    (
      definition as unknown as {
        relations: {
          ownership: string;
          sourceEntity: { targetId: string };
        }[];
      }
    ).relations
      .filter(({ ownership }) => ownership === 'parentScopedChild')
      .map(({ sourceEntity }) => sourceEntity.targetId),
  );
  const ofLine = customizationTargets(definition).layouts!.filter(
    ({ body }) => {
      const page = definition.surfaces.find(
        (one) => one.surfaceId === body.surfaceId,
      );
      const query = (
        definition as unknown as {
          queries: { queryId: string; sourceEntity: { targetId: string } }[];
        }
      ).queries.find(
        ({ queryId }) =>
          queryId === (page!.dataSource as { targetId: string }).targetId,
      );
      return body.mode === 'detail' && lines.has(query!.sourceEntity.targetId);
    },
  );
  assert.ok(ofLine.length > 0);
  assert.ok(ofLine.every(({ closed }) => closed));
});

test('by hand: parts 120.00 and time 80.00 of a repair invoiced at 150.00 leave -50.00; who may not see amounts sees the hours and never 0.00', () => {
  const posted = {
    status: 'available',
    cutover: '2026-01-01T00:00:00Z',
    months: [],
    totals: [
      { currency: 'CAD', revenue: '0.00', cost: '120.00', margin: '-120.00' },
    ],
  };
  const labour = {
    status: 'shown',
    entries: 1,
    missing: 0,
    running: 0,
    totals: [{ currency: 'CAD', amount: '80.00', entries: 1 }],
  };
  const invoiced = {
    status: 'ready',
    totals: [
      {
        currency: 'CAD',
        invoiced: '150.00',
        draft: '0.00',
        credited: '0.00',
        booked: '0.00',
      },
    ],
    invoices: [],
  };
  const costs = (record: object, sent: object) =>
    costAnswers({
      record,
      invoiced: sent,
      typeLabel: () => 'Invoice',
      linkLabel: () => undefined,
      ownLabel: 'Repair',
    } as unknown as Parameters<typeof costAnswers>[0]);
  const time = timeAnswers([
    {
      entryId: 'e1',
      personName: 'Ben Okafor',
      workDay: '2026-06-30',
      startedAt: '2026-06-30T08:00:00Z',
      endedAt: '2026-06-30T10:00:00Z',
      zone: 'UTC',
      seconds: 7_200,
      state: 'closed',
      marks: [],
      note: null,
    },
  ] as unknown as Parameters<typeof timeAnswers>[0]);
  /** The company's own small part: hours, and the result alone. */
  const page = (known: readonly RecordPartAnswer[]) =>
    text(
      renderKnownPart(
        context(known),
        'How did it go',
        [
          {
            source: 'northstar.time:source.entries',
            show: 'table',
            columns: [
              { columnId: 'northstar.time:column.who' },
              { columnId: 'northstar.time:column.hours' },
            ],
          },
          {
            source: 'northstar.costing:source.result',
            show: 'figures',
            columns: [
              { columnId: 'northstar.costing:column.margin', label: 'Result' },
            ],
          },
        ],
        'p',
        true,
      ),
    );
  assert.match(
    page([
      ...time,
      ...costs(
        { costObjectProfitAndLoss: posted, labourCost: labour },
        invoiced,
      ),
    ]),
    /^How did it go Who Hours Ben Okafor 2\.00 h .*Result CAD -50\.00/u,
  );
  const technician = page([
    ...time,
    ...costs(
      {
        costObjectProfitAndLoss: { status: 'withheld' },
        labourCost: { status: 'withheld' },
      },
      { status: 'withheld' },
    ),
  ]);
  assert.match(technician, /Ben Okafor 2\.00 h .*not shown to you/u);
  assert.doesNotMatch(technician, /0\.00 |CAD|50|120|80\.00|150/u);
});

test('a stored change is applied from its own bytes: a later word, column or engine of ours changes nothing of it', () => {
  // As the first release of parts wrote it: arranged, a part added, renamed,
  // moved, and a member that a later release draws no more.
  const stored: unknown[] = [];
  let built = authored;
  for (const command of [
    () => ({
      action: 'addPart',
      part: { label: 'Water', entries: [tides()] },
    }),
    (target: LayoutTarget) => ({
      action: 'up',
      member: target.body.parts![0]!.id,
    }),
    (target: LayoutTarget) => ({
      action: 'rename',
      member: target.body.parts![0]!.id,
      label: 'Tide',
    }),
    () => ({ action: 'up', member: 'page/files' }),
  ] as ((target: LayoutTarget) => Parameters<typeof layoutCommand>[1])[]) {
    stored.push(layoutCommand(targetIn(built), command(targetIn(built))));
    built = designed(stored);
  }
  const bytes = JSON.stringify(stored);
  const before = layoutDigest(bodyOf(built));
  const replayed = () =>
    layoutDigest(bodyOf(designed(JSON.parse(bytes) as unknown[])));
  assert.equal(replayed(), before);
  // The engine is gone, has another label, or has a column more.
  const kept = { label: tideLabel, running };
  try {
    tideLabel = 'Tides, as we call them now';
    assert.equal(replayed(), before, 'a word of ours stops a stored change');
    running = false;
    assert.equal(replayed(), before, 'an engine that is gone stops it');
  } finally {
    ({ label: tideLabel, running } = kept);
  }
  // Which hand-made members the page had is in the change, not in the code.
  const [first] = JSON.parse(bytes) as {
    edits: { kind: string; members?: string[] }[];
  }[];
  assert.deepEqual(
    first!.edits.find(({ kind }) => kind === 'arrangeParts')!.members,
    ['page/files'],
  );
  assert.doesNotMatch(bytes, /Pictures, files/u);
});

test('a page arranged while the notices were drawn by hand keeps them, each once', () => {
  // Written by the program as it was then: its page had one member more.
  const old = JSON.parse(
    readFileSync('test/fixtures/layout-with-notices.json', 'utf8'),
  ) as object;
  const { order, parts } = bodyOf(designed([old]));
  assert.ok(order.includes(NOTICES_MEMBER));
  const REVERSAL = 'northstar.journals:source.reversal';
  const RATES = 'northstar.time:source.pay_rates';
  const left = (
    page: Omit<Parameters<typeof defaultPartsFor>[0], 'composed'>,
  ) =>
    defaultPartsFor({ ...page, composed: true }).flatMap(({ entries }) =>
      entries.map(({ source }) => source),
    );
  const all = left({ parts, arrangedBefore: true });
  // Pay rates stood after the tables by hand, whatever the layout said.
  assert.ok(all.includes(REVERSAL) && all.includes(RATES));
  assert.ok(
    all.every((one) => !one.includes('service')),
    'only what was drawn by hand then',
  );
  // One of them got a place of its own: it is not told twice.
  for (const source of [REVERSAL, RATES])
    assert.deepEqual(
      left({
        parts: [{ ...parts![0]!, entries: [{ ...tides(), source }] }],
        arrangedBefore: true,
      }),
      all.filter((one) => one !== source),
    );
  // Taken off, it would stand there again: that is said, and nothing is approved
  // that changes nothing. What was a part from the start goes.
  const page = targetIn(designed([old]));
  const fixed = {
    ...parts![0]!,
    id: 'part/fixed',
    entries: [{ ...tides(), source: RATES }],
  };
  page.body.parts = [...parts!, fixed];
  page.body.order = [...order, fixed.id];
  const off = (target: LayoutTarget, member: string) =>
    layoutCommand(target, { action: 'removePart', member });
  assert.throws(
    () => off(page, fixed.id),
    /come back by itself.*say when it shows/u,
  );
  assert.equal(off(page, parts![0]!.id).edits[0]!.kind, 'removePart');
  const later = structuredClone(page.body);
  later.order = later.order.filter((one) => one !== NOTICES_MEMBER);
  assert.equal(
    off({ ...page, body: later }, fixed.id).edits[0]!.kind,
    'removePart',
  );
  // Arranged from now on: what its company took off is off.
  assert.deepEqual(left({ parts }), []);
  // A page that is arranged from now on has each as a part, and no such member.
  const now = arranged(() => ({
    action: 'addPart',
    part: { label: 'Water', entries: [tides()] },
  }));
  assert.ok(!bodyOf(now).order.includes(NOTICES_MEMBER));
});

test('on a page with lines, arranged before the pay rates were a part, they follow the lines, once', () => {
  const RATES = 'northstar.time:source.pay_rates';
  const PERSON = 'northstar.time:column.person';
  const known = [
    {
      source: RATES,
      columns: [{ columnId: PERSON, label: 'Person' }],
      rows: [{ rowId: 'a', cells: { [PERSON]: { text: 'Kim Specimen' } } }],
      say: [],
      folded: 'Show 1 pay rate',
    },
  ];
  const page = context(known);
  const lines = {
    definition: { datasetId: 'lines', label: 'Its lines', columns: [] },
    rows: [],
    status: 'ready',
  };
  const drawn = (members: readonly string[]) =>
    ['sections', 'childTables']
      .map(
        (slot) =>
          renderRegisteredSurfaceComponent({
            ...page,
            data: {
              ...page.data,
              composition: { children: [lines], url: '/', fields: {} },
            },
            slot: { slot, contentReferenceId: slot },
            surface: {
              surfaceId: PAGE,
              surfaceRole: 'record',
              archetype: 'record',
              composition: { children: [], actions: [], fields: [] },
              layouts: [
                {
                  body: {
                    mode: 'detail',
                    order: [...members, 'tables'],
                    parts: [],
                    sections: [],
                    blocks: [{ id: 'tables', kind: 'children' }],
                  },
                },
              ],
            },
          } as unknown as Parameters<
            typeof renderRegisteredSurfaceComponent
          >[0]).html,
      )
      .join('');
  const before = drawn([NOTICES_MEMBER]);
  assert.equal(
    before.match(new RegExp(`data-known="${RATES}"`, 'gu'))?.length,
    1,
  );
  assert.ok(before.indexOf('Its lines') < before.indexOf(RATES), before);
  // Arranged from now on, they stand where their company puts them.
  assert.ok(!drawn([]).includes(RATES));
});

test('a way that is sent opens its page with a yes to give, and says only what its engine put there', () => {
  const page = context([
    {
      source: TIDES,
      columns: [{ columnId: HIGH, label: 'High water' }],
      rows: [{ rowId: 'a', cells: { [HIGH]: { text: '4' } } }],
      say: [],
      ways: [
        {
          wayId: 'test.tides:way.warn',
          label: 'Review the <warning>',
          opens: 'thisPage',
          sends: { operationId: 'x"y' },
        },
      ],
    },
  ]);
  const html = renderKnownPart(
    { ...page, surface: { surfaceId: PAGE } as typeof page.surface },
    'Water',
    [{ ...tides([{ columnId: HIGH }]), show: 'sentence' }],
    'part',
  );
  assert.match(html, /<form method="post"/u);
  assert.match(html, /name="operationId" value="x&quot;y"/u);
  assert.match(html, /type="submit">Review the &lt;warning&gt;<\/button>/u);
  assert.doesNotMatch(html, /<p>[^<]*<form/u);
});

test('a button placed in a part shows whenever the part shows, also while the part has nothing to say', () => {
  const part: RecordPart = {
    id: 'part/7f2ba6a0-3f1e-4d0f-9a3a-0a1b2c3d4e5f',
    label: { schemaVersion: 'v6', text: 'Water' },
    entries: [tides()],
    when: { where: isStage('x:state.out') },
  };
  const page = (shows: 'yes' | 'no', withButton: boolean) => {
    const at = context([], new Map([[part.id, shows]]));
    return text(
      renderPlacedPart(
        {
          ...at,
          data: {
            ...at.data,
            partButtons: {
              url: '/',
              buttons: withButton
                ? [
                    {
                      actionId: 'x:action.gate',
                      label: 'Open the gate',
                      place: 'part',
                      part: part.id,
                    },
                  ]
                : [],
            },
          },
        } as unknown as typeof at,
        part,
      ),
    );
  };
  assert.equal(page('yes', true), 'Water Open the gate');
  assert.equal(page('yes', false), '');
  assert.equal(page('no', true), '');
});

test('who approves that a part is taken off reads which button goes with it', () => {
  const on = arranged(() => ({
    action: 'addPart',
    part: { label: 'Water', entries: [tides()] },
  })) as Record<string, unknown> & { surfaces: Record<string, unknown>[] };
  const [{ id: member }] = bodyOf(on).parts as [RecordPart];
  // Only what the words read of a button.
  const withButton = (definition: unknown) => ({
    ...(definition as typeof on),
    surfaces: (definition as typeof on).surfaces.map((surface) =>
      surface.surfaceId === PAGE
        ? {
            ...surface,
            popupActions: [
              {
                actionId: 'a',
                revisionId: 'r',
                status: 'active',
                label: { schemaVersion: 'v6', text: 'Open the gate' },
                target: { kind: 'engineAction', action: 'giveNumbers' },
                inputs: [],
                part: member,
              },
            ],
          }
        : surface,
    ),
  });
  const after = (command: Parameters<typeof layoutCommand>[1]) => {
    const result = applyCustomizationPatches(
      on as never,
      [layoutCommand(targetIn(on), command)] as never,
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return JSON.stringify(
      renderReleaseDiff({
        diff: {
          changes: [
            {
              constructKind: 'surfaceDefinition',
              changeKind: 'changed',
              subjectId: PAGE,
            },
          ],
        },
        from: withButton(on),
        to: withButton(result.authored),
        storage: [],
      } as never),
    );
  };
  const goes =
    /The button \\"Open the gate\\" stands in \\"Water\\", which is taken off/u;
  assert.match(after({ action: 'removePart', member }), goes);
  assert.doesNotMatch(after({ action: 'rename', member, label: 'Tide' }), goes);
});

test('optional engine explanation stays behind a closed disclosure, refusal stays visible', () => {
  const page = context([
    {
      source: TIDES,
      columns: [{ columnId: HIGH, label: 'High water' }],
      rows: [{ rowId: 'a', cells: { [HIGH]: { text: '4' } } }],
      say: ['Action required: adjust the reading.'],
      explain: ['Background calculation only.'],
    },
  ]);
  const html = renderKnownPart(
    { ...page, surface: { surfaceId: PAGE } as typeof page.surface },
    'Water',
    [{ ...tides([{ columnId: HIGH }]), show: 'sentence' }],
    'part',
  );
  assert.match(
    html,
    /<p>Action required: adjust the reading\.<\/p><details class="part-explanation"><summary>How it works<\/summary><p>Background calculation only\.<\/p><\/details>/u,
  );
});
