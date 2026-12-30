"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-592 (estimate 90 s)
/**
 * SALES-TAX-T4A on the shipped application: who may enter a tax rule and read
 * it, by exactly the rights that come with "Put account"; one company never
 * sees or changes the rules of another; a change by somebody else in between;
 * and what is refused, in words. Every place, code and kind is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const tax_catalog_js_1 = require("../../packages/postgres-provider/src/tax-catalog.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('SALES-TAX-T4A: who enters a tax rule, and for which company', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('tax-rules-entry', async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const slug = 'tax-rules-entry';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            tenantSlug: slug,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
            const { taxSettings } = app.runtime;
            const as = (actor, work) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, work);
            const said = (work) => work.then(() => 'done', (error) => {
                if (error instanceof tax_catalog_js_1.TaxCatalogRefusal)
                    return error.sentence;
                throw error;
            });
            const company = async (code) => {
                const id = (0, node_crypto_1.randomUUID)();
                const made = await world.invoke('legal_entity_create', {
                    recordId: id,
                    relations: {},
                    values: {
                        [NS + 'field.legal_entity_name']: `Company ${code}`,
                        [NS + 'field.legal_entity_code']: code,
                        [NS + 'field.legal_entity_is_default']: false,
                        [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                return id;
            };
            const [one, two] = [
                await company('RULEONE'),
                await company('RULETWO'),
            ];
            const { tenant, environment, release } = (await pool.query(`SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release
                 FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1`, [slug])).rows[0];
            const buyer = await as('buyer', async (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
            await pool.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1', [buyer]);
            /** The second person holds exactly these rights, in this company. */
            const hold = async (permissions, companyId, during) => {
                const role = (0, node_crypto_1.randomUUID)();
                const membership = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenant, environment, role, `rules-${role.slice(0, 8)}`]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT $1,$2,$3,g->>0,g->>1 FROM jsonb_array_elements(
                   north_star_internal.staff_selected_grants(platform.document_app($1,$2,$4),$5,false)) g`, [tenant, environment, role, release, JSON.stringify(permissions)]);
                await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)', [tenant, environment, membership, buyer, role, companyId]);
                // Also when the case fails, so that the next one starts without it.
                during.after(async () => {
                    await pool.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE membership_id=$1', [membership]);
                });
            };
            await pool.query("INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'p1','Place 1')", [tenant, environment]);
            await pool.query(`INSERT INTO platform.tax_catalog_codes(tenant_id,environment_id,code_id,code,label,active,latest_version)
             VALUES ($1,$2,gen_random_uuid(),'X1','X1',true,0),($1,$2,gen_random_uuid(),'X2','X2',true,0),($1,$2,gen_random_uuid(),'OLD','Old',false,0)`, [tenant, environment]);
            const look = (actor, of, over = {}) => as(actor, (view) => taxSettings.review(view, 'putRule', {
                companyId: of,
                kind: 'Work',
                placeId: 'p1',
                effectiveFrom: '2026-01-01',
                code: 'X1',
                ...over,
            }, of));
            const yes = (actor, looked, of) => as(actor, (view) => taxSettings.confirm(view, looked, of));
            const enter = async (actor, of, over) => yes(actor, await look(actor, of, over), of);
            const rules = async (of, actor = 'manager') => (await as(actor, (view) => taxSettings.readSettings(view, of))).rules.map(({ kind, code, counts }) => [kind, code, counts]);
            await t.test('a person who may put accounts in one company enters and reads the rules of that one only', async (during) => {
                await enter('manager', two, { kind: 'Secret', code: 'X2' });
                await hold([`${NS}permission.bookkeeping_account_put`], one, during);
                await enter('buyer', one);
                strict_1.default.deepEqual(await rules(one, 'buyer'), [['Work', 'X1', true]], 'the rules of another company are shown');
                strict_1.default.match(await said(look('buyer', two)), /You may not change this tax setting/u, 'a rule was entered for another company');
                strict_1.default.match(await said(rules(two, 'buyer')), /You may not see the tax settings of this company/u);
                const history = (await as('buyer', (view) => taxSettings.readSettings(view, one))).history;
                strict_1.default.doesNotMatch(JSON.stringify(history), /Secret/u, 'the history tells a rule of another company');
            });
            await t.test('a review for the own company never confirms a rule of another', async (during) => {
                await hold([`${NS}permission.bookkeeping_account_put`], one, during);
                const theirs = await look('manager', two);
                strict_1.default.match(await said(yes('buyer', theirs, one)), /already confirmed, or it is not yours/u);
            });
            await t.test('a person without that right enters and reads none', async (during) => {
                const all = (await pool.query(`SELECT p->>'permissionId' AS id FROM jsonb_array_elements(platform.document_app($1,$2,$3)->'permissions') p
                    WHERE p->>'lifecycle'='active' AND p->>'permissionId'<>$4`, [
                    tenant,
                    environment,
                    release,
                    `${NS}permission.bookkeeping_account_put`,
                ])).rows.map(({ id }) => id);
                await hold(all, null, during);
                strict_1.default.match(await said(look('buyer', one)), /You may not change this tax setting/u, 'a rule was entered without the right to put accounts');
                strict_1.default.match(await said(rules(one, 'buyer')), /You may not see the tax settings/u);
            });
            await t.test('somebody else changed the same rule in between: the second yes is told; another kind is not in the way', async () => {
                const mine = await look('manager', one, { code: 'X2' });
                const beside = await look('manager', one, { kind: 'Goods' });
                await enter('manager', one, { kind: ' work ', code: null });
                strict_1.default.match(await said(yes('manager', mine, one)), /Somebody else changed this after you looked at it/u, 'a rule replaced one that nobody had seen');
                await yes('manager', beside, one);
                strict_1.default.deepEqual(await rules(one), [
                    ['Goods', 'X1', true],
                    ['work', null, true],
                    ['Work', 'X1', false],
                ], 'the rules of this company are not listed as they were entered');
            });
            await t.test('what cannot be a rule is refused in words', async () => {
                const refused = async (over) => said(enter('manager', one, over));
                strict_1.default.match(await refused({ placeId: 'p9' }), /This place is not in the list/u);
                for (const code of ['X9', 'OLD'])
                    strict_1.default.match(await refused({ code }), /not in the list, or it is no longer used/u, 'a rule names a code nobody can use');
                for (const over of [
                    { kind: '  ' },
                    { effectiveFrom: '2026-02-30' },
                    { more: 'x' },
                ])
                    strict_1.default.match(await refused(over), /Check the rule/u);
                strict_1.default.match(await said(look('manager', (0, node_crypto_1.randomUUID)())), /not an active company of yours/u);
            });
        }
        finally {
            await app.close();
        }
    });
});
