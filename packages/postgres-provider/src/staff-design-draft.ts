import type { Pool } from 'pg';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  bookedApproverRoles,
  bookedConsentId,
  bookedRecordSentences,
  CONSENT_REVISION_UNREAD,
  draftBookedRecord,
  draftPriceRule,
  ownBookableTypes,
  priceRuleSentences,
  priceRuleTargets,
  releaseAuthored,
  staffLineReferenceTargets,
  type BookedRecordChoice,
  type CustomizationPatch,
  type PriceRuleChoice,
  type PriceRuleTarget,
} from '@north-star/customization';
import {
  distinctStaffReferences,
  type StaffLineReference,
} from '../../canonical-model/src/record-members.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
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
import { priceRuleExample } from './rate-set-notes.js';
import { STAFF_PRICE_PART_CLOSED } from './staff-review-kinds.js';
import {
  pairedBuilderEntity,
  type PairedTarget,
  activeStaffDefinition,
} from './staff-field-preview.js';
import {
  staffDraftSteps,
  staffPreviewBase,
  pairSigned,
  type StaffDraftSave,
  type StaffDraftSubmit,
} from './staff-draft-steps.js';

export type StaffDesignRequest =
  | ({ readonly kind: 'bookedRecord' } & BookedRecordChoice)
  | ({ readonly kind: 'priceRule' } & PriceRuleChoice);

/** One record type's price rule form; `closed` says why a part of it is not
 * offered here (BATCH-268). */
export type StaffPriceRule = PriceRuleTarget & {
  readonly closed?: Partial<Record<'pricedBy' | 'fillGaps', string>>;
};

export interface StaffDesignOffers {
  /** Record types a booked record can link as its customer. */
  readonly parties: readonly StaffLineReference[];
  /** Company record types the owner built that can be booked by name. */
  readonly bookable: readonly StaffLineReference[];
  /** BOOKED-STAGES-1: the actor can read items and locations, so a unit that
   * is booked may also be stock. */
  readonly stock?: true;
  /** BOOKED-STAGES-1: the staff roles that can be named to approve. */
  readonly roles: readonly {
    readonly roleKey: string;
    readonly label: string;
  }[];
  readonly rules: readonly StaffPriceRule[];
}

export type StaffDesignResult =
  | {
      readonly status: 'ready';
      readonly entityLabel: string;
      readonly offers: StaffDesignOffers;
    }
  | {
      readonly status: 'invalid';
      readonly entityLabel: string;
      readonly offers: StaffDesignOffers;
      /** Why it cannot be drafted, in the drafting engine's own words. */
      readonly message: string;
    }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly offers: StaffDesignOffers;
      readonly request: StaffDesignRequest;
      readonly sentences: readonly string[];
      readonly draft: StaffDraftSave & Partial<StaffDraftSubmit>;
    };

/**
 * RENTAL-FORMS-1: a record type with a booked period, or one price rule on a
 * record type the owner built, drafted in the signed-in Builder as one
 * ordinary reviewed change (the shape of `staffRoleDraft`). Each call is one
 * signed-in request: it takes the actor's issued view, the paired Builder and
 * record target and the person's choices, never a change or an ID it made up.
 * It reads the active verified release the view pins, offers only what the
 * actor can read now, and rebuilds the change from the choices. The token
 * binds that change to this actor, target and generation. Nothing is written
 * unless a later request saves; the draft service checks the author's live
 * grant again under the release lock, and the staff worker rebuilds the saved
 * change from its own choices before anyone can approve it.
 */
