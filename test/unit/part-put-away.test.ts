/**
 * PARTS-1, slice 3: a part with boxes is put away and added again by one press, on
 * a "Kite stand" and with parts that only this test names. What still needs a box
 * is said by name and nothing goes; a form that is arranged meanwhile keeps the
 * hidden places; what the records hold is in `test/postgres/part-put-away.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  changeKindSubmission,
  renderChangeKindForm,
} from '../../apps/web/src/customize-screen.js';

import {
  registerEnginePart,
  type EnginePart,
} from '../../packages/canonical-model/src/engine-parts.js';
import {
  canonicalize,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import type { SurfaceLayout } from '../../packages/canonical-model/src/layout.js';
import {
  designInUse,
  partsAwayOf,
  partsAwayProblem,
  type PartAway,
} from '../../packages/canonical-model/src/parts-away.js';
import {
  enginePartKind,
  enginePartOffers,
  enginePartSentences,
} from '../../packages/customization/src/change-kinds/declare-engine-part.js';
import {
  comesBackAlone,
  newBoxOfAwayPart,
} from '../../packages/customization/src/engine-part-plan.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { diffSemanticModels } from '../../packages/compiler/src/diff.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  countPartsAway,
  decideCompanyPart,
} from '../../packages/postgres-provider/src/part-away-count.js';
import { isReviewedPart } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { asSaved } from '../helpers/as-saved.js';
import { shows } from '../helpers/change-history-fixture.js';
import {
  answer,
  box,
  fixed,
  HELPER,
  kiteDesign,
  kitePart,
  LINK,
  MAKER,
  N,
  STAND,
  without,
} from '../helpers/parts-away-world.js';

type Row = Record<string, unknown>;
const J = JSON.stringify;
const PAGE = `${N}surface.custom_kite_stand_detail`;
const FORM = `${N}surface.custom_kite_stand_form`;

const registered = (name: string, of: Pick<EnginePart, 'boxes' | 'choices'>) =>
  registerEnginePart(kitePart(name, of));
const has = (design: unknown, id: string) =>
  ((design as Row).fields as Row[]).some(({ fieldId }) => fieldId === id);
const TIPS = registered('Tips', {
  boxes: (design) =>
    // A box that the part finds by what it is, and a second one that a company
    // may add later.
    [box('care'), box('care_twice')]
      .filter((id) => has(design, id))
      .map((fieldId) => ({ fieldId }))
      .concat(has(design, box('care')) ? [{ relationId: LINK } as never] : []),
});
const SIZES = registered('Sizes', {
  boxes: (design) =>
    has(design, box('height'))
      ? [
          { fieldId: box('height'), fill: fixed('1') },
          { fieldId: box('notes'), readByEngine: true },
        ]
      : [],
});
const GALES = registered('Gales', {
  choices: (design) =>
    has(design, box('wind'))
      ? [{ fieldId: box('wind'), optionId: answer('wind_gale') }]
      : [],
});

const press = (design: Row, part: EnginePart, show: boolean): Row =>
  asSaved(design, { kind: 'declareEnginePart', part: part.partId, show });
const refused = (design: Row, part: EnginePart, show: boolean): string => {
  const done = customization.applyCustomizationPatches(design, [
    { kind: 'declareEnginePart', part: part.partId, show } as never,
  ]);
  assert.ok(done.status === 'refused', J(done).slice(0, 300));
  return done.message;
};
/** Without its version, which goes up with each change. */
const normalized = (design: Row) =>
  J(
    normalizeApplicationPackage({
      ...structuredClone(design),
      package: structuredClone(base.package),
    } as never),
  );
const base = kiteDesign([shows(STAND)]);
const offered = (design: Row, part: EnginePart) =>
  enginePartOffers(design)
    .filter((one) => one.part === part.partId)
    .map(({ show }) => show);

test('put away and added again: the same design, to the letter', () => {
  const before = normalized(base);
  for (const part of [TIPS, SIZES, GALES]) {
    assert.deepEqual(offered(base, part), [false]);
    const off = press(base, part, false);
    assert.equal(partsAwayOf(off)[0]!.partId, part.partId);
    assert.deepEqual(offered(off, part), [true], 'it is offered back');
    // Customize shows the design as it is used.
    assert.deepEqual(offered(designInUse(off), part), [true]);
    assert.equal(normalized(press(off, part, true)), before);
    assert.match(refused(off, part, false), /nothing to take off/u);
    assert.match(refused(base, part, true), /is there already/u);
  }
  // Two away at once, and one of them back.
  const both = press(press(base, TIPS, false), GALES, false);
  assert.deepEqual(
    partsAwayOf(press(both, TIPS, true)).map(({ partId }) => partId),
    [GALES.partId],
  );
});

