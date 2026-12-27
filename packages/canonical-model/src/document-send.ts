import { z } from 'zod';

import {
  isHeldMoney,
  isOpenItemIssue,
  isOpenItemTargetIssue,
  type OpenItemOperationBinding,
  type OpenItemTypeBinding,
} from './open-item.js';

/**
 * MARK-SENT-1: "Mark as sent" on any document that can be issued.
 *
 * Nothing is declared in a release: a type whose Issue the release binds
 * (`openItem.issue/*`) gets two person-confirmed operations when its catalog
 * is read, under the permission of that same Issue. So every released design
 * has them, no release changes a byte, and nobody gains a right.
 *
 * What was recorded is a fact of its own (`platform.open_item_sends`, 0243):
 * send number n of one document exists once, whoever or whatever records it.
 * An email send added later writes that same row under that same key.
 */
export const DOCUMENT_SEND_CAPABILITY =
  'northstar.openitem:capability.open_item_send';
/** SEND-MAIL-1: a document put in the outbox after a person's yes. */
export const DOCUMENT_EMAIL_CAPABILITY =
  'northstar.openitem:capability.open_item_email';
export const DOCUMENT_SEND_BINDING_VERSION = 'openItem.send/v1' as const;

/** The type an operation is the own Issue of; a combined extra one is not. */
function issuedItem(
  binding: OpenItemOperationBinding | undefined,
): OpenItemTypeBinding | null {
  if (!binding) return null;
  if (isOpenItemIssue(binding)) return binding.item;
  if (isOpenItemTargetIssue(binding)) return binding.issue.item;
  return null;
}
/**
 * The paper an Issue issues, where it is one we give to a customer. A supplier's
 * bill is the supplier's own paper and money held for a record is an internal
 * one: nobody sends either, and "Not sent yet" on it would be false. A design may
 * say otherwise, either way (`sending`). The buttons and the rows of papers ask
 * this one question.
 */
export function paperSentByUs(
  binding: OpenItemOperationBinding | undefined,
): OpenItemTypeBinding | null {
  const item = issuedItem(binding);
  return item &&
    (item.sending
      ? item.sending === 'marked'
      : item.direction === 'receivable' && !isHeldMoney(item))
    ? item
    : null;
}
/** Every state of a paper that is issued and stands. */
export const issuedStates = ({ states }: OpenItemTypeBinding) =>
  Object.freeze([states.open, states.partiallySettled, states.settled]);

export type DocumentSendAction = 'sent' | 'notSent';
/** Fixed here and in 0243, which finds the Issue by taking the suffix off. */
export const DOCUMENT_SEND_SUFFIX: Readonly<
  Record<DocumentSendAction, string>
> = Object.freeze({ sent: '.mark_sent', notSent: '.mark_not_sent' });
export const DOCUMENT_SEND_LABEL: Readonly<Record<DocumentSendAction, string>> =
  Object.freeze({ sent: 'Mark as sent', notSent: 'Not sent after all' });

export const DOCUMENT_SEND_WAYS = Object.freeze({
  email: 'Email',
  post: 'Post',
  byHand: 'By hand',
  other: 'Other',
} as const);
export type DocumentSendWay = keyof typeof DOCUMENT_SEND_WAYS;
export const isDocumentSendWay = (value: unknown): value is DocumentSendWay =>
  typeof value === 'string' && Object.hasOwn(DOCUMENT_SEND_WAYS, value);

export interface DocumentSendOperationBinding {
  readonly bindingVersion: typeof DOCUMENT_SEND_BINDING_VERSION;
  readonly action: DocumentSendAction;
  /** The Issue whose permission this uses. */
  readonly issueOperationId: string;
  readonly entityId: string;
  /** Whom the document is for; null: this release does not say. */
  readonly counterpartyEntityId: string | null;
  readonly stateFieldId: string;
  /** The document's own date, where its posting rule names one. */
  readonly documentDateFieldId: string | null;
  readonly states: {
    readonly draft: string;
    readonly void: string;
    /** Every state of a document that is issued and stands. */
    readonly issued: readonly string[];
  };
}

