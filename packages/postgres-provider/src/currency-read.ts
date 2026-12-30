/**
 * CURRENCY-1: the reading half of `currency-sources.ts`. One statement in the
 * block's own snapshot; the ledger's gate is asked again by the function.
 */
import {
  CURRENCY_PROVIDER,
  RATES,
} from '../../canonical-model/src/currency-sources.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { booksGate, companyTypeOf } from './standing-open-read.js';

registerEngineSourceReader({
  provider: CURRENCY_PROVIDER,
  source: async (at): Promise<EngineRelation> => {
    const { rows } = await at.client.query(
      'SELECT FROM north_star_internal.currency_source_rates($1,$2,$3,$4,true)',
      booksGate(at),
    );
    if (!rows.length) return { kind: 'refused' };
    return {
      kind: 'statement',
      text: 'SELECT r.*, $5::text AS company FROM north_star_internal.currency_source_rates($1,$2,$3,$4,false) r',
      values: [
        ...booksGate(at),
        `${companyTypeOf(at)} ${at.companies[0]!.company}`,
      ],
      columns: {
        currency: RATES.currency,
        day: RATES.day,
        rate: RATES.rate,
        home: RATES.home,
        version: RATES.version,
        counts: RATES.counts,
        booked: RATES.booked,
        who: RATES.who,
        typed_at: RATES.when,
        company: RATES.company,
      },
    };
  },
});
