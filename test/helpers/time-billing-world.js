"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.field = exports.TIME = void 0;
exports.timeBillingWorld = timeBillingWorld;
/**
 * HOURS-TO-BILL-1: the company the time-billing scenarios share, on
 * PostgreSQL: accounts, a customer, a selling rate per person, two people who
 * clock time, and the presses, pages and invoices the tests read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const TIME = (local) => `${local}_customer_bill_time_generate`;
exports.TIME = TIME;
const field = (local) => `${agent_world_js_1.NS}:field.${local}`;
exports.field = field;
/** A time world on `release` with what the scenarios press and read. */
async function timeBillingWorld(name, release, own, 
/** The release has the table of rates per person. */
rates = true) {
    const w = await (0, time_clock_world_js_1.timeWorld)(name, release, own);
    await w.link(w.ana);
    await w.link(w.ben);
    const { world, admin } = w;
    const scope = [w.tenant, w.environment, agent_world_js_1.COMPANY];
    await admin.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01') ON CONFLICT DO NOTHING", scope);
    await admin.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', scope);
    for (const [code, role] of [
        ['1100', 'receivable'],
        ['4000', 'revenue'],
    ])
        await admin.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       SELECT $1,$2,$3,gen_random_uuid(),$4,$5,true,$4
        WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=($1,$2,$3,$5))`, [...scope, code, 'northstar.ledger:role.' + role]);
    const invoke = async (local, input, who = w.ana) => {
        const result = await w.invoke(who.actor, local, input);
        strict_1.default.equal(result.outcome, 'succeeded', local + JSON.stringify(result));
        return result;
    };
    const made = async (local, values, relations = {}, company = agent_world_js_1.COMPANY) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke(`${local}_create`, {
            recordId,
            ...(local.startsWith('custom_') && { legalEntityId: company }),
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, exports.field)(`${local}_${k}`), v])),
            relations: Object.fromEntries(Object.entries(relations).map(([k, v]) => [
                `${agent_world_js_1.NS}:relation.${local}_${k}`,
                v,
            ])),
        });
        return recordId;
    };
    const customer = await made('party', { number: 'C-77', name: 'Account A' });
    const location = await made('location', {
        code: 'BENCH',
        name: 'Bench',
        type: `${agent_world_js_1.NS}:option.warehouse`,
    });
    const product = await made('item', {
        sku: 'UNIT-77',
        name: 'Sample',
        base_unit: 'EA',
    });
    let last = 0;
    /** Clocks one entry; the server clock only moves forward. */
    const clocked = async (who, local, recordId, start, minutes) => {
        const from = Date.parse(start);
        strict_1.default.ok(from >= last, 'the clock only moves forward');
        last = from + minutes * 60_000;
        await w.clock(new Date(from).toISOString());
        const opened = await w.clockIn(who, local, recordId);
        strict_1.default.equal(opened.state, 'open', JSON.stringify(opened));
        await w.clock(new Date(last).toISOString());
        const closed = await w.clockOut(who, local, recordId, String(opened.entryId), 1);
        strict_1.default.equal(closed.state, 'closed', JSON.stringify(closed));
        return String(opened.entryId);
    };
    const revisionOf = async (local, recordId) => Number((await world.read(local, recordId)).revision);
    const press = async (local, recordId, who = w.ana, operation = (0, exports.TIME)(local)) => {
        const result = await w.invoke(who.actor, operation, {
            recordId,
            expectedRevision: await revisionOf(local, recordId),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.capabilityResult;
    };
    const refusedPress = async (local, recordId, who = w.ana, operation = (0, exports.TIME)(local)) => {
        const said = await (0, time_clock_world_js_1.outcome)(press(local, recordId, who, operation));
        strict_1.default.notEqual(said, 'succeeded', 'the press drafted something');
        return said;
    };
    const lineRecords = (invoice, document = time_billing_fixture_js_1.BILL) => world.list(`${agent_world_js_1.NS}:query.${document}_lines_list`, {
        parentScope: {
            recordId: invoice,
            relationId: `${agent_world_js_1.NS}:relation.${document}_lines_parent`,
        },
    });
    /** The invoice's live lines: what each says and its amount. */
    const lines = async (invoice, document = time_billing_fixture_js_1.BILL) => (await lineRecords(invoice, document))
        .map(({ values }) => [
        String(values[(0, exports.field)(`${document}_lines_item`)] ?? ''),
        String(values[(0, exports.field)(`${document}_lines_amount`)]),
    ])
        .sort();
    const move = async (local, recordId, action) => invoke(`${local}_action_${action}`, {
        recordId,
        expectedRevision: await revisionOf(local, recordId),
    });
    const issue = async (invoice, total, document = time_billing_fixture_js_1.BILL, 
    /** CREDIT-FREES-1: what a credit takes back whole, and the answer. */
    more = {}) => {
        const { rows } = await admin.query(
        // The company's day: in its evening the UTC day is already tomorrow.
        // Its own calendar says which, where the test gave it one.
        `SELECT (current_timestamp AT TIME ZONE coalesce((
          SELECT v.time_zone FROM platform.business_calendar_versions v
            JOIN platform.business_calendars c USING (tenant_id, calendar_id)
           WHERE (c.tenant_id, c.company_id) = ($2, $3)
             AND v.effective_from <= current_timestamp
           ORDER BY v.effective_from DESC, v.version DESC LIMIT 1), $1))::date::text AS day`, [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone, w.tenant, agent_world_js_1.COMPANY]);
        const dated = await invoke(`${document}_update`, {
            recordId: invoice,
            expectedRevision: await revisionOf(document, invoice),
            patch: { [(0, exports.field)(`${document}_document_date`)]: rows[0].day },
        });
        const set = await world.list(`${agent_world_js_1.NS}:query.${document}_lines_list`, {
            parentScope: {
                recordId: invoice,
                relationId: `${agent_world_js_1.NS}:relation.${document}_lines_parent`,
            },
        });
        const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(admin, world, `${document}_action_issue`, invoice);
        return w.invoke(w.ana.actor, `${document}_action_issue`, {
            recordId: invoice,
            expectedRevision: dated.readBack.revision,
            arguments: {
                total,
                postingDigest,
                lineSetDigest: (0, index_js_1.openItemLineSetDigest)(set.map(({ recordId, revision }) => ({ recordId, revision }))),
                ...more,
            },
        });
    };
    /** Press the record page's own time button; the words the person reads. */
    const pressPage = async (local, recordId) => {
        const operationId = `${agent_world_js_1.NS}:operation.${(0, exports.TIME)(local)}`;
        const { runtime } = world;
        let token = '';
        const post = (submission) => runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), async (view) => {
            const has = (action) => action.steps.some((x) => x.operation.targetId === operationId);
            const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((one) => one.surfaceRole === 'record' && one.composition?.actions.some(has));
            const { html } = await (0, surface_composition_js_1.submitCompositionAction)(view, surface, `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${recordId}&${encodeURIComponent(`${agent_world_js_1.NS}:parameter.${local}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`, {
                compositionAction: surface.composition.actions.find(has).actionId,
                ...(token && { taskToken: token }),
                ...submission,
            }, {
                queryGateway: runtime.queryGateway,
                operationGateway: runtime.operationGateway,
                operationMediation: runtime.operationMediation,
            }, (html, _data, statusCode) => ({ html, statusCode }));
            token = /name="taskToken" value="([^"]+)"/u.exec(html)?.[1] ?? token;
            return html;
        });
        await post({});
        const review = await post({ taskStage: 'prepare' });
        const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
        strict_1.default.ok(preparedId, review.slice(-1500));
        const html = await post({ taskStage: 'confirm', preparedId });
        return html
            .replace(/<[^>]+>/gu, ' ')
            .replace(/&#39;/gu, "'")
            .replace(/\s+/gu, ' ');
    };
    const invoicedFrom = (local, recordId) => world.runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => world.runtime.recordInvoiced(view, agent_world_js_1.COMPANY, {
        entityId: `${agent_world_js_1.NS}:entity.${local}`,
        recordId,
    }));
    const job = async (name) => {
        const recordId = await made(time_billing_fixture_js_1.JOB, { name, currency: 'CAD' }, { customer, location });
        await made(`${time_billing_fixture_js_1.JOB}_lines`, {
            line_number: '1',
            description: 'Seal',
            quantity: '1',
            charge: '45',
        }, { parent: recordId, product });
        await move(time_billing_fixture_js_1.JOB, recordId, 'open');
        return recordId;
    };
    const visit = (name, rate) => made(time_billing_fixture_js_1.VISIT, { name, currency: 'CAD', ...(rate !== null && { rate }) }, { customer });
    const call = async (name, hourly) => {
        const of = await made('party', { number: `C-${name}`, name });
        await invoke('party_update', {
            recordId: of,
            expectedRevision: await revisionOf('party', of),
            patch: { [(0, exports.field)('custom_party_hourly_rate')]: hourly },
        });
        return made(time_billing_fixture_js_1.CALL, { name, currency: 'CAD' }, { customer: of });
    };
    const rateRow = (who, rate, company) => made(time_billing_fixture_js_1.RATES, { name: `${who.name} ${rate}`, rate }, { person: who.worker }, company);
    if (rates) {
        await rateRow(w.ben, '80');
        await rateRow(w.ana, '100.01');
    }
    return {
        w,
        customer,
        location,
        product,
        invoke,
        made,
        clocked,
        press,
        pressPage,
        refusedPress,
        lines,
        lineRecords,
        move,
        issue,
        invoicedFrom,
        job,
        visit,
        call,
        rateRow,
        revisionOf,
    };
}
