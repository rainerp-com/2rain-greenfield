import {
  namedByTheirList,
  namedThingRefusal,
  otherNameLinks,
  otherNameRefusal,
  otherNamesOf,
  otherNameText,
  readsOneCompany,
  type OtherNameType,
} from '../../../canonical-model/src/other-names.js';
import { rows, target } from '../../../canonical-model/src/record-fact.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  namespaceOf,
  recordTypeEntityId,
  refusal,
} from './shared.js';

export const WORDS_TYPE = 'Words that mean the same';
export const namesTypeLabel = (label: string) =>
  `Other names of ${label}`.slice(0, 80).trim();
/**
 * What the list that is made is called, with its text and its link. The change
 * keeps these words when it is drafted: they give the list its identity, and a
 * type that is called something else later still finds its names there.
 */
export interface NamesListWords {
  readonly list: string;
  readonly name: string;
  readonly link?: string | undefined;
}
export const namesListWords = (
  def: unknown,
  entityId: string | undefined,
): NamesListWords => {
  if (entityId === undefined) return { list: WORDS_TYPE, name: 'Words' };
  const label = String(
    rows(def, 'entities').find((one) => one.entityId === entityId)?.label,
  );
  return { list: namesTypeLabel(label), name: 'Other name', link: label };
};

/** The entry of a record type, or that of the words. */
export const otherNamesFor = (
  def: unknown,
  entityId: string | undefined,
): OtherNameType | undefined =>
  otherNamesOf(def).find(({ thingRelationId }) =>
    entityId === undefined
      ? thingRelationId === undefined
      : thingRelationId !== undefined &&
        target(
          rows(def, 'relations').find(
            (one) => one.relationId === thingRelationId,
          )?.targetEntity,
        ) === entityId,
  );

/**
 * OTHER-NAMES-1: one entry in `otherNames`, and the record type its rows are
 * of, where the company has none yet: an ordinary one, with rights of its own.
 */
export function applyOtherNames(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOtherNames' }>,
  make: (
    authored: Json,
    patches: readonly SingleCustomizationPatch[],
  ) => Outcome | null,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_OTHER_NAMES_INVALID', sentence);
  const { entity, from } = patch;
  const thing = list(authored, 'entities').find(
    (one) => one.entityId === entity,
  );
  if (entity !== undefined && !thing)
    return refuse(`Choose a record type that is in use (${entity}).`);
  const label = String(thing?.label);
  const all = otherNamesOf(authored);
  const now = otherNamesFor(authored, entity);
  if (patch.names === 'none') {
    if (!now)
      return refuse(
        entity
          ? `Records of “${label}” have no other names that can be taken off here.`
          : 'There is no list of words that mean the same.',
      );
    const rest = all.filter(({ entityId }) => entityId !== now.entityId);
    if (rest.length) authored.otherNames = rest as unknown as Json[];
    else delete authored.otherNames;
    return null;
  }
  if (patch.names !== 'on')
    return refuse('Say whether other names are turned on or taken off.');
  if (now || (entity && namedByTheirList(authored).has(entity)))
    return refuse(
      entity
        ? `Records of “${label}” have other names already.`
        : 'There is a list of words that mean the same already.',
    );
  if (entity) {
    const why = namedThingRefusal(authored, entity);
    if (why)
      return refuse(
        `Records of “${label}” cannot have other names, because ${why}.`,
      );
  }
  let entityId: string;
  let thingRelationId: string | undefined;
  if (from !== undefined) {
    const link = list(authored, 'relations').find(
      (one) => one.relationId === from,
    );
    if (!entity || !link || target(link.targetEntity) !== entity)
      return refuse('Choose a listed list of names, or have a new one made.');
    entityId = target(link.sourceEntity);
    thingRelationId = from;
  } else {
    const words = patch.writes ?? namesListWords(authored, entity);
    entityId = recordTypeEntityId(namespaceOf(authored), words.list);
    // Taken off and turned on again: the names that were there count again.
    if (!list(authored, 'entities').some((one) => one.entityId === entityId)) {
      const made = make(authored, [
        {
          kind: 'addRecordType',
          label: words.list,
          companyOwnership:
            entity && readsOneCompany(authored, entity)
              ? 'entityOwned'
              : 'tenantShared',
          fields: [
            {
              label: words.name,
              type: 'text',
              required: true,
            },
          ],
        } as SingleCustomizationPatch,
        ...(entity
          ? [
              {
                kind: 'addLink',
                entity: entityId,
                target: entity,
                label: words.link ?? label,
                required: true,
              } as SingleCustomizationPatch,
            ]
          : []),
      ]);
      if (made) return made;
    }
    if (entity)
      thingRelationId = otherNameLinks(authored, entityId)
        .filter((one) => target(one.targetEntity) === entity)
        .map((one) => String(one.relationId))[0];
  }
  const next: OtherNameType = {
    entityId,
    ...(thingRelationId !== undefined && { thingRelationId }),
    nameFieldId: String(otherNameText(authored, entityId)?.fieldId),
  };
  const why =
    all.some((one) => one.entityId === entityId) ||
    (entity && thingRelationId === undefined)
      ? 'Its records are something else already.'
      : otherNameRefusal(authored, next);
  if (why) return refuse(`That list cannot hold the names: ${why}`);
  authored.otherNames = [...all, next] as unknown as Json[];
  return null;
}
