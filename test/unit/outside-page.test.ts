/**
 * OUTSIDE-1, slice 3: a page for people outside, made of parts, as the form,
 * the assistant, the approver and the compiler see it. The record types are
 * made up in the test; the code names none of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EMPTIED,
  NOT_HERE,
  NOT_KEPT,
  notDonePage,
  SHORTLY,
  TOO_MANY,
  UNSURE,
} from '../../apps/api/src/site-pages.js';
import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import {
  displayFieldValue,
  outsideAnswerOf,
} from '../../apps/web/src/field-value-format.js';
import {
  outsideDocument,
  type OutsidePreview,
} from '../../apps/web/src/outside-page.js';
import {
  drawOutsidePage,
  OUTSIDE_STYLESHEET_HREF,
  outsideText,
  type OutsideAnswer,
  type OutsideShown,
  type OutsideValue,
} from '../../apps/web/src/outside-parts.js';
import {
  OUTSIDE_LANGUAGES,
  OUTSIDE_WORD_KEYS,
  OUTSIDE_WORDS,
} from '../../apps/web/src/outside-words.js';
import { staticAsset } from '../../apps/web/src/surface-assets.js';
import {
  normalizeApplicationPackage,
  outsidePageProblem,
  outsidePagesOf,
  outsideViewsOf,
} from '../../packages/canonical-model/src/index.js';
import type { OutsidePageOffer } from '../../packages/customization/src/change-kinds/declare-outside-page.js';
import { outsidePageKind } from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { outsidePageSentences } from '../../packages/customization/src/outside-page-words.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { overCompiled } from '../helpers/compiled-view.js';
import { pageManifest } from '../helpers/first-page-fixture.js';
import { outsideSeek } from '../../apps/web/src/outside-seek.js';
import { loadedBy } from '../helpers/loaded-by.js';
import {
  jobStage,
  jobsView,
  machinesView,
  onTheSite,
  viewIdOf,
} from '../helpers/outside-fixture.js';
import {
  entity,
  JOB,
  MACHINE,
  roleReadsRelease,
  shop,
} from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const made = (...changes: readonly unknown[]) => {
  const { authored, said } = shop(
    onTheSite,
    machinesView,
    jobsView,
    ...changes,
  );
  assert.equal(said, null);
  return authored as Json;
};
const refused = (...changes: readonly unknown[]) => {
  const { said } = shop(onTheSite, machinesView, jobsView, ...changes);
  assert.ok(said, 'it was accepted');
  return said;
};
const HELLO = '# What we rent\nAsk us for the days you need.';
const store = (now: Json) => ({
  kind: 'declareOutsidePage',
  audience: 'everyone',
  title: 'Our machines',
  opensFirst: 'yes',
  texts: [HELLO],
  parts: ['text 1', `cards ${viewIdOf(now, 'What we rent')}`],
});
const mine = (now: Json) => ({
  kind: 'declareOutsidePage',
  audience: 'customer',
  title: 'Your account',
  parts: [
    `table ${viewIdOf(now, 'Your jobs')}`,
    ...outsidePagesOf(now).map(({ pageId }) => `page ${pageId}`),
  ],
});
const pageId = (design: Json, title: string) =>
  outsidePagesOf(design).find((one) => one.title === title)!.pageId;
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );

test('a page keeps its parts in order, and leaves the same bytes when taken off', () => {
  const plain = made();
  const both = made(store, mine);
  assert.deepEqual(
    outsidePagesOf(both).map(({ address, audience, parts }) => [
      address,
      audience,
      parts.map((part) => part.kind),
    ]),
    [
      ['our-machines', 'everyone', ['words', 'records']],
      ['your-account', 'customer', ['records', 'page']],
    ],
  );
  const { outsidePages: _, ...rest } = both;
  void _;
  assert.equal(JSON.stringify(rest), JSON.stringify(plain));
  const off = made(store, (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    page: pageId(now, 'Our machines'),
    parts: [],
  }));
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('what a customer alone may see never stands on a page for everyone', () => {
  assert.match(
    refused((now: Json) => ({
      ...store(now),
      parts: ['text 1', `cards ${viewIdOf(now, 'Your jobs')}`],
    })),
    /Choose a listed part/u,
  );
  // Written straight into the design, the compiler's own question refuses it.
  const design = structuredClone(made(store));
  (outsidePagesOf(design)[0] as unknown as { parts: unknown[] }).parts = [
    { kind: 'records', viewId: viewIdOf(design, 'Your jobs'), as: 'cards' },
  ];
  assert.match(
    outsidePageProblem(design)!.rule,
    /is for everyone, and “Your jobs” only for the customer/u,
  );
});

test('a view or a page that stands on a page is taken off there first', () => {
  assert.match(
    refused(store, (now: Json) => ({
      ...machinesView,
      view: viewIdOf(now, 'What we rent'),
      title: undefined,
      onlyWhen: undefined,
      fields: [],
    })),
    /Take it off the page first/u,
  );
  assert.match(
    refused(store, mine, (now: Json) => ({
      kind: 'declareOutsidePage',
      audience: 'everyone',
      page: pageId(now, 'Our machines'),
      parts: [],
    })),
    /Take it off the page first/u,
  );
});

test('naming a page anew never takes it off', () => {
  const change = (more: Json) => (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    page: pageId(now, 'Our machines'),
    parts: [],
    ...more,
  });
  assert.match(
    refused(store, change({ title: 'For hire' })),
    /State everything “Our machines” should show/u,
  );
  assert.match(
    refused(
      (now: Json) => ({ ...store(now), opensFirst: undefined }),
      change({ opensFirst: 'yes' }),
    ),
    /State everything “Our machines” should show/u,
  );
  // The form sends the name that stands along; emptied, it takes the page off.
  assert.deepEqual(
    outsidePagesOf(made(store, change({ title: 'Our machines' }))),
    [],
  );
});

test('every text has a place, one page opens first, and an address stays', () => {
  assert.match(
    refused((now: Json) => ({ ...store(now), texts: [HELLO, 'Call us.'] })),
    /Text 2 stands nowhere/u,
  );
  assert.match(
    refused((now: Json) => ({ ...store(now), texts: [] })),
    /Text 1 is empty/u,
  );
  assert.match(
    refused(store, (now: Json) => ({ ...store(now), title: 'Another' })),
    /A visit can begin with one page/u,
  );
  assert.match(
    refused(store, store),
    /There is a page “Our machines” already/u,
  );
  const renamed = made(store, (now: Json) => ({
    ...store(now),
    page: pageId(now, 'Our machines'),
    title: 'For hire',
  }));
  assert.equal(outsidePagesOf(renamed)[0]!.address, 'our-machines');
  // Names without a Latin letter get an address each.
  const other = (title: string) => (now: Json) => ({
    ...store(now),
    title,
    opensFirst: undefined,
  });
  const greek = made(other('Μηχανές'), other('Αντλίες'));
  assert.equal(new Set(outsidePagesOf(greek).map((p) => p.address)).size, 2);
});

test('the approver reads every word of the page', () => {
  const plain = made();
  const said = outsidePageSentences(plain, made(store, mine)).join('\n');
  assert.match(
    said,
    /“Our machines” \(our-machines\) is for everyone, also people nobody knows; a visit begins with it/u,
  );
  assert.match(said, /Ask us for the days you need\./u);
  assert.match(said, /then “What we rent” as cards\./u);
  assert.match(
    said,
    /“Your jobs” as a table, then a button to “Our machines”/u,
  );
  assert.match(said, /No site or portal opens by it/u);
  assert.deepEqual(outsidePageSentences(plain, plain), []);
  // What is taken off is told whole as well.
  assert.match(
    outsidePageSentences(made(store), plain).join('\n'),
    /“Our machines” for people outside is taken off\. Before: .*Ask us for the days/su,
  );
});

test('the form starts from what stands, and proposes what the assistant does', async () => {
  const design = made(store);
  const targets = targetsOf(design);
  const offers = customization.changeKindOffers(
    outsidePageKind,
    targets,
  ) as readonly OutsidePageOffer[];
  const at = offers.findIndex((one) => one.now?.title === 'Our machines');
  const cards = `cards ${viewIdOf(design, 'What we rent')}`;
  assert.deepEqual(offers[at]!.now, {
    page: pageId(design, 'Our machines'),
    title: 'Our machines',
    texts: [HELLO],
    parts: ['text 1', cards],
    opensFirst: true,
  });
  const html = renderChangeKindForm(outsidePageKind, targets as never, at);
  assert.match(html, /<textarea name="texts:1"[^>]*># What we rent/u);
  assert.match(html, /<option value="text 1" selected>/u);
  assert.ok(
    html.includes(
      `href="/?outside=${encodeURIComponent(offers[at]!.now!.page)}"`,
    ),
  );
  const input = customization.changeKindFormInput(outsidePageKind, offers[at], {
    title: 'Our machines',
    opensFirst: 'yes',
    'texts:1': HELLO.replace('\n', '\r\n'),
    'texts:3': 'Call us on Monday.',
    'parts:1': cards,
    'parts:2': 'text 1',
    'parts:3': 'text 3',
  });
  assert.deepEqual(input, {
    ...store(design),
    page: offers[at]!.now!.page,
    texts: [HELLO, '', 'Call us on Monday.'],
    parts: [cards, 'text 1', 'text 3'],
  });
  const [built] = customization.changeKindMembers(
    outsidePageKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOutsidePage'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'outside-page',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Put the machines before the words on our site',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('a release carries the pages, and each view with what a reader needs', () => {
  const { payload } = pageManifest(onTheSite, machinesView, jobsView, store);
  assert.equal(outsidePagesOf(payload).length, 1);
  const jobs = outsideViewsOf(payload).find(
    (one) => one.title === 'Your jobs',
  ) as unknown as Json;
  assert.ok(jobs.queryId && jobs.listQueryId && jobs.stateFieldId);
  assert.equal((jobs.customer as Json).typeId, 'northstar.app:entity.party');
});

const PREVIEW = { note: 'Preview', choices: [], back: '/?customize' };
test('a page is drawn by the kind of each part, and every word is only a word', () => {
  const evil = '<script>alert(1)</script> "&';
  const html = outsideDocument(
    { title: evil },
    evil,
    [
      { kind: 'words', text: `Hello\n# ${evil}\n- ${evil}\n- two\n\n${evil}` },
      ...(['cards', 'table'] as const).map((as) => ({
        kind: 'records' as const,
        as,
        title: evil,
        more: true,
        records: [
          [
            { label: evil, text: evil },
            { label: 'Empty', text: null },
          ],
        ],
      })),
      { kind: 'page', title: evil, href: '/?outside="x' },
    ],
    { note: evil, choices: [], back: '/?customize' },
  );
  assert.ok(!/<script|style="|\son\w+=/iu.test(html));
  assert.equal(html.match(/<h1>/gu)?.length, 1);
  assert.match(html, /<ul><li>[^<]*<\/li><li>two<\/li><\/ul>/u);
  assert.equal(html.match(/data-outside-part="records"/gu)?.length, 2);
  // A card leaves an empty value out, a table keeps its place.
  assert.equal(html.match(/Empty/gu)?.length, 1);
  assert.match(html, /<td>–<\/td>/u);
  assert.equal(html.match(/There are more\. Ask us\./gu)?.length, 2);
  assert.match(html, /href="\/\?outside=&quot;x"/u);
});

test('what could not be read never looks as if there were nothing', () => {
  const page = (records: [] | 'unread' | 'whose') =>
    outsideDocument(
      { title: 'Ours' },
      'Us',
      [{ kind: 'records', as: 'cards', title: 'All', more: false, records }],
      PREVIEW,
    );
  assert.match(page([]), /There is nothing here at the moment/u);
  assert.match(page('unread'), /cannot be shown just now/u);
  assert.match(page('whose'), /Each customer sees their own here/u);
  // A page without a heading of its own is headed by its name.
  assert.match(page([]), /<h1>Ours<\/h1>/u);
});

test('a picture stands above the name, and an address is only an address', () => {
  const src = '/documents?mode=picture&link="x';
  const page = (as: 'cards' | 'table') =>
    outsideDocument(
      { title: 'Ours' },
      'Us',
      [
        {
          kind: 'records',
          as,
          title: 'All',
          more: false,
          records: [
            [
              { label: 'Name', text: 'Digger <b>' },
              { label: 'Picture', text: null, picture: src },
            ],
            [
              { label: 'Name', text: 'Loader' },
              { label: 'Picture', text: null, picture: null },
            ],
          ],
        },
      ],
      PREVIEW,
    );
  const image =
    '<img class="outside-picture" loading="lazy" alt="Digger &lt;b&gt;" src="/documents?mode=picture&amp;link=&quot;x">';
  const cards = page('cards');
  assert.ok(cards.includes(`<li>${image}<h3>Digger &lt;b&gt;</h3></li>`));
  assert.ok(
    cards.includes('<span class="outside-picture"></span><h3>Loader</h3>'),
  );
  assert.ok(page('table').includes(`<td>${image}</td>`));
});

test('a record alone is headed by its name, and its lines are a table', () => {
  const evil = '<img src=x> "&';
  const page = (
    lines: Extract<
      Parameters<typeof outsideDocument>[2][number],
      { kind: 'lines' }
    >['lines'],
    more = false,
    note?: string,
  ) =>
    outsideDocument(
      { title: evil },
      'Us',
      [
        {
          kind: 'record',
          values: [
            { label: 'Picture', text: null, picture: '/documents?link="x' },
            { label: 'Second', text: null, picture: null },
            { label: 'Name', text: evil },
            { label: evil, text: evil },
            { label: 'Empty', text: null },
          ],
        },
        { kind: 'lines', title: evil, lines, more, ...(note && { note }) },
      ],
      PREVIEW,
    );
  const said = '&lt;img src=x&gt; &quot;&amp;';
  const html = page(
    [
      [
        { label: evil, text: evil },
        { label: 'Hours', text: null },
      ],
      [
        { label: evil, text: 'Second' },
        { label: 'Hours', text: null, leftOut: true },
      ],
    ],
    true,
  );
  assert.ok(!/<script|style="|\son\w+=|<img src=x/iu.test(html));
  assert.ok(html.includes(`<h1>${said}</h1>`));
  assert.ok(html.includes('src="/documents?link=&quot;x"'));
  // The name is the heading and is not said twice.
  assert.ok(
    html.includes(
      `<dl><div><dt>${said}</dt><dd>${said}</dd></div><div><dt>Empty</dt><dd>–</dd></div></dl>`,
    ),
  );
  assert.ok(html.includes(`<h2>${said}</h2>`));
  assert.ok(
    html.includes(
      `<thead><tr><th scope="col">${said}</th><th scope="col">Hours</th></tr></thead><tbody><tr><td>${said}</td><td>–</td></tr><tr><td>Second</td><td></td></tr></tbody>`,
    ),
  );
  assert.match(html, /There are more\. Ask us\./u);
  // None is told as none, and what could not be read never is.
  assert.match(page([]), /There are no lines\./u);
  assert.doesNotMatch(page([]), /There are more|cannot be shown/u);
  // Where all were left out there are more, and it is not said that there are
  // none; staff read why beside them, a customer never.
  assert.doesNotMatch(page([], true), /There are no lines|For staff/u);
  assert.match(page([], true), /There are more\. Ask us\./u);
  assert.ok(page([], true, evil).includes(`For staff only: ${said}</aside>`));
  assert.match(page('unread'), /cannot be shown just now/u);
  assert.doesNotMatch(page('unread'), /no lines/u);
});

test('the name of a record leads to it, and an address is only an address', () => {
  const page = (as: 'cards' | 'table') =>
    outsideDocument(
      { title: 'Ours' },
      'Us',
      [
        {
          kind: 'records',
          as,
          title: 'All',
          more: false,
          records: [
            [
              { label: 'Picture', text: null, picture: '/documents?a' },
              { label: 'Name', text: 'Fence <b>', href: '/?record="1&b' },
              { label: 'Value', text: '80' },
            ],
            [
              { label: 'Picture', text: null, picture: null },
              { label: 'Name', text: null, href: '/?record=2' },
              { label: 'Value', text: '9' },
            ],
          ],
        },
      ],
      PREVIEW,
    );
  const link = '<a href="/?record=&quot;1&amp;b">Fence &lt;b&gt;</a>';
  assert.ok(page('cards').includes(`<h3>${link}</h3>`));
  assert.ok(
    page('cards').includes('<h3><a href="/?record=2">Without a name</a></h3>'),
  );
  assert.ok(page('table').includes(`<td>${link}</td><td>80</td>`));
  assert.ok(page('table').includes('<td><a href="/?record=2">–</a></td>'));
});

test('the part that draws the pages for people outside loads what is on this list and nothing else', () => {
  assert.deepEqual(loadedBy('apps/web/src/outside-parts.ts'), [
    'apps/web/src/design-tokens.ts',
    'apps/web/src/html.ts',
    'apps/web/src/look-attributes.ts',
    'apps/web/src/outside-parts.ts',
    'apps/web/src/outside-seek.ts',
    'apps/web/src/outside-words.ts',
    'apps/web/src/surface-assets.ts',
    'node:crypto',
    'node:fs',
    'node:module',
    'node:path',
    'node:zlib',
    'packages/canonical-model/src/brand-colour.ts',
    'packages/canonical-model/src/company-look.ts',
    'packages/canonical-model/src/linear-text.ts',
    'packages/canonical-model/src/money-text.ts',
    'zod',
  ]);
  // And the walk sees what the pages of staff load.
  assert.ok(
    loadedBy('apps/web/src/outside-page.ts').includes(
      'apps/web/src/surface-client.ts',
    ),
  );
});

/** The page as the public site will put it together: no band, no note. */
const site = (
  parts: readonly OutsideShown[],
  more: Partial<Parameters<typeof drawOutsidePage>[0]> = {},
) => {
  const drawn = drawOutsidePage({ title: '1', company: '2', parts, ...more });
  return {
    ...drawn,
    body: drawn.header + drawn.heading + drawn.sections.join(''),
  };
};
type Answer = OutsideAnswer & { readonly label: string };
/** A row of answers in words; what there is no word for keeps its place. */
const row = (answers: readonly Answer[]): OutsideValue[] =>
  answers.map(({ label, ...answer }) => {
    const text = outsideText(answer);
    return text === undefined
      ? { label, text: null, leftOut: true }
      : { label, text };
  });
