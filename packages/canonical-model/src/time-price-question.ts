/**
 * OUTSIDE-1-B2: “What the time comes to”, one question for each record type that
 * is billed by time. It is asked about what nobody saved, and answered by the
 * calculation that bills it. The reading half names a reason by its key alone;
 * what a person reads stands here. OUTSIDE-1-B3: where a rule prices by what is
 * taken or its group, each line says which.
 */
import type { EngineQuestionDeclaration } from './engine-sources.js';
import { linkLabels } from './link-labels.js';
import { pricedAsks } from './priced-things.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';

const P = 'northstar.timeprice';
export const TIME_QUESTION = `${P}:question.comes_to.`;
/** By the type as it is written: two of one name in two modules are two. */
export const timeQuestionId = (entityId: string): string =>
  TIME_QUESTION + entityId.replace(':entity.', '.');

/** Why there is no amount. None names a rule, a list, a customer or a figure. */
export const TIME_WHYS = {
  noPrice: 'No price is published for this time.',
  byThing: 'Its price goes by what is taken or its kind, which is not asked.',
  byCustomer:
    'How it is billed can differ for each record or customer, which is not asked.',
  meter:
    'Its price also goes by a meter, and what that will read is not known.',
  forOne: 'Its price does not count how many, so it is told for one only.',
  tooFine: 'So many cannot be written on such a record.',
  currencies: 'Its price rules use two currencies.',
  unlike: 'Its price rules go by different customers or dates.',
  zone: 'Its price counts days by another clock than that of the company.',
  turned: '“Until” comes after “From”.',
  tooLong: 'That is longer than can be asked at once.',
  later: 'It took too long. Ask about fewer at once.',
  unknown: 'Its price could not be worked out.',
} as const;
export type TimeWhy = keyof typeof TIME_WHYS;
/** What is so of an amount. */
export const TIME_ALSO = {
  fees: 'A fee, deposit or percentage is in it.',
  least: 'A least amount or a least time counts in it.',
  noButton: 'Part of it is billed by no button.',
} as const;
export type TimeAlso = keyof typeof TIME_ALSO;

export interface TimeRoles {
  readonly customerFieldId: string;
  readonly startFieldId: string;
  readonly endFieldId: string;
}
/** The one customer and the one pair of dates all rules of a type go by, or null:
 * then no question could give them all what they ask. */
export function sharedRoles(all: readonly TimeRoles[]): TimeRoles | null {
  const [first] = all;
  return first &&
    all.every(
      (one) =>
        one.customerFieldId === first.customerFieldId &&
        one.startFieldId === first.startFieldId &&
        one.endFieldId === first.endFieldId,
    )
    ? first
    : null;
}

