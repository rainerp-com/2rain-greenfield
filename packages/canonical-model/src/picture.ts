/**
 * CODE-SCREEN-1: a company's own drawing. Its program gives a TREE of plain
 * values, never markup, and the platform writes the page from it: every tag,
 * attribute, property and value goes by a closed list here, every text is
 * escaped, and a link is a record out of the rows the program was given, whose
 * address the platform writes. So a customer's name can never become markup,
 * and nothing a drawing gives can load, send or change anything. What is not
 * on a list is left out and said (`dropped`); what is over a limit refuses the
 * whole drawing, which is never shown in part.
 */
export type PictureNode = string | PictureElement;
export interface PictureElement {
  readonly tag: string;
  /** Classes of `rules`, one space between them. */
  readonly class?: string;
  readonly style?: Readonly<Record<string, string>>;
  readonly attributes?: Readonly<Record<string, string>>;
  /** Of an `a`: the record it opens, as the row gave it. */
  readonly record?: string;
  readonly children?: readonly PictureNode[];
}
export interface PictureRule {
  readonly class: string;
  /** Always, without it. */
  readonly when?: PictureWhen;
  readonly style: Readonly<Record<string, string>>;
}
export interface Picture {
  readonly children: readonly PictureNode[];
  readonly rules?: readonly PictureRule[];
}

export const PICTURE_LIMITS = Object.freeze({
  /** What a program may give back, in bytes. */
  bytes: 256 * 1024,
  /** Elements and texts together. */
  nodes: 6_000,
  depth: 32,
  rules: 200,
  /** Different things a drafting names as left out. */
  dropped: 20,
});

/** When a rule counts. `hover`: the pointer or the keyboard is on it. */
export const PICTURE_WHEN = Object.freeze({
  hover: null,
  dark: '(prefers-color-scheme: dark)',
  narrow: '(max-width: 40rem)',
  wide: '(min-width: 100rem)',
  print: 'print',
} as const);
export type PictureWhen = keyof typeof PICTURE_WHEN;

export const PICTURE_HTML_TAGS: readonly string[] = Object.freeze([
  'div',
  'span',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'caption',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'strong',
  'em',
  'small',
  'sub',
  'sup',
  'br',
  'hr',
  'section',
  'figure',
  'figcaption',
  'details',
  'summary',
]);
export const PICTURE_SVG_TAGS: readonly string[] = Object.freeze([
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'title',
  'desc',
]);
const HTML = new Set(PICTURE_HTML_TAGS);
const SVG = new Set(PICTURE_SVG_TAGS);
const VOID = new Set(['br', 'hr']);

const LENGTH = /^-?\d{1,7}(?:\.\d{1,4})?(?:%|px|em|rem)?$/u;
const NUMBERS = /^[-+\d.,\s]{1,4000}$/u;
const PATH = /^[-+\d.,\seMmZzLlHhVvCcSsQqTtAa]{1,20000}$/u;
const COUNT = /^[1-9]\d{0,2}$/u;
const WORD = /^[a-zA-Z-]{1,40}$/u;
type Check = (value: string) => boolean;
const like =
  (pattern: RegExp): Check =>
  (value) =>
    pattern.test(value);
const text: Check = (value) => value.length <= 1_000;
const css: Check = (value) => pictureValueAllowed(value);

