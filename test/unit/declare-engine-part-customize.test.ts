/**
 * BOOKS-PARTS-1: one press adds a part of an engine to a page and takes it off,
 * on a record type made up here and with a part no code of ours names (one
 * button, one list). Renamed, taken off and added again it is as the company
 * left it. The form and the assistant's draft propose the same change.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { buttonEntry } from '../../packages/canonical-model/src/step-catalog.js';
import { registerEnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import { registerEngineSourceProvider } from '../../packages/canonical-model/src/engine-sources.js';
import {
  normalizeApplicationPackage,
  type SurfaceList,
} from '../../packages/canonical-model/src/index.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import { unplacedThings } from '../../packages/canonical-model/src/placed-things.js';
import {
  enginePartKind,
  enginePartSentences,
} from '../../packages/customization/src/change-kinds/declare-engine-part.js';
import * as customization from '../../packages/customization/src/index.js';
import { asSaved } from '../helpers/as-saved.js';
import { shippedApplication } from '../helpers/design-in-use.js';

type Design = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const id = (kind: string, name: string) => `northstar.app:${kind}.${name}`;
const KITES = 'made.up:part.kites';
const FLYING = 'made.up:source.flying';
const BANK = 'northstar.ledger:part.bank';
const PAGE = id('surface', 'custom_shoal_detail');

registerEngineSourceProvider({
  provider: 'made.up',
  sources: () => [
    {
      sourceId: FLYING,
      label: 'Kites that fly',
      row: 'One kite.',
      columns: [
        {
          columnId: 'made.up:column.name',
          label: 'Name',
          value: { kind: 'text' },
        },
      ],
      parts: [
        {
          partId: 'made.up:part.all',
          label: 'Kites',
          rests: {
            queryIds: [id('query', 'custom_shoal_list')],
            fieldIds: [],
          },
        },
      ],
      speaksOf: 'now',
      companies: 'one',
      order: [{ columnId: 'made.up:column.name', direction: 'ascending' }],
      ready: [
        {
          label: 'Up in the air',
          views: [{ label: 'All', columns: ['made.up:column.name'] }],
        },
      ],
      limits: { rows: 100 },
    },
  ],
});
registerEnginePart({
  partId: KITES,
  label: 'Kites',
  about: 'Kites, and which of them fly.',
  acts: ['ledgerFile'],
  lists: [FLYING],
  takenOff: ['The kites stay.'],
  clock: { takenOff: 'A kite that is up still comes down at dusk.' },
});

const base = asSaved(
  { ...shippedApplication(), placedThings: [] },
  {
    kind: 'addRecordType',
    label: 'Shoal',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
);
const targetsOf = (design: Design) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );
/** The form of Customize on the offer of these. */
const pressed = (design: Design, part: string, show: boolean) => {
  const targets = targetsOf(design);
  const offer = customization
    .changeKindOffers(enginePartKind, targets)
    .find((one) => {
      const at = one as { part: string; page?: string; show: boolean };
      return at.part === part && at.show === show && at.page === PAGE;
    });
  assert.ok(offer, `${part} is not offered (${String(show)})`);
  const members = customization.changeKindMembers(
    enginePartKind,
    customization.changeKindFormInput(enginePartKind, offer, {}),
    targets,
  );
  return members.length === 1
    ? members[0]
    : { kind: 'changeSet', patches: members };
};
const press = (design: Design, part: string, show: boolean) =>
  asSaved(design, pressed(design, part, show));
const pageOf = (design: Design, surfaceId = PAGE) =>
  (design.surfaces as Design[]).find((one) => one.surfaceId === surfaceId)!;
const labels = (design: Design) =>
  ((pageOf(design).popupActions ?? []) as PopupRevision[])
    .filter(({ status }) => status === 'active')
    .map(({ label }) => label.text);
const LIST = id('surface', 'custom_up_in_the_air_list');

const called = (kind: string) => buttonEntry(kind)!.button.label;
const START = called('setBooksStart');
const ACCOUNT = called('putAccount');

