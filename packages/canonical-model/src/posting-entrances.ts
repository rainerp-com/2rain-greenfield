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
  readonly entityId: string;
  readonly rule: string;
  /** The same of an app that has it already. */
  readonly stands: string;
}

/** Said before the yes of such an action, and to whoever approves a change. */
export const unpostedSentence = (move: string, post: string): string =>
  `${move} does not write to the books: only ${post} posts.`;

interface Move {
  readonly id: string;
  readonly from: string;
  readonly to: string;
}
/** Every stage a record can stand in that has not posted. One that has posted
 * stays in the posting stage until the reverse step. */
function unpostedStages(
  first: readonly string[],
  moves: readonly Move[],
  post: Move,
  back: Move | undefined,
): ReadonlySet<string> {
  const unposted = new Set(first);
  for (const from of unposted) {
    for (const move of moves)
      if (move.id !== post.id && move.from === from) unposted.add(move.to);
    if (back && post.from === from) unposted.add(back.to);
  }
  return unposted;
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
    const asMove = (t: Json): Move => ({
      id: String(t.transitionId),
      from: target(t.fromState),
      to: target(t.toState),
    });
    const unposted = unpostedStages(
      [target(machine.initialState)],
      moves.map(asMove),
      asMove(post),
      back && asMove(back),
    );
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
        entityId: String(rule.sourceTypeId),
        stands: `${type}: ${unpostedSentence(label(move), label(post))}`,
        rule: `${label(move)} would bring ${type} to ${there} and post nothing to the books: only ${label(post)} posts there. Let it lead to another stage, or let one later action post that every ${type} record goes through.`,
      }));
  });
}

/**
 * What the review of one move says of it, from the released catalogs: it goes
 * into the stage of a posting step and is not that step. Null for any other.
 */
export function unpostedMoveSentence(
  queryCatalog: unknown,
  operationCatalog: unknown,
  operationId: string,
): string | null {
  const operations = rows(operationCatalog, 'operations').filter(active);
  const move = operations.find((op) => op.operationId === operationId);
  const effect = move?.effect as Json | undefined;
  if (effect?.kind !== 'transitionStateEffect') return null;
  const moves = operations.flatMap((op): Move[] => {
    const one = op.effect as Json | undefined;
    return one?.kind === 'transitionStateEffect' &&
      target(one.entity) === target(effect.entity)
      ? [
          {
            id: target(one.transition),
            from: String(one.fromStateId),
            to: String(one.toStateId),
          },
        ]
      : [];
  });
  const rules = rows((queryCatalog as Json | null)?.postingRules, 'rules');
  for (const rule of rules) {
    const post = rule.post as Json | undefined;
    if (
      rule.retired === true ||
      rule.sourceTypeId !== target(effect.entity) ||
      post?.toStateId !== effect.toStateId ||
      post?.transitionId === target(effect.transition)
    )
      continue;
    const posts = moves.find(({ id }) => id === post?.transitionId);
    // The catalog does not say where a new record starts: a stage nothing leads
    // to, or one with a way to the posting step past no posted record.
    const starts = new Set(
      moves
        .map(({ from }) => from)
        .filter((from) => !moves.some(({ to }) => to === from)),
    );
    if (posts) {
      const ways = new Set([posts.from]);
      for (const stage of ways)
        for (const { from, to } of moves)
          if (to === stage && from !== posts.to) ways.add(from);
      for (const stage of ways) starts.add(stage);
      const reverse = rule.reverse as Json | null | undefined;
      const back = moves.find(({ id }) => id === reverse?.transitionId);
      // Only a record that has posted already can make this move.
      if (
        !unpostedStages([...starts], moves, posts, back).has(
          String(effect.fromStateId),
        )
      )
        continue;
    }
    const step = operations.find(
      (op) =>
        target((op.effect as Json | undefined)?.transition) ===
        post?.transitionId,
    );
    return unpostedSentence(
      'This action',
      `“${String(step?.label ?? 'the other action')}”`,
    );
  }
  return null;
}
