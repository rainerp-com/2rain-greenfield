import { z } from 'zod';
import type { SingleCustomizationPatch } from './patch.js';
import { slug } from './apply/shared.js';

export interface CustomerLinkTarget {
  readonly entityId: string;
  readonly label: string;
  readonly templateId: string;
  readonly revisionId: string;
  readonly publication: string;
  readonly fields: readonly { id: string; label: string }[];
  readonly recipients: readonly { relationId: string; label: string }[];
}

export const CustomerLinkChoice = z.strictObject({
  kind: z.literal('declareCustomerLink'),
  label: z.string().trim().min(1).max(80),
  revisionId: z.string().min(1).max(180),
  contactRelationId: z.string().min(1).max(180),
  maximumLifetimeHours: z.number().int().min(1).max(24),
});

export function draftCustomerLink(
  targets: readonly CustomerLinkTarget[],
  value: unknown,
): Extract<SingleCustomizationPatch, { kind: 'declareCustomerLink' }> {
  const choice = CustomerLinkChoice.parse(value);
  const target = targets.find(
    (t) =>
      t.revisionId === choice.revisionId &&
      t.recipients.some((r) => r.relationId === choice.contactRelationId),
  );
  if (!target)
    throw new Error(
      'Choose a current publication and a recipient relation on its record.',
    );
  const [namespace, local] = target.entityId.split(':entity.');
  return {
    kind: choice.kind,
    schemaVersion: 'northstar.customer-link/v1',
    label: choice.label,
    definitionId: `${namespace}:link.custom_${local}_${slug(choice.label)}`,
    entityId: target.entityId,
    contactRelationId: choice.contactRelationId,
    maximumLifetimeHours: choice.maximumLifetimeHours,
    purpose: {
      kind: 'view',
      templateId: target.templateId,
      revisionId: target.revisionId,
      disclosedFieldIds: target.fields.map((f) => f.id),
      includeCompanyName: true,
    },
  };
}

// X14 slice 2 · Submit files. A files field with at least one customer
// category, on a record type with a stored contact relation, can be requested.
export interface CustomerUploadTarget {
  readonly entityId: string;
  readonly label: string;
  readonly fieldId: string;
  readonly fieldLabel: string;
  readonly categories: readonly { id: string; label: string }[];
  readonly recipients: readonly { relationId: string; label: string }[];
}

type Json = Record<string, unknown>;
export function customerUploadTargets(definition: {
  readonly entities: readonly Json[];
  readonly relations?: readonly Json[];
  readonly documentFields?: readonly Json[] | undefined;
  readonly documentCategories?: readonly Json[] | undefined;
}): CustomerUploadTarget[] {
  const label = (entityId: string) =>
    String(
      definition.entities.find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  return (definition.documentFields ?? []).flatMap((field) => {
    const entityId = String(field.entityId);
    const allowed = (field.allowedCategoryIds ?? []) as readonly string[];
    const categories = (definition.documentCategories ?? []).flatMap((c) =>
      c.fieldId === field.fieldId &&
      c.visibility === 'customer' &&
      allowed.includes(String(c.categoryId))
        ? [{ id: String(c.categoryId), label: String(c.label) }]
        : [],
    );
    const recipients = (definition.relations ?? []).flatMap((r) =>
      r.lifecycle === 'active' &&
      r.ownership === 'reference' &&
      Boolean(r.recipientScope) &&
      r.cardinality === 'manyToOne' &&
      (r.sourceEntity as Json).targetId === entityId
        ? [
            {
              relationId: String(r.relationId),
              label: label(String((r.targetEntity as Json).targetId)),
            },
          ]
        : [],
    );
    return field.lifecycle === 'retired' ||
      !categories.length ||
      !recipients.length
      ? []
      : [
          {
            entityId,
            label: label(entityId),
            fieldId: String(field.fieldId),
            fieldLabel: String(field.label),
            categories,
            recipients,
          },
        ];
  });
}

export const CustomerUploadChoice = z.strictObject({
  kind: z.literal('declareCustomerLink'),
  label: z.string().trim().min(1).max(80),
  fieldId: z.string().min(1).max(180),
  categoryIds: z.array(z.string().min(1).max(180)).min(1).max(4),
  contactRelationId: z.string().min(1).max(180),
  maximumLifetimeHours: z.number().int().min(1).max(24),
});

export function draftCustomerUploadLink(
  targets: readonly CustomerUploadTarget[],
  value: unknown,
): Extract<SingleCustomizationPatch, { kind: 'declareCustomerLink' }> {
  const choice = CustomerUploadChoice.parse(value);
  const target = targets.find(
    (t) =>
      t.fieldId === choice.fieldId &&
      t.recipients.some((r) => r.relationId === choice.contactRelationId) &&
      choice.categoryIds.every((id) => t.categories.some((c) => c.id === id)),
  );
  if (!target)
    throw new Error(
      'Choose customer categories of a files field and a recipient relation on its record.',
    );
  const [namespace, local] = target.entityId.split(':entity.');
  return {
    kind: choice.kind,
    schemaVersion: 'northstar.customer-link/v1',
    label: choice.label,
    definitionId: `${namespace}:link.custom_${local}_${slug(choice.label)}`,
    entityId: target.entityId,
    contactRelationId: choice.contactRelationId,
    maximumLifetimeHours: choice.maximumLifetimeHours,
    purpose: {
      kind: 'submitFiles',
      fieldId: target.fieldId,
      categoryIds: [...new Set(choice.categoryIds)],
    },
  };
}
