// postgres-suite: postgres-785 (estimate 150 s)
/**
 * PICK-2: what a workflow asks a person for, the yes to it, and a wait for a day, as
 * choices, against the worker and the page of today: pairs of kettles that say the
 * same, one run by the shipped worker and answered on its page, the other by the
 * choices, and all that stands afterwards is the same. Made-up kettles.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  assertActPress,
  checkAct,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import { flowPast } from '../../packages/canonical-model/src/workflow-flow.js';
import {
  ASKS,
  chosenForAsking,
  chosenForYes,
  WAITS_FOR_A_DAY,
  yesTo,
  type Given,
} from '../../packages/postgres-provider/src/workflow-act-behavior.js';
import { workflowProposalId } from '../../packages/postgres-provider/src/workflow-execution.js';
import { saved } from '../helpers/config-flow-runs.js';
import { outcomeOf, seeded } from '../helpers/ledger-behavior-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  asTheKettleSays,
  DESCALE,
  FLOW,
  HEAT_OFF,
  kettleDesk,
  kettles,
  noCall,
  NOTE,
  REST,
  WHY,
  withoutCompletedRetryPairs,
  type Kettle,
  type KettleDesk,
  type Step,
} from '../helpers/workflow-act-world.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';

const DAY = 86_400_000;
const SAYS = 'It sings too loud.';
const ask = (act: string, of?: string, says = SAYS): Step => ({
  ...{ act, says },
  ...(of !== undefined && { of }),
});
const ticket = (at: number) => [{ ticket: at }];
const design = {
  ...flowRelease(kettles()).authored,
  workflows: [saved(asTheKettleSays())],
};
const contractOf = (act: string) => yesTo(design, FLOW, act)!;

const withKettles = (
  name: string,
  work: (w: KettleDesk, both: ReturnType<typeof bothOf>) => Promise<void>,
) =>
  withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const w = await kettleDesk(connection, pool);
      try {
        await work(w, bothOf(w));
      } finally {
        await w.desk.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
/** What came of a yes: what it says itself, or the code it was refused by. */
const cameOf = async (yes: Promise<string | null>): Promise<string> => {
  let said = '';
  const came = await outcomeOf(
    yes.then((one) => {
      said = one ?? 'nothing is told';
    }),
  );
  return said || came;
};
/** The same done with two kettles that stand alike, and the same is left. */
const bothOf =
  (w: KettleDesk) =>
  async <T>(
    said: string,
    planOf: (record: string) => readonly Step[],
    act: (kettle: Kettle) => Promise<T>,
  ): Promise<readonly [today: T, choices: T, Kettle, Kettle]> => {
    const [one, other] = await w.pair(planOf);
    const today = await act(one);
    const choices = await act(other);
    assert.deepEqual(choices, today, said);
    assert.deepEqual(await w.stands(other), await w.stands(one), said);
    return [today, choices, one, other];
  };

test('only complete, ordered isolate retry telemetry is immaterial to workflow equality', () => {
  const control = (reason: string, fence = '8', cursor = 0) => ({
    cursor,
    kind: 'CONTROL',
    said: { fence, reason },
  });
  const cpu = control('attempt-1-cpu-limit');
  const watchdog = control('attempt-1-host-watchdog');
  const completed = control('attempt-2-completed');
  const terminal = control('attempt-2-cpu-limit');
  const status = {
    ...control('WAITING'),
    said: { fence: '8', reason: 'WAITING', operator: null },
  };
  const request = { ...cpu, kind: 'REQUEST' };
  const result = { ...completed, kind: 'RESULT' };
  const effects = [status, request, result];
  for (const first of [cpu, watchdog])
    assert.deepEqual(
      withoutCompletedRetryPairs([first, completed, ...effects]),
      effects,
      'a successful host retry changes no business journal row',
    );
  for (const [label, rows] of [
    ['unmatched first', [cpu]],
    ['unmatched second', [completed]],
    ['wrong order', [completed, cpu]],
    ['wrong fence', [cpu, control('attempt-2-completed', '9')]],
    ['wrong cursor', [cpu, control('attempt-2-completed', '8', 1)]],
    ['duplicate', [cpu, completed, completed]],
    ['failed retry', [cpu, terminal]],
    ['unexpected telemetry', [cpu, completed, control('attempt-3-completed')]],
    ['nonadjacent', [cpu, status, completed]],
    [
      'extra evidence',
      [cpu, { ...completed, said: { ...completed.said, operator: 'someone' } }],
    ],
    ['business rows', effects],
  ] as const)
    assert.deepEqual(withoutCompletedRetryPairs(rows), rows, label);
});

