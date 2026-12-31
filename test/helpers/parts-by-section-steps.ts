/**
 * PARTS-BY-SECTION-1: the workshop of PROOF-2 whose work orders and sections
 * belong to a project, and whose part lines name a section, as changes of
 * Customize. Apart from the world they run in, so that a unit test reads the
 * design without a database.
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  draftLinkedDocument,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { declareCostPlanChoice } from './parts-by-section-choice.js';
import { BUILD_STEPS, JOB, PART, SECTION, TYPES } from './proof2-make-build.js';
import { entity, field, N, relation } from './proof-names.js';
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

export const RECIPE = 'custom_recipes';
/** KIND-1-CURE-2: a work order gets its parts from a recipe, which names no
 * section, and what a part is charged at stands on its section. */
export const RECIPE_STEPS: readonly Step[] = [
  ...SECTION_STEPS,
  {
    name: 'Recipes with parts, and what a section charges',
    draft: () =>
      set([
        recordType('Recipes', [
          { label: 'Name', type: 'text', required: true },
        ]),
        {
          kind: 'addLineTable',
          entity: entity(RECIPE),
          label: 'Pieces',
          fields: [
            { label: 'Note', type: 'text', required: true },
            { label: 'Needed', type: 'decimal', scale: 2, required: true },
          ],
        },
        link(entity(`${RECIPE}_lines`), 'Product', entity('item'), true),
        link(entity(JOB), 'Recipe', entity(RECIPE), false),
        {
          kind: 'addField',
          entity: entity(SECTION),
          field: {
            ...{ label: 'Charge', type: 'money' },
            currency: { kind: 'fixed', code: 'CAD' },
          },
        },
      ]),
  },
  {
    name: 'The currency of a work order stays',
    draft: () => ({
      ...{ kind: 'addDerivedValue', schemaVersion: 'v6', entity: entity(JOB) },
      value: { kind: 'createOnly', fieldId: field(`${JOB}_currency`) },
    }),
  },
  {
    name: 'A part is charged as its section says',
    draft: () => ({
      ...{ kind: 'declareStartingValue', entity: entity(PART) },
      fieldId: field(`${PART}_charge`),
      from: `${relation(`${PART}_for_section`)} ${field(`${SECTION}_charge`)}`,
    }),
  },
  {
    name: 'The parts of a work order from its recipe',
    draft: () => ({
      ...{ kind: 'declareLineFill', schemaVersion: 'v6' },
      recordType: entity(JOB),
      lines: relation(`${PART}_parent`),
      sourceLink: relation(`${JOB}_recipe`),
      sourceLines: relation(`${RECIPE}_lines_parent`),
      quantity: field(`${JOB}_how_many`),
      map: [
        ...(
          [
            ['line_number', 'line_number', false],
            ['note', 'description', false],
            ['needed', 'needed', true],
          ] as const
        ).map(([from, to, scaled]) => ({
          from: field(`${RECIPE}_lines_${from}`),
          to: field(`${PART}_${to}`),
          scaled,
        })),
        {
          from: relation(`${RECIPE}_lines_product`),
          to: relation(`${PART}_product`),
          scaled: false,
        },
      ],
      ...{ states: [`${N}state.${JOB}_draft`], mode: 'append' },
    }),
  },
];

export const SITE = 'custom_sites';
export const ZONE = 'custom_zones';
export const PLACE = 'custom_places';
const takesParts = (label: string): Step => ({
  name: label,
  draft: (authored) => {
    const change = draftLinkedDocument(
      authored,
      entity('location'),
      label,
      'exactDecimal',
      {
        linesLabel: 'Parts',
        valueLabel: 'Needed',
        headerReference: { target: entity('party'), label: 'Customer' },
        reference: { target: entity('item'), label: 'Product' },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
      } as never,
    );
    assert.ok(change, label);
    return change;
  },
});
const named = (label: string) =>
  recordType(label, [{ label: 'Name', type: 'text', required: true }]);
const countsFor = (type: string): Step => ({
  name: `The parts of ${type} count for what a line names`,
  draft: (authored) => declareCostPlanChoice(authored, entity(type)),
});
/** C2 (a): a site takes parts on lines of its own and on its work orders, both
 * for its zones. */
export const OWN_AND_BELOW_STEPS: readonly Step[] = [
  ...BUILD_STEPS,
  takesParts('Sites'),
  {
    name: 'Zones of a site, and what each line is for',
    draft: () =>
      set([
        named('Zones'),
        link(entity(ZONE), 'Site', entity(SITE), false),
        link(entity(JOB), 'Site', entity(SITE), false),
        link(entity(PART), 'For zone', entity(ZONE), false),
        link(entity(`${SITE}_lines`), 'For zone', entity(ZONE), false),
      ]),
  },
  countsFor(JOB),
  countsFor(SITE),
];
/** C2 (b): a zone is named by the lines of work orders, and takes parts on
 * lines of its own for its places. */
export const NAMED_AND_NAMING_STEPS: readonly Step[] = [
  ...BUILD_STEPS,
  takesParts('Zones'),
  {
    name: 'Places of a zone, and what each line is for',
    draft: () =>
      set([
        named('Sites'),
        named('Places'),
        link(entity(ZONE), 'Site', entity(SITE), false),
        link(entity(JOB), 'Site', entity(SITE), false),
        link(entity(PLACE), 'Zone', entity(ZONE), false),
        link(entity(PART), 'For zone', entity(ZONE), false),
        link(entity(`${ZONE}_lines`), 'For place', entity(PLACE), false),
      ]),
  },
  countsFor(JOB),
  countsFor(ZONE),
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
        throughLines: true,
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
