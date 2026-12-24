import {
  hideableFields,
  restrictableRoles,
} from '../../../canonical-model/src/role-reads.js';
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
  const all = (authored.roleReads ?? []) as RoleReadDeclaration[];
  const mine = (one: RoleReadDeclaration) =>
    one.roleKey === patch.roleKey && one.entityId === patch.entity;
  const before = all.find(mine);
  const hidden = [...new Set(patch.hiddenFields)].sort(compareCodeUnits);
  if (
    JSON.stringify([before?.hiddenFieldIds ?? [], before?.ownRelationId]) ===
    JSON.stringify([hidden, patch.ownBy])
  )
    return refuse(
      before
        ? `“${role.label}” is already kept from exactly this on ${String(entity.label)}.`
        : `Tick a field, or choose who the records must name. “${role.label}” is kept from nothing on ${String(entity.label)} now.`,
    );
  const next = [
    ...all.filter((one) => !mine(one)),
    ...(hidden.length || patch.ownBy
      ? [
          {
            schemaVersion: version,
            roleKey: patch.roleKey,
            entityId: patch.entity,
            ...(hidden.length && { hiddenFieldIds: hidden }),
            ...(patch.ownBy && { ownRelationId: patch.ownBy }),
          } as RoleReadDeclaration,
        ]
      : []),
  ];
  if (next.length) authored.roleReads = next;
  else delete authored.roleReads;
  return null;
}
