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
import {
  OperationsAgentSession,
  type ConfirmationSettings,
  type ConversationEntry,
  type ModelAdapter,
} from '../../packages/operations-agent/src/index.js';
import type { AiLimit } from '../../packages/operations-agent/src/run-rights.js';
import { runStanding } from '../../packages/operations-agent/src/run-state.js';
import { AI_APPROVED_BY_PERSON_ARGUMENT } from '../../packages/postgres-provider/src/ai-employees.js';
import { BulkJobs } from '../../packages/postgres-provider/src/bulk-jobs.js';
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

const YES = 'Your company wants to be asked above 5,000.00 CAD in one chat.';

interface Job {
  /** Another chat that this one opens first, and waits for. */
  readonly open?: Job;
  /** Of a line: "line" and its id. */
  readonly look?: readonly string[];
  readonly plans: readonly (readonly object[])[];
}
/** Without a letter that is written differently inside another text. */
const asText = (job: Job) =>
  `JOB ${Buffer.from(JSON.stringify(job)).toString('hex')} END`;
const SPENT = {
  stop: 'end' as const,
  usage: {
    inputTokens: 100,
    outputTokens: 10,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  },
};
/** Looks the records up, makes one plan after the other, says how each went. */
const model: ModelAdapter = {
  modelId: 'made-up',
  next({ conversation }) {
    const last = conversation.findLastIndex(({ role }) => role === 'user');
    const { text } = conversation[last] as Extract<
      ConversationEntry,
      { role: 'user' }
    >;
    const asked = /JOB ([0-9a-f]+) END/u.exec(text);
    // The chat that it opened has answered.
    if (!asked)
      return Promise.resolve({ ...SPENT, text: 'heard', toolCalls: [] });
    const {
      open,
      look = [],
      plans,
    } = JSON.parse(Buffer.from(asked[1]!, 'hex').toString()) as Job;
    const results = conversation
      .slice(last)
      .flatMap((entry) => (entry.role === 'tool' ? entry.results : []))
      .slice(open ? 1 : 0);
    const opened = conversation.at(-1)!.role === 'tool';
    const calls =
      open && !opened
        ? [
            {
              name: 'chat_open',
              input: { name: 'Beside', request: asText(open) },
            },
          ]
        : results.length < look.length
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
      usage: SPENT.usage,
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
        if (['resting', 'done', 'needsYes'].includes(now)) {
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
            text: asText(job),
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

      const agreeAll = (...records: readonly string[]) => ({
        look: records,
        plans: records.map((recordId) => [agree(recordId)]),
      });
      const errands = async (...amounts: string[]) => {
        const made: string[] = [];
        for (const amount of amounts)
          made.push((await errand(amount)).recordId);
        return made;
      };
      const reasons = (card: Row | undefined) =>
        (card?.reasons as string[] | undefined) ?? [];

      await t.test('amounts are added up over one chat', async () => {
        await limited(MOVES, async () => {
          const [a, b, c, d, e] = (await errands(
            '2000',
            '-2000',
            '1000.01',
            '5000',
            '0.01',
          )) as [string, string, string, string, string];
          // What goes out counts as much as what comes in.
          const first = await ask(agreeAll(a, b));
          assert.equal(first.asks, false, first.answer);
          const third = await ask(agreeAll(c), first.runId);
          assert.equal(third.asks, true, 'nobody was asked about 5,000.01');
          assert.deepEqual(reasons(third.card), [
            'Your company wants a person to say yes to this.',
            `${YES} With the 4,000.00 CAD that this chat and those it opened did since your last yes to this, it comes to 5,000.01 CAD.`,
          ]);
          assert.match(
            (await answer(first.runId, true)).answer,
            /; succeeded$/u,
          );
          // The yes has answered what was on its card: it begins again.
          const fourth = await ask(agreeAll(d), first.runId);
          assert.equal(fourth.asks, false, fourth.answer);
          const fifth = await ask(agreeAll(e), first.runId);
          assert.equal(fifth.asks, true, 'nobody was asked about 5,000.01');
          assert.match(
            reasons(fifth.card)[1]!,
            /With the 5,000\.00 CAD .* comes to 5,000\.01 CAD/u,
          );
          // Another chat is counted by itself, as the page of limits says.
          assert.equal((await ask(agreeAll(e))).asks, false);
        });
      });

      await t.test('and over one plan', async () => {
        await limited(MOVES, async () => {
          const [a, b] = (await errands('3000', '2000.01')) as [string, string];
          const together = { look: [a, b], plans: [[agree(a), agree(b)]] };
          const { asks, card, runId } = await ask(together);
          assert.equal(asks, true, 'nobody was asked about 5,000.01');
          assert.equal(reasons(card)[1], `${YES} This comes to 5,000.01 CAD.`);
          assert.deepEqual(deeds, []);
          assert.match(
            (await answer(runId, true)).answer,
            /; succeeded; succeeded$/u,
          );
        });
      });

      await t.test('a yes answers only what its card showed', async () => {
        await limited(MOVES, async () => {
          const [a, b, c, other] = (await errands(
            '4900',
            '200',
            '6000',
            '1',
          )) as [string, string, string, string];
          const { runId } = await ask(agreeAll(a));
          // Asked for something else, with no word of the sum.
          await limited({ kinds: ['deleteRetire'], above: null }, async () => {
            const asked = await ask(
              { look: [other], plans: [[takeAway(other, TYPE)]] },
              runId,
            );
            assert.equal(asked.asks, true);
            assert.equal(reasons(asked.card).length, 1);
            await answer(runId, true);
          });
          const after = await ask(agreeAll(b), runId);
          assert.equal(after.asks, true, 'a yes to something else cleared it');
          await answer(runId, true);
          // More than was on the card is another thing.
          const more = await ask(agreeAll(c), runId);
          assert.equal(more.asks, true);
          assert.equal(
            reasons(more.card)[1],
            `${YES} This comes to 6,000.00 CAD.`,
          );
          await add(c, '1000', '2');
          assert.match(
            (await answer(runId, true)).answer,
            /; not-run Your company now wants a person to say yes/u,
          );
          assert.equal(await agreed(c), false);
        });
      });

      await t.test(
        'what is forbidden above an amount, no yes adds to',
        async () => {
          await limited({ ...MOVES, how: 'never' }, async () => {
            const [a, b, c] = (await errands('4000', '1000', '0.01')) as [
              string,
              string,
              string,
            ];
            await limited({ ...MOVES, above: null }, async () => {
              const { runId } = await ask({
                look: [a, b],
                plans: [[agree(a), agree(b)]],
              });
              assert.match((await answer(runId, true)).answer, /; succeeded$/u);
              assert.match(
                (await ask(agreeAll(c), runId)).answer,
                /^Your company does not let the AI do this/u,
              );
            });
          });
        },
      );

      await t.test('a chat and those it opens are one sum', async () => {
        await limited(MOVES, async () => {
          const [a, b] = (await errands('3000', '2000.01')) as [string, string];
          // The other chat is at work while this one goes on.
          const { runId } = await ask({ open: agreeAll(b), ...agreeAll(a) });
          const [helper] = (await mine((person) => person.open(runId))).run
            .helpers;
          // Whichever came second asks, or was stopped right before its deed.
          for (const chat of [helper!.runId, runId])
            if ((await until(chat)).asks) await answer(chat, false);
          const [isA, isB] = [await agreed(a), await agreed(b)];
          assert.notEqual(isA, isB, 'two chats did 5,000.01 together');
          await until(runId);
          const { asks, card } = await ask(agreeAll(isA ? b : a), runId);
          assert.equal(asks, true, 'nobody was asked about 5,000.01');
          assert.match(
            reasons(card)[1]!,
            isA ? /With the 3,000\.00 CAD/u : /With the 2,000\.01 CAD/u,
          );
          // The yes here holds for what the other chat did, too.
          await answer(runId, true);
          const [c] = (await errands('5000')) as [string];
          await until(runId);
          assert.equal((await ask(agreeAll(c), runId)).asks, false);
        });
      });

      await t.test('a job over many records counts whole', async (step) => {
        const bulkJobs = runtime.bulkJobs!;
        const { look } = BulkJobs.prototype;
        /** One change to many records: these are agreed to. */
        const all = (records: readonly string[], verb = 'action_agree') => ({
          operationId: op(`${TYPE}_${verb}`),
          selection: {
            queryId: `${NS}:query.${TYPE}_list`,
            recordIds: records,
          },
        });
        const job = (records: readonly string[], verb?: string): Job => ({
          plans: [[all(records, verb)]],
        });
        const both = async (records: readonly string[], are: boolean) => {
          for (const recordId of records)
            assert.equal(await agreed(recordId), are);
        };

        await step.test('cut into three, the second one asks', async () => {
          await limited(MOVES, async () => {
            const [a, b, c] = [
              await errands('2000', '2000'),
              await errands('2000', '2000'),
              await errands('2000', '2000'),
            ];
            const { runId, asks, answer: text } = await ask(job(a));
            assert.equal(asks, false, text);
            await both(a, true);
            const second = await ask(job(b), runId);
            assert.equal(second.asks, true, 'nobody was asked about 8,000.00');
            await both(b, false);
            assert.equal(
              reasons(second.card)[1],
              `${YES} With the 4,000.00 CAD that this chat and those it opened began since your last yes to this, it comes to 8,000.00 CAD. A change to many records counts whole from its beginning, also when it was stopped.`,
            );
            await answer(runId, true);
            await both(b, true);
            // From the yes on it is counted anew.
            assert.equal((await ask(job(c), runId)).asks, false);
            await both(c, true);
          });
        });

        await step.test('or begun by a chat that it opened', async () => {
          await limited(MOVES, async () => {
            const [a, b] = [
              await errands('2000', '2000'),
              await errands('2000', '2000'),
            ];
            const { runId } = await ask({ open: job(b), ...job(a) });
            const [helper] = (await mine((person) => person.open(runId))).run
              .helpers;
            for (const chat of [helper!.runId, runId])
              if ((await until(chat)).asks) await answer(chat, false);
            const [isA, isB] = [await agreed(a[0]!), await agreed(b[0]!)];
            assert.notEqual(isA, isB, 'two chats did 8,000.00 together');
            await both(a, isA);
            await both(b, isB);
          });
        });

        await step.test('a yes clears what its card showed', async () => {
          await limited(MOVES, async () => {
            const a = await errands('3000', '3000');
            const { runId, asks, card } = await ask(job(a));
            assert.equal(asks, true, 'nobody was asked about 6,000.00');
            assert.equal(
              reasons(card)[1],
              `${YES} This comes to 6,000.00 CAD.`,
            );
            // Another limit with an amount comes before the yes does.
            await limited(
              { ...MOVES, above: { currency: 'CAD', amount: 400_000n } },
              async () => {
                assert.match(
                  (await answer(runId, true)).answer,
                  /; not-run Your company now wants a person to say yes/u,
                );
              },
            );
            await both(a, false);
          });
        });

        await step.test(
          'stopped it counts whole, and so does its rest',
          async () => {
            await limited(MOVES, async () => {
              const [a, b] = [
                await errands('2000', '2000'),
                await errands('1000.01'),
              ];
              // It is stopped before anything of it was done.
              bulkJobs.advance = (view, companyId, jobId) =>
                look.call(bulkJobs, view, companyId, jobId) as never;
              let jobId: string;
              let runId: string;
              try {
                const begun = await ask(job(a));
                runId = begun.runId;
                assert.equal(begun.asks, false, begun.answer);
                const [one] = await runtime.entry.run(manager, (view) =>
                  bulkJobs.mine(view, COMPANY),
                );
                jobId = one!.jobId;
                assert.deepEqual([one!.state, one!.done], ['running', 0]);
                await ask({ plans: [[{ job: jobId, turn: 'stop' }]] }, runId);
              } finally {
                Reflect.deleteProperty(bulkJobs, 'advance');
              }
              await both(a, false);
              const next = await ask(job(b), runId);
              assert.equal(next.asks, true, 'nobody was asked about 5,000.01');
              assert.match(
                reasons(next.card)[1]!,
                /With the 4,000\.00 CAD .* began .* comes to 5,000\.01 CAD.*also when it was stopped/u,
              );
              await answer(runId, false);
              const rest = await ask(
                { plans: [[{ job: jobId, turn: 'rest' }]] },
                runId,
              );
              assert.equal(rest.asks, true, 'nobody was asked about 8,000.00');
              assert.match(reasons(rest.card)[1]!, /comes to 8,000\.00 CAD/u);
              assert.match(
                JSON.stringify(rest.card),
                /a job of its own that counts again/u,
              );
              await answer(runId, true);
              await both(a, true);
            });
          },
        );

        await step.test('not known, or in other money, it asks', async () => {
          const [a, b] = [await errands('1', '1'), await errands('1', '1')];
          await limited(
            { ...MOVES, above: { currency: 'USD', amount: 500_000n } },
            async () => {
              const { runId, asks } = await ask(job(a));
              assert.equal(asks, true, '2.00 CAD was compared with USD');
              await answer(runId, false);
              await both(a, false);
            },
          );
          await limited({ kinds: ['bulk'] }, async () => {
            // Putting records away says no amount.
            const { runId, asks, card } = await ask(job(b, 'archive'));
            assert.equal(asks, true, 'nobody knew how much it was');
            assert.match(reasons(card)[1]!, /is not known/u);
            await answer(runId, false);
          });
        });

        await step.test('what a person begins is not in it', async () => {
          await limited(MOVES, async () => {
            const [own, a] = [
              await errands('4000', '4000'),
              await errands('4000'),
            ];
            const { runId } = await ask({ plans: [] });
            await runtime.entry.run(manager, async (view) => {
              const { job: one } = await bulkJobs.prepare(view, COMPANY, {
                operationId: op(`${TYPE}_action_agree`),
                queryId: `${NS}:query.${TYPE}_list`,
                list: {
                  [`${NS}:parameter.${TYPE}_list_legal_entity_scope`]: COMPANY,
                },
                recordIds: own,
                change: {},
              });
              await bulkJobs.begin(view, COMPANY, one.jobId, randomUUID());
              await bulkJobs.advance(view, COMPANY, one.jobId, 60_000);
            });
            await both(own, true);
            assert.equal((await ask(job(a), runId)).asks, false);
            await both(a, true);
          });
        });
      });

      await t.test(
        'a record that was put away while its plan waits: the yes is refused in words',
        async () => {
          const { recordId: a } = await errand();
          await limited({ ...MOVES, above: null }, async () => {
            const { runId } = await ask(agreeAll(a));
            // As a merge of two records does with the one that goes.
            const { revision } = await world.read(TYPE, a);
            await world.invoke(`${TYPE}_archive`, {
              recordId: a,
              expectedRevision: revision,
            });
            const { answer: text } = await answer(runId, true);
            assert.match(
              text,
              /^approved by the person; (?:failed|not-run) \w.+/u,
            );
          });
        },
      );

      await t.test('an AI employee adds up in its chat too', async () => {
        const { aiEmployees } = runtime;
        const rae = await aiEmployees.create(manager, 'Rae');
        await aiEmployees.assignRole(
          manager,
          rae,
          'local-demo-full-release',
          null,
        );
        const employee = await aiEmployees.open(manager, rae, COMPANY);
        const cards: (readonly string[])[] = [];
        const session = new OperationsAgentSession({
          runtime: { ...runtime, entry: employee.entry },
          personHeaders: manager.headers,
          companyId: COMPANY,
          businessCalendar: BUSINESS_CALENDAR,
          immediateEdits: firstPartyImmediateEdits(),
          aiEmployee: {
            confirmation: () =>
              Promise.resolve(
                new Proxy({}, { get: () => 'run' }) as ConfirmationSettings,
              ),
            approvedArgument: AI_APPROVED_BY_PERSON_ARGUMENT,
          },
          limits: {
            read: () =>
              runtime.entry.run(manager, (view) =>
                runtime.agentRuns!.limitsOf(view, COMPANY).list(),
              ),
            somebodyThere: () => true,
          },
          approve: ({ reasons: why = [] }) => {
            cards.push(why);
            return Promise.resolve(true);
          },
        });
        const does = async (recordId: string) => {
          await session.call('erp_query', {
            queryId: `${NS}:query.${TYPE}_get`,
            arguments: { recordId },
          });
          const { content } = await session.call('erp_plan', {
            intents: [agree(recordId)],
          });
          const { planId } = content as { planId: string };
          await session.call('erp_execute', {
            planId,
            executionIdempotencyKey: randomUUID(),
          });
          assert.equal(await agreed(recordId), true, JSON.stringify(content));
          return cards.length;
        };
        await limited(MOVES, async () => {
          const [a, b, c, d] = (await errands(
            '3000',
            '2000.01',
            '5000',
            '1',
          )) as [string, string, string, string];
          assert.equal(await does(a), 0);
          assert.equal(await does(b), 1, 'nobody was asked about 5,000.01');
          assert.match(cards[0]![1]!, /comes to 5,000\.01 CAD/u);
          assert.equal(await does(c), 1);
          assert.equal(await does(d), 2, 'nobody was asked about 5,001.00');
        });
      });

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
