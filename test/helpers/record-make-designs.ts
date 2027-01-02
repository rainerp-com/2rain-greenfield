/**
 * PICK-2: one button for every way that a record can be made from another one,
 * on made-up types. The ways are those of the contract (`MAKE_RECORD`), so a new
 * answer there makes a new button here. Every box that the new record cannot do
 * without may stay empty where it is copied from.
 */
import {
  MAKE_RECORD,
  type RecordMaking,
} from '../../packages/canonical-model/src/record-make-behavior.js';
import type { Row } from './company-rule-fixture.js';
import { copied, makes, moment, option, state } from './config-flow.js';
import {
  choice,
  field,
  id,
  lines,
  link,
  relation,
  stages,
  type,
} from './config-made-up.js';

export type Way = RecordMaking['chosen'];
/** Every combination that can be, from the contract itself. */
export const WAYS: readonly Way[] = MAKE_RECORD.choices
  .reduce<Record<string, string>[]>(
    (all, { id: asked, answers }) =>
      all.flatMap((one) => answers.map((a) => ({ ...one, [asked]: a.id }))),
    [{}],
  )
  .filter(
    (way) =>
      !(MAKE_RECORD.impossible ?? []).some(({ when }) =>
        Object.entries(when).every(([asked, some]) =>
          some.includes(way[asked]!),
        ),
      ),
  )
  // What the program brings along is stamped as it is; a company's own type
  // never is. It is pressed apart (`document-from-source`).
  .filter(({ moment: written }) => written !== 'asItIs');

const decimal = (label: string) => ({
  ...{ label, type: 'exactDecimal', precision: 20, scale: 2 },
});
const text = (label: string, required = false) => ({
  ...{ label, type: 'text', required },
});
const toWare = (owner: string, required: boolean) => ({
  kind: 'addLink',
  entity: id(`entity.custom_${owner}`),
  ...{ label: 'Ware', target: id('entity.item'), required },
});

/** The local names of one way: what is pressed, what is made, what links here. */
export const namesOf = (n: number) => ({
  from: `kiln_${String(n)}`,
  to: `tile_${String(n)}`,
  linked: `clay_${String(n)}`,
});
const label = (local: string) =>
  local.replace('_', ' ').replace(/^./u, (one) => one.toUpperCase());

/** What a record is made from: the boxes that a header copies. */
const boxes = (local: string) => [
  type(label(local), [
    text('Word'),
    text('Note'),
    decimal('Many'),
    choice('Haste', 'Now', 'Soon'),
  ]),
  toWare(local, false),
];
const head = (from: string, to: string) => [
  ...copied(from, to, [
    ['name', 'name'],
    ['word', 'word'],
    ['note', 'note'],
  ]),
  {
    from: relation(`${from}_ware`),
    to: relation(`${to}_ware`),
  },
];
/** What each answer becomes, of those there were when the button was made. */
const order = (from: string, to: string) => [
  {
    from: field(`${from}_haste`),
    to: field(`${to}_order`),
    map: [
      ['now', 'first'],
      ['soon', 'last'],
    ].map(([one, other]) => ({
      from: option(`${from}_haste_${one!}`),
      to: option(`${to}_order_${other!}`),
    })),
  },
];
const rowsOf = (local: string, name = 'Rows') =>
  lines(local, name, [
    text('Part'),
    text('Mark'),
    decimal('Needed'),
    decimal('There'),
  ]);
const list = (from: string, to: string, short: boolean): Row => ({
  from: relation(`${from}_lines_parent`),
  to: relation(`${to}_lines_parent`),
  map: copied(`${from}_lines`, `${to}_lines`, [
    ['part', 'part'],
    ['mark', 'mark'],
  ]),
  ...(short
    ? {
        short: {
          needed: field(`${from}_lines_needed`),
          have: field(`${from}_lines_there`),
          into: field(`${to}_lines_wanted`),
        },
      }
    : {}),
});