export function staffDesignDraft(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit?: StaffReviewSubmit;
    readonly withheld?: StaffReviewWithheld;
    /** BOOKED-STAGES-1: the server's next revision of a contract's consent. */
    readonly consentRevision?: PostgresCustomizationService['nextConsentRevision'];
    /** What was opened for this customer; absent: nothing. */
    readonly openedKinds?: PostgresCustomizationService['staffOpenedKinds'];
  },
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    request?: StaffDesignRequest,
  ): Promise<StaffDesignResult | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    const source = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        const bytes = await activeStaffDefinition(client, context, view);
        return bytes
          ? {
              definition: bytes,
              policyEpoch: snapshot.policyVersion,
            }
          : null;
      },
    );
    if (!source) return null;
    const definition = parseNormalizedApplicationPackageJson(source.definition);
    const paired = pairedBuilderEntity(definition, target);
    if (!paired) return null;
    if (
      (await queries.previewEligibility(view, target.queryId, null)) !==
      'eligible'
    )
      return null;
    const authored = releaseAuthored(definition);
    // A type is offered only while the actor can open its picker and page.
    const readable: StaffLineReference[] = [];
    for (const choice of staffLineReferenceTargets(authored)) {
      let eligible = true;
      for (const id of choice.queries)
        if ((await queries.previewEligibility(view, id, null)) !== 'eligible') {
          eligible = false;
          break;
        }
      if (eligible)
        readable.push({ target: choice.target, label: choice.label });
    }
    const readableIds = new Set(readable.map((choice) => choice.target));
    const own = ownBookableTypes(authored);
    const parties = distinctStaffReferences(readable);
    // SEVERAL-UNITS-1: a price on a line is closed here until its own review.
    const rules = priceRuleTargets(authored, readableIds).filter(
      (rule) => rule.within === undefined,
    );
    // BATCH-268: prices that differ are a money part of their own, and so is
    // filling a price that was left out; each waits for its own name.
    const opened = rules.some((rule) => rule.pricedBy)
      ? await drafts.openedKinds?.(context)
      : undefined;
    const offers: StaffDesignOffers = {
      parties,
      bookable: parties.filter((choice) => own.has(choice.target)),
      ...(['item', 'location'].every((family) =>
        readable.some((c) => c.target.endsWith(`:entity.${family}`)),
      ) && { stock: true as const }),
      roles: bookedApproverRoles(authored),
      rules: rules.map(({ pricedBy, ...rule }) => {
        if (!pricedBy) return rule;
        if (!opened?.has('pricedBy'))
          return { ...rule, closed: { pricedBy: STAFF_PRICE_PART_CLOSED } };
        return {
          ...rule,
          pricedBy,
          ...(!opened.has('fillGaps') && {
            closed: { fillGaps: STAFF_PRICE_PART_CLOSED },
          }),
        };
      }),
    };
    const entityLabel = paired.label;
    if (request === undefined) return { status: 'ready', entityLabel, offers };
    let change: CustomizationPatch;
    let sentences: readonly string[];
    try {
      if (request.kind === 'bookedRecord') {
        const { booked } = request;
        if (!parties.some((c) => c.target === request.customer.target))
          throw new Error('Choose a listed customer record type.');
        if (
          'target' in booked &&
          !offers.bookable.some((c) => c.target === booked.target)
        )
          throw new Error('Choose a listed record type to book.');
        if (request.stock && !offers.stock)
          throw new Error(
            'Moving stock needs access to items and locations, which you do not have.',
          );
        const consent = bookedConsentId(authored, request);
        const plan = consent
          ? await drafts.consentRevision?.(consent, 0, context)
          : undefined;
        if (consent && !plan) throw new Error(CONSENT_REVISION_UNREAD);
        change = draftBookedRecord(authored, request, plan?.next);
        sentences = bookedRecordSentences(authored, request);
      } else {
        const { invoice } = request;
        const offer = offers.rules.find((r) => r.record === request.record);
        if (!offer) throw new Error('Choose a listed record type to bill.');
        if (!offer.customers.some((c) => c.id === request.customer))
          throw new Error('Choose a listed customer link.');
        const why =
          ((request.schedule === 'withTime' ||
            // TIME-PRICE-1: until their own review.
            request.blockHours !== undefined ||
            [request.unit, ...(request.also ?? [])].includes('hourBlock') ||
            request.serviceEnds !== undefined) &&
            STAFF_PRICE_PART_CLOSED) ||
          (request.pricedBy && offer.closed?.pricedBy) ||
          (request.fillGaps && offer.closed?.fillGaps);
        if (why) throw new Error(why);
        if (
          'target' in invoice &&
          !offer.invoices.some(
            (i) => i.target === invoice.target && i.roleId === invoice.roleId,
          )
        )
          throw new Error('Choose a listed invoice.');
        change = draftPriceRule(authored, request);
        sentences = [
          ...priceRuleSentences(authored, request),
          ...priceRuleExample(request),
        ];
      }
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      return {
        status: 'invalid',
        entityLabel,
        offers,
        message: error.message,
      };
    }
    const generation = staffPreviewBase(view, source.policyEpoch);
    const { submit } = drafts;
    return {
      status: 'preview',
      entityLabel,
      offers,
      request,
      sentences,
      draft: staffDraftSteps({
        key: drafts.key,
        signedAs: {
          draft: 'northstar.staff-design-draft/v1',
          review: 'northstar.staff-design-review/v1',
        },
        context,
        generation,
        previewed: [pairSigned(target), change],
        write: () => drafts.write(change, context, generation),
        send: submit && ((patchId) => submit(patchId, context, generation)),
        withheld: drafts.withheld,
        says: () => true,
      }),
    };
  };
}