test('what a workflow asks, its yes and a wait for a day, as they are described', () => {
  assert.deepEqual(checkAct(ASKS).faults, []);
  // Two places where nobody can go on today, each told by its value: a company
  // without a calendar, and one where people sign in.
  const told = (contract: Parameters<typeof checkAct>[0]) =>
    checkAct(contract).faults.map(({ fault, value, smallest }) => [
      ...[fault, value, smallest],
    ]);
  assert.deepEqual(told(WAITS_FOR_A_DAY), [
    ['hidden must', 'today', { businessCalendar: 'no', beside: 'no' }],
  ]);
  for (const act of [DESCALE, REST, HEAT_OFF])
    assert.deepEqual(told(contractOf(act)), [
      ['hidden must', 'workflowAnswersOpen', { programs: 'closed' }],
    ]);
  // Whoever says yes does the act, and may read all that it rests on.
  assert.deepEqual(
    contractOf(HEAT_OFF).rights!.map(({ permissionId, to }) => [
      ...[permissionId.split('custom_').at(-1), to],
    ]),
    [
      ['kettle_action_heat_off', 'press'],
      ['kettle_read', 'read'],
      ['shed_read', 'read'],
    ],
  );
  assert.equal(yesTo(design, FLOW, 'northstar.app:operation.none'), null);
  assert.equal(yesTo(design, 'another', REST), null);
  // One that moves other records too has a review of its own.
  const steps = JSON.parse(JSON.stringify(design)) as {
    stateMachines: { transitions: Record<string, unknown>[] }[];
  };
  for (const { transitions } of steps.stateMachines)
    for (const one of transitions)
      if (String(one.transitionId).includes('kettle'))
        one.linkedSteps = [{ operationKind: 'action' }];
  assert.equal(yesTo(steps, FLOW, HEAT_OFF), null);
});

