/**
 * CODE-SCREEN-1: what a browser makes of a drawing the platform wrote. The
 * closed lists promise that no part is moved: the page read again by a real
 * HTML parser is the tree that was given, on 1,000 made-up trees with awkward
 * texts. And the frame's page can neither load, run nor send anything.
 */
import { expect, test } from '@playwright/test';

import {
  PICTURE_TAGS,
  pictureFaults,
  writePicture,
  type PictureElement,
  type PictureNode,
} from '../../../../packages/canonical-model/src/picture.js';
import { drawnFrame, drawingAddresses } from '../../src/drawings.js';

const TEXTS = [
  'Loader 1',
  '<b>x</b>',
  '</style></svg></p><script>window.ran=1</script>',
  '"\'>&amp;&lt;',
  '\n first line',
  '<!--',
  ']]>',
  '</a><a href=//out.example>x',
  '\u202Egnp',
  ' ',
  '{{x}}',
];
/** The same numbers in every run: a failing tree can be made again. */
function numbers(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}
/** What the lists allow in a part, found by asking them. */
const allowed = new Map<string, readonly string[]>();
const within = (tag: string): readonly string[] => {
  let found = allowed.get(tag);
  if (!found) {
    const reason = new RegExp(`in <${tag}>|right in`, 'u');
    found = ['#text', ...PICTURE_TAGS].filter(
      (inner) =>
        !pictureFaults({
          children: [
            { tag, children: [inner === '#text' ? 'x' : { tag: inner }] },
          ],
        }).some((fault) => reason.test(fault)),
    );
    allowed.set(tag, found);
  }
  return found;
};
const ROOTS = PICTURE_TAGS.filter(
  (tag) => pictureFaults({ children: [{ tag }] }).length === 0,
);
const LINKABLE = new Set(
  PICTURE_TAGS.filter(
    (tag) =>
      !pictureFaults({ children: [{ tag, record: 'r' }] }).some((fault) =>
        fault.includes('a record on'),
      ),
  ),
);

function tree(pick: (below: number) => number): PictureElement[] {
  const make = (tag: string, depth: number, link: boolean): PictureElement => {
    const record =
      !link && LINKABLE.has(tag) && pick(4) === 0
        ? `r-${String(pick(3))}`
        : undefined;
    const inner = depth < 7 ? within(tag) : [];
    return {
      tag,
      ...(record && { record }),
      ...(pick(3) === 0 && { attributes: { 'aria-label': text() } }),
      ...(pick(3) === 0 && { style: { color: 'red' }, class: 'a b' }),
      children: inner.length
        ? Array.from({ length: pick(4) }, (): PictureNode => {
            const next = inner[pick(inner.length)]!;
            return next === '#text'
              ? text()
              : make(next, depth + 1, link || record !== undefined);
          })
        : [],
    };
  };
  const text = () => TEXTS[pick(TEXTS.length)]!;
  return Array.from({ length: 1 + pick(3) }, () =>
    make(ROOTS[pick(ROOTS.length)]!, 0, false),
  );
}
const NAMES = new Map([
  ['r-0', 'Zero "0"'],
  ['r-1', '<One>'],
]);

/** The tree as a browser should read it: texts side by side are one. */
type Read = string | { t: string; r?: string; c: Read[] };
const joined = (parts: Read[]): Read[] =>
  parts.reduce<Read[]>((all, one) => {
    const last = all.at(-1);
    if (typeof one === 'string' && typeof last === 'string')
      all[all.length - 1] = last + one;
    else if (one !== '') all.push(one);
    return all;
  }, []);
function expected(node: PictureNode): Read {
  if (typeof node === 'string') return node.replace(/\u202E/gu, '');
  const own = joined((node.children ?? []).map(expected));
  const linked = node.record !== undefined && NAMES.has(node.record);
  if (!linked) return { t: node.tag, c: own };
  const around = 'g path rect circle ellipse line polyline polygon text'
    .split(' ')
    .includes(node.tag);
  return around
    ? { t: 'a', r: node.record!, c: [{ t: node.tag, c: own }] }
    : { t: node.tag, c: [{ t: 'a', r: node.record!, c: own }] };
}

