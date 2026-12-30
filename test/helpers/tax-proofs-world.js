"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CUSTOMER_TYPE = void 0;
exports.taxProofs = taxProofs;
const agent_world_js_1 = require("../agent/agent-world.js");
const sales_tax_world_js_1 = require("./sales-tax-world.js");
exports.CUSTOMER_TYPE = 'northstar.app:entity.party';
const headers = { cookie: 'northstar-demo-actor=manager' };
function taxProofs({ app }) {
    const { taxSettings } = app.runtime;
    const change = (action, proposal, company, between) => app.runtime.entry.run({ headers }, async (view) => {
        const reviewed = await taxSettings.review(view, action, { companyId: company, ...proposal }, company);
        await between?.();
        return taxSettings.confirm(view, reviewed, company);
    });
    /** One proof; `until` is the first day that no longer counts. */
    const enter = async (customerId, { tax = sales_tax_world_js_1.TAX_B, proof = 'Paper 4471', from = '2020-01-01', until, company = agent_world_js_1.COMPANY, type = exports.CUSTOMER_TYPE, } = {}) => String((await change('putProof', {
        customerEntityId: type,
        customerId,
        componentId: tax,
        proof,
        effectiveFrom: from,
        ...(until && { effectiveTo: until }),
    }, company)).proofId);
    const end = (proofId, until, company = agent_world_js_1.COMPANY) => change('endProof', { proofId, effectiveTo: until }, company);
    const read = (customers = null) => app.runtime.entry.run({ headers }, (view) => taxSettings.readProofs(view, agent_world_js_1.COMPANY, customers));
    return { change, enter, end, read };
}
