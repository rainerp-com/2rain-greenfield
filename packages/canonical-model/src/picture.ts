/**
 * CODE-SCREEN-1: a company's own drawing. Its program gives a TREE of plain
 * values, never markup, and the platform writes the page from it. Four closed
 * lists stand here and nowhere else: which part may stand in which, which
 * attribute holds what, which style there is, and what a style's value is made
 * of. A value is taken apart into numbers, colours and known words and written
 * anew, so nothing a program wrote reaches the page as it stood; every text is
 * escaped. Anything outside a list refuses the whole drawing, in words: it is
 * never shown in part. One thing alone is left off, as the owner asked: a link
 * to a record that was not among the rows.
 *
 * What is written is read by a browser again, so parts stand only where a
 * browser leaves them (`apps/web/test/browser/drawing.spec.ts` holds that on
 * 1,000 made-up trees). A link is not a part: any part may name the `record` of
 * a row, and the platform writes the link, its address and the record's name.
 */
export type PictureNode = string | PictureElement;
export interface PictureElement {
  readonly tag: string;
  /** Classes of `rules`, one space between them. */
  readonly class?: string;
  readonly style?: Readonly<Record<string, string>>;
  readonly attributes?: Readonly<Record<string, string>>;
  /** The record this part opens, as its row gave it. */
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
  /** Records one drawing is handed; one more refuses it. */
  rows: 500,
  /** What a program may give back, as JSON. */
  bytes: 256 * 1024,
  /** What the frame is sent, in bytes. */
  sentBytes: 400 * 1024,
  /** Elements and texts together. */
  nodes: 5_000,
  depth: 32,
  rules: 200,
  /** How many faults a refusal names. */
  faults: 10,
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

const list = (words: string) => Object.freeze(words.trim().split(/\s+/u));
const TEXT = '#text';
/** What stands in a line of text. */
const INLINE = [TEXT, ...list('span strong em small sub sup br svg')];
const BLOCK = [
  ...INLINE,
  ...list('div section p h1 h2 h3 h4 ul ol dl table figure hr'),
];
const SHAPES = list(
  'g path rect circle ellipse line polyline polygon text svg',
).filter((tag) => tag !== 'svg');
/** What may stand in what. A part that is not a key here does not exist. */
const CHILDREN: Readonly<Record<string, readonly string[]>> = Object.freeze({
  div: BLOCK,
  section: BLOCK,
  figure: [...BLOCK, 'figcaption'],
  li: BLOCK,
  dd: BLOCK,
  th: BLOCK,
  td: BLOCK,
  p: INLINE,
  h1: INLINE,
  h2: INLINE,
  h3: INLINE,
  h4: INLINE,
  dt: INLINE,
  figcaption: INLINE,
  caption: INLINE,
  span: INLINE,
  strong: INLINE,
  em: INLINE,
  small: INLINE,
  sub: INLINE,
  sup: INLINE,
  ul: ['li'],
  ol: ['li'],
  dl: ['dt', 'dd'],
  table: ['caption', 'thead', 'tbody', 'tfoot'],
  thead: ['tr'],
  tbody: ['tr'],
  tfoot: ['tr'],
  tr: ['th', 'td'],
  svg: SHAPES,
  g: SHAPES,
  text: [TEXT, 'tspan'],
  tspan: [TEXT, 'tspan'],
  path: [],
  rect: [],
  circle: [],
  ellipse: [],
  line: [],
  polyline: [],
  polygon: [],
  br: [],
  hr: [],
});
export const PICTURE_TAGS: readonly string[] = Object.freeze(
  Object.keys(CHILDREN),
);
const ROOT = BLOCK;
const VOID = new Set(['br', 'hr']);
/** The parts of a drawing of lines. */
const DRAWN = new Set([...SHAPES, 'tspan']);
/** Parts a link stands IN: around them a browser would move it. It stands
 * around every other, so that a part keeps the layout it was given. */
const LINK_WITHIN = new Set(list('li dt dd th td caption figcaption svg'));
/** Parts that stand on a line of their own; so does the link around them. */
const ON_ITS_OWN = new Set(list('div section p h1 h2 h3 h4 figure'));
/** Parts that only hold others in order: a link has no place in them. */
const NO_LINK = new Set(
  list('ul ol dl table thead tbody tfoot tr br hr tspan'),
);

const LENGTH = /^-?\d{1,7}(?:\.\d{1,4})?(?:%|px|em|rem)?$/u;
const NUMBERS = /^[-\d., ]{1,4000}$/u;
const PATH = /^[-\d., eMmZzLlHhVvCcSsQqTtAa]{1,20000}$/u;
const TURNS =
  /^(?:(?:translate|rotate|scale|skewX|skewY|matrix)\([-\d., ]{1,120}\) ?){1,8}$/u;
const COUNT = /^(?:[1-9]\d?|100)$/u;
type Check = (value: string) => boolean;
const like =
  (pattern: RegExp): Check =>
  (value) =>
    pattern.test(value);

const ANYWHERE: Readonly<Record<string, Check>> = {
  'aria-label': (value) => value.length <= 1_000,
  lang: like(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/u),
  role: like(/^(?:img|group|list|listitem|presentation)$/u),
};
const IN_CELL: Readonly<Record<string, Check>> = {
  colspan: like(COUNT),
  rowspan: like(COUNT),
};
const lengths = (names: string): Readonly<Record<string, Check>> =>
  Object.fromEntries(list(names).map((name) => [name, like(LENGTH)]));
const IN_SVG: Readonly<Record<string, Check>> = {
  ...lengths('width height x y dx dy x1 y1 x2 y2 cx cy r rx ry'),
  viewBox: like(NUMBERS),
  preserveAspectRatio: like(
    /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/u,
  ),
  points: like(NUMBERS),
  d: like(PATH),
  transform: like(TURNS),
};
export const PICTURE_ATTRIBUTES: readonly string[] = Object.freeze(
  [ANYWHERE, IN_CELL, IN_SVG].flatMap((one) => Object.keys(one)).sort(),
);
const isShape = (tag: string) => tag === 'svg' || DRAWN.has(tag);
function attributeCheck(tag: string, name: string): Check | undefined {
  for (const one of [
    ANYWHERE,
    ...(isShape(tag)
      ? [IN_SVG]
      : tag === 'td' || tag === 'th'
        ? [IN_CELL]
        : []),
  ])
    if (Object.hasOwn(one, name)) return one[name];
  return undefined;
}

export const PICTURE_PROPERTIES: readonly string[] = list(`
  align-content align-items align-self aspect-ratio background
  background-color background-image background-position background-repeat
  background-size border border-bottom border-bottom-color
  border-bottom-left-radius border-bottom-right-radius border-bottom-width
  border-collapse border-color border-left border-left-color
  border-left-width border-radius border-right border-right-color
  border-right-width border-spacing border-style border-top
  border-top-color border-top-left-radius border-top-right-radius
  border-top-width border-width bottom box-shadow box-sizing break-after
  break-before break-inside color column-count column-gap columns
  dominant-baseline display fill fill-opacity flex flex-basis
  flex-direction flex-flow flex-grow flex-shrink flex-wrap
  font-family font-size font-style font-variant-numeric font-weight gap
  grid-auto-columns grid-auto-flow grid-auto-rows grid-column
  grid-column-end grid-column-start grid-row grid-row-end grid-row-start
  grid-template-columns grid-template-rows height inset justify-content
  justify-items justify-self left letter-spacing line-height
  list-style-position list-style-type margin margin-bottom margin-left
  margin-right margin-top max-height max-width min-height min-width
  opacity order overflow overflow-wrap overflow-x overflow-y padding
  padding-bottom padding-left padding-right padding-top position right
  rotate row-gap scale stroke stroke-dasharray stroke-linecap
  stroke-linejoin stroke-opacity stroke-width table-layout text-align
  text-anchor text-decoration text-overflow text-shadow text-transform top
  transform transform-origin transition translate vertical-align visibility
  white-space width word-break writing-mode z-index
`);
const PROPERTIES = new Set(PICTURE_PROPERTIES);

/** Every word a style's value may hold. `fixed` and `sticky` are not here. */
const WORDS = new Set(
  list(`
  absolute all alternate always aqua around auto auto-fill auto-fit avoid
  background-color balance baseline beige black block blue bold bolder border-box
  both bottom break-all break-spaces break-word brown butt capitalize center
  central circle clip collapse color column column-reverse contain content-box
  contents cover coral crimson currentcolor cyan dashed decimal dense disc dotted
  double ease ease-in ease-in-out ease-out ellipse ellipsis end evenly fill
  first fit-content flex flex-end flex-start fuchsia gold gray green grey grid
  hidden hanging indigo inline inline-block inline-flex inline-grid inset inside
  italic ivory justify keep-all khaki lavender left lighter lime line-through
  linear lining-nums list-item lowercase magenta maroon max-content medium middle
  min-content minmax monospace navy no-repeat none normal nowrap oblique olive
  opacity orange outside page pink plum pre pre-line pre-wrap purple red relative
  repeat repeat-x repeat-y right round row row-reverse salmon sans-serif scale
  scroll separate serif sienna silver small solid space space-around space-between
  space-evenly span square start static stretch super sub system-ui table
  table-cell table-row tabular-nums tan teal thick thin to tomato top transform
  translate transparent turquoise underline uppercase vertical-lr vertical-rl
  violet visible wavy wheat white wrap yellow
`),
);
const FUNCTIONS = new Set(
  list(`
  calc clamp conic-gradient cubic-bezier hsl linear-gradient max min minmax
  radial-gradient repeat repeating-linear-gradient rgb rotate scale scalex
  scaley skewx skewy steps translate translatex translatey
`),
);
const VALUE =
  /\s+|(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![0-9a-z_-]))|(-?(?:\d{1,7}(?:\.\d{1,6})?|\.\d{1,6})(?:%|px|r?em|fr|deg|turn|m?s)?(?![0-9a-z.%_-]))|([a-z][a-z-]*)(?![0-9a-z_-])(\()?|([-+*])(?=\s)|([,/()])/iuy;

/**
 * A style's value, written anew from numbers with a known unit, colours, known
 * words and known functions of them; null when anything else stands in it. So
 * there is no quote, `:`, `;`, `<`, `@`, `\`, address, variable or comment in
 * what is written, whatever was given.
 */
export function pictureValue(value: string): string | null {
  if (value.length > 400) return null;
  const open: boolean[] = [];
  let written = '';
  let pair = '';
  VALUE.lastIndex = 0;
  while (VALUE.lastIndex < value.length) {
    const at = VALUE.exec(value);
    if (!at) return null;
    const [whole, colour, number, name, call, sum, mark] = at;
    if (!whole.trim()) {
      if (written && !written.endsWith(' ')) written += ' ';
      pair = '';
      continue;
    }
    if (name !== undefined) {
      const word = name.toLowerCase();
      if (!(call ? FUNCTIONS : WORDS).has(word)) return null;
      written += word + (call ?? '');
      if (call) open.push(true);
    } else if (sum !== undefined) {
      if (!open.length) return null;
      written += sum;
    } else if (mark === '(') {
      // Brackets alone only group a sum, so only inside a function.
      if (!open.length) return null;
      open.push(false);
      written += mark;
    } else if (mark === ')') {
      if (!open.length || written.endsWith('(')) return null;
      open.pop();
      written += mark;
    } else if (mark !== undefined) {
      // Two marks side by side could begin a comment.
      if (pair) return null;
      written += mark;
    } else written += (colour ?? number)!.toLowerCase();
    if (open.length > 8) return null;
    pair = mark === '/' || mark === ',' ? mark : '';
  }
  written = written.trim();
  return written && !open.length && !/\/\s*\*|\*\s*\//u.test(written)
    ? written
    : null;
}
/** Nothing moves on its own; a change of style takes two seconds at most. */
const slow = (property: string, value: string) =>
  property === 'transition' &&
  [...value.matchAll(/([\d.]+)(m?s)\b/gu)].some(
    ([, count, unit]) => Number(count) * (unit === 's' ? 1_000 : 1) > 2_000,
  );
/** How many rows or columns a template makes; a count that is worked out is
 * none that could be read here. */
function tracks(template: string): number {
  const parts: string[] = [''];
  let open = 0;
  for (const letter of template) {
    if (letter === '(') open += 1;
    if (letter === ')') open -= 1;
    if (letter === ' ' && open === 0) parts.push('');
    else parts[parts.length - 1] += letter;
  }
  return parts.reduce((all, part) => {
    if (!part.startsWith('repeat(')) return all + 1;
    const at = part.indexOf(',');
    const count = part.slice('repeat('.length, at).trim();
    const each = tracks(part.slice(at + 1, -1).trim());
    return (
      all +
      (/^auto-(?:fill|fit)$/u.test(count)
        ? each
        : /^\d+$/u.test(count)
          ? Number(count) * each
          : Infinity)
    );
  }, 0);
}
const COUNTED =
  /^(?:grid-(?:row|column)(?:-start|-end)?|columns|column-count)$/u;
/** Rows, columns and shadows so many or so large that a browser would stand
 * still over them: 1,000 rows by 100 columns are the most of one grid, whichever
 * rules make it. No count is worked out by the browser. */
const heavy = (property: string, value: string) => {
  const above = (pattern: RegExp, most: number) =>
    [...value.matchAll(pattern)].some(([, count]) => Number(count) > most);
  if (property.endsWith('-shadow'))
    return above(/(?<![\w.#])(\d+(?:\.\d+)?)/gu, 200);
  const most = property.includes('column') ? 100 : 1_000;
  if (property.startsWith('grid-template-')) return tracks(value) > most;
  return (
    COUNTED.test(property) &&
    (value.includes('(') ||
      above(/(?<![\w.])(\d+(?:\.\d+)?)(?![\w.%])/gu, most))
  );
};

const CLASS = /^[a-z][a-z0-9-]{0,39}$/u;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const texts = (value: unknown): value is Record<string, string> =>
  isObject(value) &&
  Object.values(value).every((entry) => typeof entry === 'string');
const NODE_KEYS = new Set(list('tag class style attributes record children'));
const RULE_KEYS = new Set(list('class when style'));
/** A name out of the program, short and on one line, for a refusal. It is the
 * name of a tag, a property or a class, and never a text of the drawing. */
const quoted = (name: string) =>
  `“${name.replace(/[^\p{L}\p{N} .:#%()_-]/gu, '·').slice(0, 40)}”`;

/**
 * Why a value is no picture, or not one the platform writes; empty when it is.
 * The first faults only, in words that hold no text of the drawing.
 */
export function pictureFaults(value: unknown): readonly string[] {
  const faults = new Set<string>();
  const fault = (words: string) => {
    if (faults.size < PICTURE_LIMITS.faults) faults.add(words);
  };
  const style = (given: Readonly<Record<string, string>>) => {
    for (const [name, one] of Object.entries(given)) {
      if (!PROPERTIES.has(name)) fault(`has no style ${quoted(name)}`);
      else {
        const written = pictureValue(one);
        if (written === null || slow(name, written) || heavy(name, written))
          fault(`has a value for ${quoted(name)} that may not stand there`);
      }
    }
  };
  if (
    !isObject(value) ||
    !Array.isArray(value.children) ||
    Object.keys(value).some((key) => key !== 'children' && key !== 'rules')
  )
    return ['is not a drawing: { children, rules }'];
  if (value.rules !== undefined) {
    if (!Array.isArray(value.rules)) return ['has rules that are not a list'];
    if (value.rules.length > PICTURE_LIMITS.rules)
      return [`has more than ${String(PICTURE_LIMITS.rules)} rules`];
    for (const rule of value.rules as unknown[]) {
      if (
        !isObject(rule) ||
        Object.keys(rule).some((key) => !RULE_KEYS.has(key)) ||
        typeof rule.class !== 'string' ||
        !texts(rule.style) ||
        (rule.when !== undefined &&
          !(
            typeof rule.when === 'string' &&
            Object.hasOwn(PICTURE_WHEN, rule.when)
          ))
      )
        return ['has a rule that is not { class, when, style }'];
      if (!CLASS.test(rule.class))
        fault(`has no class ${quoted(rule.class)}: small letters, digits, -`);
      style(rule.style);
    }
  }
  let nodes = 0;
  interface Waiting {
    readonly node: unknown;
    readonly depth: number;
    readonly within: string | null;
    readonly link: boolean;
  }
  // A list of its own, not a call in a call: depth is a limit, not a crash.
  const waiting: Waiting[] = (value.children as unknown[]).map((node) => ({
    node,
    depth: 1,
    within: null,
    link: false,
  }));
  while (waiting.length > 0) {
    const { node, depth, within, link } = waiting.pop()!;
    nodes += 1;
    if (nodes > PICTURE_LIMITS.nodes)
      return [`has more than ${String(PICTURE_LIMITS.nodes)} parts`];
    if (depth > PICTURE_LIMITS.depth)
      return [`is nested more than ${String(PICTURE_LIMITS.depth)} deep`];
    const may = within === null ? ROOT : CHILDREN[within]!;
    if (typeof node === 'string') {
      if (!node.isWellFormed()) return ['has a text that is not text'];
      if (!may.includes(TEXT)) fault(`has a text right in <${within!}>`);
      continue;
    }
    if (
      !isObject(node) ||
      typeof node.tag !== 'string' ||
      Object.keys(node).some((key) => !NODE_KEYS.has(key)) ||
      (node.class !== undefined && typeof node.class !== 'string') ||
      (node.record !== undefined && typeof node.record !== 'string') ||
      (node.style !== undefined && !texts(node.style)) ||
      (node.attributes !== undefined && !texts(node.attributes)) ||
      (node.children !== undefined && !Array.isArray(node.children))
    )
      return [
        'has a part that is not { tag, class, style, attributes, record, children }',
      ];
    const { tag } = node;
    if (!Object.hasOwn(CHILDREN, tag)) {
      fault(`has no part ${quoted(tag)}`);
      continue;
    }
    if (!may.includes(tag))
      fault(`has <${tag}> ${within === null ? 'alone' : `in <${within}>`}`);
    if (node.record !== undefined) {
      if (link) fault('has a link inside a link');
      if (NO_LINK.has(tag)) fault(`has a record on <${tag}>`);
    }
    for (const name of ((node.class as string | undefined) ?? '')
      .split(' ')
      .filter(Boolean))
      if (!CLASS.test(name))
        fault(`has no class ${quoted(name)}: small letters, digits, -`);
    if (node.style) style(node.style as Record<string, string>);
    for (const [name, one] of Object.entries(node.attributes ?? {})) {
      const check = attributeCheck(tag, name);
      if (!check) fault(`has no attribute ${quoted(name)} on <${tag}>`);
      else if (!check(one as string))
        fault(`has a value for ${quoted(name)} that may not stand there`);
    }
    for (const child of (node.children as unknown[] | undefined) ?? [])
      waiting.push({
        node: child,
        depth: depth + 1,
        within: tag,
        link: link || node.record !== undefined,
      });
  }
  return [...faults];
}
/** Whether the one fault is a limit: a picture, and more than one may be. */
export const pictureTooMuch = (problem: string): boolean =>
  / (?:has|is nested) more than \d+ /u.test(` ${problem}`);
/** The faults as one reason, or null. */
export function pictureProblem(value: unknown): string | null {
  const faults = pictureFaults(value);
  return faults.length ? faults.join('; ') : null;
}

/** Text as it stands in the page: no markup, no mark that turns the direction
 * of what follows it, and none that cannot be seen. The two joiners stay:
 * Persian and Hindi are not written without them. */
const clean = (value: string): string =>
  value.replace(/\r\n?|[\u2028\u2029]/gu, '\n').replace(
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\uFFFE\uFFFF]/gu,
    '',
  );
export const escapePictureText = (value: string): string =>
  clean(value)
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
  /** Everything it says, names for people who cannot see it among them. */
  readonly texts: readonly string[];
  /** Links left off: their record was not among the rows. */
  readonly linksLeftOff: number;
}

/**
 * The page of a picture without faults. `records` are the rows its program was
 * handed, each with what the list calls it; `href` writes a record's address.
 */
export function writePicture(
  picture: Picture,
  records: ReadonlyMap<string, string>,
  href: (recordId: string) => string,
): WrittenPicture {
  const links: string[] = [];
  const said: string[] = [];
  let linksLeftOff = 0;
  const styles = new Map<string, string>();
  const declarations = (style: Readonly<Record<string, string>>) =>
    Object.entries(style)
      .map(([name, value]) => {
        const written = PROPERTIES.has(name) ? pictureValue(value) : null;
        if (written === null) throw new Error('A picture with faults');
        return `${name}:${written}`;
      })
      .join(';');
  const styleClass = (style: Readonly<Record<string, string>> | undefined) => {
    const body = style && declarations(style);
    if (!body) return [];
    let name = styles.get(body);
    if (name === undefined) {
      name = `s${String(styles.size)}`;
      styles.set(body, name);
    }
    return [name];
  };
  const linkOf = (record: string | undefined, tag: string): string | null => {
    if (record === undefined) return null;
    const name = records.get(record);
    if (name === undefined) {
      linksLeftOff += 1;
      return null;
    }
    links.push(record);
    // What the record is called is the platform's to say, not the drawing's.
    const called = name
      ? ` title="${escapePictureText(name)}" aria-label="${escapePictureText(name)}"`
      : '';
    const block =
      ON_ITS_OWN.has(tag) || (LINK_WITHIN.has(tag) && tag !== 'svg')
        ? ' class="on"'
        : '';
    return `<a${block} href="${escapePictureText(href(record))}" target="_top"${called}>`;
  };
  const write = (node: PictureNode, within: string | null): string => {
    const may = within === null ? ROOT : CHILDREN[within]!;
    if (typeof node === 'string') {
      if (!may.includes(TEXT)) throw new Error('A picture with faults');
      said.push(node);
      return escapePictureText(node);
    }
    const { tag } = node;
    // Asked again here: what is written goes by the lists, whoever calls.
    if (!Object.hasOwn(CHILDREN, tag) || !may.includes(tag))
      throw new Error('A picture with faults');
    const classes = [
      ...styleClass(node.style),
      ...(node.class ?? '')
        .split(' ')
        .filter((name) => CLASS.test(name))
        .map((name) => `u-${name}`),
    ];
    const attributes = Object.entries(node.attributes ?? {})
      .map(([name, value]) => {
        if (!attributeCheck(tag, name)?.(value))
          throw new Error('A picture with faults');
        if (name === 'aria-label') said.push(value);
        return ` ${name}="${escapePictureText(value)}"`;
      })
      .join('');
    const link = linkOf(node.record, tag);
    const opening = `<${tag}${classes.length ? ` class="${classes.join(' ')}"` : ''}${attributes}>`;
    if (VOID.has(tag)) return opening;
    const inner = (node.children ?? [])
      .map((child) => write(child, tag))
      .join('');
    if (link === null) return `${opening}${inner}</${tag}>`;
    return LINK_WITHIN.has(tag)
      ? `${opening}${link}${inner}</a></${tag}>`
      : `${link}${opening}${inner}</${tag}></a>`;
  };
  const html = picture.children.map((node) => write(node, null)).join('');
  // A rule wins over a style on the part itself, so that dark and hover count.
  const rules = (picture.rules ?? []).flatMap(
    ({ class: name, when, style }) => {
      if (!CLASS.test(name)) throw new Error('A picture with faults');
      const body = declarations(style);
      if (!body) return [];
      const on = `.u-${name}`;
      if (when === undefined) return [`${on}{${body}}`];
      if (when === 'hover')
        return [
          `${on}:hover,${on}:focus-within,a:focus-visible>${on}{${body}}`,
        ];
      return [`@media ${PICTURE_WHEN[when]}{${on}{${body}}}`];
    },
  );
  return Object.freeze({
    html,
    css: [
      ...[...styles].map(([body, name]) => `.${name}{${body}}`),
      ...rules,
    ].join('\n'),
    links: Object.freeze(links),
    texts: Object.freeze(said),
    linksLeftOff,
  });
}

/** What an example says a drawing shows: its links in order, and texts in it. */
export interface PictureExpectation {
  readonly links: readonly string[];
  readonly texts: readonly string[];
}
export function pictureExpectationProblem(value: unknown): string | null {
  const words = (entry: unknown): boolean =>
    Array.isArray(entry) && entry.every((one) => typeof one === 'string');
  return isObject(value) &&
    Object.keys(value).sort().join() === 'links,texts' &&
    words(value.links) &&
    words(value.texts)
    ? null
    : 'says what the drawing shows: { "links": [records in order], "texts": [words in it] }';
}

/** A picture as an example compares it, against the rows it was drawn from. */
export function pictureShows(
  picture: Picture,
  records: ReadonlyMap<string, string>,
): PictureExpectation & { readonly linksLeftOff?: number } {
  const {
    links,
    texts: said,
    linksLeftOff,
  } = writePicture(picture, records, () => '#');
  return { links, texts: said, ...(linksLeftOff && { linksLeftOff }) };
}
export function pictureMeets(
  shown: PictureExpectation & { readonly linksLeftOff?: number },
  expected: PictureExpectation,
): boolean {
  return (
    !shown.linksLeftOff &&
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
    `type PictureTag = ${either(PICTURE_TAGS)};`,
    `type PictureAttribute = ${either(PICTURE_ATTRIBUTES)};`,
    `type PictureProperty = ${either(PICTURE_PROPERTIES)};`,
    'type PictureStyle = { [K in PictureProperty]?: string };',
    'type PictureNode = string | { tag: PictureTag; class?: string; style?: PictureStyle; attributes?: { [K in PictureAttribute]?: string }; record?: string; children?: PictureNode[] };',
    `type PictureRule = { class: string; when?: ${either(Object.keys(PICTURE_WHEN))}; style: PictureStyle };`,
    'type Picture = { children: PictureNode[]; rules?: PictureRule[] };',
  ].join('\n');
}
