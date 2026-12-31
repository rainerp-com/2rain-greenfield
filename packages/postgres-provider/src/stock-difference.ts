import {
  buttonNamed,
  whereButton,
} from '../../canonical-model/src/button-words.js';
import { companyMomentWords } from '../../runtime/src/company-time.js';
import { nothingSaysCosts } from '../../runtime/src/item-costs.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { goodsMarkColumns } from './result-marks.js';
import { randomUUID } from 'node:crypto';

import { escapeIdentifier, type Pool } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';

import {
  parseStockDifferenceInput,
  STATED_COST,
  STOCK_DIFFERENCE_INPUT,
  type StatedStockCost,
  type StockDifferenceInput,
} from '../../canonical-model/src/stock-difference.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationExecutionRequest,
  type TaskStepPreview,
  type TaskStepPreviewRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { approvalRequired } from './document-stock.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { linesTakenOutWords } from './count-lines-out.js';
import { getOf } from './line-stock-position-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { stockInBooks } from './record-merge-carry.js';
import { reservedFor, reservedForWords } from './reserved-unit-refusal.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { LEDGER_STOCK_SETUP_CAPABILITY_ID } from './stock-setup-review.js';
import type { LegacyStockApproval } from './stock-accounting-approval.js';

/**
 * COUNT-BOOKS-1: a count, scrap or damage in a company that keeps its stock in
 * the books. The database (0299 `stock_difference_*`) values and books it;
 * this file asks it what a document would book, in words, before the yes, and
 * hands the yes over. In any other company every function here answers null
 * and the document posts exactly as it always did.
 */
export type DifferenceEffect = 'adjustment' | 'correction' | 'count';
export interface DifferenceDocument {
  readonly company: string;
  readonly effect: DifferenceEffect;
  readonly entityId: string;
  /** The document itself, where a page shows it before the yes. */
  readonly recordId?: string;
  /** The instant the movements are effective at; null: when it is posted. */
  readonly effectiveAt: string | null;
  readonly countedAt?: string;
  /** Takes back an earlier count whole: nothing is valued anew. */
  readonly reversal: boolean;
  readonly opening: boolean;
  /** MOVE-IN-1: a count of opening stock, or its undo: when it is booked. */
  readonly openingAt?: string;
  readonly lines: readonly {
    readonly id: string;
    readonly number: string;
    readonly itemId: string;
    readonly locationId: string;
    readonly unitId: string;
    readonly quantity: string;
    readonly trackingNumber: string | null;
  }[];
}

const OPENING =
  'This company keeps its stock in the books, so opening stock cannot be entered as an adjustment. Nothing was changed. Enter it as a stock count of the type “Opening inventory”, which asks what each item costs.';

