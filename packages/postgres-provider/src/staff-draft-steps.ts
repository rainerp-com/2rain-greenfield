import { createHmac, timingSafeEqual } from 'node:crypto';
import type { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { type RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type {
  DraftOutcome,
  StaffPreviewBase,
  StaffReviewWithheld,
} from './customization-service.js';
import type { PairedTarget } from './staff-field-preview.js';

/**
 * ONE-COPY-4: the last three steps of every staff form that drafts a change:
 * a signed preview, Save draft, and Send for review. Each form says what its
 * change is and which names its tokens are signed under; what a token stands
 * for, and what is answered when a save or a request is refused, is decided
 * here once.
 */

/**
 * STAFF-APPROVAL-MERGE-1 (review r2 R4): a "Send for review" the service
 * refused with a sentence written for the author (storage reviews off, the
 * review limits, already sent). The screen shows
 * the sentence on its normal page; nothing was sent. A stale draft keeps its
 * own page; an unavailable change (a tampered, foreign or replayed
 * confirmation, a lost session or grant) keeps its rejection and the 403
 * page, as the confirmation tests require; any other error still fails.
 */
export interface StaffReviewNotSent {
  readonly status: 'notSent';
  readonly message: string;
}

const NOT_SENT_CODES: ReadonlySet<string> = new Set([
  'CUSTOMIZE_STORAGE_REVIEWS_OFF',
  'CUSTOMIZE_REVIEW_LIMIT',
  'CUSTOMIZE_RELEASE_REVISION_CONFLICT',
]);

/** One mapping for the field, refund and role screens' submits. */
export function staffReviewNotSent(
  error: unknown,
): StaffReviewNotSent | undefined {
  if (
    error instanceof Error &&
    error.name === 'CustomizationServiceRefusal' &&
    'code' in error &&
    typeof error.code === 'string' &&
    NOT_SENT_CODES.has(error.code)
  )
    return Object.freeze({ status: 'notSent', message: error.message });
  return undefined;
}

/**
 * GO-LIVE-WAIT-1: a save refused only because a change is going live or being
 * checked (the release lock is held, or the switch is not verified yet).
 * Nothing was saved and it is no permission matter: the field, refund and
 * role screens show the service's sentence. Every other error still fails.
 */
export function staffSaveWaits(error: unknown): StaffReviewNotSent | undefined {
  if (
    error instanceof Error &&
    error.name === 'CustomizationServiceRefusal' &&
    'code' in error &&
    (error.code === 'CUSTOMIZE_ACTIVATION_UNVERIFIED' ||
      error.code === 'CUSTOMIZE_RELEASE_BUSY')
  )
    return Object.freeze({ status: 'notSent', message: error.message });
  return undefined;
}

/**
 * Review r2 R4: what a save returns when "Send for review" may follow: the
 * signed review token, or (storage reviews off for this change) the sentence
 * shown in its place.
 */
export async function staffReviewOffer<S extends 'saved' | 'reused'>(
  status: S,
  patchId: string,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
  withheld: StaffReviewWithheld | undefined,
  token: () => string,
): Promise<
  | { readonly status: S; readonly reviewToken: string }
  | { readonly status: S; readonly withheld: string }
> {
  const sentence = await withheld?.(patchId, context);
  return sentence
    ? { status, withheld: sentence }
    : { status, reviewToken: token() };
}

/** The live release a preview was made on, as its token and its save name it. */
export const staffPreviewBase = (
  view: RequestRuntimeView,
  policyEpoch?: string,
): StaffPreviewBase => ({
  ...(policyEpoch !== undefined && { policyEpoch }),
  pointerId: view.pointer.pointerId,
  releaseId: view.release.releaseId,
  fence: view.pointer.fence,
});

/** The Builder and the record type a preview was made for, for its token. */
export const pairSigned = (target: PairedTarget) => [
  target.recordSurfaceId,
  target.builderSurfaceId,
  target.queryId,
  target.entityId,
];

export interface StaffDraftSave {
  readonly token: string;
  save(
    token: string,
  ): Promise<
    | 'stale'
    | 'refused'
    | 'saved'
    | 'reused'
    | { readonly status: 'saved' | 'reused'; readonly reviewToken: string }
    | { readonly status: 'saved' | 'reused'; readonly withheld: string }
    | StaffReviewNotSent
  >;
}
export interface StaffDraftSubmit {
  submit(
    token: string,
  ): Promise<'submitted' | 'stale' | 'refused' | StaffReviewNotSent>;
}
/** One form's change, as the three steps need to know it. */
interface StaffDraftForm {
  readonly key: Buffer;
  /** What its two tokens are signed under. A name of its own for each form
   * and each step, so no token of one is good for another. */
  readonly signedAs: { readonly draft: string; readonly review: string };
  readonly context: ReturnType<typeof trustedContextForRequestRuntimeView>;
  readonly generation: StaffPreviewBase;
  /** The rest of what the preview token stands for: where, and the change. */
  readonly previewed: readonly unknown[];
  readonly write: () => Promise<DraftOutcome>;
  /** Asks for the review of a saved change; absent: this form only saves. */
  readonly send: ((patchId: string) => Promise<unknown>) | undefined;
  readonly withheld: StaffReviewWithheld | undefined;
  /** Whether the page says a refused save in the service's own words. */
  readonly says?: (refused: { status: string; code?: string }) => boolean;
}

export function staffDraftSteps(
  form: StaffDraftForm & { readonly send: NonNullable<StaffDraftForm['send']> },
): StaffDraftSave & StaffDraftSubmit;
export function staffDraftSteps(
  form: StaffDraftForm,
): StaffDraftSave & Partial<StaffDraftSubmit>;
export function staffDraftSteps(
  form: StaffDraftForm,
): StaffDraftSave & Partial<StaffDraftSubmit> {
  const { context, send } = form;
  // The token grants nothing. It binds the server-built change to this
  // person, place and generation, so changed choices, another record type or
  // a newer release cannot reuse an earlier preview.
  const token = createHmac('sha256', form.key)
    .update(form.signedAs.draft + '\0')
    .update(
      JSON.stringify([
        context.tenantId,
        context.environmentId,
        context.principalId,
        form.generation,
        ...form.previewed,
      ]),
    )
    .digest();
  // Saving and submitting are two decisions. Only a change that was saved
  // gets a review token, signed over this preview's token and its patch ID.
  const reviewSignature = (patchId: string) =>
    createHmac('sha256', form.key)
      .update(form.signedAs.review + '\0')
      .update(token)
      .update(patchId)
      .digest();
  return {
    token: token.toString('hex'),
    async save(supplied: string) {
      if (!/^[a-f0-9]{64}$/u.test(supplied)) return 'refused' as const;
      if (!timingSafeEqual(Buffer.from(supplied, 'hex'), token))
        return 'stale' as const;
      let outcome: DraftOutcome;
      try {
        outcome = await form.write();
      } catch (error) {
        const waits = staffSaveWaits(error);
        if (waits) return waits;
        throw error;
      }
      if (outcome.status === 'drafted') {
        const { patchId } = outcome;
        const status = outcome.reused
          ? ('reused' as const)
          : ('saved' as const);
        if (!send) return status;
        return staffReviewOffer(
          status,
          patchId,
          context,
          form.withheld,
          () => patchId + '.' + reviewSignature(patchId).toString('hex'),
        );
      }
      if (outcome.code === 'CUSTOMIZE_DRAFT_STALE') return 'stale' as const;
      // Nothing was saved, and the page says why where the form asks for it.
      return form.says?.(outcome)
        ? Object.freeze({
            status: 'notSent' as const,
            message: outcome.message,
          })
        : ('refused' as const);
    },
    ...(send && {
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
          // Only now is this request's review token proven for this patch.
          await send(patchId);
          return 'submitted' as const;
        } catch (error) {
          if (
            error instanceof Error &&
            'code' in error &&
            error.code === 'CUSTOMIZE_DRAFT_STALE'
          )
            return 'stale' as const;
          const notSent = staffReviewNotSent(error);
          if (notSent) return notSent;
          throw error;
        }
      },
    }),
  };
}