test('a made-up part: its button and its list come, go, and come back as they were left', () => {
  const added = press(base, KITES, true);
  assert.deepEqual(labels(added), ['Whole ledger as a file']);
  assert.equal(
    (pageOf(added, LIST).list as SurfaceList).source?.sourceId,
    FLYING,
  );
  const [button] = pageOf(added).popupActions as PopupRevision[];
  const renamed = asSaved(added, {
    ...button,
    kind: 'addPopupActionRevision',
    revisionId: '11111111-1111-4111-8111-111111111111',
    predecessor: button!.revisionId,
    label: { schemaVersion: 'v6', text: 'Count them' },
  });
  const off = press(renamed, KITES, false);
  assert.deepEqual(labels(off), []);
  assert.equal(pageOf(off, LIST).lifecycle, 'retired');
  const again = press(off, KITES, true);
  assert.deepEqual(labels(again), ['Count them']);
  assert.equal(pageOf(again, LIST).lifecycle, 'active');
  assert.equal((pageOf(again).popupActions as unknown[]).length, 1);
  assert.throws(() => press(again, KITES, true), /not offered/u);
  const said = enginePartSentences(renamed, off).join(' ');
  assert.match(said, /The kites stay\..*comes down at dusk/u);
});

test('the bank brings what it cannot begin without, and nothing else of the books', () => {
  const added = press(base, BANK, true);
  assert.equal(labels(added).length, 10);
  assert.deepEqual(labels(added).slice(0, 2), [START, ACCOUNT]);
  const said = enginePartSentences(base, added).join(' ');
  assert.ok(
    said.includes(`cannot begin without “${START}”, “${ACCOUNT}”`),
    said,
  );
  // The Tasks of the company page still stand here, so only pages are asked.
  const closed = unplacedThings(added);
  assert.ok(closed.has(id('surface', 'bookkeeping_draft_list')));
  assert.ok(closed.has(id('query', 'bookkeeping_trial_balance')));
  const off = press(added, BANK, false);
  assert.deepEqual(labels(off), [START, ACCOUNT]);
  assert.match(
    enginePartSentences(added, off).join(' '),
    /reconciliation that is open stays open/u,
  );
});

test('the books bring their pages and statements, and leave what the bank needs', () => {
  const books = 'northstar.ledger:part.books';
  const both = press(press(base, BANK, true), books, true);
  assert.ok(
    (both.placedThings as string[]).includes(
      id('surface', 'bookkeeping_draft_list'),
    ),
  );
  const off = press(both, books, false);
  assert.deepEqual(off.placedThings, []);
  assert.equal(labels(off).length, 10);
  assert.ok(labels(off).includes(ACCOUNT));
  assert.ok(!labels(off).includes(called('setUpChart')));
});

test('BATCH-295: a page that shows something of a part says so before the part goes, and nothing offers it meanwhile', () => {
  const BOOKS = 'northstar.ledger:part.books';
  const withBooks = press(base, BOOKS, true);
  const shows = (design: Design, title?: string) =>
    targetsOf(design)
      .firstPageOffers!.filter(
        (one) =>
          one.roleKey === undefined &&
          !one.side &&
          (one as { page?: { title: string } }).page?.title === title,
      )
      .flatMap(({ parts }) => parts)
      .filter(({ label }) => label.startsWith('Button: new journal'));
  const [made] = shows(withBooks);
  assert.ok(made, 'the books are placed, and their button is not offered');
  assert.deepEqual(shows(base), []);
  const office = asSaved(withBooks, {
    kind: 'declareFirstPage',
    title: 'Office',
    roles: [
      (withBooks.staffRoles as { readonly roleKey: string }[])[0]!.roleKey,
    ],
    parts: [made.value],
  });
  const without = press(office, BOOKS, false);
  const said = (from: Design, to: Design) =>
    enginePartSentences(from as never, to as never).filter((one) =>
      one.includes('“Office”'),
    );
  assert.deepEqual(said(office, without), [
    'What “Office” shows of it is not there meanwhile, and comes back with the part.',
  ]);
  assert.deepEqual(said(withBooks, press(withBooks, BOOKS, false)), []);
  // A new page is not offered it; the page that has it keeps it in its form.
  assert.deepEqual(shows(without), []);
  assert.deepEqual(shows(without, 'Office'), [made]);
});

