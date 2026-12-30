"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-709 (estimate 225 s)
/**
 * COST-FOLLOW-1 on PostgreSQL: a step adds a line to a record, with an amount
 * from what an item costs and one from what a customer agreed to pay. Whoever
 * may not read those reads neither the amounts nor a total of them, wherever
 * the line is shown; and closing the record writes them right all the same.
 *
 * Kilns and firings are made up for this test and stand in no runtime code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const added_line_costs_fixture_js_1 = require("../helpers/added-line-costs-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const N = 'northstar.app:';
const NO_COSTS = [`${part_for_record_designs_js_1.ARRIVAL}_read`];
const NO_PRICES = ['price_list_read'];
/** The cost 41.37 and the agreed 88.25, and each with a line of 10.00. */
const WORTH_SAID = /41\.37|51\.37/u;
const RATE_SAID = /88\.25|98\.25/u;
(0, node_test_1.default)('an amount a step adds to a line stays with who may read what it came from', async (t) => {
    const release = (0, added_line_costs_fixture_js_1.kilnRelease)();
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('added-line-costs', release);
    const { ana, ben } = w;
    const give = await (0, item_cost_people_js_1.rolesOf)(w.admin, { tenantId: w.tenant, environmentId: w.environment }, ben.principal);
    const shared = async (type, values) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await w.invokeAs(ana, `${type}_create`, {
            recordId,
            values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                key.includes(':') ? key : (0, added_line_costs_fixture_js_1.field)(`${type}_${key}`),
                value,
            ])),
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
    };
    const item = await shared('item', {
        sku: 'KLN-7',
        name: 'Kiln 7',
        standard_cost_cad: '41.37',
        base_unit: 'EA',
        description: 'Test kiln',
    });
    const keeper = await shared('party', {
        number: 'K-1',
        name: 'Keeper One',
        [added_line_costs_fixture_js_1.OWN_RATE]: '88.25',
    });
    /** Minutes from now, as a clock on the company's wall says it. */
    const wall = (minutes) => new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Edmonton',
        dateStyle: 'short',
        timeStyle: 'short',
    })
        .format(new Date(Date.now() + minutes * 60_000))
        .replace(' ', 'T');
    /** FIXTURE: a kiln is taken in use only inside its time, which begins ahead. */
    let ahead = 0;
    const later = (minutes) => w.admin.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE
         SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() + interval '${String((ahead += minutes))} minutes' $$`);
    const booked = async (name) => {
        const firing = await w.made(added_line_costs_fixture_js_1.FIRING, { name, currency: 'CAD' });
        const kiln = await w.made(added_line_costs_fixture_js_1.KILN, { name: `${name} kiln` }, { item, keeper });
        const press = async (verb, args) => (await w.act(ana, added_line_costs_fixture_js_1.FIRING, `kiln_${verb}`, firing, { arguments: args }))
            .capabilityResult;
        const held = await press('hold', {
            resourceId: kiln,
            quantity: '1',
            interval: { kind: 'time', start: wall(ahead + 5), end: wall(1500) },
        });
        const confirmed = await press('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        // In use from now on: only then a step asks which one it is.
        await later(10);
        await press('start', {
            bookingId: confirmed.bookingId,
            bookingRevision: confirmed.revision,
            reason: null,
        });
        return firing;
    };
    /** Reads what "Close" would do and says yes to it, as this person. */
    const close = async (who, firing) => {
        const operationId = `${N}operation.${added_line_costs_fixture_js_1.FIRING}_action_close`;
        const { runtime } = w.world;
        const review = await w.run(who.actor, (view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), operationId, firing, agent_world_js_1.COMPANY));
        strict_1.default.ok(review.grant, JSON.stringify(review));
        const done = await w.run(who.actor, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: review.grant ?? null,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return { review, done };
    };
    /** The line the step added, which says the name of the kiln. */
    const lineOf = async (who, name) => (await w.list(who, added_line_costs_fixture_js_1.CHARGE)).records.find(({ values }) => values[(0, added_line_costs_fixture_js_1.field)(`${added_line_costs_fixture_js_1.CHARGE}_what`)] === `${name} kiln`);
    const firing = await booked('Spring firing');
    await w.made(added_line_costs_fixture_js_1.CHARGE, { line_number: '1', what: 'By hand', wear: '10', use: '10' }, { parent: firing });
    await close(ana, firing);
    /** What this person reads of the firing: each amount, or null. */
    const read = async (who) => {
        const record = (await w.get(who, added_line_costs_fixture_js_1.FIRING, firing));
        const added = await lineOf(who, 'Spring firing');
        const line = (await w.get(who, added_line_costs_fixture_js_1.CHARGE, added.recordId));
        const number = (value) => value === undefined || value === null ? null : Number(value);
        return {
            wear: [
                number(added.values[added_line_costs_fixture_js_1.WEAR]),
                number(line.values[added_line_costs_fixture_js_1.WEAR]),
                number(record.values[added_line_costs_fixture_js_1.WEAR_TOTAL]),
            ],
            use: [
                number(added.values[added_line_costs_fixture_js_1.USE]),
                number(line.values[added_line_costs_fixture_js_1.USE]),
                number(record.values[added_line_costs_fixture_js_1.USE_TOTAL]),
            ],
            withheld: new Set([
                ...(line.withheldFieldIds ?? []),
                ...(record.withheldFieldIds ?? []),
            ]),
        };
    };
    const SHOWN = { wear: [41.37, 41.37, 51.37], use: [88.25, 88.25, 98.25] };
    const HIDDEN = [null, null, null];
    await t.test('who may read both reads them', async () => {
        const { wear, use, withheld } = await read(ana);
        strict_1.default.deepEqual({ wear, use }, SHOWN);
        strict_1.default.equal(withheld.size, 0);
    });
    await t.test('without the right to costs, the cost is withheld', async () => {
        await give({ company: null, without: NO_COSTS });
        const { wear, use, withheld } = await read(ben);
        strict_1.default.deepEqual(wear, HIDDEN, 'the added line tells what the item costs');
        strict_1.default.deepEqual(use, SHOWN.use);
        for (const id of [added_line_costs_fixture_js_1.WEAR, added_line_costs_fixture_js_1.WEAR_TOTAL])
            strict_1.default.ok(withheld.has(id), `${id} is not named as withheld`);
    });
    await t.test('without price lists, the agreed rate is', async () => {
        await give({ company: null, without: NO_PRICES });
        const { wear, use, withheld } = await read(ben);
        strict_1.default.deepEqual(use, HIDDEN, 'the added line tells the agreed rate');
        strict_1.default.deepEqual(wear, SHOWN.wear);
        for (const id of [added_line_costs_fixture_js_1.USE, added_line_costs_fixture_js_1.USE_TOTAL])
            strict_1.default.ok(withheld.has(id), `${id} is not named as withheld`);
    });
    const neither = () => give({ company: null, without: [...NO_COSTS, ...NO_PRICES] });
    await t.test('a search finds nothing by it, and no list is sorted by it', async () => {
        await neither();
        for (const figure of ['41.37', '88.25'])
            strict_1.default.equal((await w.list(ben, added_line_costs_fixture_js_1.CHARGE, { search: figure })).records.length, 0, `found by ${figure}`);
        for (const fieldId of [added_line_costs_fixture_js_1.WEAR, added_line_costs_fixture_js_1.USE]) {
            const sort = [{ fieldId, direction: 'ascending' }];
            strict_1.default.ok((await w.list(ana, added_line_costs_fixture_js_1.CHARGE, { sort })).records.length);
            await strict_1.default.rejects(w.list(ben, added_line_costs_fixture_js_1.CHARGE, { sort }), index_js_1.SharedListContractError, `sorted by ${fieldId}`);
        }
    });
    await t.test('whoever may read neither closes a firing, and the lines are right', async () => {
        const second = await booked('Summer firing');
        await neither();
        const { review, done } = await close(ben, second);
        const told = JSON.stringify([
            { ...review, grant: null, input: null },
            done,
        ]);
        strict_1.default.doesNotMatch(told, WORTH_SAID);
        strict_1.default.doesNotMatch(told, RATE_SAID);
        const line = await lineOf(ana, 'Summer firing');
        strict_1.default.deepEqual([Number(line.values[added_line_costs_fixture_js_1.WEAR]), Number(line.values[added_line_costs_fixture_js_1.USE])], [41.37, 88.25]);
        const theirs = await lineOf(ben, 'Summer firing');
        strict_1.default.ok(!(added_line_costs_fixture_js_1.WEAR in theirs.values) && !(added_line_costs_fixture_js_1.USE in theirs.values));
    });
    await t.test('a cost a fill copies onto an invoice is withheld there, and what it charges is not', async () => {
        const refit = await w.made(added_line_costs_fixture_js_1.REFIT, { name: 'New floor' });
        const part = await w.made(added_line_costs_fixture_js_1.PART, { line_number: '1', what: 'Shelf' }, { parent: refit, item });
        strict_1.default.equal(Number((await w.get(ana, added_line_costs_fixture_js_1.PART, part)).values[added_line_costs_fixture_js_1.PART_COST]), 41.37);
        const due = await w.made(added_line_costs_fixture_js_1.DUE, { name: 'Floor', currency: 'CAD', how_many: '1' }, { refit, customer: keeper });
        const seen = await w.run(ana.actor, (view) => w.world.runtime.operationGateway.previewLineFill(view, `${N}operation.${added_line_costs_fixture_js_1.FILL}`, due));
        const done = await w.invokeAs(ana, added_line_costs_fixture_js_1.FILL, seen.input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const [filled] = done.capabilityResult.lines;
        const typed = await w.made(`${added_line_costs_fixture_js_1.DUE}_lines`, { line_number: '2', what: 'Work', unit_cost: '41.37', amount: '75' }, { parent: due });
        await give({ company: null, without: NO_COSTS });
        for (const line of [filled, typed]) {
            const whole = (await w.get(ana, `${added_line_costs_fixture_js_1.DUE}_lines`, line));
            strict_1.default.equal(Number(whole.values[added_line_costs_fixture_js_1.BILLED_COST]), 41.37);
            const read = (await w.get(ben, `${added_line_costs_fixture_js_1.DUE}_lines`, line));
            strict_1.default.ok(!(added_line_costs_fixture_js_1.BILLED_COST in read.values), 'the invoice tells what the item costs');
            strict_1.default.ok(read.withheldFieldIds?.includes(added_line_costs_fixture_js_1.BILLED_COST));
            strict_1.default.equal(read.values[added_line_costs_fixture_js_1.BILLED], whole.values[added_line_costs_fixture_js_1.BILLED]);
        }
        const { records } = await w.list(ben, `${added_line_costs_fixture_js_1.DUE}_lines`);
        strict_1.default.equal(records.length, 2);
        strict_1.default.doesNotMatch(JSON.stringify(records), WORTH_SAID);
        strict_1.default.match(JSON.stringify(records), /"75(?:\.0+)?"/u);
    });
    await w.admin.query('ALTER DATABASE "' +
        new URL(w.world.databaseUrl).pathname.slice(1) +
        "\" SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: release,
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: 'agent-world',
        documentDemoScanner: true,
    });
    try {
        // Starting the demo gives its people their first roles again.
        await neither();
        const get = async (who, more) => {
            const answer = await fetch(`${app.baseUrl}/?${new URLSearchParams(more).toString()}`, { headers: { cookie: `northstar-demo-actor=${who.actor}` } });
            return { status: answer.status, text: (0, proof_world_js_1.words)(await answer.text()) };
        };
        const record = {
            surface: `${N}surface.${added_line_costs_fixture_js_1.FIRING}_detail`,
            record: firing,
            [(0, time_clock_world_js_1.SCOPE)(added_line_costs_fixture_js_1.FIRING)]: agent_world_js_1.COMPANY,
        };
        const lines = {
            surface: `${N}surface.${added_line_costs_fixture_js_1.CHARGE}_list`,
            [`${N}parameter.${added_line_costs_fixture_js_1.CHARGE}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        };
        const reportId = String(await w.run(ana.actor, (view) => Promise.resolve(view.projections.surface.payload.surfaces.find(({ label }) => label === added_line_costs_fixture_js_1.REPORT)?.surfaceId)));
        for (const [name, where] of [
            ['the page of the record', record],
            ['the list of the lines', lines],
            ['its download', { ...lines, export: 'csv' }],
            [
                'a report',
                {
                    surface: reportId,
                    [`${N}parameter.${added_line_costs_fixture_js_1.CHARGE}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
            ],
        ])
            await t.test(`${name} says neither amount`, async () => {
                const all = await get(ana, where);
                strict_1.default.match(all.text, WORTH_SAID, `Ana reads no cost: ${all.text}`);
                strict_1.default.match(all.text, RATE_SAID, `Ana reads no rate`);
                const { text } = await get(ben, where);
                strict_1.default.doesNotMatch(text, WORTH_SAID);
                strict_1.default.doesNotMatch(text, RATE_SAID);
            });
        await t.test('nor does a printed paper', async () => {
            const { runtime } = app;
            const target = {
                surfaceId: record.surface,
                recordId: firing,
                companyId: agent_world_js_1.COMPANY,
            };
            const as = (who, work) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${who.actor}` } }, work);
            const template = (await w.admin.query(`SELECT app->'documentTemplatePointers'->0->>'templateId' AS id
             FROM platform.document_app($1,$2) AS app`, [w.tenant, w.environment])).rows[0].id;
            const make = (who) => {
                const limit = (0, document_gateway_js_1.documentDeadline)();
                return as(who, (view) => runtime.documents.generate(view, target, template, (0, node_crypto_1.randomUUID)(), limit.signal, limit, null));
            };
            const open = async (who, file) => {
                let body = Buffer.alloc(0);
                await as(who, (view) => runtime.documents.read(view, target, file.linkId, file.versionId, (_, bytes) => {
                    body = Buffer.from(bytes);
                }));
                return (0, document_pdf_text_js_1.documentPdfText)(body);
            };
            const file = await make(ana);
            const paper = await open(ana, file);
            strict_1.default.match(paper, WORTH_SAID);
            strict_1.default.match(paper, RATE_SAID);
            // It is made whole or not at all, in the words of today.
            await strict_1.default.rejects(make(ben), /value or source record is unavailable/u);
        });
    }
    finally {
        await app.close();
    }
});
