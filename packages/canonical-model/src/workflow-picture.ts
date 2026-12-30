/**
 * START-1: a workflow as a picture, for whoever looks after it, for whoever
 * approves it, and on one of its runs. It is drawn from what the check of the
 * program found, which is kept once: each place where the program calls out, and
 * which places each checked example went through, in order. So it shows the
 * examples, and says so; what no example reached stands apart. A run's own steps
 * are marked on it only where each fits one place of the program.
 *
 * It is an ordinary picture (`picture.ts`): the platform writes the page of it.
 * The same stands beside it in words, for who cannot see it.
 */
import type { Picture, PictureElement } from './picture.js';

export interface WorkflowSite {
  readonly method: string;
  /** The act, the list or the figure it names; null: it names none. */
  readonly target: string | null;
  /** Only in some cases. */
  readonly branch: boolean;
  /** Again and again. */
  readonly loop: boolean;
}
/** What is kept of a check: the places, and the way of each example. */
export interface WorkflowTrace {
  readonly sites: readonly WorkflowSite[];
  readonly paths: readonly (readonly number[])[];
}
export const WORKFLOW_TRACE_LIMITS = Object.freeze({
  sites: 100,
  paths: 20,
  steps: 200,
});

/** What is kept, of a check that passed; null: more places than a picture can
 * hold and still be read. */
export function workflowTrace(checked: {
  readonly sites: readonly WorkflowSite[];
  readonly coverage: readonly (readonly number[])[];
}): WorkflowTrace | null {
  const { sites, paths, steps } = WORKFLOW_TRACE_LIMITS;
  return checked.sites.length > sites
    ? null
    : {
        sites: checked.sites.map(({ method, target, branch, loop }) => ({
          method,
          target,
          branch,
          loop,
        })),
        paths: checked.coverage
          .slice(0, paths)
          .map((path) => path.slice(0, steps)),
      };
}

const isRow = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** As it was kept; null: nothing was, or it is not of this form. */
export function readWorkflowTrace(value: unknown): WorkflowTrace | null {
  if (!isRow(value) || !Array.isArray(value.sites)) return null;
  const { sites, paths } = value as unknown as WorkflowTrace;
  return Array.isArray(paths) &&
    sites.every(
      (site) =>
        isRow(site) &&
        typeof site.method === 'string' &&
        (site.target === null || typeof site.target === 'string'),
    ) &&
    paths.every(
      (path) =>
        Array.isArray(path) && path.every((at) => sites[at] !== undefined),
    )
    ? { sites, paths }
    : null;
}

const SAYS: Readonly<Record<string, (target: string) => string>> = {
  now: () => 'Looks at the time',
  sleep: () => 'Waits a while',
  query: (target) => `Reads ${target}`,
  operation: (target) => `Does by itself: ${target}`,
  requestApproval: (target) => `Asks a person, then does: ${target}`,
  propose: (target) => `Proposes to a person: ${target}`,
  withdraw: () => 'Takes back what it proposed',
  waitFor: () => 'Waits for what comes first',
  readPaper: (target) => `Reads a file of the email into a draft: ${target}`,
};
const saysOf = ({ method, target }: WorkflowSite, label: Label): string =>
  SAYS[method]?.(target === null ? 'something' : label(target)) ??
  'Does a step';
type Label = (id: string) => string;

/** How far one run came, place by place. */
export interface RunMarks {
  readonly done: ReadonlySet<number>;
  /** Where it stands now; null: it has ended, or stands between two. */
  readonly here: number | null;
}
/** Null: a step of it fits more than one place, or none, so nothing is marked. */
export function runMarks(
  { sites }: WorkflowTrace,
  steps: readonly {
    readonly kind: string;
    readonly id: string | null;
    readonly finished: boolean;
  }[],
): RunMarks | null {
  const done = new Set<number>();
  let here: number | null = null;
  for (const { kind, id, finished } of steps) {
    const fits = sites.flatMap(({ method, target }, at) =>
      method === kind && (target === null || target === id) ? [at] : [],
    );
    if (fits.length !== 1) return null;
    here = finished ? null : fits[0]!;
    if (finished) done.add(fits[0]!);
  }
  return { done, here };
}

