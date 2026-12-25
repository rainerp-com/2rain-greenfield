import { guardableMachineIds } from '../../../compiler/src/workflows.js';
import {
  MAX_KEPT_WHILE,
  archiveOperationOf,
  decidedAcross,
  keptWhileLinks,
  touching,
  type KeptRecordsDefinition,
} from '../../../canonical-model/src/kept-records.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/** Writes one of the two rules an Archive operation carries, or takes it off;
 * without a rule the operation is as it was before the first. */
export function setKeeps(
  archive: Json,
  part: Partial<KeptRecordsDefinition>,
): void {
  const effect = archive.effect as Json;
  const { keeps: had, ...bare } = effect;
  const keeps = Object.fromEntries(
    Object.entries({ ...((had ?? {}) as Json), ...part }).filter(
      ([, rule]) => Array.isArray(rule) && rule.length > 0,
    ),
  );
  archive.effect = {
    ...bare,
    ...(Object.keys(keeps).length ? { keeps } : {}),
  };
}

/** JOB-RIGHT-1: what was agreed stays (`kept-records.ts`, `whileLinked`). */
export function applyKeptWhile(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareKeptWhile' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_KEPT_WHILE_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  if (
    !entity ||
    entity.lifecycle === 'retired' ||
    !isTenantId(String(entity.entityId))
  )
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const type = String(entity.label);
  const link = keptWhileLinks(
    authored,
    patch.entity,
    guardableMachineIds(authored as never),
  ).find((one) => one.relationId === patch.link);
  const archive = archiveOperationOf(authored, patch.entity);
  if (!link || !archive)
    return refuse(
      `${type} has no link (${patch.link}) to a record type with stages, has no stages itself, or is moved by the platform.`,
    );
  const had = ((archive.effect as Json).keeps ?? {}) as KeptRecordsDefinition;
  const others = (had.whileLinked ?? []).filter(
    (one) => one.relationId !== patch.link,
  );
  const mine = (had.whileLinked ?? []).find(
    (one) => one.relationId === patch.link,
  );
  if (
    !patch.states.length &&
    !patch.linkedStates.length &&
    !patch.actions.length
  ) {
    if (!mine) return refuse(`${type} has no such rule to take off.`);
    setKeeps(archive, { whileLinked: others });
    return null;
  }
  if (!patch.states.length || !patch.linkedStates.length)
    return refuse(
      'Tick at least one stage on each side, or none at all to take the rule off.',
    );
  if (
    !patch.states.every((state) => link.stateIds.includes(state)) ||
    !patch.linkedStates.every((state) => link.linkedStateIds.includes(state))
  )
    return refuse(
      'Choose from the listed stages. The first stage of a record type is not one of them: a new record starts there and has to be filled in.',
    );
  const across = touching(link.transitions, patch.states);
  const stray = patch.actions.find(
    (one) => !across.some(({ id }) => id === one),
  );
  if (stray)
    return refuse(
      `“${link.transitions.find(({ id }) => id === stray)?.label ?? stray}” does not touch the stages you ticked, so it is not stopped. Leave it unticked.`,
    );
  const rule = {
    relationId: patch.link,
    linkedStateIds: link.linkedStateIds.filter((state) =>
      patch.linkedStates.includes(state),
    ),
    stateIds: link.stateIds.filter((state) => patch.states.includes(state)),
    transitionIds: across
      .filter(({ id }) => patch.actions.includes(id))
      .map(({ id }) => id),
  };
  const [decided] = decidedAcross(authored, link, rule);
  if (decided)
    return refuse(
      `“${decided.label}” is decided by the customer on a link, so it cannot be stopped or compared. Tick it as an action that may change what is agreed, or take the customer decision away first.`,
    );
  if (mine && JSON.stringify(mine) === JSON.stringify(rule))
    return refuse(`${type} already stays as it is in these stages.`);
  if (others.length >= MAX_KEPT_WHILE)
    return refuse(
      `${type} already has ${String(MAX_KEPT_WHILE)} such rules. Take one off first.`,
    );
  setKeeps(archive, { whileLinked: [...others, rule] });
  return null;
}
