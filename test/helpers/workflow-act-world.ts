/**
 * PICK-2: kettles that say themselves what one workflow asks and waits for. Each
 * run is done by the shipped worker, or, where its code asks or waits, by the
 * choices (`workflow-act-behavior.ts`), which end at the same functions of the
 * database; every other step of it is the shipped worker's. No code names a kettle.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import {
  flowCallProblem,
  flowPast,
  saysProblem,
  type FlowBranch,
  type FlowTicket,
} from '../../packages/canonical-model/src/workflow-flow.js';
import {
  pressAsks,
  pressWaits,
  pressYes,
  type yesTo,
  type Given,
  type RunDoors,
  type YesDoors,
} from '../../packages/postgres-provider/src/workflow-act-behavior.js';
import { readProgramsHere } from '../../packages/postgres-provider/src/programs-here.js';
import { withWorkflowTransaction } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { workflowProposalId } from '../../packages/postgres-provider/src/workflow-execution.js';
import {
  actedType,
  recordsRead,
} from '../../packages/postgres-provider/src/workflow-sdk.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { entity, field, id, operation, type } from './config-made-up.js';
import { Refusal } from './ledger-behavior-world.js';
import { flowDesk, type FlowDesk } from './workflow-flow-desk.js';
import { companyOf, query, type FlowMade } from './workflow-flow-world.js';

const J = JSON.stringify;
export const DESCALE = operation('kettle_action_descale');
export const REST = operation('kettle_action_rest');
export const HEAT_OFF = operation('kettle_action_heat_off');
export const WHY = field('kettle_why');
export const NOTE = field('kettle_note');
const PLAN = field('kettle_plan');
const KETTLE = query('kettle_get');
const SHED = query('shed_get');
export const FLOW = 'as-the-kettle-says';

/** A kettle with three ways to cool: one asks why, which every new kettle has to
 * say; one has a box for a note; one asks for nothing. */
export const kettles = (): readonly Row[] => [
  type('Kettle', [
    { label: 'Plan', type: 'longText' },
    { label: 'Why', type: 'text', required: true },
    { label: 'Note', type: 'text' },
  ]),
  {
    ...{ kind: 'declareLifecycle', entity: entity('kettle'), initial: 'Hot' },
    states: [{ label: 'Hot' }, { label: 'Cold' }],
    transitions: [{ from: 'Hot', to: 'Cold', label: 'Heat off' }],
  },
  {
    ...{ kind: 'extendLifecycle', entity: entity('kettle'), states: [] },
    transitions: [
      { from: 'Hot', to: 'Cold', label: 'Descale', asks: [WHY] },
      { from: 'Hot', to: 'Cold', label: 'Rest', asks: [NOTE] },
    ],
  },
  type('Shed'),
];

/** One thing that the code does after it read its kettle. */
export type Step =
  | { readonly act: string; readonly of?: string; readonly says: string }
  | { readonly shed: string }
  | readonly FlowBranch[];
/** An act by its last word: a box of text holds no more than some lines. */
const short = (act: string) => act.split('_').at(-1)!;
const planText = (plan: readonly Step[]) =>
  J(plan.map((one) => ('act' in one ? { ...one, act: short(one.act) } : one)));
const callOf = (step: Step, record: string) =>
  'act' in step
    ? {
        ...{ kind: 'propose', act: step.act, says: step.says },
        input: { recordId: step.of ?? record },
      }
    : 'shed' in step
      ? {
          ...{ kind: 'query', id: SHED },
          input: { recordId: step.shed, [companyOf('shed_get')]: COMPANY },
        }
      : { kind: 'waitFor', branches: step };

/** What the program of the code itself refuses, before anything is done. */
export const noCall = (step: Step) =>
  ('act' in step
    ? saysProblem(step.says)
    : 'shed' in step
      ? null
      : flowCallProblem({ kind: 'waitFor', branches: step }, new Set())) !==
  null;

