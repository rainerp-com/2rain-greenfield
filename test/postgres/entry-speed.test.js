"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-856 (estimate 200 s)
/**
 * ENTRY-SPEED-1: opening a list proves the company by one record of it, not by
 * all. Who may open what is judged against the way it was before: the whole
 * list read to its end, for every list and page a design has, and for each kind
 * of person. The types are test words (kilns, glazes) that no code knows. No
 * time is asked, only what PostgreSQL read by its own account.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const workspace_entry_js_1 = require("../../apps/web/src/workspace-entry.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const figure_lists_world_js_1 = require("../helpers/figure-lists-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const RECORDS = 1_000;
const N = 'northstar.app:';
const GLAZES = `${N}surface.${figure_lists_world_js_1.GLAZE}_list`;
/** What a statement took of a table: rows, thrown away ones with them, and
 * pages; and the most that any step of it handled. */
function took(node, table) {
    const own = node['Relation Name'] === table;
    const loops = node['Actual Loops'];
    const all = {
        rows: own
            ? loops * (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0))
            : 0,
        pages: own
            ? (node['Shared Hit Blocks'] ?? 0) + (node['Shared Read Blocks'] ?? 0)
            : 0,
        most: loops * node['Actual Rows'],
    };
    for (const part of node.Plans ?? []) {
        const { rows, pages, most } = took(part, table);
        all.rows += rows;
        all.pages += pages;
        all.most = Math.max(all.most, most);
    }
    return all;
}
/** Every statement over one table, while something listens. In place before the
 * application is, which keeps the way to ask it finds. */
