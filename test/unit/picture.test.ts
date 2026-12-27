/**
 * CODE-SCREEN-1: what a company's own drawing may be made of. Each threat of
 * the packet's record has a planted example here; the walls of the sandbox are
 * in `test/unit/drawing-block.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PICTURE_LIMITS,
  pictureProblem,
  pictureValueAllowed,
  writePicture,
  type Picture,
  type PictureNode,
} from '../../packages/canonical-model/src/picture.js';

const ROWS = new Set(['m-1', 'm-2']);
const page = (...children: PictureNode[]) => {
  const picture: Picture = { children };
  assert.equal(pictureProblem(picture), null);
  return writePicture(picture, ROWS, (id) => `/?record=${id}&surface=x`);
};

test('a drawing is written by the platform: tags, styles as classes, and a link by its record', () => {
  const drawn = page({
    tag: 'svg',
    attributes: { viewBox: '0 0 10 10' },
    children: [
      {
        tag: 'a',
        record: 'm-1',
        children: [
          { tag: 'rect', attributes: { width: '4', height: '4' } },
          { tag: 'text', style: { fill: '#123' }, children: ['Loader 1'] },
        ],
      },
    ],
  });
  assert.equal(
    drawn.html,
    '<svg viewBox="0 0 10 10"><a href="/?record=m-1&amp;surface=x" target="_top"><rect width="4" height="4"></rect><text class="s0">Loader 1</text></a></svg>',
  );
  assert.equal(drawn.css, '.s0{fill:#123}');
  assert.deepEqual(drawn.links, ['m-1']);
  assert.deepEqual(drawn.dropped, []);
});

test("a customer's name never becomes markup", () => {
  const name =
    '</text></svg><script src="https://out.example/x.js"></script><img src=x onerror=alert(1)>"\'&';
  const drawn = page(
    { tag: 'div', attributes: { title: name }, children: [name] },
    { tag: 'svg', children: [{ tag: 'title', children: [name] }] },
  );
  assert.doesNotMatch(drawn.html, /<script|<img|<\/text>/u);
  assert.doesNotMatch(
    drawn.html.replace(/&quot;|&#39;/gu, ''),
    /title="[^"]*'/u,
  );
  // Its texts are what was given, whole.
  assert.deepEqual(drawn.texts, [name, name, name]);
});

test('no tag that loads, asks, runs or frames is on the list', () => {
  for (const tag of [
    'script',
    'style',
    'link',
    'meta',
    'base',
    'iframe',
    'frame',
    'object',
    'embed',
    'img',
    'image',
    'picture',
    'video',
    'audio',
    'source',
    'track',
    'form',
    'input',
    'button',
    'textarea',
    'select',
    'use',
    'foreignObject',
    'animate',
    'set',
    'filter',
    'feImage',
    'pattern',
    'template',
    'slot',
    'dialog',
    'marquee',
    'body',
    'html',
    'SCRIPT',
    'div onclick=x',
  ]) {
    for (const drawn of [
      page({ tag, children: ['inside'] }),
      page({ tag: 'svg', children: [{ tag, children: ['inside'] }] }),
    ]) {
      assert.doesNotMatch(drawn.html, /inside/u, tag);
      assert.equal(drawn.dropped.length, 1, tag);
    }
  }
  // HTML inside a drawing of lines would be thrown out of it by the browser.
  assert.equal(
    page({ tag: 'svg', children: [{ tag: 'div', children: ['x'] }] }).html,
    '<svg></svg>',
  );
});

test('no attribute that acts, loads or names an address is written', () => {
  for (const name of [
    'href',
    'xlink:href',
    'src',
    'srcset',
    'onclick',
    'onload',
    'style',
    'class',
    'id',
    'name',
    'target',
    'ping',
    'action',
    'formaction',
    'srcdoc',
    'data-x',
    'x onclick',
    'constructor',
    '__proto__x',
    'tabindex',
    'contenteditable',
    'accesskey',
  ]) {
    const attributes = { [name]: 'https://out.example/?q=1' };
    const drawn = page(
      { tag: 'div', attributes },
      { tag: 'a', record: 'm-1', attributes },
    );
    assert.doesNotMatch(drawn.html, /out\.example/u, name);
    assert.ok(drawn.dropped.length > 0, name);
  }
  // A listed one holds only what it may hold.
  assert.match(
    page({
      tag: 'svg',
      children: [{ tag: 'rect', attributes: { fill: 'url(#a)' } }],
    }).dropped.join(),
    /fill/u,
  );
});

test('a link is a record of the rows it was given, and never an address', () => {
  for (const record of [
    'm-3',
    'https://out.example/',
    'javascript:alert(1)',
    '//out.example',
    '',
    'm-1 ',
  ]) {
    const drawn = page({ tag: 'a', record, children: ['open'] });
    assert.equal(drawn.html, '<span>open</span>', record);
    assert.deepEqual(drawn.links, []);
    assert.deepEqual(drawn.dropped, [
      'a link to a record that is not in the rows',
    ]);
  }
  assert.deepEqual(
    page({
      tag: 'a',
      record: 'm-1',
      children: [{ tag: 'a', record: 'm-2', children: ['in'] }],
    }).dropped,
    ['a link inside a link'],
  );
});

test('a style cannot load, end its own declaration or name anything outside', () => {
  for (const value of [
    'url(https://out.example/a.png)',
    'URL(//out.example)',
    'u\\72l(//out.example)',
    'url (x)',
    'image-set("https://out.example/a.png" 1x)',
    'image(x)',
    'src(x)',
    'attr(title)',
    'element(x)',
    'cross-fade(x, y)',
    'paint(x)',
    'env(x)',
    'expression(x)',
    'var(--a, url(x))',
    'red;background:blue',
    'red}body{color:red',
    '"x"',
    "'x'",
    '/* x */',
    'red !important',
    '@import x',
    'calc((1px)',
    'calc(1px))',
    '(1px)',
    'a:b',
    '<x>',
    '',
  ])
    assert.equal(pictureValueAllowed(value), false, value);
  for (const value of [
    '#0a7',
    'rgb(1 2 3 / 50%)',
    'calc(100% - (2 * 1rem))',
    'linear-gradient(90deg, #fff, var(--free))',
    'repeat(auto-fit, minmax(8rem, 1fr))',
    'color 0.2s cubic-bezier(0.1, 0.2, 0.3, 1)',
    '1px solid',
    'translateX(4px)',
  ])
    assert.equal(pictureValueAllowed(value), true, value);
  const drawn = page({
    tag: 'div',
    style: {
      behavior: 'x',
      '-moz-binding': 'x',
      content: 'x',
      cursor: 'pointer',
      'background-image': 'url(x)',
      '--x;color': 'red',
      color: 'red',
    },
  });
  assert.equal(drawn.css, '.s0{color:red}');
  assert.equal(drawn.dropped.length, 6);
});