const SENTENCES: Readonly<Record<string, string>> = {
  'stockDifference.notOpen':
    'This company keeps its stock in the books. Posting counts and stock adjustments into the books is not open here yet. Nothing was changed. The owner can ask whoever set this system up to open it.',
  'stockDifference.unread':
    'Nobody has read yet what this would book, so nothing was posted and stock did not change. Open the document and press Post there: it shows the figures first.',
  'stockDifference.noAccount': `This company keeps its stock in the books and has no account for stock differences yet, so nothing was posted and stock did not change. Use ${buttonNamed('putAccount')} to add one of the kind stock_differences, for example 5200 Stock differences. ${whereButton('putAccount')}`,
  'stockDifference.manyAccounts': `This company has more than one active account for stock differences, so nothing was posted and stock did not change. Use ${buttonNamed('putAccount')} to switch off all but one. ${whereButton('putAccount')}`,
  'stockDifference.costNeeded':
    'Something was found that has no known cost, so nothing was posted and stock did not change. Open Post again and enter what one costs.',
  'stockDifference.costInvalid':
    'A cost is a number with at most six decimals and a currency this company can book. Nothing was changed.',
  'stockDifference.costKnown':
    'A product that had no known cost has one now. Nothing was changed. Review the figures again.',
  'stockDifference.changed':
    'What this would book changed since you read it. Nothing was changed. Review the figures again.',
  'stockDifference.costUnknown':
    'The cost of a missing product is not known exactly: an earlier movement of it still waits for the books, or it was bought in two currencies. Nothing was posted and stock did not change.',
  'stockDifference.currencies':
    'The products on this document are kept in different currencies, and one entry has one currency. Nothing was posted and stock did not change. Use one document for each currency.',
  'stockDifference.costRight':
    'Something was found that has no known cost, and only a person who may see what items cost can state one. Nothing was posted and stock did not change. Ask somebody with that right to post this. While no record type brings goods in at a cost, only the owner can, and after such a type was taken out only an owner who could read it.',
  'stockDifference.leftSince':
    'Stock that was found on this count has left since, so the count cannot be reversed. Nothing was changed. Count these products again instead.',
  'stockOpening.notOpen':
    'Bringing opening stock into the books is not open here yet. Nothing was changed. The owner can ask whoever set this system up to open it.',
  'stockOpening.noAccount': `This company has no account for opening balances yet, so nothing was posted and stock did not change. Use ${buttonNamed('putAccount')} to add one of the kind opening_balance, for example 3900 Opening balance equity. ${whereButton('putAccount')}`,
  'stockOpening.manyAccounts': `This company has more than one active account for opening balances, so nothing was posted and stock did not change. Use ${buttonNamed('putAccount')} to switch off all but one. ${whereButton('putAccount')}`,
  'stockOpening.costNeeded':
    'Opening stock needs what one costs for every line. Nothing was posted and stock did not change. Open Post again and enter it.',
  'stockOpening.onlyAdds':
    'Opening stock only adds stock. Nothing was posted and stock did not change.',
  'stockOpening.sealed':
    'The start of the books is closed for opening amounts. Nothing was posted and stock did not change.',
};

const OPENING_ITEM = /^stockOpening\.(moved|followed): ([0-9a-f-]{36})$/u;
/** MOVE-IN-1: the item an opening refusal names, for its name in words. */
export const openingItem = (message: string): string | null =>
  OPENING_ITEM.exec(message)?.[2] ?? null;

/** The database's refusal in words, or null when it is not one of these. */
export function stockDifferenceSentence(message: string): string | null {
  const closed =
    /^stockDifference\.closed: (\d{4}-\d{2}-\d{2}) (\d{4}-\d{2}-\d{2})$/u.exec(
      message,
    );
  const currency = /^stockDifference\.otherCurrency: ([A-Z or]+)$/u.exec(
    message,
  );
  const opening = OPENING_ITEM.exec(message);
  if (opening)
    return opening[1] === 'moved'
      ? '{item} has moved already in this company, so it can no longer be brought in as opening stock. Nothing was posted and stock did not change. Take it off this count, and count it with a count of another type: the difference is booked at once.'
      : '{item} moved after this opening stock was brought in, so it cannot be taken back. Nothing was changed. Count it again with a count of another type instead.';
  const reached = /^stockOpening\.notReached: (\d{4}-\d{2}-\d{2})$/u.exec(
    message,
  );
  if (reached)
    return `Opening stock is booked on ${reached[1]!}, the day before your books start, and that day is not over yet. Nothing was posted and stock did not change.`;
  if (currency)
    return `This product is kept in ${currency[1]!}, so what one costs has to be stated in ${currency[1]!}. Nothing was posted and stock did not change.`;
  if (closed)
    return `This would be booked on ${closed[1]!}, and the books are closed through ${closed[2]!}. Nothing was posted and stock did not change. Reopen the month, or count again on an open day.`;
  return SENTENCES[message] ?? null;
}

const refusal = (sentence: string) =>
  new InventoryPostingError('INVENTORY_STOCK_ACCOUNTING_REFUSED', sentence, {
    sentence,
  });

const inBooks = (
  context: PostgresCapabilityOperationExecutorContext,
  request: Pick<TaskStepPreviewRequest, 'context'>,
  company: string,
) =>
  withTrustedRequestTransaction(context.pool, request.context, (client) =>
    withModuleRuntimeRole(client, () => stockInBooks(client, company)),
  );
export const companyKeepsStockInBooks = inBooks;

const FIRST_STOCK =
  "Do you want this company's stock in the books? Choose the two accounts first; after the first count it is no longer possible.";

