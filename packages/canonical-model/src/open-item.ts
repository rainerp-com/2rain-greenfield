import { taxedBy, taxFieldOf } from './document-tax-schema.js';
import { HELD_MONEY_ROLE } from './held-money-role.js';
import { createHash } from 'node:crypto';

import { z } from 'zod';

import { canonicalize } from './canonicalize.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import { predicateFieldIds } from './line-totals.js';
import {
  deliveryAccounts,
  loneDeliveryPath,
  postedDeliveryPath,
  receiptOrderFields,
} from './posted-delivery.js';
import { dimensionLinks, postingCounterRole } from './open-item-schema.js';
import { PAID_AHEAD_ROLES, SUPPLIER_PREPAYMENTS_ROLE } from './recognition.js';
import { dueTermsProblem, dueTermsSchema } from './due-terms.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import {
  BILLING_LINE_WORDS_LIMIT,
  type AuthoredBillingPlan,
} from './billing.js';
import {
  bindDocumentTaxes,
  declaresDocumentTaxes,
  DocumentTaxBinding,
  TAX_CODE_PATTERN,
  type DocumentTaxIssuer,
  isTaxKind,
  taxLineFieldIds,
} from './document-tax.js';
import type {
  OpenItemApplicationDeclaration,
  OpenItemDeclaration,
} from './open-item-schema.js';
import {
  bindReturnedGoods,
  PRICE_DIFFERENCE_ROLE,
  returnedGoodsBinding,
} from './open-item-returned-goods.js';

/**
 * OPEN-ITEM-1: the order-free open-item core (design note v2 and its binding
 * read). Any record type takes the `openItem` role: a document a counterparty
 * owes or is owed, issued from a draft (numbered then, per company and
 * series, gap-free), with a stored total, applied and balance that only the
 * core writes. One application type (`openItemApplications`) records an
 * amount moved from a credit-side item to a debit-side item of the same
 * direction, so one shape covers a settlement against a charge, a credit
 * against a charge and a refund against a credit, receivable and payable
 * alike. A rental invoice, a clinic visit charge, a contractor bill, a
 * subscription credit and a hotel folio are each one declaration.
 *
 * The binder refuses by name what the core could not keep safe: a role field
 * that a generic create or update could write, a generic update, archive or
 * restore that is not draft-only, a generic transition on the item's machine,
 * a line relation that is not parent scoped, and an application across
 * directions. Omission emits nothing, so a release without the keys keeps the
 * bytes the preceding compiler produced.
 */
export const OPEN_ITEM_ISSUE_CAPABILITY =
  'northstar.openitem:capability.open_item_issue';
export const OPEN_ITEM_APPLY_CAPABILITY =
  'northstar.openitem:capability.open_item_apply';
export const OPEN_ITEM_VOID_CAPABILITY =
  'northstar.openitem:capability.open_item_void';
export const OPEN_ITEM_UNAPPLY_CAPABILITY =
  'northstar.openitem:capability.open_item_unapply';
/** OO-2a: carry an item open at cut-over into the books (note §2). */
export const OPEN_ITEM_CARRY_IN_CAPABILITY =
  'northstar.openitem:capability.open_item_carry_in';
/**
 * MOVE-IN-1: a number of the old system as a person sees it, for every door it
 * comes in by: characters nobody sees are gone, and every kind of space (a
 * no-break one of a spreadsheet too), once or in a run, is one space.
 */
export const cleanOldNumber = (text: string): string =>
  text
    .normalize('NFC')
    .replace(/[\u200B\u2060\uFEFF]/gu, '')
    .replace(/[\s\u0085]+/gu, ' ')
    .trim();
/** Every capability the core executes. */
export const OPEN_ITEM_CAPABILITIES: readonly string[] = Object.freeze([
  OPEN_ITEM_ISSUE_CAPABILITY,
  OPEN_ITEM_APPLY_CAPABILITY,
  OPEN_ITEM_VOID_CAPABILITY,
  OPEN_ITEM_UNAPPLY_CAPABILITY,
  OPEN_ITEM_CARRY_IN_CAPABILITY,
]);
/** The event every core operation emits. */
export const OPEN_ITEM_EVENT_SCHEMA_VERSION = 'northstar.open-item-event/v1';
// Operation catalog reader 9 read an operation's open-item binding (issue and
// apply, OPEN-ITEM-1 s1); 10 adds void, unapply and each end's ledger (s2).
// Assigned at merge (MIGRATION-RULE capability rung rule); it claims every
// reader below.
export const OPEN_ITEM_OPERATION_READER = 10;
export const CARD_COLLECTION_OPERATION_READER = 38;
export const OPEN_ITEM_POSTING_READER = 15;
export const MAPPED_POSTING_OPERATION_READER = 24;
export const PAYABLE_POSTING_OPERATION_READER = 25;
/**
 * ACCT-DOC-CORE: issue-with-application and the declared stock line. A
 * runtime below this rung would issue without the application or post a
 * stock line to expense, so a release declaring either is refused below it.
 */
export const ISSUE_APPLY_OPERATION_READER = 113;
export const ISSUE_APPLY_BINDING_VERSION = 'openItem.issueApply/v1' as const;
/**
 * OPEN-ITEM-TARGET-CONTRACT-1: issue the target and apply one named, already
 * posted source to it for the whole total, in one transaction. A runtime
 * below this rung would issue the target without its application, so a
 * release declaring it is refused below it. Admit it only in a release whose
 * provider and migration execute it: this rung is the reader floor alone.
 */
export const TARGET_ISSUE_OPERATION_READER = 126;
export const TARGET_ISSUE_BINDING_VERSION = 'openItem.issueApply/v2' as const;
/**
 * JOB-PROFITABILITY-2: a posting rule whose lines name a cost-object record.
 * A runtime below this rung would post the lines without their record, so a
 * release declaring it is refused below it.
 */
export const LINE_COST_OBJECT_OPERATION_READER = 130;

/**
 * MARK-SENT-1: a declared choice about "Mark as sent". A runtime below this
 * rung does not know the key and would refuse the catalog, so a release
 * declaring it is refused below it. Absent, every byte is as before.
 */
export const DOCUMENT_SENDING_OPERATION_READER = 153;

/** True when any open-item type states whether its documents are marked. */
export function declaresDocumentSending(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItems) &&
    definition.openItems.some(
      (item) => isRecord(item) && item.sending !== undefined,
    )
  );
}

/**
 * MONEY-ASKS-1: money that is said to be a part of the price. A runtime below
 * this rung does not know the key and would refuse the catalog.
 */
export const HELD_PRICE_OPERATION_READER = 234;

/** True when any kind of held money is said to be a part of the price. */
export function declaresHeldPrice(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItems) &&
    definition.openItems.some(
      (item) => isRecord(item) && item.heldAs !== undefined,
    )
  );
}

/**
 * SHOP-RESULT-1A: papers and journals that say which shop, department or place
 * an income or a cost belongs to. A runtime below this rung would book them
 * without it, or read only the line's own choice.
 */
export const RESULT_MARK_OPERATION_READER = 239;
/**
 * BILL-ACCOUNT-1: lines that say which account they go to. A runtime below
 * this rung would book them on the kind's one account, or not at all.
 */
export const LINE_ACCOUNT_OPERATION_READER = 270;
export function declaresLineAccounts(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItemPostings) &&
    definition.openItemPostings.some(
      (rule) =>
        isRecord(rule) &&
        isRecord(rule.counterRole) &&
        rule.counterRole.lineAccountFieldId !== undefined,
    )
  );
}
export function declaresResultMarks(definition: unknown): boolean {
  if (!isRecord(definition)) return false;
  const rows = (key: string) =>
    Array.isArray(definition[key]) ? definition[key].filter(isRecord) : [];
  return (
    rows('ledgerDimensions').some((kind) => kind.label !== undefined) ||
    rows('openItemPostings').some(
      (rule) =>
        isRecord(rule.counterRole) &&
        rule.counterRole.dimensionLinks !== undefined,
    ) ||
    rows('operations').some(
      ({ documentPosting }) =>
        isRecord(documentPosting) &&
        Array.isArray(documentPosting.dimensions) &&
        documentPosting.dimensions.some(
          (one) => isRecord(one) && one.otherwise !== undefined,
        ),
    )
  );
}

/** True when any open-item posting rule carries its lines' record link. */
export function declaresLineCostObject(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItemPostings) &&
    definition.openItemPostings.some(
      (rule) =>
        isRecord(rule) &&
        isRecord(rule.counterRole) &&
        rule.counterRole.costObjectLink !== undefined,
    )
  );
}

/**
 * CREDIT-PART-1: a credit type that takes back invoice lines. A runtime below
 * this rung would issue the credit without the invoice lines' limit, so a
 * release declaring one is refused below it.
 */
export const CREDIT_LINES_OPERATION_READER = 152;
/**
 * BILL-TAKEN-1: a credit line that also names a quantity. A runtime below this
 * rung would void or word such a credit without what its quantity freed.
 */
export const CREDIT_QUANTITY_OPERATION_READER = 181;

export function declaresCreditQuantity(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItems) &&
    definition.openItems.some(
      (item) =>
        isRecord(item) &&
        isRecord(item.credits) &&
        item.credits.quantityFieldId !== undefined,
    )
  );
}

export function declaresCreditLines(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItems) &&
    definition.openItems.some(
      (item) => isRecord(item) && item.credits !== undefined,
    )
  );
}

/** True when the definition declares a target issue on any application. */
export function declaresTargetIssue(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItemApplications) &&
    definition.openItemApplications.some(
      (application) =>
        isRecord(application) && application.targetIssue !== undefined,
    )
  );
}
/**
 * OO-2a: the declared carry-in (OPENING-OPEN-ITEMS note §2). A runtime below
 * this rung does not know the carry-in binding, so a release declaring one
 * is refused below it.
 */
export const CARRY_IN_OPERATION_READER = 115;
export const CARRY_IN_BINDING_VERSION = 'openItem.carryIn/v1' as const;

/** True when the definition declares a carry-in on any open-item type. */
export function declaresCarryIn(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItems) &&
    definition.openItems.some(
      (item) => isRecord(item) && item.carryIn !== undefined,
    )
  );
}

/**
 * True when the definition declares an ACCT-DOC-CORE contract: issue with
 * application, the stock line flag, or the stock lines member.
 */
export function declaresIssueApplyContract(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    ((Array.isArray(definition.openItemApplications) &&
      definition.openItemApplications.some(
        (application) =>
          isRecord(application) &&
          application.issueWithApplication !== undefined,
      )) ||
      (Array.isArray(definition.openItemPostings) &&
        definition.openItemPostings.some(
          (rule) =>
            isRecord(rule) &&
            isRecord(rule.counterRole) &&
            (rule.counterRole.stockLineFieldId !== undefined ||
              rule.counterRole.stockLines !== undefined),
        )))
  );
}
export const LEDGER_MAP_PUT_CAPABILITY =
  'northstar.ledger:capability.ledger_map_put';

export function hasAccountMapOperation(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.operations) &&
    definition.operations.some(
      (op: unknown) =>
        isRecord(op) &&
        op.lifecycle !== 'retired' &&
        isRecord(op.effect) &&
        isRecord(op.effect.capability) &&
        op.effect.capability.targetId === LEDGER_MAP_PUT_CAPABILITY,
    )
  );
}

export function hasOpenItemPostings(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.openItemPostings) &&
    definition.openItemPostings.length > 0
  );
}

/** Admissible released floors, newest first. Only a posting-declared payable
 * needs input-tax translation. Each floor also covers the other catalog features. */
export function openItemPostingReaderFloors(
  definition: unknown,
  otherFloor = 0,
): readonly number[] {
  if (
    isRecord(definition) &&
    Array.isArray(definition.cardCollections) &&
    definition.cardCollections.length
  )
    return [Math.max(otherFloor, CARD_COLLECTION_OPERATION_READER)];
  if (isRecord(definition) && Array.isArray(definition.openItemPostings)) {
    const postedTypes = new Set(
      definition.openItemPostings
        .filter(isRecord)
        .map((rule) => rule.openItemEntityId),
    );
    if (
      Array.isArray(definition.openItems) &&
      definition.openItems.some(
        (item) =>
          isRecord(item) &&
          item.direction === 'payable' &&
          postedTypes.has(item.entityId),
      )
    )
      return [Math.max(otherFloor, PAYABLE_POSTING_OPERATION_READER)];
  }
  if (hasAccountMapOperation(definition))
    return [Math.max(otherFloor, MAPPED_POSTING_OPERATION_READER)];
  if (hasOpenItemPostings(definition))
    return [
      Math.max(otherFloor, MAPPED_POSTING_OPERATION_READER),
      Math.max(otherFloor, OPEN_ITEM_POSTING_READER),
    ];
  return otherFloor > 0 ? [otherFloor] : [];
}

