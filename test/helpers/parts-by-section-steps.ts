/**
 * PARTS-BY-SECTION-1: the workshop of PROOF-2 whose work orders and sections
 * belong to a project, and whose part lines name a section, as changes of
 * Customize. Apart from the world they run in, so that a unit test reads the
 * design without a database.
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { declareCostPlanChoice } from './parts-by-section-choice.js';
import { BUILD_STEPS, JOB, PART, SECTION, TYPES } from './proof2-make-build.js';
import { entity, relation } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const PROJECT = 'custom_projects';
export const SECTION_STEPS: readonly Step[] = [
  ...BUILD_STEPS,
  {
    name: 'A project holds work orders and sections',
    draft: () =>
      set([
        recordType('Projects', [
          { label: 'Name', type: 'text', required: true },
        ]),
        { kind: 'declareJournalCostObject', entityId: entity(PROJECT) },
        link(entity(JOB), 'Project', entity(PROJECT), false),
        link(entity(SECTION), 'Project', entity(PROJECT), false),
        link(entity(PART), 'For section', entity(SECTION), false),
        link(entity(JOB), 'Main section', entity(SECTION), false),
      ]),
  },
  {
    name: 'The parts of a line count for its section',
    draft: (authored) => declareCostPlanChoice(authored, entity(JOB)),
  },
];

export const SECTION_PRICE = `${SECTION}_lines`;
/** B2: a section has stages and a price of its own, and starts when a work
 * order with a line for it is open, whether or not it has one to itself. */
export const SECTION_BILL_STEPS: readonly Step[] = [
  ...SECTION_STEPS,
  {
    name: 'A section has a customer and a price',
    draft: () =>
      set([
        link(entity(SECTION), 'Customer', entity('party'), false),
        {
          kind: 'addField',
          entity: entity(SECTION),
          field: { label: 'Currency', type: 'currency' },
        },
        {
          kind: 'addLineTable',
          entity: entity(SECTION),
          label: 'Prices',
          fields: [
            { label: 'What', type: 'text', required: true },
            {
              label: 'Agreed',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
          ],
        },
      ]),
  },
  {
    name: 'The stages of a section',
    draft: () => ({
      kind: 'declareLifecycle',
      entity: entity(SECTION),
      initial: 'New',
      states: [{ label: 'New' }, { label: 'In work' }, { label: 'Done' }],
      transitions: [
        { label: 'Start work', from: 'New', to: 'In work' },
        { label: 'Finish', from: 'In work', to: 'Done' },
      ],
    }),
  },
  {
    name: 'It starts when a line for it stands on an open work order',
    draft: () => ({
      kind: 'guardMove',
      entity: entity(SECTION),
      action: 'Start work',
      requires: {
        kind: 'linkedHereIn',
        link: relation(`${PART}_for_section`),
        states: ['Open', 'Closed'],
      },
    }),
  },
  {
    name: 'A section is billed up to a percent',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(SECTION) &&
          one.document === entity(TYPES.invoice) &&
          !one.share?.deposit,
      );
      assert.equal(offers.length, 1, JSON.stringify(offers));
      return draftLineBilling(
        offers,
        lineBillingKey(offers[0]!),
        'Bill section',
      ).member;
    },
  },
];
