/** LINES-MOVE-1: the button that moves lines, pressed as its page does in any
 * test world: what it offers, what a choice would do, the yes to exactly that. */
import { randomUUID } from 'node:crypto';

import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type TaskStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  draftLineMove,
  lineMoveTargets,
} from '../../packages/customization/src/line-move-draft.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import type { Choice } from './lines-move-world.js';
import type { Json } from './proof-names.js';
import { normalized } from './three-in-one-setup.js';

/** The change that adds the button, drafted as its form does; by default in
 * every stage in which the lines can be edited. */
export const moveChange = (
  authored: unknown,
  record: string,
  lines: string,
  stages?: readonly string[],
) => {
  const targets = lineMoveTargets(normalized(authored as Json));
  const one = targets.find((t) => t.entity === record && t.lines === lines);
  if (!one) throw new Error(`no lines to move on ${record}`);
  return draftLineMove(targets, 'Move chosen lines', {
    lines,
    whenStates: one.stages
      .map(({ id }) => id)
      .filter((id) => !stages || stages.some((s) => id.endsWith(`_${s}`))),
  });
};

export function linesMover(
  runtime: Pick<
    ComposedApplicationRuntime,
    'entry' | 'operationGateway' | 'operationMediation'
  >,
  operationId: string,
  revision: (recordId: string) => Promise<number>,
) {
  const as = (actor: DemoActor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
  });
  const answers = ({ lines, into, name }: Choice) => ({
    lines: lines.join(','),
    into,
    ...(name !== undefined && { name }),
  });
  const review = async (
    recordId: string,
    choice?: Choice,
    actor: DemoActor = 'manager',
    company: string = COMPANY,
  ): Promise<TaskStepPreview | null> => {
    const expectedRevision = await revision(recordId);
    return runtime.entry.run(as(actor), (view) =>
      runtime.operationGateway.previewTaskStep(view, operationId, {
        recordId,
        expectedRevision,
        company,
        ...(choice && { answers: answers(choice) }),
      }),
    );
  };
  const confirm = async (
    recordId: string,
    choice: Choice,
    read: string,
    {
      actor = 'manager' as DemoActor,
      at = undefined as number | undefined,
    } = {},
  ): Promise<string> => {
    const input: Readonly<Record<string, ImmutableJsonValue>> = {
      recordId,
      expectedRevision: at ?? (await revision(recordId)),
      arguments: answers(choice),
      read,
    };
    return runtime.entry
      .run(as(actor), (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant: runtime.operationMediation.issueOrdinaryGrant(
              view,
              operationId,
              input,
            ),
          },
          runtime.operationMediation.issueInvocation(view, 'UI', COMPANY),
        ),
      )
      .then(
        (done) =>
          done.outcome === 'succeeded'
            ? (
                (done.capabilityResult as { notes?: string[] }).notes ?? []
              ).join(' ')
            : JSON.stringify(done),
        (error: Error & { cause?: Error }) =>
          process.env.MOVE_DEBUG
            ? `${error.message} | ${String(error.cause?.stack ?? error.stack)}`
            : (error.cause?.message ?? error.message),
      );
  };
  /** Read, then yes; a refusal is its sentence. */
  const move = async (
    recordId: string,
    choice: Choice,
    actor: DemoActor = 'manager',
  ): Promise<string> => {
    const shown = await review(recordId, choice, actor);
    return shown?.kind === 'preview'
      ? confirm(recordId, choice, String(shown.carries?.read), { actor })
      : (shown?.message ?? 'nothing shown');
  };
  return { review, confirm, move };
}
