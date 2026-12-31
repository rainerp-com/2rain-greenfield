import {
  hideableFields,
  markedUpPrices,
  markUpFields,
  restrictableRoles,
} from '../../../canonical-model/src/role-reads.js';
import { recordTreesOf } from '../../../canonical-model/src/record-tree.js';
import type { RoleReadDeclaration } from '../../../canonical-model/src/role-reads-schema.js';
import { compareCodeUnits } from '../../../canonical-model/src/diagnostics.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal, version } from './shared.js';

/**
 * READ-SCOPE-1: one role, one record type, all that is kept from it. No
 * permission, role or record is written. Whether another part of the
 * application would still show it is asked of the whole design after every
 * change (`apply.ts`), whichever came last.
 */
export function applyRoleReads(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareRoleReads' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_ROLE_READS_INVALID', sentence);
  const role = restrictableRoles(authored).find(
    ({ roleKey }) => roleKey === patch.roleKey,
  );
  if (!role)
    return refuse(
      'Choose a role made of selected permissions. A role with every permission, and the owner, cannot be kept from anything.',
    );
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity && row.lifecycle !== 'retired',
  );
  if (!entity) return refuse(`Choose a listed record type (${patch.entity}).`);
  const known = new Set(
    hideableFields(authored, patch.entity).map(({ fieldId }) => fieldId),
  );
  const stray = patch.hiddenFields.find((id) => !known.has(id));
  if (stray !== undefined)
    return refuse(
      `Only a field you added to ${String(entity.label)} can be hidden (${stray}).`,
    );
  if (
    patch.ownUnder !== undefined &&
    !recordTreesOf(authored).some(({ treeId }) => treeId === patch.ownUnder)
  )
    return refuse(`There is no such tree of records (${patch.ownUnder}).`);
  const all = (authored.roleReads ?? []) as RoleReadDeclaration[];
  const mine = (one: RoleReadDeclaration) =>
    one.roleKey === patch.roleKey && one.entityId === patch.entity;
  const before = all.find(mine);
  const hidden = [...new Set(patch.hiddenFields)].sort(compareCodeUnits);
  const shown = [...new Set(patch.shownPrices ?? [])].sort(compareCodeUnits);
  const prices = markedUpPrices(authored, patch.entity);
  const added = shown.filter((id) => !before?.shownFieldIds?.includes(id));
  const other = added.find((id) => !prices.some((one) => one.fieldId === id));
  if (other !== undefined)
    return refuse(
      `Only a price that starts from a cost with a mark-up can be shown without the cost (${other}).`,
    );
  if (
    JSON.stringify([
      before?.hiddenFieldIds ?? [],
      before?.ownRelationId,
      before?.ownTreeId,
      before?.shownFieldIds ?? [],
    ]) === JSON.stringify([hidden, patch.ownBy, patch.ownUnder, shown])
  )
    return refuse(
      before
        ? `“${role.label}” is already kept from exactly this on ${String(entity.label)}.`
        : `Tick a field, or choose who the records must name. “${role.label}” is kept from nothing on ${String(entity.label)} now.`,
    );
  const next = [
    ...all.filter((one) => !mine(one)),
    ...(hidden.length || patch.ownBy || patch.ownUnder || shown.length
      ? [
          {
            schemaVersion: version,
            roleKey: patch.roleKey,
            entityId: patch.entity,
            ...(hidden.length && { hiddenFieldIds: hidden }),
            ...(patch.ownBy && { ownRelationId: patch.ownBy }),
            ...(patch.ownUnder && { ownTreeId: patch.ownUnder }),
            ...(shown.length && { shownFieldIds: shown }),
          } as RoleReadDeclaration,
        ]
      : []),
  ];
  // Price and mark-up together tell the cost, so the mark-up is hidden from
  // the role with it, and stays so until the company gives it back.
  for (const price of prices.filter((one) => added.includes(one.fieldId))) {
    const entityId = price.bands!.entityId;
    const at = next.findIndex(
      (one) => one.roleKey === patch.roleKey && one.entityId === entityId,
    );
    const known = at < 0 ? undefined : next[at];
    const entry: RoleReadDeclaration = {
      schemaVersion: version,
      roleKey: patch.roleKey,
      entityId,
      ...known,
      hiddenFieldIds: [
        ...new Set([...(known?.hiddenFieldIds ?? []), ...markUpFields(price)]),
      ].sort(compareCodeUnits),
    };
    if (at < 0) next.push(entry);
    else next[at] = entry;
  }
  if (next.length) authored.roleReads = next;
  else delete authored.roleReads;
  return null;
}
