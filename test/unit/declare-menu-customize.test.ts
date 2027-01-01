/**
 * ARRANGE-MENU-1: the menu as a company arranges it, as the form, the
 * assistant, the approver, the compiler and a new version of ours see it. Jobs,
 * their lines and rounds are types a company made; no runtime code knows them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OWN_MENU_SURFACE_READER,
  arrangedMenu,
  linkedEntries,
  menuCountProblem,
  menuEntries,
  normalizeApplicationPackage,
  ownMenuOf,
  ownPagesOf,
  type MenuPlaces,
} from '../../packages/canonical-model/src/index.js';
import { menuWord } from '../../packages/customization/src/apply/own-page.js';
import { menuKind } from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { menuSentences } from '../../packages/customization/src/menu-words.js';
import {
  MORE,
  OFFICE,
  officeRole,
  pageManifest,
  PART,
  ROUND,
  surface,
  TRADES,
} from '../helpers/first-page-fixture.js';
import { JOB, MACHINE, shop } from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const BASE = [...TRADES, ...MORE, officeRole];
const JOBS = surface(`${JOB}_list`);
const ROUNDS = surface(`${ROUND}_list`);
const MACHINES = surface(`${MACHINE}_list`);
const KEPT = surface('item_list');
const made = (...changes: readonly unknown[]): Json => {
  const { authored, said } = shop(...BASE, ...changes);
  assert.equal(said, null);
  return authored;
};
const refused = (...changes: readonly unknown[]): string => {
  const { said } = shop(...BASE, ...changes);
  assert.ok(said, 'it was accepted');
  return said;
};
const plain = made();
const as = arrangedMenu(plain);
const labels = (design: unknown, ids: readonly string[]) => {
  const { entries } = arrangedMenu(design);
  return ids.map((id) => entries.get(id)!.label);
};
const shown = (design: unknown) =>
  Object.fromEntries(
    arrangedMenu(design).groups.map((one) => [
      one.label,
      labels(design, one.entries),
    ]),
  );
/** The whole menu in one group, but for `off`. */
const whole = (off: readonly string[] = [], more: Json = {}) => ({
  kind: 'declareMenu',
  top: [],
  groups: [
    { name: 'Work', entries: [JOBS, ROUNDS].filter((id) => !off.includes(id)) },
    {
      name: 'The rest',
      icon: 'box',
      entries: [...as.entries.keys()].filter(
        (id) => ![JOBS, ROUNDS, ...off].includes(id),
      ),
    },
  ],
  noLink: off,
  ...more,
});
const page = (more: Json = {}) => ({
  kind: 'declareFirstPage',
  title: 'Counter',
  roles: [OFFICE],
  parts: [PART.jobs],
  ...more,
});
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );
/** The only list whose records lead to Customize, found by what it is. */
const [WAY] = as.toCustomize as [string];

test('a company states its menu on types of its own and on ready ones, and takes it back byte for byte', () => {
  const design = made(whole([MACHINES]));
  assert.deepEqual(Object.keys(shown(design)), ['Work', 'The rest']);
  assert.deepEqual(shown(design).Work, labels(plain, [JOBS, ROUNDS]));
  assert.deepEqual(arrangedMenu(design).noLink, [MACHINES]);
  // Nothing else of the design is written.
  const { ownMenu, ...rest } = design;
  assert.ok(ownMenu);
  assert.deepEqual(rest, plain);
  assert.deepEqual(
    made(whole([MACHINES]), { kind: 'declareMenu', asItComes: true }),
    plain,
  );
});

test('without the key the menu is that of the design, and nothing is written', () => {
  assert.equal(ownMenuOf(plain), undefined);
  assert.equal(as.fresh.size, 0);
  assert.deepEqual(as.noLink, []);
  const { payload, floor } = pageManifest(...BASE);
  assert.ok(!('ownMenu' in payload));
  assert.ok(floor < OWN_MENU_SURFACE_READER);
  // Every entry of the compiled navigation stands in it, once.
  const compiled = JSON.stringify(payload.navigation);
  const linked = linkedEntries(as);
  assert.equal(new Set(linked).size, linked.length);
  for (const id of linked) assert.ok(compiled.includes(`"${id}"`), id);
});

