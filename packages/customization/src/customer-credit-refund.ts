import { isDeepStrictEqual } from 'node:util';

import {
  bindOpenItems,
  COMPANY_ACCESS_INDEX,
  PAID_AHEAD_ROLES,
  HELD_MONEY_ROLE,
  heldForRelationId,
  isMoneyReceived,
  normalizeApplicationPackage,
  type OpenItemOperationBinding,
  type V6AuthoredApplicationPackage,
} from '@north-star/canonical-model';

import {
  distinctStaffReferences,
  type StaffLineReference,
} from '../../canonical-model/src/record-members.js';
import { applyCustomizationPatches } from './apply.js';
import { isTenantId, recordTypeEntityId, slug } from './apply/shared.js';
import { catalogDefinition } from './document-generation-draft.js';
import {
  applicationDocument,
  staffLineReferenceTargets,
} from './linked-document-draft.js';
import {
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
} from './patch.js';

/**
 * BUILDER-CUSTOMER-REFUND-1: paying a customer back the credit they hold,
 * built from the open-item core's existing actions. No new schema, binding
 * or posting path.
 *
 * A customer credit is an issued, posted, receivable, credit-side open item
 * (a receipt, an overpayment, a credit note). A refund is a NEW receivable,
 * debit-side, line-less open item for the same customer: issuing it books
 * Dr receivable control / Cr cash (the poster signs a receivable debit's
 * counter leg credit, `open_item_post_plan`), and applying the credit to it
 * through an application type (credit = source, refund = target) moves the
 * amount with the core's own apply, which refuses at run time a different
 * company, counterparty, currency or direction. Unapply returns the amount.
 *
 * What a refund is NOT: voiding the original payment (void withdraws an
 * item nothing is applied to; it never pays anyone) and a debit with a
 * revenue counter (that is an invoice). This file touches neither void
 * operation and accepts only a cash counter.
 *
 * Posting: Customize's posting gate offers a receivable debit income roles
 * only, except a line-less, untaxed receivable debit asking for cash alone
 * that an already declared application ties to posted receivable credits
 * of the same customer type (`creditRefund` in `apply/open-item-posting.ts`).
 * So this change declares its posting last, after the application. The
 * draft still fails closed (`postingUnavailable`) if that gate refuses, and
 * never returns a refund that would issue without posting.
 * Target issue (OPEN-ITEM-TARGET-AUTHOR-1): a new refund is always drafted
 * with its application's explicit `targetIssue: true`, so the refund's own
 * issue becomes `openItem.issueApply/v2`: one person-confirmed operation
 * that issues the refund and applies the named posted credit to it for its
 * whole total. The refund is never posted alone (no bare payout). A refund
 * saved before this choice existed replays exactly as it was saved.
 * DEPOSIT-HOLD-1: the same change may hold the credit for a record instead
 * of paying it out (`heldFor`, a record type). The document then credits
 * the held-money liability role in place of cash and carries a required
 * "Held for" link; everything else, the target issue above included, is the
 * refund's own. Held money is therefore owed back on the books, never
 * income. It returns to the customer's credit by unapply and void, and only
 * then can it be refunded or applied to an invoice.
 * BILL-CONTROL-1: the same change for a payment to a supplier. Its money stands
 * as paid before the bill on the one asset account that was named (`standsOn`),
 * Dr that account / Cr payable, or comes back, Dr cash / Cr payable. It is used
 * on a bill by release and void, as held money is.
 * Remaining connection: register this draft in the Customize form, the AI
 * drafter and staged-change approval (`matchesLinkedDocument`), and keep
 * the refund out of `staffSettlementTargets`, which would otherwise offer
 * it as an invoice to settle with a new receipt.
 */

const CASH = 'northstar.ledger:role.cash';
const HELD = HELD_MONEY_ROLE;
const HELD_FOR = 'Held for';
/** BILL-CONTROL-1: the accounts money paid before a bill may be put on. */
export type PaidAheadRole = (typeof PAID_AHEAD_ROLES)[number];
const paidAheadRole = (value: unknown): value is PaidAheadRole =>
  (PAID_AHEAD_ROLES as readonly unknown[]).includes(value);
const PREFIX = /^[A-Z][A-Z0-9]{0,7}$/u;

type ItemBinding = Extract<
  OpenItemOperationBinding,
  { bindingVersion: 'openItem.apply/v1' }
>['source'];
type ApplyBinding = Extract<
  OpenItemOperationBinding,
  { bindingVersion: 'openItem.apply/v1' }
>;
type TargetIssueBinding = Extract<
  OpenItemOperationBinding,
  { bindingVersion: 'openItem.issueApply/v2' }
>;

