// postgres-suite: postgres-880 (estimate 300 s)
// AI-BASE-1: the worker of the AI's runs, on the real database and the real
// operation gateway. The model is scripted: it goes by what it reads in the
// conversation, never by how often it was called, as a new process would.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';

import pg from 'pg';

import { createAssistantEndpoint } from '../../apps/api/src/assistant-endpoint.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import {
  createAssistantRuns,
  type AssistantRunsOptions,
} from '../../apps/api/src/assistant-runs.js';
import { ASSISTANT_DEFAULT_PRICES } from '../../apps/api/src/assistant-endpoint.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import {
  estimateInputTokens,
  type ConversationEntry,
  type ModelAdapter,
  type RunStore,
} from '../../packages/operations-agent/src/index.js';
import { SomebodyThere } from '../../packages/operations-agent/src/run-there.js';
import {
  RUN_LIMITS,
  runStanding,
  runStepKey,
} from '../../packages/operations-agent/src/run-state.js';
import {
  AgentRunsOfPerson,
  AgentRunWorker,
  type RunClock,
} from '../../packages/postgres-provider/src/agent-run-store.js';
import {
  rolePool,
  type ComposedApplicationRuntime,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  BUSINESS_CALENDAR,
  COMPANY,
  NS,
  withAgentWorlds,
  type DemoActor,
} from '../agent/agent-world.js';
import { f, ids, NAMES, op, q, rel } from '../agent/arrange.js';
import {
  releaseWithBarrelOrders,
  LINE_TYPE,
  ORDER,
  ORDER_TYPE,
} from '../helpers/barrel-orders.js';

/** A worker that died long enough ago to be replaced. */
const LONG_AGO: RunClock = (database) =>
  database - 2 * RUN_LIMITS.silentMilliseconds;
const cookie = (actor: DemoActor) => `northstar-demo-actor=${actor}`;

type Card = Record<string, unknown>;
type Asked = { name: string; input: unknown };

// ------------------------------------------------------------ the made-up model

const resolve = (entity: string, search: string): Asked => ({
  name: 'erp_discover',
  input: { mode: 'resolve', canonicalIds: [entity], search },
});
const plan = (...intents: unknown[]): Asked => ({
  name: 'erp_plan',
  input: { intents },
});
/** One order of the company's own type with two lines: three deeds. */
const orderPlan = (reference: string) => {
  const line = (number: string) => ({
    operationId: op(`${LINE_TYPE}_create`),
    values: {
      [f(`${LINE_TYPE}_line_number`)]: number,
      [f(`${LINE_TYPE}_what`)]: NAMES.notebook,
      [f(`${LINE_TYPE}_pieces`)]: '1',
      [f(`${LINE_TYPE}_unit_price`)]: '1',
    },
    relations: { [rel(`${LINE_TYPE}_parent`)]: { fromStep: 1 } },
  });
  return plan(
    {
      operationId: op(`${ORDER_TYPE}_create`),
      values: {
        [f(`${ORDER_TYPE}_day`)]: '2026-12-28',
        [f(`${ORDER_TYPE}_reference`)]: reference,
      },
      relations: { [rel(`${ORDER_TYPE}_supplier`)]: ids().cascade },
    },
    line('1'),
    line('2'),
  );
};

interface Seen {
  /** What the person said last, without what the host added. */
  readonly said: string;
  /** What the model was given at each request so far, the newest last. */
  readonly all: readonly string[];
  /** Results of tools since then. */
  readonly results: readonly Record<string, unknown>[];
  /** All of it, as the model has it. */
  readonly talk: string;
}
function seen(conversation: readonly ConversationEntry[]): Seen {
  const last = conversation.findLastIndex((entry) => entry.role === 'user');
  const texts = conversation.flatMap((entry) =>
    entry.role === 'user' ? [entry.text] : [],
  );
  return {
    said: texts.at(-1)!.split('\n\nContext (JSON)')[0]!.split('\n\n').at(-1)!,
    all: texts,
    talk: JSON.stringify(conversation),
    results: conversation
      .slice(last)
      .flatMap((entry) =>
        entry.role === 'tool'
          ? entry.results.map(
              ({ content }) => JSON.parse(content) as Record<string, unknown>,
            )
          : [],
      ),
  };
}

/**
 * "order X": looks two things up, makes order X with two lines, says how it
 * went. "rename X": renames another party. Anything else: "heard".
 */
const answers = (what: Seen): Asked[] | string => {
  const [, order] = /^order (\S+)/mu.exec(what.said) ?? [];
  const [, name] = /^rename (\S+)/mu.exec(what.said) ?? [];
  if (!order && !name) return `heard: ${what.said}`;
  if (what.results.length === 0)
    return [
      // One word, which stands in its contact too: renamed, it is found again.
      resolve('party', order ? NAMES.cascade : 'Lethbridge'),
      resolve('item', NAMES.notebook),
    ];
  if (what.results.length === 2)
    return [
      order
        ? orderPlan(order)
        : plan({
            operationId: op('party_update'),
            target: ids().lethbridge,
            patch: { name },
          }),
    ];
  const { approval, error, execution, reason } = what.results.at(-1)!;
  const outcomes = (
    (execution as { steps?: { outcome: string }[] } | undefined)?.steps ?? []
  ).map(({ outcome }) => outcome);
  return `${String(approval ?? reason ?? error)}; ${outcomes.join(',')}`;
};

let made = 0;
const adapter = (
  think: (what: Seen) => Asked[] | string | Promise<Asked[] | string>,
  modelId = 'made-up',
  /** How much it can read at once; asked for notes, it writes these. */
  small?: { readonly contextTokens: number; readonly notes: string },
): ModelAdapter => ({
  modelId,
  ...(small ? { contextTokens: small.contextTokens } : {}),
  async next({ conversation, signal, tools, onText }) {
    const spent = {
      inputTokens: 100,
      outputTokens: 10,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    };
    if (small && tools.length === 0)
      return { text: small.notes, toolCalls: [], stop: 'end', usage: spent };
    // As a real service does: a tool that was asked for has its result.
    for (const [at, entry] of conversation.entries())
      if (entry.role === 'assistant' && entry.toolCalls.length > 0) {
        const after = conversation[at + 1];
        assert.deepEqual(
          after?.role === 'tool' ? after.results.map(({ id }) => id) : [],
          entry.toolCalls.map(({ id }) => id),
        );
      }
    const said = await new Promise<Asked[] | string>((done, fail) => {
      signal?.addEventListener('abort', () => {
        fail(new Error('aborted'));
      });
      Promise.resolve(think(seen(conversation))).then(done, fail);
    });
    if (typeof said === 'string') onText?.(said);
    return {
      text: typeof said === 'string' ? said : '',
      toolCalls:
        typeof said === 'string'
          ? []
          : said.map((call) => ({
              ...call,
              id: `call-${String((made += 1))}`,
            })),
      stop: typeof said === 'string' ? 'end' : 'tools',
      usage: spent,
    };
  },
});

// ---------------------------------------------------------------- a killed process

class Killed extends Error {
  override readonly name = 'Killed';
}
/** Dies at one moment: before or after the nth thing it does outside itself. */
class Life {
  moments = 0;
  dead = false;
  constructor(readonly until: number) {}
  #moment(): void {
    if (this.dead || this.moments === this.until) {
      this.dead = true;
      throw new Killed();
    }
    this.moments += 1;
  }
  async does<T>(work: () => Promise<T>): Promise<T> {
    this.#moment();
    const done = await work();
    this.#moment();
    return done;
  }
  /** Signs of life do not count, or the moments would not be the same twice. */
  async lives<T>(work: () => Promise<T>): Promise<T> {
    if (this.dead) throw new Killed();
    return work();
  }
}

const mortalStore = (store: RunStore, life: Life): RunStore => ({
  workerId: store.workerId,
  claim: (...asked) =>
    life.dead ? Promise.resolve(null) : store.claim(...asked),
  add: (held, entries) => life.does(() => store.add(held, entries)),
  addTogether: (...asked) => life.does(() => store.addTogether(...asked)),
  together: (held) => life.lives(() => store.together(held)),
  heard: (held) => life.lives(() => store.heard(held)),
  save: (...asked) => life.does(() => store.save(...asked)),
  stopHelpers: (held) => life.lives(() => store.stopHelpers(held)),
  words: (held, after, most) =>
    life.lives(() => store.words(held, after, most)),
  chats: (held, most) => life.lives(() => store.chats(held, most)),
  taskLists: (held) => life.lives(() => store.taskLists(held)),
  tasks: (held, listId) => life.lives(() => store.tasks(held, listId)),
  tell: (...asked) => life.does(() => store.tell(...asked)),
  beginHelper: (...asked) => life.does(() => store.beginHelper(...asked)),
  changeTasks: (...asked) => life.does(() => store.changeTasks(...asked)),
  people: (...asked) => life.lives(() => store.people(...asked)),
  wordsOf: (...asked) => life.lives(() => store.wordsOf(...asked)),
  ask: (...asked) => life.does(() => store.ask(...asked)),
});

