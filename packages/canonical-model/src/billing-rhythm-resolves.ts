import type { AuthoredBillingPlan } from './billing.js';
import type { RhythmFields } from './billing-rhythm.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * RHYTHM-CUSTOMER-1: whether `bindings.rhythm` asks what it says, all by
 * declaration: first the billed type, then, for a line, the record it belongs
 * to; last the record type the plan's customer link names; and each says it in
 * live fields of its own of the right kind. Never read by spelling.
 */
export function rhythmResolves(
  def: VersionedNormalizedApplicationPackage,
  plan: AuthoredBillingPlan,
  subject: string,
): boolean {
  const rhythm = plan.bindings?.rhythm;
  if (!rhythm || def.languageVersion !== 'v6') return false;
  const says = (one: RhythmFields) => {
    const holds = (fieldId: string, kind: string) =>
      def.fields.some(
        (f) =>
          f.fieldId === fieldId &&
          f.entity.targetId === one.entityId &&
          f.lifecycle === 'active' &&
          f.fieldType.kind === kind,
      );
    return (
      one.daysFieldId !== one.dayFieldId &&
      one.doneFieldId !== one.aheadFieldId &&
      holds(one.daysFieldId, 'integerFieldType') &&
      holds(one.dayFieldId, 'integerFieldType') &&
      holds(one.doneFieldId, 'booleanFieldType') &&
      (one.aheadFieldId === undefined ||
        holds(one.aheadFieldId, 'booleanFieldType'))
    );
  };
  const linkedBy = (relationId: string | undefined) =>
    def.relations.find(
      (r) => r.relationId === relationId && r.lifecycle === 'active',
    )?.targetEntity.targetId;
  const within = plan.bindings?.drafts?.within;
  const asked = [
    subject,
    ...(within ? [linkedBy(within.relationId)] : []),
    linkedBy(plan.bindings?.agreedInterval?.customerFieldId),
  ];
  const named = [...rhythm.records, rhythm.customer];
  return (
    named.length === asked.length &&
    named.every((one, at) => one.entityId === asked[at] && says(one))
  );
}