export interface CustomerCreditChoice {
  /** The customer credit record type (a credit-side receivable). */
  readonly credit: string;
  readonly label: string;
  /** The record type both the credit and the refund name as customer. */
  readonly customer: string;
  readonly customerLabel: string;
  /** BILL-CONTROL-1: a credit of a supplier. `paid`: money paid to them, which
   * may stand as paid before the bill; a credit note may only come back. */
  readonly supplier?: 'paid' | 'credit';
}

export interface CustomerCreditRefundChoice {
  /** A `credit` offered by `customerCreditRefundTargets`. */
  readonly credit: string;
  /** The application type's label (credit applied to refund). */
  readonly applicationLabel: string;
  /** The refund's number series prefix. */
  readonly prefix: string;
  /**
   * The refund issues only with its credit applied (`targetIssue`). Every
   * new draft writes it; only `false` (a replay of a refund saved before
   * the choice existed) drafts the earlier form.
   */
  readonly targetIssue?: boolean;
  /** DEPOSIT-HOLD-1: hold the credit for a record of this type instead of
   * paying it out. Absent is a cash refund. */
  readonly heldFor?: string;
  /** BILL-CONTROL-1: a supplier's payment stands on this account as paid before
   * the bill. Absent: the supplier pays it back. */
  readonly standsOn?: PaidAheadRole;
  /** BILL-CONTROL-1: said aloud, the supplier pays it back. */
  readonly supplierPaysBack?: true;
}

export type CustomerCreditRefundDraft =
  | {
      readonly status: 'drafted';
      readonly change: {
        readonly kind: 'changeSet';
        readonly patches: unknown[];
      };
      readonly refund: string;
      readonly application: string;
    }
  | {
      readonly status: 'invalidChoice' | 'creditNotEligible' | 'refused';
      readonly reason: string;
    }
  | {
      /** The engine supports it; Customize's posting gate does not yet. */
      readonly status: 'postingUnavailable';
      readonly reason: string;
    };

export type CustomerCreditRefundCheck =
  | {
      readonly status: 'ready';
      readonly refund: string;
      /** Each credit type an application moves into this refund. */
      readonly credits: readonly string[];
      readonly customer: string;
      /** The refund's issue applies `targetIssueCredit` to it (v2). */
      readonly targetIssue: boolean;
      readonly targetIssueCredit?: string;
      /** DEPOSIT-HOLD-1: held for a record of this type, not paid out. */
      readonly heldFor?: string;
      /** BILL-CONTROL-1: a supplier's, and where money paid ahead stands. */
      readonly supplier?: true;
      readonly standsOn?: PaidAheadRole;
    }
  | { readonly status: 'refused'; readonly reason: string };

function bound(authored: unknown) {
  let model;
  try {
    model = catalogDefinition(authored);
  } catch {
    return undefined;
  }
  if (model.languageVersion !== 'v6') return undefined;
  const result = bindOpenItems(model);
  return result.status === 'bound'
    ? { model, binding: result.binding }
    : undefined;
}

function counterpartyEntity(
  model: NonNullable<ReturnType<typeof bound>>['model'],
  item: ItemBinding,
): string | undefined {
  return model.relations.find(
    (r) =>
      r.relationId === item.counterpartyRelationId && r.lifecycle === 'active',
  )?.targetEntity.targetId;
}

// Use one eligibility rule for selecting the pickers to check and for
// constructing the choices after those live reads. Labels may collide,
// so disambiguation must wait until unreadable sources are excluded.
function refundSources(authored: unknown) {
  const found = bound(authored);
  if (!found) return [];
  const { model, binding } = found;
  const sources: Pick<
    CustomerCreditChoice,
    'credit' | 'customer' | 'supplier'
  >[] = [];
  for (const op of binding.operations.values()) {
    if (
      op.bindingVersion !== 'openItem.issue/v1' &&
      op.bindingVersion !== 'openItem.issue/v2'
    )
      continue;
    const item = op.item;
    if (item.side !== 'credit') continue;
    if (!item.posting) continue;
    if (!isTenantId(item.entityId) || item.scale !== 2) continue;
    const customer = counterpartyEntity(model, item);
    if (customer)
      sources.push({
        credit: item.entityId,
        customer,
        ...(item.direction === 'payable' && {
          supplier: isMoneyReceived(item)
            ? ('paid' as const)
            : ('credit' as const),
        }),
      });
  }
  return sources;
}

/** Candidate picker metadata only. The caller still checks every query. */
export function refundReferenceTargets(authored: unknown) {
  const needed = new Set(
    refundSources(authored).flatMap(({ credit, customer }) => [
      credit,
      customer,
    ]),
  );
  if (!needed.size) return [];
  return staffLineReferenceTargets(authored).filter(({ target }) =>
    needed.has(target),
  );
}

/** DEPOSIT-HOLD-1: the pickers to check before offering records to hold
 * money for; none while no credit can be held. */
