/**
 * PICK-2: the buttons that move lines, on made-up types of a storehouse. A crate
 * asks everything that such a button can ask of its records: a stage, a buyer, a
 * colour that both have alike, a rate that its lines read, a size that a new one
 * copies, a weight that it cannot do without, labels that go along, and a total
 * that counts at most six lines. A sack has nothing but its lines.
 */
import { makes, copied, state } from './config-flow.js';
import {
  entity,
  field,
  id,
  lines,
  link,
  relation,
  stages,
  type,
} from './config-made-up.js';

const text = (label: string, required = false) => ({
  ...{ label, type: 'text', required },
});
const decimal = (label: string, required = false) => ({
  ...{ label, type: 'exactDecimal', required },
  ...{ precision: 20, scale: 2 },
});
const moves = (of: string, target: object, gate = {}) => ({
  ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
  ...{ label: `Move ${of}`, source: entity(of), ...gate },
  target: {
    ...{ kind: 'moveLines', lines: relation(`${of}_lines_parent`) },
    ...target,
  },
});
/** The most things that a crate takes, by the total that counts them. */
export const MOST = 6;
export const buttonOf = (of: string) => `${of}_move_${of}_lines_generate`;

export const lineMoveDesign = (): readonly unknown[] => [
  type('Crate', [
    text('Colour'),
    text('Size'),
    text('Word'),
    decimal('Weight', true),
    decimal('Rate'),
  ]),
  {
    ...{ kind: 'addLink', entity: entity('crate'), label: 'Buyer' },
    ...{ target: id('entity.party'), required: false },
  },
  lines('crate', 'Things', [
    text('Thing', true),
    text('Mark'),
    decimal('Price'),
  ]),
  lines('crate', 'Labels', [text('Words', true)]),
  link('crate_labels', 'Thing', 'crate_lines'),
  stages(
    'crate',
    ['Open', 'Shut', 'Shut it'],
    ['Shut', 'Open', 'Open it'],
    ['Open', 'Gone', 'Send off'],
  ),
  {
    ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
    entity: entity('crate_lines'),
    value: {
      ...{ kind: 'derived', fieldId: field('crate_lines_price') },
      expression: {
        ...{ kind: 'path', relationIds: [relation('crate_lines_parent')] },
        fieldId: field('crate_rate'),
      },
    },
  },
  {
    ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
    entity: entity('crate'),
    value: {
      ...{ kind: 'total', label: 'How many', operator: 'count' },
      relationId: relation('crate_lines_parent'),
      maximumLines: MOST,
    },
  },
  // A note of a thing, and one of a label: then that line was worked with.
  ...['lines', 'labels'].flatMap((table) => [
    type(`Note ${table}`),
    link(`note_${table}`, 'Crate', 'crate'),
    makes(
      ...(['crate', `Note ${table}`, `note_${table}`, 'crate'] as const),
      copied(`crate_${table}`, `note_${table}`, [
        [table === 'lines' ? 'thing' : 'words', 'name'],
      ]),
      {
        repeat: 'once',
        perLine: { relation: relation(`crate_${table}_parent`) },
      },
    ),
  ]),
  moves(
    'crate',
    {
      along: [
        {
          lines: relation('crate_labels_parent'),
          by: relation('crate_labels_thing'),
        },
      ],
      ...{ same: [field('crate_colour')], copy: [field('crate_size')] },
    },
    { gate: { states: [state('crate_open')] } },
  ),
  type('Sack', [text('Word')]),
  lines('sack', 'Things', [text('Thing', true)]),
  moves('sack', {}),
];
