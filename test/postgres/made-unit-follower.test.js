"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-641 (estimate 220 s)
/**
 * MADE-UNIT-1 beside RECORD-FOLLOWS-1, clicked in a real browser: the record
 * made of a finished piece has a record that follows it (a first check on the
 * day it was made). One press makes both, once, after the person read both; the
 * undo waits for the check by name and then takes the unit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const CHECK = 'custom_check';
const EVEN = [{ difference: '0', first: null }];
const design = () => [
    {
        kind: 'addRecordType',
        label: 'Check',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Day', type: 'date' },
        ],
    },
    {
        kind: 'addLink',
        entity: (0, part_for_record_designs_js_1.entity)(CHECK),
        label: 'Unit',
        target: (0, part_for_record_designs_js_1.entity)(made_unit_world_js_1.UNIT),
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(CHECK),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Not needed' }],
        transitions: [
            {
                label: 'Call off',
                from: 'Planned',
                to: 'Not needed',
                cancels: true,
            },
        ],
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Plan check',
        source: (0, part_for_record_designs_js_1.entity)(made_unit_world_js_1.UNIT),
        target: {
            kind: 'create',
            entity: (0, part_for_record_designs_js_1.entity)(CHECK),
            backLink: (0, part_for_record_designs_js_1.relation)(`${CHECK}_unit`),
            header: [
                { from: (0, part_for_record_designs_js_1.field)(`${made_unit_world_js_1.UNIT}_name`), to: (0, part_for_record_designs_js_1.field)(`${CHECK}_name`) },
                { from: (0, part_for_record_designs_js_1.field)(`${made_unit_world_js_1.UNIT}_made_on`), to: (0, part_for_record_designs_js_1.field)(`${CHECK}_day`) },
            ],
            repeat: 'once',
        },
    },
    {
        kind: 'declareFollower',
        entity: (0, part_for_record_designs_js_1.entity)(made_unit_world_js_1.UNIT),
        madeBy: `${part_for_record_designs_js_1.ns}operation.${made_unit_world_js_1.UNIT}_check_generate`,
        dateFrom: (0, part_for_record_designs_js_1.field)(`${made_unit_world_js_1.UNIT}_made_on`),
        dateTo: (0, part_for_record_designs_js_1.field)(`${CHECK}_day`),
        follows: [`${part_for_record_designs_js_1.ns}state.${CHECK}_planned`],
        callOff: [`${part_for_record_designs_js_1.ns}operation.${CHECK}_action_call_off`],
    },
].reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), (0, made_unit_world_js_1.unitsDesign)());
(0, node_test_1.default)('MADE-UNIT-1: a made record and the one that follows it', { timeout: 1_500_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('made-unit-follower', async ({ connection, pool }) => {
    const w = await (0, made_unit_world_js_1.unitsSteps)(await (0, finish_world_js_1.finishSteps)(await (0, part_for_record_world_js_1.partForRecordService)(design(), undefined, 'made-unit-follower', connection, pool), pool), pool);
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
        page.setDefaultTimeout(150_000);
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
            await page.waitForLoadState('load');
            return said();
        };
        const open = (type, id) => page.goto(`${w.origin}/?surface=${encodeURIComponent(`${part_for_record_designs_js_1.ns}surface.${type}_detail`)}&record=${id}&${encodeURIComponent(`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`);
        const checks = async () => (await w.world.list(`${part_for_record_designs_js_1.ns}query.${CHECK}_list`)).map(({ recordId, values }) => ({
            recordId,
            name: values[(0, part_for_record_designs_js_1.field)(`${CHECK}_name`)],
            day: values[(0, part_for_record_designs_js_1.field)(`${CHECK}_day`)],
        }));
        const cart = await w.byUnit('CART');
        const order = await w.job('Order', cart, '1');
        const finish = await w.piece(order, cart, 'SN-1');
        await open(finish_world_js_1.FINISHED, finish);
        await press('Put into stock');
        // Nothing is done before the person read the second record too.
        const asked = await press('Confirm Put into stock');
        strict_1.default.match(asked, /Nothing is saved yet\. This also changes records that follow: .*Check/u);
        strict_1.default.deepEqual(await w.names(), []);
        strict_1.default.deepEqual(await checks(), []);
        strict_1.default.deepEqual(await w.held(cart), ['0', '0.00']);
        await press('Confirm Put into stock');
        strict_1.default.deepEqual(await w.names(), ['SN-1'], await said());
        strict_1.default.deepEqual(await w.held(cart), ['1', '80.00']);
        const [unit] = await w.units();
        const [check, ...more] = await checks();
        strict_1.default.deepEqual(more, []);
        strict_1.default.deepEqual([check.name, check.day], ['SN-1', unit.made], 'the check follows the day the unit was made');
        await strict_1.default.rejects(w.putIn(finish));
        strict_1.default.equal((await checks()).length, 1);
        // The undo names what follows, and nothing moves until it is gone.
        const undo = await w.undone(finish, '1');
        await open(finish_world_js_1.UNDONE, undo);
        strict_1.default.match(await press('Take out of stock again'), /Equipment “SN-1” was made of this piece, and Check “SN-1” still names it\. Archive that one first/u);
        strict_1.default.deepEqual(await w.held(cart), ['1', '80.00']);
        await w.archive(CHECK, check.recordId);
        await open(finish_world_js_1.UNDONE, undo);
        await press('Take out of stock again');
        await press('Confirm Take out of stock again');
        strict_1.default.deepEqual(await w.names(), [], await said());
        strict_1.default.deepEqual(await checks(), []);
        strict_1.default.deepEqual(await w.held(cart), ['0', '0.00']);
        strict_1.default.deepEqual(await w.reconciled(), EVEN);
    }
    finally {
        await browser.close();
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