test('a rule counts for a class, on hover, in the dark, on a phone, a wall and paper, and wins over the part', () => {
  const picture: Picture = {
    children: [{ tag: 'p', class: 'free', style: { color: 'red' } }],
    rules: [
      { class: 'free', style: { color: 'green' } },
      { class: 'free', when: 'hover', style: { color: 'blue' } },
      { class: 'free', when: 'dark', style: { color: 'white' } },
      { class: 'free,body', style: { color: 'pink' } },
      { class: 'free', when: 'print', style: { color: 'url(x)' } },
    ],
  };
  const { css, html, dropped } = writePicture(picture, ROWS, () => '');
  assert.equal(html, '<p class="s0 u-free"></p>');
  assert.equal(
    css,
    [
      '.s0{color:red}',
      '.u-free{color:green}',
      '.u-free:hover,.u-free:focus-visible{color:blue}',
      '@media (prefers-color-scheme: dark){.u-free{color:white}}',
    ].join('\n'),
  );
  assert.equal(dropped.length, 2);
});

test('more than a drawing may be is refused whole, in words; so is what is no drawing', () => {
  let deep: PictureNode = 'x';
  for (let at = 0; at < 50_000; at += 1) deep = { tag: 'g', children: [deep] };
  assert.match(pictureProblem({ children: [deep] })!, /nested more than 32/u);
  assert.match(
    pictureProblem({
      children: Array.from({ length: PICTURE_LIMITS.nodes + 1 }, () => 'x'),
    })!,
    /more than 6000 parts/u,
  );
  for (const value of [
    null,
    [],
    '<p>x</p>',
    {},
    { children: 'x' },
    { children: [null] },
    { children: [1] },
    { children: [{ children: [] }] },
    { children: [{ tag: 'p', html: '<b>' }] },
    { children: [{ tag: 'p', style: { color: 1 } }] },
    { children: [], html: '<b>' },
    { children: [], rules: [{ class: 'a', when: 'x', style: {} }] },
    { children: [], rules: [{ class: 'a', when: 'toString', style: {} }] },
    { children: ['\ud800'] },
  ])
    assert.notEqual(pictureProblem(value), null, JSON.stringify(value));
});