test('the release carries the menu, and an older reader refuses it', () => {
  const { payload, floor } = pageManifest(...BASE, whole([MACHINES]));
  const menu = payload.ownMenu as MenuPlaces;
  assert.deepEqual(menu.noLink, [MACHINES]);
  assert.deepEqual(menu.groups[0]!.entries, [JOBS, ROUNDS]);
  assert.ok(floor >= OWN_MENU_SURFACE_READER);
  // Hiding is no right: every query, page and permission is there as before.
  const before = pageManifest(...BASE).payload;
  assert.deepEqual(payload.surfaces, before.surfaces);
  assert.deepEqual(payload.navigation, before.navigation);
});

test('what cannot be is refused in words', () => {
  assert.match(
    refused(whole(['northstar.app:surface.gone'])),
    /Choose a listed entry/u,
  );
  assert.match(
    refused(whole([], { top: [JOBS] })),
    /“Jobs” stands in two places/u,
  );
  assert.match(
    refused({
      kind: 'declareMenu',
      groups: [
        { name: 'Work', entries: [JOBS] },
        { name: 'work ', entries: [ROUNDS] },
      ],
    }),
    /Two groups are called “work”/u,
  );
  assert.match(
    refused({
      kind: 'declareMenu',
      groups: [
        { group: 'northstar.app:menu.gone', name: 'A', entries: [JOBS] },
      ],
    }),
    /Choose each listed group once/u,
  );
  assert.match(refused(whole(), whole()), /exactly this already/u);
  assert.match(
    refused({ kind: 'declareMenu', asItComes: true }),
    /as it comes already/u,
  );
  assert.match(refused({ kind: 'declareMenu' }), /exactly this already/u);
  assert.match(
    refused(whole([], { asItComes: true })),
    /Not both in one change/u,
  );
  assert.ok(as.head);
  assert.match(refused(whole([as.head])), /heads the menu/u);
});

test('the last way to Customize keeps its link, whatever it is called', () => {
  assert.equal(as.toCustomize.length, 1);
  assert.equal(as.stays.get(WAY), 'customize');
  assert.match(
    refused(whole([WAY])),
    /how you open Customize\. It keeps its link/u,
  );
  // A design in which it lost its link all the same draws it again.
  const forced = {
    ...made(whole()),
    ownMenu: {
      schemaVersion: 'v6',
      top: [],
      groups: [],
      noLink: [...as.entries.keys()],
    },
  };
  assert.ok(!arrangedMenu(forced).noLink.includes(WAY));
  assert.ok(linkedEntries(arrangedMenu(forced)).includes(WAY));
});

test('the page some people begin with keeps its link', () => {
  const begins = page({ opensFirstFor: [OFFICE] });
  const id = ownPagesOf(made(begins))[0]!.pageId;
  assert.match(
    refused(begins, whole([id])),
    /the page some people begin with/u,
  );
  assert.deepEqual(arrangedMenu(made(page(), whole([id]))).noLink, [id]);
});

test('a page of the company stands in one place, by either form', () => {
  const id = ownPagesOf(made(page()))[0]!.pageId;
  const into = (design: Json) => menuWord(ownPagesOf(design)[0]!, design);
  const grouped = whole();
  grouped.groups[0]!.entries.push(id);
  const design = made(page(), grouped);
  const group = arrangedMenu(design).groups[0]!;
  assert.equal(into(design), group.groupId);
  assert.ok(group.entries.includes(id));
  // The page's own form moves it in the arranged menu, and offers its groups.
  const offered = targetsOf(design).firstPageOffers!.flatMap((one) =>
    one.roleKey === undefined && one.page ? [one] : [],
  )[0]!;
  assert.ok(offered.menus!.some(({ value }) => value === group.groupId));
  assert.equal(offered.page!.menu, group.groupId);
  const off = made(page(), grouped, page({ page: id, menu: 'none' }));
  assert.ok(arrangedMenu(off).noLink.includes(id));
  const top = made(page(), grouped, page({ page: id, menu: 'top' }));
  assert.deepEqual(arrangedMenu(top).top, [id]);
  const again = made(
    page(),
    grouped,
    page({ page: id, menu: 'none' }),
    page({ page: id, menu: group.groupId }),
  );
  assert.equal(into(again), group.groupId);
});

test('an edit of a page leaves its place in the design, whatever the arranged menu says', () => {
  const placed = as.groups[0]!.groupId;
  const start = page({ menu: placed });
  const id = ownPagesOf(made(start))[0]!.pageId;
  const grouped = whole();
  grouped.groups[0]!.entries.push(id);
  for (const menu of [grouped, whole([id])]) {
    const design = made(start, menu, page({ page: id, title: 'Front desk' }));
    const [edited] = ownPagesOf(design);
    assert.equal(edited!.title, 'Front desk');
    assert.deepEqual(edited!.menu, { module: placed });
  }
  // One that its own form took off is not said to be new.
  const off = made(start, grouped, page({ page: id, menu: 'none' }));
  assert.ok(!arrangedMenu(off).fresh.has(id));
  assert.match(
    refused(
      start,
      grouped,
      page({ page: id, menu: 'northstar.app:menu.gone' }),
    ),
    /Choose a listed place in the menu/u,
  );
});

