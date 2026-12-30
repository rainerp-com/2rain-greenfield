/**
 * BOOKS-START-1: a made-up ready-made set over a made-up record type, as a
 * company saves it in Customize. No line of the program names either.
 */
import type { ReadySet } from '../../packages/canonical-model/src/ready-set.js';

const NS = 'northstar.app';
export const BERTH = `${NS}:entity.custom_berths`;
export const berthType = {
  kind: 'addRecordType',
  label: 'Berths',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
};
export const YARD_ID = `${NS}:ready_set.custom_open_the_berth_yard`;
export const YARD = {
  setId: YARD_ID,
  label: 'Open the berth yard',
  about: 'The first day of a new yard and the accounts of its money.',
  lifecycle: 'active',
  offered: { noneIn: BERTH, says: 'This yard has no berths yet. Open it?' },
  questions: [
    { questionId: 'day', label: 'First day', type: 'day', required: true },
    { questionId: 'name', label: 'What the yard is called', type: 'text' },
    {
      questionId: 'accounts',
      label: 'Where its money is',
      type: 'rows',
      most: 10,
      asks: [
        { questionId: 'code', label: 'Number', type: 'text', required: true },
        { questionId: 'name', label: 'Name', type: 'text', required: true },
      ],
    },
  ],
  steps: [
    {
      stepId: 'start',
      label: 'First day',
      act: 'setBooksStart',
      answers: [{ ask: 'date', answer: 'day' }],
    },
    {
      stepId: 'accounts',
      label: 'Account',
      act: 'putAccount',
      each: 'accounts',
      answers: [
        { ask: 'code', row: 'code' },
        { ask: 'kind', says: 'cash' },
        { ask: 'label', row: 'name' },
      ],
    },
  ],
} as const satisfies ReadySet;
/** The same without a first day, for a company whose books have begun: all of
 * it can be taken back. */
export const MORE_ID = `${NS}:ready_set.custom_more_moorings`;
export const MORE = {
  ...YARD,
  setId: MORE_ID,
  label: 'More moorings',
  about: 'More accounts for a yard that is open.',
  questions: YARD.questions.slice(2),
  steps: YARD.steps.slice(1),
} as unknown as ReadySet;
