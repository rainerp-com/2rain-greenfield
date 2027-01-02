// postgres-suite: postgres-686 (estimate 117 s)
/**
 * READ-SCOPE-1 on PostgreSQL (full review, round 1): the right that says who
 * reads a type is the one that reads its records, not its calendar; and an
 * approval tells nobody a hidden value or another person's record: not its
 * list, not the record's history, not the answer to a request or a decision.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  recordApprovalFacts,
  recordApprovalForm,
} from '../../apps/web/src/surface-composition.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  askedReads,
  createWorkflowAnswers,
} from '../../packages/postgres-provider/src/workflow-answers.js';
import {
  createAsked,
  type AskedRow,
} from '../../packages/postgres-provider/src/workflow-asked.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  entity,
  ESTIMATE,
  FEE,
  field,
  hide,
  JOB,
  jobApprovals,
  ownJobs,
  permission,
  releaseWithGiving,
  TASK,
  TECHNICIAN,
  VISIT,
  visitCalendar,
} from '../helpers/role-reads-fixture.js';
import { COMPANY, roleReadsWorldOf } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
let shared: ReturnType<typeof shop> | undefined;
const world = () => (shared ??= shop());
async function shop() {
  const w = await roleReadsWorldOf(
    'role-reads-approvals',
    releaseWithGiving(...visitCalendar, hide(VISIT, FEE), ...jobApprovals, {
      ...ownJobs,
      hiddenFields: [ESTIMATE],
    }),
  );
  const visit = await w.made(VISIT, { name: 'First', fee: '731.25' });
  const job = (name: string, technician: string) =>
    w.made(JOB, { name, value: '10', estimate: '55' }, { technician });
  const [mine, hers, given] = [
    await job('Alpha', w.ben.worker),
    await job('Bravo', w.ana.worker),
    await job('Charlie', w.ben.worker),
  ];
  const approvals = <T>(
    who: Person,
    body: (
      gateway: typeof w.world.runtime.recordApprovals,
      view: RequestRuntimeView,
    ) => Promise<T>,
  ) => w.run(who.actor, (view) => body(w.world.runtime.recordApprovals, view));
  const ask = async (
    who: Person,
    verb: string,
    recordId: string,
    more: Record<string, unknown> = {},
    expectedRevision = 1,
  ) =>
    approvals(who, (gateway, view) =>
      gateway.submit(
        view,
        `${N}operation.${JOB}_${verb}`,
        { recordId, expectedRevision, ...more } as never,
        COMPANY,
      ),
    );
  /** What a door answers, without the ID that was sent to it. */
  const answer = (work: Promise<unknown>, id: string) =>
    work.then(
      (value) => JSON.stringify(value).replaceAll(id, 'ID'),
      (error: Error & { code?: string }) =>
        `${error.name} ${String(error.code)} ${error.message}`.replaceAll(
          id,
          'ID',
        ),
    );
  /** Ana's own yes is not enough, so Ben's or a second one is asked: here the
   * test takes the job to its last stage as the approver would. */
  const revision = async (id: string) =>
    (await w.get(w.ana, JOB, id))!.revision;
  return { ...w, visit, mine, hers, given, approvals, ask, answer, revision };
}

const READS = permission(`${VISIT}_read`);
test('who reads a type with a calendar is asked by the right to read its records', async () => {
  const w = await world();
  const gets = await w.run(w.ana.actor, async (view) =>
    (
      view.projections.query.payload as never as {
        queries: {
          queryId: string;
          queryType: string;
          sourceEntityId: string;
          permissionId: string;
          readModel?: unknown;
        }[];
      }
    ).queries.filter(
      (one) =>
        one.queryType === 'get' &&
        one.sourceEntityId === entity(VISIT) &&
        !one.readModel,
    ),
  );
  const [calendar, record] = gets;
  assert.equal(gets.length, 2);
  assert.equal(record!.queryId, `${N}query.${VISIT}_get`);
  const bookings = calendar!.permissionId;
  assert.notEqual(bookings, record!.permissionId);
  assert.equal(record!.permissionId, READS);
  const fee = async () => (await w.get(w.ben, VISIT, w.visit))!.values[FEE];
  // A technician, and a planner who does not read visits.
  await w.holdsOnly(
    w.ben,
    { key: TECHNICIAN, may: (id) => id !== bookings },
    { key: 'planner', may: (id) => id === bookings },
  );
  assert.equal(await fee(), undefined, 'a planner lifts nothing');
  // A manager without the bookings: nobody hid it from them.
  await w.holdsOnly(w.ben, { key: 'manager', may: (id) => id !== bookings });
  assert.equal(Number(await fee()), 731.25);
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
});

