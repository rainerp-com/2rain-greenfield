import {
  partnerCodeRefusal,
  partnerCodesOf,
} from '../../../canonical-model/src/partner-codes.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** PARTNER-CODES-1: one entry in `partnerCodes`, written, changed or taken off.
 * No permission, action, field, link or stored value is written. */
export function applyPartnerCodes(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declarePartnerCodes' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_PARTNER_CODES_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity)
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  const all = partnerCodesOf(authored);
  const now = all.find((one) => one.entityId === patch.entity);
  const rest = all.filter((one) => one !== now);
  if (patch.codes === 'none') {
    if (!now) return refuse(`Records of “${type}” are no codes of a partner.`);
    if (rest.length) authored.partnerCodes = rest as unknown as Json[];
    else delete authored.partnerCodes;
    return null;
  }
  if (!patch.partner || !patch.thing || !patch.code)
    return refuse(
      'Say whose code it is, what it stands for, and which text holds the code.',
    );
  const next = {
    entityId: patch.entity,
    partnerRelationId: patch.partner,
    thingRelationId: patch.thing,
    codeFieldId: patch.code,
    ...(patch.words && { wordsFieldId: patch.words }),
  };
  if (now && JSON.stringify(now) === JSON.stringify(next))
    return refuse(`Records of “${type}” are codes in this way already.`);
  const why = partnerCodeRefusal(authored, next);
  if (why) return refuse(`Records of “${type}” cannot be codes: ${why}`);
  authored.partnerCodes = [...rest, next] as unknown as Json[];
  return null;
}
