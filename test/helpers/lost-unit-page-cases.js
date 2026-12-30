"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAGE_CASES = void 0;
exports.pages = pages;
/**
 * LOST-UNIT-2: what a person reads on the page who presses at the same moment
 * as somebody else, or whose step is refused. On `LOST_TOLD_STEPS`, where the
 * report and its undo also ask why.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const lost_unit_told_cases_js_1 = require("./lost-unit-told-cases.js");
const lost_unit_pages_js_1 = require("./lost-unit-pages.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const RENTAL = three_in_one_setup_js_1.TYPES.rental;
const LOST_ON = `value:${agent_world_js_1.NS}:field.${RENTAL}_lost_on`;
const WHY = `value:${agent_world_js_1.NS}:field.${RENTAL}_why`;
/** Two people with names, each in a role of their own. */
async function named(w) {
    await w.admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     SELECT DISTINCT ON (m.principal_id) m.tenant_id,m.environment_id,m.principal_id,decode($1,'hex')||decode(md5(m.principal_id::text),'hex'),
            CASE r.role_key WHEN 'local-demo-manager' THEN 'Mona Manager' ELSE 'Bo Buyer' END,'attended handoff','active'
       FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      ORDER BY m.principal_id,r.role_key DESC
     ON CONFLICT (tenant_id,environment_id,principal_id) DO NOTHING`, [(0, node_crypto_1.randomBytes)(16).toString('hex')]);
}
/** Stock of the company is closed through this moment. */
const stockClosed = async (w, through, 
/** So many minutes before it. */
before = 0) => w.admin.query(`UPDATE ${await w.table('inventory_period_lock')} SET ${pg_1.default.escapeIdentifier((0, index_js_1.physicalNameFor)('column', `${agent_world_js_1.NS}:field.inventory_period_lock_closed_through`))}=$2 WHERE legal_entity_id=$1`, [
    w.company,
    through && new Date(Date.parse(through) - before * 60_000).toISOString(),
]);
/** "3 December 2026" of a day. */
const dayWords = (day) => new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
}).format(new Date(day));
async function pages(w, run) {
    await named(w);
    const p = await (0, lost_unit_pages_js_1.lostPages)(w);
    try {
        await run({
            p,
            review: async (rental, action, actor, day = -3) => {
                const asked = await p.ask(RENTAL, rental, action, {}, actor);
                return p.send(RENTAL, rental, {
                    ...asked.form,
                    [WHY]: action === 'report_lost' ? 'Stolen' : 'Found',
                    ...(action === 'report_lost' ? { [LOST_ON]: w.day(day) } : {}),
                }, actor);
            },
            yes: (rental, page, actor) => p.yes(RENTAL, rental, page, actor),
        });
    }
    finally {
        await p.close();
    }
}
/** Neither the words for a missing right, nor those for no reason at all. */
const saysWhy = ({ said }) => strict_1.default.doesNotMatch(said, /Access denied|cannot yet present|refusal code|do the steps one by one|Open the record and choose/u);
exports.PAGE_CASES = [
    {
        name: 'two people report and take back at the same moment: one does it, the other reads who did and when',
        async run(w) {
            const rental = await w.out('Two at once', await w.unit('Loader P1'), 10);
            await pages(w, async ({ review, yes }) => {
                for (const action of ['report_lost', 'undo_report_lost']) {
                    const label = action === 'report_lost' ? 'Report lost' : 'Undo report lost';
                    const [mona, bo] = [
                        await review(rental, action, 'manager'),
                        await review(rental, action, 'buyer'),
                    ];
                    const answers = await Promise.all([
                        yes(rental, mona, 'manager'),
                        yes(rental, bo, 'buyer'),
                    ]);
                    const first = answers.findIndex(({ status }) => status === 200);
                    const second = answers[1 - first];
                    strict_1.default.equal(second.status, 409, second.said);
                    saysWhy(second);
                    strict_1.default.match(second.said, new RegExp(`${['Mona Manager', 'Bo Buyer'][first]} did “${label}” here already, on \\w+ \\d+, \\d{4}`, 'u'));
                    // And who comes later still, on a page left open.
                    const late = first ? await yes(rental, mona, 'manager') : second;
                    strict_1.default.match(late.said, /did “.+” here already/u);
                }
                strict_1.default.equal(await w.state(RENTAL, rental), 'agreed');
            });
        },
    },
    {
        name: 'the two halves of a double click read one answer, and it was done once',
        async run(w) {
            const rental = await w.out('Double', await w.unit('Loader P2'), 10);
            const known = new Set((await w.bills()).map(({ id }) => id));
            await pages(w, async ({ review, yes }) => {
                const page = await review(rental, 'report_lost');
                const both = await Promise.all([yes(rental, page), yes(rental, page)]);
                for (const { status, said } of both) {
                    strict_1.default.equal(status, 200, said);
                    strict_1.default.match(said, /Report lost complete/u);
                }
                strict_1.default.equal((await w.bills(known)).length, 1);
            });
        },
    },
    {
        name: 'any other action: who pressed first is named, a double click reads its answer, and a change between is told',
        async run(w) {
            const unit = await w.unit('Loader P3');
            const other = await w.unit('Loader P4');
            await pages(w, async ({ p }) => {
                // Its page asks for a yes; what that page sends is the press.
                const fresh = async (record, actor) => (await p.ask(three_in_one_setup_js_1.TYPES.unit, record, 'send_to_repair', {}, actor)).form;
                const [a, b] = [
                    await fresh(unit, 'manager'),
                    await fresh(unit, 'buyer'),
                ];
                const answers = await Promise.all([
                    p.send(three_in_one_setup_js_1.TYPES.unit, unit, a, 'manager'),
                    p.send(three_in_one_setup_js_1.TYPES.unit, unit, b, 'buyer'),
                ]);
                const first = answers.findIndex(({ status }) => status === 200);
                const second = answers[1 - first];
                strict_1.default.equal(second.status, 409, second.said);
                strict_1.default.match(second.said, new RegExp(`${['Mona Manager', 'Bo Buyer'][first]} did “Send to repair” here already`, 'u'));
                saysWhy(second);
                // The same form twice at once.
                const twice = await fresh(other, 'manager');
                for (const { status, said } of await Promise.all([
                    p.send(three_in_one_setup_js_1.TYPES.unit, other, twice),
                    p.send(three_in_one_setup_js_1.TYPES.unit, other, twice),
                ]))
                    strict_1.default.equal(status, 200, said);
                // Something else was done to it since.
                const third = await w.unit('Loader P5');
                const stale = await fresh(third, 'buyer');
                await w.world.invoke(`${three_in_one_setup_js_1.TYPES.unit}_update`, {
                    recordId: third,
                    expectedRevision: await w.revision(three_in_one_setup_js_1.TYPES.unit, third),
                    patch: { [`${agent_world_js_1.NS}:field.${three_in_one_setup_js_1.TYPES.unit}_name`]: 'Loader P5 red' },
                });
                const told = await p.send(three_in_one_setup_js_1.TYPES.unit, third, stale, 'buyer');
                strict_1.default.equal(told.status, 409, told.said);
                strict_1.default.match(told.said, /Mona Manager changed this record on .+, after you opened it\. Your own press did nothing\./u);
            });
        },
    },
    {
        name: 'stock that is closed for the day is named as the reason, for the report and for its undo; nothing is done',
        async run(w) {
            const rental = await w.out('Closed', await w.unit('Loader P6'), 10);
            await pages(w, async ({ review, yes }) => {
                const before = await w.stock();
                // LOST-SAYS-1: through the end of tomorrow, as the company counts it.
                await stockClosed(w, await w.instant(`${w.day(2)}T00:00`), 1);
                const refused = await review(rental, 'report_lost');
                await stockClosed(w, null);
                strict_1.default.equal(refused.status, 422);
                saysWhy(refused);
                const closed = `Stock is closed through ${dayWords(w.day(1))}, and this would move goods`;
                strict_1.default.ok(refused.said.includes(closed), refused.said);
                strict_1.default.doesNotMatch(refused.said, /UTC/u);
                strict_1.default.deepEqual(await w.stock(), before);
                const done = await yes(rental, await review(rental, 'report_lost'));
                strict_1.default.equal(done.status, 200, done.said);
                const lost = await w.stock();
                // LOST-SAYS-1: through the end of tomorrow, as the company counts it.
                await stockClosed(w, await w.instant(`${w.day(2)}T00:00`), 1);
                const undo = await review(rental, 'undo_report_lost');
                await stockClosed(w, null);
                strict_1.default.equal(undo.status, 422);
                saysWhy(undo);
                strict_1.default.ok(undo.said.includes(closed), undo.said);
                strict_1.default.deepEqual(await w.stock(), lost);
            });
        },
    },
    {
        name: 'who may not see costs reads that costs are the reason and which role can confirm, and no figure; so of any missing right',
        async run(w) {
            const rental = await w.out('Rights', await w.unit('Loader P7'), 10);
            const role = /Somebody with the role “Local Demo Full Release”(?: or “Owner”)? can do/u;
            const costs = /you may not see costs, so you cannot confirm this\./u;
            await pages(w, async ({ review, yes }) => {
                const told = async (right, action, words) => (0, lost_unit_told_cases_js_1.managerWithout)(w, right, async () => {
                    const page = await review(rental, action);
                    strict_1.default.equal(page.status, 422, page.said);
                    saysWhy(page);
                    strict_1.default.match(page.said, words);
                    strict_1.default.match(page.said, role);
                    strict_1.default.doesNotMatch(page.said, /“Local Demo Manager”/u);
                    // Of what the goods cost, nothing.
                    if (words === costs)
                        strict_1.default.doesNotMatch(page.said, /9,?400/u);
                });
                await told('goods_receipt_line_read', 'report_lost', costs);
                await told('custom_customer_invoices_action_issue', 'report_lost', /You can't use Issue on/u);
                const done = await yes(rental, await review(rental, 'report_lost'));
                strict_1.default.equal(done.status, 200, done.said);
                await told('goods_receipt_line_read', 'undo_report_lost', costs);
                await told('custom_customer_invoices_action_void', 'undo_report_lost', /You can't use “Void” on customer invoices, which is a part of this/u);
                await told('custom_rental_orders_lines_stock_return_put_back', 'undo_report_lost', /You can't use “.+”.*, which is a part of this/u);
                strict_1.default.equal(await w.state(RENTAL, rental), 'lost');
            });
        },
    },
    {
        name: 'two people issue one invoice at the same moment: it is issued once, and the other reads by whom',
        async run(w) {
            const { recordId: bill } = await w.world.create(three_in_one_setup_js_1.TYPES.invoice, { name: 'By hand', currency: 'CAD', document_date: w.day(0) }, { customer: w.make.customer });
            await w.world.create(`${three_in_one_setup_js_1.TYPES.invoice}_lines`, { line_number: '1', amount: '25' }, { parent: bill });
            await pages(w, async ({ p }) => {
                const review = (actor) => p.ask(three_in_one_setup_js_1.TYPES.invoice, bill, 'issue', {}, actor);
                const [mona, bo] = [await review('manager'), await review('buyer')];
                const answers = await Promise.all([
                    p.yes(three_in_one_setup_js_1.TYPES.invoice, bill, mona, 'manager'),
                    p.yes(three_in_one_setup_js_1.TYPES.invoice, bill, bo, 'buyer'),
                ]);
                const first = answers.findIndex(({ status }) => status === 200);
                const second = answers[1 - first];
                strict_1.default.notEqual(second.status, 200, second.said);
                saysWhy(second);
                strict_1.default.match(second.said, new RegExp(`${['Mona Manager', 'Bo Buyer'][first]} did “Issue” here already`, 'u'));
            });
        },
    },
    {
        name: 'the record’s history tells the loss and its undo: day, reason, who, and the numbers of what was made, each to who may read it',
        async run(w) {
            const rental = await w.out('History', await w.unit('Loader P9'), 10);
            const known = new Set((await w.bills()).map(({ id }) => id));
            await pages(w, async ({ p, review, yes }) => {
                const day = new Intl.DateTimeFormat('en', {
                    dateStyle: 'medium',
                    timeZone: 'UTC',
                }).format(new Date(w.day(-3)));
                const rows = async () => [
                    ...(await p.send(RENTAL, rental)).html.matchAll(/<tr role="row" data-known-row="[^"]*">([\s\S]*?)<\/tr>/gu),
                ]
                    .map(([, row]) => (0, lost_unit_pages_js_1.pageWords)(row).trim())
                    .filter((row) => row.includes('Done with it'));
                await yes(rental, await review(rental, 'report_lost'));
                const [bill] = await w.bills(known);
                const reported = new RegExp(`Mona Manager Report lost[.] Lost on: ${day}[.] Why: Stolen[.] Done with it: [^.]*Loader P9; [^.]*slip: [^;]+; Customer invoices: ${bill.number}[.]`, 'u');
                const first = await rows();
                strict_1.default.equal(first.length, 1, first.join('\n'));
                strict_1.default.match(first[0], reported);
                await yes(rental, await review(rental, 'undo_report_lost', 'buyer'), 'buyer');
                const both = await rows();
                strict_1.default.equal(both.length, 2, both.join('\n'));
                strict_1.default.match(both[0], new RegExp(`Bo Buyer Undo report lost[.] Lost on: ${day}[.] Why: Found[.] Done with it: [^.]*return: [^;]+; Customer invoices: ${bill.number}; [^.]*Loader P9[.]`, 'u'));
                strict_1.default.match(both[1], reported);
                // Who may not read invoices reads that there is one, and no number.
                await (0, lost_unit_told_cases_js_1.managerWithout)(w, 'custom_customer_invoices_read', async () => {
                    const told = (await rows()).join(' ');
                    strict_1.default.match(told, /Customer invoices: a record you cannot open/u);
                    strict_1.default.ok(!told.includes(bill.number), told);
                });
            });
        },
    },
    {
        name: 'who pressed first, and which roles may, is told to nobody without the right to the record or to the press',
        async run(w) {
            const unit = await w.unit('Loader P10');
            const asked = () => w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => ({
                since: await w.world.runtime.pressTold.changedSince(view, w.company, { entityId: `${agent_world_js_1.NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`, recordId: unit }, `${agent_world_js_1.NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_write_off`, 1),
                roles: await w.world.runtime.pressTold.rolesFor(view, w.company, [
                    `${agent_world_js_1.NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_write_off`,
                ]),
            }));
            await w.world.invoke(`${three_in_one_setup_js_1.TYPES.unit}_action_write_off`, {
                recordId: unit,
                expectedRevision: await w.revision(three_in_one_setup_js_1.TYPES.unit, unit),
            });
            const told = await asked();
            strict_1.default.equal(told.since?.same, true);
            strict_1.default.ok(told.roles.length > 0);
            await (0, lost_unit_told_cases_js_1.managerWithout)(w, `${three_in_one_setup_js_1.TYPES.unit}_read`, async () => {
                strict_1.default.equal((await asked()).since, null);
            });
            await (0, lost_unit_told_cases_js_1.managerWithout)(w, `${three_in_one_setup_js_1.TYPES.unit}_action_write_off`, async () => {
                strict_1.default.deepEqual((await asked()).roles, []);
            });
        },
    },
];
