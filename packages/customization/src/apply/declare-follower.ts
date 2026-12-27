import {
  followerActions,
  recordFollowerProblem,
  type RecordFollower,
} from '../../../canonical-model/src/record-follower.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * RECORD-FOLLOWS-1: one `recordFollowers` entry, changed or taken off by the
 * button that makes the follower. No permission, action or stored value is
 * written: the button, Edit and the actions it names are there already. What
 * does not hold together is said by the canonical binder, which the compiler
 * calls too.
 */
export function applyFollower(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFollower' }>,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_FOLLOWER_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity && row.lifecycle !== 'retired',
  );
  if (!entity || !isTenantId(patch.entity))
    return fail('Choose a record type you built.');
  const button = (
    (authored.documentGenerations ?? []) as unknown as readonly {
      readonly operationId: string;
      readonly sourceEntityId: string;
      readonly target?: { readonly entityId?: string };
    }[]
  ).find(({ operationId }) => operationId === patch.madeBy);
  if (button?.sourceEntityId !== patch.entity)
    return fail(`Choose a button of ${String(entity.label)}.`);
  const followers = [
    ...((authored.recordFollowers ?? []) as unknown as RecordFollower[]),
  ];
  const known = followers.findIndex((one) => one.operationId === patch.madeBy);
  if (patch.remove) {
    if (known < 0) return fail('No record follows by this button.');
    followers.splice(known, 1);
  } else {
    if (
      (patch.dateFrom === undefined && patch.stopOf === undefined) !==
      (patch.dateTo === undefined)
    )
      return fail(
        'Choose both dates: the one that is given, and the one that follows it.',
      );
    if ((patch.above === undefined) !== !patch.aboveStages?.length)
      return fail('Choose the record it belongs to together with its stages.');
    // The first stage only, until the owner ticks more.
    const { first } = followerActions(
      authored,
      String(button.target?.entityId),
    );
    const follower: RecordFollower = {
      operationId: patch.madeBy,
      ...(patch.dateTo
        ? {
            date: {
              ...(patch.dateFrom ? { from: patch.dateFrom } : {}),
              to: patch.dateTo,
              ...(patch.stopOf ? { stopOf: patch.stopOf } : {}),
            },
          }
        : {}),
      ...(patch.stages?.length ? { stateIds: [...patch.stages] } : {}),
      ...(patch.above && patch.aboveStages
        ? {
            above: {
              relationId: patch.above,
              stateIds: [...patch.aboveStages],
            },
          }
        : {}),
      ...(patch.follows?.length
        ? { followStateIds: [...patch.follows] }
        : first
          ? { followStateIds: [first] }
          : {}),
      ...(patch.callOff?.length
        ? { callOffOperationIds: [...patch.callOff] }
        : {}),
      ...(patch.takeUp ? { takeUpOperationId: patch.takeUp } : {}),
      withoutRight: patch.withoutRight ?? 'stop',
    };
    if (known < 0) followers.push(follower);
    else followers[known] = follower;
  }
  if (followers.length)
    authored.recordFollowers = followers as unknown as Json[];
  else delete authored.recordFollowers;
  const problem = recordFollowerProblem(authored);
  return problem === null ? null : fail(problem);
}