/** The same answers in every place where records stand. */
const everywhere = (rows: readonly (readonly Answer[])[]) => {
  const said = rows.map(row);
  return {
    cards: site([
      { kind: 'records', as: 'cards', title: '3', more: false, records: said },
    ]).body,
    table: site([
      { kind: 'records', as: 'table', title: '3', more: false, records: said },
    ]).body,
    'one record': site([{ kind: 'record', values: said.at(-1)! }]).body,
    lines: site([{ kind: 'lines', title: '3', more: false, lines: said }]).body,
  };
};

test('every answer of the readers has its words, and what is not known has none', () => {
  for (const [answer, words] of [
    [{ kind: 'text', value: 'As typed 1.50' }, 'As typed 1.50'],
    [{ kind: 'address', value: '1 Test Street' }, '1 Test Street'],
    [{ kind: 'enum', value: 'Large' }, 'Large'],
    [{ kind: 'boolean', value: true }, 'Yes'],
    [{ kind: 'boolean', value: false }, 'No'],
    [{ kind: 'integer', value: '120' }, '120'],
    [{ kind: 'exactDecimal', value: '45.500' }, '45.5'],
    [{ kind: 'exactDecimal', value: '1250.5', unit: 'CAD' }, '1,250.50 CAD'],
    [{ kind: 'money', value: '9', unit: 'CAD' }, '9.00 CAD'],
    [{ kind: 'quantity', value: '12.0', unit: 'm2' }, '12 m2'],
    [{ kind: 'date', value: '2026-05-04' }, 'May 4, 2026'],
    // Midnight is a moment too: it is 17:00 of the day before in Edmonton.
    [
      { kind: 'dateTime', value: '2026-12-11T00:00:00+00:00' },
      'Dec 11, 2026, 12:00 AM UTC',
    ],
    [
      { kind: 'dateTime', value: '2026-05-04T09:30:00+00:00' },
      'May 4, 2026, 9:30 AM UTC',
    ],
    // The hour of the place where it was entered, on that day.
    [
      {
        kind: 'dateTime',
        value: '2026-12-11T00:00:00+00:00',
        local: '2026-12-10T17:00:00',
      },
      'Dec 10, 2026, 17:00',
    ],
    [
      {
        kind: 'dateTime',
        value: '2026-12-11T00:00:00+00:00',
        local: null,
      },
      undefined,
    ],
    // A text offered as a choice, by a code that nobody gave words to.
    [{ kind: 'text' }, undefined],
    [{ kind: 'time', value: '09:30:00' }, '09:30:00'],
    [{ kind: 'text', value: null }, null],
    [{ kind: 'enum', value: null }, null],
    [{ notAvailable: true }, 'Not available'],
    // No word: a choice or stage without one, a unit nobody named, a kind of
    // field that is new.
    [{ kind: 'enum' }, undefined],
    [{ kind: 'money', value: '9' }, undefined],
    [{ kind: 'money', value: '9', unit: null }, undefined],
    [{ kind: 'money', value: '9', unit: 'shop.north:unit.x' }, undefined],
    [
      { kind: 'exactDecimal', value: '9', unit: 'shop.north:unit.x' },
      undefined,
    ],
    [{ kind: 'quantity', value: '12' }, undefined],
    [{ kind: 'later', value: 'shop.north:gate' }, undefined],
  ] satisfies readonly (readonly [OutsideAnswer, string | null | undefined])[])
    // Node writes a narrow space before AM in some versions of its zone data.
    assert.equal(
      outsideText(answer)?.replaceAll('\u202f', ' '),
      words ?? undefined,
      JSON.stringify(answer),
    );
  assert.equal(outsideText({ kind: 'enum', value: null }), null);
});

