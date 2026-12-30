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
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MANAGER = void 0;
exports.withManyMakers = withManyMakers;
exports.sharedManyMakers = sharedManyMakers;
exports.arranged = arranged;
/**
 * MANY-MAKERS-1: a company with books, a client and work orders, on the design
 * of `many-makers-fixture.ts`; each command is the operation a person's page
 * uses, and every figure is read as the test's own owner.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const docgen_per_linked_js_1 = require("../../packages/postgres-provider/src/docgen-per-linked.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const many_makers_fixture_js_1 = require("./many-makers-fixture.js");
const postgres_js_1 = require("./postgres.js");
const NS = 'northstar.app:';
exports.MANAGER = {
    headers: { cookie: 'northstar-demo-actor=manager' },
};
async function withManyMakers(name, run, members = (0, many_makers_fixture_js_1.manyMakersDesign)()) {
    const authored = (0, many_makers_fixture_js_1.designed)(members);
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored));
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ pool, connection }) => {
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: name,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            await run(await arranged(runtime, pool, String(connection.database)));
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
/** The same world for a file of tests: opened once, closed after the last. */
function sharedManyMakers(name, members) {
    let finished = () => { };
    let running = Promise.resolve();
    return {
        open: () => new Promise((opened, failed) => {
            running = withManyMakers(name, (world) => {
                opened(world);
                return new Promise((done) => {
                    finished = done;
                });
            }, members);
            running.catch(failed);
        }),
        close: () => {
            finished();
            return running;
        },
    };
}
async function arranged(runtime, pool, database) {
    const world = (0, agent_world_js_1.worldOver)(runtime, database);
    const scope = await runtime.entry.run(exports.MANAGER, async (v) => [
        v.tenantId,
        v.environmentId,
        agent_world_js_1.COMPANY,
    ]);
    await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
    await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
    for (const [code, kind] of [
        ['1100', 'receivable'],
        ['4000', 'revenue'],
    ])
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, `northstar.ledger:role.${kind}`]);
    const table = (local) => `north_star_module.${(0, storage_js_1.physicalNameFor)('table', `${NS}entity.custom_${local}`)}`;
    const col = (local) => (0, storage_js_1.physicalNameFor)('column', `${NS}field.custom_${local}`);
    const link = (local) => (0, storage_js_1.physicalNameFor)('column', `${NS}relation.custom_${local}/target-record-id`);
    const revision = async (local, id) => (await pool.query(`SELECT revision::int FROM ${table(local)} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], id])).rows[0].revision;
    const invoke = async (operation, input, options = {}) => {
        const result = await world.invoke(operation, input, options);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result;
    };
    const client = (await invoke('custom_client_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        relations: {},
        values: { [`${NS}field.custom_client_name`]: 'Acme' },
    })).readBack.recordId;
    /** A work order with its hours [worked, rate] and its costs. */
    const order = async (name, hours, costs) => {
        const { recordId } = await world.create('custom_work_order', { name, currency: 'CAD' }, { client });
        const lines = { hours: [], costs: [] };
        for (const [k, [worked, rate]] of hours.entries())
            lines.hours.push((await world.create('custom_work_order_hours', {
                line_number: String(k + 1),
                work: `${name} work ${String(k + 1)}`,
                worked,
                rate,
            }, { parent: recordId })).recordId);
        for (const [k, amount] of costs.entries())
            lines.costs.push((await world.create('custom_work_order_costs', {
                line_number: String(k + 1),
                what: `${name} cost ${String(k + 1)}`,
                amount,
            }, { parent: recordId })).recordId);
        return { id: recordId, ...lines };
    };
    const pressed = async (button, recordId, idempotencyKey = (0, node_crypto_1.randomUUID)(), expectedRevision) => invoke(many_makers_fixture_js_1.PRESS[button], {
        recordId,
        expectedRevision: expectedRevision ?? (await revision('work_order', recordId)),
    }, { idempotencyKey });
    /** The refusal of a press in its own words, or "accepted". */
    const refusal = async (run) => {
        try {
            await run;
        }
        catch (error) {
            const said = error;
            return said.lineRefusal?.text ?? said.message;
        }
        return 'accepted';
    };
    /** Every live invoice with a line of this order, the hours' first: [stage, lines as [words, amount]]. */
    const invoices = async (name, kind = 'invoice') => {
        const { rows } = await pool.query(`SELECT i.record_id::text AS id,
              split_part(i.${(0, storage_js_1.physicalNameFor)('column', `${NS}derived_state_field.machine.custom_${kind}`)},'custom_${kind}_',2) AS state,
              jsonb_agg(jsonb_build_array(l.${col(`${kind}_lines_item`)}, l.${col(`${kind}_lines_amount`)}::numeric(20,2)::text)
                ORDER BY l.${col(`${kind}_lines_item`)}) AS lines
         FROM ${table(kind)} i JOIN ${table(`${kind}_lines`)} l
           ON (l.tenant_id,l.environment_id,l.${link(`${kind}_lines_parent`)})=(i.tenant_id,i.environment_id,i.record_id)
        WHERE i.tenant_id=$1 AND i.archived_at IS NULL AND l.archived_at IS NULL
          AND EXISTS (SELECT FROM ${table(`${kind}_lines`)} o WHERE o.${link(`${kind}_lines_parent`)}=i.record_id
            AND o.archived_at IS NULL AND o.${col(`${kind}_lines_item`)} LIKE $2)
        GROUP BY 1,2 ORDER BY min(l.${col(`${kind}_lines_item`)}) DESC, 1`, [scope[0], `${name} %`]);
        return rows;
    };
    const shown = async (name, kind = 'invoice') => (await invoices(name, kind)).map(({ state, lines }) => [state, ...lines]);
    const today = (await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone])).rows[0].day;
    const issue = async (id, total, kind = 'invoice') => {
        await invoke(`custom_${kind}_update`, {
            recordId: id,
            expectedRevision: await revision(kind, id),
            patch: { [`${NS}field.custom_${kind}_document_date`]: today },
        });
        const { rows } = await pool.query(`SELECT record_id::text AS id, revision::int FROM ${table(`${kind}_lines`)}
        WHERE tenant_id=$1 AND ${link(`${kind}_lines_parent`)}=$2 AND archived_at IS NULL ORDER BY 1`, [scope[0], id]);
        const operation = `custom_${kind}_action_issue`;
        await invoke(operation, {
            recordId: id,
            expectedRevision: await revision(kind, id),
            arguments: {
                total,
                postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, id))
                    .postingDigest,
                lineSetDigest: (0, index_js_1.openItemLineSetDigest)(rows.map((l) => ({ recordId: l.id, revision: l.revision }))),
            },
        });
    };
    const voidInvoice = async (id, kind = 'invoice') => invoke(`custom_${kind}_action_void`, {
        recordId: id,
        expectedRevision: await revision(kind, id),
        arguments: {},
    });
    /** What the books hold as revenue, in cents. */
    const revenue = async () => (await pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text AS net
           FROM platform.ledger_lines l WHERE l.tenant_id=$1 AND l.role_id='northstar.ledger:role.revenue'`, [scope[0]])).rows[0].net;
    /** The live requests of a work order, each with its lines, the shorter first. */
    const requests = async (orderId) => (await pool.query(`SELECT r.record_id::text AS id,
                (SELECT coalesce(jsonb_agg(l.${col('supply_request_lines_what')} ORDER BY l.${col('supply_request_lines_what')}),'[]') FROM ${table('supply_request_lines')} l
                  WHERE l.${link('supply_request_lines_parent')}=r.record_id AND l.archived_at IS NULL) AS lines
           FROM ${table('supply_request')} r
          WHERE r.tenant_id=$1 AND r.archived_at IS NULL AND r.${link('supply_request_work_order')}=$2
          ORDER BY 2`, [scope[0], orderId])).rows;
    const edit = async (local, recordId, patch) => invoke(`custom_${local}_update`, {
        recordId,
        expectedRevision: await revision(local, recordId),
        patch: Object.fromEntries(Object.entries(patch).map(([key, value]) => [
            `${NS}field.custom_${local}_${key}`,
            value,
        ])),
    });
    const archive = async (local, recordId, restore = false) => invoke(`custom_${local}_${restore ? 'restore' : 'archive'}`, {
        recordId,
        expectedRevision: await revision(local, recordId),
    });
    /** Takes a request away, its lines first, as its page asks. */
    const dropRequest = async (id, type = 'supply_request') => {
        const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${table(`${type}_lines`)}
        WHERE tenant_id=$1 AND ${link(`${type}_lines_parent`)}=$2 AND archived_at IS NULL`, [scope[0], id]);
        for (const line of rows)
            await archive(`${type}_lines`, line.id);
        await archive(type, id);
    };
    /** Takes a draft invoice away, its lines first, as its page asks. */
    const dropInvoice = async (id) => {
        const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${table('invoice_lines')}
        WHERE tenant_id=$1 AND ${link('invoice_lines_parent')}=$2 AND archived_at IS NULL`, [scope[0], id]);
        for (const line of rows)
            await archive('invoice_lines', line.id);
        await archive('invoice', id);
    };
    /** The lines the database lists as billed whole twice, one per bill. */
    const billedTwice = async (records) => trusted(async (client) => (await client.query('SELECT record_id::text AS record FROM platform.open_item_billed_twice($1,$2::text[])', [agent_world_js_1.COMPANY, records ?? null])).rows.map(({ record }) => record));
    const trusted = async (run) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", scope.slice(0, 2));
            await client.query('SET LOCAL ROLE north_star_runtime');
            return await run(client);
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    /** A second bill of this line on the other type, from before 0275. */
    const pretendBilledAgain = (line) => pool.query(`INSERT INTO platform.open_item_supplied_lines
       SELECT (jsonb_populate_record(s, jsonb_build_object('line_id', gen_random_uuid(), 'item_id', gen_random_uuid(),
         'supply_key', replace(s.supply_key, 'custom_invoice"', 'custom_final_invoice"')))).*
         FROM platform.open_item_supplied_lines s WHERE s.sources->0->>'recordId'=$1`, [line]);
    // MANY-MAKERS-1 (b): a project, its phases, and what a press on it does.
    /** A phase of a project, approved unless `stay`; with one task to do. */
    const phase = async (name, project, stay = false, tasks = true) => {
        const { recordId } = await world.create('custom_phase', { name }, { project });
        if (tasks)
            await world.create('custom_phase_lines', { line_number: '1', what: `${name} task` }, { parent: recordId });
        if (!stay)
            await invoke('custom_phase_action_approve', {
                recordId,
                expectedRevision: await revision('phase', recordId),
            });
        return recordId;
    };
    const project = async (name, phases = []) => {
        const { recordId } = await world.create('custom_project', {
            name,
            site: `${name} site`,
        });
        const ids = [];
        for (const one of phases)
            ids.push(await phase(one, recordId));
        return { id: recordId, phases: ids };
    };
    /** The live jobs of these phases: [name, site, project, tasks]. */
    const jobs = async (phases) => (await pool.query(`SELECT j.record_id::text AS id, j.${col('job_name')} AS name, j.${col('job_site')} AS site,
                j.${link('job_project')}::text AS project,
                (SELECT count(*)::int FROM ${table('job_lines')} l WHERE l.${link('job_lines_parent')}=j.record_id) AS steps
           FROM ${table('job')} j WHERE j.tenant_id=$1 AND j.archived_at IS NULL AND j.${link('job_phase')} = ANY($2::uuid[])
          ORDER BY 2`, [scope[0], phases])).rows;
    const pressOn = async (local, recordId, key = (0, node_crypto_1.randomUUID)(), at) => invoke(`custom_${local}_job_generate`, { recordId, expectedRevision: at ?? (await revision(local, recordId)) }, { idempotencyKey: key });
    const said = async (press) => (await press).capabilityResult;
    /** What the Task's review shows before anybody confirms. */
    const review = async (recordId, retryOf) => {
        const expectedRevision = await revision('project', recordId);
        return runtime.entry.run(exports.MANAGER, (view) => runtime.operationGateway.previewTaskStep(view, `${NS}operation.custom_project_job_generate`, {
            recordId,
            expectedRevision,
            company: agent_world_js_1.COMPANY,
            ...(retryOf !== undefined && { retryOf }),
        }));
    };
    /** This record belongs to a second company from now on. */
    const toAnotherCompany = async (local, id) => {
        const other = (0, node_crypto_1.randomUUID)();
        await invoke('legal_entity_create', {
            recordId: other,
            relations: {},
            values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: other.slice(0, 6).toUpperCase(),
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
            },
        });
        // The database keeps a link inside one company; the press does not rest on
        // that alone, so it is let go for this one edit.
        const session = await pool.connect();
        try {
            await session.query('SET session_replication_role = replica');
            const moved = await session.query(`UPDATE ${table(local)} SET legal_entity_id=$2 WHERE record_id=$1`, [id, other]);
            strict_1.default.equal(moved.rowCount, 1);
        }
        finally {
            await session.query('RESET session_replication_role');
            session.release();
        }
    };
    /** Nobody holds this permission while `run` runs. */
    const without = async (permission, run) => {
        const taken = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
        strict_1.default.ok(taken.rowCount, `nobody held ${permission}`);
        try {
            await run();
        }
        finally {
            await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [permission]);
        }
    };
    /** So many phases more like this one, each with its task, written at once. */
    const copyPhase = async (id, times) => {
        const columns = async (type) => (await pool.query(`SELECT quote_ident(attname) AS name FROM pg_attribute
            WHERE attrelid='${table(type)}'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`)).rows.map(({ name }) => name);
        const names = await columns('phase');
        const { rows: made } = await pool.query(`INSERT INTO ${table('phase')} (${names.join(',')})
       SELECT ${names.map((name) => (name === 'record_id' ? 'gen_random_uuid()' : name === col('phase_name') ? "'N ' || lpad((n + 1)::text, 2, '0')" : name)).join(',')}
         FROM ${table('phase')} p, generate_series(1, $2::int) n WHERE p.record_id=$1 RETURNING record_id::text AS id`, [id, times]);
        const parent = link('phase_lines_parent');
        const cells = await columns('phase_lines');
        await pool.query(`INSERT INTO ${table('phase_lines')} (${cells.join(',')})
       SELECT ${cells.map((name) => (name === 'record_id' ? 'gen_random_uuid()' : name === parent ? 'x.id' : name)).join(',')}
         FROM ${table('phase_lines')} l, unnest($2::uuid[]) x(id) WHERE l.${parent}=$1`, [id, made.map((one) => one.id)]);
    };
    /**
     * Holds one database key while the presses of `start` run up to it, checks
     * that `waiters` of them wait there, does `meanwhile`, and lets go.
     */
    const heldAt = async (key, waiters, start, meanwhile = () => Promise.resolve()) => {
        const holder = await pool.connect();
        let pressed = [];
        try {
            await holder.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [
                key,
            ]);
            pressed = start();
            void Promise.allSettled(pressed);
            const until = performance.now() + 20_000;
            for (;;) {
                const { rows } = await pool.query(`SELECT count(*)::int AS waiting FROM pg_locks w JOIN pg_locks h
             ON (h.locktype,h.classid,h.objid,h.objsubid)=(w.locktype,w.classid,w.objid,w.objsubid)
           WHERE w.locktype='advisory' AND NOT w.granted AND h.granted AND h.pid=$1`, [
                    (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,
                ]);
                if (rows[0].waiting === waiters)
                    break;
                strict_1.default.ok(performance.now() < until, `the presses do not wait for one another at ${key.split(':')[0]}`);
                await new Promise((done) => setTimeout(done, 25));
            }
            await meanwhile();
        }
        finally {
            await holder.query('SELECT pg_advisory_unlock_all()');
            holder.release();
        }
        return Promise.allSettled(pressed);
    };
    /** One of the engine’s keys, in this company. */
    const keyOf = (name, ...parts) => `${name}:${JSON.stringify([...scope, ...parts])}`;
    /** Changes store rows as only an older program or release could. */
    const rewriting = async (table, run) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`ALTER TABLE platform.${table} DISABLE TRIGGER ALL`);
            await run(client);
            await client.query(`ALTER TABLE platform.${table} ENABLE TRIGGER ALL`);
            await client.query('COMMIT');
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /** One order's hours drafted on both types of invoice, from before 0275. */
    const onTwoDrafts = async (name) => {
        const made = await order(name, [['3', '90']], []);
        await pressed('hours', made.id);
        const released = (value) => rewriting('open_item_supplied_lines', (client) => client.query(`UPDATE platform.open_item_supplied_lines SET released_at=${value}
            WHERE sources->0->>'recordId'=$1 AND supply_key NOT LIKE '%custom_final_invoice"%'`, [made.hours[0]]));
        await released('now()');
        await pressed('finalHours', made.id);
        await released('NULL');
        return {
            order: made,
            first: (await invoices(name))[0].id,
            second: (await invoices(name, 'final_invoice'))[0].id,
        };
    };
    /** So many lines of other records, each on an issued bill of long ago. */
    const billedLongAgo = (line, times) => rewriting('open_item_supplied_lines', async (client) => {
        await client.query(`INSERT INTO platform.open_item_supplied_lines
         SELECT (jsonb_populate_record(NULL::platform.open_item_supplied_lines, to_jsonb(s) || jsonb_build_object('line_id', gen_random_uuid(), 'item_id', gen_random_uuid(),
           'issued_at', now(), 'supply_key', replace(s.supply_key, $1, x.id::text),
           'sources', jsonb_build_array(s.sources->0 || jsonb_build_object('recordId', x.id::text))))).*
           FROM (SELECT * FROM platform.open_item_supplied_lines WHERE sources->0->>'recordId'=$1 LIMIT 1) s,
             LATERAL (SELECT gen_random_uuid() AS id FROM generate_series(1,$2::int)) x`, [line, times]);
    }).then(() => pool.query('ANALYZE platform.open_item_supplied_lines'));
    /** What the press reads of the linked records, asked of the database. */
    const linkedNow = async (projectId) => {
        const client = await pool.connect();
        const of = (local) => ({
            physicalTableName: (0, storage_js_1.physicalNameFor)('table', `${NS}entity.custom_${local}`),
            legalEntity: { column: 'legal_entity_id' },
        });
        try {
            // As a press asks it: in the trusted tenant and environment.
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [scope[0], scope[1]]);
            return await (0, docgen_per_linked_js_1.linkedRows)(client, {
                entity: of('phase'),
                created: of('job'),
                link: link('phase_project'),
                backLink: link('job_phase'),
                state: (0, storage_js_1.physicalNameFor)('column', `${NS}derived_state_field.machine.custom_phase`),
                stateIds: [`${NS}state.custom_phase_approved`],
                over: { column: undefined, stateIds: [] },
            }, [scope[0], scope[1]], projectId, agent_world_js_1.COMPANY, []);
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    /** Every one of these phases has a job the store knows and no link shows. */
    const forgetLinks = async (phases, projectId, job) => {
        const { rows } = await pool.query(`SELECT quote_ident(attname) AS name FROM pg_attribute
        WHERE attrelid='${table('job')}'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`);
        const names = rows.map(({ name }) => name);
        await pool.query(`WITH phases AS (SELECT p.record_id AS phase, gen_random_uuid() AS made FROM ${table('phase')} p
          WHERE p.${link('phase_project')}=$1 ORDER BY 1 LIMIT $2),
        jobs AS (INSERT INTO ${table('job')} (${names.join(',')})
          SELECT ${names.map((name) => (name === 'record_id' ? 'phases.made' : name === link('job_phase') ? 'NULL' : `j.${name}`)).join(',')}
            FROM phases, ${table('job')} j WHERE j.record_id=$3 RETURNING record_id)
        INSERT INTO platform.docgen_raised_records (tenant_id, environment_id, legal_entity_id, source_entity_id,
          source_record_id, target_entity_id, target_record_id, operation_id, request_key, source_table)
        SELECT $4, $5, $6, '${NS}entity.custom_phase', phase, '${NS}entity.custom_job', made,
          '${NS}operation.custom_project_job_generate', gen_random_uuid(), '*' FROM phases`, [projectId, phases, job, ...scope]);
    };
    return {
        rewriting,
        onTwoDrafts,
        billedLongAgo,
        linkedNow,
        forgetLinks,
        heldAt,
        keyOf,
        toAnotherCompany,
        without,
        copyPhase,
        phase,
        project,
        jobs,
        pressOn,
        said,
        review,
        dropInvoice,
        billedTwice,
        pretendBilledAgain,
        trusted,
        dropRequest,
        runtime,
        pool,
        world,
        scope,
        client,
        table,
        col,
        link,
        revision,
        invoke,
        order,
        pressed,
        refusal,
        invoices,
        shown,
        issue,
        voidInvoice,
        revenue,
        requests,
        edit,
        archive,
    };
}
