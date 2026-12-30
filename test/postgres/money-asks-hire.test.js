"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-366 (estimate 150 s)
/**
 * MONEY-ASKS-1 on PostgreSQL, in a company that does not say what its held
 * money is: nothing is refused. The review shows what is held beside what the
 * record bills, and a hold above it is written down with both figures.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const money_asks_world_js_1 = require("../helpers/money-asks-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
(0, node_test_1.default)('held money above the price, where the design does not forbid it', { timeout: 600_000 }, () => (0, money_asks_world_js_1.withMoneyWorld)('money-asks-hire', async (w) => {
    const written = async (id) => (await w.pool.query(`SELECT i.metadata#>>'{heldAboveWorth,value}' AS said FROM platform.trust_business_change_documents d
               JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
              WHERE d.record_id=$1 AND d.invocation_outcome='SUCCEEDED' ORDER BY d.revision DESC LIMIT 1`, [id])).rows[0].said;
    // A security for something that comes back.
    const hire = await w.priced(money_asks_design_js_1.JOB, 'Party', [['Tent, fixed', '300.00']]);
    const security = await w.hold(await w.receive('500'), hire.id, '500');
    strict_1.default.match(security.summary, /comes to CAD 300\.00\. With this CAD 500\.00 is held for it, CAD 200\.00 more than it bills\. If that is not meant, change the amount first\./u);
    strict_1.default.equal(await w.booked('other_current_liability'), -500);
    const bill = await w.billAndIssue(money_asks_design_js_1.JOB, hire.id);
    strict_1.default.deepEqual(await w.amounts(bill), ['300.00']);
    // A repair that hands nothing over: 300.00 for a unit lent by hand.
    const repair = await w.priced(money_asks_design_js_1.JOB, 'Repair', [['Repair', '150.00']]);
    const lent = await w.hold(await w.receive('300'), repair.id, '300');
    const both = /comes to CAD 150\.00\. With this CAD 300\.00 is held for it, CAD 150\.00 more than it bills\./u;
    strict_1.default.match(lent.summary, both, 'the person does not see both figures');
    strict_1.default.match((await written(lent.id)) ?? '', both, 'nothing was written down');
    // And its page says so afterwards, with figures only for whoever may
    // read the prices.
    const page = () => w.page(money_asks_design_js_1.HELD, lent.id);
    strict_1.default.match(await page(), /When this was held: What that record bills/u);
    strict_1.default.match(await page(), both);
    await w.without(`${proof_names_js_1.N}permission.${money_asks_design_js_1.EXTRA}_read`, async () => {
        const told = await page();
        strict_1.default.match(told, /More was held for that record than it billed\./u);
        strict_1.default.doesNotMatch(told, /150\.00/u, 'a hidden price was told');
    });
    // Within the price nothing is said to be too much, and nothing written.
    const job = await w.priced(money_asks_design_js_1.JOB, 'Gate', [['Gate', '1000.00']]);
    const some = await w.hold(await w.receive('400'), job.id, '400');
    strict_1.default.match(some.summary, /comes to CAD 1,000\.00\. With this CAD 400\.00 is held for it\./u);
    strict_1.default.equal(await written(some.id), null);
    strict_1.default.doesNotMatch(await w.page(money_asks_design_js_1.HELD, some.id), /Held above the price/u);
    const more = await w.hold(await w.receive('700'), job.id, '700');
    strict_1.default.match(more.summary, /CAD 400\.00 is held for it already\. With this CAD 1,100\.00 is held for it, CAD 100\.00 more than it bills\./u);
}, money_asks_design_js_1.HIRE_STEPS));
