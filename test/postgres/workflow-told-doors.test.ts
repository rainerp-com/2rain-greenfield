// postgres-suite: postgres-706 (estimate 240 s)
/**
 * CODE-FLOW-1: every door that tells of a company's own workflow, walked with
 * one table of what is kept from a person. The doors are whatever the server
 * offers: each method of the answers, each engine behind a button and each
 * source of a list. One that is added is walked by itself, or stops the test.
 *
 * Only what the database holds of the workflow is made up. The reads, the
 * rights, the acts and the doors are the ones that serve.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import * as workflowSources from '../../packages/canonical-model/src/workflow-sources.js';
import { workflowEngines } from '../../packages/postgres-provider/src/workflow-acts.js';
import type { WorkflowAnswers } from '../../packages/postgres-provider/src/workflow-answers.js';
import { workflowSourceRows } from '../../packages/postgres-provider/src/workflow-source-reads.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  entity,
  ESTIMATE,
  field,
  hide,
  JOB,
  MACHINE,
  ownJobs,
  permission,
  relation,
  roleReadsRelease,
  TASK,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorldOf } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const J = JSON.stringify;
const ORDER = 'custom_orders';
const ORDER_LINE = `${ORDER}_lines`;
const BILL = 'custom_bills';
const BILL_LINE = `${BILL}_lines`;
const act = (local: string) => `${N}operation.${local}`;
const get = (local: string) => `${N}query.${local}_get`;
const list = (local: string) => `${N}query.${local}_list`;
const pair = (from: string, to: string) => ({
  from: field(from),
  to: field(to),
});

const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
});
const lines = (local: string) => ({
  kind: 'addLineTable',
  entity: entity(local),
  label: 'Lines',
  fields: [
    { label: 'What', type: 'text', required: true },
    { label: 'Hours', type: 'decimal', scale: 2 },
    { label: 'Rate', type: 'decimal', scale: 2 },
  ],
});
/** A bill that a button makes of an order, line by line. */
const bills: readonly unknown[] = [
  type('Orders'),
  lines(ORDER),
  type('Bills'),
  lines(BILL),
  {
    kind: 'addLink',
    entity: entity(BILL),
    label: 'Order',
    target: entity(ORDER),
    required: false,
  },
  {
    kind: 'addField',
    entity: entity(BILL_LINE),
    field: { label: 'Price', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(BILL_LINE),
    value: {
      kind: 'derived',
      fieldId: field(`${BILL_LINE}_price`),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: field(`${BILL_LINE}_hours`) },
        right: { kind: 'field', fieldId: field(`${BILL_LINE}_rate`) },
      },
    },
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make bill',
    source: entity(ORDER),
    target: {
      kind: 'create',
      entity: entity(BILL),
      backLink: relation(`${BILL}_order`),
      header: [pair(`${ORDER}_name`, `${BILL}_name`)],
      lines: {
        from: relation(`${ORDER_LINE}_parent`),
        to: relation(`${BILL_LINE}_parent`),
        map: [
          pair(`${ORDER_LINE}_what`, `${BILL_LINE}_what`),
          pair(`${ORDER_LINE}_hours`, `${BILL_LINE}_hours`),
          pair(`${ORDER_LINE}_rate`, `${BILL_LINE}_rate`),
        ],
      },
      repeat: 'once',
    },
  },
];

/** One thing that is kept from Ben, and a workflow that would tell it. */
interface Kept {
  readonly kept: string;
  /** What he must read at no door. */
  readonly secret: string;
  readonly says: string;
  readonly reads: readonly string[];
  readonly type: string;
  readonly record: string;
  readonly act: string;
  readonly input: Record<string, unknown>;
  /** Only the act itself shows it: the words are nothing to hide. */
  readonly onlyWhenDone?: true;
  /** He may not read the record it stands on: it is not there for him. */
  readonly notThere?: true;
}

const runId = randomUUID();
const proposalId = randomUUID();
const askedId = `${runId}.8`;
const at = '2026-12-01T10:00:00Z';
const digest = 'a'.repeat(64);

