// postgres-suite: postgres-502 (estimate 30 s)
/**
 * FIRST-GUESS-1 with real sign-in: a question for guesses is counted against
 * the company's monthly limit before it is sent and settled with what it did
 * cost; without the company's written agreement or its limit nothing is sent.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countedGuesses,
  limitedModel,
} from '../../apps/api/src/staff-assistant.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import {
  assistantSpending,
  AssistantSpendingStop,
} from '../../packages/postgres-provider/src/assistant-spending.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import {
  PLAIN_PRICES,
  setChat,
  setLimit,
  spent,
} from '../helpers/staff-chat-client.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

test('a question for guesses is counted, and refused without an agreement or a limit', () =>
  withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const { runtime } = f.review;
      const { tenantId, environmentId } = f.realm;
      const handle = await ownerSession(f);
      const actor = await staffRequestEntry(runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      let calls = 0;
      const model = countedGuesses(
        limitedModel(
          {
            modelId: 'made-up',
            next: () => {
              calls += 1;
              return Promise.resolve({
                text: '{"guesses":[]}',
                toolCalls: [],
                stop: 'end',
                usage: {
                  inputTokens: 40,
                  outputTokens: 2,
                  cacheReadTokens: 0,
                  cacheWriteTokens: 0,
                },
              });
            },
          },
          PLAIN_PRICES,
          500,
          assistantSpending(runtime),
        ),
      );
      const ask = () =>
        model(actor).next({
          system: 'made up',
          tools: [],
          conversation: [{ role: 'user', text: '{}' }],
          signal: AbortSignal.timeout(20_000),
          maxOutputTokens: 200,
        });
      const stopped = (reason: string) => (error: unknown) =>
        error instanceof AssistantSpendingStop && error.reason === reason;
      // The limit alone does not let the words of records out.
      await setLimit(f, 1_000_000);
      await assert.rejects(ask(), stopped('chatClosed'));
      await setChat(f, true);
      assert.equal((await ask()).text, '{"guesses":[]}');
      assert.equal(calls, 1);
      const [row] = await spent(f);
      assert.deepEqual([row!.purpose, row!.settled], ['chat', 42]);
      assert.ok(row!.reserved > 200, 'less was reserved than it may cost');
      await setLimit(f, 50);
      await assert.rejects(ask(), stopped('limitReached'));
      assert.equal(calls, 1, 'a call was made over the limit');
    },
    { drafts: true },
  ));