/** FIRST-STOCK-1: said once, before the first stock of a company comes in outside
 * its books. Null: it is in them, something moved here already, or the design
 * has no task that chooses the accounts. */
export async function firstStockWords(
  context: PostgresCapabilityOperationExecutorContext,
  request: Pick<TaskStepPreviewRequest, 'context' | 'view'>,
  storage: StorageTargetPayloadV1,
  company: string,
): Promise<string | null> {
  const movement = storage.entities.find((e) => e.factStorage);
  if (
    !movement ||
    !parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    ).some(
      (operation) =>
        operation.lifecycle === 'active' &&
        operation.effect.kind === 'registeredCapabilityEffect' &&
        operation.effect.capability.targetId ===
          LEDGER_STOCK_SETUP_CAPABILITY_ID,
    )
  )
    return null;
  return withTrustedRequestTransaction(
    context.pool,
    request.context,
    (client) =>
      withModuleRuntimeRole(client, async () => {
        if (await stockInBooks(client, company)) return null;
        const { rows } = await client.query<{ moved: boolean }>(
          `SELECT EXISTS (SELECT FROM north_star_module.${escapeIdentifier(movement.physicalTableName)}
             WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)) AS moved`,
          [request.context.tenantId, request.context.environmentId, company],
        );
        return rows[0]!.moved ? null : FIRST_STOCK;
      }),
  );
}

/** MOVE-IN-1: the instant a count of opening stock is booked at, or null when
 * it is none: outside the books, or not opened here. `source`: the count that
 * is taken back, which is asked for what it was. */
export const stockOpeningAt = (
  context: PostgresCapabilityOperationExecutorContext,
  request: Pick<TaskStepPreviewRequest, 'context'>,
  company: string,
  source: string | null,
): Promise<string | null> =>
  withTrustedRequestTransaction(
    context.pool,
    request.context,
    async (client) =>
      (
        await client.query<{ at: Date | null }>(
          'SELECT platform.stock_opening_at($1,$2) AS at',
          [company, source],
        )
      ).rows[0]!.at?.toISOString() ?? null,
  );

/** The person's yes for one document, or undefined outside the books. */
export async function differenceApproval(
  context: PostgresCapabilityOperationExecutorContext,
  request: RegisteredCapabilityOperationExecutionRequest,
  document: DifferenceDocument,
): Promise<LegacyStockApproval> {
  const said = parseStockDifferenceInput(
    (request.input as Readonly<Record<string, unknown>>)[
      STOCK_DIFFERENCE_INPUT
    ],
  );
  if (!said)
    throw new InventoryPostingError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'the figures confirmed with this document are malformed',
    );
  if (!(await inBooks(context, request, document.company))) {
    if (Object.keys(said).length)
      throw new InventoryPostingError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'this company books no stock differences',
      );
    return undefined;
  }
  if (document.opening) throw refusal(OPENING);
  // Throws unless this very input was confirmed by this person. The stored yes
  // names that confirmation. Its own key is new for each try: a count is booked
  // at the instant of the try, so a second one is not the first one again.
  const confirmationId = context.verifyConfirmation?.(
    request.view,
    request.definition,
    request.input,
    request.confirmationGrant ?? null,
  );
  if (!confirmationId || !context.approvalPool) return approvalRequired();
  return {
    lineSetDigest: undefined,
    grantId: randomUUID(),
    confirmationId,
    issuer: context.approvalPool,
    operationId: request.definition.operationId,
    fence: request.view.pointer.fence,
    binding: {
      bindingVersion: 'stockAccounting/v1',
      familyId: document.entityId,
      effect: document.effect,
      assetRole: 'northstar.ledger:role.inventory_asset',
      counterRole: document.openingAt
        ? 'northstar.ledger:role.opening_balance'
        : 'northstar.ledger:role.stock_differences',
    },
    ...(document.openingAt && { openingAt: document.openingAt }),
    difference: said,
  };
}

/** The refusals of the posting itself that a counter has to act on, naming the
 * product where the kernel named it. Anything else stays as it is. */
