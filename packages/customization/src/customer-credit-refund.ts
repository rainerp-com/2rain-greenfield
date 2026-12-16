import { isDeepStrictEqual } from 'node:util';

import {
  bindOpenItems,
  COMPANY_ACCESS_INDEX,
  normalizeApplicationPackage,
  type OpenItemOperationBinding,
  type V6AuthoredApplicationPackage,
} from '@north-star/canonical-model';

import type { StaffLineReference } from '../../canonical-model/src/record-members.js';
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
 * Remaining connection: register this draft in the Customize form, the AI
 * drafter and staged-change approval (`matchesLinkedDocument`), and keep
 * the refund out of `staffSettlementTargets`, which would otherwise offer
 * it as an invoice to settle with a new receipt.
 */

const CASH = 'northstar.ledger:role.cash';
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
  const sources: { credit: string; customer: string }[] = [];
  for (const op of binding.operations.values()) {
    if (
      op.bindingVersion !== 'openItem.issue/v1' &&
      op.bindingVersion !== 'openItem.issue/v2'
    )
      continue;
    const item = op.item;
    if (item.direction !== 'receivable') continue;
    if (item.side !== 'credit') continue;
    if (!item.posting) continue;
    if (!isTenantId(item.entityId) || item.scale !== 2) continue;
    const customer = counterpartyEntity(model, item);
    if (customer) sources.push({ credit: item.entityId, customer });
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

/**
 * Customer credits a refund can draw on: issued receivable credit-side types
 * you built that post (their issue already credited the receivable control),
 * at money scale, whose record type and customer type the author can read.
 */
export function customerCreditRefundTargets(
  authored: unknown,
  readable: readonly StaffLineReference[],
): CustomerCreditChoice[] {
  const choices: CustomerCreditChoice[] = [];
  for (const { credit: id, customer } of refundSources(authored)) {
    const credit = readable.find((r) => r.target === id);
    const party = readable.find((r) => r.target === customer);
    if (!credit || !party) continue;
    choices.push({
      credit: credit.target,
      label: credit.label,
      customer: party.target,
      customerLabel: party.label,
    });
  }
  const key = (label: string) =>
    label.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return choices.filter(
    (c) => choices.filter((o) => key(o.label) === key(c.label)).length === 1,
  );
}

/** A line-less receivable debit for one customer, posting Dr receivable / Cr cash. */
function refundDocument(
  entity: string,
  label: string,
  customer: string,
  prefix: string,
) {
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
      label: 'Customer',
      target: customer,
      required: true,
    },
    {
      kind: 'declareOpenItem',
      entity,
      direction: 'receivable',
      side: 'debit',
      counterparty: id('relation', slug('Customer')),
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
  const target = customerCreditRefundTargets(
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
  return {
    refund,
    application,
    patches: [
      ...refundDocument(refund, label.trim(), target.customer, choice.prefix),
      ...applicationDocument(
        application,
        choice.applicationLabel.trim(),
        target.credit,
        refund,
        'Credit',
        'Refund',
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
        defaultRoleId: CASH,
        allowedRoleIds: [CASH],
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
  if (item.direction !== 'receivable' || item.side !== 'debit')
    return refuse('A refund is a receivable debit: it pays the customer.');
  if (item.lines || !item.amountFieldId)
    return refuse('A refund carries one entered amount, not invoice lines.');
  const role = item.posting?.counterRole;
  if (!role) return refuse('A refund must post: its issue pays cash out.');
  // The binder keeps the default among the allowed roles, so these two
  // together admit exactly [cash].
  if (role.defaultRoleId !== CASH)
    return refuse(
      'A refund credits cash; any other counter makes it a charge.',
    );
  if (role.allowedRoleIds.length !== 1)
    return refuse('A refund offers no counter but cash.');
  if (role.lineRoleFieldId || role.stockLineFieldId || role.stockLines)
    return refuse('A refund has no line roles or stock lines.');
  const customer = counterpartyEntity(model, item);
  if (!customer) return refuse('The refund names no active customer link.');
  const applies = ops.filter(
    (op): op is ApplyBinding =>
      op.bindingVersion === 'openItem.apply/v1' &&
      op.target.entityId === refund,
  );
  if (applies.length === 0)
    return refuse('No application moves a customer credit into the refund.');
  for (const apply of applies) {
    const source = apply.source;
    if (source.direction !== 'receivable' || source.side !== 'credit')
      return refuse('Only a receivable credit can be refunded.');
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
    !customerCreditRefundTargets(
      authored,
      staffLineReferenceTargets(authored),
    ).some((t) => t.credit === choice.credit)
  )
    return {
      status: 'creditNotEligible',
      reason:
        'Choose a posted customer credit (receivable, credit side) whose customer you can read.',
    };
  const drafted = customerCreditRefundPatches(authored, label, choice);
  if (!drafted)
    return {
      status: 'invalidChoice',
      reason:
        'Name a new refund type and a new application type, and a number prefix of capital letters and digits.',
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
    (targetIssue && check.targetIssueCredit !== choice.credit)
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
  const members = parsed.patch.patches;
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
  };
  return replayMatches(authored, patch, choices, targetIssue)
    ? choices
    : undefined;
}

function replayMatches(
  authored: unknown,
  patch: unknown,
  { label, credit, applicationLabel, prefix }: CustomerCreditRefundRequest,
  targetIssue: boolean,
): boolean {
  const drafted = draftCustomerCreditRefund(authored, label, {
    credit,
    applicationLabel,
    prefix,
    targetIssue,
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
}

export type CustomerCreditRefundPreview =
  | {
      readonly status: 'ready';
      readonly choices: readonly CustomerCreditChoice[];
    }
  | {
      readonly status: 'invalid';
      readonly choices: readonly CustomerCreditChoice[];
      readonly reason: string;
    }
  | {
      readonly status: 'preview';
      readonly choices: readonly CustomerCreditChoice[];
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
          readonly debitRoleId: 'northstar.ledger:role.receivable';
          readonly creditRoleId: typeof CASH;
        };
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
): CustomerCreditRefundPreview {
  const choices = customerCreditRefundTargets(authored, readable);
  if (request === undefined) return { status: 'ready', choices };
  const invalid = (reason: string) =>
    ({ status: 'invalid', choices, reason }) as const;
  const input = request as Record<string, unknown> | null;
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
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
  const drafted = draftCustomerCreditRefund(authored, label, {
    credit,
    applicationLabel,
    prefix,
    targetIssue: true,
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
    !matchesCustomerCreditRefund(authored, reviewed)
  )
    return invalid('The refund would not pass review.');
  return {
    status: 'preview',
    choices,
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
      issue: {
        debitRoleId: 'northstar.ledger:role.receivable',
        creditRoleId: CASH,
      },
      targetIssue: true,
    },
  };
}
