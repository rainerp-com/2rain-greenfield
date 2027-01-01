import {
  BILLING_GENERATE_CAPABILITY,
  BILLING_QUOTE_CAPABILITY,
  BILLING_TERMS_CAPABILITY,
} from './billing.js';
import { LEGACY_RECEIVABLES_SOURCE } from './customer-statement.js';
import {
  POSTING_KERNEL_LEDGER_FAMILIES,
  STOCK_MOVEMENT_FAMILY,
} from './inventory-document-posting.js';
import { LEDGER_DOCUMENT_POSTING_ENGINE } from './ledger-document-posting.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from './line-stock.js';
import moduleWriters from './module-wide-writers.json' with { type: 'json' };
import stockRoutes from './stock-accounting-routes.json' with { type: 'json' };
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * FAB-GAPS-3 F1 (design note §2, design-read amendments 2-4): what a
 * registered capability operation INSERTS into module records, as the
 * capability declares it, instead of "every record type of the module of its
 * target". A total refuses to count a record type a server writer inserts
 * past the generic create (which holds the parent lock and the line maximum,
 * ADR-0094 obligation 9); a writer that inserts nothing there must not put
 * every tenant type under that refusal.
 *
 * Keyed by (capability ID, operation variant). Most capabilities have one
 * variant (`*`); docgen's one ID carries `create` and `bill` (X5-DOCGEN-2),
 * read from the operation's declared generation; the stock posting engine's
 * one ID carries the effect of an owner's stock document (`receive`,
 * `transfer`, ...), read from the operation's declared posting, and `*` for
 * the supplied stock commands (TOTALS-KEPT-1).
 *
 * The default for a capability without a row, or an unlisted variant, is
 * `unknown` = today's module-wide rule (fail closed). A unit test lists every
 * capability ID the code base registers and fails until each has a row.
 *
 * The rule for narrowing (review follow-up 3): no row may be narrowed from
 * `unknown` unless its capability declares every stage move it makes. A
 * capability that declares no moves can still move a record's stage through
 * the state writer (`record-state-move.ts` refuses an undeclared move only
 * when the operation declares some move or the type carries an approval),
 * without the parent lock a stage total needs, and `aggregateStageField`
 * cannot see it. So a narrowed row states `moves`: `none` (it moves no
 * stage; its executor does not use the state writer) or `declared` (every
 * move is in the operation's `effect.transitions`, or is the one move its
 * declared posting names (`documentPosting.state`); `aggregateStageField`
 * reads both and refuses). A narrowed row without `moves`
 * is read as `unknown` (fail closed).
 */
export type CapabilityInserts =
  | { readonly kind: 'none' }
  | { readonly kind: 'entities'; readonly ids: readonly string[] }
  | { readonly kind: 'unknown' };

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Operation = PackageV6['operations'][number];
type Revision = Pick<
  PackageV6,
  'relations' | 'entities' | 'operations' | 'permissions' | 'queries'
>;

/**
 * How a row decides the inserted record types:
 * - `none`: writes platform tables only, or moves its host through the
 *   generic transition, or inserts through the line type's generic create
 *   (which locks the parent and counts its lines).
 * - `generatedTarget`: the record type the operation's declared generation
 *   creates (`create`: its entity; `bill`: its invoice document), and that
 *   type's own lines.
 * - `readBackAndLines`: the record type the operation reads back (its
 *   permission's resource), and that type's own lines.
 * - `chargedDocument`: the document type the billing plans of this operation
 *   draft onto, and that type's own lines.
 * - `stockBooks`: the stock engine's own records (movements, their
 *   transactions and balances, holds), never the document it posts.
 * - `stockBooksAndOwnLines`: those, and the posted document with its lines,
 *   where the engine also writes a quantity on the document's own lines.
 * - `unknown`: today's module-wide rule, stated explicitly.
 */
export type CapabilityInsertRule =
  | 'none'
  | 'generatedTarget'
  | 'readBackAndLines'
  | 'chargedDocument'
  | 'stockBooks'
  | 'stockBooksAndOwnLines'
  | 'unknown';

export interface CapabilityInsertRow {
  readonly variants: Readonly<Record<string, CapabilityInsertRule>>;
  readonly why: string;
  /** Required to narrow from `unknown` (follow-up 3; see the module note). */
  readonly moves?: 'none' | 'declared';
}

const one = (
  rule: CapabilityInsertRule,
  why: string,
  moves?: 'none' | 'declared',
): CapabilityInsertRow => ({
  variants: { '*': rule },
  why,
  ...(moves ? { moves } : {}),
});

