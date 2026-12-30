/** COUNT-ORDER-2: why a count has to be made again, in words, and only what
 * the person who pressed may read. */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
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
import {
  adjustmentKey,
  ADJUSTMENT_PRESSES,
  type AdjustmentPress,
} from './stock-adjustment-press.js';
import { documentsOf, whatHappened } from './stock-number-trace.js';
import { mayReadMovements } from './stock-numbers-read.js';

/** What moved, for each of these lines: "Line 1, Bolt: taken from stock, 4 EA
 * (SLIP-7)." The papers and quantities only to who may read movements. */
export async function movedWords(
  reader: StockReader,
  view: RequestRuntimeView,
  source: PostedCounts,
  storage: StorageTargetPayloadV1,
  company: string,
  lines: readonly MovedLine[],
  names: Pick<Awaited<ReturnType<typeof stockNames>>, 'item'>,
): Promise<readonly string[]> {
  if (!lines.length) return [];
  const may = await mayReadMovements(
    reader.queryGateway,
    view,
    storage,
    company,
  );
  const moves = lines.flatMap((line) => line.moves);
  // By this person's own login: the module role reads no change history.
  const scope = trustedContextForRequestRuntimeView(view);
  const { documents, acts } = may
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
            acts: await actsBehind(client, view, documents),
          };
        },
      )
    : {
        documents: new Map<string, never>(),
        acts: new Map<string, AdjustmentPress>(),
      };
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
    const act = acts.get(move.source_id);
    const what = act
      ? ADJUSTMENT_PRESSES[act][move.quantity.startsWith('-') ? 'out' : 'into']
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
  for (const line of lines) {
    const told: string[] = [];
    if (may) for (const move of line.moves) told.push(await said(move));
    each.push(
      `Line ${line.line}, ${names.item(line)}${told.length ? `: ${told.join('; ')}` : ''}.`,
    );
  }
  return each;
}

/** How a line is counted again, once the count is open. */
export const COUNT_AGAIN =
  'press Edit, empty the physical count and save, then enter what is there now and save. Then review it again';

/** The refusal of Review in words, for the person who pressed; any other error
 * is null. */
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
  const others = Number(error.details.others);
  const sentence = [
    `Stock moved here after it was counted: ${lineWords(found)}.`,
    ...(await movedWords(reader, view, source, storage, company, shown, names)),
    `Nothing was changed. Count again: ${COUNT_AGAIN}.`,
    ...(others > 0
      ? [
          others === 1
            ? 'The other line keeps its figure, unless its goods move before then.'
            : 'The other lines keep their figures, unless their goods move before then.',
        ]
      : []),
  ].join(' ');
  return new InventoryPostingError(error.code, sentence, { sentence });
}

/** Which of these an act of the engine wrote (a move between two own companies,
 * a piece that became equipment), by the receipt of what made their document. */
async function actsBehind(
  client: PoolClient,
  view: RequestRuntimeView,
  documents: Awaited<ReturnType<typeof documentsOf>>,
): Promise<ReadonlyMap<string, AdjustmentPress>> {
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
    records.flatMap(({ recordId }) =>
      (Object.keys(ADJUSTMENT_PRESSES) as AdjustmentPress[]).map(
        (press) =>
          [adjustmentKey(press, recordId, 'make'), [recordId, press]] as const,
      ),
    ),
  );
  const scope = trustedContextForRequestRuntimeView(view);
  const { rows } = await client.query<{ key: string }>(
    `SELECT idempotency_key::text AS key FROM platform.semantic_operation_receipts
      WHERE tenant_id = $1 AND environment_id = $2
        AND action_id = ANY($3::text[]) AND idempotency_key = ANY($4::uuid[])`,
    [scope.tenantId, scope.environmentId, makes, [...made.keys()]],
  );
  return new Map(rows.map(({ key }) => made.get(key)!));
}