test(
  'a workflow asks for an act by choices as the worker of today',
  { timeout: 500_000 },
  (t) =>
    withKettles('kettles-ask', async (w, both) => {
      let ways = 0;
      /** What came of the last thing that is asked, and that it is said so. */
      const asks = async (
        said: string,
        planOf: (record: string) => readonly Step[],
        missing: 'record' | 'says' | null,
        between?: (kettle: Kettle) => Promise<void>,
      ) => {
        ways += 1;
        const [came, , kettle] = await both(said, planOf, async (one) => {
          if (between) {
            await w.work(one, one.plan.length);
            await between(one);
          }
          await w.work(one);
          const { run, journal, asked } = await w.stands(one);
          const controls = journal.filter((row) => row.includes(' CONTROL '));
          return {
            stopped: String(run[0]!.reason).split(':')[0]!,
            notPossible: controls.filter((row) =>
              row.includes('proposal-not-possible'),
            ).length,
            asked: asked.length,
          };
        });
        const last = kettle.plan.findLastIndex((step) => 'act' in step);
        const call = kettle.plan[last] as Extract<Step, { act: string }>;
        const finished = (await w.journalOf(kettle)).filter(
          ({ cursor }) => cursor <= last,
        );
        const past = flowPast(
          finished
            .filter(({ kind }) => kind === 'REQUEST')
            .map(({ cursor, said: asked }) => ({
              call: asked,
              result: finished.find(
                (row) => row.cursor === cursor && row.kind === 'RESULT',
              )!.said,
            })),
        );
        const input = { recordId: call.of ?? kettle.record };
        const { chosen, same } = chosenForAsking(
          { kind: 'propose', act: call.act, says: call.says, input },
          past,
        );
        await assertActPress(
          ASKS,
          chosen,
          {
            says: call.says.trim(),
            record:
              missing === 'record' || same !== null
                ? undefined
                : input.recordId,
          },
          missing && {
            value: missing,
            code: missing === 'says' ? came.stopped : 'proposal-not-possible',
          },
          { theNextTicket: () => last + 1, theOneThatIsOpen: () => same },
        );
        assert.equal(came.notPossible, missing === 'record' ? 1 : 0, said);
        return { ...came, chosen };
      };
      for (const act of [DESCALE, REST, HEAT_OFF]) {
        const came = await asks(act, () => [ask(act), ticket(1)], null);
        assert.equal(came.asked, 1);
      }
      const nowhere = randomUUID();
      const gone = await w.desk.world.create('custom_kettle', {
        ...{ name: 'An old kettle', why: 'Old', plan: '[]' },
      });
      await w.change('kettle', 'archive', gone.recordId);
      for (const of of [nowhere, gone.recordId])
        assert.equal(
          (await asks(`of ${of}`, () => [ask(REST, of), ticket(1)], 'record'))
            .asked,
          0,
        );
      assert.equal(
        (await asks('no words', () => [ask(REST, undefined, '  ')], 'says'))
          .stopped,
        'permanent-guest-failure',
      );
      const again = (act: string, words: string) => () => [
        ask(HEAT_OFF),
        ask(act, undefined, words),
        ticket(1),
      ];
      const twice = await asks('the same', again(HEAT_OFF, 'Again.'), null);
      assert.deepEqual([twice.asked, twice.chosen], [1, { asked: 'yes' }]);
      const other = await asks('another act', again(REST, SAYS), null);
      assert.deepEqual([other.asked, other.chosen], [2, { asked: 'no' }]);
      // Its record is put away in between: what is open is given all the same.
      const away = await asks(
        'the same of a record that is gone',
        () => [
          ask(HEAT_OFF),
          ticket(1).concat([{ milliseconds: 0 }] as never),
          ask(HEAT_OFF),
        ],
        null,
        async ({ record }) => w.change('kettle', 'archive', record),
      );
      assert.deepEqual(away.chosen, { asked: 'yes' });
      // Once it was answered it is another question.
      const answered = await asks(
        'the same after a no',
        () => [ask(HEAT_OFF), ticket(1), ask(HEAT_OFF), ticket(3)],
        null,
        async (one) => {
          await w.answers(one, 1).no();
        },
      );
      assert.deepEqual([answered.asked, answered.chosen], [2, { asked: 'no' }]);
      t.diagnostic(`${String(ways)} ways a workflow asks`);
    }),
);

