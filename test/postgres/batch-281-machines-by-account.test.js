"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-808 (estimate 60 s)
/**
 * BATCH-281: ASSET-LINES-1 where it meets BILL-ACCOUNT-1. Each machine of a
 * bill is a journal line of its own, on the account its line says. The two
 * pieces state the plan of a posting in one chain: were the later text to
 * replace the earlier one, two machines would be one line again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const said_account_world_js_1 = require("../helpers/said-account-world.js");
const FIXED_ASSET = 'northstar.ledger:role.fixed_asset';
const machine = (amount, account) => ({
    amount,
    account,
    role: FIXED_ASSET,
});
(0, node_test_1.default)('BATCH-281: two machines on one bill, by their lines and by their accounts', { timeout: 600_000 }, async (t) => {
    await (0, said_account_world_js_1.saidAccountWorld)('machines-by-account', async (w) => {
        const company = async () => {
            const owner = await w.company();
            await w.account(owner, '1500', 'fixed_asset', 'Machines');
            await w.account(owner, '1510', 'fixed_asset', 'Vehicles');
            return owner;
        };
        /** The journal lines of a paper: account, side and cents. */
        const legs = async (record, reason = 'openItem.issue') => (await w.pool.query(`SELECT a.account_code||' '||l.side||' '||l.amount AS leg FROM platform.ledger_entries x
                 JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                WHERE x.record_id=$1 AND x.reason_code=$2 ORDER BY 1`, [record, reason])).rows.map(({ leg }) => leg);
        await t.test('14,400.00 on 1500, 14,400.00 on 1510 and 120.00 on 6050: four lines, and 0.00 after the void', async () => {
            const owner = await company();
            const bill = await w.bill(owner, '2025-01-10', [
                machine('14400', '1500'),
                machine('14400', '1510'),
                { amount: '120', account: '6050' },
            ]);
            await w.ok(bill.issue('28920'));
            strict_1.default.deepEqual(await legs(bill.recordId), [
                '1500 D 1440000',
                '1510 D 1440000',
                '2000 C 2892000',
                '6050 D 12000',
            ]);
            await w.ok(bill.void());
            strict_1.default.deepEqual(await w.byAccount(owner), {});
            strict_1.default.equal((await legs(bill.recordId, 'openItem.void')).length, 4);
        });
        await t.test('two machines on one account and a third on another stay three lines', async () => {
            const owner = await company();
            const bill = await w.bill(owner, '2025-01-10', [
                machine('14400', '1500'),
                machine('14400', '1500'),
                machine('300.1', '1510'),
            ]);
            await w.ok(bill.issue('29100.1'));
            strict_1.default.deepEqual(await legs(bill.recordId), [
                '1500 D 1440000',
                '1500 D 1440000',
                '1510 D 30010',
                '2000 C 2910010',
            ], 'two machines on one bill became one journal line');
        });
    }, 'machines');
});
