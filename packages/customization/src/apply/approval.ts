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
import { canonicalize } from '@north-star/canonical-model';
import { recordFollowerProblem } from '../../../canonical-model/src/record-follower.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import { ownNumbering } from '../own-numbering.js';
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

/**
 * OWNER-APPROVER-1: the approver the owner names, as stored on the approval.
 * It is one of this application's staff roles (one the owner made; a person is
 * named by a role assigned to them). It narrows the decider permission, never
 * grants it.
 */
function namedApprover(
  authored: Json,
  approver: NonNullable<Patch['approver']>,
): Json | Outcome {
  if (
    !list(authored, 'staffRoles').some(
      (role) => role.roleKey === approver.roleKey,
    )
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no staff role ${approver.roleKey} to name as the approver; make the role first.`,
    );
  return { kind: 'role', roleKey: approver.roleKey };
}

/** APPROVE-BY-AMOUNT-1: every staff role the steps name exists. */
function namedSteps(authored: Json, patch: Patch): Outcome | null {
  for (const { approver } of [
    ...(patch.lines ? [patch.lines] : []),
    ...(patch.steps ?? []),
    ...(patch.inOrder?.steps ?? []),
  ])
    if (approver.kind === 'role') {
      const named = namedApprover(authored, approver);
      if (isOutcome(named)) return named;
    }
  return null;
}

/** Who approves from which amount, in place of whoever approved before. */
function putSteps(approval: Json, patch: Patch): void {
  delete approval.approver;
  delete approval.requesterMayDecide;
  if (patch.steps) {
    approval.amount = { ...patch.amount };
    approval.steps = structuredClone(patch.steps);
  } else {
    delete approval.amount;
    delete approval.steps;
  }
  if (patch.lines) approval.lines = structuredClone(patch.lines);
  else delete approval.lines;
  if (patch.inOrder) approval.inOrder = structuredClone(patch.inOrder);
  else delete approval.inOrder;
}

/** An approval whose steps say who approves. */
const inSteps = (of: { steps?: unknown; lines?: unknown; inOrder?: unknown }) =>
  Boolean(of.steps ?? of.lines ?? of.inOrder);

const isOutcome = (value: Json | Outcome): value is Outcome =>
  value !== null && typeof value === 'object' && 'status' in value;

/**
 * OWNER-APPROVER-1: name (or change) who approves an approval that is already
 * on. Only the approver may differ: anything else is still "take it off first".
 */
function renameApprover(
  authored: Json,
  approval: Json,
  patch: Patch,
  same: boolean,
): Outcome | null | undefined {
  // Named by amount: one name for every amount is another approval.
  if (!patch.approver || !same || inSteps(approval)) return undefined;
  const approver = namedApprover(authored, patch.approver);
  if (isOutcome(approver)) return approver;
  if (
    (approval.approver as Json | undefined)?.roleKey === patch.approver.roleKey
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `The staff role “${String(
        list(authored, 'staffRoles').find(
          (role) => role.roleKey === patch.approver!.roleKey,
        )?.label ?? patch.approver.roleKey,
      )}” is already the approver.`,
    );
  approval.approver = approver;
  return null;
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
    if (transition.approval) {
      const approval = transition.approval as Json;
      if (inSteps(patch)) {
        // APPROVAL-STEPS-1: a limit of the lines is never lost in silence.
        if (patch.inOrder && approval.lines)
          return unsupported(
            'steps beside a limit of the lines',
            'This approval also asks when a line is above its limit. Steps cannot hold that yet; take that off first if you want steps instead.',
          );
        const missing = namedSteps(authored, patch);
        if (missing) return missing;
        if (
          canonicalize([
            approval.amount ?? null,
            approval.steps ?? null,
            approval.lines ?? null,
            approval.inOrder ?? null,
          ] as never) ===
          canonicalize([
            patch.amount ?? null,
            patch.steps ?? null,
            patch.lines ?? null,
            patch.inOrder ?? null,
          ] as never)
        )
          return refusal(
            'CUSTOMIZE_DUPLICATE_LABEL',
            'This action is already approved by exactly these limits and people.',
          );
        putSteps(approval, patch);
        return null;
      }
      const renamed = renameApprover(
        authored,
        approval,
        patch,
        patch.argumentFields === undefined &&
          (patch.requesterMayDecide === true) ===
            (approval.requesterMayDecide === true),
      );
      if (renamed !== undefined) return renamed;
      return unsupported(
        'changing an existing approval',
        'This action already needs an approval; take it off first to change it.',
      );
    }
    const approver = patch.approver && namedApprover(authored, patch.approver);
    if (approver && isOutcome(approver)) return approver;
    const missing = namedSteps(authored, patch);
    if (missing) return missing;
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
    // NUMBER-OWN-1: nobody fills a field the server numbers.
    const numbered = list(authored, 'fields').find(
      (field) =>
        patch.argumentFields?.includes(String(field.fieldId)) &&
        ownNumbering(field),
    );
    if (numbered)
      return refusal(
        'CUSTOMIZE_NUMBERING_INVALID',
        `“${String(numbered.label)}” is numbered by itself, so “${String(transition.label)}” cannot ask for it.`,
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
      ...(approver ? { approver } : {}),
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
    if (inSteps(patch)) putSteps(transition.approval as Json, patch);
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
  const states = (machine.states as Json[]).filter((state) =>
    (patch.whileIn ?? []).some(
      (label) => slug(label) === slug(String(state.label)),
    ),
  );
  if (operation.changeApproval) {
    const approval = operation.changeApproval as Json;
    const renamed = renameApprover(
      authored,
      approval,
      patch,
      states.length === new Set((patch.whileIn ?? []).map(slug)).size &&
        JSON.stringify(states.map((state) => String(state.stateId)).sort()) ===
          JSON.stringify(
            (approval.whileIn as Json[])
              .map((state) => String(state.targetId))
              .sort(),
          ) &&
        (patch.requesterMayDecide === true) ===
          (approval.requesterMayDecide === true),
    );
    if (renamed !== undefined) return renamed;
    return unsupported(
      'changing an existing approval',
      'Edits of this record type already need an approval; take it off first to change it.',
    );
  }
  const approver = patch.approver && namedApprover(authored, patch.approver);
  if (approver && isOutcome(approver)) return approver;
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
    ...(approver ? { approver } : {}),
    decider: reference('permissionReference', permissionId),
    kind: 'changeApproval',
    ...(patch.requesterMayDecide ? { requesterMayDecide: true } : {}),
    schemaVersion: version,
    whileIn: states.map((state) =>
      reference('stateReference', String(state.stateId)),
    ),
  };
  // RECORD-FOLLOWS-1: whoever approves an edit does not read what follows it.
  const follower = recordFollowerProblem(authored);
  if (follower) return refusal('CUSTOMIZE_FOLLOWER_INVALID', follower);
  return null;
}