test('another person’s job and one that does not exist answer the same on every door', async () => {
  const w = await world();
  const asked = await w.ask(w.ana, 'action_finish', w.hers);
  const none = randomUUID();
  const patch = { patch: { [field(`${JOB}_name`)]: 'Mine now' } };
  for (const [door, body] of [
    ['a move', (id: string) => w.ask(w.ben, 'action_finish', id)],
    [
      'a move of an old version',
      (id: string) => w.ask(w.ben, 'action_finish', id, {}, 9),
    ],
    [
      'a move of another stage',
      (id: string) => w.ask(w.ben, 'action_reopen', id),
    ],
    ['a change', (id: string) => w.ask(w.ben, 'update', id, patch)],
    [
      'the history',
      (id: string) =>
        w.approvals(w.ben, (gateway, view) =>
          gateway.history(view, {
            entityId: entity(JOB),
            recordId: id,
            companyId: COMPANY,
          }),
        ),
    ],
  ] as const)
    assert.equal(
      await w.answer(body(w.hers), w.hers),
      await w.answer(body(none), none),
      door,
    );
  const list = await w.approvals(w.ben, (gateway, view) =>
    gateway.worklist(view),
  );
  assert.ok(!list.some(({ recordId }) => recordId === w.hers), 'the list');
  for (const decision of ['APPROVED', 'DECLINED'] as const) {
    const decide = (id: string) =>
      w.approvals(w.ben, (gateway, view) =>
        gateway.decide(view, id, decision, 'Seen'),
      );
    assert.equal(await decide(asked), 'notDecidable');
    assert.equal(await decide(none), 'notDecidable');
  }
  // It still waits for whoever may see it.
  assert.ok(
    (
      await w.approvals(w.ana, (gateway, view) =>
        gateway.history(view, {
          entityId: entity(JOB),
          recordId: w.hers,
          companyId: COMPANY,
        }),
      )
    ).some(
      ({ approvalId, status }) => approvalId === asked && status === 'PENDING',
    ),
  );
});

test('a request tells no hidden value, and who does not see it cannot say yes', async () => {
  const w = await world();
  // His own job: Ana asks, Ben says yes, and it is finished.
  const finish = await w.ask(w.ana, 'action_finish', w.mine);
  assert.equal(
    await w.approvals(w.ben, (gateway, view) =>
      gateway.decide(view, finish, 'APPROVED', 'Good'),
    ),
    'decided',
  );
  assert.equal(
    (await w.act(w.ana, JOB, 'action_finish', w.mine)).outcome,
    'succeeded',
  );
  const change = await w.ask(
    w.ana,
    'update',
    w.mine,
    { patch: { [ESTIMATE]: '120', [field(`${JOB}_name`)]: 'Alpha two' } },
    await w.revision(w.mine),
  );
  const seen = await w.approvals(w.ben, async (gateway, view) => [
    ...(await gateway.worklist(view)),
    ...(await gateway.history(view, {
      entityId: entity(JOB),
      recordId: w.mine,
      companyId: COMPANY,
    })),
  ]);
  const cards = seen.filter(({ approvalId }) => approvalId === change);
  assert.equal(cards.length, 2);
  for (const card of cards) {
    assert.doesNotMatch(JSON.stringify(card), /"120(?:\.0+)?"/u);
    assert.match(JSON.stringify(card), /Alpha two/u);
    assert.deepEqual(card.hiddenFromRole, [ESTIMATE]);
    const facts = recordApprovalFacts(card, new Map([[ESTIMATE, 'Estimate']]));
    assert.match(facts, /Estimate<\/dt><dd[^>]*>not shown for your role/u);
    const form = recordApprovalForm([], card);
    assert.doesNotMatch(form, /value="APPROVED"/u);
    assert.match(form, /value="DECLINED"/u);
    assert.match(form, /Somebody who may see that value approves it/u);
  }
  const decide = (decision: 'APPROVED' | 'DECLINED') =>
    w.approvals(w.ben, (gateway, view) =>
      gateway.decide(view, change, decision, 'Seen'),
    );
  assert.equal(await decide('APPROVED'), 'valueHidden');
  assert.equal(await decide('DECLINED'), 'decided');
  assert.equal(
    Number((await w.get(w.ana, JOB, w.mine))!.values[ESTIMATE]),
    55,
    'nothing was written',
  );
  // Nor does he propose one: the same words, right or wrong, as a save.
  const revision = await w.revision(w.mine);
  const propose = (value: string) =>
    w.answer(
      w.ask(
        w.ben,
        'update',
        w.mine,
        { patch: { [ESTIMATE]: value } },
        revision,
      ),
      '-',
    );
  const words = await propose('55');
  assert.equal(await propose('56'), words);
  assert.equal(
    await w.answer(
      w.act(w.ben, JOB, 'update', w.mine, { patch: { [ESTIMATE]: '55' } }),
      '-',
    ),
    words,
  );
  assert.match(words, /denied/u);
});

