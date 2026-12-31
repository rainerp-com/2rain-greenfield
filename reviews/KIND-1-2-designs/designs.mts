/** Designs of READ-KIND-1-2. Every name is invented; each side of a pair has type
 * names of its own, so that all of them stand in one application. */
import type { Row } from '../../test/helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  lines,
  link,
  relation,
  role,
  stages,
  type,
} from '../../test/helpers/config-made-up.js';

const V6 = { schemaVersion: 'v6' } as const;
const must = (is: boolean) => (is ? { required: true } : {});
const number = (label: string, is = false): Row => ({
  ...{ label, type: 'decimal', precision: 12, scale: 2, ...must(is) },
});
const starts = (on: string, what: string, from: string, more: Row = {}) => ({
  ...{ kind: 'declareStartingValue', entity: entity(on) },
  ...{ fieldId: what, from, ...more },
});
/** "Fill lines" of `on` from the lines of its link `over`. */
const fills = (
  on: string,
  from: string,
  over: string,
  fields: readonly (readonly [string, boolean])[],
  links: readonly string[],
): Row => ({
  ...{ kind: 'declareLineFill', ...V6, recordType: entity(on) },
  lines: relation(`${on}_lines_parent`),
  sourceLink: relation(`${on}_${over}`),
  sourceLines: relation(`${from}_lines_parent`),
  quantity: field(`${on}_how_many`),
  map: [
    ...[['line_number', false] as const, ...fields].map(([one, scaled]) => ({
      from: field(`${from}_lines_${one}`),
      to: field(`${on}_lines_${one}`),
      scaled,
    })),
    ...links.map((one) => ({
      from: relation(`${from}_lines_${one}`),
      to: relation(`${on}_lines_${one}`),
      scaled: false,
    })),
  ],
  ...{ states: [id(`state.custom_${on}_planned`)], mode: 'append' },
  offset: field(`${on}_lines_line_number`),
});
const words = { label: 'Note', type: 'text' };

/** 1. A FILLED LINE. A hamper is woven after a pattern. Its price is its own cost
 * and a quarter more; the cost is copied, and where the pattern has none it is
 * that of the reed. */
const hamper = (n: string, right: boolean) => [
  type(`${n} reed`, [number('Cost', right)]),
  type(`${n} pattern`),
  lines(`${n}_pattern`, 'Weaves', [
    words,
    number('Rods', true),
    number('Cost'),
  ]),
  link(`${n}_pattern_lines`, 'Reed', `${n}_reed`, true),
  type(`${n} hamper`, [number('How many', true)]),
  lines(`${n}_hamper`, 'Weaves', [
    ...[words, number('Rods', true), number('Cost'), number('Price', true)],
  ]),
  link(`${n}_hamper_lines`, 'Reed', `${n}_reed`, true),
  link(`${n}_hamper`, 'Pattern', `${n}_pattern`, true),
  stages(`${n}_hamper`, ['Planned', 'Woven', 'Weave']),
  starts(
    `${n}_hamper_lines`,
    field(`${n}_hamper_lines_cost`),
    `${relation(`${n}_hamper_lines_reed`)} ${field(`${n}_reed_cost`)}`,
  ),
  starts(
    `${n}_hamper_lines`,
    field(`${n}_hamper_lines_price`),
    `this ${field(`${n}_hamper_lines_cost`)}`,
    { percent: '25' },
  ),
  fills(
    `${n}_hamper`,
    `${n}_pattern`,
    'pattern',
    [
      ['rods', true],
      ['cost', false],
    ],
    ['reed'],
  ),
];

/** 2. A BUTTON. A potter's order makes a firing. The firing must have a shelf: the
 * one of the order, or the one of the room in which its kiln stands. */
const firing = (n: string, right: boolean) => [
  type(`${n} shelf`),
  type(`${n} room`),
  link(`${n}_room`, 'Shelf', `${n}_shelf`, right),
  type(`${n} kiln`),
  link(`${n}_kiln`, 'Room', `${n}_room`, true),
  type(`${n} order`),
  link(`${n}_order`, 'Kiln', `${n}_kiln`, true),
  link(`${n}_order`, 'Shelf', `${n}_shelf`, right),
  type(`${n} firing`),
  link(`${n}_firing`, 'Kiln', `${n}_kiln`, true),
  link(`${n}_firing`, 'Shelf', `${n}_shelf`, true),
  link(`${n}_firing`, 'Order', `${n}_order`),
  starts(
    `${n}_firing`,
    relation(`${n}_firing_shelf`),
    [`${n}_firing_kiln`, `${n}_kiln_room`, `${n}_room_shelf`]
      .map(relation)
      .join(' '),
  ),
  {
    ...{ kind: 'declareDocumentGeneration', ...V6, label: 'Fire it' },
    source: entity(`${n}_order`),
    target: {
      ...{ kind: 'create', entity: entity(`${n}_firing`), repeat: 'once' },
      backLink: relation(`${n}_firing_order`),
      header: [
        { from: field(`${n}_order_name`), to: field(`${n}_firing_name`) },
        ...['kiln', 'shelf'].map((one) => ({
          from: relation(`${n}_order_${one}`),
          to: relation(`${n}_firing_${one}`),
        })),
      ],
    },
  },
];