export async function differenceRefusal(
  error: unknown,
  document: DifferenceDocument,
  nameOf: (itemId: string) => Promise<string>,
  holders: (error: InventoryPostingError) => Promise<string>,
): Promise<unknown> {
  if (!(error instanceof InventoryPostingError) || error.details.sentence)
    return error;
  const counts = document.effect !== 'adjustment';
  const again = counts
    ? 'Press Return to counting, count what moved again, then review and post.'
    : 'Set its date and time to now and post it again.';
  const { itemId, trackingNumber } = error.details;
  const line = document.lines.find(
    (l) =>
      l.itemId === itemId &&
      (!trackingNumber ||
        !l.trackingNumber ||
        l.trackingNumber === trackingNumber),
  );
  const named = async () =>
    line
      ? `Line ${line.number}, ${await nameOf(line.itemId)}${trackingNumber ? ` number ${trackingNumber}` : ''}`
      : 'A product';
  // Stock that is gone already is the plainest sign that something followed.
  if (
    document.openingAt &&
    document.reversal &&
    error.code === 'INVENTORY_STOCK_NEGATIVE'
  ) {
    const said = 'stockOpening.followed: 00000000-0000-0000-0000-000000000000';
    const words = stockDifferenceSentence(said)!.replace(
      '{item}',
      await named(),
    );
    return new InventoryPostingError(error.code, words, {
      ...error.details,
      sentence: words,
    });
  }
  const sentence =
    error.details.reason === 'openingItem'
      ? error.message
          .slice(error.code.length + 2)
          .replace(
            '{item}',
            typeof itemId === 'string' ? await nameOf(itemId) : 'A product',
          )
      : error.details.reason === 'costOrder' ||
          error.code === 'INVENTORY_COUNT_EXPECTED_STALE'
        ? `Stock of a product on this document moved ${counts ? 'at this place after it was counted' : 'after the time it states'}. Nothing was posted and stock did not change. ${again}`
        : error.code === 'FULFILLMENT_RESERVATION_SHORTAGE'
          ? `${await named()}: fewer would be left than are held for ${await holders(error)}. Nothing was posted and stock did not change. Let go of that first, then post again.`
          : error.code === 'INVENTORY_STOCK_ACCOUNTING_REFUSED'
            ? error.message.slice(error.code.length + 2)
            : null;
  return sentence
    ? new InventoryPostingError(error.code, sentence, {
        ...error.details,
        sentence,
      })
    : error;
}

interface Previewed {
  readonly account: { readonly code: string; readonly name: string };
  readonly needed: readonly string[];
  readonly currency: string | null;
  /** By line that needs a cost: the one currency its product has. */
  readonly currencies?: Readonly<Record<string, string>>;
  readonly day: string;
  readonly mayState: boolean;
  readonly withheld?: true;
  readonly digest?: string;
  readonly lines?: Readonly<
    Record<string, { currency: string; scale: number; minor: string }>
  >;
}

const money = (minor: bigint, scale: number, currency: string) => {
  const digits = (minor < 0n ? -minor : minor)
    .toString()
    .padStart(scale + 1, '0');
  const cents = scale ? '.' + digits.slice(-scale) : '';
  return `${currency} ${minor < 0n ? '-' : ''}${scale ? digits.slice(0, -scale) : digits}${cents}`;
};

/** "3.25", or "CAD 3.25" where the company books in more than one currency. */
function statedCost(
  typed: string,
  currency: string | null,
): StatedStockCost | null {
  const match = /^(?:([A-Za-z]{3})\s+)?(\S+)$/u.exec(typed.trim());
  const code = match?.[1]?.toUpperCase() ?? currency;
  return match && code && STATED_COST.test(match[2]!)
    ? { unitCost: match[2]!, currency: code }
    : null;
}

