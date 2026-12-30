"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-279 (estimate 103 s)
/**
 * MONEY-TO-BANK-1 at the service: what the deposit page offers (one company's
 * payments not banked, each once, beside the balance of undeposited funds)
 * and the cash account a person picks when a document posts to cash. The
 * documents are the tenant-named open-item fixture's; nothing is first party.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const role = (name) => `northstar.ledger:role.${name}`;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DAY = '2020-05-03';
/** The page's action, as its Task binds inputs to the ledger's arguments. */
const pageAction = (operation, args) => ({
    steps: [
        {
            operation: { targetId: `${ns}operation.${operation}` },
            bindings: args.map((name) => ({
                path: ['arguments', name],
                value: { source: 'input', inputId: name },
            })),
        },
    ],
});
const DEPOSIT = pageAction('bookkeeping_bank_deposit', [
    'date',
    'bankAccountId',
    'receipts',
    'expectedTotal',
]);
const VOID = pageAction('bookkeeping_bank_deposit_void', [
    'depositId',
    'date',
    'reason',
]);
(0, node_test_1.default)('waiting payments are offered once and by company, and cash moves only through the picked account', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('money-to-bank', async ({ connection: c, pool }) => {
        // The receipt type goes straight to a cash account.
        const fixture = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
        const rule = fixture.authored.openItemPostings.find((posting) => posting.openItemEntityId === open_item_fixture_js_1.RECEIPT);
        rule.counterRole = {
            defaultRoleId: role('cash'),
            allowedRoleIds: [role('cash')],
        };
        const databaseUrl = `postgresql://${c.user}@${c.host}:${String(c.port)}/${c.database}`;
        const tenantSlug = 'money-to-bank';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: (0, open_item_fixture_js_1.applicationFromFixture)(fixture),
            databaseUrl,
            tenantSlug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database), databaseUrl, tenantSlug);
            const { tenantId, environmentId } = runtime.identity;
            const scope = [tenantId, environmentId];
            const other = (0, node_crypto_1.randomUUID)();
            const made = await world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                    [`${ns}field.legal_entity_name`]: 'Second company',
                    [`${ns}field.legal_entity_code`]: 'MTB2',
                    [`${ns}field.legal_entity_is_default`]: false,
                    [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const accounts = new Map();
            const owned = async (work) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", scope);
                    const result = await work(client.query.bind(client));
                    await client.query('COMMIT');
                    return result;
                }
                catch (error) {
                    await client.query('ROLLBACK');
                    throw error;
                }
                finally {
                    client.release();
                }
            };
            await owned(async (query) => {
                for (const company of [agent_world_js_1.COMPANY, other]) {
                    await query('SELECT north_star_internal.ledger_provision_company($1)', [company]);
                    await query('SELECT north_star_internal.ledger_set_books_start($1,$2)', [company, '2020-01-01']);
                    for (const [code, kind] of [
                        ['1000', 'cash'],
                        ['1010', 'cash'],
                        ['1050', 'undeposited_funds'],
                        ['1100', 'receivable'],
                        ['4000', 'revenue'],
                    ]) {
                        const id = (0, node_crypto_1.randomUUID)();
                        accounts.set(`${company} ${code}`, id);
                        await query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [company, id, code, role(kind), 'Account ' + code]);
                    }
                }
            });
            const account = (code, company = agent_world_js_1.COMPANY) => accounts.get(`${company} ${code}`);
            const release = (await pool.query('SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', scope)).rows[0].id;
            /** Dr undeposited funds, Cr revenue, through the one writer. */
            const write = (kind, amount, company = agent_world_js_1.COMPANY, currency = 'CAD') => owned(async (query) => {
                const { rows } = await query(`WITH w AS (SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL) AS id) SELECT id::text AS n FROM w`, [
                    release,
                    company,
                    kind,
                    JSON.stringify({ civil: DAY }),
                    currency,
                    JSON.stringify([
                        ['1050', 'undeposited_funds', 'D'],
                        ['4000', 'revenue', 'C'],
                    ].map(([code, name, side]) => ({
                        accountId: account(code, company),
                        roleId: role(name),
                        // Money taken out by hand is a negative amount here.
                        side: amount > 0 ? side : side === 'D' ? 'C' : 'D',
                        amount: Math.abs(amount),
                    }))),
                    JSON.stringify(kind === 'posting'
                        ? {
                            sourceTypeId: `${ns}entity.test_receipt`,
                            recordId: (0, node_crypto_1.randomUUID)(),
                            sourceHeaderRevision: 1,
                            sourceLineSetVersion: 1,
                            ruleId: 'test.receipt',
                            ruleVersion: 1,
                            reasonCode: 'openItem.issue',
                        }
                        : {
                            operationReceiptId: (0, node_crypto_1.randomUUID)(),
                            entryOrdinal: 1,
                            reasonCode: 'test.manual',
                        }),
                ]);
                return (await query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,entry_id)=($1,$2,$3)', [...scope, rows[0].n])).rows[0].n;
            });
            const offered = (company = agent_world_js_1.COMPANY) => runtime.entry.run(manager, async (view) => {
                const found = await runtime.taskInputReview.offers(view, DEPOSIT, company);
                strict_1.default.ok(found, 'the deposit page offers nothing');
                return {
                    says: found.note,
                    payments: found.inputs.receipts.options.map((o) => o.value),
                    banks: found.inputs.bankAccountId.options.map((o) => o.label),
                };
            });
            const reviewed = (receipts, expectedTotal, bankAccountId = '1010') => runtime.entry.run(manager, (view) => runtime.taskInputReview.review(view, DEPOSIT, agent_world_js_1.COMPANY, {
                date: DAY,
                receipts,
                expectedTotal,
                bankAccountId,
            }));
            const undoOffered = () => runtime.entry.run(manager, (view) => runtime.taskInputReview.offers(view, VOID, agent_world_js_1.COMPANY));
            const undoReviewed = (depositId, company = agent_world_js_1.COMPANY) => runtime.entry.run(manager, (view) => runtime.taskInputReview.review(view, VOID, company, {
                depositId,
                date: DAY,
                reason: 'Wrong slip',
            }));
            /**
             * Runs `both` while the row the ledger's writer locks first is held,
             * and lets go only when two sessions wait for it: each has passed the
             * deposit's own checks by then, and neither has written.
             */
            const meet = async (both) => {
                const holder = await pool.connect();
                let running;
                try {
                    await holder.query('BEGIN');
                    await holder.query('SELECT FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) FOR UPDATE', [...scope, agent_world_js_1.COMPANY]);
                    running = both();
                    for (let tries = 0;; tries++) {
                        const { rows } = await pool.query("SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
                        if (rows[0].waiting === 2)
                            break;
                        strict_1.default.ok(tries < 200, 'the two deposits never met');
                        await new Promise((resolve) => setTimeout(resolve, 50));
                    }
                }
                finally {
                    await holder.query('ROLLBACK');
                    holder.release();
                }
                return running;
            };
            const same = 'Undeposited funds in the books is the same.';
            const companyTask = async (operation, args) => {
                const record = await runtime.entry.run(manager, (view) => runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: ns + 'query.legal_entity_get',
                    arguments: { recordId: agent_world_js_1.COMPANY },
                }));
                return world
                    .invoke(operation, {
                    recordId: agent_world_js_1.COMPANY,
                    expectedRevision: record.records[0].revision,
                    arguments: args,
                })
                    .then((result) => result.outcome, (error) => [error, error.cause]
                    .map((one) => String(one?.message))
                    .join(' <- '));
            };
            const first = await write('posting', 1000);
            const second = await write('posting', 2500);
            const theirs = await write('posting', 7700, other);
            // Plain blocks, in order: one's failure keeps no later test unrun.
            strict_1.default.deepEqual(await offered(), {
                says: `Waiting to be banked: 2 payments, CAD 35.00. ${same}`,
                payments: [first, second],
                banks: ['1000 Account 1000', '1010 Account 1010'],
            }, "another company's payment is offered");
            strict_1.default.deepEqual((await offered(other)).payments, [theirs]);
            // The review names what was picked and refuses what does not fit.
            const refusal = async (...given) => {
                const answer = await reviewed(...given);
                strict_1.default.equal(answer?.kind, 'refused');
                return answer.message;
            };
            strict_1.default.match(await refusal(first, '35.00'), /add up to CAD 10\.00, not 35\.00/u);
            strict_1.default.match(await refusal(`${first}, ${first}`, '20.00'), /named twice/u);
            strict_1.default.match(await refusal('999999', '1.00'), /not a payment waiting/u);
            strict_1.default.match(await refusal(first, '10.00', '4000'), /no active cash account with code 4000/u);
            const good = await reviewed(first, '10');
            strict_1.default.equal(good?.kind, 'reviewed');
            strict_1.default.equal(good.shown.bankAccountId, '1010 Account 1010');
            // Banked: gone from the list, the rest still equals the books.
            const deposit = {
                date: DAY,
                bankAccountId: '1010',
                receipts: first,
                expectedTotal: '10.00',
            };
            strict_1.default.equal(await companyTask('bookkeeping_bank_deposit', deposit), 'succeeded');
            const left = await offered();
            strict_1.default.deepEqual(left.payments, [second], 'a banked payment is still offered');
            strict_1.default.equal(left.says, `Waiting to be banked: 1 payment, CAD 25.00. ${same}`);
            strict_1.default.match(await companyTask('bookkeeping_bank_deposit', deposit), /bank\.receiptAlreadyDeposited/u);
            // Money posted there by hand is no payment, and the page says so.
            await write('manual', 300);
            const uneven = await offered();
            strict_1.default.deepEqual(uneven.payments, [second]);
            strict_1.default.match(uneven.says, /Waiting to be banked: 1 payment, CAD 25\.00\. Undeposited funds in the books is CAD 28\.00: CAD 3\.00 different\./u, 'a difference from the books is not said');
            // One currency in one deposit.
            const dollars = await write('posting', 500, agent_world_js_1.COMPANY, 'USD');
            strict_1.default.match(await refusal(`${second}, ${dollars}`, '30.00'), /more than one currency/u);
            // A document that posts to cash asks which of the two accounts.
            const party = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('custom_account_create', {
                recordId: party,
                values: { [`${ns}field.custom_account_name`]: 'Account' },
                relations: {},
            });
            strict_1.default.equal(created.outcome, 'succeeded');
            const recordId = (0, node_crypto_1.randomUUID)();
            const drafted = await world.invoke('custom_receipt_create', {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [`${ns}field.custom_receipt_name`]: 'Transfer',
                    [`${ns}field.custom_receipt_currency`]: 'CAD',
                    [`${ns}field.custom_receipt_document_date`]: DAY,
                    [`${ns}field.custom_receipt_amount`]: '12',
                },
                relations: { [`${ns}relation.custom_receipt_account`]: party },
            });
            strict_1.default.equal(drafted.outcome, 'succeeded', JSON.stringify(drafted));
            const ISSUE = 'custom_receipt_action_issue';
            const prepare = (cashAccount) => runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, `${ns}operation.${ISSUE}`, recordId, agent_world_js_1.COMPANY, undefined, cashAccount));
            const asked = await prepare().then(() => null, (error) => error);
            strict_1.default.ok(asked instanceof semantic_operation_gateway_js_1.CashAccountChoiceNeeded, 'a cash account was chosen in silence: ' + String(asked));
            strict_1.default.deepEqual(asked.choices.map((one) => [one.accountId, one.code]), [
                [account('1000'), '1000'],
                [account('1010'), '1010'],
            ]);
            for (const [wrong, why] of [
                [account('1010', other), "another company's cash account"],
                [account('4000'), 'an account that holds no cash'],
            ])
                await strict_1.default.rejects(prepare(wrong), /ledger\.accountInactive/u, why + ' was accepted');
            const { review } = await prepare(account('1010'));
            strict_1.default.deepEqual(review.rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
                ['1010 Account 1010', '12.00', ''],
                ['1100 Account 1100', '', '12.00'],
            ]);
            // What was reviewed for one account never posts to the other.
            const input = review.input;
            const attempt = (cashAccount) => world
                .invoke(ISSUE, {
                ...input,
                arguments: { ...input.arguments, cashAccount },
            })
                .then((result) => result.outcome, (error) => String(error));
            strict_1.default.match(await attempt(account('1000')), /previewChanged/u, 'the money went through an account nobody reviewed');
            strict_1.default.equal(await attempt(account('1010')), 'succeeded');
            const { rows } = await pool.query(`SELECT l.account_id::text AS account, l.amount::text AS amount FROM platform.ledger_lines l
             JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
            WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3) AND l.role_id=$4`, [...scope, recordId, role('cash')]);
            strict_1.default.deepEqual(rows, [{ account: account('1010'), amount: '1200' }]);
            // Straight to the bank: it never waits for a deposit.
            strict_1.default.deepEqual((await offered()).payments, [second, dollars]);
            // Two people bank one payment at the same moment: both have passed
            // every check before either writes, one deposit stands, the other
            // is refused in words, and the money is in the bank once.
            const booked = async () => (await pool.query(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                WHERE (l.tenant_id,l.environment_id,l.company_id,l.currency_code)=($1,$2,$3,'CAD') AND a.account_code IN ('1010','1050')
                GROUP BY 1 ORDER BY 1`, [...scope, agent_world_js_1.COMPANY])).rows.map((row) => [row.code, Number(row.amount)]);
            const before = await booked();
            const outcomes = await meet(async () => Promise.all([0, 1].map(() => companyTask('bookkeeping_bank_deposit', {
                date: DAY,
                bankAccountId: '1010',
                receipts: second,
                expectedTotal: '25.00',
            }))));
            strict_1.default.equal(outcomes.filter((one) => one === 'succeeded').length, 1, 'one payment is in two deposits: ' + JSON.stringify(outcomes));
            // Both waited at the ledger's writer, so the once-only index decided.
            strict_1.default.match((0, surface_composition_js_1.depositChangedSentence)(new Error(outcomes.find((one) => one !== 'succeeded'))) ?? 'no words: ' + JSON.stringify(outcomes), /no longer waits to be banked/u, 'the second deposit is refused without words');
            strict_1.default.deepEqual(await booked(), [
                ['1010', before[0][1] + 2500],
                ['1050', before[1][1] - 2500],
            ]);
            strict_1.default.deepEqual((await offered()).payments, [dollars]);
            // A journal moved a waiting payment to the bank: the review of its
            // deposit says so with both figures, and still lets a person go on.
            const moved = await write('posting', 7500);
            await write('manual', -7800);
            const warned = await reviewed(moved, '75');
            strict_1.default.equal(warned?.kind, 'reviewed');
            strict_1.default.match(warned.shown.expectedTotal, /^CAD 75\.00\. Check this first: undeposited funds holds CAD 0\.00 in the books, and this deposit would leave it at CAD -75\.00\./u, 'money that a journal moved is banked again without a word');
            // More deposits than the page lists: the oldest is undone by number.
            for (let n = 0; n < 50; n++) {
                const one = await write('posting', 100);
                strict_1.default.equal(await companyTask('bookkeeping_bank_deposit', {
                    date: DAY,
                    bankAccountId: '1010',
                    receipts: one,
                    expectedTotal: '1.00',
                }), 'succeeded');
            }
            const listed = await undoOffered();
            const undo = listed.inputs.depositId;
            strict_1.default.equal(undo.options.length, 50);
            strict_1.default.equal(undo.typed, true, 'an older deposit cannot be named');
            strict_1.default.match(listed.note, /The last 50 deposits are listed\. For an older one, type its journal entry number\./u);
            const { rows: oldest } = await pool.query(`SELECT min(x.entry_number)::text AS n FROM platform.bank_deposits d JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
            WHERE (d.tenant_id,d.environment_id,d.company_id)=($1,$2,$3)`, [...scope, agent_world_js_1.COMPANY]);
            const old = oldest[0].n;
            strict_1.default.ok(!undo.options.some((one) => one.value === old));
            const undone = await undoReviewed(old);
            strict_1.default.equal(undone?.kind, 'reviewed', JSON.stringify(undone));
            strict_1.default.match(undone.shown.depositId, /^Entry \d+: CAD 10\.00 leaves 1010 Account 1010 /u);
            const noDeposit = async (entry, company) => {
                const answer = await undoReviewed(entry, company);
                strict_1.default.match(JSON.stringify(answer), /"refused".*is not a deposit of this company that can be undone/u);
            };
            await noDeposit('999999');
            await noDeposit(first);
            await noDeposit(old, other);
            strict_1.default.equal(await companyTask('bookkeeping_bank_deposit_void', {
                depositId: old,
                date: DAY,
                reason: 'Wrong slip',
            }), 'succeeded');
            await noDeposit(old);
            strict_1.default.equal((await undoOffered()).inputs.depositId.typed, true);
            const { rows: size } = await pool.query('SELECT pg_database_size(current_database())::text AS size');
            t.diagnostic('database bytes at the end: ' + size[0].size);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
