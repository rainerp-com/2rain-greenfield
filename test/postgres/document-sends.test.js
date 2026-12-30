"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-261 (estimate 93 s)
/**
 * MARK-SENT-1 on PostgreSQL, over a fee note and a receipt a person built in
 * Customize (test cases only): who sent an issued document, how, to whom and
 * when, as facts of their own under the permission of the document's own
 * Issue. One install; every subtest makes its own documents.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const as_saved_js_1 = require("../helpers/as-saved.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const document_send_js_1 = require("../../packages/canonical-model/src/document-send.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const document_send_operations_js_1 = require("../../packages/runtime/src/document-send-operations.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const issued_papers_js_1 = require("../helpers/issued-papers.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';
const SENT = ISSUE + document_send_js_1.DOCUMENT_SEND_SUFFIX.sent;
const NOT_SENT = ISSUE + document_send_js_1.DOCUMENT_SEND_SUFFIX.notSent;
const LIST_SCOPE = `${NS}parameter.custom_fee_note_list_legal_entity_scope`;
const GET_SCOPE = `${NS}parameter.custom_fee_note_get_legal_entity_scope`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const FACT = {
    sentOn: '2026-06-03',
    way: 'email',
    sentTo: 'Accounts, Harbour',
};
/** The manager may see every customer, so each send says to whom. */
const named = (send) => (0, document_send_js_1.documentSendNamed)(send);
const outcome = (promise) => promise.then((result) => result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
const MARK = (0, engine_press_js_1.placedButton)('markSent', 'custom_fee_note', 'detail');
const TAKE_BACK = (0, engine_press_js_1.placedButton)('takeBackSent', 'custom_fee_note', 'detail');
(0, node_test_1.default)('MARK-SENT-1: an issued document is marked as sent once, by whoever may issue it', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('document-sends', async ({ connection, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, issued_papers_js_1.issuedPapersApplication)({}, (0, as_saved_js_1.placeButtons)(['custom_fee_note', 'markSent'], ['custom_fee_note', 'takeBackSent'])),
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'document-sends',
            port: 0,
        });
        const { runtime } = app;
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const scope = await runtime.entry.run(MANAGER, (view) => Promise.resolve([
                view.tenantId,
                view.environmentId,
                view.principalId,
            ]));
            const invoke = async (local, input) => {
                const result = await world.invoke(local, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const companyB = (0, node_crypto_1.randomUUID)();
            await invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [`${NS}field.legal_entity_name`]: 'Second company',
                    [`${NS}field.legal_entity_code`]: 'OPENB',
                    [`${NS}field.legal_entity_is_default`]: false,
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
            });
            const account = (await invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
            })).recordId;
            const read = (recordId, company = agent_world_js_1.COMPANY) => runtime.entry.run(MANAGER, async (view) => {
                const found = await runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}query.custom_fee_note_get`,
                    arguments: { recordId, [GET_SCOPE]: company },
                });
                return found.records[0];
            });
            const draft = async (name = 'Visit', company = agent_world_js_1.COMPANY) => {
                const { recordId } = await invoke('custom_fee_note_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: { [(0, open_item_fixture_js_1.note)('name')]: name, [(0, open_item_fixture_js_1.note)('currency')]: 'CAD' },
                    relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account },
                });
                const row = await invoke('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: {
                        [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                        [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                        [(0, open_item_fixture_js_1.line)('amount')]: '40',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: recordId },
                });
                return { recordId, lines: [row] };
            };
            const issued = async (name, company = agent_world_js_1.COMPANY) => {
                const { recordId, lines } = await draft(name, company);
                await invoke(ISSUE, {
                    recordId,
                    expectedRevision: (await read(recordId, company)).revision,
                    arguments: {
                        total: '40.00',
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)(lines),
                    },
                });
                return recordId;
            };
            const voided = async (recordId) => invoke('custom_fee_note_action_void', {
                recordId,
                expectedRevision: (await read(recordId)).revision,
                arguments: {},
            });
            const mark = async (recordId, fact = FACT, options = {}, company = agent_world_js_1.COMPANY) => outcome(world.invoke(SENT, {
                recordId,
                expectedRevision: (await read(recordId, company)).revision,
                arguments: fact,
            }, options));
            /** What the page reads: the send that stands now, if any. */
            const standing = async (recordId) => {
                const sendings = await runtime.entry.run(MANAGER, (view) => runtime.documentSends(view, open_item_fixture_js_1.NOTE, [agent_world_js_1.COMPANY], [recordId]));
                return sendings
                    .get(recordId)
                    ?.sends.find(({ withdrawn }) => withdrawn === null);
            };
            const NOBODY = {
                sendNo: 1,
                sentOn: FACT.sentOn,
                way: 'email',
                sentTo: FACT.sentTo,
                recordedBy: '',
            };
            const takeBack = async (recordId, reason, other) => {
                const now = await standing(recordId);
                return outcome(world.invoke(NOT_SENT, {
                    recordId,
                    expectedRevision: (await read(recordId)).revision,
                    arguments: {
                        reason,
                        ...(other ?? (now ? named(now) : NOBODY)),
                    },
                }));
            };
            const recordPath = (recordId) => `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_detail`, record: recordId, [GET_SCOPE]: agent_world_js_1.COMPANY }).toString()}`;
            /** A page of the running application, as the manager's browser has it. */
            const page = async (path, form) => {
                const response = await fetch(app.baseUrl + path, {
                    headers: {
                        cookie: MANAGER.headers.cookie,
                        origin: app.baseUrl,
                        'sec-fetch-site': 'same-origin',
                    },
                    redirect: 'manual',
                    ...(form
                        ? { method: 'POST', body: new URLSearchParams(form) }
                        : {}),
                });
                return { status: response.status, html: await response.text() };
            };
            const button = (0, engine_press_js_1.engineHttp)(app.baseUrl, MANAGER.headers);
            const facts = async (recordId) => (await pool.query(`SELECT s.send_no AS n, s.sent_on::text AS day, s.way, s.sent_to AS "to", s.recorded_by = $2 AS mine,
                      s.company_id::text AS company, w.reason
                 FROM platform.open_item_sends s LEFT JOIN platform.open_item_send_withdrawals w
                   USING (tenant_id,environment_id,entity_id,record_id,send_no)
                WHERE s.record_id = $1 ORDER BY s.send_no`, [recordId, scope[2]])).rows;
            /** The list as the page asks it. */
            const notSent = (company = agent_world_js_1.COMPANY) => runtime.entry.run(MANAGER, (view) => (0, issued_papers_js_1.papersNotSent)(runtime, view, company));
            await t.test('two people at once make one fact; the document does not change', async () => {
                const id = await issued();
                const before = await read(id);
                const both = await Promise.all([
                    mark(id),
                    mark(id, { ...FACT, way: 'post' }),
                ]);
                strict_1.default.equal(both.filter((one) => one === 'succeeded').length, 1, 'two people marked one document as sent twice: ' +
                    both.join(' | '));
                strict_1.default.match(both.join(), /openItem\.sendAlready/u);
                const rows = await facts(id);
                strict_1.default.equal(rows.length, 1, 'one document has two standing sends');
                strict_1.default.deepEqual({ ...rows[0], way: 'either' }, {
                    n: 1,
                    day: '2026-06-03',
                    way: 'either',
                    to: FACT.sentTo,
                    mine: true,
                    company: agent_world_js_1.COMPANY,
                    reason: null,
                });
                strict_1.default.deepEqual(await read(id), before);
                // The same confirmed press again answers, and records nothing.
                const key = (0, node_crypto_1.randomUUID)();
                const other = await issued();
                const input = {
                    recordId: other,
                    expectedRevision: (await read(other)).revision,
                    arguments: FACT,
                };
                for (let press = 0; press < 2; press++)
                    strict_1.default.equal(await outcome(world.invoke(SENT, input, { idempotencyKey: key })), 'succeeded');
                strict_1.default.equal((await facts(other)).length, 1);
                const audit = await pool.query(`SELECT d.changes FROM platform.open_item_sends s
               JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
               JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id)
              WHERE s.record_id=$1::uuid AND i.outcome='SUCCEEDED' AND d.record_id=$1::text`, [other]);
                strict_1.default.equal(audit.rowCount, 1, 'a send has no audit row of its own');
            });
            await t.test('undo is a fact of its own, with a reason; then it can be sent again', async () => {
                const id = await issued();
                strict_1.default.match(await takeBack(id, 'x'), /openItem\.sendNone/u);
                strict_1.default.equal(await mark(id), 'succeeded');
                strict_1.default.match(await takeBack(id, '  '), /openItem\.sendInput/u);
                strict_1.default.equal(await takeBack(id, 'It bounced'), 'succeeded');
                strict_1.default.match(await takeBack(id, 'Again'), /openItem\.sendNone/u);
                strict_1.default.ok((await notSent()).includes(id), 'a document whose send was taken back is missing from Issued, not sent');
                strict_1.default.equal(await mark(id, { ...FACT, way: 'byHand' }), 'succeeded');
                strict_1.default.deepEqual((await facts(id)).map(({ n, way, reason }) => [n, way, reason]), [
                    [1, 'email', 'It bounced'],
                    [2, 'byHand', null],
                ]);
                await strict_1.default.rejects(pool.query('UPDATE platform.open_item_sends SET way=$2 WHERE record_id=$1', [id, 'post']), /openItem\.sendImmutable/u);
                await strict_1.default.rejects(pool.query('DELETE FROM platform.open_item_send_withdrawals WHERE record_id=$1', [id]), /openItem\.sendImmutable/u);
            });
            await t.test('BATCH-257: marking and taking back each take one connection', async () => {
                const id = await issued('One connection');
                strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('marking as sent', () => mark(id)), 'succeeded');
                strict_1.default.equal(await (0, pool_of_one_js_1.onPoolOfOne)('taking a send back', () => takeBack(id, 'It bounced')), 'succeeded');
                strict_1.default.deepEqual((await facts(id)).map(({ reason }) => reason), ['It bounced']);
            });
            await t.test('a confirmation takes back only the send it showed, never a later true one', async () => {
                const id = await issued();
                strict_1.default.equal(await mark(id, { ...FACT, sentTo: 'the wrong address' }), 'succeeded');
                const first = named((await standing(id)));
                // Ann reads send 1 and stops at the confirm page.
                const review = await button.review(recordPath(id), TAKE_BACK, {
                    reason: 'Wrong address',
                });
                strict_1.default.equal(review.status, 200, review.html);
                strict_1.default.match(review.html, /Sent by email on 2026-06-03 to the wrong address, recorded by /u);
                const ann = (0, engine_press_js_1.engineForm)(review.html, 'review');
                // Bob takes it back, sends the invoice again and records it.
                strict_1.default.equal(await takeBack(id, 'Wrong address'), 'succeeded');
                strict_1.default.equal(await mark(id, { ...FACT, way: 'post' }), 'succeeded');
                const stands = [
                    [1, 'Wrong address'],
                    [2, null],
                ];
                const now = async () => (await facts(id)).map(({ n, reason }) => [n, reason]);
                const late = await page(recordPath(id), ann);
                strict_1.default.deepEqual(await now(), stands, 'a confirmation took back a send it never showed');
                strict_1.default.equal(late.status, 409);
                strict_1.default.doesNotMatch(late.html, / data-step-done/u);
                // Directly, for send 1 and for send 2 under other words.
                for (const wrong of [
                    first,
                    { ...first, sendNo: 2 },
                    { ...first, sendNo: 2, way: 'post', sentTo: 'Somebody' },
                ])
                    strict_1.default.match(await takeBack(id, 'Wrong address', wrong), /openItem\.sendChanged/u, 'a confirmation took back a send it never showed');
                strict_1.default.deepEqual(await now(), stands);
                strict_1.default.equal(await takeBack(id, 'It came back'), 'succeeded');
            });
            await t.test('each state offers the one act that fits it, and none as an ordinary operation', async () => {
                const open = await issued('Offered open');
                const marked = await issued('Offered marked');
                strict_1.default.equal(await mark(marked), 'succeeded');
                const gone = await issued('Offered void');
                await voided(gone);
                const { recordId: early } = await draft('Offered draft');
                const list = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: agent_world_js_1.COMPANY }).toString()}`;
                for (const [state, path, own, form] of [
                    ['draft', recordPath(early), ISSUE, null],
                    ['open', recordPath(open), 'custom_fee_note_action_void', MARK],
                    [
                        'marked',
                        recordPath(marked),
                        'custom_fee_note_action_void',
                        TAKE_BACK,
                    ],
                    ['void', recordPath(gone), null, null],
                    ['list', list, null, null],
                ]) {
                    const { status, html } = await page(path);
                    strict_1.default.equal(status, 200, state);
                    // The page does carry its ordinary actions.
                    if (own)
                        strict_1.default.ok(html.includes(`data-operation-id="${NS}operation.${own}"`), state);
                    strict_1.default.ok(!/\.mark_(?:not_)?sent/u.test(html), 'an ordinary button offers a sending action: ' + state);
                    strict_1.default.deepEqual([MARK, TAKE_BACK].filter((one) => html.includes(one)), form ? [form] : [], state);
                }
            });
            await t.test('a draft and a voided document are refused; a void after sending keeps the fact', async () => {
                const { recordId } = await draft();
                const early = await mark(recordId);
                strict_1.default.match(early, /openItem\.sendDraft/u, 'a draft was marked as sent: ' + early);
                const gone = await issued();
                await voided(gone);
                strict_1.default.match(await mark(gone), /openItem\.sendVoid/u);
                const late = await issued();
                strict_1.default.equal(await mark(late), 'succeeded');
                await voided(late);
                strict_1.default.equal((await facts(late)).length, 1);
                const listed = await notSent();
                for (const id of [recordId, gone, late])
                    strict_1.default.ok(!listed.includes(id));
            });
            await t.test('what was typed is checked: no later day, a known way, plain words', async () => {
                const id = await issued();
                const later = new Date(Date.now() + 3 * 86_400_000)
                    .toISOString()
                    .slice(0, 10);
                strict_1.default.match(await mark(id, { ...FACT, sentOn: later }), /openItem\.sendFuture/u);
                for (const sentOn of ['0026-06-03', '0000-01-01', '1999-12-31'])
                    strict_1.default.match(await mark(id, { ...FACT, sentOn }), /openItem\.sendDay\b/u);
                for (const wrong of [
                    { ...FACT, sentOn: '2026-02-31' },
                    { ...FACT, way: 'pigeon' },
                    { ...FACT, sentTo: ' ' },
                    { ...FACT, sentTo: 'A\u202eB' },
                    { ...FACT, sentTo: '\u200b' },
                    { ...FACT, sentTo: 'A\u00adB' },
                    { ...FACT, sentTo: 'x'.repeat(201) },
                    { sentOn: FACT.sentOn, way: FACT.way },
                    { ...FACT, by: 'somebody else' },
                ])
                    strict_1.default.match(await mark(id, wrong), /openItem\.sendInput/u);
                strict_1.default.deepEqual(await facts(id), []);
            });
            await t.test("another company's document is refused, and its list is its own", async () => {
                const mine = await issued();
                const theirs = await issued('Visit B', companyB);
                strict_1.default.deepEqual(await notSent(companyB), [theirs]);
                strict_1.default.ok(!(await notSent()).includes(theirs));
                const memberships = (await pool.query(`SELECT membership_id::text AS id, legal_entity_id::text AS company FROM platform.current_policy_memberships
                WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`, scope)).rows;
                const { revision } = await read(mine);
                await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
              WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`, [...scope, companyB]);
                let across;
                try {
                    across = await outcome(world.invoke(SENT, {
                        recordId: mine,
                        expectedRevision: revision,
                        arguments: FACT,
                    }));
                    strict_1.default.equal(await mark(theirs, FACT, {}, companyB), 'succeeded');
                }
                finally {
                    for (const { id, company } of memberships)
                        await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id = $2 WHERE membership_id = $1', [id, company]);
                }
                strict_1.default.notEqual(across, 'succeeded', "a person of company B marked company A's document as sent");
                strict_1.default.deepEqual(await facts(mine), []);
            });
            await t.test('the database itself asks for the right to issue, in the document’s company', async () => {
                const id = await issued();
                const input = {
                    recordId: id,
                    expectedRevision: (await read(id)).revision,
                    arguments: FACT,
                };
                // Straight to the writer, past every check in front of it: a
                // confirmation spent in the same transaction, by somebody whose
                // only membership is in the other company.
                const direct = async (company) => {
                    const client = await pool.connect();
                    try {
                        await client.query('BEGIN');
                        await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", scope);
                        await client.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                  WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`, [...scope, company]);
                        const { rows } = await client.query('SELECT release_id, fence FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', scope.slice(0, 2));
                        const grant = (0, node_crypto_1.randomUUID)();
                        const key = (0, node_crypto_1.randomUUID)();
                        const call = [
                            grant,
                            'northstar.openitem:capability.open_item_send',
                        ];
                        const rest = [
                            rows[0].release_id,
                            rows[0].fence,
                            NS + 'operation.' + SENT,
                            key,
                            JSON.stringify(input),
                            'UI',
                        ];
                        await client.query('SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11)', [...call, ...scope, ...rest]);
                        await client.query('SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7,$8)', [...call, ...rest]);
                        await client.query('SELECT platform.open_item_send_apply($1,$2)', [grant, id]);
                        return 'recorded';
                    }
                    catch (error) {
                        return error.message;
                    }
                    finally {
                        await client.query('ROLLBACK');
                        client.release();
                    }
                };
                strict_1.default.equal(await direct(null), 'recorded');
                strict_1.default.equal(await direct(agent_world_js_1.COMPANY), 'recorded');
                strict_1.default.equal(await direct(companyB), 'openItem.sendNotPermitted', 'the database let another company’s person record a send');
            });
            await t.test('no right to issue: refused, and the page offers nothing', async () => {
                const id = await issued();
                const revision = (await read(id)).revision;
                const issue = await runtime.entry.run(MANAGER, (view) => Promise.resolve((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === `${NS}operation.${ISSUE}`)));
                const revoke = (at) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = ${at}
                WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)`, [scope[0], scope[1], issue.permissionId]);
                await revoke('clock_timestamp()');
                try {
                    strict_1.default.match(await outcome(world.invoke(SENT, {
                        recordId: id,
                        expectedRevision: revision,
                        arguments: FACT,
                    })), /PERMISSION_DENIED|POLICY_DENIED/u);
                }
                finally {
                    await revoke('NULL');
                }
                strict_1.default.deepEqual(await facts(id), []);
                strict_1.default.equal(await mark(id), 'succeeded');
            });
            await t.test('every type we issue has it under its own Issue’s right; the release is unchanged', async () => {
                await runtime.entry.run(MANAGER, (view) => {
                    const { payload } = view.projections.operation;
                    const operations = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
                    for (const entity of [open_item_fixture_js_1.NOTE, open_item_fixture_js_1.RECEIPT])
                        for (const action of ['sent', 'notSent']) {
                            const derived = (0, document_send_operations_js_1.documentSendOf)(operations, entity, action);
                            const own = operations.find((op) => op.operationId ===
                                derived.documentSend.issueOperationId);
                            strict_1.default.equal(derived.permissionId, own.permissionId);
                            strict_1.default.equal(derived.confirmation, 'humanRequired');
                        }
                    strict_1.default.ok(!JSON.stringify(payload).includes('mark_sent'));
                    return Promise.resolve();
                });
                const { recordId } = await invoke('custom_receipt_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.receipt)('name')]: 'Transfer',
                        [(0, open_item_fixture_js_1.receipt)('currency')]: 'CAD',
                        [(0, open_item_fixture_js_1.receipt)('amount')]: '5',
                    },
                    relations: { [open_item_fixture_js_1.RECEIPT_ACCOUNT]: account },
                });
                await invoke('custom_receipt_action_issue', {
                    recordId,
                    expectedRevision: 1,
                    arguments: { total: '5.00' },
                });
                strict_1.default.equal(await outcome(world.invoke('custom_receipt_action_issue.mark_sent', {
                    recordId,
                    expectedRevision: 2,
                    arguments: FACT,
                })), 'succeeded');
            });
            await t.test('the assistant prepares it; nothing is recorded until a person says yes', async () => {
                const id = await issued('For the assistant');
                for (const yes of [false, true]) {
                    const shown = [];
                    const agent = new session_js_1.OperationsAgentSession({
                        runtime,
                        companyId: agent_world_js_1.COMPANY,
                        personHeaders: { cookie: 'northstar-demo-actor=manager' },
                        immediateEdits: [],
                        approve: (card) => {
                            shown.push(JSON.stringify(card));
                            return Promise.resolve(yes);
                        },
                    });
                    const contract = await agent.call('erp_discover', {
                        mode: 'contracts',
                        canonicalIds: [NS + 'operation.' + SENT],
                    });
                    strict_1.default.match(JSON.stringify(contract), /it sends nothing/u);
                    await agent.call('erp_query', {
                        queryId: 'custom_fee_note_get',
                        arguments: { recordId: id },
                    });
                    const planned = await agent.call('erp_plan', {
                        intents: [{ operationId: SENT, target: id, arguments: FACT }],
                    });
                    const { planId } = planned.content;
                    strict_1.default.equal(shown.length, 1, JSON.stringify(planned));
                    strict_1.default.ok(shown[0].includes(FACT.sentTo), shown[0]);
                    const executed = await agent.call('erp_execute', {
                        planId: planId ?? (0, node_crypto_1.randomUUID)(),
                        executionIdempotencyKey: 'mark-' + String(yes),
                    });
                    strict_1.default.equal((await facts(id)).length, yes ? 1 : 0, JSON.stringify(executed));
                }
                strict_1.default.equal((await pool.query(`SELECT FROM platform.open_item_sends s JOIN platform.trust_action_invocations i
                   USING (tenant_id,environment_id,invocation_id) WHERE s.record_id=$1 AND i.channel='AGENT'`, [id])).rowCount, 1);
            });
            await t.test('the assistant takes back the send it shows, not one the model names', async () => {
                const id = await issued('Assistant undo');
                const shown = [];
                const agent = new session_js_1.OperationsAgentSession({
                    runtime,
                    companyId: agent_world_js_1.COMPANY,
                    personHeaders: { cookie: 'northstar-demo-actor=manager' },
                    immediateEdits: [],
                    approve: (card) => {
                        shown.push(JSON.stringify(card));
                        return Promise.resolve(true);
                    },
                });
                await agent.call('erp_query', {
                    queryId: 'custom_fee_note_get',
                    arguments: { recordId: id },
                });
                const plan = async (args) => agent.call('erp_plan', {
                    intents: [
                        { operationId: NOT_SENT, target: id, arguments: args },
                    ],
                });
                strict_1.default.match(JSON.stringify(await plan({ reason: 'x' })), /not marked as sent/u);
                strict_1.default.equal(await mark(id), 'succeeded');
                await plan({ reason: 'x', sendNo: 1 });
                strict_1.default.equal(shown.length, 0);
                const planned = await plan({ reason: 'It bounced' });
                strict_1.default.equal(shown.length, 1, JSON.stringify(planned));
                const card = shown.join();
                for (const said of [FACT.sentOn, FACT.sentTo, 'It bounced'])
                    strict_1.default.ok(card.includes(said), card);
                const { planId } = planned.content;
                const executed = await agent.call('erp_execute', {
                    planId: planId ?? (0, node_crypto_1.randomUUID)(),
                    executionIdempotencyKey: 'take-back',
                });
                strict_1.default.deepEqual((await facts(id)).map(({ reason }) => reason), ['It bounced'], JSON.stringify(executed));
            });
            await t.test('clicked: not sent yet, mark, the list, not sent after all, void', async () => {
                const id = await issued('Clicked');
                const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                    ? { channel: 'chrome' }
                    : {});
                try {
                    const context = await browser.newContext({
                        baseURL: app.baseUrl,
                        viewport: { width: 1280, height: 900 },
                    });
                    await context.addCookies([
                        {
                            name: 'northstar-demo-actor',
                            value: 'manager',
                            url: app.baseUrl,
                        },
                    ]);
                    const page = await context.newPage();
                    const list = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: agent_world_js_1.COMPANY, view: issued_papers_js_1.NOTES_WITH_SENDING }).toString()}`;
                    const record = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_detail`, record: id, [GET_SCOPE]: agent_world_js_1.COMPANY }).toString()}`;
                    const waiting = (await notSent()).length;
                    // The address the old filter had leads to the list, in its company.
                    await page.goto(`${list}&sending=notSent`);
                    strict_1.default.match(page.url(), /custom_issued_papers_list/u);
                    strict_1.default.ok(page.url().includes(agent_world_js_1.COMPANY), page.url());
                    strict_1.default.equal(await page.locator('tr[data-record-id]').count(), waiting);
                    strict_1.default.match(await page.locator(`tr[data-record-id="${id}"]`).innerText(), /Not sent yet/u);
                    await page
                        .locator(`tr[data-record-id="${id}"] a.record-link`)
                        .click();
                    const panel = page.getByRole('region', { name: 'Sent' });
                    strict_1.default.match(await panel.innerText(), /Not sent yet\./u);
                    const field = (name) => page.locator(`[name="ask:${name}"]`);
                    const act = async (name) => {
                        await page.locator('main').evaluate((main) => {
                            for (const one of main.querySelectorAll('details'))
                                one.open = true;
                        });
                        await page
                            .locator('main')
                            .getByRole('button', { name, exact: true })
                            .click();
                    };
                    const yes = async (reads) => {
                        await page.getByRole('button', { name: 'Review' }).click();
                        await page.locator('[data-step-review]').waitFor();
                        strict_1.default.match(await page.locator('main').innerText(), reads);
                    };
                    const agree = async () => {
                        await page.locator('[data-step-review] button').click();
                        await page.locator('[data-step-done]').waitFor();
                        await page.goto(record);
                    };
                    await act('Mark as sent');
                    strict_1.default.match(await page.locator('main').innerText(), /The app does not send it for you/u);
                    await field('sentOn').fill('2026-06-03');
                    await field('way').selectOption('Post');
                    await field('sentTo').fill('Ann <Harbour>');
                    await yes(/by post, to Ann <Harbour>[^]*The app sends nothing itself/u);
                    strict_1.default.deepEqual(await facts(id), []);
                    await agree();
                    strict_1.default.match(await panel.innerText(), /Sent on 2026-06-03, by post, to Ann <Harbour>\. Recorded by /u);
                    await page.goto(list);
                    strict_1.default.match(await page.locator(`tr[data-record-id="${id}"]`).innerText(), /Sent[\s\S]*2026-06-03, by post/u);
                    await page.goto(record);
                    await act('Not sent after all');
                    await field('reason').fill('Wrong address');
                    await yes(/Sent by post on 2026-06-03 to Ann <Harbour>, recorded by /u);
                    await agree();
                    strict_1.default.match(await panel.innerText(), /Not sent yet\./u);
                    await panel
                        .getByText('Recorded earlier and taken back')
                        .click();
                    strict_1.default.match(await panel.innerText(), /Wrong address/u);
                    strict_1.default.equal(await mark(id), 'succeeded');
                    await voided(id);
                    await page.goto(record);
                    strict_1.default.match(await panel.innerText(), /This document was voided after it was sent\./u);
                    strict_1.default.ok(!(await page.content()).includes(MARK));
                    // A draft says nothing about sending.
                    const { recordId } = await draft('Still a draft');
                    await page.goto(record.replace(id, recordId));
                    strict_1.default.equal(await panel.count(), 0);
                }
                finally {
                    await browser.close();
                }
            });
            await t.test('whoever sees "not shown to you" for the customer does not see to whom', async () => {
                const id = await issued('Withheld');
                const to = 'Harbour Clinic, Ms Okafor';
                strict_1.default.equal(await mark(id, { ...FACT, sentTo: 'Harbour, first try' }), 'succeeded');
                strict_1.default.equal(await takeBack(id, 'It bounced'), 'succeeded');
                strict_1.default.equal(await mark(id, { ...FACT, sentTo: to }), 'succeeded');
                const list = `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: agent_world_js_1.COMPANY, view: issued_papers_js_1.NOTES_WITH_SENDING }).toString()}`;
                const whole = await page(recordPath(id));
                strict_1.default.ok(whole.html.includes(to));
                strict_1.default.ok(whole.html.includes('Harbour, first try'));
                const member = (company) => pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`, [...scope, company]);
                // A role in one company may issue the note; its customer is a
                // record every company shares, so the name is withheld.
                await member(agent_world_js_1.COMPANY);
                try {
                    const record = await page(recordPath(id));
                    const rows = await page(list);
                    const file = await page(`${list}&export=csv`);
                    const review = await button.review(recordPath(id), TAKE_BACK, {
                        reason: 'x',
                    });
                    const shown = [];
                    const agent = new session_js_1.OperationsAgentSession({
                        runtime,
                        companyId: agent_world_js_1.COMPANY,
                        personHeaders: { cookie: 'northstar-demo-actor=manager' },
                        immediateEdits: [],
                        approve: (card) => {
                            shown.push(JSON.stringify(card));
                            return Promise.resolve(true);
                        },
                    });
                    const asked = await agent.call('erp_query', {
                        queryId: 'custom_fee_note_get',
                        arguments: { recordId: id },
                    });
                    const planned = await agent.call('erp_plan', {
                        intents: [
                            {
                                operationId: NOT_SENT,
                                target: id,
                                arguments: { reason: 'x' },
                            },
                        ],
                    });
                    strict_1.default.equal(record.status, 200);
                    strict_1.default.match(record.html, /not shown to you/u);
                    strict_1.default.match(rows.html, /2026-06-03, by email/u);
                    for (const [at, said] of Object.entries({
                        page: record.html,
                        list: rows.html,
                        export: file.html,
                        'confirm page': review.html,
                        assistant: JSON.stringify([asked, planned, shown]),
                    }))
                        strict_1.default.ok(!/Okafor|Harbour/u.test(said), 'to whom it was sent is told where the customer is withheld: ' +
                            at);
                    strict_1.default.match(record.html, /Sent on 2026-06-03, by email, to \(not shown to you\)\. Recorded by /u);
                    // The undo is refused in words, never shown by halves.
                    const sentence = document_send_js_1.DOCUMENT_SEND_REFUSALS['openItem.sendNotShown'];
                    strict_1.default.ok(record.html.includes(sentence));
                    strict_1.default.ok(!record.html.includes(TAKE_BACK));
                    strict_1.default.equal(review.status, 422);
                    strict_1.default.ok(review.html.includes(sentence));
                    strict_1.default.ok(JSON.stringify(planned).includes(sentence));
                    strict_1.default.deepEqual(shown, []);
                }
                finally {
                    await member(null);
                }
                strict_1.default.equal((await facts(id)).at(-1).reason, null);
            });
            await t.test('a person with a staff name is named, and so is who took it back', async () => {
                await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
              VALUES ($1,$2,$3::uuid,sha256(convert_to($3::uuid::text,'UTF8')),'Ann Whitfield','local','active')`, scope);
                const id = await issued('Named');
                strict_1.default.equal(await mark(id), 'succeeded');
                strict_1.default.match((await page(recordPath(id))).html, /to Accounts, Harbour\. Recorded by Ann Whitfield on /u);
                const review = await button.review(recordPath(id), TAKE_BACK, {
                    reason: 'Wrong month',
                });
                strict_1.default.match(review.html, /Sent by email on 2026-06-03 to Accounts, Harbour, recorded by Ann Whitfield/u);
                // The same yes twice: it is told again, and recorded once.
                const yes = (0, engine_press_js_1.engineForm)(review.html, 'review');
                for (const press of [1, 2])
                    strict_1.default.match((await page(recordPath(id), yes)).html, /It was recorded as not sent after all/u, String(press));
                strict_1.default.equal((await facts(id)).length, 1);
                strict_1.default.match((await page(recordPath(id))).html, /recorded by Ann Whitfield on [\d-]+(?: \(UTC\))?\. Taken back by Ann Whitfield on [\d-]+(?: \(UTC\))?: Wrong month/u);
            });
            strict_1.default.ok(document_send_js_1.DOCUMENT_SEND_REFUSALS['openItem.sendDraft']);
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