export function heldReferenceTargets(authored: unknown) {
  if (!refundSources(authored).some((one) => !one.supplier)) return [];
  const targets = staffLineReferenceTargets(authored);
  const held = new Set(
    heldRecordTargets(authored, targets).map(({ target }) => target),
  );
  return targets.filter(({ target }) => held.has(target));
}

/**
 * Customer credits a refund can draw on: issued receivable credit-side types
 * you built that post (their issue already credited the receivable control),
 * at money scale, whose record type and customer type the author can read.
 */
function moneyBackTargets(
  authored: unknown,
  readable: readonly StaffLineReference[],
): CustomerCreditChoice[] {
  const choices: CustomerCreditChoice[] = [];
  for (const { credit: id, customer, supplier } of refundSources(authored)) {
    const credit = readable.find((r) => r.target === id);
    const party = readable.find((r) => r.target === customer);
    if (!credit || !party) continue;
    choices.push({
      credit: credit.target,
      label: credit.label,
      customer: party.target,
      customerLabel: party.label,
      ...(supplier && { supplier }),
    });
  }
  const key = (label: string) =>
    label.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return choices.filter(
    (c) => choices.filter((o) => key(o.label) === key(c.label)).length === 1,
  );
}

/** The customers' part of them. */
export const customerCreditRefundTargets = (
  authored: unknown,
  readable: readonly StaffLineReference[],
) => moneyBackTargets(authored, readable).filter(({ supplier }) => !supplier);

/** BILL-CONTROL-1: the suppliers' part: money paid to them, and their credits. */
export const supplierMoneyTargets = (
  authored: unknown,
  readable: readonly StaffLineReference[],
) => moneyBackTargets(authored, readable).filter(({ supplier }) => supplier);
export type SupplierMoneyOffers = ReturnType<typeof supplierMoneyTargets>;

/**
 * DEPOSIT-HOLD-1: the record types money can be held for: a record type the
 * owner built, one company's own, readable by the author, and not itself a
 * money document or an application of one.
 */
export function heldRecordTargets(
  authored: unknown,
  readable: readonly StaffLineReference[],
): StaffLineReference[] {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (!base || !Array.isArray(base.entities)) return [];
  const money = new Set(
    [...(base.openItems ?? []), ...(base.openItemApplications ?? [])].map(
      (item) => item.entityId,
    ),
  );
  // Stock slips and their returns belong to the server's stock operations.
  const stockRecords = new Set<string>(
    (base.operations ?? []).flatMap((op) => {
      const binding = op.lineStock;
      if (!binding) return [];
      const hosts = new Set<string>([binding.slip.host, binding.return.host]);
      return base.relations
        .filter((r) => hosts.has(r.relationId))
        .map((r) => r.sourceEntity.targetId);
    }),
  );
  return distinctStaffReferences(
    readable
      .filter(
        ({ target }) =>
          isTenantId(target) &&
          !money.has(target) &&
          !stockRecords.has(target) &&
          base.entities.some(
            (e) =>
              e.entityId === target &&
              e.lifecycle !== 'retired' &&
              e.companyOwnership === 'entityOwned',
          ) &&
          // A person creates it.
          base.operations.some(
            (op) =>
              op.effect.kind === 'createRecordEffect' &&
              op.effect.entity.targetId === target &&
              op.lifecycle !== 'retired',
          ),
      )
      .map(({ target, label }) => ({ target, label })),
  );
}

/** A line-less receivable debit for one customer, posting Dr receivable / Cr
 * cash, or Cr held money for one linked record (`heldFor`). For a supplier the
 * same document is a payable debit (BILL-CONTROL-1). */
function refundDocument(
  entity: string,
  label: string,
  customer: string,
  prefix: string,
  heldFor?: string,
  supplier = false,
) {
  const party = supplier ? 'Supplier' : 'Customer';
  const id = (kind: string, local: string) =>
    entity.replace(':entity.', ':' + kind + '.') + '_' + local;
  const field = (local: string) => id('field', local);
  const currency = { kind: 'stored', fieldLabel: 'Currency' };
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      companyAccessIndex: COMPANY_ACCESS_INDEX,
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' },
        { label: 'Document date', type: 'date' },
        { label: 'Amount', type: 'money', currency },
        ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
          label,
          type: 'money',
          currency,
        })),
      ],
    },
    {
      kind: 'declareLifecycle',
      entity,
      initial: 'Draft',
      states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
        (label) => ({ label }),
      ),
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
      ],
    },
    {
      kind: 'addLink',
      entity,
      label: party,
      target: customer,
      required: true,
    },
    ...(heldFor === undefined
      ? []
      : [
          {
            kind: 'addLink',
            entity,
            label: HELD_FOR,
            target: heldFor,
            required: true,
          },
        ]),
    {
      kind: 'declareOpenItem',
      entity,
      direction: supplier ? 'payable' : 'receivable',
      side: 'debit',
      counterparty: id('relation', slug(party)),
      currencyField: field('currency'),
      numberField: field('number'),
      documentDateField: field('document_date'),
      subtotalField: field('subtotal'),
      totalField: field('total'),
      appliedField: field('applied'),
      balanceField: field('balance'),
      amountField: field('amount'),
      states: {
        draft: id('state', 'draft'),
        open: id('state', 'open'),
        partiallySettled: id('state', 'partially_settled'),
        settled: id('state', 'settled'),
        void: id('state', 'void'),
      },
      issue: id('transition', 'issue'),
      void: id('transition', 'void'),
      numbering: { prefix },
    },
  ];
}

