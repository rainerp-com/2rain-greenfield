/**
 * CODE-FLOW-1: what happens to a proposal, one part for each way it can go.
 * `workflow-proposals.test.ts` runs them on one database.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import type { FlowOutcome } from '../../packages/postgres-provider/src/workflow-answers.js';
import type { FlowDesk } from './workflow-flow-desk.js';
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
import { entity, field, state } from './workflow-flow-world.js';

/** AI-WARNS-1: who sends a zibbet to service is told when it got another name. */
export const renamedZibbet = () => ({
  kind: 'guardMove',
  entity: entity('zibbet'),
  action: 'Needs service',
  requires: { kind: 'unchangedFor', field: 'Name', days: 7 },
  otherwise: 'warn',
});

export async function proposalScenarios(t: TestContext, desk: FlowDesk) {
  const at = trade(desk);
  const { pool, tenantId } = desk;

  await t.test('260 hours: yes to the move, no to the levy', async () => {
    const { outing, zibbet } = await at.back('First', '260');
    const [service] = await at.open(zibbet);
    const [levy] = await at.open(outing);
    assert.equal(service?.act, NEEDS_SERVICE);
    assert.equal(service.says, SAYS);
    assert.equal(levy?.act, RAISE);
    // Nothing is done by the workflow itself.
    assert.equal(await at.moves(zibbet), 0);
    assert.equal(await at.levies(outing), 0);

    const move = await read(desk, service.proposalId);
    assert.ok(move?.status === 'review', J(move));
    assert.deepEqual(
      move.does.changes.map(({ was, becomes }) => [was, becomes]),
      [[state('zibbet_ready'), state('zibbet_in_service')]],
    );
    const charge = await read(desk, levy.proposalId);
    assert.ok(charge?.status === 'review', J(charge));
    assert.equal(charge.does.makes.length, 1);
    const made = charge.does.makes[0]!.values;
    assert.equal(made[field('levy_quantity')], '1.00');
    assert.equal(made[field('levy_price')], '150.00');
    // Which record the new one is linked to is told by name (DOOR-2).
    const [link] = Object.entries(charge.does.makes[0]!.links!).find(
      ([, id]) => id === outing,
    )!;
    assert.match(charge.does.names![link]![outing]!.label!, /First/u);
    // Reading did nothing.
    assert.equal(await at.levies(outing), 0);

    const said = await yes(desk, service.proposalId);
    assert.ok(said?.status === 'answered' && 'now' in said, J(said));
    assert.equal(said.answer, 'done');
    const no = await desk.as('manager', (answers, view) =>
      answers.no(view, levy.proposalId, 'Goodwill.'),
    );
    assert.ok(no?.status === 'answered' && no.answer === 'declined', J(no));
    await desk.work();

    assert.equal(await at.moves(zibbet), 1);
    assert.equal(await at.levies(outing), 0);
    const [run] = await desk.runs(outing);
    assert.equal(run?.status, 'COMPLETED');
    const told = run.journal.at(-1)!.result as {
      tickets: { ticket: number; answer: string }[];
    };
    assert.deepEqual(
      told.tickets.map(({ ticket, answer }) => [ticket, answer]),
      [
        [1, 'done'],
        [2, 'declined'],
      ],
    );
  });

  await t.test(
    'AI-WARNS-1: a yes to a workflow reads the warning of the act first',
    async () => {
      const { zibbet } = await at.back('Renamed', '260');
      const [service] = await at.open(zibbet);
      const calm = await read(desk, service!.proposalId);
      assert.ok(calm?.status === 'review', J(calm));
      assert.equal(calm.does.warnings, undefined);
      await desk.world.invoke('custom_zibbet_update', {
        recordId: zibbet,
        expectedRevision: 1,
        patch: { [field('zibbet_name')]: 'Another zibbet' },
      });
      const late = await desk.as('manager', (answers, view) =>
        answers.yes(view, service!.proposalId, calm.digest),
      );
      assert.equal(late?.status, 'changed', J(late));
      const warned = await read(desk, service!.proposalId);
      assert.ok(warned?.status === 'review', J(warned));
      assert.match(
        warned.does.warnings?.join(' ') ?? 'AI-WARNS-1: no warning was shown',
        /“Name” of .* was changed on/u,
      );
      const said = await yes(desk, service!.proposalId);
      assert.ok(said?.status === 'answered', J(said));
      assert.equal(await at.moves(zibbet), 1);
    },
  );

  await t.test('250 hours: nothing is proposed', async () => {
    const { outing, zibbet } = await at.back('Quiet', '250');
    assert.equal((await at.open(zibbet)).length, 0);
    assert.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
  });

  await t.test('a lost answer and two people at once: once each', async () => {
    const { outing, zibbet } = await at.back('Lost', '260');
    const [levy] = await at.open(outing);
    const review = await read(desk, levy!.proposalId);
    assert.ok(review?.status === 'review');
    const press = (actor: 'manager' | 'buyer'): Promise<FlowOutcome | null> =>
      desk.as(actor, (answers, view) =>
        answers.yes(view, levy!.proposalId, review.digest),
      );
    // The act was written, and its answer never reached the person.
    await press('manager');
    assert.equal(await at.levies(outing), 1);
    for (const actor of ['manager', 'buyer'] as const) {
      const again = await press(actor);
      assert.ok(again?.status === 'answered', J(again));
      assert.equal(again.answer, 'done');
      assert.equal('now' in again, false);
      assert.ok(again.made, 'it says what was made');
    }
    assert.equal(await at.levies(outing), 1);
    const [service] = await at.open(zibbet);
    const [one, two] = await Promise.all(
      (['manager', 'buyer'] as const).map((actor) =>
        read(desk, service!.proposalId, actor),
      ),
    );
    assert.ok(one?.status === 'review' && two?.status === 'review');
    const both = await Promise.all([
      desk.as('manager', (answers, view) =>
        answers.yes(view, service!.proposalId, one.digest),
      ),
      desk.as('buyer', (answers, view) =>
        answers.yes(view, service!.proposalId, two.digest),
      ),
    ]);
    assert.deepEqual(
      both.map((said) => said?.status),
      ['answered', 'answered'],
      J(both),
    );
    assert.equal(both.filter((said) => said && 'now' in said).length, 1);
    assert.equal(await at.moves(zibbet), 1);
    await desk.work();
    assert.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
  });

  await t.test('a yes on day two is told as a yes on day four', async () => {
    const { outing } = await at.back('Late worker', '260');
    const [levy] = await at.open(outing);
    await yes(desk, levy!.proposalId);
    desk.later(4 * DAY);
    await desk.work();
    const [run] = await desk.runs(outing);
    const first = run!.journal.find(({ call }) => call.kind === 'waitFor')!
      .result as { branch: number; tickets: { answer: string }[] };
    assert.equal(first.branch, 2);
    assert.deepEqual(
      first.tickets.map(({ answer }) => answer),
      ['open', 'done'],
    );
    assert.equal(await at.levies(outing), 1);
  });

  await t.test('nobody answers for three days: taken back', async () => {
    const { outing } = await at.back('Nobody', '260');
    const [levy] = await at.open(outing);
    const review = await read(desk, levy!.proposalId);
    assert.ok(review?.status === 'review');
    desk.later(3 * DAY + 1_000);
    await desk.work();
    assert.equal((await desk.runs(outing))[0]?.status, 'COMPLETED');
    const late = await desk.as('manager', (answers, view) =>
      answers.yes(view, levy!.proposalId, review.digest),
    );
    assert.ok(
      late?.status === 'answered' && late.answer === 'withdrawn',
      J(late),
    );
    assert.equal(await at.levies(outing), 0);
  });

  await t.test(
    'the hours were put right: said first, old yes refused',
    async () => {
      const { outing } = await at.back('Put right', '260');
      const [levy] = await at.open(outing);
      const before = await read(desk, levy!.proposalId);
      assert.ok(before?.status === 'review' && before.moved.length === 0);
      await desk.world.invoke('custom_outing_update', {
        recordId: outing,
        expectedRevision: (await desk.world.read('custom_outing', outing))
          .revision,
        patch: { [field('outing_hours_used')]: '206' },
      });
      const old = await desk.as('manager', (answers, view) =>
        answers.yes(view, levy!.proposalId, before.digest),
      );
      assert.equal(old?.status, 'changed', J(old));
      assert.equal(await at.levies(outing), 0);
      const now = await read(desk, levy!.proposalId);
      assert.ok(now?.status === 'review');
      assert.deepEqual(
        now.moved.map(({ record, changes }) => [
          record.recordId,
          changes.map(({ fieldId, was, becomes }) => [fieldId, was, becomes]),
        ]),
        [[outing, [[field('outing_hours_used'), '260.00', '206.00']]]],
      );
      await desk.as('manager', (answers, view) =>
        answers.no(view, levy!.proposalId, 'The hours were wrong.'),
      );
    },
  );

  await t.test('the act refuses in its own words, and stays open', async () => {
    const { zibbet } = await at.back('Moved by hand', '260');
    const [service] = await at.open(zibbet);
    const review = await read(desk, service!.proposalId);
    assert.ok(review?.status === 'review');
    await desk.world.invoke('custom_zibbet_action_needs_service', {
      recordId: zibbet,
      expectedRevision: 1,
    });
    assert.equal((await read(desk, service!.proposalId))?.status, 'refused');
    const said = await desk.as('manager', (answers, view) =>
      answers.yes(view, service!.proposalId, review.digest),
    );
    assert.equal(said?.status, 'refused', J(said));
    assert.equal(await at.moves(zibbet), 1);
    assert.equal((await at.open(zibbet)).length, 1);
  });

  await t.test(
    'stopped: no further step, and what was done stays',
    async () => {
      const { outing, zibbet } = await at.back('Stopped', '260');
      const [service] = await at.open(zibbet);
      const [levy] = await at.open(outing);
      await yes(desk, service!.proposalId);
      const review = await read(desk, levy!.proposalId);
      assert.ok(review?.status === 'review');
      const [run] = await desk.runs(outing);
      // Only who may retry or cancel a run may stop it.
      assert.equal(
        await desk.as('buyer', (answers, view) =>
          answers.stop(view, run!.run_id),
        ),
        false,
      );
      assert.equal(await desk.stopAsApprover(run!.run_id), true);
      const late = await desk.as('manager', (answers, view) =>
        answers.yes(view, levy!.proposalId, review.digest),
      );
      assert.ok(
        late?.status === 'answered' && late.answer === 'lapsed',
        J(late),
      );
      await desk.work();
      assert.equal((await desk.runs(outing))[0]?.status, 'CANCELLED');
      assert.equal(await at.moves(zibbet), 1);
      assert.equal(await at.levies(outing), 0);
    },
  );

  await t.test(
    'the database refuses an empty yes, a robot and the worker',
    async () => {
      const { outing } = await at.back('Forged', '260');
      const [levy] = await at.open(outing);
      const digest = (
        await pool.query<{ d: string }>(
          'SELECT plan_digest AS d FROM platform.workflow_proposals WHERE proposal_id=$1',
          [levy!.proposalId],
        )
      ).rows[0]!.d;
      const take = 'SELECT answer FROM platform.workflow_take_proposal($1,$2)';
      await assert.rejects(
        desk.asDatabase('manager', (client) =>
          client.query(take, [levy!.proposalId, digest]),
        ),
        /workflow\.nothingDone/u,
      );
      const robot = await desk.asDatabase('robot', (client) =>
        client.query<{ answer: string }>(take, [levy!.proposalId, digest]),
      );
      assert.equal(robot.rows[0]!.answer, 'refused');
      // The worker's login cannot answer, nor mark anything done.
      for (const text of [
        `SELECT platform.workflow_take_proposal('${levy!.proposalId}','${digest}')`,
        `SELECT platform.workflow_decline_proposal('${levy!.proposalId}','${digest}','')`,
        `UPDATE platform.workflow_proposals SET status='done'`,
      ])
        await assert.rejects(
          desk.worker.query(text),
          /permission denied/u,
          text,
        );
      assert.equal((await at.open(outing)).length, 1);
    },
  );

  await t.test(
    'a record of another company is never proposed, whatever the worker says',
    async () => {
      const { outing, zibbet } = await at.back('Two companies', '260');
      const [run] = await desk.runs(outing);
      const place = await desk.as('manager', async (_, view) => {
        const { physicalTableName, legalEntity, recordIdentity } = (
          await storageOf(desk.runtimePool, view)
        ).entities.find(
          ({ entityId }) => entityId === entity('zibbet'),
        ) as unknown as {
          physicalTableName: string;
          legalEntity: { column: string };
          recordIdentity: { column: string };
        };
        return {
          table: `north_star_module."${physicalTableName}"`,
          company: `"${legalEntity.column}"`,
          id: `"${recordIdentity.column}"`,
        };
      });
      /** The worker asks, in the run's own name, for an act on this zibbet. */
      const proposed = async (elsewhere: boolean) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role='replica'");
          if (elsewhere)
            await client.query(
              `UPDATE ${place.table} SET ${place.company}=gen_random_uuid() WHERE ${place.id}=$1`,
              [zibbet],
            );
          await client.query(
            "UPDATE platform.workflow_runs SET status='RUNNABLE' WHERE run_id=$1",
            [run!.run_id],
          );
          await client.query(
            `INSERT INTO platform.workflow_journal (tenant_id,environment_id,run_id,cursor,kind,canonical_bytes)
               VALUES ($1,$2,$3,40,'REQUEST',convert_to($4,'UTF8'))`,
            [
              tenantId,
              desk.environmentId,
              run!.run_id,
              J({
                kind: 'propose',
                act: NEEDS_SERVICE,
                input: { recordId: zibbet },
                says: 'Forged.',
              }),
            ],
          );
          await client.query("SET LOCAL session_replication_role='origin'");
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)",
            [tenantId, desk.environmentId],
          );
          await client.query('SET LOCAL ROLE north_star_workflow_worker');
          return (
            await client.query<{ ok: boolean }>(
              "SELECT platform.workflow_open_proposal($1,40,gen_random_uuid(),$2,'[]'::jsonb) AS ok",
              [run!.run_id, entity('zibbet')],
            )
          ).rows[0]!.ok;
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      assert.equal(await proposed(false), true, 'its own company');
      assert.equal(await proposed(true), false, 'another company');
    },
  );
}
