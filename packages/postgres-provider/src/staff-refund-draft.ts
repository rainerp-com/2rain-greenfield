import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import { matchesCustomerCreditRefund } from '@north-star/customization';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  PostgresCustomizationService,
  StaffPreviewBase,
  StaffPreviewConfirmation,
} from './customization-service.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import {
  ACTIVE_STAFF_DEFINITION_SQL,
  pairedBuilderEntity,
  staffRefundDisplay,
  staffRefundPreview,
  type PairedTarget,
} from './staff-field-preview.js';

// The request's token verifier is the only issuer. A caller can copy the
// payload but cannot reproduce the identity of the verified object. The
// service consumes it before its first await, including on failed submissions.
const verified = new WeakMap<
  StaffPreviewConfirmation,
  {
    readonly actor: ReturnType<typeof trustedContextForRequestRuntimeView>;
    readonly generation: StaffPreviewBase;
    readonly bytes: string;
  }
>();

export function consumeStaffConfirmation(
  proof: StaffPreviewConfirmation,
  actor: ReturnType<typeof trustedContextForRequestRuntimeView>,
  base: StaffPreviewBase,
): boolean {
  const binding = verified.get(proof);
  verified.delete(proof);
  return (
    !!binding &&
    binding.actor === actor &&
    binding.generation.pointerId === base.pointerId &&
    binding.generation.releaseId === base.releaseId &&
    binding.generation.fence === base.fence &&
    binding.generation.policyEpoch === base.policyEpoch &&
    binding.bytes === JSON.stringify(proof.change)
  );
}

/**
 * BUILDER-REFUND-DRAFT-1: the customer credit refund in the staff draft
 * workflow. Each call is one signed-in request: it takes the actor's issued
 * view, the paired Builder and record target and the refund choices, never a
 * change, posting or authority. It reads the active, verified release the
 * view pins under the author predicate, checks the pair, the actor's read of
 * the target record type, and the live reads of the credit and its customer,
 * then rebuilds the refund. The result is the display only, plus a token for
 * the exact change, actor, target and generation. Nothing is written unless
 * the caller saves; a save is a later request that repeats every check above
 * and passes the token from the preview. The draft service then checks the
 * live author grant at the same policy epoch and the same release, pointer
 * and fence under the release lock. It neither submits, approves nor
 * activates.
 */