/**
 * The refund change for one listed customer credit: the refund type and an
 * application type from the credit (source) to the refund (target). Null
 * when the choice is not one the catalog offers or a label is unusable.
 */
export function customerCreditRefundPatches(
  authored: unknown,
  label: string,
  choice: CustomerCreditRefundChoice,
): { refund: string; application: string; patches: unknown[] } | null {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.package?.namespace ||
    !choice ||
    typeof choice.prefix !== 'string' ||
    !PREFIX.test(choice.prefix) ||
    ![label, choice.applicationLabel].every(
      (name) => typeof name === 'string' && name.trim() && name.length <= 80,
    )
  )
    return null;
  const target = moneyBackTargets(
    authored,
    staffLineReferenceTargets(authored),
  ).find((t) => t.credit === choice.credit);
  if (!target) return null;
  const namespace = base.package.namespace;
  const refund = recordTypeEntityId(namespace, label.trim());
  const application = recordTypeEntityId(
    namespace,
    choice.applicationLabel.trim(),
  );
  if (
    refund === application ||
    base.entities.some(
      (e) => e.entityId === refund || e.entityId === application,
    )
  )
    return null;
  if (
    choice.targetIssue !== undefined &&
    typeof choice.targetIssue !== 'boolean'
  )
    return null;
  const targetIssue = choice.targetIssue !== false;
  const { heldFor, standsOn } = choice;
  // BILL-CONTROL-1: only money paid to a supplier stands as paid ahead, and a
  // supplier's document never issues without its payment.
  if (
    target.supplier
      ? heldFor !== undefined ||
        !targetIssue ||
        (standsOn !== undefined) === (choice.supplierPaysBack === true)
      : standsOn !== undefined || choice.supplierPaysBack !== undefined
  )
    return null;
  if (
    standsOn !== undefined &&
    (target.supplier !== 'paid' || !paidAheadRole(standsOn))
  )
    return null;
  // A hold always issues with its credit applied: money is held only once
  // it was received.
  if (
    heldFor !== undefined &&
    (!targetIssue ||
      !heldRecordTargets(authored, staffLineReferenceTargets(authored)).some(
        (t) => t.target === heldFor,
      ))
  )
    return null;
  const counter = standsOn ?? (heldFor === undefined ? CASH : HELD);
  return {
    refund,
    application,
    patches: [
      ...refundDocument(
        refund,
        label.trim(),
        target.customer,
        choice.prefix,
        heldFor,
        target.supplier !== undefined,
      ),
      ...applicationDocument(
        application,
        choice.applicationLabel.trim(),
        target.credit,
        refund,
        target.supplier === 'paid' ? 'Payment' : 'Credit',
        standsOn !== undefined
          ? 'Paid in advance'
          : heldFor === undefined
            ? 'Refund'
            : 'Hold',
      ).map((member) =>
        // Persisted explicitly: the refund's issue applies the credit.
        targetIssue && member.kind === 'declareOpenItemApplication'
          ? { ...member, targetIssue: true as const }
          : member,
      ),
      // Last: Customize admits the cash counter only once an application
      // ties the refund to a posted customer credit.
      {
        kind: 'declareOpenItemPosting',
        entity: refund,
        defaultRoleId: counter,
        allowedRoleIds: [counter],
        ...(target.supplier && {
          supplierMoney:
            standsOn === undefined ? ('back' as const) : ('ahead' as const),
        }),
      },
    ],
  };
}

/**
 * Checks a compiled definition's refund type against the engine's own
 * bindings: a line-less receivable debit whose only counter is cash, and at
 * least one application type moving a posted customer credit of the same
 * customer type and scale into it. Read from `bindOpenItems`, never from
 * patch text.
 */
