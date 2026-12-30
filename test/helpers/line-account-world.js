"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.lineAccountInitial = void 0;
exports.lineAccountBench = lineAccountBench;
/**
 * CREDIT-LINE-ACCOUNT-1: a company whose customer bill lets each line choose
 * between two income accounts, 4000 and 4500, with the credit that takes back
 * its lines, with or without sales tax, a supplier whose bills do the same, and
 * projects billed in shares. All of it is design data, drafted as the
 * Builder's forms draft it (`line-account-design.ts`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const line_account_design_js_1 = require("./line-account-design.js");
const staff_credit_lines_js_1 = require("./staff-credit-lines.js");
const staff_held_money_js_1 = require("./staff-held-money.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
__exportStar(require("./line-account-design.js"), exports);
const lineAccountInitial = (kind) => (0, staff_credit_lines_js_1.billInitialWith)({
    bill: kind === 'taxed'
        ? [line_account_design_js_1.sold, (0, line_account_design_js_1.withTax)(staff_held_money_js_1.BILL), line_account_design_js_1.bought, (0, line_account_design_js_1.withTax)(line_account_design_js_1.SUPPLIER_BILL)]
        : [line_account_design_js_1.sold, line_account_design_js_1.bought],
    after: [
        line_account_design_js_1.supplierCredit,
        ...(kind === 'taxed' ? [] : [line_account_design_js_1.projects, line_account_design_js_1.inShares]),
    ],
}, 'lineCredit', 'typedCredit');
exports.lineAccountInitial = lineAccountInitial;
/** Bills with an account on each line, the accounts they go to, and a
 * supplier whose bills and credits do the same on the other side. */
async function lineAccountBench(f, permissions, c) {
    const { b, scope, customer } = c;
    const { pool } = f;
    const grant = (0, staff_planning_session_js_1.planGrant)(f, permissions);
    for (const type of [line_account_design_js_1.SUPPLIER_BILL, line_account_design_js_1.SUPPLIER_CREDIT])
        for (const what of [
            'read',
            'create',
            'action_issue',
            'action_void',
            'lines_read',
            'lines_create',
        ])
            await grant(`northstar.app:permission.${type}_${what}`);
    const account = async (code, kind, label, chosen = false) => {
        await pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
       VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$6)`, [...scope, code, kind, label]);
        if (chosen)
            await pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
         SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
          WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`, [...scope, code]);
    };
    await account('4500', line_account_design_js_1.OTHER_INCOME, 'Hall income');
    await account('2000', 'northstar.ledger:role.payable', 'Payables');
    await account('6000', line_account_design_js_1.EXPENSE, 'Running costs');
    await account('6900', line_account_design_js_1.OTHER_EXPENSE, 'Other costs');
    await account('1500', line_account_design_js_1.FIXED_ASSET, 'Machines');
    const issued = async (type, party, rows) => {
        const id = await b.create(type, { name: 'Mixed', ...b.terms }, { [party]: customer });
        const lines = [];
        for (const [at, [amount, role, code]] of rows.entries())
            lines.push(await c.line(type, id, amount, {}, at + 1, {
                posting_role: role,
                ...(code && { tax_code: code }),
            }));
        await b.issue(type, id);
        return { id, lines };
    };
    return {
        account,
        billed: (...rows) => issued(staff_held_money_js_1.BILL, 'customer', rows),
        supplied: (...rows) => issued(line_account_design_js_1.SUPPLIER_BILL, 'supplier', rows),
        /** What the page says before a typed credit is used on a bill. */
        reviewUse: async (session, source, target, amount) => {
            const path = '/?' +
                new URLSearchParams({
                    surface: `northstar.app:surface.${staff_held_money_js_1.TYPED}_detail`,
                    record: source,
                    [`northstar.app:parameter.${staff_held_money_js_1.TYPED}_get_legal_entity_scope`]: f.company,
                    openBalances: '1',
                });
            const shown = await session.visit(path);
            strict_1.default.equal(shown.status, 200);
            const reviewed = await session.visit(path, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(session.handle),
                operationId: `northstar.app:operation.${staff_held_money_js_1.TYPED_LINE}_create`,
                paymentAction: 'review',
                expectedRevision: String((await b.header(staff_held_money_js_1.TYPED, source)).revision),
                balanceTarget: target,
                balanceAmount: amount,
            }));
            strict_1.default.equal(reviewed.status, 200, reviewed.html.slice(0, 400));
            return reviewed.html;
        },
        /** A draft credit of a supplier's bill, line by line. */
        supplierCredit: async (bill, taken) => {
            const id = await b.create(line_account_design_js_1.SUPPLIER_CREDIT, { name: 'Less', ...b.terms }, { supplier: customer, bill: bill.id });
            for (const [at, [line, amount]] of taken.entries())
                await c.line(line_account_design_js_1.SUPPLIER_CREDIT, id, amount, {
                    [`northstar.app:relation.${line_account_design_js_1.SUPPLIER_CREDIT}_lines_bill_line`]: line,
                }, at + 1);
            return id;
        },
        /** The asset bought by that bill's line, in the register: the program's own
         * registration, and the number a person knows it by. */
        registered: async (bill, principal) => {
            await account('1590', 'northstar.ledger:role.accumulated_depreciation', 'Written off');
            await (0, staff_planning_session_js_1.ownerHolds)(pool, { tenantId: f.realm.tenantId, environmentId: f.realm.environmentId }, {
                permissionId: 'northstar.ledger:permission.assets_configure',
                resourceId: 'northstar.ledger:capability.fixed_assets',
            });
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...scope.slice(0, 2), principal]);
                const { rows } = await client.query(`WITH code AS (SELECT account_code AS c, account_id AS id FROM platform.ledger_accounts
                          WHERE (tenant_id,environment_id,company_id)=($1,$2,$3))
           SELECT platform.fixed_asset_register($3,$4,jsonb_build_object('entityId','example.office:entity.machine',
               'recordId',gen_random_uuid(),'sourceEntryId',x.entry_id,'sourceLineNumber',l.line_number,'residual','0',
               'inService',x.accounting_date::text,'lifeMonths',12,'method','straightLine',
               'accumulatedAccountId',(SELECT id FROM code WHERE c='1590'),'expenseAccountId',(SELECT id FROM code WHERE c='6000'),
               'disposalAccountId',(SELECT id FROM code WHERE c='6900'))) AS made
             FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$5) AND l.role_id=$6`, [...scope, (0, node_crypto_1.randomUUID)(), bill, line_account_design_js_1.FIXED_ASSET]);
                await client.query(`INSERT INTO platform.fixed_asset_numbers(tenant_id,environment_id,company_id,asset_number,asset_id,description,invocation_id)
           SELECT tenant_id,environment_id,company_id,7,asset_id,'Press',gen_random_uuid() FROM platform.fixed_assets
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, scope);
                await client.query('COMMIT');
                return rows[0].made.cost;
            }
            catch (error) {
                await client.query('ROLLBACK');
                throw error;
            }
            finally {
                client.release();
            }
        },
        /** Why the review of a supplier's credit is refused. */
        supplierRefused: async (id, words, what) => {
            const before = await b.ledger();
            await strict_1.default.rejects(b.entry.run({}, (view) => b.operationGateway.prepareIssueConfirmation(view, `northstar.app:operation.${line_account_design_js_1.SUPPLIER_CREDIT}_action_issue`, id, f.company)), words, what);
            strict_1.default.deepEqual(await b.ledger(), before, 'a refusal posted');
        },
    };
}
