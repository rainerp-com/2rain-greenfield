// postgres-suite: postgres-430 (estimate 180 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { answerOf, chatClient, spent } from '../helpers/staff-chat-client.js';
import {
  deployedEnvironment,
  startDeployedStaffProcess,
} from '../helpers/staff-deployed-processes.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';

const KEY = 'made-up-key-of-a-test';

/** Stands in for the AI provider on this machine: no key, no network. */
async function standIn() {
  const seen: { key: unknown; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (part) => (body += String(part)));
    req.on('end', () => {
      seen.push({ key: req.headers.authorization, body });
      const events = [
        {
          type: 'message_start',
          message: {
            id: 'made_up',
            type: 'message',
            role: 'assistant',
            model: 'made-up',
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: {
              input_tokens: 1000,
              output_tokens: 1,
              cache_creation_input_tokens: 0,
              cache_read_input_tokens: 0,
            },
          },
        },
        {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'text', text: '' },
        },
        {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: 'Good morning.' },
        },
        { type: 'content_block_stop', index: 0 },
        {
          type: 'message_delta',
          delta: { stop_reason: 'end_turn', stop_sequence: null },
          usage: { output_tokens: 100 },
        },
        { type: 'message_stop' },
      ];
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(
        events
          .map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
          .join(''),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    seen,
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('the deployed ERP: closed as installed also with a key; opened only by both the setting and the installer’s command', async () => {
  const provider = await standIn();
  const given = { ANTHROPIC_API_KEY: KEY, ANTHROPIC_BASE_URL: provider.url };
  try {
    await withStaffBrowser(
      async (f) => {
        const owner = await ownerSession(f);
        const page = previewPaths(f).record;
        const client = chatClient(f, owner);
        const hello = {
          text: 'Good morning',
          page: page.slice(1),
          screen: null,
        };

        // 1. No setting: today's pages, and today's refusal of JSON.
        const shut = await transport(f, owner)(page);
        assert.equal(shut.status, 200);
        assert.doesNotMatch(
          shut.html,
          /data-(?:live|side)-/u,
          'a page offers the chat while it is off',
        );
        for (const action of ['ask', 'history', 'decide', 'employee-admin'])
          assert.equal(
            (await client.send(action, hello).done).status,
            403,
            `${action} answered while the chat is off`,
          );
        const builder = await transport(f, owner)(previewPaths(f).builder);
        assert.doesNotMatch(builder.html, /Describe a new record/u);
        assert.equal(
          (
            await f.pool.query(
              `SELECT 1 FROM platform.assistant_spending_limits
               UNION ALL SELECT 1 FROM platform.assistant_chat_openings`,
            )
          ).rowCount,
          0,
          'the installation opened the assistant',
        );

        // 2. A second server of the same company with the setting on.
        const env = { ...f.erpEnvironment!, STAFF_ERP_CHAT: 'on' };
        const at = { address: '127.0.0.3' };
        const erp = new URL(f.realm.erpOrigin);
        const open = await startDeployedStaffProcess({
          mode: 'erp',
          host: erp.hostname,
          port: Number(erp.port),
          ca: f.ca,
          env,
          ...at,
        });
        try {
          const asked = async () =>
            answerOf((await client.send('ask', hello, {}, at).done).events);
          assert.match(
            (await asked()).text,
            /The chat is not open for this company/u,
          );
          assert.equal(
            provider.seen.length,
            0,
            'the provider was called without a limit',
          );

          // 3. The installer's command, as an installer runs it.
          const command = (
            settings: Record<string, string>,
            mode = 'assistant-limit',
          ) =>
            spawnSync(
              process.execPath,
              ['--import', 'tsx', 'apps/api/src/staff-main.ts', mode],
              {
                encoding: 'utf8',
                timeout: 60_000,
                env: {
                  ...deployedEnvironment(),
                  ...f.erpEnvironment!,
                  STAFF_INSTALLER_DATABASE_URL:
                    f.review!.databaseUrl('postgres'),
                  ...settings,
                },
              },
            );
          assert.equal(
            command({}).status,
            1,
            'a limit was set without a ruling',
          );
          const set = command({ STAFF_ASSISTANT_LIMIT_RULING: 'the ruling' });
          assert.equal(set.stdout, 'STAFF_ASSISTANT_LIMIT_SET 1\n', set.stderr);
          const { rows } = await f.pool.query<{ micros: number }>(
            'SELECT monthly_limit_micros::int AS micros FROM platform.assistant_spending_limits',
          );
          assert.deepEqual(
            rows,
            [{ micros: 50_000_000 }],
            'not the 50 dollars of the ruling',
          );

          // A limit alone lets no record leave: the chat has its own opening,
          // which names the ruling and the company's agreement.
          assert.match(
            (await asked()).text,
            /The chat is not open for this company/u,
          );
          assert.equal(provider.seen.length, 0, 'a limit opened the chat');
          const agreed = {
            STAFF_ASSISTANT_CHAT: 'open',
            STAFF_ASSISTANT_CHAT_RULING: 'the ruling',
            STAFF_ASSISTANT_CHAT_AGREED_ON: '2026-12-01',
            STAFF_ASSISTANT_CHAT_AGREED_BY_ROLE: 'managing director',
          };
          for (const missing of Object.keys(agreed))
            assert.equal(
              command({ ...agreed, [missing]: '' }, 'assistant-chat').status,
              1,
              'the chat was opened without ' + missing,
            );
          const chat = command(agreed, 'assistant-chat');
          assert.equal(
            chat.stdout,
            'STAFF_ASSISTANT_CHAT_SET 1\n',
            chat.stderr,
          );
          assert.equal((await asked()).text, 'Good morning.');
          assert.equal(provider.seen.length, 1);
          assert.equal(provider.seen[0]!.key, 'Bearer ' + KEY);
          // 1,000 tokens in at 4 dollars and 100 out at 20 dollars a million.
          assert.deepEqual(
            (await spent(f)).map((c) => c.settled),
            [6_000],
          );

          // 4. The panel says where the words go, and the key is nowhere.
          const html = await client.get(page, at);
          assert.match(
            html,
            /data-live-notice>What you write here, and the records the assistant reads for you, with the words it finds in their files, are sent to the AI provider/u,
          );
          assert.ok(!(html + open.output()).includes(KEY), 'the key was shown');
          assert.ok(
            open
              .output()
              .includes(
                'STAFF_ASSISTANT_PROVIDER ' + new URL(provider.url).host,
              ),
            'the operator is not told where the words go',
          );
          assert.equal(
            command({
              STAFF_ASSISTANT_MONTHLY_LIMIT_USD: '0',
              STAFF_ASSISTANT_LIMIT_RULING: 'closed',
            }).status,
            0,
          );
          assert.match((await asked()).text, /nothing was sent/u);
          assert.equal(
            provider.seen.length,
            1,
            'the closed assistant was called',
          );
        } finally {
          await open.stop();
        }
      },
      { drafts: true, deployed: true, erpSettings: given },
    );
  } finally {
    await provider.close();
  }
});
