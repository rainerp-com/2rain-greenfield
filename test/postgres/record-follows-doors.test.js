"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-367 (estimate 150 s)
/**
 * RECORD-FOLLOWS-1, code review: every door that changes a first record. A
 * button that makes an order with its lines, lines filled from a list, and a
 * record above with more below it than one press looks at.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const as_saved_js_1 = require("../helpers/as-saved.js");
const test_1 = require("@playwright/test");
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const record_follows_world_js_1 = require("../helpers/record-follows-world.js");
const J12 = '2031-06-12';
const text = { label: 'Name', type: 'text', required: true };
const type = (label, more = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [text, ...more],
});
const link = (from, label, target) => ({
    kind: 'addLink',
    entity: (0, record_follows_fixture_js_1.id)('entity', from),
    label,
    target: (0, record_follows_fixture_js_1.id)('entity', target),
    required: false,
});
const lines = (of, label) => ({
    kind: 'addLineTable',
    entity: (0, record_follows_fixture_js_1.id)('entity', of),
    label,
    fields: [text, { label: 'Stops on', type: 'date' }],
});
const copied = (from, to, ...names) => names.map((name) => ({
    from: (0, record_follows_fixture_js_1.id)('field', `${from}_${name}`),
    to: (0, record_follows_fixture_js_1.id)('field', `${to}_${name}`),
}));
/** A Request makes an order with its lines; an order takes the lines of a
 * standard List. A Repair may belong to a Contract. */