test('a thousand made-up drawings are read by the browser as they were given', async ({
  page,
}) => {
  const pick = numbers(271_828);
  const made = Array.from({ length: 1_000 }, () => tree(pick)).filter(
    (children) => pictureFaults({ children }).length === 0,
  );
  expect(made.length).toBeGreaterThan(950);
  const written = made.map(
    (children) =>
      writePicture({ children }, NAMES, (record) => `/?record=${record}`).html,
  );
  const read = await page.evaluate((all: string[]) => {
    type One = string | { t: string; r?: string; c: One[] };
    const walk = (node: Node): One => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
      const element = node as Element;
      const record = element.getAttribute('href')?.replace('/?record=', '');
      return {
        t: element.localName,
        ...(record && { r: record }),
        c: [...element.childNodes].map(walk),
      };
    };
    return all.map((html) =>
      [
        ...new DOMParser().parseFromString(
          `<!doctype html><body><div id="drawing">${html}</div>`,
          'text/html',
        ).body.firstChild!.childNodes,
      ].map(walk),
    );
  }, written);
  const kinds = new Set<string>();
  const count = (one: Read) => {
    if (typeof one === 'string') return;
    kinds.add(one.t);
    one.c.forEach(count);
  };
  read.forEach((one, at) => {
    expect(one, written[at]).toEqual(joined(made[at]!.map(expected)));
    one.forEach(count);
  });
  // Every part there is stood somewhere, and nothing else did.
  expect([...kinds].sort()).toEqual(['a', ...PICTURE_TAGS].sort());
});

test('the frame loads nothing, runs nothing and sends nothing, even if a drawing could be written past the lists', async ({
  page,
}) => {
  const drawing = {
    programId: 'p',
    label: 'Plan',
    digest: 'd',
    height: { narrow: 'medium', wide: 'medium' },
    columns: [],
    changedOn: null,
  } as const;
  const answer = drawnFrame(
    {
      line: 'The line.',
      title: 'Plan',
      addresses: drawingAddresses(new URLSearchParams(), drawing),
      href: (id) => `http://erp.test/?record=${id}`,
      handed: {
        drawing,
        today: '2030-01-15',
        rows: [{ recordId: 'r-0', name: 'Loader', cells: {} }],
      },
    },
    { children: [{ tag: 'p', record: 'r-0', children: ['Loader'] }] },
  );
  // Planted behind the lists' back: the policy alone has to hold.
  const planted = answer.html.replace(
    '<div id="drawing">',
    `<div id="drawing"><script>top.document.title='ran'</script><img src="http://out.test/a.png" onerror="top.document.title='ran'"><style>body{background:url(http://out.test/b.png)}</style><p style="background:url(http://out.test/c.png)">x</p><link rel="stylesheet" href="http://out.test/d.css"><iframe src="http://out.test/e"></iframe><form action="http://out.test/f"><button id="send">Send</button></form><meta http-equiv="refresh" content="0;url=http://out.test/g">`,
  );
  const asked: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    asked.push(url);
    if (url === 'http://erp.test/frame')
      return route.fulfill({
        body: planted,
        contentType: 'text/html',
        headers: { 'content-security-policy': answer.policy },
      });
    if (url.startsWith('http://erp.test/'))
      return route.fulfill({
        body: url.includes('record=')
          ? '<title>The record</title>'
          : '<title>ERP</title><iframe id="f" sandbox="allow-top-navigation-by-user-activation" src="/frame"></iframe>',
        contentType: 'text/html',
      });
    return route.fulfill({ body: '' });
  });
  await page.goto('http://erp.test/');
  const frame = page.frameLocator('#f');
  await frame.locator('a').first().waitFor();
  await frame.locator('#send').click();
  await page.waitForTimeout(500);
  expect(asked.filter((url) => url.startsWith('http://out.test'))).toEqual([]);
  expect(await page.title()).toBe('ERP');
  // Its page has an origin of its own, and reaches nothing around it.
  expect(
    await page
      .frames()
      .find((one) => one.url() === 'http://erp.test/frame')!
      .evaluate(() => window.origin),
  ).toBe('null');
  // A person's press opens the record in the whole window; it is a link, and
  // the only way out.
  await frame.locator('a').first().click();
  await expect(page).toHaveTitle('The record');
});
