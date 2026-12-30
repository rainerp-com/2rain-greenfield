"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.rowsOf = exports.NOT_SHOWN = void 0;
exports.companyQueryWorld = companyQueryWorld;
/**
 * CODE-READ-1 on PostgreSQL: the two trades of `company-query-fixture.ts`, Ana
 * who sees everything and Ben, a technician. Both ask through the runtime's own
 * door, with the policy read live.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const company_query_fixture_js_1 = require("./company-query-fixture.js");
const role_reads_world_js_1 = require("./role-reads-world.js");
exports.NOT_SHOWN = {
    outcome: 'refused',
    reason: 'notShown',
    words: 'This rests on something that is not shown to you.',
};
async function companyQueryWorld(name, ...changes) {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)(name, (0, company_query_fixture_js_1.tradesRelease)(...changes));
    /** Ben holds his role in company A from now on, and nothing in company B. */
    const benInOneCompany = () => w.admin.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [w.tenant, w.environment, w.ben.principal, agent_world_js_1.COMPANY]);
    const queries = (who, work, options = {}) => w.run(who.actor, async (view) => work(await w.world.runtime.companyQueries(view, options)));
    const ask = (who, id, company = agent_world_js_1.COMPANY, answers = {}) => queries(who, (asked) => asked.ask({ plan: asked.of(id), company, answers }));
    return { ...w, benInOneCompany, queries, ask };
}
const rowsOf = (answer, record, value) => {
    strict_1.default.equal(answer.outcome, 'done', JSON.stringify(answer));
    return answer.rows.map(({ titles, values }) => [
        titles[record],
        values[value],
    ]);
};
exports.rowsOf = rowsOf;
