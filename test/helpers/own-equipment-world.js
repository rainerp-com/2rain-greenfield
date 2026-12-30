"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNIT = void 0;
exports.ownEquipmentDesign = ownEquipmentDesign;
exports.ownEquipmentWorld = ownEquipmentWorld;
/**
 * MADE-COST-1: a business that makes carts, keeps them in stock and lets its
 * own ones out on visits (the fleet of stock-finish-fleet.test.ts), with the
 * two acts of own equipment on the unit's page and an asset register.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("./engine-press.js");
const finish_world_js_1 = require("./finish-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const unit_stock_world_js_1 = require("./unit-stock-world.js");
exports.UNIT = 'custom_equipment';
/** The design, and what its two buttons are called in it. */
function ownEquipmentDesign(more = (one) => one) {
    const base = more((0, finish_world_js_1.finishBase)());
    const making = (0, part_for_record_designs_js_1.changed)(base, (0, finish_world_js_1.finishChange)(base));
    const booking = (0, index_js_1.draftStockedBooking)(making, 'Visit', {
        record: 'Equipment',
        itemLink: 'Stock item',
        homeLink: 'Available at',
        outLink: 'Out at',
    });
    strict_1.default.ok(booking);
    // The company lets the place of a unit change on a saved record.
    const [role] = (0, index_js_1.slotStockTargets)((0, part_for_record_designs_js_1.changed)(making, booking));
    let design = (0, part_for_record_designs_js_1.changed)(making, {
        kind: 'changeSet',
        patches: [
            ...booking
                .patches,
            ...(0, index_js_1.draftSlotStock)([role], {
                action: 'linkStock',
                slotId: role.slotId,
                item: `${part_for_record_designs_js_1.ns}relation.${exports.UNIT}_stock_item`,
                location: `${part_for_record_designs_js_1.ns}relation.${exports.UNIT}_available_at`,
                outLocation: `${part_for_record_designs_js_1.ns}relation.${exports.UNIT}_out_at`,
                placeChanges: true,
            }),
        ],
    });
    const put = (kind) => {
        const option = (0, popup_actions_js_1.allPopupOptions)(design).find((one) => one.surface === `${part_for_record_designs_js_1.ns}surface.${exports.UNIT}_detail` &&
            one.engine?.kind === kind);
        strict_1.default.ok(option, `${kind} is not offered on what stands for a unit`);
        const made = (0, popup_revision_js_1.popupCommand)([option], {
            option: (0, popup_revision_js_1.popupOptionId)(option),
            inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
            label: kind,
        });
        // The same design every time it is made: a button's ID is drawn by chance.
        let n = 0;
        const fixed = JSON.parse(JSON.stringify(made).replaceAll(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu, () => `00000000-0000-4000-8000-${kind === 'backToStock' ? '1' : '2'}${String((n += 1)).padStart(11, '0')}`));
        design = (0, part_for_record_designs_js_1.changed)(design, fixed);
        return fixed.actionId;
    };
    const buttons = {
        becomeEquipment: put('becomeEquipment'),
        backToStock: put('backToStock'),
    };
    return { design, buttons };
}
async function ownEquipmentWorld(slug, connection, pool, 
/** What else the company set up before. */
more) {
    const { design, buttons } = ownEquipmentDesign(more);
    const w = await (0, finish_world_js_1.finishWorld)(slug, connection, pool, design);
    const [tenant, environment, company] = w.scope;
    const scope = { tenantId: tenant, environmentId: environment };
    await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
    const account = async (code, role, label) => {
        const id = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$7)', [
            tenant,
            environment,
            company,
            id,
            code,
            `northstar.ledger:role.${role}`,
            label,
        ]);
        return id;
    };
    // Bills that name no account keep going to the one they went to.
    await pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
       SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
        WHERE tenant_id=$1 AND account_code='6000'`, [tenant]);
    await account('1500', 'fixed_asset', 'Equipment');
    const worn = await account('1590', 'accumulated_depreciation', 'Worn');
    const wear = await account('6300', 'expense', 'Depreciation');
    const sold = await account('7900', 'other_expense', 'Sold equipment');
    const manager = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
    await pool.query(`INSERT INTO platform.fixed_asset_account_settings(tenant_id,environment_id,company_id,version,accumulated_account_id,expense_account_id,disposal_account_id,set_by,set_at,invocation_id)
       VALUES ($1,$2,$3,1,$4,$5,$6,$7,now(),gen_random_uuid())`, [tenant, environment, company, worn, wear, sold, manager]);
    for (const name of ['configure', 'depreciate', 'dispose'])
        await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$2,'northstar.ledger:capability.fixed_assets' FROM platform.current_policy_memberships
          WHERE tenant_id=$1 AND principal_id=$3 AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenant, `northstar.ledger:permission.assets_${name}`, manager]);
    const gateway = (0, engine_press_js_1.engineGateway)(w.runtime);
    const pressOf = (act, unit) => ({
        surfaceId: `${part_for_record_designs_js_1.ns}surface.${exports.UNIT}_detail`,
        actionId: buttons[act],
        company: agent_world_js_1.COMPANY,
        recordId: unit,
        rowId: null,
    });
    const read = async (act, unit, values) => {
        const press = pressOf(act, unit);
        const seen = await w.runtime.entry.run(w.manager, (view) => gateway.read(view, press, values));
        return {
            seen,
            text: JSON.stringify(seen),
            done: () => {
                strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen).slice(0, 900));
                return w.runtime.entry.run(w.manager, (view) => gateway.agree(view, press, values ?? {}, seen));
            },
        };
    };
    const agreed = async (...given) => {
        const one = await read(...given);
        const answer = await one.done();
        strict_1.default.equal(answer?.kind, 'done', JSON.stringify(answer).slice(0, 900));
        return one.text;
    };
    const register = async (unit) => (await pool.query(`SELECT a.asset_id::text AS asset,a.cost::text,a.disposed_on::text AS gone,a.withdrawn_at IS NOT NULL AS withdrawn,n.description AS name
           FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id,environment_id,company_id,asset_id)
          WHERE a.record_id=$1 ORDER BY n.asset_number`, [unit])).rows;
    /** So many months ago it became equipment, as if the time had gone by. */
    const monthsAgo = async (unit, months) => {
        const db = await pool.connect();
        try {
            await db.query("SET session_replication_role='replica'");
            await db.query(`UPDATE platform.fixed_assets SET in_service=(date_trunc('month',in_service)-make_interval(months=>$2))::date
          WHERE record_id=$1 AND disposed_on IS NULL AND withdrawn_at IS NULL`, [unit, months]);
        }
        finally {
            await db.query('RESET session_replication_role');
            db.release();
        }
    };
    /** The register's own run, month by month, up to the month before this one. */
    const wornUp = async (unit, each) => {
        const [asset] = (await register(unit)).slice(-1);
        const { rows } = await pool.query(`SELECT to_char(m,'YYYY-MM') AS month FROM platform.fixed_assets a,
         generate_series(date_trunc('month',a.in_service),date_trunc('month',now() AT TIME ZONE 'America/Edmonton')-interval '1 month',interval '1 month') m WHERE a.asset_id=$1 ORDER BY 1`, [asset.asset]);
        for (const { month } of rows)
            await w.scoped((db) => db.query('SELECT platform.fixed_asset_depreciate($1,$2,$3,$4)', [
                company,
                asset.asset,
                month,
                each,
            ]));
        return rows.length;
    };
    const u = await (0, unit_stock_world_js_1.unitStockWorld)(w.world, pool, {
        role: 'equipment',
        values: {},
    });
    /** "Kept at" of a saved unit, changed as its page does. */
    const keptAt = async (unit, target) => {
        const operationId = `${part_for_record_designs_js_1.ns}operation.${exports.UNIT}_available_at_change_place`;
        const input = {
            recordId: unit,
            expectedRevision: (await w.world.read(exports.UNIT, unit)).revision,
            target,
        };
        const { entry, operationGateway, operationMediation } = w.runtime;
        const done = await entry.run(w.manager, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
        }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    /** Pieces and units the program counts at each place, by the place. */
    const counted = async (item, number) => w.scoped(async (db, release) => {
        const { rows } = await db.query(`SELECT place::text,trim_scale(pieces)::text||' for '||units::text AS counts
           FROM north_star_internal.unit_place_counts($1,$2,$3,$4,$5,$6) WHERE pieces<>0 OR units<>0`, [tenant, environment, release, company, item, number]);
        return Object.fromEntries(rows.map((r) => [r.place, r.counts]));
    });
    return {
        ...w,
        u,
        keptAt,
        counted,
        read,
        agreed,
        register,
        monthsAgo,
        wornUp,
        buttons,
        offered: async (unit) => (await w.runtime.entry.run(w.manager, (view) => w.runtime.stepButtons.offered(view, {
            surfaceId: `${part_for_record_designs_js_1.ns}surface.${exports.UNIT}_detail`,
            company: agent_world_js_1.COMPANY,
            recordId: unit,
        }))).map(({ actionId }) => actionId === buttons.becomeEquipment
            ? 'becomeEquipment'
            : 'backToStock'),
    };
}
