/**
 * An order as a company makes it in Customize: a number, a stage, lines, and a
 * price that starts from the price lists. No code knows it. For the proofs of
 * what an app of the company may do on one (DOOR-2).
 */
// Said here, not imported: a unit test reads this file, and the door's own world
// starts a database.
const NS = 'northstar.app:';

export const ORDER = 'custom_loom_order';
export const ORDER_LINE = `${ORDER}_lines`;
export const orderField = (name: string) => `${NS}field.${ORDER}_${name}`;
export const lineField = (name: string) => `${NS}field.${ORDER_LINE}_${name}`;
export const CUSTOMER = `${NS}relation.${ORDER}_customer`;
export const ITEM = `${NS}relation.${ORDER_LINE}_item`;
export const PARENT = `${NS}relation.${ORDER_LINE}_parent`;
const entity = (name: string) => `${NS}entity.${name}`;

export const LOOM_ORDERS = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Loom order',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Mark', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Order date', type: 'date' },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(ORDER),
      target: entity('party'),
      label: 'Customer',
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: entity(ORDER),
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Ended' }],
      transitions: [{ label: 'End', from: 'Open', to: 'Ended' }],
    },
    {
      kind: 'addLineTable',
      entity: entity(ORDER),
      label: 'Lines',
      fields: [
        { label: 'What', type: 'text' },
        { label: 'Quantity', type: 'decimal', scale: 2 },
        {
          label: 'Price',
          type: 'money',
          currency: { kind: 'stored', fieldId: orderField('currency') },
        },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(ORDER_LINE),
      target: entity('item'),
      label: 'Item',
      required: false,
    },
    {
      kind: 'declareNumbering',
      entity: entity(ORDER),
      label: 'Number',
      prefix: 'LO',
      start: '1',
    },
    {
      kind: 'declareStartingValue',
      entity: entity(ORDER_LINE),
      fieldId: lineField('price'),
      from: `priceLists ${ITEM}`,
      quantityField: lineField('quantity'),
      whose: CUSTOMER,
      day: orderField('order_date'),
    },
  ],
};
