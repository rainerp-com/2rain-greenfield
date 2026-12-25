/**
 * BILLED-STANDS-1: one company with two kinds of work, every change drafted by
 * a function Customize's own forms call. "Projects" are agreed in sections and
 * billed in shares (`proof2-make-contract.ts`). "Repairs" are billed by what
 * was done: other costs and clocked time, and, where a price was agreed, that
 * price up to a percent. Both are words of a test only.
 */
import assert from 'node:assert/strict';

import { deriveGenerationIds } from '../../packages/customization/src/document-generation.js';
import {
  draftLineBilling,
  draftSettlement,
  draftTimeBilling,
  lineBillingKey,
  lineBillingTargets,
  shareBillingTargets,
  timeBillingTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { N, entity, field, relation } from './proof-names.js';
import { BILL, CONTRACT_STEPS } from './proof2-make-contract.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const REPAIR = 'custom_repairs';
export const COSTS = `${REPAIR}_lines`;
export const AGREED = `${REPAIR}_agreed_price`;
export const LOANER = 'custom_loaners';
export const CREDIT = 'custom_credit_notes';

const stored = { kind: 'stored', fieldLabel: 'Currency' };
const list = (label: string, amount: string) => ({
  kind: 'addLineTable',
  entity: entity(REPAIR),
  label,
  fields: [
    { label: 'Work', type: 'text', required: true },
    { label: amount, type: 'money', currency: stored, required: true },
  ],
});
const billedIn = ['open', 'completed'].map(
  (one) => `${N}state.${REPAIR}_${one}`,
);
type Authored = Parameters<Step['draft']>[0];
type Member = ReturnType<typeof draftLineBilling>['member'];
/** Its IDs are given beside the buttons that are there, as Save gives them. */
const beside = (authored: Authored, member: Member) => {
  const taken = new Set(
    (authored.operations as { operationId: string }[]).map(
      ({ operationId }) => operationId,
    ),
  );
  return {
    ...member,
    ids: deriveGenerationIds(member as never, (id) => taken.has(id)),
  };
};

export const PHASE = 'custom_phases';
export const PHASE_PRICE = `${PHASE}_lines`;
/** Review round 2: a design whose owner marked no stage. Nothing says that
 * Closed ends the work, or that New takes it back: both are only told of. */
const UNMARKED_STEPS: readonly Step[] = [
  {
    name: 'Phases, without a mark',
    draft: () =>
      set([
        recordType('Phases', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(entity(PHASE), 'Customer', entity('party')),
        {
          kind: 'addLineTable',
          entity: entity(PHASE),
          label: 'Prices',
          fields: [
            { label: 'Work', type: 'text', required: true },
            {
              label: 'Agreed',
              type: 'money',
              currency: stored,
              required: true,
            },
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: entity(PHASE),
          initial: 'New',
          states: [{ label: 'New' }, { label: 'Work' }, { label: 'Closed' }],
          transitions: [
            { label: 'Start', from: 'New', to: 'Work' },
            { label: 'Close', from: 'Work', to: 'Closed' },
            { label: 'Open again', from: 'Closed', to: 'Work' },
            { label: 'Back to quote', from: 'Closed', to: 'New' },
          ],
        },
      ]),
  },
  {
    name: 'The price of a phase is billed up to a percent',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(PHASE) &&
          one.document === entity(BILL) &&
          one.amount === field(`${PHASE_PRICE}_agreed`),
      );
      assert.equal(offers.length, 1, 'one way to bill a phase');
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill phase',
        {},
        undefined,
        [`${N}state.${PHASE}_work`],
      ).member;
    },
  },
];

