/** LINES-MOVE-1: the workshop of PROOF-2 with the button that moves tasks:
 * read what a move does, then say yes to exactly that; and what is held. */
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type TaskStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Choice } from './lines-move-world.js';
import { MOVE_TASKS } from './lines-move-stock-steps.js';
import { JOB, PART, TASK } from './proof2-make-build.js';
import type { Workshop } from './proof2-make-world.js';
import { field, N } from './proof-names.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

export function stockMoves(w: Workshop) {
  const { runtime } = w.app;
  const operationId = `${N}operation.${MOVE_TASKS}`;
  const answers = ({ lines, into, name }: Choice) => ({
    lines: lines.join(','),
    into,
    ...(name !== undefined && { name }),
  });
  const review = async (
    id: string,
    choice: Choice,
  ): Promise<TaskStepPreview | null> => {
    const expectedRevision = await w.revision(JOB, id);
    return runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.previewTaskStep(view, operationId, {
        recordId: id,
        expectedRevision,
        company: COMPANY,
        answers: answers(choice),
      }),
    );
  };
  const confirm = async (
    id: string,
    choice: Choice,
    read: string,
    revision?: number,
  ): Promise<string> => {
    const input: Readonly<Record<string, ImmutableJsonValue>> = {
      recordId: id,
      expectedRevision: revision ?? (await w.revision(JOB, id)),
      arguments: answers(choice),
      read,
    };
    return runtime.entry
      .run(MANAGER, (view) =>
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
  const move = async (id: string, choice: Choice): Promise<string> => {
    const shown = await review(id, choice);
    return shown?.kind === 'preview'
      ? confirm(id, choice, String(shown.carries?.read))
      : (shown?.message ?? 'nothing shown');
  };
  const task = (job: string, n: number, what: string) =>
    w.create(TASK, { line_number: String(n), task: what }, { parent: job });
  const part = (
    job: string,
    n: number,
    product: string,
    needed: string,
    of: string,
  ) =>
    w.create(
      PART,
      {
        line_number: String(n),
        description: `Part ${String(n)}`,
        needed,
        charge: '0',
      },
      { parent: job, product, for_task: of },
    );
  /** What is held for a record: "line quantity", and for all together. */
  const held = async (id: string) =>
    (await w.world.list(`${N}query.reservation_list`, {}))
      .filter(
        ({ values }) =>
          values[field('reservation_held_for_record')] === id &&
          ['active', 'partially_consumed'].some((state) =>
            String(values[field('reservation_state')]).endsWith(state),
          ),
      )
      .map(({ values }) => ({
        line: String(values[field('reservation_held_for_line')]),
        quantity: Number(values[field('reservation_quantity')]),
      }));
  const heldSum = async (id: string) =>
    (await held(id)).reduce((sum, one) => sum + one.quantity, 0);
  /** The record that this name was given, whatever it is called in the list. */
  const named = async (name: string) =>
    (await w.world.list(`${N}query.${JOB}_list`, {})).find(
      ({ values }) => values[field(`${JOB}_name`)] === name,
    )?.recordId;
  return { review, confirm, move, task, part, held, heldSum, named };
}
