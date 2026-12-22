import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import {
  canonicalize,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  customizationTargets,
  parseCustomizationPatch,
  templatePatchFromForm,
  type DocumentTemplateTarget,
} from '@north-star/customization';
import { DocumentTemplateRevisionSchema } from '../../canonical-model/src/document-template-schema.js';
import {
  DocumentRequestError,
  type DocumentDesignPreview,
  type DocumentGateway,
  type DocumentTarget,
} from '../../runtime/src/document-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  PostgresCustomizationService,
  StaffReviewSubmit,
  StaffReviewWithheld,
} from './customization-service.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import { ACTIVE_STAFF_DEFINITION_SQL } from './staff-field-preview.js';
import {
  staffReviewNotSent,
  staffReviewOffer,
  type StaffReviewNotSent,
} from './staff-refund-draft.js';

/** What the design form shows and offers for one record. */
export interface StaffDocumentDesign {
  readonly target: DocumentTemplateTarget;
  /** Why the submitted choices make no document; nothing was drafted. */
  readonly refusal?: string;
  /** The document as this record would print it, or why it cannot. */
  readonly shown?: DocumentDesignPreview | { readonly unavailable: string };
  readonly draft?: {
    readonly token: string;
    save(token: string): Promise<
      | 'stale'
      | { readonly status: 'refused'; readonly message: string }
      | {
          readonly status: 'saved' | 'reused';
          readonly reviewToken: string;
        }
      | { readonly status: 'saved' | 'reused'; readonly withheld: string }
    >;
    submit(
      token: string,
    ): Promise<'submitted' | 'stale' | 'refused' | StaffReviewNotSent>;
  };
}

/**
 * OWNER-PRINT-1: the document design form of the signed-in Customize, opened
 * from a record and shown with that record's own values. Each call is one
 * signed-in request: it takes the person's view, the record and the form's
 * plain choices, never a change. The same builder the AI drafter uses turns
 * them into one ordinary `addDocumentTemplateRevision` on the verified
 * release the view pins; the token binds that change to this person, record
 * type and generation. Saving goes through the staff draft writer, which
 * checks the author's right and the generation again, and nothing prints
 * until an approver publishes it.
 */
export function staffDocumentDesign(
  pool: Pool,
  documents: Pick<DocumentGateway, 'previewDesign'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit: StaffReviewSubmit;
    readonly withheld?: StaffReviewWithheld;
  },
) {
  return async (
    view: RequestRuntimeView,
    record: DocumentTarget,
    form?: Readonly<Record<string, string>>,
  ): Promise<StaffDocumentDesign | 'unsupported' | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    const source = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        const { rows } = await client.query<{ desired_state: Buffer }>(
          ACTIVE_STAFF_DEFINITION_SQL,
          [
            context.tenantId,
            context.environmentId,
            view.pointer.pointerId,
            view.pointer.fence,
            view.release.releaseId,
            view.release.contentHash,
          ],
        );
        return rows.length === 1
          ? {
              definition: rows[0]!.desired_state,
              policyEpoch: snapshot.policyVersion,
            }
          : null;
      },
    );
    if (!source) return null;
    const definition = parseNormalizedApplicationPackageJson(source.definition);
    const surface = definition.surfaces.find(
      (entry) =>
        entry.surfaceId === record.surfaceId &&
        entry.surfaceRole === 'record' &&
        entry.lifecycle === 'active',
    );
    const query = definition.queries.find(
      ({ queryId }) => queryId === surface?.dataSource.targetId,
    );
    const target = customizationTargets(
      definition as unknown as Parameters<typeof customizationTargets>[0],
    ).documentTemplateTargets?.find(
      ({ entityId }) => entityId === query?.sourceEntity.targetId,
    );
    // A record type read only through an engine has no plain fields to print.
    if (!target) return query ? 'unsupported' : null;
    if (!form) return { target };

    // The same choices on the same release name the same revision, so the
    // preview, Save draft and Send for review rebuild one change.
    const key = createHash('sha256')
      .update(
        canonicalize([
          context.principalId,
          view.release.contentHash,
          target.entityId,
          form,
        ]),
      )
      .digest('hex');
    const revisionKey = [
      key.slice(0, 8),
      key.slice(8, 12),
      key.slice(12, 16),
      key.slice(16, 20),
      key.slice(20, 32),
    ].join('-');
    let change: ReturnType<typeof templatePatchFromForm>;
    try {
      change = templatePatchFromForm(form, target, revisionKey);
    } catch (error) {
      return {
        target,
        refusal:
          error instanceof Error ? error.message : 'Choose what to print.',
      };
    }
    const parsed = parseCustomizationPatch(change);
    const { kind, previousRevisionId, schemaVersion, ...body } = change;
    void [kind, previousRevisionId, schemaVersion];
    const revision = DocumentTemplateRevisionSchema.safeParse({
      ...body,
      schemaVersion: 'v6',
    });
    if (parsed.status !== 'parsed' || !revision.success)
      return {
        target,
        refusal: revision.success
          ? 'Check the choices on this form.'
          : revision.error.issues
              .map(({ path, message }) => [path.join(' '), message].join(': '))
              .join(' '),
      };

    const shown = await documents.previewDesign!(
      view,
      record,
      revision.data,
    ).catch((error: unknown) => {
      if (error instanceof DocumentRequestError)
        return { unavailable: error.message };
      throw error;
    });
    const generation = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    const token = createHmac('sha256', drafts.key)
      .update('northstar.staff-document-design/v1\0')
      .update(
        JSON.stringify([
          context.tenantId,
          context.environmentId,
          context.principalId,
          generation,
          change,
        ]),
      )
      .digest();
    const reviewSignature = (patchId: string) =>
      createHmac('sha256', drafts.key)
        .update('northstar.staff-document-design-review/v1\0')
        .update(token)
        .update(patchId)
        .digest();
    return {
      target,
      shown,
      draft: {
        token: token.toString('hex'),
        async save(supplied) {
          if (
            !/^[a-f0-9]{64}$/u.test(supplied) ||
            !timingSafeEqual(Buffer.from(supplied, 'hex'), token)
          )
            return 'stale';
          const outcome = await drafts.write(change, context, generation);
          if (outcome.status !== 'drafted')
            return 'code' in outcome && outcome.code === 'CUSTOMIZE_DRAFT_STALE'
              ? 'stale'
              : {
                  status: 'refused',
                  message: [
                    outcome.message,
                    ...('issues' in outcome ? (outcome.issues ?? []) : []),
                  ].join(' '),
                };
          return staffReviewOffer(
            outcome.reused ? 'reused' : 'saved',
            outcome.patchId,
            context,
            drafts.withheld,
            () =>
              outcome.patchId +
              '.' +
              reviewSignature(outcome.patchId).toString('hex'),
          );
        },
        async submit(supplied) {
          const parts =
            /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(
              supplied,
            );
          if (!parts) return 'refused';
          if (
            !timingSafeEqual(
              Buffer.from(parts[2]!, 'hex'),
              reviewSignature(parts[1]!),
            )
          )
            return 'stale';
          try {
            await drafts.submit(parts[1]!, context, generation);
            return 'submitted';
          } catch (error) {
            if (
              error instanceof Error &&
              'code' in error &&
              error.code === 'CUSTOMIZE_DRAFT_STALE'
            )
              return 'stale';
            const notSent = staffReviewNotSent(error);
            if (notSent) return notSent;
            throw error;
          }
        },
      },
    };
  };
}