export function checkCustomerCreditRefund(
  authored: unknown,
  refund: string,
): CustomerCreditRefundCheck {
  const refuse = (reason: string) => ({ status: 'refused' as const, reason });
  const found = bound(authored);
  if (!found) return refuse('The definition does not bind its open items.');
  const { model, binding } = found;
  const ops = [...binding.operations.values()];
  // With target issue the refund's own issue is the combined operation.
  const combined = ops.filter(
    (op): op is TargetIssueBinding =>
      op.bindingVersion === 'openItem.issueApply/v2' &&
      (op.issue.item.entityId === refund ||
        op.apply.target.entityId === refund),
  );
  const issue =
    combined.length === 1
      ? combined[0]!.issue
      : ops.find(
          (op) =>
            (op.bindingVersion === 'openItem.issue/v1' ||
              op.bindingVersion === 'openItem.issue/v2') &&
            op.item.entityId === refund,
        );
  if (
    combined.length > 1 ||
    !issue ||
    !('item' in issue) ||
    issue.item.entityId !== refund
  )
    return refuse('The refund is not an issued open-item type.');
  const targetIssue = combined[0];
  if (
    targetIssue &&
    (targetIssue.apply.target.entityId !== refund ||
      !ops.some(
        (op) =>
          op.bindingVersion === 'openItem.apply/v1' &&
          op.target.entityId === refund &&
          op.source.entityId === targetIssue.apply.source.entityId &&
          isDeepStrictEqual(op.application, targetIssue.apply.application),
      ))
  )
    return refuse('The refund’s issue applies no credit of its own.');
  const item = issue.item;
  const supplier = item.direction === 'payable';
  if (item.side !== 'debit')
    return refuse('A refund is a receivable debit: it pays the customer.');
  if (item.lines || !item.amountFieldId)
    return refuse('A refund carries one entered amount, not invoice lines.');
  const role = item.posting?.counterRole;
  if (!role) return refuse('A refund must post: its issue pays cash out.');
  const held = !supplier && role.defaultRoleId === HELD;
  const standsOn =
    supplier && paidAheadRole(role.defaultRoleId)
      ? role.defaultRoleId
      : undefined;
  // The binder keeps the default among the allowed roles, so these two
  // together admit exactly [cash].
  if (role.defaultRoleId !== CASH && !held && !standsOn)
    return refuse(
      'A refund credits cash; any other counter makes it a charge.',
    );
  if (role.allowedRoleIds.length !== 1)
    return refuse(
      standsOn
        ? 'Money paid before the bill stands on one account.'
        : held
          ? 'Held money offers no counter but its liability.'
          : 'A refund offers no counter but cash.',
    );
  if (role.lineRoleFieldId || role.stockLineFieldId || role.stockLines)
    return refuse('A refund has no line roles or stock lines.');
  const customer = counterpartyEntity(model, item);
  if (!customer) return refuse('The refund names no active customer link.');
  const heldFor = held
    ? model.relations.find(
        (r) =>
          r.relationId === heldForRelationId(refund) &&
          r.sourceEntity.targetId === refund &&
          r.lifecycle === 'active' &&
          r.required,
      )?.targetEntity.targetId
    : undefined;
  if (held && (!heldFor || !targetIssue))
    return refuse(
      'Held money names the record it is held for and is funded by its own issue.',
    );
  if (supplier && !targetIssue)
    return refuse(
      'Money of a supplier is moved only by a document issued with one posted payment used on it.',
    );
  const applies = ops.filter(
    (op): op is ApplyBinding =>
      op.bindingVersion === 'openItem.apply/v1' &&
      op.target.entityId === refund,
  );
  if (applies.length === 0)
    return refuse('No application moves a customer credit into the refund.');
  for (const apply of applies) {
    const source = apply.source;
    if (source.direction !== item.direction || source.side !== 'credit')
      return refuse(
        supplier
          ? 'Only money of the same supplier can be used.'
          : 'Only a receivable credit can be refunded.',
      );
    if (standsOn && !isMoneyReceived(source))
      return refuse('Only money that was paid stands as paid in advance.');
    if (!source.posting)
      return refuse('The credit never posted, so there is nothing to refund.');
    if (counterpartyEntity(model, source) !== customer)
      return refuse('The credit and the refund name different customer types.');
    if (source.scale !== item.scale)
      return refuse('The credit and the refund keep different scales.');
  }
  return {
    status: 'ready',
    refund,
    credits: [...new Set(applies.map((a) => a.source.entityId))].sort(),
    customer,
    targetIssue: targetIssue !== undefined,
    ...(targetIssue
      ? { targetIssueCredit: targetIssue.apply.source.entityId }
      : {}),
    ...(heldFor ? { heldFor } : {}),
    ...(supplier ? { supplier: true as const } : {}),
    ...(standsOn ? { standsOn } : {}),
  };
}

/**
 * Drafts the refund for one listed customer credit, applies it to the
 * current definition and checks the result against the engine's bindings.
 * Fails closed: a refund that could not post is never returned.
 */