export function timeQuestions(
  revision: unknown,
): readonly EngineQuestionDeclaration[] {
  const queries = new Map(
    rows(revision, 'queries')
      .filter(active)
      .map((query) => [String(query.queryId), query]),
  );
  const rules = rows(revision, 'billingPlans').flatMap((plan) => {
    const bindings = (plan.bindings ?? {}) as Json;
    const quote = queries.get(String(bindings.quoteQueryId));
    return bindings.agreedInterval && quote
      ? [{ bindings, quote, typeId: target(quote.sourceEntity) }]
      : [];
  });
  if (!rules.length) return [];
  const linkName = linkLabels(revision);
  const priced = new Set(rules.map(({ typeId }) => typeId));
  const parents = rows(revision, 'relations').filter(
    (one) => active(one) && one.ownership === 'parentScopedChild',
  );
  return rows(revision, 'entities').flatMap((entity) => {
    const entityId = String(entity.entityId);
    if (!active(entity) || !priced.has(entityId)) return [];
    const read = recordReadQuery(revision as Json, entityId) as
      { readonly queryId: string } | undefined;
    if (!read) return [];
    const its = rules.filter(({ typeId }) => typeId === entityId);
    const roles = sharedRoles(
      its.map(({ bindings }) => bindings.agreedInterval as never),
    );
    const called = String(entity.label);
    const link = rows(revision, 'relations').find(
      ({ relationId }) => relationId === roles?.customerFieldId,
    );
    const field = (id: string | undefined) =>
      rows(revision, 'fields').find(({ fieldId }) => fieldId === id);
    // What a line is priced by. A type nobody can read has no box, and its rule
    // then says why there is no amount.
    const things = pricedAsks(
      its.map(({ bindings }) => bindings as never),
    ).asks.flatMap(({ id, entityId: ofType, relationId }) => {
      const type = rows(revision, 'entities').find(
        (one) => active(one) && one.entityId === ofType,
      );
      const by = rows(revision, 'relations').find(
        (one) => one.relationId === relationId,
      );
      return type && recordReadQuery(revision as Json, ofType)
        ? [
            {
              id,
              label: by ? linkName(by) : String(type.label),
              type: 'record' as const,
              ofType,
              required: true,
              starts: 'empty' as const,
            },
          ]
        : [];
    });
    // Dates that stand on the record a line belongs to are one for all lines.
    const start = field(roles?.startFieldId);
    const datesOnce = start !== undefined && target(start.entity) !== entityId;
    const minute = (id: string, label: string) => ({
      id,
      label,
      type: 'minute' as const,
      required: true,
      starts: 'empty' as const,
    });
    const from = minute('from', 'From');
    const until = minute('until', 'Until');
    // What else is charged beside it is named, so that nobody takes it for in it.
    const above = parents.some(
      (one) =>
        target(one.sourceEntity) === entityId &&
        priced.has(target(one.targetEntity)),
    );
    const below = parents.some(
      (one) =>
        target(one.targetEntity) === entityId &&
        priced.has(target(one.sourceEntity)),
    );
    return [
      {
        questionId: timeQuestionId(entityId),
        label: `What the time comes to: ${called}`,
        about: [
          'It is worked out as a bill would be, as if it goes out and comes back at these times, at the prices known when it is asked: one published later may change it.',
          ...(link || field(roles?.customerFieldId)
            ? ['Without a customer it is the price for everyone.']
            : []),
          ...(above
            ? ['What is charged for the record it belongs to is not in it.']
            : []),
          ...(below ? ['What is charged for its lines is not in it.'] : []),
          ...(things.length
            ? [
                'What is chosen is priced by the group it is in: in another one it may cost something else.',
              ]
            : []),
          'Nothing is saved and nothing is held by asking.',
        ].join(' '),
        given: {
          once: [
            ...(link
              ? [
                  {
                    id: 'customer',
                    label: linkName(link),
                    type: 'record' as const,
                    ofType: target(link.targetEntity),
                    required: false,
                    starts: 'empty' as const,
                  },
                ]
              : field(roles?.customerFieldId)
                ? [
                    {
                      id: 'customer',
                      label: 'Customer',
                      type: 'text' as const,
                      maximumLength: 160,
                      required: false,
                      starts: 'empty' as const,
                    },
                  ]
                : []),
            ...(datesOnce
              ? [from, { ...until, refused: TIME_WHYS.turned }]
              : []),
          ],
          each: {
            id: 'lines',
            label: called,
            type: 'lines',
            most: 25,
            asks: [
              ...things,
              ...(datesOnce ? [] : [from, until]),
              {
                id: 'howMany',
                label: 'How many',
                type: 'quantity',
                // Else a line would say nothing at all.
                required: datesOnce && !things.length,
                starts: 'empty',
              },
            ],
          },
        },
        howMany: 'howMany',
        amount: { beside: 'before tax', whys: TIME_WHYS, also: TIME_ALSO },
        rests: {
          // No role can be kept to its own records of a type that is billed
          // (`roleReadsProblem`), so whoever reads one may read every price.
          queryIds: [],
          readQueryIds: [
            ...new Set([
              read.queryId,
              ...its.flatMap(({ bindings, quote }) => [
                String(bindings.quoteQueryId),
                String(bindings.evidenceQueryId),
                ...Object.values(
                  ((quote.readModel as Json | undefined)?.queries ??
                    {}) as Json,
                ).map(target),
                ...[
                  (bindings.arrearsSource as Json | undefined)?.queryId,
                ].flatMap((one) => (one === undefined ? [] : [String(one)])),
              ]),
            ]),
          ],
          fieldIds: [],
        },
      },
    ];
  });
}
