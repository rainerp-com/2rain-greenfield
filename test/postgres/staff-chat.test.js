"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-379 (estimate 163 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_chat_client_js_1 = require("../helpers/staff-chat-client.js");
const staff_other_approver_js_1 = require("../helpers/staff-other-approver.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
(0, node_test_1.default)('the signed-in chat: only what the person may read, a press before every change, and gone with the sign-in', async () => {
    const script = (0, staff_chat_client_js_1.scriptedChat)();
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        script.on(f.review.runtime);
        const { rows: zone } = await f.pool.query('SELECT time_zone AS zone FROM platform.business_calendar_versions WHERE tenant_id=$1 ORDER BY version DESC LIMIT 1', [f.realm.tenantId]);
        const owner = await (0, staff_preview_client_js_1.ownerSession)(f);
        const mine = (0, staff_chat_client_js_1.chatClient)(f, owner);
        // A conversation lives in one server, and the balancer keeps a sign-in on
        // the server it met first. Another sign-in proves something about this
        // conversation only when it asks that same server.
        const serverOf = async (handle) => (await (0, staff_chat_client_js_1.chatClient)(f, handle).send('history', {}).done).instance;
        const server = await serverOf(owner);
        const beside = async (signIn) => {
            for (let tries = 0; tries < 6; tries += 1) {
                const handle = await signIn();
                if ((await serverOf(handle)) === server)
                    return handle;
            }
            throw new Error('no other sign-in reached the same server');
        };
        const page = '?' +
            new URLSearchParams({
                surface: ns + 'surface.location_detail',
                record: f.locationId,
            }).toString();
        const location = async () => (await f.pool.query(`SELECT to_jsonb(l) AS row FROM north_star_module.${f.locationTable} l WHERE record_id=$1`, [f.locationId])).rows[0].row;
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
        const rename = (name) => () => ({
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
            ['another token', { 'x-erp-csrf': (0, staff_protocol_js_1.csrf)('x'.repeat(43)) }],
            [
                'another site',
                { origin: 'https://elsewhere.test', 'sec-fetch-site': 'cross-site' },
            ],
            ['no panel mark', { 'x-northstar-assistant': undefined }],
            ['no sign-in', { cookie: undefined }],
            ['JSON to a page', {}, '/' + page],
            ['JSON to another path', {}, '/documents-x?assistant=ask'],
        ]) {
            const { status, events } = await mine.send('ask', hello, changed, {
                ...(path && { path }),
            }).done;
            strict_1.default.ok(status === 403 || status === 404, `${what} was let in: ${String(status)}`);
            strict_1.default.equal(events.length, 0, what);
        }
        // The token in the body is not the token in the header.
        strict_1.default.equal((await mine.send('ask', { ...hello, _csrf: (0, staff_protocol_js_1.csrf)(owner) }, { 'x-erp-csrf': undefined }).done).status, 403, 'a token in the body was taken');
        strict_1.default.equal(script.calls.length, 0, 'a refused request reached the model');
        // 2. Three things open it: the setting (on here), the installer's opening
        // with the company's agreement, and a limit. Another company's opening
        // is its own.
        script.say(() => ({ text: 'never' }));
        const refused = async (words) => {
            const answer = (0, staff_chat_client_js_1.answerOf)((await mine.ask('Hello', page).done).events);
            strict_1.default.equal(script.calls.length, 0, 'the closed chat was called');
            strict_1.default.match(answer.text, words);
        };
        const panel = async (handle) => (await (0, staff_preview_client_js_1.transport)(f, handle)('/' + page)).html.includes('data-assistant-panel');
        await (0, staff_chat_client_js_1.setLimit)(f, 1_000_000_000);
        await (0, staff_chat_client_js_1.setChat)(await (0, staff_chat_client_js_1.anotherEnvironment)(f, 'other'), true);
        await refused(/The chat is not open for this company/u);
        strict_1.default.equal(await panel(owner), false, 'a closed chat was offered');
        await (0, staff_chat_client_js_1.setChat)(f, true);
        await (0, staff_chat_client_js_1.setLimit)(f, 0);
        await refused(/no monthly spending limit is set, so nothing was sent/u);
        strict_1.default.equal(await panel(owner), true, 'the open chat is not offered');
        // It is for people who may change the application; for anybody else
        // there is no chat, though the company opened it.
        const second = await (0, staff_other_approver_js_1.anotherApprover)(f.pool, f.realm, 'Someone else');
        const other = await beside(() => (0, staff_preview_client_js_1.sessionFor)(f, second));
        const theirs = (0, staff_chat_client_js_1.chatClient)(f, other);
        strict_1.default.equal(await panel(other), false, 'a person without the right sees the chat');
        strict_1.default.equal((await theirs.send('ask', hello).done).status, 404, 'a person without the right to customize was let in');
        await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT m.tenant_id,m.environment_id,m.role_id,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application'
           FROM platform.current_policy_memberships m WHERE m.principal_id=$1`, [second]);
        // 3. A change waits for a press; a No and a wrong press change nothing.
        // (Undo is not promised here; test/agent/assistant-endpoint.test.ts has
        // the change that can be undone and waits all the same.)
        await (0, staff_chat_client_js_1.setLimit)(f, 1_000_000_000);
        script.say(look, rename('Assistant yard'), () => ({
            text: 'Not renamed.',
        }));
        const declined = mine.ask('Rename this location', page);
        const card = await declined.until('plan');
        const { id } = (await declined.until('conversation'));
        // The platform's own code reads this type: no Undo is promised on it.
        strict_1.default.deepEqual(card.reasons, [
            'The assistant cannot verify Undo for this change, so it needs your OK.',
        ]);
        strict_1.default.deepEqual(await location(), before, 'a change ran before the press');
        const press = {
            conversation: id,
            planId: card.planId,
            digest: card.digest,
        };
        strict_1.default.equal((await mine.send('decide', { ...press, digest: 'x', approve: true })
            .done).status, 409);
        strict_1.default.equal((await theirs.send('decide', { ...press, approve: true }).done).status, 409, 'another person pressed Yes');
        strict_1.default.equal((await mine.send('decide', { ...press, approve: false }).done).status, 204);
        (0, staff_chat_client_js_1.answerOf)((await declined.done).events);
        strict_1.default.deepEqual(await location(), before, 'a declined change ran');
        // The model was told the company's own day, not the demo's.
        const told = JSON.stringify(script.calls[0].conversation);
        strict_1.default.ok(told.includes(zone[0].zone), 'not the calendar of the company');
        // This host makes no record with its lines at once: no word tells of it.
        for (const { system, tools } of script.calls)
            strict_1.default.doesNotMatch(JSON.stringify([system, tools]), /"lines\\?"/u);
        // 4. After the press it runs, once, as the person.
        script.say(look, rename('Assistant yard'), () => ({ text: 'Renamed.' }));
        const asked = mine.ask('Rename it after all', page, { conversation: id });
        const yes = await asked.until('plan');
        strict_1.default.equal((await mine.send('decide', {
            conversation: id,
            planId: yes.planId,
            digest: yes.digest,
            approve: true,
        }).done).status, 204);
        strict_1.default.equal((0, staff_chat_client_js_1.answerOf)((await asked.done).events).text, 'Renamed.');
        const after = await location();
        strict_1.default.ok(Object.values(after).includes('Assistant yard'), 'the pressed change did not run');
        strict_1.default.equal(Number(after.revision), Number(before.revision) + 1);
        const calls = await (0, staff_chat_client_js_1.spent)(f);
        strict_1.default.equal(calls.length, script.calls.length, 'a call was not counted');
        strict_1.default.ok(calls.every((c) => c.purpose === 'chat' && c.settled !== null));
        // 5. No AI employees, and nobody sets one up from here.
        for (const [action, body] of [
            ['employees', {}],
            ['employee-admin', { op: 'create', name: 'Robot' }],
            ['ask', { ...hello, employee: (0, node_crypto_1.randomUUID)() }],
        ])
            strict_1.default.equal((await mine.send(action, body).done).status, 404, 'an AI employee was let in: ' + action);
        // 6. The right to read locations ends: the model asks, and is told no.
        const locations = (revoked) => f.pool.query(`UPDATE platform.current_policy_permission_grants g
              SET revoked_at = CASE WHEN $3 THEN clock_timestamp() END
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND g.tenant_id=$1 AND g.environment_id=$2
              AND g.permission_id ~ ':permission\\.location_'`, [f.realm.tenantId, f.realm.environmentId, revoked]);
        const from = script.calls.length;
        script.say(look, () => ({ text: 'Told.' }));
        const readable = await mine.ask('Which location is this?', '').done;
        strict_1.default.equal((0, staff_chat_client_js_1.answerOf)(readable.events).text, 'Told.');
        strict_1.default.ok(JSON.stringify(script.calls.slice(from)).includes('Assistant yard'), 'the person may read it, and the model was not told');
        strict_1.default.ok((await locations(true)).rowCount > 0);
        const denied = script.calls.length;
        script.say(look, () => ({ text: 'Told.' }));
        const blind = await mine.ask('Which location is this?', '').done;
        strict_1.default.equal((0, staff_chat_client_js_1.answerOf)(blind.events).text, 'Told.');
        strict_1.default.equal(script.calls.length - denied, 2);
        strict_1.default.ok(!JSON.stringify(script.calls.slice(denied)).includes('Assistant yard'), 'a record this person may not read was sent');
        await locations(false);
        // Closed again by the installer: no further call.
        await (0, staff_chat_client_js_1.setChat)(f, false);
        const until = script.calls.length;
        script.say(() => ({ text: 'never' }));
        strict_1.default.match((0, staff_chat_client_js_1.answerOf)((await mine.ask('Hello', page).done).events).text, /The chat is not open for this company/u);
        strict_1.default.equal(script.calls.length, until, 'the chat went on after closing');
        await (0, staff_chat_client_js_1.setChat)(f, true);
        // 7. The same person signed in elsewhere does not reach this chat, and
        // it is gone when its own sign-in ends.
        const history = (client) => client.send('history', { conversation: id, page }).done;
        strict_1.default.match((await history(mine)).text, /Renamed\./u);
        const again = await beside(() => (0, staff_preview_client_js_1.ownerSession)(f));
        strict_1.default.equal((await history((0, staff_chat_client_js_1.chatClient)(f, again))).status, 204, 'another sign-in read the chat');
        // It waits for a press when Sign out comes: that is a No.
        script.say(look, rename('After sign-out'), () => ({
            text: 'never read',
        }));
        const open = mine.ask('Rename it again', page, { conversation: id });
        await open.until('plan');
        const out = await (0, staff_preview_client_js_1.transport)(f, owner)('/auth/signout', new URLSearchParams({ _csrf: (0, staff_protocol_js_1.csrf)(owner) }));
        strict_1.default.equal(out.status, 303);
        await Promise.race([
            open.done,
            new Promise((_, reject) => setTimeout(() => reject(new Error('the chat went on after Sign out')), 15_000).unref()),
        ]);
        strict_1.default.deepEqual(await location(), after, 'a change ran after Sign out');
        await f.pool.query('UPDATE platform.staff_sessions SET revoked_at=NULL WHERE tenant_id=$1 AND revoked_at IS NOT NULL', [f.realm.tenantId]);
        strict_1.default.equal((await history(mine)).status, 204, 'the conversation outlived its sign-in');
    }, { drafts: true, sticky: () => true, chat: script.chat });
});