test('a waiting step of a workflow is read as a request is', async () => {
  const w = await world();
  const step = (recordId: string) =>
    w.approvals(w.ben, (gateway, view) =>
      gateway.readStep!(view, {
        operationId: `${N}operation.${JOB}_update`,
        companyId: COMPANY,
        input: {
          recordId,
          patch: { [ESTIMATE]: '120', [field(`${JOB}_name`)]: 'Alpha two' },
        },
      }),
    );
  assert.deepEqual(await step(w.mine), {
    input: {
      recordId: w.mine,
      patch: { [field(`${JOB}_name`)]: 'Alpha two' },
    },
    withheldFieldIds: [ESTIMATE],
  });
  // Somebody else's is nothing to him, as one that does not exist.
  assert.equal(await step(w.hers), null);
  assert.equal(await step(randomUUID()), null);
});

/** Only the steps and the decision are made up: the reads, the gateways and the
 * rights are the ones that serve. */
const askedSteps = (
  w: Awaited<ReturnType<typeof world>>,
  rows: readonly AskedRow[],
  decided: string[],
) =>
  createAsked<RequestRuntimeView>({
    ...askedReads({
      mayReadEngine: () => Promise.resolve(null),
      mayReadThen: () => Promise.resolve(true),
      queries: w.world.runtime.queryGateway,
      readStep: async (view, step) =>
        (await w.world.runtime.recordApprovals.readStep!(view, step)) ?? null,
    }),
    rows: (_view, { run }) =>
      Promise.resolve(rows.filter(({ run_id }) => !run || run_id === run)),
    decide: (_view, { run_id }, decision) => {
      decided.push(`${run_id} ${decision}`);
      return Promise.resolve(true);
    },
  });
const stepOf = (
  recordId: string,
  act: string,
  says: string,
  input: unknown,
): AskedRow => ({
  run_id: randomUUID(),
  release_id: randomUUID(),
  cursor: 0,
  fence: '7',
  digest: 'a'.repeat(64),
  workflow_id: 'made-up',
  company_id: COMPANY,
  act: `${N}operation.${act}`,
  record_type: `${N}entity.${JOB}`,
  record_id: recordId,
  input: input as AskedRow['input'],
  says,
  status: 'open',
  asked_at: new Date('2026-12-01T10:00:00Z'),
  reads: [],
});
const keyOf = ({ run_id }: AskedRow) => `${run_id}.0`;

test('the list of what workflows ask a yes for asks the same question before it tells of a step or decides one', async () => {
  const w = await world();
  const step = (recordId: string, name: string) =>
    stepOf(recordId, `${JOB}_update`, `Raise the estimate of ${name} to 7431`, {
      recordId,
      patch: { [ESTIMATE]: '7431', [field(`${JOB}_name`)]: name },
    });
  const [mine, hers] = [step(w.mine, 'Alpha step'), step(w.hers, 'Bravo step')];
  const decided: string[] = [];
  const asked = askedSteps(w, [mine, hers], decided);
  /** All that is told of them: the list, and what each opens. */
  const told = (who: Person) =>
    w.run(who.actor, async (view) =>
      JSON.stringify([
        await asked.open(view, {}),
        await asked.read(view, keyOf(mine)),
        await asked.read(view, keyOf(hers)),
      ]),
    );
  const press = (
    who: Person,
    row: AskedRow,
    decision: 'APPROVED' | 'DECLINED',
  ) =>
    w.run(who.actor, (view) =>
      asked.decide(view, keyOf(row), decision, row.digest),
    );
  // Ana sees both whole.
  const whole = await told(w.ana);
  assert.match(whole, /7431/u);
  assert.match(whole, /Alpha step/u);
  assert.match(whole, /Bravo step/u);
  // Ben: that his own waits, nothing it says, and nothing of hers.
  const his = await told(w.ben);
  assert.ok(his.includes(mine.run_id));
  assert.ok(!/(?<![0-9a-f-])7431/u.test(his), 'the list shows a hidden value');
  assert.ok(!his.includes(hers.run_id), 'the list tells of a step on her job');
  assert.doesNotMatch(his, /Bravo/u);
  await press(w.ben, mine, 'APPROVED');
  await press(w.ben, hers, 'APPROVED');
  await press(w.ben, hers, 'DECLINED');
  assert.deepEqual(decided, [], 'he decided what he may not see');
  await press(w.ben, mine, 'DECLINED');
  await press(w.ana, hers, 'APPROVED');
  assert.deepEqual(decided, [
    `${mine.run_id} DECLINED`,
    `${hers.run_id} APPROVED`,
  ]);
});

