import { z } from 'zod';
import type { SingleCustomizationPatch } from './patch.js';
import { slug } from './apply/shared.js';
import {
  CUSTOMER_LINK_DAYS,
  CUSTOMER_LINK_READ_DAYS,
  customerLinkLifeRefusal,
  LINK_DAYS_REFUSAL,
  READ_DAYS_REFUSAL,
} from '../../canonical-model/src/documents.js';

export interface CustomerLinkTarget {
  readonly entityId: string;
  readonly label: string;
  readonly templateId: string;
  readonly revisionId: string;
  readonly publication: string;
  readonly fields: readonly { id: string; label: string }[];
  readonly recipients: readonly { relationId: string; label: string }[];
  /** X14 Decide: ordinary moves of this record type a customer may make. */
  readonly moves?: readonly {
    operationId: string;
    label: string;
    from: string;
    to: string;
  }[];
  /** X14 Sign: signature slots of this record type that sign this template. */
  readonly signatureSlots?: readonly { fieldId: string; label: string }[];
}

export const CustomerLinkChoice = z.strictObject({
  kind: z.literal('declareCustomerLink'),
  label: z.string().trim().min(1).max(80),
  revisionId: z.string().min(1).max(180),
  contactRelationId: z.string().min(1).max(180),
  maximumLifetimeHours: z.number().int().min(1).max(24),
  // LINK-DAYS-1: in place of the hours, for a link that asks for a yes or no.
  maximumLifetimeDays: z
    .number()
    .int()
    .min(1)
    .max(CUSTOMER_LINK_DAYS)
    .optional(),
  // READ-LINK-90-1: how long it can be read, from the sending.
  readableDays: z.number().int().min(1).max(CUSTOMER_LINK_READ_DAYS).optional(),
  // X14 Decide: both listed moves, one per outcome, or neither for a View.
  approveOperationId: z.string().min(1).max(180).optional(),
  declineOperationId: z.string().min(1).max(180).optional(),
  // X14 Sign: a listed signature slot; the recipient signs at position 1.
  signatureFieldId: z.string().min(1).max(180).optional(),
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
  const decide =
    choice.approveOperationId !== undefined ||
    choice.declineOperationId !== undefined;
  const listed = (operationId: string | undefined) =>
    target.moves?.some((m) => m.operationId === operationId) === true;
  if (
    decide &&
    (!listed(choice.approveOperationId) ||
      !listed(choice.declineOperationId) ||
      choice.approveOperationId === choice.declineOperationId)
  )
    throw new Error(
      'Choose two different listed moves of this record: one to approve and one to decline.',
    );
  const sign = choice.signatureFieldId !== undefined;
  if (sign && decide)
    throw new Error(
      'A customer link either asks for a signature or for a decision, not both.',
    );
  if (
    sign &&
    !target.signatureSlots?.some((s) => s.fieldId === choice.signatureFieldId)
  )
    throw new Error('Choose a signature slot listed for this publication.');
  if (choice.maximumLifetimeDays !== undefined && !decide)
    throw new Error(LINK_DAYS_REFUSAL);
  if (choice.readableDays !== undefined && sign)
    throw new Error(READ_DAYS_REFUSAL);
  const publication = {
    templateId: target.templateId,
    revisionId: target.revisionId,
    disclosedFieldIds: target.fields.map((f) => f.id),
    includeCompanyName: true as const,
  };
  const [namespace, local] = target.entityId.split(':entity.');
  const link: ReturnType<typeof draftCustomerLink> = {
    kind: choice.kind,
    schemaVersion: 'northstar.customer-link/v1',
    label: choice.label,
    definitionId: `${namespace}:link.custom_${local}_${slug(choice.label)}`,
    entityId: target.entityId,
    contactRelationId: choice.contactRelationId,
    maximumLifetimeHours:
      choice.maximumLifetimeDays === undefined
        ? choice.maximumLifetimeHours
        : choice.maximumLifetimeDays * 24,
    ...(choice.readableDays === undefined
      ? {}
      : { readableDays: choice.readableDays }),
    purpose: sign
      ? {
          kind: 'sign',
          ...publication,
          fieldId: choice.signatureFieldId!,
          position: 1,
        }
      : decide
        ? {
            kind: 'decide',
            ...publication,
            approveOperationId: choice.approveOperationId!,
            declineOperationId: choice.declineOperationId!,
          }
        : { kind: 'view', ...publication },
  };
  const refused = customerLinkLifeRefusal(link);
  if (refused) throw new Error(refused);
  return link;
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

/**
 * AI-BUILDER-PARITY-1: what the AI drafter accepts for a customer link, the
 * union of the two Customize forms' choices (Share an update / Decide / Sign,
 * and Request files). The drafter reads this only as its tool description;
 * draftCustomerLinkFromInput hands the choice to the very builder the screen
 * calls, by the screen's own rule (a files field named means Request files).
 */
export const CustomerLinkDrafterInput = z.strictObject({
  kind: z.literal('declareCustomerLink'),
  label: z.string().trim().min(1).max(80),
  revisionId: z.string().min(1).max(180).optional(),
  contactRelationId: z.string().min(1).max(180),
  maximumLifetimeHours: z.number().int().min(1).max(24),
  maximumLifetimeDays: z
    .number()
    .int()
    .min(1)
    .max(CUSTOMER_LINK_DAYS)
    .optional(),
  // READ-LINK-90-1: how long it can be read, from the sending.
  readableDays: z.number().int().min(1).max(CUSTOMER_LINK_READ_DAYS).optional(),
  approveOperationId: z.string().min(1).max(180).optional(),
  declineOperationId: z.string().min(1).max(180).optional(),
  signatureFieldId: z.string().min(1).max(180).optional(),
  fieldId: z.string().min(1).max(180).optional(),
  categoryIds: z.array(z.string().min(1).max(180)).min(1).max(4).optional(),
});

export function draftCustomerLinkFromInput(
  targets: {
    readonly customerLinkTargets?: readonly CustomerLinkTarget[];
    readonly customerUploadTargets?: readonly CustomerUploadTarget[];
  },
  value: unknown,
): Extract<SingleCustomizationPatch, { kind: 'declareCustomerLink' }> {
  const fieldId =
    value && typeof value === 'object'
      ? (value as { fieldId?: unknown }).fieldId
      : undefined;
  return fieldId !== undefined && fieldId !== ''
    ? draftCustomerUploadLink(targets.customerUploadTargets ?? [], value)
    : draftCustomerLink(targets.customerLinkTargets ?? [], value);
}
