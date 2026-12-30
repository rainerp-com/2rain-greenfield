"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-535 (estimate 225 s)
/**
 * PAIRS-FIX-1: an owner clicks an approval onto an order that already takes
 * stock. The form asks in which stages Take works; approval and answer are one
 * saved change, the reviewer reads both, and both go live or neither does.
 * Around it, what the review of such a pair must not let through.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const part_pairs_run_js_1 = require("../helpers/part-pairs-run.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const ORDERS = `northstar.app:entity.${part_pairs_company_js_1.ORDER}`;
/** Orders whose lines take stock in every stage. */
function takingStock() {
    const order = (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)('stock.lines'), (0, part_pairs_run_js_1.partOf)('stage.plain'));
    strict_1.default.ok(typeof order !== 'string');
    const tried = (0, part_pairs_run_js_1.tryParts)(order);
    strict_1.default.equal(tried.stage, 'worked', tried.said);
    const authored = { ...tried.authored, package: (0, part_pairs_company_js_1.shipped)().package };
    return {
        authored,
        compiled: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)),
    };
}
(0, node_test_1.default)('an approval on an order that takes stock is asked for, saved, reviewed and live as one change', async () => {
    let clicks;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm, pool } = f;
            const review = f.review;
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Approval of a move');
            const form = () => o.form('Preview approval');
            await o.fill('Move', 'Orders: Agree', form());
            await o.press('Preview approval');
            // BATCH-267: a stock part; said in words until it is opened by name.
            strict_1.default.match(await page.locator('[data-approval-refusal=move]').innerText(), /has to say in which stages goods may be taken\. It decides about stock, so it is not open here yet\./u);
            strict_1.default.equal(await page.locator('[data-approval-stock]').count(), 0);
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'approvalStock');
            await o.press('Preview approval');
            // Refused, with the one question that is open and nothing chosen.
            strict_1.default.match(await page.locator('[data-approval-refusal=move]').innerText(), /Orders takes stock on its lines, and Take works at every step/u);
            const asked = page.locator('[data-approval-stock]');
            strict_1.default.match(await asked.innerText(), /In which stages may Orders take goods from stock\?/u);
            const answers = asked.locator('select');
            strict_1.default.equal(await answers.count(), 4);
            for (let at = 0; at < 4; at += 1)
                strict_1.default.equal(await answers.nth(at).inputValue(), '');
            await answers.nth(0).selectOption({ label: 'Nothing is taken here' });
            await answers.nth(1).selectOption({ label: 'Take works here' });
            await answers.nth(2).selectOption({ label: 'Nothing is taken here' });
            await answers.nth(3).selectOption({ label: 'Nothing is taken here' });
            await o.press('Preview approval');
            const both = [
                /Orders "Agree": now needs an approval/u,
                /Take works at: every step → Agreed\./u,
            ];
            const preview = await o.text();
            for (const words of both)
                strict_1.default.match(preview, words);
            await o.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
            const saved = await o.text();
            strict_1.default.match(saved, /Draft saved for review/u);
            const { rows } = await pool.query(`SELECT patch_id::text AS patch, convert_from(payload,'UTF8')::jsonb AS change
             FROM platform.customization_patches
            WHERE tenant_id=$1 AND environment_id=$2`, [realm.tenantId, realm.environmentId]);
            strict_1.default.equal(rows.length, 1, 'one change holds both');
            const change = rows[0].change;
            strict_1.default.deepEqual(change.patches.map((one) => one.kind), ['requireApproval', 'extendLifecycle']);
            // This fixture prepares the review as part of the same press.
            await o.press('Send for review', 4 * owner_clicks_js_1.COMPILE_WAIT);
            strict_1.default.match(await o.text(), /Sent for review/u);
            const preparation = (await pool.query(`SELECT preparation_id::text AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`, [rows[0].patch])).rows[0]?.id;
            strict_1.default.ok(preparation, 'the review of the pair was not prepared');
            const terms = async (client) => (await client.query(`SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`, [realm.tenantId, realm.environmentId, preparation])).rows[0].terms;
            // Opened again, the form holds the saved pair.
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            strict_1.default.match(await o.text(), /Your saved approval draft is filled in/u);
            strict_1.default.deepEqual(await page
                .locator('[data-approval-stock] select')
                .evaluateAll((all) => all.map((one) => one.value)), ['no|Draft', 'yes|Agreed', 'no|Done', 'no|Cancelled']);
            const read = await terms(pool);
            for (const words of both)
                strict_1.default.match(JSON.stringify(read?.diff).replaceAll('\\"', '"'), words, 'the reviewer does not read both');
            // Were the stored pair any other, nobody would be asked to approve it.
            const [approval, takes] = change.patches;
            const altered = async (patches) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SET LOCAL session_replication_role = 'replica'");
                    const { rowCount } = await client.query(`UPDATE platform.customization_patches k SET payload=c.bytes, payload_digest=encode(sha256(c.bytes),'hex')
                 FROM (SELECT convert_to($2::jsonb::text,'UTF8') AS bytes) c WHERE k.patch_id=$1`, [rows[0].patch, JSON.stringify({ kind: 'changeSet', patches })]);
                    strict_1.default.equal(rowCount, 1);
                    await client.query("SET LOCAL session_replication_role = 'origin'");
                    return await terms(client);
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            strict_1.default.ok(await altered([approval, takes]), 'the pair itself is shown');
            await (0, staff_parts_js_1.setStaffPart)(f, 'close-kinds', 'approvalStock');
            strict_1.default.equal(await altered([approval, takes]), null, 'the pair is shown although nobody opened that part');
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'approvalStock');
            for (const [what, patches] of [
                ['taken off', [{ ...approval, required: false }, takes]],
                [
                    'with a named approver',
                    [
                        { ...approval, approver: { kind: 'role', roleKey: 'desk' } },
                        takes,
                    ],
                ],
                [
                    'on another record type',
                    [
                        approval,
                        { ...takes, entity: 'northstar.app:entity.custom_jobs' },
                    ],
                ],
                [
                    'with a new stage',
                    [approval, { ...takes, states: [{ label: 'Extra' }] }],
                ],
                [
                    'with a move that holds stock',
                    [
                        approval,
                        {
                            ...takes,
                            stock: {
                                ...takes.stock,
                                moves: [{ action: 'Agree', does: 'holds' }],
                            },
                        },
                    ],
                ],
                ['with a third change', [approval, takes, approval]],
                ['without the approval', [takes, takes]],
            ])
                strict_1.default.equal(await altered(patches), null, what);
            const owner = (await pool.query(`SELECT authored_by::text AS id FROM platform.customization_patches WHERE patch_id=$1`, [rows[0].patch])).rows[0].id;
            await review.approve(preparation, owner);
            await review.activations();
            const live = (await pool.query(`SELECT (SELECT move->'approval' FROM jsonb_array_elements(app->'stateMachines') machine
                       CROSS JOIN LATERAL jsonb_array_elements(machine->'transitions') move
                      WHERE machine->'entity'->>'targetId'=$3 AND move->>'label'='Agree') AS approval,
                    (SELECT op#>'{lineStock,host,takeIn}' FROM jsonb_array_elements(app->'operations') op
                      WHERE op#>>'{lineStock,host,entity}'=$3) AS takes
               FROM (SELECT platform.document_app($1,$2,p.release_id) AS app FROM platform.active_release_pointers p
                      WHERE (p.tenant_id,p.environment_id)=($1,$2)) live`, [realm.tenantId, realm.environmentId, ORDERS])).rows[0];
            strict_1.default.ok(live.approval, 'the approval is not live');
            strict_1.default.deepEqual(live.takes?.states, [
                `northstar.app:state.${part_pairs_company_js_1.ORDER}_agreed`,
            ]);
        }, { drafts: true, initial: takingStock() });
    }
    catch (error) {
        if (error instanceof Error)
            error.message +=
                '\nlast clicked steps:\n' +
                    (clicks?.trace() ?? []).slice(-12).join('\n');
        throw error;
    }
});