test('a part that reads a box by itself says so of it in the design', () => {
  const [away] = partsAwayOf(press(base, SIZES, false));
  assert.deepEqual(away!.boxes, [
    { fieldId: box('height'), fill: fixed('1'), entityId: STAND },
    { fieldId: box('notes'), entityId: STAND, oneValue: true },
  ]);
});

test('an empty counted box and an absent answer cannot acquire a default on the next record', async () => {
  const words = kitePart('Words', {
    boxes: () => [{ fieldId: box('notes'), readByEngine: true }],
  });
  const declared = (fieldId: string, value: string) => ({
    ...base,
    fields: (base.fields as Row[]).map((field) =>
      field.fieldId === fieldId
        ? {
            ...field,
            defaultSemantics: 'declaredDefault',
            defaultValue: { kind: 'textValue', schemaVersion: 'v6', value },
          }
        : field,
    ),
  });
  const problem = (design: Row, part: EnginePart) =>
    partsAwayProblem(without(design, part), () => undefined)?.rule;
  const notes = declared(box('notes'), 'Under cover');
  assert.equal(problem(base, words), undefined);
  assert.match(
    problem(notes, words) ?? '',
    /a new record would get the default value/u,
    'an empty counted box kept a default',
  );
  assert.equal(
    problem(declared(box('wind'), answer('wind_calm')), GALES),
    undefined,
  );
  assert.match(
    problem(declared(box('wind'), answer('wind_gale')), GALES) ?? '',
    /default answer in “Wind”/u,
  );
  // The query returns no differing rows. The draft must not conclude
  // from this alone that a missing value would stay empty.
  const draft = (design: Row) =>
    countPartsAway(
      {
        query: (sql: string) => {
          if (sql.includes('current_policy_memberships'))
            return Promise.resolve({ rows: [{ all: true }] });
          assert.match(sql, /part_boxes_held/u);
          return Promise.resolve({ rows: [{ many: '0', few: [] }] });
        },
      } as never,
      {} as never,
      'release',
      design,
      design,
      {
        kind: 'declareEnginePart',
        part: words.partId,
        show: false,
        writes: { away: without(design, words).partsAway[0] },
      } as never,
    );
  assert.ok('change' in (await draft(base)));
  const proposed = await draft(notes);
  assert.ok('refused' in proposed, 'an empty counted box passed the draft');
  assert.match(proposed.refused, /a new record would get the default value/u);
});

test('a new copy on a form requires the source read before counting', async () => {
  const name = `${N}field.custom_kite_maker_name`;
  const design = {
    ...base,
    surfaces: [{ fieldId: box('care'), presentation: { sourceFieldId: name } }],
  };
  const part = kitePart('Advice', {
    boxes: () => [
      { fieldId: box('care'), fill: fixed('Dry') },
      { fieldId: name },
    ],
  });
  const result = await countPartsAway(
    {
      query: (sql: string, args: unknown[]) => {
        assert.match(
          sql,
          /current_policy_memberships/u,
          'counted before checking the source read',
        );
        return Promise.resolve({ rows: [{ all: !args.includes(MAKER) }] });
      },
    } as never,
    {} as never,
    'release',
    base,
    design,
    {
      kind: 'declareEnginePart',
      part: part.partId,
      show: false,
      writes: { away: without(design, part).partsAway[0] },
    } as never,
  );
  assert.ok('refused' in result);
  assert.match(result.refused, /every box on every “Kite maker”/u);
});

