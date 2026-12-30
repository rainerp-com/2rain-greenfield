/**
 * The reading half of `booking-free-question.ts`. It asks the read that exists,
 * `booking.availability`, through the query gateway as the person who asks, so
 * their rights and their company count there and once more in the database. What
 * is free is counted there; only whether it is enough comes out of here.
 */
import { compareDecimal } from '../../canonical-model/src/document-generation.js';
import {
  freeQueryOf,
  freeQuestionId,
} from '../../canonical-model/src/booking-free-question.js';
import type { EngineAnswer } from '../../canonical-model/src/engine-sources.js';
import { rows, type Json } from '../../canonical-model/src/record-fact.js';
import { resourcePlanOf } from '../../canonical-model/src/work-plan-binding.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import { registerEngineSourceReader } from './engine-source-reads.js';

/** The longest stretch whose working hours are asked at once (migration 0197). */
const MOST_SECONDS = 31 * 86_400;

interface FreeAsked {
  /** The instant it begins. */
  readonly from: string;
  readonly howMany: string;
  /** It keeps working hours. */
  readonly planned: boolean;
}
/** Decimal places as they are written. */
const placesOf = (value: unknown): number =>
  /^\d+(?:\.(\d+))?$/u.exec(String(value))?.[1]?.length ?? 0;

/** Yes or no out of what the database counted; null where it does not know. */
export function freeOf(
  counted: unknown,
  { from, howMany, planned }: FreeAsked,
): EngineAnswer | null {
  const { resources, firstAvailable, asOf } = (counted ?? {}) as Json;
  const [one, ...more] = rows({ resources }, 'resources');
  if (!one || more.length > 0) return null;
  // A time that has begun or is over can be booked by nobody, whatever is free.
  // By the clock the count went by: no other says what a booking would.
  if (!(Date.parse(from) > Date.parse(String(asOf)))) return null;
  // Nor half a thing, nor finer than this one is counted: what is free is
  // written with as many places as it is kept in.
  if (
    placesOf(howMany) >
    (one.kind === 'unit' || one.kind === 'class' ? 0 : placesOf(one.available))
  )
    return null;
  if (planned) {
    // Asked for the whole stretch: a start that is found is its own start.
    const [found] = rows(firstAvailable, 'resources');
    if (!found) return null;
    return found.start ? 'yes' : 'no';
  }
  if (one.fits === true) return 'yes';
  // It gave up counting, or nobody ever said how many there are.
  const uncounted = one.kind !== 'unit' && (one.unit ?? null) === null;
  return one.fits === false && one.limit !== true && !uncounted ? 'no' : null;
}

/** A refusal of the booking engine in its own words: not known, never a fault. */
const refuses = (error: unknown): boolean =>
  error instanceof SemanticQueryPolicyDeniedError ||
  (error instanceof Error && /^booking\.\w+$/u.test(error.message));

registerEngineSourceReader({
  provider: 'northstar.booking',
  answer: async ({ view, company, queryGateway }, questionId, asked) => {
    const { from = '', until = '' } = asked.once;
    const seconds = (Date.parse(until) - Date.parse(from)) / 1_000;
    if (!(seconds > 0))
      return {
        problem: { ask: 'until' },
      };
    // Beyond the calendar the count takes: not known, and never a fault.
    if (![from, until].every((at) => /^(?!0000)\d{4}-/u.test(at)))
      return { lines: asked.lines.map(() => null) };
    const queries = rows(view.projections.query.payload, 'queries');
    const entityId = [
      ...new Set(queries.map((one) => String(one.sourceEntityId))),
    ].find((one) => freeQuestionId(one) === questionId);
    const queryId = entityId && freeQueryOf(queries, entityId);
    const query = queryId && registeredQueryFromPinnedView(view, queryId);
    const field =
      query && 'readModel' in query
        ? query.readModel?.resultFields.availability
        : undefined;
    if (!query || !entityId || !field)
      return { lines: asked.lines.map(() => null) };
    const operations = rows(view.projections.operation.payload, 'operations');
    const planned = resourcePlanOf(operations, entityId) !== null;
    const scope = query.legalEntityScope;
    const free = async (
      line: (typeof asked.lines)[number],
    ): Promise<EngineAnswer | null> => {
      const howMany = line.howMany || '1';
      // Of something with working hours the whole stretch is asked, for one.
      if (
        planned &&
        (compareDecimal(howMany, '1') !== 0 || seconds > MOST_SECONDS)
      )
        return null;
      try {
        const { outcome, records } = await queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: line.thing!,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
            availability: {
              from,
              until,
              quantity: howMany,
              ...(planned && { first: { seconds } }),
            },
          },
        });
        const [record] = records;
        return outcome === 'exact' && record && !record.archived
          ? freeOf(record.values[field], { from, howMany, planned })
          : null;
      } catch (error) {
        if (refuses(error)) return null;
        throw error;
      }
    };
    const lines: (EngineAnswer | null)[] = [];
    for (const line of asked.lines) lines.push(await free(line));
    return { lines };
  },
});