/** The button of one way, with the types around it. */
export function wayDesign(way: Way, n: number): readonly unknown[] {
  const { from, to, linked } = namesOf(n);
  const has = way.lines !== 'none';
  const own = way.lines === 'own';
  /** Where its values are copied from. */
  const source =
    way.madeFor === 'linked'
      ? linked
      : way.madeFor === 'line'
        ? `${from}_lines`
        : from;
  const stamped =
    way.moment === 'asTyped' ? { stamp: field(`${to}_made_at`) } : {};
  const target = [
    type(label(to), [
      text('Word', way.madeFor !== 'line'),
      text('Note'),
      choice('Order', 'First', 'Last'),
      ...(way.madeFor === 'line' ? [text('Part', true), text('Mark')] : []),
    ]),
    toWare(to, way.madeFor !== 'line'),
    ...(way.moment === 'asTyped' ? [moment(to, 'Made at', true)] : []),
    ...(has
      ? [
          lines(to, 'Rows', [
            text('Part', !own),
            text('Mark'),
            decimal('Wanted'),
            text('Unit'),
          ]),
          ...(own ? [toWare(`${to}_lines`, false)] : []),
        ]
      : []),
  ];
  const fromLines =
    way.madeFor === 'line' || (way.madeFor === 'record' && has && !own);
  return [
    ...(way.madeFor === 'linked' ? [type(label(from))] : boxes(from)),
    ...(fromLines ? [rowsOf(from)] : []),
    ...(way.madeFor === 'linked'
      ? [
          ...boxes(linked),
          link(linked, 'Kiln', from),
          stages(linked, ['Wet', 'Dry', 'Let it dry']),
          ...(has ? [rowsOf(linked)] : []),
        ]
      : []),
    ...target,
    link(to, 'Of', way.madeFor === 'linked' ? linked : from),
    // The button of the linked one itself: its lines come along.
    ...(way.madeFor === 'linked' && has
      ? [
          makes(linked, 'Make it', to, 'of', head(linked, to), {
            ...{ repeat: 'once', lines: list(linked, to, false) },
            ...stamped,
          }),
        ]
      : []),
    makes(
      from,
      'Make',
      to,
      'of',
      way.madeFor === 'line'
        ? [
            ...copied(from, to, [
              ['name', 'name'],
              ['word', 'word'],
            ]),
            ...copied(`${from}_lines`, to, [
              ['part', 'part'],
              ['mark', 'mark'],
            ]),
          ]
        : head(source, to),
      {
        repeat: way.again,
        ...stamped,
        answers: order(way.madeFor === 'line' ? from : source, to),
        ...(way.madeFor === 'line'
          ? { perLine: { relation: relation(`${from}_lines_parent`) } }
          : {}),
        ...(way.madeFor === 'linked'
          ? {
              perLinked: {
                link: relation(`${linked}_kiln`),
                states: [state(`${linked}_dry`)],
              },
            }
          : {}),
        ...(way.madeFor === 'record' && has && !own
          ? { lines: list(from, to, way.lines === 'short') }
          : {}),
        ...(own
          ? {
              ownLine: {
                to: relation(`${to}_lines_parent`),
                map: [
                  ...copied(from, `${to}_lines`, [
                    ['word', 'part'],
                    ['many', 'wanted'],
                  ]),
                  {
                    from: relation(`${from}_ware`),
                    to: relation(`${to}_lines_ware`),
                  },
                ],
                unit: {
                  into: field(`${to}_lines_unit`),
                  item: relation(`${from}_ware`),
                },
              },
            }
          : {}),
      },
    ),
    // An answer that came after the button: none stands beside it there.
    {
      ...{ kind: 'addChoice', option: 'Never' },
      enumField: field(`${way.madeFor === 'linked' ? linked : from}_haste`),
    },
  ];
}

/** One button that fills two tables from one, each with the lines that have its
 * answer; a line with none of them stays behind. Beside the ways. */
export const TWO_LISTS: Way = {
  ...{ madeFor: 'record', again: 'once', lines: 'copied', moment: 'no' },
};
export function twoListsDesign(n: number): readonly unknown[] {
  const { from, to } = namesOf(n);
  const listFor = (table: string, answer: string): Row => ({
    from: relation(`${from}_lines_parent`),
    to: relation(`${table}_parent`),
    map: copied(`${from}_lines`, table, [
      ['part', 'part'],
      ['mark', 'mark'],
    ]),
    only: {
      field: field(`${from}_lines_use`),
      options: [option(`${from}_lines_use_${answer}`)],
    },
  });
  return [
    ...boxes(from),
    lines(from, 'Rows', [
      text('Part'),
      text('Mark'),
      choice('Use', 'Lend', 'Sell', 'Keep'),
    ]),
    type(label(to), [
      text('Word', true),
      text('Note'),
      choice('Order', 'First', 'Last'),
    ]),
    toWare(to, true),
    ...['lines', 'more'].map((_one, k) =>
      lines(to, k ? 'More' : 'Rows', [text('Part', true), text('Mark')]),
    ),
    link(to, 'Of', from),
    makes(from, 'Make', to, 'of', head(from, to), {
      ...{ repeat: 'once', answers: order(from, to) },
      lines: listFor(`${to}_lines`, 'lend'),
      moreLines: [listFor(`${to}_more`, 'sell')],
    }),
  ];
}
