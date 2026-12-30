"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** CODE-READ-1: a company's own query is worked out for a person who asks, and
 * for nobody and nothing else. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const company_query_read_js_1 = require("../../packages/postgres-provider/src/company-query-read.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SCOPE = { tenantId: id(1), environmentId: id(2), principalId: id(3) };
const context = (more = {}) => new request_context_js_2.AuthenticatedRequestEntryAdapter((() => Promise.resolve({ ...SCOPE, ...more }))).enter({});
const no = () => Promise.resolve(false);
(0, node_test_1.default)('a person who asks is answered', async () => {
    strict_1.default.equal(await (0, company_query_read_js_1.whoMayAsk)(await context(), no, true), null);
});
(0, node_test_1.default)('where the composition does not say that company code may run, nobody is', async () => {
    strict_1.default.equal(await (0, company_query_read_js_1.whoMayAsk)(await context(), no, false), 'notHere');
});
(0, node_test_1.default)('an AI employee, scheduled work and an automation are not', async () => {
    const agent = await context({
        agent: {
            issuanceId: id(4),
            humanId: id(5),
            companyId: id(6),
            approvingHumanId: null,
        },
    });
    const scheduled = await context({
        standing: {
            authorityId: id(4),
            holderId: id(5),
            companyId: id(6),
            work: `occurrence:${id(8)}:2026-06-30`,
            leaseToken: id(7),
            executor: 'robot',
        },
    });
    strict_1.default.deepEqual([
        await (0, company_query_read_js_1.whoMayAsk)(agent, no, true),
        await (0, company_query_read_js_1.whoMayAsk)(scheduled, no, true),
        await (0, company_query_read_js_1.whoMayAsk)(await context(), () => Promise.resolve(true), true),
    ], ['notAPerson', 'notAPerson', 'notAPerson'], 'somebody who is no person was answered');
});
(0, node_test_1.default)('on the signed-in server nobody is, until a process without logins runs the code', async () => {
    const pool = {
        query: () => Promise.resolve({ rows: [{ principal: SCOPE.principalId }] }),
    };
    const staff = await (0, request_context_js_1.staffRequestEntry)(pool, () => ({
        tenantId: SCOPE.tenantId,
        environmentId: SCOPE.environmentId,
        digest: Buffer.alloc(32),
        foreground: true,
    })).enter({});
    strict_1.default.equal(await (0, company_query_read_js_1.whoMayAsk)(staff, no, true), 'notHere', 'a company’s code ran beside the logins of the signed-in server');
});
(0, node_test_1.default)('a run of a workflow is answered, and nobody else passes as one', async () => {
    const yes = () => Promise.resolve(true);
    strict_1.default.equal(await (0, company_query_read_js_1.whoMayAsk)(await context(), yes, true, true), null);
    // A person, an AI employee and a composition that says no: as before.
    strict_1.default.equal(await (0, company_query_read_js_1.whoMayAsk)(await context(), no, true, true), 'notAPerson', 'somebody passed as a run');
    const agent = await context({
        agent: {
            issuanceId: id(4),
            humanId: id(5),
            companyId: id(6),
            approvingHumanId: null,
        },
    });
    strict_1.default.equal(await (0, company_query_read_js_1.whoMayAsk)(agent, yes, true, true), 'notAPerson', 'somebody who is no person was answered');
    strict_1.default.equal(await (0, company_query_read_js_1.whoMayAsk)(await context(), yes, false, true), 'notHere');
});