test(
  'a yes to what a workflow asks is given by choices as on its page',
  { timeout: 500_000 },
  (t) =>
    withKettles('kettles-yes', async (w, both) => {
      let ways = 0;
      interface Press {
        readonly given?: Given;
        readonly plan?: () => readonly Step[];
        readonly at?: number;
        readonly person?: Parameters<KettleDesk['answers']>[2];
        /** Before it is read, and between that and the yes. */
        readonly before?: (kettle: Kettle) => Promise<unknown>;
        readonly between?: (kettle: Kettle) => Promise<unknown>;
      }
      /** `missing`: the value for which it is refused, or “the act” where that
       * refuses by itself. */
      const press = async (
        said: string,
        act: string,
        missing: string | null,
        code: string,
        { given = {}, plan, at = 1, person, before, between }: Press = {},
      ) => {
        ways += 1;
        const contract = contractOf(act);
        const [came] = await both(
          said,
          plan ?? (() => [ask(act), ticket(1)]),
          async (one) => {
            await w.work(one);
            await before?.(one);
            const who = w.answers(one, at, person);
            const digest = await who.digest(given);
            await between?.(one);
            const found = await chosenForYes(
              ...([who.doors, who.proposal, digest, given] as const),
            );
            const came = await cameOf(who.yes(contract, digest, given));
            if (found)
              await assertActPress(
                contract,
                found.chosen,
                { ...given, proposal: who.proposal, read: found.read },
                missing && missing !== 'the act'
                  ? { value: missing, code: came }
                  : null,
                { thatTheyAreOpen: () => 'yes' },
              );
            await w.work(one);
            return { came, chosen: found?.chosen };
          },
        );
        assert.equal(came.came, code, said);
      };
      // The boxes of its page are those of the description.
      const [shown] = await w.pair(() =>
        [DESCALE, REST, HEAT_OFF]
          .map((act) => ask(act))
          .concat([ticket(1) as never]),
      );
      await w.work(shown);
      for (const [at, act] of [DESCALE, REST, HEAT_OFF].entries())
        assert.deepEqual(
          heldBehaviors(contractOf(act), { programs: 'open', stands: 'open' })
            .boxes.filter(({ value }) => !['proposal', 'read'].includes(value))
            .map(({ value, said }) => [value, said.must]),
          (
            (await w.answers(shown, at + 1).asks()) as {
              fieldId: string;
              ask: { required?: boolean };
            }[]
          ).map(({ fieldId, ask: one }) => [fieldId, one.required === true]),
          act,
        );
      const why = { [WHY]: 'It smokes' };
      await press('nothing asked', HEAT_OFF, null, 'went');
      await press('a must is given', DESCALE, null, 'went', { given: why });
      const EMPTY = 'MODULE_REQUIRED_FIELD_MISSING';
      await press('a must is left out', DESCALE, WHY, EMPTY);
      await press('no must is given', REST, null, 'went', {
        given: { [NOTE]: 'Slowly' },
      });
      await press('no must is left out', REST, null, 'went');
      const ownYes = async (one: Kettle) => {
        const who = w.answers(one, 1);
        await who.doors.yes(who.proposal, await who.digest(), {});
      };
      await press('a yes before', HEAT_OFF, 'proposal', 'answered', {
        between: ownYes,
      });
      await press('a no before', HEAT_OFF, 'proposal', 'answered', {
        before: (one) => w.answers(one, 1).no(),
      });
      await press('the run is over', HEAT_OFF, 'proposal', 'answered', {
        plan: () => [ask(HEAT_OFF), [{ milliseconds: 0 }]],
      });
      await press('saved since', HEAT_OFF, 'read', 'changed', {
        between: ({ record }) => w.change('kettle', 'update', record),
      });
      await press('saved before it was read', HEAT_OFF, null, 'went', {
        before: ({ record }) => w.change('kettle', 'update', record),
      });
      await press('a must is left out, and saved since', DESCALE, WHY, EMPTY, {
        between: ({ record }) => w.change('kettle', 'update', record),
      });
      // Of a record that is put away nobody is told anything.
      await press('put away since', HEAT_OFF, null, 'nothing is told', {
        between: ({ record }) => w.change('kettle', 'archive', record),
      });
      for (const moment of ['before', 'between'] as const)
        await press(
          `done by hand ${moment} it was read`,
          HEAT_OFF,
          'the act',
          'MODULE_OPERATION_PRECONDITION_REFUSED',
          {
            [moment]: ({ record }: Kettle) =>
              w.change('kettle', 'action_heat_off', record),
          },
        );
      // What its run had read beside: who may not read that gives no yes to it.
      const shed = await w.shed();
      const withShed = {
        plan: () => [{ shed }, ask(HEAT_OFF), ticket(2)],
        at: 2,
      };
      const act = ['kettle', 'action_heat_off'] as const;
      const read = ['kettle', 'read'] as const;
      for (const [name, rights, missing, code] of [
        ['reads all', [act, read, ['shed', 'read']], null, 'went'],
        ['reads no shed', [act, read], 'proposal', 'withheld'],
        ['reads no kettle', [act, ['shed', 'read']], null, 'nothing is told'],
        ['may not do it', [read, ['shed', 'read']], null, 'nothing is told'],
      ] as const)
        await press(name, HEAT_OFF, missing, code, {
          ...withShed,
          person: await w.desk.person(name, rights),
        });
      // A shed for each of the two.
      const sheds = [await w.shed(), await w.shed()];
      await press('what it read is gone', HEAT_OFF, 'proposal', 'gone', {
        ...withShed,
        plan: () => [{ shed: sheds.pop()! }, ask(HEAT_OFF), ticket(2)],
        between: ({ plan: [first] }) =>
          w.change('shed', 'archive', (first as { shed: string }).shed),
      });
      // Last: where people sign in, nobody of this store is let in any more.
      const [one, other] = await w.pair(() => [ask(HEAT_OFF), ticket(1)]);
      for (const kettle of [one, other]) await w.work(kettle);
      await w.desk.pool.query(
        "INSERT INTO north_star_internal.staff_store_mode(mode) VALUES('pilot') ON CONFLICT (singleton) DO UPDATE SET mode = 'pilot'",
      );
      const planned = await w.desk.pool.query<{ digest: string }>(
        'SELECT plan_digest AS digest FROM platform.workflow_proposals WHERE run_id=$1',
        [one.run],
      );
      const today = await w.desk.asDatabase('manager', (client) =>
        client.query<{ answer: string }>(
          'SELECT answer FROM platform.workflow_take_proposal($1,$2)',
          [workflowProposalId(one.instance, 1), planned.rows[0]!.digest],
        ),
      );
      const closed = await cameOf(w.pressClosed(other, contractOf(HEAT_OFF)));
      assert.deepEqual([closed, today.rows[0]!.answer], ['closed', 'closed']);
      assert.deepEqual(
        (await w.stands(other)).asked,
        (await w.stands(one)).asked,
      );
      t.diagnostic(`${String(ways + 1)} ways of a yes`);
    }),
);