test('two lists of one name are told apart, and a suggested group is a new one', () => {
  const design = structuredClone(plain);
  const surfaces = design.surfaces as Json[];
  for (const one of surfaces)
    if (one.surfaceId === MACHINES || one.surfaceId === KEPT)
      one.label = 'Things';
  const [first, second] = labels(design, [MACHINES, KEPT]);
  assert.match(first!, /^Things \(.+\)$/u);
  assert.notEqual(first, second);
  const [offer] = targetsOf(plain).menuOffers!;
  const known = new Set(offer!.now.groups.map(({ groupId }) => groupId));
  for (const { groupId } of offer!.suggested.groups)
    assert.ok(groupId === undefined || known.has(groupId), groupId);
});

test('the approver reads which shortcut beside the start page goes with its list', () => {
  const design = structuredClone(plain);
  const head = (design.surfaces as Json[]).find(
    ({ surfaceId }) => surfaceId === as.head,
  )!;
  (head.launcher as Json).tiles = [
    { tileId: 'x', surface: ROUNDS, label: 'To drive', orderKey: 1 },
  ];
  const next = { ...design, ownMenu: made(whole([ROUNDS])).ownMenu };
  assert.match(menuSentences(design, next).join(), /start page: “To drive”/u);
});

test('a list that comes later stands where the design puts it, at the end, and is said to be new', () => {
  const later = {
    kind: 'addRecordType',
    label: 'Ladders',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  };
  const design = made(whole(), later);
  const id = surface('custom_ladders_list');
  const menu = arrangedMenu(design);
  assert.deepEqual([...menu.fresh], [id]);
  assert.deepEqual(menu.groups.at(-1)!.entries, [id]);
  const [offer] = targetsOf(design).menuOffers!;
  assert.equal(offer!.entries.find(({ entry }) => entry === id)!.fresh, true);
});

test('a number beside what lost its link waits for it', () => {
  const count = { kind: 'declareMenuCount', entry: JOBS, counts: PART.jobs };
  const design = made(count, whole([JOBS]));
  assert.equal(menuCountProblem(design), null);
  assert.ok(!menuEntries(design).some(({ entry }) => entry === JOBS));
  assert.match(refused(whole([JOBS]), count), /listed entry of the menu/u);
});

test('the approver reads what moved, what is renamed and what leaves, and that it is no right', () => {
  const first = made(whole());
  const work = arrangedMenu(first).groups[0]!.groupId;
  const second = made(whole(), {
    ...whole([MACHINES]),
    groups: [
      {
        ...whole([MACHINES]).groups[1],
        entries: [...whole([MACHINES]).groups[1]!.entries, ROUNDS],
      },
      { group: work, name: 'Workshop', entries: [JOBS] },
    ],
  });
  const said = menuSentences(first, second).join('\n');
  assert.match(said, /in this order: “The rest”, “Workshop”/u);
  assert.match(said, /“Work” is now called “Workshop”/u);
  assert.match(said, /Now under “The rest”: “Rounds”/u);
  assert.match(
    said,
    /No link in the menu any more, for everybody: “Machines”\. This is no right/u,
  );
  assert.match(menuSentences(second, plain).join('\n'), /again as it comes/u);
  assert.deepEqual(menuSentences(plain, plain), []);
});

test('the form and the assistant propose the same change', async () => {
  const targets = targetsOf(plain);
  const offers = customization.changeKindOffers(menuKind, targets);
  assert.equal(offers.length, 1);
  const { kind, ...menu } = whole([MACHINES]);
  const input = customization.changeKindFormInput(menuKind, offers[0], {
    menu: JSON.stringify(menu),
  });
  assert.deepEqual(input, { kind, ...menu });
  assert.deepEqual(
    customization.changeKindFormInput(menuKind, offers[0], {
      'menu:back': 'yes',
      menu: '{}',
    }),
    { kind, asItComes: true },
  );
  const [built] = customization.changeKindMembers(menuKind, input, targets);
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: [kind] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-menu',
    next() {
      const answer = answers[asked++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Take machines off the menu and put jobs and rounds first',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
