/**
 * PAGES-1: a company's own pages as the form, the assistant, the approver and
 * the compiler see them, over record types made up here and named by no code.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

import {
  FIRST_PAGE_SURFACE_READER,
  MAX_OWN_PAGE_LISTS,
  OWN_PAGE_SURFACE_READER,
  PAGE_PART_READERS,
  firstPageSchemas,
  normalizeApplicationPackage,
  outsidePartSchema,
  ownPageProblem,
  ownPageSchemas,
  ownPagesOf,
  pagePartKey,
  staffPartSchema,
  type OwnPage,
} from '../../packages/canonical-model/src/index.js';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/schemas.js';
import * as customization from '../../packages/customization/src/index.js';
import { firstPageKind } from '../../packages/customization/src/change-kinds/index.js';
import { firstPageSentences } from '../../packages/customization/src/first-page-words.js';
import {
  OFFICE,
  PART,
  ROUND,
  TRADES,
  officeRole,
  page as rolePage,
  pageManifest,
  surface,
} from '../helpers/first-page-fixture.js';
import { JOB, TECHNICIAN, shop } from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const BASE = [...TRADES, officeRole];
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
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );
const own = <M extends Json>(more: M) => ({
  kind: 'declareFirstPage',
  ...more,
});
const YARD = 'northstar.app:page.custom_yard';
const yard = own({
  title: 'Yard',
  roles: [TECHNICIAN, OFFICE],
  opensFirstFor: [TECHNICIAN],
  menu: 'top',
  texts: ['# Today\nStart at the top.'],
  parts: ['text 1', PART.jobs, PART.jobsList, PART.newJob],
});
const round = own({
  title: 'Rounds desk',
  roles: [OFFICE],
  menu: 'none',
  parts: [PART.roundsList, `page ${YARD}`],
});
const only = (design: Json): OwnPage => {
  const [page, ...more] = ownPagesOf(design);
  assert.equal(more.length, 0);
  return page!;
};

test('a page is made, changed three times and taken off; nothing else moves', () => {
  const plain = made();
  const first = made(yard);
  const { ownPages, ...rest } = first;
  assert.equal(JSON.stringify(rest), JSON.stringify(plain));
  assert.deepEqual(ownPages, [
    {
      schemaVersion: 'v6',
      pageId: YARD,
      title: 'Yard',
      roles: [TECHNICIAN, OFFICE],
      opensFirstFor: [TECHNICIAN],
      menu: {},
      parts: [
        { kind: 'words', text: '# Today\nStart at the top.' },
        { kind: 'card', surface: surface(`${JOB}_list`) },
        { kind: 'list', surface: surface(`${JOB}_list`) },
        { kind: 'create', surface: surface(`${JOB}_form`) },
      ],
    },
  ]);
  // What a change leaves out stays; the parts are always the whole page.
  const parts = own({ page: YARD, parts: [PART.jobsList, 'text 1'] });
  const second = only(made(yard, parts));
  assert.equal(second.title, 'Yard');
  assert.deepEqual(second.opensFirstFor, [TECHNICIAN]);
  assert.deepEqual(
    second.parts.map(({ kind }) => kind),
    ['list', 'words'],
  );
  // Another name keeps the ID, so a link to the page still opens it.
  const named = own({
    page: YARD,
    title: 'The yard',
    parts: [PART.jobsList],
    texts: [],
  });
  const third = only(made(yard, parts, named));
  assert.equal(third.pageId, YARD);
  assert.equal(third.title, 'The yard');
  const fourth = only(
    made(
      yard,
      parts,
      named,
      own({
        page: YARD,
        roles: [OFFICE],
        opensFirstFor: [],
        menu: 'none',
        parts: [PART.jobsList],
      }),
    ),
  );
  assert.deepEqual(fourth.roles, [OFFICE]);
  assert.equal(fourth.opensFirstFor, undefined);
  assert.equal(fourth.menu, undefined);
  const off = made(yard, own({ page: YARD, parts: [] }));
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('two pages of one name are two IDs, and pages lead to each other', () => {
  const design = made(yard, round);
  assert.deepEqual(
    ownPagesOf(design).map(({ title }) => title),
    ['Yard', 'Rounds desk'],
  );
  const signs = made(
    own({ title: '倉庫', roles: [OFFICE], parts: [PART.jobsList] }),
    own({ title: '工場', roles: [OFFICE], parts: [PART.jobsList] }),
  );
  const ids = ownPagesOf(signs).map(({ pageId }) => pageId);
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.ok(CanonicalIdSchema.safeParse(id).success, id);
});

test('what cannot be said is refused in words', () => {
  const page = (more: Json) => own({ ...yard, ...more });
  assert.match(refused(page({ title: undefined })), /Give the page a name/u);
  assert.match(refused(page({ roles: [] })), /Choose who sees the page/u);
  assert.match(
    refused(page({ roles: ['nobody'], opensFirstFor: [] })),
    /Choose a listed role \(nobody\)/u,
  );
  assert.match(
    refused(page({ roles: [OFFICE] })),
    /“Yard” cannot open first for “Technician”: that role does not see the page/u,
  );
  assert.match(
    refused(page({ menu: 'northstar.app:module.nowhere' })),
    /Choose a listed place in the menu/u,
  );
  assert.match(
    refused(page({ parts: ['text 1', PART.late] })),
    /Choose a listed part/u,
  );
  assert.match(
    refused(page({ parts: ['text 1', PART.jobs, PART.jobs] })),
    /Choose each part once/u,
  );
  assert.match(
    refused(page({ parts: ['text 2', PART.jobs] })),
    /Text 2 is empty/u,
  );
  assert.match(
    refused(page({ parts: [PART.jobs] })),
    /Text 1 stands nowhere on the page/u,
  );
  assert.match(refused(page({ parts: [] })), /Choose what the page shows/u);
  assert.match(
    refused(yard, page({ opensFirstFor: [] })),
    /There is a page “Yard” already/u,
  );
  assert.match(
    refused(yard, own({ page: YARD, parts: yard.parts })),
    /“Yard” is exactly this already/u,
  );
  assert.match(
    refused(yard, own({ page: YARD, title: 'Other', parts: [] })),
    /State everything “Yard” should show/u,
  );
  assert.match(
    refused(yard, own({ page: `${YARD}_2`, parts: [PART.jobs] })),
    /Choose a listed page/u,
  );
  assert.match(
    refused(yard, own({ page: YARD, texts: [], parts: [`page ${YARD}`] })),
    /Choose a listed part/u,
  );
  assert.match(
    refused(own({ roleKey: OFFICE, title: 'Desk', parts: [PART.jobs] })),
    /State the first page of a role by the role and its parts alone/u,
  );
});

test('a role begins with one page, an old first page or one of these', () => {
  const taken = /“Technician” opens .* first already\. Change that page first/u;
  assert.match(refused(rolePage(TECHNICIAN, PART.jobs), yard), taken);
  assert.match(refused(yard, rolePage(TECHNICIAN, PART.jobs)), taken);
  assert.match(refused(yard, own({ ...yard, title: 'Second' })), taken);
  // The old first page of another role stays what it was, to the byte.
  const before = made(rolePage(OFFICE, PART.newRound));
  const beside = made(rolePage(OFFICE, PART.newRound), yard);
  assert.equal(
    JSON.stringify(beside.firstPages),
    JSON.stringify(before.firstPages),
  );
  const offered = targetsOf(beside).firstPageOffers!.flatMap((one) =>
    one.roleKey === undefined ? [] : [one.roleKey],
  );
  assert.ok(offered.includes(OFFICE));
  assert.ok(!offered.includes(TECHNICIAN));
});

test('what a page still needs cannot be taken away', () => {
  assert.match(
    refused(yard, round, own({ page: YARD, parts: [] })),
    /“Rounds desk” has a button to a page that would no longer be there/u,
  );
  const design = made(yard);
  const without = (section: string, key: string, id: string) => {
    const copy = structuredClone(design);
    for (const row of copy[section] as Json[])
      if (row[key] === id) row.lifecycle = 'retired';
    return copy;
  };
  assert.match(
    ownPageProblem(without('surfaces', 'surfaceId', surface(`${JOB}_list`)))
      ?.rule ?? '',
    /The page “Yard” shows “Jobs” in a way that would no longer be there/u,
  );
  assert.match(
    ownPageProblem({ ...design, staffRoles: [] })?.rule ?? '',
    /is for a role that would no longer be there/u,
  );
});

test('at most four lists stand on a page', () => {
  const lists = targetsOf(made())
    .firstPageOffers!.find((one) => one.roleKey === undefined)!
    .parts.flatMap(({ value }) => (value.startsWith('list ') ? [value] : []));
  const page = (n: number) =>
    own({ title: 'Lists', roles: [OFFICE], parts: lists.slice(0, n) });
  made(page(MAX_OWN_PAGE_LISTS));
  assert.match(refused(page(MAX_OWN_PAGE_LISTS + 1)), /can show 4 lists/u);
});

test('one list of parts says for whom each is, and keeps its spelling', () => {
  const samples = [
    [{ kind: 'words', text: 'Hello' }, null],
    [{ kind: 'page', pageId: YARD }, `page ${YARD}`],
    [
      {
        kind: 'card',
        surface: 'a.b:surface.c',
        view: 'a.b:list_view.d',
        sumField: 'a.b:field.e',
      },
      'card a.b:surface.c view=a.b:list_view.d sum=a.b:field.e',
    ],
    [{ kind: 'list', surface: 'a.b:surface.c' }, 'list a.b:surface.c'],
    [{ kind: 'report', surface: 'a.b:surface.c' }, 'report a.b:surface.c'],
    [{ kind: 'create', surface: 'a.b:surface.c' }, 'create a.b:surface.c'],
    // CHAT-BLOCK-1: rows by their form, for our own people alone.
    [
      { kind: 'known', source: 'a.b:source.c', show: 'talk' },
      'known a.b:source.c as talk',
    ],
    // As packet OUTSIDE-1 spells them: its door signs a digest of each.
    [
      { kind: 'records', viewId: 'a.b:outside_view.c', as: 'cards' },
      'cards a.b:outside_view.c',
    ],
    // OUTSIDE-1-C6: likewise, and only before everyone.
    [{ kind: 'form', formId: 'a.b:outside_form.c' }, 'form a.b:outside_form.c'],
    [
      { kind: 'dates', formId: 'a.b:outside_form.c' },
      'dates a.b:outside_form.c',
    ],
    [
      { kind: 'basket', formId: 'a.b:outside_form.c' },
      'basket a.b:outside_form.c',
    ],
    [{ kind: 'late' }, 'late'],
    [
      {
        kind: 'try',
        question: 'a.b:question.c',
        says: { yes: 'Yes', no: 'No', unsure: 'Ask us' },
        most: 1,
      },
      'try a.b:question.c',
    ],
  ] as const;
  assert.deepEqual(
    samples.map(([{ kind }]) => kind).sort(),
    Object.keys(PAGE_PART_READERS).sort(),
  );
  const staff = staffPartSchema(CanonicalIdSchema);
  const outside = outsidePartSchema(CanonicalIdSchema);
  for (const [part, key] of samples) {
    const readers = PAGE_PART_READERS[part.kind] as readonly string[];
    // Late is read where a first page has it, and stands on no own page.
    assert.equal(
      staff.safeParse(part).success,
      readers.includes('staff') && part.kind !== 'late',
    );
    assert.equal(outside.safeParse(part).success, readers.includes('everyone'));
    assert.equal(
      readers.includes('customer'),
      readers.includes('everyone') && !('formId' in part),
    );
    if (key !== null) assert.equal(pagePartKey(part as never), key);
  }
});

test('outside-kinds-by-name: the kinds of the outside door, by hand', () => {
  const outside = outsidePartSchema(CanonicalIdSchema);
  // Written out here and not read from the table: one wrong yes opens nothing.
  const kinds = outside.options.map((one) => one.shape.kind.value);
  assert.deepEqual([...kinds].sort(), [
    'basket',
    'dates',
    'form',
    'page',
    'records',
    'words',
  ]);
  // The door signs a digest of the stored part: these are the bytes of each,
  // with nothing filled in and nothing trimmed but the ends of the words.
  for (const [given, stored] of [
    [
      { kind: 'words', text: '  # Pumps\n\n- one  two \n' },
      '{"kind":"words","text":"# Pumps\\n\\n- one  two"}',
    ],
    [
      { kind: 'page', pageId: 'a.b:outside_page.custom_c' },
      '{"kind":"page","pageId":"a.b:outside_page.custom_c"}',
    ],
    [
      { kind: 'records', viewId: 'a.b:outside_view.custom_c', as: 'table' },
      '{"kind":"records","viewId":"a.b:outside_view.custom_c","as":"table"}',
    ],
    [
      { kind: 'form', formId: 'a.b:outside_form.custom_c' },
      '{"kind":"form","formId":"a.b:outside_form.custom_c"}',
    ],
    [
      { kind: 'dates', formId: 'a.b:outside_form.custom_c' },
      '{"kind":"dates","formId":"a.b:outside_form.custom_c"}',
    ],
    [
      { kind: 'basket', formId: 'a.b:outside_form.custom_c' },
      '{"kind":"basket","formId":"a.b:outside_form.custom_c"}',
    ],
  ] as const)
    assert.equal(JSON.stringify(outside.parse(given)), stored);
  for (const more of [{ note: 'x' }, { label: 'x' }, { sum: 'a.b:field.c' }])
    assert.equal(
      outside.safeParse({
        kind: 'records',
        viewId: 'a.b:outside_view.c',
        as: 'cards',
        ...more,
      }).success,
      false,
    );
});

test('a stored first page with the older Late is read byte for byte', () => {
  const { firstPages } = firstPageSchemas(CanonicalIdSchema);
  const stored = [
    {
      schemaVersion: 'v6',
      roleKey: 'technician',
      parts: [{ kind: 'late' }, { kind: 'card', surface: 'a.b:surface.c' }],
    },
  ];
  assert.equal(
    JSON.stringify(firstPages.parse(stored)),
    JSON.stringify(stored),
  );
  const { ownPages } = ownPageSchemas(CanonicalIdSchema);
  const page = (parts: readonly unknown[]) => [
    { schemaVersion: 'v6', pageId: YARD, title: 'Y', roles: ['a'], parts },
  ];
  assert.ok(ownPages.safeParse(page([{ kind: 'words', text: 'x' }])).success);
  assert.equal(ownPages.safeParse(page([{ kind: 'late' }])).success, false);
});

test('the files of a page load each by itself', () => {
  // A ring through schemas.ts broke the drafting once without a type error.
  for (const file of [
    'canonical-model/src/page-parts',
    'canonical-model/src/own-page',
    'customization/src/page-form',
  ]) {
    const { status, stderr } = spawnSync(
      process.execPath,
      ['--import', 'tsx', '-e', `await import('./packages/${file}.ts')`],
      { encoding: 'utf8' },
    );
    assert.equal(status, 0, `${file}: ${stderr}`);
  }
});

test('the approver reads who sees it, where it stands and what is on it', () => {
  const plain = made();
  const chosen = made(yard);
  const [line] = firstPageSentences(plain, chosen);
  assert.match(
    line ?? '',
    /^“Yard” is a page for “Technician”, “Office”\. It stands in the menu, above the groups\. It opens first for “Technician”\. On it, in this order: 1\. Text: “# Today\nStart at the top\.”; 2\. Number of records: Jobs; 3\. List: Jobs; 4\. Button: new jobs\. .*gives nobody a right\.$/u,
  );
  const [changed] = firstPageSentences(
    chosen,
    made(
      yard,
      own({ page: YARD, title: 'Yard 2', parts: ['text 1', PART.jobs] }),
    ),
  );
  assert.match(changed ?? '', /^“Yard 2” .* Before: “Yard” is a page for/su);
  assert.match(
    firstPageSentences(chosen, plain)[0] ?? '',
    /The page “Yard” is taken off/u,
  );
  assert.deepEqual(firstPageSentences(chosen, chosen), []);
});

test('only a release with such a page carries it and asks for the new reader', () => {
  const plain = pageManifest(...BASE);
  const chosen = pageManifest(...BASE, yard);
  assert.ok(!('ownPages' in plain.payload));
  assert.equal(chosen.floor, OWN_PAGE_SURFACE_READER);
  assert.ok(OWN_PAGE_SURFACE_READER > FIRST_PAGE_SURFACE_READER);
  const { ownPages, ...rest } = chosen.payload;
  assert.equal((ownPages as unknown[]).length, 1);
  assert.equal(JSON.stringify(rest), JSON.stringify(plain.payload));
});

/** The scripted model answers these; what is scored is the design it leads to. */
const TALK: readonly {
  readonly ask: string;
  readonly before: readonly unknown[];
  readonly answer: Json;
  readonly score: (page: OwnPage) => boolean;
}[] = [
  {
    ask: 'Make the workshop a page to work from: how many jobs, the jobs, a new one',
    before: [],
    answer: yard,
    score: (page) =>
      page.title === 'Yard' && page.parts.some((one) => one.kind === 'list'),
  },
  {
    ask: 'Put the rounds on that page too, under the jobs',
    before: [yard],
    answer: own({
      page: YARD,
      parts: ['text 1', PART.jobs, PART.jobsList, PART.roundsList, PART.newJob],
    }),
    score: (page) =>
      page.parts[3]?.kind === 'list' &&
      page.parts[3].surface === surface(`${ROUND}_list`),
  },
  {
    ask: 'Call it Shop floor and let the office begin with it as well',
    before: [yard],
    answer: own({
      page: YARD,
      title: 'Shop floor',
      opensFirstFor: [TECHNICIAN, OFFICE],
      parts: yard.parts,
    }),
    score: (page) =>
      page.title === 'Shop floor' && page.opensFirstFor?.length === 2,
  },
  {
    ask: 'Take it out of the menu',
    before: [yard],
    answer: own({ page: YARD, menu: 'none', parts: yard.parts }),
    score: (page) => page.menu === undefined && page.roles.length === 2,
  },
];
for (const { ask, before, answer, score } of TALK)
  test(`the assistant, scripted: ${ask}`, async () => {
    const answers = [
      {
        name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['declareFirstPage'] },
      },
      { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: answer },
    ];
    let asked = 0;
    const result = await customization.draftPatchFromRequest(
      {
        modelId: 'scripted',
        next: () => {
          const one = answers[asked++];
          return Promise.resolve({
            text: one ? '' : 'no tool',
            toolCalls: one ? [{ id: `c${String(asked)}`, ...one }] : [],
          });
        },
      },
      ask,
      targetsOf(made(...before)),
      { maximumRepairs: 0 },
    );
    assert.ok(
      'status' in result && result.status === 'parsed',
      JSON.stringify(result).slice(0, 400),
    );
    assert.ok(score(only(made(...before, result.patch))));
  });

