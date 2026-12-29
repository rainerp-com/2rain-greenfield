/**
 * SETS-1: a design nobody ships, made as a company makes it. A "Wimble" is
 * sold by its "Offers", each at one price; what leaves the stock stands on its
 * "Pieces". A "Quib" is a parts list. No code names any of them.
 */
import {
  ent,
  fld,
  listChange,
  rel,
  structureMember,
} from './structure-fixture.js';

export const NS = 'northstar.app:';
export const ORDER = 'wimble';
/** Customize names a record type's first lines table `<type>_lines`. */
export const OFFERS = `${ORDER}_lines`;
export const PIECES = `${ORDER}_pieces`;
export const QUIB = 'quib';
export const STOCK = `${PIECES}_stock`;
export { ent, fld, rel };

export const orderChange = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Wimble',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: ent(ORDER),
      label: 'Take from',
      target: `${NS}entity.location`,
    },
    {
      kind: 'addLineTable',
      entity: ent(ORDER),
      label: 'Offers',
      fields: [
        { label: 'Words', type: 'text' },
        { label: 'How many', type: 'decimal', scale: 2 },
        { label: 'Price', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLineTable',
      entity: ent(ORDER),
      label: 'Pieces',
      fields: [
        { label: 'Remark', type: 'text' },
        { label: 'Pieces', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: ent(OFFERS),
      label: 'Quib',
      target: ent(QUIB),
    },
    {
      kind: 'addLink',
      entity: ent(OFFERS),
      label: 'Thing',
      target: `${NS}entity.item`,
    },
    {
      kind: 'addLink',
      entity: ent(PIECES),
      label: 'Item',
      target: `${NS}entity.item`,
    },
    {
      kind: 'declareLifecycle',
      entity: ent(ORDER),
      initial: 'Open',
      states: [
        { label: 'Open' },
        { label: 'Agreed', role: 'inProgress' },
        { label: 'Gone', role: 'success' },
        { label: 'Dropped', role: 'blocked' },
      ],
      transitions: [
        { label: 'Agree', from: 'Open', to: 'Agreed' },
        { label: 'Finish', from: 'Agreed', to: 'Gone' },
        { label: 'Drop', from: 'Agreed', to: 'Dropped' },
      ],
    },
  ],
};

/** The parts list, whose lines can name another one. */
export const quibChange = {
  kind: 'changeSet',
  patches: [
    ...listChange({ label: 'Quib' }).patches,
    {
      kind: 'addField',
      entity: ent(QUIB),
      field: { label: 'Usual', type: 'yesNo' },
    },
    structureMember({ isDefault: fld(`${QUIB}_usual`) }, { label: 'Quib' }),
  ],
};

export const stockChange = (more: Record<string, unknown> = {}) => ({
  kind: 'declareLineStock',
  schemaVersion: 'v6',
  recordType: ent(ORDER),
  lines: rel(`${PIECES}_parent`),
  item: rel(`${PIECES}_item`),
  quantity: fld(`${PIECES}_pieces`),
  location: { on: 'header', link: rel(`${ORDER}_take_from`) },
  take: { when: 'button' },
  costing: 'quantityOnly',
  partReturns: true,
  ...more,
});

/** The one answer this packet adds. */
export const setsChange = (
  by: 'quib' | 'thing' | null,
  lines = rel(`${PIECES}_parent`),
) => ({
  kind: 'extendLifecycle',
  entity: ent(ORDER),
  states: [],
  transitions: [],
  stock: {
    lines,
    sets:
      by === null
        ? null
        : {
            thing: rel(`${OFFERS}_${by}`),
            quantity: fld(`${OFFERS}_how_many`),
          },
  },
});

/** The offers and pieces can still be changed once the record is agreed. */
export const editableChange = {
  kind: 'extendLifecycle',
  entity: ent(ORDER),
  states: [],
  transitions: [],
  editableIn: ['Agreed'],
};
export const holdChange = {
  kind: 'extendLifecycle',
  entity: ent(ORDER),
  states: [],
  transitions: [],
  stock: {
    lines: rel(`${PIECES}_parent`),
    moves: [
      { action: 'Agree', does: 'holds' },
      { action: 'Finish', does: 'releases' },
      { action: 'Drop', does: 'releases' },
    ],
    linesFollow: { held: true, putBack: false, help: false },
  },
};

/** The offers take plain goods from the shelf themselves (`thing`). */
export const shelfChange = stockChange({
  lines: rel(`${OFFERS}_parent`),
  noun: 'goods',
  item: rel(`${OFFERS}_thing`),
  quantity: fld(`${OFFERS}_how_many`),
});
export const SHELF = `${OFFERS}_stock`;
/** What the engine says of whole sets, on a list of the company's own. */
export const WHOLE = 'northstar.stock:source.whole_sets';
export const wholeSetsList = {
  kind: 'saveListView',
  surface: WHOLE,
  listLabel: 'Whole quibs',
  label: 'All',
  columns: ['parts_list_name', 'place', 'whole_sets', 'stops'].map(
    (column) => `northstar.stock:column.${column}`,
  ),
  sort: [],
  filters: [],
};

/**
 * Doors: a "Grumble" is a quote whose lines name quibs too. A button raises a
 * Wimble from it, and a Wimble can be filled from one.
 */
export const GRUMBLE = 'grumble';
export const doorsChange = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Grumble',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Times', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLineTable',
      entity: ent(GRUMBLE),
      label: 'Asks',
      fields: [
        { label: 'Words', type: 'text' },
        { label: 'How many', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: ent(`${GRUMBLE}_lines`),
      label: 'Quib',
      target: ent(QUIB),
    },
    {
      kind: 'addLink',
      entity: ent(GRUMBLE),
      label: 'Take from',
      target: `${NS}entity.location`,
    },
    {
      kind: 'addField',
      entity: ent(ORDER),
      field: { label: 'Times', type: 'decimal', scale: 2 },
    },
    {
      kind: 'addLink',
      entity: ent(ORDER),
      label: 'Grumble',
      target: ent(GRUMBLE),
    },
  ],
};
const asked = [
  { from: 'words', to: 'words' },
  { from: 'how_many', to: 'how_many' },
];
export const doorButtons = [
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make a wimble',
    source: ent(GRUMBLE),
    target: {
      kind: 'create',
      entity: ent(ORDER),
      backLink: rel(`${ORDER}_grumble`),
      header: [
        { from: fld(`${GRUMBLE}_name`), to: fld(`${ORDER}_name`) },
        { from: fld(`${GRUMBLE}_times`), to: fld(`${ORDER}_times`) },
        { from: rel(`${GRUMBLE}_take_from`), to: rel(`${ORDER}_take_from`) },
      ],
      lines: {
        from: rel(`${GRUMBLE}_lines_parent`),
        to: rel(`${OFFERS}_parent`),
        map: [
          ...asked.map(({ from, to }) => ({
            from: fld(`${GRUMBLE}_lines_${from}`),
            to: fld(`${OFFERS}_${to}`),
          })),
          { from: rel(`${GRUMBLE}_lines_quib`), to: rel(`${OFFERS}_quib`) },
        ],
      },
      repeat: 'eachPress',
    },
  },
  {
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: ent(ORDER),
    lines: rel(`${OFFERS}_parent`),
    sourceLink: rel(`${ORDER}_grumble`),
    sourceLines: rel(`${GRUMBLE}_lines_parent`),
    quantity: fld(`${ORDER}_times`),
    map: [
      ...asked.map(({ from, to }) => ({
        from: fld(`${GRUMBLE}_lines_${from}`),
        to: fld(`${OFFERS}_${to}`),
        scaled: false,
      })),
      {
        from: fld(`${GRUMBLE}_lines_line_number`),
        to: fld(`${OFFERS}_line_number`),
        scaled: false,
      },
      {
        from: rel(`${GRUMBLE}_lines_quib`),
        to: rel(`${OFFERS}_quib`),
        scaled: false,
      },
    ],
    states: [`${NS}state.custom_${ORDER}_open`],
  },
];