/** What the database says of the workflow, by the function that says it. */
const heldOf = (
  one: Kept,
  release: string,
): Readonly<Record<string, readonly object[]>> => {
  const reads = one.reads.map((id) => ({ call: { kind: 'query', id } }));
  const step = {
    at,
    id: one.act,
    says: one.says,
    note: `No: ${one.says}`,
    answer: 'declined',
    finished: true,
    input: one.input,
  };
  const row = {
    run_id: runId,
    release_id: release,
    workflow_id: 'made-up',
    company_id: COMPANY,
    record_type: entity(one.type),
    record_id: one.record,
  };
  return {
    workflow_unanswerable: [],
    workflow_proposal_rows: [
      {
        ...row,
        proposal_id: proposalId,
        cursor: 7,
        act: one.act,
        plan: { release, input: one.input, says: one.says, seen: [] },
        digest,
        status: 'open',
        proposed_at: at,
        seen_now: [],
        reads: reads.map((read) => ({ ...read, result: { records: [] } })),
      },
    ],
    workflow_run_rows: [
      {
        ...row,
        status: 'SUSPENDED',
        reason: 'stale-release-pin',
        began_at: at,
        steps: [
          ...one.reads.map((id, cursor) => ({
            ...{ cursor, at, kind: 'query', id, finished: true, input: {} },
          })),
          {
            ...step,
            cursor: 7,
            kind: 'propose',
            about: { recordTypeId: entity(one.type), recordId: one.record },
          },
          ...(one.onlyWhenDone
            ? []
            : [{ ...step, cursor: 8, kind: 'requestApproval' }]),
        ],
      },
    ],
    // What a workflow does itself makes or changes a record; no button.
    workflow_asked_rows: one.onlyWhenDone
      ? []
      : [
          {
            ...{ ...row, cursor: 8, fence: 7, digest, act: one.act },
            ...{ input: one.input, says: one.says, status: 'open' },
            ...{ asked_at: at, reads },
          },
        ],
    workflow_waiting_rows: [
      {
        ...{ ...row, instance_id: randomUUID() },
        ...{ dropped: false, not_before: at },
      },
    ],
    workflow_take_proposal: [{ answer: 'taken', seen: [] }],
  };
};

async function shop() {
  const w = await roleReadsWorldOf(
    'workflow-told-doors',
    roleReadsRelease(
      ...bills,
      { ...ownJobs, hiddenFields: [ESTIMATE] },
      hide(BILL_LINE, field(`${BILL_LINE}_price`)),
    ),
  );
  await w.holdsOnly(w.ben, {
    key: TECHNICIAN,
    may: (id) => id !== permission(`${VISIT}_read`),
  });
  const machine = await w.made(MACHINE, { name: 'Loader' });
  const job = (name: string, value: string, technician: string) =>
    w.made(JOB, { name, value }, { technician, machine });
  const mine = await job('Alpha', '10', w.ben.worker);
  await job('Bravo', '8402.25', w.ana.worker);
  const order = await w.made(ORDER, { name: 'Delta' });
  await w.made(
    ORDER_LINE,
    { line_number: '1', what: 'Weld', hours: '3', rate: '95.25' },
    { parent: order },
  );
  const visit = await w.made(VISIT, { name: 'First' }, { job: mine });

  // The database's half, made up; what each act of it would do is written down.
  const { rows: functions } = await w.admin.query<{
    name: string;
    asks: string;
    gives: string;
  }>(
    `SELECT proname AS name, pg_get_function_arguments(oid) AS asks, pg_get_function_result(oid) AS gives
       FROM pg_proc WHERE pronamespace='platform'::regnamespace AND proname=ANY($1)`,
    [
      [
        ...['workflow_unanswerable', 'workflow_proposal_rows'],
        ...['workflow_run_rows', 'workflow_asked_rows'],
        ...['workflow_waiting_rows', 'workflow_take_proposal'],
        ...['workflow_may_stop', 'workflow_stop_run', 'workflow_try_again'],
        ...['workflow_decide_approval', 'workflow_decline_proposal'],
      ],
    ],
  );
  assert.equal(functions.length, 11);
  await w.admin.query(
    `CREATE TABLE public.held (name text PRIMARY KEY, rows jsonb NOT NULL);
     CREATE TABLE public.done (what text NOT NULL)`,
  );
  for (const { name, asks, gives } of functions) {
    const columns = /^TABLE\((.*)\)$/su.exec(gives)?.[1];
    const tells = `SELECT * FROM jsonb_to_recordset((SELECT h.rows FROM public.held h WHERE h.name='${name}')) AS x(${columns ?? ''})`;
    const body = columns
      ? name === 'workflow_take_proposal'
        ? `INSERT INTO public.done VALUES ('${name}'); ${tells}`
        : // The run that is held stopped for a changed design: none has failed.
          name === 'workflow_run_rows'
          ? `${tells} WHERE NOT only_failed`
          : tells
      : name === 'workflow_may_stop'
        ? 'SELECT true'
        : `INSERT INTO public.done VALUES ('${name}'); SELECT ${gives === 'text' ? "'declined'" : 'true'}`;
    await w.admin.query(
      `CREATE OR REPLACE FUNCTION platform.${name}(${asks}) RETURNS ${gives} LANGUAGE sql VOLATILE SECURITY DEFINER
         SET search_path = pg_catalog, pg_temp AS $held$ ${body} $held$`,
    );
  }
  const hold = async (one: Kept) => {
    await w.admin.query('TRUNCATE public.held, public.done');
    const { rows: live } = await w.admin.query<{ id: string }>(
      'SELECT release_id AS id FROM platform.active_release_pointers WHERE tenant_id=$1',
      [w.tenant],
    );
    for (const [name, rows] of Object.entries(heldOf(one, live[0]!.id)))
      await w.admin.query('INSERT INTO public.held VALUES ($1,$2)', [
        name,
        J(rows),
      ]);
  };
  const done = async () =>
    (
      await w.admin.query<{ what: string }>(
        'SELECT what FROM public.done ORDER BY 1',
      )
    ).rows.map(({ what }) => what);
  const billsMade = async () => (await w.list(w.ana, BILL)).records.length;
  return { ...w, mine, order, visit, hold, done, billsMade };
}
type Shop = Awaited<ReturnType<typeof shop>>;

