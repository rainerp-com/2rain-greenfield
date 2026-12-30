"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-788 (estimate 90 s)
/**
 * CLOSED-WORDS-1: which lists a person's menu leaves out. Only one that they
 * may open in none of their companies: who sees names, a record by a tick,
 * their own records, or one company of two, has a page there and keeps it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const linked_records_js_1 = require("../../apps/web/src/linked-records.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const N = 'northstar.app:';
const read = (type) => `${N}permission.${type}_read`;
const PARTY = 'party';
(0, node_test_1.default)('the menu leaves out a list only when it opens nowhere', async (t) => {
    const w = await (0, role_reads_world_js_1.roleReadsWorld)('closed-words-menu');
    try {
        const at = [w.tenant, w.environment];
        /** What Ben's menu leaves out, by record type; how often his companies
         * were asked for; how many refusals were written down. */
        const left = async () => {
            const denials = async () => (await w.admin.query("SELECT count(*)::int AS n FROM platform.trust_action_invocations WHERE outcome='DENIED'")).rows[0].n;
            const before = await denials();
            const asked = [];
            const closed = await w.run(w.ben.actor, async (view) => {
                const gateway = w.world.runtime.queryGateway;
                const { surfaces } = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
                const lists = surfaces.filter((one) => one.surfaceRole === 'list');
                const companies = surfaces.find((one) => one.workspace?.entry)
                    .workspace.entry.companyQueryId;
                const found = await (0, linked_records_js_1.closedLists)(view, new Proxy(gateway, {
                    get(target, key) {
                        const value = Reflect.get(target, key, target);
                        if (typeof value !== 'function')
                            return value;
                        return (...args) => {
                            if (key === 'previewEligibility' && args[1] === companies)
                                asked.push(companies);
                            return value.apply(target, args);
                        };
                    },
                }), surfaces, new Set(lists
                    // Its own entry asks about itself, which is another question.
                    .filter((one) => one.dataSourceQueryId !== companies)
                    .map(({ surfaceId }) => surfaceId)));
                return new Set(lists
                    .filter(({ surfaceId }) => found.has(surfaceId))
                    .map((one) => (0, surface_contract_js_1.surfaceSourceEntityId)(view, one)));
            });
            strict_1.default.equal(await denials(), before, 'a refusal nobody met is noted');
            return { closed, asked: asked.length };
        };
        /** One more grant for the only role Ben has now. */
        const alsoGranted = (grants) => Promise.all(grants.map(([permission, resource]) => w.admin.query(`INSERT INTO platform.current_policy_permission_grants
               (tenant_id, environment_id, role_id, permission_id, resource_id)
             SELECT tenant_id, environment_id, role_id, $4, $5
               FROM platform.current_policy_memberships
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [...at, w.ben.principal, permission, resource])));
        const without = (...types) => w.holdsOnly(w.ben, {
            key: 'desk',
            may: (permission) => !types.map(read).includes(permission),
        });
        await t.test('a right that is held nowhere: left out', async () => {
            await without(role_reads_fixture_js_1.JOB, PARTY);
            const { closed, asked } = await left();
            strict_1.default.ok(closed.has((0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB)));
            strict_1.default.ok(closed.has((0, role_reads_fixture_js_1.entity)(PARTY)));
            strict_1.default.ok(!closed.has((0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT)));
            strict_1.default.equal(asked, 1);
        });
        await t.test('only the names of customers: it stays', async () => {
            // The read held in one company alone opens no list that every company
            // shares; with the mark beside it, its names are shown.
            await without(PARTY);
            await w.alsoHolds(w.ben, 'desk', role_reads_world_js_1.COMPANY);
            strict_1.default.ok((await left()).closed.has((0, role_reads_fixture_js_1.entity)(PARTY)));
            await alsoGranted([
                [index_js_1.SHARED_NAMES_PERMISSION_ID, index_js_1.SHARED_NAMES_RESOURCE_ID],
            ]);
            strict_1.default.ok(!(await left()).closed.has((0, role_reads_fixture_js_1.entity)(PARTY)));
        });
        await t.test('customers by a tick alone: it stays', async () => {
            await without(PARTY);
            const { app } = (await w.admin.query('SELECT platform.document_app($1,$2) AS app', at)).rows[0];
            await alsoGranted((0, index_js_1.roleChoiceGrants)(app, {
                applicationPermissions: [],
                choices: ['customers'],
            }));
            strict_1.default.ok(!(await left()).closed.has((0, role_reads_fixture_js_1.entity)(PARTY)));
        });
        await t.test('only their own records: it stays', async () => {
            await w.holdsOnly(w.ben, { key: role_reads_fixture_js_1.TECHNICIAN, may: () => true });
            strict_1.default.ok(!(await left()).closed.has((0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT)));
        });
        await t.test('one company of two: it stays', async () => {
            const other = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke('legal_entity_create', {
                recordId: other,
                values: {
                    [(0, role_reads_fixture_js_1.field)('legal_entity_code')]: 'OTHER',
                    [(0, role_reads_fixture_js_1.field)('legal_entity_name')]: 'Other company',
                    [(0, role_reads_fixture_js_1.field)('legal_entity_status')]: `${N}option.legal_entity_status_active`,
                    [(0, role_reads_fixture_js_1.field)('legal_entity_is_default')]: false,
                },
                relations: {},
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            // Everything but jobs in every company, and jobs in one alone.
            for (const company of [role_reads_world_js_1.COMPANY, other]) {
                await without(role_reads_fixture_js_1.JOB);
                strict_1.default.ok((await left()).closed.has((0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB)));
                await w.alsoHolds(w.ben, 'desk', company);
                strict_1.default.ok(!(await left()).closed.has((0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB)), company);
            }
        });
        await t.test('companies that may not be read: asked once, nothing is left out for them, nothing noted', async () => {
            await without('legal_entity', role_reads_fixture_js_1.JOB, role_reads_fixture_js_1.VISIT);
            const { closed, asked } = await left();
            strict_1.default.equal(asked, 1, 'asked again for every list');
            strict_1.default.ok(!closed.has((0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB)));
        });
    }
    finally {
        await w.close();
    }
});