const MODULE_WIDE =
  'first-party writer: today’s module-wide rule (fail closed)';
const LEDGER_TABLES =
  'its one platform.ledger_apply_* function, and all it calls, writes platform ledger and bank tables only; the company record is read';
const SUPPLIED_ORDERS =
  'not narrowed (TOTALS-KEPT-1): the supplied orders, receipts, shipments, bills and payments are closed, confirmed, reopened or posted by moves these operations do not all declare (purchasing-order-lifecycle.ts, fulfillment-lifecycle.ts, settlement-capability-executor.ts)';
const OPEN_ITEMS =
  'not narrowed (TOTALS-KEPT-1): issue and void move the stage of the item by its own binding, which the operation does not declare; the items, their lines and what settles them stay refused in any case';
const NOT_A_WRITER =
  'a read model or platform projection, not an insert writer: kept module-wide (fail closed)';

/** Every capability ID the code base registers, classified (amendment 4). */
export const CAPABILITY_INSERTS: Readonly<Record<string, CapabilityInsertRow>> =
  {
    // ---- write platform tables only (0133, 0134, booking) ----
    'northstar.time:capability.entries': one(
      'none',
      'clock in and out write platform.time_* only (0133); Add a pay rate writes platform.labour_rate_lines and its trust rows only (0220)',
      'none',
    ),
    'northstar.worklog:capability.entries': one(
      'none',
      'a work-log entry writes the work-log tables only (0134)',
      'none',
    ),
    'northstar.booking:capability.commitments': one(
      'none',
      'a booking writes platform booking commitments; the host is only read',
      'none',
    ),
    'northstar.openitem:capability.open_item_send': one(
      'none',
      'writes who sent an issued document to a platform table; the document itself is only locked and read',
      'none',
    ),
    'northstar.openitem:capability.open_item_bill_again': one(
      'none',
      'writes to platform tables that the lines of a voided document are billed again; the document itself is only locked and read',
      'none',
    ),
    'northstar.openitem:capability.open_item_email': one(
      'none',
      'writes the approved email of a document to a platform table; the document itself is only locked and read',
      'none',
    ),
    // ---- inserts through the generic line create (amendment 3) ----
    'northstar.runtime:capability.line-fill': one(
      'none',
      'each line is inserted with the target line type’s own create definition: lockTotalledParents takes the header and counts its live lines (proven: test/postgres/fab-gaps-3-s1.test.ts)',
      'none',
    ),
    // ---- inserts named record types ----
    'northstar.docgen:capability.generate': {
      variants: {
        create: 'generatedTarget',
        bill: 'generatedTarget',
        credit: 'generatedTarget',
        moveLines: 'none',
      },
      why: 'moveLines (LINES-MOVE-1): makes no line; a new record is made by its own create and each line goes by its own edit, whose writer holds the record it goes to to the most lines a total of it reads; create: the generated record type and its lines; bill (X5-DOCGEN-2): the invoice document and its lines, drafted through the open-item supply API; the source is only read; credit (RETURN-CREDIT-1): the draft credit note and its lines, through their own create; any other variant is unknown',
      moves: 'none',
    },
    [LINE_STOCK_DRAFT_CAPABILITY]: one(
      'readBackAndLines',
      'drafts the slip header and its slip lines',
      'declared',
    ),
    // ---- a price rule (TOTALS-KEPT-1) ----
    [BILLING_GENERATE_CAPABILITY]: one(
      'chargedDocument',
      'billing-generate.ts writes module records only through the open-item supply API (writeSuppliedDraft): the draft document and its lines, and archives lines it drafted; the billed record is locked FOR SHARE and read; open_item_supply_lines and billing_record_charge_set write platform tables only (0159, 0051)',
      'none',
    ),
    [BILLING_QUOTE_CAPABILITY]: one(
      'none',
      'a quote is a read: billing_quote_terms, billing_quote_terms_page, billing_quote_terms_for, billing_quote_terms_of and billing_coverage_state write nothing',
      'none',
    ),
    [BILLING_TERMS_CAPABILITY]: one(
      'none',
      'publishing prices locks the proposal FOR SHARE; billing_publish writes platform.billing_rate_tables and platform.billing_list_assignments only',
      'none',
    ),
    // ---- an owner's stock document (TOTALS-KEPT-1) ----
    [stockRoutes.transfer.capability]: {
      variants: {
        // The supplied transactions, counts and reservations.
        '*': 'unknown',
        transfer: 'stockBooks',
        receive: 'stockBooks',
        issue: 'stockBooks',
        sendBack: 'stockBooks',
        takeBack: 'stockBooks',
        return: 'stockBooksAndOwnLines',
      },
      why: 'the posting kernel counts the module rows its transaction wrote and refuses any table outside its own inventory (assertObservedWriteSetIsDerived): movements, transactions, balances and holds; the posted document changes only its stage, by the move its posting declares, and a return also stores on its own lines what is no longer owed (closeReturnedLines); a booked unit is only read (postUnitTransfer)',
      moves: 'declared',
    },
    // ---- first-party writers: explicit module-wide (amendment 4) ----
    'northstar.custody:capability.record': one(
      'unknown',
      'custody is decided first by declaredAggregateWrite; otherwise module-wide',
    ),
    [stockRoutes.receipt.capability]: one('unknown', SUPPLIED_ORDERS),
    [moduleWriters.payables]: one('unknown', SUPPLIED_ORDERS),
    'northstar.returns:capability.supplier_return': one(
      'unknown',
      SUPPLIED_ORDERS,
    ),
    [stockRoutes.shipment.capability]: one('unknown', SUPPLIED_ORDERS),
    [LEGACY_RECEIVABLES_SOURCE.capabilityId]: one('unknown', SUPPLIED_ORDERS),
    [moduleWriters.commercial]: one('unknown', SUPPLIED_ORDERS),
    'northstar.settlement:capability.stated_total': one(
      'unknown',
      SUPPLIED_ORDERS,
    ),
    'northstar.ledger:capability.bank': one('unknown', MODULE_WIDE),
    'northstar.ledger:capability.bank_complete': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.bank_deposit': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.bank_deposit_void': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.bank_discard': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.bank_line_post': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.bank_match': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.bank_reopen': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.bank_statement': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.books': one('unknown', MODULE_WIDE),
    // CURRENCY-1: the resource of the right to type rates; nothing runs under it.
    'northstar.ledger:capability.currency': one(
      'none',
      'exchange rates and what they are for (0416)',
      'none',
    ),
    'northstar.ledger:capability.currency_account': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.currency_exchange': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.currency_exchange_void': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.currency_month_end': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.currency_rate': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.currency_setup': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    [LEDGER_DOCUMENT_POSTING_ENGINE.capabilityId]: {
      // Without a declared posting its stage move would be undeclared.
      variants: { '*': 'unknown', document: 'none' },
      why: 'ledger_apply_document_post writes journal tables and flips the stage its posting declares (0102); the draft and its lines are only read',
      moves: 'declared',
    },
    'northstar.ledger:capability.journal': one('unknown', MODULE_WIDE),
    // ONE-SHOP-ROLE-1: names what a right may read; nothing runs under it.
    'northstar.ledger:capability.own_result': one(
      'none',
      'the result of one’s own shop is only read (0365)',
      'none',
    ),
    'northstar.ledger:capability.ledger_account_put': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_books_close': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_books_reopen': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_books_start': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_chart_setup': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_map_put': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_older_papers': one(
      'none',
      'open_item_adopt_agree and open_item_adopt_groups write approvals, ledger entries and carry-in notes only. They read existing papers without moving a stage (0506, 0521).',
      'none',
    ),
    'northstar.ledger:capability.ledger_intercompany_designate': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_intercompany_post': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_intercompany_reverse': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_stock_setup': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_recognition_reverse': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_recognition_run': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_stock_cost_add': one(
      'none',
      'writes platform.stock_cost_* and one journal entry; the bill is only locked and read',
      'none',
    ),
    'northstar.ledger:capability.ledger_gathered_cost_choose': one(
      'none',
      'writes platform.cost_ways alone; the record is only locked and read',
      'none',
    ),
    'northstar.ledger:capability.ledger_gathered_cost_wait': one(
      'none',
      'writes platform.cost_waits, platform.cost_hours and one journal entry; the record is only locked and read',
      'none',
    ),
    'northstar.ledger:capability.ledger_stock_cost_undo': one(
      'none',
      'writes platform.stock_cost_* and one journal entry; the bill is only locked and read',
      'none',
    ),
    'northstar.ledger:capability.fixed_assets': one('unknown', MODULE_WIDE),
    'northstar.ledger:capability.ledger_fixed_asset_accounts': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_fixed_asset_register': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_fixed_asset_run': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    'northstar.ledger:capability.ledger_fixed_asset_dispose': one(
      'none',
      LEDGER_TABLES,
      'none',
    ),
    [moduleWriters.valuation]: one('unknown', MODULE_WIDE),
    'northstar.openitem:capability.open_item_issue': one('unknown', OPEN_ITEMS),
    'northstar.openitem:capability.open_item_apply': one('unknown', OPEN_ITEMS),
    'northstar.openitem:capability.open_item_carry_in': one(
      'unknown',
      OPEN_ITEMS,
    ),
    'northstar.openitem:capability.open_item_void': one('unknown', OPEN_ITEMS),
    'northstar.openitem:capability.open_item_unapply': one(
      'unknown',
      OPEN_ITEMS,
    ),
    'northstar.documents:capability.attach': one('unknown', MODULE_WIDE),
    'northstar.tax:capability.tax_catalog': one('unknown', MODULE_WIDE),
    'northstar.storage:capability.promote-storage-class': one(
      'unknown',
      MODULE_WIDE,
    ),
    'northstar.runtime:capability.workflow': one('unknown', MODULE_WIDE),
    'northstar.runtime:capability.formula-rule': one('unknown', MODULE_WIDE),
    'northstar.runtime:capability.record_import_': one(
      'unknown',
      'record import (record_import_<action>): module-wide (fail closed)',
    ),
    // ---- read models and platform projections ----
    'northstar.time:capability.entries-read': one('unknown', NOT_A_WRITER),
    'northstar.worklog:capability.entries-read': one('unknown', NOT_A_WRITER),
    'northstar.booking:capability.availability': one('unknown', NOT_A_WRITER),
    'northstar.booking:capability.owner_usage': one('unknown', NOT_A_WRITER),
    'northstar.booking:capability.resource_window': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.progress:capability.remaining': one('unknown', NOT_A_WRITER),
    'northstar.ledger:capability.ledger_report_read': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.runtime:capability.agent-discovery': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.runtime:capability.connector': one('unknown', NOT_A_WRITER),
    'northstar.runtime:capability.documents': one('unknown', NOT_A_WRITER),
    'northstar.runtime:capability.operation-catalog': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.runtime:capability.policy-references': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.runtime:capability.query-catalog': one('unknown', NOT_A_WRITER),
    'northstar.runtime:capability.reporting-projection': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.runtime:capability.semantic-model': one('unknown', NOT_A_WRITER),
    'northstar.runtime:capability.storage-target': one('unknown', NOT_A_WRITER),
    'northstar.runtime:capability.storage-transition': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.runtime:capability.surface-manifest': one(
      'unknown',
      NOT_A_WRITER,
    ),
    'northstar.runtime:capability.verification-plan': one(
      'unknown',
      NOT_A_WRITER,
    ),
  };