const chain = () => [
    type('Contract', [{ label: 'Phone', type: 'text' }]),
    {
        kind: 'declareLifecycle',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'contract'),
        initial: 'Active',
        states: [{ label: 'Active' }, { label: 'On hold' }],
        transitions: [
            { label: 'Hold', from: 'Active', to: 'On hold' },
            { label: 'Go on', from: 'On hold', to: 'Active' },
        ],
    },
    ...(0, record_follows_fixture_js_1.followTypes)(),
    link('repair', 'Contract', 'contract'),
    type('Request'),
    lines('request', 'Wish'),
    type('List'),
    lines('list', 'Entry'),
    link('order', 'Request', 'request'),
    link('order', 'List', 'list'),
    {
        kind: 'addField',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'order'),
        field: { label: 'Count', type: 'decimal', scale: 0 },
    },
    ...(0, record_follows_fixture_js_1.followButtons)(),
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Make order',
        source: (0, record_follows_fixture_js_1.id)('entity', 'request'),
        target: {
            kind: 'create',
            entity: (0, record_follows_fixture_js_1.id)('entity', 'order'),
            backLink: (0, record_follows_fixture_js_1.id)('relation', 'order_request'),
            header: copied('request', 'order', 'name'),
            lines: {
                from: (0, record_follows_fixture_js_1.id)('relation', 'request_lines_parent'),
                to: (0, record_follows_fixture_js_1.id)('relation', `${record_follows_fixture_js_1.LINE}_parent`),
                map: copied('request_lines', record_follows_fixture_js_1.LINE, 'name', 'stops_on'),
            },
            repeat: 'once',
        },
    },
    {
        kind: 'declareLineFill',
        schemaVersion: 'v6',
        recordType: (0, record_follows_fixture_js_1.id)('entity', 'order'),
        lines: (0, record_follows_fixture_js_1.id)('relation', `${record_follows_fixture_js_1.LINE}_parent`),
        sourceLink: (0, record_follows_fixture_js_1.id)('relation', 'order_list'),
        sourceLines: (0, record_follows_fixture_js_1.id)('relation', 'list_lines_parent'),
        quantity: (0, record_follows_fixture_js_1.id)('field', 'order_count'),
        map: copied('list_lines', record_follows_fixture_js_1.LINE, 'line_number', 'name', 'stops_on').map((one) => ({ ...one, scaled: false })),
        states: [(0, record_follows_fixture_js_1.id)('state', 'order_quote')],
    },
    // A line with a date needs its collection, whatever stage its order is in.
    (0, record_follows_fixture_js_1.lineFollower)({ above: undefined, aboveStages: undefined }),
    (0, record_follows_fixture_js_1.testFollower)({
        above: (0, record_follows_fixture_js_1.id)('relation', 'repair_contract'),
        aboveStages: [(0, record_follows_fixture_js_1.id)('state', 'contract_active')],
    }),
];
(0, node_test_1.default)('a record that follows: every door that changes a first record', (t) => (0, record_follows_world_js_1.followsWorld)(async (w) => {
    const wish = (request, n, name, stop) => w.add('request_lines', { line_number: String(n), name, ...(stop ? { stops_on: stop } : {}) }, { parent: request });
    const linesOf = async (order) => (await w.admin.query(`SELECT record_id::text AS id FROM north_star_module."${w.tableOf(record_follows_fixture_js_1.LINE)}" l
              WHERE to_jsonb(l)::text LIKE '%' || $1 || '%' ORDER BY record_id`, [order])).rows.map((one) => one.id);
    const plans = async (order) => {
        const all = [];
        for (const line of await linesOf(order))
            all.push(...(await w.plan('collection', line)));
        return all;
    };
    await t.test('a button that makes an order with its lines: each line with a date is followed', async () => {
        const request = await w.add('request', { name: 'R1' });
        await wish(request.recordId, 1, 'Pump A', J12);
        await wish(request.recordId, 2, 'Pump B');
        await wish(request.recordId, 3, 'Pump C', J12);
        const { revision } = await w.stored('request', request.recordId);
        const input = {
            recordId: request.recordId,
            expectedRevision: revision,
        };
        await strict_1.default.rejects(w.press((0, record_follows_fixture_js_1.generate)('request', 'order'), input, { yes: 'none' }), (error) => error instanceof record_follows_js_1.RecordFollowsReview);
        const made = await w.press((0, record_follows_fixture_js_1.generate)('request', 'order'), input);
        strict_1.default.deepEqual([...made.read].sort(), [
            'Collection for 12 June 2031 is planned (Line “Pump A”).',
            'Collection for 12 June 2031 is planned (Line “Pump C”).',
        ]);
        strict_1.default.deepEqual([...made.notes].sort(), [...made.read].sort());
        const { rows } = await w.admin.query('SELECT target_record_id::text AS id FROM platform.docgen_raised_records WHERE source_record_id=$1', [request.recordId]);
        strict_1.default.deepEqual(await plans(rows[0].id), [
            `planned ${J12}`,
            `planned ${J12}`,
        ]);
    });
    await t.test('lines filled from a list: read before the yes, and done with it', async () => {
        const list = await w.add('list', { name: 'Standard' });
        for (const n of [1, 2])
            await w.add('list_lines', {
                line_number: String(n),
                name: `Unit ${String(n)}`,
                stops_on: J12,
            }, { parent: list.recordId });
        const order = await w.add('order', { name: 'O-fill', count: '1' }, { list: list.recordId });
        const operationId = (0, record_follows_fixture_js_1.id)('operation', 'order_fill_list');
        const fill = (yes) => w.as('manager', async (view) => {
            const { operationGateway, operationMediation } = w.app.runtime;
            const { input } = await operationGateway.previewLineFill(view, operationId, order.recordId);
            const request = () => ({
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
            });
            const ui = (read) => operationMediation.issueInvocation(view, 'UI', undefined, undefined, read);
            const asked = await operationGateway.previewFollows(view, request(), ui());
            await operationGateway.invoke(view, request(), ui(yes ? asked?.digest : undefined));
            return asked?.sentences ?? [];
        });
        await strict_1.default.rejects(fill(false), (error) => error instanceof record_follows_js_1.RecordFollowsReview);
        strict_1.default.deepEqual(await linesOf(order.recordId), []);
        strict_1.default.deepEqual([...(await fill(true))].sort(), [
            'Collection for 12 June 2031 is planned (Line “Unit 1”).',
            'Collection for 12 June 2031 is planned (Line “Unit 2”).',
        ]);
        strict_1.default.deepEqual(await plans(order.recordId), [
            `planned ${J12}`,
            `planned ${J12}`,
        ]);
    });
    await t.test('the page of the fill says what follows before its Confirm', async () => {
        const list = await w.add('list', { name: 'Clicked' });
        await w.add('list_lines', { line_number: '1', name: 'Unit C', stops_on: J12 }, { parent: list.recordId });
        const order = await w.add('order', { name: 'O-click', count: '1' }, { list: list.recordId });
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: w.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const url = new URL('/', w.app.baseUrl);
            url.searchParams.set('surface', (0, record_follows_fixture_js_1.id)('surface', 'order_detail'));
            url.searchParams.set('record', order.recordId);
            url.searchParams.set(`${record_follows_fixture_js_1.NS}:parameter.custom_order_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            await page.goto(url.href);
            const more = page.locator('summary[aria-label="More record actions"]');
            if (await more.count())
                await more.click();
            await page
                .locator('summary', { hasText: 'Custom actions' })
                .click();
            await page.getByRole('button', { name: 'Fill lines' }).click();
            // One link only: it is filled in, and the lines are read.
            await page.getByRole('button', { name: 'Review' }).click();
            strict_1.default.match(await page.locator('[data-step-follows]').innerText(), /Collection for 12 June 2031 is planned \(Line “Unit C”\)\./u);
            strict_1.default.deepEqual(await linesOf(order.recordId), []);
            await page.getByRole('button', { name: 'Fill lines' }).click();
            await page.getByText('1 line was added.').waitFor();
            strict_1.default.deepEqual(await plans(order.recordId), [`planned ${J12}`]);
        }
        finally {
            await browser.close();
        }
    });
    await t.test('a record above counts only what matters to this press, and an Edit of it counts nothing', async () => {
        const contract = await w.add('contract', { name: 'C1' });
        const of = { contract: contract.recordId };
        const agreed = await w.add('repair', { name: 'R-1', promised: J12 }, of);
        await w.move('repair', agreed.recordId, 'agree');
        // Many more that are no longer in the stage of the rule.
        const columns = (await w.admin.query(`SELECT column_name FROM information_schema.columns
                WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER'`, [w.tableOf('repair')])).rows.map((one) => `"${one.column_name}"`);
        const estimate = await w.add('repair', { name: 'R-2', promised: J12 }, of);
        const copies = async (from) => {
            const client = await w.admin.connect();
            try {
                await client.query('SET session_replication_role = replica');
                await client.query(`INSERT INTO north_star_module."${w.tableOf('repair')}" (${columns.join(',')})
                 SELECT ${columns.map((c) => (c === '"record_id"' ? 'gen_random_uuid()' : c)).join(',')}
                   FROM north_star_module."${w.tableOf('repair')}", generate_series(1,101)
                  WHERE record_id=$1`, [from]);
            }
            finally {
                await client.query('SET session_replication_role = origin');
                client.release();
            }
        };
        await copies(estimate.recordId);
        await w.edit('contract', contract.recordId, { phone: '555-0100' });
        const held = await w.move('contract', contract.recordId, 'hold');
        strict_1.default.deepEqual(held.read, [
            'Test “R-1” for 12 June 2031 is called off (Repair “R-1”).',
        ]);
        strict_1.default.deepEqual(await w.plan('test', agreed.recordId), [
            `not_needed ${J12}`,
        ]);
        // More than a hundred that do matter: refused in words, and an Edit
        // that changes nothing for them still goes on.
        await copies(agreed.recordId);
        await strict_1.default.rejects(w.move('contract', contract.recordId, 'go_on'), (error) => {
            strict_1.default.ok(error instanceof record_follows_js_1.RecordFollowsRefusal, String(error));
            strict_1.default.match(error.sentence, /^This changes what more than 100 records of the type Repair need/u);
            return true;
        });
        await w.edit('contract', contract.recordId, { phone: '555-0101' });
    });
}, 'record-follows-doors', (0, record_follows_fixture_js_1.followsRelease)(chain(), (0, as_saved_js_1.placeButtons)(['custom_order', 'fillLines']))));
