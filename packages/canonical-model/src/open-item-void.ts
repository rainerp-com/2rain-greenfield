import { z } from 'zod';

import { oneLine } from './document-send.js';
import type { OpenItemTypeBinding } from './open-item.js';

/**
 * MONEY-ASKS-1: a void says why, and whether the work on it is billed again.
 *
 * Nothing is declared in a release. Void takes the words beside its record,
 * and "Bill it again" is derived from that same Void when the catalog is read,
 * under its permission: whoever may void answers, and may take it back.
 *
 * "Do not bill it again" leaves the billed lines as they are, issued and not
 * released, so every button and engine goes on finding them billed.
 */
export const BILL_AGAIN_CAPABILITY =
  'northstar.openitem:capability.open_item_bill_again';
/** Fixed here and in 0323, which finds the Void by taking it off. */
export const BILL_AGAIN_SUFFIX = '.bill_again';
export const BILL_AGAIN_LABEL = 'Bill it again';
export const VOID_REASON_MAXIMUM = 500;

export type VoidAgain = 'bill' | 'notBilled';
export const VOID_AGAIN_LABEL: Readonly<Record<VoidAgain, string>> =
  Object.freeze({
    bill: 'Bill it again',
    notBilled: 'Do not bill it again',
  });

/**
 * What a void may carry. Nothing at all is a step of another press or an older
 * client: it bills again, as every void did before, and keeps no words. The
 * page and the assistant never send it so.
 */
export const VoidArguments = z.union([
  z.strictObject({}),
  z.strictObject({
    reason: oneLine(VOID_REASON_MAXIMUM),
    again: z.enum(['bill', 'notBilled']).optional(),
  }),
]);
export const BillAgainArguments = z.strictObject({
  reason: oneLine(VOID_REASON_MAXIMUM),
});

/**
 * CREDIT-FREES-1: a credit that takes back all of a billed line asks the same
 * question at its Issue. "bill" sets the mark a void sets, on exactly the lines
 * the person was shown (`dueLines`). A review always names what it saw credited
 * whole, also nothing, so a part that became the whole in between is refused.
 * Without `dueLines` it is a step of another press or an older client: the
 * lines stay billed, as with every credit before.
 */
export const CreditAgainArguments = z.union([
  z.strictObject({
    again: z.literal('notBilled').optional(),
    dueLines: z.array(z.uuid()).max(1000).optional(),
  }),
  z.strictObject({
    again: z.literal('bill'),
    dueLines: z.array(z.uuid()).min(1).max(1000),
  }),
]);

/** One credit that set lines of a bill free, as its page tells it. */
export interface CreditFreed {
  readonly by: string | null;
  readonly on: string;
  /** Its bill, and the lines of it. */
  readonly itemId: string;
  readonly lineIds: readonly string[];
  /** The credit was voided, so they are billed as they were. */
  readonly takenBack: boolean;
}

export interface BillAgainBinding {
  readonly voidOperationId: string;
  readonly entityId: string;
}

/** Only what a customer was billed for can be billed again, or not. */
export const billsACustomer = (
  item: Pick<OpenItemTypeBinding, 'direction' | 'side' | 'lines'>,
): boolean =>
  item.direction === 'receivable' && item.side === 'debit' && !!item.lines;
export const isCustomerInvoice = billsACustomer;

/** What one void said, and what took "do not bill it again" back. */
export interface VoidSaid {
  readonly reason: string;
  readonly again: VoidAgain;
  readonly by: string | null;
  readonly on: string;
  readonly undone: {
    readonly reason: string;
    readonly by: string | null;
    readonly on: string;
  } | null;
}
/** Its lines are marked as not to be billed now. */
export const isLetGo = (said: VoidSaid | undefined): boolean =>
  said?.again === 'notBilled' && said.undone === null;

/** One voided invoice whose lines from a record are not to be billed. */
export interface LetGo {
  readonly entityId: string;
  readonly recordId: string;
  readonly number: string;
  readonly currency: string;
  readonly amount: string;
  readonly said: VoidSaid;
}

/** What the assistant says of both presses: it does neither. */
export const VOID_ON_ITS_PAGE =
  'A person voids a document on its own page: there it asks why, shows each line that becomes due again, and whether that is billed again. Open the document and press Void there. If its lines were left as not to be billed, “Bill it again” is on that page too.';

export const VOID_REFUSALS: Readonly<Record<string, string>> = Object.freeze({
  'openItem.voidInput':
    'Say in one line why this is voided, in plain text without hidden characters, and whether the work on it is billed again. Nothing was voided.',
  'openItem.creditDueChanged':
    'What this credit takes back whole changed since you read it, so nothing was issued. Open the credit and press Issue again: it shows what would be billed again now.',
  'openItem.creditVoidCrossed':
    'Somebody billed the work of this credit again at the same moment. Nothing was voided. Open the credit again to see how it stands.',
  'openItem.creditVoidBilledAgain':
    'The work this credit set free was billed again since, so it would be billed twice. Void that bill first; while it is still a draft, remove the draft. After that this credit can be voided. Nothing was voided.',
  'openItem.voidNothingDue':
    'Nothing on this document would be billed again by itself, so there is nothing to leave out. Void it with a reason only. Nothing was voided.',
  'openItem.billAgainNone':
    'The lines of this document are not marked as not to be billed, or somebody already took that back. Open it again to see what is recorded now.',
  'openItem.billAgainNotPermitted':
    'Only somebody who may void this document can say that its lines are billed again.',
});