test('a full page refuses the part and names what has no room', () => {
  const full = structuredClone(press(base, KITES, true));
  const page = pageOf(full);
  const [button] = page.popupActions as PopupRevision[];
  page.popupActions = Array.from({ length: 30 }, (_, at) => ({
    ...button,
    actionId: id('action', `custom_filler_${String(at)}`),
  }));
  const refused = customization.applyCustomizationPatches(full, [
    { kind: 'declareEnginePart', part: BANK, page: PAGE, show: true },
  ]);
  assert.ok(refused.status === 'refused');
  assert.match(refused.message, /no room.*\(void deposit\)”/u);
});

test('what is stored is what was written: a later look changes nothing', () => {
  const change = customization.CustomizationPatchSchema.parse(
    pressed(base, BANK, true),
  );
  const done = customization.applyCustomizationPatches(base, [change]);
  assert.ok(done.status === 'applied');
  const once = customization.withEngineButtons(change, base, done.authored);
  assert.deepEqual(
    customization.withEngineButtons(once, base, done.authored),
    once,
  );
  assert.ok('writes' in once && once.writes);
});

test('the assistant proposes what the form does, with the list beside it', async () => {
  const targets = targetsOf(base);
  const asked = {
    kind: 'declareEnginePart',
    part: KITES,
    page: PAGE,
    show: true,
  };
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareEnginePart'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: asked },
  ];
  const seen: Request[] = [];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-engine-part',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'We fly kites and nothing else',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 600),
  );
  assert.deepEqual(result.patch, pressed(base, KITES, true));
  // The parts are named in the second step alone.
  assert.ok(!JSON.stringify(seen[0]).includes(KITES));
  assert.ok(seen[1]!.system.includes(KITES));
});

test('one bank account, two credit cards, no foreign money: the bank, and in words that cards come later', async () => {
  const said =
    'We have one bank account and two credit cards, no foreign money';
  const company = 'northstar.app:surface.legal_entity_detail';
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareEnginePart'] },
    },
    {
      name: customization.DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'declareEnginePart',
        part: BANK,
        page: company,
        show: true,
        later: ['two credit cards'],
      },
    },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-engine-part',
      next(request) {
        seen.push(request);
        return Promise.resolve({
          text: '',
          toolCalls: [
            { id: `c${String(seen.length)}`, ...answers[seen.length - 1]! },
          ],
        });
      },
    },
    said,
    targetsOf({ ...shippedApplication(), placedThings: [] }),
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 600),
  );
  assert.deepEqual(result.patch, {
    kind: 'declareEnginePart',
    part: BANK,
    page: company,
    show: true,
  });
  assert.deepEqual(result.assumed, [
    'There is no ready part for “two credit cards” yet. It comes later, and this change does not have it.',
  ]);
  // What the first call costs, for a company that has none of it.
  const { system, tools } = seen[0]!;
  const first =
    Buffer.byteLength(system) + Buffer.byteLength(JSON.stringify(tools));
  assert.ok(first < 16_384, `the first call is ${String(first)} bytes`);
  assert.doesNotMatch(JSON.stringify(seen[0]), /northstar\.ledger:part/u);
  // The second names every part with what it is for, and where it can stand.
  const second = seen[1]!.system;
  for (const part of ['books', 'bank', 'fixed_assets', 'over_time'])
    assert.ok(second.includes(`northstar.ledger:part.${part}`), part);
  assert.ok(second.includes(company));
  assert.match(
    JSON.stringify(seen[1]!.tools),
    /goes in later, in their words/u,
  );
});