test('a date with a time that a company made says the hour of its place, and a view can show it', async () => {
  const DUE = `northstar.app:field.${JOB}_due_back`;
  const own = {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity(JOB) },
    fieldId: DUE,
    label: 'Due back',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
  };
  const { compiled } = parseCompiledApplication(
    roleReadsRelease(own),
  ).application;
  await overCompiled(compiled as never, (view) => {
    const value = {
      schemaVersion: 'northstar.date-time-value/v1',
      instant: '2026-12-11T00:00:00.000Z',
      civil: '2026-12-10T17:00:00.000',
      offsetSeconds: -25_200,
      zone: 'America/Edmonton',
      tzdbVersion: '2026a',
      zoneSource: { kind: 'perRecordIana' },
    };
    const record = { values: { [DUE]: value } } as never;
    assert.match(
      displayFieldValue(view, record, DUE, value),
      /December 10, 2026, 17:00/u,
    );
    assert.deepEqual(outsideAnswerOf(view, record, DUE, value), {
      kind: 'dateTime',
      value: value.instant,
      local: value.civil,
    });
  });
  const { authored } = shop(own, (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'everyone',
    title: 'Due',
    stages: [jobStage(now, 'Done')],
    fields: [`northstar.app:field.${JOB}_name`, DUE],
  }));
  normalizeApplicationPackage(authored);
  // Nothing else of the view may be one: it says yes or no by no moment.
  const [view] = (authored as Json).outsideViews as Json[];
  view!.only = { fieldId: DUE, value: true };
  assert.throws(() => normalizeApplicationPackage(authored));
});

