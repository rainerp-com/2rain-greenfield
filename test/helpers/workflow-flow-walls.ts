/**
 * CODE-FLOW-1: who is told what, what a changed design does to a run that
 * waits, a wait for a record, and the general buttons and rows that carry it
 * all. `workflow-proposals-told.test.ts` runs them on one database.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import {
  STEP_DUE,
  STEP_DUE_SOURCE,
  STEP_GAPS,
} from '../../packages/canonical-model/src/step-deadline-source.js';
import {
  WORKFLOW_COLUMN,
  WORKFLOW_OPEN_SOURCE,
  WORKFLOW_RUNS_SOURCE,
  WORKFLOW_STANDS,
} from '../../packages/canonical-model/src/workflow-sources.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import type { StepThing } from '../../packages/postgres-provider/src/step-engines.js';
import { workflowSourceRows } from '../../packages/postgres-provider/src/workflow-source-reads.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Actor, FlowDesk } from './workflow-flow-desk.js';
import {
  DAY,
  J,
  NEEDS_SERVICE,
  RAISE,
  read,
  SAYS,
  trade,
  yes,
} from './workflow-flow-levy.js';
import {
  entity,
  field,
  operation,
  query,
  relation,
} from './workflow-flow-world.js';

const UPDATE = operation('quillon_update');
const PROMISED = field('quillon_promised');
/** The list and the figure of what is late, as the engine of stages gives them. */
const LATE = `northstar.steps:figure.late_custom_quillon`;
/** A new quillon: wait until somebody weighs it or ten days pass; where the
 * engine says that nobody has promised a day, propose one. */
