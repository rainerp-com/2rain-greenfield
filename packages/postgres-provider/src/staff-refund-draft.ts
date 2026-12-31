import type { Pool } from 'pg';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  releaseAuthored,
  savedCustomerCreditRefund,
} from '@north-star/customization';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  PostgresCustomizationService,
  StaffPreviewBase,
  StaffPreviewConfirmation,
  StaffReviewSubmit,
  StaffReviewWithheld,
} from './customization-service.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import {
  pairedBuilderEntity,
  savedStaffChanges,
  staffRefundDisplay,
  staffRefundPreview,
  type PairedTarget,
  activeStaffDefinition,
} from './staff-field-preview.js';
import {
  staffDraftSteps,
  staffPreviewBase,
  pairSigned,
} from './staff-draft-steps.js';

// Where the role form still looks for them.
export {
  staffReviewNotSent,
  staffReviewOffer,
  staffSaveWaits,
  type StaffReviewNotSent,
} from './staff-draft-steps.js';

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
 * BUILDER-SUPPLIER-CONFIRM-1: the confirmation of a screen that submits through
 * the service's own review request. A screen calls it only after its own review
 * token for this patch verified; `submitConfirmedStaffChange` below issues it.
 * The frozen proof lives in the private map for the duration of this single
 * submission and is consumed by the service before its first await; it is
 * never returned, so it cannot be reused or replayed.
 */
export async function submitConfirmed(
  submit: StaffReviewSubmit,
  patchId: string,
  actor: ReturnType<typeof trustedContextForRequestRuntimeView>,
  generation: StaffPreviewBase,
  change: unknown,
): Promise<void> {
  await submitConfirmedStaffChange(
    patchId,
    change,
    actor,
    generation,
    (proof) => submit(patchId, actor, generation, proof),
  );
}

/**
 * ROLE-PUBLISH-SIGNED-1: the staff role composer is the other token verifier
 * that may confirm a saved change (an AI-drafted role the signed-in author
 * reopened, previewed and saved). Call only after verifying this request's own
 * review token for `patchId`; the confirmation is consumed by the service and
 * grants nothing beyond proving the rebuilt change is the saved one.
 */
export async function submitConfirmedStaffChange<T>(
  patchId: string,
  change: unknown,
  actor: ReturnType<typeof trustedContextForRequestRuntimeView>,
  generation: StaffPreviewBase,
  submit: (proof: StaffPreviewConfirmation) => Promise<T>,
): Promise<T> {
  const proof = Object.freeze({ patchId, change });
  verified.set(proof, {
    actor,
    generation: { ...generation },
    bytes: JSON.stringify(change),
  });
  try {
    return await submit(proof);
  } finally {
    verified.delete(proof);
  }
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
    readonly submit?: StaffReviewSubmit;
    /** Review r2 R4: the sentence shown in place of "Send for review". */
    readonly withheld?: StaffReviewWithheld;
    /** BILL-CONTROL-1: a supplier's money is offered once it is opened. */
    readonly openedKinds?: PostgresCustomizationService['staffOpenedKinds'];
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
        const bytes = await activeStaffDefinition(client, context, view);
        if (!bytes) return null;
        const saved =
          refund === undefined
            ? await savedStaffChanges(
                client,
                snapshot,
                context,
                view.release.releaseId,
              )
            : [];
        return {
          definition: bytes,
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
    const supplierMoney =
      (await drafts.openedKinds?.(context))?.has('supplierMoney') === true;
    if (refund === undefined) {
      // BUILDER-SHARED-REOPEN-1: the newest saved refund that the replay
      // matcher rebuilds exactly from this parent, and that previews now
      // with this actor's live credit and customer reads, fills the form.
      // It returns choices only: no terms, token or patch ID. Preview, save
      // and review then repeat every check, and the save reuses the saved
      // patch only when its change is the same byte for byte.
      const authored = releaseAuthored(definition);
      for (const patch of source.saved) {
        const verified = savedCustomerCreditRefund(authored, patch);
        if (!verified) continue;
        // Only these editable fields cross the provider boundary.
        const { label, credit, applicationLabel, prefix, heldFor, standsOn } =
          verified;
        const choice = {
          label,
          credit,
          applicationLabel,
          prefix,
          ...(heldFor === undefined ? {} : { heldFor }),
          ...(standsOn === undefined ? {} : { standsOn }),
        };
        const reopened = await staffRefundPreview(
          queries,
          view,
          definition,
          choice,
          true,
          supplierMoney,
        );
        if (reopened.status !== 'preview') continue;
        return {
          ...staffRefundDisplay(
            {
              status: 'ready',
              choices: reopened.choices,
              heldTargets: reopened.heldTargets,
            },
            paired.label,
          ),
          saved: choice,
        };
      }
    }
    const result = await staffRefundPreview(
      queries,
      view,
      definition,
      refund,
      true,
      supplierMoney,
    );
    const display = staffRefundDisplay(result, paired.label);
    if (result.status !== 'preview') return display;

    const generation = staffPreviewBase(view, source.policyEpoch);
    const { submit } = drafts;
    return {
      ...display,
      draft: staffDraftSteps({
        key: drafts.key,
        signedAs: {
          draft: 'northstar.staff-refund-draft/v1',
          review: 'northstar.staff-refund-review/v1',
        },
        context,
        generation,
        previewed: [pairSigned(target), result.change],
        write: () => drafts.write(result.change, context, generation),
        send:
          // BUILDER-SHARED-REVIEW-1: confirm the change this request rebuilt;
          // the service proves it is the saved patch byte for byte.
          submit &&
          ((patchId) =>
            submitConfirmed(
              submit,
              patchId,
              context,
              generation,
              result.change,
            )),
        withheld: drafts.withheld,
      }),
    };
  };
}