export const asTheKettleSays = (): FlowMade => {
  const [recordId, shed] = [randomUUID(), randomUUID()];
  const plan: readonly Step[] = [
    { shed },
    ...[DESCALE, REST, HEAT_OFF].map((act) => ({ act, says: 'It sings.' })),
    ...[2, 3, 4].map((ticket) => [{ ticket }]),
  ];
  const seen = (values: Row) => ({
    outcome: 'exact',
    records: [{ recordId, revision: 1, values }],
  });
  return {
    workflowId: FLOW,
    trigger: {
      ...{ kind: 'recordCreated', triggerVersion: 'v1' },
      recordTypeId: entity('kettle'),
    },
    grants: {
      ...{ operations: [], queries: [KETTLE, SHED] },
      proposes: [DESCALE, REST, HEAT_OFF],
    },
    body: `
  const kettle = sdk.query(${J(KETTLE)}, { recordId: event.recordId, ${J(companyOf('kettle_get'))}: event.legalEntityId }).records[0];
  if (!kettle) return;
  for (const step of JSON.parse(String(kettle.values[${J(PLAN)}]))) {
    ${[DESCALE, REST, HEAT_OFF].map((act) => `if (step.act === ${J(short(act))}) sdk.propose(${J(act)}, { recordId: step.of ?? event.recordId }, step.says);\n    else `).join('')}if (step.shed) sdk.query(${J(SHED)}, { recordId: step.shed, ${J(companyOf('shed_get'))}: event.legalEntityId });
    else sdk.waitFor(step);
  }
`,
    fixtures: [
      {
        event: {
          ...{ type: 'recordCreated', eventId: randomUUID(), recordId },
          ...{ recordTypeId: entity('kettle'), legalEntityId: COMPANY },
        },
        effects: [
          {
            call: {
              ...{ kind: 'query', id: KETTLE },
              input: { recordId, [companyOf('kettle_get')]: COMPANY },
            },
            result: seen({ [PLAN]: planText(plan) }),
          },
          ...plan.map((step, at) => ({
            call: callOf(step, recordId),
            result:
              'act' in step
                ? at + 1
                : 'shed' in step
                  ? {
                      ...seen({}),
                      records: [{ recordId: shed, revision: 1, values: {} }],
                    }
                  : {
                      branch: 0,
                      tickets: step.map((one) => ({
                        ...one,
                        answer: 'done',
                        recordId,
                      })),
                    },
          })),
        ],
      },
    ],
  } as never;
};

/** One kettle, its run, and who does what its code asks and waits for. */
export interface Kettle {
  readonly record: string;
  readonly run: string;
  readonly instance: string;
  readonly plan: readonly Step[];
  readonly by: 'today' | 'choices';
}
export type KettleDesk = Awaited<ReturnType<typeof kettleDesk>>;

type JournalRow = { cursor: number; kind: string; said: unknown };

/** A successfully retried isolate leaves timing telemetry which depends on
 * the host. Compare all business effects and all other journal rows exactly.
 * Only the ordered, complete pair emitted by retryWorkflowStep may disappear;
 * a missing, duplicate, terminal or unrecognised attempt must still be seen. */
export function withoutCompletedRetryPairs(rows: readonly JournalRow[]) {
  const attempts = new Map<string, number[]>();
  const details = (row: JournalRow): Record<string, unknown> | null =>
    row.kind === 'CONTROL' && typeof row.said === 'object' && row.said !== null
      ? (row.said as Record<string, unknown>)
      : null;
  for (const [at, row] of rows.entries()) {
    const said = details(row);
    if (
      typeof said?.fence !== 'string' ||
      typeof said.reason !== 'string' ||
      !said.reason.startsWith('attempt-')
    )
      continue;
    const key = J([row.cursor, said.fence]);
    attempts.set(key, [...(attempts.get(key) ?? []), at]);
  }
  const omitted = new Set<number>();
  for (const pair of attempts.values()) {
    if (pair.length !== 2) continue;
    const [first, second] = pair as [number, number];
    if (second !== first + 1) continue;
    const began = details(rows[first]!)!;
    const ended = details(rows[second]!)!;
    if (
      Object.keys(began).length === 2 &&
      Object.keys(ended).length === 2 &&
      ['attempt-1-cpu-limit', 'attempt-1-host-watchdog'].includes(
        String(began.reason),
      ) &&
      ended.reason === 'attempt-2-completed'
    ) {
      omitted.add(first);
      omitted.add(second);
    }
  }
  return rows.filter((_, at) => !omitted.has(at));
}

