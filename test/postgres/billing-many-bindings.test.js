"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-398 (estimate 171 s)
/**
 * BILLING-MANY-1 on PostgreSQL: one owner-built record type carries two
 * named billing bindings made by the Customize member bindRatePlan (the
 * agreement's time, rated per day from the agreed start to end, and its
 * fees, a one-off cleaning fee at the start, bound as "fees"). Each binding
 * has its own plan and prices; the record type's ONE Generate charges drafts
 * both, all or nothing, onto ONE fee note through the document core, which
 * Issue posts by each line's role through the posting kernel. Each assertion message names the silent harm
 * its removal would let through.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const role = (name) => `northstar.ledger:role.${name}`;
/** The second binding, added by a later release (its prices later still). */
const FEES = {
    lines: [{ componentId: 'cleaning', roleId: role('other_income') }],
    rates: { cleaning: '25' },
    publishLater: true,
};
(0, node_test_1.default)('BILLING-MANY-1: two named bindings on one record draft onto one invoice by one Generate, post to their own accounts and never bill twice', { timeout: 1_800_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('billing-many-bindings', {
        posting: true,
        lines: [{ componentId: 'time', roleId: role('revenue') }],
        member: true,
    }, { daily: '30' }, async (w) => {
        const scope = [w.tenant, w.environment];
        await w.pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, agent_world_js_1.COMPANY, '2000-01-01']);
        await w.pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, agent_world_js_1.COMPANY]);
        for (const [code, kind] of [
            ['1100', 'receivable'],
            ['1050', 'undeposited_funds'],
            ['4000', 'revenue'],
            ['4900', 'other_income'],
        ])
            await w.pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, agent_world_js_1.COMPANY, code, role(kind)]);
        /** The issue entry's lines: account code, side (D or C), cents. */
        const journal = async (noteId) => (await w.pool.query(`SELECT a.account_code AS code, l.side, l.amount::text AS amount
                 FROM platform.ledger_entries x
                 JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                 JOIN platform.ledger_accounts a
                   ON (a.tenant_id, a.environment_id, a.account_id) = (l.tenant_id, l.environment_id, l.account_id)
                WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
                  AND x.reason_code='openItem.issue' AND x.entry_kind='posting'
                ORDER BY a.account_code, l.side`, [...scope, noteId])).rows.map((r) => [r.code, r.side, r.amount]);
        const businessToday = async () => (await w.pool.query('SELECT north_star_internal.business_day($1,$2,$3,now())::text AS day', [...scope, agent_world_js_1.COMPANY])).rows[0].day;
        const summary = (lines) => lines
            .map((l) => [l.amount, l.role])
            .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
        // Drafted while the agreement had its time binding only.
        const early = await w.service('Aster');
        strict_1.default.equal(await w.generate(early.hire.recordId), 'succeeded');
        const [first] = await early.lines();
        await w.activateOptions({ fees: FEES });
        await t.test('a binding whose prices are not published yet: nothing is drafted and the refusal names it; published, one press drafts both', async () => {
            const hire = await w.service('Alder');
            const refused = await w.generate(hire.hire.recordId);
            const drafted = await hire.lines();
            await w.publishFees();
            strict_1.default.deepEqual(drafted, [], 'when one binding cannot be drafted, nothing may be (its charge would be missed without a word)');
            strict_1.default.match(refused, /Nothing was drafted\. The charges under rate plan “agreement-fees” cannot be drafted: no price is published for it yet\./u);
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(summary(await hire.lines()), [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
            ]);
        });
        await t.test('a binding added while the first’s draft is open joins that fee note', async () => {
            strict_1.default.equal(await w.generate(early.hire.recordId), 'succeeded');
            const lines = await early.lines();
            strict_1.default.deepEqual(summary(lines), [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
            ]);
            strict_1.default.deepEqual([...new Set(lines.map((l) => l.note))], [first.note], 'the added binding’s charge must share the open fee note, never a second invoice');
        });
        await t.test('both bindings draft onto one fee note; Issue posts each charge to its own account', async () => {
            // Agreed: ten days ago to three days ago, midnight to midnight.
            const hire = await w.service('Aspen');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const lines = await hire.lines();
            strict_1.default.deepEqual(lines.map((l) => l.amount).sort(), ['210.00', '25.00'], 'one Generate must draft every binding’s charges (a due charge left undrafted without a word)');
            strict_1.default.deepEqual(summary(lines), [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
            ], 'each binding’s line must carry its own binding’s posting role (an invoice line posted to the wrong account)');
            strict_1.default.equal(new Set(lines.map((l) => l.note)).size, 1, 'both bindings’ charges must share one fee note, never two invoices for one agreement');
            // Pressed again: nothing new is drafted.
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(summary(await hire.lines()), summary(lines), 'Generate run again must not bill a period or fee twice');
            const noteId = lines[0].note;
            await w.dateNote(noteId, await businessToday());
            strict_1.default.equal(await w.issue(noteId, '235.00'), 'succeeded');
            strict_1.default.deepEqual(await journal(noteId), [
                ['1100', 'D', '23500'],
                ['4000', 'C', '21000'],
                ['4900', 'C', '2500'],
            ], 'each binding’s charge must post to the account its role names (an invoice line posted to the wrong account)');
            // After the issue, pressed again: still nothing new.
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(summary(await hire.lines()), summary(lines), 'an issued period or fee must never be drafted again');
        });
        await t.test('two people press Generate at once: the presses queue and one fee note carries both charges once', async () => {
            const hire = await w.service('Birch');
            // A third session holds the LAST binding's coverage row, so both
            // presses are under way before either can go on.
            const gate = await w.pool.connect();
            try {
                await gate.query('BEGIN');
                await gate.query(`INSERT INTO platform.billing_service_coverage
                   (tenant_id, environment_id, legal_entity_id, service_entity, service_record, plan_id)
                 VALUES ($1,$2,$3,$4,$5,$6)`, [...scope, agent_world_js_1.COMPANY, role_binding_fixture_js_1.AGREEMENT, hire.hire.recordId, billing_drafts_fixture_js_1.WEEKLY_PLAN]);
                const presses = [
                    w.generate(hire.hire.recordId),
                    w.generate(hire.hire.recordId),
                ];
                for (let tries = 0;; tries++) {
                    const waiting = await w.pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE datname = current_database() AND wait_event_type = 'Lock'`);
                    if (waiting.rows[0].n >= 2)
                        break;
                    strict_1.default.ok(tries < 400, 'both presses must reach the locks');
                    await new Promise((resolve) => setTimeout(resolve, 50));
                }
                await gate.query('ROLLBACK');
                strict_1.default.deepEqual(await Promise.all(presses), ['succeeded', 'succeeded'], 'two presses at once must queue: the second finds the first’s draft');
            }
            finally {
                await gate.query('ROLLBACK');
                gate.release();
            }
            const lines = await hire.lines();
            strict_1.default.deepEqual(summary(lines), [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
            ]);
            strict_1.default.equal(new Set(lines.map((l) => l.note)).size, 1, 'two presses at once must leave one fee note');
        });
        await t.test('the agreement changed after drafting: both bindings re-draft onto the same note, never twice', async () => {
            const hire = await w.service('Elm');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const before = await hire.lines();
            // One agreed day less: six days, not seven.
            await w.updateAgreement(hire.hire.recordId, {
                [role_binding_fixture_js_1.ENDS]: (0, billing_drafts_world_js_1.civil)(-4, true),
            });
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const after = await hire.lines();
            strict_1.default.deepEqual(summary(after), [
                ['180.00', role('revenue')],
                ['25.00', role('other_income')],
            ], 'a re-drafted period or fee must replace its stale line, never bill twice');
            strict_1.default.deepEqual([...new Set(after.map((l) => l.note))], [before[0].note], 'the re-drafted charges must still share one fee note');
        });
        await t.test('a started day bills whole, as the plan states (never rounded down)', async () => {
            // Two days and eighteen hours, ending two and a quarter days on.
            const hire = await w.service('Cedar', undefined, {
                starts: -10,
                ends: -7.25,
            });
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const time = (await hire.lines()).filter((l) => l.role === role('revenue'));
            strict_1.default.deepEqual(time.map((l) => l.amount), ['90.00'], 'a part-used third day bills whole under wholeStarted (a time quantity rounded the wrong way)');
        });
        await t.test('a period not yet agreed bills nothing on either binding and says so; agreed, both bill once', async () => {
            const hire = await w.service('Dogwood', undefined, {
                starts: -3,
                ends: null,
                midnight: true,
            });
            for (const binding of [undefined, 'fees'])
                strict_1.default.equal((await w.readQuote(hire.hire.recordId, binding)).status, 'notDue', `a period with no agreed end must say it is not due (${binding ?? 'time'})`);
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(await hire.lines(), [], 'a period not yet agreed must bill nothing');
            // Agreed: two days, start to end.
            await w.updateAgreement(hire.hire.recordId, {
                [role_binding_fixture_js_1.ENDS]: (0, billing_drafts_world_js_1.civil)(-1, true),
            });
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const lines = await hire.lines();
            strict_1.default.deepEqual(summary(lines), [
                ['25.00', role('other_income')],
                ['60.00', role('revenue')],
            ], 'an agreed period and its fee must bill once each, never twice');
            strict_1.default.equal(new Set(lines.map((l) => l.note)).size, 1, 'agreed later, the charges must still share one fee note');
        });
        await t.test('an open-ended agreement started ten days ago bills its finished week and its fee, once', async () => {
            // Ruled (review L5): an agreed start and no end bills each
            // finished period of the plan's schedule (here seven days).
            const hire = await w.service('Fir', undefined, {
                starts: -10,
                ends: null,
                midnight: true,
            });
            for (const binding of [undefined, 'fees'])
                strict_1.default.equal((await w.readQuote(hire.hire.recordId, binding)).status, 'due');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(summary(await hire.lines()), [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
            ], 'one finished week and the fee, never the running week');
        });
        await t.test('an agreement with no agreed start bills nothing on either binding and says so', async () => {
            const hire = await w.service('Gorse', undefined, {
                starts: null,
                ends: -1,
                midnight: true,
            });
            for (const binding of [undefined, 'fees'])
                await strict_1.default.rejects(w.readQuote(hire.hire.recordId, binding), /no agreed start yet, so there is nothing to bill/u);
            strict_1.default.match(await w.generate(hire.hire.recordId), /Nothing was drafted\..*no agreed start yet, so there is nothing to bill/u);
            strict_1.default.deepEqual(await hire.lines(), []);
        });
        await t.test('the customer changed after both drafted: both charges move to a note for the new customer', async () => {
            const hire = await w.service('Hazel');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const before = await hire.lines();
            const other = (await w.service('Hazel heirs')).customer;
            await w.changeCustomer(hire.hire.recordId, other);
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.deepEqual(await hire.lines(), [], 'the earlier customer’s draft must keep no charge of this agreement');
            const after = await w.linesOf(other);
            strict_1.default.deepEqual(summary(after), [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
            ]);
            const notes = [...new Set(after.map((l) => l.note))];
            strict_1.default.equal(notes.length, 1);
            strict_1.default.notEqual(notes[0], before[0].note);
        });
        await t.test('the shared fee note voided: one press drafts both charges again, once', async () => {
            const hire = await w.service('Ivy');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const noteId = (await hire.lines())[0].note;
            await w.dateNote(noteId, await businessToday());
            strict_1.default.equal(await w.issue(noteId, '235.00'), 'succeeded');
            strict_1.default.equal(await w.voidNote(noteId), 'succeeded');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            strict_1.default.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const again = (await hire.lines()).filter((l) => l.note !== noteId);
            strict_1.default.deepEqual(summary(again), [
                ['210.00', role('revenue')],
                ['25.00', role('other_income')],
            ], 'a voided invoice’s charges must all be drafted again, none missed or doubled');
            strict_1.default.equal(new Set(again.map((l) => l.note)).size, 1);
        });
    });
});