/** Each door by its own name. A new method has no entry here: neither the types
 * nor the walk let it through. */
type Door = (
  answers: WorkflowAnswers,
  view: RequestRuntimeView,
  one: Kept,
) => Promise<unknown>;
const each = (ask: (id: string) => Promise<unknown>) =>
  Promise.all([proposalId, askedId].map(ask));
const DOORS: Readonly<Record<keyof WorkflowAnswers, Door>> = {
  // PROGRAMS-SIGNED-1: whether programs are open here; of no record and no person.
  here: (answers, view) => answers.here(view),
  open: (answers, view) => answers.open(view),
  told: (answers, view) => each((id) => answers.told(view, id)),
  asks: (answers, view) => each((id) => answers.asks(view, id)),
  read: (answers, view) => each((id) => answers.read(view, id)),
  // STANDING-YES-1: why a person is asked; nobody signed anything here.
  whyAsked: (answers, view) => each((id) => answers.whyAsked(view, id)),
  yes: (answers, view) => each((id) => answers.yes(view, id, digest)),
  // STANDING-YES-1: the yes to an act of an engine; these are none.
  press: (answers, view) =>
    each((id) =>
      answers.press(view, id, digest, () => {
        throw new Error('an act was tried');
      }),
    ),
  no: (answers, view) => each((id) => answers.no(view, id, 'Not mine')),
  runs: (answers, view) => answers.runs(view),
  waiting: (answers, view) => answers.waiting(view),
  title: (answers, view, one) =>
    answers.title(
      view,
      { recordTypeId: entity(one.type), recordId: one.record },
      COMPANY,
    ),
  mayStop: (answers, view) => answers.mayStop(view),
  // START-1: what a version's program calls, by name: no record and no value.
  drawn: (answers, view) =>
    answers.drawn(view, {
      workflowId: 'made-up',
      releaseId: view.release.releaseId,
    }),
  stop: (answers, view) => answers.stop(view, runId),
  tryAgain: (answers, view) => answers.tryAgain(view, runId),
};
const SOURCES = Object.entries(workflowSources).flatMap(([name, id]) =>
  name.endsWith('_SOURCE') ? [String(id)] : [],
);

/** All that a person is told at every door, by the door. */
const walked = (w: Shop, who: Person, one: Kept) =>
  w.run(who.actor, async (view) => {
    const answers = w.world.runtime.workflowAnswers;
    const told: Record<string, unknown> = {};
    const said = (work: Promise<unknown>) =>
      work.catch((error: Error) => `${error.name}: ${error.message}`);
    assert.deepEqual(Object.keys(answers).sort(), Object.keys(DOORS).sort());
    for (const [name, door] of Object.entries(DOORS))
      told[name] = await said(door(answers, view, one));
    for (const engine of workflowEngines(answers, {
      asks: () => [],
      read: () => Promise.reject(new Error('an act was read')),
    }))
      for (const rowId of [proposalId, askedId]) {
        const thing = {
          ...{ entityId: entity(one.type), recordId: one.record },
          ...{ company: COMPANY, rowId },
        };
        const given = { reason: 'Not mine' };
        const filled = { filled: true, search: {} };
        told[`${engine.kind} ${rowId === askedId ? 'asked' : 'proposed'}`] = [
          await said(engine.may(view, thing, given)),
          await said(engine.read(view, thing, given, filled)),
          await said(engine.did?.(view, thing, 'key') ?? Promise.resolve(null)),
        ];
      }
    for (const sourceId of SOURCES)
      told[sourceId] = await said(
        workflowSourceRows(answers, {
          ...{ view, company: COMPANY, sourceId },
          partIds: [entity(one.type)],
        }),
      );
    return told;
  });
