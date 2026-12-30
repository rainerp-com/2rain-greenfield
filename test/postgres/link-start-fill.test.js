"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-705 (estimate 70 s)
/**
 * LINK-START-1 on PostgreSQL: a button that fills in lines still works once
 * the date with a time of a line starts from the record it stands on.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const bom_fill_fixture_js_1 = require("../helpers/bom-fill-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const moment = (of, label) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: (0, line_fill_fixture_js_1.id)('entity', of) },
    fieldId: (0, line_fill_fixture_js_1.field)(`${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
    label,
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const FILL = bom_fill_fixture_js_1.memberFillId.split('.').at(-1);
(0, node_test_1.default)('lines filled in by a button start at the hour of their record, as typed ones do', { timeout: 900_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('link-start-fill', async ({ connection: c }) => {
    const { authored, bindings } = (0, bom_fill_fixture_js_1.memberFixture)(undefined, [
        moment('sheet', 'Opens'),
        moment('sheet_lines', 'Starts at'),
        {
            kind: 'declareStartingValue',
            entity: (0, line_fill_fixture_js_1.id)('entity', 'sheet_lines'),
            fieldId: (0, line_fill_fixture_js_1.field)('sheet_lines_starts_at'),
            from: `${line_fill_fixture_js_1.fill.targetLines} ${(0, line_fill_fixture_js_1.field)('sheet_opens')}`,
        },
    ]);
    const runtime = await (0, customization_fixture_js_1.startRuntime)(`postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`, 'link-start-fill', { compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings) });
    try {
        const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database));
        const made = async (type, values, relations = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke(`custom_${type}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                    (0, line_fill_fixture_js_1.field)(`${type}_${key}`),
                    value,
                ])),
                relations,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        };
        const pattern = await made('pattern', { name: 'Kit', batch: '1' });
        for (const [at, note] of ['Boom', 'Bucket'].entries())
            await made('pattern_lines', { line_number: String(at + 1), note, amount: '2' }, { [line_fill_fixture_js_1.fill.sourceLines]: pattern });
        const sheet = await made('sheet', {
            name: 'Hire',
            ordered: '1',
            opens: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: '2027-03-01T07:30',
            },
        }, { [line_fill_fixture_js_1.fill.sourceLink]: pattern });
        const byHand = await made('sheet_lines', { line_number: '9', note: 'By hand' }, { [line_fill_fixture_js_1.fill.targetLines]: await made('sheet', { name: 'Other' }) });
        strict_1.default.ok(byHand);
        const { input } = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.operationGateway.previewLineFill(view, bom_fill_fixture_js_1.memberFillId, sheet));
        const done = await world.invoke(FILL, input, {
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const { lines } = done.capabilityResult;
        const filled = (await world.list('northstar.app:query.custom_sheet_lines_list')).filter(({ recordId }) => lines.includes(recordId));
        strict_1.default.deepEqual(filled
            .map(({ values }) => [
            values[(0, line_fill_fixture_js_1.field)('sheet_lines_note')],
            values[(0, line_fill_fixture_js_1.field)('sheet_lines_starts_at')]?.civil?.slice(0, 16),
            values[(0, line_fill_fixture_js_1.field)('sheet_lines_starts_at_comes_from')],
        ])
            .sort(), ['Boom', 'Bucket'].map((note) => [
            note,
            '2027-03-01T07:30',
            'Opens of Parent',
        ]));
    }
    finally {
        await runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
