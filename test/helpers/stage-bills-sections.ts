/**
 * STAGE-BILLS-1: work agreed in sections, as PROOF-2 sets it up, whose deposit
 * is typed once on the project: "Finish" of a section bills all of it, and its
 * part of the deposit is worked out.
 */
import { CONTRACT_STEPS, DEAL, SECTION } from './proof2-make-contract.js';
import { entity, field, N, relation } from './proof-names.js';
import { rulesOf, whenReached } from './stage-bills-steps.js';
import type { Step } from './three-in-one-setup.js';

const BILLS = 'A section is billed up to a percent, less its deposit';
const at = CONTRACT_STEPS.findIndex(({ name }) => name === BILLS);
export const SECTION_STEPS: readonly Step[] = [
  ...CONTRACT_STEPS.slice(0, at),
  {
    name: 'The deposit of a project',
    draft: () => ({
      kind: 'addField',
      entity: entity(DEAL),
      field: {
        label: 'Deposit agreed',
        type: 'money',
        currency: { kind: 'stored', fieldId: field(`${DEAL}_currency`) },
      },
    }),
  },
  {
    name: 'A section is billed up to a percent',
    draft: (authored) => {
      const member = structuredClone(
        CONTRACT_STEPS[at]!.draft(authored),
      ) as unknown as {
        target: { lines: { share: { deposit?: string } } };
      };
      delete member.target.lines.share.deposit;
      return member as never;
    },
  },
  rulesOf('Bill up to', {
    deposit: {
      relationId: relation(`${SECTION}_project`),
      fieldId: field(`${DEAL}_deposit_agreed`),
      currencyFieldId: field(`${DEAL}_currency`),
    },
    upTo: [{ stateId: `${N}state.${SECTION}_done`, percent: '100' }],
  }),
  whenReached(SECTION, 'Finish'),
  ...CONTRACT_STEPS.slice(at + 1),
];
