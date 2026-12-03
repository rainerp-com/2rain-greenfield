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
