import { z } from 'zod';

import {
  EngineRoleSourceSchema,
  compiledRoleSource,
  isPlainRoleSource,
  isRequiredLink,
  isScopedExactGet,
  resolveEngineRoleSource,
  selects,
  type EngineRoleSource,
  type ResolvedRoleSource,
} from './engine-role-source.js';
import type { AuthoredBillingPlan } from './billing.js';
import { canonicalZone } from './date-time-field.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * G1: billing's agreed-interval roles through the shared engine-role
 * resolver. The customer is a required text field or a required link; the
 * currency a required three-letter text; the start and end a stored instant
 * or a logical dateTime; the quantity a required exact number. Each may sit
 * on the billed record or, for a billed line, on its parent, read through the
 * quote's declared `parent` get. The plan's bytes never change: the IDs it
 * already names are resolved, and the compiled read of each role rides in the
 * surface manifest beside the plans only when one is not a plain stored value
 * of the billed record (so earlier releases keep their bytes and reader).
 */
const id = z.string().min(1).max(160);
export const BillingRoleBindingSchema = z.strictObject({
  planId: id,
  version: id,
  roles: z.strictObject({
    customer: EngineRoleSourceSchema,
    currency: EngineRoleSourceSchema,
    start: EngineRoleSourceSchema,
    end: EngineRoleSourceSchema,
    quantity: EngineRoleSourceSchema.optional(),
    // A period meter's reading instants: stored or logical, on the record.
    openingInstant: EngineRoleSourceSchema.optional(),
    closingInstant: EngineRoleSourceSchema.optional(),
  }),
});
export type BillingRoleBinding = z.infer<typeof BillingRoleBindingSchema>;
export type BillingRoles = BillingRoleBinding['roles'];
export const BillingRoleBindingsSchema = z.array(BillingRoleBindingSchema);

/** The quote read model's dependency that reads the billed line's parent. */
export const BILLING_PARENT_QUERY_KEY = 'parent';

type Def = VersionedNormalizedApplicationPackage;

/**
 * The roles of one bound plan, or undefined when they cannot bind
 * (BILLING_SOURCE_FIELDS_REQUIRED). The source and quote queries' own rules
 * (scope, grants, read model) are the caller's.
 */
export function billingPlanRoles(
  def: Def,
  plan: AuthoredBillingPlan,
): BillingRoles | undefined {
  if (def.languageVersion !== 'v6') return undefined;
  const b = plan.bindings;
  const interval = b?.agreedInterval;
  if (!b || !interval) return undefined;
  const query = (queryId: string | undefined) =>
    queryId === undefined
      ? undefined
      : def.queries.find((q) => q.queryId === queryId);
  const source = query(b.evidenceQueryId);
  const outer = query(b.quoteQueryId);
  if (
    !source ||
    !isScopedExactGet(source, source.sourceEntity.targetId) ||
    outer?.queryType !== 'get'
  )
    return undefined;
  const subject = source.sourceEntity.targetId;
  const model = 'readModel' in outer ? outer.readModel : undefined;
  const parentQueryId = model?.queries[BILLING_PARENT_QUERY_KEY]?.targetId;
  const parentQuery = query(parentQueryId);
  let readsParent = false;
  const read = (sourceId: string | undefined) => {
    if (sourceId === undefined) return undefined;
    const resolved = resolveEngineRoleSource(def, subject, sourceId);
    if (!resolved) return undefined;
    if (resolved.parentRelation) {
      // The parent is read by its own scoped get, under a read grant on it.
      const permission = def.permissions.find(
        (p) => p.permissionId === parentQuery?.permission.targetId,
      );
      if (
        !isScopedExactGet(parentQuery, resolved.holderEntityId) ||
        permission?.lifecycle !== 'active' ||
        permission.action !== 'read' ||
        permission.resource.targetId !== resolved.holderEntityId
      )
        return undefined;
      readsParent = true;
    }
    if (
      resolved.kind === 'field' &&
      !selects(resolved.parentRelation ? parentQuery : source, sourceId)
    )
      return undefined;
    return resolved;
  };
  const field = (r: ResolvedRoleSource | undefined) =>
    r?.kind === 'field' ? r.field : undefined;
  // A value of the billed record itself is also attested by the quote read.
  const attested = (r: ResolvedRoleSource | undefined, sourceId: string) =>
    r?.kind !== 'field' ||
    r.parentRelation !== undefined ||
    selects(outer, sourceId);
  const text = (r: ResolvedRoleSource | undefined) => {
    const f = field(r);
    return f?.fieldType.kind === 'textFieldType' && f.presence === 'required'
      ? f.fieldType
      : undefined;
  };
  const customer = read(interval.customerFieldId);
  const currency = read(interval.currencyFieldId);
  const start = read(interval.startFieldId);
  const end = read(interval.endFieldId);
  const quantity = read(interval.quantityFieldId);
  const logicalBound = (r: ResolvedRoleSource | undefined) =>
    r?.kind === 'field' && r.logical;
  const instant = (r: ResolvedRoleSource | undefined) =>
    field(r)?.fieldType.kind === 'dateTimeFieldType';
  // B7: a bound record quantity is a required exact number, in the service
  // unit when it carries one.
  const quantityType = field(quantity)?.fieldType;
  if (
    interval.customerFieldId === interval.currencyFieldId ||
    interval.startFieldId === interval.endFieldId ||
    // A line's link to its own header names the document, never a party.
    !(
      text(customer) !== undefined ||
      (customer?.kind === 'link' &&
        isRequiredLink(customer.relation) &&
        customer.relation.ownership !== 'parentScopedChild')
    ) ||
    !attested(customer, interval.customerFieldId) ||
    text(currency)?.maximumLength !== 3 ||
    !attested(currency, interval.currencyFieldId) ||
    !instant(start) ||
    !instant(end) ||
    // A logical bound's captured zone is a canonical IANA name, compared by
    // spelling with the plan's: a plan zone it can never equal would refuse
    // every quote.
    ((logicalBound(start) || logicalBound(end)) &&
      canonicalZone(interval.zone) !== interval.zone) ||
    (interval.quantityFieldId !== undefined &&
      (field(quantity)?.presence !== 'required' ||
        !(
          quantityType?.kind === 'integerFieldType' ||
          ((quantityType?.kind === 'exactDecimalFieldType' ||
            (quantityType?.kind === 'quantityFieldType' &&
              quantityType.baseUnit.targetId === plan.serviceUnit)) &&
            quantityType.scale <= 9 &&
            quantityType.precision - quantityType.scale <= 18)
        ))) ||
    // A parent get that no role reads would be declared and never read.
    (parentQueryId !== undefined && !readsParent)
  )
    return undefined;
  const compiled = (r: ResolvedRoleSource, sourceId: string) =>
    compiledRoleSource(r, sourceId, parentQueryId);
  // A period meter's reading instants sit on the billed record with its
  // readings (the compiler rules the readings); either may be logical.
  const arrears = b.arrearsSource;
  const meter: Partial<BillingRoles> = {};
  if (arrears?.kind === 'periodMeter')
    for (const [role, sourceId] of [
      ['openingInstant', arrears.openingInstantFieldId],
      ['closingInstant', arrears.closingInstantFieldId],
    ] as const) {
      const r = resolveEngineRoleSource(def, subject, sourceId);
      if (
        r?.kind !== 'field' ||
        r.parentRelation ||
        r.field.fieldType.kind !== 'dateTimeFieldType' ||
        !selects(source, sourceId) ||
        (r.logical && canonicalZone(interval.zone) !== interval.zone)
      )
        return undefined;
      meter[role] = compiled(r, sourceId);
    }
  return {
    ...meter,
    customer: compiled(customer!, interval.customerFieldId),
    currency: compiled(currency!, interval.currencyFieldId),
    start: compiled(start!, interval.startFieldId),
    end: compiled(end!, interval.endFieldId),
    ...(quantity && {
      quantity: compiled(quantity, interval.quantityFieldId!),
    }),
  };
}

