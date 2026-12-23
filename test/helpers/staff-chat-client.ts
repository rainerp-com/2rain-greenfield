import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'node:https';
import {
  scriptedModel,
  type ModelAdapter,
  type ScriptStep,
} from '../../packages/operations-agent/src/index.js';
import { limitedModel } from '../../apps/api/src/staff-assistant.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  assistantSpending,
  setAssistantChatOpening,
} from '../../packages/postgres-provider/src/assistant-spending.js';
import type { Pool } from 'pg';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';

type Seen = Record<string, unknown> & { type?: string };

/** A dollar a million tokens, each way: one token is one millionth. */
export const PLAIN_PRICES = Object.freeze({
  input: 1,
  output: 1,
  cacheRead: 1,
  cacheWrite: 1,
});

/** What an installer sets, in millionths, below the command's whole cents. */
export async function setLimit(
  f: Pick<BrowserStaffFixture, 'pool' | 'realm'>,
  micros: number,
) {
  await f.pool.query(
    `INSERT INTO platform.assistant_spending_limits
       SELECT $1, $2, coalesce(max(revision), 0) + 1, $3, 'a test limit'
         FROM platform.assistant_spending_limits WHERE (tenant_id, environment_id) = ($1, $2)`,
    [f.realm.tenantId, f.realm.environmentId, micros],
  );
}

/** The chat's own opening, as the installer's command writes it. */
export async function setChat(
  f: Pick<BrowserStaffFixture, 'pool' | 'realm'>,
  opened: boolean,
) {
  await setAssistantChatOpening(f.pool, f.realm, {
    ruling: 'a test ruling',
    ...(opened && {
      agreed: { on: '2026-12-01', byRole: 'managing director' },
    }),
  });
}

/** Another company of the same database, as far as the assistant knows it. */
export async function anotherEnvironment(f: BrowserStaffFixture, slug: string) {
  const environmentId = randomUUID();
  await f.pool.query(
    'INSERT INTO platform.environments (tenant_id, id, slug) VALUES ($1,$2,$3)',
    [f.realm.tenantId, environmentId, slug],
  );
  return { pool: f.pool, realm: { ...f.realm, environmentId } };
}

export const spent = async (f: BrowserStaffFixture) =>
  (
    await f.pool.query<{
      purpose: string;
      principal_id: string;
      reserved: number;
      settled: number | null;
    }>(
      `SELECT purpose, principal_id, reserved_micros::int AS reserved, settled_micros::int AS settled
         FROM platform.assistant_spending_calls WHERE environment_id=$1 ORDER BY started_at`,
      [f.realm.environmentId],
    )
  ).rows;

/** A made-up model whose answers a test writes; no key and no network. */
export function scriptedChat() {
  const calls: Parameters<ModelAdapter['next']>[0][] = [];
  let script: ModelAdapter = scriptedModel([]);
  let runtime: Pool | undefined;
  const model: ModelAdapter = {
    modelId: 'made-up',
    next: (turn) => {
      calls.push(
        structuredClone({
          ...turn,
          signal: undefined,
          onText: undefined,
        }) as never,
      );
      return script.next(turn);
    },
  };
  return {
    calls,
    say: (...steps: ScriptStep[]) => {
      script = scriptedModel(steps);
    },
    /** The login the fixture opened; a chat counts its calls on it. */
    on: (pool: Pool) => {
      runtime = pool;
    },
    chat: {
      prices: PLAIN_PRICES,
      chatModel: ((actor, purpose) =>
        limitedModel(
          model,
          PLAIN_PRICES,
          1_000,
          assistantSpending(runtime!),
        )(actor, purpose)) as ReturnType<typeof limitedModel>,
    },
  };
}

/** The panel's requests, as its script sends them, for one sign-in. */
export function chatClient(f: BrowserStaffFixture, handle: string) {
  const erp = new URL(f.realm.erpOrigin);
  const send = (
    action: string,
    body: Record<string, unknown>,
    changed: Record<string, string | undefined> = {},
    options: { path?: string; address?: string } = {},
  ) => {
    const events: Seen[] = [];
    const waiting: { type: string; found: (event: Seen) => void }[] = [];
    let status = 0;
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries({
      host: erp.host,
      origin: f.realm.erpOrigin,
      'sec-fetch-site': 'same-origin',
      cookie: '__Host-erp-session=' + handle,
      'content-type': 'application/json',
      'x-northstar-assistant': '1',
      'x-erp-csrf': csrf(handle),
      ...changed,
    }))
      if (value !== undefined) headers[name] = value;
    const done = new Promise<{
      status: number;
      text: string;
      events: Seen[];
      /** Which of the fixture's servers answered. */
      instance: string;
    }>((resolve, reject) => {
      const call = request(
        {
          hostname: options.address ?? '127.0.0.1',
          port: erp.port,
          servername: erp.hostname,
          agent: false,
          ca: f.ca,
          path: options.path ?? '/?assistant=' + action,
          method: 'POST',
          headers,
        },
        (res) => {
          status = res.statusCode!;
          let text = '';
          let line = '';
          res.setEncoding('utf8');
          res.on('data', (part: string) => {
            text += part;
            line += part;
            let end;
            while ((end = line.indexOf('\n')) >= 0) {
              const event = JSON.parse(line.slice(0, end)) as Seen;
              line = line.slice(end + 1);
              events.push(event);
              for (const w of waiting)
                if (w.type === event.type) w.found(event);
            }
          });
          res.on('error', reject);
          res.on('end', () =>
            resolve({
              status,
              text,
              events,
              instance: String(res.headers['x-test-instance']),
            }),
          );
        },
      );
      call.on('error', reject);
      call.end(JSON.stringify(body));
    });
    return {
      done,
      /** The next event of a kind, while the answer is still being written. */
      until: (type: string) =>
        Promise.race([
          new Promise<Seen>((found) => {
            const already = events.find((event) => event.type === type);
            if (already) found(already);
            else waiting.push({ type, found });
          }),
          done.then(({ status: ended, text }): Seen => {
            const last = events.find((event) => event.type === type);
            assert.ok(
              last,
              `no ${type}: ${String(ended)} ${text.slice(0, 2_000)}`,
            );
            return last;
          }),
        ]),
    };
  };
  return {
    send,
    /** One page of a server at another address. */
    get: (path: string, { address }: { address: string }) =>
      new Promise<string>((resolve, reject) => {
        const call = request(
          {
            hostname: address,
            port: erp.port,
            servername: erp.hostname,
            agent: false,
            ca: f.ca,
            path,
            headers: {
              host: erp.host,
              'sec-fetch-site': 'same-origin',
              cookie: '__Host-erp-session=' + handle,
            },
          },
          (res) => {
            let html = '';
            res.setEncoding('utf8');
            res.on('data', (part: string) => (html += part));
            res.on('end', () => resolve(html));
          },
        );
        call.on('error', reject);
        call.end();
      }),
    ask: (text: string, page: string, more: Record<string, unknown> = {}) =>
      send('ask', { text, page, screen: null, ...more }),
  };
}

export const answerOf = (events: readonly Seen[]) => {
  const answer = events.find((event) => event.type === 'answer');
  assert.ok(answer, 'no answer: ' + JSON.stringify(events).slice(0, 2_000));
  return answer as { text: string; stop: string; spentUsd: number };
};