interface BillingDraftsOf {
  readonly bindings?: {
    readonly drafts?: {
      readonly generateOperationId: string;
      readonly documentEntityId: string;
    };
  };
}

const DOCGEN = 'northstar.docgen:capability.generate';

/** A posting without an effect is an unlisted variant, so it stays unknown. */
function stockEffectOf(operation: Operation): string {
  const posting = operation.documentPosting as { effect?: string } | undefined;
  return posting ? (posting.effect ?? 'undeclared') : '*';
}

/** The records the stock engine keeps: its own module, and its holds. */
function stockBooks(revision: Revision): string[] {
  const local = (entityId: string) => entityId.split(':entity.')[1];
  const movement = revision.entities.find(
    (entity) => local(entity.entityId) === STOCK_MOVEMENT_FAMILY,
  );
  if (!movement) return [];
  return revision.entities
    .filter(
      (entity) =>
        entity.module.targetId === movement.module.targetId ||
        [...POSTING_KERNEL_LEDGER_FAMILIES, 'reservation'].includes(
          local(entity.entityId)!,
        ),
    )
    .map((entity) => entity.entityId);
}

/** The operation's variant of its capability (`*` unless docgen or an owner's
 * stock document). */
export function capabilityVariant(
  operation: Operation,
  revision: Revision,
): string | undefined {
  if (operation.effect.kind !== 'registeredCapabilityEffect') return undefined;
  if (operation.effect.capability.targetId === stockRoutes.transfer.capability)
    return stockEffectOf(operation);
  if (
    operation.effect.capability.targetId ===
    LEDGER_DOCUMENT_POSTING_ENGINE.capabilityId
  )
    return operation.documentPosting ? 'document' : '*';
  if (operation.effect.capability.targetId !== DOCGEN) return '*';
  const generations =
    (
      revision as {
        documentGenerations?: readonly {
          readonly operationId: string;
          readonly target: { readonly kind: string };
        }[];
      }
    ).documentGenerations ?? [];
  return generations.find((g) => g.operationId === operation.operationId)
    ?.target.kind;
}

