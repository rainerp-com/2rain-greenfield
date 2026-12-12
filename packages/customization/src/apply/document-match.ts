/**
 * Customize patch application, document-match (P2P-1).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import { type Json, type Outcome, list, refusal, version } from './shared.js';

/** The `unsupported` capability a match on a type without lines names. */
export const DOCUMENT_MATCH_TARGET_CAPABILITY =
  'a match rule on a document type without an issuing role with lines';

/**
 * P2P-1: declare a match rule on a document type that carries an issuing
 * role with lines (an open item). The member names existing fields and links;
 * it adds no field. The rule ID, its first version and the owner tolerance
 * setting it reads are derived from the document type's ID, so a person never
 * types one. Everything the rule names is checked by the shared binder
 * (`bindDocumentMatches`) when the candidate compiles.
 */
/** A copy without keys whose value is absent (the stored rule is canonical JSON). */
function defined(value: object): Json {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  );
}

export function declareDocumentMatch(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareDocumentMatch' }>,
): Outcome | null {
  const entityId = patch.entity;
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === entityId,
  );
  const item = ((authored.openItems ?? []) as Json[]).find(
    (candidate) => candidate.entityId === entityId,
  );
  if (
    !entity ||
    entity.lifecycle === 'retired' ||
    !item ||
    item.lines === undefined
  )
    return unsupported(
      DOCUMENT_MATCH_TARGET_CAPABILITY,
      `${String(entity?.label ?? entityId)} is not an issued document with lines; a match rule is declared on one.`,
    );
  if (
    ((authored.documentMatches ?? []) as Json[]).some(
      (declared) => declared.entityId === entityId,
    )
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${String(entity.label)} already declares a match rule.`,
    );
  const [namespace, local] = entityId.split(':entity.') as [string, string];
  authored.documentMatches = [
    ...((authored.documentMatches ?? []) as Json[]),
    {
      schemaVersion: version,
      matchId: `${namespace}:match.${local}`,
      version: 1,
      entityId,
      line: defined(patch.line),
      order: defined(patch.order),
      ...(patch.delivery !== undefined
        ? { delivery: defined(patch.delivery) }
        : {}),
      priceBasis: patch.priceBasis,
      ...(patch.twoWayClasses !== undefined
        ? { twoWayClasses: [...patch.twoWayClasses] }
        : {}),
      toleranceSettingId: `${namespace}:setting.${local}_match_tolerance`,
      deciderPermissionId: patch.deciderPermissionId,
    },
  ];
  return null;
}