const WIDTH = 230;
const GAP = 24;
const BETWEEN = 38;
const LINE = 17;
const LETTERS = 32;
/** A text in lines of so many letters, broken between words where it can. */
function inLines(text: string): readonly string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/u))
    for (let rest = word; rest; rest = rest.slice(LETTERS)) {
      const part = rest.slice(0, LETTERS);
      const last = lines.at(-1);
      if (last !== undefined && last.length + 1 + part.length <= LETTERS)
        lines[lines.length - 1] = `${last} ${part}`;
      else lines.push(part);
    }
  return lines.length > 4
    ? [...lines.slice(0, 3), `${lines[3]!.slice(0, LETTERS - 1)}…`]
    : lines;
}
interface Box {
  readonly id: number;
  readonly lines: readonly string[];
  /** A word below it: done, here, or in no example. */
  readonly mark: string | null;
  readonly look: string;
}
const START = -1;
const END = -2;

/** `starts`: what begins it, as a sentence. */
export function workflowPicture(
  trace: WorkflowTrace,
  words: { readonly label: Label; readonly starts: string },
  marks?: RunMarks | null,
): Picture {
  const { sites, paths } = trace;
  // Its first sentence: what is said beyond it stands beside the picture.
  const starts = words.starts.replace(/\.(?:\s.*)?$/su, '');
  const next = new Map<number, Set<number>>();
  for (const path of paths) {
    let from = START;
    for (const at of [...path, END]) {
      next.set(from, (next.get(from) ?? new Set()).add(at));
      from = at;
    }
  }
  // In a loop of the program, or gone through more than once in an example.
  const repeats = (at: number) =>
    sites[at]!.loop ||
    [...(next.get(at) ?? [])].some((to) => to !== END && to <= at);
  const seen = [...new Set(paths.flat())].sort((a, b) => a - b);
  const unseen = sites.flatMap((_, at) => (seen.includes(at) ? [] : [at]));
  // How far down each stands: below everything that leads to it. The program is
  // read from top to bottom, so a step back is only ever a repetition.
  const rank = new Map<number, number>([[START, 0]]);
  for (const from of [START, ...seen]) {
    if (!rank.has(from)) rank.set(from, 1);
    for (const to of next.get(from) ?? [])
      if (to > from && to !== END)
        rank.set(to, Math.max(rank.get(to) ?? 0, rank.get(from)! + 1));
  }
  const last = Math.max(...rank.values()) + 1;
  rank.set(END, last);

  const markOf = (at: number): Pick<Box, 'mark' | 'look'> =>
    marks?.here === at
      ? { mark: 'It is here', look: 'here' }
      : marks?.done.has(at)
        ? { mark: 'Done', look: 'done' }
        : unseen.includes(at)
          ? { mark: 'In no example', look: 'unseen' }
          : marks
            ? { mark: 'Not reached', look: 'idle' }
            : { mark: null, look: 'step' };
  const boxOf = (at: number): Box => {
    if (at === START)
      return { id: at, lines: inLines(starts), mark: null, look: 'edge' };
    if (at === END)
      return { id: at, lines: ['It ends'], mark: null, look: 'edge' };
    const site = sites[at]!;
    return {
      id: at,
      lines: inLines(
        `${String(at + 1)}. ${saysOf(site, words.label)}${repeats(at) ? ' (again and again)' : ''}`,
      ),
      ...markOf(at),
    };
  };
  const rows: Box[][] = Array.from({ length: last + 1 }, (_, at) =>
    [START, ...seen, END].filter((one) => rank.get(one) === at).map(boxOf),
  );
  const apart = unseen.map(boxOf);
  for (let from = 0; from < apart.length; from += 3)
    rows.push(apart.slice(from, from + 3));

  const across = Math.max(...rows.map((row) => row.length));
  const inner = across * WIDTH + (across - 1) * GAP;
  const heightOf = ({ lines, mark }: Box) =>
    (lines.length + (mark ? 1 : 0)) * LINE + 16;
  const place = new Map<number, { x: number; y: number; height: number }>();
  let y = 4;
  rows.forEach((row) => {
    const wide = row.length * WIDTH + (row.length - 1) * GAP;
    row.forEach((box, at) =>
      place.set(box.id, {
        x: 4 + (inner - wide) / 2 + at * (WIDTH + GAP),
        y,
        height: heightOf(box),
      }),
    );
    y += Math.max(...row.map(heightOf)) + BETWEEN;
  });
  const height = y - BETWEEN + 4;

  let lanes = 0;
  const arrows = [...next].flatMap(([from, targets]) =>
    [...targets].flatMap((to): PictureElement[] => {
      if (to !== END && to <= from) return [];
      const a = place.get(from)!;
      const b = place.get(to)!;
      const [x1, y1] = [a.x + WIDTH / 2, a.y + a.height];
      const [x2, y2] = [b.x + WIDTH / 2, b.y - 6];
      const near = rank.get(to)! - rank.get(from)! === 1;
      // One that passes others by goes around them, each on its own way.
      const lane = inner + 14 + 10 * (near ? 0 : lanes++);
      const d = near
        ? `M ${String(x1)} ${String(y1)} C ${String(x1)} ${String(y1 + 14)} ${String(x2)} ${String(y2 - 14)} ${String(x2)} ${String(y2)}`
        : `M ${String(x1)} ${String(y1)} V ${String(y1 + 10)} H ${String(lane)} V ${String(y2 - 12)} H ${String(x2)} V ${String(y2)}`;
      return [
        { tag: 'path', class: 'way', attributes: { d } },
        {
          tag: 'polygon',
          class: 'tip',
          attributes: {
            points: `${String(x2 - 5)},${String(y2 - 2)} ${String(x2 + 5)},${String(y2 - 2)} ${String(x2)},${String(y2 + 6)}`,
          },
        },
      ];
    }),
  );
  const width = inner + 8 + (lanes ? 14 + 10 * lanes : 0);
  const drawn = rows.flat().map((box): PictureElement => {
    const at = place.get(box.id)!;
    return {
      tag: 'g',
      class: box.look,
      children: [
        {
          tag: 'rect',
          attributes: {
            x: String(at.x),
            y: String(at.y),
            width: String(WIDTH),
            height: String(at.height),
            rx: box.look === 'edge' ? '16' : '4',
          },
        },
        {
          tag: 'text',
          attributes: { x: String(at.x + 10), y: String(at.y + 20) },
          children: [...box.lines, ...(box.mark ? [box.mark] : [])].map(
            (line, n): PictureElement => ({
              tag: 'tspan',
              ...(box.mark && n === box.lines.length && { class: 'mark' }),
              attributes: {
                x: String(at.x + 10),
                dy: n === 0 ? '0' : String(LINE),
              },
              children: [line],
            }),
          ),
        },
      ],
    };
  });

  const goesTo = (from: number) => {
    const to = [...(next.get(from) ?? [])].sort((a, b) =>
      a === END ? 1 : b === END ? -1 : a - b,
    );
    return to
      .map((one) =>
        one === END
          ? 'it ends'
          : one <= from
            ? `${String(one + 1)} again`
            : String(one + 1),
      )
      .join(', or ');
  };
  const inWords = [
    `${starts}. Then ${goesTo(START) || 'nothing'}.`,
    ...sites.map((site, at) => {
      const { mark } = markOf(at);
      return `${String(at + 1)}. ${saysOf(site, words.label)}${repeats(at) ? ', again and again' : ''}.${seen.includes(at) ? ` Then ${goesTo(at)}.` : ' It is in the program, and no example shows it.'}${mark && !unseen.includes(at) ? ` ${mark}.` : ''}`;
    }),
  ];
  return {
    children: [
      {
        tag: 'p',
        class: 'note',
        children: [
          'It is drawn from the examples the program was checked with, and shows what happens in those, not in every case.',
        ],
      },
      {
        tag: 'svg',
        class: 'flow',
        attributes: {
          viewBox: `0 0 ${String(width)} ${String(height)}`,
          width: String(width),
          height: String(height),
          role: 'img',
          'aria-label':
            'The steps of the workflow. The same stands below in words.',
        },
        children: [...arrows, ...drawn],
      },
      {
        tag: 'ul',
        class: 'words',
        children: inWords.map((line) => ({ tag: 'li', children: [line] })),
      },
    ],
  };
}