/** The record types a type's parent-scoped lines live in. */
function withLines(revision: Revision, entityId: string): string[] {
  return [
    entityId,
    ...revision.relations
      .filter(
        (relation) =>
          relation.ownership === 'parentScopedChild' &&
          relation.targetEntity.targetId === entityId,
      )
      .map((relation) => relation.sourceEntity.targetId),
  ];
}

/**
 * TOTALS-RULE-1: the button "Make …" inserts its record and its lines through
 * the ordinary create, each under the lock of every record that totals it, and
 * counted and asked its limits like a typed one
 * (test/postgres/totals-rule-made.test.ts). So a total may count them. For any
 * other question they are records a server makes.
 */
export const madeByOrdinaryCreate = (
  operation: Operation,
  revision: Revision,
): boolean =>
  operation.effect.kind === 'registeredCapabilityEffect' &&
  operation.effect.capability.targetId === DOCGEN &&
  capabilityVariant(operation, revision) === 'create';

/** NEXT-STEP-1: whether the record this operation reads back is one it inserted,
 * however often the same press went on to write it (a slip is made and set
 * ready at once, so its revision does not tell). */
export const insertsWhatItReadsBack = (operation: {
  readonly effect: {
    readonly kind: string;
    readonly capability?: { readonly targetId: string };
  };
}): boolean =>
  CAPABILITY_INSERTS[operation.effect.capability?.targetId ?? '']?.variants[
    '*'
  ] === 'readBackAndLines';

