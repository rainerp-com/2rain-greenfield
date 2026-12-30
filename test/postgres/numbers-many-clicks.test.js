"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-809 (estimate 260 s)
/**
 * NUMBERS-MANY-1, clicked in a real browser: a person opens a finish of five,
 * gives a first number and how many, sees the five, saves, reads what each
 * takes and says yes once. What is wrong with a list is named before that.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const numbers_many_world_js_1 = require("../helpers/numbers-many-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
/** BATCH-281, ROLE-READS: a role that does not see what the freight was. */
const CLERK = 'yard-clerk';
/** The finish world, where a finished line may say what its freight was, and a
 * received line has a number of its own. */
const numberedDesign = () => {
    const design = structuredClone([
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(`${finish_world_js_1.FINISHED}_lines`),
            field: { label: 'Freight', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ARRIVAL}_lines`),
            field: { label: 'Serial', type: 'text' },
        },
    ].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), (0, finish_world_js_1.finishDesign)()));
    for (const patch of [
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: CLERK,
                label: 'Yard clerk',
                applicationPermissions: design.permissions
                    .map((one) => String(one.permissionId))
                    .filter((id) => id.includes(':permission.custom_')),
            },
        },
        {
            kind: 'declareRoleReads',
            roleKey: CLERK,
            entity: (0, part_for_record_designs_js_1.entity)(`${finish_world_js_1.FINISHED}_lines`),
            hiddenFields: [(0, part_for_record_designs_js_1.field)(`${finish_world_js_1.FINISHED}_lines_freight`)],
        },
    ])
        Object.assign(design, (0, part_for_record_designs_js_1.changed)(design, patch));
    const receive = design.operations.find((op) => op.documentPosting?.effect === 'receive' &&
        String(op.documentPosting.header?.entity) === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ARRIVAL));
    strict_1.default.ok(receive, 'arrivals receive nothing');
    receive.documentPosting.roles.trackingNumber = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ARRIVAL}_lines_serial`);
    return design;
};
(0, node_test_1.default)('NUMBERS-MANY-1 clicks: a first number and how many', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('numbers-many-clicks', async ({ connection, pool }) => {
        const w = await (0, numbers_many_world_js_1.numbersManySteps)(await (0, finish_world_js_1.finishSteps)(await (0, part_for_record_world_js_1.partForRecordService)(numberedDesign(), undefined, 'numbers-many-clicks', connection, pool), pool), pool);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(60_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const press = async (name) => {
                for (const menu of await page
                    .locator('details.composition-record-actions:not([open]) > summary')
                    .all())
                    await menu.click();
                await page
                    .locator('main button, main a')
                    .filter({
                    visible: true,
                    hasText: new RegExp(`^\\s*${name}\\s*$`, 'u'),
                })
                    .first()
                    .click()
                    .catch(async () => strict_1.default.fail(`no ${name}: ${(await said()).slice(0, 1500)}`));
                await page.waitForLoadState('load', { timeout: 120_000 });
                return said();
            };
            const open = (id, type = finish_world_js_1.FINISHED) => page.goto(`${w.origin}/?surface=${encodeURIComponent(`${part_for_record_designs_js_1.ns}surface.${type}_detail`)}&record=${id}&${encodeURIComponent(`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`);
            const set = await w.item('SET');
            const frame = await w.followed('FRAME', 'unit');
            await w.shelf([[set, '20', '96.9']]);
            const job = await w.making('Job 1', frame, '10', [[set, '10']]);
            await w.take(job.recordId);
            const draft = async (quantity, freight) => {
                const { recordId } = await w.world.create(finish_world_js_1.FINISHED, { name: 'Finish', finished_at: w.instant() }, { made_on: job.recordId });
                await w.world.create(`${finish_world_js_1.FINISHED}_lines`, {
                    line_number: '1',
                    quantity,
                    unit: 'EA',
                    ...(freight && { freight }),
                }, { parent: recordId, item: frame, stock_location: w.main });
                return recordId;
            };
            const five = await draft('5');
            const series = async (first, count) => {
                const box = page.locator('[data-several-numbers]').first();
                if ((await box.getAttribute('open')) === null)
                    await box.locator('summary').click();
                await page.getByLabel('Line 1 numbers, first number').fill(first);
                await page.getByLabel('Line 1 numbers, how many').fill(count);
                await page
                    .getByRole('button', { name: 'List the numbers of line 1' })
                    .click();
                await page.waitForLoadState('load');
                return said();
            };
            await t.test('a wrong list is named, and nothing is saved', async () => {
                await open(five);
                await press('Edit');
                strict_1.default.match(await series('F-001', '4'), /add up to 4, and the quantity is 5\. Make them the same/u);
                strict_1.default.match(await series('FRAME', '5'), /does not end in a digit/u);
                strict_1.default.equal((await w.linesOf(finish_world_js_1.FINISHED, five)).length, 1);
            });
            await t.test('five numbers are seen, and saved as lines', async () => {
                strict_1.default.match(await series('F-001', '4'), /add up to 4, and the quantity is 5/u);
                // Only the number that was wrong is typed again.
                const again = page.getByLabel('Line 1 numbers, first number');
                strict_1.default.equal(await again.inputValue(), 'F-001');
                const listed = await series('F-001', '5');
                strict_1.default.match(listed, /5 numbers: F-001, F-002, F-003, F-004, F-005\. Look at them, then save/u);
                strict_1.default.equal((await w.linesOf(finish_world_js_1.FINISHED, five)).length, 1);
                await press('Save draft');
                strict_1.default.equal((await w.linesOf(finish_world_js_1.FINISHED, five)).length, 5, await said());
            });
            await t.test('one yes puts all five into stock', async () => {
                await open(five);
                await press('Mark ready');
                await press('Confirm Mark ready');
                await open(five);
                const read = await press('Put into stock');
                strict_1.default.match(read, /at CAD 484\.50\. That is CAD 96\.90 each\./u);
                for (const number of ['F-001', 'F-005'])
                    strict_1.default.ok(read.includes(number), number);
                await press('Confirm Put into stock');
                strict_1.default.deepEqual(await w.held(frame), ['5', '484.50']);
            });
            await t.test('one that exists is named before the yes', async () => {
                const more = await draft('2');
                await open(more);
                await press('Edit');
                await page
                    .locator('[data-several-numbers] summary')
                    .first()
                    .click();
                await page
                    .getByLabel('Line 1 numbers', { exact: true })
                    .fill('F-005\nF-006');
                await page
                    .getByRole('button', { name: 'List the numbers of line 1' })
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /Number F-005 is in stock already/u);
                strict_1.default.equal((await w.linesOf(finish_world_js_1.FINISHED, more)).length, 1);
                strict_1.default.deepEqual(await w.held(frame), ['5', '484.50']);
            });
            await t.test('an amount of the whole line is not copied', async () => {
                const two = await draft('2', '100');
                await open(two);
                await press('Edit');
                strict_1.default.match(await series('F-101', '2'), /also says Freight 100(?:\.00)?, and it would stand on each of the 2 lines/u);
                await page.getByLabel('Line 1 freight', { exact: true }).fill('');
                strict_1.default.match(await series('F-101', '2'), /2 numbers: F-101, F-102/u);
                // Typed again before the save: refused there too.
                await page
                    .getByLabel('Line 1 freight', { exact: true })
                    .fill('100');
                strict_1.default.match(await press('Save draft'), /Nothing was saved.*Freight/u);
                strict_1.default.equal((await w.linesOf(finish_world_js_1.FINISHED, two)).length, 1);
                await page.getByLabel('Line 1 freight', { exact: true }).fill('');
                await press('Save draft');
                strict_1.default.equal((await w.linesOf(finish_world_js_1.FINISHED, two)).length, 2);
            });
            await t.test('five of an order line stay five of it', async () => {
                const pump = await w.followed('PUMP', 'unit');
                const order = await w.order('Order 1', [
                    { item: pump, quantity: '5', rate: '40' },
                ]);
                const { recordId: truck } = await w.world.create(part_for_record_designs_js_1.ARRIVAL, { name: 'Truck', currency: 'CAD', received_at: w.instant() }, { source: order.recordId, location: w.main });
                await w.world.create(`${part_for_record_designs_js_1.ARRIVAL}_lines`, {
                    line_number: '1',
                    description: 'Entry',
                    arrived: '5',
                    unit: 'EA',
                    unit_cost: '40',
                }, {
                    parent: truck,
                    product: pump,
                    origin: order.lines[0],
                    stock_location: w.main,
                });
                await open(truck, part_for_record_designs_js_1.ARRIVAL);
                await press('Edit');
                strict_1.default.match(await series('P-1', '5'), /5 numbers: P-1, P-2, P-3, P-4, P-5/u);
                await press('Save draft');
                strict_1.default.equal((await w.linesOf(part_for_record_designs_js_1.ARRIVAL, truck)).length, 5);
                const taken = async () => (await pool.query(`SELECT coalesce(trim_scale(sum(quantity)),0)::text AS n
                     FROM platform.progress_allocations WHERE source_line_id=$1`, [order.lines[0]])).rows[0].n;
                await w.move(part_for_record_designs_js_1.ARRIVAL, truck, 'mark_ready');
                strict_1.default.equal(await taken(), '5');
                await w.move(part_for_record_designs_js_1.ARRIVAL, truck, 'reopen');
                strict_1.default.equal(await taken(), '0');
                await w.move(part_for_record_designs_js_1.ARRIVAL, truck, 'mark_ready');
                await w.receive(truck);
                // The price of one is the price of each: 5 at 40.00.
                strict_1.default.deepEqual(await w.held(pump), ['5', '200.00']);
            });
            await t.test('BATCH-281: who may not see a value of the line is told that it stays on the first, not which one', async () => {
                const two = await draft('2', '137');
                const at = await w.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, ({ tenantId, environmentId, principalId }) => Promise.resolve({ tenantId, environmentId, principalId }));
                await (await (0, item_cost_people_js_1.rolesOf)(pool, at, at.principalId))({ company: null, without: [] });
                await pool.query(`UPDATE platform.current_policy_roles r SET role_key='staff-business:${CLERK}:'||r.role_id::text
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id,m.environment_id,m.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                    AND m.principal_id=$1 AND m.revoked_at IS NULL`, [at.principalId]);
                await context.addCookies([
                    { name: 'northstar-demo-actor', value: 'buyer', url: w.origin },
                ]);
                await open(two);
                await press('Edit');
                const listed = await series('F-201', '2');
                strict_1.default.match(listed, /2 numbers: F-201, F-202\..*A value of this line that you may not see stays on the first of them only\./u);
                strict_1.default.doesNotMatch(listed, /137/u);
                strict_1.default.doesNotMatch(/2 numbers:.*?first of them only\./u.exec(listed)[0], /freight/iu, 'the hidden value is named');
                await press('Save draft');
                const lines = await w.linesOf(finish_world_js_1.FINISHED, two);
                strict_1.default.equal(lines.length, 2, await said());
                const kept = await Promise.all(lines.map(async (line) => (await w.world.read(`${finish_world_js_1.FINISHED}_lines`, line)).values[(0, part_for_record_designs_js_1.field)(`${finish_world_js_1.FINISHED}_lines_freight`)] ?? null));
                strict_1.default.deepEqual(kept.map(Number).sort(), [0, 137]);
            });
        }
        finally {
            await browser.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
