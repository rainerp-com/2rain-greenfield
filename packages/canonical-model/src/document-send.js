import { z } from 'zod';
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
export const DOCUMENT_SEND_CAPABILITY = 'northstar.openitem:capability.open_item_send';
/** SEND-MAIL-1: a document put in the outbox after a person's yes. */
export const DOCUMENT_EMAIL_CAPABILITY = 'northstar.openitem:capability.open_item_email';
export const DOCUMENT_SEND_BINDING_VERSION = 'openItem.send/v1';
/** Fixed here and in 0243, which finds the Issue by taking the suffix off. */
export const DOCUMENT_SEND_SUFFIX = Object.freeze({ sent: '.mark_sent', notSent: '.mark_not_sent' });
export const DOCUMENT_SEND_LABEL = Object.freeze({ sent: 'Mark as sent', notSent: 'Not sent after all' });
export const DOCUMENT_SEND_WAYS = Object.freeze({
    email: 'Email',
    post: 'Post',
    byHand: 'By hand',
    other: 'Other',
});
export const isDocumentSendWay = (value) => typeof value === 'string' && Object.hasOwn(DOCUMENT_SEND_WAYS, value);
/** Characters nobody sees. The two joiners shape names in some scripts. */
const HIDDEN = /[\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
const JOINERS = /[\u200c\u200d]/gu;
/** One line of plain text: nothing that could hide or reorder what it says. */
export const oneLine = (maximum) => z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    .refine((value) => {
    const seen = value.replace(JOINERS, '');
    return seen.trim() !== '' && !HIDDEN.test(seen);
});
/** Several lines of plain text, each held to the same rule as one line. */
export const plainWords = (maximum) => z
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
export const documentSendNamed = (send) => ({
    sendNo: send.sendNo,
    sentOn: send.sentOn,
    way: send.way,
    sentTo: send.sentTo,
    recordedBy: send.recordedBy ?? '',
});
export const sendIsShown = (send) => send.sentTo !== null;
/** What a refusal says to a person, on the page and to the assistant alike. */
export const DOCUMENT_SEND_REFUSALS = Object.freeze({
    'openItem.sendDraft': 'This document is still a draft. Issue it first, then mark it as sent.',
    'openItem.sendVoid': 'This document was voided, so it cannot be marked as sent.',
    'openItem.sendAlready': 'This document is already marked as sent. Open it again to see who recorded it.',
    'openItem.sendNone': 'This document is not marked as sent.',
    'openItem.sendChanged': 'This was already changed by somebody else. Open the document again to see what is recorded now.',
    'openItem.sendNotShown': 'To whom this document was sent is not shown to you, so you cannot take it back. Ask somebody who may see its customer.',
    'openItem.sendFuture': 'The day it was sent cannot be later than today in this company.',
    'openItem.sendBeforeDocument': 'The day it was sent cannot be before the document’s own date.',
    'openItem.sendDay': 'Check the year of the day it was sent.',
    'openItem.sendInput': 'Enter the day it was sent, how, and to whom, or a reason, in plain text without hidden characters.',
    'openItem.sendNotPermitted': 'Only somebody who may issue this document can record that it was sent.',
    'openItem.recordChanged': 'This document changed after you opened it. Open it again and try once more.',
});