test('CODE-FLOW-1: a step of a run that read other people’s records has no words and no yes for who sees only their own', async () => {
  const w = await world();
  // Nothing of a task is hidden from Ben; he sees those of his own jobs.
  const queryId = `${N}query.${TASK}_list`;
  const row = {
    ...stepOf(w.mine, `${JOB}_update`, 'Bravo pays 8412, so rename it', {
      recordId: w.mine,
      patch: { [field(`${JOB}_name`)]: 'Alpha soon' },
    }),
    reads: [{ call: { id: queryId } }],
  };
  const decided: string[] = [];
  const asked = askedSteps(w, [row], decided);
  const seen = (who: Person) =>
    w.run(who.actor, async (view) => ({
      kept: [
        await w.world.runtime.queryGateway.previewEligibility(
          view,
          queryId,
          COMPANY,
        ),
        (
          await w.world.runtime.queryGateway.previewWithheldFields(
            view,
            queryId,
            [COMPANY],
          )
        ).size,
      ],
      says: (await asked.open(view, {})).map(({ says }) => says),
      read: (await asked.read(view, keyOf(row)))?.status,
      yes: (await asked.decide(view, keyOf(row), 'APPROVED', row.digest))
        ?.status,
    }));
  assert.deepEqual(await seen(w.ben), {
    kept: ['eligible', 0],
    says: [null],
    read: 'withheld',
    yes: 'withheld',
  });
  assert.deepEqual(decided, [], 'he agreed to what he may not see');
  assert.deepEqual(await seen(w.ana), {
    kept: ['eligible', 0],
    says: ['Bravo pays 8412, so rename it'],
    read: 'review',
    yes: 'answered',
  });
});

