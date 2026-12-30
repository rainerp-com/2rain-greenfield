/**
 * COUNT-ORDER-2: everything that happened since a count was made and stands in
 * the way of posting it, asked once and said at once: a person who takes one
 * line out is not sent back for the next.
 *
 * Asked by the engine under the stock locks, and by the page before the yes.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import {
  differs,
  linesWayOut,
  lineWords,
  restOf,
  settledLater,
  stockNames,
  TOLD,
  type PostedCounts,
  type PostingCount,
  type SettledLine,
  type StockReader,
} from './later-count.js';
import {
  adjustedSinceCounted,
  movedSinceCounted,
  type MovedLine,
  type StockMoves,
} from './moved-since-count.js';
import { COUNT_AGAIN, movedWords } from './moved-since-words.js';

export interface OvertakenCount extends PostingCount {
  /** In the books: the instant the count is booked at. Null outside them. */
  readonly bookedAt: string | null;
  readonly lines: readonly (PostingCount['lines'][number] & {
    readonly expected: string;
  })[];
}

/** Each line once, with the first of these reasons that holds for it. */
interface Overtaken {
  /** A later count, posted and standing, settled it. */
  readonly later: readonly SettledLine[];
  /** A person wrote the same difference down by hand since. */
  readonly adjusted: readonly MovedLine[];
  /** In the books: anything else of it moved since. */
  readonly moved: readonly MovedLine[];
  /** The refused lines in the order of the count. */
  readonly order: readonly string[];
  readonly takesBack: boolean;
  /** How many lines nothing stands against, and which of them differ. */
  readonly left: number;
  readonly differing: readonly string[];
}

/** Where the lines travel in the details of the refusal. */
const OVERTAKEN = 'overtaken';

/** The refusal of the engine and of the page, or null. Read as the module role.
 * The lines travel in the details as far as the page's own side, which names
 * what this person may read. */
export async function overtakenError(
  client: PoolClient,
  kept: { readonly counts: PostedCounts; readonly moves: StockMoves },
  scope: { readonly tenantId: string; readonly environmentId: string },
  count: OvertakenCount,
): Promise<InventoryPostingError | null> {
  const named = new Set<string>();
  const first = <Line extends { readonly line: string }>(
    lines: readonly Line[],
  ) => {
    const fresh = lines.filter(({ line }) => !named.has(line));
    for (const { line } of fresh) named.add(line);
    return fresh;
  };
  const at = {
    tenantId: scope.tenantId,
    environmentId: scope.environmentId,
    company: count.company,
    locationId: count.locationId,
  };
  const later = first(await settledLater(client, kept.counts, scope, count));
  const takesBack = count.takesBack !== null;
  // What a count takes back is its own movements, checked one by one.
  const adjusted = takesBack
    ? []
    : first(
        await adjustedSinceCounted(
          client,
          kept.moves,
          at,
          count.lines,
          count.countedAt,
        ),
      );
  const moved =
    takesBack || count.bookedAt === null
      ? []
      : first(
          await movedSinceCounted(
            client,
            kept.moves,
            at,
            count.lines,
            count.countedAt,
            count.bookedAt,
          ),
        );
  if (!named.size) return null;
  const others = count.lines.filter(({ line }) => !named.has(line));
  const found: Overtaken = {
    later,
    adjusted,
    moved,
    order: count.lines.flatMap(({ line }) => (named.has(line) ? [line] : [])),
    takesBack,
    left: others.length,
    differing: others.filter(differs).map(({ line }) => line),
  };
  return new InventoryPostingError(
    later.length ? 'INVENTORY_COUNTED_LATER' : 'INVENTORY_COUNT_EXPECTED_STALE',
    [
      later.length &&
        (takesBack
          ? 'a later posted count already counted what this one left, so it cannot be taken back alone'
          : 'a later posted count of the same stock stands, so this one would book its difference twice'),
      adjusted.length &&
        `an adjustment changed the stock of ${lineWords(adjusted)} after it was counted, so the same difference could be booked twice; count again`,
      moved.length &&
        `stock of ${lineWords(moved)} moved after it was counted; count again`,
    ]
      .filter(Boolean)
      .join('; '),
    { [OVERTAKEN]: JSON.stringify(found) },
  );
}