export function draftCustomerCreditRefund(
  authored: unknown,
  label: string,
  choice: CustomerCreditRefundChoice,
): CustomerCreditRefundDraft {
  if (
    typeof choice?.credit !== 'string' ||
    !(
      choice.standsOn !== undefined || choice.supplierPaysBack
        ? supplierMoneyTargets
        : customerCreditRefundTargets
    )(authored, staffLineReferenceTargets(authored)).some(
      (t) => t.credit === choice.credit,
    )
  )
    return {
      status: 'creditNotEligible',
      reason:
        'Choose a posted credit of a customer, or money paid to a supplier, whose customer or supplier you can read.',
    };
  const drafted = customerCreditRefundPatches(authored, label, choice);
  if (!drafted)
    return {
      status: 'invalidChoice',
      reason:
        'Name a new refund type and a new application type, and a number prefix of capital letters and digits. A customer’s credit is paid back or held for a record; money paid to a supplier comes back, or stands as paid in advance on the account you choose.',
    };
  const change = { kind: 'changeSet' as const, patches: drafted.patches };
  const parsed = parseCustomizationPatch(change);
  if (parsed.status !== 'parsed')
    return { status: 'refused', reason: 'The refund change does not parse.' };
  const result = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [preparePatchForRecording(parsed.patch)],
    undefined,
    true,
  );
  if (result.status !== 'applied') {
    const refusal = result as { code?: string; message?: string };
    if (
      refusal.code === 'CUSTOMIZE_POSTING_CONFLICT' &&
      refusal.message?.startsWith(drafted.refund + ' — ')
    )
      return {
        status: 'postingUnavailable',
        reason:
          'Customize cannot yet give a refund its cash counter, and a refund that does not post is never drafted: ' +
          refusal.message,
      };
    return { status: 'refused', reason: refusal.message ?? 'Refused.' };
  }
  const check = checkCustomerCreditRefund(result.authored, drafted.refund);
  const targetIssue = choice.targetIssue !== false;
  if (
    check.status !== 'ready' ||
    !check.credits.includes(choice.credit) ||
    check.targetIssue !== targetIssue ||
    (targetIssue && check.targetIssueCredit !== choice.credit) ||
    check.heldFor !== choice.heldFor ||
    check.standsOn !== choice.standsOn
  )
    return {
      status: 'refused',
      reason: check.status === 'refused' ? check.reason : 'Unbound credit.',
    };
  return {
    status: 'drafted',
    change,
    refund: drafted.refund,
    application: drafted.application,
  };
}

/** The refund change's members, in the one order the draft writes them. */
const REFUND_SHAPE = [
  'addRecordType',
  'declareLifecycle',
  'addLink',
  'declareOpenItem',
  'addRecordType',
  'addLink',
  'addLink',
  'declareOpenItemApplication',
  'declareOpenItemPosting',
] as const;

/**
 * BUILDER-REFUND-REPLAY-1: staff review of a saved refund. Only the four
 * choices the draft takes are read from the proposal (the refund's label,
 * the credit it draws on and the application's label, plus the number
 * prefix); everything else, the customer, direction, side, cash counter,
 * links and ids, is rebuilt from the active parent definition, applied
 * there, its posting pinned against the result as save pins it, and the
 * whole recorded change compared. A refund the parent cannot support (a
 * credit no longer eligible, a name taken, a posting Customize would
 * refuse) matches nothing.
 */
export function matchesCustomerCreditRefund(
  authored: unknown,
  patch: unknown,
): boolean {
  return savedCustomerCreditRefund(authored, patch) !== undefined;
}

/** Return editable choices only after replay verifies the entire saved change. */
export function savedCustomerCreditRefund(
  authored: unknown,
  patch: unknown,
): CustomerCreditRefundRequest | undefined {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return undefined;
  const all = parsed.patch.patches;
  // DEPOSIT-HOLD-1: a hold is the refund's shape with one more link, the
  // record it is held for, straight after the customer.
  const holds = all.length === REFUND_SHAPE.length + 1;
  const holdLink = holds ? all[3] : undefined;
  if (holds && holdLink?.kind !== 'addLink') return undefined;
  const members = holds ? all.filter((member) => member !== holdLink) : all;
  const posts = members.at(-1);
  const standsOn =
    posts?.kind === 'declareOpenItemPosting' &&
    posts.supplierMoney === 'ahead' &&
    paidAheadRole(posts.defaultRoleId)
      ? posts.defaultRoleId
      : undefined;
  if (
    members.length !== REFUND_SHAPE.length ||
    members.some((member, index) => member.kind !== REFUND_SHAPE[index])
  )
    return undefined;
  const [header, , , item, application, credit, , declared] = members;
  if (
    header?.kind !== 'addRecordType' ||
    item?.kind !== 'declareOpenItem' ||
    application?.kind !== 'addRecordType' ||
    credit?.kind !== 'addLink' ||
    declared?.kind !== 'declareOpenItemApplication'
  )
    return undefined;
  // The saved choice: present only as `true`; absent is a refund saved
  // before target issue existed, which replays in its own earlier form.
  const targetIssue = declared.targetIssue === true;
  const choices = {
    label: header.label,
    credit: credit.target,
    applicationLabel: application.label,
    prefix: item.numbering.prefix,
    ...(targetIssue ? { targetIssue: true as const } : {}),
    ...(holdLink?.kind === 'addLink' ? { heldFor: holdLink.target } : {}),
    ...(standsOn ? { standsOn } : {}),
  };
  const paysBack =
    posts?.kind === 'declareOpenItemPosting' && posts.supplierMoney === 'back';
  return replayMatches(authored, patch, choices, targetIssue, paysBack)
    ? choices
    : undefined;
}

