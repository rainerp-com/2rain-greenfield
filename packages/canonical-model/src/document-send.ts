import { z } from 'zod';

/**
 * MARK-SENT-1: "Mark as sent" on any document that can be issued.
 *
 * Nothing is declared in a release: a type whose Issue the release binds
 * (`openItem.issue/*`) gets two person-confirmed operations when its catalog
 * is read, under the permission of that same Issue. So every released design
 * has them, no release changes a byte, and nobody gains a right.
 *
 * What was recorded is a fact of its own (`platform.open_item_sends`, 0237):
 * send number n of one document exists once, whoever or whatever records it.
 * An email send added later writes that same row under that same key.
 */
export const DOCUMENT_SEND_CAPABILITY =
  'northstar.openitem:capability.open_item_send';
export const DOCUMENT_SEND_BINDING_VERSION = 'openItem.send/v1' as const;

export type DocumentSendAction = 'sent' | 'notSent';
/** Fixed here and in 0237, which finds the Issue by taking the suffix off. */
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
  readonly stateFieldId: string;
  readonly states: {
    readonly draft: string;
    readonly void: string;
    /** Every state of a document that is issued and stands. */
    readonly issued: readonly string[];
  };
}

/** One line of plain text: nothing that could hide or reorder what it says. */
const line = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    .regex(
      /^[^\p{Cc}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]+$/u,
    );
export const DOCUMENT_SEND_TO_MAXIMUM = 200;
export const DOCUMENT_SEND_REASON_MAXIMUM = 500;

export const DocumentSentArguments = z.strictObject({
  sentOn: z.iso.date(),
  way: z.enum(['email', 'post', 'byHand', 'other']),
  sentTo: line(DOCUMENT_SEND_TO_MAXIMUM),
});
export const DocumentNotSentArguments = z.strictObject({
  reason: line(DOCUMENT_SEND_REASON_MAXIMUM),
});

/** One recorded send, and what took it back if anything did. */
export interface DocumentSend {
  readonly sendNo: number;
  readonly sentOn: string;
  readonly way: DocumentSendWay;
  readonly sentTo: string;
  readonly recordedBy: string | null;
  readonly recordedOn: string;
  readonly withdrawn: {
    readonly reason: string;
    readonly recordedBy: string | null;
    readonly recordedOn: string;
  } | null;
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
    'openItem.sendFuture':
      'The day it was sent cannot be later than today in this company.',
    'openItem.sendInput':
      'Enter the day it was sent, how, and to whom, or a reason.',
    'openItem.sendNotPermitted':
      'Only somebody who may issue this document can record that it was sent.',
    'openItem.recordChanged':
      'This document changed after you opened it. Open it again and try once more.',
  });