export const promiseWhenWeighed = () => {
  const trigger = {
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId: entity('quillon'),
  };
  const [recordId, says] = [randomUUID(), 'It was weighed.'];
  const patch = { [PROMISED]: '2027-01-04' };
  const branches = [
    { milliseconds: 10 * DAY },
    { recordTypeId: entity('quillon'), recordId, after: 1 },
  ];
  return {
    workflowId: 'promise-when-weighed',
    trigger,
    grants: {
      operations: [],
      queries: [query('quillon_get')],
      proposes: [UPDATE],
      reads: [LATE, STEP_DUE_SOURCE],
    },
    body: `
  const met = sdk.waitFor([{ milliseconds: ${String(10 * DAY)} }, { recordTypeId: ${J(entity('quillon'))}, recordId: event.recordId, after: 1 }]);
  if (met.branch === 0) return;
  const [due] = sdk.query(${J(STEP_DUE_SOURCE)}, { of: { recordTypeId: ${J(entity('quillon'))}, recordId: event.recordId } }).records;
  const late = sdk.query(${J(LATE)}, { recordId: event.recordId }).records[0]?.values[${J(LATE)}];
  if (due?.values[${J(STEP_DUE.gap)}] !== ${J(STEP_GAPS.noDate)} || late) return;
  const day = sdk.propose(${J(UPDATE)}, { recordId: event.recordId, patch: ${J(patch)} }, ${J(says)});
  const said = sdk.waitFor([{ ticket: day }, { day: '2027-02-01' }]);
  if (said.branch === 1) sdk.withdraw(day);
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('quillon'),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: { kind: 'waitFor', branches },
            result: { branch: 1, tickets: [] },
          },
          {
            call: {
              kind: 'query',
              id: STEP_DUE_SOURCE,
              input: { of: { recordTypeId: entity('quillon'), recordId } },
            },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId: '1',
                  values: { [STEP_DUE.gap]: STEP_GAPS.noDate },
                },
              ],
            },
          },
          {
            call: { kind: 'query', id: LATE, input: { recordId } },
            result: { outcome: 'exact', records: [] },
          },
          {
            call: {
              kind: 'propose',
              act: UPDATE,
              input: { recordId, patch },
              says,
            },
            result: 3,
          },
          {
            call: {
              kind: 'waitFor',
              branches: [{ ticket: 3 }, { day: '2027-02-01' }],
            },
            result: {
              branch: 0,
              tickets: [{ ticket: 3, answer: 'done', recordId }],
            },
          },
        ],
      },
    ],
  };
};

const PROBE = operation('probe_create');
/** A new quillon: the workflow makes its probe itself, once somebody agrees. */
export const probeAfterYes = () => {
  const recordId = randomUUID();
  const inputOf = (quillon: string) => ({
    recordId: quillon,
    legalEntityId: COMPANY,
    values: {
      [field('probe_name')]: 'First probe',
      [field('probe_reading')]: '7.5',
    },
    relations: { [relation('probe_quillon')]: quillon },
  });
  const summary = 'Every new quillon is probed.';
  const code = J(inputOf('@')).replaceAll('"@"', 'event.recordId');
  return {
    workflowId: 'probe-after-yes',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('quillon'),
    },
    grants: { operations: [PROBE], queries: [] },
    body: `if (sdk.requestApproval(${J(summary)}, ${J(PROBE)}, ${code})) sdk.operation(${J(PROBE)}, ${code});`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('quillon'),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'requestApproval',
              summary,
              operationId: PROBE,
              input: inputOf(recordId),
            },
            result: true,
          },
          {
            call: { kind: 'operation', id: PROBE, input: inputOf(recordId) },
            result: {
              outcome: 'succeeded',
              readBack: { recordId, revision: 1, values: {} },
            },
          },
        ],
      },
    ],
  };
};

/** A row of a source, as an act stands on it. */
const row = (recordTypeId: string, rowId: string): StepThing => ({
  entityId: recordTypeId,
  company: COMPANY,
  recordId: null,
  rowId,
});

/** The general rows and acts, as a page uses them. */
function pagesOf(desk: FlowDesk) {
  /** The rows of a source, as a list or a part of a page asks for them. */
  const rows = async (
    who: Actor,
    sourceId: string,
    typeId: string,
    recordId: string,
  ) => {
    const found = await desk.as(who, (answers, view) =>
      workflowSourceRows(answers, {
        view,
        company: COMPANY,
        sourceId,
        partIds: ['outing', 'zibbet', 'quillon'].map(entity),
        only: {
          by: {
            columnId: WORKFLOW_COLUMN.record,
            values: [`${typeId} ${recordId}`],
          },
        },
      }),
    );
    assert.ok(found.kind === 'rows', found.kind);
    return found.rows;
  };
  const act = (who: Actor, kind: string, on: StepThing, reason?: string) =>
    desk.as(who, async (_, view) => {
      const engine = desk.engines.of(kind)!;
      const given = reason === undefined ? {} : { reason };
      assert.equal(await engine.may(view, on, given), true, `${kind}: may`);
      const seen = await engine.read(view, on, given, {
        filled: true,
        search: {},
      });
      return seen;
    });

  return { rows, act };
}

export async function toldScenarios(t: TestContext, desk: FlowDesk) {
  const at = trade(desk);
  const { rows, act } = pagesOf(desk);

  await t.test(
    'the general buttons: read, yes, no, and the run in words',
    async () => {
      const { outing, zibbet } = await at.back('By buttons', '260');
      const [service] = await rows(
        'manager',
        WORKFLOW_OPEN_SOURCE,
        entity('zibbet'),
        zibbet,
      );
      const [levy] = await rows(
        'manager',
        WORKFLOW_OPEN_SOURCE,
        entity('outing'),
        outing,
      );
      assert.equal(service!.values[WORKFLOW_COLUMN.act], 'Needs service');
      assert.equal(service!.values[WORKFLOW_COLUMN.says], SAYS);
      assert.equal(levy!.values[WORKFLOW_COLUMN.title], 'By buttons');
      const seen = await act(
        'manager',
        'sayYes',
        row(entity('zibbet'), service!.rowId),
      );
      assert.ok(seen.kind === 'review', J(seen));
      const change = seen.parts.find(({ kind }) => kind === 'changes');
      assert.deepEqual(change, {
        kind: 'changes',
        rows: [{ label: 'Status', now: 'Ready', becomes: 'In service' }],
      });
      const figures = await act(
        'manager',
        'sayYes',
        row(entity('outing'), levy!.rowId),
      );
      assert.ok(figures.kind === 'review');
      const table = figures.parts.find(({ kind }) => kind === 'table');
      assert.ok(table?.kind === 'table' && table.title === 'It makes: Levy');
      assert.ok(
        table.rows.some(
          ([label, value]) => label === 'Price' && value === '150.00',
        ),
        J(table),
      );
      // The yes by the form's own key, which the act never sees.
      const done = await desk.as('manager', async (_, view) => {
        const engine = desk.engines.of('sayYes')!;
        const again = await engine.read(
          view,
          row(entity('zibbet'), service!.rowId),
          {},
          { filled: true, search: {} },
        );
        assert.ok(again.kind === 'review');
        return again.run({
          requestKey: randomUUID(),
          proof: null,
          stillAgreed: () => true,
          carry: null,
        });
      });
      assert.ok(done.kind === 'done', J(done));
      const no = await act(
        'manager',
        'sayNo',
        row(entity('outing'), levy!.rowId),
        'Goodwill.',
      );
      assert.ok(no.kind === 'review');
      await desk.as('manager', () =>
        no.run({
          requestKey: randomUUID(),
          proof: null,
          stillAgreed: () => true,
          carry: null,
        }),
      );
      await desk.work();
      assert.equal(await at.moves(zibbet), 1);
      assert.equal(await at.levies(outing), 0);
      assert.equal(
        (await rows('manager', WORKFLOW_OPEN_SOURCE, entity('outing'), outing))
          .length,
        0,
      );
      const story = await rows(
        'manager',
        WORKFLOW_RUNS_SOURCE,
        entity('outing'),
        outing,
      );
      assert.deepEqual(
        story.map(({ values }) => [
          values[WORKFLOW_COLUMN.what],
          values[WORKFLOW_COLUMN.stands],
        ]),
        [
          ['It read Outing.', WORKFLOW_STANDS.done],
          [
            `It proposed “Needs service” on Zibbet. It says: ${SAYS}`,
            WORKFLOW_STANDS.done,
          ],
          [
            `It proposed “Raise levy” on Outing. It says: ${SAYS} Reason: Goodwill.`,
            WORKFLOW_STANDS.declined,
          ],
          [
            'It waited, and first came an answer to “Needs service”.',
            WORKFLOW_STANDS.done,
          ],
        ],
      );
    },
  );

  await t.test(
    'a technician who may not see outings is told that, and no more',
    async () => {
      const { outing, zibbet } = await at.back('Hidden hours', '260');
      const id = (await at.open(zibbet))[0]!.proposalId;
      const technician = await desk.person('technician', [
        ['zibbet', 'read'],
        ['zibbet', 'action_needs_service'],
      ]);
      const told = await technician((answers, view) =>
        answers.open(view, { record: zibbet }),
      );
      // The words rest on the hours of the outing.
      assert.deepEqual(
        told.rows.map(({ act: name, says }) => [name, says]),
        [[NEEDS_SERVICE, null]],
      );
      assert.equal(
        (await technician((answers, view) => answers.read(view, id)))?.status,
        'withheld',
      );
      assert.equal(
        (
          await technician((answers, view) =>
            answers.yes(view, id, 'a'.repeat(64)),
          )
        )?.status,
        'withheld',
      );
      assert.equal(
        (
          await technician((answers, view) =>
            answers.open(view, { record: outing }),
          )
        ).rows.length,
        0,
      );
      assert.equal(
        (
          await technician((answers, view) =>
            answers.runs(view, { record: outing }),
          )
        ).runs.length,
        0,
      );
      // Whoever may only look at zibbets is told of no proposal at all.
      const visitor = await desk.person('visitor', [['zibbet', 'read']]);
      assert.equal(
        (await visitor((answers, view) => answers.open(view))).rows.length,
        0,
      );
      assert.equal(
        await visitor((answers, view) => answers.read(view, id)),
        null,
      );
      assert.equal(
        await visitor((answers, view) => answers.no(view, id, '')),
        null,
      );
      assert.equal(await at.moves(zibbet), 0);
    },
  );

  await t.test('the worker passes by a run that a person holds', async () => {
    const { outing } = await at.back('Meanwhile', '260');
    const [levy] = await at.open(outing);
    const review = await read(desk, levy!.proposalId);
    assert.ok(review?.status === 'review');
    const digest = (
      await desk.pool.query<{ d: string }>(
        'SELECT plan_digest AS d FROM platform.workflow_proposals WHERE proposal_id=$1',
        [levy!.proposalId],
      )
    ).rows[0]!.d;
    // The worker passes by while a person holds the run: it does not wait.
    await desk
      .asDatabase('manager', async (client) => {
        await client.query(
          'SELECT * FROM platform.workflow_take_proposal($1,$2)',
          [levy!.proposalId, digest],
        );
        desk.later(4 * DAY);
        const before = performance.now();
        await desk.execution.tick(desk.scope);
        assert.ok(performance.now() - before < 5_000, 'the worker waited');
        throw new Error('given up');
      })
      .catch((error: Error) => assert.equal(error.message, 'given up'));
    await desk.work();
    assert.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
  });

  await t.test(
    'hours put right while the yes is under way: nothing is done',
    async () => {
      const { outing, zibbet } = await at.back('In between', '260');
      const [service] = await at.open(zibbet);
      const review = await read(desk, service!.proposalId);
      assert.ok(review?.status === 'review');
      const table = await desk.as(
        'manager',
        async (_, view) =>
          (await storageOf(desk.runtimePool, view)).entities.find(
            ({ entityId }) => entityId === entity('zibbet'),
          )!.physicalTableName,
      );
      const holder = await desk.pool.connect();
      try {
        // The act may read the zibbet, and waits to write it.
        await holder.query('BEGIN');
        await holder.query(
          `LOCK TABLE north_star_module.${holder.escapeIdentifier(table)} IN SHARE MODE`,
        );
        const said = desk.as('manager', (answers, view) =>
          answers.yes(view, service!.proposalId, review.digest),
        );
        for (let turn = 0; ; turn += 1) {
          const { rows } = await desk.pool.query(
            "SELECT 1 FROM pg_locks WHERE NOT granted AND relation=('north_star_module.'||quote_ident($1))::regclass",
            [table],
          );
          if (rows.length) break;
          assert.ok(turn < 100, 'the act never came to its write');
          await delay(50);
        }
        await desk.world.invoke('custom_outing_update', {
          recordId: outing,
          expectedRevision: 2,
          patch: { [field('outing_hours_used')]: '206' },
        });
        await holder.query('COMMIT');
        assert.equal((await said)?.status, 'changed');
      } finally {
        holder.release();
      }
      assert.equal(await at.moves(zibbet), 0);
      const again = await read(desk, service!.proposalId);
      assert.ok(again?.status === 'review');
      assert.deepEqual(
        again.moved.map(({ changes }) => changes.map(({ becomes }) => becomes)),
        [['206.00']],
      );
    },
  );

  await t.test(
    'what a workflow does itself after a yes stands in the same list',
    async () => {
      const make = async (name: string) =>
        (await desk.world.create('custom_quillon', { name })).recordId;
      const [agreed, refused] = [await make('Agreed'), await make('Refused')];
      await desk.work();
      const askedOn = async (record: string) =>
        (await desk.approver((answers, view) => answers.open(view, { record })))
          .rows;
      const [one] = await askedOn(agreed);
      assert.deepEqual(
        [one?.act, one?.says, one?.asked, one?.record.recordId],
        [PROBE, 'Every new quillon is probed.', true, agreed],
      );
      // Whoever may not decide is told of nothing.
      const visitor = await desk.person('quillon-visitor', [
        ['quillon', 'read'],
      ]);
      assert.equal(
        (
          await visitor((answers, view) =>
            answers.open(view, { record: agreed }),
          )
        ).rows.length,
        0,
      );
      assert.equal(
        await visitor((answers, view) =>
          answers.yes(view, one!.proposalId, 'a'.repeat(64)),
        ),
        null,
      );
      const review = await desk.approver((answers, view) =>
        answers.read(view, one!.proposalId),
      );
      assert.ok(review?.status === 'review', J(review));
      assert.deepEqual(
        review.does.makes.map(({ recordTypeId, values }) => [
          recordTypeId,
          values[field('probe_reading')],
        ]),
        [[entity('probe'), '7.5']],
      );
      const yesTo = (digest: string) =>
        desk.approver((answers, view) =>
          answers.yes(view, one!.proposalId, digest),
        );
      assert.equal((await yesTo('a'.repeat(64)))?.status, 'changed');
      const said = await yesTo(review.digest);
      assert.ok(
        said?.status === 'answered' && said.answer === 'agreed',
        J(said),
      );
      // A lost answer: the same press finds it answered.
      const again = await yesTo(review.digest);
      assert.ok(again?.status === 'answered' && !('now' in again), J(again));
      const [other] = await askedOn(refused);
      const no = await desk.approver((answers, view) =>
        answers.no(view, other!.proposalId, ''),
      );
      assert.ok(no?.status === 'answered' && no.answer === 'declined', J(no));
      await desk.work();
      const probes = async () =>
        (
          await desk.pool.query(
            `SELECT 1 FROM platform.trust_business_change_documents
            WHERE tenant_id=$1 AND record_type=$2 AND record_id=ANY($3::text[]) AND revision=1`,
            [desk.tenantId, entity('probe'), [agreed, refused]],
          )
        ).rows.length;
      assert.equal(await probes(), 1);
      const story = await desk.approver((answers, view) =>
        answers.runs(view, { record: refused }),
      );
      assert.deepEqual(
        story.runs.map(({ steps }) =>
          steps.map(({ kind, answer }) => [kind, answer]),
        ),
        [[['requestApproval', 'declined']]],
      );
      const waiting = await desk.approver((answers, view) =>
        answers.waiting(view),
      );
      assert.deepEqual(waiting, []);
    },
  );
}

/** What a change of the design does to a run that waits. */
export async function designScenarios(t: TestContext, desk: FlowDesk) {
  const at = trade(desk);
  const { rows } = pagesOf(desk);

  await t.test(
    'a changed design stops what waits, says so, and the old one lets it go on',
    async () => {
      const { outing, zibbet } = await at.back('Every Friday', '260');
      const [service] = await at.open(zibbet);
      const [levy] = await at.open(outing);
      await yes(desk, service!.proposalId);
      const review = await read(desk, levy!.proposalId);
      assert.ok(review?.status === 'review');
      await desk.automate(promiseWhenWeighed());
      await desk.work();
      assert.equal((await desk.runs(outing))[0]?.status, 'SUSPENDED');
      const late = await desk.as('manager', (answers, view) =>
        answers.yes(view, levy!.proposalId, review.digest),
      );
      assert.ok(
        late?.status === 'answered' && late.answer === 'lapsed',
        J(late),
      );
      const story = await rows(
        'manager',
        WORKFLOW_RUNS_SOURCE,
        entity('outing'),
        outing,
      );
      assert.deepEqual(
        story.at(-1)!.values[WORKFLOW_COLUMN.stands],
        WORKFLOW_STANDS.suspended,
      );
      assert.match(
        String(story.at(-1)!.values[WORKFLOW_COLUMN.what]),
        /design changed/u,
      );
      // Not live again: nothing can let it go on.
      const [run] = await desk.runs(outing);
      assert.equal(
        await desk.asApprover((client) =>
          client.query('SELECT platform.workflow_try_again($1) AS ok', [
            run!.run_id,
          ]),
        ),
        false,
      );
      assert.equal((await desk.service.rollback()).status, 'rolledBack');
      assert.equal(
        await desk.asApprover((client) =>
          client.query('SELECT platform.workflow_try_again($1) AS ok', [
            run!.run_id,
          ]),
        ),
        true,
      );
      await desk.work();
      // The very same proposal is open again; the done move is never asked twice.
      const [again] = await at.open(outing);
      assert.equal(again?.proposalId, levy!.proposalId);
      assert.equal((await at.open(zibbet)).length, 0);
      const said = await yes(desk, again.proposalId);
      assert.ok(said?.status === 'answered' && said.answer === 'done', J(said));
      await desk.work();
      assert.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
      assert.equal(await at.moves(zibbet), 1);
      assert.equal(await at.levies(outing), 1);
      assert.equal(RAISE, levy!.act);
    },
  );

  await t.test(
    'it waits until a record is saved, and an edit is proposed',
    async () => {
      await desk.automate(promiseWhenWeighed());
      const make = async (name: string) =>
        (await desk.world.create('custom_quillon', { name })).recordId;
      const [weighed, left] = [await make('Weighed'), await make('Left')];
      await desk.work();
      assert.equal(
        (await desk.runs(weighed, 'promise-when-weighed'))[0]?.status,
        'WAITING',
      );
      await desk.world.invoke('custom_quillon_update', {
        recordId: weighed,
        expectedRevision: 1,
        patch: { [field('quillon_weight')]: '12.5' },
      });
      await desk.work();
      const [day] = await at.open(weighed);
      assert.equal(day?.act, UPDATE);
      assert.equal((await at.open(left)).length, 0);
      const seen = await read(desk, day.proposalId);
      assert.ok(seen?.status === 'review', J(seen));
      assert.deepEqual(
        seen.does.changes.map(({ fieldId, becomes }) => [fieldId, becomes]),
        [[PROMISED, '2027-01-04']],
      );
      // What it read of the engine is told by its name, never with a value.
      const [run] = (
        await desk.as('manager', (answers, view) =>
          answers.runs(view, { record: weighed }),
        )
      ).runs.filter(({ workflowId }) => workflowId === 'promise-when-weighed');
      assert.deepEqual(
        run!.steps.map(({ kind, id }) => [kind, id]).slice(1, 3),
        [
          ['query', STEP_DUE_SOURCE],
          ['query', LATE],
        ],
      );
      // The robot and its approver may read quillons, so the engine told them.
      await yes(desk, day.proposalId);
      await desk.work();
      assert.equal(
        (await desk.runs(weighed, 'promise-when-weighed'))[0]?.status,
        'COMPLETED',
      );
      assert.equal(
        (await desk.world.read('custom_quillon', weighed)).values[PROMISED],
        '2027-01-04',
      );
      desk.later(10 * DAY + 1_000);
      await desk.work();
      assert.equal(
        (await desk.runs(left, 'promise-when-weighed'))[0]?.status,
        'COMPLETED',
      );
    },
  );
}