test('whoever says yes reads what goes, what is filled in, and what comes back', () => {
  const view = {
    kind: 'saveListView',
    surface: `${N}surface.custom_kite_stand_list`,
    label: 'With a gale',
    columns: (
      (base.surfaces as Row[]).find(
        ({ surfaceId }) => surfaceId === `${N}surface.custom_kite_stand_list`,
      )!.list as { columns: { columnId: string }[] }
    ).columns.map(({ columnId }) => columnId),
    sort: [],
    filters: [{ field: box('wind'), value: answer('wind_gale') }],
  };
  const design = asSaved(base, view);
  const off = press(
    press(press(design, TIPS, false), SIZES, false),
    GALES,
    false,
  );
  const said = enginePartSentences(design, off).join('\n');
  for (const line of [
    /“Tips” is put away\. On no form, page, list or file any more: “Care”, “Maker”\. What was typed stays as it is/u,
    /“Sizes” is put away\..*“Height”, “Notes”/u,
    /each new “Kite stand” gets “1” in “Height” by itself/u,
    /“Gales” is put away\..*“Wind: Gale”/u,
    /These saved lists go by it and are not there meanwhile: “With a gale”/u,
  ])
    assert.match(said, line);
  assert.doesNotMatch(said, /northstar\.app|made\.up/u);
  assert.match(
    enginePartSentences(off, press(off, TIPS, true)).join('\n'),
    /“Tips” is there again: “Care”, “Maker”, each where it stood and with what was typed/u,
  );
  // A company that put nothing away reads what it read.
  assert.deepEqual(enginePartSentences(base, design), []);
});

test('whoever says yes is told of no box that is removed or new, unless it is another', () => {
  const norm = (design: Row) => JSON.parse(normalized(design)) as Row;
  const text = (from: Row, to: Row) =>
    renderReleaseDiff({
      diff: {
        changes: diffSemanticModels(
          designInUse(from) as never,
          designInUse(to) as never,
        ),
      } as never,
      from: from as never,
      to: to as never,
      storage: [],
    }).text;
  const [there, away] = [norm(base), norm(press(base, TIPS, false))];
  for (const said of [text(there, away), text(away, there)]) {
    assert.match(said, /“Tips” is (?:put away|there again)/u);
    assert.doesNotMatch(said, /Removes (?:field|relation)|New field/u);
  }
  // A box that comes back as another one is told.
  const other = structuredClone(there);
  (other.fields as Row[]).find(
    ({ fieldId }) => fieldId === box('care'),
  )!.label = 'Care later';
  assert.match(text(away, other), /New field on Kite stand: Care later/u);
  // So is a box that is really taken off.
  const gone = {
    ...there,
    fields: (there.fields as Row[]).filter(
      ({ fieldId }) => fieldId !== box('dry'),
    ),
  };
  assert.match(text(there, gone), /Removes field/u);
});

test('what still needs a box is named, every place, and nothing goes', () => {
  const needs = asSaved(base, {
    kind: 'saveStaffRole',
    role: {
      roleKey: HELPER,
      label: 'Helper',
      applicationPermissions: (base.permissions as Row[])
        .map(({ permissionId }) => String(permissionId))
        .filter((id) => id.includes('custom_kite_')),
    },
  });
  const limited = { ...needs, package: base.package };
  (limited as Row).roleReads = [
    {
      kind: 'roleRead',
      schemaVersion: 'v6',
      roleKey: HELPER,
      entityId: STAND,
      hiddenFieldIds: [],
      ownRelationId: LINK,
    },
  ];
  const said = refused(limited, TIPS, false);
  assert.match(
    said,
    /^“Tips” cannot be put away yet, and nothing of it goes\./u,
  );
  assert.match(said, /needs a link of it/u);
  // It is offered all the same, or nobody would read why.
  assert.deepEqual(offered(limited, TIPS), [false]);
});

test('a number in the menu that counts a saved list which goes is named', () => {
  const list = (base.surfaces as Row[]).find(
    ({ surfaceId }) => surfaceId === `${N}surface.custom_kite_stand_list`,
  )!;
  const viewed = asSaved(base, {
    kind: 'saveListView',
    surface: list.surfaceId,
    label: 'With a gale',
    columns: (list.list as { columns: { columnId: string }[] }).columns.map(
      ({ columnId }) => columnId,
    ),
    sort: [],
    filters: [{ field: box('wind'), value: answer('wind_gale') }],
  });
  const { viewId } = (
    (viewed.surfaces as Row[]).find(
      ({ surfaceId }) => surfaceId === list.surfaceId,
    )!.list as { views: { viewId: string; label: string }[] }
  ).views.find(({ label }) => label === 'With a gale')!;
  const counted = {
    ...viewed,
    menuCounts: [
      {
        schemaVersion: 'v6',
        entry: list.surfaceId,
        surface: list.surfaceId,
        view: viewId,
      },
    ],
  };
  assert.match(
    refused(counted, GALES, false),
    /“a number in the menu” needs the saved list “With a gale”/u,
  );
});

