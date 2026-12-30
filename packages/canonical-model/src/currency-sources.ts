/**
 * CURRENCY-1: what other currencies let every block list. The rates somebody
 * typed, every version of them, with who, when, and how many entries stand at
 * each. And every paper in another currency: what is open of it, its rate, what
 * it carries at home, and what its payments gained or lost, as a list and as
 * figures beside each paper. No list, page or record type is named here.
 */
import { postingTypes, statementOf } from './books-sources.js';
import {
  listedTypes,
  localType,
  recordColumns,
  typeParts,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineFigureDeclaration,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import {
  journalLists,
  ownCompanyColumn,
  ownCompanyType,
  textColumn as text,
} from './standing-open-sources.js';

export const CURRENCY_PROVIDER = 'northstar.currency';
export const RATES_SOURCE = `${CURRENCY_PROVIDER}:source.rates`;
export const RATES = {
  currency: `${CURRENCY_PROVIDER}:column.currency`,
  day: `${CURRENCY_PROVIDER}:column.day`,
  rate: `${CURRENCY_PROVIDER}:column.rate`,
  home: `${CURRENCY_PROVIDER}:column.home`,
  version: `${CURRENCY_PROVIDER}:column.version`,
  counts: `${CURRENCY_PROVIDER}:column.counts`,
  booked: `${CURRENCY_PROVIDER}:column.booked`,
  who: `${CURRENCY_PROVIDER}:column.who`,
  when: `${CURRENCY_PROVIDER}:column.typed_at`,
  company: `${CURRENCY_PROVIDER}:column.company`,
} as const;
export const OPEN_ABROAD_SOURCE = `${CURRENCY_PROVIDER}:source.open_papers`;
export const OPEN_ABROAD = {
  record: `${CURRENCY_PROVIDER}:column.paper`,
  title: `${CURRENCY_PROVIDER}:column.paper_title`,
  type: `${CURRENCY_PROVIDER}:column.paper_kind`,
  open: `${CURRENCY_PROVIDER}:column.paper_open`,
  currency: `${CURRENCY_PROVIDER}:column.paper_currency`,
  rate: `${CURRENCY_PROVIDER}:column.paper_rate`,
  day: `${CURRENCY_PROVIDER}:column.paper_rate_day`,
  carried: `${CURRENCY_PROVIDER}:column.paper_carried`,
  home: `${CURRENCY_PROVIDER}:column.paper_home`,
} as const;
/** The three figures beside a paper, each by its type. */
export const PAPER_FIGURES = {
  carried: 'carried at home',
  rate: 'rate',
  gained: 'gain or loss',
} as const;
export type PaperFigure = keyof typeof PAPER_FIGURES;
export const currencyFigureId = (figure: PaperFigure, entityId: string) =>
  `${CURRENCY_PROVIDER}:figure.${figure}_${localType(entityId)}`;

/** The papers that post to the books and have a list a person may read whole. */
const papersOf = (definition: unknown) =>
  listedTypes(
    definition,
    postingTypes(definition).map(({ id }) => id),
  );
/** Who reads the paper, and the books beside it. */
const booksToo = (definition: unknown, queryId: string) => {
  const statement = statementOf(definition);
  return statement ? [queryId, statement] : null;
};

/** All open papers in another currency, whatever their type. */
function openPapers(definition: unknown): readonly EngineSourceDeclaration[] {
  const types = papersOf(definition);
  if (!types.length || !statementOf(definition)) return [];
  const O = OPEN_ABROAD;
  return [
    {
      sourceId: OPEN_ABROAD_SOURCE,
      label: 'Open amounts in other currencies',
      row: 'One paper in another currency than the books, of which something is open.',
      explains:
        'What is open of it, the rate it was booked at, and what that carries in the currency of the books. A payment or a credit that is not used yet stands below nothing.',
      columns: [
        ...recordColumns(types, O),
        {
          columnId: O.open,
          label: 'Open',
          value: { kind: 'money', currency: { columnId: O.currency } },
          adds: true,
        },
        text(O.currency, 'Currency'),
        {
          columnId: O.rate,
          label: 'Rate',
          value: { kind: 'quantity', unit: { columnId: O.home } },
          empty: true,
        },
        {
          columnId: O.day,
          label: 'Rate of',
          value: { kind: 'date' },
          empty: true,
        },
        {
          columnId: O.carried,
          label: 'Carried at home',
          value: { kind: 'money', currency: { columnId: O.home } },
          adds: true,
        },
        text(O.home, 'Currency of the books'),
      ],
      standsFor: { columnId: O.record },
      parts: typeParts(
        CURRENCY_PROVIDER,
        types,
        ({ queryId, titleFieldIds }) => ({
          // Somebody who reads only a part of a list is told nothing of the rest.
          ...wholeLists(booksToo(definition, queryId)!),
          nameFieldIds: titleFieldIds,
        }),
      ),
      speaksOf: 'now',
      companies: 'one',
      narrowedBy: [O.record],
      order: [
        { columnId: O.currency, direction: 'ascending' },
        { columnId: O.title, direction: 'ascending' },
      ],
      limits: { rows: 100_000 },
      ready: [
        {
          label: 'Open amounts in other currencies',
          views: [
            {
              label: 'All',
              columns: [O.title, O.type, O.open, O.rate, O.day, O.carried],
              totals: [O.open, O.carried],
            },
          ],
        },
      ],
    },
  ];
}

registerEngineSourceProvider({
  provider: CURRENCY_PROVIDER,
  figures: (definition): readonly EngineFigureDeclaration[] =>
    papersOf(definition).flatMap(({ entityId, queryId }) => {
      const queryIds = booksToo(definition, queryId);
      if (!queryIds) return [];
      const home = {
        columnId: OPEN_ABROAD.home,
        label: 'Currency of the books',
        value: { kind: 'text' as const },
      };
      const common = {
        ofTypeId: entityId,
        beside: [home],
        rests: { queryIds, fieldIds: [] },
        known: 'every' as const,
        speaksOf: 'now' as const,
        limits: { rows: 100_000 },
      };
      const money = {
        kind: 'money' as const,
        currency: { columnId: OPEN_ABROAD.home },
      };
      return [
        {
          ...common,
          figureId: currencyFigureId('carried', entityId),
          label: 'Carried at home',
          about:
            'what is open of each paper in another currency, at the rate it was booked at',
          value: money,
        },
        {
          ...common,
          figureId: currencyFigureId('rate', entityId),
          label: 'Rate',
          about:
            'the exchange rate each paper in another currency is booked at',
          value: { kind: 'quantity', unit: { columnId: OPEN_ABROAD.home } },
        },
        {
          ...common,
          figureId: currencyFigureId('gained', entityId),
          label: 'Gain or loss',
          about:
            'what the payments of each paper in another currency gained, or lost below nothing',
          value: money,
        },
      ];
    }),
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const own = ownCompanyType(definition);
    const journals = journalLists(definition);
    if (!own.length || !journals.length) return [];
    return [
      ...openPapers(definition),
      {
        sourceId: RATES_SOURCE,
        label: 'Exchange rates',
        row: 'What one unit of another currency is worth in the currency of the books on a day, as somebody typed it.',
        explains:
          'Every rate that was typed for this company, also the corrected ones. The newest version of a day counts for what is booked from then on; an entry keeps the rate it was booked at.',
        columns: [
          text(RATES.currency, 'Currency'),
          { columnId: RATES.day, label: 'Day', value: { kind: 'date' } },
          {
            columnId: RATES.rate,
            label: 'One is worth',
            value: { kind: 'quantity', unit: { columnId: RATES.home } },
          },
          text(RATES.home, 'In'),
          {
            columnId: RATES.version,
            label: 'Version',
            value: { kind: 'count', unit: 'version' },
          },
          {
            columnId: RATES.counts,
            label: 'Counts now',
            value: { kind: 'yesNo' },
          },
          {
            columnId: RATES.booked,
            label: 'Entries at it',
            value: { kind: 'count', unit: 'entry' },
          },
          { ...text(RATES.who, 'Typed by'), empty: true },
          {
            columnId: RATES.when,
            label: 'Typed at',
            value: { kind: 'instant' },
          },
          ownCompanyColumn(RATES.company, own),
        ],
        standsFor: { columnId: RATES.company },
        parts: [
          {
            partId: `${CURRENCY_PROVIDER}:part.rates`,
            label: 'The rates',
            rests: wholeLists(journals),
          },
        ],
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [RATES.company],
        judged: true,
        order: [
          { columnId: RATES.day, direction: 'descending' },
          { columnId: RATES.version, direction: 'descending' },
        ],
        limits: { rows: 20_000 },
        ready: [
          {
            label: 'Exchange rates',
            views: [
              {
                label: 'All',
                columns: [
                  RATES.day,
                  RATES.currency,
                  RATES.rate,
                  RATES.home,
                  RATES.version,
                  RATES.counts,
                  RATES.booked,
                  RATES.who,
                  RATES.when,
                ],
              },
            ],
          },
        ],
      },
    ];
  },
});
