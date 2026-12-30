import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import { bookedApproverRoles, bookedConsentId, bookedRecordSentences, CONSENT_REVISION_UNREAD, draftBookedRecord, draftPriceRule, ownBookableTypes, priceRuleSentences, priceRuleTargets, releaseAuthored, staffLineReferenceTargets, } from '@north-star/customization';
import { distinctStaffReferences, } from '../../canonical-model/src/record-members.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import { priceRuleExample } from './rate-set-notes.js';
import { STAFF_PRICE_PART_CLOSED } from './staff-review-kinds.js';
import { staffReviewNotSent, staffReviewOffer, staffSaveWaits, } from './staff-refund-draft.js';
import { ACTIVE_STAFF_DEFINITION_SQL, pairedBuilderEntity, } from './staff-field-preview.js';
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
export function staffDesignDraft(pool, queries, drafts) {
    return async (view, target, request) => {
        const context = trustedContextForRequestRuntimeView(view);
        if (!isStaffRequest(context))
            return null;
        const source = await withTrustedRequestRead(pool, context, async (client, snapshot) => {
            if (!snapshot)
                return null;
            const { rows } = await client.query(ACTIVE_STAFF_DEFINITION_SQL, [
                context.tenantId,
                context.environmentId,
                view.pointer.pointerId,
                view.pointer.fence,
                view.release.releaseId,
                view.release.contentHash,
            ]);
            return rows.length === 1
                ? {
                    definition: rows[0].desired_state,
                    policyEpoch: snapshot.policyVersion,
                }
                : null;
        });
        if (!source)
            return null;
        const definition = parseNormalizedApplicationPackageJson(source.definition);
        const paired = pairedBuilderEntity(definition, target);
        if (!paired)
            return null;
        if ((await queries.previewEligibility(view, target.queryId, null)) !==
            'eligible')
            return null;
        const authored = releaseAuthored(definition);
        // A type is offered only while the actor can open its picker and page.
        const readable = [];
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
        const rules = priceRuleTargets(authored, readableIds).filter((rule) => rule.within === undefined);
        // BATCH-268: prices that differ are a money part of their own, and so is
        // filling a price that was left out; each waits for its own name.
        const opened = rules.some((rule) => rule.pricedBy)
            ? await drafts.openedKinds?.(context)
            : undefined;
        const offers = {
            parties,
            bookable: parties.filter((choice) => own.has(choice.target)),
            ...(['item', 'location'].every((family) => readable.some((c) => c.target.endsWith(`:entity.${family}`))) && { stock: true }),
            roles: bookedApproverRoles(authored),
            rules: rules.map(({ pricedBy, ...rule }) => {
                if (!pricedBy)
                    return rule;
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
        if (request === undefined)
            return { status: 'ready', entityLabel, offers };
        let change;
        let sentences;
        try {
            if (request.kind === 'bookedRecord') {
                const { booked } = request;
                if (!parties.some((c) => c.target === request.customer.target))
                    throw new Error('Choose a listed customer record type.');
                if ('target' in booked &&
                    !offers.bookable.some((c) => c.target === booked.target))
                    throw new Error('Choose a listed record type to book.');
                if (request.stock && !offers.stock)
                    throw new Error('Moving stock needs access to items and locations, which you do not have.');
                const consent = bookedConsentId(authored, request);
                const plan = consent
                    ? await drafts.consentRevision?.(consent, 0, context)
                    : undefined;
                if (consent && !plan)
                    throw new Error(CONSENT_REVISION_UNREAD);
                change = draftBookedRecord(authored, request, plan?.next);
                sentences = bookedRecordSentences(authored, request);
            }
            else {
                const { invoice } = request;
                const offer = offers.rules.find((r) => r.record === request.record);
                if (!offer)
                    throw new Error('Choose a listed record type to bill.');
                if (!offer.customers.some((c) => c.id === request.customer))
                    throw new Error('Choose a listed customer link.');
                const why = (request.schedule === 'withTime' && STAFF_PRICE_PART_CLOSED) ||
                    (request.pricedBy && offer.closed?.pricedBy) ||
                    (request.fillGaps && offer.closed?.fillGaps);
                if (why)
                    throw new Error(why);
                if ('target' in invoice &&
                    !offer.invoices.some((i) => i.target === invoice.target && i.roleId === invoice.roleId))
                    throw new Error('Choose a listed invoice.');
                change = draftPriceRule(authored, request);
                sentences = [
                    ...priceRuleSentences(authored, request),
                    ...priceRuleExample(request),
                ];
            }
        }
        catch (error) {
            if (!(error instanceof Error))
                throw error;
            return {
                status: 'invalid',
                entityLabel,
                offers,
                message: error.message,
            };
        }
        const generation = {
            policyEpoch: source.policyEpoch,
            pointerId: view.pointer.pointerId,
            releaseId: view.release.releaseId,
            fence: view.pointer.fence,
        };
        const token = createHmac('sha256', drafts.key)
            .update('northstar.staff-design-draft/v1\0')
            .update(JSON.stringify([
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
            change,
        ]))
            .digest();
        const reviewSignature = (patchId) => createHmac('sha256', drafts.key)
            .update('northstar.staff-design-review/v1\0')
            .update(token)
            .update(patchId)
            .digest();
        const submit = drafts.submit;
        const coded = (error, code) => error instanceof Error && 'code' in error && error.code === code;
        return {
            status: 'preview',
            entityLabel,
            offers,
            request,
            sentences,
            draft: {
                token: token.toString('hex'),
                async save(supplied) {
                    if (!/^[a-f0-9]{64}$/u.test(supplied))
                        return 'refused';
                    if (!timingSafeEqual(Buffer.from(supplied, 'hex'), token))
                        return 'stale';
                    let outcome;
                    try {
                        outcome = await drafts.write(change, context, generation);
                    }
                    catch (error) {
                        // As `staffFieldPreview`: a save while a change goes live, or
                        // while another one is being checked (GO-LIVE-WAIT-1).
                        const waits = staffSaveWaits(error);
                        if (waits)
                            return waits;
                        throw error;
                    }
                    if (outcome.status === 'drafted') {
                        const status = outcome.reused
                            ? 'reused'
                            : 'saved';
                        if (!submit)
                            return status;
                        return staffReviewOffer(status, outcome.patchId, context, drafts.withheld, () => outcome.patchId +
                            '.' +
                            reviewSignature(outcome.patchId).toString('hex'));
                    }
                    if (outcome.code === 'CUSTOMIZE_DRAFT_STALE')
                        return 'stale';
                    // Nothing was saved; the page shows the service's sentence.
                    return Object.freeze({
                        status: 'notSent',
                        message: outcome.message,
                    });
                },
                ...(submit && {
                    async submit(supplied) {
                        const parts = /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(supplied);
                        if (!parts)
                            return 'refused';
                        const patchId = parts[1];
                        if (!timingSafeEqual(Buffer.from(parts[2], 'hex'), reviewSignature(patchId)))
                            return 'stale';
                        try {
                            await submit(patchId, context, generation);
                            return 'submitted';
                        }
                        catch (error) {
                            if (coded(error, 'CUSTOMIZE_DRAFT_STALE'))
                                return 'stale';
                            const notSent = staffReviewNotSent(error);
                            if (notSent)
                                return notSent;
                            throw error;
                        }
                    },
                }),
            },
        };
    };
}
