"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-85 (estimate 588 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL (review of round 1, B1 and B2): a clerk who may
 * not see what an item costs saves another field, and the price stays as it
 * was; and what a price was made of stays hidden once the owner takes the rule
 * off, makes the price of something else, or goes back to an older release.
 *
 * Jobs, customers and parts are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const N = 'northstar.app:';
const ITEM_AMOUNT = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_item_amount`);
const ITEMS_TOTAL = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_items_total`);
const BEN = 'buyer';
const cents = (value) => value === null || value === undefined ? null : Number(value).toFixed(2);
const step = (name, draft) => ({ name, draft: () => draft });
(0, node_test_1.default)('a price a person may not see is neither lost nor told', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('starting-withheld', [
    ...starting_values_fixture_js_1.STARTING_SETUP,
    ...starting_values_fixture_js_1.ITEM_STEPS.filter((s) => !/mark-up/u.test(s.name)),
], async (w) => {
    const s = (0, starting_values_world_js_1.startingWorld)(w);
    await w.ship([
        step('An item sells at its cost', starting_values_fixture_js_1.itemRule),
        step('A job lists its changes', {
            kind: 'declareChangeHistory',
            entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.JOBS),
            show: true,
        }),
    ]);
    await s.band('60');
    const run = (actor, body) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body);
    const at = await run(BEN, async (view) => {
        const { tenantId, environmentId, principalId } = view;
        return { tenantId, environmentId, principalId };
    });
    const give = await (0, item_cost_people_js_1.rolesOf)(w.pool, at, at.principalId);
    /** Making a change live gives the demo's people their roles again. */
    let without = 'vendor_bill_read';
    const ship = async (name, draft) => {
        await w.ship([step(name, draft)]);
        await give({ company: null, without: [without] });
    };
    const read = (actor, type, recordId) => run(actor, (view) => w.app.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${N}query.${type}_get`,
        arguments: {
            recordId,
            [`${N}parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
        },
    })).then(({ records }) => records[0]);
    const item = await w.create('item', {
        sku: 'BRG-7',
        name: 'Bearing 7',
        standard_cost_cad: '20',
        price_cad: '25',
        base_unit: 'EA',
        description: 'Test bearing',
    });
    const customer = await s.customer('Agreed', '85.00');
    const job = await s.job({ hours: '2' }, customer);
    let lines = 0;
    const line = (values = {}) => w.create(starting_values_fixture_js_1.PARTS, {
        line_number: String((lines += 1)),
        task: 'Fit',
        quantity: '1',
        ...values,
    }, { parent: job, item });
    const typed = await line({ item_price: '41' });
    const looked = await line();
    const amounts = async (id) => {
        const { values } = await w.world.read(starting_values_fixture_js_1.PARTS, id);
        return [cents(values[starting_values_fixture_js_1.ITEM_PRICE]), cents(values[ITEM_AMOUNT])];
    };
    strict_1.default.deepEqual(await amounts(typed), ['41.00', '41.00']);
    strict_1.default.deepEqual(await amounts(looked), ['32.00', '32.00']);
    await w.edit('item', item, { standard_cost_cad: '30' });
    await give({ company: null, without: ['vendor_bill_read'] });
    let own = '';
    await t.test('a clerk without the cost right changes a quantity on the page', async () => {
        // What the page sends, before the server looks at who sent it.
        const gateway = w.app.runtime.operationGateway;
        const invoke = gateway.invoke.bind(gateway);
        const sent = [];
        gateway.invoke = (view, request, ...rest) => {
            const { patch } = request
                .input;
            sent.push(...Object.keys(patch ?? {}));
            return invoke(view, request, ...rest);
        };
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
                    value: BEN,
                    url: w.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const open = () => page.goto(`${w.app.baseUrl}/?surface=${N}surface.${starting_values_fixture_js_1.JOBS}_form&record=${job}&${N}parameter.${starting_values_fixture_js_1.JOBS}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const save = async () => {
                await page
                    .getByRole('button', { name: /^Save/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
            };
            const prices = page.locator(`[name$=":${starting_values_fixture_js_1.ITEM_PRICE}"]`);
            const quantities = page.getByLabel(/quantity/iu);
            await open();
            // What stands in place of a box says so; it is never empty.
            strict_1.default.equal(await prices.count(), 0, 'a box for a hidden price');
            strict_1.default.match(await said(), /not shown to you/u);
            // On a new line the clerk may type a price.
            await page.getByRole('button', { name: /^Add/u }).first().click();
            await page.waitForLoadState('load');
            strict_1.default.equal(await prices.count(), 1);
            await page.getByLabel(/^Line 3 task/iu).fill('Fit');
            await quantities.nth(2).fill('1');
            await prices.first().fill('45');
            await save();
            const { recordId } = (await w.world.list(`${N}query.${starting_values_fixture_js_1.PARTS}_list`, {
                parentScope: {
                    recordId: job,
                    relationId: (0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.PARTS}_parent`),
                },
            })).find(({ recordId: id }) => ![typed, looked].some((one) => one === id));
            own = recordId;
            strict_1.default.deepEqual(await amounts(own), ['45.00', '45.00']);
            await open();
            strict_1.default.equal(await prices.count(), 0, 'a box for a hidden price');
            // A value sent for it all the same is refused in words.
            await page.evaluate(([name]) => {
                const input = document.createElement('input');
                input.name = name;
                input.value = '50';
                document
                    .querySelector('#draft-editor-form')
                    .append(input);
            }, [`draft:${own}:${starting_values_fixture_js_1.ITEM_PRICE}`]);
            await save();
            strict_1.default.match(await said(), /Item price: not shown to you, so it cannot be changed here\. Nothing was saved/u);
            strict_1.default.deepEqual(await amounts(own), ['45.00', '45.00']);
            await open();
            sent.length = 0;
            strict_1.default.equal(await quantities.count(), 3);
            for (const place of [0, 1, 2])
                await quantities.nth(place).fill('2');
            await save();
            strict_1.default.doesNotMatch((await page.locator('main').innerText()).replace(/\s+/gu, ' '), /41\.00|32\.00|48\.00|plus 60/u);
        }
        finally {
            await browser.close();
            gateway.invoke = invoke;
        }
        strict_1.default.ok(sent.includes((0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_quantity`)));
        strict_1.default.ok(!sent.includes(starting_values_fixture_js_1.ITEM_PRICE), 'the page sends the price');
        strict_1.default.deepEqual(await amounts(typed), ['41.00', '82.00']);
        strict_1.default.deepEqual(await amounts(looked), ['32.00', '64.00']);
        strict_1.default.deepEqual(await amounts(own), ['45.00', '90.00']);
    });
    await t.test('nor does a direct call empty it', async () => {
        const patch = async (actor, id, quantity) => w.world.invoke(`${starting_values_fixture_js_1.PARTS}_update`, {
            recordId: id,
            expectedRevision: await w.revision(starting_values_fixture_js_1.PARTS, id),
            patch: {
                [(0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_quantity`)]: quantity,
                [starting_values_fixture_js_1.ITEM_PRICE]: null,
            },
        }, { actor });
        for (const [id, price, amount] of [
            [typed, '41.00', '123.00'],
            [looked, '32.00', '96.00'],
        ]) {
            const done = await patch(BEN, id, '3');
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            strict_1.default.ok(!(starting_values_fixture_js_1.ITEM_PRICE in done.readBack.values));
            strict_1.default.deepEqual(await amounts(id), [price, amount]);
        }
        // What is typed is stored, also by somebody who does not see it.
        const typedByBen = await w.world.invoke(`${starting_values_fixture_js_1.PARTS}_update`, {
            recordId: typed,
            expectedRevision: await w.revision(starting_values_fixture_js_1.PARTS, typed),
            patch: { [starting_values_fixture_js_1.ITEM_PRICE]: '50' },
        }, { actor: BEN });
        strict_1.default.equal(typedByBen.outcome, 'succeeded');
        strict_1.default.deepEqual(await amounts(typed), ['50.00', '150.00']);
        // Whoever sees it and empties it, has it looked up again: 30.00.
        await patch('manager', looked, '3');
        strict_1.default.deepEqual(await amounts(looked), ['48.00', '144.00']);
    });
    // A part of its own for what follows.
    await w.edit('item', item, { standard_cost_cad: '20' });
    const old = await line();
    /** What Ben reads of the old line and its job, and of their pages. */
    const benReads = async (of = job) => {
        const [l, j] = [
            await read(BEN, starting_values_fixture_js_1.PARTS, old),
            await read(BEN, starting_values_fixture_js_1.JOBS, of),
        ];
        const page = (0, proof_world_js_1.words)(await (await fetch(w.urlOf(starting_values_fixture_js_1.JOBS, of), {
            headers: { cookie: `northstar-demo-actor=${BEN}` },
        })).text());
        return { l, j, page, text: JSON.stringify([l.values, j.values]) };
    };
    const tells = /plus 60|(?<!\d)(?:20|32)(?:\.0+)?(?!\d)/u;
    /** HISTORY-1: what "Changes" of the job says, its lines included,
     * without IDs and times. */
    const changes = async (actor) => {
        const found = await run(actor, (view) => w.app.runtime.recordChanges(view, agent_world_js_1.COMPANY, {
            entityId: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.JOBS),
            recordId: job,
        }));
        strict_1.default.ok(found && found !== 'withheld', String(found));
        return {
            leftOut: found.leftOut,
            text: JSON.stringify(found.changes.map(({ line: on, what }) => [on?.name, what])).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu, 'ID'),
        };
    };
    const hidden = async () => {
        const { l, j, page, text } = await benReads();
        strict_1.default.doesNotMatch(text, tells);
        strict_1.default.doesNotMatch(page, /plus 60|(?<!\d)(?:20|32)\.00/u);
        for (const id of [starting_values_fixture_js_1.ITEM_PRICE, ITEM_AMOUNT])
            strict_1.default.ok(l.withheldFieldIds?.includes(id), id);
        strict_1.default.ok(j.withheldFieldIds?.includes(ITEMS_TOTAL));
        // And whoever may see it still does.
        strict_1.default.deepEqual(await amounts(old), ['32.00', '32.00']);
        const told = await changes(BEN);
        strict_1.default.doesNotMatch(told.text, /plus 60|Typed over|"(?:20|30|32|33|41|48|50)(?:\.0+)?"/u, '"Changes" tells the price or what it was made of');
        strict_1.default.ok(!told.text.includes(starting_values_fixture_js_1.ITEM_PRICE), 'its field is named');
        strict_1.default.equal(told.leftOut, true);
        strict_1.default.match((await changes('manager')).text, /plus 60/u);
    };
    const evidence = async () => (await w.world.read(starting_values_fixture_js_1.PARTS, old)).values[`${starting_values_fixture_js_1.ITEM_PRICE}_comes_from`];
    await t.test('while the rule is on, both are hidden', hidden);
    await t.test('the rule is taken off: the old cost stays hidden', async () => {
        await ship('No rule', {
            kind: 'declareStartingValue',
            entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
            fieldId: starting_values_fixture_js_1.ITEM_PRICE,
            remove: 'yes',
        });
        await hidden();
        strict_1.default.match(String(await evidence()), /20\.00 plus 60 %$/u);
        // Nor does a person write the evidence while the rule is off.
        await w
            .press(`${starting_values_fixture_js_1.PARTS}_update`, {
            ...(await w.onRecord(starting_values_fixture_js_1.PARTS, old)),
            patch: { [`${starting_values_fixture_js_1.ITEM_PRICE}_comes_from`]: 'The boss said so' },
        })
            .catch(() => undefined);
        strict_1.default.match(String(await evidence()), /20\.00 plus 60 %$/u);
        // A price edited meanwhile is no longer said to be looked up.
        await w.edit(starting_values_fixture_js_1.PARTS, old, { item_price: '33' });
        strict_1.default.match(String(await evidence()), /^Typed over: .*plus 60 %$/u);
        await w.edit(starting_values_fixture_js_1.PARTS, old, { item_price: '32' });
        strict_1.default.match(String(await evidence()), /^Standard cost.*plus 60 %$/u);
    });
    await t.test('the price starts from something else: so does the old one', async () => {
        await ship('From the price of the item', {
            kind: 'declareStartingValue',
            entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
            fieldId: starting_values_fixture_js_1.ITEM_PRICE,
            from: `${(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.PARTS}_item`)} ${(0, starting_values_fixture_js_1.field)('item_price_cad')}`,
        });
        await hidden();
        const other = await s.job({}, customer);
        const next = await w.create(starting_values_fixture_js_1.PARTS, { line_number: '1', task: 'Fit', quantity: '1' }, { parent: other, item });
        strict_1.default.deepEqual(await amounts(next), ['25.00', '25.00']);
    });
    await t.test('an older release: a customer’s agreed price stays hidden', async () => {
        without = 'price_list_read';
        await ship('A job starts at a price', starting_values_fixture_js_1.hourlyRule);
        const late = await s.job({ hours: '2' }, customer);
        const price = async (is) => {
            const { j, page, text } = await benReads(late);
            strict_1.default.doesNotMatch(text, /"(?:70|85|140|170)(?:\.0+)?"/u);
            strict_1.default.doesNotMatch(page, /(?<!\d)(?:70|85|140|170)\.00/u);
            for (const id of [starting_values_fixture_js_1.HOURLY, (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_labour`)])
                strict_1.default.ok(j.withheldFieldIds?.includes(id), id);
            const { values } = await w.world.read(starting_values_fixture_js_1.JOBS, late);
            strict_1.default.equal(cents(values[starting_values_fixture_js_1.HOURLY]), is);
        };
        await price('85.00');
        // Back to the release before the rule of the hourly price.
        await w.service.rollback();
        await give({ company: null, without: [without] });
        await price('85.00');
        const bare = await s.job({}, customer);
        strict_1.default.equal((await w.world.read(starting_values_fixture_js_1.JOBS, bare)).values[starting_values_fixture_js_1.HOURLY] ?? null, null, 'the rule is still live');
        // 85.00 typed down to 70.00 by the older release, which knows
        // no evidence; the next save under the rule puts that right.
        await w.edit(starting_values_fixture_js_1.JOBS, late, { hourly_price: '70' });
        await price('70.00');
        await ship('The rule again', {
            ...starting_values_fixture_js_1.hourlyRule,
            otherwiseAmount: '96.00',
        });
        await w.edit(starting_values_fixture_js_1.JOBS, late, { note: 'Checked' });
        strict_1.default.deepEqual(await s.hourly(late), [
            '70.00',
            '85.00',
            'Typed over: Hourly price of Customer',
        ]);
        await price('70.00');
    });
}));
