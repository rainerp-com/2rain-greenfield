import type { Page } from '@playwright/test';

/**
 * APP-QUALITY-1: what one page asks of a person and how well it reads, as
 * the browser draws it. It knows no page, record type or trade. Runs in the
 * page (Playwright serializes it), so it closes over nothing.
 */
export interface PageQuality {
  readonly heading: string;
  readonly surface: string;
  readonly width: number;
  /** Boxes of the forms of the page: search and list tools do not count. */
  readonly fields: readonly {
    readonly label: string;
    readonly kind: string;
    readonly required: boolean;
    readonly filled: boolean;
    /** A bare text box that wants the identifier of another record. */
    readonly rawId: boolean;
  }[];
  readonly menu: {
    readonly links: number;
    readonly visible: number;
    readonly groups: number;
    readonly words: readonly string[];
  };
  /** Letters drawn at each text size. */
  readonly letters: Readonly<Record<string, number>>;
  /** Labels, buttons, column heads and menu words on more than one line. */
  readonly wrapped: readonly string[];
  /** Facts of a record whose value does not fit on one line. */
  readonly brokenValues: readonly string[];
  /** Two things to fill in or press that lie over each other. */
  readonly overlaps: readonly string[];
  /** Words the page cuts off. */
  readonly cut: readonly string[];
  /** The tallest cell of a table in lines, and the most columns. */
  readonly cellLines: number;
  readonly columns: number;
  /** Everything to press inside the page, menu and top bar left out. */
  readonly presses: readonly string[];
  /** How many screens tall the page is. */
  readonly screens: number;
  /** The main button: its words, and whether it shows without scrolling. */
  readonly main: { readonly words: string; readonly shown: boolean } | null;
  /** Codes and identifiers a person was shown. */
  readonly codes: readonly string[];
  /** Where the cursor stands on arrival. */
  readonly cursor: string;
}

