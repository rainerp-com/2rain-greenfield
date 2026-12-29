// postgres-suite: postgres-850 (estimate 120 s)
// AI-BASE-1: a limit above an amount, on the real database and gateway. The
// record type is one that a company made itself, with lines that add up, and no
// code names it. The model is scripted.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createAssistantRuns } from '../../apps/api/src/assistant-runs.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import { parseCustomizationPatch } from '../../packages/customization/src/patch.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import type {
  ConversationEntry,
  ModelAdapter,
} from '../../packages/operations-agent/src/index.js';
import type { AiLimit } from '../../packages/operations-agent/src/run-rights.js';
import { runStanding } from '../../packages/operations-agent/src/run-state.js';
import {
  rolePool,
  type ComposedApplicationRuntime,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  BUSINESS_CALENDAR,
  COMPANY,
  NS,
  withAgentWorlds,
} from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';

type Row = Record<string, unknown>;
const TYPE = 'custom_errand';
const ERRAND = `${NS}:entity.${TYPE}`;
const LINE = `${NS}:entity.${TYPE}_lines`;
const op = (local: string) => `${NS}:operation.${local}`;
const f = (local: string) => `${NS}:field.${local}`;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** Errands with parts that add up, and a move that declares that total. */
function errands() {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const applied = applyCustomizationPatches(
    shipped,
    [
      {
        kind: 'addRecordType',
        label: 'Errand',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'declareLifecycle',
        entity: ERRAND,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Agreed' }],
        transitions: [{ label: 'Agree', from: 'Draft', to: 'Agreed' }],
      },
      {
        kind: 'addLineTable',
        entity: ERRAND,
        label: 'Parts',
        fields: [
          { label: 'What', type: 'text' },
          {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: true,
          },
        ],
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: ERRAND,
        value: {
          kind: 'total',
          label: 'Total',
          relationId: `${NS}:relation.${TYPE}_lines_parent`,
          operator: 'sum',
          aggregandFieldId: f(`${TYPE}_lines_amount`),
        },
      },
      {
        kind: 'requireApproval',
        entity: ERRAND,
        action: 'Agree',
        amount: { fieldId: f(`${TYPE}_total`) },
        // So high that only the limits of the AI are asked here.
        steps: [{ above: '1000000.00', approver: { kind: 'owner' } }],
      },
    ].map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = { ...applied.authored, package: shipped.package } as Row;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

interface Job {
  /** Of a line: "line" and its id. */
  readonly look?: readonly string[];
  readonly plans: readonly (readonly object[])[];
}
/** Looks the records up, makes one plan after the other, says how each went. */
const model: ModelAdapter = {
  modelId: 'made-up',
  next({ conversation }) {
    const last = conversation.findLastIndex(({ role }) => role === 'user');
    const { text } = conversation[last] as Extract<
      ConversationEntry,
      { role: 'user' }
    >;
    const { look = [], plans } = JSON.parse(
      /JOB (.*)$/mu.exec(text)![1]!,
    ) as Job;
    const results = conversation
      .slice(last)
      .flatMap((entry) => (entry.role === 'tool' ? entry.results : []));
    const calls =
      results.length < look.length
        ? look.map((which) => ({
            name: 'erp_query',
            input: {
              queryId: `${NS}:query.${TYPE}${which.startsWith('line ') ? '_lines' : ''}_get`,
              arguments: { recordId: which.replace('line ', '') },
            },
          }))
        : plans
            .slice(results.length - look.length)
            .slice(0, 1)
            .map((intents) => ({ name: 'erp_plan', input: { intents } }));
    return Promise.resolve({
      text:
        calls.length > 0
          ? ''
          : results
              .slice(look.length)
              .map(({ content }) => said(content))
              .join(' | '),
      toolCalls: calls.map((call) => ({ ...call, id: randomUUID() })),
      stop: calls.length > 0 ? ('tools' as const) : ('end' as const),
      usage: {
        inputTokens: 100,
        outputTokens: 10,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    });
  },
};
const said = (content: string): string => {
  const { approval, reason, error, execution } = JSON.parse(content) as {
    approval?: string;
    reason?: string;
    error?: string;
    execution?: { steps?: { outcome: string; error?: string }[] };
  };
  const steps = execution?.steps ?? [];
  return [
    approval ?? reason ?? error,
    ...steps.map((step) =>
      [step.outcome, step.error].filter(Boolean).join(' '),
    ),
  ].join('; ');
};

const part = (recordId: string, amount: string, number: string) => ({
  operationId: op(`${TYPE}_lines_create`),
  values: {
    [f(`${TYPE}_lines_line_number`)]: number,
    [f(`${TYPE}_lines_amount`)]: amount,
  },
  relations: { [`${NS}:relation.${TYPE}_lines_parent`]: recordId },
});
/** Taking something away is a kind of deed of its own. */
const takeAway = (target: string, type = `${TYPE}_lines`) => ({
  operationId: op(`${type}_archive`),
  target,
});
const agree = (target: string) => ({
  operationId: op(`${TYPE}_action_agree`),
  target,
});
test('a limit above an amount, on a type that a company made', async (t) => {
  const release = errands();
  await withAgentWorlds('agent-limits-amount', async (worlds) => {
    const world = await worlds.fresh('errands', release);
    const working = rolePool(
      world.databaseUrl,
      'north_star_workflow_worker',
      8,
    );
    const { runtime } = world;
    const troubles: unknown[] = [];
    /** Done after each deed of the AI. */
    const nothing = async () => {
      /* nothing */
    };
    let after: (operationId: string) => Promise<void> = nothing;
    let deeds: string[] = [];
    const operationGateway = new Proxy(runtime.operationGateway, {
      get(target, name) {
        const value = Reflect.get(target, name, target) as unknown;
        if (typeof value !== 'function') return value;
        if (name !== 'invoke') return value.bind(target) as unknown;
        return async (...input: Parameters<typeof target.invoke>) => {
          const { operationId } = input[1] as { operationId: string };
          deeds.push(operationId);
          const done = await target.invoke(...input);
          await after(operationId);
          return done;
        };
      },
    });
    const runs = createAssistantRuns({
      runtime: { ...runtime, operationGateway } as ComposedApplicationRuntime,
      workerPool: working,
      cookies: [manager.headers.cookie],
      immediateEdits: firstPartyImmediateEdits(),
      businessCalendar: BUSINESS_CALENDAR,
      model: () => Promise.resolve(model),
      pollMilliseconds: 20,
      onTrouble: (error) => troubles.push(error),
    });
    const mine = <T>(
      work: (
        person: ReturnType<
          NonNullable<ComposedApplicationRuntime['agentRuns']>['ofPerson']
        >,
      ) => Promise<T>,
    ) =>
      runtime.entry.run(manager, (view) =>
        work(runtime.agentRuns!.ofPerson(view, COMPANY)),
      );
    const limited = async (
      limit: Partial<AiLimit>,
      work: () => Promise<void>,
    ) => {
      const limits = <T>(
        change: (
          them: ReturnType<
            NonNullable<ComposedApplicationRuntime['agentRuns']>['limitsOf']
          >,
        ) => Promise<T>,
      ) =>
        runtime.entry.run(manager, (view) =>
          change(runtime.agentRuns!.limitsOf(view, COMPANY)),
        );
      const limitId = await limits((them) =>
        them.add({
          limitId: randomUUID(),
          kinds: 'all',
          recordTypeIds: [ERRAND],
          how: 'ask',
          when: 'always',
          above: { currency: 'CAD', amount: 500_000n },
          ...limit,
        }),
      );
      try {
        await work();
      } finally {
        await limits((them) => them.lift(limitId));
      }
    };
    /** Until it rests or asks; what the person read last. */
    const until = async (runId: string) => {
      for (const began = performance.now(); ;) {
        const { run } = await mine((person) => person.open(runId));
        const { now } = runStanding(run);
        if (now === 'resting' || now === 'needsYes') {
          const cards = (await mine((person) => person.words(runId, 0, 1000)))
            .filter(({ what }) => what === 'card')
            .map(({ body }) => body as Row);
          return {
            run,
            asks: now === 'needsYes',
            card: cards.findLast(({ type }) => type === 'plan'),
            answer: String(
              cards.findLast(({ type }) => type === 'answer')?.text,
            ),
          };
        }
        assert.ok(
          performance.now() - began < 20_000,
          `it does not come to rest: ${JSON.stringify([now, troubles.map(String)])}`,
        );
        await new Promise((done) => setTimeout(done, 15));
      }
    };
    const ask = async (job: Job, runId: string = randomUUID()) => {
      deeds = [];
      const words = [
        {
          what: 'said',
          body: {
            text: `JOB ${JSON.stringify(job)}`,
            screen: null,
            company: 'Foothills Supply',
          },
        },
      ];
      const { run } = await mine((person) =>
        person.open(runId).then(
          () => person.add(runId, [{ event: { kind: 'said' }, words }]),
          () => person.begin({ runId, limit: null, mayWrite: true }, words),
        ),
      );
      return { runId: run.runId, ...(await until(runId)) };
    };
    const answer = async (runId: string, yes: boolean) => {
      const { run } = await mine((person) => person.open(runId));
      const wait = run.waits.findLast(({ state }) => state === 'open')!;
      assert.ok(wait.for.kind === 'yes');
      const { plan } = wait.for;
      await mine((person) =>
        person.add(runId, [
          {
            event: {
              kind: 'answered',
              waitId: wait.waitId,
              answer: yes ? 'yes' : 'no',
              plan,
            },
          },
        ]),
      );
      return until(runId);
    };
    const errand = async (...amounts: string[]) => {
      const { recordId } = await world.create(TYPE, { name: 'Made up' });
      const lines: string[] = [];
      for (const [at, amount] of amounts.entries())
        lines.push((await add(recordId, amount, String(at + 1))).recordId);
      return { recordId, line: lines.at(-1)! };
    };
    const add = (recordId: string, amount: string, line_number: string) =>
      world.create(
        `${TYPE}_lines`,
        { line_number, amount },
        { parent: recordId },
      );
    const agreed = async (recordId: string) =>
      Object.values((await world.read(TYPE, recordId)).values).some((value) =>
        String(value).endsWith('_agreed'),
      );

    // The move posts nothing, so it is of the kind "adding and changing". To
    // take a line away is "removing", which this limit leaves out; without the
    // discount in that line the record comes to more.
    const MOVES = { kinds: ['createUpdate'] } as const;

    try {
      await t.test('a line and then the move, in one plan', async () => {
        await limited(MOVES, async () => {
          for (const [amount, total] of [
            ['200', '200.00'],
            ['20000', '20000.00'],
          ] as const) {
            // What it comes to is not known when the plan is made: it asks.
            const { recordId, line } = await errand(amount, '-100');
            const job = {
              look: [recordId, `line ${line}`],
              plans: [[takeAway(line), agree(recordId)]],
            };
            const asked = await ask(job);
            assert.equal(asked.asks, true, asked.answer);
            assert.deepEqual(deeds, []);
            const no = await answer(asked.runId, false);
            assert.match(no.answer, /^declined by the person/u);
            assert.deepEqual(deeds, []);
            const again = await ask(job);
            const { answer: text } = await answer(again.runId, true);
            assert.match(text, /; succeeded; succeeded$/u);
            assert.equal(await agreed(recordId), true);
            const { values } = await world.read(TYPE, recordId);
            assert.equal(values[f(`${TYPE}_total`)], total);
          }
        });
      });

      await t.test(
        'a line, and then the move in a plan of its own',
        async () => {
          await limited(MOVES, async () => {
            for (const [amount, over] of [
              ['5000', false],
              ['5000.01', true],
            ] as const) {
              const { recordId, line } = await errand(amount, '-100');
              const { asks, answer: text } = await ask({
                look: [recordId, `line ${line}`],
                plans: [[takeAway(line)], [agree(recordId)]],
              });
              assert.equal(asks, over, text);
              assert.equal(await agreed(recordId), !over);
            }
          });
        },
      );

      await t.test(
        'the amount is read again right before the deed',
        async () => {
          await limited(MOVES, async () => {
            for (const [amount, over] of [
              ['4900', false],
              ['4900.01', true],
            ] as const) {
              const [other, { recordId }] = [
                await errand(),
                await errand('100'),
              ];
              // Somebody adds a line while the plan is at work.
              after = async (operationId) => {
                if (operationId === op(`${TYPE}_archive`))
                  await add(recordId, amount, '2');
              };
              const { asks, answer: text } = await ask({
                look: [other.recordId, recordId],
                plans: [[takeAway(other.recordId, TYPE), agree(recordId)]],
              }).finally(() => {
                after = nothing;
              });
              assert.equal(asks, false);
              assert.match(
                text,
                over
                  ? /; succeeded; not-run Your company now wants a person to say yes/u
                  : /; succeeded; succeeded$/u,
              );
              assert.equal(await agreed(recordId), !over);
            }
          });
        },
      );

      await t.test('a limit on a type covers its lines', async () => {
        const { recordId } = await errand('100');
        const line = { plans: [[part(recordId, '1', '2')]], look: [recordId] };
        await limited(
          { how: 'never', kinds: ['createUpdate'], above: null },
          async () => {
            const { answer: text } = await ask(line);
            assert.match(text, /^Your company does not let the AI do this/u);
            assert.deepEqual(deeds, []);
          },
        );
        // A limit on the lines alone says nothing of the record.
        await limited(
          { how: 'never', above: null, recordTypeIds: [LINE] },
          async () => {
            assert.match(
              (await ask({ look: [recordId], plans: [[agree(recordId)]] }))
                .answer,
              /; succeeded$/u,
            );
          },
        );
      });
    } finally {
      await runs.close();
      await working.end();
      await world.close();
    }
    assert.deepEqual(troubles, []);
  });
});