export { heldForRelationId } from './held-for.js';

/** DEPOSIT-HOLD-1: a target issue whose only counter is held money.
 * BILL-CONTROL-1: or money paid to a supplier before the bill. */
export function holdsMoney(
  binding: Extract<
    OpenItemOperationBinding,
    { bindingVersion: 'openItem.issueApply/v2' }
  >,
): boolean {
  const { item } = binding.issue;
  return (
    isHeldMoney(item) ||
    (item.direction === 'payable' &&
      item.side === 'debit' &&
      !item.lines &&
      standsAhead(item.posting?.counterRole.allowedRoleIds))
  );
}

/** BILL-CONTROL-1: the one asset account money paid ahead stands on. */
const standsAhead = (roles: readonly string[] | undefined): boolean =>
  roles?.length === 1 &&
  (PAID_AHEAD_ROLES as readonly string[]).includes(roles[0]!);

/** BILL-CONTROL-1: the record types of a design that keep money paid to a
 * supplier before the bill: a supplier's document that is issued only with one
 * payment used on it, and books it on an asset account. */
export function paidAheadTypes(def: {
  readonly relations: readonly {
    readonly relationId: string;
    readonly targetEntity: { readonly targetId: string };
  }[];
  readonly openItems?:
    | readonly {
        readonly entityId: string;
        readonly direction: string;
        readonly side: string;
        readonly lines?: unknown;
      }[]
    | undefined;
  readonly openItemPostings?:
    | readonly {
        readonly openItemEntityId: string;
        readonly counterRole: { readonly allowedRoleIds: readonly string[] };
      }[]
    | undefined;
  readonly openItemApplications?:
    | readonly {
        readonly targetRelationId: string;
        readonly targetIssue?: unknown;
      }[]
    | undefined;
}): ReadonlySet<string> {
  const funded = new Set(
    (def.openItemApplications ?? []).flatMap((one) =>
      one.targetIssue === undefined
        ? []
        : def.relations
            .filter((r) => r.relationId === one.targetRelationId)
            .map((r) => r.targetEntity.targetId),
    ),
  );
  return new Set(
    (def.openItems ?? [])
      .filter(
        (item) =>
          funded.has(item.entityId) &&
          item.direction === 'payable' &&
          item.side === 'debit' &&
          !item.lines &&
          standsAhead(
            def.openItemPostings?.find(
              (rule) => rule.openItemEntityId === item.entityId,
            )?.counterRole.allowedRoleIds,
          ),
      )
      .map((item) => item.entityId),
  );
}

/** The document itself records money held: it goes to nobody. */
export { HELD_MONEY_ROLE };
export function isHeldMoney(item: OpenItemTypeBinding): boolean {
  const role = item.posting?.counterRole;
  return (
    role?.allowedRoleIds.length === 1 &&
    role.allowedRoleIds[0] === HELD_MONEY_ROLE
  );
}

// ADR-0093 §3 core account kinds available to the counter leg. Tax and
// subledger-owned roles have no counter-leg authority.
const counterRoles = new Set(
  [
    'cash',
    'undeposited_funds',
    'prepaid_expense',
    'inventory_asset',
    'fixed_asset',
    'other_current_asset',
    'currency_clearing',
    'deferred_revenue',
    'accrued_liability',
    'other_current_liability',
    'loan',
    'owner_equity',
    'retained_earnings',
    'opening_balance',
    'revenue',
    'other_income',
    'discounts_given',
    'expense',
    'cost_of_sales',
    'other_expense',
    'bank_fees',
    'rounding_difference',
  ].map((name) => `northstar.ledger:role.${name}`),
);

/**
 * The line set a person confirms an issue against: each live line's record ID
 * and revision, sorted by record ID, hashed. A line write between the preview
 * and the issue changes a revision (an archive, a restore or a new line
 * changes the set), so the issue refuses it under the header lock. A line
 * write does not move the header's revision, which is why the issue input
 * carries this digest as well as the header's expected revision.
 */
export function openItemLineSetDigest(
  lines: readonly { readonly recordId: string; readonly revision: number }[],
): string {
  return createHash('sha256')
    .update(
      [...lines]
        .sort((left, right) =>
          left.recordId < right.recordId
            ? -1
            : left.recordId > right.recordId
              ? 1
              : 0,
        )
        .map(({ recordId, revision }) => `${recordId}:${String(revision)}\n`)
        .join(''),
    )
    .digest('hex');
}

export {
  openItemSchemas,
  type OpenItemApplicationDeclaration,
  type OpenItemDeclaration,
  type OpenItemStates,
} from './open-item-schema.js';

const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const id = z.string().max(180).regex(ID);

const lineBinding = z.strictObject({
  entityId: id,
  relationId: id,
  amountFieldId: id,
});
/** CREDIT-PART-1: one credit type that takes back an invoice type's lines. */
const creditorBinding = z.strictObject({
  entityId: id,
  invoiceRelationId: id,
  lineRelationId: id,
  lines: lineBinding,
  numberFieldId: id,
  stateFieldId: id,
  live: z.array(id).length(3),
});
export type OpenItemCreditor = z.infer<typeof creditorBinding>;
const applicationBinding = z.strictObject({
  entityId: id,
  sourceRelationId: id,
  targetRelationId: id,
  amountFieldId: id,
});
/**
 * CREDIT-PART-1 (review B1): one way a posted credit note of any kind is used
 * on an invoice type that has line credits. What is used counts against what
 * the invoice billed; the rest names the credit note and tells whether it is
 * used at all. Money received is never one.
 */
const creditUseBinding = z.strictObject({
  application: applicationBinding,
  credit: z.strictObject({
    entityId: id,
    counterpartyRelationId: id,
    currencyFieldId: id,
    numberFieldId: id,
    balanceFieldId: id,
    stateFieldId: id,
    open: id,
  }),
});
export type OpenItemCreditUse = z.infer<typeof creditUseBinding>;
/** The counter accounts of money received: every other posted credit side
 * document takes something off what was billed. */
const RECEIVED_MONEY_ROLES: ReadonlySet<string> = new Set([
  'northstar.ledger:role.cash',
  'northstar.ledger:role.undeposited_funds',
]);

/** One item type as the core reads it: field and relation IDs, no columns. */
const itemBinding = z.strictObject({
  entityId: id,
  credits: z
    .strictObject({
      invoiceRelationId: id,
      lineRelationId: id,
      quantityFieldId: id.optional(),
      invoice: z.strictObject({
        entityId: id,
        counterpartyRelationId: id,
        currencyFieldId: id,
        documentDateFieldId: id,
        totalFieldId: id,
        stateFieldId: id,
        live: z.array(id).length(3),
        lines: lineBinding,
        dimensionLinks: dimensionLinks(id).optional(),
      }),
      creditors: z.array(creditorBinding).min(1).max(64),
      uses: z.array(creditUseBinding).max(128),
    })
    .optional(),
  returned: returnedGoodsBinding(id).optional(),
  posting: z
    .strictObject({
      id,
      version: z.int().positive(),
      documentDateFieldId: id,
      counterRole: postingCounterRole(id),
    })
    .optional(),
  direction: z.enum(['receivable', 'payable']),
  side: z.enum(['debit', 'credit']),
  counterpartyRelationId: id,
  currencyFieldId: id,
  numberFieldId: id,
  subtotalFieldId: id,
  totalFieldId: id,
  appliedFieldId: id,
  balanceFieldId: id,
  lines: z
    .strictObject({ entityId: id, relationId: id, amountFieldId: id })
    .optional(),
  amountFieldId: id.optional(),
  stateFieldId: id,
  states: z.strictObject({
    draft: id,
    open: id,
    partiallySettled: id,
    settled: id,
    void: id,
  }),
  number: z.strictObject({
    sequenceId: id,
    prefix: z.string().regex(/^[A-Z][A-Z0-9]{0,7}$/u),
    minimumDigits: z.int().min(1).max(12),
    start: z.int().min(1).max(1_000_000_000),
  }),
  scale: z.int().min(0).max(18),
  sending: z.enum(['marked', 'notMarked']).optional(),
  heldAs: z.literal('partOfPrice').optional(),
});
export type OpenItemTypeBinding = z.infer<typeof itemBinding>;

/**
 * An item type's ledger: every application type that names it at one end,
 * with that end's relation. An item's applied is the sum of its live lines
 * across ALL of them (a fee note settled by a receipt and by a credit note),
 * so each core gate sums the whole ledger, never one application type.
 */
const ledger = z
  .array(z.strictObject({ entityId: id, relationId: id, amountFieldId: id }))
  .max(128);
export type OpenItemLedger = z.infer<typeof ledger>;

/** CUSTOMER-TERMS-1: what Issue works the due date out from. */
const dueTermsBinding = z.strictObject({
  documentDateFieldId: id,
  dueDateFieldId: id,
  terms: dueTermsSchema(id),
});
export type OpenItemDueTerms = z.infer<typeof dueTermsBinding>;

const issueV1 = z.strictObject({
  bindingVersion: z.literal('openItem.issue/v1'),
  item: itemBinding,
  // TAX-2: the document's tax block, read by operation reader 14.
  tax: DocumentTaxBinding.optional(),
  dueTerms: dueTermsBinding.optional(),
});
const issueV2 = z.strictObject({
  bindingVersion: z.literal('openItem.issue/v2'),
  item: itemBinding,
  tax: DocumentTaxBinding.optional(),
  dueTerms: dueTermsBinding.optional(),
});
const applyEnds = {
  application: applicationBinding,
  source: itemBinding,
  target: itemBinding,
  sourceLedger: ledger,
  targetLedger: ledger,
};
/** CREDIT-PART-1 (review B1): on the apply of a credit note to an invoice type
 * that has line credits, all that counts against what the invoice billed. */
const creditedTarget = {
  creditors: z.array(creditorBinding).min(1).max(64).optional(),
  creditUses: z.array(creditUseBinding).max(128).optional(),
};

/** The compiled key an issue, apply, void or unapply operation carries. */
export const OpenItemOperationBinding = z.discriminatedUnion('bindingVersion', [
  issueV1,
  issueV2,
  z.strictObject({
    bindingVersion: z.literal('openItem.apply/v1'),
    cardCollection: z
      .strictObject({
        version: z.literal('hostedCollection/v1'),
        receiptIssue: id,
        receiptRead: id,
        invoiceRead: id,
      })
      .optional(),
    ...applyEnds,
    ...creditedTarget,
  }),
  z.strictObject({
    bindingVersion: z.literal('openItem.void/v1'),
    item: itemBinding,
    ledger,
    // CREDIT-PART-1: an invoice a live credit takes lines back from is not
    // voided, or both would reverse the same revenue.
    creditors: z.array(creditorBinding).min(1).max(64).optional(),
  }),
  z.strictObject({
    bindingVersion: z.literal('openItem.unapply/v1'),
    ...applyEnds,
  }),
  // OO-2a: carry one item into the books at cut-over (create), or adopt an
  // issued item whose issue never posted. The item binding carries its
  // posting rule; the ledger is the item's, for adopt's balance check.
  z.strictObject({
    bindingVersion: z.literal(CARRY_IN_BINDING_VERSION),
    item: itemBinding,
    ledger,
    documentDateFieldId: id,
    dueDateFieldId: id.optional(),
    legacyGrossFieldId: id.optional(),
  }),
  // ACCT-DOC-CORE: issue the source and apply its whole total to one target,
  // one confirmation and one grant per leg. Each leg is the ordinary binding
  // of its capability, so the poster and the deferred checks read a leg as
  // they read that capability's own operation (operation reader 113).
  z.strictObject({
    bindingVersion: z.literal(ISSUE_APPLY_BINDING_VERSION),
    issue: z.discriminatedUnion('bindingVersion', [issueV1, issueV2]),
    apply: z.strictObject({
      bindingVersion: z.literal('openItem.apply/v1'),
      ...applyEnds,
      ...creditedTarget,
    }),
  }),
  // OPEN-ITEM-TARGET-CONTRACT-1: the same two legs, read the other way: the
  // issue leg is the target's own posted issue (v2 only: it always posts),
  // and the apply leg applies one named, existing source to the issued
  // target for its whole total (operation reader 126).
  z.strictObject({
    bindingVersion: z.literal(TARGET_ISSUE_BINDING_VERSION),
    // Preserve the released operation identity for the separate apply
    // permission check. The nested binding describes the effects alone.
    applyOperationId: id,
    issue: issueV2,
    apply: z.strictObject({
      bindingVersion: z.literal('openItem.apply/v1'),
      ...applyEnds,
      ...creditedTarget,
    }),
  }),
]);
/** The capability each binding version is executed by. */
export const OPEN_ITEM_BINDING_CAPABILITY: Readonly<
  Record<OpenItemOperationBinding['bindingVersion'], string>