/** What Post would book, for the page that asks for the yes. */
export async function previewDifference(
  context: PostgresCapabilityOperationExecutorContext,
  request: Omit<TaskStepPreviewRequest, 'recordId' | 'expectedRevision'>,
  document: DifferenceDocument,
  nameOf: (itemId: string) => Promise<string>,
  holders: (error: InventoryPostingError) => Promise<string>,
  translate: (error: unknown) => unknown,
): Promise<TaskStepPreview | null> {
  if (!(await inBooks(context, request, document.company))) return null;
  if (document.opening) return { kind: 'refused', message: OPENING };
  // MOVE-IN-1: what was there when the books started, at a stated cost.
  const opens = document.openingAt !== undefined;
  const wants = opens
    ? 'needs what one costs'
    : 'was found and has no known cost';
  const different = document.lines.filter(
    (l) => !/^-?0(?:\.0+)?$/u.test(l.quantity),
  );
  const names = new Map<string, string>();
  for (const { itemId } of different)
    if (!names.has(itemId)) names.set(itemId, await nameOf(itemId));
  const label = (line: DifferenceDocument['lines'][number]) =>
    names.get(line.itemId)! +
    (line.trackingNumber === null ? '' : ` ${line.trackingNumber}`);
  const quantity = (line: DifferenceDocument['lines'][number]) =>
    `${line.quantity.startsWith('-') ? '' : '+'}${line.quantity} ${line.unitId}`;
  const ask = (
    stated: Readonly<Record<string, StatedStockCost>>,
    lines = document.lines,
  ) =>
    withTrustedRequestTransaction(
      context.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ preview: Previewed | null }>(
            opens
              ? 'SELECT platform.stock_opening_preview($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) AS preview'
              : 'SELECT platform.stock_difference_preview($1,$2,$3,$4,$5,$8,$6::jsonb,$7::jsonb) AS preview',
            [
              request.view.release.releaseId,
              request.view.pointer.fence,
              request.definition.operationId,
              document.company,
              document.entityId,
              JSON.stringify(
                lines.map((l) => ({
                  line: l.id,
                  item: l.itemId,
                  location: l.locationId,
                  unit: l.unitId,
                  quantity: l.quantity,
                })),
              ),
              JSON.stringify(stated),
              ...(opens
                ? []
                : [document.effectiveAt ?? context.currentInstant()]),
            ],
          )
        ).rows[0]!.preview,
    );
  /** A refusal of the database in words; anything else is thrown on. */
  const said = async (error: unknown): Promise<TaskStepPreview> => {
    const refused = await differenceRefusal(
      translate(error),
      document,
      nameOf,
      holders,
    );
    if (refused instanceof InventoryPostingError && refused.details.sentence)
      return { kind: 'refused', message: refused.details.sentence };
    throw error;
  };
  if (document.reversal) {
    // Asked with no lines: whether it is open here and has its account. The
    // undo of opening stock is asked with them: whether something followed.
    try {
      if (!(await ask({}, opens ? document.lines : []))) return null;
    } catch (error) {
      return said(error);
    }
    return {
      kind: 'preview',
      summary: opens
        ? 'This takes back the opening entry of the count it reverses, to the cent, on the same accounts and the same day.'
        : 'This takes back the entry of the count it reverses, to the cent, on the same accounts.',
      columns: ['Line', 'Product', 'Difference'],
      rows: different.map((l) => [l.number, label(l), quantity(l)]),
    };
  }
  let preview: Previewed | null;
  const foundCosts: Record<string, StatedStockCost> = {};
  try {
    preview = await ask({});
    if (!preview) return null;
    if (preview.needed.length) {
      const currencies = preview.currencies ?? {};
      const currencyOf = (line: string) =>
        currencies[line] ?? preview!.currency;
      const asked = document.lines.filter((l) =>
        preview!.needed.includes(l.id),
      );
      if (!preview.mayState)
        return {
          kind: 'refused',
          message: `${asked.map((l) => `Line ${l.number}, ${label(l)}, ${wants}.`).join(' ')} ${
            nothingSaysCosts(request.view)
              ? 'No record type brings goods in at a cost now, so only the owner can state one, and after such a type was taken out only an owner who could read it. Until then'
              : 'Only a person who may see what items cost can state one: ask somebody with that right to post this. Until then'
          } it waits. Nothing was posted and stock did not change.`,
        };
      const asks = asked.map((l) => ({
        id: l.id,
        label: `Line ${l.number} · ${label(l)} · ${quantity(l)}${opens ? '' : ' found, no known cost'} · what one costs${currencyOf(l.id) ? ` in ${currencyOf(l.id)!}` : ', with its currency, such as CAD 3.25'}`,
      }));
      const missing: string[] = [];
      for (const line of asked) {
        const typed = request.answers?.[line.id]?.trim() ?? '';
        const currency = currencyOf(line.id);
        const cost = statedCost(typed, currency);
        if (cost) foundCosts[line.id] = cost;
        else
          missing.push(
            typed
              ? !currency && STATED_COST.test(typed)
                ? `Line ${line.number}, ${label(line)}: “${typed}” needs its currency, such as CAD ${typed}.`
                : `Line ${line.number}, ${label(line)}: “${typed}” is not a cost.`
              : `Line ${line.number}, ${label(line)}, ${wants}.`,
          );
      }
      if (missing.length)
        return {
          kind: 'refused',
          message: `${missing.join(' ')} This waits until somebody gives it a cost: open Post again and enter what one costs. Nothing was posted and stock did not change.`,
          asks,
        };
      preview = (await ask(foundCosts))!;
    }
  } catch (error) {
    return said(error);
  }
  const account = `${preview.account.code} ${preview.account.name}`;
  const amounts = preview.lines ?? {};
  const total = (sign: 1n | -1n) =>
    Object.values(amounts).reduce((sum, { minor }) => {
      const cents = BigInt(minor) * sign;
      return cents > 0n ? sum + cents : sum;
    }, 0n);
  const [first] = Object.values(amounts);
  const sums = first && {
    out: money(total(-1n), first.scale, first.currency),
    in: money(total(1n), first.scale, first.currency),
  };
  const less = different.some((l) => l.quantity.startsWith('-'));
  const more = different.some((l) => !l.quantity.startsWith('-'));
  const countedZone = document.countedAt
    ? await withTrustedRequestTransaction(
        context.pool,
        request.context,
        async (client) =>
          (await companyAccountHorizon(client, document.company)).zone,
      )
    : null;
  const summary = !different.length
    ? 'Nothing is different, so no entry is booked.'
    : opens
      ? `${sums?.in ?? 'Nothing'} comes into Inventory against ${account}. Booked on ${preview.day}, the day before your books start. Sales, purchases and tax are not touched.`
      : [
          less &&
            `${sums ? sums.out : 'The cost of what is gone'} goes from Inventory to ${account}.`,
          more &&
            `${sums ? sums.in : 'The cost of what was found'} goes from ${account} to Inventory.`,
          preview.withheld && 'The amounts are not shown to you.',
          document.countedAt
            ? `Counted ${companyMomentWords(document.countedAt, countedZone)}, booked on the day you post it.`
            : `Booked on ${preview.day}, the day this document states.`,
        ]
          .filter(Boolean)
          .join(' ');
  // SHOP-RESULT-2: whose cost it will be; opening stock is no cost.
  const marked = opens
    ? undefined
    : await goodsMarkColumns(
        context.pool,
        request.context,
        request.view,
        document.company,
        different.map((l) => ({
          movement: l.id,
          lineEntity: '',
          line: l.id,
          entity: document.entityId,
          ...(document.recordId !== undefined && {
            record: document.recordId,
          }),
          location: l.locationId,
        })),
      );
  const input: StockDifferenceInput = {
    ...(Object.keys(foundCosts).length && { foundCosts }),
    ...(preview.digest && { digest: preview.digest }),
  };
  return {
    kind: 'preview',
    summary,
    columns: [
      'Line',
      'Product',
      'Difference',
      ...(preview.withheld ? [] : ['Inventory changes by']),
      ...(marked?.columns ?? []),
    ],
    rows: different.map((l, at) => {
      const amount = amounts[l.id];
      return [
        l.number,
        label(l),
        quantity(l),
        ...(preview.withheld
          ? []
          : [
              amount
                ? money(BigInt(amount.minor), amount.scale, amount.currency)
                : '—',
            ]),
        ...(marked?.cells[at] ?? []),
      ];
    }),
    ...(Object.keys(input).length && {
      carries: {
        [STOCK_DIFFERENCE_INPUT]: input as unknown as ImmutableJsonValue,
      },
    }),
  };
}