/** The same product, with something done around each call of the gateway. */
function around(
  runtime: ComposedApplicationRuntime,
  invoke: <T>(operationId: string, work: () => Promise<T>) => Promise<T>,
  receipt: <T>(work: () => Promise<T>) => Promise<T> = (work) => work(),
): ComposedApplicationRuntime {
  const operationGateway = new Proxy(runtime.operationGateway, {
    get(target, name) {
      const value = Reflect.get(target, name, target) as unknown;
      if (typeof value !== 'function') return value;
      if (name !== 'invoke') return value.bind(target) as unknown;
      return (...input: Parameters<typeof target.invoke>) =>
        invoke((input[1] as { operationId: string }).operationId, () =>
          target.invoke(...input),
        );
    },
  });
  return {
    ...runtime,
    operationGateway,
    agentRuns: {
      ...runtime.agentRuns!,
      receipt: (operationId, key) =>
        receipt(() => runtime.agentRuns!.receipt(operationId, key)),
    },
  };
}

const untilTrue = async (is: () => Promise<boolean>) => {
  for (const began = performance.now(); !(await is());) {
    assert.ok(performance.now() - began < 20_000, 'it never came to that');
    await new Promise((done) => setTimeout(done, 10));
  }
};

// -------------------------------------------------------------------- the page

class Page {
  constructor(
    private readonly url: string,
    private readonly actor: DemoActor,
  ) {}

  post(action: string, body: object, signal?: AbortSignal) {
    return fetch(`${this.url}/?assistant=${action}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-northstar-assistant': '1',
        origin: this.url,
        cookie: cookie(this.actor),
      },
      body: JSON.stringify({ page: '', screen: null, ...body }),
      ...(signal ? { signal } : {}),
    });
  }

  /** Every event of the answer, also while it comes in. */
  async *ask(
    text: string,
    conversation: string | null,
    signal?: AbortSignal,
  ): AsyncGenerator<Card> {
    const response = await this.post(
      'ask',
      conversation === null
        ? { text, startId: randomUUID() }
        : { text, conversation },
      signal,
    );
    assert.equal(response.status, 200);
    let rest = '';
    for await (const chunk of response.body!.pipeThrough(
      new TextDecoderStream(),
    )) {
      rest += chunk;
      const lines = rest.split('\n');
      rest = lines.pop()!;
      for (const line of lines) yield JSON.parse(line) as Card;
    }
  }

  async whole(text: string, conversation: string | null = null) {
    const events: Card[] = [];
    for await (const event of this.ask(text, conversation)) events.push(event);
    return {
      id: String(events[0]!.id),
      events,
      answer: events.findLast(({ type }) => type === 'answer')!,
    };
  }

  /** The answer up to the card that waits for a yes. The page then goes away. */
  async untilCard(text: string, conversation: string | null = null) {
    const gone = new AbortController();
    let id = '';
    for await (const event of this.ask(text, conversation, gone.signal)) {
      if (event.type === 'conversation') id = String(event.id);
      if (event.type === 'answer')
        assert.fail(`no question: ${String(event.text)}`);
      if (event.type === 'plan') {
        gone.abort();
        return { id, card: event };
      }
    }
    return assert.fail('the answer ended without a question');
  }

  async history(conversation: string) {
    const response = await this.post('history', { conversation });
    return response.status === 204
      ? null
      : ((await response.json()) as {
          transcript: Card[];
          pending: Card | null;
          did: Card | null;
          running: boolean;
        });
  }

  async rested(conversation: string) {
    for (let tries = 0; tries < 400; tries += 1) {
      const now = await this.history(conversation);
      if (now && !now.running) return now;
      await new Promise((done) => setTimeout(done, 25));
    }
    return assert.fail('it never came to rest');
  }

  /** Asks for something and has the answer, without looking at a chat. */
  async get(action: string, body: object = {}) {
    const response = await this.post(action, body);
    return {
      status: response.status,
      ...((response.status === 204 ? {} : await response.json()) as {
        id?: string;
        text?: string;
        chats?: { id: string; name: string; group: string; now: string }[];
        tasks?: { taskId: string; title: string; state: string }[];
      }),
    };
  }

  /** What one chat shows, until it rests. */
  async watch(conversation: string, after = 0): Promise<Card[]> {
    const response = await this.post('watch', { conversation, after });
    assert.equal(response.status, 200);
    return (await response.text())
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Card);
  }

  decide(conversation: string, card: Card, approve: boolean) {
    return this.post('decide', {
      conversation,
      planId: card.planId,
      digest: card.digest,
      approve,
    }).then(({ status }) => status);
  }
}

test('the worker of the AI on the real gateway', async (t) => {
  await withAgentWorlds('agent-run-worker', async (worlds) => {
    const world = await worlds.fresh('worker', releaseWithBarrelOrders());
    const pages = rolePool(world.databaseUrl, 'north_star_runtime', 6);
    const working = rolePool(
      world.databaseUrl,
      'north_star_workflow_worker',
      8,
    );
    const admin = new pg.Pool({ connectionString: world.databaseUrl, max: 4 });
    const troubles: unknown[] = [];
    const { runtime } = world;
    const { scope } = runtime.agentRuns!;

    const options = (
      model: ModelAdapter,
      more: Partial<AssistantRunsOptions> = {},
    ): AssistantRunsOptions => ({
      runtime,
      workerPool: working,
      cookies: [cookie('buyer'), cookie('manager')],
      immediateEdits: firstPartyImmediateEdits(),
      businessCalendar: BUSINESS_CALENDAR,
      model: () => Promise.resolve(model),
      pollMilliseconds: 50,
      onTrouble: (error) => troubles.push(error),
      ...more,
    });
    /** A server with its worker: one process. */
    const process = async (
      model: ModelAdapter,
      more: Partial<AssistantRunsOptions> = {},
      kept = true,
    ) => {
      const chosen = options(model, more);
      const runs = kept ? createAssistantRuns(chosen) : null;
      const endpoint = createAssistantEndpoint({
        runtime: chosen.runtime,
        immediateEdits: chosen.immediateEdits,
        businessCalendar: BUSINESS_CALENDAR,
        model: chosen.model,
        company: () =>
          Promise.resolve({ companyId: COMPANY, label: 'Foothills Supply' }),
        aiEmployees: runtime.aiEmployees,
        aiLimits: (cookie, companyId) =>
          runtime.entry.run({ headers: { cookie } }, (view) =>
            runtime.agentRuns!.limitsOf(view, companyId).list(),
          ),
        ...(chosen.somebodyThere
          ? { somebodyThere: chosen.somebodyThere }
          : {}),
        ...(runs ? { runs } : {}),
      });
      const server = createServer((request, response) => {
        endpoint
          .handle(request, response, new URL(request.url!, 'http://local'))
          .catch((error: unknown) => {
            troubles.push(error);
            response.statusCode = 500;
            response.end();
          });
      });
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      const { port } = server.address() as { port: number };
      return {
        page: (actor: DemoActor = 'buyer') =>
          new Page(`http://127.0.0.1:${String(port)}`, actor),
        close: async () => {
          endpoint.close();
          await runs?.close();
          server.closeAllConnections();
          await new Promise((done) => server.close(done));
        },
      };
    };
    const orders = async (reference: string) => {
      const all = await world.list(q(`${ORDER_TYPE}_list`));
      const made = all.filter(
        ({ values }) => values[f(`${ORDER_TYPE}_reference`)] === reference,
      );
      const lines = await Promise.all(
        made.map(({ recordId }) =>
          world.list(q(`${LINE_TYPE}_list`), {
            parentScope: {
              recordId,
              relationId: rel(`${LINE_TYPE}_parent`),
            },
          }),
        ),
      );
      return `${String(made.length)} order, ${String(lines.flat().length)} lines`;
    };
    const wordsOf = async (runId: string, actor: DemoActor = 'buyer') =>
      runtime.entry.run({ headers: { cookie: cookie(actor) } }, (view) =>
        runtime.agentRuns!.ofPerson(view, COMPANY).words(runId, 0, 1000),
      );
    const stateOf = async (runId: string, actor: DemoActor = 'buyer') =>
      runtime.entry.run(
        { headers: { cookie: cookie(actor) } },
        async (view) =>
          (await runtime.agentRuns!.ofPerson(view, COMPANY).open(runId)).run,
      );
    const asPerson = <T>(
      actor: DemoActor,
      clock: RunClock,
      work: (person: AgentRunsOfPerson) => Promise<T>,
    ) =>
      runtime.entry.run({ headers: { cookie: cookie(actor) } }, (view) =>
        work(
          new AgentRunsOfPerson(
            pages,
            trustedContextForRequestRuntimeView(view),
            COMPANY,
            clock,
          ),
        ),
      );
    /** Until it rests, or `enough`. A plan that waits gets its yes. */
    const come = async (
      runId: string,
      enough = () => false,
      patience = 20_000,
    ) => {
      for (const began = performance.now(); ;) {
        const run = await stateOf(runId);
        if (enough() || runStanding(run).now === 'resting') return run;
        for (const wait of run.waits)
          if (wait.state === 'open' && wait.for.kind === 'yes') {
            const { plan } = wait.for;
            await asPerson('buyer', LONG_AGO, (person) =>
              person.add(runId, [
                {
                  event: {
                    kind: 'answered',
                    waitId: wait.waitId,
                    answer: 'yes',
                    plan,
                  },
                },
              ]),
            );
          }
        assert.ok(
          performance.now() - began < patience,
          `it does not come to rest: ${JSON.stringify([run, troubles.map(String)])}`,
        );
        await new Promise((done) => setTimeout(done, 10));
      }
    };
    const limits = <T>(
      actor: DemoActor,
      work: (limits: Limits) => Promise<T>,
    ) =>
      runtime.entry.run({ headers: { cookie: cookie(actor) } }, (view) =>
        work(runtime.agentRuns!.limitsOf(view, COMPANY)),
      );
    const ASK_BEFORE_ORDERS = {
      kinds: 'all',
      recordTypeIds: [ORDER],
      how: 'ask',
      when: 'always',
      above: null,
    } as const;

