// postgres-suite: postgres-794 (estimate 120 s)
/**
 * LINES-AT-ONCE-1: "make this with thirty lines" is one act of the assistant.
 * One card with every line, one yes, and all of it or nothing; the type is one
 * no line of the program names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import type { AiLimit } from '../../packages/operations-agent/src/run-rights.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { withFestival } from '../helpers/given-record-world.js';

type Row = {
  values: Record<string, ImmutableJsonValue>;
  relations?: Record<string, string>;
};
/** As a model writes it: local names, a maker by its code, numbers as text. */
const kites = (count = 20): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    values: {
      description: `Kite ${String(i + 1)}`,
      pieces: String(i + 1),
      price: '10',
    },
  }));
const stalls = (count = 10): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    values: { description: `Stall ${String(i + 1)}`, metres: '2.5' },
  }));
const plan = (first = kites(), second = stalls()) => ({
  intents: [
    {
      operationId: 'custom_kite_festival_create',
      values: { name: 'Harbour kites' },
      lines: [
        { operationId: 'custom_kite_festival_lines_create', rows: first },
        { operationId: 'custom_kite_festival_stalls_create', rows: second },
      ],
    },
  ],
});
type Said = Record<string, ImmutableJsonValue> & {
  readonly planId: string;
  readonly reason: string;
  readonly steps: readonly {
    readonly outcome: string;
    readonly recordId?: string;
    readonly error?: string;
    readonly lines?: ImmutableJsonValue;
  }[];
};

