/**
 * MAIL-1: what the database refuses of a mailbox, an email or a stopped address:
 * the kind of refusal, and its sentence where the kind says too little. The acts
 * (`mailbox-acts.ts`) and the page that words every other refusal
 * (`refusal-words.ts`) both read it here.
 */
export const MAIL_REFUSED: Readonly<
  Record<string, readonly [string, string?]>
> = {
  'mail.ownerOnly': ['notAllowed'],
  'mail.denied': ['notAllowed'],
  'mail.input': ['input'],
  'mail.mailboxThere': [
    'changed',
    'Your company has a mailbox it sends from, or this address is used already, here or by another of your companies. End that one first. Nothing was changed.',
  ],
  'mail.otherKind': [
    'unavailable',
    'This mailbox is read and sends nothing, or it sends and is not read. This button is for the other kind. Nothing was changed.',
  ],
  'mail.readerUnknown': [
    'changed',
    'This person is not in this company any more, or has no account. Nothing was changed.',
  ],
  'mail.notEnded': [
    'unavailable',
    'This mailbox is still read. End it first, or take the words away email by email.',
  ],
  'mail.mailboxChanged': ['changed'],
  'mail.mailboxGone': ['changed', 'This mailbox was ended.'],
  'mail.personThere': [
    'unavailable',
    'The person who connected it is still here and holds the owner’s seat, so there is nothing to take over.',
  ],
  'mail.testFirst': [
    'unavailable',
    'No test went from this mailbox yet. Press “Send a test” first and wait until it arrived. Nothing was changed.',
  ],
  'mail.senderOther': [
    'unavailable',
    'That is not the address of this mailbox, so no paper goes from it. If you typed it wrong, do it again. If the test really came from another address, end this mailbox and connect the right one.',
  ],
  'mail.notUnknown': [
    'changed',
    'It is known by now what became of this email. Look at it again.',
  ],
  'mail.tooEarly': [
    'unavailable',
    'It can still arrive. Say that it did not go 15 minutes after it was tried, not before.',
  ],
  'mail.notWaiting': [
    'changed',
    'This email does not wait any more. Look at it again.',
  ],
  'mail.alreadyStopped': [
    'changed',
    'This address gets no mail from your company already.',
  ],
  'mail.notStopped': ['changed', 'This address is not stopped any more.'],
  'openItem.emailMailboxPaused': [
    'unavailable',
    'This mailbox is paused or waits for a passkey, so nothing goes from it.',
  ],
  'openItem.emailDayLimit': [
    'unavailable',
    'This mailbox has sent, or has waiting, all the emails it may send today.',
  ],
};

export const mailRefusalSentence = (code: string): string | null =>
  Object.hasOwn(MAIL_REFUSED, code) ? (MAIL_REFUSED[code]![1] ?? null) : null;