/**
 * What this registered capability operation inserts into module records
 * (amendment 2: by capability and variant; the default is `unknown`).
 */
export function capabilityInserts(
  operation: Operation,
  revision: Revision,
  table: Readonly<Record<string, CapabilityInsertRow>> = CAPABILITY_INSERTS,
): CapabilityInserts {
  if (operation.effect.kind !== 'registeredCapabilityEffect')
    return { kind: 'none' };
  const row = Object.hasOwn(table, operation.effect.capability.targetId)
    ? table[operation.effect.capability.targetId]
    : undefined;
  const variant = capabilityVariant(operation, revision);
  const rule =
    row && variant !== undefined && Object.hasOwn(row.variants, variant)
      ? row.variants[variant]
      : undefined;
  // Follow-up 3: a row narrows only when it states its stage moves.
  if (rule !== undefined && rule !== 'unknown' && row?.moves === undefined)
    return { kind: 'unknown' };
  switch (rule) {
    case 'none':
      return { kind: 'none' };
    case 'generatedTarget': {
      const generation = (
        (
          revision as {
            documentGenerations?: readonly {
              readonly operationId: string;
              readonly target: {
                readonly entityId?: string;
                readonly documentEntityId?: string;
              };
            }[];
          }
        ).documentGenerations ?? []
      ).find((g) => g.operationId === operation.operationId);
      const target =
        generation?.target.entityId ?? generation?.target.documentEntityId;
      return target
        ? { kind: 'entities', ids: withLines(revision, target) }
        : { kind: 'unknown' };
    }
    case 'readBackAndLines': {
      const readBack = revision.queries.find(
        (query) => query.queryId === operation.readBack.targetId,
      );
      const source =
        readBack && 'sourceEntity' in readBack
          ? readBack.sourceEntity.targetId
          : undefined;
      return source
        ? { kind: 'entities', ids: withLines(revision, source) }
        : { kind: 'unknown' };
    }
    case 'chargedDocument': {
      const documents = new Set(
        (
          (revision as { billingPlans?: readonly BillingDraftsOf[] })
            .billingPlans ?? []
        ).flatMap(({ bindings }) =>
          bindings?.drafts?.generateOperationId === operation.operationId
            ? [bindings.drafts.documentEntityId]
            : [],
        ),
      );
      return documents.size
        ? {
            kind: 'entities',
            ids: [...documents].flatMap((id) => withLines(revision, id)),
          }
        : { kind: 'unknown' };
    }
    case 'stockBooks':
    case 'stockBooksAndOwnLines': {
      const books = stockBooks(revision);
      const header = (
        operation.documentPosting as { header?: { entity?: string } }
      ).header?.entity;
      if (!books.length || !header) return { kind: 'unknown' };
      return {
        kind: 'entities',
        ids:
          rule === 'stockBooks'
            ? books
            : [...books, ...withLines(revision, header)],
      };
    }
    default:
      return { kind: 'unknown' };
  }
}