> = Object.freeze({
  'openItem.issue/v1': OPEN_ITEM_ISSUE_CAPABILITY,
  'openItem.issue/v2': OPEN_ITEM_ISSUE_CAPABILITY,
  'openItem.apply/v1': OPEN_ITEM_APPLY_CAPABILITY,
  'openItem.void/v1': OPEN_ITEM_VOID_CAPABILITY,
  'openItem.unapply/v1': OPEN_ITEM_UNAPPLY_CAPABILITY,
  [ISSUE_APPLY_BINDING_VERSION]: OPEN_ITEM_ISSUE_CAPABILITY,
  [TARGET_ISSUE_BINDING_VERSION]: OPEN_ITEM_ISSUE_CAPABILITY,
  [CARRY_IN_BINDING_VERSION]: OPEN_ITEM_CARRY_IN_CAPABILITY,
});
export type OpenItemOperationBinding = z.infer<typeof OpenItemOperationBinding>;

export function isOpenItemIssueApply(
  binding: OpenItemOperationBinding | undefined,
): binding is Extract<
  OpenItemOperationBinding,
  { bindingVersion: typeof ISSUE_APPLY_BINDING_VERSION }
> {
  return binding?.bindingVersion === ISSUE_APPLY_BINDING_VERSION;
}

/** OPEN-ITEM-TARGET-CONTRACT-1: never true for v1 (`isOpenItemIssueApply`). */
export function isOpenItemTargetIssue(
  binding: OpenItemOperationBinding | undefined,
): binding is Extract<
  OpenItemOperationBinding,
  { bindingVersion: typeof TARGET_ISSUE_BINDING_VERSION }
> {
  return binding?.bindingVersion === TARGET_ISSUE_BINDING_VERSION;
}

export interface TargetIssueApplication {
  readonly source: string;
  readonly applicationId: string;
  readonly sourceRevision?: number;
}

export function targetIssueCreditEntityId(
  binding: Extract<
    OpenItemOperationBinding,
    { bindingVersion: typeof TARGET_ISSUE_BINDING_VERSION }
  >,
): string {
  return binding.apply.source.entityId;
}

// Project the reviewed application into the terms shared by its credit
// read and its application policy. The executor checks the complete input.
export function targetIssueCreditTerms(application: Record<string, unknown>) {
  const { source, sourceRevision, applicationId } = application;
  if (
    typeof source !== 'string' ||
    typeof sourceRevision !== 'number' ||
    typeof applicationId !== 'string'
  )
    return undefined;
  return { creditId: source, sourceRevision, applicationId };
}

export function isOpenItemCarryIn(
  binding: OpenItemOperationBinding | undefined,
): binding is Extract<
  OpenItemOperationBinding,
  { bindingVersion: typeof CARRY_IN_BINDING_VERSION }
> {
  return binding?.bindingVersion === CARRY_IN_BINDING_VERSION;
}

export function isOpenItemIssue(
  binding: OpenItemOperationBinding | undefined,
): binding is Extract<
  OpenItemOperationBinding,
  { bindingVersion: 'openItem.issue/v1' | 'openItem.issue/v2' }
> {
  return (
    binding?.bindingVersion === 'openItem.issue/v1' ||
    binding?.bindingVersion === 'openItem.issue/v2'
  );
}

export interface BoundOpenItems {
  readonly declared: boolean;
  /** The compiled binding by operation ID (every core operation). */
  readonly operations: ReadonlyMap<string, OpenItemOperationBinding>;
  /** Core-written role fields by entity: out of every create and update. */
  readonly protectedFields: ReadonlyMap<string, ReadonlySet<string>>;
}

export type OpenItemsBinding =
  | { readonly status: 'bound'; readonly binding: BoundOpenItems }
  | {
      readonly status: 'refused';
      readonly path: string;
      readonly subjectId: string;
      readonly message: string;
    };

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = PackageV6['fields'][number];
type Operation = PackageV6['operations'][number];

function declarationsOf(revision: VersionedNormalizedApplicationPackage): {
  readonly items: readonly OpenItemDeclaration[];
  readonly applications: readonly OpenItemApplicationDeclaration[];
} {
  if (revision.languageVersion !== 'v6') return { items: [], applications: [] };
  const v6 = revision as PackageV6 & {
    openItems?: readonly OpenItemDeclaration[];
    openItemApplications?: readonly OpenItemApplicationDeclaration[];
  };
  return {
    items: v6.openItems ?? [],
    applications: v6.openItemApplications ?? [],
  };
}

