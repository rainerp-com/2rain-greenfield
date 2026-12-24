import {
  archiveOperationOf,
  endingLinks,
  type KeptRecordsDefinition,
} from '../../../canonical-model/src/kept-records.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { setKeeps } from './declare-kept-while.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/** JOB-RIGHT-1: a record that is no longer offered leaves its old work as it
 * is (`kept-records.ts`, `afterArchive`). */
export function applyKeptLinks(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareKeptLinks' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_KEPT_LINKS_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  const archive = archiveOperationOf(authored, patch.entity);
  if (
    !entity ||
    !archive ||
    entity.lifecycle === 'retired' ||
    !isTenantId(String(entity.entityId))
  )
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const type = String(entity.label);
  const offered = endingLinks(authored, patch.entity).map((r) =>
    String(r.relationId),
  );
  const unknown = patch.links.find((link) => !offered.includes(link));
  if (unknown)
    return refuse(
      `The link ${unknown} cannot stay when a ${type} record is archived: something else rests on it, or it does not name a ${type}.`,
    );
  const links = offered.filter((link) => patch.links.includes(link));
  const had =
    ((archive.effect as Json).keeps as KeptRecordsDefinition | undefined)
      ?.afterArchive ?? [];
  if (JSON.stringify([...had].sort()) === JSON.stringify([...links].sort()))
    return refuse(
      links.length
        ? `${type} can already be archived while these still name it.`
        : `${type} has no such rule to take off.`,
    );
  setKeeps(archive, { afterArchive: links });
  return null;
}