/** Attributes, by where they mean something, each with what its value may be. */
const ANYWHERE: Readonly<Record<string, Check>> = {
  'aria-label': text,
  'aria-hidden': like(/^true$/u),
  role: like(/^(?:img|list|listitem|presentation)$/u),
};
const IN_HTML: Readonly<Record<string, Check>> = { title: text };
const IN_CELL: Readonly<Record<string, Check>> = {
  colspan: like(COUNT),
  rowspan: like(COUNT),
  scope: like(/^(?:row|col)$/u),
};
const IN_SVG: Readonly<Record<string, Check>> = {
  viewBox: like(NUMBERS),
  preserveAspectRatio: like(/^[a-zA-Z ]{1,40}$/u),
  width: like(LENGTH),
  height: like(LENGTH),
  x: like(LENGTH),
  y: like(LENGTH),
  dx: like(LENGTH),
  dy: like(LENGTH),
  x1: like(LENGTH),
  y1: like(LENGTH),
  x2: like(LENGTH),
  y2: like(LENGTH),
  cx: like(LENGTH),
  cy: like(LENGTH),
  r: like(LENGTH),
  rx: like(LENGTH),
  ry: like(LENGTH),
  points: like(NUMBERS),
  d: like(PATH),
  transform: css,
  fill: css,
  stroke: css,
  'stroke-width': like(LENGTH),
  'stroke-dasharray': like(NUMBERS),
  'stroke-linecap': like(WORD),
  'stroke-linejoin': like(WORD),
  opacity: like(LENGTH),
  'fill-opacity': like(LENGTH),
  'stroke-opacity': like(LENGTH),
  'text-anchor': like(WORD),
  'dominant-baseline': like(WORD),
  'font-size': like(LENGTH),
  'font-weight': like(/^(?:[1-9]00|bold|normal)$/u),
};
export const PICTURE_ATTRIBUTES: readonly string[] = Object.freeze(
  [
    ...new Set(
      [ANYWHERE, IN_HTML, IN_CELL, IN_SVG].flatMap((one) => Object.keys(one)),
    ),
  ].sort(),
);
function attributeCheck(tag: string, name: string): Check | undefined {
  for (const list of [
    ANYWHERE,
    ...(tag === 'svg' || SVG.has(tag)
      ? [IN_SVG]
      : tag === 'td' || tag === 'th'
        ? [IN_HTML, IN_CELL]
        : [IN_HTML]),
  ])
    if (Object.hasOwn(list, name)) return list[name];
  return undefined;
}

export const PICTURE_PROPERTIES: readonly string[] = Object.freeze(
  (
    'align-content align-items align-self aspect-ratio background ' +
    'background-color background-image background-position background-repeat ' +
    'background-size border border-bottom border-bottom-color ' +
    'border-bottom-left-radius border-bottom-right-radius border-bottom-width ' +
    'border-collapse border-color border-left border-left-color ' +
    'border-left-width border-radius border-right border-right-color ' +
    'border-right-width border-spacing border-style border-top ' +
    'border-top-color border-top-left-radius border-top-right-radius ' +
    'border-top-width border-width bottom box-shadow box-sizing break-after ' +
    'break-before break-inside clip-path color color-scheme column-count ' +
    'column-gap columns dominant-baseline display fill fill-opacity flex ' +
    'flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap ' +
    'font-family font-size font-style font-variant-numeric font-weight gap ' +
    'grid-auto-columns grid-auto-flow grid-auto-rows grid-column ' +
    'grid-column-end grid-column-start grid-row grid-row-end grid-row-start ' +
    'grid-template-columns grid-template-rows height inset justify-content ' +
    'justify-items justify-self left letter-spacing line-height ' +
    'list-style-position list-style-type margin margin-bottom margin-left ' +
    'margin-right margin-top max-height max-width min-height min-width ' +
    'opacity order outline outline-offset overflow overflow-wrap overflow-x ' +
    'overflow-y padding padding-bottom padding-left padding-right padding-top ' +
    'position right rotate row-gap scale stroke stroke-dasharray ' +
    'stroke-opacity stroke-width table-layout text-align text-anchor ' +
    'text-decoration text-overflow text-shadow text-transform top transform ' +
    'transform-origin transition translate vertical-align visibility ' +
    'white-space width word-break writing-mode z-index'
  ).split(' '),
);
const PROPERTIES = new Set(PICTURE_PROPERTIES);
const OWN_PROPERTY = /^--[a-z][a-z0-9-]{0,39}$/u;