let heard = null;
const prototype = pg_1.default.Client.prototype;
const asked = prototype.query;
prototype.query = function (...of) {
    const [given, values] = of;
    const config = given;
    const text = typeof given === 'string' ? given : config?.text;
    const into = heard;
    if (into === null ||
        !text?.includes(into.table) ||
        !/^\s*(?:SELECT|WITH)\b/u.test(text) ||
        typeof of.at(-1) === 'function')
        return asked.apply(this, of);
    return (async () => {
        const { rows } = (await asked.call(this, `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${text}`, values ?? config.values));
        into.took.push(took(rows[0]['QUERY PLAN'][0].Plan, into.table));
        return asked.apply(this, of);
    })();
};
async function watched(table, run) {
    const listening = { table, took: [] };
    heard = listening;
    try {
        return {
            answer: await run(),
            took: listening.took,
        };
    }
    finally {
        heard = null;
    }
}
(0, node_test_1.default)('ENTRY-SPEED-1: a company is opened by one record, for whom it was before', { timeout: 900_000 }, async (t) => {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('entry-speed', (0, figure_lists_world_js_1.figureListsRelease)((0, role_reads_fixture_js_1.hide)(figure_lists_world_js_1.GLAZE, (0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.GLAZE}_nickname`))));
    const gateway = w.world.runtime.queryGateway;
    const { rows: pointers } = await w.admin.query(`SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
       FROM platform.active_release_pointers WHERE tenant_id = $1`, [w.tenant]);
    const storage = pointers[0].plan;
    const kiln = (0, figure_lists_world_js_1.tableOf)(storage, figure_lists_world_js_1.KILN);
    const surfaces = await w.run(w.ana.actor, async (view) => (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.filter(({ lifecycle, workspace }) => lifecycle === 'active' && workspace?.entry));
    const surfaceOf = (id) => {
        const found = surfaces.find(({ surfaceId }) => surfaceId === id);
        strict_1.default.ok(found, `no page ${id}`);
        return found;
    };
    // One of each: the same question asked for another page says nothing more.
    const kinds = [
        ...new Map(surfaces.map((one) => [
            JSON.stringify([
                one.workspace.entry.authorizationQueryId,
                one.surfaceRole,
                Boolean(one.launcher),
            ]),
            one,
        ])).values(),
    ];
    strict_1.default.ok(kinds.length > 20, String(kinds.length));
    /** As it was before: a company is open to whom its whole list answers. */
    const wholeList = async (view, surface) => {
        const policy = surface.workspace.entry;
        const open = [];
        const refused = [];
        for (const { recordId, values } of await (0, workspace_entry_js_1.workspaceList)(view, gateway, policy.companyQueryId, null).catch(() => [])) {
            if (values[policy.companyStateFieldId] !== policy.activeStateId)
                continue;
            try {
                if (!surface.launcher)
                    await (0, workspace_entry_js_1.workspaceList)(view, gateway, policy.authorizationQueryId, recordId);
                open.push(recordId);
            }
            catch (error) {
                if (error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError)
                    refused.push(recordId);
            }
        }
        return { open, refused };
    };
    const enter = (view, surface, company) => {
        const url = new URL('http://entry.local/');
        if (company)
            url.searchParams.set(scopeOf(surface), company);
        return (0, workspace_entry_js_1.resolveWorkspaceEntry)(view, surface, url, gateway);
    };
    const scopes = new Map();
    const scopeOf = (surface) => scopes.get(surface.surfaceId);
    await w.run(w.ana.actor, async (view) => {
        for (const one of [...kinds, surfaceOf(figure_lists_world_js_1.KILNS), surfaceOf(GLAZES)])
            scopes.set(one.surfaceId, (await (0, workspace_entry_js_1.resolveWorkspaceEntry)(view, one, new URL('http://entry.local/'), gateway)).parameter);
    });
    const NOWHERE = (0, node_crypto_1.randomUUID)();
    /** What a list says of each company: offered, "Not yours to open", or that
     * there is no such company for this person. */
    const says = (who, id, others = []) => w.run(who.actor, async (view) => {
        const said = [];
        for (const company of [agent_world_js_1.COMPANY, w.companyB, NOWHERE, ...others]) {
            const entry = (await enter(view, surfaceOf(id), company));
            said.push(entry.closed ? 'not yours' : entry.invalid ? 'unknown' : 'open');
        }
        return said;
    });
    /** Every kind of page, and for each person's rights as they stand. */
    const asBefore = async (who, what) => {
        await w.run(who.actor, async (view) => {
            for (const surface of kinds) {
                const before = await wholeList(view, surface);
                const at = `${what}: ${surface.surfaceId}`;
                const entry = (await enter(view, surface));
                strict_1.default.deepEqual(entry.options.map(({ recordId }) => recordId), before.open, at);
                for (const company of [agent_world_js_1.COMPANY, w.companyB, NOWHERE]) {
                    const typed = (await enter(view, surface, company));
                    strict_1.default.equal(typed.invalid, !before.open.includes(company), at);
                    strict_1.default.equal(typed.closed, !typed.shared && before.refused.includes(company), at);
                }
            }
        });
    };
    const kilnRight = (id) => id.includes(figure_lists_world_js_1.KILN);
    /** Ben's roles, each held in one company alone, or in every (null). */
    const benHolds = async (...roles) => {
        await w.holdsOnly(w.ben, ...roles.map(({ may }, at) => ({ key: `role-${String(at)}`, may })));
        for (const [at, { company }] of roles.entries())
            await w.admin.query(`UPDATE platform.current_policy_memberships m SET legal_entity_id = $4
           FROM platform.current_policy_roles r
          WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
            AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
            AND m.revoked_at IS NULL AND r.role_key LIKE $5`, [
                w.tenant,
                w.environment,
                w.ben.principal,
                company,
                `staff-business:role-${String(at)}:%`,
            ]);
    };
    await t.test('lists without a record open as they did', async () => {
        strict_1.default.deepEqual(await says(w.ana, figure_lists_world_js_1.KILNS), ['open', 'open', 'unknown']);
        await asBefore(w.ana, 'who may do all, nothing written yet');
    });
    const closed = (0, node_crypto_1.randomUUID)();
    const made = await w.invokeAs(w.ana, 'legal_entity_create', {
        recordId: closed,
        values: {
            [(0, role_reads_fixture_js_1.field)('legal_entity_code')]: 'ES-C',
            [(0, role_reads_fixture_js_1.field)('legal_entity_name')]: 'Company C',
            [(0, role_reads_fixture_js_1.field)('legal_entity_is_default')]: false,
            [(0, role_reads_fixture_js_1.field)('legal_entity_status')]: `${N}option.legal_entity_status_archived`,
        },
    });
    strict_1.default.equal(made.outcome, 'succeeded');
    const writer = await w.admin.connect();
    await writer.query('SET session_replication_role = replica');
    await (0, figure_lists_world_js_1.fillFigureLists)(writer, storage, {
        tenant: w.tenant,
        environment: w.environment,
        otherCompany: w.companyB,
        keepers: [w.ana.worker, w.ben.worker],
    }, RECORDS);
    await t.test('who may do all', async () => {
        strict_1.default.deepEqual(await says(w.ana, figure_lists_world_js_1.KILNS, [closed]), [
            'open',
            'open',
            'unknown',
            'unknown',
        ]);
        await asBefore(w.ana, 'who may do all');
    });
    await t.test('who sees only their own, with some, with none, and linked to nobody', async () => {
        const own = () => w.run(w.ben.actor, async (view) => (await (0, figure_lists_world_js_1.listAsker)(gateway, view)({ surface: figure_lists_world_js_1.KILNS })).total);
        strict_1.default.equal(await own(), 50);
        // Of glazes a field is kept from him, and there is none of them.
        strict_1.default.deepEqual(await says(w.ben, GLAZES), [
            'open',
            'open',
            'unknown',
        ]);
        strict_1.default.deepEqual(await says(w.ben, figure_lists_world_js_1.KILNS), ['open', 'open', 'unknown']);
        await asBefore(w.ben, 'own records');
        const keeper = kiln.link((0, role_reads_fixture_js_1.relation)(`${figure_lists_world_js_1.KILN}_keeper`));
        await w.admin.query(`UPDATE ${kiln.name} SET ${keeper} = $1 WHERE ${keeper} = $2`, [w.ana.worker, w.ben.worker]);
        strict_1.default.equal(await own(), 0);
        strict_1.default.deepEqual(await says(w.ben, figure_lists_world_js_1.KILNS), ['open', 'open', 'unknown']);
        await w.admin.query(`UPDATE platform.staff_record_links SET unlinked_at = clock_timestamp(), unlinked_by = linked_by
            WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND unlinked_at IS NULL`, [w.tenant, w.environment, w.ben.principal]);
        strict_1.default.deepEqual(await says(w.ben, figure_lists_world_js_1.KILNS), ['open', 'open', 'unknown']);
    });
    await t.test('one entry is one short question for each company', async () => {
        for (const [who, what] of [
            [w.ana, 'all'],
            [w.ben, 'their own'],
        ]) {
            const { answer, took: read } = await watched(kiln.found.physicalTableName, () => w.run(who.actor, (view) => enter(view, surfaceOf(figure_lists_world_js_1.KILNS))));
            strict_1.default.equal(answer.options.length, 2);
            strict_1.default.equal(read.length, 2, `${what}: the list was read page by page`);
            if (who === w.ana)
                for (const { rows, pages } of read)
                    strict_1.default.ok(rows <= 1 && pages <= 8, `${String(rows)} records on ${String(pages)} pages were read to open a company`);
        }
    });
    await t.test('who has no right to a list learns nothing of what is in it', async () => {
        await benHolds({ company: null, may: (id) => !kilnRight(id) });
        strict_1.default.deepEqual(await says(w.ben, figure_lists_world_js_1.KILNS), ['not yours', 'not yours', 'unknown'], 'a refused company was opened');
        await asBefore(w.ben, 'no right to one type');
        const { rows } = await w.admin.query(`SELECT (SELECT record_id FROM ${kiln.name} WHERE legal_entity_id = $1 LIMIT 1) AS here,
                (SELECT record_id FROM ${kiln.name} WHERE legal_entity_id = $2 LIMIT 1) AS there`, [agent_world_js_1.COMPANY, w.companyB]);
        const { here, there } = rows[0];
        const detail = surfaces.find(({ surfaceId }) => surfaceId === `${N}surface.${figure_lists_world_js_1.KILN}_detail`);
        const page = async (who, recordId, company = agent_world_js_1.COMPANY) => {
            const { answer, took: read } = await watched(kiln.found.physicalTableName, () => w.run(who.actor, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?${String(new URLSearchParams({
                surface: detail.surfaceId,
                record: recordId,
                [scopeOf(surfaceOf(figure_lists_world_js_1.KILNS)).replace('_list_', '_get_')]: company,
            }))}`, w.world.runtime)));
            return {
                read: read.length,
                status: answer.statusCode,
                html: answer.html
                    .replaceAll(recordId, 'RECORD')
                    .replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu, 'ID'),
            };
        };
        // One that is there, one of another company, and one that is nowhere.
        const [real, far, none] = [
            await page(w.ben, here),
            await page(w.ben, there),
            await page(w.ben, NOWHERE),
        ];
        strict_1.default.match(real.html, /Not yours to open/u);
        strict_1.default.deepEqual(real, none);
        strict_1.default.deepEqual(far, none);
        strict_1.default.equal(real.read, 0, 'the records were asked for a refused page');
        // Who may read this company: a record of the other, typed by hand, is
        // answered as one that is nowhere.
        const [other, missing] = [
            await page(w.ana, there),
            await page(w.ana, NOWHERE),
        ];
        strict_1.default.deepEqual([other.status, other.html], [missing.status, missing.html]);
        strict_1.default.equal((await page(w.ana, here)).status, 200);
    });
    await t.test('who works in one company, or has another right in each', async () => {
        await benHolds({ company: w.companyB, may: () => true });
        strict_1.default.deepEqual(await says(w.ben, figure_lists_world_js_1.KILNS), [
            'unknown',
            'open',
            'unknown',
        ]);
        await asBefore(w.ben, 'one company');
        await benHolds({ company: agent_world_js_1.COMPANY, may: (id) => !kilnRight(id) }, { company: w.companyB, may: () => true });
        strict_1.default.deepEqual(await says(w.ben, figure_lists_world_js_1.KILNS), ['not yours', 'open', 'unknown'], 'a company was opened by the right to another');
        await asBefore(w.ben, 'another right in each company');
    });
    await t.test('who has no role any more is offered no company', async () => {
        await benHolds();
        strict_1.default.deepEqual(await says(w.ben, figure_lists_world_js_1.KILNS), [
            'unknown',
            'unknown',
            'unknown',
        ]);
        await asBefore(w.ben, 'no role');
    });
    await t.test('a view by a figure looks the parents of the lines up, however many there are', async () => {
        const firing = (0, figure_lists_world_js_1.tableOf)(storage, figure_lists_world_js_1.FIRING);
        const count = async () => {
            const { answer, took: read } = await watched(firing.found.physicalTableName, () => w.run(w.ana.actor, (view) => (0, figure_lists_world_js_1.listAsker)(gateway, view)({ surface: figure_lists_world_js_1.KILNS, view: 'Too much' })));
            strict_1.default.equal(read.length, 1);
            return { total: answer.total, ...read[0] };
        };
        const before = await count();
        const columns = (await (0, unit_stock_world_js_1.writableColumns)(writer, firing.name))
            .split(',')
            .map((one) => one.trim());
        const stage = firing.column(`${N}derived_state_field.machine.${figure_lists_world_js_1.FIRING}`);
        await writer.query(`INSERT INTO ${firing.name} (${columns.join(', ')})
         SELECT ${columns.map((one) => (one.replaceAll('"', '') === 'record_id' ? 'gen_random_uuid()' : `r.${one}`)).join(', ')}
           FROM (SELECT * FROM ${firing.name} WHERE legal_entity_id = $1 AND ${stage} LIKE '%burning' LIMIT 1) r, generate_series(1, 20000)`, [agent_world_js_1.COMPANY]);
        await writer.query(`ANALYZE ${firing.name}`);
        // As little memory as makes a list of these too long for a hash: with
        // PostgreSQL's own 4 MB that is so from about 150,000.
        await w.admin.query("ALTER SYSTEM SET work_mem = '256kB'");
        await w.admin.query('SELECT pg_reload_conf()');
        const after = await count();
        strict_1.default.equal(after.total, before.total);
        strict_1.default.ok(after.most <= 5 * 20_000, `${String(after.most)} parents were compared one by one`);
        strict_1.default.ok(after.pages <= before.pages + 5_000, `${String(after.pages)} pages of parents were read, ${String(before.pages)} before`);
    });
    await writer.query('RESET session_replication_role');
    writer.release();
    await w.close();
});
