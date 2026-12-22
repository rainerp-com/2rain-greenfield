import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import { isStaffFieldType } from '../../canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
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
import { ACTIVE_STAFF_DEFINITION_SQL } from './staff-field-preview.js';
import { staffReviewNotSent, staffReviewOffer } from './staff-refund-draft.js';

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
    const bytes = await withTrustedRequestRead(
      pool,
      context,
      async (client) =>
        (
          await client.query<{ desired_state: Buffer }>(
            ACTIVE_STAFF_DEFINITION_SQL,
            [
              context.tenantId,
              context.environmentId,
              view.pointer.pointerId,
              view.pointer.fence,
              view.release.releaseId,
              view.release.contentHash,
            ],
          )
        ).rows[0]?.desired_state,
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
        canonicalAuthoredProjection(definition) as unknown as Record<
          string,
          unknown
        >,
        [parsed.patch],
        undefined,
        true,
      ).status !== 'applied'
    )
      return invalid;
    const generation = {
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    const digest = createHmac('sha256', drafts.key)
      .update('northstar.file-import-field/v1\0')
      .update(
        JSON.stringify([
          context.tenantId,
          context.environmentId,
          context.principalId,
          generation,
          parsed.patch,
        ]),
      )
      .digest();
    const signature = (patchId: string) =>
      createHmac('sha256', drafts.key)
        .update('northstar.file-import-field-review/v1\0')
        .update(digest)
        .update(patchId)
        .digest();
    const code = (error: unknown) =>
      error instanceof Error && 'code' in error ? error.code : undefined;
    return {
      status: 'preview',
      entityLabel: entity.label,
      field: { label, type: field.type },
      token: digest.toString('hex'),
      async save(supplied) {
        if (!/^[a-f0-9]{64}$/u.test(supplied)) return 'refused';
        if (!timingSafeEqual(Buffer.from(supplied, 'hex'), digest))
          return 'stale';
        let outcome: Awaited<ReturnType<typeof drafts.write>>;
        try {
          outcome = await drafts.write(parsed.patch, context, generation);
        } catch (error) {
          if (code(error) === 'CUSTOMIZE_ACTIVATION_UNVERIFIED')
            return { status: 'notSent', message: (error as Error).message };
          throw error;
        }
        if (outcome.status === 'drafted') {
          const { patchId } = outcome;
          return staffReviewOffer(
            outcome.reused ? 'reused' : 'saved',
            patchId,
            context,
            drafts.withheld,
            () => patchId + '.' + signature(patchId).toString('hex'),
          );
        }
        return outcome.code === 'CUSTOMIZE_DRAFT_STALE' ? 'stale' : 'refused';
      },
      async submit(supplied) {
        const parts =
          /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(
            supplied,
          );
        if (!parts) return 'refused';
        const patchId = parts[1]!;
        if (!timingSafeEqual(Buffer.from(parts[2]!, 'hex'), signature(patchId)))
          return 'stale';
        try {
          await drafts.submit(patchId, context, generation);
          return 'submitted';
        } catch (error) {
          if (code(error) === 'CUSTOMIZE_DRAFT_STALE') return 'stale';
          const notSent = staffReviewNotSent(error);
          if (notSent) return notSent;
          throw error;
        }
      },
    };
  };
}