export const REPAIR_STEPS: readonly Step[] = [
  {
    name: 'Repairs',
    draft: () =>
      set([
        recordType('Repairs', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
          { label: 'Hour price', type: 'money', currency: stored },
        ]),
        link(entity(REPAIR), 'Customer', entity('party')),
        recordType('Loaners', [
          { label: 'Name', type: 'text', required: true },
        ]),
        link(entity(REPAIR), 'Loaner', entity(LOANER), false),
        {
          kind: 'declareLifecycle',
          entity: entity(LOANER),
          initial: 'Out',
          states: [
            { label: 'Out' },
            { label: 'Back', role: 'success' },
            { label: 'Retired', role: 'blocked' },
          ],
          transitions: [
            { label: 'Give back', from: 'Out', to: 'Back' },
            { label: 'Lend', from: 'Back', to: 'Out' },
            { label: 'Retire', from: 'Back', to: 'Retired', cancels: true },
          ],
        },
        list('Costs', 'Sold at'),
        list('Agreed price', 'Agreed'),
        {
          kind: 'declareLifecycle',
          entity: entity(REPAIR),
          initial: 'Draft',
          states: [
            { label: 'Draft' },
            { label: 'Open', role: 'inProgress' },
            { label: 'Completed', role: 'success' },
            { label: 'Closed', role: 'success' },
            { label: 'Cancelled', role: 'blocked' },
          ],
          transitions: [
            { label: 'Open', from: 'Draft', to: 'Open' },
            { label: 'Back to draft', from: 'Open', to: 'Draft' },
            { label: 'Complete', from: 'Open', to: 'Completed' },
            { label: 'Reopen', from: 'Completed', to: 'Open' },
            { label: 'Close', from: 'Completed', to: 'Closed' },
            {
              label: 'Close and take back',
              from: 'Completed',
              to: 'Closed',
            },
            { label: 'Open again', from: 'Closed', to: 'Completed' },
            { label: 'Cancel', from: 'Open', to: 'Cancelled', cancels: true },
          ],
        },
        {
          kind: 'extendLifecycle',
          entity: entity(REPAIR),
          states: [],
          transitions: [],
          editableIn: ['Draft', 'Open'],
        },
      ]),
  },
  {
    name: 'One way to close also takes the loaner back',
    draft: () => ({
      kind: 'addLinkedStep',
      entity: entity(REPAIR),
      action: 'Close and take back',
      link: relation(`${REPAIR}_loaner`),
      operation: `${N}operation.${LOANER}_action_give_back`,
    }),
  },
  {
    name: 'People clock in on a repair',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: entity(REPAIR) }),
  },
  {
    name: 'Costs are billed whole',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (one) =>
          one.source === entity(REPAIR) &&
          one.document === entity(BILL) &&
          one.amount === field(`${COSTS}_sold_at`),
      );
      assert.equal(offers.length, 1, 'one way to bill the costs');
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill costs',
        {},
        undefined,
        billedIn,
      ).member;
    },
  },
  {
    name: 'An agreed price is billed up to a percent',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(REPAIR) &&
          one.document === entity(BILL) &&
          one.amount === field(`${AGREED}_agreed`),
      );
      assert.equal(offers.length, 1, 'one way to bill the agreed price');
      return beside(
        authored,
        draftLineBilling(
          offers,
          lineBillingKey(offers[0]!),
          'Bill agreed price',
          {},
          undefined,
          billedIn,
        ).member,
      );
    },
  },
  {
    name: 'Time is billed at the price of the repair',
    draft: (authored) => {
      const offers = timeBillingTargets(authored);
      const offer = offers.find(
        ({ mapping, rates }) =>
          mapping.startsWith(`["${entity(REPAIR)}","${entity(BILL)}"`) &&
          rates.some(({ label }) => /Hour price/u.test(label)),
      );
      assert.ok(offer, JSON.stringify(offers));
      return draftTimeBilling([offer], 'Bill time', {
        mapping: offer.mapping,
        rate: offer.rates.find(({ label }) => /Hour price/u.test(label))!.id,
        rounding: 'exact',
        detail: 'entry',
      } as never);
    },
  },
  {
    name: 'Credit notes, line by line',
    draft: (authored) =>
      draftSettlement(authored, 'Credit notes', {
        target: entity(BILL),
        applicationLabel: 'Credit uses',
        prefix: 'CN',
        creditRole: CREDIT_INVOICE_LINES,
      }),
  },
  ...UNMARKED_STEPS,
];
const guard = (type: string, action: string, requires: object): Step => ({
  name: `${type} ${action} waits`,
  draft: () => ({ kind: 'guardMove', entity: entity(type), action, requires }),
});
export const FITTING = 'custom_fittings';
export const FITTED = `${FITTING}_lines`;
export const PERMIT = 'custom_permits';
export const OUTSIDE = 'custom_outside_bill';
/**
 * Review round 1: what ordinary designs share. A loaner is lent again, or
 * retired, once every repair it was lent for is closed, or there is none. A
 * fitting begins once its permits are Released, the one stage its rule names;
 * its button names no stages.
 */
