"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-239 (estimate 78 s)
/**
 * EVERY-LINKED-1 on PostgreSQL: a line of a design that has three buttons for
 * it, two that bill shares onto two kinds of bill and one that bills it whole
 * (Customize refuses the third now; a design from before may have it). Each
 * press is held where the database itself decides, so both have read that the
 * line is free.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billed_shares_fixture_js_1 = require("../helpers/billed-shares-fixture.js");
const billed_shares_world_js_1 = require("../helpers/billed-shares-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const held_at_js_1 = require("../helpers/held-at.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const many_makers_fixture_js_1 = require("../helpers/many-makers-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const SHARE_BUTTON = 'custom_project_share_bill_generate';
const WHOLE_BUTTON = 'custom_project_whole_bill_generate';
(0, node_test_1.default)('whichever button and kind of bill: a line is never billed above 100 %', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('billed-shares-buttons', async ({ connection, pool }) => {
        const authored = (0, many_makers_fixture_js_1.designed)([(0, billed_shares_fixture_js_1.types)(), (0, billed_shares_fixture_js_1.shares)(), (0, billed_shares_fixture_js_1.wholeButton)()]);
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored)),
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'billed-shares-buttons',
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            const { project, press, said, issue, kept, left, page, supplied, customer, } = await (0, billed_shares_world_js_1.sharesWorld)(runtime, pool, String(connection.database));
            const { tenantId: tenant, environmentId } = runtime.identity;
            /** 40 % by the first button and another press, both up to the key. */
            const atOnce = (p, ...[upTo, button]) => (0, held_at_js_1.heldAt)(pool, `northstar.openitem.origin:${tenant}:${environmentId}:${p.lines[0]}`, () => [said(press(p, ['40'])), said(press(p, upTo, button))]);
            const refused = (answers) => answers.filter((one) => one !== 'done');
            await t.test('one after the other: a second kind of bill gets the rest, no more', async () => {
                const p = await project('Quay', [['Stairs', '1000', '100']]);
                const first = (await press(p, ['60'])).documentId;
                strict_1.default.equal(await issue(first, '600'), 'succeeded');
                strict_1.default.match(await said(press(p, ['60'], SHARE_BUTTON)), /Nothing new to bill on Quay\./u, 'two buttons billed one share twice');
                strict_1.default.equal((await press(p, ['100'], SHARE_BUTTON)).drafted, 1);
                strict_1.default.deepEqual(await kept(p.lines[0]), [
                    ['0', '60', '100000', '60000', '6000'],
                    ['60', '40', '100000', '40000', '4000'],
                ]);
                strict_1.default.match(await said(press(p, [], WHOLE_BUTTON)), /Stairs on Quay is already billed on the draft share bill of CAD 400\.00 \(it has no number yet\), so it is not billed here\./u);
                const w = await project('Mole', [['Stones', '700']]);
                await press(w, [], WHOLE_BUTTON);
                strict_1.default.match(await said(press(w, ['10'])), /Stones on Mole is already billed on .*, so it is not billed here\./u);
            });
            await t.test('two share buttons at once: one of them bills the 40 %', async () => {
                const p = await project('Lock', [['Gates', '1000', '100']]);
                const answers = await atOnce(p, ['40'], SHARE_BUTTON);
                strict_1.default.equal((await kept(p.lines[0])).length, 1, `one share was billed by two buttons: ${answers.join(' | ')}`);
                strict_1.default.match(refused(answers).join(''), /^Somebody else billed a share of this line at the same moment\. Nothing was billed\./u);
            });
            await t.test('a share and the whole line at once: one of them bills it', async () => {
                const p = await project('Weigh house', [['Floor', '1000']]);
                const answers = await atOnce(p, [], WHOLE_BUTTON);
                strict_1.default.equal(refused(answers).length, 1, 'a line was billed whole and in shares');
                strict_1.default.match(refused(answers).join(''), /already billed another way, in full or by what was taken\./u);
            });
            await t.test('the database itself: no share above 100 %, the amount or the deposit, none in another currency or to another customer', async () => {
                const p = await project('Ferry', [['Ramp', '1000', '100']]);
                const line = p.lines[0];
                await press(p, ['60']);
                strict_1.default.equal(await supplied(line, {}), 'supplied');
                for (const [change, why] of [
                    [{ sharePercent: 41 }, 'above 100 %'],
                    [{ shareMinor: 40_001 }, 'above the agreed amount'],
                    [
                        { sharePercent: 40, shareMinor: 39_999 },
                        'a cent short at 100 %',
                    ],
                    [{ shareDepositMinor: 4_001 }, 'above the agreed deposit'],
                ])
                    strict_1.default.equal(await supplied(line, change), 'openItem.supplyOverAgreed', `the database let a share stand: ${why}`);
                strict_1.default.equal(await supplied(line, { currency: 'USD' }), 'openItem.supplyOtherParty', 'the database let one line be billed in two currencies');
                strict_1.default.equal(await supplied(line, { counterpartyId: await customer('B') }), 'openItem.supplyOtherParty', 'the database let one line be billed to two customers');
                strict_1.default.equal((await kept(line)).length, 1);
            });
            await t.test('a line billed the other way before: nothing twice, and nothing out of sight', async () => {
                const w = await project('Hoist', [
                    ['Drum', '10000'],
                    ['Hook', '500'],
                ]);
                // Whole before, and its button bills shares now.
                await press(w, [], WHOLE_BUTTON);
                strict_1.default.match(await page(w.id), /Drum\s*Billed whole, on a draft\. Nothing is left to bill\./u);
                strict_1.default.deepEqual(await left(w.id), { status: 'none' });
                // Shares before, and its button bills whole lines now.
                const s = await project('Crane', [['Mast', '10000']]);
                await press(s, ['40']);
                strict_1.default.deepEqual(await left(s.id, 'Whole phases'), { status: 'open', amount: 'CAD 6000.00' }, 'what is not billed yet went out of sight');
            });
            await t.test('a share on the draft of another button is removed from it, not voided', async () => {
                const p = await project('Slab', [['Pour', '1000']]);
                await press(p, ['40']);
                strict_1.default.match(await said(press(p, ['30'], SHARE_BUTTON)), /is billed up to 40 % \(400\.00\) already, which is more than you typed\. Type a higher percent, or remove it from the draft invoice of CAD 400\.00 \(it has no number yet\) first\./u);
            });
            await t.test('another company is told of no share', async () => {
                const p = await project('Slip', [['Winch', '1000']]);
                await press(p, ['40']);
                const seenBy = async (company) => {
                    const asking = await pool.connect();
                    try {
                        await asking.query('BEGIN');
                        await asking.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)`, [tenant, environmentId]);
                        return (await asking.query('SELECT 1 FROM platform.open_item_shares_of($1,$2::uuid[])', [company, p.lines])).rowCount;
                    }
                    finally {
                        await asking.query('ROLLBACK');
                        asking.release();
                    }
                };
                strict_1.default.deepEqual([await seenBy(agent_world_js_1.COMPANY), await seenBy((0, node_crypto_1.randomUUID)())], [1, 0], 'the bills of one company were told to another');
            });
            await t.test('the figures kept with a bill never change, not even by hand', async () => {
                const p = await project('Berth', [['Fender', '1000']]);
                await press(p, ['40']);
                for (const change of [
                    'share_percent = 10',
                    'share_minor = 1',
                    'share_agreed_minor = 90000',
                ])
                    await strict_1.default.rejects(pool.query(`UPDATE platform.open_item_supplied_lines SET ${change} WHERE share_line_id = $1`, [p.lines[0]]), /openItem\.suppliedImmutable/u, 'a figure of a bill was changed after it');
            });
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
