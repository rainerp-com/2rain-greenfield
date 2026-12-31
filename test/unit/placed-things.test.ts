/**
 * BOOKS-PARTS-1: what of an engine's part is not placed is not in the release,
 * each thing by itself, on a design whose books pages are asked for.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  engineParts,
  registerEnginePart,
} from '../../packages/canonical-model/src/engine-parts.js';
import { asWhole, hasUnplaced } from '../../packages/compiler/src/unplaced.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import {
  restsOnPage,
  unplacedIn,
  unplacedThings,
  untriedOf,
} from '../../packages/canonical-model/src/placed-things.js';
import { TRAIL_ACTS_SOURCE } from '../../packages/canonical-model/src/ai-trail-names.js';
import { BANK_LEFT_SOURCE } from '../../packages/canonical-model/src/standing-open-sources.js';
import { buttonEntry } from '../../packages/canonical-model/src/step-catalog.js';
import { tellsWhatIsDue } from '../../packages/postgres-provider/src/part-clock-due.js';
import { shippedApplication } from '../helpers/design-in-use.js';
import { placeButtons } from '../helpers/as-saved.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { addTo, partOn } from '../helpers/no-books-design.js';
import { readyList } from '../helpers/source-lists.js';
import {
  refusedToOpen,
  withCatalogs,
} from '../helpers/stored-release-opens.js';

const id = (kind: string, name: string) => `northstar.app:${kind}.${name}`;
const bare = (placedThings: readonly string[] = []) => ({
  ...shippedApplication(),
  placedThings,
});

test('a design of before the parts has everything', () => {
  const { placedThings: _none, ...before } = shippedApplication();
  void _none;
  assert.equal(unplacedThings(before).size, 0);
});

test('without the books nothing of them is there: buttons, journals, statements', () => {
  const closed = unplacedThings(bare());
  for (const one of [
    id('operation', 'bookkeeping_bank_deposit'),
    id('operation', 'bookkeeping_draft_post'),
    id('operation', 'bookkeeping_draft_create'),
    id('operation', 'bookkeeping_draft_line_create'),
    id('surface', 'bookkeeping_draft_list'),
    id('surface', 'bookkeeping_draft_form'),
    id('surface', 'bookkeeping_draft_detail'),
    id('query', 'bookkeeping_draft_list'),
    id('query', 'bookkeeping_income_statement'),
  ])
    assert.ok(closed.has(one), one);
  for (const one of closed) assert.match(one, /\.bookkeeping_/u);
});

test('“Put account” alone brings neither journals nor statements', () => {
  const design = bare();
  placeButtons(['legal_entity', 'putAccount'])(design);
  const closed = unplacedThings(design);
  assert.ok(!closed.has(id('operation', 'bookkeeping_account_put')));
  assert.ok(closed.has(id('operation', 'bookkeeping_chart_setup')));
  assert.ok(closed.has(id('surface', 'bookkeeping_draft_list')));
  assert.ok(closed.has(id('query', 'bookkeeping_trial_balance')));
});

test('a page of rows does its act without a button of it, on a list that is there', () => {
  const page = (entityId: string, operation: string) => ({
    ...bare(),
    fileImports: [
      { entityId, step: { operationId: id('operation', operation) } },
    ],
  });
  const accounts = unplacedThings(
    page(id('entity', 'legal_entity'), 'bookkeeping_account_put'),
  );
  assert.ok(!accounts.has(id('operation', 'bookkeeping_account_put')));
  assert.ok(accounts.has(id('operation', 'bookkeeping_chart_setup')));
  // The journals are not placed: a page of rows on them opens nothing.
  const journals = unplacedThings(
    page(id('entity', 'bookkeeping_draft'), 'bookkeeping_draft_post'),
  );
  assert.ok(journals.has(id('operation', 'bookkeeping_draft_post')));
});

test('a page that is placed brings its form, its lines and its acts, and no statement', () => {
  const closed = unplacedThings(
    bare([id('surface', 'bookkeeping_draft_list')]),
  );
  assert.ok(![...closed].some((one) => one.includes('bookkeeping_draft')));
  assert.ok(closed.has(id('query', 'bookkeeping_balance_sheet')));
});

test('what is due by the clock can be told of every part that names its source', () => {
  const named = engineParts().flatMap(({ partId, clock }) =>
    clock !== 'none' && clock.due ? [{ partId, due: clock.due }] : [],
  );
  assert.ok(named.length > 0, 'no part names what is due');
  for (const { partId, due } of named)
    assert.ok(
      tellsWhatIsDue(due),
      `${partId} names ${due}, which part-clock-due.ts cannot read: whoever takes it off would be told nothing`,
    );
  assert.ok(!tellsWhatIsDue('made.up:source.flying'));
});

test('the parts name acts that are there, and what they need of another', () => {
  for (const { partId, acts = [], needs = [] } of engineParts())
    for (const act of [...acts, ...needs])
      assert.ok(buttonEntry(act), `${partId}: ${act}`);
  const part = {
    partId: 'made.up:part.kites',
    label: 'Kites',
    about: 'Kites that fly.',
    takenOff: ['They stay.'],
    clock: 'none' as const,
  };
  assert.throws(() => registerEnginePart(part), /has nothing in it/u);
  assert.throws(
    () => registerEnginePart({ ...part, acts: ['putAccount'] }),
    /of a part already/u,
  );
  assert.throws(
    () =>
      registerEnginePart({ ...part, acts: ['flyKite'], takenOff: ['gone'] }),
    /whole sentences/u,
  );
});

test('a list over the lines of the bank stands without the journals its source rests on', () => {
  const list = readyList(BANK_LEFT_SOURCE)(bare());
  const design = addTo(bare(), partOn('bank', 'legal_entity'), list);
  const made = (design.surfaces as { surfaceId: string; label: string }[]).find(
    (one) =>
      !(shippedApplication().surfaces as { surfaceId: string }[]).some(
        ({ surfaceId }) => surfaceId === one.surfaceId,
      ),
  )!;
  const closed = unplacedThings(design);
  assert.ok(!closed.has(made.surfaceId), made.label);
  // Its page asks the company by the list of the journals: that read stays.
  assert.ok(!closed.has(id('query', 'bookkeeping_draft_list')));
  assert.ok(closed.has(id('surface', 'bookkeeping_draft_list')));
  // Without the buttons it still has the act its rows are told by.
  const alone = unplacedThings(addTo(bare(), list));
  assert.ok(!alone.has(id('operation', 'bookkeeping_bank_match')));
  assert.ok(alone.has(id('operation', 'bookkeeping_bank_deposit')));
});

test('a list that reads the journals of a company without them has none tried out', () => {
  for (const source of [BANK_LEFT_SOURCE, TRAIL_ACTS_SOURCE]) {
    const design = addTo(bare(), readyList(source)(bare()));
    const closed = unplacedThings(design);
    assert.ok(!closed.has(id('query', 'bookkeeping_draft_list')), source);
    assert.ok(closed.has(id('operation', 'bookkeeping_draft_create')), source);
    const untried = untriedOf(design, closed);
    // The line needs a journal, and nothing can make one.
    for (const one of [
      id('entity', 'bookkeeping_draft'),
      id('field', 'bookkeeping_draft_currency'),
      id('entity', 'bookkeeping_draft_line'),
      id('relation', 'bookkeeping_draft_line_draft'),
    ])
      assert.ok(untried.has(one), `${source}: ${one} is tried out`);
    for (const one of untried) assert.match(one, /[._]bookkeeping_/u);
  }
});

test('a page the company made of the journals is its own: it closes nothing, and goes with them', () => {
  const page = id('surface', 'bookkeeping_draft_list');
  const [own, theirs] = [id('surface', 'custom_night_journals'), page];
  const withOwn = (placed: readonly string[]) => {
    const design = bare(placed) as ReturnType<typeof bare> & {
      surfaces: { surfaceId: string }[];
    };
    const { surfaces } = design;
    const first = surfaces.find(({ surfaceId }) => surfaceId === theirs)!;
    return { ...design, surfaces: [...surfaces, { ...first, surfaceId: own }] };
  };
  const there = unplacedThings(withOwn([page]));
  assert.ok(![...there].some((one) => /_draft_|night/u.test(one)));
  assert.ok(unplacedThings(withOwn([])).has(own));
});

test('what repeats beside the journals keeps their list; a report or a workflow keeps their records', () => {
  const page = id('surface', 'bookkeeping_draft_list');
  const type = id('entity', 'bookkeeping_draft');
  const repeats = {
    ...bare(),
    monthlyBooks: [{ part: 'repeatingJournal', entityId: type }],
  };
  assert.ok(![...unplacedThings(repeats)].some((one) => /_draft_/u.test(one)));
  assert.ok(restsOnPage(repeats, page).monthly);
  const works = {
    ...bare(),
    workflows: [{ label: 'Tell the skipper', entity: { targetId: type } }],
  };
  const closed = unplacedThings(works);
  assert.ok(closed.has(page));
  assert.ok(!closed.has(id('query', 'bookkeeping_draft_get')));
  assert.deepEqual(restsOnPage(works, page).works, ['Tell the skipper']);
  // Taken off, it keeps nothing.
  const off = {
    ...works,
    workflows: works.workflows.map((one) => ({ ...one, lifecycle: 'retired' })),
  };
  assert.ok(unplacedThings(off).has(id('query', 'bookkeeping_draft_get')));
});

test('a part that is registered later closes no ordinary edit, and stops no release that is stored', async () => {
  const design = bare();
  const release = rentalApplication(design as never).application as Parameters<
    typeof refusedToOpen
  >[0];
  const boats = id('surface', 'location_list');
  const edit = id('operation', 'item_update');
  assert.equal(
    await refusedToOpen(release, () => {
      // Two records made one rests on the ordinary edit of the type.
      registerEnginePart({
        partId: 'made.up:part.later',
        label: 'Later',
        about: 'It came after.',
        acts: ['mergeDuplicate'],
        pages: () => [boats],
        takenOff: ['It stays.'],
        clock: 'none',
      });
      const closed = unplacedThings(design);
      assert.ok(closed.has(boats));
      assert.ok(!closed.has(edit), 'the ordinary edit is gone');
    }),
    null,
  );
  // Whoever stores a new one is held to it.
  assert.match(
    String(await refusedToOpen(release)),
    /UNPLACED_THING_RELEASED/u,
  );
});

test('a new release that leaves out a page no part closes is not stored', async () => {
  const release = rentalApplication(bare() as never).application as Parameters<
    typeof refusedToOpen
  >[0];
  const family = PROJECTION_FAMILY_IDS.surfaceManifest;
  const { canonicalBytesBase64 } = release.artifacts.find(
    ({ artifactKind, domainTag }) =>
      artifactKind === 'projectionChunk' &&
      String(domainTag).endsWith(`/${family}`),
  )!;
  const pages = JSON.parse(
    Buffer.from(String(canonicalBytesBase64), 'base64').toString('utf8'),
  ) as { surfaces: { surfaceId: string }[] };
  const items = id('surface', 'item_list');
  assert.ok(pages.surfaces.some(({ surfaceId }) => surfaceId === items));
  assert.match(
    String(
      await refusedToOpen(
        withCatalogs(release, {
          [family.split('projection-family.')[1]!]: {
            ...pages,
            surfaces: pages.surfaces.map((one) =>
              one.surfaceId === items ? { ...one, lifecycle: 'retired' } : one,
            ),
          },
        }),
      ),
    ),
    /PLACED_THING_RETIRED/u,
  );
});

test('what a release retired is told by the release, and compared as declared', () => {
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const design = {
    placedThings: [],
    operations: [
      { operationId: 'a.b:operation.kept' },
      { operationId: 'a.b:operation.other' },
      { operationId: 'a.b:operation.old', lifecycle: 'retired' },
    ],
  };
  const of = (kept: string) => ({
    operations: [
      { operationId: 'a.b:operation.kept', lifecycle: kept },
      { operationId: 'a.b:operation.other', lifecycle: 'active' },
      { operationId: 'a.b:operation.old', lifecycle: 'retired' },
    ],
  });
  const closed = unplacedIn(design, [of('retired')]);
  assert.deepEqual([...closed], ['a.b:operation.kept']);
  assert.deepEqual(asWhole(family, of('retired'), closed), of('active'));
  assert.ok(
    hasUnplaced(family, of('active'), closed),
    'what is not placed is not seen',
  );
  assert.ok(!hasUnplaced(family, of('retired'), closed));
  assert.equal(unplacedIn({ ...design, placedThings: undefined }, []).size, 0);
});