/** What may stand before a bracket. Nothing here fetches anything. */
const FUNCTIONS = new Set(
  (
    'calc circle clamp conic-gradient cubic-bezier ellipse hsl hsla hwb inset ' +
    'light-dark linear-gradient matrix max min minmax oklab oklch polygon ' +
    'radial-gradient repeat repeating-linear-gradient rgb rgba rotate scale ' +
    'scalex scaley skew skewx skewy steps translate translatex translatey var'
  ).split(' '),
);

/**
 * Whether a style's value is made of words, numbers, colours and listed
 * functions alone. No quote, colon, semicolon, brace, `@`, backslash or
 * comment can stand in it, so it cannot end its own declaration, and no
 * address can be written; an unlisted function (`url`, `image-set`, `src`,
 * `attr`) refuses it.
 */
export function pictureValueAllowed(value: string): boolean {
  if (!/^[a-zA-Z0-9 #%.,()+*/_-]{1,400}$/u.test(value)) return false;
  if (value.includes('/*') || value.includes('*/')) return false;
  let open = 0;
  for (const part of value.matchAll(/([a-zA-Z0-9_-]*)\(|\)/gu)) {
    if (part[0] === ')') {
      open -= 1;
      if (open < 0) return false;
      continue;
    }
    open += 1;
    const name = part[1]!.toLowerCase();
    // Brackets alone only group a sum, so only inside a function.
    if (name === '' ? open === 1 : !FUNCTIONS.has(name)) return false;
  }
  return open === 0;
}

const CLASS = /^[a-z][a-z0-9-]{0,39}$/u;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const words = (value: unknown): value is Record<string, string> =>
  isObject(value) &&
  Object.values(value).every((entry) => typeof entry === 'string');

const NODE_KEYS = new Set([
  'tag',
  'class',
  'style',
  'attributes',
  'record',
  'children',
]);
const RULE_KEYS = new Set(['class', 'when', 'style']);

/** Why a value is no picture, or is more than one may be; null when it is one. */
export function pictureProblem(value: unknown): string | null {
  if (
    !isObject(value) ||
    !Array.isArray(value.children) ||
    Object.keys(value).some((key) => key !== 'children' && key !== 'rules')
  )
    return 'is not a drawing: { children, rules }';
  if (value.rules !== undefined) {
    if (!Array.isArray(value.rules)) return 'has rules that are not a list';
    if (value.rules.length > PICTURE_LIMITS.rules)
      return `has more than ${String(PICTURE_LIMITS.rules)} rules`;
    for (const rule of value.rules as unknown[])
      if (
        !isObject(rule) ||
        Object.keys(rule).some((key) => !RULE_KEYS.has(key)) ||
        typeof rule.class !== 'string' ||
        !words(rule.style) ||
        (rule.when !== undefined &&
          !(
            typeof rule.when === 'string' &&
            Object.hasOwn(PICTURE_WHEN, rule.when)
          ))
      )
        return 'has a rule that is not { class, when, style }';
  }
  let nodes = 0;
  // A list of its own, not a call in a call: depth is a limit, not a crash.
  const waiting: { readonly node: unknown; readonly depth: number }[] = (
    value.children as unknown[]
  ).map((node) => ({ node, depth: 1 }));
  while (waiting.length > 0) {
    const { node, depth } = waiting.pop()!;
    nodes += 1;
    if (nodes > PICTURE_LIMITS.nodes)
      return `has more than ${String(PICTURE_LIMITS.nodes)} parts`;
    if (depth > PICTURE_LIMITS.depth)
      return `is nested more than ${String(PICTURE_LIMITS.depth)} deep`;
    if (typeof node === 'string') {
      if (!node.isWellFormed()) return 'has a text that is not text';
      continue;
    }
    if (
      !isObject(node) ||
      typeof node.tag !== 'string' ||
      Object.keys(node).some((key) => !NODE_KEYS.has(key)) ||
      (node.class !== undefined && typeof node.class !== 'string') ||
      (node.record !== undefined && typeof node.record !== 'string') ||
      (node.style !== undefined && !words(node.style)) ||
      (node.attributes !== undefined && !words(node.attributes)) ||
      (node.children !== undefined && !Array.isArray(node.children))
    )
      return 'has a part that is not { tag, class, style, attributes, record, children }';
    for (const child of (node.children as unknown[] | undefined) ?? [])
      waiting.push({ node: child, depth: depth + 1 });
  }
  return null;
}

const escape = (value: string): string =>
  value
    // A control character has no place in a page; text direction marks stay
    // inside their own element (`unicode-bidi: isolate` in the frame).
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, '')
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');

export interface WrittenPicture {
  readonly html: string;
  /** The one style sheet; the frame allows it by its hash and no other. */
  readonly css: string;
  /** The records it links to, in the order of the drawing. */
  readonly links: readonly string[];
  /** Everything it says, texts and names for people who cannot see it. */
  readonly texts: readonly string[];
  /** What was left out, for the author and the approver. */
  readonly dropped: readonly string[];
}

/**
 * The page of a picture. `records` are the IDs of the rows its program was
 * given; `href` writes a record's address. Call `pictureProblem` first.
 */
export function writePicture(
  picture: Picture,
  records: ReadonlySet<string>,
  href: (recordId: string) => string,
): WrittenPicture {
  const links: string[] = [];
  const texts: string[] = [];
  const dropped = new Set<string>();
  const left = (what: string) => {
    if (dropped.size < PICTURE_LIMITS.dropped)
      dropped.add(what.length > 120 ? `${what.slice(0, 119)}…` : what);
  };
  const styles = new Map<string, string>();
  const declarations = (style: Readonly<Record<string, string>>) =>
    Object.entries(style)
      .flatMap(([name, value]) => {
        if (!PROPERTIES.has(name) && !OWN_PROPERTY.test(name))
          left(`the style “${name}”`);
        else if (!pictureValueAllowed(value))
          left(`the value “${value}” of “${name}”`);
        else return [`${name}:${value}`];
        return [];
      })
      .join(';');
  const styleClass = (style: Readonly<Record<string, string>>) => {
    const body = declarations(style);
    if (!body) return [];
    let name = styles.get(body);
    if (name === undefined) {
      name = `s${String(styles.size)}`;
      styles.set(body, name);
    }
    return [name];
  };
  const write = (
    node: PictureNode,
    within: { readonly svg: boolean; readonly link: boolean },
  ): string => {
    if (typeof node === 'string') {
      texts.push(node);
      return escape(node);
    }
    const { svg, link } = within;
    const { tag } = node;
    const known =
      tag === 'a' || (svg ? SVG.has(tag) : HTML.has(tag) || tag === 'svg');
    if (!known) {
      left(`<${tag}>${svg && HTML.has(tag) ? ' inside <svg>' : ''}`);
      return '';
    }
    let shown = tag;
    let address = '';
    if (tag === 'a') {
      const record = node.record;
      if (record === undefined || !records.has(record) || link) {
        left(
          link
            ? 'a link inside a link'
            : 'a link to a record that is not in the rows',
        );
        shown = svg ? 'g' : 'span';
      } else {
        links.push(record);
        address = ` href="${escape(href(record))}" target="_top"`;
      }
    } else if (node.record !== undefined)
      left(`a record on <${tag}>; only <a> opens one`);
    const classes = [
      ...(node.style ? styleClass(node.style) : []),
      ...(node.class ?? '')
        .split(' ')
        .filter(Boolean)
        .flatMap((name) => {
          if (CLASS.test(name)) return [`u-${name}`];
          left(`the class “${name}”`);
          return [];
        }),
    ];
    const attributes = Object.entries(node.attributes ?? {})
      .map(([name, value]) => {
        const check = attributeCheck(svg && tag === 'a' ? 'g' : tag, name);
        if (!check || !check(value)) {
          left(`the attribute “${name}” of <${tag}>`);
          return '';
        }
        if (name === 'title' || name === 'aria-label') texts.push(value);
        return ` ${name}="${escape(value)}"`;
      })
      .join('');
    const opening = `<${shown}${address}${classes.length ? ` class="${classes.join(' ')}"` : ''}${attributes}>`;
    if (VOID.has(tag)) return opening;
    const inner = {
      svg: svg || tag === 'svg',
      link: link || address !== '',
    };
    return `${opening}${(node.children ?? []).map((child) => write(child, inner)).join('')}</${shown}>`;
  };
  const html = picture.children
    .map((node) => write(node, { svg: false, link: false }))
    .join('');
  // A rule wins over a style on the part itself, so that dark and hover count.
  const rules = (picture.rules ?? []).flatMap((rule) => {
    if (!CLASS.test(rule.class)) {
      left(`the class “${rule.class}”`);
      return [];
    }
    const body = declarations(rule.style);
    if (!body) return [];
    const name = `.u-${rule.class}`;
    if (rule.when === undefined) return [`${name}{${body}}`];
    if (rule.when === 'hover')
      return [`${name}:hover,${name}:focus-visible{${body}}`];
    return [`@media ${PICTURE_WHEN[rule.when]}{${name}{${body}}}`];
  });
  const sheet = [
    ...[...styles].map(([body, name]) => `.${name}{${body}}`),
    ...rules,
  ].join('\n');
  return Object.freeze({
    html,
    css: sheet,
    links: Object.freeze(links),
    texts: Object.freeze(texts),
    dropped: Object.freeze([...dropped]),
  });
}

/** What an example says a drawing shows: its links in order, and texts in it. */
export interface PictureExpectation {
  readonly links: readonly string[];
  readonly texts: readonly string[];
}
export function pictureExpectationProblem(value: unknown): string | null {
  const list = (entry: unknown): boolean =>
    Array.isArray(entry) && entry.every((one) => typeof one === 'string');
  return isObject(value) &&
    Object.keys(value).sort().join() === 'links,texts' &&
    list(value.links) &&
    list(value.texts)
    ? null
    : 'says what the drawing shows: { "links": [record IDs in order], "texts": [words in it] }';
}

/** A picture as an example compares it, against the rows it was drawn from. */
export function pictureShows(
  picture: Picture,
  records: ReadonlySet<string>,
): PictureExpectation & { readonly dropped: readonly string[] } {
  const { links, texts, dropped } = writePicture(picture, records, () => '#');
  return { links, texts, dropped };
}
export function pictureMeets(
  shown: PictureExpectation,
  expected: PictureExpectation,
): boolean {
  return (
    shown.links.length === expected.links.length &&
    shown.links.every((link, at) => link === expected.links[at]) &&
    expected.texts.every((words) =>
      shown.texts.some((said) => said.includes(words)),
    )
  );
}

/** The types a drawing's program is checked against. */
export function pictureDeclarations(): string {
  const either = (names: readonly string[]) =>
    names.map((name) => `'${name}'`).join(' | ');
  return [
    `type PictureTag = ${either(['a', 'svg', ...PICTURE_HTML_TAGS, ...PICTURE_SVG_TAGS])};`,
    `type PictureAttribute = ${either(PICTURE_ATTRIBUTES)};`,
    `type PictureProperty = ${either(PICTURE_PROPERTIES)};`,
    'type PictureStyle = { [K in PictureProperty | `--${string}`]?: string };',
    'type PictureNode = string | { tag: PictureTag; class?: string; style?: PictureStyle; attributes?: { [K in PictureAttribute]?: string }; record?: string; children?: PictureNode[] };',
    `type PictureRule = { class: string; when?: ${either(Object.keys(PICTURE_WHEN))}; style: PictureStyle };`,
    'type Picture = { children: PictureNode[]; rules?: PictureRule[] };',
  ].join('\n');
}