function replayMatches(
  authored: unknown,
  patch: unknown,
  {
    label,
    credit,
    applicationLabel,
    prefix,
    heldFor,
    standsOn,
  }: CustomerCreditRefundRequest,
  targetIssue: boolean,
  paysBack: boolean,
): boolean {
  const drafted = draftCustomerCreditRefund(authored, label, {
    credit,
    applicationLabel,
    prefix,
    targetIssue,
    ...(heldFor === undefined ? {} : { heldFor }),
    ...(standsOn === undefined ? {} : { standsOn }),
    ...(paysBack ? { supplierPaysBack: true as const } : {}),
  });
  if (drafted.status !== 'drafted') return false;
  const expected = parseCustomizationPatch(drafted.change);
  if (expected.status !== 'parsed') return false;
  const recorded = preparePatchForRecording(expected.patch);
  const applied = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [recorded],
    undefined,
    true,
  );
  if (applied.status !== 'applied') return false;
  const pinned = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(applied.authored),
  );
  return !!pinned && isDeepStrictEqual(pinned, patch);
}

/**
 * The four choices a signed-in author makes; nothing else is read. A new
 * refund always issues with its credit applied: `targetIssue` may be sent
 * only as `true`, and a saved refund reports it only when it was saved so.
 */
export interface CustomerCreditRefundRequest {
  readonly label: string;
  readonly credit: string;
  readonly applicationLabel: string;
  readonly prefix: string;
  readonly targetIssue?: true;
  /** DEPOSIT-HOLD-1: the record type the money is held for; absent pays the
   * customer back in cash. */
  readonly heldFor?: string;
  /** BILL-CONTROL-1: the account a supplier's payment stands on as paid before
   * the bill; absent brings the money back. */
  readonly standsOn?: PaidAheadRole;
}

export type CustomerCreditRefundPreview =
  | {
      readonly status: 'ready';
      readonly choices: readonly CustomerCreditChoice[];
      /** DEPOSIT-HOLD-1: the record types money can be held for. */
      readonly heldTargets: readonly StaffLineReference[];
    }
  | {
      readonly status: 'invalid';
      readonly choices: readonly CustomerCreditChoice[];
      /** DEPOSIT-HOLD-1: the record types money can be held for. */
      readonly heldTargets: readonly StaffLineReference[];
      readonly reason: string;
    }
  | {
      readonly status: 'preview';
      readonly choices: readonly CustomerCreditChoice[];
      /** DEPOSIT-HOLD-1: the record types money can be held for. */
      readonly heldTargets: readonly StaffLineReference[];
      /** The change a save records (the service pins its posting). */
      readonly change: {
        readonly kind: 'changeSet';
        readonly patches: unknown[];
      };
      readonly refund: {
        readonly entityId: string;
        readonly label: string;
        readonly applicationEntityId: string;
        readonly applicationLabel: string;
        readonly prefix: string;
        /** The credit the refund draws on; the application's source. */
        readonly credit: string;
        readonly creditLabel: string;
        readonly customer: string;
        readonly customerLabel: string;
        /** Issuing the refund books Dr receivable / Cr cash: cash leaves. */
        readonly issue: {
          readonly debitRoleId: string;
          readonly creditRoleId: string;
        };
        readonly supplier?: true;
        readonly standsOn?: PaidAheadRole;
        readonly heldFor?: string;
        readonly heldForLabel?: string;
        /**
         * The refund issues only with one posted `credit` applied to it for
         * its whole total, in the same confirmation (`openItem.issueApply/v2`).
         */
        readonly targetIssue: true;
      };
    };

const REQUEST_KEYS = ['applicationLabel', 'credit', 'label', 'prefix'];
const TARGET_ISSUE_KEYS = [...REQUEST_KEYS, 'targetIssue'].sort();

/**
 * BUILDER-REFUND-STAFF-1: the staff preview of a refund. `readable` is the
 * caller's list of record types the signed-in actor can read now (both the
 * credit and its customer must be on it). Altered input, a credit the actor
 * cannot see or that is no longer eligible, and a refund the definition
 * cannot hold all return `invalid`; a preview is offered only when the
 * change applies, binds as a cash refund of that credit, and would pass
 * staff review replay against the same definition.
 */
