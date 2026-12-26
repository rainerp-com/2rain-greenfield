/** LINES-MOVE-1: the two trades of the fixture, pressed as the page presses:
 * what can be moved, what a choice would do, and the yes to exactly that. */
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LineMoveOffer,
  type TaskStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import {
  linesMoveRelease,
  MOVE,
  PARTS,
  TASK,
  WO,
} from './lines-move-fixture.js';
import { id, type Json } from './record-follows-fixture.js';
import { followsWorld, type FollowsWorld } from './record-follows-world.js';
import { timeWorld, type TimeWorld } from './time-clock-world.js';

export interface Choice {
  readonly lines: readonly string[];
  /** A record, 'new' or 'back'. */
  readonly into: string;
  readonly name?: string;
}
export interface MoveOptions {
  readonly actor?: DemoActor;
  readonly key?: string;
  readonly channel?: 'UI' | 'AGENT' | 'API' | 'IMPORT';
  readonly read?: string;
  readonly revision?: number;
  readonly type?: string;
  readonly operationId?: string;
}
export type LinesMoveWorld = Awaited<ReturnType<typeof worldOf>>;

export const linesMoveWorld = (
  run: (world: LinesMoveWorld) => Promise<void>,
  slug = 'lines-move',
  release = linesMoveRelease(),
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
    release,
  );

async function worldOf(w: FollowsWorld, time: TimeWorld) {
  await time.link(time.ana);
  const gateway = w.app.runtime.operationGateway;
  const mediation = w.app.runtime.operationMediation;
  const answers = ({ lines, into, name }: Choice) => ({
    lines: lines.join(','),
    into,
    ...(name !== undefined && { name }),
  });
  /** What the page shows: before a choice what there is, after it what it does. */
  const review = async (
    recordId: string,
    choice?: Choice,
    options: MoveOptions = {},
  ): Promise<TaskStepPreview | null> => {
    const { type = WO, operationId = MOVE, actor = 'manager' } = options;
    const { revision } = await w.stored(type, recordId);
    return w.as(actor, (view) =>
      gateway.previewTaskStep(view, operationId, {
        recordId,
        expectedRevision: revision,
        company: COMPANY,
        ...(choice && { answers: answers(choice) }),
      }),
    );
  };
  const offer = async (
    recordId: string,
    options: MoveOptions = {},
  ): Promise<LineMoveOffer> => {
    const shown = await review(recordId, undefined, options);
    if (shown?.kind !== 'refused' || !shown.lineMove)
      throw new Error(JSON.stringify(shown));
    return shown.lineMove;
  };
  /** The yes alone, to what was read before; a refusal is its sentence. */
  const confirm = async (
    recordId: string,
    choice: Choice,
    options: MoveOptions = {},
  ): Promise<string> => {
    const { type = WO, operationId = MOVE } = options;
    const input: Readonly<Record<string, ImmutableJsonValue>> = {
      recordId,
      expectedRevision:
        options.revision ?? (await w.stored(type, recordId)).revision,
      arguments: answers(choice),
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
          process.env.MOVE_DEBUG
            ? `${error.message} | ${String(error.cause?.stack ?? error.stack)}`
            : (error.cause?.message ?? error.message),
      );
  };
  /** Read, then yes. */
  const moveLines = async (
    recordId: string,
    choice: Choice,
    options: MoveOptions = {},
  ): Promise<string> => {
    const shown = await review(recordId, choice, options);
    if (shown?.kind !== 'preview') return shown?.message ?? 'nothing shown';
    return confirm(recordId, choice, {
      ...options,
      read: String(shown.carries?.read),
    });
  };
  const rows = async (type: string, recordId: string) => {
    const { rows: found } = await w.admin.query<{ row: Json }>(
      `SELECT to_jsonb(f) AS row FROM north_star_module."${w.tableOf(type)}" f
        WHERE to_jsonb(f)::text LIKE '%' || $1 || '%' AND f.archived_at IS NULL
          AND f.record_id <> $1::uuid
        ORDER BY f.record_id`,
      [recordId],
    );
    return Promise.all(
      found.map(async ({ row }) => ({
        recordId: String(row.record_id),
        values: (await w.stored(type, String(row.record_id))).values,
      })),
    );
  };
  let customers = 0;
  const customer = async (name: string) =>
    (
      await w.press('northstar.app:operation.party_create', {
        recordId: randomUUID(),
        values: {
          'northstar.app:field.party_number': `C-${String((customers += 1))}`,
          'northstar.app:field.party_name': name,
        },
        relations: {},
      })
    ).recordId;
  const field = (type: string, name: string) => id('field', `${type}_${name}`);
  /** "4 Weld" of the tasks of a work order, in the order of their numbers. */
  const tasks = async (recordId: string) =>
    (await rows(TASK, recordId))
      .map(({ values }) => ({
        n: Number(values[field(TASK, 'line_number')]),
        what: String(values[field(TASK, 'task')]),
      }))
      .sort((a, b) => a.n - b.n)
      .map(({ n, what }) => `${String(n)} ${what}`);
  const parts = async (recordId: string) =>
    (await rows(PARTS, recordId))
      .map(({ values }) => String(values[field(PARTS, 'part')]))
      .sort();
  /** What the tasks of a work order cost together, as its page shows it. */
  const cost = async (recordId: string) =>
    String(
      (await w.stored(WO, recordId)).values[id('field', `${WO}_cost_together`)],
    );
  /** A work order with tasks: [text, hours, cost]. */
  const order = async (
    name: string,
    list: readonly (readonly [string, string, string])[],
    links: Readonly<Record<string, string>> = {},
  ) => {
    const { recordId } = await w.add(WO, { name }, links);
    const ids: string[] = [];
    for (const [index, [task, hours, amount]] of list.entries())
      ids.push(
        (
          await w.add(
            TASK,
            {
              line_number: String(index + 1),
              task,
              hours,
              cost: amount.replace(/\.?0+$/u, ''),
            },
            { parent: recordId },
          )
        ).recordId,
      );
    return { recordId, tasks: ids };
  };
  const part = async (orderId: string, n: number, what: string, task: string) =>
    (
      await w.add(
        PARTS,
        { line_number: String(n), part: what, needed: '2' },
        { parent: orderId, task },
      )
    ).recordId;
  const clockIn = async (taskId: string) => {
    const { entryId, revision } = (await time.clockIn(
      time.ana,
      `custom_${TASK}`,
      taskId,
    )) as { entryId: string; revision: number };
    return { entryId, revision };
  };
  const clockOut = (
    taskId: string,
    { entryId, revision }: { entryId: string; revision: number },
  ) => time.clockOut(time.ana, `custom_${TASK}`, taskId, entryId, revision);
  return {
    ...w,
    company: COMPANY,
    time,
    review,
    offer,
    confirm,
    moveLines,
    clockIn,
    clockOut,
    customer,
    rows,
    tasks,
    parts,
    cost,
    order,
    part,
  };
}