    t.beforeEach(() => {
      troubles.length = 0;
    });
    try {
      await t.test('no limit: an order is made at once, and said', async () => {
        const app = await process(adapter(answers));
        try {
          const { id, answer, events } = await app.page().whole('order FREE');
          assert.equal(
            answer.text,
            'done at once: no limit of the company asks first; succeeded,succeeded,succeeded',
          );
          assert.equal(await orders('FREE'), '1 order, 2 lines');
          assert.ok(!events.some(({ type }) => type === 'plan'));
          const run = await stateOf(id);
          assert.equal(runStanding(run).now, 'resting');
          assert.equal(run.worker, null);
          // Each deed stands in the books of the gateway under its own key.
          for (const step of run.steps.filter(({ writes }) => writes)) {
            assert.equal(step.key, runStepKey(id, step.no));
            assert.ok(
              await runtime.agentRuns!.receipt(step.tool, step.key),
              step.tool,
            );
          }
          assert.equal(run.steps.filter(({ writes }) => writes).length, 3);
          assert.deepEqual(troubles, []);
        } finally {
          await app.close();
        }
      });

      await t.test('killed at each moment, every deed once', async (t) => {
        // Three ways: at once, after a yes, and under a limit that adds amounts
        // up, where a deed is written with the lead locked. The process dies
        // before or after each thing it does outside itself; another goes on.
        const SUMS = {
          ...ASK_BEFORE_ORDERS,
          kinds: ['moneyMoving'],
          recordTypeIds: 'all',
          above: { currency: 'CAD', amount: 1n },
        } as const;
        for (const [way, limit] of [
          ['KILL', null],
          ['YES', ASK_BEFORE_ORDERS],
          ['SUM', SUMS],
        ] as const)
          await t.test(way, async () => {
            const limitId =
              limit &&
              (await limits('manager', (them) =>
                them.add({ ...limit, limitId: randomUUID() }),
              ));
            const done: string[] = [];
            try {
              for (let until = 0; ; until += 1) {
                assert.ok(until < 200, 'it never got through');
                const reference = `${way}-${String(until)}`;
                const life = new Life(until);
                const runId = randomUUID();
                await asPerson('buyer', LONG_AGO, (person) =>
                  person.begin({ runId, limit: 1_500_000, mayWrite: true }, [
                    {
                      what: 'said',
                      body: {
                        text: `order ${reference}`,
                        screen: null,
                        company: 'Foothills Supply',
                      },
                    },
                  ]),
                );
                const first = createAssistantRuns(
                  options(adapter(answers), {
                    runtime: around(
                      runtime,
                      (_operation, work) => life.does(work),
                      (work) => life.lives(work),
                    ),
                    store: mortalStore(
                      new AgentRunWorker(
                        working,
                        scope,
                        randomUUID(),
                        LONG_AGO,
                      ),
                      life,
                    ),
                    pollMilliseconds: 20,
                    onTrouble: () => undefined,
                  }),
                );
                await come(runId, () => life.dead).finally(() => first.close());
                const second = life.dead
                  ? createAssistantRuns(options(adapter(answers)))
                  : null;
                const run = await come(runId).finally(() => second?.close());
                assert.equal(
                  await orders(reference),
                  '1 order, 2 lines',
                  `killed at moment ${String(until)}`,
                );
                assert.deepEqual(
                  run.steps
                    .filter(({ writes }) => writes)
                    .map(({ state }) => state),
                  ['done', 'done', 'done'],
                );
                const said = (await wordsOf(runId)).filter(
                  ({ what, body }) =>
                    what === 'card' && (body as Card).type === 'answer',
                );
                assert.equal(said.length, 1);
                assert.match(
                  String((said[0]!.body as Card).text),
                  /; succeeded,succeeded,succeeded$/u,
                );
                done.push(reference);
                if (!life.dead) break;
              }
              t.diagnostic(`${String(done.length - 1)} moments`);
              assert.ok(done.length > 15, String(done.length));
              assert.deepEqual(troubles, []);
            } finally {
              if (limitId)
                await limits('manager', (them) => them.lift(limitId));
            }
          });
      });

      await t.test('an open yes survives a restart', async () => {
        const limitId = await limits('manager', (them) =>
          them.add({ ...ASK_BEFORE_ORDERS, limitId: randomUUID() }),
        );
        const before = await process(adapter(answers));
        const { id, card } = await before.page().untilCard('order PATIENT');
        // Nothing else: several steps or a new record ask nobody by themselves.
        assert.deepEqual(card.reasons, [
          'Your company wants a person to say yes to this.',
        ]);
        await before.close();
        assert.equal((await stateOf(id)).worker, null);
        const app = await process(adapter(answers));
        try {
          const page = app.page();
          const open = await page.history(id);
          assert.deepEqual(open!.pending, card);
          assert.equal(open!.running, true);
          assert.equal(await orders('PATIENT'), '0 order, 0 lines');
          // Not theirs, not that plan: nothing happens.
          const theirs = await app.page('manager').whole('hello', id);
          assert.notEqual(theirs.id, id);
          assert.equal(theirs.answer.text, 'heard: hello');
          assert.equal(await app.page('manager').decide(id, card, true), 409);
          assert.equal(
            await page.decide(id, { ...card, digest: 'x' }, true),
            409,
          );
          assert.equal(await page.decide(id, card, true), 204);
          const now = await page.rested(id);
          assert.equal(await orders('PATIENT'), '1 order, 2 lines');
          assert.match(
            String(now.transcript.at(-1)!.text),
            /^approved by the person; succeeded,succeeded,succeeded$/u,
          );
          // A yes counts once.
          assert.equal(await page.decide(id, card, true), 409);

          // A no does nothing; so does writing something else.
          const no = await page.untilCard('order NO', id);
          assert.equal(await page.decide(id, no.card, false), 204);
          assert.match(
            String((await page.rested(id)).transcript.at(-1)!.text),
            /^declined by the person; $/u,
          );
          const other = await page.untilCard('order OTHER', id);
          const { answer } = await page.whole('leave it', id);
          assert.equal(answer.text, 'heard: leave it');
          assert.equal(await page.decide(id, other.card, true), 409);
          for (const reference of ['NO', 'OTHER'])
            assert.equal(await orders(reference), '0 order, 0 lines');
          assert.deepEqual(troubles, []);
        } finally {
          await app.close();
          await limits('manager', (them) => them.lift(limitId));
        }
      });

      await t.test(
        'a question written while the page is reading comes whole: its card is never shown without it',
        async () => {
          const limitId = await limits('manager', (them) =>
            them.add({ ...ASK_BEFORE_ORDERS, limitId: randomUUID() }),
          );
          const go = Promise.withResolvers<undefined>();
          // Between how the chat stands and its words, once.
          let between: (() => Promise<unknown>) | null = null;
          const app = await process(
            adapter(async (what) => {
              await go.promise;
              return answers(what);
            }),
            {
              runtime: {
                ...runtime,
                agentRuns: {
                  ...runtime.agentRuns!,
                  ofPerson: (view, companyId) =>
                    new Proxy(runtime.agentRuns!.ofPerson(view, companyId), {
                      get(target, name) {
                        const value = Reflect.get(
                          target,
                          name,
                          target,
                        ) as unknown;
                        if (typeof value !== 'function') return value;
                        if (name !== 'words')
                          return value.bind(target) as unknown;
                        return async (
                          ...asked: Parameters<typeof target.words>
                        ) => {
                          const now = between;
                          between = null;
                          await now?.();
                          return target.words(...asked);
                        };
                      },
                    }),
                },
              },
            },
          );
          try {
            const page = app.page();
            const { id } = await page.get('say', {
              text: 'order BETWEEN',
              startId: randomUUID(),
            });
            between = async () => {
              go.resolve(undefined);
              await untilTrue(
                async () => runStanding(await stateOf(id!)).now === 'needsYes',
              );
            };
            const open = (await page.history(id!))!;
            assert.equal(between, null);
            const card = open.transcript.find(({ type }) => type === 'plan');
            assert.ok(card);
            assert.deepEqual(open.pending, card);
            assert.equal(await page.decide(id!, card, false), 204);
            await page.rested(id!);
            assert.deepEqual(troubles, []);
          } finally {
            go.resolve(undefined);
            await app.close();
            await limits('manager', (them) => them.lift(limitId));
          }
        },
      );

      await t.test(
        'a closed page stops nothing; words are read while it works; one slow chat holds up no other',
        async () => {
          const gate = Promise.withResolvers<undefined>();
          const read: (readonly string[])[] = [];
          const app = await process(
            adapter(async (what) => {
              if (!what.all.some((text) => text.startsWith('slow')))
                return answers(what);
              read.push(what.all.map((text) => text.split('\n')[0]!));
              if (read.length > 1) return answers(what);
              await gate.promise;
              return [resolve('party', NAMES.cascade)];
            }),
          );
          try {
            const page = app.page();
            const gone = new AbortController();
            let id = '';
            for await (const event of page.ask('slow', null, gone.signal)) {
              id ||= String(event.id);
              if (event.label === 'Thinking') break;
            }
            gone.abort();
            assert.equal((await page.history(id))!.running, true);
            const other = await page.whole('hello');
            assert.equal(other.answer.text, 'heard: hello');
            // Today this was refused with 409.
            const more = page.whole('and this too', id);
            while ((await stateOf(id)).unread === 0)
              await new Promise((done) => setTimeout(done, 5));
            gate.resolve(undefined);
            assert.equal((await more).answer.text, 'heard: and this too');
            assert.deepEqual(read, [['slow'], ['slow', 'and this too']]);
            assert.deepEqual(
              (await page.rested(id)).transcript.map(({ type, text }) => [
                type,
                text,
              ]),
              [
                ['said', 'slow'],
                ['said', 'and this too'],
                ['answer', 'heard: and this too'],
              ],
            );
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }
        },
      );

      await t.test('Stop, then "do this instead"', async () => {
        let deeds = 0;
        let pressed: Promise<unknown> | null = null;
        let thinking = false;
        const given: string[] = [];
        let id = '';
        const model = adapter((what) =>
          what.said.startsWith('hang')
            ? new Promise<string>(() => {
                thinking = true;
              })
            : (given.push(what.all.at(-1)!), answers(what)),
        );
        /** The most the last call can have cost, as the meter reckons it. */
        let most = 0;
        const app = await process(
          {
            ...model,
            next: (request) => {
              most =
                estimateInputTokens(request) *
                ASSISTANT_DEFAULT_PRICES.cacheWrite;
              return model.next(request);
            },
          },
          {
            // The person presses while the first of three deeds is done.
            runtime: around(runtime, async (_operation, work) => {
              const done = await work();
              deeds += 1;
              if (deeds === 1) {
                pressed = page.post('stop', { conversation: id });
                await pressed;
                await new Promise((later) => setTimeout(later, 50));
              }
              return done;
            }),
          },
        );
        const page = app.page();
        try {
          for await (const event of page.ask('order HALF', null)) {
            id ||= String(event.id);
            if (event.type === 'answer') {
              assert.equal(event.stop, 'stopped');
              assert.match(
                String(event.text),
                /anything already done stays done and was checked\.$/u,
              );
            }
          }
          assert.ok(pressed);
          assert.equal(await orders('HALF'), '1 order, 0 lines');
          const instead = await page.whole('order INSTEAD', id);
          assert.equal(instead.id, id);
          assert.match(String(instead.answer.text), /succeeded$/u);
          assert.equal(await orders('INSTEAD'), '1 order, 2 lines');
          // What was stopped does not happen after all.
          assert.equal(await orders('HALF'), '1 order, 0 lines');

          // While the model thinks: the call is broken off, not waited for.
          const hanging = page.whole('hang', id);
          for (const began = performance.now(); ;) {
            const run = await stateOf(id);
            // It may still be held from the word before, and `hang` not there.
            if (run.worker !== null && (run.unread > 0 || !run.asleep)) break;
            assert.ok(
              performance.now() - began < 60_000,
              `nobody took it up: ${JSON.stringify(run).slice(0, 3000)}`,
            );
            await new Promise((done) => setTimeout(done, 5));
          }
          const stopped = performance.now();
          await page.post('stop', { conversation: id });
          const after = page.whole('something else', id);
          assert.equal((await after).answer.text, 'heard: something else');
          // It knows what it is instead of.
          assert.match(
            given.at(-1)!,
            /then stopped you\. Do not do it: "hang"/u,
          );
          assert.ok(performance.now() - stopped < 2_000);
          await hanging;
          // STOP-CALL-1: a call that is broken off is paid: more than an answer.
          const spent = async () => (await stateOf(id)).spent;
          const begun = await spent();
          await page.whole('what', id);
          const answer = (await spent()) - begun;
          assert.ok(answer > 0);
          thinking = false;
          const broken = page.whole('hang on', id);
          await untilTrue(() => Promise.resolve(thinking));
          await page.post('stop', { conversation: id });
          await broken;
          await page.rested(id);
          const cost = (await spent()) - begun - answer;
          assert.ok(
            cost > answer,
            'the call that a Stop broke off cost nothing',
          );
          assert.ok(
            cost <= most + 1,
            `it is counted more than once: ${String(cost)} of ${String(most)}`,
          );
          assert.deepEqual(troubles, []);
        } finally {
          await app.close();
        }
      });

      await t.test(
        'an answer paid for is counted, also when the database is away for a moment',
        async () => {
          let away = false;
          // The worker's own connections; the first sign of life after that fails.
          const shaky = new Proxy(working, {
            get: (pool, key) => {
              const value = Reflect.get(pool, key) as unknown;
              if (key !== 'connect')
                return typeof value === 'function'
                  ? (value.bind(pool) as unknown)
                  : value;
              return async () => {
                const client = await pool.connect();
                const { query, release } = client;
                client.query = ((...asked: unknown[]) => {
                  if (away && /agent_run_heard/u.test(JSON.stringify(asked))) {
                    away = false;
                    return Promise.reject(new Error('the database is away'));
                  }
                  return (query as (...all: unknown[]) => unknown).apply(
                    client,
                    asked,
                  );
                }) as typeof client.query;
                client.release = (error) => {
                  Object.assign(client, { query, release });
                  release.call(client, error);
                };
                return client;
              };
            },
          });
          const [asked, answered] = [
            Promise.withResolvers<undefined>(),
            Promise.withResolvers<undefined>(),
          ];
          const app = await process(
            adapter(async (what) => {
              if (!what.said.startsWith('a dear one')) return answers(what);
              asked.resolve(undefined);
              await answered.promise;
              return 'a dear answer';
            }),
            { workerPool: shaky },
          );
          try {
            const page = app.page();
            const { id } = await page.whole('hello');
            const spent = async () => (await stateOf(id)).spent;
            const before = await spent();
            const dear = page.whole('a dear one', id);
            await asked.promise;
            // Stopped from elsewhere: this worker hears of it when it writes.
            await asPerson(
              'buyer',
              (now) => now,
              (person) => person.add(id, [{ event: { kind: 'stopAsked' } }]),
            );
            away = true;
            answered.resolve(undefined);
            await dear;
            await page.rested(id);
            assert.equal(away, false, 'the database was never away');
            assert.ok((await spent()) > before, 'what was paid is forgotten');
            assert.deepEqual(troubles.map(String), [
              'Error: the database is away',
            ]);
          } finally {
            await app.close();
          }
        },
      );

      await t.test('a right taken away in the middle', async () => {
        const right = async (held: boolean) => {
          const { rowCount } = await admin.query(
            `UPDATE platform.current_policy_permission_grants
                SET revoked_at=${held ? 'NULL' : 'transaction_timestamp()'}
              WHERE permission_id LIKE '%${LINE_TYPE}_create%'`,
          );
          assert.ok(rowCount! > 0, 'no such right');
        };
        let deeds = 0;
        const app = await process(adapter(answers), {
          runtime: around(runtime, async (_operation, work) => {
            const done = await work();
            deeds += 1;
            if (deeds === 1) await right(false);
            return done;
          }),
        });
        try {
          const { id, answer } = await app.page().whole('order REVOKED');
          assert.match(String(answer.text), /; succeeded,failed,not-run$/u);
          assert.equal(await orders('REVOKED'), '1 order, 0 lines');
          assert.deepEqual(
            (await stateOf(id)).steps
              .filter(({ writes }) => writes)
              .map(({ state }) => state),
            ['done', 'refused'],
          );
          assert.deepEqual(troubles, []);
        } finally {
          await right(true);
          await app.close();
        }
      });

      await t.test(
        'a limit that forbids, and one that comes in the middle',
        async () => {
          const never = { ...ASK_BEFORE_ORDERS, how: 'never' } as const;
          const app = await process(adapter(answers));
          try {
            const limitId = await limits('manager', (them) =>
              them.add({ ...never, limitId: randomUUID() }),
            );
            const { answer } = await app.page().whole('order FORBIDDEN');
            assert.match(
              String(answer.text),
              /^Your company does not let the AI do this/u,
            );
            assert.equal(await orders('FORBIDDEN'), '0 order, 0 lines');
            // About orders only: something else is still done at once.
            const renamed = await app.page().whole('rename Kept');
            assert.match(String(renamed.answer.text), /; succeeded$/u);
            assert.equal(
              await limits('manager', (them) => them.lift(limitId)),
              true,
            );
            assert.equal(
              await limits('manager', (them) => them.lift(limitId)),
              false,
            );
            assert.match(
              String((await app.page().whole('order LIFTED')).answer.text),
              /succeeded$/u,
            );
          } finally {
            await app.close();
          }
          // Set after the first of three deeds: the other two are not done.
          let limitId: string | null = null;
          const late = await process(adapter(answers), {
            runtime: around(runtime, async (_operation, work) => {
              const done = await work();
              limitId ??= await limits('manager', (them) =>
                them.add({
                  ...never,
                  limitId: randomUUID(),
                  recordTypeIds: [`${NS}:entity.${LINE_TYPE}`],
                }),
              );
              return done;
            }),
          });
          try {
            const { answer } = await late.page().whole('order LATE');
            assert.match(String(answer.text), /; succeeded,not-run,not-run$/u);
            assert.equal(await orders('LATE'), '1 order, 0 lines');
            assert.deepEqual(troubles, []);
          } finally {
            await late.close();
            await limits('manager', (them) => them.lift(limitId!));
          }
        },
      );

      await t.test(
        'an AI cannot change limits, nor can who is no owner',
        async () => {
          const manager = { headers: { cookie: cookie('manager') } };
          const helper = await runtime.aiEmployees.create(manager, 'Helper');
          await runtime.aiEmployees.assignRole(
            manager,
            helper,
            'local-demo-full-release',
            null,
          );
          const { entry } = await runtime.aiEmployees.open(
            manager,
            helper,
            COMPANY,
          );
          const mine = await limits('manager', (them) =>
            them.add({ ...ASK_BEFORE_ORDERS, limitId: randomUUID() }),
          );
          const code = (work: Promise<unknown>) =>
            work.then(
              () => 'done',
              (error: { code?: string }) => error.code ?? String(error),
            );
          for (const change of [
            (them: Limits): Promise<unknown> =>
              them.add({ ...ASK_BEFORE_ORDERS, limitId: randomUUID() }),
            (them: Limits): Promise<unknown> => them.lift(mine),
          ]) {
            // The AI employee, with every right of its owner, for that owner.
            assert.equal(
              await code(
                entry.run(manager, (view) =>
                  change(runtime.agentRuns!.limitsOf(view, COMPANY)),
                ),
              ),
              '42501',
            );
            await admin.query(
              "UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp() WHERE permission_id='northstar.runtime:permission.ai_employee_manage'",
            );
            assert.equal(await code(limits('buyer', change)), '42501');
            await admin.query(
              "UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id='northstar.runtime:permission.ai_employee_manage'",
            );
          }
          // The worker's login may read, and nothing else; no login has the table.
          for (const [pool, statement] of [
            [
              working,
              `SELECT platform.agent_limit_add('${COMPANY}',gen_random_uuid(),NULL,NULL,'ask',false,NULL,NULL,NULL,NULL,NULL,NULL)`,
            ],
            [
              working,
              `SELECT platform.agent_limit_lift('${COMPANY}','${mine}')`,
            ],
            [working, 'SELECT * FROM platform.agent_limits'],
            [pages, 'SELECT * FROM platform.agent_limits'],
            [pages, 'UPDATE platform.agent_limits SET lifted_at=now()'],
          ] as const)
            assert.equal(await code(pool.query(statement)), '42501', statement);
          // Lifted, never removed or rewritten, also by who may do everything.
          assert.equal(
            await limits('manager', (them) => them.lift(mine)),
            true,
          );
          for (const statement of [
            'DELETE FROM platform.agent_limits',
            'UPDATE platform.agent_limits SET lifted_by=NULL,lifted_at=NULL',
            "UPDATE platform.agent_limits SET how='never'",
          ])
            assert.equal(
              await code(admin.query(statement)),
              '55000',
              statement,
            );
          assert.deepEqual(await limits('manager', (them) => them.list()), []);
        },
      );

      // ------------------------------------------- chats among themselves

      const call = (name: string, input: object = {}): Asked => ({
        name,
        input,
      });
      /** "lead X" opens a chat for X and says what came of it; "job X" is X. */
      const together = (what: Seen): Asked[] | string => {
        const told = /"text":"job (\S+?)"/u.exec(what.said);
        if (told)
          return what.results.length === 0
            ? [resolve('party', NAMES.cascade)]
            : `found ${told[1]!}`;
        const answer = /"text":"found (\S+?)"/u.exec(what.said);
        if (answer) return `it says: ${answer[1]!}`;
        const [, job] = /^lead (\S+)/mu.exec(what.said) ?? [];
        if (!job) return `heard: ${what.said}`;
        const [opened] = what.results;
        if (!opened)
          return [
            call('chat_open', {
              name: `Look for ${job}`,
              request: `job ${job}`,
            }),
          ];
        if (what.results.length === 1)
          return [call('chat_wait', { chat: opened.chat })];
        return 'the wait is over';
      };

      await t.test(
        'a chat opens another, waits for it and has its answer; killed anywhere, once',
        async () => {
          const until = async (id: string) => {
            for (const began = performance.now(); ;) {
              const { chats } = await page.get('chats');
              const lead = chats!.find((chat) => chat.id === id);
              if (lead?.now === 'resting') return chats!;
              assert.ok(
                performance.now() - began < 20_000,
                JSON.stringify(chats),
              );
              await new Promise((done) => setTimeout(done, 20));
            }
          };
          const app = await process(adapter(together));
          const page = app.page();
          try {
            const { id } = await page.get('say', { text: 'lead TRUCK' });
            const chats = await until(id!);
            const shown = (await page.history(id!))!.transcript;
            assert.deepEqual(
              shown.map(({ type, name, text }) => [type, name, text]),
              [
                ['said', undefined, 'lead TRUCK'],
                ['told', 'Look for TRUCK', 'job TRUCK'],
                ['heard', 'Look for TRUCK', 'found TRUCK'],
                ['answer', undefined, 'it says: TRUCK'],
              ],
            );
            const helper = chats.find(({ name }) => name === 'Look for TRUCK')!;
            assert.deepEqual([helper.group, helper.now], ['done', 'done']);
            const theirs = (await page.history(helper.id))!.transcript;
            assert.deepEqual(
              theirs.map(({ type, name, text }) => [type, name, text]),
              [
                ['heard', 'lead TRUCK', 'job TRUCK'],
                ['answer', undefined, 'found TRUCK'],
              ],
            );
            // Its part is done: it takes no word any more, and says where to go.
            const more = await page.get('say', {
              conversation: helper.id,
              text: 'and now?',
            });
            assert.equal(more.status, 409);
            assert.match(more.text!, /Go on in the chat that opened it/u);
            // Nobody else sees any of it.
            const others = (await app.page('manager').get('chats')).chats!;
            assert.ok(
              !others.some((chat) => chats.some((c) => c.id === chat.id)),
            );
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }

          // The process dies before or after each thing that it writes.
          for (let until = 0; ; until += 1) {
            const life = new Life(until);
            const name = `KILLED${String(until)}`;
            const first = createAssistantRuns(
              options(adapter(together), {
                store: mortalStore(
                  new AgentRunWorker(working, scope, randomUUID(), LONG_AGO),
                  life,
                ),
                onTrouble: () => undefined,
              }),
            );
            const runId = randomUUID();
            await asPerson('buyer', LONG_AGO, (person) =>
              person.begin(
                { runId, limit: 1_000_000, mayWrite: true, title: name },
                [
                  {
                    what: 'said',
                    body: {
                      text: `lead ${name}`,
                      page: '',
                      screen: null,
                      company: 'Foothills Supply',
                    },
                  },
                ],
              ),
            );
            await come(runId, () => life.dead).finally(() => first.close());
            const next = createAssistantRuns(options(adapter(together)));
            await come(runId).finally(() => next.close());
            const words = await wordsOf(runId);
            const told = words.filter(({ what }) => what === 'told');
            assert.deepEqual(
              told.map(({ body }) => (body as { text: string }).text),
              [`job ${name}`, `found ${name}`],
              `killed at ${String(until)}`,
            );
            assert.equal((await stateOf(runId)).helpers.length, 1);
            if (!life.dead) break;
          }

          // A chat that could not pay for its own first words is not opened.
          const poor = createAssistantRuns(options(adapter(together)));
          const runId = randomUUID();
          await asPerson('buyer', LONG_AGO, (person) =>
            person.begin({ runId, limit: 500_000, mayWrite: true }, [
              {
                what: 'said',
                body: {
                  text: 'lead POOR',
                  page: '',
                  screen: null,
                  company: 'Foothills Supply',
                },
              },
            ]),
          );
          await come(runId).finally(() => poor.close());
          assert.equal((await stateOf(runId)).helpers.length, 0);
          assert.match(
            JSON.stringify(await wordsOf(runId)),
            /too little money is left in this chat/u,
          );
        },
      );

      await t.test(
        'a chat with an AI employee asks the limits too, whatever its settings allow',
        async () => {
          const owner = { headers: { cookie: cookie('manager') } };
          const { aiEmployees } = runtime;
          const rae = await aiEmployees.create(owner, 'Rae');
          await aiEmployees.assignRole(
            owner,
            rae,
            'local-demo-full-release',
            null,
          );
          const { settings } = await aiEmployees.settings(owner, rae);
          await aiEmployees.setSettings(owner, rae, {
            ...settings,
            confirmation: Object.fromEntries(
              Object.keys(settings.confirmation).map((kind) => [kind, 'run']),
            ) as typeof settings.confirmation,
          });
          /** A stock document that is ready to be posted. */
          const draft = async () => {
            const recordId = randomUUID();
            const at = new Date().toISOString();
            await world.create(
              'inventory_transaction',
              {
                actor_id: 'arranged',
                recorded_at: at,
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${NS}:option.inventory_transaction_state_draft`,
                effective_at: at,
                reason_code: 'SETUP',
                reason_narrative: 'Made up',
                type: `${NS}:option.inventory_transaction_type_adjustment`,
              },
              {},
              recordId,
            );
            await world.create(
              'inventory_transaction_line',
              {
                from_location_id: null,
                to_location_id: ids().calgary,
                item_id: ids().notebook,
                line_number: '1',
                quantity: '1',
                unit_id: 'EA',
              },
              { transaction: recordId },
            );
            return recordId;
          };
          const posted = async (recordId: string) =>
            String(
              (await world.read('inventory_transaction', recordId)).values[
                f('inventory_transaction_state')
              ],
            ).endsWith('_posted');
          const posts = (what: Seen): Asked[] | string => {
            const which = /^post (.+)$/mu.exec(what.said)![1]!.split(' ');
            if (what.results.length === 0)
              return which.map((recordId) => ({
                name: 'erp_query',
                input: {
                  queryId: q('inventory_transaction_get'),
                  arguments: { recordId },
                },
              }));
            if (what.results.length === which.length)
              return [
                plan(
                  ...which.map((target) => ({
                    operationId: op('inventory_transaction_post'),
                    target,
                  })),
                ),
              ];
            const last = what.results.at(-1)!;
            // What a setting lets it do, this AI does itself.
            if (String(last.next).startsWith('call erp_execute'))
              return [
                {
                  name: 'erp_execute',
                  input: {
                    planId: last.planId,
                    executionIdempotencyKey: randomUUID(),
                  },
                },
              ];
            const { steps = [] } = (last.execution ?? last) as {
              steps?: { outcome: string; error?: string }[];
            };
            return [
              String(last.reason ?? last.error ?? 'done'),
              ...steps.map(({ outcome, error = '' }) => `${outcome} ${error}`),
            ].join('; ');
          };
          let after = (): Promise<unknown> => Promise.resolve();
          const app = await process(adapter(posts), {
            runtime: around(runtime, async (_operation, work) => {
              const done = await work();
              await after();
              return done;
            }),
          });
          const page = app.page();
          const ask = async (...which: string[]) => {
            const response = await page.post('ask', {
              text: `post ${which.join(' ')}`,
              startId: randomUUID(),
              employee: rae,
            });
            const events: Card[] = [];
            let rest = '';
            for await (const chunk of response.body!.pipeThrough(
              new TextDecoderStream(),
            )) {
              rest += chunk;
              const lines = rest.split('\n');
              rest = lines.pop()!;
              for (const line of lines) {
                const event = JSON.parse(line) as Card;
                events.push(event);
                if (event.type === 'plan')
                  assert.equal(
                    await page.decide(String(events[0]!.id), event, true),
                    204,
                  );
              }
            }
            return {
              asked: events.filter(({ type }) => type === 'plan').length,
              text: String(
                events.findLast(({ type }) => type === 'answer')!.text,
              ),
            };
          };
          const NEVER = {
            kinds: ['moneyMoving'],
            recordTypeIds: 'all',
            how: 'never',
            when: 'always',
            above: null,
          } as const;
          const under = async (
            limit: Omit<Parameters<Limits['add']>[0], 'limitId'>,
            work: () => Promise<void>,
          ) => {
            const limitId = await limits('manager', (them) =>
              them.add({ ...limit, limitId: randomUUID() }),
            );
            await work().finally(() =>
              limits('manager', (them) => them.lift(limitId)),
            );
          };
          try {
            // Its settings let it post by itself.
            const free = await draft();
            const alone = await ask(free);
            assert.equal(alone.asked, 0);
            assert.equal(await posted(free), true, alone.text);

            const one = await draft();
            await under(NEVER, async () => {
              const { asked, text } = await ask(one);
              assert.equal(asked, 0);
              assert.match(text, /^Your company does not let the AI do this/u);
              assert.equal(await posted(one), false);
            });
            await under({ ...NEVER, how: 'ask' }, async () => {
              assert.equal((await ask(one)).asked, 1, 'nobody was asked');
              assert.equal(await posted(one), true);
            });

            // One that comes after the first of two deeds stops the second.
            const [first, second] = [await draft(), await draft()];
            let late: string | null = null;
            after = async () => {
              late ??= await limits('manager', (them) =>
                them.add({ ...NEVER, limitId: randomUUID() }),
              );
            };
            const { text } = await ask(first, second);
            await limits('manager', (them) => them.lift(late!));
            assert.match(
              text,
              /; succeeded ; not-run Your company does not let the AI do this/u,
            );
            assert.deepEqual(
              [await posted(first), await posted(second)],
              [true, false],
            );
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }
        },
      );

      await t.test(
        'nobody is in the chat when its page is closed, whoever wrote last',
        async () => {
          let time = 0;
          const there = new SomebodyThere(() => time);
          const limitId = await limits('manager', (them) =>
            them.add({
              ...ASK_BEFORE_ORDERS,
              when: 'nobodyThere',
              limitId: randomUUID(),
            }),
          );
          let looks = (): Promise<unknown> => Promise.resolve();
          /** The work takes an hour; now and then a page asks, or none does. */
          const slow = (think: typeof answers) => async (what: Seen) => {
            const next = think(what);
            if (
              Array.isArray(next) &&
              next.some(({ name }) => name === 'erp_plan')
            )
              for (let minutes = 0; minutes < 60; minutes += 1) {
                time += 60_000;
                await looks();
              }
            return next;
          };
          /** Has another chat look first, then makes the order itself. */
          const afterHelper = (what: Seen) =>
            /^lead (\S+)/mu.test(what.said) || what.said.includes('"text":"job')
              ? together(what)
              : /"text":"found (\S+?)"/u.test(what.said)
                ? answers({
                    ...what,
                    said: `order ${/"text":"found (\S+?)"/u.exec(what.said)![1]!}`,
                  })
                : answers(what);
          const app = await process(adapter(slow(afterHelper)), {
            somebodyThere: there,
          });
          const page = app.page();
          const ends = async (id: string) => {
            for (const began = performance.now(); ;) {
              // The list alone: that a page is open somewhere is not enough.
              const { chats } = await page.get('chats');
              const { now } = chats!.find((chat) => chat.id === id)!;
              if (now === 'resting' || now === 'needsYes') return now;
              assert.ok(performance.now() - began < 20_000, now);
              await new Promise((done) => setTimeout(done, 20));
            }
          };
          try {
            for (const [words, name] of [
              ['order', 'GONE'],
              ['lead', 'HELPED'],
            ] as const) {
              looks = () => Promise.resolve();
              const closed = await page.get('say', {
                text: `${words} ${name}`,
              });
              assert.equal(await ends(closed.id!), 'needsYes', name);
              assert.equal(await orders(name), '0 order, 0 lines');
              const id = randomUUID();
              looks = () => page.get('chats', { follows: id });
              await page.get('say', { startId: id, text: `${words} ${name}2` });
              assert.equal(await ends(id), 'resting', name);
              assert.equal(await orders(`${name}2`), '1 order, 2 lines');
              // Somebody else who names this chat is not in it.
              looks = () => app.page('manager').get('chats', { follows: id });
              await page.get('say', {
                conversation: id,
                text: `order ${name}3`,
              });
              assert.equal(await ends(id), 'needsYes', name);
            }
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
            await limits('manager', (them) => them.lift(limitId));
          }
        },
      );

      const beginWith = (runId: string, text: string) =>
        asPerson('buyer', LONG_AGO, (person) =>
          person.begin({ runId, limit: null, mayWrite: true }, [
            {
              what: 'said',
              body: {
                text,
                page: '',
                screen: null,
                company: 'Foothills Supply',
              },
            },
          ]),
        );

      await t.test(
        'over 600 calls, more talk than the model can read at once, and a death in the middle: it goes on to the end',
        async (t) => {
          const LAST = 620;
          const RULE = 'Only what Cascade sent counts';
          const life = new Life(Infinity);
          let most = 0;
          /** Knows only what it is given: the last page that it looked up. */
          const reader = (dies: boolean) =>
            adapter(
              ({ talk }) => {
                most = Math.max(most, talk.length);
                assert.ok(talk.includes(RULE), 'the words of the person');
                const last = Math.max(
                  0,
                  ...[...talk.matchAll(/page (\d+) of/gu)].map((m) =>
                    Number(m[1]),
                  ),
                );
                if (dies && last >= 310) life.dead = true;
                if (last >= LAST) return `read ${String(last)}`;
                return Array.from({ length: 10 }, (_, i) =>
                  resolve('party', `page ${String(last + i + 1)} of all`),
                );
              },
              'made-up',
              { contextTokens: 60_000, notes: 'Pages are read in order.' },
            );
          const runId = randomUUID();
          await beginWith(runId, `Read every page. ${RULE}.`);
          const began = performance.now();
          const first = createAssistantRuns(
            options(reader(true), {
              store: mortalStore(
                new AgentRunWorker(working, scope, randomUUID(), LONG_AGO),
                life,
              ),
              onTrouble: () => undefined,
            }),
          );
          await come(runId, () => life.dead, 240_000).finally(() =>
            first.close(),
          );
          assert.ok(life.dead);
          const app = await process(reader(false));
          try {
            const run = await come(runId, undefined, 240_000);
            t.diagnostic(
              `${String(run.steps.length)} calls in ${((performance.now() - began) / 1000).toFixed(0)} s; the talk was at most ${String(most)} letters`,
            );
            assert.ok(run.steps.length >= LAST);
            const open = (await app.page().history(runId))!;
            assert.equal(open.running, false);
            assert.deepEqual(
              open.transcript.map(({ type, text }) => [type, text]),
              [
                ['said', `Read every page. ${RULE}.`],
                ['answer', `read ${String(LAST)}`],
              ],
            );
            // Nothing of the history is gone: each call and its result.
            const { rows } = await admin.query<{ what: string; n: number }>(
              'SELECT what,count(*)::integer AS n FROM platform.agent_run_contents WHERE run_id=$1 AND body IS NOT NULL GROUP BY what',
              [runId],
            );
            const kept = new Map(rows.map(({ what, n }) => [what, n]));
            assert.ok(kept.get('result')! >= LAST);
            assert.ok(kept.get('summed')! >= 1, 'it was summed up');
            const saves = await admin.query<{ talk: number | null }>(
              'SELECT talk_from AS talk FROM platform.agent_run_saves WHERE run_id=$1',
              [runId],
            );
            assert.equal(saves.rowCount, 1);
            // It listens as before.
            const more = await app.page().whole('and now?', runId);
            assert.equal(more.answer.text, `read ${String(LAST)}`);
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }
        },
      );

      await t.test(
        'the same answer again and again: another way, and then the person',
        async () => {
          /** "stubborn" never listens; "wise" does, "led" is a chat of a chat. */
          const round = (what: Seen): Asked[] | string => {
            if (/^ask the other/mu.test(what.said))
              return what.results.length === 0
                ? [
                    call('chat_open', {
                      name: 'Stubborn',
                      request: 'stubborn please',
                    }),
                  ]
                : [call('chat_wait', { chat: what.results[0]!.chat })];
            const last = JSON.stringify(what.results.at(-1) ?? null);
            if (what.said.startsWith('wise') && /"host":/u.test(last))
              return [resolve('party', NAMES.cascade)];
            if (what.said.startsWith('wise') && last.includes(NAMES.cascade))
              return `found another way after ${String(what.results.length)}`;
            return /^(?:wise|stubborn)|"text":"stubborn/u.test(what.said)
              ? [resolve('party', 'Nobody')]
              : `heard: ${what.said}`;
          };
          const app = await process(adapter(round));
          try {
            const page = app.page();
            const wise = await page.whole('wise');
            // The first answer is news. Told with the fourth repeat, the fifth
            // result; the sixth is of the other way.
            assert.equal(wise.answer.text, 'found another way after 6');

            const { id, answer } = await page.whole('stubborn');
            assert.match(String(answer.text), /Tell me how to go on/u);
            const run = await stateOf(id);
            assert.equal(run.steps.length, 1 + RUN_LIMITS.circle);
            assert.equal(runStanding(run).now, 'waitsForPerson');
            // What the person says is an answer to it, and it begins afresh.
            const after = await page.whole('leave it', id);
            assert.equal(after.answer.text, 'heard: leave it');
            assert.equal((await stateOf(id)).same, 0);

            // Nobody sits at a chat that a chat opened: its opener is told.
            const lead = await page.whole('ask the other');
            assert.match(
              JSON.stringify(lead.events),
              /what I ask brings the same answer again and again/u,
            );
            const helper = (await stateOf(lead.id)).helpers[0]!;
            assert.equal(
              runStanding(await stateOf(helper.runId)).now,
              'failed',
            );
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }
        },
      );

      await t.test('an AI service that is away for a while', async () => {
        let away = 2;
        const app = await process(
          adapter((what) => {
            if (away > 0) {
              away -= 1;
              throw new Error('503');
            }
            return `heard: ${what.said}`;
          }),
          { tryCallAgain: [5, 5, 5] },
        );
        try {
          const page = app.page();
          assert.equal((await page.whole('hello')).answer.text, 'heard: hello');
          away = 4;
          const { id, answer } = await page.whole('and now');
          assert.equal(answer.stop, 'model-error');
          assert.equal(
            (await page.whole('again', id)).answer.text,
            'heard: again',
          );
        } finally {
          await app.close();
        }
      });

      await t.test(
        'one list of tasks for the person and the chats',
        async () => {
          const board = (what: Seen): Asked[] | string => {
            const [, change, title] = /^(\w+) (.+)$/mu.exec(what.said) ?? [];
            if (what.results.length === 0) return [call('tasks_list')];
            if (what.results.length > 1)
              return JSON.stringify(what.results.at(-1));
            const task = (
              what.results[0]!.tasks as { task: string; title: string }[]
            ).find((one) => one.title === title)?.task;
            return [call('task_change', { change, task, title })];
          };
          const app = await process(adapter(board));
          try {
            const page = app.page();
            const chat = async (text: string, conversation?: string) => {
              const { id } = await page.get('say', {
                text,
                ...(conversation ? { conversation } : {}),
              });
              const now = await page.rested(id!);
              return { id: id!, says: String(now.transcript.at(-1)!.text) };
            };
            const one = await chat('add Ring the yard');
            await page.get('task', { do: 'add', title: 'Book the truck' });
            const { tasks } = await page.get('tasks');
            assert.deepEqual(
              tasks!.map(({ title, state }) => [title, state]),
              [
                ['Ring the yard', 'open'],
                ['Book the truck', 'open'],
              ],
            );
            const [ring, truck] = tasks!.map(({ taskId }) => taskId);
            const moved = await page.get('task', {
              do: 'move',
              task: truck,
              before: ring,
            });
            assert.equal(moved.tasks![0]!.title, 'Book the truck');
            assert.match(
              (await chat('take Ring the yard', one.id)).says,
              /"now":"taken"/u,
            );
            const two = await chat('take Ring the yard');
            assert.match(two.says, /somebody has it/u);
            assert.match(
              (await chat('take Book the truck', one.id)).says,
              /finish it or give it back first/u,
            );
            assert.match(
              (await chat('finish Ring the yard', one.id)).says,
              /"now":"done"/u,
            );
            for (const [does, state] of [
              ['reopen', 'open'],
              ['done', 'done'],
              ['reopen', 'open'],
              ['drop', 'dropped'],
            ] as const) {
              const after = await page.get('task', { do: does, task: ring });
              assert.equal(
                after.tasks!.find(({ taskId }) => taskId === ring)!.state,
                state,
              );
            }
            const twice = await page.get('task', { do: 'done', task: ring });
            assert.equal(twice.status, 409);
            assert.ok(twice.text);
            const theirs = app.page('manager');
            assert.deepEqual((await theirs.get('tasks')).tasks, []);
            assert.equal(
              (await theirs.get('task', { do: 'done', task: truck })).status,
              409,
            );
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }
        },
      );

      await t.test(
        'the list, a name, a page that looks later, and Stop all',
        async () => {
          const gate = Promise.withResolvers<undefined>();
          const app = await process(
            adapter(async (what) => {
              if (what.said.startsWith('slow')) await gate.promise;
              return `heard: ${what.said}`;
            }),
          );
          try {
            const page = app.page();
            const groups = async (...ids: string[]) => {
              const { chats } = await page.get('chats');
              return ids.map((id) => {
                const { name, group } = chats!.find((chat) => chat.id === id)!;
                return `${name}: ${group}`;
              });
            };
            const slow = (await page.get('say', { text: 'slow one' })).id!;
            const quick = (await page.get('say', { text: 'quick one' })).id!;
            await page.rested(quick);
            assert.deepEqual(await groups(slow, quick), [
              'slow one: working',
              'quick one: resting',
            ]);
            const named = await page.get('rename', {
              conversation: slow,
              name: 'Trailers',
            });
            assert.equal(named.status, 204);
            assert.equal(
              (
                await app.page('manager').get('rename', {
                  conversation: slow,
                  name: 'Mine',
                })
              ).status,
              409,
            );
            assert.deepEqual(await groups(slow), ['Trailers: working']);
            // A page that looks only now has all of it, then what comes.
            const looking = page.watch(slow);
            const second = page.watch(slow, 1);
            await new Promise((done) => setTimeout(done, 200));
            gate.resolve(undefined);
            const entries = (events: Card[]) =>
              events
                .filter(({ type }) => type === 'entry')
                .map(({ entry }) => (entry as Card).text);
            assert.deepEqual(entries(await looking), [
              'slow one',
              'heard: slow one',
            ]);
            assert.deepEqual(entries(await second), ['heard: slow one']);
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }
          const hanging = await process(
            adapter(() => new Promise<string>(() => undefined)),
          );
          try {
            const page = hanging.page();
            const ids = await Promise.all(
              ['a', 'b', 'c'].map(
                async (text) => (await page.get('say', { text })).id!,
              ),
            );
            const at = async (...now: string[]) => {
              for (let tries = 0; ; tries += 1) {
                const { chats } = await page.get('chats');
                const mine = chats!.filter(({ id }) => ids.includes(id));
                if (mine.every((chat) => now.includes(chat.now))) return;
                assert.ok(tries < 400, JSON.stringify(mine));
                await new Promise((done) => setTimeout(done, 25));
              }
            };
            await at('working');
            assert.equal((await page.get('stopAll')).status, 204);
            await at('stopped', 'resting');
            // Each says so, also where the AI had not begun to read.
            for (const id of ids) {
              const { transcript } = (await page.history(id))!;
              assert.deepEqual(
                transcript.map(({ type, stop }) => [type, stop]),
                [
                  ['said', undefined],
                  ['answer', 'stopped'],
                ],
              );
            }
            assert.equal(
              (await page.get('say', { conversation: ids[0], text: 'again' }))
                .status,
              200,
            );
            await new Promise((done) => setTimeout(done, 100));
            const { chats } = await page.get('chats');
            assert.equal(
              chats!.find(({ id }) => id === ids[0])!.now,
              'working',
            );
          } finally {
            await hanging.close();
          }
        },
      );

      await t.test('Undo, after a restart too', async () => {
        const nameOf = async () =>
          (await world.read('party', ids().lethbridge)).values[f('party_name')];
        const was = await nameOf();
        const first = await process(adapter(answers));
        const { id, answer } = await first.page().whole('rename Renamed');
        await first.close();
        assert.equal(await nameOf(), 'Renamed', String(answer.text));
        const did = answer.did as Card;
        assert.equal(did.undoable, true);
        const app = await process(adapter(answers));
        try {
          const page = app.page();
          assert.deepEqual((await page.history(id))!.did, did);
          const undo = async () => {
            const response = await page.post('undo', {
              conversation: id,
              changeId: did.changeId,
            });
            return [response.status, await response.json()] as const;
          };
          // Pressed in two tabs at the same moment: both have looked before
          // either is written. One is taken, one refused.
          const held = await admin.connect();
          await held.query('BEGIN');
          await held.query(
            'SELECT 1 FROM platform.agent_runs WHERE run_id=$1 FOR UPDATE',
            [id],
          );
          const late = new Promise<readonly [number, unknown]>((resolve) => {
            setTimeout(() => resolve([504, null]), 20_000).unref();
          });
          const pressed = Promise.all([
            Promise.race([undo(), late]),
            Promise.race([undo(), late]),
          ]);
          await untilTrue(async () => {
            const { rows } = await admin.query<{ n: number }>(
              "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock'",
            );
            return rows[0]!.n >= 2;
          });
          await held.query('COMMIT');
          held.release();
          const [[status, undone], other] = (await pressed).sort(
            ([a], [b]) => a - b,
          ) as [readonly [number, unknown], readonly [number, unknown]];
          assert.deepEqual([status, other[0]], [200, 409]);
          assert.equal((await stateOf(id)).unread, 0, 'a word nobody finds');
          assert.equal((undone as Card).outcome, 'undone');
          assert.match(String((undone as Card).text), /\(checked\)$/u);
          assert.equal(await nameOf(), was);
          assert.equal((await undo())[0], 409);
          assert.equal((await page.history(id))!.did, null);
          assert.deepEqual(troubles, []);
        } finally {
          await app.close();
        }
      });

      await t.test(
        'an Undo that a Stop overtook is told, to the person and to the AI',
        async () => {
          const nameOf = async () =>
            (await world.read('party', ids().lethbridge)).values[
              f('party_name')
            ];
          const was = await nameOf();
          let id = '';
          let undoing = false;
          let undos = 0;
          const given: string[] = [];
          const app = await process(
            adapter((what) => (given.push(what.all.at(-1)!), answers(what))),
            {
              // The person presses Stop when the undo is done and not yet told.
              runtime: around(runtime, async (_operation, work) => {
                const done = await work();
                if (undoing) {
                  undos += 1;
                  await page.post('stop', { conversation: id });
                  await new Promise((later) => setTimeout(later, 50));
                }
                return done;
              }),
            },
          );
          const page = app.page();
          try {
            const first = await page.whole('rename Overtaken');
            id = first.id;
            assert.equal(await nameOf(), 'Overtaken');
            undoing = true;
            await page.post('undo', {
              conversation: id,
              changeId: (first.answer.did as Card).changeId,
            });
            const { transcript, did } = await page.rested(id);
            undoing = false;
            assert.equal(await nameOf(), was);
            assert.equal(undos, 1);
            const cards = transcript.filter(({ type }) => type === 'undo');
            assert.deepEqual(
              cards.map(({ outcome }) => outcome),
              ['undone'],
              'nobody says that the change was taken back',
            );
            assert.match(String(cards[0]!.text), /^Undid: .+\(checked\)$/u);
            assert.equal(did, null);
            await page.whole('something else', id);
            assert.match(
              given.at(-1)!,
              /The person took a change back\. Undid/u,
            );
            assert.deepEqual(troubles, []);
          } finally {
            await app.close();
          }
        },
      );

      await t.test('a chat that rests is erased, also in memory', async () => {
        const talks: string[] = [];
        const app = await process(
          adapter((what) => {
            talks.push(what.talk);
            return answers(what);
          }),
        );
        try {
          const page = app.page();
          const { id } = await page.whole('order ERASED');
          await page.whole('remember BLUE', id);
          assert.ok(talks.at(-1)!.includes('ERASED'));
          assert.equal((await page.history(id))!.transcript.length, 4);
          await asPerson(
            'buyer',
            (now) => now,
            (person) => person.erase(id),
          );
          const erased = (await page.history(id))!;
          assert.deepEqual([erased.transcript, erased.did], [[], null]);
          // It goes on, and knows nothing of it.
          const { answer } = await page.whole('and now?', id);
          assert.equal(answer.text, 'heard: and now?');
          assert.doesNotMatch(talks.at(-1)!, /BLUE|ERASED/u);
          assert.doesNotMatch(
            JSON.stringify([await page.history(id), await wordsOf(id)]),
            /BLUE|ERASED/u,
          );
          assert.equal(await orders('ERASED'), '1 order, 2 lines');
          assert.deepEqual(troubles, []);
        } finally {
          await app.close();
        }
      });

      await t.test(
        'a new release between the kill of a worker and its restart',
        async () => {
          /** The worker dies around the first deed of an order. */
          const killed = async (name: string, when: 'before' | 'after') => {
            const life = new Life(Infinity);
            const runId = randomUUID();
            await beginWith(runId, `order ${name}`);
            const first = createAssistantRuns(
              options(adapter(answers), {
                runtime: around(runtime, async (_operation, work) => {
                  if (when === 'after') await work();
                  life.dead = true;
                  throw new Killed();
                }),
                store: mortalStore(
                  new AgentRunWorker(working, scope, randomUUID(), LONG_AGO),
                  life,
                ),
                onTrouble: () => undefined,
              }),
            );
            await come(runId, () => life.dead).finally(() => first.close());
            assert.equal(
              (await stateOf(runId)).steps.findLast(({ writes }) => writes)!
                .state,
              'underWay',
            );
            return runId;
          };
          const [done, not] = [
            await killed('RELEASED', 'after'),
            await killed('UNRELEASED', 'before'),
          ];
          const releaseNow = () =>
            runtime.entry.run(
              { headers: { cookie: cookie('manager') } },
              (view) => Promise.resolve(view.release.releaseId),
            );
          const old = await releaseNow();
          const customize = await openCustomizeService({
            compiledApplication: world.compiledApplication,
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
          });
          try {
            const drafted = await customize.service.draft(
              {
                kind: 'addRecordType',
                label: 'Made up',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
              },
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await customize.service.approve(drafted.patchId);
            const live = await customize.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
          } finally {
            await customize.close();
          }
          assert.notEqual(await releaseNow(), old);
          const second = createAssistantRuns(options(adapter(answers)));
          try {
            for (const [runId, name, state, made, receipts] of [
              [done, 'RELEASED', 'done', '1 order, 0 lines', 1],
              [not, 'UNRELEASED', 'refused', '0 order, 0 lines', 0],
            ] as const) {
              const run = await come(runId);
              const steps = run.steps.filter(({ writes }) => writes);
              // Found by its key and not done again; nothing more of the old
              // design is done.
              assert.deepEqual(
                steps.map((step) => step.state),
                [state],
                name,
              );
              assert.equal(await orders(name), made);
              const { rows } = await admin.query(
                'SELECT 1 FROM platform.semantic_operation_receipts WHERE idempotency_key=$1',
                [steps[0]!.key],
              );
              assert.equal(rows.length, receipts, name);
              // The AI reads what stands, and that the rest needs a new plan.
              const { content } = (await wordsOf(runId)).findLast(
                ({ what }) => what === 'result',
              )!.body as { content: string };
              const { execution } = JSON.parse(content) as {
                execution: { outcome: string; committed: unknown[] };
              };
              assert.equal(execution.outcome, 'replan', name);
              assert.equal(execution.committed.length, receipts, name);
            }
          } finally {
            await second.close();
          }
        },
      );

      await t.test('what the store adds to a short answer', async (t) => {
        // In turn, so that a busy machine is as busy for both.
        const [memory, store] = await Promise.all([
          process(adapter(answers), {}, false),
          process(adapter(answers)),
        ]);
        try {
          const ways = [];
          for (const app of [memory, store]) {
            const page = app.page();
            const { id } = await page.whole('warm up');
            ways.push({
              page,
              id,
              first: [] as number[],
              whole: [] as number[],
            });
          }
          for (let turn = 0; turn < 40; turn += 1)
            for (const { page, id, first, whole } of ways) {
              const begun = performance.now();
              for await (const { type } of page.ask('hello', id)) {
                const after = performance.now() - begun;
                if (type === 'delta') first.push(after);
                if (type === 'answer') whole.push(after);
              }
            }
          const middle = (times: number[]) => {
            assert.equal(times.length, 40);
            return times.sort((a, b) => a - b)[20]!;
          };
          const [before, now] = ways.map(({ first, whole }) => ({
            first: middle(first),
            whole: middle(whole),
          }));
          const ms = (times: { first: number; whole: number }) =>
            `${times.first.toFixed(0)} ms to the first word, ${times.whole.toFixed(0)} ms in all`;
          t.diagnostic(`in memory: ${ms(before!)}; kept: ${ms(now!)}`);
          // The target is 20 ms. A busy machine may take more, not anything.
          assert.ok(now!.whole - before!.whole < 150);
        } finally {
          await memory.close();
          await store.close();
        }
      });
    } finally {
      await Promise.all([pages.end(), working.end(), admin.end()]);
      await world.close();
    }
  });
});

type Limits = ReturnType<
  NonNullable<ComposedApplicationRuntime['agentRuns']>['limitsOf']
>;