/** Who holds the stock in the way, as this person's own reads name them. */
export const stockHolders =
  (
    context: PostgresCapabilityOperationExecutorContext,
    view: TaskStepPreviewRequest['view'],
    company: string,
  ) =>
  async (error: InventoryPostingError) =>
    reservedForWords(
      await reservedFor(context.queryGateway, view, company, error),
    );

type NameReads = Pick<
  PostgresCapabilityOperationExecutorContext,
  'queryGateway'
>;
const namesOf =
  (local: string, words: string) =>
  (
    context: NameReads,
    view: TaskStepPreviewRequest['view'],
    entityId: string,
  ) =>
  async (recordId: string): Promise<string> => {
    const ns = entityId.split(':')[0]!;
    try {
      const read = await context.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: getOf(`${ns}:entity.${local}`),
        arguments: { recordId, includeArchived: true },
      });
      const name = read.records[0]?.values[`${ns}:field.${local}_name`];
      return typeof name === 'string' && name ? name : `a ${words}`;
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError)
        return `a ${words} you may not open`;
      throw error;
    }
  };
/** A product's, or a place's, name as this person's own reads show it. */
export const productNames = namesOf('item', 'product');
export const placeNames = namesOf('location', 'place');

/**
 * What a posted count or stock document booked, for its own page: sentences,
 * and none of the books outside them. A count says too what was taken out of it. The entry, the amounts and a cost somebody
 * stated only for a person who may read what items cost.
 */