export function customerCreditRefundPreview(
  authored: unknown,
  readable: readonly StaffLineReference[],
  request?: unknown,
  /** BILL-CONTROL-1: also money paid to a supplier, where that is open. */
  supplierMoney = false,
): CustomerCreditRefundPreview {
  const choices = moneyBackTargets(authored, readable).filter(
    (choice) => supplierMoney || !choice.supplier,
  );
  const heldTargets = choices.some((choice) => !choice.supplier)
    ? heldRecordTargets(authored, readable)
    : [];
  if (request === undefined) return { status: 'ready', choices, heldTargets };
  const invalid = (reason: string) =>
    ({ status: 'invalid', choices, heldTargets, reason }) as const;
  // The one optional choice is read first; the others keep their exact set.
  const { heldFor, standsOn, ...rest } =
    request && typeof request === 'object' && !Array.isArray(request)
      ? (request as Record<string, unknown>)
      : { heldFor: undefined, standsOn: undefined };
  const input: Record<string, unknown> | null =
    request && typeof request === 'object' && !Array.isArray(request)
      ? rest
      : null;
  if (
    !input ||
    (Object.keys(input).sort().join() !== REQUEST_KEYS.join() &&
      (Object.keys(input).sort().join() !== TARGET_ISSUE_KEYS.join() ||
        input.targetIssue !== true)) ||
    REQUEST_KEYS.some((key) => typeof input[key] !== 'string')
  )
    return invalid('Choose the credit, the two names and the number prefix.');
  const { label, credit, applicationLabel, prefix } =
    input as unknown as CustomerCreditRefundRequest;
  const chosen = choices.find((choice) => choice.credit === credit);
  if (!chosen) return invalid('This credit is not one you can refund here.');
  const record = heldTargets.find((t) => t.target === heldFor);
  if (Object.hasOwn(request as object, 'heldFor') && !record)
    return invalid('Choose a record type money can be held for.');
  if (Object.hasOwn(request as object, 'standsOn') && !paidAheadRole(standsOn))
    return invalid('Choose the account money paid in advance stands on.');
  const ahead = paidAheadRole(standsOn) ? standsOn : undefined;
  if (chosen.supplier && record)
    return invalid(
      'Money paid to a supplier is not held for a customer’s record. Say that it is paid in advance and choose the account it stands on, or that it comes back.',
    );
  if (ahead && chosen.supplier !== 'paid')
    return invalid(
      'Only money paid to a supplier stands as paid in advance. Choose a payment to a supplier.',
    );
  const drafted = draftCustomerCreditRefund(authored, label, {
    credit,
    applicationLabel,
    prefix,
    targetIssue: true,
    ...(record ? { heldFor: record.target } : {}),
    ...(ahead ? { standsOn: ahead } : {}),
    ...(chosen.supplier && !ahead ? { supplierPaysBack: true as const } : {}),
  });
  if (drafted.status !== 'drafted') return invalid(drafted.reason);
  const parsed = parseCustomizationPatch(drafted.change);
  if (parsed.status !== 'parsed') return invalid('The refund does not parse.');
  const recorded = preparePatchForRecording(parsed.patch);
  const applied = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [recorded],
    undefined,
    true,
  );
  if (applied.status !== 'applied')
    return invalid('The refund does not apply.');
  const check = checkCustomerCreditRefund(applied.authored, drafted.refund);
  const reviewed = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(applied.authored),
  );
  if (
    check.status !== 'ready' ||
    check.customer !== chosen.customer ||
    !check.credits.includes(credit) ||
    !check.targetIssue ||
    check.targetIssueCredit !== credit ||
    check.heldFor !== record?.target ||
    check.standsOn !== ahead ||
    !matchesCustomerCreditRefund(authored, reviewed)
  )
    return invalid('The refund would not pass review.');
  return {
    status: 'preview',
    choices,
    heldTargets,
    change: drafted.change,
    refund: {
      entityId: drafted.refund,
      label: label.trim(),
      applicationEntityId: drafted.application,
      applicationLabel: applicationLabel.trim(),
      prefix,
      credit,
      creditLabel: chosen.label,
      customer: chosen.customer,
      customerLabel: chosen.customerLabel,
      issue: chosen.supplier
        ? {
            debitRoleId: ahead ?? CASH,
            creditRoleId: 'northstar.ledger:role.payable',
          }
        : {
            debitRoleId: 'northstar.ledger:role.receivable',
            creditRoleId: record ? HELD : CASH,
          },
      ...(chosen.supplier ? { supplier: true as const } : {}),
      ...(ahead ? { standsOn: ahead } : {}),
      ...(record ? { heldFor: record.target, heldForLabel: record.label } : {}),
      targetIssue: true,
    },
  };
}
