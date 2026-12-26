/** START-UNDO-1: the three trades of the fixture, pressed as the page presses:
 * read what the undo takes back, give a reason, say yes to exactly that. */
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type TaskStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { act, id, type Json } from './record-follows-fixture.js';
import { followsWorld, type FollowsWorld } from './record-follows-world.js';
import { op, startUndoRelease, UNDO } from './start-undo-fixture.js';
import { timeWorld, type TimeWorld } from './time-clock-world.js';

type Values = Readonly<Record<string, ImmutableJsonValue>>;
export interface UndoOptions {
  readonly actor?: DemoActor;
  readonly key?: string;
  readonly reason?: string;
  readonly channel?: 'UI' | 'AGENT' | 'API';
  /** Another answer than what is read now. */
  readonly read?: string;
  readonly revision?: number;
}
export type StartUndoWorld = Awaited<ReturnType<typeof worldOf>>;

export const startUndoWorld = (
  run: (world: StartUndoWorld) => Promise<void>,
  slug = 'start-undo',
  more: readonly Json[] = [],
): Promise<void> =>
  followsWorld(
    async (w) => {
      const time = await timeWorld(slug, undefined, {
        ...w.world,
        close: () => Promise.resolve(),
      });
      try {
        await run(await worldOf(w, time));
      } finally {
        await time.close();
      }
    },
    slug,
    startUndoRelease(more),
  );

async function worldOf(w: FollowsWorld, time: TimeWorld) {
  await time.link(time.ana);
  const gateway = w.app.runtime.operationGateway;
  const mediation = w.app.runtime.operationMediation;
  const button = async (
    type: string,
    recordId: string,
    operationId: string,
    options: Parameters<FollowsWorld['press']>[2] = {},
  ) =>
    w.press(
      operationId,
      {
        recordId,
        expectedRevision: (await w.stored(type, recordId)).revision,
      },
      options,
    );
  /** The review the page shows before its Confirm. */
  const review = async (
    type: string,
    recordId: string,
    operationId: string,
    actor: DemoActor = 'manager',
  ): Promise<TaskStepPreview | null> => {
    const { revision } = await w.stored(type, recordId);
    return w.as(actor, (view) =>
      gateway.previewTaskStep(view, operationId, {
        recordId,
        expectedRevision: revision,
        company: COMPANY,
      }),
    );
  };
  /** Read, reason, yes. A refusal comes back as its sentence. */
  const undo = async (
    type: string,
    recordId: string,
    operationId: string,
    options: UndoOptions = {},
  ): Promise<string> => {
    const { actor = 'manager', channel = 'UI', key = randomUUID() } = options;
    const shown =
      options.read === undefined
        ? await review(type, recordId, operationId, actor)
        : null;
    if (shown?.kind === 'refused') return shown.message;
    return confirm(type, recordId, operationId, {
      ...options,
      actor,
      channel,
      key,
      read: options.read ?? String(shown?.carries?.read),
    });
  };
  /** The yes alone, to what was read before. */
  const confirm = async (
    type: string,
    recordId: string,
    operationId: string,
    options: UndoOptions,
  ): Promise<string> => {
    const revision =
      options.revision ?? (await w.stored(type, recordId)).revision;
    const input: Values = {
      recordId,
      expectedRevision: revision,
      arguments: { reason: options.reason ?? 'started by mistake' },
      ...(options.read === undefined ? {} : { read: options.read }),
    };
    return w
      .as(options.actor ?? 'manager', (view) =>
        gateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: options.key ?? randomUUID(),
            confirmationGrant: mediation.issueOrdinaryGrant(
              view,
              operationId,
              input,
            ),
          },
          mediation.issueInvocation(view, options.channel ?? 'UI', COMPANY),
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
          process.env.UNDO_DEBUG
            ? `${error.message} | ${String(error.cause?.stack ?? error.stack)}`
            : (error.cause?.message ?? error.message),
      );
  };
  /** The live records of a type that name this one, with their stage. */
  const standing = async (type: string, recordId: string) => {
    const { rows } = await w.admin.query<{ row: Json }>(
      `SELECT to_jsonb(f) AS row FROM north_star_module."${w.tableOf(type)}" f
        WHERE to_jsonb(f)::text LIKE '%' || $1 || '%' AND f.archived_at IS NULL
        ORDER BY f.record_id`,
      [recordId],
    );
    const found = [];
    for (const { row } of rows) {
      const own = String(row.record_id);
      const { values } = await w.stored(type, own);
      found.push({
        recordId: own,
        name: String(values[id('field', `${type}_name`)]),
        stage: String(
          values[`northstar.app:derived_state_field.machine.custom_${type}`],
        ).split(`custom_${type}_`)[1]!,
      });
    }
    return found.sort((a, b) => a.name.localeCompare(b.name));
  };
  /** A quote with these phases, each at its price. */
  const quote = async (
    name: string,
    phases: readonly (readonly [name: string, price: string])[],
  ) => {
    const { recordId } = await w.add('quote', { name });
    const made: string[] = [];
    for (const [phase, price] of phases) {
      const { recordId: own } = await w.add(
        'phase',
        { name: `${name} ${phase}`, price: price.replace(/\.0+$/u, '') },
        { quote: recordId },
      );
      await w.add(
        'phase_lines',
        { line_number: '1', task: `${phase} task` },
        { parent: own },
      );
      made.push(own);
    }
    return { recordId, phases: made };
  };
  /** "name stage" of the jobs of these phases. */
  const jobs = async (phases: readonly string[]) =>
    (await Promise.all(phases.map((phase) => standing('job', phase)))).flat();
  const stages = async (phases: readonly string[]) =>
    (await jobs(phases)).map(({ name, stage }) => `${name} ${stage}`);
  /** So many seconds of a finished clock of the manager on this job. */
  const clock = async (jobId: string, seconds: number) => {
    const at = Date.parse('2031-06-12T15:00:00Z');
    const to = (moment: number) =>
      time.admin.query('UPDATE public.time_test_clock SET instant=$1', [
        new Date(moment).toISOString(),
      ]);
    await to(at);
    const entry = (await time.clockIn(time.ana, 'custom_job', jobId)) as {
      entryId: string;
      revision: number;
    };
    await to(at + seconds * 1000);
    await time.clockOut(
      time.ana,
      'custom_job',
      jobId,
      entry.entryId,
      entry.revision,
    );
    await time.admin.query('UPDATE public.time_test_clock SET instant=NULL');
  };
  return {
    ...w,
    time,
    button,
    review,
    undo,
    confirm,
    standing,
    quote,
    jobs,
    stages,
    clock,
    startJobs: (quoteId: string) =>
      button('quote', quoteId, op('quote_job_generate')),
    UNDO,
    act,
    id,
  };
}
