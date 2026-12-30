import { assertTrustedRequestContext, } from '@north-star/runtime';
import { TRUSTED_ACTOR_ENVELOPE_VERSION, freezeResolvedActorAttribution, validateTrustedContextIdentity, } from '../../../platform-runtime/src/trust/contracts.js';
const issuedActorEnvelopes = new WeakSet();
/**
 * Trusted identity-adapter composition. Context authority is the accepted
 * ADR-0004 issuer directly; it is not an injectable operation dependency.
 */
export class TrustedActorEnvelopeIssuer {
    attributionGateway;
    constructor(attributionGateway) {
        this.attributionGateway = attributionGateway;
    }
    async issue(context) {
        assertTrustedRequestContext(context);
        validateTrustedContextIdentity(context);
        const actor = freezeResolvedActorAttribution(await this.attributionGateway.resolve(context), context.principalId);
        const envelope = Object.freeze({
            actor,
            environmentId: context.environmentId,
            principalId: context.principalId,
            requestId: context.requestId,
            schemaVersion: TRUSTED_ACTOR_ENVELOPE_VERSION,
            tenantId: context.tenantId,
        });
        issuedActorEnvelopes.add(envelope);
        return envelope;
    }
}
export function assertTrustedActorEnvelope(value) {
    if (typeof value !== 'object' ||
        value === null ||
        !issuedActorEnvelopes.has(value)) {
        throw new TypeError('trusted actor envelope must be issued by TrustedActorEnvelopeIssuer');
    }
}
