// postgres-suite: postgres-379 (estimate 163 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  anotherEnvironment,
  answerOf,
  chatClient,
  scriptedChat,
  setChat,
  setLimit,
  spent,
} from '../helpers/staff-chat-client.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import {
  ownerSession,
  sessionFor,
  transport,
} from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';

test('the signed-in chat: only what the person may read, a press before every change, and gone with the sign-in', async () => {
  const script = scriptedChat();
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      script.on(f.review.runtime);
      const { rows: zone } = await f.pool.query<{ zone: string }>(
        'SELECT time_zone AS zone FROM platform.business_calendar_versions WHERE tenant_id=$1 ORDER BY version DESC LIMIT 1',
        [f.realm.tenantId],
      );
      const owner = await ownerSession(f);
      const mine = chatClient(f, owner);
      // A conversation lives in one server, and the balancer keeps a sign-in on
      // the server it met first. Another sign-in proves something about this
      // conversation only when it asks that same server.
      const serverOf = async (handle: string) =>
        (await chatClient(f, handle).send('history', {}).done).instance;
      const server = await serverOf(owner);
      const beside = async (signIn: () => Promise<string>) => {
        for (let tries = 0; tries < 6; tries += 1) {
          const handle = await signIn();
          if ((await serverOf(handle)) === server) return handle;
        }
        throw new Error('no other sign-in reached the same server');
      };
      const page =
        '?' +
        new URLSearchParams({
          surface: ns + 'surface.location_detail',
          record: f.locationId,
        }).toString();
      const location = async () =>
        (
          await f.pool.query<{ row: Record<string, unknown> }>(
            `SELECT to_jsonb(l) AS row FROM north_star_module.${f.locationTable} l WHERE record_id=$1`,
            [f.locationId],
          )
        ).rows[0]!.row;
      const before = await location();
      const look = () => ({
        toolCalls: [
          {
            name: 'erp_query',
            input: {
              queryId: 'location_get',
              arguments: { recordId: f.locationId },
            },
          },
        ],
      });
      const rename = (name: string) => () => ({
        toolCalls: [
          {
            name: 'erp_plan',
            input: {
              intents: [
                {
                  operationId: 'location_update',
                  target: f.locationId,
                  patch: { name },
                },
              ],
            },
          },
        ],
      });

      // 1. The door. Nothing reaches the model without the page's token in its
      // header, this site's origin, the panel's own mark and a live sign-in;
      // and JSON is let in on this one route only.
      const hello = { text: 'hello', page, screen: null };
      for (const [what, changed, path] of [
        ['no token', { 'x-erp-csrf': undefined }],
        ['another token', { 'x-erp-csrf': csrf('x'.repeat(43)) }],
        [
          'another site',
          { origin: 'https://elsewhere.test', 'sec-fetch-site': 'cross-site' },
        ],
        ['no panel mark', { 'x-northstar-assistant': undefined }],
        ['no sign-in', { cookie: undefined }],
        ['JSON to a page', {}, '/' + page],
        ['JSON to another path', {}, '/documents-x?assistant=ask'],
      ] as [string, Record<string, string | undefined>, string?][]) {
        const { status, events } = await mine.send('ask', hello, changed, {
          ...(path && { path }),
        }).done;
        assert.ok(
          status === 403 || status === 404,
          `${what} was let in: ${String(status)}`,
        );
        assert.equal(events.length, 0, what);
      }
      // The token in the body is not the token in the header.
      assert.equal(
        (
          await mine.send(
            'ask',
            { ...hello, _csrf: csrf(owner) },
            { 'x-erp-csrf': undefined },
          ).done
        ).status,
        403,
        'a token in the body was taken',
      );
      assert.equal(
        script.calls.length,
        0,
        'a refused request reached the model',
      );

      // 2. Three things open it: the setting (on here), the installer's opening
      // with the company's agreement, and a limit. Another company's opening
      // is its own.
      script.say(() => ({ text: 'never' }));
      const refused = async (words: RegExp) => {
        const answer = answerOf((await mine.ask('Hello', page).done).events);
        assert.equal(script.calls.length, 0, 'the closed chat was called');
        assert.match(answer.text, words);
      };
      const panel = async (handle: string) =>
        (await transport(f, handle)('/' + page)).html.includes(
          'data-side-place',
        );
      await setLimit(f, 1_000_000_000);
      await setChat(await anotherEnvironment(f, 'other'), true);
      await refused(/The chat is not open for this company/u);
      assert.equal(await panel(owner), false, 'a closed chat was offered');
      await setChat(f, true);
      await setLimit(f, 0);
      await refused(/no monthly spending limit is set, so nothing was sent/u);
      assert.equal(await panel(owner), true, 'the open chat is not offered');

      // It is for people who may change the application; for anybody else
      // there is no chat, though the company opened it.
      const second = await anotherApprover(f.pool, f.realm, 'Someone else');
      const other = await beside(() => sessionFor(f, second));
      const theirs = chatClient(f, other);
      assert.equal(
        await panel(other),
        false,
        'a person without the right sees the chat',
      );
      assert.equal(
        (await theirs.send('ask', hello).done).status,
        404,
        'a person without the right to customize was let in',
      );
      await f.pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT m.tenant_id,m.environment_id,m.role_id,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application'
           FROM platform.current_policy_memberships m WHERE m.principal_id=$1`,
        [second],
      );

      // 3. A change waits for a press; a No and a wrong press change nothing.
      // (Undo is not promised here; test/agent/assistant-endpoint.test.ts has
      // the change that can be undone and waits all the same.)
      await setLimit(f, 1_000_000_000);
      script.say(look, rename('Assistant yard'), () => ({
        text: 'Not renamed.',
      }));
      const declined = mine.ask('Rename this location', page);
      const card = await declined.until('plan');
      const { id } = (await declined.until('conversation')) as { id: string };
      // The platform's own code reads this type: no Undo is promised on it.
      assert.deepEqual(card.reasons, [
        'The assistant cannot verify Undo for this change, so it needs your OK.',
      ]);
      assert.deepEqual(
        await location(),
        before,
        'a change ran before the press',
      );
      const press = {
        conversation: id,
        planId: card.planId,
        digest: card.digest,
      };
      assert.equal(
        (
          await mine.send('decide', { ...press, digest: 'x', approve: true })
            .done
        ).status,
        409,
      );
      assert.equal(
        (await theirs.send('decide', { ...press, approve: true }).done).status,
        409,
        'another person pressed Yes',
      );
      assert.equal(
        (await mine.send('decide', { ...press, approve: false }).done).status,
        204,
      );
      answerOf((await declined.done).events);
      assert.deepEqual(await location(), before, 'a declined change ran');

      // SAY-ENTRY-1: dividing an amount and the acts of the catalogue are closed
      // behind the real sign-in until they are agreed to: the model is told of
      // neither, and one that asks for them all the same is refused.
      const sent = script.calls[0]!;
      const planTool = sent.tools.find(({ name }) => name === 'erp_plan')!;
      for (const word of ['"each"', '"act"', '"inStep"'])
        assert.ok(!JSON.stringify(planTool).includes(word), word);
      assert.doesNotMatch(sent.system, /Entries in the books|- act /u);
      const tried = script.calls.length;
      const plans = (intent: Record<string, unknown>) => ({
        name: 'erp_plan',
        input: { intents: [intent] },
      });
      script.say(
        () => ({
          toolCalls: [
            plans({ act: 'turnBack', target: f.locationId }),
            plans({ each: { divide: '1', currency: 'CAD' }, steps: [{}] }),
          ],
        }),
        () => ({ text: 'Neither.' }),
      );
      const neither = await mine.ask('Take it back', page, { conversation: id })
        .done;
      assert.ok(!neither.events.some(({ type }) => type === 'plan'));
      const answered = JSON.stringify(script.calls.at(-1)!.conversation);
      assert.equal(script.calls.length, tried + 2);
      assert.match(answered, /does not have that act/u);
      assert.match(answered, /a list of single steps here/u);
      // The model was told the company's own day, not the demo's.
      const told = JSON.stringify(sent.conversation);
      assert.ok(
        told.includes(zone[0]!.zone),
        'not the calendar of the company',
      );

      // This host makes no record with its lines at once: no word tells of it.
      for (const { system, tools } of script.calls)
        assert.doesNotMatch(JSON.stringify([system, tools]), /"lines\\?"/u);

      // 4. After the press it runs, once, as the person.
      script.say(look, rename('Assistant yard'), () => ({ text: 'Renamed.' }));
      const asked = mine.ask('Rename it after all', page, { conversation: id });
      const yes = await asked.until('plan');
      assert.equal(
        (
          await mine.send('decide', {
            conversation: id,
            planId: yes.planId,
            digest: yes.digest,
            approve: true,
          }).done
        ).status,
        204,
      );
      assert.equal(answerOf((await asked.done).events).text, 'Renamed.');
      const after = await location();
      assert.ok(
        Object.values(after).includes('Assistant yard'),
        'the pressed change did not run',
      );
      assert.equal(Number(after.revision), Number(before.revision) + 1);
      const calls = await spent(f);
      assert.equal(calls.length, script.calls.length, 'a call was not counted');
      assert.ok(calls.every((c) => c.purpose === 'chat' && c.settled !== null));

      // 5. No AI employees, and nobody sets one up from here.
      for (const [action, body] of [
        ['employees', {}],
        ['employee-admin', { op: 'create', name: 'Robot' }],
        ['ask', { ...hello, employee: randomUUID() }],
      ] as const)
        assert.equal(
          (await mine.send(action, body).done).status,
          404,
          'an AI employee was let in: ' + action,
        );

      // 6. The right to read locations ends: the model asks, and is told no.
      const locations = (revoked: boolean) =>
        f.pool.query(
          `UPDATE platform.current_policy_permission_grants g
              SET revoked_at = CASE WHEN $3 THEN clock_timestamp() END
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND g.tenant_id=$1 AND g.environment_id=$2
              AND g.permission_id ~ ':permission\\.location_'`,
          [f.realm.tenantId, f.realm.environmentId, revoked],
        );
      const from = script.calls.length;
      script.say(look, () => ({ text: 'Told.' }));
      const readable = await mine.ask('Which location is this?', '').done;
      assert.equal(answerOf(readable.events).text, 'Told.');
      assert.ok(
        JSON.stringify(script.calls.slice(from)).includes('Assistant yard'),
        'the person may read it, and the model was not told',
      );
      assert.ok((await locations(true)).rowCount! > 0);
      const denied = script.calls.length;
      script.say(look, () => ({ text: 'Told.' }));
      const blind = await mine.ask('Which location is this?', '').done;
      assert.equal(answerOf(blind.events).text, 'Told.');
      assert.equal(script.calls.length - denied, 2);
      assert.ok(
        !JSON.stringify(script.calls.slice(denied)).includes('Assistant yard'),
        'a record this person may not read was sent',
      );
      await locations(false);

      // Closed again by the installer: no further call.
      await setChat(f, false);
      const until = script.calls.length;
      script.say(() => ({ text: 'never' }));
      assert.match(
        answerOf((await mine.ask('Hello', page).done).events).text,
        /The chat is not open for this company/u,
      );
      assert.equal(
        script.calls.length,
        until,
        'the chat went on after closing',
      );
      await setChat(f, true);

      // 7. The same person signed in elsewhere does not reach this chat, and
      // it is gone when its own sign-in ends.
      const history = (client: ReturnType<typeof chatClient>) =>
        client.send('history', { conversation: id, page }).done;
      assert.match((await history(mine)).text, /Renamed\./u);
      const again = await beside(() => ownerSession(f));
      assert.equal(
        (await history(chatClient(f, again))).status,
        204,
        'another sign-in read the chat',
      );
      // It waits for a press when Sign out comes: that is a No.
      script.say(look, rename('After sign-out'), () => ({
        text: 'never read',
      }));
      const open = mine.ask('Rename it again', page, { conversation: id });
      await open.until('plan');
      const out = await transport(f, owner)(
        '/auth/signout',
        new URLSearchParams({ _csrf: csrf(owner) }),
      );
      assert.equal(out.status, 303);
      await Promise.race([
        open.done,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('the chat went on after Sign out')),
            15_000,
          ).unref(),
        ),
      ]);
      assert.deepEqual(await location(), after, 'a change ran after Sign out');
      await f.pool.query(
        'UPDATE platform.staff_sessions SET revoked_at=NULL WHERE tenant_id=$1 AND revoked_at IS NOT NULL',
        [f.realm.tenantId],
      );
      assert.equal(
        (await history(mine)).status,
        204,
        'the conversation outlived its sign-in',
      );
    },
    { drafts: true, sticky: () => true, chat: script.chat },
  );
});