test('what was counted in the records stays in the change, whoever writes it again', () => {
  const change = customization.CustomizationPatchSchema.parse({
    kind: 'declareEnginePart',
    part: SIZES.partId,
    show: false,
  });
  const drafted = customization.withEngineButtons(change, base, base);
  const counted = structuredClone(drafted) as unknown as {
    writes: { away: { boxes: PartAway['boxes'][number][] } };
  };
  counted.writes.away.boxes[0] = {
    fieldId: box('height'),
    entityId: STAND,
    fill: fixed('3'),
  };
  assert.deepEqual(
    customization.withEngineButtons(counted as never, base, base),
    counted,
  );
  // And nobody sends it: what came from outside is thrown away.
  assert.ok(
    !('writes' in customization.withoutWritten(counted as never)),
    'a filler of somebody else was kept',
  );
  assert.ok(enginePartKind.writes);
});

test('a new box of a part that is away is asked about', () => {
  const off = press(base, TIPS, false);
  const more = asSaved(off, {
    kind: 'addField',
    entity: STAND,
    field: { label: 'Care twice', type: 'text' },
  });
  assert.match(
    newBoxOfAwayPart(off, more)!,
    /^“Care twice” belongs to “Tips”, which you put away\. Bring “Tips” back in the same change, or put it away again/u,
  );
  // Away as well, or back: both end the question.
  const again = press(more, TIPS, false);
  assert.equal(newBoxOfAwayPart(off, again), null);
  assert.equal(partsAwayOf(again)[0]!.boxes.length, 3);
  assert.equal(newBoxOfAwayPart(off, press(more, TIPS, true)), null);
  // What stood there before says nothing, and a company without parts never.
  assert.equal(newBoxOfAwayPart(more, more), null);
  assert.equal(newBoxOfAwayPart(base, base), null);
});

test('a check over boxes of two parts: neither goes, nor comes back, alone', () => {
  const design = {
    ...base,
    formulaRules: [
      {
        kind: 'validationRule',
        ruleId: `${N}rule.kite_both`,
        targetId: STAND,
        message: 'A tall stand needs care.',
        fieldAnchors: [box('care'), box('height')],
        predicate: {},
      },
    ],
  } as Row;
  assert.match(
    refused(design, TIPS, false),
    /“A tall stand needs care\.” needs “Care”/u,
  );
  // However both went: one alone is refused by name, both together come back.
  const off = (...parts: EnginePart[]) => ({
    ...design,
    partsAway: parts.flatMap((part) => partsAwayOf(press(base, part, false))),
  });
  assert.match(
    comesBackAlone(off(TIPS, SIZES), off(SIZES))!,
    /^“Tips” cannot come back alone: “A tall stand needs care\.” also needs something of “Sizes”, which is still away\. Add “Sizes” again in the same change/u,
  );
  assert.equal(comesBackAlone(off(TIPS, SIZES), design), null);
  assert.equal(comesBackAlone(design, design), null);
});

const layoutOf = (design: Row, surfaceId: string) =>
  (
    (design.surfaces as Row[]).find((one) => one.surfaceId === surfaceId)!
      .layouts as SurfaceLayout[] | undefined
  )?.[0];
const placesOf = (design: Row, surfaceId: string) =>
  layoutOf(design, surfaceId)!.body.sections.map(({ fields }) =>
    fields.map(({ id }) => id.split('custom_kite_stand_')[1]),
  );
/** As Customize does it: on the page as it is seen, by the page's own command. */
const arranged = (design: Row, surfaceId: string, command: object): Row => {
  const seen = designInUse(design);
  const surface = (seen.surfaces as Row[]).find(
    (one) => one.surfaceId === surfaceId,
  )!;
  const mode = surfaceId === PAGE ? 'detail' : 'create';
  const target = customization.currentLayout(seen as never, surface, mode);
  assert.ok(target, surfaceId);
  return asSaved(design, customization.layoutCommand(target, command as never));
};

