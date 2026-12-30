import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import { releaseAuthored, savedCustomerCreditRefund, } from '@north-star/customization';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import { ACTIVE_STAFF_DEFINITION_SQL, pairedBuilderEntity, savedStaffChanges, staffRefundDisplay, staffRefundPreview, } from './staff-field-preview.js';
// The request's token verifier is the only issuer. A caller can copy the
// payload but cannot reproduce the identity of the verified object. The
// service consumes it before its first await, including on failed submissions.
const verified = new WeakMap();
export function consumeStaffConfirmation(proof, actor, base) {
    const binding = verified.get(proof);
    verified.delete(proof);
    return (!!binding &&
        binding.actor === actor &&
        binding.generation.pointerId === base.pointerId &&
        binding.generation.releaseId === base.releaseId &&
        binding.generation.fence === base.fence &&
        binding.generation.policyEpoch === base.policyEpoch &&
        binding.bytes === JSON.stringify(proof.change));
}
const NOT_SENT_CODES = new Set([
    'CUSTOMIZE_STORAGE_REVIEWS_OFF',
    'CUSTOMIZE_REVIEW_LIMIT',
    'CUSTOMIZE_RELEASE_REVISION_CONFLICT',
]);
/** One mapping for the field, refund and role screens' submits. */
export function staffReviewNotSent(error) {
    if (error instanceof Error &&
        error.name === 'CustomizationServiceRefusal' &&
        'code' in error &&
        typeof error.code === 'string' &&
        NOT_SENT_CODES.has(error.code))
        return Object.freeze({ status: 'notSent', message: error.message });
    return undefined;
}
/**
 * GO-LIVE-WAIT-1: a save refused only because a change is going live or being
 * checked (the release lock is held, or the switch is not verified yet).
 * Nothing was saved and it is no permission matter: the field, refund and
 * role screens show the service's sentence. Every other error still fails.
 */
export function staffSaveWaits(error) {
    if (error instanceof Error &&
        error.name === 'CustomizationServiceRefusal' &&
        'code' in error &&
        (error.code === 'CUSTOMIZE_ACTIVATION_UNVERIFIED' ||
            error.code === 'CUSTOMIZE_RELEASE_BUSY'))
        return Object.freeze({ status: 'notSent', message: error.message });
    return undefined;
}
/**
 * Review r2 R4: what a save returns when "Send for review" may follow: the
 * signed review token, or (storage reviews off for this change) the sentence
 * shown in its place.
 */
export async function staffReviewOffer(status, patchId, context, withheld, token) {
    const sentence = await withheld?.(patchId, context);
    return sentence
        ? { status, withheld: sentence }
        : { status, reviewToken: token() };
}
export async function submitConfirmed(submit, patchId, actor, generation, change) {
    const proof = Object.freeze({ patchId, change });
    verified.set(proof, {
        actor,
        generation: { ...generation },
        bytes: JSON.stringify(change),
    });
    try {
        await submit(patchId, actor, generation, proof);
    }
    finally {
        verified.delete(proof);
    }
}
/**
 * ROLE-PUBLISH-SIGNED-1: the staff role composer is the other token verifier
 * that may confirm a saved change (an AI-drafted role the signed-in author
 * reopened, previewed and saved). Call only after verifying this request's own
 * review token for `patchId`; the confirmation is consumed by the service and
 * grants nothing beyond proving the rebuilt change is the saved one.
 */
export async function submitConfirmedStaffChange(patchId, change, actor, generation, submit) {
    const proof = Object.freeze({ patchId, change });
    verified.set(proof, {
        actor,
        generation: { ...generation },
        bytes: JSON.stringify(change),
    });
    try {
        return await submit(proof);
    }
    finally {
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
export function staffRefundDraft(pool, queries, drafts) {
    return async (view, target, refund) => {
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
            if (rows.length !== 1)
                return null;
            const saved = refund === undefined
                ? await savedStaffChanges(client, snapshot, context, view.release.releaseId)
                : [];
            return {
                definition: rows[0].desired_state,
                policyEpoch: snapshot.policyVersion,
                saved,
            };
        });
        if (!source)
            return null;
        const definition = parseNormalizedApplicationPackageJson(source.definition);
        const paired = pairedBuilderEntity(definition, target);
        if (!paired)
            return null;
        // The Builder opens on a record the actor reads. A company-only read
        // is not enough for an environment-wide refund type.
        if ((await queries.previewEligibility(view, target.queryId, null)) !==
            'eligible')
            return null;
        const supplierMoney = (await drafts.openedKinds?.(context))?.has('supplierMoney') === true;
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
                if (!verified)
                    continue;
                // Only these editable fields cross the provider boundary.
                const { label, credit, applicationLabel, prefix, heldFor, standsOn } = verified;
                const choice = {
                    label,
                    credit,
                    applicationLabel,
                    prefix,
                    ...(heldFor === undefined ? {} : { heldFor }),
                    ...(standsOn === undefined ? {} : { standsOn }),
                };
                const reopened = await staffRefundPreview(queries, view, definition, choice, true, supplierMoney);
                if (reopened.status !== 'preview')
                    continue;
                return {
                    ...staffRefundDisplay({
                        status: 'ready',
                        choices: reopened.choices,
                        heldTargets: reopened.heldTargets,
                    }, paired.label),
                    saved: choice,
                };
            }
        }
        const result = await staffRefundPreview(queries, view, definition, refund, true, supplierMoney);
        const display = staffRefundDisplay(result, paired.label);
        if (result.status !== 'preview')
            return display;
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
            result.change,
        ]))
            .digest();
        // BUILDER-REFUND-SUBMIT-1: saving and submitting are two decisions.
        // Only an actual saved refund patch gets a review token, signed over
        // this preview's token and that patch ID under a refund-only label, so
        // neither a field token nor a save token can submit it.
        const submit = drafts.submit;
        const reviewSignature = (patchId) => createHmac('sha256', drafts.key)
            .update('northstar.staff-refund-review/v1\0')
            .update(token)
            .update(patchId)
            .digest();
        return {
            ...display,
            draft: {
                token: token.toString('hex'),
                ...(submit && {
                    async submit(supplied) {
                        const parts = /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(supplied);
                        if (!parts)
                            return 'refused';
                        const patchId = parts[1];
                        if (!timingSafeEqual(Buffer.from(parts[2], 'hex'), reviewSignature(patchId)))
                            return 'stale';
                        try {
                            // BUILDER-SHARED-REVIEW-1: only now, with this request's
                            // review token verified for this patch, confirm the change
                            // this request rebuilt; the service proves it is the saved
                            // patch byte for byte before admitting it.
                            await submitConfirmed(submit, patchId, context, generation, result.change);
                            return 'submitted';
                        }
                        catch (error) {
                            if (error instanceof Error &&
                                'code' in error &&
                                error.code === 'CUSTOMIZE_DRAFT_STALE')
                                return 'stale';
                            const notSent = staffReviewNotSent(error);
                            if (notSent)
                                return notSent;
                            throw error;
                        }
                    },
                }),
                async save(supplied) {
                    if (!/^[a-f0-9]{64}$/u.test(supplied))
                        return 'refused';
                    if (!timingSafeEqual(Buffer.from(supplied, 'hex'), token))
                        return 'stale';
                    let outcome;
                    try {
                        outcome = await drafts.write(result.change, context, generation);
                    }
                    catch (error) {
                        const waits = submit && staffSaveWaits(error);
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
                    return outcome.code === 'CUSTOMIZE_DRAFT_STALE'
                        ? 'stale'
                        : 'refused';
                },
            },
        };
    };
}
