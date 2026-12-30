"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withShop = exports.refusal = exports.dayOf = exports.DAY_OF_STOCK = void 0;
/**
 * TASKS-REPAIR: the company of `tasks-repair-steps.ts`, live on a database by
 * its own drafts, and its people. Nora, Ilse and Priya are three staff
 * accounts, and each press below runs with that person's own rights. A press
 * that posts is reviewed first, as on its page. The test's own: the days, the
 * account rows, the two roles as rows (the form of a role takes both as they
 * are; made live, each would be approved as long as the whole company), and a
 * file scanner that finds every photo clean.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const index_js_3 = require("../../packages/canonical-model/src/index.js");
const source_lists_js_1 = require("./source-lists.js");
const postgres_js_1 = require("./postgres.js");
const proof_world_js_1 = require("./proof-world.js");
const staff_role_assignment_js_1 = require("./staff-role-assignment.js");
const stock_setup_fixture_js_1 = require("./stock-setup-fixture.js");
const tasks_repair_steps_js_1 = require("./tasks-repair-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
/** What every role that is given to somebody lets them do: open the program. */
const SIGNED_IN = [
    ['semantic-query-boundary', 'gateway.semantic-query'],
    ['semantic-operation-boundary', 'gateway.semantic-operation'],
    ['legal-entity-read-scope', 'scope.legal-entity'],
].map(([permission, resource]) => [
    `northstar.runtime:permission.${permission}`,
    `northstar.runtime:${resource}`,
]);
const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];
/**
 * Stock can be written down 7 days late by the computer's own clock, which no
 * test moves, so day 12 of the month is today: the arrival of day 8 is typed
 * four days late, and what the shelf gives and takes is of today.
 */
exports.DAY_OF_STOCK = 12;
const dayOf = (n) => new Date(Date.now() + (n - exports.DAY_OF_STOCK) * 86_400_000).toLocaleDateString('en-CA', { timeZone: proof_world_js_1.ZONE });
exports.dayOf = dayOf;
const plain = (error) => {
    const { code, message } = error;
    return `${String(code ?? '')} ${String(message)}`;
};
/** The company with the ready-made steps, then the owner's own change: each
 * step drafted as its form sends it, saved, approved and made live as one. */
