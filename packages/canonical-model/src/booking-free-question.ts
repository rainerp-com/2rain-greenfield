/**
 * OUTSIDE-1-B1: “Is it free”, one question for each record type that can be
 * booked. It is the count that exists, `booking.availability`, asked about what
 * nobody saved. The reading half keeps the count and tells yes or no.
 */
import { BOOKING_AVAILABILITY_BINDING } from './booking.js';
import type { EngineQuestionDeclaration } from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';

const P = 'northstar.booking';
export const FREE_QUESTION = `${P}:question.free.`;
/** By the type as it is written: two of one name in two modules are two. */
export const freeQuestionId = (entityId: string): string =>
  FREE_QUESTION + entityId.replace(':entity.', '.');

/** The active read that counts what is free of a type; the first by its ID. */
export const freeQueryOf = (queries: readonly Json[], entityId: string) =>
  queries
    .filter(
      (one) =>
        active(one) &&
        (one.readModel as Json | undefined)?.binding ===
          BOOKING_AVAILABILITY_BINDING &&
        (target(one.sourceEntity) || String(one.sourceEntityId)) === entityId,
    )
    .map((one) => String(one.queryId))
    .sort()[0];

export function freeQuestions(
  revision: unknown,
): readonly EngineQuestionDeclaration[] {
  const queries = rows(revision, 'queries');
  // Who may have it depends on the record it is for, and here there is none.
  const chosen = new Set(
    rows(revision, 'operations').flatMap((one) => {
      const booking = one.booking as Json | undefined;
      return active(one) && booking?.resourceEligibility
        ? [String(booking.resourceEntity)]
        : [];
    }),
  );
  return rows(revision, 'entities').flatMap((entity) => {
    const entityId = String(entity.entityId);
    const queryId = active(entity) && freeQueryOf(queries, entityId);
    if (!queryId || chosen.has(entityId)) return [];
    // Who may not read the type could name nothing here: they do not meet it.
    const read = recordReadQuery(revision as Json, entityId) as
      { readonly queryId: string } | undefined;
    if (!read) return [];
    const called = String(entity.label);
    return [
      {
        questionId: freeQuestionId(entityId),
        label: `Is it free: ${called}`,
        about:
          'It is true for the moment it is asked. Nothing is held and nothing is booked by asking.',
        given: {
          once: [
            {
              id: 'from',
              label: 'From',
              type: 'minute',
              required: true,
              starts: 'empty',
            },
            {
              id: 'until',
              label: 'Until',
              type: 'minute',
              required: true,
              starts: 'empty',
              refused: '“Until” comes after “From”.',
            },
          ],
          each: {
            id: 'lines',
            label: 'What',
            type: 'lines',
            most: 10,
            asks: [
              {
                id: 'thing',
                label: called,
                type: 'record',
                ofType: entityId,
                required: true,
                starts: 'empty',
              },
              {
                id: 'howMany',
                label: 'How many',
                type: 'quantity',
                required: false,
                starts: 'empty',
              },
            ],
          },
        },
        howMany: 'howMany',
        rests: {
          queryIds: [],
          readQueryIds: [queryId, read.queryId],
          fieldIds: [],
        },
      },
    ];
  });
}