test('CODE-FLOW-1: nor is he told what a workflow proposes, says or was answered where it read other people’s records, and he cannot say yes', async () => {
  const w = await world();
  const { runtime, databaseUrl } = w.world;
  const [proposal, run] = [randomUUID(), randomUUID()];
  const says = 'Bravo pays 8412, so rename it';
  const note = 'Bravo still owes 40.00';
  const call = { id: `${N}query.${TASK}_list` };
  const record = { record_type: entity(JOB), record_id: w.mine };
  const at = '2026-12-01T10:00:00Z';
  const act = `${N}operation.${JOB}_update`;
  /** Only what the database holds of the workflow is made up: the reads, the
   * gateways and the rights are the ones that serve. */
  const held: Record<string, readonly object[]> = {
    workflow_unanswerable: [],
    workflow_asked_rows: [],
    workflow_proposal_rows: [
      {
        ...record,
        proposal_id: proposal,
        run_id: run,
        workflow_id: 'made-up',
        company_id: COMPANY,
        act,
        plan: {
          input: {
            recordId: w.mine,
            patch: { [field(`${JOB}_name`)]: 'Alpha soon' },
          },
          says,
          seen: [],
        },
        digest: 'a'.repeat(64),
        status: 'open',
        proposed_at: new Date(at),
        answered_by: null,
        made_type: null,
        made_id: null,
        seen_now: [],
        reads: [{ call, result: { records: [] } }],
      },
    ],
    workflow_run_rows: [
      {
        ...record,
        run_id: run,
        workflow_id: 'made-up',
        company_id: COMPANY,
        status: 'WAITING',
        reason: null,
        began_at: new Date(at),
        waits_until: null,
        waits_day: null,
        steps: [
          { cursor: 0, at, kind: 'query', id: call.id, finished: true },
          {
            ...{ cursor: 1, at, kind: 'propose', id: act, finished: true },
            ...{ says, note, answer: 'declined', proposal },
          },
        ],
      },
    ],
  };
  const pool = rolePool(databaseUrl, 'north_star_runtime', 2);
  pool.on('connect', (client) => {
    const asked = client.query.bind(client) as (...all: unknown[]) => unknown;
    client.query = ((...all: unknown[]) => {
      const name = Object.keys(held).find((one) =>
        String(all[0]).includes(`platform.${one}(`),
      );
      return name ? Promise.resolve({ rows: held[name] }) : asked(...all);
    }) as typeof client.query;
  });
  try {
    const answers = createWorkflowAnswers({
      pool,
      operations: runtime.operationGateway,
      queries: runtime.queryGateway,
      mediation: {
        issueInvocation: () => assert.fail('an act was tried'),
        issueConfirmationGrant: () => assert.fail('an act was tried'),
      },
      readStep: async (view, step) =>
        (await runtime.recordApprovals.readStep!(view, step)) ?? null,
      mayReadEngine: () => Promise.resolve(null),
      mayReadThen: () => Promise.resolve(true),
    });
    const seen = (who: Person) =>
      w.run(who.actor, async (view) => ({
        says: (await answers.open(view)).rows.map((one) => one.says),
        steps: (await answers.runs(view)).runs.map(({ steps }) =>
          steps.map((step) => [step.kind, step.says, step.note]),
        ),
      }));
    assert.deepEqual(await seen(w.ben), {
      says: [null],
      steps: [
        [
          ['query', null, null],
          ['propose', null, null],
        ],
      ],
    });
    assert.deepEqual(await seen(w.ana), {
      says: [says],
      steps: [
        [
          ['query', null, null],
          ['propose', says, note],
        ],
      ],
    });
    const tried = await w.run(w.ben.actor, async (view) => [
      (await answers.read(view, proposal))?.status,
      (await answers.yes(view, proposal, 'a'.repeat(64)))?.status,
    ]);
    assert.deepEqual(tried, ['withheld', 'withheld']);
  } finally {
    await pool.end();
  }
});

test('a waiting step that makes a record is nothing to who will not see that record', async () => {
  const w = await world();
  const make = (
    who: Person,
    local: string,
    relations?: Record<string, string>,
  ) =>
    w.approvals(who, (gateway, view) =>
      gateway.readStep!(view, {
        operationId: `${N}operation.${local}_create`,
        companyId: COMPANY,
        input: {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: { [field(`${local}_name`)]: 'New work' },
          ...(relations && { relations }),
        },
      }),
    );
  const technician = `${N}relation.${JOB}_technician`;
  assert.ok(await make(w.ben, JOB, { [technician]: w.ben.worker }));
  assert.equal(
    await make(w.ben, JOB, { [technician]: w.ana.worker }),
    null,
    'a job for somebody else is told',
  );
  assert.equal(await make(w.ben, JOB), null, 'a job for nobody is told');
  // A line is whose its job is.
  const parent = `${N}relation.${TASK}_parent`;
  assert.ok(await make(w.ben, TASK, { [parent]: w.mine }));
  assert.equal(
    await make(w.ben, TASK, { [parent]: w.hers }),
    null,
    'a task of somebody else’s job is told',
  );
  assert.equal(await make(w.ben, TASK), null);
  // Who sees every job is asked nothing, nor is a type without the choice.
  assert.ok(await make(w.ana, JOB, { [technician]: w.ben.worker }));
  assert.ok(await make(w.ben, VISIT));
});

test('the list of waiting steps asks it too: neither shown nor decided', async () => {
  const w = await world();
  const plan = (technician: string, name: string) =>
    stepOf(w.mine, `${JOB}_create`, `Make ${name}`, {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      values: { [field(`${JOB}_name`)]: `Work ${name}` },
      relations: { [`${N}relation.${JOB}_technician`]: technician },
    });
  const [his, hers] = [plan(w.ben.worker, 'his'), plan(w.ana.worker, 'hers')];
  const decided: string[] = [];
  const asked = askedSteps(w, [his, hers], decided);
  await w.run(w.ben.actor, async (view) => {
    assert.deepEqual(
      (await asked.open(view, {})).map(({ says }) => says),
      ['Make his'],
      'his own is not offered, or another’s new job is told',
    );
    for (const decision of ['APPROVED', 'DECLINED'] as const)
      for (const row of [his, hers])
        await asked.decide(view, keyOf(row), decision, row.digest);
  });
  assert.deepEqual(decided, [
    `${his.run_id} APPROVED`,
    `${his.run_id} DECLINED`,
  ]);
});

