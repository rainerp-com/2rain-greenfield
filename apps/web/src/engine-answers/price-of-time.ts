import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import {
  TIME_PRICE_COLUMNS,
  TIME_PRICE_PROVIDER,
  TIME_PRICE_SOURCE,
} from '../../../../packages/canonical-model/src/time-price-source.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import type {
  priceOfTime,
  PriceOfTime,
} from '../../../../packages/postgres-provider/src/price-of-time.js';
import { composed } from './composed.js';
import { named, notTold, row } from './rows.js';

export type PriceOfTimeGateway = Pick<ReturnType<typeof priceOfTime>, 'read'>;

/** OUTSIDE-1: the record and each of its lines with what its time comes to, and
 * the total; or every reason why there is none. */
export function priceAnswer(
  price: PriceOfTime,
  recordId: string,
): RecordPartAnswer {
  if (price.status === 'withheld')
    return notTold(TIME_PRICE_SOURCE, 'withheld');
  const { parts, said, inIt = [], total, currency } = price;
  // One line alone is its own total.
  const alone = parts.length === 1 && parts[0]!.name === null;
  return {
    source: TIME_PRICE_SOURCE,
    columns: named(TIME_PRICE_COLUMNS),
    rows: [
      ...parts.map((part) =>
        row(
          TIME_PRICE_COLUMNS,
          part.recordId,
          [part.name ?? 'This record', part.amount, part.currency],
          alone ? [...inIt, ...part.said] : part.said,
        ),
      ),
      ...(total === undefined || alone
        ? []
        : [
            row(
              TIME_PRICE_COLUMNS,
              `${recordId} total`,
              ['Total', total, currency],
              inIt,
            ),
          ]),
    ],
    say: said,
  };
}

registerEngineSourceReader({
  provider: TIME_PRICE_PROVIDER,
  recordSources: [TIME_PRICE_SOURCE],
  record: async (at) => {
    const { view, record, companies } = at;
    const { priceOfTime } = composed(at);
    // One company's prices: with several chosen there is none.
    const company = companies.length > 1 ? null : (companies[0] ?? at.working);
    if (record.archived || !company || !priceOfTime) return [];
    const read = await priceOfTime.read(view, {
      entityId: record.entityId,
      company,
      records: [{ recordId: record.recordId, revision: record.revision }],
    });
    const price = read?.get(record.recordId);
    return price ? [priceAnswer(price, record.recordId)] : [];
  },
});