export function measureQuality(): PageQuality {
  const clean = (value: string | null | undefined) =>
    (value ?? '').replaceAll(/\s+/gu, ' ').trim();
  const visible = (element: Element) => {
    const box = element.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return false;
    // Closed details are not visible links even if browser style reports
    // dimensions for the retained layout of their contents.
    if (element.closest('details:not([open])') && !element.closest('summary'))
      return false;
    for (let at: Element | null = element; at; at = at.parentElement)
      if (getComputedStyle(at).clipPath === 'inset(50%)') return false;
    return element.checkVisibility({
      visibilityProperty: true,
      opacityProperty: true,
      contentVisibilityAuto: true,
    });
  };
  const sheet = document.querySelector('dialog:modal');
  const scope = sheet ?? document.querySelector('main') ?? document.body;
  // Only actually visible glyphs count. Different-sized letters, inline
  // controls and disclosure icons on the same visual line can have slightly
  // different baseline bottoms; group overlapping vertical glyph rectangles,
  // instead of rounding their absolute bottom into arbitrary 6px bins.
  const visibleWords = (element: Element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const words: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      if (
        node.parentElement &&
        visible(node.parentElement) &&
        clean(node.textContent)
      )
        words.push(node.textContent ?? '');
    return clean(words.join(''));
  };
  const lines = (element: Element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const rects: { top: number; bottom: number }[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!clean(node.textContent) || !node.parentElement) continue;
      if (!visible(node.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects())
        if (box.width > 1 && box.height > 1)
          rects.push({ top: box.top, bottom: box.bottom });
    }
    const rows: { top: number; bottom: number }[] = [];
    for (const rect of rects.sort((a, b) => a.top - b.top)) {
      const row = rows.find(
        (line) =>
          Math.min(line.bottom, rect.bottom) - Math.max(line.top, rect.top) >=
          Math.min(line.bottom - line.top, rect.bottom - rect.top) * 0.5,
      );
      if (!row) rows.push(rect);
      // Keep the reference band fixed: do not join adjacent real lines by a
      // chain of mixed-height glyphs.
    }
    return rows.length;
  };
  const own = (label: Element) => {
    const copy = label.cloneNode(true) as Element;
    for (const inner of copy.querySelectorAll(
      'input,select,textarea,button,datalist,small,[aria-hidden=true]',
    ))
      inner.remove();
    return clean(copy.textContent).replace(/\s*\*\s*$/u, '');
  };
  const fields = [
    ...scope.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >(
      'input:not([type=hidden],[type=search],[type=submit],[type=button],[type=reset]),select,textarea',
    ),
  ]
    .filter(
      (field) =>
        visible(field) &&
        !field.closest('.list-filter,.list-display,[role=search],aside') &&
        !field.matches('[name=scan],[name=q],[name=sort],[name=dir]'),
    )
    .map((field) => {
      const label = [...(field.labels ?? [])][0];
      const combo = field.getAttribute('role') === 'combobox';
      return {
        label:
          clean(field.getAttribute('aria-label')) ||
          (label ? own(label) : '') ||
          field.name,
        kind: combo ? 'link' : field.type,
        required:
          field.required || field.getAttribute('aria-required') === 'true',
        filled: field.matches('[type=checkbox],[type=radio]')
          ? true
          : field.value !== '',
        rawId: !combo && field.type === 'text' && /_id$/u.test(field.name),
      };
    });
  const nav = document.querySelector('nav[aria-label="Release navigation"]');
  const links = [
    ...(document.querySelector('nav.work-queues')?.querySelectorAll('a') ?? []),
    ...(nav?.querySelectorAll('a') ?? []),
  ];
  const letters: Record<string, number> = {};
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const codes = new Set<string>();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const words = clean(node.textContent);
    const around = node.parentElement;
    if (!words || !around || around.matches('script,style,option')) continue;
    if (!visible(around)) continue;
    const size = String(parseFloat(getComputedStyle(around).fontSize));
    letters[size] = (letters[size] ?? 0) + words.length;
    for (const code of words.matchAll(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{13,}|\b[a-z]+(?:_[a-z]+)+\b|\b[A-Z]{3,}(?:_[A-Z]+)+\b|\d{4}-\d\d-\d\dT[\d:.]+Z?|\{[a-zA-Z.]+\}/gu,
    ))
      codes.add(code[0]);
  }
  const short = (element: Element) => visibleWords(element).slice(0, 60);
  const wrapped = [
    ...scope.querySelectorAll(
      'label,th,dt,button,.button,.primary-action,.secondary-action,.badge,summary',
    ),
    ...links,
  ]
    .filter((element) => visible(element))
    .filter((element) => {
      if (!element.matches('label')) return lines(element) > 1;
      // A label's own words only: its box stands under it on purpose.
      const words = [...element.childNodes].filter(
        (node) =>
          clean(node.textContent) &&
          !(node instanceof Element && node.matches('input,select,textarea')) &&
          !(
            node instanceof Element &&
            node.querySelector('input,select,textarea')
          ),
      );
      return words.some((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return (
          new Set(
            [...range.getClientRects()]
              .filter((box) => box.width > 1)
              .map((box) => Math.round(box.bottom / 6)),
          ).size > 1
        );
      });
    })
    .map((element) => `${element.tagName.toLowerCase()}: ${short(element)}`);
  const cut = [...document.querySelectorAll('main *,nav *,dialog *')]
    .filter(
      (element) =>
        visible(element) &&
        element.children.length === 0 &&
        clean(element.textContent) &&
        getComputedStyle(element).overflowX !== 'visible' &&
        element.scrollWidth > element.clientWidth + 1,
    )
    .map(short);
  const cells = [...scope.querySelectorAll('td')].filter(visible);
  const brokenValues = [...scope.querySelectorAll('dd')]
    .filter((value) => visible(value) && !value.querySelector('ul,ol,p,table'))
    .filter((value) => lines(value) > 1 && short(value).length < 60)
    .map(short);
  // A bar that stays in view while the page moves lies over it on purpose.
  const floats = (element: Element) => {
    for (let at: Element | null = element; at; at = at.parentElement)
      if (/sticky|fixed/u.test(getComputedStyle(at).position)) return true;
    return false;
  };
  const solid = [
    ...scope.querySelectorAll('input,select,textarea,button,a.button,legend'),
  ]
    .filter((element) => visible(element) && !floats(element))
    .map((element) => ({ element, box: element.getBoundingClientRect() }));
  const overlaps = solid.flatMap((one, index) =>
    solid
      .slice(index + 1)
      .filter(
        ({ element, box }) =>
          !one.element.contains(element) &&
          !element.contains(one.element) &&
          Math.min(one.box.right, box.right) -
            Math.max(one.box.left, box.left) >
            4 &&
          Math.min(one.box.bottom, box.bottom) -
            Math.max(one.box.top, box.top) >
            4,
      )
      .map(({ element }) => {
        const name = (of: Element) =>
          short((of as HTMLInputElement).labels?.[0] ?? of) || of.tagName;
        return `${name(one.element)} / ${name(element)}`;
      }),
  );
  const pressed = [
    ...scope.querySelectorAll<HTMLElement>(
      'button,a[href],summary,[role=button]',
    ),
  ].filter((element) => visible(element) && !element.closest('aside,tbody'));
  const first = scope.querySelector<HTMLElement>(
    '.primary-action,button.primary,[data-primary]',
  );
  const box = first && visible(first) ? first.getBoundingClientRect() : null;
  const at = document.activeElement;
  return {
    heading: clean(document.querySelector('h1')?.textContent),
    surface:
      new URL(location.href).searchParams.get('surface')?.split('.').pop() ??
      '',
    width: document.documentElement.clientWidth,
    fields,
    menu: {
      links: links.length,
      visible: links.filter(visible).length,
      groups: nav?.querySelectorAll('details').length ?? 0,
      words: links.map((link) => clean(link.textContent)),
    },
    letters,
    wrapped: [...new Set(wrapped)],
    brokenValues: [...new Set(brokenValues)],
    overlaps: [...new Set(overlaps)],
    cut: [...new Set(cut)],
    cellLines: Math.max(0, ...cells.map(lines)),
    columns: Math.max(
      0,
      ...[...scope.querySelectorAll('thead tr')]
        .filter(visible)
        .map((row) => row.children.length),
    ),
    presses: pressed.map(short),
    screens:
      Math.round(
        ((sheet?.scrollHeight ?? document.documentElement.scrollHeight) /
          window.innerHeight) *
          10,
      ) / 10,
    main:
      first && box
        ? {
            words: short(first),
            shown: box.top >= 0 && box.bottom <= window.innerHeight,
          }
        : null,
    codes: [...codes],
    cursor:
      at && at !== document.body
        ? clean(
            at.getAttribute('aria-label') ??
              (at as HTMLInputElement).labels?.[0]?.textContent ??
              at.textContent,
          ).slice(0, 40)
        : '',
  };
}

export async function pageQuality(page: Page): Promise<PageQuality> {
  // tsx keeps function names through a helper the page does not have.
  await page.evaluate('globalThis.__name ??= (value) => value');
  return page.evaluate(measureQuality);
}