/** True when the revision declares any open-item key (the reader floor). */
export function declaresOpenItems(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  const { items, applications } = declarationsOf(revision);
  return items.length > 0 || applications.length > 0;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The precondition `state equals draft`, exactly. */
function draftOnly(
  precondition: unknown,
  stateFieldId: string,
  draft: string,
): boolean {
  return (
    isRecord(precondition) &&
    precondition.kind === 'fieldComparisonPredicate' &&
    precondition.operator === 'equals' &&
    isRecord(precondition.field) &&
    precondition.field.targetId === stateFieldId &&
    isRecord(precondition.value) &&
    precondition.value.kind === 'textValue' &&
    precondition.value.value === draft
  );
}

/** CREDIT-PART-1 (review B1): a posted credit note, not money received. */
export const countsAsCredit = (source: OpenItemTypeBinding) =>
  source.posting !== undefined &&
  source.posting.counterRole.allowedRoleIds.some(
    (role) => !RECEIVED_MONEY_ROLES.has(role),
  );

/** CREDIT-LINE-ACCOUNT-1: words about a credit of invoice lines, said of a
 * supplier's bill. Only for fixed words, never for a name somebody typed. */
export const ofDirection = (
  direction: OpenItemTypeBinding['direction'],
  words: string,
): string =>
  direction === 'receivable'
    ? words
    : words
        .replaceAll('the customer who was billed', 'the supplier who billed')
        .replace(/\b([Aa])n invoice/gu, '$1 bill')
        .replaceAll('invoice', 'bill')
        .replaceAll('customer', 'supplier');

/** EVERY-LINKED-1: a document that says money came in: posted to money alone or,
 * in an application without books, one that carries an amount and no lines. */
export const isMoneyReceived = (source: OpenItemTypeBinding) =>
  source.posting
    ? !countsAsCredit(source)
    : source.lines === undefined && source.credits === undefined;

/**
 * CREDIT-PART-1: what a credit was used for, by the document it was applied
 * to: money paid back (its counter is money alone), money set aside for a
 * record (DEPOSIT-HOLD-1), or else an invoice it took something off.
 */
export function creditUsedFor(
  target: OpenItemTypeBinding,
): 'paidBack' | 'held' | 'invoice' {
  const roles = target.posting?.counterRole.allowedRoleIds ?? [];
  if (!roles.length) return 'invoice';
  if (roles.every((role) => RECEIVED_MONEY_ROLES.has(role))) return 'paidBack';
  return roles.every((role) => role === HELD_MONEY_ROLE) ? 'held' : 'invoice';
}

/**
 * Binds every open-item declaration of a revision. A revision without them
 * binds to an empty result, and nothing is emitted for it.
 */
export function bindOpenItems(
  revision: VersionedNormalizedApplicationPackage,
  postingFloor: number = PAYABLE_POSTING_OPERATION_READER,
): OpenItemsBinding {
  const empty: BoundOpenItems = {
    declared: false,
    operations: new Map(),
    protectedFields: new Map(),
  };
  // A number assigned at a transition is the number role of an open item
  // issued across it: without one, nothing would ever issue that number.
  const declaredItems = declarationsOf(revision).items;
  for (const field of revision.fields) {
    const numbering =
      'numbering' in field
        ? (field.numbering as
            { assignOn?: { transitionId: string } } | undefined)
        : undefined;
    if (
      numbering?.assignOn &&
      !declaredItems.some(
        (item) =>
          item.numberFieldId === field.fieldId &&
          item.issue.transitionId === numbering.assignOn?.transitionId,
      )
    )
      return {
        status: 'refused',
        path: '$.fields.numbering',
        subjectId: field.fieldId,
        message:
          'A number assigned at a transition is the number role of an open item issued across it.',
      };
  }
  // Tax is assessed by an issuing role; with none, nothing would assess it.
  if (!declaresOpenItems(revision) && declaresDocumentTaxes(revision))
    return {
      status: 'refused',
      path: '$.documentTaxes',
      subjectId: '$.documentTaxes',
      message:
        'Tax is declared on a document type that carries an issuing role with lines.',
    };
  if (
    !declaresOpenItems(revision) &&
    !hasOpenItemPostings(revision) &&
    !(revision.languageVersion === 'v6' && revision.cardCollections)
  ) {
    // An open-item operation with no declaration would reach the core unbound.
    const stray = revision.operations.find(
      (operation) =>
        operation.lifecycle === 'active' &&
        operation.effect.kind === 'registeredCapabilityEffect' &&
        OPEN_ITEM_CAPABILITIES.includes(operation.effect.capability.targetId),
    );
    return stray
      ? {
          status: 'refused',
          path: '$.operations',
          subjectId: stray.operationId,
          message:
            'An open-item operation is named by an open-item declaration.',
        }
      : { status: 'bound', binding: empty };
  }
  const v6 = revision as PackageV6 & {
    rollups?: readonly { readonly fieldId: string }[];
    derivedDecimals?: readonly { readonly fieldId: string }[];
    derivedTotals?: readonly { readonly fieldId: string }[];
    createOnlyFields?: readonly { readonly fieldId: string }[];
  };
  const { items, applications } = declarationsOf(revision);
  const refuse = (
    path: string,
    subjectId: string,
    message: string,
  ): OpenItemsBinding => ({ status: 'refused', path, subjectId, message });
  const entities = new Map<string, PackageV6['entities'][number]>(
    v6.entities.map((e) => [e.entityId, e]),
  );
  const fields = new Map<string, Field>(v6.fields.map((f) => [f.fieldId, f]));
  const relations = new Map<string, PackageV6['relations'][number]>(
    v6.relations.map((r) => [r.relationId, r]),
  );
  const queries = new Map<string, PackageV6['queries'][number]>(
    v6.queries.map((q) => [q.queryId, q]),
  );
  const operations = new Map<string, Operation>(
    v6.operations.map((o) => [o.operationId, o]),
  );
  const computed = new Set([
    ...(v6.rollups ?? []).map((r) => r.fieldId),
    ...(v6.derivedDecimals ?? []).map((d) => d.fieldId),
    ...(v6.derivedTotals ?? []).map((d) => d.fieldId),
  ]);
  const createOnly = new Set((v6.createOnlyFields ?? []).map((c) => c.fieldId));
  const activeEntity = (entityId: string) => {
    const entity = entities.get(entityId);
    return entity && entity.lifecycle === 'active' ? entity : undefined;
  };
  const fieldOf = (entityId: string, fieldId: string | undefined) => {
    const field = fieldId === undefined ? undefined : fields.get(fieldId);
    return field &&
      field.entity.targetId === entityId &&
      field.lifecycle === 'active'
      ? field
      : undefined;
  };
  const scaleOf = (field: Field | undefined) =>
    field?.fieldType.kind === 'exactDecimalFieldType'
      ? field.fieldType.scale
      : null;
  const numberingOf = (field: Field) =>
    'numbering' in field
      ? (field.numbering as
          | {
              sequenceId: string;
              prefix: string;
              minimumDigits: number;
              start: number;
              assignOn?: { transitionId: string };
              scope?: string;
            }
          | undefined)
      : undefined;
  const capabilityOperation = (
    operationId: string,
    capabilityId: string,
    readEntityId: string,
  ) => {
    const operation = operations.get(operationId);
    if (
      !operation ||
      operation.lifecycle !== 'active' ||
      operation.tier !== 'o1' ||
      operation.effect.kind !== 'registeredCapabilityEffect' ||
      operation.effect.capability.targetId !== capabilityId ||
      operation.confirmation !== 'humanRequired'
    )
      return false;
    const readBack = queries.get(operation.readBack.targetId);
    return (
      readBack?.lifecycle === 'active' &&
      readBack.queryType === 'get' &&
      readBack.sourceEntity.targetId === readEntityId
    );
  };
  const entityOperations = (entityId: string) =>
    v6.operations.filter(
      (operation) =>
        operation.lifecycle === 'active' &&
        'entity' in operation.effect &&
        operation.effect.entity.targetId === entityId,
    );

  const bound = new Map<string, OpenItemTypeBinding>();
  const protectedFields = new Map<string, ReadonlySet<string>>();
  const operationBindings = new Map<string, OpenItemOperationBinding>();
  // Void and application bindings carry ledgers, known once every
  // application type is read: claimed here, bound after both loops.
  const claimed = new Set<string>();
  const voids = new Map<string, string>();
  // OO-2a: carry-in operation -> its item type, bound with the ledger below.
  const carryIns = new Map<string, OpenItemDeclaration>();
  // Every item type numbers in the same companies, so one prefix is one series.
  const prefixes = new Map<string, string>();
  const issuers = new Map<string, DocumentTaxIssuer>();
  // SALES-TAX-T4A: the fields a tax rule's words may name a line's number by.
  const numberedLines = new Set<string>(
    v6.fields.filter((f) => f.lifecycle === 'active').map((f) => f.fieldId),
  );
  const postings = v6.openItemPostings ?? [];
  // These optional sibling declarations are independently versioned.
  const siblings = v6 as typeof v6 & {
    documentTaxes?: readonly { entityId: string }[];
    postingRules?: readonly { sourceTypeId: string }[];
  };
  const ahead = paidAheadTypes(v6);
  const seenTypes = new Set<string>();
  const seenRules = new Set<string>();
  for (const rule of postings) {
    const type = rule.openItemEntityId;
    const item = items.find((candidate) => candidate.entityId === type);
    const role = rule.counterRole;
    const reject = (message: string) =>
      refuse('$.openItemPostings', rule.id, message);
    if (!item || !item.documentDateFieldId)
      return reject(
        'Document posting requires an open item with a document date.',
      );
    if (
      item.direction === 'payable' &&
      postingFloor < PAYABLE_POSTING_OPERATION_READER
    )
      return reject('This posting version does not support payable documents.');
    const inventoryRole = role.allowedRoleIds.find(
      (id) =>
        id === 'northstar.ledger:role.cost_of_sales' ||
        id === 'northstar.ledger:role.inventory_asset',
    );
    if (inventoryRole)
      return reject(
        item.direction === 'payable'
          ? `Payable counter role ${inventoryRole} requires inventory posting.`
          : `Receivable counter role ${inventoryRole} requires inventory posting.`,
      );
    if (seenTypes.has(type) || seenRules.has(rule.id))
      return reject('One distinct posting rule issues each open item type.');
    seenTypes.add(type);
    seenRules.add(rule.id);
    if (v6.operations.some((op) => op.documentPosting?.header.entity === type))
      return reject(
        'An open item posting owns all posting for its record type.',
      );
    if (
      postingFloor < MAPPED_POSTING_OPERATION_READER &&
      siblings.documentTaxes?.some((tax) => tax.entityId === type)
    )
      return reject('This posting version requires an untaxed document.');
    if (
      new Set(role.allowedRoleIds).size !== role.allowedRoleIds.length ||
      !role.allowedRoleIds.includes(role.defaultRoleId) ||
      role.allowedRoleIds.some(
        (id) =>
          !counterRoles.has(id) &&
          // BILL-CONTROL-1: only money paid to a supplier before the bill.
          !(id === SUPPLIER_PREPAYMENTS_ROLE && ahead.has(type)) &&
          // SUPPLIER-CREDIT-1: only a credit for goods sent back.
          !(id === PRICE_DIFFERENCE_ROLE && item.returned),
      )
    )
      return reject(
        'Counter roles must be distinct known non-control, non-tax roles and include the default.',
      );
    if (role.lineRoleFieldId) {
      const source =
        item.lines &&
        relations.get(item.lines.relationId)?.sourceEntity.targetId;
      if (
        !source ||
        fieldOf(source, role.lineRoleFieldId)?.fieldType.kind !==
          'textFieldType'
      )
        return reject(
          'The line role must be a stored text field of the item’s own lines.',
        );
    }
    if (role.lineAccountFieldId) {
      // A credit that follows its invoice, or goods sent back, has no choice.
      const source =
        item.lines &&
        relations.get(item.lines.relationId)?.sourceEntity.targetId;
      if (
        !source ||
        item.credits ||
        item.returned ||
        postingFloor < MAPPED_POSTING_OPERATION_READER ||
        role.lineAccountFieldId === role.lineRoleFieldId ||
        computed.has(role.lineAccountFieldId) ||
        fieldOf(source, role.lineAccountFieldId)?.fieldType.kind !==
          'textFieldType'
      )
        return reject(
          'The account of a line must be a stored text field of the item’s own lines, and a credit that follows its invoice or its goods has none.',
        );
    }
    if (role.stockLineFieldId) {
      const source =
        item.lines &&
        relations.get(item.lines.relationId)?.sourceEntity.targetId;
      if (
        !source ||
        fieldOf(source, role.stockLineFieldId)?.fieldType.kind !==
          'booleanFieldType'
      )
        return reject(
          'The stock line flag must be a stored yes/no field of the item’s own lines.',
        );
    }
    if (role.recognition && 'creditsRelationId' in role.recognition) {
      // DEFERRED-REVENUE-1 (credit notes): a lined receivable credit whose
      // stored, optional header link targets a lined invoice type whose own
      // rule recognizes lines over time.
      const link = relations.get(role.recognition.creditsRelationId);
      const target = link?.targetEntity.targetId;
      const invoice = items.find((candidate) => candidate.entityId === target);
      const invoiceRule = postings.find(
        (other) => other.openItemEntityId === target,
      );
      if (
        item.direction !== 'receivable' ||
        item.side !== 'credit' ||
        !item.lines ||
        role.stockLineFieldId ||
        role.stockLines ||
        !link ||
        link.lifecycle !== 'active' ||
        link.sourceEntity.targetId !== type ||
        link.cardinality !== 'manyToOne' ||
        !invoice ||
        invoice.direction !== 'receivable' ||
        invoice.side !== 'debit' ||
        !invoiceRule?.counterRole.recognition ||
        !('startFieldId' in invoiceRule.counterRole.recognition)
      )
        return reject(
          'A credit note reduces recognition through a stored link from a lined receivable credit to an invoice type that recognizes lines over time.',
        );
    } else if (role.recognition) {
      // DEFERRED-REVENUE-1: an invoice (receivable debit) with lines, whose
      // dates (and count) are stored fields of its own lines. Stock lines and
      // a line that may choose deferred revenue itself are refused, so the
      // deferred credit at issue is exactly the scheduled lines.
      const source =
        item.lines &&
        relations.get(item.lines.relationId)?.sourceEntity.targetId;
      const { startFieldId, periodsFieldId } = role.recognition;
      const endFieldId =
        'endFieldId' in role.recognition
          ? role.recognition.endFieldId
          : undefined;
      // PREPAID-SPREAD-1: the same for a bill, whose dated lines wait on an
      // asset the rule names and no line may choose.
      const holding =
        'holdingRoleId' in role.recognition
          ? role.recognition.holdingRoleId
          : undefined;
      const stored = (fieldId: string | undefined, kind: string) =>
        source !== undefined &&
        fieldId !== undefined &&
        fieldOf(source, fieldId)?.fieldType.kind === kind &&
        !computed.has(fieldId);
      if (
        item.direction !== (holding ? 'payable' : 'receivable') ||
        item.side !== 'debit' ||
        !source ||
        role.stockLineFieldId ||
        role.stockLines ||
        role.allowedRoleIds.includes(
          holding ?? 'northstar.ledger:role.deferred_revenue',
        )
      )
        return reject(
          holding
            ? 'A cost over several months needs a lined bill whose lines do not choose the account it waits on.'
            : 'Recognition over time needs a lined invoice whose lines take income roles.',
        );
      if (
        !stored(startFieldId, 'dateFieldType') ||
        (endFieldId !== undefined && !stored(endFieldId, 'dateFieldType')) ||
        (periodsFieldId !== undefined &&
          !stored(periodsFieldId, 'integerFieldType')) ||
        new Set([startFieldId, endFieldId ?? periodsFieldId]).size !== 2
      )
        return reject(
          'Recognition reads a stored start date and an end date or a whole number of periods on the invoice’s own lines.',
        );
    }
    if (rule.receiptComparison) {
      const stock = role.stockLines;
      const receipt = stock && relations.get(stock.receiptLink);
      const comparison = rule.receiptComparison;
      const alone = 'arrivalAccountRelationId' in comparison;
      const path =
        !alone && receipt
          ? postedDeliveryPath(revision, receipt.targetEntity.targetId)
          : null;
      const lone =
        alone && receipt
          ? loneDeliveryPath(revision, receipt.targetEntity.targetId)
          : null;
      const party = relations.get(item.counterpartyRelationId);
      if (
        !stock ||
        !receipt?.required ||
        (!path && !lone) ||
        !party ||
        !item.void ||
        item.direction !== 'payable' ||
        item.side !== 'debit' ||
        role.defaultRoleId !== 'northstar.ledger:role.expense' ||
        role.lineRoleFieldId ||
        role.allowedRoleIds.length !== 1
      )
        return reject(
          'Choose a payable with a priced receipt for the comparison.',
        );
      if (lone && alone) {
        if (
          !deliveryAccounts(revision, lone.deliveryEntityId).some(
            (r) =>
              r.relationId === comparison.arrivalAccountRelationId &&
              r.targetEntity.targetId === party.targetEntity.targetId,
          )
        )
          return reject('Choose the supplier link of the arrival.');
      }
      const { accounts, rates } = path
        ? receiptOrderFields(revision, path)
        : { accounts: [], rates: [] };
      const { orderAccountRelationId, orderUnitPriceFieldId } = alone
        ? { orderAccountRelationId: '', orderUnitPriceFieldId: '' }
        : comparison;
      if (
        !alone &&
        (!accounts.some(
          (r) =>
            r.relationId === orderAccountRelationId &&
            r.targetEntity.targetId === party.targetEntity.targetId,
        ) ||
          !rates.some((f) => f.fieldId === orderUnitPriceFieldId))
      )
        return reject(
          'Choose the supplier link and stored unit price on the original request.',
        );
    }
    if (role.costObjectLink) {
      // JOB-PROFITABILITY-2: the lines' own stored to-one reference to a
      // declared cost-object type; both ends company owned. The writer
      // checks at posting that the record is live, readable and in the
      // entry company.
      const source =
        item.lines &&
        relations.get(item.lines.relationId)?.sourceEntity.targetId;
      const link = relations.get(role.costObjectLink);
      const owned = (entityId: string | undefined) => {
        const entity = entityId ? activeEntity(entityId) : undefined;
        return (
          !!entity &&
          'companyOwnership' in entity &&
          entity.companyOwnership === 'entityOwned'
        );
      };
      if (
        !source ||
        postingFloor < MAPPED_POSTING_OPERATION_READER ||
        !link ||
        link.lifecycle !== 'active' ||
        link.cardinality !== 'manyToOne' ||
        link.ownership !== 'reference' ||
        link.sourceEntity.targetId !== source ||
        !owned(source) ||
        !owned(link.targetEntity.targetId) ||
        !v6.costObjects?.some(
          (type) => type.entityId === link.targetEntity.targetId,
        ) ||
        role.costObjectLink === role.stockLines?.itemFieldId ||
        role.costObjectLink === role.stockLines?.receiptLink
      )
        return reject(
          'The record link is a to-one link from the item’s own lines to a declared cost-object type.',
        );
    }
    if (role.dimensionLinks) {
      // SHOP-RESULT-1A: each kind is declared, and each link is a stored
      // to-one reference from the lines, or the item, to the kind's own list.
      // A credit of invoice lines copies the invoice's marks, and a credit for
      // goods sent back books no income or cost of its own, so neither has any.
      const source =
        item.lines &&
        relations.get(item.lines.relationId)?.sourceEntity.targetId;
      const owned = (entityId: string | undefined) => {
        const entity = entityId ? activeEntity(entityId) : undefined;
        return (
          !!entity &&
          'companyOwnership' in entity &&
          entity.companyOwnership === 'entityOwned'
        );
      };
      const gives = (
        relationId: string | undefined,
        from: string | undefined,
        list: string,
      ) => {
        if (relationId === undefined) return true;
        const link = relations.get(relationId);
        return (
          from !== undefined &&
          owned(from) &&
          link?.lifecycle === 'active' &&
          link.cardinality === 'manyToOne' &&
          link.ownership === 'reference' &&
          link.sourceEntity.targetId === from &&
          link.targetEntity.targetId === list
        );
      };
      if (
        postingFloor < MAPPED_POSTING_OPERATION_READER ||
        item.credits ||
        item.returned ||
        role.dimensionLinks.some((link, index, all) => {
          const kind = v6.ledgerDimensions?.find(
            (one) => one.dimensionId === link.dimensionId,
          );
          const before = all[index - 1];
          return (
            !kind ||
            !activeEntity(kind.entityId) ||
            (before !== undefined && before.dimensionId >= link.dimensionId) ||
            !gives(link.lineRelationId, source, kind.entityId) ||
            !gives(link.headerRelationId, item.entityId, kind.entityId)
          );
        })
      )
        return reject(
          'Each mark is a declared kind, given by a to-one link from the lines or from the item to the list of that kind. A credit that takes back invoice lines or goods has none of its own.',
        );
    }
    if (role.stockLines) {
      // BILL-CLAIM amendment 1: the item and receipt are the lines' own
      // reference links, the quantity a stored decimal of the lines.
      const source =
        item.lines &&
        relations.get(item.lines.relationId)?.sourceEntity.targetId;
      const link = (relationId: string) => {
        const relation = relations.get(relationId);
        return (
          relation !== undefined &&
          relation.lifecycle === 'active' &&
          relation.ownership !== 'parentScopedChild' &&
          relation.sourceEntity.targetId === source
        );
      };
      const { itemFieldId, quantityFieldId, receiptLink } = role.stockLines;
      if (
        !source ||
        !link(itemFieldId) ||
        !link(receiptLink) ||
        itemFieldId === receiptLink ||
        fieldOf(source, quantityFieldId)?.fieldType.kind !==
          'exactDecimalFieldType' ||
        computed.has(quantityFieldId)
      )
        return reject(
          'Stock lines name the item’s own lines’ item link, receipt link and stored quantity.',
        );
    }
  }
  for (const item of items) {
    const path = '$.openItems';
    const subject = item.entityId;
    const entity = activeEntity(item.entityId);
    if (!entity)
      return refuse(path, subject, 'An open item is an active record type.');
    if (bound.has(item.entityId))
      return refuse(path, subject, 'Declare a record type an open item once.');
    if (
      !('companyOwnership' in entity) ||
      entity.companyOwnership !== 'entityOwned'
    )
      return refuse(
        path,
        subject,
        'An open item belongs to one company: its record type is company owned.',
      );
    // Money roles: one exact decimal scale for every amount of the item.
    const amountRoles = [
      ['subtotal', item.subtotalFieldId],
      ['total', item.totalFieldId],
      ['applied', item.appliedFieldId],
      ['balance', item.balanceFieldId],
      ...(item.amountFieldId ? [['amount', item.amountFieldId]] : []),
    ] as const;
    let scale: number | null = null;
    for (const [role, fieldId] of amountRoles) {
      const field = fieldOf(item.entityId, fieldId);
      const fieldScale = scaleOf(field);
      if (!field || fieldScale === null)
        return refuse(
          path,
          fieldId,
          `The ${role} role is an exact decimal field of the open item's record type.`,
        );
      if (scale !== null && fieldScale !== scale)
        return refuse(
          path,
          fieldId,
          'Every amount of an open item has the same scale.',
        );
      scale = fieldScale;
    }
    // The core writes these; a generic write would forge a figure.
    const written = [
      item.numberFieldId,
      item.subtotalFieldId,
      item.totalFieldId,
      item.appliedFieldId,
      item.balanceFieldId,
    ];
    if (new Set([...written, item.amountFieldId]).size !== written.length + 1)
      return refuse(path, subject, 'Each open-item role is its own field.');
    for (const fieldId of written) {
      const field = fieldOf(item.entityId, fieldId);
      if (!field)
        return refuse(path, fieldId, 'A role field belongs to the open item.');
      if (computed.has(fieldId))
        return refuse(
          path,
          fieldId,
          'The core writes this figure when the item is issued; it is not a total or derived value read from lines.',
        );
      if (field.presence === 'required')
        return refuse(
          path,
          fieldId,
          'A figure the core writes is absent on a draft, so the field is optional.',
        );
    }
    const currency = fieldOf(item.entityId, item.currencyFieldId);
    if (
      !currency ||
      currency.fieldType.kind !== 'textFieldType' ||
      currency.presence !== 'required'
    )
      return refuse(
        path,
        item.currencyFieldId,
        "The currency role is a required text field of the open item's record type.",
      );
    if (!createOnly.has(item.currencyFieldId))
      return refuse(
        path,
        item.currencyFieldId,
        "An open item's currency is fixed at creation: declare it create-only.",
      );
    for (const [role, fieldId] of [
      ['document date', item.documentDateFieldId],
      ['due date', item.dueDateFieldId],
    ] as const)
      if (
        fieldId !== undefined &&
        fieldOf(item.entityId, fieldId)?.fieldType.kind !== 'dateFieldType'
      )
        return refuse(
          path,
          fieldId,
          `The ${role} role is a date field of the open item.`,
        );
    const counterparty = relations.get(item.counterpartyRelationId);
    if (
      !counterparty ||
      counterparty.lifecycle !== 'active' ||
      counterparty.sourceEntity.targetId !== item.entityId ||
      counterparty.cardinality !== 'manyToOne' ||
      !counterparty.required
    )
      return refuse(
        path,
        item.counterpartyRelationId,
        'The counterparty is a required link from the open item to one record.',
      );
    // Exactly one amount source: lines, or an entered amount.
    if ((item.lines === undefined) === (item.amountFieldId === undefined))
      return refuse(
        path,
        subject,
        'An open item totals its lines or copies its entered amount: declare exactly one.',
      );
    let lines: OpenItemTypeBinding['lines'];
    if (item.lines) {
      const relation = relations.get(item.lines.relationId);
      if (
        !relation ||
        relation.lifecycle !== 'active' ||
        relation.targetEntity.targetId !== item.entityId ||
        relation.ownership !== 'parentScopedChild'
      )
        return refuse(
          path,
          item.lines.relationId,
          'Lines are parent-scoped children of the open item, so the draft-only header guard freezes them at issue.',
        );
      const lineEntity = relation.sourceEntity.targetId;
      const amount = fieldOf(lineEntity, item.lines.amountFieldId);
      if (scaleOf(amount) !== scale)
        return refuse(
          path,
          item.lines.amountFieldId,
          "A line amount is an exact decimal of the line type, at the item's scale.",
        );
      lines = {
        entityId: lineEntity,
        relationId: item.lines.relationId,
        amountFieldId: item.lines.amountFieldId,
      };
    }
    // The state map over the item's machine.
    const machine = v6.stateMachines.find(
      (candidate) => candidate.machineId === item.states.machineId,
    );
    const states = [
      item.states.draft,
      item.states.open,
      item.states.partiallySettled,
      item.states.settled,
      item.states.void,
    ];
    if (
      !machine ||
      machine.lifecycle !== 'active' ||
      machine.entity.targetId !== item.entityId ||
      machine.initialState.targetId !== item.states.draft ||
      new Set(states).size !== states.length ||
      states.some(
        (state) => !machine.states.some((entry) => entry.stateId === state),
      )
    )
      return refuse(
        path,
        item.states.machineId,
        "The state map names five distinct states of the open item's own machine, starting in draft.",
      );
    const stateFieldId = machine.stateField.fieldId;
    const issueTransition = machine.transitions.find(
      (transition) => transition.transitionId === item.issue.transitionId,
    );
    if (
      !issueTransition ||
      issueTransition.fromState.targetId !== item.states.draft ||
      issueTransition.toState.targetId !== item.states.open
    )
      return refuse(
        path,
        item.issue.transitionId,
        "Issue is the machine's transition from draft to open.",
      );
    // Only the core moves the machine: a generic transition would issue or
    // void with no number, total or balance check.
    const machineTransitions = new Set(
      machine.transitions.map((transition) => transition.transitionId),
    );
    const generic = v6.operations.find(
      (operation) =>
        operation.lifecycle === 'active' &&
        operation.effect.kind === 'transitionStateEffect' &&
        machineTransitions.has(operation.effect.transition.targetId),
    );
    if (generic)
      return refuse(
        '$.operations',
        generic.operationId,
        "Only the open-item core moves an open item's state; remove the generic transition.",
      );
    // Generic writes stay on drafts: update, archive and restore are each
    // draft-only, and at least one update exists (the lines' parent guard).
    const writes = entityOperations(item.entityId);
    const updates = writes.filter(
      (operation) => operation.effect.kind === 'updateRecordEffect',
    );
    if (lines && updates.length === 0)
      return refuse(
        '$.operations',
        subject,
        'An open item with lines declares a draft-only update, which freezes its lines at issue.',
      );
    const loose = writes.find(
      (operation) =>
        operation.effect.kind !== 'createRecordEffect' &&
        !draftOnly(operation.precondition, stateFieldId, item.states.draft),
    );
    if (loose)
      return refuse(
        '$.operations',
        loose.operationId,
        'A generic update, archive or restore of an open item is draft-only.',
      );
    // The number: assigned at this issue, counted per company.
    const numberField = fieldOf(item.entityId, item.numberFieldId)!;
    const numbering = numberingOf(numberField);
    if (
      numberField.fieldType.kind !== 'textFieldType' ||
      !numbering ||
      numbering.assignOn?.transitionId !== item.issue.transitionId ||
      numbering.scope !== 'legalEntity'
    )
      return refuse(
        path,
        item.numberFieldId,
        "The number role is a text field numbered on this item's issue transition, per company.",
      );
    // Two series under one prefix would print the same number twice.
    if (prefixes.has(numbering.prefix))
      return refuse(
        path,
        item.numberFieldId,
        'Each open-item type numbers under its own prefix: another type of this company already uses it.',
      );
    prefixes.set(numbering.prefix, item.entityId);
    if (
      !capabilityOperation(
        item.issue.operationId,
        OPEN_ITEM_ISSUE_CAPABILITY,
        item.entityId,
      )
    )
      return refuse(
        path,
        item.issue.operationId,
        'Issue is an active, person-confirmed open-item issue operation that reads the item back.',
      );
    if (operationBindings.has(item.issue.operationId))
      return refuse(path, item.issue.operationId, 'An issue issues one type.');
    if (item.void) {
      const voidTransition = machine.transitions.find(
        (transition) => transition.transitionId === item.void?.transitionId,
      );
      if (
        !voidTransition ||
        voidTransition.fromState.targetId !== item.states.open ||
        voidTransition.toState.targetId !== item.states.void
      )
        return refuse(
          path,
          item.void.transitionId,
          "Void is the machine's transition from open to void.",
        );
      if (
        !capabilityOperation(
          item.void.operationId,
          OPEN_ITEM_VOID_CAPABILITY,
          item.entityId,
        ) ||
        claimed.has(item.void.operationId)
      )
        return refuse(
          path,
          item.void.operationId,
          'Void is an active, person-confirmed open-item void operation that reads the item back, for one type.',
        );
      claimed.add(item.void.operationId);
      voids.set(item.void.operationId, item.entityId);
    }
    const posting = postings.find(
      (rule) => rule.openItemEntityId === item.entityId,
    );
    // OO-2a: a carry-in posts one opening entry under the type's own rule,
    // so a later void has a rule identity to cite (note §2).
    const legacyGrossFieldId = item.carryIn?.legacyGrossFieldId;
    if (item.carryIn) {
      const carry = item.carryIn.operationId;
      if (!posting)
        return refuse(
          path,
          carry,
          'openItem.carryInWithoutPosting: a carry-in posts under the type’s own posting rule; declare one first.',
        );
      if (
        !capabilityOperation(
          carry,
          OPEN_ITEM_CARRY_IN_CAPABILITY,
          item.entityId,
        ) ||
        claimed.has(carry) ||
        carryIns.has(carry) ||
        carry === item.issue.operationId ||
        operationBindings.has(carry)
      )
        return refuse(
          path,
          carry,
          'Carry-in is its own active, person-confirmed open-item carry-in operation that reads the item back, for one type.',
        );
      if (legacyGrossFieldId !== undefined) {
        const gross = fieldOf(item.entityId, legacyGrossFieldId);
        if (
          !gross ||
          scaleOf(gross) !== scale ||
          computed.has(legacyGrossFieldId) ||
          gross.presence === 'required' ||
          [
            ...written,
            item.currencyFieldId,
            item.amountFieldId,
            item.documentDateFieldId,
            item.dueDateFieldId,
          ].includes(legacyGrossFieldId)
        )
          return refuse(
            path,
            legacyGrossFieldId,
            'The original gross is its own optional exact decimal field of the item, at its scale, written only by the carry-in.',
          );
      }
      claimed.add(carry);
      carryIns.set(carry, item);
    }
    const binding: OpenItemTypeBinding = {
      ...(posting && {
        posting: {
          id: posting.id,
          version: posting.version,
          counterRole: posting.counterRole,
          documentDateFieldId: item.documentDateFieldId!,
        },
      }),
      entityId: item.entityId,
      direction: item.direction,
      side: item.side,
      counterpartyRelationId: item.counterpartyRelationId,
      currencyFieldId: item.currencyFieldId,
      numberFieldId: item.numberFieldId,
      subtotalFieldId: item.subtotalFieldId,
      totalFieldId: item.totalFieldId,
      appliedFieldId: item.appliedFieldId,
      balanceFieldId: item.balanceFieldId,
      ...(lines ? { lines } : {}),
      ...(item.amountFieldId ? { amountFieldId: item.amountFieldId } : {}),
      stateFieldId,
      states: {
        draft: item.states.draft,
        open: item.states.open,
        partiallySettled: item.states.partiallySettled,
        settled: item.states.settled,
        void: item.states.void,
      },
      number: {
        sequenceId: numbering.sequenceId,
        prefix: numbering.prefix,
        minimumDigits: numbering.minimumDigits,
        start: numbering.start,
      },
      scale: scale!,
      ...(item.sending === undefined ? {} : { sending: item.sending }),
      ...(item.heldAs === undefined ? {} : { heldAs: item.heldAs }),
    };
    bound.set(item.entityId, binding);
    // OO-2a: the original gross is written only by the carry-in.
    const coreWritten = legacyGrossFieldId
      ? [...written, legacyGrossFieldId]
      : written;
    protectedFields.set(item.entityId, new Set(coreWritten));
    issuers.set(item.entityId, {
      entityId: item.entityId,
      direction: item.direction,
      side: item.side,
      documentDateFieldId: item.documentDateFieldId,
      roleFieldIds: [
        ...written,
        item.currencyFieldId,
        ...(item.documentDateFieldId ? [item.documentDateFieldId] : []),
        ...(item.dueDateFieldId ? [item.dueDateFieldId] : []),
        ...(item.amountFieldId ? [item.amountFieldId] : []),
        ...(legacyGrossFieldId === undefined ? [] : [legacyGrossFieldId]),
        stateFieldId,
      ],
      lineEntityId: lines?.entityId,
      ...(lines &&
        numberedLines.has(
          `${lines.entityId.replace(':entity.', ':field.')}_line_number`,
        ) && {
          lineNumberFieldId: `${lines.entityId.replace(':entity.', ':field.')}_line_number`,
        }),
      scale: scale!,
      // SALES-TAX-T7A: a credit for goods sent back gives back its bill's tax.
      ...(item.returned ? { takesInvoiceLines: true } : {}),
      ...(binding.posting && postingFloor >= MAPPED_POSTING_OPERATION_READER
        ? { posts: true }
        : {}),
    });
    operationBindings.set(item.issue.operationId, {
      bindingVersion:
        binding.posting && postingFloor >= MAPPED_POSTING_OPERATION_READER
          ? 'openItem.issue/v2'
          : 'openItem.issue/v1',
      item: binding,
    });
  }

  // CREDIT-PART-1: bound once every item type is, since a credit names another.
  const creditors = new Map<string, OpenItemCreditor[]>();
  const creditUses = new Map<string, OpenItemCreditUse[]>();
  for (const item of items) {
    if (!item.credits) continue;
    const own = bound.get(item.entityId)!;
    const reject = (message: string) =>
      refuse('$.openItems.credits', item.entityId, message);
    const { invoiceRelationId, lineRelationId, quantityFieldId } = item.credits;
    const requiredLink = (relationId: string, source: string | undefined) => {
      const relation = relations.get(relationId);
      return relation?.lifecycle === 'active' &&
        relation.required &&
        relation.cardinality === 'manyToOne' &&
        relation.ownership === 'reference' &&
        relation.sourceEntity.targetId === source
        ? relation.targetEntity.targetId
        : undefined;
    };
    const invoice = bound.get(
      requiredLink(invoiceRelationId, item.entityId) ?? '',
    );
    if (
      own.side !== 'credit' ||
      !own.lines ||
      !invoice?.lines ||
      invoice.direction !== own.direction ||
      invoice.side !== 'debit' ||
      invoice.scale !== own.scale ||
      requiredLink(lineRelationId, own.lines.entityId) !==
        invoice.lines.entityId ||
      relations.get(invoice.counterpartyRelationId)?.targetEntity.targetId !==
        relations.get(own.counterpartyRelationId)?.targetEntity.targetId
    )
      return reject(
        'A credit that takes back invoice lines is a credit with lines, a required link to one invoice or bill type of the same customers or suppliers, and a required link from its lines to that document’s lines.',
      );
    if (quantityFieldId !== undefined) {
      const quantity = fieldOf(own.lines.entityId, quantityFieldId);
      if (
        quantity?.fieldType.kind !== 'exactDecimalFieldType' ||
        quantity.presence === 'required' ||
        quantityFieldId === own.lines.amountFieldId ||
        computed.has(quantityFieldId)
      )
        return reject(
          'The quantity a credit line takes back is an optional stored number of the credit’s own lines, beside its amount.',
        );
    }
    // CREDIT-LINE-ACCOUNT-1: the lines of the invoice may choose their account;
    // the credit declares one, and each of its lines posts where the invoice
    // line it names was booked.
    const plainRole = (binding: OpenItemTypeBinding, choosing = false) => {
      const role = binding.posting?.counterRole;
      return role &&
        (choosing ||
          (role.allowedRoleIds.length === 1 && !role.lineRoleFieldId)) &&
        !role.stockLineFieldId &&
        !role.stockLines &&
        !role.costObjectLink &&
        !role.recognition
        ? role.defaultRoleId
        : undefined;
    };
    const role = plainRole(invoice, true);
    if (
      !role ||
      plainRole(own) !== role ||
      item.carryIn ||
      postingFloor < MAPPED_POSTING_OPERATION_READER
    )
      return reject(
        'A credit takes back invoice lines on the accounts the invoice’s lines went to. Lines that take from stock, name a job, or are recognized over time cannot be credited this way.',
      );
    if (
      [invoice, own].filter((type) =>
        siblings.documentTaxes?.some((tax) => tax.entityId === type.entityId),
      ).length === 1
    )
      return reject(
        'An invoice and a credit that takes back its lines have sales tax together or not at all: add it to both in one change.',
      );
    issuers.set(own.entityId, {
      ...issuers.get(own.entityId)!,
      takesInvoiceLines: true,
    });
    const live = (binding: OpenItemTypeBinding) => [
      binding.states.open,
      binding.states.partiallySettled,
      binding.states.settled,
    ];
    const list = creditors.get(invoice.entityId) ?? [];
    list.push({
      entityId: own.entityId,
      invoiceRelationId,
      lineRelationId,
      lines: own.lines,
      numberFieldId: own.numberFieldId,
      stateFieldId: own.stateFieldId,
      live: live(own),
    });
    creditors.set(invoice.entityId, list);
    const uses = creditUses.get(invoice.entityId) ?? [];
    creditUses.set(invoice.entityId, uses);
    // Both lists are shared: whole for every credit type of the invoice once
    // every credit type and every application is bound.
    const binding: OpenItemTypeBinding = {
      ...own,
      credits: {
        invoiceRelationId,
        lineRelationId,
        ...(quantityFieldId !== undefined && { quantityFieldId }),
        invoice: {
          entityId: invoice.entityId,
          counterpartyRelationId: invoice.counterpartyRelationId,
          currencyFieldId: invoice.currencyFieldId,
          documentDateFieldId: invoice.posting!.documentDateFieldId,
          totalFieldId: invoice.totalFieldId,
          stateFieldId: invoice.stateFieldId,
          live: live(invoice),
          lines: invoice.lines,
          // SHOP-RESULT-1A: a credited line takes the mark of its invoice line.
          ...(invoice.posting!.counterRole.dimensionLinks && {
            dimensionLinks: invoice.posting!.counterRole.dimensionLinks,
          }),
        },
        creditors: list,
        uses,
      },
    };
    bound.set(item.entityId, binding);
    operationBindings.set(item.issue.operationId, {
      bindingVersion: 'openItem.issue/v2',
      item: binding,
    });
  }

  // SUPPLIER-CREDIT-1: bound once every item type is: a credit for goods sent
  // back reads the bill types of the same suppliers.
  for (const item of items) {
    if (!item.returned) continue;
    const goods = bindReturnedGoods(
      v6,
      item,
      bound,
      postingFloor >= MAPPED_POSTING_OPERATION_READER,
    );
    if (typeof goods === 'string')
      return refuse('$.openItems.returned', item.entityId, goods);
    const binding = { ...bound.get(item.entityId)!, returned: goods };
    bound.set(item.entityId, binding);
    operationBindings.set(item.issue.operationId, {
      bindingVersion: 'openItem.issue/v2',
      item: binding,
    });
  }

  const applicationEntities = new Set<string>();
  const pending: {
    readonly application: OpenItemApplicationDeclaration;
    readonly source: OpenItemTypeBinding;
    readonly target: OpenItemTypeBinding;
  }[] = [];
  for (const application of applications) {
    const path = '$.openItemApplications';
    const subject = application.entityId;
    const entity = activeEntity(application.entityId);
    if (
      !entity ||
      !('companyOwnership' in entity) ||
      entity.companyOwnership !== 'entityOwned' ||
      bound.has(application.entityId) ||
      applicationEntities.has(application.entityId)
    )
      return refuse(
        path,
        subject,
        'An application type is one active, company-owned record type that is not itself an open item.',
      );
    applicationEntities.add(application.entityId);
    const end = (relationId: string) => {
      const relation = relations.get(relationId);
      return relation &&
        relation.lifecycle === 'active' &&
        relation.sourceEntity.targetId === application.entityId &&
        relation.cardinality === 'manyToOne' &&
        relation.required
        ? bound.get(relation.targetEntity.targetId)
        : undefined;
    };
    const source = end(application.sourceRelationId);
    const target = end(application.targetRelationId);
    if (!source || source.side !== 'credit')
      return refuse(
        path,
        application.sourceRelationId,
        'The source is a required link to a credit-side open item.',
      );
    if (!target || target.side !== 'debit')
      return refuse(
        path,
        application.targetRelationId,
        'The target is a required link to a debit-side open item.',
      );
    if (source.direction !== target.direction)
      return refuse(
        path,
        subject,
        'An application stays within one direction: a receivable never settles a payable.',
      );
    const sourceParty = relations.get(source.counterpartyRelationId);
    const targetParty = relations.get(target.counterpartyRelationId);
    if (
      sourceParty?.targetEntity.targetId !== targetParty?.targetEntity.targetId
    )
      return refuse(
        path,
        subject,
        'Both ends name their counterparty from the same record type.',
      );
    const amount = fieldOf(application.entityId, application.amountFieldId);
    if (
      scaleOf(amount) === null ||
      scaleOf(amount) !== source.scale ||
      source.scale !== target.scale
    )
      return refuse(
        path,
        application.amountFieldId,
        "The applied amount is an exact decimal at both items' scale.",
      );
    // The core writes the company, both ends and the amount, nothing else:
    // any other required field would refuse every application at insert.
    const unwritten = v6.fields.find(
      (field) =>
        field.entity.targetId === application.entityId &&
        field.lifecycle === 'active' &&
        field.presence === 'required' &&
        field.fieldId !== application.amountFieldId,
    );
    if (unwritten)
      return refuse(
        path,
        unwritten.fieldId,
        'The core writes only the company, both ends and the amount of an application: every other field is optional.',
      );
    const link = v6.relations.find(
      (relation) =>
        relation.lifecycle === 'active' &&
        relation.sourceEntity.targetId === application.entityId &&
        relation.required &&
        relation.relationId !== application.sourceRelationId &&
        relation.relationId !== application.targetRelationId,
    );
    if (link)
      return refuse(
        path,
        link.relationId,
        'The core writes only the company, both ends and the amount of an application: every other link is optional.',
      );
    const generic = entityOperations(application.entityId)[0];
    if (generic)
      return refuse(
        '$.operations',
        generic.operationId,
        'Applications are written only by the open-item core: the type declares no generic operation.',
      );
    if (
      !capabilityOperation(
        application.applyOperationId,
        OPEN_ITEM_APPLY_CAPABILITY,
        application.entityId,
      ) ||
      claimed.has(application.applyOperationId)
    )
      return refuse(
        path,
        application.applyOperationId,
        'Apply is an active, person-confirmed open-item apply operation that reads an application back.',
      );
    claimed.add(application.applyOperationId);
    if (application.unapplyOperationId !== undefined) {
      if (
        !capabilityOperation(
          application.unapplyOperationId,
          OPEN_ITEM_UNAPPLY_CAPABILITY,
          application.entityId,
        ) ||
        claimed.has(application.unapplyOperationId)
      )
        return refuse(
          path,
          application.unapplyOperationId,
          'Unapply is an active, person-confirmed open-item unapply operation that reads an application back.',
        );
      claimed.add(application.unapplyOperationId);
    }
    if (application.issueWithApplication !== undefined) {
      const combined = application.issueWithApplication.operationId;
      const sourceIssue = items.find(
        (candidate) => candidate.entityId === source.entityId,
      )?.issue.operationId;
      if (
        !capabilityOperation(
          combined,
          OPEN_ITEM_ISSUE_CAPABILITY,
          source.entityId,
        ) ||
        claimed.has(combined) ||
        combined === sourceIssue ||
        operationBindings.has(combined)
      )
        return refuse(
          path,
          combined,
          'Issue with application is its own active, person-confirmed open-item issue operation that reads the source back.',
        );
      claimed.add(combined);
    }
    if (application.targetIssue !== undefined) {
      // OPEN-ITEM-TARGET-CONTRACT-1: the target's own issue becomes the
      // combined operation; no other route issues or posts the target.
      const combined = application.targetIssue.operationId;
      const targetItem = items.find(
        (candidate) => candidate.entityId === target.entityId,
      )!;
      const reject = (message: string) => refuse(path, combined, message);
      if (application.issueWithApplication !== undefined)
        return reject(
          'An application issues either its source or its target with the application, not both.',
        );
      if (combined !== targetItem.issue.operationId)
        return reject(
          'Target issue is the target type’s own issue operation, which it replaces.',
        );
      // The combined posting evaluates its business rules as one operation.
      // Neither leg has an evaluator for an additional record predicate.
      for (const id of [combined, application.applyOperationId]) {
        const operation = operations.get(id);
        if (
          !operation ||
          inspectPredicateForExecution(operation.precondition).outcome !==
            'accepted'
        )
          return reject(
            'Target issue requires unconditional issue and application operations.',
          );
      }
      if (
        pending.some(
          (other) =>
            other.application.targetIssue !== undefined &&
            other.target.entityId === target.entityId,
        )
      )
        return reject('One application issues each target type.');
      if (targetItem.carryIn !== undefined)
        return reject(
          'A target issued with its application has no carry-in: it would post alone.',
        );
      if (!target.posting || !source.posting)
        return reject(
          'Target issue posts the target, and applies a source that posts: declare both posting rules.',
        );
      if (postingFloor < MAPPED_POSTING_OPERATION_READER)
        return reject('This posting version does not support target issue.');
      if (application.unapplyOperationId === undefined || !targetItem.void)
        return reject(
          'Target issue needs the application’s unapply and the target’s void, so a mistaken target can be corrected.',
        );
    }
    pending.push({ application, source, target });
    if (countsAsCredit(source))
      creditUses.get(target.entityId)?.push({
        application: {
          entityId: application.entityId,
          sourceRelationId: application.sourceRelationId,
          targetRelationId: application.targetRelationId,
          amountFieldId: application.amountFieldId,
        },
        credit: {
          entityId: source.entityId,
          counterpartyRelationId: source.counterpartyRelationId,
          currencyFieldId: source.currencyFieldId,
          numberFieldId: source.numberFieldId,
          balanceFieldId: source.balanceFieldId,
          stateFieldId: source.stateFieldId,
          open: source.states.open,
        },
      });
  }
  const creditedOf = (
    source: OpenItemTypeBinding,
    target: OpenItemTypeBinding,
  ) =>
    creditors.has(target.entityId) && countsAsCredit(source)
      ? {
          creditors: creditors.get(target.entityId)!,
          creditUses: creditUses.get(target.entityId)!,
        }
      : {};
  // Each item type's ledger: every application type naming it at one end.
  const ledgerOf = (entityId: string): OpenItemLedger =>
    pending.flatMap(({ application, source, target }) => [
      ...(source.entityId === entityId
        ? [
            {
              entityId: application.entityId,
              relationId: application.sourceRelationId,
              amountFieldId: application.amountFieldId,
            },
          ]
        : []),
      ...(target.entityId === entityId
        ? [
            {
              entityId: application.entityId,
              relationId: application.targetRelationId,
              amountFieldId: application.amountFieldId,
            },
          ]
        : []),
    ]);
  for (const { application, source, target } of pending) {
    const ends = {
      application: {
        entityId: application.entityId,
        sourceRelationId: application.sourceRelationId,
        targetRelationId: application.targetRelationId,
        amountFieldId: application.amountFieldId,
      },
      source,
      target,
      sourceLedger: ledgerOf(source.entityId),
      targetLedger: ledgerOf(target.entityId),
    };
    operationBindings.set(application.applyOperationId, {
      bindingVersion: 'openItem.apply/v1',
      ...ends,
      ...creditedOf(source, target),
    });
    if (application.unapplyOperationId !== undefined)
      operationBindings.set(application.unapplyOperationId, {
        bindingVersion: 'openItem.unapply/v1',
        ...ends,
      });
  }
  for (const [operationId, entityId] of voids)
    operationBindings.set(operationId, {
      bindingVersion: 'openItem.void/v1',
      item: bound.get(entityId)!,
      ledger: ledgerOf(entityId),
      ...(creditors.has(entityId)
        ? { creditors: creditors.get(entityId)! }
        : {}),
    });
  for (const [operationId, item] of carryIns)
    operationBindings.set(operationId, {
      bindingVersion: CARRY_IN_BINDING_VERSION,
      item: bound.get(item.entityId)!,
      ledger: ledgerOf(item.entityId),
      documentDateFieldId: item.documentDateFieldId!,
      ...(item.dueDateFieldId === undefined
        ? {}
        : { dueDateFieldId: item.dueDateFieldId }),
      ...(item.carryIn?.legacyGrossFieldId === undefined
        ? {}
        : { legacyGrossFieldId: item.carryIn.legacyGrossFieldId }),
    });
  // TAX-2: each taxed type's issue carries its tax block; its tax total is
  // core-written, so it leaves every create and update.
  const taxes = bindDocumentTaxes(revision, issuers);
  if (taxes.status === 'refused') return taxes;
  for (const [entityId, tax] of taxes.taxes) {
    for (const [operationId, operation] of operationBindings)
      if (isOpenItemIssue(operation) && operation.item.entityId === entityId)
        operationBindings.set(operationId, { ...operation, tax });
    protectedFields.set(
      entityId,
      new Set([...(protectedFields.get(entityId) ?? []), tax.taxTotalFieldId]),
    );
  }
  // CUSTOMER-TERMS-1: the issue of a type with days to pay carries them.
  const filledIn = new Set([
    ...computed,
    ...(
      (revision as { resolvedValues?: readonly { fieldId: string }[] })
        .resolvedValues ?? []
    ).map((rule) => rule.fieldId),
  ]);
  for (const item of items) {
    if (item.dueTerms === undefined) continue;
    const problem = dueTermsProblem(item.dueTerms, item, {
      field: (fieldId) => {
        const field = fields.get(fieldId);
        return field?.lifecycle === 'active'
          ? {
              entityId: field.entity.targetId,
              kind: field.fieldType.kind,
              required: field.presence === 'required',
            }
          : undefined;
      },
      written: (fieldId) => filledIn.has(fieldId) || createOnly.has(fieldId),
      link: (relationId) => {
        const relation = relations.get(relationId);
        return relation?.lifecycle === 'active' &&
          relation.cardinality === 'manyToOne'
          ? {
              from: relation.sourceEntity.targetId,
              to: relation.targetEntity.targetId,
            }
          : undefined;
      },
      activeEntity: (entityId) => activeEntity(entityId) !== undefined,
    });
    if (problem) return refuse('$.openItems', problem.subject, problem.message);
    const roles = bound.get(item.entityId)?.posting?.counterRole.allowedRoleIds;
    if (
      roles?.every(
        (role) => RECEIVED_MONEY_ROLES.has(role) || role === HELD_MONEY_ROLE,
      )
    )
      return refuse(
        '$.openItems',
        item.entityId,
        'A deposit or money paid back has no days to pay.',
      );
    for (const [operationId, operation] of operationBindings)
      if (
        isOpenItemIssue(operation) &&
        operation.item.entityId === item.entityId
      )
        operationBindings.set(operationId, {
          ...operation,
          dueTerms: {
            documentDateFieldId: item.documentDateFieldId!,
            dueDateFieldId: item.dueDateFieldId!,
            terms: item.dueTerms,
          },
        });
  }
  // ACCT-DOC-CORE: each leg is its capability's own binding, read after TAX-2
  // so the issue leg carries the source's tax block.
  for (const { application, source, target } of pending) {
    if (application.issueWithApplication === undefined) continue;
    const sourceIssue = items.find(
      (candidate) => candidate.entityId === source.entityId,
    )!.issue.operationId;
    const issue = operationBindings.get(sourceIssue);
    if (!isOpenItemIssue(issue))
      return refuse(
        '$.openItemApplications',
        application.issueWithApplication.operationId,
        'Issue with application needs the source type’s own issue.',
      );
    operationBindings.set(application.issueWithApplication.operationId, {
      bindingVersion: ISSUE_APPLY_BINDING_VERSION,
      issue,
      apply: {
        bindingVersion: 'openItem.apply/v1',
        application: {
          entityId: application.entityId,
          sourceRelationId: application.sourceRelationId,
          targetRelationId: application.targetRelationId,
          amountFieldId: application.amountFieldId,
        },
        source,
        target,
        sourceLedger: ledgerOf(source.entityId),
        targetLedger: ledgerOf(target.entityId),
        ...creditedOf(source, target),
      },
    });
  }
  // OPEN-ITEM-TARGET-CONTRACT-1: replace the target's own issue binding
  // (read after TAX-2, so it carries the target's tax block).
  for (const { application, source, target } of pending) {
    if (application.targetIssue === undefined) continue;
    const operationId = application.targetIssue.operationId;
    const issue = operationBindings.get(operationId);
    if (issue?.bindingVersion !== 'openItem.issue/v2')
      return refuse(
        '$.openItemApplications',
        operationId,
        'Target issue needs the target type’s own posted issue.',
      );
    operationBindings.set(operationId, {
      bindingVersion: TARGET_ISSUE_BINDING_VERSION,
      applyOperationId: application.applyOperationId,
      issue,
      apply: {
        bindingVersion: 'openItem.apply/v1',
        application: {
          entityId: application.entityId,
          sourceRelationId: application.sourceRelationId,
          targetRelationId: application.targetRelationId,
          amountFieldId: application.amountFieldId,
        },
        source,
        target,
        sourceLedger: ledgerOf(source.entityId),
        targetLedger: ledgerOf(target.entityId),
        ...creditedOf(source, target),
      },
    });
  }
  const collectionReceipts = new Set<string>();
  for (const declaration of v6.cardCollections ?? []) {
    const app = applications.find(
      (a) => a.entityId === declaration.applicationEntityId,
    );
    const apply = app && operationBindings.get(app.applyOperationId);
    const receipt = items.find(
      (i) => i.entityId === declaration.receiptEntityId,
    );
    const issue = receipt && operationBindings.get(receipt.issue.operationId);
    if (
      !app ||
      apply?.bindingVersion !== 'openItem.apply/v1' ||
      !receipt ||
      !isOpenItemIssue(issue) ||
      issue.bindingVersion !== 'openItem.issue/v2' ||
      issue.tax ||
      issue.item.lines ||
      !issue.item.amountFieldId ||
      apply.source.entityId !== receipt.entityId ||
      apply.source.direction !== 'receivable' ||
      !issue.item.posting ||
      issue.item.posting.counterRole.defaultRoleId !==
        'northstar.ledger:role.undeposited_funds' ||
      issue.item.posting.counterRole.allowedRoleIds.length !== 1 ||
      applications.filter((candidate) => {
        const ends = operationBindings.get(candidate.applyOperationId);
        return (
          ends?.bindingVersion === 'openItem.apply/v1' &&
          ends.source.entityId === receipt.entityId &&
          ends.target.entityId === apply.target.entityId
        );
      }).length !== 1 ||
      apply.source.scale > 2 ||
      collectionReceipts.has(receipt.entityId)
    )
      return refuse(
        '$.cardCollections',
        declaration.receiptEntityId,
        'Hosted collection needs a unique line-less receivable receipt, a mapped clearing role and its declared application.',
      );
    const supplied = new Set([
      issue.item.amountFieldId,
      issue.item.currencyFieldId,
      issue.item.stateFieldId,
      issue.item.posting.documentDateFieldId,
    ]);
    const unsupported =
      v6.fields.some(
        (field) =>
          field.entity.targetId === receipt.entityId &&
          field.lifecycle === 'active' &&
          field.presence === 'required' &&
          !supplied.has(field.fieldId),
      ) ||
      v6.relations.some(
        (rel) =>
          rel.sourceEntity.targetId === receipt.entityId &&
          rel.lifecycle === 'active' &&
          rel.required &&
          rel.relationId !== receipt.counterpartyRelationId,
      );
    if (unsupported)
      return refuse(
        '$.cardCollections',
        receipt.entityId,
        'A hosted receipt draft must be creatable from the invoice, party, currency, date and balance.',
      );
    const invoice = items.find((i) => i.entityId === apply.target.entityId)!;
    const receiptRead = operations.get(receipt.issue.operationId)!.readBack
      .targetId;
    const invoiceRead = operations.get(invoice.issue.operationId)!.readBack
      .targetId;
    if (
      [receiptRead, invoiceRead].some(
        (id) => queries.get(id)?.legalEntityScope?.cardinality !== 'exactlyOne',
      )
    )
      return refuse(
        '$.cardCollections',
        receipt.entityId,
        'Hosted collection needs exact-company read-back for both records.',
      );
    collectionReceipts.add(receipt.entityId);
    operationBindings.set(app.applyOperationId, {
      ...apply,
      cardCollection: {
        version: 'hostedCollection/v1',
        receiptIssue: receipt.issue.operationId,
        receiptRead,
        invoiceRead,
      },
    });
  }
  // A rule binds to create and update, but the core writes these figures at
  // issue and apply (the tax total included, so this runs after TAX-2 adds it):
  // a rule on one would be accepted and never fire.
  const written = new Set(
    [...protectedFields.values()].flatMap((set) => [...set]),
  );
  for (const rule of v6.formulaRules ?? [])
    for (const fieldId of predicateFieldIds(rule.predicate))
      if (written.has(fieldId))
        return refuse(
          '$.formulaRules',
          rule.ruleId,
          'The core writes this figure when the item is issued or settled: validate what a person enters, not the figure the core writes.',
        );
  // A core operation is bound by exactly one declaration.
  for (const operation of v6.operations)
    if (
      operation.lifecycle === 'active' &&
      operation.effect.kind === 'registeredCapabilityEffect' &&
      OPEN_ITEM_CAPABILITIES.includes(operation.effect.capability.targetId) &&
      !operationBindings.has(operation.operationId)
    )
      return refuse(
        '$.operations',
        operation.operationId,
        'An open-item operation is named by an open-item declaration.',
      );
  return {
    status: 'bound',
    binding: {
      declared: true,
      operations: operationBindings,
      protectedFields,
    },
  };
}

/** What a release activation would drop or change of a declared role. */
export interface OpenItemRoleChange {
  readonly subjectId: string;
  readonly message: string;
}

/**
 * A declared open-item role is one-way (OPEN-ITEM-1 s3 fix round F1): its
 * issued numbers count in `platform.open_item_number_counters`, keyed by
 * company and series only, and its figures are core-written. A release that
 * dropped the role would leave issued documents as generic, editable records
 * and the counters behind, so a later declaration would print under another
 * prefix mid-series, ignore its start or issue a number twice. Returns the
 * first role `live` declares that `target` drops or changes (direction,
 * side, number field or its series: sequence, prefix, digits, start), or
 * null. An activation or rollback is refused on a non-null result.
 */
export function openItemRoleChange(
  live: VersionedNormalizedApplicationPackage,
  target: VersionedNormalizedApplicationPackage,
): OpenItemRoleChange | null {
  const from = declarationsOf(live);
  const to = declarationsOf(target);
  const series = (
    revision: VersionedNormalizedApplicationPackage,
    fieldId: string,
  ) => {
    const field = revision.fields.find((entry) => entry.fieldId === fieldId);
    const numbering =
      field && 'numbering' in field
        ? (field.numbering as Record<string, unknown> | undefined)
        : undefined;
    return numbering === undefined
      ? null
      : [
          numbering.sequenceId,
          numbering.prefix,
          numbering.minimumDigits,
          numbering.start,
        ].join('\u0000');
  };
  for (const item of from.items) {
    const kept = to.items.find((entry) => entry.entityId === item.entityId);
    if (!kept)
      return {
        subjectId: item.entityId,
        message:
          'This release would remove an open-item role from a record type: a declared role is kept, so its issued documents keep their numbers and figures.',
      };
    if (
      kept.direction !== item.direction ||
      kept.side !== item.side ||
      kept.numberFieldId !== item.numberFieldId ||
      series(target, kept.numberFieldId) !== series(live, item.numberFieldId)
    )
      return {
        subjectId: item.entityId,
        message:
          'This release would change a declared open item’s direction, side, number field or number series (prefix, digits, start): its issued numbers would restart or fork.',
      };
  }
  for (const application of from.applications) {
    const kept = to.applications.find(
      (entry) => entry.entityId === application.entityId,
    );
    if (
      !kept ||
      kept.sourceRelationId !== application.sourceRelationId ||
      kept.targetRelationId !== application.targetRelationId ||
      kept.amountFieldId !== application.amountFieldId
    )
      return {
        subjectId: application.entityId,
        message:
          'This release would remove or change an open-item application role: a declared role is kept, so its applied amounts stay settled.',
      };
  }
  return null;
}

/** The released procedure reads the operation catalog directly. Its source
 * fields, sides and roles must agree with the declarations even when the
 * artifacts have individually valid hashes. */
export function openItemPostingCatalogMatches(
  definition: VersionedNormalizedApplicationPackage,
  catalog: unknown,
  postingFloor: number = PAYABLE_POSTING_OPERATION_READER,
): boolean {
  const operations =
    isRecord(catalog) && Array.isArray(catalog.operations)
      ? catalog.operations
          .filter(isRecord)
          .filter((op) => isRecord(op.openItem))
      : [];
  if (!hasOpenItemPostings(definition)) {
    if (declaresTargetIssue(definition)) return false;
    return operations.every((op) => {
      const binding = op.openItem as Record<string, unknown>;
      return (
        binding.bindingVersion !== 'openItem.issue/v2' &&
        binding.bindingVersion !== TARGET_ISSUE_BINDING_VERSION &&
        !('cardCollection' in binding) &&
        [binding.item, binding.source, binding.target].every(
          (item) => !isRecord(item) || !('posting' in item),
        )
      );
    });
  }
  const expected = bindOpenItems(definition, postingFloor);
  if (
    expected.status !== 'bound' ||
    expected.binding.operations.size !== operations.length
  )
    return false;
  const seen = new Set<string>();
  return operations.every((op) => {
    if (typeof op.operationId !== 'string' || seen.has(op.operationId))
      return false;
    seen.add(op.operationId);
    const binding = expected.binding.operations.get(op.operationId);
    return (
      binding !== undefined &&
      canonicalize(binding) === canonicalize(op.openItem)
    );
  });
}

type DraftLinesPackage = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;

/**
 * BILLING-SUPPLY-SEAM: the classifications a drafted line carries. The
 * supplier writes every one the document type declares, per component:
 * the posting role when the type has a line role field (a role in its
 * allowed set; none when it has no such field, so a role is never dropped),
 * and the tax code when the type is taxed (a catalog-grammar literal, or a
 * stored text field of the billed record; none when untaxed). A supplied
 * classification field has no default: the activation backfill would fill
 * a blank line without moving its revision, past the issue fence (design
 * read amendment 1). Returns the fields the supplier then writes.
 *
 * BILLING-BINDINGS 1a: moved here from the compiler so the Customize member
 * that binds a plan and the compiler check one function, never a copy.
 */
export function draftLinesProblem(
  def: DraftLinesPackage,
  p: AuthoredBillingPlan,
  document: OpenItemTypeBinding,
  tax: DocumentTaxBinding | undefined,
): { readonly message: string } | { readonly written: readonly string[] } {
  const declared = p.bindings!.drafts!.lines ?? [];
  const lineEntityId = document.lines!.entityId;
  const roleFieldId = document.posting?.counterRole.lineRoleFieldId;
  const allowed = new Set(document.posting?.counterRole.allowedRoleIds ?? []);
  const codeFieldId = taxFieldOf(tax);
  const lineField = (fieldId: string) =>
    def.fields.find(
      (f) => f.fieldId === fieldId && f.entity.targetId === lineEntityId,
    );
  for (const fieldId of [roleFieldId, ...taxLineFieldIds(tax)])
    if (fieldId !== undefined) {
      const field = lineField(fieldId);
      if (field && 'defaultValue' in field && field.defaultValue !== undefined)
        return { message: 'a supplied line classification has no default' };
    }
  const components = new Set(p.components.map((c) => c.id));
  const seen = new Set<string>();
  for (const entry of declared) {
    if (!components.has(entry.componentId) || seen.has(entry.componentId))
      return {
        message: 'each drafted line names one distinct plan component',
      };
    seen.add(entry.componentId);
  }
  const entryOf = (componentId: string) =>
    declared.find((entry) => entry.componentId === componentId);
  const evidence = def.queries.find(
    (q) => q.queryId === p.bindings!.evidenceQueryId,
  );
  for (const component of p.components) {
    const entry = entryOf(component.id);
    if (roleFieldId !== undefined) {
      if (entry?.roleId === undefined || !allowed.has(entry.roleId))
        return {
          message:
            'every component names a posting role the document type allows',
        };
    } else if (entry?.roleId !== undefined)
      return {
        message: 'a posting role needs a line role field on the document type',
      };
    const code = taxedBy(entry);
    if (codeFieldId !== undefined) {
      // SALES-TAX-T3A: a charge may name none. Its lines are drafted without
      // one, and Issue stops at each such line by name.
      if (!code) continue;
      if ('code' in code && !TAX_CODE_PATTERN.test(code.code))
        return { message: 'a literal tax code is a catalog code' };
      // SALES-TAX-T4A: a kind is answered by the company's rules, so its type
      // must ask them.
      if ('kind' in code && (!tax?.rules || !isTaxKind(code.kind)))
        return {
          message: tax?.rules
            ? 'a kind of line is a short text without spaces around it'
            : 'a kind of line needs a document type that works with tax rules',
        };
      if ('fieldId' in code) {
        const field = def.fields.find(
          (f) =>
            f.fieldId === code.fieldId &&
            f.entity.targetId === evidence?.sourceEntity.targetId,
        );
        if (
          !field ||
          field.lifecycle !== 'active' ||
          field.fieldType.kind !== 'textFieldType'
        )
          return {
            message:
              'a tax code field is an active text field of the billed record',
          };
        if (
          evidence?.queryType !== 'get' ||
          !evidence.selections.some((s) => s.field.targetId === code.fieldId)
        )
          return {
            message:
              'a tax code field is selected by the billing evidence query',
          };
      }
    } else if (code !== undefined)
      return { message: 'a tax code needs a taxed document type' };
  }
  // RATE-CARD-1: words are plain text and never a field that classifies.
  const wordsFieldId = p.bindings!.drafts!.wordsFieldId;
  if (wordsFieldId !== undefined) {
    const field = lineField(wordsFieldId);
    if (
      field?.lifecycle !== 'active' ||
      field.fieldType.kind !== 'textFieldType' ||
      field.fieldType.maximumLength < BILLING_LINE_WORDS_LIMIT ||
      [roleFieldId, ...taxLineFieldIds(tax)].includes(wordsFieldId)
    )
      return {
        message:
          'the reason for an amount goes into a plain text field of the invoice lines',
      };
  }
  return {
    written: [
      ...(roleFieldId !== undefined ? [roleFieldId] : []),
      ...(codeFieldId !== undefined ? [codeFieldId] : []),
      ...(tax?.rules ? [tax.rules.lineKindFieldId] : []),
      ...(wordsFieldId !== undefined ? [wordsFieldId] : []),
    ],
  };
}