test('the form gives the same member, and shows a page as it stands', () => {
  const offers = customization.changeKindOffers(
    firstPageKind,
    targetsOf(made(yard)),
  );
  const labelled = (label: string) =>
    offers.find((one) => firstPageKind.builder.offerLabel!(one) === label);
  const form = {
    title: 'Rounds desk',
    [`roles:${OFFICE}`]: 'yes',
    menu: 'none',
    'texts:1': 'Start here.\r\nThen go on.',
    'parts:1': 'text 1',
    'parts:2': PART.roundsList,
  };
  assert.deepEqual(
    customization.changeKindFormInput(
      firstPageKind,
      labelled('New page'),
      form,
    ),
    own({
      title: 'Rounds desk',
      roles: [OFFICE],
      opensFirstFor: [],
      menu: 'none',
      texts: ['Start here.\nThen go on.'],
      parts: ['text 1', PART.roundsList],
    }),
  );
  const stands = labelled('“Yard”: change');
  const field = (name: string) =>
    firstPageKind.builder.fields!.find((one) => one.name === name)!;
  assert.equal(field('title').now!(stands), 'Yard');
  assert.equal(field('menu').now!(stands), 'top');
  assert.deepEqual(field('texts').chosen!(stands), yard.texts);
  assert.deepEqual(field('parts').chosen!(stands), yard.parts);
  // The form of a role's older first page asks for its parts alone.
  const role = offers.find((one) => (one as Json).roleKey === OFFICE);
  assert.deepEqual(
    firstPageKind.builder.fields!.flatMap((one) =>
      one.shown?.(role) === false ? [] : [one.name],
    ),
    ['parts'],
  );
  assert.deepEqual(
    customization.changeKindFormInput(firstPageKind, role, {
      'parts:1': PART.newRound,
    }),
    rolePage(OFFICE, PART.newRound),
  );
});
