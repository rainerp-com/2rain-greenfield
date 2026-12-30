"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.formWith = formWith;
exports.withBillControl = withBillControl;
/**
 * BILL-CONTROL-1: the company of `bill-control-designs.ts` with its books, its
 * pages as the manager meets them, and staff who hold the roles that approve.
 *
 * Disclosed fixture setup: staff accounts and sessions are rows; people get
 * their roles by the owner's signed decision (as approve-by-amount-world.ts).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_control_designs_js_1 = require("./bill-control-designs.js");
const monthly_books_world_js_1 = require("./monthly-books-world.js");
const staff_role_assignment_js_1 = require("./staff-role-assignment.js");
/** The fields of the page's form that has this text in it. */
function formWith(html, marker) {
    const form = [...html.matchAll(/<form[^>]*>[\s\S]*?<\/form>/gu)]
        .map(([text]) => text)
        .find((text) => text.includes(marker));
    strict_1.default.ok(form, `no form with ${marker}`);
    return Object.fromEntries([...form.matchAll(/<input[^>]*>/gu)].flatMap(([tag]) => {
        const name = / name="([^"]*)"/u.exec(tag)?.[1];
        return name && !/type="checkbox"/u.test(tag)
            ? [[name, / value="([^"]*)"/u.exec(tag)?.[1] ?? '']]
            : [];
    }));
}
async function withBillControl(slug, run, chain = [...(0, bill_control_designs_js_1.billControl)(), (0, monthly_books_world_js_1.ticksToPay)()], 
/** One more person, with a role of the company's own. */
also) {
    await (0, monthly_books_world_js_1.withMonthlyBooks)(slug, chain, async (books) => {
        const url = new URL(books.world.databaseUrl);
        const connection = {
            host: url.hostname,
            port: Number(url.port),
            user: decodeURIComponent(url.username),
            database: url.pathname.slice(1),
        };
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 6,
            user: 'north_star_runtime',
        });
        try {
            const scope = {
                tenantId: books.tenantId,
                environmentId: books.environmentId,
            };
            await (0, staff_role_assignment_js_1.withStaffOwner)(books.pool, connection, scope, async ({ erpHandle, account, give }) => {
                const views = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool);
                const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, []);
                const ownerEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(runtimePool, () => ({
                    ...scope,
                    digest: (0, staff_protocol_js_1.digest)(erpHandle),
                    foreground: true,
                })), views, policy);
                const person = async (name, role) => {
                    const principalId = await account(name);
                    await give(principalId, role);
                    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                        ...scope,
                        principalId,
                    })), views, policy);
                    return (work) => entry.run({}, work);
                };
                await run(await worldOf(books, {
                    owner: (work) => ownerEntry.run({}, work),
                    cho: await person('Cho Checker', 'Checker'),
                    hana: await person('Hana Head', 'Head'),
                    ...(also && { also: await person(also.name, also.role) }),
                }));
            });
        }
        finally {
            await runtimePool.end();
        }
    });
}
async function worldOf(w, people) {
    const made = async (local, input) => {
        const done = await w.world.invoke(local, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const own = (local) => (0, bill_control_designs_js_1.field)(`custom_office_bill_${local}`);
    const agreement = async (name, price, came, company = agent_world_js_1.COMPANY, currency = 'CAD', unit) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await made('custom_loom_agreement_create', {
            recordId,
            legalEntityId: company,
            relations: {},
            values: {
                [(0, bill_control_designs_js_1.field)('custom_loom_agreement_name')]: name,
                [(0, bill_control_designs_js_1.field)('custom_loom_agreement_currency')]: currency,
                [(0, bill_control_designs_js_1.field)('custom_loom_agreement_agreed_price')]: price,
                [(0, bill_control_designs_js_1.field)('custom_loom_agreement_came')]: came,
                ...(unit !== undefined && {
                    [(0, bill_control_designs_js_1.field)('custom_loom_agreement_counted_in')]: unit,
                }),
            },
        });
        return recordId;
    };
    const addLine = (bill, at, line, company = agent_world_js_1.COMPANY) => made('custom_office_bill_lines_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: company,
        values: {
            [own('lines_line_number')]: String(at),
            [own('lines_item')]: line.item ?? 'Thread',
            [own('lines_amount')]: line.amount,
            [own('lines_unit_price')]: line.price ?? null,
            [own('lines_quantity')]: line.quantity ?? null,
            ...(line.unit !== undefined && {
                [own('lines_counted_in')]: line.unit,
            }),
        },
        relations: {
            [(0, bill_control_designs_js_1.relation)('custom_office_bill_lines_parent')]: bill,
            ...(line.agreement && {
                [(0, bill_control_designs_js_1.relation)('custom_office_bill_lines_agreement')]: line.agreement,
            }),
        },
    });
    const draft = async ({ name, supplier, company, currency, lines, }) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await made('custom_office_bill_create', {
            recordId,
            legalEntityId: company ?? agent_world_js_1.COMPANY,
            values: {
                [own('name')]: name,
                [own('currency')]: currency ?? 'CAD',
                [own('document_date')]: (0, monthly_books_world_js_1.today)(),
            },
            relations: { [(0, bill_control_designs_js_1.relation)('custom_office_bill_supplier')]: supplier },
        });
        for (const [at, line] of lines.entries())
            await addLine(recordId, at + 1, line, company);
        return recordId;
    };
    const page = (bill, company = agent_world_js_1.COMPANY) => w.recordUrl('custom_office_bill', bill, {}, company);
    /** Issue, pressed on the bill's own page. */
    const pressIssue = async (bill, company) => {
        const at = page(bill, company);
        const open = await w.visit(at);
        return w.visit(at, formWith(open.html, 'custom_office_bill_action_issue'));
    };
    /** The yes on the page that shows what Issue does, or asks. */
    const go = (bill, on, marker, company) => w.visit(page(bill, company), formWith(on.html, marker));
    const askFor = async (bill, company) => go(bill, await pressIssue(bill, company), 'askApproval', company);
    const confirm = (bill, on, company) => go(bill, on, 'confirmationGrant', company);
    const list = (who) => who((view) => w.app.runtime.recordApprovals.worklist(view));
    const waiting = async (who, bill) => (await list(who)).filter((one) => one.recordId === bill && one.status === 'PENDING');
    const decide = async (who, bill, reason = 'Agreed by phone with the supplier', decision = 'APPROVED') => {
        const [request] = await waiting(who, bill);
        strict_1.default.ok(request, 'nothing waits for this person');
        return who((view) => w.app.runtime.recordApprovals.decide(view, request.approvalId, decision, reason));
    };
    const stateOf = async (bill) => {
        const found = (await w.documents(bill_control_designs_js_1.BILL)).find((one) => one.id === bill);
        return `${found?.balance ?? 'none'} ${found?.state ?? 'gone'}`;
    };
    /** A page, or a press of its form, as this person meets it. */
    const visitAs = async (who, at, body) => {
        const url = at.slice(at.indexOf('/?'));
        const gateways = w.app.runtime;
        const answer = await who((view) => body
            ? (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, body, gateways)
            : (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways));
        return {
            status: answer.statusCode,
            html: /<main[\s\S]*<\/main>/u.exec(answer.html)?.[0] ?? answer.html,
            file: 'download' in answer ? String(answer.download?.body) : undefined,
        };
    };
    return {
        ...w,
        visitAs,
        people,
        agreement,
        addLine,
        draft,
        page,
        pressIssue,
        askFor,
        go,
        confirm,
        list,
        waiting,
        decide,
        stateOf,
    };
}
