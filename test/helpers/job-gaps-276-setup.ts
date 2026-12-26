/**
 * JOB-GAPS-276: a ready-made list with prices and the record it fills, on the
 * Pattern and Sheet of the older fills; and Extras, whose action needs a price,
 * a task and a photo. The words are a test case only (rule 17).
 */
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';
import type { FilledAmount } from '../../packages/canonical-model/src/line-fill.js';
import { fillMember } from './bom-fill-fixture.js';
import { field, id, relation } from './line-fill-fixture.js';

export const PRICE_FROM = field('pattern_lines_price');
export const PRICE_TO = field('sheet_lines_price');
export const PRICE = { from: PRICE_FROM, to: PRICE_TO };

const addField = (entity: string, one: Record<string, unknown>) => ({
  kind: 'addField',
  entity: id('entity', entity),
  field: one,
});
export const money = (label: string, more: Record<string, unknown> = {}) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
  ...more,
});
export const currencies = ['pattern', 'sheet'].map((entity) =>
  addField(entity, { label: 'Currency', type: 'currency' }),
);
/** The currency on both records and a price on both lists. */
export const prices = [
  ...currencies,
  addField('pattern_lines', money('Price')),
  addField('sheet_lines', money('Price')),
];
export const pricedFill = (over: Record<string, unknown> = {}) =>
  fillMember({ amounts: [PRICE], ...over });

export const compiledPrice: FilledAmount = {
  ...PRICE,
  label: 'Price',
  fromCurrency: { kind: 'record', fieldId: field('pattern_currency') },
  toCurrency: { kind: 'record', fieldId: field('sheet_currency') },
};

export const EXTRA = 'custom_extras';
export const EXTRAS = id('entity', 'extras');
export const EXTRA_TASKS = relation('extras_lines_parent');
export const EXTRA_PRICE = field('extras_price');
export const EXTRA_PHOTOS = id('field', 'custom_extras_photos');
export const ASK = id('operation', 'extras_action_ask');
/** The type, its list of tasks, its photos and its actions. */
export const extraPatches = (label: string) => {
  const type = id('entity', label.toLowerCase());
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency' },
        money('Price'),
      ],
    },
    {
      kind: 'addLineTable',
      entity: type,
      label: 'Tasks',
      fields: [{ label: 'Task', type: 'text' }],
    },
    ...documentFieldMembers(type, 'Photos', {
      maxCount: 2,
      accepted: 'images',
    }),
    {
      kind: 'declareLifecycle',
      entity: type,
      initial: 'New',
      states: [{ label: 'New' }, { label: 'Waiting' }, { label: 'In order' }],
      transitions: [
        { label: 'Ask', from: 'New', to: 'Waiting' },
        { label: 'Ask again', from: 'In order', to: 'Waiting' },
        { label: 'In order', from: 'New', to: 'In order' },
      ],
    },
  ];
};
export const extraTypes = {
  kind: 'changeSet',
  patches: extraPatches('Extras'),
};
/** The three rules, on a type of that name. */
export const rulesOn = (label: string) => {
  const local = label.toLowerCase();
  const on = (action: string, requires: Record<string, unknown>) => ({
    kind: 'guardMove',
    entity: id('entity', local),
    action,
    requires,
  });
  return [
    on('Ask', { kind: 'hasLine', lines: relation(`${local}_lines_parent`) }),
    on('Ask', { kind: 'numberGiven', field: field(`${local}_price`) }),
    on('In order', {
      kind: 'filesGiven',
      field: id('field', `custom_${local}_photos`),
    }),
  ] as const;
};
export const [needsTask, needsPrice, needsPhoto] = rulesOn('Extras');