export async function kettleDesk(
  connection: Parameters<typeof flowDesk>[0],
  pool: Pool,
) {
  const desk = await flowDesk(
    ...([connection, pool, 'kettles', ['kettle', 'shed']] as const),
    kettles(),
  );
  await desk.automate(asTheKettleSays());
  const one = async <T extends object>(sql: string, values: unknown[]) =>
    (await pool.query<T>(sql, values)).rows[0];

  const shed = async () =>
    (await desk.world.create('custom_shed', { name: 'A shed' })).recordId;
  /** Kettles that stand alike: one for the worker of today, one for the choices. */
  const pair = async (
    planOf: (record: string) => readonly Step[],
  ): Promise<readonly [Kettle, Kettle]> => {
    const made = (['today', 'choices'] as const).map((by) => {
      const record = randomUUID();
      return { record, by, plan: planOf(record) };
    });
    for (const { record, plan } of made)
      await desk.world.create(
        'custom_kettle',
        { name: 'A kettle', why: 'New', plan: planText(plan) },
        {},
        record,
      );
    await desk.claim();
    const all = [];
    for (const kettle of made) {
      const began = await one<{ run: string; instance: string }>(
        `SELECT r.run_id AS run, r.instance_id AS instance FROM platform.workflow_runs r
           JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
          WHERE i.trigger_record_id=$1`,
        [kettle.record],
      );
      assert.ok(began, 'no run began');
      all.push({ ...kettle, ...began });
    }
    return all as unknown as readonly [Kettle, Kettle];
  };

  const journalOf = async ({ run }: Kettle) =>
    (
      await pool.query<JournalRow>(
        `SELECT cursor, kind, convert_from(canonical_bytes,'UTF8')::jsonb AS said FROM platform.workflow_journal
          WHERE run_id=$1 ORDER BY cursor, kind, recorded_at, journal_id`,
        [run],
      )
    ).rows;

  /** What the worker holds while it does this one call; the database's functions
   * are those that the shipped worker calls. */
  const doorsOf = async (
    client: PoolClient,
    kettle: Kettle,
    cursor: number,
    call: ReturnType<typeof callOf>,
    finished: readonly { call: unknown; result: unknown }[],
  ): Promise<RunDoors> => {
    const { run, instance } = kettle;
    const key = [desk.tenantId, desk.environmentId, run];
    const robot = (await one<{ robot: string; release: string; fence: string }>(
      `SELECT d.automation_principal_id AS robot, r.release_id AS release, r.execution_fence::text AS fence
         FROM platform.workflow_runs r JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id,workflow_id)
        WHERE r.run_id=$1`,
      [run],
    ))!;
    const view = await desk.gateway.loadView({
      ...{ tenantId: desk.tenantId, environmentId: desk.environmentId },
      principalId: robot.robot,
    });
    const write = (at: number, kind: string, value: unknown) =>
      client.query(
        `INSERT INTO platform.workflow_journal (tenant_id, environment_id, run_id, cursor, kind, canonical_bytes)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [...key, at, kind, Buffer.from(canonicalize(value as never))],
      );
    const note = async (reason: string) => {
      await write(0, 'CONTROL', { fence: robot.fence, operator: null, reason });
    };
    const status = async (is: string, reason: string | null) => {
      const { rows } = await client.query<{ ok: boolean }>(
        'SELECT platform.workflow_set_worker_status($1,$2,$3,$4) AS ok',
        [run, robot.fence, is, reason],
      );
      assert.ok(rows[0]!.ok);
      await note(reason ?? is);
    };
    const now = new Date(desk.now());
    const branches = 'branches' in call ? call.branches : [];
    const acted = 'act' in call ? actedType(view, call.act, call.input) : null;
    return {
      async stands() {
        if (!('act' in call) || acted === null) return false;
        const found = await one<{ archived: boolean; company: string }>(
          'SELECT archived, company FROM north_star_internal.workflow_record_now($1,$2,$3,$4,$5)',
          [...key.slice(0, 2), robot.release, acted, call.input.recordId],
        );
        return !!found && !found.archived && found.company === COMPANY;
      },
      open: async () =>
        (
          await client.query<{ opened: boolean }>(
            'SELECT platform.workflow_open_proposal($1,$2,$3,$4,$5) AS opened',
            [
              ...[run, cursor, workflowProposalId(instance, cursor), acted],
              J(recordsRead(view, finished)),
            ],
          )
        ).rows[0]!.opened,
      note,
      answer: async (value) => {
        await write(cursor, 'RESULT', value);
      },
      begin: async () => {
        const times = branches.flatMap((one) =>
          'milliseconds' in one ? [one.milliseconds] : [],
        );
        await client.query(
          'SELECT platform.workflow_begin_wait($1,$2,$3,$4,$5,$6)',
          [
            ...[run, cursor, now],
            times.length ? new Date(now.getTime() + Math.min(...times)) : null,
            branches
              .flatMap((one) => ('day' in one ? [one.day] : []))
              .toSorted()[0] ?? null,
            J(branches.filter((one) => 'recordId' in one)),
          ],
        );
      },
      clock: async () => {
        const { rows } = await client.query<{
          began: Date;
          today: string | null;
        }>(
          `SELECT began_at AS began, platform.workflow_wait_day(run_id,$5)::text AS today FROM platform.workflow_waits
            WHERE (tenant_id,environment_id,run_id,cursor) = ($1,$2,$3,$4)`,
          [...key, cursor, now],
        );
        return { now, ...rows[0]! };
      },
      tickets: async () =>
        new Map(
          (
            await client.query<{
              cursor: number;
              status: FlowTicket['answer'];
              made_id: string | null;
            }>(
              'SELECT cursor, status, made_id FROM platform.workflow_proposals WHERE (tenant_id,environment_id,run_id) = ($1,$2,$3)',
              key,
            )
          ).rows.map(({ cursor: ticket, status: answer, made_id: made }) => [
            ticket,
            { ticket, answer, recordId: answer === 'done' ? made : null },
          ]),
        ),
      // None of these kettles waits for a record.
      changed: () => false,
      goOn: async () => {
        await client.query('SELECT platform.workflow_end_wait($1,$2)', [
          run,
          cursor,
        ]);
      },
      waitOn: () => status('WAITING', null),
      stop: (reason) => status('SUSPENDED', reason),
    };
  };
  /** The next step of its run, by whoever does this kettle's. */
  const step = async (kettle: Kettle): Promise<void> => {
    const shipped = () => desk.execution.step(desk.scope, kettle.run);
    if (kettle.by === 'today') return shipped();
    const journal = await journalOf(kettle);
    const finished = journal
      .filter(({ kind }) => kind === 'RESULT')
      .map(({ cursor, said: result }) => ({
        call: journal.find(
          (row) => row.cursor === cursor && row.kind === 'REQUEST',
        )!.said,
        result,
      }));
    const cursor = finished.length;
    const next = cursor === 0 ? undefined : kettle.plan[cursor - 1];
    // Words or a day that are none never come so far: the run stops before.
    // And a wait for no day is not described here.
    if (
      !next ||
      'shed' in next ||
      noCall(next) ||
      (!('act' in next) && !next.some((one) => 'day' in one))
    )
      return shipped();
    const call = callOf(next, kettle.record);
    const begun = journal.some(
      (row) => row.cursor === cursor && row.kind === 'REQUEST',
    );
    await withWorkflowTransaction(desk.worker, desk.scope, async (client) => {
      const doors = await doorsOf(client, kettle, cursor, call, finished);
      if (!begun)
        await client.query(
          `INSERT INTO platform.workflow_journal (tenant_id, environment_id, run_id, cursor, kind, canonical_bytes)
           VALUES ($1,$2,$3,$4,'REQUEST',$5)`,
          [
            ...[desk.tenantId, desk.environmentId, kettle.run, cursor],
            Buffer.from(canonicalize(call as never)),
          ],
        );
      await ('branches' in call
        ? pressWaits(doors, call.branches, begun)
        : pressAsks(doors, call as never, cursor, flowPast(finished)));
    });
  };
  const statusOf = async ({ run }: Kettle) =>
    (await one<{ status: string }>(
      'SELECT status FROM platform.workflow_runs WHERE run_id=$1',
      [run],
    ))!.status;
  /** Until this run rests. What waits is looked at first, as in each pass. */
  const work = async (kettle: Kettle, before?: number): Promise<void> => {
    await withWorkflowTransaction(desk.worker, desk.scope, (client) =>
      client.query('SELECT platform.workflow_wake_waits($1,$2)', [
        new Date(desk.now()),
        500,
      ]),
    );
    for (let at = 0; at < (before ?? 20); at += 1) {
      if ((await statusOf(kettle)) !== 'RUNNABLE') return;
      await step(kettle);
    }
    assert.ok(before, 'the run never came to rest');
  };

  /** All that stands of a run and of its kettle, without its own IDs and times. */
  const stands = async (kettle: Kettle) => {
    const { record, run, instance } = kettle;
    const rows = async (sql: string, by = run) =>
      (await pool.query<Row>(sql, [by])).rows;
    const told = {
      run: await rows(
        'SELECT status, reason, workflow_id FROM platform.workflow_runs WHERE run_id=$1',
      ),
      journal: withoutCompletedRetryPairs(await journalOf(kettle)).map(
        ({ cursor, kind, said }) => `${String(cursor)} ${kind} ${J(said)}`,
      ),
      asked: await rows(
        `SELECT cursor, proposal_id, act, record_type, record_id, status, reason, note, made_type, made_id,
                answered_by, answered_at IS NOT NULL AS answered, convert_from(plan,'UTF8')::jsonb AS plan
           FROM platform.workflow_proposals WHERE run_id=$1 ORDER BY cursor`,
      ),
      waits: await rows(
        `SELECT cursor, due_at - began_at AS after, due_day::text AS due_day, ended FROM platform.workflow_waits WHERE run_id=$1 ORDER BY cursor`,
      ),
      receipts: await rows(
        `SELECT s.action_id, s.principal_id, count(*)::int AS times FROM platform.semantic_operation_receipts s
           JOIN platform.trust_business_change_documents c USING (tenant_id,environment_id,change_document_id)
          WHERE c.record_id=$1 GROUP BY 1,2 ORDER BY 1,2`,
        record,
      ),
      kettle: await (async () => {
        const { revision, values } = await desk.world.read(
          'custom_kettle',
          record,
        );
        return { revision, ...(values as Row), [PLAN]: undefined };
      })().catch((error: unknown) => (error as Error).message),
    };
    let text = JSON.stringify(told, null, 1);
    const own = [
      ...[[record, 'KETTLE'] as const, [run, 'RUN'] as const],
      [instance, 'INSTANCE'] as const,
      ...Array.from(
        { length: 9 },
        (_, at) =>
          [workflowProposalId(instance, at), `PROPOSAL-${String(at)}`] as const,
      ),
      ...kettle.plan.flatMap((one) =>
        'shed' in one ? [[one.shed, 'SHED'] as const] : [],
      ),
    ];
    for (const [one, called] of own) text = text.replaceAll(one, called);
    return JSON.parse(text) as typeof told;
  };

  /** What a person does with what was asked at this place of the run. */
  const answers = (
    kettle: Kettle,
    at: number,
    as: Person = (act) => desk.as('manager', act),
  ) => {
    const proposal = workflowProposalId(kettle.instance, at);
    const doors: YesDoors<string> = {
      open: () =>
        as(
          async (who, view) => (await who.here(view)).open,
        ) as Promise<boolean>,
      read: (one, given) =>
        as((who, view) => who.read(view, one, given)) as ReturnType<
          YesDoors<string>['read']
        >,
      yes: async (one, digest, given) => {
        const said = (await as((who, view) =>
          who.yes(view, one, digest, given),
        )) as {
          status: string;
          now?: true;
          error?: { code?: string };
        } | null;
        if (said === null) return 'nothing is told';
        if (said.now) return 'went';
        throw new Refusal(said.error?.code ?? said.status);
      },
    };
    return {
      proposal,
      doors,
      digest: async (given: Given = {}) =>
        (await doors.read(proposal, given))?.digest ?? 'nothing was read',
      asks: () => as((who, view) => who.asks(view, proposal)),
      /** As its page says it today, or by the choices. */
      async yes(
        contract: NonNullable<ReturnType<typeof yesTo>>,
        digest: string,
        given: Given = {},
      ) {
        return kettle.by === 'today'
          ? doors.yes(proposal, digest, given)
          : ((await pressYes(doors, contract, {
              ...{ proposalId: proposal, digest, given },
            })) ?? 'nothing is told');
      },
      no: () => as((who, view) => who.no(view, proposal, 'Not now')),
    };
  };
  /** A change of a record by hand. */
  const change = async (local: string, act: string, record: string) => {
    const { revision } = await desk.world.read(`custom_${local}`, record);
    const done = await desk.world.invoke(`custom_${local}_${act}`, {
      ...{ recordId: record, expectedRevision: revision },
      ...(act === 'update' && { patch: { [NOTE]: 'Changed since' } }),
    });
    assert.equal(done.outcome, 'succeeded', J(done));
  };
  /** The day that the company has, and those after it. */
  const day = async (ahead: number) =>
    (await one<{ day: string }>(
      `SELECT (north_star_internal.business_day_of(c.time_zone,c.business_day_boundary,$4) + $5::int)::text AS day
         FROM north_star_internal.business_calendar_at($1,$2,$3,$4) c`,
      [
        ...[desk.tenantId, desk.environmentId, COMPANY],
        ...[new Date(desk.now()), ahead],
      ],
    ))!.day;
  /** As a company stands that never declared one: only an installer does. */
  const noCalendar = async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role = 'replica'");
      await client.query('DELETE FROM platform.business_calendar_versions');
      await client.query('DELETE FROM platform.business_calendars');
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  /** A yes by the choices where people sign in: nothing of the store is read then
   * but whether programs are open. */
  const pressClosed = (
    kettle: Kettle,
    contract: NonNullable<ReturnType<typeof yesTo>>,
  ) =>
    pressYes<string>(
      {
        open: () =>
          desk.asDatabase(
            'manager',
            async (client) => (await readProgramsHere(client)).open,
          ),
        read: async () => ({ status: 'review', digest: 'as it was read' }),
        yes: async () => assert.fail('the yes was taken'),
      },
      contract,
      {
        proposalId: workflowProposalId(kettle.instance, 1),
        ...{ digest: 'as it was read', given: {} },
      },
    );
  return {
    ...{ pressClosed },
    ...{ desk, shed, pair, step, work, statusOf, stands, answers, change },
    ...{ journalOf, noCalendar, day },
  };
}
type Person = (act: Parameters<FlowDesk['as']>[1]) => Promise<unknown>;
export const STAGE = id('state.custom_kettle_cold');
