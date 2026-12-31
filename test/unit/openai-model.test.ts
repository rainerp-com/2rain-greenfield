/**
 * AI-BUILD-1 slice 3: the OpenAI drafting adapter against a local stand-in.
 * The tools go out as functions, a tool call comes back as a turn with its
 * usage (cached input split out), and a provider error never carries the key.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { limitedModel } from '../../apps/api/src/staff-assistant.js';
import {
  meteredNext,
  SpendMeter,
} from '../../packages/operations-agent/src/metering.js';
import { ModelKey } from '../../packages/operations-agent/src/keys.js';
import { openAiModel } from '../../packages/operations-agent/src/openai-model.js';

// Not shaped like a provider key, so the repository secret scan stays clean.
const KEY = 'local-stand-in-credential-0123456789';

async function standIn(
  reply: (body: Record<string, unknown>) => { status: number; body: unknown },
) {
  const seen: { auth: string | undefined; body: Record<string, unknown> }[] =
    [];
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk: Buffer) => (text += chunk.toString()));
    request.on('end', () => {
      const body = JSON.parse(text) as Record<string, unknown>;
      seen.push({ auth: request.headers.authorization, body });
      const answer = reply(body);
      response.writeHead(answer.status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer.body));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    baseURL: `http://127.0.0.1:${String(port)}`,
    seen,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

test('the OpenAI adapter sends tools as functions and reads a tool call', async () => {
  const server = await standIn(() => ({
    status: 200,
    body: {
      status: 'completed',
      output: [
        { type: 'reasoning', id: 'rs_1', summary: [] },
        {
          type: 'function_call',
          call_id: 'call_1',
          name: 'draft_customization',
          arguments: '{"kind":"addField"}',
        },
      ],
      usage: {
        input_tokens: 1000,
        output_tokens: 50,
        input_tokens_details: { cached_tokens: 800 },
      },
    },
  }));
  try {
    const model = openAiModel({
      key: new ModelKey(KEY),
      modelId: 'gpt-test',
      effort: 'medium',
      baseURL: server.baseURL,
    });
    const turn = await model.next({
      system: 'system text',
      tools: [
        {
          name: 'draft_customization' as never,
          description: 'Draft one change.',
          inputSchema: { type: 'object', properties: {} },
        },
      ],
      conversation: [{ role: 'user', text: 'Add a field' }],
    });
    assert.deepEqual(turn.toolCalls, [
      {
        id: 'call_1',
        name: 'draft_customization',
        input: { kind: 'addField' },
      },
    ]);
    assert.equal(turn.stop, 'tools');
    assert.deepEqual(turn.usage, {
      inputTokens: 200,
      outputTokens: 50,
      cacheReadTokens: 800,
      cacheWriteTokens: 0,
    });
    const sent = server.seen[0]!;
    assert.equal(sent.auth, `Bearer ${KEY}`);
    assert.deepEqual(sent.body.reasoning, { effort: 'medium' });
    assert.equal(sent.body.instructions, 'system text');
    assert.deepEqual(sent.body.input, [
      { role: 'user', content: 'Add a field' },
    ]);
    assert.equal(
      (sent.body.tools as { name: string }[])[0]!.name,
      'draft_customization',
    );
  } finally {
    await server.close();
  }
});

test('an OpenAI error never carries the key', async () => {
  const server = await standIn(() => ({
    status: 400,
    body: { error: { message: `bad request for key ${KEY}` } },
  }));
  try {
    const model = openAiModel({
      key: new ModelKey(KEY),
      modelId: 'gpt-test',
      baseURL: server.baseURL,
    });
    await assert.rejects(
      model.next({
        system: 's',
        tools: [],
        conversation: [{ role: 'user', text: 'x' }],
      }),
      (error: Error) => {
        assert.equal(error.name, 'OpenAiAPIError');
        assert.ok(!error.message.includes(KEY));
        assert.match(error.message, /\[model key\]/u);
        return true;
      },
    );
  } finally {
    await server.close();
  }
});

test('a Stop that came before the call sends nothing', async () => {
  const server = await standIn(() => ({ status: 200, body: { output: [] } }));
  try {
    const model = openAiModel({
      key: new ModelKey(KEY),
      modelId: 'gpt-test',
      baseURL: server.baseURL,
    });
    await assert.rejects(
      model.next({
        system: 's',
        tools: [],
        conversation: [],
        signal: AbortSignal.abort(),
      }),
      { name: 'AbortError' },
      'the service was asked after a Stop',
    );
    assert.equal(server.seen.length, 0, 'the service was asked after a Stop');
  } finally {
    await server.close();
  }
});

test('a Stop while the reservation is written: the service is not asked, and nothing counts', async () => {
  const stop = new AbortController();
  const settled: number[] = [];
  let asked = 0;
  const model = limitedModel(
    {
      modelId: 'made-up',
      next: () => {
        asked += 1;
        return Promise.reject(new Error('asked'));
      },
    },
    { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 },
    100,
    {
      reserve: () => {
        stop.abort();
        return Promise.resolve({
          outcome: 'reserved',
          settle: (micros: number) => {
            settled.push(micros);
            return Promise.resolve();
          },
        } as never);
      },
    },
  )({} as never, 'chat' as never);
  await assert.rejects(
    model.next({
      system: 's',
      tools: [],
      conversation: [],
      signal: stop.signal,
    }),
    { name: 'AbortError' },
    'the service was asked after a Stop',
  );
  assert.equal(asked, 0);
  assert.deepEqual(settled, [0]);
});

test('a question that a Stop kept from going out costs the chat nothing; one that went out does', async () => {
  const prices = { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 };
  /** The Stop comes when the company's money is reserved, or in the call. */
  const spentWhenStopped = async (when: 'reserving' | 'before' | 'asked') => {
    const stop = new AbortController();
    const meter = new SpendMeter(prices, 100);
    const limited = limitedModel(
      {
        modelId: 'made-up',
        next: ({ signal }) => {
          stop.abort();
          return Promise.reject(signal!.reason as Error);
        },
      },
      prices,
      100,
      {
        reserve: () => {
          if (when === 'reserving') stop.abort();
          return Promise.resolve({
            outcome: 'reserved',
            settle: () => Promise.resolve(),
          } as never);
        },
      },
    )({} as never, 'chat' as never);
    await assert.rejects(
      meteredNext(
        {
          modelId: 'made-up',
          // As the served chat does: the sign-in is asked about first.
          next: (request) => {
            if (when === 'before') stop.abort();
            return limited.next(request);
          },
        },
        meter,
        { system: 's', tools: [], conversation: [], signal: stop.signal },
      ),
      { name: 'AbortError' },
    );
    return meter.usd;
  };
  assert.equal(await spentWhenStopped('reserving'), 0);
  assert.equal(await spentWhenStopped('before'), 0);
  assert.ok((await spentWhenStopped('asked')) > 0);
});
