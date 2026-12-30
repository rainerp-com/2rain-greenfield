/**
 * OUTSIDE-1-A3: which records a design can ask for with `linkedHas`
 * (`linked-has-schema.ts`), and how a release carries the question. The other
 * type and its link are found by the one reader of "what links here"
 * (`linkedHereOf`), the record's own links by the one of FACTS
 * (`oneLinksOf`): no second list. The answer is `linked-has.ts` of the
 * provider.
 */
import type { CompiledLinkedHas } from './linked-has-schema.js';
import {
  linkedHasProblem,
  offerOf,
  type LinkedHasAsked,
  type LinkedHasOffer,
} from './linked-has-schema.js';
import { oneLinksOf } from './linked-record-facts.js';
import { listConditionValues } from './list-conditions.js';
import {
  active,
  linkedHereOf,
  rows,
  type FactRead,
  type Json,
  type LinkedHere,
} from './record-fact.js';

/** The days of a type: a date, or a moment, which stands for the day it falls
 * on in the company. */
const daysOf = (revision: unknown, entityId: string) =>
  listConditionValues(
    revision as Parameters<typeof listConditionValues>[0],
    entityId,
    [],
  ).flatMap(({ operand, label, kind }) =>
    operand.kind === 'field' && (kind === 'day' || kind === 'moment')
      ? [{ id: operand.fieldId, label }]
      : [],
  );

/** What names the records of a type. Which company one belongs to is asked of
 * the record that is found, so what every company shares can be named too. */
const namersOf = (revision: unknown, entityId: string): LinkedHere[] => {
  const all = linkedHereOf(revision, entityId, false, { shared: true });
  return all.map((one) =>
    all.some(
      (other) => other !== one && other.sourceEntityId === one.sourceEntityId,
    )
      ? {
          ...one,
          label: `${one.label} (${oneLinksOf(revision, one.sourceEntityId).find(({ relationId }) => relationId === one.relationId)?.words ?? one.relationId})`,
        }
      : one,
  );
};

const ownedByCompany = (revision: unknown, entityId: string) =>
  rows(revision, 'entities').some(
    (e) =>
      e.entityId === entityId &&
      active(e) &&
      e.companyOwnership === 'entityOwned',
  );

/** Every record type an action of this one can need a record of. */
export function linkedHasOffers(
  revision: unknown,
  entityId: string,
): readonly LinkedHasOffer[] {
  if (!ownedByCompany(revision, entityId)) return [];
  const ownDays = daysOf(revision, entityId);
  const theirs = new Map<string, LinkedHasOffer['theirDays']>();
  const offer = (one: LinkedHere): LinkedHasOffer => {
    const { sourceEntityId } = one;
    if (!theirs.has(sourceEntityId))
      theirs.set(sourceEntityId, daysOf(revision, sourceEntityId));
    return {
      relationId: one.relationId,
      sourceEntityId,
      label: one.label,
      states: one.states,
      theirDays: theirs.get(sourceEntityId)!,
      ownDays,
    };
  };
  return [
    ...namersOf(revision, entityId).map(offer),
    ...oneLinksOf(revision, entityId).flatMap((link) =>
      namersOf(revision, link.targetEntityId).map((one) => ({
        ...offer(one),
        throughRelationId: link.relationId,
        through: link.label,
      })),
    ),
  ];
}

/** Whether there is any at all, for a page that only offers the question. */
export const offersLinkedHas = (revision: unknown, entityId: string): boolean =>
  ownedByCompany(revision, entityId) &&
  [
    entityId,
    ...oneLinksOf(revision, entityId).map((one) => one.targetEntityId),
  ].some((of) => namersOf(revision, of).length > 0);

const typeLabel = (revision: unknown, entityId: string) =>
  String(
    rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
export const linkedHasWrong = (
  revision: unknown,
  entityId: string,
  one: LinkedHasAsked,
): string | null =>
  linkedHasProblem(
    one,
    linkedHasOffers(revision, entityId),
    typeLabel(revision, entityId),
  );

/** The question as a release carries it; null where it cannot be asked. */
export function compiledLinkedHas(
  revision: unknown,
  entityId: string,
  one: LinkedHasAsked,
): CompiledLinkedHas | null {
  if (linkedHasWrong(revision, entityId, one)) return null;
  const offer = offerOf(linkedHasOffers(revision, entityId), one)!;
  const link = oneLinksOf(revision, entityId).find(
    ({ relationId }) => relationId === one.throughRelationId,
  );
  const from = linkedHereOf(revision, link?.targetEntityId ?? entityId, false, {
    shared: true,
  }).find(({ relationId }) => relationId === one.relationId)!;
  const day = (list: LinkedHasOffer['ownDays'], id: string) => ({
    fieldId: id,
    label: list.find((each) => each.id === id)!.label,
  });
  return {
    ...(link && {
      through: {
        relationId: link.relationId,
        entityId: link.targetEntityId,
        words: link.words,
        ...(link.nameFieldId ? { nameFieldId: link.nameFieldId } : {}),
        readQueryId: link.readQueryId,
      },
    }),
    relationId: from.relationId,
    sourceEntityId: from.sourceEntityId,
    label: offer.label,
    sourceStateFieldId: from.stateFieldId,
    stateIds: [...one.stateIds],
    ...(one.until && {
      until: {
        theirs: day(offer.theirDays, one.until.theirs),
        own: day(offer.ownDays, one.until.own),
      },
    }),
    readQueryId: from.readQueryId,
  };
}

/** The reads its sentence rests on: the records that are looked for, and the
 * linked one, of which it may be said that it is gone. */
export const linkedHasReads = (one: CompiledLinkedHas): readonly FactRead[] => [
  { of: one.sourceEntityId, queryId: one.readQueryId },
  ...(one.through
    ? [{ of: one.through.entityId, queryId: one.through.readQueryId }]
    : []),
];

const asks = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(asks)
    : typeof value === 'object' &&
      value !== null &&
      ((value as Json).kind === 'linkedHas' || Object.values(value).some(asks));
/** Does an action look for such a record, itself or in "asked only when"? */
export const declaresLinkedHas = (revision: unknown): boolean =>
  rows(revision, 'formulaRules').some((rule) => asks(rule.askedWhen)) ||
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((move) => asks(move.conditions)),
  );
