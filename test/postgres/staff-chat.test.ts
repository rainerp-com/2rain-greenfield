// postgres-suite: postgres-379 (estimate 163 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { MAIL_SOURCES } from '../../packages/canonical-model/src/mail-source-ids.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { PAY_SOURCE } from '../../packages/canonical-model/src/online-payment-types.js';
import { BANK_FITS_SOURCE } from '../../packages/canonical-model/src/standing-open-sources.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  handsChanges,
  INVOICE,
  receiptChanges,
} from '../helpers/books-hands-world.js';
import { withoutRight } from '../helpers/books-ask-world.js';
import { staffStartBooks } from '../helpers/staff-books-start.js';
import { readyList } from '../helpers/source-lists.js';
import { staffBillingCommands } from '../helpers/staff-issued-invoice.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';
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
const BANK_RECONCILE = 'northstar.ledger:permission.bank_reconcile';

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

const DOCKET = 'custom_quarry_docket';
const PAID = 'custom_quarry_payment';
const PUT = 'custom_quarry_payment_use';
const GOT = 'custom_quarry_receipt';
const GOT_PUT = 'custom_quarry_receipt_use';
const GAP = 'custom_quarry_gap';
const LOAD = 'custom_quarry_load';

// BATCH-298: the owner's yes of 30 December 2026, and of 31 December to the
// search over everything (BATCH-304). Four parts are open here from
// the first day, each change waits for a press, and all of it leaves a proof.
// On 31 December: the payment in both directions, a customer's on its invoices too.
test('open in the signed-in chat: figures of what may be read, a payment on bills and off again, one of a customer on an invoice, and the bank account', async () => {
  const script = scriptedChat();
  const [paper, payment] = handsChanges();
  const [invoice, receipt] = receiptChanges();
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      script.on(f.review.runtime);
      const session = await planningSession(f);
      const { tenantId, environmentId, actor } = session;
      const { permissions } = await session.active();
      const grant = planGrant(f, permissions);
      for (const { permissionId } of permissions)
        if (permissionId.includes('.custom_quarry_')) await grant(permissionId);
      await staffStartBooks(
        f,
        session.handle,
        actor.principalId,
        f.company,
        '2000-01-01',
        [
          { code: '1000', kind: 'cash', label: 'Till' },
          { code: '1010', kind: 'cash', label: 'Bank' },
          { code: '1100', kind: 'receivable', label: 'Accounts receivable' },
          { code: '2000', kind: 'payable', label: 'Accounts payable' },
          { code: '4000', kind: 'revenue', label: 'Sales' },
          { code: '6000', kind: 'expense', label: 'Rent' },
        ],
      );
      const { create } = await staffStockCommands(f, session.handle);
      const { entry, operationGateway, request, invoke, ledger } =
        await staffBillingCommands(f, session.handle);
      const [{ day }] = (
        await f.pool.query<{ day: string }>(
          'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
          [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
        )
      ).rows as [{ day: string }];
      const terms = { currency: 'CAD', document_date: day };
      const supplier = await create('party', {
        number: 'S-01',
        name: 'Slate Hollow',
      });
      const issued = async (
        type: string,
        party: Record<string, string>,
        name: string,
        amount: string,
      ) => {
        const id = await create(type, { name, ...terms }, party);
        await invoke(
          await request(type + '_lines_create', {
            recordId: randomUUID(),
            legalEntityId: f.company,
            values: {
              [ns + 'field.' + type + '_lines_line_number']: '1',
              [ns + 'field.' + type + '_lines_item']: 'Stone',
              [ns + 'field.' + type + '_lines_amount']: amount,
            },
            relations: { [ns + 'relation.' + type + '_lines_parent']: id },
          }),
        );
        const operationId = ns + 'operation.' + type + '_action_issue';
        const { review, grant: agreed } = await entry.run({}, (view) =>
          operationGateway.prepareIssueConfirmation(
            view,
            operationId,
            id,
            f.company,
          ),
        );
        await invoke({
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          confirmationGrant: agreed,
          idempotencyKey: randomUUID(),
        });
        return id;
      };
      const bills = [
        await issued(DOCKET, { supplier }, 'One', '60'),
        await issued(DOCKET, { supplier }, 'Two', '40'),
      ];
      const money = await create(
        PAID,
        { name: 'Transfer', ...terms, amount: '100' },
        { supplier },
      );

      await setLimit(f, 1_000_000_000);
      await setChat(f, true);
      const mine = chatClient(f, session.handle);
      const page =
        '?' +
        new URLSearchParams({
          surface: ns + 'surface.location_detail',
          record: f.locationId,
        }).toString();
      const call = (name: string, input: Record<string, unknown>) => () => ({
        toolCalls: [{ name, input }],
      });
      const look = (type: string, recordId: string) =>
        call('erp_query', {
          queryId: ns + 'query.' + type + '_get',
          arguments: { recordId },
        });
      const lastAnswer = () => {
        const last = script.calls.at(-1)!.conversation.at(-1)!;
        assert.ok(last.role === 'tool');
        return last.results.map(({ content }) => content).join('\n');
      };
      const trail = async () =>
        (
          await f.pool.query<{
            kind: string;
            how: string | null;
            ties: number;
          }>(
            `SELECT t.kind, t.under->>'how' AS how, count(y.*)::int AS ties
               FROM platform.agent_trail t LEFT JOIN platform.agent_trail_ties y USING (tenant_id,environment_id,proof_id)
              WHERE (t.tenant_id,t.environment_id,t.principal_id)=($1,$2,$3)
              GROUP BY t.proof_id, t.kind, how, t.recorded_at ORDER BY t.recorded_at`,
            [tenantId, environmentId, actor.principalId],
          )
        ).rows;

      // 1. Figures: worked out by the program from a list this person may read.
      script.say(
        call('erp_query', {
          queryId: ns + 'query.' + DOCKET + '_list',
          arguments: {
            by: [ns + 'field.' + DOCKET + '_currency'],
            figures: [ns + 'field.' + DOCKET + '_total'],
          },
        }),
        () => ({ text: '100.00 in two dockets.' }),
      );
      const told = await mine.ask('What did we get billed?', page).done;
      assert.equal(answerOf(told.events).text, '100.00 in two dockets.');
      assert.match(lastAnswer(), /100\.00 CAD/u);
      assert.deepEqual(
        await trail(),
        [{ kind: 'answer', how: null, ties: 0 }],
        'an answer from the books left no proof',
      );

      // The lists that batches 296 to 301 brought: those that this company did
      // not add have no answer, and one of its design has none for whoever may
      // not open it, though it had one a moment before.
      const asked = async (sourceId: string, words: RegExp) => {
        script.say(
          call('erp_query', { queryId: sourceId, arguments: { rows: true } }),
          () => ({ text: 'Read.' }),
        );
        await mine.ask('And what came in?', page).done;
        assert.match(lastAnswer(), words, sourceId);
      };
      await asked(PAY_SOURCE, /no query, report or source of this company/u);
      await asked(
        MAIL_SOURCES.received,
        /no query, report or source of this company/u,
      );
      await asked(BANK_FITS_SOURCE, /"nothing-there"/u);
      await withoutRight(
        { pool: f.pool, scope: [tenantId, environmentId] } as never,
        actor.principalId,
      )(BANK_RECONCILE, () =>
        asked(
          BANK_FITS_SOURCE,
          /"kept-back".*may not read what this rests on/u,
        ),
      );

      // BATCH-304, the owner's yes of 31 December 2026: the search over
      // everything, as the person who asks. A record they may not read, and one
      // of a company they are not in, is told as one that does not exist.
      const found = async (text: string) => {
        script.say(
          call('erp_query', { queryId: FIND_SOURCE, arguments: { text } }),
          () => ({ text: 'Searched.' }),
        );
        await mine.ask('Where is that one?', page).done;
        // What was typed stands in the answer.
        return lastAnswer().replaceAll(text, 'TYPED');
      };
      await create(GAP, { name: 'Zorrel paper ZK-4471' }, {});
      const away = await create(GAP, { name: 'Zorrel paper ZK-5582' }, {});
      await create(LOAD, { name: 'Zorrel load ZK-6693' }, {});
      for (const [code, name] of [
        ['ZK-4471', /Zorrel paper/u],
        ['ZK-5582', /Zorrel paper/u],
        ['ZK-6693', /Zorrel load/u],
      ] as const)
        assert.match(
          await found(code),
          name,
          'BATCH-304 the search is not open to the assistant',
        );
      const mover = await f.pool.connect();
      try {
        // Fixture state: this one is of another company now.
        await mover.query('BEGIN');
        await mover.query('SET LOCAL session_replication_role = replica');
        const moved = await mover.query(
          `UPDATE north_star_module.${physicalNameFor('table', ns + 'entity.' + GAP)}
              SET legal_entity_id=$1 WHERE record_id=$2`,
          [randomUUID(), away],
        );
        assert.equal(moved.rowCount, 1);
        await mover.query('COMMIT');
      } finally {
        mover.release();
      }
      const never = await found('ZK-5583');
      assert.doesNotMatch(never, /Zorrel/u);
      assert.equal(
        await found('ZK-5582'),
        never,
        'a record of another company leaves a hint',
      );
      await withoutRight(
        { pool: f.pool, scope: [tenantId, environmentId] } as never,
        actor.principalId,
      )(ns + 'permission.' + LOAD + '_read', async () => {
        const none = await found('ZK-6694');
        assert.doesNotMatch(none, /Zorrel/u);
        assert.equal(
          await found('ZK-6693'),
          none,
          'a record they may not read leaves a hint',
        );
      });

      /** Asked, not done before the press, and done once after it. */
      const agreed = async (
        intent: Record<string, unknown>,
        looks: readonly (() => ReturnType<ReturnType<typeof call>>)[],
        state: () => Promise<unknown>,
      ) => {
        const before = await state();
        script.say(
          ...looks,
          call('erp_plan', {
            intents: [{ target: money, ...intent }],
          }),
          (conversation) => {
            const last = conversation.at(-1)!;
            assert.ok(last.role === 'tool');
            const { planId } = JSON.parse(last.results[0]!.content) as {
              planId: string;
            };
            return {
              toolCalls: [
                {
                  name: 'erp_execute',
                  input: { planId, executionIdempotencyKey: planId },
                },
              ],
            };
          },
          () => ({ text: 'Done.' }),
        );
        const asked = mine.ask('Do it', page);
        const card = await asked.until('plan');
        const { id } = (await asked.until('conversation')) as { id: string };
        assert.deepEqual(await state(), before, 'it ran before the press');
        const { status } = await mine.send('decide', {
          conversation: id,
          planId: card.planId,
          digest: card.digest,
          approve: true,
        }).done;
        assert.equal(status, 204);
        assert.equal(answerOf((await asked.done).events).text, 'Done.');
        assert.notDeepEqual(await state(), before, lastAnswer());
        return JSON.stringify(card);
      };

      // 2. The bank account: named by nobody it is asked for, with those there
      // are; named, it stands on the card.
      const issue = { operationId: ns + 'operation.' + PAID + '_action_issue' };
      script.say(
        look(PAID, money),
        call('erp_plan', { intents: [{ ...issue, target: money }] }),
        () => ({ text: 'Which account?' }),
      );
      await mine.ask('Pay it', page).done;
      assert.match(lastAnswer(), /1000 Till.*1010 Bank/u);
      assert.match(
        await agreed(
          { ...issue, arguments: { account: '1010' } },
          [look(PAID, money)],
          ledger,
        ),
        /1010 Bank/u,
      );

      // 3. The payment on both bills, and off one of them again.
      const uses = async (type = PUT) =>
        (
          await f.pool.query<{ id: string }>(
            `SELECT record_id AS id FROM north_star_module.${physicalNameFor('table', ns + 'entity.' + type)}
              WHERE archived_at IS NULL ORDER BY record_id`,
          )
        ).rows;
      await agreed(
        {
          operationId: ns + 'operation.' + PUT + '_create',
          arguments: {
            lines: [
              { target: bills[0], amount: '60' },
              { target: bills[1], amount: '40' },
            ],
          },
        },
        [look(PAID, money), ...bills.map((id) => look(DOCKET, id))],
        uses,
      );
      const put = await uses();
      assert.equal(put.length, 2);
      await agreed(
        {
          operationId: ns + 'operation.' + PUT + '_archive',
          arguments: { applicationIds: [put[0]!.id] },
        },
        [look(PAID, money), look(PUT, put[0]!.id)],
        uses,
      );
      assert.deepEqual(await uses(), [put[1]]);

      // The other direction: what a customer paid, on that customer's invoice.
      const customer = await create('party', {
        number: 'C-01',
        name: 'Marl Terrace',
      });
      const owed = await issued(INVOICE, { customer }, 'Three', '70');
      const got = await create(
        GOT,
        { name: 'Cheque', ...terms, amount: '70' },
        { customer },
      );
      await agreed(
        {
          operationId: ns + 'operation.' + GOT + '_action_issue',
          target: got,
          arguments: { account: '1010' },
        },
        [look(GOT, got)],
        ledger,
      );
      assert.match(
        await agreed(
          {
            operationId: ns + 'operation.' + GOT_PUT + '_create',
            target: got,
            arguments: { lines: [{ target: owed, amount: '70' }] },
          },
          [look(GOT, got), look(INVOICE, owed)],
          () => uses(GOT_PUT),
        ),
        /70/u,
      );
      assert.equal((await uses(GOT_PUT)).length, 1);

      // Each act stands in the proof, under the yes that was given to it.
      const acts = (await trail()).filter(({ kind }) => kind === 'act');
      assert.deepEqual(
        acts.map(({ how, ties }) => [how, ties]),
        [
          ['yes', 1],
          ['yes', 1],
          ['yes', 1],
          ['yes', 1],
          ['yes', 1],
        ],
        'an act left no proof, or not under its yes',
      );

      // What a press waits for stands on its card, before any yes (CLOSE-LIST-1).
      await create(GAP, { name: 'A docket without its paper' }, {});
      const load = await create(LOAD, { name: 'Load 1' }, {});
      script.say(
        look(LOAD, load),
        call('erp_plan', {
          intents: [
            {
              operationId: ns + 'operation.' + LOAD + '_action_go',
              target: load,
            },
          ],
        }),
        () => ({ text: 'Not yet.' }),
      );
      const held = mine.ask('Let load 1 go', page);
      const waits = await held.until('plan');
      const { id: talk } = (await held.until('conversation')) as { id: string };
      assert.match(
        JSON.stringify(waits),
        /Quarry gap/u,
        'the card does not say what the press waits for',
      );
      await mine.send('decide', {
        conversation: talk,
        planId: waits.planId,
        digest: waits.digest,
        approve: false,
      }).done;
      await held.done;

      // The rest stays closed: it is not offered, and refused all the same.
      const closed: readonly (readonly [Record<string, unknown>, RegExp])[] = [
        [
          { act: 'turnBack', target: money },
          /does not have that act|cannot be planned here/u,
        ],
        [
          { act: 'repeat', target: money },
          /does not have that act|cannot be planned here/u,
        ],
        [
          { act: 'send', answers: { to: 'Pilot owner', words: 'Done' } },
          /does not have that act|cannot be planned here/u,
        ],
        [
          { each: { divide: '1', currency: 'CAD' }, steps: [{}] },
          /a list of single steps here/u,
        ],
      ];
      for (const [intent, words] of closed) {
        script.say(call('erp_plan', { intents: [intent] }), () => ({
          text: 'No.',
        }));
        const { events } = await mine.ask('And this', page).done;
        assert.ok(!events.some(({ type }) => type === 'plan'));
        assert.match(lastAnswer(), words);
      }
    },
    {
      drafts: true,
      sticky: () => true,
      chat: script.chat,
      initial: initialOf(
        composeSteps([
          { name: 'Quarry docket', draft: () => paper },
          { name: 'Quarry payment', draft: () => payment },
          { name: 'Quarry invoice', draft: () => invoice },
          { name: 'Quarry receipt', draft: () => receipt },
          {
            name: 'Lines of the bank, and what fits',
            draft: readyList(BANK_FITS_SOURCE),
          },
          { name: 'Find anything', draft: readyList(FIND_SOURCE) },
          {
            name: 'Quarry gap',
            draft: () => ({
              kind: 'addRecordType',
              label: 'Quarry gap',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            }),
          },
          {
            name: 'Quarry load',
            draft: () => ({
              kind: 'addRecordType',
              label: 'Quarry load',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            }),
          },
          {
            name: 'A load stands and goes',
            draft: () => ({
              kind: 'declareLifecycle',
              entity: ns + 'entity.' + LOAD,
              initial: 'Here',
              states: [{ label: 'Here' }, { label: 'Gone' }],
              transitions: [{ label: 'Go', from: 'Here', to: 'Gone' }],
            }),
          },
          {
            name: 'No load goes while a gap is open',
            draft: () => ({
              kind: 'declareReadyBefore',
              step: ns + 'operation.' + LOAD + '_action_go',
              list: ns + 'surface.' + GAP + '_list',
            }),
          },
        ]),
      ),
    },
  );
});
