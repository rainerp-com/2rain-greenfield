/**
 * OUTSIDE-1 with PAGES-1: a page for people outside takes its parts from the
 * one list of parts. Owners sign digests of what is stored, so what is written
 * here by hand, the bytes and the digests, was taken on 9ad58de98c, before the
 * parts moved: nothing in this file is measured by the shared list itself.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { outsideNoteOf } from '../../packages/canonical-model/src/outside-door.js';
import { outsidePageSchemas } from '../../packages/canonical-model/src/outside-page-schema.js';
import { ownPageSchemas } from '../../packages/canonical-model/src/own-page.js';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/schemas.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import type { FirstPageOffer } from '../../packages/customization/src/change-kinds/declare-first-page.js';
import type { OutsidePageOffer } from '../../packages/customization/src/change-kinds/declare-outside-page.js';
import { DESIGN } from '../helpers/outside-door-world.js';
import { shop } from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const { outsidePages } = outsidePageSchemas(CanonicalIdSchema);
const { ownPages } = ownPageSchemas(CanonicalIdSchema);
const page = (name: string, parts: readonly unknown[], more: Json = {}) => ({
  schemaVersion: 'v6',
  pageId: `made.up:outside_page.${name}`,
  address: name,
  title: name,
  audience: 'everyone',
  ...more,
  parts,
});
const words = (text: string) => ({ kind: 'words', text });

test('the three kinds are stored and signed as before they moved', () => {
  const stored = outsidePages.parse([
    page(
      'b',
      [
        { kind: 'records', viewId: 'made.up:outside_view.own', as: 'table' },
        { kind: 'page', pageId: 'made.up:outside_page.a' },
      ],
      { title: ' Second ', audience: 'customer' },
    ),
    page(
      'a',
      [
        words('  # Größe\n- “one”\n- two & <three>  '),
        { kind: 'records', viewId: 'made.up:outside_view.all', as: 'cards' },
        { kind: 'records', viewId: 'made.up:outside_view.all', as: 'table' },
        words('again'),
        words('again'),
        { kind: 'page', pageId: 'made.up:outside_page.b' },
      ],
      { title: 'First', opensFirst: true },
    ),
  ]);
  assert.equal(
    JSON.stringify(stored),
    '[{"schemaVersion":"v6","pageId":"made.up:outside_page.b","address":"b","title":"Second","audience":"customer","parts":[{"kind":"records","viewId":"made.up:outside_view.own","as":"table"},{"kind":"page","pageId":"made.up:outside_page.a"}]},{"schemaVersion":"v6","pageId":"made.up:outside_page.a","address":"a","title":"First","audience":"everyone","opensFirst":true,"parts":[{"kind":"words","text":"# Größe\\n- “one”\\n- two & <three>"},{"kind":"records","viewId":"made.up:outside_view.all","as":"cards"},{"kind":"records","viewId":"made.up:outside_view.all","as":"table"},{"kind":"words","text":"again"},{"kind":"words","text":"again"},{"kind":"page","pageId":"made.up:outside_page.b"}]}]',
  );
  const note = outsideNoteOf({ outsidePages: stored }, new Map());
  const signed = (audience: 'everyone' | 'customer') =>
    Object.entries(note[audience]).map(([key, { digest }]) => [key, digest]);
  const a = 'page made.up:outside_page.a';
  const b = 'page made.up:outside_page.b';
  assert.deepEqual(signed('everyone'), [
    [a, '75353b258e1c6e15dcbc1eb68183a96672232ebb5ca1ce5c5c92ca921ddf229d'],
    [
      `${a} words 5172dc03e4e3c152b6295cc24c270f26f3321c27b6d2b751612b84d366381400`,
      '5172dc03e4e3c152b6295cc24c270f26f3321c27b6d2b751612b84d366381400',
    ],
    [
      `${a} cards made.up:outside_view.all`,
      '7a57da1b0ebfdd22aa3d1ab0912dfdbd537e292392b2a8a8ba854ee92484ebad',
    ],
    [
      `${a} table made.up:outside_view.all`,
      'e3358eaa1469e6f29ea6dbd6392102b603f2e52d7e596efb1bd146ad361a3d3d',
    ],
    [
      `${a} words 617d19016a5d7bacdd82645115b8a5484ab656f47614a0dfdffdef63990a879d`,
      '617d19016a5d7bacdd82645115b8a5484ab656f47614a0dfdffdef63990a879d',
    ],
    [
      `${a} ${b}`,
      'd6df8176cb60b8cc0e78cbb27a9a33f23de2b9eab4d15ca0ae25b8ea5eb318f7',
    ],
  ]);
  assert.deepEqual(signed('customer'), [
    [b, '71df580720ebffe1bf99ee481ef823def35f92b9289ea00cf3fad222b9a5e1b6'],
    [
      `${b} table made.up:outside_view.own`,
      '57f8ae3416e986ebbb30bd0503bd6cd467782c64dacc4beeaf7d066b4b508122',
    ],
    [
      `${b} ${a}`,
      'f40e50527e5591888ca230fd1d547e8d2114aa7114e6e075d7f7bf70c99d43d8',
    ],
  ]);
});

test('Customize writes the pages it wrote before the parts moved', () => {
  assert.equal(
    JSON.stringify(DESIGN.outsidePages),
    '[{"schemaVersion":"v6","pageId":"northstar.app:outside_page.custom_our_machines","address":"our-machines","title":"Our machines","audience":"everyone","opensFirst":true,"parts":[{"kind":"words","text":"# Machines for a day"},{"kind":"records","viewId":"northstar.app:outside_view.custom_machines_everyone_what_we_rent","as":"cards"}]},{"schemaVersion":"v6","pageId":"northstar.app:outside_page.custom_your_account","address":"your-account","title":"Your account","audience":"customer","parts":[{"kind":"records","viewId":"northstar.app:outside_view.custom_jobs_customer_your_jobs","as":"table"}]}]',
  );
  const { everyone } = outsideNoteOf(DESIGN, new Map());
  const first = 'page northstar.app:outside_page.custom_our_machines';
  assert.equal(
    everyone[first]!.digest,
    'e960521c827a803294176bc985e8552dcd14e8f04829e3c5222caf2770a5656c',
  );
  assert.equal(
    everyone[
      `${first} cards northstar.app:outside_view.custom_machines_everyone_what_we_rent`
    ]!.digest,
    '07ad53b598e0d26c8f0ad4cb731bf118d0242da84708e4c1e975645798e84dee',
  );
});

const LIST = 'made.up:surface.list';
const OF_STAFF = [
  { kind: 'card', surface: LIST },
  { kind: 'list', surface: LIST },
  { kind: 'report', surface: LIST },
  { kind: 'create', surface: LIST },
];
const own = (parts: readonly unknown[]) => [
  {
    schemaVersion: 'v6',
    pageId: 'made.up:page.a',
    title: 'Counter',
    roles: ['office'],
    parts,
  },
];

test('a page for outside takes no kind of staff, and a page of staff none of outside', () => {
  const records = {
    kind: 'records',
    viewId: 'made.up:outside_view.all',
    as: 'cards',
  };
  for (const audience of ['everyone', 'customer'])
    for (const part of [...OF_STAFF, { kind: 'late' }])
      assert.equal(
        outsidePages.safeParse([page('a', [part], { audience })]).success,
        false,
        `${audience} ${part.kind}`,
      );
  assert.ok(outsidePages.safeParse([page('a', [records])]).success);
  for (const part of OF_STAFF)
    assert.ok(ownPages.safeParse(own([part])).success, part.kind);
  for (const part of [records, { kind: 'late' }])
    assert.equal(ownPages.safeParse(own([part])).success, false, part.kind);
});

test('a page for outside keeps its own limits', () => {
  const fits = (pages: readonly unknown[]) =>
    outsidePages.safeParse(pages).success;
  const many = (count: number) =>
    Array.from({ length: count }, (_, at) =>
      page(`p${String(at)}`, [words('x')]),
    );
  const parts = (count: number) =>
    Array.from({ length: count }, () => words('x'));
  assert.deepEqual([fits(many(32)), fits(many(33))], [true, false]);
  assert.deepEqual(
    [fits([page('a', parts(16))]), fits([page('a', parts(17))])],
    [true, false],
  );
  assert.deepEqual(
    [4_000, 4_001].map((of) => fits([page('a', [words('x'.repeat(of))])])),
    [true, false],
  );
});

test('a button leads only to a page of its own side, and staff keep their limits', () => {
  const pages: Parameters<typeof shop> = [
    (now: Json) => ({
      kind: 'declareFirstPage',
      title: 'Counter',
      roles: [String((now.staffRoles as Json[])[0]!.roleKey)],
      texts: ['Good day'],
      parts: ['text 1'],
    }),
    {
      kind: 'declareOutsidePage',
      audience: 'everyone',
      title: 'Ask us',
      texts: ['Call us'],
      parts: ['text 1'],
    },
  ];
  const { authored, said } = shop(...pages);
  assert.equal(said, null);
  const { outsidePageOffers, firstPageOffers } = customizationTargets(
    normalizeApplicationPackage(structuredClone(authored) as never) as never,
  ) as unknown as {
    readonly outsidePageOffers: readonly OutsidePageOffer[];
    readonly firstPageOffers: readonly FirstPageOffer[];
  };
  const buttons = (
    offers: readonly { readonly parts: readonly { value: string }[] }[],
  ) =>
    new Set(
      offers.flatMap(({ parts }) =>
        parts
          .map(({ value }) => value)
          .filter((one) => one.startsWith('page ')),
      ),
    );
  const counter = String((authored.ownPages as Json[])[0]!.pageId);
  const askUs = String((authored.outsidePages as Json[])[0]!.pageId);
  assert.deepEqual([...buttons(outsidePageOffers)], [`page ${askUs}`]);
  assert.deepEqual([...buttons(firstPageOffers)], [`page ${counter}`]);
  // The other side's page, named all the same, is no part here.
  for (const [change, page_] of [
    [{ kind: 'declareOutsidePage', audience: 'everyone' }, counter],
    [{ kind: 'declareFirstPage', roles: ['x'] }, askUs],
  ] as const) {
    const roles = [String((authored.staffRoles as Json[])[0]!.roleKey)];
    const tried = shop(...pages, () => ({
      ...change,
      ...('roles' in change && { roles }),
      title: 'Third',
      parts: [`page ${page_}`],
    }));
    assert.match(String(tried.said), /Choose a listed part/u);
  }
  const texts = (offer: { readonly parts: readonly { value: string }[] }) =>
    offer.parts.filter(({ value }) => value.startsWith('text ')).length;
  assert.deepEqual(
    outsidePageOffers.map(texts),
    outsidePageOffers.map(() => 8),
  );
});