test('a choice, a stage and a unit that are not known are left out with their label wherever records stand', async () => {
  const { compiled } = parseCompiledApplication(
    roleReadsRelease(
      {
        kind: 'addField',
        entity: entity(MACHINE),
        field: { label: 'Finish', type: 'choice', options: ['Matt', 'Gloss'] },
      },
      {
        kind: 'addField',
        entity: entity(MACHINE),
        field: {
          label: 'Weight',
          type: 'quantity',
          unit: 'kg',
          scale: 1,
        },
      },
      {
        kind: 'addField',
        entity: entity(MACHINE),
        field: { label: 'Currency', type: 'currency', required: false },
      },
      {
        kind: 'addField',
        entity: entity(MACHINE),
        field: {
          label: 'Fee',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
      },
    ),
  ).application;
  await overCompiled(compiled as never, (view) => {
    const { payload } = view.projections.surface;
    const at = (local: string) => `northstar.app:field.${MACHINE}_${local}`;
    const CURRENCY = at('currency');
    const STAGE = `northstar.app:derived_state_field.machine.${JOB}`;
    const fields = ((payload as Json).surfaces as Json[]).flatMap(
      (one) => (one.fields ?? []) as { fieldId: string; options?: Json[] }[],
    );
    const known = (fieldId: string) => {
      const option = fields.find((one) => one.fieldId === fieldId)
        ?.options?.[0];
      assert.ok(option, fieldId);
      return option as { optionId: string; label: string };
    };
    const [choice, stage] = [known(at('finish')), known(STAGE)];
    const answers = (values: Record<string, string>): Answer[] =>
      (
        [
          ['Name', at('name')],
          ['Finish', at('finish')],
          ['Stage', STAGE],
          ['Fee', at('fee')],
          ['Weight', at('weight')],
        ] as const
      ).map(([label, fieldId]) => {
        const answer = outsideAnswerOf(
          view,
          { values } as never,
          fieldId,
          values[fieldId]!,
        );
        assert.ok(typeof answer !== 'string', fieldId);
        return { label, ...answer };
      });
    const like = {
      [at('name')]: 'Mixer',
      [at('finish')]: choice.optionId,
      [STAGE]: stage.optionId,
      [CURRENCY]: 'CAD',
      [at('fee')]: '7.5',
      [at('weight')]: '3.0',
    };
    const later = {
      ...like,
      [at('name')]: 'Lathe',
      [at('finish')]: `${choice.optionId}_of_later`,
      [STAGE]: `${stage.optionId}_of_later`,
      [CURRENCY]: 'q7x',
    };
    for (const [place, html] of Object.entries(everywhere([answers(like)])))
      for (const word of [choice.label, stage.label, '7.50 CAD', '3 kg'])
        assert.ok(html.includes(word), `${word} is not in ${place}`);
    for (const [place, html] of Object.entries(everywhere([answers(later)]))) {
      assert.doesNotMatch(
        html,
        /of_later|q7x|northstar|Unknown/u,
        `an ID or a code is shown in ${place}`,
      );
      assert.doesNotMatch(html, /Finish|Stage|Fee/u, `a label is in ${place}`);
      assert.match(html, /3 kg/u, place);
    }
    // In a table a value that is left out moves no other under a wrong heading,
    // whichever row lacks it, and an empty one is told apart from it.
    const both = everywhere([
      answers(later),
      answers(like),
      [{ label: 'Name', kind: 'text', value: 'Saw' }],
    ]);
    for (const html of [both.table, both.lines])
      assert.ok(
        html.includes(
          `<th scope="col">Name</th><th scope="col">Finish</th><th scope="col">Stage</th><th scope="col">Fee</th><th scope="col">Weight</th></tr></thead><tbody><tr><td>Lathe</td><td></td><td></td><td></td><td>3 kg</td></tr><tr><td>Mixer</td><td>${choice.label}</td><td>${stage.label}</td><td>7.50 CAD</td><td>3 kg</td></tr><tr><td>Saw</td><td></td><td></td><td></td><td></td></tr>`,
        ),
        html,
      );
  });
  // A type whose only field is such a choice still tells that there is one.
  for (const html of Object.values(
    everywhere([[{ label: 'Finish', kind: 'enum' }]]),
  ))
    assert.doesNotMatch(html, /Finish/u);
  assert.match(
    everywhere([[{ label: 'Finish', kind: 'enum' }]]).table,
    /<h3>Without a name<\/h3>/u,
  );
});

test('a value that is left out gives its place to no other: not the name of a record, and not a column of the same label', () => {
  const gone: Answer = { label: 'Size', kind: 'enum' };
  const size: Answer = { label: 'Size', kind: 'text', value: 'Tall' };
  const fee: Answer = { label: 'Fee', kind: 'money', value: '9', unit: 'CAD' };
  // The first is what a record is called: the price beside it never is.
  const { cards, table, 'one record': alone } = everywhere([[gone, fee]]);
  assert.match(
    cards,
    /<h3>Without a name<\/h3><dl><div><dt>Fee<\/dt><dd>9\.00 CAD<\/dd>/u,
  );
  assert.match(alone, /<dl><div><dt>Fee<\/dt><dd>9\.00 CAD<\/dd>/u);
  assert.ok(table.includes('<th scope="col">Fee</th></tr>'));
  // And it still leads to its lines.
  const led = { ...row([gone])[0]!, href: '/one' };
  for (const as of ['cards', 'table'] as const)
    assert.ok(
      site([
        {
          kind: 'records',
          as,
          title: '3',
          more: false,
          records: [
            [led, ...row([fee])],
            [{ label: 'Size', text: 'Tall', href: '/two' }, ...row([fee])],
          ],
        },
      ]).body.includes('<a href="/one">Without a name</a>'),
      as,
    );
  // Two of one label: the second stays under the second.
  assert.ok(
    everywhere([
      [gone, size],
      [size, size],
    ]).table.includes(
      '<tbody><tr><td></td><td>Tall</td></tr><tr><td>Tall</td><td>Tall</td></tr>',
    ),
  );
});

test('only the band for staff says that something is left out, and why', () => {
  const page = (leftOut: OutsidePreview['leftOut'] = []) =>
    outsideDocument({ title: 'T' }, 'Us', [], { ...PREVIEW, leftOut });
  const html = page([
    { why: 'Not shown outside', names: ['“Size <b>” in “All”', '“B” in “C”'] },
    { why: 'Not shown to you', names: ['“D” in “E”'] },
  ]);
  const band = html.slice(0, html.indexOf('</aside>'));
  assert.ok(
    band.includes(
      '<p data-outside-left-out>Not shown outside: “Size &lt;b&gt;” in “All”, “B” in “C”</p><p data-outside-left-out>Not shown to you: “D” in “E”</p>',
    ),
  );
  assert.ok(!html.slice(html.indexOf('</aside>')).includes('Not shown'));
  assert.doesNotMatch(page(), /data-outside-left-out/u);
});

test('the words of the platform stand in one list for each language, and none is missing', () => {
  assert.deepEqual(Object.keys(OUTSIDE_WORDS), [...OUTSIDE_LANGUAGES]);
  for (const language of OUTSIDE_LANGUAGES) {
    const words = { ...OUTSIDE_WORDS[language] };
    assert.deepEqual(Object.keys(words).sort(), [...OUTSIDE_WORD_KEYS].sort());
    for (const [key, word] of Object.entries(words))
      assert.ok(word.trim(), `${language} has no word for ${key}`);
    // A page whose company wrote only numbers has no other word of ours.
    const rows = [
      [
        { label: '4', text: null },
        { label: '5', text: outsideText({ notAvailable: true }, language)! },
        { label: '6', text: null, picture: '7' },
        {
          label: '8',
          text: outsideText({ kind: 'boolean', value: true }, language)!,
        },
        {
          label: '9',
          text: outsideText({ kind: 'boolean', value: false }, language)!,
        },
      ],
    ];
    const records = (as: 'cards' | 'table', shown: typeof rows | string) =>
      ({
        kind: 'records',
        as,
        title: '3',
        more: true,
        records: shown,
      }) as OutsideShown;
    const looked: OutsideShown = {
      ...(records('cards', rows) as Extract<OutsideShown, { kind: 'records' }>),
      seek: outsideSeek(
        1,
        {
          search: true,
          narrow: [
            { name: '4', label: '5', words: ['6'] },
            { name: '7', label: '8' },
          ],
        },
        { search: '9' },
        { address: '/1' },
        { on: true, changed: false, after: '2' },
      ),
    };
    const begun: OutsideShown = {
      ...looked,
      seek: { ...looked.seek!, changed: true },
    };
    const { attributes, body } = site(
      [
        begun,
        records('cards', rows),
        records('table', rows),
        records('cards', []),
        records('cards', 'unread'),
        records('cards', 'whose'),
        looked,
        { ...looked, records: [] },
        { ...records('table', rows), keep: ['4'] } as OutsideShown,
        { kind: 'record', values: rows[0]!, keep: null },
        {
          kind: 'basket',
          guest: true,
          again: false,
          days: 4,
          lines: [
            { values: rows[0]!, press: '4', many: 5 },
            { values: null, press: '4', many: 5 },
          ],
        },
        { kind: 'basket', guest: true, again: false, days: 4, lines: [] },
        { kind: 'basket', guest: false, again: true, days: 4, lines: [] },
        { kind: 'press', to: '/4', held: [['5', '6']] },
        { kind: 'press', to: '/4', held: [], says: 'forget' },
        { kind: 'lines', title: '3', lines: [], more: false },
        { kind: 'lines', title: '3', lines: 'unread', more: true },
        { kind: 'lines', title: '3', lines: rows, more: true },
      ],
      { language },
    );
    assert.equal(attributes, `lang="${language}"`);
    const read = [
      ...body.matchAll(/>([^<]+)</gu),
      ...body.matchAll(/ (?:alt|aria-label|title)="([^"]*)"/gu),
    ].map(([, text]) => text!);
    words.keptFor = words.keptFor.replace('{days}', '4');
    const ours = new Set<string>(Object.values(words));
    // A button says its own word and what it is of.
    const isOurs = (text: string) =>
      text.split(': ').every((one) => ours.has(one) || /^\d+$/u.test(one));
    assert.deepEqual(
      read.filter((text) => !isOurs(text)),
      [],
    );
    // And each of them is read somewhere, there or on a page of the site that
    // stands in memory.
    for (const page of [
      NOT_HERE,
      SHORTLY,
      TOO_MANY,
      EMPTIED,
      UNSURE,
      NOT_KEPT.full,
      NOT_KEPT.gone,
      notDonePage({ to: '/', held: [] }),
    ])
      read.push(/<h1>([^<]+)<\/h1>/u.exec(page)![1]!);
    assert.deepEqual(
      Object.values(words).filter((word) => !read.includes(word)),
      [],
    );
  }
});

