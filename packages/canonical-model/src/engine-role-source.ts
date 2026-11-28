import { z } from 'zod';

import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * G1: where an engine role reads its value. One resolver for every engine.
 *
 * An engine binds to one record type, its SUBJECT: the record billed, the
 * item owed, the booking owner. Each role the engine reads (who is billed or
 * owes, which currency, when a service starts and ends, how many) names ONE
 * stable ID. The resolver finds what that ID is from the definition, never
 * from its spelling:
 *
 * - a stored field of the subject: its stored value. A logical `dateTime`
 *   field (ADR-0087) reads as its stored UTC instant, with its captured zone
 *   beside it, never as its civil wall time;
 * - a to-one link of the subject: the linked record's ID, read from the
 *   subject's own stored link (a customer is a link to a party, not a text
 *   code);
 * - either of those on the subject's PARENT, reached through the subject's own
 *   required parent-scoped relation: a line reads its header.
 *
 * Contracts, orders, subscriptions, work orders, folios and timesheets bind
 * their engines this way; a line inherits its document's customer, currency
 * and dates. Each engine still rules what TYPE each role must be (billing's
 * customer is a required text field or a required link; its currency a
 * three-letter code); the resolver only says where the value is and how it
 * is read.
 *
 * Deliberately narrower: one hop, and only through the parent-scoped
 * relation. A parent-scoped child belongs to its parent's company and is read
 * under the same company scope, so the hop cannot leave the company. A
 * reference link may reach another company's or a shared record and would
 * need its own fence; reading through arbitrary to-one links is G16.
 */
const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

/** How the runtime reads one role, as the compiler resolved it. */
export const EngineRoleSourceSchema = z.strictObject({
  sourceId: id,
  // value: the stored value; instant: a logical dateTime's stored instant and
  // captured zone; linkTarget: the stored target record ID of a to-one link.
  read: z.enum(['value', 'instant', 'linkTarget']),
  // Present when the role is a value of the subject's parent: the subject's
  // parent-scoped relation and the declared company-scoped get that reads the
  // parent under the caller's own grants.
  parent: z.strictObject({ relationId: id, queryId: id }).optional(),
});
export type EngineRoleSource = z.infer<typeof EngineRoleSourceSchema>;

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = PackageV6['fields'][number];
type Relation = PackageV6['relations'][number];
type Query = PackageV6['queries'][number];

export type ResolvedRoleSource = (
  | { readonly kind: 'field'; readonly field: Field; readonly logical: boolean }
  | { readonly kind: 'link'; readonly relation: Relation }
) & {
  /** The record type that holds the value: the subject or its parent. */
  readonly holderEntityId: string;
  /** The subject's parent-scoped relation, when the holder is the parent. */
  readonly parentRelation?: Relation;
};

/** The subject's one active, required parent-scoped relation to `parent`. */
export function parentRelationOf(
  def: VersionedNormalizedApplicationPackage,
  subjectEntityId: string,
  parentEntityId: string,
): Relation | undefined {
  if (def.languageVersion !== 'v6') return undefined;
  const found = def.relations.filter(
    (r) =>
      r.lifecycle === 'active' &&
      r.ownership === 'parentScopedChild' &&
      r.required &&
      r.cardinality === 'manyToOne' &&
      r.sourceEntity.targetId === subjectEntityId &&
      r.targetEntity.targetId === parentEntityId,
  );
  return found.length === 1 ? found[0] : undefined;
}

/**
 * Resolves one role's ID against the subject. Undefined when the ID is not an
 * active field or link of the subject or of its parent.
 */
export function resolveEngineRoleSource(
  def: VersionedNormalizedApplicationPackage,
  subjectEntityId: string,
  sourceId: string,
): ResolvedRoleSource | undefined {
  if (def.languageVersion !== 'v6') return undefined;
  const logical = new Set((def.dateTimeFields ?? []).map((d) => d.fieldId));
  // An ID that names both a field and a relation is ambiguous: no read.
  if (
    def.fields.some((f) => f.fieldId === sourceId) &&
    def.relations.some((r) => r.relationId === sourceId)
  )
    return undefined;
  const field = def.fields.find(
    (f) => f.fieldId === sourceId && f.lifecycle === 'active',
  );
  const relation = field
    ? undefined
    : def.relations.find(
        (r) =>
          r.relationId === sourceId &&
          r.lifecycle === 'active' &&
          r.cardinality === 'manyToOne',
      );
  const holderEntityId = field
    ? field.entity.targetId
    : relation?.sourceEntity.targetId;
  if (holderEntityId === undefined) return undefined;
  const base = field
    ? {
        kind: 'field' as const,
        field,
        logical: logical.has(field.fieldId),
        holderEntityId,
      }
    : { kind: 'link' as const, relation: relation!, holderEntityId };
  if (holderEntityId === subjectEntityId) return base;
  // A role of the parent is reached only through the subject's own relation.
  const parentRelation = parentRelationOf(def, subjectEntityId, holderEntityId);
  return parentRelation ? { ...base, parentRelation } : undefined;
}

/** A required, active to-one link: the only link a role may name. */
export function isRequiredLink(relation: Relation): boolean {
  return (
    relation.lifecycle === 'active' &&
    relation.cardinality === 'manyToOne' &&
    relation.required
  );
}

/**
 * The company-scoped exact get a role's holder is read through: an active
 * get with no read model and one company, on the holder's record type.
 */
export function isScopedExactGet(
  query: Query | undefined,
  entityId: string,
): query is Query & { queryType: 'get' } {
  return (
    query?.queryType === 'get' &&
    query.lifecycle === 'active' &&
    !('readModel' in query && query.readModel) &&
    query.legalEntityScope?.cardinality === 'exactlyOne' &&
    query.sourceEntity.targetId === entityId
  );
}

/** Whether a field role's value is among the reading query's selections. */
export function selects(query: Query | undefined, fieldId: string): boolean {
  return Boolean(
    query &&
    'selections' in query &&
    query.selections.some((s) => s.field.targetId === fieldId),
  );
}

/** The compiled read of a resolved role. */
export function compiledRoleSource(
  resolved: ResolvedRoleSource,
  sourceId: string,
  parentQueryId: string | undefined,
): EngineRoleSource {
  return {
    sourceId,
    read:
      resolved.kind === 'link'
        ? 'linkTarget'
        : resolved.logical
          ? 'instant'
          : 'value',
    ...(resolved.parentRelation &&
      parentQueryId && {
        parent: {
          relationId: resolved.parentRelation.relationId,
          queryId: parentQueryId,
        },
      }),
  };
}

/** A role read exactly as before G1: a stored value of the subject itself. */
export function isPlainRoleSource(source: EngineRoleSource): boolean {
  return source.read === 'value' && source.parent === undefined;
}
