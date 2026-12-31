/**
 * CHAT-BLOCK-1: a company arranges the panel at the right, as one more page of
 * the form its own pages have. The type and the engine are made up
 * (`live-parts-fixture.ts`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';

import {
  listeningForSide,
  servedBy,
  tellSide,
  toldSide,
  withSidePlace,
  type SideArranged,
} from '../../apps/web/src/side-place.js';
import { renderLivePart } from '../../apps/web/src/live-parts.js';
import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import {
  AI_CHAT_FORMS,
  AI_CHATS_SOURCE,
  AI_TALK_SOURCE,
  AI_TASKS_SOURCE,
} from '../../packages/canonical-model/src/ai-chats-source.js';
import {
  engineCatalogue,
  formedSources,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  ownPageProblem,
  ownPagesOf,
  SIDE_PAGE_SURFACE_READER,
  talksThatAsk,
  tooWideForSide,
} from '../../packages/canonical-model/src/own-page.js';
import { DEFAULT_SIDE_PLACE } from '../../packages/canonical-model/src/side-place-defaults.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import {
  firstPageKind,
  firstPageOffers,
} from '../../packages/customization/src/change-kinds/declare-first-page.js';
import { firstPageSentences } from '../../packages/customization/src/first-page-words.js';
import { givesRows } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { pageManifest } from '../helpers/first-page-fixture.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import { MOORINGS, PUMPS } from '../helpers/live-parts-fixture.js';

type Json = Record<string, unknown>;
const TALK = `known ${AI_TALK_SOURCE} as talk`;
const LIST = `list northstar.app:surface.${MOORINGS}_list`;
const role = (roleKey: string, label: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: [`northstar.app:permission.${MOORINGS}_read`],
  },
});
const HARBOUR: readonly unknown[] = [
  {
    kind: 'addRecordType',
    label: 'Moorings',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  role('harbour', 'Harbour'),
  role('office', 'Office'),
];
const design = (...patches: readonly unknown[]) => {
  const result = applyCustomizationPatches(
    readApp(),
    [...HARBOUR, ...patches].map((one) => CustomizationPatchSchema.parse(one)),
  );
  return result.status === 'applied'
    ? { authored: result.authored as Json, refused: '' }
    : { authored: {}, refused: JSON.stringify(result) };
};
const made = (...patches: readonly unknown[]): Json => {
  const { authored, refused } = design(...patches);
  assert.equal(refused, '');
  return authored;
};
const panel = (parts: readonly string[], more: object = {}) => ({
  kind: 'declareFirstPage',
  title: 'Quay side',
  roles: ['harbour'],
  menu: 'side',
  parts,
  ...more,
});

test('by the one form of a page: a panel for a role, changed, and taken off again', () => {
  const base = made();
  const one = made(panel([LIST, TALK]));
  const [page] = ownPagesOf(one);
  assert.equal(page!.side, true);
  assert.equal(page!.menu, undefined);
  assert.match(
    firstPageSentences(base, one).join('\n'),
    /“Quay side” is the panel at the right of every page for “Harbour”\. In it, in this order: 1\. List: Moorings; 2\. Talk: A chat with the AI\. A list shows its first rows there\./u,
  );
  const changed = made(panel([LIST, TALK]), {
    kind: 'declareFirstPage',
    page: page!.pageId,
    parts: [TALK, `known ${PUMPS} as standing`],
  });
  assert.equal(ownPagesOf(changed)[0]!.parts.length, 2);
  assert.equal(ownPagesOf(changed)[0]!.side, true);
  const off = made(panel([LIST, TALK]), {
    kind: 'declareFirstPage',
    page: page!.pageId,
    parts: [],
  });
  assert.deepEqual(ownPagesOf(off), []);
  assert.match(
    firstPageSentences(one, off).join('\n'),
    /The panel “Quay side” is taken off\. “Harbour” has the panel as it comes again\./u,
  );
});

test('what is refused, in words', () => {
  const refused = (...patches: readonly unknown[]) =>
    design(...patches).refused;
  // A question of the AI is seen in its talk alone: it stays where it is.
  for (const parts of [[LIST], ['nothing']])
    assert.match(
      refused(panel(parts)),
      /Leave “A chat with the AI” in the panel\. What it wants to do waits there for a yes, and no other list shows those questions yet/u,
    );
  assert.match(
    refused(panel(['nothing', TALK])),
    /A panel holds nothing, or it holds parts\./u,
  );
  assert.match(
    refused(panel([TALK]), panel([TALK], { title: 'Second' })),
    /“Harbour” has the panel “Quay side” already\. Change that one\./u,
  );
  assert.match(
    refused(panel([TALK], { opensFirstFor: ['harbour'] })),
    /it has no place in the menu and nobody begins with it/u,
  );
  const id = 'northstar.app:page.custom_quay_side';
  assert.match(
    refused(panel([TALK]), {
      kind: 'declareFirstPage',
      page: id,
      menu: 'top',
      parts: [TALK],
    }),
    /is the panel at the right and stays it/u,
  );
  // No button leads to what is beside every page.
  assert.match(
    refused(panel([TALK]), {
      kind: 'declareFirstPage',
      title: 'Yard',
      roles: ['office'],
      parts: [`page ${id}`],
    }),
    /Choose a listed part/u,
  );
  // A page that is no panel shows something, as before.
  assert.match(
    refused({
      kind: 'declareFirstPage',
      title: 'Yard',
      roles: ['office'],
      parts: ['nothing'],
    }),
    /Choose a listed part \(nothing\)/u,
  );
});

test('two roles have two panels, and an older program refuses such a design', () => {
  const two = made(
    panel([LIST, TALK]),
    panel([TALK], { title: 'Desk', roles: ['office'] }),
  );
  assert.equal(ownPageProblem(two), null);
  assert.deepEqual(
    ownPagesOf(two).map(({ title, roles }) => [title, roles]),
    [
      ['Quay side', ['harbour']],
      ['Desk', ['office']],
    ],
  );
  const [plain, yard, side] = [
    [],
    [
      {
        kind: 'declareFirstPage',
        title: 'Yard',
        roles: ['office'],
        parts: [LIST],
      },
    ],
    [panel([LIST, TALK])],
  ].map((more) => pageManifest(...HARBOUR, ...more).floor);
  assert.ok(plain! < yard! && yard! < SIDE_PAGE_SURFACE_READER);
  assert.equal(side, SIDE_PAGE_SURFACE_READER);
});

test('a view that a program draws is not offered for the panel, and the form says why', () => {
  const drawn = {
    ...made(),
    logicBlocks: [
      { draws: { surfaceId: `northstar.app:surface.${MOORINGS}_list` } },
    ],
  };
  const part = {
    kind: 'list',
    surface: `northstar.app:surface.${MOORINGS}_list`,
  } as const;
  assert.match(tooWideForSide(drawn)(part)!, /needs the width of a page/u);
  assert.equal(tooWideForSide(made())(part), null);
  const offers = firstPageOffers(drawn, undefined, engineCatalogue(drawn));
  const side = offers.findIndex(
    (one) => one.roleKey === undefined && one.side && !one.page,
  );
  const values = offers[side]!.parts.map(({ value }) => value);
  assert.ok(!values.includes(LIST));
  assert.ok(values.includes(`card ${part.surface}`));
  assert.ok(values.includes('nothing'));
  // A page of the company still has it.
  assert.ok(
    offers
      .find((one) => one.roleKey === undefined && !one.side)!
      .parts.some(({ value }) => value === LIST),
  );
  const form = renderChangeKindForm(
    firstPageKind as never,
    {
      ...customizationTargets(made() as never),
      firstPageOffers: offers,
    } as never,
    side,
  );
  assert.match(form, /The panel at the right, for a role/u);
  assert.match(
    form,
    /Not offered here: List: Moorings \(a view that a program of your company draws needs the width of a page\)/u,
  );
  assert.match(form, /“A chat with the AI” stays in it/u);
  assert.doesNotMatch(form, /Who begins with it|Its place/u);
});

test('a panel can hold nothing where no talk in it asks for a yes', () => {
  // Such a design has no talk that waits: the rule is the talk's, not a name's.
  const talks = talksThatAsk(made());
  assert.deepEqual(
    talks.map(({ value }) => value),
    [TALK],
  );
  assert.deepEqual(talksThatAsk({}), []);
  const empty = {
    ...made(),
    ownPages: [
      {
        schemaVersion: 'v6',
        pageId: 'northstar.app:page.custom_none',
        title: 'None',
        roles: ['harbour'],
        side: true,
        parts: [],
      },
    ],
  };
  assert.equal(ownPageProblem(empty), null);
  assert.match(
    firstPageSentences(made(), empty).join('\n'),
    /It holds nothing: who has the role sees no panel, and no button for it in the top bar\./u,
  );
});

// ---- What is drawn ----

const ai = {
  name: 'ai',
  kept: true,
  forms: AI_CHAT_FORMS,
  handle: () => Promise.resolve(false),
};
const general = {
  name: 'all',
  forms: new Map(),
  everyOther: givesRows,
  handle: () => Promise.resolve(false),
};
const page = {
  statusCode: 200,
  html: '<html><body><div class="app-shell"><details class="shell-account"></details></div></body></html>',
};
const draw = (arranged?: SideArranged, doors = [ai, general] as const) =>
  withSidePlace(page, {
    place: DEFAULT_SIDE_PLACE,
    served: servedBy(doors),
    arranged,
  }).html;
const live = (source: string) => {
  const declared = formedSources(made()).get(source)!;
  return { source, title: declared.label, declared };
};

test('who arranged nothing has exactly the panel as it comes', () => {
  const plain = draw();
  assert.match(plain, /data-side-toggle[^>]*>Assistant</u);
  assert.match(plain, /<h2>Assistant<\/h2>/u);
  assert.doesNotMatch(plain, /side-stack|data-side-asks|data-side-part/u);
  assert.equal(draw(undefined), plain);
});

test('parts stand above and below the talk as the company put them; the talk keeps its list and its tasks', () => {
  const html = draw({
    asks: '/?side=x',
    title: 'Quay side',
    parts: [
      { place: 'p1' },
      live(AI_TALK_SOURCE),
      live(AI_CHATS_SOURCE),
      live(PUMPS),
      live(AI_TASKS_SOURCE),
      { place: 'p2' },
    ],
  });
  const at = (what: string) => {
    const found = html.indexOf(what);
    assert.ok(found > 0, what);
    return found;
  };
  const order = [
    'data-side-part="p1"',
    'class="side-bar"',
    `data-live-source="${AI_TALK_SOURCE}"`,
    `data-live-source="${PUMPS}"`,
    'data-side-part="p2"',
  ].map(at);
  assert.deepEqual(
    order,
    order.toSorted((a, b) => a - b),
  );
  assert.match(html, /data-side-toggle[^>]*>Quay side</u);
  assert.match(html, /aria-label="Close the panel"/u);
  assert.match(html, /data-side-asks="\/\?side=x"/u);
  assert.equal(html.split('data-live-holder=').length, 2, 'only the pumps');
});

test('a talk without the list of its talks offers the others itself, in the panel and on a page', () => {
  const alone = draw({
    asks: '/',
    title: 'Desk',
    parts: [live(AI_TALK_SOURCE)],
  });
  assert.match(alone, /data-live-show-chats[^>]*>Other chats</u);
  assert.match(alone, new RegExp(`data-live-source="${AI_CHATS_SOURCE}"`, 'u'));
  const talk = servedBy([ai]).of(AI_TALK_SOURCE)!;
  assert.match(
    renderLivePart({ ...talk, source: AI_TALK_SOURCE, title: 'T' }, 't'),
    /data-live-others[\s\S]*Other chats/u,
  );
  // One talk alone, as behind the real sign-in, has no others.
  assert.equal(
    servedBy([{ ...ai, kept: false }]).of(AI_TALK_SOURCE)!.others,
    undefined,
  );
});

test('the button stays while the panel holds a part, and goes when it holds none', () => {
  const only = draw({
    asks: '/?side=x',
    title: 'Quay side',
    parts: [{ place: 'p1' }],
  });
  assert.match(only, /data-side-toggle/u);
  assert.match(only, /<script data-live-script>/u);
  assert.doesNotMatch(only, /class="side-body"|New conversation/u);
  for (const parts of [[], [live(PUMPS)]] as const)
    assert.equal(
      draw({ asks: '/?side=x', title: 'None', parts }, [ai] as never),
      page.html,
      'nothing that is served, and still a button',
    );
});

test('what a company arranged is told inside one request alone', async () => {
  const arranged = { asks: '/', title: 'One', parts: [] };
  tellSide(arranged);
  assert.equal(toldSide(), undefined);
  await Promise.all([
    listeningForSide(async () => {
      await Promise.resolve();
      tellSide(arranged);
      await Promise.resolve();
      assert.equal(toldSide(), arranged);
    }),
    listeningForSide(async () => {
      await new Promise((done) => setTimeout(done, 5));
      assert.equal(toldSide(), undefined);
    }),
  ]);
});