test('the look the company declared is that of the page, and the preview follows it', () => {
  const look = {
    schemaVersion: 'v6',
    accent: 'own',
    brand: '#1F5FBF',
    ground: 'warm',
    corners: 'square',
    rows: 'compact',
    mode: 'dark',
  } as const;
  const { attributes, head } = site([], { look });
  assert.equal(
    attributes,
    'lang="en" data-accent="own" data-ground="warm" data-corners="square" data-density="compact" data-theme="dark"',
  );
  const brand = /href="(\/assets\/brand-1f5fbf-[^"]+)"/u.exec(head)?.[1];
  assert.ok(brand && staticAsset(brand));
  const preview = outsideDocument({ title: 'T', look }, 'Us', [], PREVIEW);
  assert.ok(preview.includes(`<html ${attributes}>`));
  assert.ok(preview.includes(brand));
  // Without one it is the standard look, as it was.
  assert.equal(site([]).attributes, 'lang="en"');
  assert.doesNotMatch(site([]).head, /brand-/u);
});

test('the page itself holds nothing of the preview: no band, script, form or style of it', () => {
  const { body, head } = site([
    { kind: 'words', text: '# Hello' },
    { kind: 'page', title: 'More', href: '/more' },
    // What staff read beside a part is not drawn by it.
    {
      kind: 'lines',
      title: 'Lines',
      lines: [],
      more: true,
      note: 'Only for staff',
    } as OutsideShown,
  ]);
  assert.doesNotMatch(
    body + head,
    /<script|<form|<button|preview|staff|noindex/iu,
  );
  const styles = String(staticAsset(OUTSIDE_STYLESHEET_HREF)!.body);
  assert.doesNotMatch(styles, /outside-preview|outside-beside/u);
});