export function staffRefundDraft(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit?: PostgresCustomizationService['prepareStaffReview'];
  },
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    refund: unknown,
  ) => {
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
        if (rows.length !== 1) return null;
        // BUILDER-SHARED-REOPEN-1: a plain Builder visit reopens this
        // author's own saved change sets on the active parent, whatever
        // channel saved them, newest first. Only the payload is read here;
        // it is trusted for nothing but a prefill rebuilt below.
        const saved =
          refund === undefined
            ? (
                await client.query<{ payload: Buffer; payload_digest: string }>(
                  `SELECT saved.payload, saved.payload_digest
                     FROM platform.customization_patches AS saved
                     JOIN platform.tenant_releases AS parent
                       ON parent.tenant_id = saved.tenant_id
                      AND parent.environment_id = saved.environment_id
                      AND parent.release_id = $3
                      AND parent.app_package_revision_id = saved.parent_revision_id
                    WHERE saved.tenant_id = $1 AND saved.environment_id = $2
                      AND saved.authored_by = $4 AND saved.patch_kind = 'changeSet'
                      AND saved.resulting_release_id <> $3
                    ORDER BY saved.created_at DESC, saved.patch_id
                    LIMIT 8`,
                  [
                    context.tenantId,
                    context.environmentId,
                    view.release.releaseId,
                    context.principalId,
                  ],
                )
              ).rows
            : [];
        return {
          definition: rows[0]!.desired_state,
          policyEpoch: snapshot.policyVersion,
          saved,
        };
      },
    );
    if (!source) return null;
    const definition = parseNormalizedApplicationPackageJson(source.definition);
    const paired = pairedBuilderEntity(definition, target);
    if (!paired) return null;
    // The Builder opens on a record the actor reads. A company-only read
    // is not enough for an environment-wide refund type.
    if (
      (await queries.previewEligibility(view, target.queryId, null)) !==
      'eligible'
    )
      return null;
    if (refund === undefined) {
      // BUILDER-SHARED-REOPEN-1: the newest saved refund that the replay
      // matcher rebuilds exactly from this parent, and that previews now
      // with this actor's live credit and customer reads, fills the form.
      // It returns choices only: no terms, token or patch ID. Preview, save
      // and review then repeat every check, and the save reuses the saved
      // patch only when its change is the same byte for byte.
      const authored = canonicalAuthoredProjection(definition);
      for (const row of source.saved) {
        if (
          createHash('sha256').update(row.payload).digest('hex') !==
          row.payload_digest
        )
          continue;
        const choice = savedRefundChoice(authored, row.payload);
        if (!choice) continue;
        const reopened = await staffRefundPreview(
          queries,
          view,
          definition,
          choice,
        );
        if (reopened.status !== 'preview') continue;
        return {
          ...staffRefundDisplay(
            { status: 'ready', choices: reopened.choices },
            paired.label,
          ),
          saved: choice,
        };
      }
    }
    const result = await staffRefundPreview(queries, view, definition, refund);
    const display = staffRefundDisplay(result, paired.label);
    if (result.status !== 'preview') return display;

    const generation = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    // The token grants nothing. It binds the server-built change to this
    // actor, target and generation, so changed choices, another target or
    // a newer release or policy epoch cannot reuse an earlier preview.
    const token = createHmac('sha256', drafts.key)
      .update('northstar.staff-refund-draft/v1\0')
      .update(
        JSON.stringify([
          context.tenantId,
          context.environmentId,
          context.principalId,
          generation,
          [
            target.recordSurfaceId,
            target.builderSurfaceId,
            target.queryId,
            target.entityId,
          ],
          result.change,
        ]),
      )
      .digest();
    // BUILDER-REFUND-SUBMIT-1: saving and submitting are two decisions.
    // Only an actual saved refund patch gets a review token, signed over
    // this preview's token and that patch ID under a refund-only label, so
    // neither a field token nor a save token can submit it.
    const submit = drafts.submit;
    const reviewSignature = (patchId: string) =>
      createHmac('sha256', drafts.key)
        .update('northstar.staff-refund-review/v1\0')
        .update(token)
        .update(patchId)
        .digest();
    return {
      ...display,
      draft: {
        token: token.toString('hex'),
        ...(submit && {
          async submit(supplied: string) {
            const parts =
              /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(
                supplied,
              );
            if (!parts) return 'refused' as const;
            const patchId = parts[1]!;
            if (
              !timingSafeEqual(
                Buffer.from(parts[2]!, 'hex'),
                reviewSignature(patchId),
              )
            )
              return 'stale' as const;
            try {
              // BUILDER-SHARED-REVIEW-1: only now, with this request's
              // review token verified for this patch, confirm the change
              // this request rebuilt; the service proves it is the saved
              // patch byte for byte before admitting it.
              const proof = Object.freeze({ patchId, change: result.change });
              verified.set(proof, {
                actor: context,
                generation: { ...generation },
                bytes: JSON.stringify(result.change),
              });
              try {
                await submit(patchId, context, generation, proof);
              } finally {
                verified.delete(proof);
              }
              return 'submitted' as const;
            } catch (error) {
              if (
                error instanceof Error &&
                'code' in error &&
                error.code === 'CUSTOMIZE_DRAFT_STALE'
              )
                return 'stale' as const;
              throw error;
            }
          },
        }),
        async save(supplied: string) {
          if (!/^[a-f0-9]{64}$/u.test(supplied)) return 'refused' as const;
          if (!timingSafeEqual(Buffer.from(supplied, 'hex'), token))
            return 'stale' as const;
          const outcome = await drafts.write(
            result.change,
            context,
            generation,
          );
          if (outcome.status === 'drafted') {
            const status = outcome.reused
              ? ('reused' as const)
              : ('saved' as const);
            if (!submit) return status;
            return {
              status,
              reviewToken:
                outcome.patchId +
                '.' +
                reviewSignature(outcome.patchId).toString('hex'),
            };
          }
          return outcome.code === 'CUSTOMIZE_DRAFT_STALE'
            ? ('stale' as const)
            : ('refused' as const);
        },
      },
    };
  };
}

/** The four choices of a saved refund, read the way the replay matcher
 * reads them, and only when the matcher rebuilds it exactly. */
function savedRefundChoice(authored: unknown, payload: Buffer) {
  let patch: unknown;
  try {
    patch = JSON.parse(payload.toString('utf8'));
  } catch {
    return undefined;
  }
  if (!matchesCustomerCreditRefund(authored, patch)) return undefined;
  const [header, , , item, application, credit] = (
    patch as { patches: readonly Record<string, unknown>[] }
  ).patches;
  const prefix = (item?.numbering as { prefix?: unknown } | undefined)?.prefix;
  if (
    typeof header?.label !== 'string' ||
    typeof credit?.target !== 'string' ||
    typeof application?.label !== 'string' ||
    typeof prefix !== 'string'
  )
    return undefined;
  return {
    credit: credit.target,
    label: header.label,
    applicationLabel: application.label,
    prefix,
  };
}
