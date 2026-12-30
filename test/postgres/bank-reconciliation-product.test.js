"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-359 (estimate 152 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const ai_employees_js_1 = require("../../packages/postgres-provider/src/ai-employees.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
// BANK-RECONCILIATION-1 (review fixes): the bank steps reached the way the
// product reaches them, through the operation gateway with the person's
// confirmation and the page's text arguments (account codes, journal entry
// numbers, decimal amounts, a CSV statement). Every step COMMITS, so the
// ledger's commit-time checks (the grant's trust receipt, balanced entries)
// run on each. Fixtures (accounts and posted receipts) are committed through
// the ledger's own internal functions, as a receipt document's post would.
const owner = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('BANK-RECONCILIATION-1: deposits and a reconciliation commit through the gateway, owner only', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('bank-product', async (worlds) => {
        const world = await worlds.fresh('bank-product');
        const pool = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            const { runtime } = world;
            const { tenantId, environmentId } = runtime.identity;
            const company = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('legal_entity_create', {
                recordId: company,
                relations: {},
                values: {
                    [agent_world_js_1.NS + ':field.legal_entity_name']: 'Bank product',
                    [agent_world_js_1.NS + ':field.legal_entity_code']: 'BANKP',
                    [agent_world_js_1.NS + ':field.legal_entity_is_default']: false,
                    [agent_world_js_1.NS + ':field.legal_entity_status']: agent_world_js_1.NS + ':option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded');
            const companyView = await runtime.entry.run(owner, (view) => runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: agent_world_js_1.NS + ':query.legal_entity_get',
                arguments: { recordId: company },
            }));
            const target = {
                recordId: company,
                expectedRevision: companyView.records[0].revision,
            };
            const started = await world.invoke('bookkeeping_books_start_set', {
                ...target,
                arguments: { date: '2026-01-01', expectedPrior: '' },
            });
            strict_1.default.equal(started.outcome, 'succeeded');
            const trusted = async (work) => {
                const client = await pool.connect();
                try {
                    await client.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [tenantId, environmentId]);
                    return await work(client);
                }
                finally {
                    await client.query('ROLLBACK').catch(() => undefined);
                    client.release();
                }
            };
            const accounts = {
                bank: (0, node_crypto_1.randomUUID)(),
                undeposited: (0, node_crypto_1.randomUUID)(),
                revenue: (0, node_crypto_1.randomUUID)(),
                fees: (0, node_crypto_1.randomUUID)(),
                interest: (0, node_crypto_1.randomUUID)(),
            };
            await trusted(async (client) => {
                for (const [account, code, role] of [
                    [accounts.bank, 'B1000', 'cash'],
                    [accounts.undeposited, 'B1050', 'undeposited_funds'],
                    [accounts.revenue, 'B4000', 'revenue'],
                    [accounts.fees, 'B6100', 'bank_fees'],
                    [accounts.interest, 'B4900', 'other_income'],
                ])
                    await client.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                        company,
                        account,
                        code,
                        `northstar.ledger:role.${role}`,
                        `Account ${code}`,
                    ]);
            });
            const release = async () => (await pool.query('SELECT release_id AS release FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1,$2)', [tenantId, environmentId])).rows[0].release;
            const write = (kind, day, lines, provenance, original = null) => trusted(async (client) => {
                await client.query('BEGIN');
                const written = await client.query('SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,$8) AS id', [
                    await release(),
                    company,
                    kind,
                    JSON.stringify({ civil: day }),
                    'CAD',
                    lines === null ? null : JSON.stringify(lines),
                    JSON.stringify(provenance),
                    original,
                ]);
                await client.query('COMMIT');
                return written.rows[0].id;
            });
            const source = `${agent_world_js_1.NS}:entity.test_receipt`;
            const receipt = async (day, amount) => {
                const record = (0, node_crypto_1.randomUUID)();
                const provenance = {
                    sourceTypeId: source,
                    recordId: record,
                    sourceHeaderRevision: 1,
                    sourceLineSetVersion: 1,
                    ruleId: 'test.receipt',
                    ruleVersion: 1,
                };
                const id = await write('posting', day, [
                    {
                        accountId: accounts.undeposited,
                        roleId: 'northstar.ledger:role.undeposited_funds',
                        side: 'D',
                        amount,
                    },
                    {
                        accountId: accounts.revenue,
                        roleId: 'northstar.ledger:role.revenue',
                        side: 'C',
                        amount,
                    },
                ], { ...provenance, reasonCode: 'openItem.issue' });
                return {
                    id,
                    number: await entryNumber(id),
                    voidIt: (voidDay) => write('posting', voidDay, null, { ...provenance, reasonCode: 'openItem.void' }, id).then(() => 'admitted', (error) => String(error.message)),
                };
            };
            const entryNumber = async (id) => (await pool.query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,entry_id)=($1,$2,$3)', [tenantId, environmentId, id])).rows[0].n;
            const bank = (step, args, actor = 'manager') => world
                .invoke(`bookkeeping_bank_${step}`, { ...target, arguments: args }, {
                actor,
            })
                .then((result) => result.outcome === 'succeeded'
                ? { outcome: 'succeeded', result }
                : { outcome: `${result.outcome}`, result }, (error) => ({
                outcome: [error, error.cause]
                    .filter(Boolean)
                    .map((e) => String(e.message))
                    .join(' <- '),
                result: undefined,
            }));
            const deposits = async () => (await pool.query(`SELECT d.state, d.total::text AS total, x.entry_number::text AS entry, d.void_principal_id::text AS principal
               FROM platform.bank_deposits d JOIN platform.ledger_entries x
                 ON (x.tenant_id,x.environment_id,x.entry_id)=(d.tenant_id,d.environment_id,d.entry_id)
              WHERE (d.tenant_id,d.environment_id,d.company_id)=($1,$2,$3) ORDER BY x.entry_number`, [tenantId, environmentId, company])).rows;
            const r1 = await receipt('2026-03-02', 1000);
            const r2 = await receipt('2026-03-03', 2500);
            const r3 = await receipt('2026-03-04', 400);
            await t.test('a deposit, the receipt-void guard and the deposit void commit from the page form', async () => {
                const early = await bank('deposit', {
                    date: '2026-03-03',
                    bankAccountId: 'B1000',
                    receipts: `${r1.number}, ${r3.number}:1`,
                    expectedTotal: '14.00',
                });
                strict_1.default.match(early.outcome, /bank\.depositBeforeReceipt/u);
                const made = await bank('deposit', {
                    date: '2026-03-05',
                    bankAccountId: 'B1000',
                    receipts: `${r1.number}`,
                    expectedTotal: '10.00',
                });
                strict_1.default.equal(made.outcome, 'succeeded', made.outcome);
                const [first] = await deposits();
                strict_1.default.deepEqual({ state: first.state, total: first.total }, { state: 'posted', total: '1000' });
                strict_1.default.match(await r1.voidIt('2026-03-06'), /bank\.receiptDeposited/u, 'a deposited receipt was voided');
                const early2 = await bank('deposit_void', {
                    depositId: first.entry,
                    date: '2026-03-04',
                    reason: 'Slip lost',
                });
                strict_1.default.match(early2.outcome, /bank\.voidBeforeDeposit/u);
                const voided = await bank('deposit_void', {
                    depositId: first.entry,
                    date: '2026-03-06',
                    reason: 'Slip lost',
                });
                strict_1.default.equal(voided.outcome, 'succeeded', voided.outcome);
                const [after] = await deposits();
                strict_1.default.equal(after.state, 'voided');
                strict_1.default.ok(after.principal, 'the person who voided is stored');
                strict_1.default.equal(await r1.voidIt('2026-03-07'), 'admitted');
            });
            await t.test('a person without the bank permissions (the full role) is refused', async () => {
                const denied = await bank('deposit', {
                    date: '2026-03-07',
                    bankAccountId: 'B1000',
                    receipts: `${r2.number}`,
                    expectedTotal: '25.00',
                }, 'buyer');
                strict_1.default.notEqual(denied.outcome, 'succeeded', denied.outcome);
                strict_1.default.deepEqual((await deposits()).map((d) => d.state), ['voided']);
            });
            await t.test('a statement, a match, a fee and interest posted from its lines, and completion commit', async () => {
                const made = await bank('deposit', {
                    date: '2026-03-07',
                    bankAccountId: 'B1000',
                    receipts: `${r2.number}, ${r3.number}`,
                    expectedTotal: '29.00',
                });
                strict_1.default.equal(made.outcome, 'succeeded', made.outcome);
                const depositEntry = (await deposits()).at(-1).entry;
                const csv = 'Date,Amount,Description\n2026-03-08,29.00,Deposit\n2026-03-21,-0.25,Service fee\n2026-03-31,0.05,Interest\n';
                const wrong = await bank('statement', {
                    bankAccountId: 'B1000',
                    currency: 'CAD',
                    periodStart: '2026-03-01',
                    periodEnd: '2026-03-31',
                    openingBalance: '0',
                    closingBalance: '28.81',
                    statementCsv: csv,
                });
                strict_1.default.match(wrong.outcome, /bank\.statementDoesNotAddUp: 1/u);
                const statement = await bank('statement', {
                    bankAccountId: 'B1000',
                    currency: 'CAD',
                    periodStart: '2026-03-01',
                    periodEnd: '2026-03-31',
                    openingBalance: '0',
                    closingBalance: '28.80',
                    statementCsv: csv,
                });
                strict_1.default.equal(statement.outcome, 'succeeded', statement.outcome);
                const matched = await bank('match', {
                    bankAccountId: 'B1000',
                    pairs: `1=${depositEntry}`,
                    unmatch: '',
                });
                strict_1.default.equal(matched.outcome, 'succeeded', matched.outcome);
                const notYet = await bank('complete', { bankAccountId: 'B1000' });
                strict_1.default.match(notYet.outcome, /bank\.statementLinesUnmatched: 2/u);
                const wrongAccount = await bank('line_post', {
                    bankAccountId: 'B1000',
                    statementLine: '2',
                    accountId: 'B4000',
                });
                strict_1.default.match(wrongAccount.outcome, /bank\.feeAccountRefused/u);
                for (const [line, account] of [
                    ['2', 'B6100'],
                    ['3', 'B4900'],
                ]) {
                    const posted = await bank('line_post', {
                        bankAccountId: 'B1000',
                        statementLine: line,
                        accountId: account,
                    });
                    strict_1.default.equal(posted.outcome, 'succeeded', posted.outcome);
                }
                const fee = await pool.query(`SELECT x.reason_code AS reason, string_agg(l.side || l.amount, ',' ORDER BY l.line_number) AS lines
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
              WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3) AND x.reason_code IN ('bank.fee','bank.interest')
              GROUP BY x.entry_id, x.reason_code ORDER BY x.reason_code COLLATE "C"`, [tenantId, environmentId, company]);
                strict_1.default.deepEqual(fee.rows, [
                    { reason: 'bank.fee', lines: 'D25,C25' },
                    { reason: 'bank.interest', lines: 'D5,C5' },
                ]);
                // ACCOUNTING-WIRING-1 (F2): the confirmed outstanding items, none.
                const unconfirmed = await bank('complete', {
                    bankAccountId: 'B1000',
                });
                strict_1.default.match(unconfirmed.outcome, /bank\.outstandingConfirmationRequired/u);
                // ACCOUNTING-WIRING-2 (1a): and the review reference (what the
                // Complete review shows), read here as the review computes it.
                const reviewed = await pool.connect();
                let expectedReview;
                try {
                    await reviewed.query("SELECT set_config('north_star.tenant_id',$1,false), set_config('north_star.environment_id',$2,false)", [tenantId, environmentId]);
                    expectedReview = (await reviewed.query(`SELECT north_star_internal.bank_review_token(r, north_star_internal.bank_outstanding(r, '[]')) AS token
                   FROM platform.bank_reconciliations r WHERE r.company_id = $1 AND r.state = 'open'`, [company])).rows[0].token;
                }
                finally {
                    reviewed.release(true);
                }
                const done = await bank('complete', {
                    bankAccountId: 'B1000',
                    expectedOutstandingCount: '0',
                    expectedOutstandingTotal: '0.00',
                    expectedReview,
                });
                strict_1.default.equal(done.outcome, 'succeeded', done.outcome);
                const events = await pool.query(`SELECT e.action FROM platform.bank_reconciliation_events e JOIN platform.bank_reconciliations r
               USING (tenant_id, environment_id, company_id, reconciliation_id)
              WHERE (r.tenant_id,r.environment_id,r.company_id)=($1,$2,$3) ORDER BY e.event_number`, [tenantId, environmentId, company]);
                strict_1.default.deepEqual(events.rows.map((r) => r.action), ['statement', 'match', 'post', 'post', 'complete']);
            });
            await t.test('an unfinished statement is discarded with a reason, and the next one starts', async () => {
                const april = {
                    bankAccountId: 'B1000',
                    currency: 'CAD',
                    periodStart: '2026-04-01',
                    periodEnd: '2026-04-30',
                    openingBalance: '28.80',
                    closingBalance: '27.80',
                    statementCsv: 'Date,Amount,Description\n2026-04-02,-1.00,Cheque 7\n',
                };
                strict_1.default.equal((await bank('statement', april)).outcome, 'succeeded');
                const second = await bank('statement', april);
                strict_1.default.match(second.outcome, /bank\.reconciliationOpen/u);
                const noReason = await bank('discard', {
                    bankAccountId: 'B1000',
                    reason: ' ',
                });
                strict_1.default.match(noReason.outcome, /bank\.reasonRequired/u);
                const discarded = await bank('discard', {
                    bankAccountId: 'B1000',
                    reason: 'Wrong file imported',
                });
                strict_1.default.equal(discarded.outcome, 'succeeded', discarded.outcome);
                const empty = await bank('statement', {
                    ...april,
                    closingBalance: '28.80',
                    statementCsv: 'Date,Amount,Description\n',
                });
                strict_1.default.equal(empty.outcome, 'succeeded', empty.outcome);
                const states = await pool.query(`SELECT state FROM platform.bank_reconciliations WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)
              ORDER BY period_start, state`, [tenantId, environmentId, company]);
                strict_1.default.deepEqual(states.rows.map((r) => r.state), ['completed', 'discarded', 'open']);
            });
            await t.test("an AI employee's bank step is pinned to the issuance that consumed its approval", async () => {
                const ai = runtime.aiEmployees;
                const agent = await ai.create(owner, 'Bea');
                await ai.assignRole(owner, agent, 'local-demo-manager', null);
                const employee = await ai.open(owner, agent, company);
                const other = await ai.open(owner, agent, company);
                strict_1.default.notEqual(other.issuanceId, employee.issuanceId);
                const operationId = agent_world_js_1.NS + ':operation.bookkeeping_bank_discard';
                const input = {
                    ...target,
                    arguments: { bankAccountId: 'B1000', reason: 'Start again' },
                };
                const delegated = () => employee.entry.run({
                    ...owner,
                    arguments: { [ai_employees_js_1.AI_APPROVED_BY_PERSON_ARGUMENT]: true },
                }, (view) => runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: runtime.operationMediation.issueOrdinaryGrant(view, operationId, input),
                }, runtime.operationMediation.issueInvocation(view, 'AGENT')));
                // Another open session of the same employee at consumption.
                await pool.query(`
            CREATE FUNCTION platform.test_change_issuance() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
              PERFORM set_config('north_star.ai_issuance_id', TG_ARGV[0], true);
              RETURN NEW;
            END $$;
            CREATE TRIGGER aaa_change_issuance BEFORE UPDATE ON platform.ledger_approval_grants FOR EACH ROW
              EXECUTE FUNCTION platform.test_change_issuance('${other.issuanceId}');
          `);
                let swapped;
                try {
                    swapped = await delegated().then((r) => `${r.outcome}`.replace('succeeded', 'admitted'), (error) => String(error.message));
                }
                finally {
                    await pool.query(`DROP TRIGGER aaa_change_issuance ON platform.ledger_approval_grants;
              DROP FUNCTION platform.test_change_issuance()`);
                }
                // Pinned at consumption to the other session, the grant no longer
                // matches the invocation's delegation at commit.
                strict_1.default.match(swapped, /ledger\.(approvalDelegation|receiptUnverified)/u, `an AI employee's bank step accepted another issuance: ${swapped}`);
                const result = await delegated();
                strict_1.default.equal(result.outcome, 'succeeded');
                const pinned = await pool.query(`SELECT consuming_issuance_id::text AS issuance FROM platform.ledger_approval_grants
              WHERE (tenant_id,environment_id,operation_id)=($1,$2,$3) AND consumed_at IS NOT NULL`, [tenantId, environmentId, operationId]);
                // The owner's own discard keeps a null pin; the employee's is pinned.
                strict_1.default.deepEqual(pinned.rows.map((r) => r.issuance).sort(), [employee.issuanceId, null].sort());
                await other.end();
                await employee.end();
            });
        }
        finally {
            await pool.end();
            await world.close();
        }
    });
});
