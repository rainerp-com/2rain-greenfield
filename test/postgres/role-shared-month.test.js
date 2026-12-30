"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-583 (estimate 80 s)
/**
 * ROLE-SHARED-1, tick B: a role of one company books the months of cost that
 * are due and prepares the bank match, on its own company's page. Completing,
 * closing and every journal of its own stay the owner's.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const role_shared_world_js_1 = require("../helpers/role-shared-world.js");
const page_form_js_1 = require("../helpers/page-form.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const DENIED = 'SEMANTIC_OPERATION_POLICY_DENIED';
const RUN = 'bookkeeping_recognition_run';
const RIGHTS = [
    'legal_entity_read',
    // Ticked by name too: on the company itself such a right opens nothing.
    'bookkeeping_recognition_run',
    'bookkeeping_bank_reconcile',
    'bookkeeping_bank_unreconcile',
    'bookkeeping_bank_deposit',
    'bookkeeping_books_close',
    'bookkeeping_books_reopen',
    'bookkeeping_account_put',
    'bookkeeping_fixed_asset_depreciate',
];
(0, node_test_1.default)('a role books the due costs and prepares the bank of its own company', async (t) => {
    await (0, role_shared_world_js_1.withRoleSharedWorld)('role-shared-month', async (w) => {
        const north = await w.company('North Yard');
        const south = await w.company('South Yard');
        const supplier = (0, node_crypto_1.randomUUID)();
        await w.ok('custom_account_create', {
            recordId: supplier,
            values: { [(0, role_shared_world_js_1.field)('custom_account_name')]: 'Harbour Insurance' },
            relations: {},
        });
        const insurance = async (owner, from = '2026-01-01') => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const line = (0, node_crypto_1.randomUUID)();
            const f = (name) => (0, role_shared_world_js_1.field)(`custom_fee_note_${name}`);
            await w.ok('custom_fee_note_create', {
                recordId,
                legalEntityId: owner,
                values: {
                    [f('name')]: 'Insurance',
                    [f('currency')]: 'CAD',
                    [f('document_date')]: '2026-01-02',
                },
                relations: { [`${role_shared_world_js_1.NS}relation.custom_fee_note_account`]: supplier },
            });
            await w.ok('custom_fee_note_lines_create', {
                recordId: line,
                legalEntityId: owner,
                values: {
                    [f('lines_line_number')]: '1',
                    [f('lines_amount')]: '1440',
                    [f('lines_item')]: (0, role_shared_world_js_1.ledgerRole)('expense'),
                    [f('lines_recognize_from')]: from,
                    [f('lines_recognition_periods')]: '12',
                },
                relations: {
                    [`${role_shared_world_js_1.NS}relation.custom_fee_note_lines_parent`]: recordId,
                },
            });
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(w.pool, w.world, 'custom_fee_note_action_issue', recordId, owner);
            await w.ok('custom_fee_note_action_issue', {
                recordId,
                expectedRevision: 1,
                arguments: {
                    total: '1440',
                    postingDigest,
                    lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                        { recordId: line, revision: 1 },
                    ]),
                },
            });
            return recordId;
        };
        const bill = await insurance(north);
        await insurance(south);
        /** Net debit of an account, as money. */
        const balance = async (owner, code) => (await w.pool.query(`SELECT to_char(coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)/100.0,'FM999990.00') AS net
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE (l.tenant_id,l.environment_id,l.company_id,a.account_code)=($1,$2,$3,$4)`, [...w.scope, owner, code])).rows[0].net;
        const entries = async (owner) => (await w.pool.query('SELECT count(*)::integer AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [...w.scope, owner])).rows[0].n;
        /** The page's review of the run and the yes to it; `between` runs before the yes. */
        const run = (who, owner, options = {}) => w.app.entry.run(who, async (view) => {
            const operationId = `${role_shared_world_js_1.NS}operation.${options.operation ?? RUN}`;
            const { review, grant } = await w.app.operationGateway.prepareIssueConfirmation(view, operationId, owner, owner, undefined, undefined, true, options.ends);
            await options.between?.();
            const done = await w.app.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: grant,
            }, who === role_shared_world_js_1.NORA
                ? w.app.operationMediation.issueInvocation(view, 'UI')
                : w.app.operationMediation.issueTickPress(view, owner));
            strict_1.default.equal(done.outcome, 'succeeded');
            return review.summary;
        });
        const page = (who, owner) => w.page(who, {
            surface: `${role_shared_world_js_1.NS}surface.legal_entity_detail`,
            record: owner,
        });
        const revision = async (owner) => (await w.read(role_shared_world_js_1.NORA, 'legal_entity', owner)).records[0].revision;
        const bank = async (who, step, args, owner = north) => w.said(w.press(who, `bookkeeping_bank_${step}`, {
            recordId: owner,
            expectedRevision: await revision(owner),
            arguments: args,
        }, who === role_shared_world_js_1.NORA ? {} : { tick: owner }));
        /** The head every bank apply shares, asked as Priya, with the grant's own
         * check out of the way: only the right decides. */
        const headOnly = async (capability) => {
            const permissionOf = capability === 'bank_reopen'
                ? 'bank_unreconcile'
                : capability === 'bank_deposit'
                    ? 'bank_deposit'
                    : 'bank_reconcile';
            return w
                .trusted(async (client) => {
                await client.query(`CREATE OR REPLACE FUNCTION pg_temp.probe(c text,p text,company uuid) RETURNS text LANGUAGE plpgsql AS $$
               BEGIN PERFORM north_star_internal.bank_apply_head(gen_random_uuid(),'northstar.ledger:capability.'||c,
                 'northstar.ledger:permission.'||p,a.release_id,a.fence,'probe',gen_random_uuid(),'UI','none',
                 jsonb_build_object('recordId',company,'expectedRevision',1,'arguments','{}'::jsonb),ARRAY[]::text[])
                 FROM platform.active_release_pointers a WHERE a.tenant_id=north_star_internal.trusted_tenant_id();
               RETURN 'done'; END $$`);
                await client.query(`CREATE OR REPLACE FUNCTION north_star_internal.ledger_consume_grant(grant_key uuid, capability text, released uuid,
               expected_fence bigint, operation text, request_key uuid, input jsonb, channel text) RETURNS uuid
             LANGUAGE sql AS 'SELECT gen_random_uuid()'`);
                const { rows } = await client.query('SELECT pg_temp.probe($1,$2,$3) AS r', [capability, permissionOf, north]);
                throw new Error(rows[0].r);
            }, w.priyaId)
                .catch((error) => error.message);
        };
        await t.test('without the tick the rights by name open nothing', async () => {
            await w.giveRole(north, RIGHTS, []);
            strict_1.default.equal(await w.said(run(role_shared_world_js_1.PRIYA, north)), DENIED);
            const shown = await page(role_shared_world_js_1.PRIYA, north);
            strict_1.default.match((0, visible_text_js_1.pageText)(shown.html), /Access denied/u);
            strict_1.default.equal(await balance(north, '6000'), '0.00');
        });
        let role = await w.giveRole(north, RIGHTS, ['prepareMonth']);
        await t.test('her page has what the tick names, and nothing else', async () => {
            const shown = await page(role_shared_world_js_1.PRIYA, north);
            strict_1.default.equal(shown.statusCode, 200);
            const text = (0, visible_text_js_1.pageText)(shown.html);
            strict_1.default.match(text, /North Yard/u);
            for (const label of [
                'Recognize revenue',
                'Start bank reconciliation',
                'Match statement lines',
            ])
                strict_1.default.ok(text.includes(label), label);
            for (const label of [
                'Reverse last recognition',
                'Complete bank reconciliation',
                'Reopen bank reconciliation',
                'Discard bank reconciliation',
                'Post bank fee or interest',
                'Deposit receipts',
                'Close books through',
                'Reopen books',
                'Put account',
                'Set up chart',
                'Depreciate fixed assets',
                'Set books start',
            ])
                strict_1.default.ok(!text.includes(label), label);
            const other = await page(role_shared_world_js_1.PRIYA, south);
            strict_1.default.match((0, visible_text_js_1.pageText)(other.html), /Access denied/u);
            strict_1.default.doesNotMatch((0, visible_text_js_1.pageText)(other.html), /South Yard/u);
        });
        await t.test('January’s 120.00 of insurance, on her page', async () => {
            const at = { surface: `${role_shared_world_js_1.NS}surface.legal_entity_detail`, record: north };
            const shown = await w.page(role_shared_world_js_1.PRIYA, at, {
                operationId: `${role_shared_world_js_1.NS}operation.${RUN}`,
                recordId: north,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            });
            strict_1.default.match((0, visible_text_js_1.pageText)(shown.html), /2026-01 \(1 of 12\): 120\.00\./u);
            strict_1.default.equal(await balance(north, '6000'), '0.00');
            const done = await w.page(role_shared_world_js_1.PRIYA, at, (0, page_form_js_1.formWith)(shown.html, 'name="confirmationGrant"'));
            strict_1.default.ok([200, 303].includes(done.statusCode), (0, visible_text_js_1.pageText)(done.html).slice(0, 800));
            strict_1.default.equal(await balance(north, '6000'), '120.00');
            strict_1.default.equal(await balance(north, '1400'), '1320.00');
            // What is left of every bill is for who may end one early.
            const left = (principal) => w.trusted(async (client) => {
                const { rows } = await client.query(`SELECT platform.ledger_recognition_review($1,release_id,fence,NULL,'2026-01-31',NULL)->'spreads' AS spreads
               FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($2,$3)`, [north, ...w.scope]);
                return rows[0].spreads.length;
            }, principal);
            strict_1.default.equal(await left(w.priyaId), 0);
            strict_1.default.equal(await left(w.noraId), 1);
            // Not in the other company.
            strict_1.default.equal(await w.said(run(role_shared_world_js_1.PRIYA, south)), DENIED);
            strict_1.default.equal(await balance(south, '6000'), '0.00');
        });
        await t.test('no month that is not due, and nothing back', async () => {
            const before = await entries(north);
            strict_1.default.match(await w.said(run(role_shared_world_js_1.PRIYA, north, { ends: bill })), /Ending a cost early books months that are not due yet/u);
            strict_1.default.equal(await w.said(run(role_shared_world_js_1.PRIYA, north, { operation: 'bookkeeping_recognition_reverse' })), DENIED);
            strict_1.default.equal(await entries(north), before);
        });
        const numbers = [];
        const amounts = Array.from({ length: 10 }, (_, n) => 1000 + n * 111);
        const { rows: accounts } = await w.pool.query('SELECT account_code AS code,account_id AS id FROM platform.ledger_accounts WHERE company_id=$1', [north]);
        const id = (code) => accounts.find((one) => one.code === code).id;
        // Ten payments that reached the bank, each an entry of its own.
        for (const [n, amount] of amounts.entries())
            numbers.push(await w.trusted(async (client) => {
                const { rows } = await client.query(`SELECT north_star_internal.ledger_write_entry(p.release_id,$1,'posting',$2,'CAD',$3,$4,NULL) AS id
               FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($5,$6)`, [
                    north,
                    JSON.stringify({ civil: `2026-01-${String(10 + n)}` }),
                    JSON.stringify([
                        {
                            accountId: id('1010'),
                            roleId: (0, role_shared_world_js_1.ledgerRole)('cash'),
                            side: 'D',
                            amount,
                        },
                        {
                            accountId: id('4000'),
                            roleId: (0, role_shared_world_js_1.ledgerRole)('revenue'),
                            side: 'C',
                            amount,
                        },
                    ]),
                    JSON.stringify({
                        sourceTypeId: `${role_shared_world_js_1.NS}entity.test_receipt`,
                        recordId: (0, node_crypto_1.randomUUID)(),
                        sourceHeaderRevision: 1,
                        sourceLineSetVersion: 1,
                        ruleId: 'test.receipt',
                        ruleVersion: 1,
                        reasonCode: 'openItem.issue',
                    }),
                    ...w.scope,
                ]);
                const written = await client.query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE entry_id=$1', [rows[0].id]);
                return written.rows[0].n;
            }));
        strict_1.default.equal(numbers.length, 10);
        const money = (minor) => (minor / 100).toFixed(2);
        const total = amounts.reduce((sum, one) => sum + one, 0);
        const statement = {
            bankAccountId: '1010',
            currency: 'CAD',
            periodStart: '2026-01-01',
            periodEnd: '2026-01-31',
            openingBalance: '0.00',
            closingBalance: money(total - 1450),
            statementCsv: [
                'Date,Amount,Description',
                ...amounts.map((one, n) => `2026-01-${String(10 + n)},${money(one)},Payment ${String(n + 1)}`),
                '2026-01-31,-14.50,Monthly fee',
            ].join('\n'),
        };
        const matches = () => w.pool
            .query('SELECT count(*)::integer AS n FROM platform.bank_reconciliation_matches WHERE company_id=$1 AND live', [north])
            .then(({ rows }) => rows[0].n);
        await t.test('the statement, its proposals and ten matched lines', async () => {
            strict_1.default.equal(await bank(role_shared_world_js_1.PRIYA, 'statement', statement, south), DENIED);
            const started = await w.task(role_shared_world_js_1.PRIYA, north, 'bank_statement', {
                bank: statement.bankAccountId,
                currency: statement.currency,
                start: statement.periodStart,
                end: statement.periodEnd,
                opening: statement.openingBalance,
                closing: statement.closingBalance,
                csv: statement.statementCsv,
            });
            strict_1.default.match(started.done, /COMPOSITION_COMPLETE/u, started.done || started.review);
            // What she is shown to choose from, and by nobody of the other company.
            const review = (company) => w.trusted(async (client) => {
                const { rows } = await client.query(`SELECT platform.bank_match_review($1,release_id,fence,'{"bankAccountId":"1010"}') AS r
               FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($2,$3)`, [company, ...w.scope]);
                return rows[0].r;
            }, w.priyaId);
            strict_1.default.equal((await review(north)).lines.length, 11);
            strict_1.default.equal(await review(south), null);
            // Nothing typed yet: the page proposes what fits.
            const proposed = await w.task(role_shared_world_js_1.PRIYA, north, 'bank_match', {
                bank: '1010',
            });
            strict_1.default.match(proposed.review, new RegExp(`Lines with one candidate: 1=${numbers[0]}, 2=${numbers[1]},`, 'u'));
            const matched = await w.task(role_shared_world_js_1.PRIYA, north, 'bank_match', {
                bank: '1010',
                pairs: numbers
                    .slice(0, 9)
                    .map((entry, n) => `${String(n + 1)}=${entry}`)
                    .join(', '),
            });
            strict_1.default.match(matched.done, /COMPOSITION_COMPLETE/u, matched.done || matched.review);
            strict_1.default.equal(await matches(), 9);
            strict_1.default.equal(await bank(role_shared_world_js_1.PRIYA, 'match', { bankAccountId: '1010', unmatch: '3' }), 'done');
            strict_1.default.equal(await bank(role_shared_world_js_1.PRIYA, 'match', {
                bankAccountId: '1010',
                pairs: `3=${numbers[2]}`,
            }), 'done');
            // The tenth is Nora's.
            strict_1.default.equal(await bank(role_shared_world_js_1.NORA, 'match', {
                bankAccountId: '1010',
                pairs: `10=${numbers[9]}`,
            }), 'done');
            strict_1.default.equal(await matches(), 10);
            // Somebody else's, also beside one of her own: nothing changes.
            for (const unmatch of ['10', '3, 10'])
                strict_1.default.match(await bank(role_shared_world_js_1.PRIYA, 'match', { bankAccountId: '1010', unmatch }), /Statement line 10 was matched by somebody else/u);
            strict_1.default.equal(await matches(), 10);
        });
        await t.test('no fee, no completing, no closing, no account: Nora does those', async () => {
            const before = await entries(north);
            strict_1.default.equal(await bank(role_shared_world_js_1.PRIYA, 'line_post', {
                bankAccountId: '1010',
                statementLine: '11',
                accountId: '6100',
            }), DENIED);
            strict_1.default.equal(await bank(role_shared_world_js_1.NORA, 'line_post', {
                bankAccountId: '1010',
                statementLine: '11',
                accountId: '6100',
            }), 'done');
            // Taking that match back would reverse the entry.
            strict_1.default.match(await bank(role_shared_world_js_1.PRIYA, 'match', { bankAccountId: '1010', unmatch: '11' }), /its fee or interest is in the books/u);
            strict_1.default.equal(await entries(north), before + 1);
            for (const [step, args] of [
                ['complete', { bankAccountId: '1010' }],
                ['discard', { bankAccountId: '1010', reason: 'x' }],
                ['reopen', { bankAccountId: '1010', reason: 'x' }],
            ])
                strict_1.default.equal(await bank(role_shared_world_js_1.PRIYA, step, args), DENIED, step);
            for (const [local, args] of [
                ['bookkeeping_books_close', { date: '2026-01-31' }],
                ['bookkeeping_books_reopen', { date: '2026-01-01', reason: 'x' }],
                [
                    'bookkeeping_account_put',
                    { code: '9999', kind: 'cash', label: 'Mine', active: 'yes' },
                ],
            ])
                strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, local, {
                    recordId: north,
                    expectedRevision: await revision(north),
                    arguments: args,
                }, { tick: north })), DENIED, local);
            const outstanding = {
                bankAccountId: '1010',
                expectedOutstandingCount: '0',
                expectedOutstandingTotal: '0.00',
            };
            const { rows } = await w.trusted((client) => client.query(`SELECT platform.bank_completion_review($1,release_id,fence,'{"bankAccountId":"1010"}')->>'reviewToken' AS token
                 FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($2,$3)`, [north, ...w.scope]), w.noraId);
            strict_1.default.equal(await bank(role_shared_world_js_1.NORA, 'complete', {
                ...outstanding,
                expectedReview: rows[0].token,
            }), 'done');
        });
        await t.test('revenue in the same run is the owner’s to book', async () => {
            // The schedule of a cost is made one of revenue, as a release without
            // spread costs stores it; everything else of the run stays.
            await strict_1.default.rejects(w.trusted(async (client) => {
                await client.query("SET LOCAL session_replication_role='replica'");
                await client.query('UPDATE platform.ledger_recognition_schedule SET role_id=$2 WHERE company_id=$1 AND period_index=2', [north, (0, role_shared_world_js_1.ledgerRole)('revenue')]);
                await client.query(`SELECT platform.ledger_recognition_review($1,release_id,fence,NULL,'2026-02-28',NULL)
               FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($2,$3)`, [north, ...w.scope]);
            }, w.priyaId), /rolePress\.revenue/u);
        });
        await t.test('the database refuses the rest to the tick, without the gateway', async () => {
            // Neither tick brings a right of the ledger or the bank itself.
            const only = await w.giveRole(north, ['legal_entity_read'], ['prepareMonth']);
            const { rows } = await w.pool.query("SELECT permission_id AS p FROM platform.current_policy_permission_grants WHERE role_id=$1 AND permission_id NOT LIKE 'northstar.runtime:%' ORDER BY 1", [only]);
            strict_1.default.deepEqual(rows.map((one) => one.p), [
                'northstar.app:permission.legal_entity_read',
                'northstar.roles:permission.prepares_month',
            ]);
            const probe = (call, args = []) => w
                .trusted((client) => client.query(`SELECT ${call} AS r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)`, [...w.scope, ...args]), w.priyaId)
                .then(({ rows: got }) => got[0].r, (error) => error.message);
            const open = '{"bankAccountId":"1010"}';
            strict_1.default.equal(await probe(`platform.bank_completion_review($3,p.release_id,p.fence,'${open}')`, [north]), null);
            strict_1.default.equal(await probe('platform.bank_deposit_candidates($3,p.release_id,p.fence)', [north]), null);
            strict_1.default.equal(await probe(`north_star_internal.ledger_boundary_access($3,p.release_id,p.fence,'northstar.ledger:permission.books_close')::text`, [north]), 'ledger.unavailable');
            for (const [capability, refusal] of [
                ['bank_complete', 'ledger.unavailable'],
                ['bank_reopen', 'ledger.unavailable'],
                ['bank_discard', 'ledger.unavailable'],
                ['bank_line_post', 'ledger.unavailable'],
                ['bank_deposit', 'ledger.unavailable'],
                // The door itself: past the right, and stopped by the older policy
                // this probe names.
                ['bank_match', 'ledger.stalePolicy'],
            ])
                strict_1.default.equal(await headOnly(capability), refusal, `${capability}: the head of the apply`);
            role = await w.giveRole(north, RIGHTS, ['prepareMonth']);
        });
        await t.test('taken off: refused between the review and the yes, and after', async () => {
            const before = await entries(north);
            strict_1.default.equal(await w.said(run(role_shared_world_js_1.PRIYA, north, {
                between: () => w.untick(role, 'prepares_month'),
            })), DENIED);
            strict_1.default.equal(await w.said(run(role_shared_world_js_1.PRIYA, north)), DENIED);
            strict_1.default.equal(await entries(north), before);
            strict_1.default.match((0, visible_text_js_1.pageText)((await page(role_shared_world_js_1.PRIYA, north)).html), /Access denied/u);
            // Given again in the other company: that one, and no longer this one.
            role = await w.giveRole(south, RIGHTS, ['prepareMonth']);
            strict_1.default.match(await run(role_shared_world_js_1.PRIYA, south), /120\.00/u);
            strict_1.default.equal(await w.said(run(role_shared_world_js_1.PRIYA, north)), DENIED);
            strict_1.default.equal(await balance(south, '6000'), '120.00');
        });
        await t.test('nothing due: she reads that, and no bill that is still spread', async () => {
            const east = await w.company('East Yard');
            await insurance(east, '2098-01-01');
            await w.giveRole(east, RIGHTS, ['prepareMonth']);
            const press = async (who) => (0, visible_text_js_1.pageText)((await w.page(who, { surface: `${role_shared_world_js_1.NS}surface.legal_entity_detail`, record: east }, {
                operationId: `${role_shared_world_js_1.NS}operation.${RUN}`,
                recordId: east,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            })).html);
            const hers = await press(role_shared_world_js_1.PRIYA);
            strict_1.default.match(hers, /No month is due to be booked now/u);
            strict_1.default.doesNotMatch(hers, /1440|12 months|2098/u);
            // The owner is asked which cost to end early, as before.
            strict_1.default.match(await press(role_shared_world_js_1.NORA), /1440\.00 left, 12 months/u);
        });
    });
});
