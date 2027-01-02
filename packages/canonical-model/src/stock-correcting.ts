/**
 * PICK-1: “correct the stock”, taken apart. What the two buttons of stock ask
 * today stands here as choices with a closed list of answers
 * (`act-behavior.ts`), with one answer more that a company can choose: a reason,
 * and words only if somebody has any.
 *
 * This is the one place that says which boxes there are and which of them have
 * to be filled in; `stock-correct-step.ts` draws what it says. The rights, the
 * closed days, nothing below zero, the cost and what is once only are no choices.
 * They stay with the Post, whole. Nothing here names a record type or a trade.
 */
import {
  heldBehaviors,
  type ActContract,
  type ChosenBehaviors,
} from './act-behavior.js';

/** What a company wants to hear when its stock is corrected by hand. */
export const STOCK_REASON_ANSWERS = ['nothing', 'reason', 'told'] as const;
export type StockReasonAnswer = (typeof STOCK_REASON_ANSWERS)[number];
export const isStockReasonAnswer = (
  value: unknown,
): value is StockReasonAnswer =>
  (STOCK_REASON_ANSWERS as readonly unknown[]).includes(value);

/** What is missing is refused by the names that the Post gives it. */
const INPUT = 'INVENTORY_POSTING_INPUT_INVALID';
const NUMBER = 'INVENTORY_TRACKING_NUMBER_REQUIRED';
const NO_NUMBER = 'INVENTORY_TRACKING_NUMBER_NOT_TRACKED';
const REASON = 'INVENTORY_ADJUSTMENT_REASON_REQUIRED';

const named = { from: [], mayFail: false } as const;
const must = (value: string) => ({ value, must: true });

export const CORRECT_STOCK: ActContract = {
  act: 'stock.correct',
  label: 'Put goods in or take them off by hand',
  values: {
    company: 'the company',
    item: 'the product',
    number: 'the lot or serial number',
    quantity: 'how many',
    unit: 'the unit',
    place: 'the place',
    day: 'the day',
    reason: 'the reason',
    happened: 'what happened',
    cost: 'what one costs',
  },
  always: [
    {
      id: 'core',
      label: 'Correcting stock',
      needs: [
        { value: 'company', refusal: INPUT },
        { value: 'item', refusal: INPUT },
        { value: 'quantity', refusal: INPUT },
        { value: 'unit', refusal: INPUT },
        { value: 'place', refusal: INPUT },
        { value: 'day', refusal: INPUT },
        // The Post wants a code whatever the company chose.
        { value: 'reason', refusal: REASON },
      ],
      fills: [
        { value: 'unit', with: 'unitOfTheProduct', ...named },
        { value: 'day', with: 'today', ...named },
      ],
    },
  ],
  choices: [
    {
      id: 'way',
      label: 'Which button',
      width: 'press',
      answers: [
        { id: 'add', label: 'Add' },
        { id: 'takeOff', label: 'Take off' },
      ],
    },
    {
      id: 'opened',
      label: 'What the button stands on',
      width: 'press',
      answers: [
        {
          id: 'product',
          label: 'the product itself',
          fills: [{ value: 'item', with: 'thePressedProduct', ...named }],
        },
        { id: 'elsewhere', label: 'another page', shows: [must('item')] },
      ],
    },
    {
      id: 'companies',
      label: 'In how many companies this person may do it',
      width: 'press',
      answers: [
        {
          id: 'one',
          label: 'one',
          fills: [{ value: 'company', with: 'theOneCompany', ...named }],
        },
        { id: 'several', label: 'several', shows: [must('company')] },
      ],
    },
    {
      id: 'followed',
      label: 'How this company follows this product',
      width: 'item',
      after: 'item',
      answers: [
        {
          id: 'none',
          label: 'not at all',
          shows: [must('quantity')],
          refuses: [{ value: 'number', refusal: NO_NUMBER }],
        },
        {
          id: 'batch',
          label: 'by batch',
          needs: [{ value: 'number', refusal: NUMBER }],
          shows: [must('number'), must('quantity')],
        },
        {
          id: 'unit',
          label: 'by serial number',
          needs: [{ value: 'number', refusal: NUMBER }],
          shows: [must('number')],
          fills: [{ value: 'quantity', with: 'onePiece', ...named }],
        },
      ],
    },
    {
      id: 'places',
      label: 'How many places there are',
      width: 'customer',
      answers: [
        {
          id: 'one',
          label: 'one',
          fills: [{ value: 'place', with: 'theOnePlace', ...named }],
        },
        { id: 'several', label: 'several', shows: [must('place')] },
      ],
    },
    {
      id: 'reason',
      label: 'What the company wants to hear',
      width: 'company',
      answers: [
        {
          id: 'nothing',
          label: 'nothing',
          fills: [{ value: 'reason', with: 'whatTheButtonSays', ...named }],
        },
        {
          id: 'reason',
          label: 'a reason, and more if there is any',
          shows: [
            must('reason'),
            { value: 'happened', must: false, empty: 'nothing more is said' },
          ],
          fills: [
            {
              value: 'happened',
              with: 'nothingMore',
              whenEmpty: true,
              ...named,
            },
          ],
        },
        {
          id: 'told',
          label: 'a reason and what happened',
          needs: [{ value: 'happened', refusal: REASON }],
          shows: [must('reason'), must('happened')],
        },
      ],
    },
    {
      id: 'cost',
      label: 'Whether the books know what one costs',
      width: 'item',
      after: 'item',
      answers: [
        { id: 'known', label: 'yes, or nobody asks them' },
        {
          id: 'unknown',
          label: 'no',
          needs: [{ value: 'cost', refusal: 'stockDifference.costNeeded' }],
          shows: [must('cost')],
        },
      ],
    },
  ],
  impossible: [
    {
      when: { way: ['takeOff'], cost: ['unknown'] },
      because: 'what leaves goes at the cost that its company already has',
    },
  ],
};

/** The boxes of the two buttons, in their order (`step-catalog.ts`). */
export const CORRECTING_BOXES = [
  'company',
  'item',
  'number',
  'quantity',
  'place',
  'reason',
  'happened',
  'cost',
] as const;
export type CorrectingBox = (typeof CORRECTING_BOXES)[number];

/** Which boxes nobody is asked, and which may stay empty. */
export function correctingBoxes(chosen: ChosenBehaviors): {
  readonly away: readonly CorrectingBox[];
  readonly free: readonly CorrectingBox[];
} {
  const { boxes } = heldBehaviors(CORRECT_STOCK, chosen);
  const box = (id: CorrectingBox) => boxes.find(({ value }) => value === id);
  return {
    away: CORRECTING_BOXES.filter((id) => !box(id)),
    free: CORRECTING_BOXES.filter((id) => box(id)?.said.must === false),
  };
}
