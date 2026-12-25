import { canShowChanges } from '../../../canonical-model/src/change-history.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** HISTORY-1: one name in `changeHistories`, added or taken off. No
 * permission, action, field or stored value is written. */
export function applyChangeHistory(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareChangeHistory' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_CHANGE_HISTORY_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity || !canShowChanges(authored, patch.entity))
    return refuse(
      `Choose a record type that is in use and has a page of its own (${patch.entity}). The changes of lines stand on the record they belong to.`,
    );
  const type = String(entity.label);
  const all = (authored.changeHistories ?? []) as Json[];
  const has = all.some((row) => row.entityId === patch.entity);
  if (patch.show === has)
    return refuse(
      has
        ? `The page of “${type}” already lists its changes.`
        : `The page of “${type}” does not list its changes.`,
    );
  const next = patch.show
    ? [...all, { entityId: patch.entity }]
    : all.filter((row) => row.entityId !== patch.entity);
  if (next.length) authored.changeHistories = next;
  else delete authored.changeHistories;
  return null;
}
