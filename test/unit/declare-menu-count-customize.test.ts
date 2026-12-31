/**
 * MENU-COUNT-1: a number beside an entry of the menu, as the form, the
 * assistant, the approver, the compiler and the page see it. Jobs and rounds
 * are types a company made; no runtime code knows them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { menuCountShown } from '../../apps/web/src/menu-count.js';
import {
  MAX_MENU_COUNTS,
  MENU_COUNT_SURFACE_READER,
  countChoices,
  menuCountProblem,
  menuEntries,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { NOT_IN_MENU } from '../../packages/customization/src/apply/own-page.js';
import { menuCountKind } from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { menuCountSentences } from '../../packages/customization/src/menu-count-words.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  byPromise,
  lateList,
  MORE,
  OFFICE,
  officeRole,
  pageManifest,
  PART,
  ROUND,
  surface,
  TRADES,
} from '../helpers/first-page-fixture.js';
import { field, hide, JOB, shop } from '../helpers/role-reads-fixture.js';
import { asSaved } from '../helpers/as-saved.js';
import { shippedApplication } from '../helpers/design-in-use.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const BASE = [...TRADES, ...MORE, officeRole];
const JOBS = surface(`${JOB}_list`);
const ROUNDS = surface(`${ROUND}_list`);
const made = (...changes: readonly unknown[]) => {
  const { authored, said } = shop(...BASE, ...changes);
  assert.equal(said, null);
  return authored as Json;
};
const refused = (...changes: readonly unknown[]) => {
  const { said } = shop(...BASE, ...changes);
  assert.ok(said, 'it was accepted');
  return said;
};
const plain = made();
const viewOf = (label: string, design = plain) => {
  const found = countChoices(design).find((one) => one.label === label);
  assert.ok(found, label);
  return found.value;
};
const URGENT = viewOf('Jobs, Urgent');
const count = (entry: string, counts?: string, more: Json = {}) => ({
  kind: 'declareMenuCount',
  entry,
  ...(counts && { counts }),
  ...more,
});
const urgentView = (more: Json = {}) => ({
  kind: 'saveListView',
  surface: JOBS,
  view: URGENT.split('view=')[1],
  label: 'Urgent',
  columns: [`northstar.app:list_column.${JOB}_list_name`],
  sort: [],
  filters: [],
  ...more,
});
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );

test('a company sets a number on its own entry and on a ready one, changes it and takes it off', () => {
  const ready = surface('item_list');
  assert.deepEqual(made(count(JOBS, URGENT)).menuCounts, [
    {
      schemaVersion: 'v6',
      entry: JOBS,
      surface: JOBS,
      view: URGENT.split('view=')[1],
    },
  ]);
  // Another list than the one the entry leads to, on an entry of ours.
  const both = made(count(JOBS, URGENT), count(ready, PART.jobs));
  assert.equal((both.menuCounts as Json[]).length, 2);
  const zero = made(
    count(JOBS, URGENT),
    count(JOBS, PART.jobs, { zero: 'yes' }),
  );
  assert.deepEqual(zero.menuCounts, [
    { schemaVersion: 'v6', entry: JOBS, surface: JOBS, zero: true },
  ]);
  const off = made(count(JOBS, URGENT), count(JOBS));
  assert.ok(!('menuCounts' in off));
  assert.deepEqual(off, plain, 'taking it off leaves something behind');
});

test('what cannot be is refused in words', () => {
  assert.match(
    refused(count(surface(`${JOB}_form`), PART.jobs)),
    /listed entry/u,
  );
  assert.match(
    refused(count(JOBS, 'card nothing')),
    /Choose a listed list or view/u,
  );
  assert.match(refused(count(JOBS)), /“Jobs” has no number to take off/u);
  assert.match(
    refused(count(JOBS, undefined, { zero: 'yes' })),
    /Choose what/u,
  );
  assert.match(
    refused(count(JOBS, URGENT), count(JOBS, URGENT)),
    /exactly this already/u,
  );
  const entries = menuEntries(plain).slice(0, MAX_MENU_COUNTS + 1);
  assert.equal(entries.length, MAX_MENU_COUNTS + 1);
  assert.match(
    refused(...entries.map(({ entry }) => count(entry, PART.jobs))),
    /numbers already\. Take one off first/u,
  );
});

test('a view, a list or an entry a number leans on cannot be taken away', () => {
  assert.match(
    refused(count(ROUNDS, URGENT), urgentView({ off: true })),
    /beside “Rounds” how many are in “Jobs”, in a way that would no longer be there\. Take that number off/u,
  );
  const design = made(count(ROUNDS, PART.jobs));
  const without = (id: string) => {
    const copy = structuredClone(design);
    for (const row of copy.surfaces as Json[])
      if (row.surfaceId === id) row.lifecycle = 'retired';
    return menuCountProblem(copy)?.rule ?? '';
  };
  assert.match(without(JOBS), /would no longer be there/u);
  assert.match(
    without(ROUNDS),
    /beside “Rounds”, which would no longer be in the menu/u,
  );
  // The list of what is late rests on the day a stage must be done by.
  assert.match(
    refused(byPromise, lateList, count(JOBS, PART.late), {
      ...byPromise,
      dayField: undefined,
      remove: 'yes',
    }),
    /beside “Jobs” how many are in “Late”, in a way that would no longer be there/u,
  );
});

test('a page of the company’s own is an entry of the menu while it stands in it', () => {
  const YARD = 'northstar.app:page.custom_yard';
  const yard = (more: Json = {}) => ({
    kind: 'declareFirstPage',
    title: 'Yard',
    roles: [OFFICE],
    parts: [PART.jobs],
    ...more,
  });
  const design = made(yard({ menu: 'top' }), count(YARD, URGENT));
  assert.equal((design.menuCounts as Json[])[0]!.entry, YARD);
  assert.match(
    menuCountSentences(plain, design).join('\n'),
    /beside “Yard” how many are in Jobs, Urgent/u,
  );
  // One that is not in the menu has no place for a number.
  assert.match(
    refused(yard({ menu: NOT_IN_MENU }), count(YARD, URGENT)),
    /listed entry/u,
  );
  // Out of the menu, or gone, while the number stands beside it.
  const after = (later: Json) =>
    refused(yard({ menu: 'top' }), count(YARD, URGENT), later);
  assert.match(
    after(yard({ page: YARD, menu: NOT_IN_MENU })),
    /a number beside “Yard”, which would no longer be in the menu\. Take that number off first/u,
  );
  assert.match(
    after({ kind: 'declareFirstPage', page: YARD, parts: [] }),
    /a number beside a page of your own, which would no longer be in the menu/u,
  );
});

test('a page of an engine’s part has a number only while the part is placed', () => {
  // BOOKS-PARTS-1: what is not placed is not in the release, so its number
  // would vanish without a word.
  const journals = 'northstar.app:surface.bookkeeping_draft_list';
  const books = (show: boolean) => ({
    kind: 'declareEnginePart',
    part: 'northstar.ledger:part.books',
    page: 'northstar.app:surface.legal_entity_detail',
    show,
  });
  const fresh = { ...shippedApplication(), placedThings: [] };
  const offered = (design: Json) => ({
    entry: menuEntries(design).some((one) => one.entry === journals),
    counted: countChoices(design).some((one) => one.surface === journals),
  });
  assert.deepEqual(offered(fresh), { entry: false, counted: false });
  const placed = asSaved(fresh, books(true));
  assert.equal(offered(placed).entry, true);
  const all = countChoices(placed).find((one) => one.label === 'Items, All')!;
  const numbered = asSaved(placed, count(journals, all.value));
  assert.equal(menuCountProblem(numbered), null);
  const off = customization.applyCustomizationPatches(numbered, [
    books(false),
  ] as never);
  assert.ok(off.status === 'refused');
  assert.match(off.message, /Take that number off first/u);
  // Without the number the part comes off, and it is offered no more.
  const without = asSaved(asSaved(numbered, count(journals)), books(false));
  assert.equal(offered(without).entry, false);

  // The number leans on the list also from beside another entry. The journals
  // have no list that counts, so this one is given one as a company's has it.
  const listed = structuredClone(placed) as { surfaces: Json[] };
  listed.surfaces.find((one) => one.surfaceId === journals)!.list = {
    columns: [],
    views: [],
  };
  assert.equal(offered(listed).counted, true);
  const items = menuEntries(placed).find((one) => one.label === 'Items')!;
  const beside = {
    ...listed,
    menuCounts: [
      { schemaVersion: 'v6', entry: items.entry, surface: journals },
    ],
  };
  assert.equal(menuCountProblem(beside), null);
  assert.match(
    menuCountProblem({ ...beside, placedThings: [] })!.rule,
    /in a way that would no longer be there/u,
  );
});

test('the approver reads what is counted, a changed view, a lost right, and that it gives nobody one', () => {
  const now = made(count(ROUNDS, URGENT));
  assert.deepEqual(menuCountSentences(plain, plain), []);
  assert.deepEqual(menuCountSentences(now, now), []);
  assert.match(
    menuCountSentences(plain, now).join('\n'),
    /beside “Rounds” how many are in Jobs, Urgent; when there are none it shows nothing\..*gives nobody a right/u,
  );
  assert.match(
    menuCountSentences(now, plain).join('\n'),
    /no longer shows a number beside “Rounds”/u,
  );
  const view = (design: Json) =>
    (
      (design.surfaces as Json[]).find((one) => one.surfaceId === JOBS)!
        .list as { views: Json[] }
    ).views.find((one) => one.viewId === URGENT.split('view=')[1])!;
  const low = structuredClone(now);
  view(low).filters = [
    {
      ...(view(low).filters as Json[])[0],
      value: 'northstar.app:option.other',
    },
  ];
  assert.match(
    menuCountSentences(now, low).join('\n'),
    /beside “Rounds” in the menu counts Jobs, Urgent, so it changes with that view/u,
  );
  // Only its look: the number is what it was.
  const renamed = structuredClone(now);
  view(renamed).label = 'Hurry';
  assert.deepEqual(menuCountSentences(now, renamed), []);
  // A role that loses the list, and one from which the view's field is hidden.
  const right = countChoices(now).find(
    (one) => one.value === URGENT,
  )!.permissionId!;
  const lost = structuredClone(now);
  for (const role of lost.staffRoles as { applicationPermissions: string[] }[])
    if (role.applicationPermissions instanceof Array)
      role.applicationPermissions = role.applicationPermissions.filter(
        (id) => id !== right,
      );
  assert.match(
    menuCountSentences(now, lost).join('\n'),
    /Who has the role “Office” no longer sees the number beside “Rounds”/u,
  );
  const hidden = made(
    count(ROUNDS, URGENT),
    hide(JOB, field(`${JOB}_priority`)),
  );
  const words = menuCountSentences(now, hidden).join('\n');
  assert.match(words, /Who has the role “Technician” no longer sees/u);
  assert.doesNotMatch(words, /Office/u);
});

test('only a release with a number carries it and asks for the new reader', () => {
  const without = pageManifest(...BASE);
  const chosen = pageManifest(...BASE, count(JOBS, URGENT));
  assert.ok(!('menuCounts' in without.payload));
  assert.ok(without.floor < MENU_COUNT_SURFACE_READER);
  assert.equal(chosen.floor, MENU_COUNT_SURFACE_READER);
  assert.equal((chosen.payload.menuCounts as Json[]).length, 1);
});

test('it stays closed in the real sign-in', () => {
  assert.ok(!STAFF_KINDS_OPENABLE.includes('declareMenuCount'));
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareMenuCount'));
});

test('99 is written, more is 99+ with the whole number to read; zero only if asked; never a part as the whole', () => {
  const said = (value: string | null, zero = false, more = {}) =>
    menuCountShown({ value, ...more }, zero);
  assert.deepEqual(said('99'), { text: '99', full: '99' });
  assert.deepEqual(said('200000'), { text: '99+', full: '200000' });
  assert.equal(said('0'), null);
  assert.deepEqual(said('0', true), { text: '0', full: '0' });
  assert.equal(said(null, true), null);
  assert.deepEqual(said('12', false, { partly: true, note: 'Not all' }), {
    text: '12+',
    full: '12. Not all',
  });
});

test('the builder form and the assistant propose the same member', async () => {
  const targets = targetsOf(made(count(JOBS, PART.jobs)));
  const offers = customization.changeKindOffers(menuCountKind, targets);
  const offer = offers.find(
    (one) => (one as { entry: string }).entry === JOBS,
  ) as { now: string; choices: { value: string }[] };
  assert.equal(offer.now, PART.jobs);
  assert.ok(offer.choices[0]!.value.startsWith(PART.jobs), 'its own first');
  const input = customization.changeKindFormInput(menuCountKind, offer, {
    counts: URGENT,
    zero: 'yes',
  });
  assert.deepEqual(input, count(JOBS, URGENT, { zero: 'yes' }));
  assert.deepEqual(
    customization.changeKindFormInput(menuCountKind, offer, {
      counts: '',
      zero: '',
    }),
    count(JOBS),
  );
  const [built] = customization.changeKindMembers(
    menuCountKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareMenuCount'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'declare-menu-count',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Show how many urgent jobs there are in the menu',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