test('a saved job given to somebody else is gone from the sight of who gave it', async () => {
  const w = await world();
  assert.ok(
    (await w.list(w.ben, JOB)).records.some(
      ({ recordId }) => recordId === w.given,
    ),
  );
  const operationId = `${N}operation.${JOB}_set_technician`;
  const input = {
    recordId: w.given,
    expectedRevision: await w.revision(w.given),
    target: w.ana.worker,
  };
  const { operationGateway, operationMediation } = w.world.runtime;
  const done = await w.run(w.ben.actor, (view) =>
    operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: input as never,
        idempotencyKey: randomUUID(),
        confirmationGrant: operationMediation.issueConfirmationGrant(
          view,
          operationId,
          input as never,
        ),
      },
      operationMediation.issueInvocation(view, 'UI', COMPANY),
    ),
  );
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.deepEqual(done.readBack?.values ?? {}, {});
  assert.equal(await w.get(w.ben, JOB, w.given), null);
  assert.ok(await w.get(w.ana, JOB, w.given));
  // A fresh list must see the same reassignment; the prior read must not
  // carry its index binding into this one.
  assert.ok(
    !(await w.list(w.ben, JOB)).records.some(
      ({ recordId }) => recordId === w.given,
    ),
  );
  assert.ok(
    (await w.list(w.ana, JOB)).records.some(
      ({ recordId }) => recordId === w.given,
    ),
  );
});

test('with 100,000 jobs of the company, his list and its count read his own alone', async (t) => {
  const w = await world();
  const { rows } = await w.admin.query<{ table: string; columns: string }>(
    `SELECT c.table_name AS table,
            string_agg(quote_ident(c.column_name), ', ') FILTER (WHERE c.is_generated = 'NEVER') AS columns
       FROM information_schema.columns c
      WHERE c.table_schema = 'north_star_module' GROUP BY 1`,
  );
  // The table of the jobs is the one that holds this job under its own name.
  let jobs = '';
  let columns = '';
  let id = '';
  for (const { table, columns: all } of rows) {
    const { rows: found } = await w.admin.query<{
      row: Record<string, unknown>;
    }>(
      `SELECT to_jsonb(r) AS row FROM north_star_module."${table}" r
        WHERE to_jsonb(r)::text LIKE '%' || $1 || '%' LIMIT 1`,
      [w.hers],
    );
    const row = found[0]?.row ?? {};
    const at = Object.entries(row).find(([, value]) => value === w.hers);
    if (at && Object.values(row).includes('Bravo'))
      [jobs, columns, id] = [table, all, at[0]];
  }
  assert.ok(jobs, 'the table of the jobs');
  const client = await w.admin.connect();
  try {
    await client.query("SET session_replication_role = 'replica'");
    await client.query(
      `INSERT INTO north_star_module."${jobs}" (${columns})
       SELECT ${columns.replace(id, 'gen_random_uuid()')}
         FROM north_star_module."${jobs}", generate_series(1, 100000)
        WHERE "${id}" = $1::uuid`,
      [w.hers],
    );
    await client.query(`ANALYZE north_star_module."${jobs}"`);
  } finally {
    await client.query("SET session_replication_role = 'origin'");
    client.release();
  }
  const read = async () => {
    // A session that waits tells what it read after ten seconds.
    await new Promise((done) => setTimeout(done, 12_000));
    const { rows: seen } = await w.admin.query<{ read: string }>(
      `SELECT seq_tup_read + idx_tup_fetch AS read FROM pg_stat_all_tables
        WHERE schemaname = 'north_star_module' AND relname = $1`,
      [jobs],
    );
    return Number(seen[0]!.read);
  };
  const before = await read();
  const started = performance.now();
  const all = await w.list(w.ben, JOB);
  const took = performance.now() - started;
  t.diagnostic(`his list: ${took.toFixed(0)} ms`);
  const names = all.records.map((one) => one.values[field(`${JOB}_name`)]);
  assert.ok(names.includes('Alpha') && !names.includes('Bravo'));
  // Their lines ask whose the job is, in the same statement.
  assert.equal((await w.list(w.ben, TASK)).records.length, 0);
  const rowsRead = (await read()) - before;
  t.diagnostic(`rows read of the table: ${String(rowsRead)}`);
  assert.ok(rowsRead < 1_000, `${String(rowsRead)} rows were read`);
});