export function stockDifferenceRead(
  pool: Pool,
  queryGateway: PostgresCapabilityOperationExecutorContext['queryGateway'],
) {
  type Page = readonly [
    view: TaskStepPreviewRequest['view'],
    company: string,
    entityId: string,
    recordId: string,
  ];
  return async (...page: Page): Promise<readonly string[]> => [
    ...(await booking(...page)),
    ...(await linesTakenOutWords(pool, queryGateway, ...page)),
  ];
  async function booking(
    ...[view, company, entityId, recordId]: Page
  ): Promise<readonly string[]> {
    const booked = await withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{
            booked: {
              readonly bookedOn: string;
              readonly countedOn: string | null;
              readonly opening: boolean;
              readonly withheld?: true;
              readonly entry?: number | null;
              readonly by?: string | null;
              readonly lines?: readonly {
                readonly line: string;
                readonly item: string;
                readonly quantity: string;
                readonly currency: string;
                readonly scale: number;
                readonly minor: string;
                readonly stated: StatedStockCost | null;
              }[];
            } | null;
          }>(
            'SELECT platform.stock_difference_read($1,$2,$3,$4,$5,$6) AS booked',
            [
              view.release.releaseId,
              view.pointer.fence,
              `${entityId.replace(':entity.', ':query.')}_get`,
              company,
              entityId,
              recordId,
            ],
          )
        ).rows[0]!.booked,
    );
    if (!booked) return [];
    const counted = booked.countedOn ? `; counted on ${booked.countedOn}` : '';
    if (booked.withheld)
      return [
        `Its difference was booked on ${booked.bookedOn}${counted}. The amounts are not shown to you.`,
      ];
    const nameOf = productNames({ queryGateway }, view, entityId);
    const lines: string[] = [];
    for (const line of booked.lines ?? []) {
      const { stated } = line;
      lines.push(
        `Line ${line.line}, ${await nameOf(line.item)}: ${line.quantity.startsWith('-') ? '' : '+'}${line.quantity}, ${money(BigInt(line.minor), line.scale, line.currency)}.${stated ? ` The cost of ${stated.currency} ${stated.unitCost} each was stated by ${booked.by ?? 'the person who posted it'}.` : ''}`,
      );
    }
    if (booked.opening)
      return [
        booked.entry
          ? `This opening stock was booked on ${booked.bookedOn} as journal entry ${String(booked.entry)}.`
          : `This opening stock counts from ${booked.bookedOn}, and there was nothing to book.`,
        ...lines,
      ];
    return [
      booked.entry
        ? `Its difference was booked on ${booked.bookedOn} as journal entry ${String(booked.entry)}${counted}.`
        : `It was posted on ${booked.bookedOn}${counted}, and there was nothing to book.`,
      ...lines,
    ];
  }
}
