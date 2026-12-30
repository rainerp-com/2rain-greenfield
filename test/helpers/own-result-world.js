"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.words = void 0;
exports.ownResults = ownResults;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const own_result_design_js_1 = require("./own-result-design.js");
const result_marks_design_js_1 = require("./result-marks-design.js");
/**
 * ONE-SHOP-ROLE-1: a list of shops whose link “Manager” names a person, and a
 * person who has nothing but the tick. A shop is only an example.
 */
__exportStar(require("./own-result-design.js"), exports);
/** `actor` holds the tick in `company` and nothing else at all. */
async function ownResults(w, actor = 'buyer') {
    const [tenant, environment] = w.scope;
    const run = (work, as = actor) => w.app.entry.run({ headers: { cookie: `northstar-demo-actor=${as}` } }, async (view) => work(view));
    const principal = await run((view) => view.principalId);
    const party = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        for (const [operation, input] of [
            [
                'party_create',
                {
                    recordId,
                    values: {
                        [`${result_marks_design_js_1.NS}field.party_name`]: name,
                        [`${result_marks_design_js_1.NS}field.party_number`]: `W-${recordId.slice(0, 8)}`,
                    },
                    relations: {},
                },
            ],
            [
                'party_role_create',
                {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [`${result_marks_design_js_1.NS}field.party_role_kind`]: `${result_marks_design_js_1.NS}option.worker`,
                        [`${result_marks_design_js_1.NS}field.party_role_status`]: `${result_marks_design_js_1.NS}option.active`,
                    },
                    relations: { [`${result_marks_design_js_1.NS}relation.party_role_party`]: recordId },
                },
            ],
        ]) {
            const made = await w.world.invoke(operation, input);
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        }
        return recordId;
    };
    await w.pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,'Ben Okafor','attended','active') ON CONFLICT DO NOTHING`, [tenant, environment, principal, (0, node_crypto_1.randomBytes)(32)]);
    const person = await party('Ben Okafor');
    await w.pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$3)`, [tenant, environment, principal, own_result_design_js_1.PARTY, person]);
    await w.pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [tenant, environment, principal]);
    /** A role of the company with these ticks, as its version would hold it. */
    const give = async (company, choices = ['ownResult'], applicationPermissions = []) => {
        const role = (0, node_crypto_1.randomUUID)();
        await w.pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3::uuid,'staff-business:shop:'||$3::text)`, [tenant, environment, role]);
        await w.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT $1,$2,$3,g->>0,g->>1 FROM platform.active_release_pointers p
           CROSS JOIN LATERAL (SELECT platform.document_app($1,$2,p.release_id) AS app) a
           CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.staff_choice_grants(a.app,$4::jsonb)
             ||coalesce(north_star_internal.staff_selected_grants(a.app,$4::jsonb->'applicationPermissions',false),'[]')) g
          WHERE (p.tenant_id,p.environment_id)=($1,$2) ON CONFLICT DO NOTHING`, [
            tenant,
            environment,
            role,
            JSON.stringify({ applicationPermissions, choices }),
        ]);
        await w.pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
         VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [tenant, environment, principal, role, company]);
        return () => w.pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE role_id=$1 AND revoked_at IS NULL`, [role]);
    };
    // The projection is read as the tenant itself, set for one statement.
    const [at] = (await w.pool.query(`WITH tenant AS MATERIALIZED (SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true))
       SELECT s->>'physicalTableName' AS tbl,r#>>'{relationColumn,physicalName}' AS col,
           (SELECT k->>'physicalName' FROM jsonb_array_elements(s->'columns') k WHERE k->>'canonicalFieldId'='northstar.app:field.custom_shop_name') AS name FROM tenant CROSS JOIN platform.active_release_pointers p
         CROSS JOIN LATERAL north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') plan
         CROSS JOIN LATERAL jsonb_array_elements(plan->'relations') r
         JOIN LATERAL jsonb_array_elements(plan->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
        WHERE (p.tenant_id::text,p.environment_id::text)=($1,$2) AND r->>'relationId'=$3`, [tenant, environment, own_result_design_js_1.SHOP_MANAGER])).rows;
    const nameColumn = at.name;
    /** The shop names this person, or nobody. */
    const named = (shop, who = person) => w.pool.query(`UPDATE north_star_module."${at.tbl}" SET "${at.col}"=$2 WHERE record_id=$1`, [shop, who]);
    const page = (query = {}, as = actor) => run((view) => (0, surface_runtime_js_1.renderMyResult)(view, new URL(`http://app/?${new URLSearchParams({ myResult: '', ...query }).toString()}`), w.app), as);
    return { run, principal, party, person, give, named, page, nameColumn };
}
/** The words of a page's own section, each cell between bars. */
const words = (html) => (/<section class="panel open-accounts">[\s\S]*<\/section>/u.exec(html)?.[0] ?? '')
    .replaceAll(/<\/(?:td|th|h1|h2|p|li)>/gu, ' | ')
    .replaceAll(/<[^>]*>/gu, '')
    // The parts of a second it was read at, whose digits are chance.
    .replaceAll(/(T\d\d:\d\d:\d\d)\.\d+/gu, '$1')
    .replaceAll(/\s+/gu, ' ')
    .trim();
exports.words = words;
