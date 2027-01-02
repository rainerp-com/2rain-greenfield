/**
 * PICK-1: “bill a record”, taken apart. What the buttons that draft a bill do
 * today stands here as choices with a closed list of answers
 * (`act-behavior.ts`), read from what the button already says of itself, and
 * beside them one answer that a company can choose since: the bill has the day
 * on which it is made, and nobody types it.
 *
 * The engines ask this list for that one answer alone. What is billed, that a
 * line is billed once, the cents, the account, the tax and every check of Issue
 * are no choices. They stay in the engines, whole. Nothing here names a record
 * type, a page or a trade.
 */
import {
  heldBehaviors,
  type ActContract,
  type ChosenBehaviors,
} from './act-behavior.js';
import type { DocumentGenerationBillTarget } from './document-generation-schema.js';

/** What a press is refused by, as the engines say it today. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** What Issue says of a bill without its day. */
const NO_DAY = 'openItemPost.documentDateMissing';

/** Typed on the record before the press; the check of a set-up asks whether it
 * can be (`config-blocks-bills.ts`). */
const onRecord = { with: 'theRecord', from: [], mayFail: false } as const;
const worked = { with: 'theEngine', from: [], mayFail: false } as const;

export const MAKE_BILL: ActContract = {
  act: 'bill.make',
  label: 'Bill a record',
  values: {
    customer: 'who is billed',
    currency: 'the currency',
    amounts: 'what is billed',
    earned: 'the day it was earned',
    upTo: 'up to how much of it',
    day: 'the day of the bill',
  },
  always: [
    {
      id: 'core',
      label: 'Billing',
      needs: [
        { value: 'customer', refusal: SAID },
        { value: 'currency', refusal: SAID },
        { value: 'amounts', refusal: SAID },
        { value: 'earned', refusal: SAID },
        // Of the draft: asked before it is issued, never at the press.
        { value: 'day', refusal: NO_DAY },
      ],
    },
  ],
  choices: [
    {
      id: 'billed',
      label: 'What is billed',
      width: 'recordType',
      answers: [
        {
          id: 'typed',
          label: 'the amounts of its lines',
          fills: [{ value: 'amounts', ...onRecord }],
        },
        {
          id: 'taken',
          label: 'what its lines took from stock',
          fills: [{ value: 'amounts', ...worked }],
        },
        {
          id: 'time',
          label: 'the time that was clocked',
          fills: [{ value: 'amounts', ...worked }],
        },
      ],
    },
    {
      id: 'part',
      label: 'How much at a time',
      width: 'recordType',
      answers: [
        { id: 'all', label: 'all that is not billed' },
        {
          id: 'share',
          label: 'a share, typed at each press',
          needs: [{ value: 'upTo', refusal: SAID }],
          shows: [{ value: 'upTo', must: true }],
        },
      ],
    },
    {
      id: 'customer',
      label: 'Who is billed',
      width: 'recordType',
      answers: [
        {
          id: 'record',
          label: 'the customer of the record',
          fills: [{ value: 'customer', ...onRecord }],
        },
        {
          id: 'line',
          label: 'a customer of each line, one draft for each',
          fills: [{ value: 'customer', ...onRecord }],
        },
      ],
    },
    {
      id: 'currency',
      label: 'In which currency',
      width: 'recordType',
      answers: [
        {
          id: 'record',
          label: 'that of the record',
          fills: [{ value: 'currency', ...onRecord }],
        },
        {
          id: 'same',
          label: 'always the same',
          fills: [{ value: 'currency', ...worked }],
        },
      ],
    },
    {
      id: 'earned',
      label: 'When it counts as earned',
      width: 'recordType',
      answers: [
        {
          id: 'date',
          label: 'on a date of the record or the line',
          fills: [{ value: 'earned', ...onRecord }],
        },
        {
          id: 'press',
          label: 'on the day of the press',
          fills: [{ value: 'earned', ...worked }],
        },
        {
          id: 'done',
          label: 'when it was taken or worked',
          fills: [{ value: 'earned', ...worked }],
        },
      ],
    },
    {
      id: 'words',
      label: 'What a line says',
      width: 'recordType',
      answers: [
        { id: 'nothing', label: 'nothing of its own' },
        { id: 'what', label: 'what is billed' },
      ],
    },
    {
      id: 'kept',
      label: 'Until when a billed line can be changed',
      width: 'recordType',
      answers: [
        { id: 'always', label: 'always; the bill keeps what it says' },
        { id: 'issued', label: 'until its bill is issued' },
        { id: 'billed', label: 'until it stands on a bill' },
      ],
    },
    {
      id: 'day',
      label: 'The day of the bill',
      width: 'recordType',
      answers: [
        {
          id: 'asked',
          label: 'asked before it is issued',
          shows: [{ value: 'day', must: true }],
        },
        {
          id: 'press',
          label: 'the day on which it is made',
          fills: [{ value: 'day', ...worked }],
        },
      ],
    },
  ],
  impossible: [
    {
      when: { billed: ['taken', 'time'], earned: ['date', 'press'] },
      because: 'what was taken or worked says itself when that was',
    },
    {
      when: { billed: ['typed'], earned: ['done'] },
      because: 'an amount that was typed says nothing of when',
    },
    {
      when: { billed: ['taken', 'time'], part: ['share'] },
      because: 'a share is of an agreed amount',
    },
    {
      when: { billed: ['taken', 'time'], customer: ['line'] },
      because: 'only an amount on a line can have a customer of its own',
    },
  ],
};

/** The answers of a button, from what it says of itself. */
export function chosenBilling(
  bill: DocumentGenerationBillTarget,
): ChosenBehaviors {
  const { lines } = bill;
  const own = lines.kind === 'relation' ? lines : undefined;
  return {
    billed: own ? 'typed' : lines.kind === 'taken' ? 'taken' : 'time',
    part: own?.share ? 'share' : 'all',
    customer: own?.eachCustomer ? 'line' : 'record',
    currency: 'code' in bill.currency ? 'same' : 'record',
    earned:
      bill.earned.kind === 'field'
        ? 'date'
        : bill.earned.kind === 'pressDay'
          ? 'press'
          : 'done',
    words: own?.words ? 'what' : 'nothing',
    kept:
      own?.lock === 'notIssued'
        ? 'issued'
        : own?.lock === 'notOnInvoice'
          ? 'billed'
          : 'always',
    day: bill.dated === 'pressDay' ? 'press' : 'asked',
  };
}

/** Whether a new draft of this button has its day at once. */
export const datedAtPress = (bill: DocumentGenerationBillTarget): boolean =>
  bill.dated !== undefined &&
  heldBehaviors(MAKE_BILL, chosenBilling(bill)).fills.some(
    ({ value }) => value === 'day',
  );