for (const first of ['before', 'meanwhile'] as const)
  test(`a form arranged while a box is away keeps its place (first arranged ${first})`, () => {
    const start =
      first === 'before'
        ? arranged(base, FORM, { action: 'down', member: box('care') })
        : base;
    const off = press(start, TIPS, false);
    // Notes stands after the hidden Care, Dry after Notes: Notes goes down.
    const moved = arranged(off, FORM, { action: 'down', member: box('notes') });
    const seen = placesOf(designInUse(moved), FORM)[0]!;
    assert.ok(!seen.includes('care'), J(seen));
    assert.ok(seen.indexOf('notes') > seen.indexOf('dry'), J(seen));
    const back = press(moved, TIPS, true);
    const whole = placesOf(back, FORM)[0]!;
    assert.deepEqual(
      whole.filter((one) => one !== 'care' && one !== 'maker'),
      seen.filter((one) => one !== 'maker'),
    );
    assert.equal(
      whole[whole.indexOf('care') - 1],
      first === 'before' ? 'notes' : 'name',
    );
    // A section of one's own, made meanwhile, and a second arrangement on it.
    const twice = arranged(
      arranged(off, FORM, { action: 'create', label: 'More' }),
      FORM,
      { action: 'down', member: box('notes') },
    );
    assert.equal(
      placesOf(press(twice, TIPS, true), FORM).length,
      placesOf(back, FORM).length + 1,
    );
  });

test('an arranged form and page are read again, whatever of them is away', () => {
  const read = (design: Row) =>
    parseNormalizedApplicationPackageJson(
      new TextEncoder().encode(canonicalize(design)),
    );
  let design = arranged(base, FORM, { action: 'down', member: box('notes') });
  // On a page of eight boxes or more some stand under "More details".
  design = arranged(design, PAGE, { action: 'create', label: 'More' });
  for (const part of [GALES, TIPS, SIZES]) {
    design = press(design, part, false);
    const whole = JSON.parse(normalized(design)) as Row;
    read(whole);
    read(designInUse(whole));
    // Arranged once more meanwhile, the whole design stays sound too.
    const more = arranged(design, FORM, {
      action: 'down',
      member: box('wind'),
    });
    read(JSON.parse(normalized(more)) as Row);
    read(JSON.parse(normalized(press(more, part, true))) as Row);
  }
});

test('a part with boxes is closed in the real sign-in until it is reviewed', () => {
  for (const part of [TIPS, SIZES, GALES])
    assert.equal(isReviewedPart(part.partId), false);
});

test('the owner chooses every company on the issued form and a new company is not inferred', () => {
  const registered = registerEnginePart({
    ...kitePart('Fabric', {
      boxes: () => [{ fieldId: box('weight'), fill: fixed('1') }],
    }),
    width: 'company',
  });
  const first = '41000000-0000-4000-8000-000000000001';
  const second = '41000000-0000-4000-8000-000000000002';
  const third = '41000000-0000-4000-8000-000000000003';
  const kind = 'declareEnginePart';
  const offer = {
    part: registered.partId,
    label: 'Fabric',
    about: registered.about,
    make: [],
    show: true,
    companies: [
      { company: first, label: 'Shore', state: 'begun' },
      { company: second, label: 'Dunes', state: null },
    ],
  };
  const targets = { enginePartOffers: [offer] } as never;
  const html = renderChangeKindForm(enginePartKind, targets, 0);
  const source = /name="source" value="([^"]+)"/u.exec(html)?.[1];
  assert.ok(source);
  for (const label of ['Shore', 'Dunes', 'Choose it for later'])
    assert.ok(html.includes(label));
  assert.ok(!html.includes(third));
  const form = {
    offer: '0',
    source,
    ['partCompany:' + first]: 'away',
    ['partCompany:' + second]: 'chosen',
  };
  const chosen = changeKindSubmission(enginePartKind, targets, form);
  assert.deepEqual(chosen, {
    kind,
    part: registered.partId,
    show: true,
    companies: [{ company: second, state: 'chosen' }],
  });
  assert.throws(
    () =>
      changeKindSubmission(enginePartKind, targets, {
        ...form,
        ['partCompany:' + third]: 'begun',
      }),
    /current companies/u,
    'a company outside the issued form was accepted',
  );
  assert.throws(
    () =>
      changeKindSubmission(enginePartKind, targets, {
        ...form,
        source: 'changed',
      }),
    /Reopen/u,
  );
  assert.throws(
    () =>
      changeKindSubmission(enginePartKind, targets, {
        ...form,
        ['partCompany:' + first]: 'maybe',
      }),
    /every company/u,
  );
  const before = kiteDesign();
  const next = asSaved(before, chosen);
  assert.equal(partsAwayOf(next)[0]!.width, 'company');
  assert.equal(designInUse(next), next);
  assert.equal(
    J(partsAwayOf(next)).includes(second),
    false,
    'the design held a company selection',
  );
  assert.ok(
    enginePartSentences(before, next).some((line) =>
      line.includes('by company'),
    ),
  );
  const changed = asSaved(next, {
    ...chosen,
    companies: [{ company: first, state: 'begun' }],
  });
  assert.deepEqual(partsAwayOf(changed), partsAwayOf(next));
  const all = asSaved(next, { kind, part: registered.partId, show: true });
  assert.deepEqual(partsAwayOf(all), []);
  for (const more of [
    {
      companies: [
        { company: first, state: 'begun' },
        { company: first, state: 'chosen' },
      ],
    },
    { companies: [] },
    { page: PAGE },
    { part: TIPS.partId },
  ]) {
    const result = customization.applyCustomizationPatches(before, [
      { ...chosen, ...more } as never,
    ]);
    assert.equal(result.status, 'refused', J(more));
  }
});

