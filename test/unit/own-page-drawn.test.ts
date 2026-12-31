/**
 * PAGES-1: a list at a place of a page, and an answer to a frame of ours, as
 * text: what is changed, and that nothing else is.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AI_CHAT_FORMS } from '../../packages/canonical-model/src/ai-chats-source.js';
import { DEFAULT_SIDE_PLACE } from '../../packages/canonical-model/src/side-place-defaults.js';
import { servedBy, withSidePlace } from '../../apps/web/src/side-place.js';
import { OWN_PAGE_SCRIPT } from '../../apps/web/src/own-page-client.js';
import {
  asksInOurFrame,
  atPlace,
  drawAs,
  drawnAs,
  frameSources,
  inOurFrame,
  pageWords,
  awayFromFrame,
  barsWords,
  placeOf,
  whyBarsStandApart,
} from '../../apps/web/src/own-page.js';

const at = (html: string) =>
  atPlace(html, {
    place: 'p1',
    address: '/?surface=a&company=c',
    surfaceId: 'a',
    reads: new Set(['surface', 'company', 'q', 'view']),
    opens: (link) =>
      link.get('surface') === 'r' ? `/?${link.toString()}&company=c` : null,
  });

test('every name inside a list is its own, and each still finds the other', () => {
  assert.equal(
    at(
      '<form method="post" id="bulk-a" class="bar"></form><input form="bulk-a" id="t" value="id=&quot;x&quot;"><label for="t" aria-describedby="t u">T</label><a href="#t">to</a>',
    ),
    '<form method="post" id="bulk-a-p1" class="bar" action="/?surface=a&amp;company=c"></form><input form="bulk-a-p1" id="t-p1" value="id=&quot;x&quot;"><label for="t-p1" aria-describedby="t-p1 u-p1">T</label><a href="#t-p1">to</a>',
  );
});

test('text that looks like a tag or a name is left as it is', () => {
  for (const same of [
    '<p>a &lt;form id=&quot;x&quot;&gt; b</p>',
    '<td data-x="a > b" title="it\'s">1 &lt; 2</td>',
    '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>',
    '<input type="checkbox" checked>',
    '',
  ])
    assert.equal(at(same), same);
});

test('a link says what it is to the page, and its address stays', () => {
  assert.match(
    at('<a href="/?surface=a&amp;q=x">1</a>'),
    / data-own-reads=""/u,
  );
  assert.match(
    at('<a href="/?surface=r&amp;record=1">1</a>'),
    /^<a href="\/\?surface=r&amp;record=1" data-own-open="\/\?surface=r&amp;record=1&amp;company=c">/u,
  );
  // Something else of the same list is no way to read it.
  for (const href of [
    '/?surface=a&amp;export=csv',
    '/?importFile=a&amp;surface=a',
    '/?surface=z',
    'https://elsewhere.test/',
  ])
    assert.equal(at(`<a href="${href}">1</a>`), `<a href="${href}">1</a>`);
  assert.equal(at('<h1 class="t">A</h1>'), '<h2 class="t">A</h2>');
});

test('the place is the part’s and not its number', () => {
  assert.equal(placeOf('list a'), placeOf('list a'));
  assert.notEqual(placeOf('list a'), placeOf('list a view=b'));
});

test('an answer to a frame: what leads elsewhere leaves it, with our script', () => {
  const html = inOurFrame(
    '<!doctype html><html lang="en"><body><a href="/?surface=a">1</a><a href="#x">2</a><a href="https://id.test/yes">3</a><a href="/documents?x" target="_blank">4</a><form method="post" action="https://id.test/"></form><form method="post"></form></body></html>',
  );
  assert.match(html, /<html lang="en" data-own-frame="">/u);
  assert.equal(html.match(/target="_top"/gu)?.length, 2);
  assert.match(html, /<a href="https:\/\/id\.test\/yes" target="_top">/u);
  assert.match(html, /<script>\(\(\) => \{[\s\S]*<\/script><\/body>/u);
  assert.equal(inOurFrame(''), '');
});

test('only a frame of our own site is one', () => {
  const both = { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' };
  assert.equal(asksInOurFrame(both), true);
  for (const headers of [
    {},
    { ...both, 'sec-fetch-site': 'cross-site' },
    { ...both, 'sec-fetch-site': 'same-site' },
    { ...both, 'sec-fetch-dest': 'document' },
    { 'sec-fetch-dest': 'iframe' },
    { ...both, 'sec-fetch-site': ['same-origin', 'cross-site'] },
  ])
    assert.equal(asksInOurFrame(headers), false, JSON.stringify(headers));
});

test('a bar filters a list that can show what it counted, and says why not', () => {
  const why = (
    body: object = {},
    list: object = {},
    columns: readonly object[] = [],
  ) =>
    whyBarsStandApart(
      {
        columns,
        revision: {
          body: {
            source: { grain: 'record' },
            dimensions: [{ kind: 'direct', fieldId: 'a:stage' }],
            ...body,
          },
        },
      } as never,
      { sameRecords: true, fields: new Set(['a:stage']), ...list },
    );
  assert.equal(why(), null);
  const direct = { kind: 'direct', fieldId: 'a:stage' };
  for (const [said, words] of [
    [why({ source: { grain: 'line' } }), /count lines/u],
    [why({}, { sameRecords: false }), /do not hold the same records/u],
    [why({ voidPapers: { fieldId: 'a:paper' } }), /leave void papers out/u],
    [why({}, {}, [{ currency: { kind: 'stored' } }]), /one currency/u],
    [why({}, { fields: new Set() }), /cannot be kept/u],
    [why({ dimensions: [{ ...direct, via: ['a:of'] }] }), /cannot be kept/u],
    [why({ dimensions: [{ ...direct, kind: 'calendar' }] }), /cannot be kept/u],
    [why({ dimensions: [direct, { ...direct, fieldId: 'a:b' }] }), /cannot/u],
    [why({ columns: direct }), /cannot be kept/u],
  ] as const)
    assert.match(said ?? 'it filters', words);
  // Void has a bar of its own where the bars go by it.
  assert.equal(why({ voidPapers: { fieldId: 'a:stage' } }), null);
  assert.equal(why({}, {}, [{ currency: { kind: 'fixed' } }]), null);
  // Said where a list of these records stands and none is filtered.
  assert.equal(barsWords([]), null);
  assert.equal(barsWords([undefined]), null);
  assert.equal(barsWords(['x', null]), null);
  assert.equal(
    barsWords([undefined, 'x']),
    'A bar does not filter the list on this page, because x.',
  );
});

test('an address that leaves a frame stays on our own site', () => {
  const { html } = awayFromFrame('//elsewhere.test/?a=1');
  assert.match(html, /data-own-away="\/elsewhere\.test\/\?a=1"/u);
  assert.match(html, /href="\/elsewhere/u);
});

test('the sources of frames stand in one directive', () => {
  assert.equal(frameSources([]), '');
  assert.equal(
    frameSources(['https://maps.test', "'self'", "'self'"]),
    "; frame-src https://maps.test 'self'",
  );
});

test('words are words, whatever stands in them', () => {
  assert.equal(
    pageWords('# A <b>\r\nfirst\nsecond\n- one\n- two\nend\n\n# B'),
    '<h2>A &lt;b&gt;</h2><p>first<br>second</p><ul><li>one</li><li>two</li></ul><p>end</p><h2>B</h2>',
  );
});

test('the assistant is put on a page of the company’s own as on any other', () => {
  const html = `<html><body><script>${OWN_PAGE_SCRIPT}</script></body></html>`;
  const side = {
    place: DEFAULT_SIDE_PLACE,
    served: servedBy([
      {
        name: 'one',
        forms: AI_CHAT_FORMS,
        handle: () => Promise.resolve(false),
      },
    ]),
  };
  const mounted = withSidePlace({ statusCode: 200, html }, side);
  assert.match(mounted.html, /<aside id="side-place"/u);
  assert.equal(withSidePlace(mounted, side), mounted, 'it is put there twice');
});

test('how a page is asked for is known inside the asking alone', async () => {
  assert.equal(drawnAs(), undefined);
  await drawAs('piece', async () => {
    await Promise.resolve();
    assert.equal(drawnAs(), 'piece');
  });
  assert.equal(drawnAs(), undefined);
});
