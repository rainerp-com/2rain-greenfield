/**
 * Customize patch application, move approval (X30-APPROVAL-BLOCK).
 *
 * `requireApproval` puts the general approval block on one action of a
 * tenant record type's lifecycle: the action then runs only with a decision
 * on the record's current version, by a holder of a new "Approve <action>"
 * permission in the record's company. It changes no storage and no state; it
 * mints one permission and sets the transition's `approval`.
 */
import type { SingleCustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  push,
  refusal,
  slug,
  version,
} from './shared.js';

export function requireApproval(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'requireApproval' }>,
): Outcome | null {
  const machine = list(authored, 'stateMachines').find(
    (candidate) => (candidate.entity as Json).targetId === patch.entity,
  );
  if (!isTenantId(patch.entity) || !machine)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no tenant record type with a lifecycle ${patch.entity}.`,
    );
  const transitions = machine.transitions as Json[];
  const transition = transitions.find(
    (candidate) => slug(String(candidate.label)) === slug(patch.action),
  );
  if (!transition)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `This lifecycle has no action named ${patch.action}.`,
    );
  if (transition.approval)
    return unsupported(
      'changing an existing approval',
      'This action already needs an approval.',
    );
  const namespace = namespaceOf(authored);
  const permissionId = `${namespace}:permission.${localOf(patch.entity)}_approve_${slug(patch.action)}`;
  if (
    list(authored, 'permissions').some(
      (permission) => permission.permissionId === permissionId,
    )
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `The approval permission ${permissionId} is already used; choose another action.`,
    );
  push(authored, 'permissions', {
    action: 'transition',
    kind: 'permissionDefinition',
    label: `Approve ${String(transition.label)}`,
    permissionId,
    resource: machine.entity,
    schemaVersion: version,
  });
  transition.approval = {
    decider: {
      kind: 'permissionReference',
      schemaVersion: version,
      targetId: permissionId,
    },
    kind: 'moveApproval',
    ...(patch.requesterMayDecide ? { requesterMayDecide: true } : {}),
    schemaVersion: version,
  };
  return null;
}