/** Characters nobody sees. The two joiners shape names in some scripts. */
const HIDDEN =
  /[\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
const JOINERS = /[\u200c\u200d]/gu;
/** One line of plain text: nothing that could hide or reorder what it says. */
export const oneLine = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    .refine((value) => {
      const seen = value.replace(JOINERS, '');
      return seen.trim() !== '' && !HIDDEN.test(seen);
    });
/** Several lines of plain text, each held to the same rule as one line. */
export const plainWords = (maximum: number) =>
  z
    .string()
    .min(1)
    .max(maximum)
    .refine((value) => {
      const seen = value.replace(JOINERS, '').replaceAll('\n', '');
      return seen.trim() !== '' && !HIDDEN.test(seen);
    });
export const DOCUMENT_SEND_TO_MAXIMUM = 200;
export const DOCUMENT_SEND_REASON_MAXIMUM = 500;

export const DocumentSentArguments = z.strictObject({
  sentOn: z.iso.date(),
  way: z.enum(['email', 'post', 'byHand', 'other']),
  sentTo: oneLine(DOCUMENT_SEND_TO_MAXIMUM),
});
/**
 * Taking a send back names WHICH send, in the words the person reads before
 * confirming. 0243 compares every one with the standing send behind the
 * document's lock, so nobody takes back a send they did not see.
 */
export const DocumentNotSentArguments = z.strictObject({
  reason: oneLine(DOCUMENT_SEND_REASON_MAXIMUM),
  sendNo: z.int().min(1).max(1_000_000),
  sentOn: z.iso.date(),
  way: z.enum(['email', 'post', 'byHand', 'other']),
  sentTo: z.string().min(1).max(DOCUMENT_SEND_TO_MAXIMUM),
  /** Empty: recorded by a person without a staff name. */
  recordedBy: z.string().max(1000),
});
/** What an undo of this send carries, beside its reason. */
export const documentSendNamed = (send: ShownDocumentSend) => ({
  sendNo: send.sendNo,
  sentOn: send.sentOn,
  way: send.way,
  sentTo: send.sentTo,
  recordedBy: send.recordedBy ?? '',
});

/** One recorded send, and what took it back if anything did. */
export interface DocumentSend {
  readonly sendNo: number;
  readonly sentOn: string;
  readonly way: DocumentSendWay;
  /** Null: not for this person, who may not see the document's customer. */
  readonly sentTo: string | null;
  readonly recordedBy: string | null;
  /** The company's own day, or the UTC day and then it says so. */
  readonly recordedOn: string;
  readonly withdrawn: {
    readonly reason: string;
    readonly recordedBy: string | null;
    readonly recordedOn: string;
  } | null;
}

/** A send whose addressee the person may see: only that one is taken back. */
export type ShownDocumentSend = DocumentSend & { readonly sentTo: string };
export const sendIsShown = (send: DocumentSend): send is ShownDocumentSend =>
  send.sentTo !== null;

/** What is known about sending one document. */
export interface DocumentSending {
  /** Newest first. */
  readonly sends: readonly DocumentSend[];
  /** Taken over from an old system at cut-over: its Issue was not here. */
  readonly carriedIn: boolean;
}

/** What a refusal says to a person, on the page and to the assistant alike. */
export const DOCUMENT_SEND_REFUSALS: Readonly<Record<string, string>> =
  Object.freeze({
    'openItem.sendDraft':
      'This document is still a draft. Issue it first, then mark it as sent.',
    'openItem.sendVoid':
      'This document was voided, so it cannot be marked as sent.',
    'openItem.sendAlready':
      'This document is already marked as sent. Open it again to see who recorded it.',
    'openItem.sendNone': 'This document is not marked as sent.',
    'openItem.sendChanged':
      'This was already changed by somebody else. Open the document again to see what is recorded now.',
    'openItem.sendNotShown':
      'To whom this document was sent is not shown to you, so you cannot take it back. Ask somebody who may see its customer.',
    'openItem.sendFuture':
      'The day it was sent cannot be later than today in this company.',
    'openItem.sendBeforeDocument':
      'The day it was sent cannot be before the document’s own date.',
    'openItem.sendDay': 'Check the year of the day it was sent.',
    'openItem.sendInput':
      'Enter the day it was sent, how, and to whom, or a reason, in plain text without hidden characters.',
    'openItem.sendNotPermitted':
      'Only somebody who may issue this document can record that it was sent.',
    'openItem.recordChanged':
      'This document changed after you opened it. Open it again and try once more.',
  });
