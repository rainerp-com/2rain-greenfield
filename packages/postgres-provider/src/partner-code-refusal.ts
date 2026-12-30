/**
 * PARTNER-CODES-1: a refusal because a code of a partner is in use says for
 * what. The write reads nothing but that there is one, so the name is added
 * here, after nothing was saved, through the reads of the person who pressed.
 * Whoever may not open that record gets the refusal as it was.
 */
import {
  partnerCodeKey,
  pinnedPartnerCodes,
} from '../../canonical-model/src/partner-codes.js';
import { partnerCodesNamed } from '../../runtime/src/partner-codes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  PARTNER_CODE_TAKEN,
  partnerCodeTakenSentence,
} from './partner-code-guard.js';

/** What a code of one partner stands for already, by name; null: not told. */
export async function partnerCodeStandsFor(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string | null,
  type: string,
  partner: string,
  code: string,
  but: string | null,
): Promise<string | null> {
  const declared = pinnedPartnerCodes(view.projections.surface.payload).find(
    ({ entityId }) => entityId === type,
  );
  if (!declared) return null;
  try {
    const { codes } = await partnerCodesNamed(
      {
        view,
        company,
        queries,
        thingType: declared.thing.entityId,
        named: [{ entityId: declared.partner.entityId, recordId: partner }],
      },
      code,
    );
    return (
      codes.find(
        (one) =>
          one.row.entityId === type &&
          one.thing.recordId !== but &&
          partnerCodeKey(one.code) === partnerCodeKey(code),
      )?.thing.label ?? null
    );
  } catch {
    // The refusal stands whatever the extra read does.
    return null;
  }
}

/** The same error, naming the thing when this person may open it. */
export async function namingPartnerCode(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  error: unknown,
): Promise<unknown> {
  if (
    !(error instanceof ModuleRuntimeInterpreterError) ||
    error.code !== PARTNER_CODE_TAKEN
  )
    return error;
  const { company, partner, thing, code } = error.details;
  if (!partner || !thing || !code || !error.subjectId) return error;
  const name = await partnerCodeStandsFor(
    queries,
    view,
    company || null,
    error.subjectId,
    partner,
    code,
    thing,
  );
  if (!name) return error;
  const sentence = partnerCodeTakenSentence(code, name);
  return new ModuleRuntimeInterpreterError(
    error.code,
    sentence,
    error.subjectId,
    { ...error.details, sentence },
    error.providerMetadata,
  );
}