/** 3. A CHANGED LINK. A lodger moves to another house. Right: the rent that must be
 * there starts as that of the house, which may have none. Wrong: what a parcel
 * costs is what its supplier asks, and two may ask the same. */
const lodger = () => [
  type('House', [number('Rent')]),
  type('Lodger', [number('Rent', true)]),
  link('lodger', 'House', 'house', true),
  starts(
    'lodger',
    field('lodger_rent'),
    `${relation('lodger_house')} ${field('house_rent')}`,
  ),
  {
    ...{ kind: 'declareLinkLater', entity: entity('lodger'), change: 'yes' },
    links: [relation('lodger_house')],
  },
];
const builtIn = (owner: string, label: string, target: string) => ({
  ...{ kind: 'addLink', entity: entity(owner), label, required: true },
  target: id(`entity.${target}`),
});
const parcel = () => [
  type('Parcel', [
    { label: 'Currency', type: 'currency', required: true },
    number('Pieces', true),
    { label: 'Price', type: 'decimal', precision: 18, scale: 6 },
  ]),
  builtIn('parcel', 'Goods', 'item'),
  builtIn('parcel', 'Seller', 'party'),
  {
    ...{ kind: 'addDerivedValue', ...V6, entity: entity('parcel') },
    value: { kind: 'createOnly', fieldId: field('parcel_currency') },
  },
  starts(
    'parcel',
    field('parcel_price'),
    `supplierPrices ${relation('parcel_goods')}`,
    {
      quantityField: field('parcel_pieces'),
      ...{ whose: relation('parcel_seller'), day: 'today' },
    },
  ),
  {
    ...{ kind: 'declareLinkLater', entity: entity('parcel'), change: 'yes' },
    links: [relation('parcel_seller')],
  },
];

/** 4. For the page alone. A crate gets the bin that was chosen for its sort before,
 * or else the usual one of the jam; its sort starts as that of the jam. */
const crate = () => [
  type('Bin'),
  type('Sort'),
  type('Jam'),
  link('jam', 'Sort', 'sort', true),
  link('jam', 'Usual bin', 'bin'),
  type('Menu'),
  lines('menu', 'Jars', [words, number('Jars', true)]),
  link('menu_lines', 'Jam', 'jam', true),
  type('Crate', [number('How many', true)]),
  lines('crate', 'Jars', [words, number('Jars', true)]),
  link('crate_lines', 'Jam', 'jam', true),
  link('crate_lines', 'Sort', 'sort'),
  link('crate_lines', 'Bin', 'bin', true),
  link('crate', 'Menu', 'menu', true),
  stages('crate', ['Planned', 'Packed', 'Pack']),
  starts(
    'crate_lines',
    relation('crate_lines_sort'),
    `${relation('crate_lines_jam')} ${relation('jam_sort')}`,
  ),
  starts('crate_lines', relation('crate_lines_bin'), 'chosenBefore', {
    same: [relation('crate_lines_sort')],
    otherwise: `${relation('crate_lines_jam')} ${relation('jam_usual_bin')}`,
  }),
  fills('crate', 'menu', 'menu', [['jars', true]], ['jam']),
];

/** 5. The page again: a price straight from the tile, for a hundred lines, and for
 * somebody from whom the price of a tile is hidden. */
const roof = () => [
  type('Tile', [number('Price')]),
  type('Sketch'),
  lines('sketch', 'Tiles', [words, number('Pieces', true)]),
  link('sketch_lines', 'Tile', 'tile', true),
  type('Roof', [number('How many', true)]),
  lines('roof', 'Tiles', [
    words,
    number('Pieces', true),
    number('Price', true),
  ]),
  link('roof_lines', 'Tile', 'tile', true),
  link('roof', 'Sketch', 'sketch', true),
  stages('roof', ['Planned', 'Laid', 'Lay']),
  starts(
    'roof_lines',
    field('roof_lines_price'),
    `${relation('roof_lines_tile')} ${field('tile_price')}`,
  ),
  fills('roof', 'sketch', 'sketch', [['pieces', true]], ['tile']),
  role('slater', 'Slater', [
    ...['tile', 'sketch', 'sketch_lines', 'roof', 'roof_lines'].map(
      (one) => `${one}_read`,
    ),
    ...['roof_create', 'roof_update'],
    ...['roof_lines_create', 'roof_lines_update'],
  ]),
  {
    ...{ kind: 'declareRoleReads', roleKey: 'slater', entity: entity('tile') },
    hiddenFields: [field('tile_price')],
  },
];

export interface Design {
  readonly key: string;
  readonly asks: readonly string[];
  readonly patches: () => readonly unknown[];
}
export const DESIGNS: readonly Design[] = [
  { key: '1 right', asks: ['ivy_hamper'], patches: () => hamper('ivy', true) },
  { key: '1 wrong', asks: ['oak_hamper'], patches: () => hamper('oak', false) },
  { key: '2 right', asks: ['elm_order'], patches: () => firing('elm', true) },
  { key: '2 wrong', asks: ['ash_order'], patches: () => firing('ash', false) },
  { key: '3 right', asks: ['lodger'], patches: lodger },
  { key: '3 wrong', asks: ['parcel'], patches: parcel },
  { key: '4 page', asks: ['crate'], patches: crate },
  { key: '5 page', asks: ['roof'], patches: roof },
];
