/**
 * WORDS-PLAIN: goods leave at what the books hold for them. Where an earlier
 * movement of the same goods still waits for the books, or their cost cannot be
 * told, the database refuses with the word it has for an arrival without a cost
 * (`stockAccounting.costHoldRefused`), and says beside it that goods LEAVE and
 * which documents wait. The generic sentence names none of them; the document's
 * own press names what this very person may open.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { stockedTypeBeside } from './inventory-write-invariants.js';
import { typeLabel } from './pick-list-read.js';
import {
  readRecordLabels,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';

/** A document whose entry waits, by the type and the ID the books keep. */
interface Waits {
  readonly type: string;
  readonly record: string;
  readonly item: string;
}
const HELPS =
  'Nothing was changed. Ask whoever looks after the application to release it into the books, then do this again. Typing a cost here does not help.';
const waitsSentence = (named: string | null) =>
  `${named ?? 'An earlier movement of these goods'} still waits for the books, so what these goods cost is not booked yet and they cannot leave. ${HELPS}`;
const UNTOLD =
  'What these goods cost cannot be told from the books, so they cannot leave: some of them came in without a known cost, or at costs in two currencies. Nothing was changed. Ask your bookkeeper. Typing a cost here does not help.';

const waitingOf = (detail: unknown): readonly Waits[] | null => {
  const [, told] =
    typeof detail === 'string'
      ? (/^leaving(?: (.+))?$/su.exec(detail) ?? [])
      : [];
  return typeof detail === 'string' && detail.startsWith('leaving')
    ? told
      ? (JSON.parse(told) as readonly Waits[])
      : []
    : null;
};

/** The refusal of goods that leave, or null for any other error. */
export function leavingUnpriced(error: unknown): InventoryPostingError | null {
  const { code, message, detail } = (error ?? {}) as Record<string, unknown>;
  if (code !== 'P0001' || message !== 'stockAccounting.costHoldRefused')
    return null;
  const waiting = waitingOf(detail);
  return (
    waiting &&
    new InventoryPostingError(
      'INVENTORY_STOCK_ACCOUNTING_REFUSED',
      waiting.length ? waitsSentence(null) : UNTOLD,
      waiting.length
        ? { reason: 'waitsForBooks', waiting: JSON.stringify(waiting) }
        : { reason: 'costUntold' },
    )
  );
}

/** The same with the names this person's own reads give. */
export async function namedWaits(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  error: unknown,
): Promise<unknown> {
  if (
    !(error instanceof InventoryPostingError) ||
    error.details.reason !== 'waitsForBooks'
  )
    return error;
  // The first that waits; once it is released, the next press names the next.
  const [first] = JSON.parse(error.details.waiting!) as readonly Waits[];
  const { type, record, item } = first!;
  const labels = async (entityId: string, id: string) =>
    (
      await readRecordLabels(
        queries,
        view,
        entityId,
        [id],
        company,
        true,
      ).catch(() => new Map<string, string>())
    ).get(id) ?? UNOPENABLE_RECORD;
  const [document, ware] = [
    await labels(type, record),
    await labels(stockedTypeBeside(type), item),
  ];
  const shown = (label: string) =>
    label !== UNOPENABLE_RECORD && label !== UNTITLED_RECORD;
  const named =
    document === UNOPENABLE_RECORD
      ? null
      : document === UNTITLED_RECORD
        ? `A record of “${typeLabel(view, type)}”`
        : `“${document}” of “${typeLabel(view, type)}”`;
  return new InventoryPostingError(
    error.code,
    waitsSentence(
      shown(ware)
        ? `${ware}: ${named ?? 'an earlier movement of these goods'}`
        : named,
    ),
    { reason: 'waitsForBooks' },
  );
}
