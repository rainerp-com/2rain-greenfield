"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-104 (estimate 542 s)
/**
 * FORM-GAPS-1 on PostgreSQL: Cancel needs a reason, Expire does not, and both
 * end in the same stage. By every way a person or the assistant makes an
 * action, Cancel without its reason is refused and writes nothing, and Expire
 * is never asked for one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const given_text_setup_js_1 = require("../helpers/given-text-setup.js");
const postgres_js_1 = require("../helpers/postgres.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const NS = 'northstar.app';
const STATE = `${NS}:derived_state_field.machine.${given_text_setup_js_1.TICKET}`;
const state = (name) => `${NS}:state.${given_text_setup_js_1.TICKET}_${name}`;
const EMPTY = (name) => `Cancel is not possible now. “Reason” on ${name} is empty. Write it there first. Nothing was changed.`;
const cookie = 'northstar-demo-actor=manager';
(0, node_test_1.default)('FORM-GAPS-1: Cancel needs its reason by every way to make it, and Expire never does', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('given-text', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'given-text',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const activate = async (change) => {
                const draft = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await opened.service.approve(draft.patchId);
                strict_1.default.equal((await opened.service.activate(draft.patchId)).status, 'activated');
            };
            /** The rule as a person makes it: the form on Customize, filled in
             * by its visible words. */
            const activateReasonForm = async () => {
                const url = new URL('/?customize', app.baseUrl);
                const html = await (await fetch(url, { headers: { cookie } })).text();
                const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
                    .map((m) => m[0])
                    .find((f) => f.includes('an action on Tickets needs “Reason”'));
                strict_1.default.ok(form, 'Customize offers no form for a reason');
                const action = /<option value="([^"]+)">Cancel \(to Closed\)<\/option>/u.exec(form)?.[1];
                strict_1.default.equal(action, given_text_setup_js_1.CANCEL);
                const answer = await fetch(url, {
                    method: 'POST',
                    headers: { cookie, origin: url.origin },
                    body: new URLSearchParams({
                        ...Object.fromEntries([
                            ...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
                        ].map((m) => [m[1], m[2]])),
                        operationId: action,
                    }),
                });
                const said = (0, rate_hires_js_1.words)(await answer.text());
                strict_1.default.ok(said.includes(`Cancel on Tickets is refused while “Reason” on the record is empty. ${index_js_1.TEXT_GIVEN_WORDS}`), said.slice(-1500));
                const { rows } = await pool.query(`SELECT patch_id::text AS id, convert_from(payload, 'UTF8')::jsonb AS patch
                 FROM platform.customization_patches ORDER BY created_at DESC LIMIT 1`);
                strict_1.default.deepEqual(rows[0].patch, given_text_setup_js_1.reasonRule);
                await opened.service.approve(rows[0].id);
                strict_1.default.equal((await opened.service.activate(rows[0].id)).status, 'activated');
            };
            await activate(given_text_setup_js_1.ticketTypes);
            await activateReasonForm();
            for (const step of given_text_setup_js_1.callSteps)
                await activate(step);
            const frame = (await opened.service.targets()).boards?.find((b) => b.frame.entityId === given_text_setup_js_1.TICKETS);
            strict_1.default.ok(frame);
            const board = (0, index_js_1.draftBoardRevision)(frame, 'Tickets board', (0, index_js_1.defaultBoardChoices)(frame));
            await activate(board);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            let made = 0;
            const ticket = async (reason) => {
                const name = `T-${String(++made)}`;
                const { recordId } = await world.create(given_text_setup_js_1.TICKET, {
                    name,
                    ...(reason !== undefined && { reason }),
                });
                return { name, recordId };
            };
            const read = (recordId) => world.read(given_text_setup_js_1.TICKET, recordId);
            const stage = async (recordId) => (await read(recordId)).values[STATE];
            const page = (surface, more) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', surface);
                for (const [key, value] of Object.entries(more))
                    url.searchParams.set(key, value);
                return url;
            };
            const get = async (url) => (await fetch(url, { headers: { cookie } })).text();
            const post = async (url, form) => {
                const answer = await fetch(url, {
                    method: 'POST',
                    redirect: 'manual',
                    headers: { cookie, origin: new URL(app.baseUrl).origin },
                    body: new URLSearchParams(form),
                });
                return answer.text();
            };
            /** The hidden values and the button of the form that says `label`. */
            const formOf = (html, label) => {
                const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
                    .map((m) => m[0])
                    .find((f) => new RegExp(`>\\s*${label}\\s*</button>`, 'u').test(f));
                if (!form)
                    return null;
                const button = new RegExp(`<button[^>]*\\bname="([^"]+)"[^>]*\\bvalue="([^"]*)"[^>]*>\\s*${label}\\s*</button>`, 'u').exec(form);
                return Object.fromEntries([
                    ...[
                        ...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
                    ].map((m) => [m[1], m[2].replaceAll('&quot;', '"')]),
                    ...(button ? [[button[1], button[2]]] : []),
                ]);
            };
            const onPage = async (local, recordId, label) => {
                const url = page(`${NS}:surface.${local}_detail`, {
                    record: recordId,
                    [`${NS}:parameter.${local}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                });
                const start = formOf(await get(url), label);
                strict_1.default.ok(start, `the page offers no ${label}`);
                const asked = await post(url, start);
                const confirm = [...asked.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
                    .map((m) => m[0])
                    .find((f) => f.includes('name="confirmationGrant"'));
                if (!confirm)
                    return (0, rate_hires_js_1.words)(asked);
                return (0, rate_hires_js_1.words)(await post(url, Object.fromEntries([
                    ...confirm.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
                ].map((m) => [m[1], m[2].replaceAll('&quot;', '"')]))));
            };
            const onBoard = async (recordId, operationId) => {
                const url = page(board.surfaceId, {
                    [`${NS}:parameter.${given_text_setup_js_1.TICKET}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                });
                const value = (html, name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1];
                const card = {
                    recordId,
                    expectedRevision: String((await read(recordId)).revision),
                    sourceState: state('open'),
                };
                const task = await post(url, { boardAction: 'open', ...card });
                const next = (html, boardAction) => {
                    const boardTicket = value(html, 'boardTicket');
                    strict_1.default.ok(boardTicket, (0, rate_hires_js_1.words)(html).slice(-900));
                    return {
                        boardAction,
                        ...card,
                        boardTicket,
                        idempotencyKey: value(html, 'idempotencyKey'),
                        operationId,
                    };
                };
                const review = await post(url, next(task, 'choose'));
                return (0, rate_hires_js_1.words)(await post(url, {
                    ...next(review, 'confirm'),
                    confirmationGrant: value(review, 'confirmationGrant'),
                }));
            };
            const byCall = (channel) => async (recordId, operationId) => {
                const { revision } = await read(recordId);
                return world
                    .invoke(operationId.split(':operation.')[1], { recordId, expectedRevision: revision }, { channel })
                    .then(({ outcome }) => outcome, (error) => error.message);
            };
            const ways = {
                'the record page': (recordId, operationId) => onPage(given_text_setup_js_1.TICKET, recordId, operationId === given_text_setup_js_1.CANCEL ? 'Cancel' : 'Expire'),
                'the board': onBoard,
                'a request': byCall('UI'),
                'the assistant': byCall('AGENT'),
            };
            for (const [way, press] of Object.entries(ways))
                await t.test(`${way}: Cancel asks, Expire does not`, async () => {
                    for (const reason of [undefined, '   ', '\u200b\u3164\u00a0']) {
                        const one = await ticket(reason);
                        const was = await read(one.recordId);
                        const said = await press(one.recordId, given_text_setup_js_1.CANCEL);
                        strict_1.default.ok(said.includes(EMPTY(one.name)), `cancelled without a reason from ${way}: ${said.slice(-900)}`);
                        strict_1.default.deepEqual(await read(one.recordId), was);
                        // The other action into the same stage goes ahead.
                        const other = await press(one.recordId, given_text_setup_js_1.EXPIRE);
                        strict_1.default.equal(await stage(one.recordId), state('closed'), `Expire was asked for a reason from ${way}: ${other.slice(-900)}`);
                    }
                    const given = await ticket('Customer asked');
                    const said = await press(given.recordId, given_text_setup_js_1.CANCEL);
                    strict_1.default.equal(await stage(given.recordId), state('closed'), said.slice(-900));
                    strict_1.default.equal((await read(given.recordId)).values[given_text_setup_js_1.REASON], 'Customer asked');
                });
            await t.test('a list leads to the record, where the action asks', async () => {
                const one = await ticket();
                const list = await get(page(`${NS}:surface.${given_text_setup_js_1.TICKET}_list`, {
                    [`${NS}:parameter.${given_text_setup_js_1.TICKET}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                }));
                strict_1.default.ok(list.includes(one.recordId));
                // It holds no action of its own that could leave the reason out.
                strict_1.default.ok(!list.includes(given_text_setup_js_1.CANCEL), 'the list makes the action');
                strict_1.default.ok(!list.includes(given_text_setup_js_1.EXPIRE));
            });
            await t.test('a linked step: the other record’s action is refused whole, and the one beside it goes', async () => {
                const pair = async (reason) => {
                    const one = await ticket(reason);
                    const { recordId } = await world.create(given_text_setup_js_1.CALL, { name: `Call ${one.name}` }, { ticket: one.recordId });
                    return { ...one, call: recordId };
                };
                const callState = async (recordId) => (await world.read(given_text_setup_js_1.CALL, recordId)).values[`${NS}:derived_state_field.machine.${given_text_setup_js_1.CALL}`];
                const none = await pair();
                const said = await onPage(given_text_setup_js_1.CALL, none.call, 'Call off');
                strict_1.default.ok(said.includes(`“Reason” on ${none.name} is empty.`), `a linked step cancelled without a reason: ${said.slice(-900)}`);
                strict_1.default.equal(await stage(none.recordId), state('open'), 'cancelled without a reason by a linked step');
                strict_1.default.equal(await callState(none.call), `${NS}:state.${given_text_setup_js_1.CALL}_planned`);
                await onPage(given_text_setup_js_1.CALL, none.call, 'Let lapse');
                strict_1.default.equal(await stage(none.recordId), state('closed'));
                const given = await pair('Not needed any more');
                await onPage(given_text_setup_js_1.CALL, given.call, 'Call off');
                strict_1.default.equal(await stage(given.recordId), state('closed'));
                strict_1.default.equal(await callState(given.call), `${NS}:state.${given_text_setup_js_1.CALL}_over`);
            });
            t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
