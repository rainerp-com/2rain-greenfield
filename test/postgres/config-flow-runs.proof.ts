/**
 * SAY-FLOW: what a workflow states, run by the shipped worker and answered by
 * people. Where all is there it runs to its end; without each thing it is stated
 * to need it stands still, fails or is refused, as the statement says. By hand.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import {
  checkConfig,
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { ANSWERS_OPEN } from '../../packages/canonical-model/src/config-blocks-flow.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import {
  asksFor,
  comesTo,
  COOL,
  created,
  HEAT_OFF,
  isDue,
  isHot,
  makesAsh,
  notes,
  saved,
  stoves,
  TAKE_AWAY,
  waitsForADay,
} from '../helpers/config-flow-runs.js';
import { entity, field } from '../helpers/config-made-up.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk, type FlowDesk } from '../helpers/workflow-flow-desk.js';
import { flowRelease, type FlowMade } from '../helpers/workflow-flow-world.js';

const DAY = 86_400_000;
const { authored } = flowRelease(stoves());
const setUp = (...all: readonly string[]): CheckInput => ({
  companies: [{ name: 'north', setUp: all }],
});
const ALL = setUp(CALENDAR.id, ANSWERS_OPEN.id);
/** What the check says of these workflows, by its answer and its words. */
const told = (one: FlowMade, input = ALL, design = authored) =>
  checkConfig({ ...design, workflows: [saved(one)] }, input)
    .findings.filter(({ block }) => block === 'workflow run')
    .map(({ answer, story }) => `${answer} ${story}`);
const isFault = (one: FlowMade, words: RegExp, input = ALL) => {
  const all = told(one, input);
  assert.ok(
    all.some((said) => said.startsWith('doesNotHold') && words.test(said)),
    `${one.workflowId}: ${all.join('\n')}`,
  );
};
const noFault = (one: FlowMade) =>
  assert.ok(
    told(one).every((said) => said.startsWith('notKnown')),
    told(one).join('\n'),
  );