test(
  'a workflow waits for a day by choices as the worker of today',
  { timeout: 500_000 },
  (t) =>
    withKettles('kettles-wait', async (w, both) => {
      let ways = 0;
      let today = '';
      const day = (ahead: number) =>
        new Date(Date.parse(today) + ahead * DAY).toISOString().slice(0, 10);
      /** Days are told from the one that the company has. */
      const look = async () => {
        today = await w.day(0);
      };
      await look();
      const waits = async (
        said: string,
        planOf: () => readonly Step[],
        is: string,
      ) => {
        ways += 1;
        const plan = planOf();
        const [came, , one, other] = await both(
          said,
          () => plan,
          async (kettle) => {
            await w.work(kettle);
            return (await w.stands(kettle)).run.map(
              ({ status, reason }) => `${String(status)} ${String(reason)}`,
            )[0]!;
          },
        );
        assert.equal(came, is, said);
        return [one, other] as const;
      };
      const later = async (
        pair: readonly [Kettle, Kettle],
        said: string,
        is: string,
      ) => {
        for (const kettle of pair) await w.work(kettle);
        assert.deepEqual(
          await w.stands(pair[1]),
          await w.stands(pair[0]),
          said,
        );
        assert.equal(await w.statusOf(pair[0]), is, said);
      };
      const WAITING = 'WAITING null';
      const DONE = 'COMPLETED null';
      await waits(
        'a day that has passed',
        () => [[{ day: '2026-01-02' }]],
        DONE,
      );
      await waits('this very day', () => [[{ day: day(0) }]], DONE);
      const alone = await waits(
        'a day to come',
        () => [[{ day: day(5) }]],
        WAITING,
      );
      const two = await waits(
        'one of two days',
        () => [[{ day: day(9) }, { day: day(5) }]],
        WAITING,
      );
      const time = await waits(
        'a time or a day',
        () => [[{ milliseconds: 2 * DAY }, { day: day(5) }]],
        WAITING,
      );
      const asked = () => [
        ask(HEAT_OFF),
        [{ day: day(5) }, { ticket: 1 }] as const,
      ];
      const yes = await waits('an answer or a day', asked, WAITING);
      const none = await waits('no answer until the day', asked, WAITING);
      for (const kettle of yes) {
        const who = w.answers(kettle, 1);
        await who.yes(contractOf(HEAT_OFF), await who.digest());
      }
      await later(yes, 'answered', 'COMPLETED');
      await later(alone, 'the same day', 'WAITING');
      w.desk.later(3 * DAY);
      await later(time, 'the time came first', 'COMPLETED');
      await later(alone, 'two days before', 'WAITING');
      w.desk.later(3 * DAY);
      await later(alone, 'the day came', 'COMPLETED');
      await later(two, 'the first of two days came', 'COMPLETED');
      await later(none, 'the day came and nobody answered', 'COMPLETED');
      await waits(
        'no day',
        () => [[{ day: '2026-02-30' }]],
        'QUARANTINED permanent-guest-failure',
      );
      assert.ok(noCall([{ day: '2026-02-30' }]));

      // Without a calendar nobody can say which day it is.
      await look();
      await w.noCalendar();
      await waits(
        'a day, and no calendar',
        () => [[{ day: day(1) }]],
        'SUSPENDED WAITS_FOR_DAY_NO_CALENDAR',
      );
      await waits(
        'two days, and no calendar',
        () => [[{ day: '2026-01-02' }, { day: day(1) }]],
        'SUSPENDED WAITS_FOR_DAY_NO_CALENDAR',
      );
      const still = await waits(
        'a time or a day, and no calendar',
        () => [[{ day: '2026-01-02' }, { milliseconds: DAY }]],
        WAITING,
      );
      const person = await waits('an answer, and no calendar', asked, WAITING);
      for (const kettle of person) await w.answers(kettle, 1).no();
      await later(person, 'a no, and no calendar', 'COMPLETED');
      w.desk.later(2 * DAY);
      await later(still, 'the time came, and no calendar', 'COMPLETED');

      // And it is described so, in every way there is.
      for (const calendar of ['yes', 'no'])
        for (const beside of ['yes', 'no'])
          for (const came of ['yes', 'no'])
            for (const has of [true, false]) {
              if (came === 'yes' && calendar === 'no' && beside === 'no')
                continue;
              await assertActPress(
                WAITS_FOR_A_DAY,
                { businessCalendar: calendar, beside, came },
                { day: has ? '2026-01-02' : undefined },
                !has
                  ? { value: 'day', code: 'permanent-guest-failure' }
                  : calendar === 'no' && beside === 'no'
                    ? { value: 'today', code: 'WAITS_FOR_DAY_NO_CALENDAR' }
                    : null,
                { theBusinessDay: () => day(0), whatCameFirst: () => ({}) },
              );
            }
      t.diagnostic(`${String(ways)} ways to wait`);
    }),
);

