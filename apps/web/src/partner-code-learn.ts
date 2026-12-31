/**
 * PARTNER-CODES-1: a code that was typed and that a partner on the record does
 * not have yet, kept for what the person chose instead: "Remember 4711 as
 * Hinge". It is offered only to who may add such a row, and saved by that
 * type's own create, once: the row's ID and key are made with the offer, so a
 * lost answer that is pressed again adds nothing.
 */
import { randomUUID } from 'node:crypto';

import {
  PARTNER_CODE_MAXIMUM_LENGTH,
  pinnedPartnerCodes,
} from '../../../packages/canonical-model/src/partner-codes.js';
import {
  partnerCodesNamed,
  partnerName,
  partnersNamed,
  type LinkedRecord,
  type PartnerCodeAsk,
} from '../../../packages/runtime/src/partner-codes.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { registeredQueryFromPinnedView } from '../../../packages/runtime/src/semantic-query-gateway.js';

export const LEARN_CODE = 'learnCode:';

export interface LearnOffer {
  readonly recordId: string;
  readonly key: string;
  readonly operationId: string;
  readonly values: Readonly<Record<string, string>>;
  readonly relations: Readonly<Record<string, string>>;
  readonly ofCompany: boolean;
  readonly says: string;
  readonly label: string;
  readonly done: string;
}

/** Null: nothing to remember here, or not for this person. */
export async function learnOffer(
  ask: Omit<PartnerCodeAsk, 'thingType' | 'named'>,
  operations: Pick<SemanticOperationGateway, 'previewTaskEligibility'>,
  thing: LinkedRecord & { readonly label: string },
  named: readonly LinkedRecord[],
  text: string,
): Promise<LearnOffer | null> {
  const code = text.trim();
  if (!code || code.length > PARTNER_CODE_MAXIMUM_LENGTH) return null;
  for (const type of pinnedPartnerCodes(ask.view.projections.surface.payload)) {
    const [partner, ...others] = partnersNamed(type, named);
    // Of two partners on one record nobody can tell whose code it is.
    if (
      type.thing.entityId !== thing.entityId ||
      type.asksMore ||
      !partner ||
      others.length
    )
      continue;
    const scope = registeredQueryFromPinnedView(
      ask.view,
      type.listQueryId,
    )?.legalEntityScope;
    if (scope && !ask.company) continue;
    if (
      (await operations.previewTaskEligibility(
        ask.view,
        [type.createOperationId],
        scope ? ask.company : null,
      )) !== 'eligible'
    )
      continue;
    const name = await partnerName(ask, type.partner, partner);
    if (!name) continue;
    const { exact } = await partnerCodesNamed(
      { ...ask, thingType: thing.entityId, named },
      code,
    );
    if (exact) continue;
    return {
      recordId: randomUUID(),
      key: randomUUID(),
      operationId: type.createOperationId,
      values: { [type.codeFieldId]: code },
      relations: {
        [type.partnerRelationId]: partner,
        [type.thingRelationId]: thing.recordId,
      },
      ofCompany: scope !== undefined,
      says: `“${code}” is not known at ${name}. Is it what they call ${thing.label}?`,
      label: `Remember ${code} as ${thing.label}`,
      done: `From now on “${code}” at ${name} is ${thing.label}.`,
    };
  }
  return null;
}

export async function learnCode(
  view: RequestRuntimeView,
  company: string | null,
  gateways: {
    readonly operationGateway: Pick<SemanticOperationGateway, 'invoke'>;
    readonly operationMediation: Pick<
      SemanticOperationMediationAuthority,
      'issueInvocation'
    >;
  },
  offer: LearnOffer,
): Promise<void> {
  const result = await gateways.operationGateway.invoke(
    view,
    {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId: offer.operationId,
      input: {
        recordId: offer.recordId,
        values: { ...offer.values },
        relations: { ...offer.relations },
        ...(offer.ofCompany && { legalEntityId: company }),
      },
      idempotencyKey: offer.key,
      confirmationGrant: null,
    },
    gateways.operationMediation.issueInvocation(view, 'UI'),
  );
  if (result.outcome !== 'succeeded') throw new Error('The code was not kept.');
}
