/**
 * STANDING-YES-1: whose yes stands behind what is posted now. A person's: whoever
 * said it for somebody else, or who does it. Nobody's, where a program does it under a
 * standing yes: then the owner who signed answers, and `ask` names the one use it
 * stands on. The database asks both again at the commit (`invocation_answers`).
 */
import {
  leasedAsk,
  type TrustedRequestContext,
} from '../../runtime/src/request-context.js';

export interface Answers {
  readonly human: string;
  readonly ask: string | null;
}
export function whoAnswers(
  context: TrustedRequestContext,
  {
    actor,
  }: {
    readonly actor: {
      readonly approvingHumanId?: string | null | undefined;
      readonly executionPrincipal: {
        readonly kind: string;
        readonly principalId: string;
      };
    };
  },
): Answers | null {
  const human =
    actor.approvingHumanId ??
    (actor.executionPrincipal.kind === 'HUMAN'
      ? actor.executionPrincipal.principalId
      : null);
  if (human) return { human, ask: null };
  const ask = leasedAsk(context);
  return ask && { human: ask.holderId, ask: ask.leaseToken };
}