test(
  'runs of a workflow that are drawn come to the same by choices',
  { timeout: 800_000 },
  (t) =>
    withKettles('kettles-drawn', async (w) => {
      // Drawn from a fixed seed: what it asks, waits for, and what people and time
      // do meanwhile.
      const { dice, mostly } = seeded(20270101);
      const acts = [DESCALE, REST, HEAT_OFF];
      const nowhere = randomUUID();
      const DRAWN = 30;
      let pressed = 0;
      for (let at = 0; at < DRAWN; at += 1) {
        const today = Date.parse(await w.day(0));
        const day = (ahead: number) =>
          new Date(today + ahead * DAY).toISOString().slice(0, 10);
        const open: number[] = [];
        const plan: Step[] = [];
        for (let many = dice([1, 2, 3, 4]); many > 0; many -= 1) {
          if (dice([true, false]) || !plan.length) {
            const act = dice(acts);
            const of = mostly<string | undefined>(undefined, nowhere);
            if (
              !plan.some(
                (one) => 'act' in one && one.act === act && one.of === of,
              )
            )
              open.push(plan.length + 1);
            plan.push(ask(act, of, dice([SAYS, 'It drips.'])));
          } else
            plan.push(
              Array.from({ length: dice([1, 2, 3]) }, () =>
                dice([
                  { day: day(dice([-1, 0, 1, 2, 4])) },
                  { milliseconds: dice([0, 1, 2]) * DAY },
                  { ticket: dice(open) },
                ]),
              ),
            );
        }
        plan.push([{ day: day(3) }]);
        const pair = await w.pair(() => plan);
        const said = `${String(at)}: ${JSON.stringify(plan)}`;
        for (let round = 0; round < 4; round += 1) {
          for (const kettle of pair) await w.work(kettle);
          assert.deepEqual(
            await w.stands(pair[1]),
            await w.stands(pair[0]),
            said,
          );
          const does = dice(['yes', 'no', 'later', 'nothing']);
          const one = dice(open);
          const given = mostly<Given>({ [WHY]: 'It smokes' }, {});
          const ahead = dice([0.5, 1, 2]) * DAY;
          if (does === 'later') w.desk.later(ahead);
          const came: string[] = [];
          for (const kettle of pair) {
            const who = w.answers(kettle, one);
            if (does === 'no')
              came.push(
                ((await who.no()) as { status?: string } | null)?.status ??
                  'none',
              );
            if (does !== 'yes') continue;
            const act = (plan[one - 1] as { act: string }).act;
            const says = act === DESCALE ? given : {};
            came.push(
              await cameOf(
                who.yes(contractOf(act), await who.digest(says), says),
              ),
            );
          }
          assert.equal(came[1], came[0], `${said} ${does}`);
          pressed += came.length / 2;
        }
      }

      t.diagnostic(`${String(DRAWN)} runs drawn, ${String(pressed)} answers`);
    }),
);