export const FREE_STEPS: readonly Step[] = [
  ...CONTRACT_STEPS.filter(({ name }) => name === 'Bills'),
  ...REPAIR_STEPS,
  ...['Lend', 'Retire'].map((action) =>
    guard(LOANER, action, {
      kind: 'linkedHereIn',
      link: relation(`${REPAIR}_loaner`),
      states: ['Closed'],
      whenNone: 'allow',
    }),
  ),
  {
    name: 'Fittings and their permits',
    draft: () =>
      set([
        recordType('Fittings', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(entity(FITTING), 'Customer', entity('party')),
        {
          kind: 'addLineTable',
          entity: entity(FITTING),
          label: 'Parts',
          fields: [
            { label: 'Work', type: 'text', required: true },
            {
              label: 'Sold at',
              type: 'money',
              currency: stored,
              required: true,
            },
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: entity(FITTING),
          initial: 'New',
          states: [
            { label: 'New' },
            { label: 'In work', role: 'inProgress' },
            { label: 'Cancelled', role: 'blocked' },
          ],
          transitions: [
            { label: 'Begin', from: 'New', to: 'In work' },
            {
              label: 'Cancel',
              from: 'In work',
              to: 'Cancelled',
              cancels: true,
            },
          ],
        },
        recordType('Permits', [
          { label: 'Name', type: 'text', required: true },
        ]),
        link(entity(PERMIT), 'Fitting', entity(FITTING), false),
        {
          kind: 'declareLifecycle',
          entity: entity(PERMIT),
          initial: 'New',
          states: [
            { label: 'New' },
            { label: 'Released', role: 'inProgress' },
            { label: 'Done', role: 'success' },
            { label: 'Cancelled', role: 'blocked' },
          ],
          transitions: [
            { label: 'Release', from: 'New', to: 'Released' },
            { label: 'Finish', from: 'Released', to: 'Done' },
            {
              label: 'Call off',
              from: 'Released',
              to: 'Cancelled',
              cancels: true,
            },
            { label: 'Annul', from: 'Done', to: 'Cancelled', cancels: true },
          ],
        },
      ]),
  },
  guard(FITTING, 'Begin', {
    kind: 'linkedHereIn',
    link: relation(`${PERMIT}_fitting`),
    states: ['Released'],
  }),
  {
    name: 'A fitting is billed by a button that names no stages',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (one) =>
          one.source === entity(FITTING) && one.document === entity(BILL),
      );
      assert.equal(offers.length, 1, 'one way to bill a fitting');
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill parts',
        {},
      ).member;
    },
  },
  {
    name: 'Bills of suppliers',
    draft: () =>
      set(
        openDocument(
          entity(OUTSIDE),
          'Outside bill',
          entity('party'),
          'OB',
          'debit',
          'payable',
        ) as unknown as unknown[],
      ),
  },
];
/** Without deposits, papers and tasks, which nothing here asks for. */
export const STANDS_STEPS: readonly Step[] = [
  ...CONTRACT_STEPS.filter(
    ({ name }) => !/Deposits held|quote on paper|custom_deposits/u.test(name),
  ),
  ...REPAIR_STEPS,
];
