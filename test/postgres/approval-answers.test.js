"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-755 (estimate 200 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: "Approve" and "Send back" as buttons that a
 * company puts beside the rows of its own list, and over the ticked ones. What a
 * person reads before the yes is everything the record itself shows of the
 * request; who asked, who gave another step and whose right was taken away are
 * refused as the approval engine refuses them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const approval_card_js_1 = require("../../packages/runtime/src/approval-card.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const approve_by_amount_world_js_1 = require("../helpers/approve-by-amount-world.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const LIST = `${agent_world_js_1.NS}:surface.custom_approvals_list`;
(0, node_test_1.default)('a request is answered from a list the company made', { timeout: 1_800_000 }, async (t) => {
    await (0, approve_by_amount_world_js_1.withAmounts)('approval-answers', false, async (c) => {
        const { lists } = await c.service.targets();
        const ready = lists.find(({ surfaceId }) => surfaceId === index_js_1.APPROVAL_SOURCES.waiting)?.ofSource?.ready?.[0]?.patches;
        strict_1.default.equal(ready.filter(({ kind }) => kind === 'addPopupActionRevision').length, 4, 'the list comes without its buttons');
        await c.publish(ready);
        const { lea, leo, ada } = c.people;
        const buyer = (work) => c.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, work);
        const press = (0, engine_press_js_1.engineGateway)(c.app.runtime);
        const waitingId = async (asked) => (await c.waiting(asked))[0].id;
        const at = (does, rowId) => ({
            surfaceId: LIST,
            actionId: buttonOf[does],
            company: agent_world_js_1.COMPANY,
            recordId: null,
            rowId,
        });
        const buttonOf = await buyer((view) => {
            const { surfaces } = view.projections.surface.payload;
            const beside = surfaces
                .find(({ surfaceId }) => surfaceId === LIST)
                .popupActions.map(({ revision }) => revision)
                .filter(({ place }) => place === 'row');
            const of = (action) => beside.find(({ target }) => target.action === action).actionId;
            return Promise.resolve({
                approve: of('approveRequest'),
                send_back: of('sendBackRequest'),
            });
        });
        /** The review of a button for this person, or its refusal. */
        const look = (who, does, rowId, reason = 'I checked it') => who(async (view) => press.read(view, at(does, rowId), reason === null ? null : { reason }));
        const seen = async (...of) => {
            const answer = await look(...of);
            strict_1.default.equal(answer?.kind, 'review', JSON.stringify(answer));
            return answer;
        };
        const said = (answer) => answer?.kind === 'refused'
            ? [answer.reason, answer.sentence]
            : [answer?.kind];
        const saysOf = (answer) => answer?.kind === 'done'
            ? answer.says.join(' ')
            : JSON.stringify(answer);
        /** Ada had the first step of this one: she may still say no. */
        const answersOnlyNo = async (next) => {
            const [reason, sentence] = said(await look(ada, 'approve', next));
            strict_1.default.equal(reason, 'notReadable', sentence);
            strict_1.default.match(sentence, /One person gives one step/u);
            const row = (await ada((view) => (0, source_lists_js_1.readSourceView)(c.app.runtime.queryGateway, view, LIST, 'All that wait', agent_world_js_1.COMPANY))).rows.find(({ rowId }) => rowId === next);
            strict_1.default.deepEqual([row.values[index_js_1.APPROVALS.mine], row.values[index_js_1.APPROVALS.can]], ['false', 'true']);
            const no = await seen(ada, 'send_back', next, 'Too much');
            const back = await ada((view) => press.agree(view, at('send_back', next), { reason: 'Too much' }, no));
            strict_1.default.equal(back?.kind, 'done', JSON.stringify(back));
            strict_1.default.equal((await c.pool.query('SELECT status FROM platform.record_move_approvals WHERE approval_id = $1', [next])).rows[0].status, 'DECLINED');
        };
        const small = await c.claim('1200');
        const large = await c.claim('12000');
        await c.ask(small);
        await c.ask(large);
        await t.test('before the yes: all that the record says', async () => {
            const id = await waitingId(small);
            const asked = await look(lea, 'approve', id, null);
            strict_1.default.equal(asked?.kind, 'ask', JSON.stringify(asked));
            const shown = (0, engine_press_js_1.partOf)(asked, 'facts').rows.map(({ label, value }) => [
                label,
                typeof value === 'string' ? value : value.label,
            ]);
            const rows = await lea(async (view) => {
                const request = (await c.app.runtime.recordApprovals.history(view, {
                    entityId: `${agent_world_js_1.NS}:entity.${(0, approve_by_amount_world_js_1.typeOf)(small)}`,
                    recordId: small.recordId,
                    companyId: agent_world_js_1.COMPANY,
                })).find(({ approvalId }) => approvalId === id);
                return (0, approval_card_js_1.approvalFactRows)(request, (0, approval_card_js_1.approvalFieldLabels)(view));
            });
            strict_1.default.ok(rows.length >= 2);
            for (const { label, value } of rows)
                strict_1.default.ok(shown.some(([a, b]) => a === label && b === value), `${label}: ${value} is not shown before the yes`);
            strict_1.default.deepEqual(shown.slice(0, 2), [
                ['What was asked', 'Agree'],
                ['Record', 'Claim C'],
            ]);
            strict_1.default.ok(shown.some(([a, b]) => a === 'Amount' && b === '1,200.00 CAD'));
            const empty = await look(lea, 'approve', id, ' ');
            strict_1.default.equal(empty?.kind, 'ask');
            strict_1.default.match(empty.problem, /Fill in “Reason”/u);
        });
        await t.test('who asked never answers, a stranger is told nothing', async () => {
            const id = await waitingId(small);
            for (const does of ['approve', 'send_back'])
                strict_1.default.deepEqual(said(await look(buyer, does, id))[0], 'selfRefused');
            // An Admin may not decide a claim: the request is not there for them.
            strict_1.default.deepEqual(said(await look(ada, 'approve', id)), [
                'notFound',
                'This request is no longer available to you.',
            ]);
            strict_1.default.equal(said(await look(lea, 'approve', (0, node_crypto_1.randomUUID)()))[0], 'notFound');
        });
        await t.test('one yes, and the same form again does nothing', async () => {
            const id = await waitingId(small);
            const review = await seen(lea, 'approve', id);
            const key = (0, node_crypto_1.randomUUID)();
            const yes = () => lea((view) => press.agree(view, at('approve', id), { reason: 'I checked it' }, review, key));
            const done = await yes();
            strict_1.default.equal(done?.kind, 'done', JSON.stringify(done));
            const again = await yes();
            strict_1.default.equal(again?.kind, 'done');
            strict_1.default.match(saysOf(again), /Nothing was done a second time/u);
            const [first] = await c.history(small, lea);
            strict_1.default.deepEqual([first.status, first.decisionReason], ['APPROVED', 'I checked it']);
            strict_1.default.equal((await c.said(small)).length, 1);
            strict_1.default.equal(said(await look(lea, 'approve', id))[0], 'alreadyDecided');
        });
        await t.test('the next step is another person’s, who gave the first may still say no', async () => {
            const id = await waitingId(large);
            const review = await seen(lea, 'approve', id);
            const done = await lea((view) => press.agree(view, at('approve', id), { reason: 'Fine' }, review));
            strict_1.default.equal(done?.kind, 'refused', 'another reason is another yes');
            const saved = await lea((view) => press.agree(view, at('approve', id), { reason: 'I checked it' }, review));
            strict_1.default.match(saysOf(saved), /also needs the next approver/u);
            const next = await waitingId(large);
            strict_1.default.notEqual(next, id);
            strict_1.default.equal(said(await look(lea, 'approve', next))[0], 'notFound');
            // Whoever holds both roles gives one of the two steps.
            const note = await c.note('2500');
            await c.ask(note);
            await c.alsoHolds('ada', 'lead', async () => {
                const first = await waitingId(note);
                const mine = await seen(ada, 'approve', first);
                const one = await ada((view) => press.agree(view, at('approve', first), { reason: 'I checked it' }, mine));
                strict_1.default.match(saysOf(one), /also needs the next approver/u);
                await answersOnlyNo(await waitingId(note));
            });
        });
        await t.test('what changed since it was read, and a right that went, count at the yes', async () => {
            const claim = await c.claim('1500');
            await c.ask(claim);
            const id = await waitingId(claim);
            const review = await seen(lea, 'approve', id);
            const yes = () => lea((view) => press.agree(view, at('approve', id), { reason: 'I checked it' }, review));
            await c.line(claim.recordId, '700', '2');
            const changed = await yes();
            strict_1.default.ok(['stale', 'changed'].includes(said(changed)[0]), JSON.stringify(changed));
            await c.nowIs('lea', 'Admin');
            const gone = await yes();
            strict_1.default.ok(['notAllowed', 'notFound'].includes(said(gone)[0]), JSON.stringify(gone));
            strict_1.default.equal((await c.said(claim)).length, 0, 'it was approved');
            await c.nowIs('lea', 'Lead');
        });
        await t.test('over the ticked rows: each by itself', async () => {
            const [one, two] = [await c.claim('1100'), await c.claim('1150')];
            await c.ask(one);
            await c.ask(two);
            const { tickRun } = c.app.runtime;
            await lea(async (view) => {
                const action = view.engines.tickActions.find((found) => found.surfaceId === LIST && found.kind === 'approveRequest');
                strict_1.default.ok(action, 'no button over the ticked rows');
                strict_1.default.equal(await tickRun.may(view, agent_world_js_1.COMPANY, action), true);
                const row = async (asked) => ({
                    entityId: `${agent_world_js_1.NS}:entity.${(0, approve_by_amount_world_js_1.typeOf)(asked)}`,
                    recordId: asked.recordId,
                    rowId: await waitingId(asked),
                    revision: (await c.app.runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: `${agent_world_js_1.NS}:query.${(0, approve_by_amount_world_js_1.typeOf)(asked)}_get`,
                        arguments: {
                            recordId: asked.recordId,
                            [`${agent_world_js_1.NS}:parameter.${(0, approve_by_amount_world_js_1.typeOf)(asked)}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        },
                    })).records[0].revision,
                    answers: {},
                });
                const rows = [await row(one), await row(two)];
                const request = {
                    view,
                    company: agent_world_js_1.COMPANY,
                    action,
                    rows,
                    answers: { once: { 'ask.reason': 'Both are right' } },
                    beforeMove: () => Promise.resolve([]),
                };
                const review = await tickRun.review(request);
                strict_1.default.ok(review.status === 'ready', JSON.stringify(review));
                strict_1.default.equal(review.results.length, 2, JSON.stringify(review));
                strict_1.default.match(JSON.stringify(review.results[0].tables), /1,100\.00/u);
                // Meanwhile the second gets its answer elsewhere.
                await c.decide(leo, rows[1].rowId, 'DECLINED').catch(() => null);
                const answer = await tickRun.press({
                    ...request,
                    rows: rows.map((of, i) => ({
                        ...of,
                        digest: review.results[i].digest,
                    })),
                }, (0, node_crypto_1.randomUUID)(), review.digest);
                strict_1.default.ok(answer.status === 'done', JSON.stringify(answer));
                strict_1.default.ok(answer.results.length >= 1);
                strict_1.default.equal(answer.results.length + answer.refused.length, 2, JSON.stringify(answer));
                strict_1.default.equal((await c.said(one)).length, 1);
            });
            await buyer(async (view) => {
                const action = view.engines.tickActions.find((found) => found.surfaceId === LIST);
                strict_1.default.equal(await tickRun.may(view, agent_world_js_1.COMPANY, action), false);
            });
        });
        await t.test('who may decide but not open the record reads how many wait, and no word more', async () => {
            const read = (label, more = {}) => lea(async (view) => {
                const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find(({ surfaceId }) => surfaceId === LIST);
                const { queryId, legalEntityScope } = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface).query;
                const url = new URL('http://list.local/');
                url.searchParams.set('view', surface.list.views.find((one) => one.label === label).viewId);
                for (const [name, value] of Object.entries(more))
                    url.searchParams.set(name, value);
                const { records, listCoverage } = await c.app.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId,
                    arguments: (0, list_declaration_js_1.declaredListArguments)(surface.list, (0, list_declaration_js_1.readDeclaredListState)(surface.list, url), {
                        mode: 'page',
                        now: new Date(),
                        queryId,
                        scopeArguments: {
                            [legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
                        },
                    }),
                });
                return {
                    types: new Set(records.map(({ values }) => String(values[index_js_1.APPROVALS.type]))),
                    count: listCoverage.totalCount,
                    untold: listCoverage.untold,
                };
            });
            const [first, second] = [
                await c.claim('1300'),
                await c.claim('1400'),
            ];
            await c.ask(first);
            await c.ask(second);
            const hers = (await c.list(lea)).filter(({ recordType, status }) => recordType.endsWith('custom_claim') && status === 'PENDING').length;
            strict_1.default.ok(hers >= 2);
            strict_1.default.equal((await read('Mine to decide')).untold, undefined);
            // Test only: a released role never changes in place.
            const grants = async (sql, values) => {
                await c.pool.query('ALTER TABLE platform.current_policy_permission_grants DISABLE TRIGGER USER');
                try {
                    return await c.pool.query(sql, [...values]);
                }
                finally {
                    await c.pool.query('ALTER TABLE platform.current_policy_permission_grants ENABLE TRIGGER USER');
                }
            };
            const { rows } = await grants(`UPDATE platform.current_policy_permission_grants SET revoked_at = statement_timestamp()
              WHERE permission_id = $1 AND revoked_at IS NULL AND role_id IN (
                SELECT m.role_id FROM platform.current_policy_memberships m WHERE m.principal_id = $2 AND m.revoked_at IS NULL)
              RETURNING role_id AS id`, [
                `${agent_world_js_1.NS}:permission.custom_claim_read`,
                await lea((view) => Promise.resolve(view.principalId)),
            ]);
            strict_1.default.ok(rows.length, 'the lead’s right was not taken away');
            try {
                const says = `${String(hers)} more requests wait on records you may not open.`;
                for (const [label, more] of [
                    ['Mine to decide', {}],
                    ['All that wait', {}],
                    ['All that wait', { q: 'C' }],
                    ['Mine to decide', { q: first.recordId }],
                ]) {
                    const told = await read(label, more);
                    strict_1.default.equal(told.untold, says, `${label} ${JSON.stringify(more)}`);
                    strict_1.default.ok(![...told.types].some((type) => type.endsWith('custom_claim')), 'a claim is told to somebody who may not open it');
                }
                // The page of the list and its file say the same, and no more.
                const address = await lea((view) => {
                    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find(({ surfaceId }) => surfaceId === LIST);
                    return Promise.resolve(new URLSearchParams({
                        surface: LIST,
                        [(0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface).query
                            .legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
                    }).toString());
                });
                for (const as of ['', '&export=csv']) {
                    const { html, download } = await lea((view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?${address}${as}`, c.app.runtime));
                    const written = String(download?.body ?? html);
                    strict_1.default.ok(written.includes(says), `${as} ${written.slice(-400)}`);
                    for (const { recordId } of [first, second])
                        strict_1.default.ok(!written.includes(recordId), as);
                }
                // Neither answer is theirs, and the request is not told apart from
                // one that is not there.
                for (const does of ['approve', 'send_back'])
                    strict_1.default.deepEqual(said(await look(lea, does, await waitingId(first))), said(await look(lea, does, (0, node_crypto_1.randomUUID)())));
            }
            finally {
                await grants(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL WHERE permission_id = $1 AND role_id = ANY($2)`, [`${agent_world_js_1.NS}:permission.custom_claim_read`, rows.map(({ id }) => id)]);
            }
        });
        await t.test('the buttons are there for who approves, for nobody else', async () => {
            const labels = (who) => who(async (view) => (await c.app.runtime.stepButtons.offered(view, {
                surfaceId: LIST,
                company: agent_world_js_1.COMPANY,
                recordId: null,
            })).map(({ label }) => label));
            strict_1.default.deepEqual(await labels(lea), ['Approve', 'Send back']);
            strict_1.default.deepEqual(await labels(buyer), []);
        });
    });
});
