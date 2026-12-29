/**
 * Customize patch application, linked step (LINKED-STEP S1 + S2, note §2, §11).
 *
 * `addLinkedStep` puts one step on a lifecycle action: when a person confirms
 * the action on a record of `entity`, the same confirmation also does the
 * linkable `operation` (S1 Hand over, S2 Return, on a unit or pool booking role) on the
 * record the single stored link `link` names. Time is the confirmation moment
 * and an empty link stops the action; S1 offers no other choice. STEPS-1: up
 * to six steps, in the order they are added. `remove: true` takes one off (as `requireApproval` takes approval off with
 * `required: false`). Every admission rule (single stored link, unit or pool
 * Hand over or Return on the linked type, one company, no shared ownership tree, no
 * mutual steps, no approval that asks for values, the rules of a list) is the compiler's, with
 * its own sentence; this member only places or removes the declaration.
 */
import {
  belongsTo,
  linkableAction,
  stepTargetOf,
  LINKED_STEP_LIMIT,
} from '../../../canonical-model/src/linked-step.js';
import { stepPosts } from '../../../canonical-model/src/step-catalog.js';
import { followBilledStage } from '../charge-stages.js';
import type { SingleCustomizationPatch } from '../patch.js';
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

type Patch = Extract<SingleCustomizationPatch, { kind: 'addLinkedStep' }>;

export function linkedStepId(
  namespace: string,
  entity: string,
  action: string,
): string {
  return `${namespace}:linkedstep.${localOf(entity)}_${slug(action)}`;
}

/**
 * GREEN-TAG-1: the record a step opens stands on the step's own operation, a
 * move or the Return of a booking. Every rule is the compiler's.
 */
