"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-776 (estimate 130 s)
/**
 * JOURNAL-READY-1 on PostgreSQL: rent of 2,000.00 on the first of each month, and
 * the daily run that prepares its draft for whoever asked for it. Once, whoever else
 * makes it at that moment; nothing when it cannot be right; never more than a draft.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_js_1 = require("../../apps/web/src/monthly-books.js");
const repeating_journals_js_1 = require("../../packages/postgres-provider/src/repeating-journals.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const daily_work_js_1 = require("../../packages/runtime/src/daily-work.js");
const repeat_months_js_1 = require("../helpers/repeat-months.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const repeating_journal_run_js_1 = require("../helpers/repeating-journal-run.js");
const month = (n) => (0, monthly_books_world_js_1.firstOf)(n).slice(0, 7);
const RENT = [
    ['6000', 'D', '2000'],
    ['1010', 'C', '2000'],
];
const name = (local) => `${monthly_books_world_js_1.NS}:operation.bookkeeping_draft${local}`;
(0, node_test_1.default)('JOURNAL-READY-1: the daily run prepares the draft of a journal that repeats, and nothing else', { timeout: 900_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('repeating-journals-run', (0, repeat_months_js_1.repeatsWithList)(), async (w) => {
        const p = await (0, repeating_journal_run_js_1.journalRun)(w);
        try {
            const page = w.listUrl('bookkeeping_draft', { books: 'repeat' });
            /** Sets a journal up on its own form, from this month on. */
            const setUp = async (memo, byRun, { from = 0, until = 6, company = agent_world_js_1.COMPANY, lines = RENT, } = {}) => {
                const source = await w.journal((0, monthly_books_world_js_1.firstOf)(-7), memo, lines, company);
                const at = w.listUrl('bookkeeping_draft', { books: 'repeat', journal: source }, company);
                const form = await w.visit(at);
                strict_1.default.equal(form.status, 200, form.text.slice(0, 400));
                strict_1.default.ok(!('repeatByRun' in form.fields), 'it is ticked already');
                const done = await w.visit(at, {
                    ...form.fields,
                    repeatFrom: month(from),
                    repeatUntil: month(until),
                    ...(byRun && { repeatByRun: 'yes' }),
                    booksStep: 'setUp',
                });
                strict_1.default.equal(done.status, 200, done.text.slice(0, 600));
                return form.fields.repeatKey;
            };
            /** The drafts of a journal without the one it was typed as. */
            const made = async (memo, company = agent_world_js_1.COMPANY) => (await w.drafts(memo, company))
                .slice(1)
                .map((d) => [d.day, d.state, ...(d.lines ?? [])]);
            const rent = (n, amount = '2000') => [
                (0, monthly_books_world_js_1.firstOf)(n),
                'draft',
                `6000 D ${amount}`,
                `1010 C ${amount}`,
            ];
            /** The yes was given `months` ago, and the run has stood still since. */
            const gaveYes = async (repeatId, months) => {
                const guard = (word) => w.pool.query(`ALTER TABLE platform.ledger_journal_repeat_runs ${word} TRIGGER ledger_journal_repeat_runs_immutable`);
                await guard('DISABLE');
                await w.pool.query('UPDATE platform.ledger_journal_repeat_runs SET from_month=$2::date WHERE repeat_id=$1', [repeatId, (0, monthly_books_world_js_1.firstOf)(-months)]);
                await guard('ENABLE');
            };
            /** The lease of what was claimed runs out. */
            const letGo = () => w.pool.query("UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE state='claimed'");
            // One that fails leaves no lease and no list to the next.
            t.beforeEach(async () => {
                await letGo();
                await p.drain().catch(() => undefined);
            });
            /** This month's item of one journal, as its worker holds it. */
            const claimed = async (repeatId) => {
                for (;;) {
                    const item = await p.claim();
                    strict_1.default.ok(item, 'nothing was listed');
                    if (item.recordId === (0, repeating_journals_js_1.repeatDraftId)(repeatId, (0, monthly_books_world_js_1.firstOf)(0)))
                        return item;
                }
            };
            const change = (repeatId) => w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                change: repeatId,
            });
            const ann = await p.owner(null);
            const { scheduleId, authority } = await p.setUp(ann);
            const quiet = await setUp('Quiet', false, { from: -1 });
            const rentId = await setUp('Rent', true);
            await t.test('on the 1st the draft stands there, once; one nobody ticked is left alone', async () => {
                const before = await w.visit(page);
                strict_1.default.match(before.text, /The daily run prepares its draft/u);
                const first = await p.run(scheduleId);
                strict_1.default.equal(first.done, 1, JSON.stringify(first));
                strict_1.default.deepEqual(await made('Rent'), [rent(0)]);
                const again = await p.run(scheduleId);
                strict_1.default.equal(again.done, 0, 'a second run made something');
                strict_1.default.deepEqual(await made('Rent'), [rent(0)], 'a month was made twice');
                strict_1.default.deepEqual(await made('Quiet'), [], 'a journal nobody ticked was prepared');
                strict_1.default.equal(await w.entries(), 0, 'something was posted');
            });
            await t.test('the draft and the list say who prepared it and who set it up', async () => {
                const [, draft] = await w.drafts('Rent');
                const record = await w.visit(w.recordUrl('bookkeeping_draft', draft.id));
                strict_1.default.match(record.text, new RegExp(`Prepared by the daily run for ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(0))}\\. Set up by `, 'u'));
                const list = await w.visit(page);
                strict_1.default.match(list.text, /\(by the daily run\)/u);
                strict_1.default.match(list.text, /Records listed: 1|Nothing was due/u);
                const { rows } = await w.pool.query(`SELECT execution_principal_kind AS kind, action_id AS at FROM platform.trust_action_invocations
                WHERE delegation_id=$1 AND outcome='SUCCEEDED' ORDER BY action_id`, [authority]);
                strict_1.default.deepEqual(rows.map((r) => [r.kind, r.at]), [
                    ['AUTOMATION', name('_create')],
                    ['AUTOMATION', name('_line_create')],
                    ['AUTOMATION', name('_line_create')],
                ]);
            });
            await t.test('a yes counts from its own month: the months before it stay for a press', async () => {
                const id = await setUp('Late', true, { from: -6 });
                await p.list(scheduleId);
                const item = await claimed(id);
                const earlier = await p.items.asRun(item, (v) => (0, request_context_js_1.withTrustedRequestTransaction)(p.runtime, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(v), (client) => client.query('SELECT platform.ledger_repeat_take($1,$2,$3,$4::date,1,$5)', [w.releaseId, agent_world_js_1.COMPANY, id, (0, monthly_books_world_js_1.firstOf)(-1), item.recordId])).then(() => 'taken', (error) => error.message));
                strict_1.default.match(earlier, /ledger\.repeatRunEarlier/u, 'the run was given a month before the yes');
                await letGo();
                await p.drain();
                strict_1.default.deepEqual(await made('Late'), [rent(0)], 'months before the yes were prepared');
                const shown = await w.visit(page);
                strict_1.default.match(shown.text, new RegExp(`prepares its draft on its day, from ${(0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(0))} on\\. A month before that stays for a press`, 'u'));
                const press = `month_${id}_${(0, monthly_books_world_js_1.firstOf)(-6)}`;
                strict_1.default.ok(press in shown.fields, 'an earlier month is not ready');
                await w.visit(page, { [press]: '1', booksStep: 'make' });
                strict_1.default.deepEqual(await made('Late'), [rent(-6), rent(0)]);
            });
            await t.test('a person and two workers at one moment: one draft', async () => {
                const id = await setUp('Race', true, { from: -3 });
                await gaveYes(id, 3);
                await p.list(scheduleId);
                const press = Object.fromEntries([-3, -2, -1, 0].map((n) => [`month_${id}_${(0, monthly_books_world_js_1.firstOf)(n)}`, '1']));
                const [pressed] = await Promise.all([
                    w.visit(page, { ...press, booksStep: 'make' }),
                    p.drain(),
                    p.drain(),
                ]);
                strict_1.default.equal(pressed.status, 200, pressed.text.slice(0, 600));
                strict_1.default.deepEqual(await made('Race'), [-3, -2, -1, 0].map((n) => rent(n)), 'a month was made twice, or not at all');
                for (const item of await p.itemsOf(scheduleId))
                    strict_1.default.ok(['done', 'nothing'].includes(item.state), JSON.stringify(item));
            });
            await t.test('the answer is lost after the commit: the next worker finds the draft', async () => {
                await setUp('Lost', true);
                await p.list(scheduleId);
                await strict_1.default.rejects(p.drain((journals) => ({
                    ...journals,
                    make: async (...asked) => {
                        await journals.make(...asked);
                        throw Object.assign(new Error('read ECONNRESET'), {
                            code: 'ECONNRESET',
                        });
                    },
                })), AggregateError);
                await letGo();
                await p.drain();
                strict_1.default.equal((await p.itemsOf(scheduleId)).at(-1).state, 'done');
                strict_1.default.deepEqual(await made('Lost'), [rent(0)]);
            });
            await t.test('a closed month, an account that is not active and sums that differ: nothing is made and the page says which waits', async () => {
                await gaveYes(await setUp('Shut', true, { from: -2 }), 2);
                await w.closeThrough(new Date(Date.parse((0, monthly_books_world_js_1.firstOf)(0)) - 86_400_000)
                    .toISOString()
                    .slice(0, 10));
                const fees = await setUp('Fees', true, {
                    lines: [
                        ['6100', 'D', '15'],
                        ['1010', 'C', '15'],
                    ],
                });
                const skew = await setUp('Skew', true);
                const active = (on) => w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)', [
                    agent_world_js_1.COMPANY,
                    w.accounts.get(`${agent_world_js_1.COMPANY} 6100`),
                    '6100',
                    'northstar.ledger:role.bank_fees',
                    'Bank fees',
                    on,
                ]);
                await active(false);
                const right = async () => {
                    await active(true);
                    await skewed('2000');
                    await w.pool.query('ALTER TABLE platform.ledger_journal_repeats ENABLE TRIGGER ledger_journal_repeats_immutable');
                    await w.closeThrough(null);
                };
                // Nothing in the app can store such a journal; the check stands anyway.
                await w.pool.query('ALTER TABLE platform.ledger_journal_repeats DISABLE TRIGGER ledger_journal_repeats_immutable');
                const skewed = (amount) => w.pool.query(`UPDATE platform.ledger_journal_repeats SET journal=jsonb_set(journal,'{lines,0,amount}',to_jsonb($2::text)) WHERE repeat_id=$1`, [skew, amount]);
                try {
                    await skewed('2000.01');
                    await p.run(scheduleId);
                    strict_1.default.deepEqual(await made('Shut'), [rent(0)], 'a closed month was made');
                    strict_1.default.deepEqual(await made('Fees'), []);
                    strict_1.default.deepEqual(await made('Skew'), []);
                    const listed = await (0, repeat_months_js_1.repeatMonthsOf)(w)('Not possible now');
                    const told = (of, n) => listed.find(({ name, month }) => name === of && month === (0, monthly_books_js_1.monthWords)((0, monthly_books_world_js_1.firstOf)(n)));
                    for (const n of [-2, -1])
                        strict_1.default.equal(told('Shut', n)?.state, 'Its month is closed');
                    for (const [of, why] of [
                        ['Fees', /^There is no active account 6100/u],
                        ['Skew', /^Debit and credit are not the same/u],
                    ]) {
                        strict_1.default.equal(told(of, 0)?.state, 'Waits');
                        strict_1.default.match(told(of, 0).note, why);
                    }
                    // The database asks too, whoever makes it and whatever was listed.
                    for (const [id, why] of [
                        [fees, /There is no active account 6100/u],
                        [skew, /Debit and credit are not the same/u],
                    ]) {
                        const pressed = await w.visit(page, {
                            [`month_${id}_${(0, monthly_books_world_js_1.firstOf)(0)}`]: '1',
                            booksStep: 'make',
                        });
                        strict_1.default.equal(pressed.status, 422, 'a draft was made that cannot be right');
                        strict_1.default.match(pressed.text, why);
                    }
                }
                finally {
                    // Put right again, all of them are made.
                    await right();
                }
                await p.run(scheduleId);
                strict_1.default.deepEqual(await made('Shut'), [-2, -1, 0].map((n) => rent(n)));
                strict_1.default.equal((await made('Fees')).length, 1);
                strict_1.default.deepEqual(await made('Skew'), [rent(0)]);
            });
            await t.test('a change of the figures without a new tick switches it off; a tick alone switches it on and off', async () => {
                const opened = await w.visit(change(quiet));
                const { repeatVersion } = opened.fields;
                strict_1.default.match(opened.text, /The daily run leaves this journal alone/u);
                const on = await w.visit(change(quiet), {
                    repeatVersion: repeatVersion,
                    repeatByRun: 'yes',
                    booksStep: 'byRun',
                });
                strict_1.default.match(on.text, /Its draft is prepared by itself from now on/u);
                const form = await w.visit(change(quiet));
                strict_1.default.equal(form.fields.repeatByRun, 'yes');
                const figures = {
                    ...form.fields,
                    repeatFrom: month(0),
                    repeatAmount_0: '2100',
                    repeatAmount_1: '2100',
                    booksStep: 'change',
                };
                await w.visit(change(quiet), Object.fromEntries(Object.entries(figures).filter(([key]) => key !== 'repeatByRun')));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await made('Quiet'), [], 'it was prepared after the tick was taken away');
                // A change that says nothing of it, past the page.
                const said = await w.visit(change(quiet), {
                    repeatVersion: '2',
                    repeatByRun: 'yes',
                    booksStep: 'byRun',
                });
                strict_1.default.equal(said.status, 200, said.text.slice(0, 400));
                const words = (await w.visit(change(quiet))).fields;
                await p.view((v) => p.journals.put(v, agent_world_js_1.COMPANY, {
                    repeatId: quiet,
                    expected: 2,
                    source: quiet,
                    from: (0, monthly_books_world_js_1.firstOf)(0),
                    until: (0, monthly_books_world_js_1.firstOf)(6),
                    day: Number(words.repeatDay),
                    journal: {
                        currency: 'CAD',
                        memo: 'Quiet',
                        lines: [
                            { account: '6000', side: 'D', amount: '2200' },
                            { account: '1010', side: 'C', amount: '2200' },
                        ],
                    },
                }));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await made('Quiet'), [], 'figures nobody asked for were prepared');
                strict_1.default.match((await w.visit(page)).text, /it was changed since somebody asked for that/u);
                const again = await w.visit(change(quiet));
                await w.visit(change(quiet), {
                    ...again.fields,
                    repeatFrom: month(0),
                    repeatAmount_0: '2300',
                    repeatAmount_1: '2300',
                    repeatByRun: 'yes',
                    repeatYes: 'yes',
                    booksStep: 'change',
                });
                await p.run(scheduleId);
                strict_1.default.deepEqual(await made('Quiet'), [rent(0, '2300')]);
            });
            await t.test('the run can do nothing but this draft, whatever the owner’s list says', async () => {
                const catalog = await p.view(async (v) => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(v.projections.operation.payload));
                const undoes = catalog
                    .map((o) => o.operationId)
                    .filter((id) => /revers|void/u.test(id));
                strict_1.default.ok(undoes.length > 2, 'nothing here voids or reverses');
                const others = [
                    '_update',
                    '_line_update',
                    '_ready',
                    '_post',
                    '_archive',
                    '_line_archive',
                ]
                    .map(name)
                    .concat(undoes);
                const entry = (operationId) => {
                    const op = catalog.find((o) => o.operationId === operationId);
                    strict_1.default.ok(op, operationId);
                    return op;
                };
                const { rows: grants } = await w.pool.query(`SELECT DISTINCT permission_id AS permission, resource_id AS resource
                 FROM platform.current_policy_permission_grants g JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                WHERE g.revoked_at IS NULL AND (tenant_id, r.role_key)=($1,$2)`, [w.tenantId, repeating_journal_run_js_1.RUN_ROLE]);
                const careless = others.flatMap((operation) => {
                    const { permissionId } = entry(operation);
                    const held = grants.find((g) => g.permission === permissionId);
                    return held ? [{ operation, ...held }] : [];
                });
                strict_1.default.ok(careless.length >= 6);
                const [, draft] = await w.drafts('Rent');
                const line = w.table(`${monthly_books_world_js_1.NS}:entity.bookkeeping_draft_line`);
                const targets = async (draftId) => {
                    const { rows: lines } = await w.pool.query(`SELECT record_id::text AS id FROM ${line.name}
                  WHERE ${line.column(`${monthly_books_world_js_1.NS}:relation.bookkeeping_draft_line_draft`)}=$1`, [draftId]);
                    return (operation) => ({
                        recordId: operation.includes('_line_')
                            ? lines[0].id
                            : draftId,
                        expectedRevision: 1,
                        ...(operation.endsWith('_update') && {
                            patch: operation.includes('_line_')
                                ? { [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_line_amount`]: '1' }
                                : { [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_memo`]: 'Changed' },
                        }),
                    });
                };
                const rows = async () => {
                    const { rows: found } = await w.pool.query(`SELECT count(*)::text AS n FROM platform.trust_action_invocations
                  WHERE outcome='SUCCEEDED' AND execution_principal_kind='AUTOMATION' AND action_id=ANY($1)`, [others]);
                    return found[0].n;
                };
                const attempt = async (view, target) => {
                    const refused = {};
                    for (const operationId of others)
                        refused[operationId] = await w.app.runtime.operationGateway
                            .invoke(view, {
                            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId,
                            input: target(operationId),
                            idempotencyKey: (0, node_crypto_1.randomUUID)(),
                            confirmationGrant: null,
                        }, w.app.runtime.operationMediation.issueInvocation(view, 'SYSTEM'))
                            .then((done) => done.outcome, (error) => {
                            const chain = (e) => e instanceof Error
                                ? `${e.name}: ${e.message} ${chain(e.cause)}`
                                : '';
                            return chain(error);
                        });
                    return refused;
                };
                for (const [more, memo] of [
                    [[], 'Strict'],
                    [careless, 'Careless'],
                ]) {
                    const own = await p.setUp(ann, { more });
                    const id = await setUp(memo, true);
                    await p.list(own.scheduleId);
                    const item = await claimed(id);
                    const tried = async (draftId) => {
                        const target = await targets(draftId);
                        const refused = await p.items.asRun(item, (view) => attempt(view, target));
                        // Three stand behind a person's own yes, whatever is listed; the
                        // others are not on the list, and the database refuses them if
                        // they are.
                        for (const [at, operation] of others.entries())
                            strict_1.default.match(refused[operation], at < 3
                                ? more.length
                                    ? /standing\.otherStep/u
                                    : /policy denied/u
                                : /requires a server-issued confirmation|policy denied/u, `the run did more than a draft: ${operation}`);
                        strict_1.default.equal(await rows(), '0', 'the run did more than a draft');
                    };
                    await tried(draft.id);
                    // A journal of its own, where it took no month.
                    // Under the item's own key, so only what it took decides.
                    const key = (0, node_crypto_1.randomUUID)();
                    const invented = {
                        recordId: item.recordId,
                        legalEntityId: agent_world_js_1.COMPANY,
                        relations: {},
                        values: {
                            [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_kind`]: `${monthly_books_world_js_1.NS}:option.bookkeeping_draft_kind_manual`,
                            [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_currency`]: 'CAD',
                            [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_date`]: (0, monthly_books_world_js_1.firstOf)(0),
                            [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_memo`]: 'Invented',
                        },
                    };
                    await p.items.request(item, invented, key);
                    const other = await p.items.asRun(item, (view) => w.app.runtime.operationGateway
                        .invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: name('_create'),
                        input: invented,
                        idempotencyKey: key,
                        confirmationGrant: null,
                    }, w.app.runtime.operationMediation.issueInvocation(view, 'SYSTEM'))
                        .then((done) => done.outcome, () => 'refused'));
                    strict_1.default.equal(other, 'refused', 'the run wrote a journal of its own');
                    strict_1.default.deepEqual(await w.drafts('Invented'), []);
                    // It asks for nothing itself, and sets nothing up.
                    for (const sql of [
                        `SELECT platform.ledger_repeat_prepare('${w.releaseId}','${agent_world_js_1.COMPANY}','${rentId}',1,true)`,
                        `SELECT platform.ledger_repeat_put('${w.releaseId}','${agent_world_js_1.COMPANY}','${(0, node_crypto_1.randomUUID)()}',0,'${draft.id}','${(0, monthly_books_world_js_1.firstOf)(0)}','${(0, monthly_books_world_js_1.firstOf)(1)}',1,
                  '{"currency":"CAD","memo":"","lines":[{"account":"6000","side":"D","amount":"1"},{"account":"1010","side":"C","amount":"1"}]}',true)`,
                    ])
                        await strict_1.default.rejects(p.items.asRun(item, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(p.runtime, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => client.query(sql))), /ledger\.repeatRunPerson|standing\.notAPerson/u, 'the run answered for a person');
                    // It makes its draft, and may not touch it any more.
                    const month = await p.items.asRun(item, async (view) => {
                        const due = await p.journals.toPrepare(view, agent_world_js_1.COMPANY);
                        strict_1.default.ok(due !== 'withheld');
                        const one = due.find((d) => d.draftId === item.recordId);
                        return p.journals.make(view, agent_world_js_1.COMPANY, one, key);
                    });
                    strict_1.default.ok(month !== 'withheld' && month.status === 'made', JSON.stringify(month));
                    await tried(item.recordId);
                    await letGo();
                    await p.drain();
                    strict_1.default.deepEqual(await made(memo), [rent(0)]);
                    await w.pool.query("UPDATE platform.schedules SET state='paused' WHERE schedule_id=$1", [own.scheduleId]);
                }
                strict_1.default.equal(await w.entries(), 0, 'something was posted');
            });
            await t.test('while it lists, the run writes nothing; a line of it stands on no other draft', async () => {
                const gateway = w.app.runtime.operationGateway;
                let listing = '';
                await p.list(scheduleId, async (view) => {
                    listing = await gateway
                        .invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: name('_create'),
                        input: {
                            recordId: (0, node_crypto_1.randomUUID)(),
                            legalEntityId: agent_world_js_1.COMPANY,
                            relations: {},
                            values: {
                                [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_kind`]: `${monthly_books_world_js_1.NS}:option.bookkeeping_draft_kind_manual`,
                                [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_currency`]: 'CAD',
                                [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_date`]: (0, monthly_books_world_js_1.firstOf)(0),
                                [`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_memo`]: 'Listed',
                            },
                        },
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: null,
                    }, w.app.runtime.operationMediation.issueInvocation(view, 'SYSTEM'))
                        .then((done) => done.outcome, (error) => error.message);
                });
                strict_1.default.match(listing, /standing\.onlyLists/u, 'the run wrote a journal while it only listed');
                const bonus = await w.journal((0, monthly_books_world_js_1.firstOf)(0), 'Bonus', RENT);
                const invoke = gateway.invoke.bind(gateway);
                /** The run's own press, with one word of what it sends changed. */
                const pressed = async (memo, bend) => {
                    const id = await setUp(memo, true);
                    await p.list(scheduleId);
                    const item = await claimed(id);
                    gateway.invoke = ((view, asked, invocation) => {
                        const request = asked;
                        const input = structuredClone(request.input);
                        bend(input, request.operationId);
                        return invoke(view, { ...request, input }, invocation);
                    });
                    try {
                        const key = (0, daily_work_js_1.dailyRequestKey)(item);
                        await p.items.request(item, {
                            recordId: item.recordId,
                            legalEntityId: agent_world_js_1.COMPANY,
                            repeatId: id,
                            month: (0, monthly_books_world_js_1.firstOf)(0),
                            version: 1,
                        }, key);
                        const answer = await p.items.asRun(item, (view) => p.journals.make(view, agent_world_js_1.COMPANY, { repeatId: id, month: (0, monthly_books_world_js_1.firstOf)(0), version: 1 }, key));
                        return answer !== 'withheld' && answer.status === 'refused'
                            ? String(answer.error)
                            : 'made';
                    }
                    finally {
                        gateway.invoke = invoke;
                        // Tried again as it is, the draft is made.
                        await letGo();
                        await p.drain();
                    }
                };
                const hung = await pressed('Hung', (input, step) => {
                    if (step === name('_line_create'))
                        input.relations = {
                            [`${monthly_books_world_js_1.NS}:relation.bookkeeping_draft_line_draft`]: bonus,
                        };
                });
                strict_1.default.match(hung, /standing\.otherRequest/u, 'a line of the run stands on somebody else’s draft');
                strict_1.default.match(await pressed('Swapped', (input, step) => {
                    if (step === name('_create'))
                        input.recordId = (0, node_crypto_1.randomUUID)();
                }), /standing\.otherRequest/u, 'the run made another draft than the one it took');
                for (const memo of ['Hung', 'Swapped'])
                    strict_1.default.deepEqual(await made(memo), [rent(0)]);
                strict_1.default.deepEqual((await w.drafts('Bonus'))[0].lines, [
                    '6000 D 2000',
                    '1010 C 2000',
                ]);
            });
            await t.test('whoever ticked it loses the right: it stops and says so, until somebody else asks', async () => {
                const tom = await p.owner(agent_world_js_1.COMPANY);
                await w.pool.query("UPDATE platform.staff_accounts SET display_name='Tom Example' WHERE principal_id=$1", [tom.principalId]);
                const id = await setUp('Water', false);
                strict_1.default.equal(await p.as(tom, (v) => p.journals.prepareByRun(v, agent_world_js_1.COMPANY, {
                    repeatId: id,
                    version: 1,
                    byRun: true,
                })), true);
                strict_1.default.match((await w.visit(page)).text, /Set up by Tom Example/u);
                await w.pool.query('UPDATE platform.current_policy_memberships SET revoked_at=transaction_timestamp() WHERE principal_id=$1', [tom.principalId]);
                await w.pool.query('UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1', [w.tenantId]);
                await p.run(scheduleId);
                strict_1.default.deepEqual(await made('Water'), [], 'it went on for somebody without the right');
                strict_1.default.match((await w.visit(page)).text, /Tom Example, who asked for it, may not make journal drafts in this company now/u);
                await w.visit(change(id), {
                    repeatVersion: '1',
                    repeatByRun: 'yes',
                    booksStep: 'byRun',
                });
                await p.run(scheduleId);
                strict_1.default.deepEqual(await made('Water'), [rent(0)]);
            });
            await t.test('the right is lost between the list and the draft: nothing is made', async () => {
                const kim = await p.owner(agent_world_js_1.COMPANY);
                const id = await setUp('Between', false);
                await p.as(kim, (v) => p.journals.prepareByRun(v, agent_world_js_1.COMPANY, {
                    repeatId: id,
                    version: 1,
                    byRun: true,
                }));
                await p.list(scheduleId);
                const item = await claimed(id);
                const month = {
                    repeatId: id,
                    month: (0, monthly_books_world_js_1.firstOf)(0),
                    version: 1,
                    legalEntityId: agent_world_js_1.COMPANY,
                    recordId: item.recordId,
                };
                const key = (0, daily_work_js_1.dailyRequestKey)(item);
                await p.items.request(item, month, key);
                await w.pool.query('UPDATE platform.current_policy_memberships SET revoked_at=transaction_timestamp() WHERE principal_id=$1', [kim.principalId]);
                const answer = await p.items.asRun(item, (v) => p.journals.make(v, agent_world_js_1.COMPANY, month, key));
                strict_1.default.ok(answer !== 'withheld' && answer.status === 'refused', 'a draft was made for somebody without the right');
                strict_1.default.match(String(answer.error), /ledger\.repeatRunRight/u);
                strict_1.default.deepEqual(await made('Between'), []);
                await letGo();
                await p.drain();
            });
            await t.test('a run for one company makes nothing in another', async () => {
                const other = (0, node_crypto_1.randomUUID)();
                const done = await w.world.invoke('legal_entity_create', {
                    recordId: other,
                    relations: {},
                    values: {
                        'northstar.app:field.legal_entity_code': 'SECOND',
                        'northstar.app:field.legal_entity_name': 'Second company',
                        'northstar.app:field.legal_entity_is_default': false,
                        'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(done.outcome, 'succeeded');
                await w.openBooks(other);
                const there = await setUp('There', true, { company: other });
                const id = await setUp('Here', true);
                await p.list(scheduleId);
                const item = await claimed(id);
                const crossed = await p.items.asRun(item, async (v) => {
                    const run = (0, request_context_js_1.withTrustedRequestTransaction)(p.runtime, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(v), (client) => client.query('SELECT platform.ledger_repeat_take($1,$2,$3,$4::date,1,$5)', [w.releaseId, other, there, (0, monthly_books_world_js_1.firstOf)(0), item.recordId]));
                    return run.then(() => 'taken', (error) => error.message);
                });
                const read = await p.items.asRun(item, (v) => (0, request_context_js_1.withTrustedRequestTransaction)(p.runtime, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(v), (client) => client.query('SELECT platform.ledger_repeats($1,$2)', [
                    w.releaseId,
                    other,
                ])).then(() => 'read', (error) => error.message));
                strict_1.default.match(read, /ledger\.unavailable/u, 'a run of one company read the journals of another');
                strict_1.default.match(crossed, /ledger\.unavailable/u, 'a run of one company took a month of another');
                await letGo();
                await p.drain();
                strict_1.default.deepEqual(await made('Here'), [rent(0)]);
                strict_1.default.deepEqual(await made('There', other), [], 'a run for one company made a draft in another');
                const shown = await w.visit(w.listUrl('bookkeeping_draft', { books: 'repeat' }, other));
                strict_1.default.match(shown.text, /No owner has given the daily run/u);
            });
            await t.test('the owner takes the permission back', async () => {
                await setUp('After', true);
                strict_1.default.equal(await p.end(ann, authority), true);
                await p.run(scheduleId);
                strict_1.default.deepEqual(await made('After'), []);
                strict_1.default.match((await w.visit(page)).text, /The daily run stands still\. An owner stopped it/u);
            });
        }
        finally {
            await p.close();
        }
    });
});
