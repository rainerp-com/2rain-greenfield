/**
 * AI-SEND-1: the ordinary proof for an act of the step catalogue that is no
 * operation of the design and would leave none: the receipt, with who, when, by
 * which step and about which record, in the same transaction as the act. Both
 * stand or neither does, and the key does it once. The receipt of what the AI
 * did says so (`AGENT`), so whatever goes by receipts finds it like any other.
 *
 * It knows no step, way or record type by name, and is handed no words: what a
 * message says stands with the message alone, for whoever may read it.
 */
import { randomUUID } from 'node:crypto';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { Pool, PoolClient } from 'pg';

import { catalogueActId } from '../../canonical-model/src/step-catalog.js';
import {
  POLICY_DECISION_EVIDENCE_VERSION,
  type EvidenceMetadataInput,
} from '../../platform-runtime/src/trust/contracts.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { StepRefused } from './step-engines.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';
import { BusinessWriteFenceError } from './write-fence.js';

export interface ActToProve {
  /** The entry of the catalogue. */
  readonly kind: string;
  readonly company: string;
  readonly about: {
    readonly entityId: string;
    readonly recordId: string;
  } | null;
  /** How many people it tells something. */
  readonly people: number;
  readonly key: string;
  /** What the yes was given to. Only its digest is kept. */
  readonly agreed: unknown;
  readonly byAi: boolean;
}

/** Nothing of the act stays when it is refused. */
class Refusal extends Error {
  constructor(readonly refused: StepRefused) {
    super(refused.reason);
  }
}

/** Does `work` with its receipt, once for each key; null: it is done. */
export async function withActReceipt(
  {
    pool,
    actorIssuer,
  }: { readonly pool: Pool; readonly actorIssuer: TrustedActorEnvelopeIssuer },
  view: RequestRuntimeView,
  { kind, company, about, people, key, agreed, byAi }: ActToProve,
  work: (client: PoolClient) => Promise<StepRefused | null>,
): Promise<StepRefused | null> {
  const context = trustedContextForRequestRuntimeView(view);
  const { release, pointer } = view;
  const actionId = catalogueActId(kind);
  const metadata: EvidenceMetadataInput = Object.fromEntries(
    Object.entries({
      legalEntityId: company,
      people,
      ...(about && {
        recordTypeId: about.entityId,
        recordId: about.recordId,
      }),
    }).map(([name, value]) => [
      name,
      { classification: 'INTERNAL' as const, value },
    ]),
  );
  try {
    await new PostgresTrustService(pool).executeIdempotentAcceptedMutation(
      context,
      await actorIssuer.issue(context),
      {
        actionId,
        idempotencyKey: key,
        inputDigest: canonicalizeAndHash({
          schema: 'northstar.step-act-receipt/v1',
          company,
          agreed,
        }).contentHash,
        releaseContentHash: release.contentHash,
        releaseId: release.releaseId,
        pointerId: pointer.pointerId,
        fence: pointer.fence,
      },
      async (client) => {
        const refused = await work(client);
        if (refused) throw new Refusal(refused);
        return {
          mutationResult: {
            recordTypeId: about?.entityId ?? null,
            recordId: about?.recordId ?? null,
          },
          command: {
            actionId,
            causationId: null,
            channel: byAi ? ('AGENT' as const) : ('UI' as const),
            correlationId: randomUUID(),
            invocationId: randomUUID(),
            metadata,
            releaseContentHash: release.contentHash,
            releaseId: release.releaseId,
            policy: {
              decision: 'ALLOW' as const,
              evaluatorVersion: 'northstar.postgres-current-policy/v1',
              policyVersion: view.entryPolicyVersion,
              relevantInputs: metadata,
              schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            },
            // The act is a thing of its own: nothing of the record changed.
            change: {
              changeDocumentId: randomUUID(),
              recordType: 'northstar.steps:entity.act',
              recordId: key,
              revision: 1,
              changes: [
                {
                  fieldId: 'people',
                  classification: 'INTERNAL' as const,
                  oldState: { state: 'ABSENT' as const },
                  newState: { state: 'VALUE' as const, value: people },
                },
              ],
            },
            event: {
              eventId: randomUUID(),
              eventType: 'northstar.steps:event.act_done',
              eventSchemaVersion: 'northstar.step-act-done/v1',
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${actionId}:${context.principalId}:${key}`,
            },
          },
        };
      },
    );
    return null;
  } catch (error) {
    if (error instanceof Refusal) return error.refused;
    // Another design went live between the look and the yes.
    if (error instanceof BusinessWriteFenceError)
      return { kind: 'refused', reason: 'changed' };
    throw error;
  }
}