function openedRecord(authored: Json, patch: Patch): Outcome | null {
  const operation = list(authored, 'operations').find(
    (candidate) =>
      candidate.operationId === patch.operation &&
      candidate.lifecycle !== 'retired',
  );
  if (!operation)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no step ${String(patch.operation)}.`,
    );
  if (patch.remove === true) {
    if (!operation.opens)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `${patch.action} does not open a record.`,
      );
    delete operation.opens;
    return null;
  }
  if (operation.opens)
    return unsupported(
      'a second opened record',
      `${patch.action} already opens a record; take it off first to change it.`,
    );
  operation.opens = patch.opens as unknown as Json;
  return null;
}
/** STEPS-2 (b), (c): the step that makes what a stored step posts. */
const makerOf = (step: Json, steps: readonly Json[]): Json | undefined =>
  step.madeBy ? steps.find(({ stepId }) => stepId === step.madeBy) : undefined;
/** The link a stored step follows: its own, or its maker's. */
const linkOf = (step: Json, steps: readonly Json[]): unknown =>
  (makerOf(step, steps) ?? step).relationId;

/** LOST-UNIT-1B: what tells a step of its kinds from another by one button. */
const pressOf = (step: Json | Patch): string =>
  JSON.stringify(
    ['booked', 'onDay', 'addLine', 'undoes'].map(
      (part) => (step as Json)[part] ?? null,
    ),
  );
const pressParts = (patch: Patch): Json =>
  Object.fromEntries(
    (['booked', 'onDay', 'addLine', 'undoes', 'whenNothing'] as const).flatMap(
      (part) => (patch[part] === undefined ? [] : [[part, patch[part]]]),
    ),
  );
const PRESSED = new Set([
  'endLost',
  'moveBooked',
  'addLine',
  'takeBack',
  'moveMade',
]);

/** STEPS-2 (a): the field a stored step sets; two of them share one Edit. */
const setFieldOf = (step: Json): unknown =>
  (step.setField as Json | undefined)?.fieldId;

export function addLinkedStep(authored: Json, patch: Patch): Outcome | null {
  if (patch.opens) return openedRecord(authored, patch);
  const machine = list(authored, 'stateMachines').find(
    (candidate) =>
      (candidate.entity as Json).targetId === patch.entity &&
      candidate.lifecycle !== 'retired',
  );
  // MADE-UNIT-1: a Return, or finished goods that go into stock, is no action
  // of a lifecycle: what it opens stands on its operation alone.
  const own = () =>
    patch.remove && patch.operation && !patch.link
      ? openedRecord(authored, patch)
      : undefined;
  if (!machine) {
    const done = own();
    if (done !== undefined) return done;
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no record type with a lifecycle ${patch.entity}.`,
    );
  }
  const transition = (machine.transitions as Json[]).find(
    (candidate) => slug(String(candidate.label)) === slug(patch.action),
  );
  if (!transition) {
    const done = own();
    if (done !== undefined) return done;
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `This lifecycle has no action named ${patch.action}.`,
    );
  }
  // An opened record stands on the step's own operation, a move or a Return; a
  // step of the list without a link is an engine action, never one of those.
  if (
    patch.remove &&
    patch.operation &&
    !patch.link &&
    !((transition.linkedSteps ?? []) as Json[]).some(
      (step) =>
        step.operationId === patch.operation && step.relationId === undefined,
    )
  )
    return openedRecord(authored, patch);
  if (patch.remove === true) {
    if (!transition.linkedSteps)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'This action does not do a linked step.',
      );
    const steps = transition.linkedSteps as Json[];
    if (steps.length > 1 && !patch.operation)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `This action does ${String(steps.length)} steps. Say which one to take off.`,
      );
    const left = patch.operation
      ? steps.filter(
          (step) =>
            step.operationId !== patch.operation ||
            linkOf(step, steps) !== patch.link ||
            makerOf(step, steps)?.operationId !== patch.madeBy ||
            setFieldOf(step) !== patch.fieldId ||
            pressOf(step) !== pressOf(patch),
        )
      : [];
    if (patch.operation && left.length === steps.length)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'This action does not do that step.',
      );
    const orphan = left.find(
      (step) =>
        step.madeBy && !left.some(({ stepId }) => stepId === step.madeBy),
    );
    if (orphan)
      return unsupported(
        'a step without what it posts',
        'Another step of this action takes or issues what this step makes. Take that step off first.',
      );
    if (left.length) transition.linkedSteps = left;
    else delete transition.linkedSteps;
    const above = belongsTo(authored, patch.entity, patch.link) && patch.link;
    if (!patch.link || above)
      followBilledStage(
        authored,
        patch.entity,
        patch.operation,
        String((transition.toState as Json).targetId),
        above || undefined,
      );
    return null;
  }
  // LOST-UNIT-2: said in the change itself, so whoever approves it reads it and
  // a sign-in that keeps new parts closed knows it by its own word.
  if (
    (belongsTo(authored, patch.entity, patch.link) !== undefined) !==
    (patch.above === true)
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'A step on the record that a line belongs to says so, and no other step does.',
    );
  const already = (transition.linkedSteps ?? []) as Json[];
  if (
    already.some(
      (step) =>
        step.operationId === patch.operation &&
        linkOf(step, already) === patch.link &&
        makerOf(step, already)?.operationId === patch.madeBy &&
        setFieldOf(step) === patch.setField?.fieldId &&
        pressOf(step) === pressOf(patch),
    )
  )
    return unsupported(
      'the same linked step twice',
      'This action already does this linked step; take it off first to change it.',
    );
  if (already.length >= LINKED_STEP_LIMIT)
    return unsupported(
      'a longer list of steps',
      `This action already does ${String(LINKED_STEP_LIMIT)} steps; take one off first.`,
    );
  // STEPS-2 (b), (c): the step of this list whose slip or invoice it posts.
  const maker = patch.madeBy
    ? already.find(
        (step) =>
          step.operationId === patch.madeBy && step.relationId === patch.link,
      )
    : undefined;
  if (patch.madeBy && !maker)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'This action does not make what this step would post. Add the step that makes it first.',
    );
  const made = maker
    ? stepTargetOf(
        authored,
        patch.entity,
        { madeBy: String(maker.stepId) },
        already as never,
      )
    : undefined;
  // STEPS-1 (c): an engine action of the catalogue, on the record a link
  // names or, without a link, on the moved record itself.
  const act = patch.operation
    ? linkableAction(
        authored as unknown as Parameters<typeof linkableAction>[0],
        patch.operation,
        patch.booked || patch.addLine
          ? String(
              stepTargetOf(
                authored,
                patch.entity,
                {
                  ...pressParts(patch),
                  ...(patch.link ? { relationId: patch.link } : {}),
                },
                [],
              ),
            )
          : maker
            ? String(made)
            : patch.link
              ? String(
                  (
                    list(authored, 'relations').find(
                      (relation) => relation.relationId === patch.link,
                    )?.targetEntity as Json | undefined
                  )?.targetId,
                )
              : patch.entity,
        {
          ...pressParts(patch),
          ...(maker ? { madeBy: String(maker.stepId) } : {}),
          ...(patch.setField ? { setField: patch.setField } : {}),
        },
      )
    : null;
  if ((!patch.link && !act) || !patch.operation)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'A linked step names a link and an operation.',
    );
  // BILL-FIRST-1: said in the change itself, as `above` is.
  if (
    (!maker && stepPosts(act?.kind) && act?.kind !== 'takeStock') !==
    (patch.posts === true)
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'A step that posts a record which is there already says so, and no other step does.',
    );
  // LINKED-STEP-MOVE (note §2): an operation that is a lifecycle move on the
  // linked type makes a move step; its id is the move's step id plus `.move`,
  // so adding or removing a hand-over never renames it. Every admission rule
  // (M1-M11) is the compiler's.
  const named = list(authored, 'operations').find(
    (candidate) => candidate.operationId === patch.operation,
  );
  const move =
    !PRESSED.has(String(act?.kind)) &&
    (named?.effect as Json | undefined)?.kind === 'transitionStateEffect';
  if (patch.keeps && !move)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Only a step that moves the linked record says whether this one still has it.',
    );
  const ownId = linkedStepId(namespaceOf(authored), patch.entity, patch.action);
  // STEPS-1: the first step keeps the ID it always had; the next ones carry
  // their place, or the first number that is free.
  const taken = new Set(
    already.map((step) => String(step.stepId).replace(/\.move$/u, '')),
  );
  let stepId = ownId;
  for (let at = 2; taken.has(stepId); at += 1)
    stepId = `${ownId}.${String(at)}`;
  // STEPS-1 (c): drafts and the clock run after every move, so a move added
  // later goes before them; among themselves the owner's order stands.
  // STEPS-2 (a): a field is set before the action and every other step.
  // One of a record the list makes: before the step that posts that record.
  // LOST-UNIT-1B: a booking that ends goes before the action as well.
  const after =
    act?.kind === 'endLost'
      ? already.findIndex((step) => !step.setField && !step.onDay)
      : patch.setField
        ? already.findIndex((step) =>
            maker
              ? step.madeBy === maker.stepId && !step.setField
              : !step.setField,
          )
        : act
          ? already.length
          : already.findIndex(
              (step) =>
                step.operationKind === 'action' &&
                !step.setField &&
                !step.onDay,
            );
  const at = after < 0 ? already.length : after;
  transition.linkedSteps = [
    ...already.slice(0, at),
    {
      kind: 'linkedStep',
      operationId: patch.operation,
      ...(patch.link && !maker ? { relationId: patch.link } : {}),
      schemaVersion: version,
      stepId: move ? `${stepId}.move` : stepId,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
      ...(move
        ? { operationKind: 'move' }
        : act
          ? { operationKind: 'action' }
          : {}),
      ...(patch.keeps ? { keeps: true } : {}),
      ...(patch.whenRefused ? { whenRefused: patch.whenRefused } : {}),
      ...(patch.setField ? { setField: patch.setField } : {}),
      ...(maker ? { madeBy: String(maker.stepId) } : {}),
      ...pressParts(patch),
    },
    ...already.slice(at),
  ];
  const above = belongsTo(authored, patch.entity, patch.link) && patch.link;
  if (act?.kind === 'billTime' && (!patch.link || above))
    followBilledStage(
      authored,
      patch.entity,
      patch.operation,
      String((transition.toState as Json).targetId),
      above || undefined,
    );
  return null;
}