test('an owner decision checks permission, the exact company and open count after the lock', async () => {
  const part = registerEnginePart({
    ...kitePart('Finishing', {
      boxes: () => [{ fieldId: box('weight'), fill: fixed('1') }],
    }),
    width: 'company',
  });
  const request = {
    part: part.partId,
    company: '41000000-0000-4000-8000-000000000001',
    becomes: 'ending' as const,
  };
  const live = asSaved(base, {
    kind: 'declareEnginePart',
    part: part.partId,
    show: true,
    companies: [{ company: request.company, state: 'begun' }],
  });
  let epoch = 'a',
    owner = true;
  const events: string[] = [];
  const answers = [
    {
      company: request.company,
      label: 'Shore',
      active: true,
      state: 'begun',
      many: 1,
      few: [],
    },
    {
      company: '41000000-0000-4000-8000-000000000002',
      label: 'Dunes',
      active: true,
      state: 'begun',
      many: 0,
      few: [],
    },
  ];
  const ask = (review?: string, company = request.company) =>
    decideCompanyPart(
      {
        query: async (sql: string, params: readonly unknown[]) => {
          if (sql.includes('current_policy_memberships'))
            return { rows: [{ all: true }] };
          if (sql.includes('stock_tracking_owner'))
            return { rows: [{ owner }] };
          if (sql.includes('part_alone')) {
            events.push('lock');
            return { rows: [] };
          }
          if (sql.includes('part_boxes_held')) {
            events.push('count');
            return {
              rows: [
                { answer: { review: epoch.repeat(64), companies: answers } },
              ],
            };
          }
          assert.match(sql, /part_row_add/u);
          events.push('write');
          assert.deepEqual(params.slice(0, 5), [
            request.company,
            request.part,
            null,
            null,
            'ending',
          ]);
          return { rows: [{ change: '23' }] };
        },
      } as never,
      {} as never,
      'live',
      live,
      { ...request, company, ...(review && { review }) },
    );
  const read = await ask();
  assert.ok(read.review);
  assert.match(read.message, /Shore/u);
  assert.doesNotMatch(read.message, /Dunes/u);
  owner = false;
  await assert.rejects(ask(read.review), /owner/u);
  assert.deepEqual(
    events,
    ['count'],
    'a person no longer in the seat could still ask',
  );
  owner = true;
  await assert.rejects(ask(read.review, answers[1]!.company), /changed/u);
  epoch = 'b';
  await assert.rejects(ask(read.review), /changed/u, 'a stale yes wrote a row');
  assert.deepEqual(
    events,
    ['count', 'lock', 'count', 'lock', 'count'],
    'a decision counted open work before locking the release',
  );
  const fresh = await ask();
  assert.ok(fresh.review);
  await ask(fresh.review);
  assert.deepEqual(
    events.slice(-3),
    ['lock', 'count', 'write'],
    'counting must follow the lock',
  );
});
