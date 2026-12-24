/**
 * JOB-RIGHT-1: actions that bring a record into the stage of its posting step
 * without that step, so that the record stands there and nothing is in the
 * books. A posting rule names one step; which of two should post, and whether
 * a second one ever may, is the owner's to say and never guessed.
 *
 * Asked of the change that is being made, not by the compiler: an app that has
 * such an action already keeps it as it is, and says nothing new.
 */
import { active, rows, target, type Json } from './record-fact.js';

export interface UnpostedEntrance {
  /** The posting rule and the action that enters beside it. */
  readonly key: string;
  readonly rule: string;
}

export function unpostedEntrances(revision: unknown): UnpostedEntrance[] {
  return rows(revision, 'postingRules').flatMap((rule) => {
    if (rule.retired === true) return [];
    const machine = rows(revision, 'stateMachines').find(
      (m) => active(m) && target(m.entity) === rule.sourceTypeId,
    );
    const moves = rows(machine, 'transitions');
    const post = moves.find((t) => t.transitionId === rule.postStepId);
    if (!machine || !post) return [];
    const back = moves.find((t) => t.transitionId === rule.reverseStepId);
    const stage = target(post.toState);
    // Every stage a record can stand in that has not posted. One that has
    // posted stays in the posting stage until the reverse step.
    const unposted = new Set([target(machine.initialState)]);
    for (const from of unposted) {
      for (const move of moves)
        if (move !== post && target(move.fromState) === from)
          unposted.add(target(move.toState));
      if (back && target(post.fromState) === from)
        unposted.add(target(back.toState));
    }
    const label = (row: Json | undefined) => `“${String(row?.label)}”`;
    const type = String(
      rows(revision, 'entities').find((e) => e.entityId === rule.sourceTypeId)
        ?.label ?? 'the record',
    );
    const there = label(
      rows(machine, 'states').find((s) => s.stateId === stage),
    );
    return moves
      .filter(
        (move) =>
          move !== post &&
          target(move.toState) === stage &&
          unposted.has(target(move.fromState)),
      )
      .map((move) => ({
        key: `${String(rule.ruleId)}:${String(move.transitionId)}`,
        rule: `${label(move)} would bring ${type} to ${there} and post nothing to the books: only ${label(post)} posts there. Let it lead to another stage, or let one later action post that every ${type} record goes through.`,
      }));
  });
}
