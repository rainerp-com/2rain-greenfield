/** COUNT-ORDER-2: why a count has to be made again, in words, and only what
 * the person who pressed may read. */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { companyMoveKey } from './company-move-key.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import {
  lineWords,
  linesWayOut,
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
  const { documents, between } = may
    ? await withTrustedRequestTransaction(
        reader.pool,
        scope,
        async (client) => {
          const documents = await documentsOf(
            client,
            scope,
            storage,
            moves.map((move) => ({
              ...move,
              recorded: new Date(move.recorded),
            })),
          );
          return {
            documents,
            between: await betweenCompanies(client, view, documents),
          };
        },
      )
    : { documents: new Map<string, never>(), between: new Set<string>() };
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
    const what = between.has(move.source_id)
      ? move.quantity.startsWith('-')
        ? 'Moved to another of your companies'
        : 'Moved here from another of your companies'
      : whatHappened(move.role, move.quantity, move.source_type);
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
  // At Post the way back leads through Review, which gives the count a new
  // moment, so there the others keep their figures only by staying in it.
  const out = posting && others > 0 ? linesWayOut(found, names, others) : null;
  const again =
    'press Edit, empty the physical count and save, then enter what is there now and save. Then review it again';
  const sentence = [
    posting
      ? `Stock was written off, added, or moved to or from another of your companies here after it was counted: ${lineWords(found)}.`
      : `Stock moved here after it was counted: ${lineWords(found)}.`,
    ...each,
    ...(posting
      ? [
          'Posting this count too could book the same difference twice. Nothing was posted and stock did not change.',
          ...(out ? [`To post the others, ${out.sentence}`] : []),
          `${out ? 'Or count' : 'Count'} again: press Return to counting. Then ${again} and post.${out ? ' Review then asks for every other line too whose goods moved since it was counted.' : ''}`,
        ]
      : [
          `Nothing was changed. Count again: ${again}.`,
          ...(others > 0
            ? [
                others === 1
                  ? 'The other line keeps its figure, unless its goods move before then.'
                  : 'The other lines keep their figures, unless their goods move before then.',
              ]
            : []),
        ]),
  ].join(' ');
  return new InventoryPostingError(error.code, sentence, {
    sentence,
    ...out?.details,
  });
}

/** INTERCO-STOCK-1: which of these were written by a move between two own
 * companies, by the receipt of what made their document. */
async function betweenCompanies(
  client: PoolClient,
  view: RequestRuntimeView,
  documents: Awaited<ReturnType<typeof documentsOf>>,
): Promise<ReadonlySet<string>> {
  const records = [...documents.values()];
  const kinds = new Set(records.map(({ entityId }) => entityId));
  const makes = parsePinnedOperationCatalog(view.projections.operation.payload)
    .filter(
      ({ effect }) =>
        effect.kind === 'createRecordEffect' &&
        kinds.has(effect.entity.targetId),
    )
    .map(({ operationId }) => operationId);
  const made = new Map(
    records.map(({ recordId }) => [companyMoveKey(recordId, 'make'), recordId]),
  );
  const scope = trustedContextForRequestRuntimeView(view);
  const { rows } = await client.query<{ key: string }>(
    `SELECT idempotency_key::text AS key FROM platform.semantic_operation_receipts
      WHERE tenant_id = $1 AND environment_id = $2
        AND action_id = ANY($3::text[]) AND idempotency_key = ANY($4::uuid[])`,
    [scope.tenantId, scope.environmentId, makes, [...made.keys()]],
  );
  return new Set(rows.map(({ key }) => made.get(key)!));
}
