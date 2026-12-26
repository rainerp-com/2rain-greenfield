/**
 * RECORD-FOLLOWS-1 beside SEVERAL-UNITS-1 (BATCH-274): each unit of an order
 * has one collection for the day it stops, made by a button on its line and
 * called off with it. Drafts only, no database (trade words: rule 17).
 */
import { N, entity, field, relation } from './proof-names.js';
import { UNIT } from './several-units-steps.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const COLLECTION = 'custom_collections';
const action = (name: string) => `${N}operation.${COLLECTION}_action_${name}`;

export const collectionSteps: readonly Step[] = [
  {
    name: 'A collection of a unit',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(UNIT),
          field: { label: 'Stops on', type: 'date', required: false },
        },
        recordType('Collections', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Day', type: 'date', required: false },
        ]),
        link(entity(COLLECTION), 'Unit', entity(UNIT), false),
      ]),
  },
  {
    name: 'Its stages',
    draft: () => ({
      kind: 'declareLifecycle',
      entity: entity(COLLECTION),
      initial: 'Planned',
      states: [
        { label: 'Planned' },
        { label: 'Under way' },
        { label: 'Not needed' },
      ],
      transitions: [
        { label: 'Leave', from: 'Planned', to: 'Under way' },
        { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
      ],
    }),
  },
  {
    name: 'The button on the unit',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Plan collection',
      source: entity(UNIT),
      target: {
        kind: 'create',
        entity: entity(COLLECTION),
        backLink: relation(`${COLLECTION}_unit`),
        header: [
          { from: field(`${UNIT}_what`), to: field(`${COLLECTION}_name`) },
          { from: field(`${UNIT}_stops_on`), to: field(`${COLLECTION}_day`) },
        ],
        repeat: 'once',
      },
    }),
  },
  {
    name: 'A collection follows its unit',
    draft: () => ({
      kind: 'declareFollower',
      entity: entity(UNIT),
      madeBy: `${N}operation.${UNIT}_collections_generate`,
      dateFrom: field(`${UNIT}_stops_on`),
      dateTo: field(`${COLLECTION}_day`),
      callOff: [action('call_off')],
    }),
  },
];