type Work = (desk: FlowDesk, tell: (words: string) => void) => Promise<void>;
const world = (name: string, work: Work, must = false) =>
  test(name, { timeout: 500_000 }, (t) =>
    withEphemeralPostgres(
      `flow-runs-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          ...([connection, pool, 'stoves'] as const),
          ['stove', 'ember', 'ash', 'shed'],
          stoves(must),
        );
        try {
          await work(desk, (words) => t.diagnostic(words));
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
  );
const stove = async (desk: FlowDesk, values: Record<string, string> = {}) =>
  (await desk.world.create('custom_stove', { name: 'A stove', ...values }))
    .recordId;
/** How the run of this workflow stands that a record started. */
const stands = async ({ pool }: FlowDesk, workflowId: string, last = 1) =>
  (
    await pool.query<{ status: string; reason: string | null }>(
      'SELECT status, reason FROM platform.workflow_runs WHERE workflow_id=$1 ORDER BY created_at DESC LIMIT $2',
      [workflowId, last],
    )
  ).rows.map(({ status, reason }) => `${status} ${String(reason)}`);
const noCalendar = async ({ pool }: FlowDesk) => {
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

const runs =
  (desk: FlowDesk, tell: (words: string) => void) =>
  async (one: FlowMade, what: string, is: string) => {
    const said = (await stands(desk, one.workflowId))[0] ?? 'no run';
    tell(`${one.workflowId}, ${what}: ${said}`);
    assert.equal(said, is, `${one.workflowId}, ${what}`);
  };
const byItself: Work = async (desk, tell) => {
  const met = runs(desk, tell);
  const [plain, read, ash] = [
    notes('note-it', created),
    notes('note-why', created, true),
    makesAsh(),
  ];
  for (const one of [plain, read, ash]) await desk.automate(one);
  await stove(desk, { why: 'It smokes' });
  await desk.work();
  noFault(plain);
  await met(plain, 'all there', 'COMPLETED null');
  await met(read, 'all there', 'COMPLETED null');
  isFault(ash, /needs a Shed/u);
  await met(
    ...([ash, 'a link that did not start it'] as const),
    'QUARANTINED operation-receipt-link-refused',
  );
  // Saved again, so that a new shed starts it: the ash is tied to that one.
  const byShed = makesAsh(true);
  noFault(byShed);
  await desk.automate(byShed);
  await desk.world.create('custom_shed', { name: 'A shed' });
  await desk.work();
  await met(byShed, 'the link that started it', 'COMPLETED null');
  await stove(desk);
  await desk.work();
  await met(read, 'a must left empty', 'QUARANTINED permanent-guest-failure');
};
/** By a stage, by a value, and by a day. */
const starts: Work = async (desk, tell) => {
  const met = runs(desk, tell);
  const [cold, hot, due] = [
    notes('note-cold', comesTo('cold')),
    notes('note-hot', isHot),
    notes('note-due', isDue),
  ];
  for (const one of [cold, hot, due]) {
    noFault(one);
    await desk.automate(one);
  }
  const one = await stove(desk, { heat: '90' });
  await desk.work();
  await met(cold, 'before that stage', 'no run');
  await met(hot, 'below', 'no run');
  await stove(desk, { heat: '120' });
  const off = await desk.world.invoke('custom_stove_action_heat_off', {
    ...{ recordId: one, expectedRevision: 1 },
  });
  assert.equal(off.outcome, 'succeeded');
  await desk.work();
  await met(cold, 'at that stage', 'COMPLETED null');
  await met(hot, 'above', 'COMPLETED null');
  const day = (ahead: number) =>
    new Date(Date.now() + ahead * DAY).toISOString().slice(0, 10);
  const later = async (ahead: number) => {
    await new PostgresWorkflowConsumer(
      ...([desk.worker, () => new Date(Date.now() + ahead * DAY)] as const),
    ).claim(desk.scope);
    await desk.work();
  };
  // Those without a day start nothing.
  await stove(desk, { due: day(3) });
  await later(0);
  await met(due, 'before the day', 'no run');
  await later(5);
  await met(due, 'on the day', 'COMPLETED null');
  await noCalendar(desk);
  await stove(desk, { due: day(8) });
  await later(0);
  await later(40);
  const many = (await stands(desk, 'note-due', 9)).length;
  tell(`note-due, no calendar: ${String(many - 1)} more`);
  assert.equal(many, 1);
  isFault(due, /never starts/u, setUp(ANSWERS_OPEN.id));
};
/** The review of what is asked of a stove, by somebody. */
type By = (act: Parameters<FlowDesk['as']>[1]) => Promise<unknown>;
/** What becomes of the one thing that this workflow asks of this stove. */
const answer = async (
  desk: FlowDesk,
  { workflowId }: FlowMade,
  record: string,
  by: By = (act) => desk.as('manager', act),
  /** What is filled in beside “Say yes”. */
  given: Record<string, string> = {},
) => {
  const { rows } = (await by((answers, view) =>
    answers.open(view, { record }),
  )) as { rows: { proposalId: string; workflowId: string }[] };
  const one = rows.find((row) => row.workflowId === workflowId);
  if (!one) return 'nothing is told';
  const seen = (await by((answers, view) =>
    answers.read(view, one.proposalId, given),
  )) as { status: string; digest?: string; error?: { code?: string } };
  if (seen.status !== 'review')
    return `${seen.status} ${seen.error?.code ?? ''}`.trim();
  const said = (await by((answers, view) =>
    answers.yes(view, one.proposalId, seen.digest!, given),
  )) as { status: string; answer?: string };
  return `${said.status} ${said.answer ?? ''}`.trim();
};
const asked = async (desk: FlowDesk, one: FlowMade) => {
  await desk.automate(one);
  const id = await stove(desk, { why: 'New' });
  await desk.work();
  return id;
};
const same =
  (tell: (words: string) => void) =>
  (what: string, said: string, is: string) => {
    tell(`${what}: ${said}`);
    assert.equal(said, is, what);
  };
/** What the act asks for is filled in beside the yes. */
const asksForMore =
  (must: boolean): Work =>
  async (desk, tell) => {
    const met = same(tell);
    const cool = asksFor('cool-it', COOL);
    const { authored: design } = flowRelease(stoves(must));
    assert.ok(
      told(cool, ALL, design).every((said) => said.startsWith('notKnown')),
    );
    const beside = [
      ...together({ ...design, workflows: [saved(cool)] }).acts.values(),
    ]
      .filter(({ block }) => block === 'workflow run')
      .flatMap(({ needs }) => needs)
      .filter(({ says }) => /beside “Say yes”/u.test(says));
    assert.equal(beside.length, must ? 1 : 0);
    const id = await asked(desk, cool);
    met(
      `a value that the act asks for is left out, ${must ? 'a must' : 'no must'}`,
      await answer(desk, cool, id),
      must ? `refused ${beside[0]!.refusal!}` : 'answered done',
    );
    if (must) {
      const why = field('stove_why');
      met(
        'and filled in there',
        await answer(desk, cool, id, undefined, { [why]: 'It smokes' }),
        'answered done',
      );
      const { values } = await desk.world.read('custom_stove', id);
      met('and kept', String(values[why]), 'It smokes');
      return;
    }
    const last = await stove(desk, { why: 'New' });
    await desk.work();
    await desk.pool.query(
      "INSERT INTO north_star_internal.staff_store_mode(mode) VALUES('pilot') ON CONFLICT (singleton) DO UPDATE SET mode = 'pilot'",
    );
    isFault(cool, /people do not sign in/u, setUp(CALENDAR.id));
    // Nobody of the demo is let in then; the function that takes a yes is asked.
    const { rows } = await desk.pool.query<{ id: string; digest: string }>(
      `SELECT proposal_id::text AS id, plan_digest AS digest FROM platform.workflow_proposals
        WHERE record_id=$1 AND status='open'`,
      [last],
    );
    const taken = await desk.asDatabase('manager', (client) =>
      client.query<{ answer: string }>(
        'SELECT answer FROM platform.workflow_take_proposal($1,$2)',
        [rows[0]!.id, rows[0]!.digest],
      ),
    );
    met('where people sign in', String(taken.rows[0]?.answer), 'closed');
  };
/** Who may answer, and a wait for a day. */
const who: Work = async (desk, tell) => {
  const met = same(tell);
  const off = asksFor('heat-off', HEAT_OFF, { read: true });
  noFault(off);
  const first = await asked(desk, off);
  const act = ['stove', 'action_heat_off'] as const;
  const read = ['stove', 'read'] as const;
  const people = [
    ['may not do it', [read], 'nothing is told'],
    ['may not read it', [act], 'nothing is told'],
    ['may do both', [act, read], 'answered done'],
  ] as const;
  for (const [what, rights, is] of people)
    met(
      `by whoever ${what}`,
      await answer(desk, off, first, await desk.person(what, rights)),
      is,
    );
  await desk.work();
  met('the run', (await stands(desk, 'heat-off')).join(), 'COMPLETED null');
  await asked(desk, waitsForADay());
  const waits = async () => (await stands(desk, 'wait-a-day')).join();
  met('waits for a day', await waits(), 'COMPLETED null');
};
/** An approval that came later: what proposes that act rests. */
const restsLater: Work = async (desk, tell) => {
  const met = same(tell);
  const away = asksFor('take-away', TAKE_AWAY);
  noFault(away);
  await asked(desk, away);
  const many = async () => (await stands(desk, 'take-away', 99)).length;
  met('as it was saved', `${String(await many())} run`, '1 run');
  const needsYes = {
    ...{ kind: 'requireApproval', entity: entity('stove') },
    action: 'Take away',
  };
  await desk.publish(needsYes);
  await stove(desk);
  await desk.work();
  met(
    'an act that needs a yes of its own now',
    `${String(await many())} run`,
    '1 run',
  );
  const { authored: later } = flowRelease([...stoves(), needsYes]);
  assert.ok(
    told(away, ALL, later).some((said) =>
      /^doesNotHold .*needs an approval of its own/u.test(said),
    ),
  );
};
const stopsThere: Work = async (desk, tell) => {
  const met = same(tell);
  await noCalendar(desk);
  await asked(desk, waitsForADay());
  desk.later(400 * DAY);
  await desk.work();
  met(
    'waits for a day, without a calendar',
    (await stands(desk, 'wait-a-day')).join(),
    'SUSPENDED WAITS_FOR_DAY_NO_CALENDAR',
  );
};
void describe('workflows', { concurrency: 4 }, () => {
  world('What it does by itself', byItself);
  world('What starts it', starts);
  world('What its act asks for', asksForMore(true), true);
  world('What its act asks for, no must', asksForMore(false));
  world('Who may say yes', who);
  world('It rests', restsLater);
  world('No calendar', stopsThere);
});