/** Whether any role is read other than as a stored value of the record. */
export function readsBeyondRecord(roles: BillingRoles): boolean {
  return !Object.values(roles).every(
    (role) => role === undefined || isPlainRoleSource(role),
  );
}

/**
 * The compiled role reads the surface manifest carries: one entry per bound
 * plan that reads beyond its record, sorted by plan and version. Null when a
 * bound plan's roles cannot bind (the compiler refuses that release).
 */
export function billingRoleBindings(def: Def): BillingRoleBinding[] | null {
  if (def.languageVersion !== 'v6') return [];
  const out: BillingRoleBinding[] = [];
  for (const plan of def.billingPlans ?? []) {
    if (!plan.bindings?.agreedInterval) continue;
    const roles = billingPlanRoles(def, plan);
    if (!roles) return null;
    if (readsBeyondRecord(roles))
      out.push({ planId: plan.id, version: plan.version, roles });
  }
  return out.sort((a, b) =>
    a.planId !== b.planId
      ? a.planId < b.planId
        ? -1
        : 1
      : a.version < b.version
        ? -1
        : a.version > b.version
          ? 1
          : 0,
  );
}

/** The roles a plan reads at runtime: its compiled reads, or plain values. */
export function runtimeBillingRoles(
  plan: AuthoredBillingPlan,
  bindings: readonly BillingRoleBinding[],
): BillingRoles | undefined {
  const interval = plan.bindings?.agreedInterval;
  if (!interval) return undefined;
  const compiled = bindings.find(
    (b) => b.planId === plan.id && b.version === plan.version,
  );
  if (compiled) return compiled.roles;
  const plain = (sourceId: string): EngineRoleSource => ({
    sourceId,
    read: 'value',
  });
  return {
    customer: plain(interval.customerFieldId),
    currency: plain(interval.currencyFieldId),
    start: plain(interval.startFieldId),
    end: plain(interval.endFieldId),
    ...(interval.quantityFieldId !== undefined && {
      quantity: plain(interval.quantityFieldId),
    }),
    ...(plan.bindings?.arrearsSource?.kind === 'periodMeter' && {
      openingInstant: plain(plan.bindings.arrearsSource.openingInstantFieldId),
      closingInstant: plain(plan.bindings.arrearsSource.closingInstantFieldId),
    }),
  };
}
