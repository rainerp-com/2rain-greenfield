import type { Pool } from 'pg';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import { isStaffFieldType } from '../../canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
  releaseAuthored,
  customizationTargets,
  parseCustomizationPatch,
} from '@north-star/customization';
import type { RecordFileImportGateway } from '../../runtime/src/record-file-import.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type {
  PostgresCustomizationService,
  StaffReviewSubmit,
  StaffReviewWithheld,
} from './customization-service.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import { staffDraftSteps, staffPreviewBase } from './staff-draft-steps.js';
import { activeStaffDefinition } from './staff-field-preview.js';

/**
 * AI-IMPORT-S1: a file's column with no field becomes the Builder's ordinary
 * `addField` change (the member its own form writes: a name and a type, an
 * optional field on the record's page) and nothing else. The three steps are
 * the Builder's: preview, Save draft, Send for review, each its own request,
 * each repeating the author's live right to propose changes. It never
 * approves, activates or imports; a different change, person, release or
 * record type cannot reuse a token.
 */
export function staffImportField(
  pool: Pool,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit: StaffReviewSubmit;
    readonly withheld?: StaffReviewWithheld;
  },
): NonNullable<RecordFileImportGateway['field']> {
  return async (view, entityId, field) => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    // No row without the live grant to propose changes to the application.
    const bytes = await withTrustedRequestRead(pool, context, (client) =>
      activeStaffDefinition(client, context, view),
    );
    if (!bytes) return null;
    const definition = parseNormalizedApplicationPackageJson(bytes);
    const entity = customizationTargets(
      definition as unknown as Parameters<typeof customizationTargets>[0],
    ).recordTypes.find((candidate) => candidate.entityId === entityId);
    if (!entity) return null;
    const invalid = { status: 'invalid' as const, entityLabel: entity.label };
    const label = field.label.trim();
    if (!isStaffFieldType(field.type)) return invalid;
    const parsed = parseCustomizationPatch({
      kind: 'addField',
      entity: entityId,
      field: { type: field.type, label },
      screens: 'record',
    });
    if (
      parsed.status !== 'parsed' ||
      applyCustomizationPatches(
        releaseAuthored(definition) as unknown as Record<string, unknown>,
        [parsed.patch],
        undefined,
        true,
      ).status !== 'applied'
    )
      return invalid;
    const generation = staffPreviewBase(view);
    return {
      status: 'preview',
      entityLabel: entity.label,
      field: { label, type: field.type },
      ...staffDraftSteps({
        key: drafts.key,
        signedAs: {
          draft: 'northstar.file-import-field/v1',
          review: 'northstar.file-import-field-review/v1',
        },
        context,
        generation,
        previewed: [parsed.patch],
        write: () => drafts.write(parsed.patch, context, generation),
        send: (patchId) => drafts.submit(patchId, context, generation),
        withheld: drafts.withheld,
      }),
    };
  };
}