/** The refusal in words, for the person who pressed: every line that stands in
 * the way with its reason, and the way on. Any other error is null. */
export async function overtakenRefusal(
  error: unknown,
  reader: StockReader,
  view: RequestRuntimeView,
  source: PostedCounts,
  storage: StorageTargetPayloadV1,
  company: string,
): Promise<InventoryPostingError | null> {
  if (!(error instanceof InventoryPostingError) || !error.details[OVERTAKEN])
    return null;
  const found = JSON.parse(error.details[OVERTAKEN]) as Overtaken;
  const { later, adjusted, moved, left, differing } = found;
  const lineOf = new Map(
    [...later, ...adjusted, ...moved].map((line) => [line.line, line]),
  );
  const all = found.order.map((line) => lineOf.get(line)!);
  const told = {
    later: later.slice(0, TOLD),
    adjusted: adjusted.slice(0, TOLD),
    moved: moved.slice(0, TOLD),
  };
  const names = await stockNames(reader, view, source, company, [
    ...told.later,
    ...told.adjusted,
    ...told.moved,
    ...all.slice(0, TOLD),
  ]);
  const by = (one: SettledLine) => {
    const count = names.count(one.later);
    return count
      ? `count ${count.name}${count.moment ? ` of ${count.moment}` : ''}`
      : 'a later count you cannot open';
  };
  const settled =
    told.later
      .map((one) => `line ${one.line}, ${names.item(one)}, by ${by(one)}`)
      .join('; ') + restOf(later);
  if (found.takesBack) {
    const sentence = `This count cannot be taken back alone. What it left was counted again since: ${settled}. Taking it back would change stock that was counted. Nothing was posted and stock did not change. Take the later count back first. Or put this one away with Cancel count and, if something is still wrong, count again or write an adjustment.`;
    return new InventoryPostingError(error.code, sentence, { sentence });
  }
  const words = (lines: readonly MovedLine[]) =>
    movedWords(reader, view, source, storage, company, lines, names);
  const again = adjusted.length + moved.length > 0;
  // Nothing is offered that would leave a count with nothing to book, unless
  // counting again is the other way.
  const out = (again ? left > 0 : differing.length > 0)
    ? linesWayOut(all, names, left)
    : null;
  const [which, was, it] =
    differing.length > 1
      ? [`differences on lines ${differing.join(', ')}`, 'were', 'them']
      : [`difference on line ${differing.join('')}`, 'was', 'it'];
  const sentence = [
    ...(later.length
      ? [
          `This was counted again later, and that count is posted: ${settled}. Posting this one too would book the same difference twice.`,
        ]
      : []),
    ...(adjusted.length
      ? [
          `Stock was written off, added, moved to or from another of your companies, or became your own equipment here after it was counted: ${lineWords(adjusted)}.`,
          ...(await words(told.adjusted)),
          'Posting this count too could book the same difference twice.',
        ]
      : []),
    ...(moved.length
      ? [
          `Stock moved at this place after it was counted: ${lineWords(moved)}.`,
          ...(await words(told.moved)),
          'This company keeps its stock in the books, so a line posts only while its goods have not moved since it was counted.',
        ]
      : []),
    'Nothing was posted and stock did not change.',
    ...(again
      ? [
          ...(out ? [`To post the others, ${out.sentence}`] : []),
          `${out ? 'Or count' : 'Count'} again: press Return to counting. Then ${COUNT_AGAIN} and post.${out ? ' Review then asks for every other line too whose goods moved since it was counted.' : ''}`,
        ]
      : [
          out
            ? `The ${which} ${was} not booked either. To book ${it}, ${out.sentence}`
            : 'Put this count away with Cancel count.',
          'If something is still wrong, count again or write an adjustment.',
        ]),
  ].join(' ');
  return new InventoryPostingError(error.code, sentence, {
    sentence,
    ...out?.details,
  });
}
