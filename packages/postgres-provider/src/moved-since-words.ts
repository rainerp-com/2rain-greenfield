/** COUNT-ORDER-2: why a count has to be made again, in words, and only what
 * the person who pressed may read. */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import {
  lineWords,
  stockNames,
  type PostedCounts,
  type StockReader,
} from './later-count.js';
import {
  MOVED,
  NAMED,
  type Move,
  type MovedLine,
} from './moved-since-count.js';
import {
  readRecordLabels,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { documentsOf, whatHappened } from './stock-number-trace.js';
import { mayReadMovements } from './stock-numbers-read.js';

/** The refusal in words, for the person who pressed; any other error is null. */
export async function movedSinceRefusal(
  error: unknown,
  reader: StockReader,
  view: RequestRuntimeView,
  source: PostedCounts,
  storage: StorageTargetPayloadV1,
  company: string,
): Promise<InventoryPostingError | null> {
  if (!(error instanceof InventoryPostingError) || !error.details[MOVED])
    return null;
  const found = JSON.parse(error.details[MOVED]) as readonly MovedLine[];
  const shown = found.slice(0, NAMED);
  const names = await stockNames(reader, view, source, company, shown);
  const may = await mayReadMovements(
    reader.queryGateway,
    view,
    storage,
    company,
  );
  const moves = shown.flatMap((line) => line.moves);
  // By this person's own login: the module role reads no change history.
  const scope = trustedContextForRequestRuntimeView(view);
  const documents = may
    ? await withTrustedRequestTransaction(reader.pool, scope, (client) =>
        documentsOf(
          client,
          scope,
          storage,
          moves.map((move) => ({
            ...move,
            recorded: new Date(move.recorded),
          })),
        ),
      )
    : new Map<string, never>();
  /** What it was, how much of it, and on which paper this person finds it. */
  const said = async (move: Move) => {
    const paper = documents.get(move.id);
    const label =
      paper &&
      (
        await readRecordLabels(
          reader.queryGateway,
          view,
          paper.entityId,
          [paper.recordId],
          company,
          true,
        )
      ).get(paper.recordId);
    const again = paper?.entityId === source.entityId;
    const what = whatHappened(move.role, move.quantity, move.source_type);
    // What a count found is not told: the next counter would count to it.
    return (
      (again
        ? 'counted again'
        : `${what.charAt(0).toLowerCase()}${what.slice(1)}, ${move.quantity.replace('-', '')} ${move.unit}`) +
      (label && label !== UNOPENABLE_RECORD && label !== UNTITLED_RECORD
        ? ` (${label})`
        : '')
    );
  };
  const each: string[] = [];
  for (const line of shown) {
    const told: string[] = [];
    if (may) for (const move of line.moves) told.push(await said(move));
    each.push(
      `Line ${line.line}, ${names.item(line)}${told.length ? `: ${told.join('; ')}` : ''}.`,
    );
  }
  const posting = error.details.posting === 'yes';
  const others = Number(error.details.others);
  const sentence = [
    posting
      ? `Stock was written off or added here by hand after it was counted: ${lineWords(found)}.`
      : `Stock moved here after it was counted: ${lineWords(found)}.`,
    ...each,
    posting
      ? 'Posting this count too could book the same difference twice. Nothing was posted and stock did not change. Press Return to counting.'
      : 'Nothing was changed.',
    `Count again: press Edit, empty the physical count and save, then enter what is there now and save. Then review it again${posting ? ' and post' : ''}.`,
    ...(others > 0
      ? [
          others === 1
            ? 'The other line keeps its figure.'
            : 'The other lines keep their figures.',
        ]
      : []),
  ].join(' ');
  return new InventoryPostingError(error.code, sentence, { sentence });
}
