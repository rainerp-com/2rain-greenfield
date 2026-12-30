/**
 * CURRENCY-1: what other currencies let every block list. The rates somebody
 * typed, every version of them, with who, when, and how many entries stand at
 * each. No list, page or record type is named here.
 */
import {
  registerEngineSourceProvider,
  wholeLists,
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

registerEngineSourceProvider({
  provider: CURRENCY_PROVIDER,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const own = ownCompanyType(definition);
    const journals = journalLists(definition);
    if (!own.length || !journals.length) return [];
    return [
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
