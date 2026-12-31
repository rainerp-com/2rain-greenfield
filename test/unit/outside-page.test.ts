/**
 * OUTSIDE-1, slice 3: a page for people outside, made of parts, as the form,
 * the assistant, the approver and the compiler see it. The record types are
 * made up in the test; the code names none of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderChangeKindForm } from '../../apps/web/src/customize-screen.js';
import { outsideDocument } from '../../apps/web/src/outside-page.js';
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
import { pageManifest } from '../helpers/first-page-fixture.js';
import {
  jobsView,
  machinesView,
  onTheSite,
  viewIdOf,
} from '../helpers/outside-fixture.js';
import { shop } from '../helpers/role-reads-fixture.js';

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
              { label: 'Picture', text: 'Not shown to you', picture: null },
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
    cards.includes(
      '<span class="outside-picture">Not shown to you</span><h3>Loader</h3>',
    ),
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
        { label: 'Hours', text: 'Not shown to you' },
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
      `<thead><tr><th scope="col">${said}</th><th scope="col">Hours</th></tr></thead><tbody><tr><td>${said}</td><td>–</td></tr><tr><td>Second</td><td>Not shown to you</td></tr></tbody>`,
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
