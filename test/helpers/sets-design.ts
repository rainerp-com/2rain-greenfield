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