test('the assistant makes a record with its lines in one act', async (t) => {
  await withFestival(async (w) => {
    await w.add('custom_kite_maker', {
      name: 'Breeze Works',
      code: 'BW',
      usual_price: '11.5',
    });
    await w.counts();
    const cards: PlanForApproval[] = [];
    let yes = true;
    let onYes: () => Promise<void> = () => Promise.resolve();
    const session = new OperationsAgentSession({
      runtime: w.f.app.runtime,
      personHeaders: { cookie: 'northstar-demo-actor=manager' },
      companyId: w.f.scope,
      approve: async (card) => {
        cards.push(card);
        await onYes();
        return yes;
      },
      immediateEdits: [],
    });
    const call = async (
      tool: Parameters<typeof session.call>[0],
      input: unknown,
    ) => {
      const { content, isError } = await session.call(tool, input as never);
      return { said: content as unknown as Said, isError };
    };

    await t.test('thirty lines, one card, one yes', async () => {
      const { said } = await call('erp_plan', plan());
      assert.equal(
        said.approval,
        'approved by the person',
        JSON.stringify(said),
      );
      const [step] = cards.at(-1)!.steps;
      assert.equal(cards.at(-1)!.steps.length, 1);
      assert.match(
        step!.effect,
        /^new Kite festival with 20 Kites and 10 Stalls, all or nothing\. Name: Harbour kites\. Total: 2100\.00$/u,
      );
      assert.equal(step!.review!.rows.length, 30);
      assert.deepEqual(step!.review!.columns.slice(0, 2), [
        'Line',
        'Description',
      ]);
      assert.equal(step!.review!.rows[29]![0], 'Stalls 10');
      assert.deepEqual(await w.counts(), [0, 0, 0], 'a plan wrote something');
      const run = { planId: said.planId, executionIdempotencyKey: 'once' };
      const done = (await call('erp_execute', run)).said;
      assert.equal(done.outcome, 'executed', JSON.stringify(done));
      assert.deepEqual(done.steps[0]!.lines, [
        { kind: 'custom_kite_festival_lines', made: 20 },
        { kind: 'custom_kite_festival_stalls', made: 10 },
      ]);
      assert.deepEqual(await w.counts(), [1, 20, 10]);
      assert.equal((await call('erp_execute', run)).said.outcome, 'executed');
      assert.deepEqual(await w.counts(), [1, 20, 10], 'made a second time');
      const { said: read } = await call('erp_verify', {
        operationSessionId: said.planId,
      });
      assert.equal(read.verified, true, JSON.stringify(read));
    });

    await t.test(
      'BATCH-298: it is one act of the assistant, with one proof',
      async () => {
        const { rows } = await w.f.pool.query<Record<string, unknown>>(
          `SELECT split_part(t.operation_id,'.',-1) AS step,t.under->>'how' AS how,
              t.record_id=any(SELECT y.record_id FROM platform.agent_trail_ties y
                WHERE y.proof_id=t.proof_id AND y.action_id=t.operation_id) AS its_record,
              (SELECT count(*)::int FROM platform.agent_trail_ties y WHERE y.proof_id=t.proof_id) AS changes
            FROM platform.agent_trail t WHERE t.kind='act'`,
        );
        assert.deepEqual(rows, [
          {
            step: 'custom_kite_festival_create',
            how: 'yes',
            its_record: true,
            changes: 31,
          },
        ]);
      },
    );
    await t.test(
      'BATCH-298: its lines are its own word too, and no word of a person',
      async () => {
        const wrote = new Set(session.takeNews()!.wrote);
        const made = [
          ...(await w.live('northstar.app:entity.custom_kite_festival_lines')),
          ...(await w.live('northstar.app:entity.custom_kite_festival_stalls')),
        ];
        assert.equal(made.length, 30);
        assert.deepEqual(
          made.filter((one) => !wrote.has(String(one.record_id))),
          [],
          'a line it made counts as written by somebody else',
        );
      },
    );

    await t.test('line 17 is wrong: no card, and it is named', async () => {
      const before = cards.length;
      const rows = kites();
      rows[16]!.relations = { maker: 'Nobody & Sons' };
      const { said } = await call('erp_plan', plan(rows));
      assert.equal(said.outcome, 'refused');
      assert.match(said.reason, /^Line 17 of Kites, Maker: No Maker called/u);
      assert.equal(cards.length, before, 'a person was asked for nothing');
      assert.deepEqual(await w.counts(), [1, 20, 10]);
    });

    await t.test(
      'what differs is on the card; a no makes nothing',
      async () => {
        const rows = kites(2);
        rows[1]!.relations = { maker: 'BW' };
        yes = false;
        const { said } = await call('erp_plan', plan(rows, []));
        yes = true;
        assert.equal(said.approval, 'declined by the person');
        assert.ok(
          cards
            .at(-1)!
            .reasons!.includes(
              'Line 2 of Kites, Price: 10.00 as given; your own setup says 11.50.',
            ),
          JSON.stringify(cards.at(-1)!.reasons),
        );
        const { isError } = await call('erp_execute', {
          planId: said.planId,
          executionIdempotencyKey: 'no',
        });
        assert.equal(isError, true);
        assert.deepEqual(await w.counts(), [1, 20, 10]);
      },
    );

    await t.test('changed after the yes: nothing is made', async () => {
      const rows = kites(2);
      rows[1]!.relations = { maker: 'BW' };
      const [maker] = await w.live('northstar.app:entity.custom_kite_maker');
      onYes = async () => {
        await w.edit(
          'custom_kite_maker',
          {
            recordId: String(maker!.record_id),
            revision: Number(maker!.revision),
          },
          { usual_price: '12' },
          'manager',
        );
      };
      const { said } = await call('erp_plan', plan(rows, []));
      onYes = () => Promise.resolve();
      const { said: done } = await call('erp_execute', {
        planId: said.planId,
        executionIdempotencyKey: 'late',
      });
      assert.equal(done.outcome, 'stopped', JSON.stringify(done));
      assert.match(done.steps[0]!.error!, /^Something changed since/u);
      assert.deepEqual(await w.counts(), [1, 20, 10]);
    });

    await t.test('an AI employee asks for many, as its owner set', async () => {
      const recommended = (
        await w.f.pool.query('SELECT platform.ai_settings_recommended() AS s')
      ).rows[0].s.confirmation as Record<string, string>;
      assert.equal(recommended.createUpdate, 'run');
      assert.equal(recommended.bulk, 'ask');
      const asked: PlanForApproval[] = [];
      const plans = async (lines: number, more: object = {}) => {
        const employee = new OperationsAgentSession({
          runtime: w.f.app.runtime,
          personHeaders: { cookie: 'northstar-demo-actor=manager' },
          companyId: w.f.scope,
          approve: (card) => {
            asked.push(card);
            return Promise.resolve(false);
          },
          aiEmployee: {
            confirmation: () =>
              Promise.resolve({ ...recommended, ...more } as never),
            approvedArgument: 'approved',
          },
          immediateEdits: [],
        });
        const { content } = await employee.call(
          'erp_plan',
          plan(kites(lines), []) as never,
        );
        return String((content as { approval?: string }).approval);
      };
      assert.match(await plans(30), /^declined by the person/u);
      assert.equal(asked.length, 1, 'thirty lines ran without a yes');
      // The record and ten lines are eleven records; and nine lines are ten.
      assert.match(await plans(10), /^declined by the person/u);
      assert.match(await plans(9), /^runs at once/u);
      assert.match(await plans(30, { bulk: 'run' }), /^runs at once/u);
      assert.equal(asked.length, 2);
    });

    await t.test(
      'BATCH-298: a limit with a number counts its lines too',
      async () => {
        const asks: unknown[] = [];
        const held = new OperationsAgentSession({
          runtime: w.f.app.runtime,
          personHeaders: { cookie: 'northstar-demo-actor=manager' },
          companyId: w.f.scope,
          approve: (card) => {
            asks.push(card);
            return Promise.resolve(false);
          },
          immediateEdits: [],
          limits: {
            read: () =>
              Promise.resolve([
                {
                  limitId: 'many',
                  kinds: 'all' as const,
                  recordTypeIds: 'all' as const,
                  how: 'never' as const,
                  when: 'always' as const,
                  above: null,
                  aboveMany: 5,
                },
              ]),
            somebodyThere: () => true,
          },
        });
        const { content } = await held.call('erp_plan', plan(kites(8), []));
        assert.match(
          JSON.stringify(content),
          /Your company does not let the AI do this/u,
        );
        assert.deepEqual(asks, []);
        const { content: few } = await held.call(
          'erp_plan',
          plan(kites(3), []),
        );
        assert.match(JSON.stringify(few), /declined by the person/u);
      },
    );

    await t.test(
      'a limit counts its lines too, and it has one proof',
      async () => {
        const LINE = 'northstar.app:entity.custom_kite_festival_lines';
        let limits: readonly AiLimit[] = [];
        let asked = 0;
        const limited = new OperationsAgentSession({
          runtime: w.f.app.runtime,
          personHeaders: { cookie: 'northstar-demo-actor=manager' },
          companyId: w.f.scope,
          approve: () => {
            asked += 1;
            return Promise.resolve(true);
          },
          limits: {
            read: () => Promise.resolve(limits),
            somebodyThere: () => true,
          },
          immediateEdits: [],
        });
        const never: AiLimit = {
          limitId: 'no-lines',
          kinds: 'all',
          recordTypeIds: [LINE],
          how: 'never',
          when: 'always',
          above: null,
        };
        const planned = async (lines: number) =>
          (await limited.call('erp_plan', plan(kites(lines), []) as never))
            .content as unknown as Said;
        limits = [never];
        assert.equal(
          (await planned(2)).outcome,
          'refused',
          'a limit on the lines was passed over',
        );
        // It came between the yes and the deed: it counts all the same.
        limits = [];
        const { planId } = await planned(2);
        assert.equal(asked, 1);
        limits = [never];
        const before = await w.counts();
        const refused = (
          await limited.call('erp_execute', {
            planId,
            executionIdempotencyKey: 'late',
          } as never)
        ).content as unknown as Said;
        assert.equal(refused.steps[0]!.outcome, 'not-run');
        assert.deepEqual(await w.counts(), before);

        limits = [];
        const { planId: second } = await planned(3);
        const ties = async () =>
          (
            await w.f.pool.query<{ proof: string; n: number }>(
              `SELECT x.proof_id::text AS proof,count(*)::int AS n FROM platform.agent_trail_ties x
               JOIN platform.agent_trail t USING (tenant_id,environment_id,proof_id)
              WHERE t.kind='act' AND t.operation_id LIKE '%custom_kite_festival_create'
              GROUP BY 1 ORDER BY max(x.tied_at)`,
            )
          ).rows;
        const known = await ties();
        const done = (
          await limited.call('erp_execute', {
            planId: second,
            executionIdempotencyKey: 'proven',
          } as never)
        ).content as unknown as Said;
        assert.equal(done.outcome, 'executed', JSON.stringify(done));
        const now = await ties();
        assert.equal(
          now.length,
          known.length + 1,
          'it has no proof of its own',
        );
        assert.ok(now.at(-1)!.n >= 1);
      },
    );

    await t.test('every price that differs is on the card', async () => {
      const rows = kites(25);
      for (const row of rows) row.relations = { maker: 'BW' };
      yes = false;
      const { said } = await call('erp_plan', plan(rows, []));
      yes = true;
      const differ = cards
        .at(-1)!
        .reasons!.filter((one) => /^Line \d+ of Kites, Price/u.test(one));
      assert.equal(differ.length, 25, JSON.stringify(cards.at(-1)!.reasons));
      const { warnings } = said.steps[0] as unknown as { warnings: string[] };
      assert.equal(warnings.length, 21);
      assert.equal(
        warnings[20],
        'And 5 more, left out here; the person reads them all.',
      );
    });

    await t.test('it is a plan of its own', async () => {
      const both = plan(kites(1), []);
      const { said, isError } = await call('erp_plan', {
        intents: [...both.intents, ...both.intents],
      });
      assert.equal(isError, true);
      assert.match(JSON.stringify(said), /a plan of its own/u);
    });
  });
});
