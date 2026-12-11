/**
 * Customize patch application, approval (X30-APPROVAL-BLOCK, X11).
 *
 * `requireApproval` puts the general approval block on, or takes it off:
 *  - one action of a record type's lifecycle (`action`): the action then runs
 *    only with a decision on the record's current version by a holder of a
 *    new "Approve <action>" permission in the record's company;
 *  - the record type's edits (`changes`, with the lifecycle states `whileIn`
 *    which they need it): in those states an edit is proposed and applied
 *    only when a holder of a new "Approve changes" permission approves it.
 *    The record type is a lifecycle's own type or a line table of one.
 *
 * `required: false` takes it off. First-party record types are included: the
 * block changes no storage and no state; the compiler refuses it on a
 * lifecycle another writer moves (X5). The minted permission is retired, not
 * deleted, when the block is taken off, so turning it back on reuses it.
 */
import {
  lineStockBindings,
  lineStockHosts,
} from '../../../canonical-model/src/line-stock.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { LINE_STOCK_SENTENCES } from './line-stock.js';
import { unsupported } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  namespaceOf,
  refusal,
  slug,
  version,
} from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'requireApproval' }>;

const reference = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

/** Mint (or re-activate) the decider permission on the approved type. */
function deciderPermission(
  authored: Json,
  permissionId: string,
  label: string,
  resource: Json,
): void {
  const existing = list(authored, 'permissions').find(
    (permission) => permission.permissionId === permissionId,
  );
  if (existing) {
    delete existing.lifecycle;
    return;
  }
  list(authored, 'permissions').push({
    action: 'transition',
    kind: 'permissionDefinition',
    label,
    permissionId,
    resource,
    schemaVersion: version,
  });
}

function retirePermission(authored: Json, permissionId: string): void {
  const existing = list(authored, 'permissions').find(
    (permission) => permission.permissionId === permissionId,
  );
  if (existing) existing.lifecycle = 'retired';
}

