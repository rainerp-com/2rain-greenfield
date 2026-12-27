/**
 * STAGE-BILLS-1: the repair shop of `stage-bills-steps.ts` with the rules that
 * read what a job is worth: a credit limit of its customer, and an action that
 * waits until everything taken is billed. And the same shop with sales tax.
 */
import assert from 'node:assert/strict';

import { documentTaxLineMakers } from '../../packages/customization/src/apply/document-tax.js';
import {
  draftReadyStages,
  readyButtons,
} from '../../packages/customization/src/ready-to-bill-draft.js';
import { doesOn } from './lost-unit-design.js';
import { BILL, CREDIT, JOB, PART_LINE } from './proof-jobs.js';
import { entity, field, N, relation } from './proof-names.js';
import { COST } from './proof2-repair-stock-steps.js';
import { rulesOf, SHOP } from './stage-bills-steps.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const VISIT = 'custom_visits';
export const INSPECTION = 'custom_inspections';
export const AFTER_INSPECTION = `${N}option.${PART_LINE}_billed_after_the_inspection`;
export const OUR_OWN = `${N}option.${PART_LINE}_billed_our_own`;
const waits = (action: string, requires: object): Step => ({
  name: `${action} waits`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(JOB),
    action,
    requires,
  }),
});
const LIMIT = waits('Open', {
  kind: 'creditLimit',
  customer: relation(`${JOB}_customer`),
  limit: field('party_credit_limit'),
  amount: {
    field: field(`${COST}_sold_at`),
    lines: relation(`${COST}_parent`),
  },
  agreed: ['Open', 'Completed'],
});
const onVisit = doesOn(entity(VISIT));
export const LIMIT_STEPS: readonly Step[] = [
  ...SHOP,
  {
    name: 'A completed job is filed',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [{ label: 'Filed', role: 'success' }],
      transitions: [{ label: 'File', from: 'Completed', to: 'Filed' }],
    }),
  },
  waits('File', { kind: 'partsBilled' }),
  LIMIT,
  {
    name: 'A job is inspected, and a part may wait for it',
    draft: () =>
      set([
        recordType('Inspections', [
          { label: 'Name', type: 'text', required: true },
        ]),
        link(entity(JOB), 'Inspection', entity(INSPECTION), false),
        {
          kind: 'declareLifecycle',
          entity: entity(INSPECTION),
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
          transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
        },
        {
          kind: 'addField',
          entity: entity(PART_LINE),
          field: {
            label: 'Billed',
            type: 'choice',
            options: ['Ordinary', 'After the inspection', 'Our own'],
          },
        },
      ]),
  },
  rulesOf('Bill what was taken', {
    marks: {
      fieldId: field(`${PART_LINE}_billed`),
      never: [OUR_OWN],
      waits: [
        {
          optionId: AFTER_INSPECTION,
          until: {
            kind: 'linked',
            relationId: relation(`${JOB}_inspection`),
            stateIds: [`${N}state.${INSPECTION}_done`],
          },
        },
      ],
    },
  }),
  {
    name: 'A visit belongs to a job',
    draft: () =>
      set([
        recordType('Visits', [{ label: 'Name', type: 'text', required: true }]),
        link(entity(VISIT), 'Job', entity(JOB)),
        {
          kind: 'declareLifecycle',
          entity: entity(VISIT),
          initial: 'Planned',
          states: [{ label: 'Planned' }, { label: 'Done', role: 'success' }],
          transitions: [
            { label: 'Finish visit', from: 'Planned', to: 'Done' },
            { label: 'Undo finish visit', from: 'Done', to: 'Planned' },
          ],
        },
      ]),
  },
  onVisit('Finish visit', 'Bill costs'),
  onVisit('Undo finish visit', 'Take back Finish visit'),
  {
    name: 'A closed job is ready to bill',
    draft: (authored) => {
      const buttons = readyButtons(authored);
      const button = buttons.find(
        ({ label }) => label === 'Bill what was taken',
      )!;
      return draftReadyStages(buttons, {
        button: button.button,
        states: [`${N}state.${JOB}_closed`],
      });
    },
  },
];
export const TAX_STEPS: readonly Step[] = [
  ...SHOP,
  {
    name: 'Sales tax on job invoices and credit notes',
    draft: (authored) => {
      const makers = documentTaxLineMakers(authored, entity(BILL));
      const costs = makers.find(({ label }) => /Bill costs/u.test(label));
      assert.ok(costs, makers.map(({ label }) => label).join(' | '));
      return set([
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(BILL),
          lineCodes: [{ maker: costs.maker, code: 'ZERO' }],
        },
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(CREDIT),
        },
      ]);
    },
  },
];
