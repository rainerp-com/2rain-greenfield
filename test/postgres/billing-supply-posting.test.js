"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-405 (estimate 174 s)
/**
 * BILLING-SUPPLY-SEAM on PostgreSQL, a posting fee note with a line role
 * field: Generate drafts the rent (time) as revenue and the damage waiver as
 * other income, and the issue's ledger entry credits each role its own
 * component. A draft line whose stored role differs from what the current
 * plan supplies is stale: the next Generate re-drafts it (design read
 * amendment 2a). Each assertion message names the silent harm its removal
 * would let through (rule 8; test/evidence/BILLING-SUPPLY-SEAM.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const role = (name) => `northstar.ledger:role.${name}`;
(0, node_test_1.default)('BILLING-SUPPLY-SEAM: a posting billing draft books each component to its own role', { timeout: 1_800_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('billing-supply-posting', {
        posting: true,
        waiver: true,
        lines: [
            { componentId: 'time', roleId: role('revenue') },
            { componentId: billing_drafts_fixture_js_1.WAIVER, roleId: role('revenue') },
        ],
    }, { daily: '30', waiver_rate: '10' }, async (w) => {
        const scope = [w.tenant, w.environment];
        // The company's books (open-item-posting's setup).
        await w.pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, agent_world_js_1.COMPANY, '2000-01-01']);
        await w.pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [...scope, agent_world_js_1.COMPANY]);
        for (const [code, kind] of [
            ['1100', 'receivable'],
            ['1050', 'undeposited_funds'],
            ['4000', 'revenue'],
            ['4100', 'other_income'],
        ])
            await w.pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, agent_world_js_1.COMPANY, code, role(kind)]);
        const journal = async (recordId) => (await w.pool.query(`SELECT l.role_id AS role, l.side, l.amount::text AS amount
                 FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
                  AND x.reason_code='openItem.issue' AND x.entry_kind='posting'
                ORDER BY l.role_id, l.side`, [...scope, recordId])).rows.map((r) => [r.role, r.side, r.amount]);
        const expected = [
            [role('other_income'), 'C', '2100'],
            [role('receivable'), 'D', '23100'],
            [role('revenue'), 'C', '21000'],
        ];
        await t.test('a draft line whose stored role differs from the plan is re-drafted by the next Generate', async () => {
            const s = await w.service('Restated Hire');
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            const before = await s.lines();
            const waiver = before.find((l) => l.amount === '21.00');
            strict_1.default.deepEqual(before.map((l) => [l.amount, l.role]), [
                ['21.00', role('revenue')],
                ['210.00', role('revenue')],
            ]);
            // Activate the corrected release over the same database and rate publication.
            await w.activateLines([
                { componentId: 'time', roleId: role('revenue') },
                { componentId: billing_drafts_fixture_js_1.WAIVER, roleId: role('other_income') },
            ]);
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            const after = await s.lines();
            strict_1.default.deepEqual(after.map((l) => [l.note, l.amount, l.role]), [
                [waiver.note, '21.00', role('other_income')],
                [waiver.note, '210.00', role('revenue')],
            ], 'a line whose stored role no longer matches the plan must be re-drafted (one draft carrying a component under two roles)');
            strict_1.default.notEqual(after.find((l) => l.amount === '21.00').lineId, waiver.lineId, 'the stale line must be withdrawn, never kept');
            await w.dateNote(waiver.note);
            strict_1.default.equal(await w.issue(waiver.note, '231'), 'succeeded');
            strict_1.default.deepEqual(await journal(waiver.note), expected, 'the re-drafted waiver must post to other income (damage booked as rent)');
        });
        await t.test('rent and the waiver are drafted under their own roles and posted to them', async () => {
            const s = await w.service('Waiver Hire');
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            const lines = await s.lines();
            strict_1.default.deepEqual(lines.map((l) => [l.amount, l.role]), [
                ['21.00', role('other_income')],
                ['210.00', role('revenue')],
            ], 'each component must carry its own declared role (damage booked as rent)');
            await w.dateNote(lines[0].note);
            strict_1.default.equal(await w.issue(lines[0].note, '231'), 'succeeded');
            strict_1.default.deepEqual(await journal(lines[0].note), expected, 'the issue must credit revenue 210.00 and other income 21.00, never 231.00 to one role (damage booked as rent)');
        });
    });
});
