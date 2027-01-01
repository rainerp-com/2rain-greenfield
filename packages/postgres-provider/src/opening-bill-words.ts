/**
 * MOVE-IN-1: what the database says no to when an open bill is brought in
 * (migration 0155), in words. Null for anything else.
 */
import {
  buttonNamed,
  whereButton,
} from '../../canonical-model/src/button-words.js';

const WORDS: Readonly<Record<string, string>> = {
  // Old open bills come in without books. What still waits for them, such as the
  // papers issued here before they began (`older-papers.ts`), says it with this.
  'ledger.booksNotStarted': `The books of this company have not started yet. Set that day with ${buttonNamed('setBooksStart')} first. ${whereButton('setBooksStart')}`,
  'ledger.cutoverSealed':
    'The start of the books is closed for opening amounts.',
  'openItemCarryIn.legacyNumberTaken':
    'This number is there already, so it is not brought in a second time. If the one that is there is wrong, void it first.',
  'openItemCarryIn.approvalAsked':
    'Issue of such a document waits for an approval in this company, so an old one does not come in without it. Enter it the ordinary way and ask for that approval.',
  'openItemCarryIn.dateNotBeforeStart':
    'Its date is on or after the day the books start. Enter it the ordinary way.',
  'openItemCarryIn.amountNotPositive':
    'What is left to pay has to be more than nothing.',
  'openItemCarryIn.counterpartyUnavailable':
    'The name on it is archived or belongs to another company.',
  'openItemCarryIn.numberTooLong': 'Its number is longer than 120 characters.',
  'openItemPost.forwardDate': 'Its date is after today.',
  'openItemPost.scaleExceedsCurrency':
    'Its amount has more decimals than its currency.',
  'ledger.unknownCurrency': 'This currency is not known here.',
  'ledger.accountInactive':
    'One of the accounts it is booked on is switched off.',
};

const ROLES: Readonly<Record<string, string>> = {
  receivable: 'what customers owe',
  payable: 'what you owe suppliers',
  opening_balance: 'opening balances (3900 in the starter chart)',
};

export function openingBillSentence(message: string): string | null {
  const plain = WORDS[message];
  if (plain) return plain;
  const series = /^openItemCarryIn\.numberInSeriesRange: (\d+)$/u.exec(message);
  if (series)
    return `Its number is one your own numbering will give out: the next is ${series[1]!}. Let your numbering start above it, or enter the old number with something in front, such as OLD-.`;
  const early = /^openItemCarryIn\.cutoverNotReached: (\S+)$/u.exec(message);
  if (early)
    return `Open bills are booked on ${early[1]!}, the day before your books start, and that day has not come yet.`;
  const closed = /^ledger\.closedBooks: (\S+)$/u.exec(message);
  if (closed)
    return `The books are closed through ${closed[1]!}, the day before they start included.`;
  const account =
    /^ledger\.(unmappedRole|ambiguousRole): northstar\.ledger:role\.(\w+)\s*$/u.exec(
      message,
    );
  if (account && ROLES[account[2]!])
    return account[1] === 'unmappedRole'
      ? `The chart of accounts has no active account for ${ROLES[account[2]!]!}. Add one with ${buttonNamed('putAccount')}. ${whereButton('putAccount')}`
      : `The chart of accounts has more than one active account for ${ROLES[account[2]!]!}. Keep one with ${buttonNamed('putAccount')}. ${whereButton('putAccount')}`;
  return null;
}