export function requireApproval(authored: Json, patch: Patch): Outcome | null {
  const required = patch.required !== false;
  const namespace = namespaceOf(authored);
  const machines = list(authored, 'stateMachines');
  if (patch.action !== undefined) {
    const machine = machines.find(
      (candidate) => (candidate.entity as Json).targetId === patch.entity,
    );
    if (!machine)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `There is no record type with a lifecycle ${patch.entity}.`,
      );
    const transition = (machine.transitions as Json[]).find(
      (candidate) => slug(String(candidate.label)) === slug(patch.action!),
    );
    if (!transition)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `This lifecycle has no action named ${patch.action}.`,
      );
    const permissionId = `${namespace}:permission.${localOf(patch.entity)}_approve_${slug(patch.action)}`;
    if (!required) {
      if (!transition.approval)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'This action does not need an approval.',
        );
      const approval = transition.approval as Json;
      const decider = approval.decider as Json;
      if (approval.argumentFields)
        transition.argumentFields = approval.argumentFields;
      delete transition.approval;
      if (decider.targetId === permissionId)
        retirePermission(authored, permissionId);
      return null;
    }
    // MFG block 9 (L14): the rule "Lines take stock" refuses from the other
    // order (L11), met here first; the declaration check repeats both.
    if (lineStockHosts(authored).has(patch.entity)) {
      const entity = list(authored, 'entities').find(
        (candidate) => candidate.entityId === patch.entity,
      );
      const noun =
        lineStockBindings(authored).find(
          ({ binding }) => binding.host.entity === patch.entity,
        )?.binding.noun ?? 'stock';
      return refusal(
        'CUSTOMIZE_LINE_STOCK_INVALID',
        LINE_STOCK_SENTENCES.guardedMachine(
          String(entity?.label ?? patch.entity),
          noun,
        ),
      );
    }
    if (transition.approval)
      return unsupported(
        'changing an existing approval',
        'This action already needs an approval; take it off first to change it.',
      );
    if (
      list(authored, 'permissions').some(
        (permission) =>
          permission.permissionId === permissionId &&
          ((permission.resource as Json).targetId !== patch.entity ||
            permission.action !== 'transition'),
      )
    )
      return refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `The approval permission ${permissionId} is already used; choose another action.`,
      );
    if (transition.argumentFields && patch.argumentFields) {
      const declared = (transition.argumentFields as Json[])
        .map((field) => String(field.targetId))
        .sort();
      if (
        JSON.stringify(declared) !==
        JSON.stringify([...patch.argumentFields].sort())
      )
        return unsupported(
          'changing move arguments',
          'The approval must review exactly the fields declared for this move.',
        );
    }
    deciderPermission(
      authored,
      permissionId,
      `Approve ${String(transition.label)}`,
      machine.entity as Json,
    );
    transition.approval = {
      ...(patch.argumentFields && !transition.argumentFields
        ? {
            argumentFields: patch.argumentFields.map((id) =>
              reference('fieldReference', id),
            ),
          }
        : {}),
      decider: reference('permissionReference', permissionId),
      kind: 'moveApproval',
      ...(patch.requesterMayDecide ? { requesterMayDecide: true } : {}),
      schemaVersion: version,
    };
    return null;
  }
  // changes: the record type's update operation.
  const operation = list(authored, 'operations').find(
    (candidate) =>
      candidate.lifecycle !== 'retired' &&
      (candidate.effect as Json).kind === 'updateRecordEffect' &&
      ((candidate.effect as Json).entity as Json).targetId === patch.entity,
  );
  if (!operation)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no record type ${patch.entity} whose records are edited.`,
    );
  const own = machines.find(
    (candidate) => (candidate.entity as Json).targetId === patch.entity,
  );
  const parent = own
    ? undefined
    : list(authored, 'relations').find(
        (relation) =>
          relation.lifecycle !== 'retired' &&
          relation.ownership === 'parentScopedChild' &&
          (relation.sourceEntity as Json).targetId === patch.entity,
      );
  const machine =
    own ??
    (parent &&
      machines.find(
        (candidate) =>
          (candidate.entity as Json).targetId ===
          (parent.targetEntity as Json).targetId,
      ));
  if (!machine)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Edits need an approval only on a record type with a lifecycle, or a line table of one.',
    );
  const header = (machine.entity as Json).targetId as string;
  const permissionId = `${namespace}:permission.${localOf(header)}_approve_${localOf(patch.entity) === localOf(header) ? 'changes' : 'line_changes'}`;
  if (!required) {
    if (!operation.changeApproval)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'Edits of this record type do not need an approval.',
      );
    const decider = (operation.changeApproval as Json).decider as Json;
    delete operation.changeApproval;
    if (decider.targetId === permissionId)
      retirePermission(authored, permissionId);
    return null;
  }
  if (operation.changeApproval)
    return unsupported(
      'changing an existing approval',
      'Edits of this record type already need an approval; take it off first to change it.',
    );
  const states = (machine.states as Json[]).filter((state) =>
    (patch.whileIn ?? []).some(
      (label) => slug(label) === slug(String(state.label)),
    ),
  );
  const initial = ((machine.initialState as Json) ?? {}).targetId;
  if (
    states.length !== new Set((patch.whileIn ?? []).map(slug)).size ||
    states.some((state) => state.stateId === initial)
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Name the lifecycle states, other than the first, in which edits need an approval.',
    );
  deciderPermission(
    authored,
    permissionId,
    own ? 'Approve changes' : 'Approve line changes',
    machine.entity as Json,
  );
  operation.changeApproval = {
    decider: reference('permissionReference', permissionId),
    kind: 'changeApproval',
    ...(patch.requesterMayDecide ? { requesterMayDecide: true } : {}),
    schemaVersion: version,
    whileIn: states.map((state) =>
      reference('stateReference', String(state.stateId)),
    ),
  };
  return null;
}