async function liveCompany({ connection, pool }, slug) {
    const ready = (0, three_in_one_setup_js_1.composeSteps)(tasks_repair_steps_js_1.READY_MADE);
    const drafts = [];
    const whole = (0, three_in_one_setup_js_1.composeSteps)([
        ...tasks_repair_steps_js_1.READY_MADE,
        ...[
            ...tasks_repair_steps_js_1.SHOP_STEPS,
            {
                name: 'The list of clocked time',
                draft: (0, source_lists_js_1.readyList)(index_js_3.TIME_SOURCES.entries),
            },
        ].map(({ name, draft }) => ({
            name,
            draft: (authored) => {
                const made = draft(authored);
                drafts.push(made);
                return made;
            },
        })),
    ]);
    const options = {
        compiledApplication: (0, three_in_one_setup_js_1.initialOf)(ready).compiled,
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: slug,
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const customize = await (0, composition_root_js_1.openCustomizeService)(options);
    const close = async () => {
        await customize.close();
        await app.close();
    };
    try {
        const { service } = customize;
        const patches = drafts.flatMap((one) => one.kind === 'changeSet' ? one.patches : [one]);
        const change = await service.draft({ kind: 'changeSet', patches }, 'visualBuilder');
        strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
        await service.approve(change.patchId);
        const live = await service.activate(change.patchId);
        strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        // Every "today" of the books and of what is due is the test's own.
        await pool.query('CREATE TABLE public.repair_clock(instant timestamptz NOT NULL)');
        await pool.query('INSERT INTO public.repair_clock VALUES (now())');
        await pool.query('GRANT SELECT ON public.repair_clock TO PUBLIC');
        const { rows } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
          AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp'`);
        strict_1.default.ok(rows.length, 'no function of the books reads the day');
        for (const { sql } of rows)
            await pool.query(sql.replace(/(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu, '(SELECT instant FROM public.repair_clock)'));
        /** The record's own page, as words, as the owner's screen shows it. */
        const page = async (type, id) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${proof_world_js_1.N}surface.${type}_detail`);
            url.searchParams.set('record', id);
            url.searchParams.set(`${proof_world_js_1.N}parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const headers = { cookie: 'northstar-demo-actor=manager' };
            return (0, proof_world_js_1.words)(await (await fetch(url, { headers })).text());
        };
        return {
            app,
            service,
            installed: options.compiledApplication,
            authored: () => whole.authored,
            page,
            close,
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
async function open(database, slug, work) {
    const { connection, pool } = database;
    const { close, ...w } = await liveCompany(database, slug);
    try {
        // The form of a role takes both as they are.
        for (const one of tasks_repair_steps_js_1.ROLES)
            strict_1.default.ok(one.draft(w.authored()));
        await shopOf(connection, pool, slug, w, work);
    }
    finally {
        await close();
    }
}
async function shopOf(connection, pool, slug, w, work) {
    const manager = (run) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
    const realm = await manager((view) => Promise.resolve({
        tenantId: view.tenantId,
        environmentId: view.environmentId,
        principal: view.principalId,
    }));
    const { tenantId, environmentId } = realm;
    await (0, stock_setup_fixture_js_1.nameStockSetupForDemoManager)(pool, realm, realm.principal);
    const { permissions } = w.authored();
    /** A person has this role in this company, and no other. */
    const given = async (principal, role) => {
        const named = role.permissions;
        const grants = [
            ...SIGNED_IN,
            ...permissions
                .filter(({ permissionId }) => named.includes(permissionId))
                .map((one) => [one.permissionId, one.resource.targetId]),
            ...(0, index_js_1.roleChoiceGrants)(w.authored(), {
                applicationPermissions: named,
                choices: role.ticks,
            }),
        ];
        const key = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [
            tenantId,
            environmentId,
            key,
            `staff-business:${role.name.toLowerCase()}:${key}`,
        ]);
        for (const [permission, resource] of grants)
            await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)', [tenantId, environmentId, key, permission, resource]);
        await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [tenantId, environmentId, principal, key, agent_world_js_1.COMPANY]);
    };
    // A second process over the same release, which takes files.
    await pool.query(`ALTER DATABASE "${String(connection.database)}" SET north_star.isolated_document_demo='on'`);
    const files = await (0, composition_root_js_1.openComposedApplicationRuntime)({
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: slug,
        documentDemoScanner: true,
        compiledApplication: w.installed,
    });
    const runtimePool = new pg_1.default.Pool({
        ...connection,
        max: 6,
        user: 'north_star_runtime',
    });
    runtimePool.on('error', () => undefined);
    try {
        await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, { tenantId, environmentId }, async ({ account, erpHandle, owner }) => {
            await account('Nora Vale', owner);
            const ilse = await account('Ilse Crane');
            const priya = await account('Priya Holt');
            await given(ilse, tasks_repair_steps_js_1.TECHNICIAN);
            await given(priya, tasks_repair_steps_js_1.OFFICE);
            const views = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool);
            const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, []);
            const seat = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(runtimePool, () => ({
                tenantId,
                environmentId,
                digest: (0, staff_protocol_js_1.digest)(erpHandle),
                foreground: true,
            })), views, policy);
            const signedIn = (principalId) => {
                const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                    tenantId,
                    environmentId,
                    principalId,
                })), views, policy);
                return (run) => entry.run({}, run);
            };
            const { runtime } = w.app;
            /** What one person presses and reads. */
            const person = (run) => {
                const invoke = async (operation, input) => {
                    const done = await run((view) => {
                        const operationId = `${proof_world_js_1.N}operation.${operation}`;
                        const known = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((one) => one.operationId === operationId);
                        strict_1.default.ok(known, `no operation ${operation}`);
                        return runtime.operationGateway.invoke(view, {
                            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId,
                            input: input,
                            idempotencyKey: (0, node_crypto_1.randomUUID)(),
                            confirmationGrant: known.confirmation === 'humanRequired'
                                ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                                : null,
                        }, runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
                    });
                    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                    return done;
                };
                const query = (queryId, args) => run((view) => runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${proof_world_js_1.N}query.${queryId}`,
                    arguments: args,
                }));
                const read = async (type, id) => {
                    const { records } = await query(`${type}_get`, {
                        recordId: id,
                        [`${proof_world_js_1.N}parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    });
                    strict_1.default.ok(records[0], `no ${type} ${id}`);
                    return records[0];
                };
                const list = async (type, parent) => (await query(`${type}_list`, {
                    includeArchived: false,
                    [`${proof_world_js_1.N}parameter.${type}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 100,
                        relationLabels: [],
                        schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                        ...(parent && {
                            parentScope: {
                                recordId: parent,
                                relationId: (0, proof_world_js_1.relation)(`${type}_parent`),
                            },
                        }),
                    },
                })).records;
                const onRecord = async (type, id, args) => ({
                    recordId: id,
                    expectedRevision: (await read(type, id)).revision,
                    ...(args && { arguments: args }),
                });
                const values = (type, kind, given) => Object.fromEntries(Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]));
                const create = async (type, given, links = {}) => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    await invoke(`${type}_create`, {
                        recordId,
                        ...(!SHARED.includes(type) && { legalEntityId: agent_world_js_1.COMPANY }),
                        values: values(type, proof_world_js_1.field, given),
                        relations: values(type, proof_world_js_1.relation, links),
                    });
                    return recordId;
                };
                const edit = async (type, id, given) => invoke(`${type}_update`, {
                    ...(await onRecord(type, id)),
                    patch: values(type, proof_world_js_1.field, given),
                });
                const move = async (type, id, action) => invoke(`${type}_action_${action}`, await onRecord(type, id));
                /** Reviewed, then confirmed, as the page of a posting action. */
                const post = async (operation, id, from) => {
                    const operationId = `${proof_world_js_1.N}operation.${operation}`;
                    const done = await run(async (view) => {
                        const { review, grant } = await runtime.operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY, from);
                        return runtime.operationGateway.invoke(view, {
                            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId,
                            input: review.input,
                            idempotencyKey: (0, node_crypto_1.randomUUID)(),
                            confirmationGrant: grant,
                        }, runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
                    });
                    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                    return done;
                };
                const voided = async (type, id) => invoke(`${type}_action_void`, await onRecord(type, id, {}));
                /** Money or a credit used on a bill, and taken off it again. */
                const use = async (uses, type, source, target, amount) => {
                    const applicationId = (0, node_crypto_1.randomUUID)();
                    await invoke(`${uses}_create`, await onRecord(type, source, {
                        lines: [{ applicationId, target, amount }],
                    }));
                    return applicationId;
                };
                const release = async (uses, type, source, applicationId) => invoke(`${uses}_archive`, await onRecord(type, source, { applicationIds: [applicationId] }));
                return {
                    run,
                    invoke,
                    read,
                    list,
                    onRecord,
                    create,
                    edit,
                    move,
                    post,
                    voided,
                    use,
                    release,
                    value: async (type, id, name) => (await read(type, id)).values[(0, proof_world_js_1.field)(`${type}_${name}`)] ?? null,
                    state: async (type, id) => String((await read(type, id)).values[`${proof_world_js_1.N}derived_state_field.machine.${type}`]).split(`state.${type}_`)[1],
                };
            };
            // The owner's screen of the company: books, chart, stock accounts.
            const books = person(manager);
            const company = (args) => books.onRecord('legal_entity', agent_world_js_1.COMPANY, args);
            await books.invoke('bookkeeping_books_start_set', await company({ date: '2020-01-01', expectedPrior: '' }));
            await books.invoke('bookkeeping_chart_setup', await company({
                starter: 'canada',
                version: '3',
                jurisdiction: 'CA',
            }));
            await books.invoke('bookkeeping_account_put', await company({
                code: '1000',
                kind: 'cash',
                label: 'Cash on hand',
                active: 'no',
                expectedLabel: 'Cash on hand',
                expectedActive: 'yes',
            }));
            /** What each account holds, debit less credit; nothing is left out. */
            const ledger = async () => {
                const { rows } = await pool.query(`SELECT a.account_code AS code, (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::numeric(20,2)::text AS net
               FROM platform.ledger_lines l
               JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
              WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
              GROUP BY 1 ORDER BY 1`, [tenantId, environmentId, agent_world_js_1.COMPANY]);
                return Object.fromEntries(rows.filter(({ net }) => Number(net)).map((r) => [r.code, r.net]));
            };
            /** What a step changed in the books, account by account. */
            const booked = async (step) => {
                const before = await ledger();
                await step();
                const after = await ledger();
                return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
                    .sort()
                    .map((code) => [
                    code,
                    (Number(after[code] ?? 0) - Number(before[code] ?? 0)).toFixed(2),
                ])
                    .filter(([, net]) => Number(net)));
            };
            /** Pieces on the shelf, and what they are worth. */
            const shelf = async (item) => {
                const { rows } = await pool.query(`SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text AS units,
                    (coalesce(sum(k.minor_delta),0)/100.0)::numeric(20,2)::text AS value
               FROM platform.inventory_movement_facts m
               LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
              WHERE m.company_id=$1 AND m.item_id=$2 AND m.disposition='complete'`, [agent_world_js_1.COMPANY, item]);
                return `${rows[0].units} / ${rows[0].value}`;
            };
            /** The time clock, the books and what is due stand at this moment. */
            const on = async (day, time = '10:00') => {
                const instant = new Date((0, proof_world_js_1.at)(`${(0, exports.dayOf)(day)}T${time}`)).toISOString();
                await pool.query('UPDATE public.repair_clock SET instant=$1', [
                    instant,
                ]);
                await pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${instant}'::timestamptz $$`);
            };
            let parties = 0;
            const party = (name) => books.create('party', {
                number: `C-${String((parties += 1))}`,
                name,
            });
            /** This person is this worker, as the owner's page of accounts says. */
            const worker = async (principal, name) => {
                const record = await party(name);
                await books.create('party_role', { kind: `${proof_world_js_1.N}option.worker`, status: `${proof_world_js_1.N}option.active` }, { party: record });
                await pool.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by,linked_at)
             VALUES($1,$2,$3,$4,$5,$6,$7)`, [
                    tenantId,
                    environmentId,
                    principal,
                    (0, proof_world_js_1.entity)('party'),
                    record,
                    owner,
                    new Date((0, proof_world_js_1.at)(`${(0, exports.dayOf)(1)}T08:00`)).toISOString(),
                ]);
                return record;
            };
            await work({
                w,
                pool,
                files,
                company,
                books,
                nora: person((run) => seat.run({}, run)),
                ilse: Object.assign(person(signedIn(ilse)), { principal: ilse }),
                priya: Object.assign(person(signedIn(priya)), { principal: priya }),
                party,
                worker,
                ledger,
                booked,
                shelf,
                on,
            });
        });
    }
    finally {
        await runtimePool.end();
        await files.close();
    }
}
/** What a press is refused with, or 'done'. */
const refusal = (run) => run.then(() => 'done', plain);
exports.refusal = refusal;
const withShop = (slug, work) => (0, postgres_js_1.withEphemeralPostgres)(slug, (database) => open(database, slug, work), postgres_js_1.LINEAGE_INSTALL_VOLUME);
exports.withShop = withShop;
