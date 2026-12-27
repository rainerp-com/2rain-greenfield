/**
 * BOOKS-REPORT-1: an engine the program does not have, declared and read as any
 * engine is: a pottery's kiln with what was fired. It proves that the block
 * runs a source it was never told of, through the design, the compiler, the
 * rights, the read and the page. Loading this file registers it.
 */
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  registerEngineSourceReader,
  type EngineRow,
} from '../../packages/postgres-provider/src/engine-source-reads.js';

const KILN = 'invented.kiln';
const NS = `${KILN}:column.`;
export const FIRED = `${KILN}:source.fired`;
const SHELF = `${KILN}:source.shelf`;
export const KILN_COLUMNS = {
  day: `${NS}day`,
  glaze: `${NS}glaze`,
  pieces: `${NS}pieces`,
} as const;
const C = KILN_COLUMNS;

/** [day, glaze, pieces]: 40 before May; in May 12 and 5 in, 9 sold. */
const MOVES: readonly (readonly [string, string | null, string])[] = [
  ['2027-04-02', 'blue', '40'],
  ['2027-05-03', 'blue', '12'],
  ['2027-05-04', null, '5'],
  ['2027-05-20', 'blue', '-9'],
  ['2027-06-01', 'white', '100'],
];

const columns: readonly EngineColumnDeclaration[] = [
  {
    columnId: C.glaze,
    label: 'Glaze',
    value: {
      kind: 'choice',
      options: [
        { optionId: 'blue', label: 'Cobalt blue' },
        { optionId: 'white', label: 'Tin white' },
      ],
    },
    empty: true,
  },
  {
    columnId: C.pieces,
    label: 'Pieces',
    value: { kind: 'quantity', unit: 'pcs' },
    adds: true,
  },
];
/** It rests on the right to this list, whatever the list is. */
export const KILN_RESTS_ON = 'northstar.app:query.location_list';
const shared = {
  parts: [
    {
      partId: `${KILN}:part.all`,
      label: 'Kiln',
      rests: { queryIds: [KILN_RESTS_ON], fieldIds: [] },
    },
  ],
  order: [],
  companies: 'one' as const,
  limits: { rows: 100 },
};
const sources: readonly EngineSourceDeclaration[] = [
  {
    ...shared,
    sourceId: FIRED,
    label: 'Firings',
    row: 'so many pieces out of the kiln or off the shelf',
    columns: [
      { columnId: C.day, label: 'Day', value: { kind: 'date' } },
      ...columns,
    ],
    speaksOf: 'period',
    stoodAt: SHELF,
  },
  {
    ...shared,
    sourceId: SHELF,
    label: 'On the shelf',
    row: 'pieces of one glaze',
    columns,
    speaksOf: 'day',
  },
];
/** What was sold: an amount goes with a currency that has a right of its own,
 * and one of its two parts has the same. */
export const SOLD = `${KILN}:source.sold`;
export const SOLD_COLUMNS = {
  taken: `${NS}taken`,
  money: `${NS}money`,
} as const;
export const KILN_KEEPS_BY = 'northstar.app:query.party_list';
const kept = {
  queryIds: [KILN_KEEPS_BY],
  wholeQueryIds: [KILN_KEEPS_BY],
  fieldIds: [],
};
const sold: EngineSourceDeclaration = {
  ...shared,
  sourceId: SOLD,
  label: 'Pots sold',
  row: 'one pot sold',
  columns: [
    columns[0]!,
    {
      columnId: SOLD_COLUMNS.money,
      label: 'Currency',
      value: { kind: 'text' },
      rests: kept,
    },
    {
      columnId: SOLD_COLUMNS.taken,
      label: 'Taken',
      value: { kind: 'money', currency: { columnId: SOLD_COLUMNS.money } },
      adds: true,
    },
  ],
  parts: [
    ...shared.parts,
    { partId: `${KILN}:part.market`, label: 'Market', rests: kept },
  ],
  speaksOf: 'now',
};
registerEngineSourceProvider({
  provider: KILN,
  sources: () => [...sources, sold],
});

const row = ([day, glaze, pieces]: (typeof MOVES)[number]): EngineRow => ({
  [C.day]: day,
  [C.glaze]: glaze,
  [C.pieces]: pieces,
});
registerEngineSourceReader({
  provider: KILN,
  source: (at, sourceId, partIds) =>
    Promise.resolve(
      sourceId === SOLD
        ? {
            kind: 'rows',
            rows: (
              [
                ['shop', 'blue', '100.00', 'CAD'],
                ['shop', 'blue', '100.00', 'USD'],
                ['market', 'white', '7.00', 'CAD'],
              ] as const
            )
              .filter(
                ([where]) =>
                  where === 'shop' || partIds.includes(`${KILN}:part.market`),
              )
              .map(([, glaze, taken, money], i) => ({
                rowId: String(i),
                values: {
                  [C.glaze]: glaze,
                  [SOLD_COLUMNS.taken]: taken,
                  [SOLD_COLUMNS.money]: money,
                },
              })),
          }
        : sourceId === FIRED
          ? // Rows it worked out itself.
            {
              kind: 'rows',
              said: ['The kiln was cold on Sunday.'],
              rows: MOVES.filter(
                ([day]) => day >= at.period!.from && day <= at.period!.to,
              ).map((move, i) => ({ rowId: String(i), values: row(move) })),
            }
          : // And a statement, for the same block.
            {
              kind: 'statement',
              text: `SELECT glaze AS row_id,glaze,sum(pieces) AS pieces
              FROM jsonb_to_recordset($1::jsonb) AS m(day date,glaze text,pieces numeric)
              WHERE day<=$2::date GROUP BY glaze`,
              values: [
                JSON.stringify(
                  MOVES.map(([day, glaze, pieces]) => ({ day, glaze, pieces })),
                ),
                at.day,
              ],
              columns: { glaze: C.glaze, pieces: C.pieces },
            },
    ),
});