test('the link to a record stands on the first column that is there', () => {
  const row = (name: OutsideValue, ...more: OutsideValue[]) => [
    { ...name, href: '/r/1' },
    ...more,
  ];
  const lost: OutsideValue = { label: 'Kind', text: null, leftOut: true };
  const photo: OutsideValue = { label: 'Photo', text: null, picture: '/p' };
  const drawn = (...records: OutsideValue[][]) =>
    site([{ kind: 'records', as: 'table', title: 'All', more: false, records }])
      .body;
  const cells = (html: string) =>
    [...html.matchAll(/<td>(.*?)<\/td>/gsu)].map(([, cell]) => cell!);
  // Left out in every row its column is gone, and the next one leads on, also
  // where that one is empty.
  const both = drawn(
    row(lost, { label: 'Name', text: 'Saw' }, { label: 'Rent', text: '9' }),
    row(lost, { label: 'Name', text: null }, { label: 'Rent', text: '7' }),
  );
  assert.doesNotMatch(both, /Kind/u);
  assert.deepEqual(cells(both), [
    '<a href="/r/1">Saw</a>',
    '9',
    '<a href="/r/1">–</a>',
    '7',
  ]);
  // Left out in one row alone it keeps its place and its link.
  const one = drawn(
    row(lost, { label: 'Name', text: 'Saw' }),
    row({ label: 'Kind', text: 'Large' }, { label: 'Name', text: 'Vise' }),
  );
  assert.deepEqual(cells(one), [
    '<a href="/r/1">Without a name</a>',
    'Saw',
    '<a href="/r/1">Large</a>',
    'Vise',
  ]);
  // Never lost: with nothing but a picture beside it the record is a card.
  assert.match(
    drawn([photo, { ...lost, href: '/r/1' }]),
    /<h3><a href="\/r\/1">Without a name<\/a><\/h3>/u,
  );
});

test('a picture is named by its record, also by one without a name', () => {
  for (const [name, alt] of [
    ['Crane', 'Crane'],
    [null, 'Without a name'],
  ] as const) {
    const values = [
      { label: 'Picture', text: null, picture: '/p' },
      { label: 'Name', text: name },
    ];
    for (const part of [
      { kind: 'record', values },
      ...(['cards', 'table'] as const).map((as) => ({
        kind: 'records' as const,
        as,
        title: 'All',
        more: false,
        records: [values],
      })),
    ] satisfies OutsideShown[])
      assert.ok(site([part]).body.includes(` alt="${alt}" `), part.kind);
  }
});