const stands = (told: Record<string, unknown>, door: string) =>
  (told[door] as readonly ({ status: string } | null)[]).map(
    (one) => one?.status ?? null,
  );

test('no door tells what is kept from a person, or takes their yes', async (t) => {
  const w = await shop();
  const rename = {
    ...{ type: JOB, record: w.mine, act: act(`${JOB}_update`) },
    input: { recordId: w.mine, patch: { [field(`${JOB}_name`)]: 'Alpha two' } },
  };
  const cases: readonly Kept[] = [
    {
      ...rename,
      kept: 'records of others, where they see only their own',
      secret: '8402.25',
      says: 'Bravo pays 8402.25, so rename it.',
      reads: [list(TASK)],
    },
    {
      ...rename,
      kept: 'a field that the act writes',
      secret: '74.31',
      says: 'Set the estimate to 74.31.',
      reads: [],
      input: { recordId: w.mine, patch: { [ESTIMATE]: '74.31' } },
    },
    {
      ...rename,
      kept: 'a total over records of others',
      secret: '8412.25',
      says: 'The loader has brought in 8412.25, so rename it.',
      reads: [get(MACHINE)],
    },
    {
      type: ORDER,
      record: w.order,
      kept: 'a price on the lines that a button makes',
      secret: '285.75',
      says: 'All is done, so make the bill.',
      reads: [],
      act: act(`${ORDER}_bills_generate`),
      input: { recordId: w.order },
      onlyWhenDone: true,
    },
    {
      ...rename,
      kept: 'a type they may not read',
      secret: 'visit First',
      says: 'After visit First, rename it.',
      reads: [list(VISIT)],
    },
    {
      kept: 'the record it stands on',
      secret: 'visit First',
      says: 'Call visit First done.',
      reads: [],
      type: VISIT,
      record: w.visit,
      act: act(`${VISIT}_update`),
      input: { recordId: w.visit, patch: { [field(`${VISIT}_name`)]: 'Over' } },
      notThere: true,
    },
  ];
  for (const one of cases)
    await t.test(one.kept, async () => {
      await w.hold(one);
      const his = await walked(w, w.ben, one);
      for (const [door, told] of Object.entries(his))
        assert.ok(!J(told ?? null).includes(one.secret), `${door} tells it`);
      const open = one.notThere ? null : 'withheld';
      const asked = one.onlyWhenDone ? null : open;
      for (const door of ['read', 'yes'])
        assert.deepEqual(stands(his, door), [open, asked], door);
      assert.doesNotMatch(J(his['sayYes proposed']), /"review"/u);
      assert.doesNotMatch(J(his['sayYes asked']), /"review"/u);
      // A no is theirs to give, and so is stopping what they are told of.
      assert.deepEqual(
        await w.done(),
        one.notThere
          ? []
          : [
              ...(one.onlyWhenDone ? [] : ['workflow_decide_approval']),
              'workflow_decline_proposal',
              'workflow_stop_run',
              'workflow_try_again',
            ],
      );
      assert.deepEqual(
        [his.stop, his.tryAgain],
        one.notThere ? [false, false] : [true, true],
      );
      assert.equal(await w.billsMade(), 0);

      // Whoever sees all of it is told it at the same doors, and may say yes.
      await w.hold(one);
      const hers = await w.run(w.ana.actor, async (view) => {
        const answers = w.world.runtime.workflowAnswers;
        const [run] = (await answers.runs(view)).runs;
        return {
          open: (await answers.open(view)).rows.map(({ says }) => says),
          steps: run!.steps
            .filter(({ kind }) => kind !== 'query')
            .map(({ says, note }) => [says, note]),
          read: (await each((id) => answers.read(view, id))).map(
            (found) => (found as { status: string } | null)?.status ?? null,
          ),
        };
      });
      const both = <T>(value: T) =>
        one.onlyWhenDone ? [value] : [value, value];
      assert.deepEqual(hers, {
        open: both(one.says),
        steps: both([one.says, `No: ${one.says}`]),
        read: ['review', one.onlyWhenDone ? null : 'review'],
      });
    });
});
