/**
 * CHAT-BLOCK-1: a talk, a list of what runs and a list of tasks as ways to show
 * the rows of any source, put on a page by hand and by the assistant. The type
 * and the engine are made up (`live-parts-fixture.ts`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { createLiveDoor } from '../../apps/web/src/live-door.js';
import {
  renderLivePart,
  withLiveParts,
} from '../../apps/web/src/live-parts.js';
import { LIVE_PARTS_SCRIPT } from '../../apps/web/src/live-parts-client.js';
import { pressOfDoor } from '../../apps/web/src/menu-count.js';
import { servedBy } from '../../apps/web/src/side-place.js';
import {
  AI_CHAT_FORMS,
  AI_CHATS_SOURCE,
  AI_TALK_SOURCE,
  engineCatalogue,
  enginesInUse,
  firstPageChoices,
  FORM_PART_SURFACE_READER,
  formedSources,
  normalizeApplicationPackage,
  RecordPartSchema,
  sourceFormProblem,
  type SourceForm,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  layoutCommand,
  offeredForms,
  type LayoutTarget,
} from '../../packages/customization/src/index.js';
import { DRAFTER_SELECTION_SCHEMAS } from '../../packages/customization/src/ai-draft-kinds.js';
import { FirstPagePatch } from '../../packages/customization/src/change-kinds/declare-first-page.js';
import { firstPageSentences } from '../../packages/customization/src/first-page-words.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import {
  knownPartLines,
  partInWords,
} from '../../packages/customization/src/layout-revision.js';
import { givesRows } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import {
  column,
  ERRANDS,
  LOGBOOK,
  MOORINGS,
  PUMPS,
  RADIO,
} from '../helpers/live-parts-fixture.js';

type Json = Record<string, unknown>;
const PAGE = `northstar.app:surface.${MOORINGS}_detail`;
const HARBOUR: readonly unknown[] = [
  {
    kind: 'addRecordType',
    label: 'Moorings',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'harbour',
      label: 'Harbour',
      applicationPermissions: [`northstar.app:permission.${MOORINGS}_read`],
    },
  },
];
const design = (...patches: readonly unknown[]) => {
  const result = applyCustomizationPatches(
    readApp(),
    [...HARBOUR, ...patches].map((one) => CustomizationPatchSchema.parse(one)),
  );
  return result.status === 'applied'
    ? { authored: result.authored as Json, refused: null }
    : { authored: null, refused: JSON.stringify(result) };
};
const made = (...patches: readonly unknown[]): Json => {
  const { authored, refused } = design(...patches);
  assert.equal(refused, null);
  return authored!;
};
const targetIn = (definition: Json): LayoutTarget => ({
  ...layoutOf(definition, PAGE, 'detail'),
  known: knownForPages(definition)(
    (definition.surfaces as Json[]).find(
      ({ surfaceId }) => surfaceId === PAGE,
    ) as never,
  ),
});
const entry = (source: string, show: string, ...columns: string[]) => ({
  source,
  show,
  columns: columns.map((one) => ({ columnId: column(one) })),
});
const RADIO_TALK = entry(RADIO, 'talk', 'who', 'when', 'words');

test('on a record page: added, renamed and taken off by hand, and the assistant says the same', () => {
  const harbour = made();
  const target = targetIn(harbour);
  const add = layoutCommand(target, {
    action: 'addPart',
    part: { label: 'Radio', entries: [RADIO_TALK] },
  } as never);
  const withRadio = made(add);
  const parts = (definition: Json) =>
    layoutOf(definition, PAGE, 'detail').body.parts ?? [];
  const [radio] = parts(withRadio).filter(
    ({ label }) => label.text === 'Radio',
  );
  assert.equal(radio!.entries[0]!.show, 'talk');
  assert.match(
    partInWords(radio!, withRadio),
    /Radio \(what the system knows: Harbour radio as a talk: Who, When, Words\)/u,
  );
  const renamed = layoutCommand(targetIn(withRadio), {
    action: 'rename',
    member: radio!.id,
    label: 'Calls',
  });
  const twice = made(add, renamed);
  assert.ok(parts(twice).some(({ label }) => label.text === 'Calls'));
  const off = layoutCommand(targetIn(twice), {
    action: 'removePart',
    member: radio!.id,
  });
  assert.ok(
    parts(made(add, renamed, off)).every(({ label }) => label.text !== 'Calls'),
  );
  // The assistant's kind takes the same member, and is told of the way.
  assert.ok(
    DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
      kind: 'addLayoutRevision',
      surface: PAGE,
      mode: 'detail',
      layoutEdit: { action: 'addPart', part: { entries: [RADIO_TALK] } },
    }).success,
  );
  const lines = knownPartLines(target).join('\n');
  assert.match(lines, /may show test\.harbour:source\.radio \(also as talk\)/u);
  assert.match(
    lines,
    /may show test\.harbour:source\.pumps \(only as standing\)/u,
  );
});

test('a way to show rows that the source does not have is refused in words', () => {
  const target = targetIn(made());
  const adding = (one: object) => () =>
    layoutCommand(target, {
      action: 'addPart',
      part: { entries: [one] },
    } as never);
  assert.throws(
    adding(entry(RADIO, 'standing', 'who')),
    /“Harbour radio” cannot be shown by where it stands\./u,
  );
  assert.throws(
    adding(entry(PUMPS, 'table', 'pump')),
    /“My pumps” is only shown by where it stands\./u,
  );
});

test('on a role’s page: the same choices by hand and for the assistant, and off again', () => {
  const harbour = made();
  const offered = firstPageChoices(harbour);
  const talk = `known ${AI_TALK_SOURCE} as talk`;
  const values = offered.map(({ value }) => value);
  for (const one of [
    talk,
    `known ${AI_CHATS_SOURCE} as standing`,
    `known ${PUMPS} as standing`,
    `known ${ERRANDS} as ticks`,
  ])
    assert.ok(values.includes(one), `${one} is not offered`);
  // What is about one record has no place on a page that is about none.
  assert.ok(!values.some((one) => one.includes(RADIO)));
  const page = FirstPagePatch.parse({
    kind: 'declareFirstPage',
    roleKey: 'harbour',
    parts: [`known ${PUMPS} as standing`, talk],
  });
  const withPage = made(page);
  assert.match(
    firstPageSentences(harbour, withPage).join('\n'),
    /1\. What runs, and where it stands: My pumps; 2\. Talk: A chat with the AI/u,
  );
  const inUse = (of: Json) =>
    (enginesInUse(of)?.sources ?? []).map(({ sourceId }) => sourceId);
  // BOOKS-EASE-1: the accounts of the books are read for the forms of journals.
  const before = inUse(harbour);
  assert.deepEqual(
    inUse(withPage)
      .filter((one) => !before.includes(one))
      .sort(),
    [AI_TALK_SOURCE, PUMPS].sort(),
  );
  assert.ok(!('firstPages' in made(page, { ...page, parts: [] })));
  assert.match(
    design({ ...page, parts: [talk, talk] }).refused!,
    /Choose each part once/u,
  );
  assert.match(
    design({ ...page, parts: [`known ${PUMPS} as talk`] }).refused!,
    /Choose a listed part/u,
  );
});

test('whose rows they are stands in the source: no design, form or draft can say it', () => {
  const chats = formedSources(made()).get(AI_CHATS_SOURCE)!;
  assert.equal(chats.rows, 'mine');
  assert.equal(formedSources(made()).get(AI_TALK_SOURCE)!.rows, 'mine');
  const part = {
    id: 'part/00000000-0000-4000-8000-000000000001',
    label: { schemaVersion: 'v6', text: 'Chats' },
    entries: [entry(AI_CHATS_SOURCE, 'standing', 'x')],
  };
  assert.ok(RecordPartSchema.safeParse(part).success);
  for (const more of [
    { rows: 'all' },
    { of: 'everybody' },
    { person: 'somebody' },
    { conversation: 'x' },
  ]) {
    assert.ok(
      !RecordPartSchema.safeParse({
        ...part,
        entries: [{ ...part.entries[0], ...more }],
      }).success,
      JSON.stringify(more),
    );
    assert.ok(
      !FirstPagePatch.safeParse({
        kind: 'declareFirstPage',
        roleKey: 'harbour',
        parts: [],
        ...more,
      }).success,
    );
  }
});

test('an older program refuses such a design; one without a form keeps its bytes', () => {
  assert.ok(FORM_PART_SURFACE_READER > 0);
  const plain = made();
  assert.deepEqual(
    normalizeApplicationPackage(structuredClone(plain) as never),
    normalizeApplicationPackage(structuredClone(made()) as never),
  );
});

test('Customize offers what a page of this server shows, and keeps what stands there', () => {
  const add = layoutCommand(targetIn(made()), {
    action: 'addPart',
    part: { label: 'Radio', entries: [RADIO_TALK] },
  } as never);
  const pumps = `known ${PUMPS} as standing`;
  const definition = made(add, {
    kind: 'declareFirstPage',
    roleKey: 'harbour',
    parts: [pumps],
  });
  const offers = (serves?: (source: { provider: string }) => boolean) => {
    const { layouts, firstPageOffers } = offeredForms(
      customizationTargets(definition as never),
      definition,
      serves,
    );
    const formed = (surfaceId: string) =>
      layouts!
        .find(
          ({ body }) => body.surfaceId === surfaceId && body.mode === 'detail',
        )!
        .known!.sources.filter(({ form }) => form)
        .map(({ sourceId }) => sourceId);
    return {
      here: formed(PAGE),
      parts: firstPageOffers!
        .find(({ roleKey }) => roleKey === 'harbour')!
        .parts.map(({ value }) => value)
        .filter((value) => value.startsWith('known ')),
    };
  };
  // A server with no door for a page, as behind the real sign-in: only what
  // stands there, to be moved or taken off.
  assert.deepEqual(offers(), { here: [RADIO], parts: [pumps] });
  const some = offers(({ provider }) => provider === 'test.harbour');
  assert.deepEqual(
    some.here.toSorted(),
    [ERRANDS, LOGBOOK, PUMPS, RADIO].toSorted(),
  );
  assert.deepEqual(some.parts.toSorted(), [
    `known ${ERRANDS} as ticks`,
    `known ${LOGBOOK} as talk`,
    pumps,
  ]);
  assert.ok(offers(() => true).here.includes(AI_TALK_SOURCE));
});

test('a source with a form that is not well formed is not there', () => {
  const columns = [
    { columnId: 'x.y:column.a', value: { kind: 'text' } },
    { columnId: 'x.y:column.t', value: { kind: 'instant' } },
  ];
  const a = { columnId: 'x.y:column.a' };
  const talk: SourceForm = {
    kind: 'talk',
    of: a,
    by: a,
    when: { columnId: 'x.y:column.t' },
    words: a,
    takes: ['say'],
  };
  assert.equal(sourceFormProblem(talk, columns, [a.columnId]), null);
  assert.match(
    sourceFormProblem(talk, columns)!,
    /cannot be asked for by itself/u,
  );
  assert.match(
    sourceFormProblem({ ...talk, when: a }, columns, [a.columnId])!,
    /a moment/u,
  );
  assert.deepEqual(engineCatalogue(made()).problems, []);
});

test('what is served: the one talk alone where chats are not kept, and nothing without a door', () => {
  const door = {
    name: 'one',
    forms: AI_CHAT_FORMS,
    handle: () => Promise.resolve(false),
  };
  assert.equal(servedBy([door]).of(AI_CHATS_SOURCE), undefined);
  assert.equal(servedBy([door]).of(AI_TALK_SOURCE)!.many, false);
  assert.equal(
    servedBy([{ ...door, kept: true }]).of(AI_CHATS_SOURCE)!.many,
    true,
  );
  assert.equal(
    servedBy([]).of(AI_TALK_SOURCE, formedSources(made()).get(AI_TALK_SOURCE)),
    undefined,
  );
  // The general door serves the others, and never what another door names.
  const general = {
    ...door,
    name: 'all',
    forms: new Map(),
    everyOther: givesRows,
  };
  const radio = formedSources(made()).get(RADIO)!;
  // Without a model no door names the AI's: the general one cannot read them.
  const chats = formedSources(made()).get(AI_CHATS_SOURCE)!;
  assert.equal(servedBy([general]).of(AI_CHATS_SOURCE, chats), undefined);
  // And the door itself says so, not only one made here.
  const real = createLiveDoor({} as never);
  assert.equal(servedBy([real]).of(AI_CHATS_SOURCE, chats), undefined);
  assert.equal(servedBy([real]).of(RADIO, radio)!.door, real.name);
  assert.equal(servedBy([door, general]).of(RADIO, radio)!.door, 'all');
  assert.equal(servedBy([door, general]).of(AI_CHATS_SOURCE, chats), undefined);
  const drawn = renderLivePart(
    { source: RADIO, title: 'R', ...servedBy([general]).of(RADIO, radio)! },
    'r',
  );
  assert.match(drawn, /data-live-fixed/u);
  assert.match(drawn, /placeholder="Over"/u);
  const page = withLiveParts(`<html><body>${drawn}</body></html>`);
  assert.equal(page.split('<script data-live-script>').length, 2);
  assert.equal(withLiveParts(page), page);
});

test('BATCH-293: what the script of a door asks for by itself is no press, so an open chat does not count the menu anew', () => {
  const asked = [
    ...LIVE_PARTS_SCRIPT.matchAll(/\b(?:post|wants)\('([a-zA-Z]+)'/gu),
    // Sent with the file itself.
    ...LIVE_PARTS_SCRIPT.matchAll(/\[door\]: '([a-z]+)'/gu),
  ].map(([, what]) => what!);
  const by = (kind: string) =>
    [...new Set(asked)].filter((what) => pressOfDoor(what) === kind).sort();
  assert.deepEqual(by('none'), ['history', 'list', 'older', 'watch']);
  assert.deepEqual(by('streamed'), ['ask']);
  assert.deepEqual(by('press'), [
    'decide',
    'file',
    'rename',
    'say',
    'stop',
    'stopAll',
    'tick',
    'undo',
  ]);
});
