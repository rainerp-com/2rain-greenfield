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
// postgres-suite: postgres-289 (estimate 369 s)
/**
 * MERGE-RECORDS-1, review round 1, on PostgreSQL with record types an owner
 * built: a record in its last stage is not finished while something on it can
 * still be billed. A merge that went through would leave that money, or the
 * line, on a customer nobody can bill any more, without a word.
 *
 * Deliveries, jobs and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billable_fixture_js_1 = require("../helpers/billable-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const b = billable_fixture_js_1.BILLABLE;
const f = b.field;
const NS = 'northstar.app:';
const JOB = `${NS}entity.custom_job`;
const JOB_LINE = `${NS}entity.custom_job_lines`;
const JOB_CLIENT = `${NS}relation.custom_job_client`;
const JOB_PARENT = `${NS}relation.custom_job_lines_parent`;
const JOB_PART = `${NS}relation.custom_job_lines_part`;
/** A business day: in the company's own time zone, never the server's. */
const day = (offset) => new Intl.DateTimeFormat('en-CA', {
    timeZone: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
}).format(new Date(Date.now() + offset * 86_400_000));
/** A job whose lines have a stage of their own and are billed by a button
 * that asks for no stage of the job. */
const jobTypes = [
    {
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
        ],
    },
    {
        kind: 'addLink',
        entity: JOB,
        label: 'Client',
        target: b.client,
        required: true,
    },
    {
        kind: 'declareLifecycle',
        entity: JOB,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Closed' }],
        transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
    },
    {
        kind: 'addLineTable',
        entity: JOB,
        label: 'Lines',
        fields: [
            { label: 'Item', type: 'text' },
            {
                label: 'Amount',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    },
    { kind: 'addLink', entity: JOB_LINE, label: 'Part', target: b.part },
    {
        kind: 'declareLifecycle',
        entity: JOB_LINE,
        initial: 'To fit',
        states: [{ label: 'To fit' }, { label: 'Fitted' }],
        transitions: [{ label: 'Fit', from: 'To fit', to: 'Fitted' }],
    },
];
const billJob = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Bill job',
    source: JOB,
    target: {
        kind: 'bill',
        document: b.invoice,
        counterparty: JOB_CLIENT,
        currency: { fieldId: f('job_currency') },
        lines: {
            kind: 'relation',
            relation: JOB_PARENT,
            amount: f('job_lines_amount'),
            role: { roleId: 'northstar.ledger:role.revenue' },
            copy: [{ from: f('job_lines_item'), to: f('invoice_lines_item') }],
        },
        earned: { kind: 'pressDay' },
    },
};
/** Two changes in all: the customer, the part and the invoice; then what is
 * billed onto it (a delivery by Collect, a job by its own button). */
const changes = () => {
    const [masters, sources] = (0, billable_fixture_js_1.billableTypes)();
    const collect = (0, billable_fixture_js_1.collectBillable)();
    const delivery = sources.patches.findIndex((p) => p.label === 'Delivery');
    return [
        masters,
        {
            kind: 'changeSet',
            patches: [
                ...sources.patches.slice(delivery),
                {
                    ...collect,
                    target: {
                        ...collect.target,
                        sources: collect.target.sources.filter((s) => s.entity === b.delivery),
                    },
                },
                ...jobTypes,
                billJob,
            ],
        },
    ];
};
let app;
let pool;
let world;
let storage;
let release = () => { };
let closed = Promise.resolve();
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        closed = (0, postgres_js_1.withEphemeralPostgres)('merge-owed', async ({ connection, pool: owner }) => {
            pool = owner;
            const options = {
                databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug: 'merge-owed',
            };
            app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
            const opened = await (0, composition_root_js_1.openCustomizeService)(options);
            try {
                for (const change of changes()) {
                    const drafted = await opened.service.draft(change, 'visualBuilder');
                    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                    await opened.service.approve(drafted.patchId);
                    const live = await opened.service.activate(drafted.patchId);
                    strict_1.default.equal(live.status, 'activated');
                }
                world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
                await startBooks();
                storage = (await pool.query(`SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb AS plan
                   FROM platform.active_release_pointers p
                   JOIN platform.tenant_release_projection_links l USING (tenant_id,environment_id,release_id)
                   JOIN platform.tenant_release_chunk_links c USING (tenant_id,environment_id,release_id,projection_instance_id)
                   JOIN platform.release_artifact_blobs blob ON blob.content_hash=c.chunk_hash AND blob.artifact_kind='projectionChunk'
                  WHERE p.tenant_id=$1 AND l.projection_family_id='northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId])).rows[0].plan;
                ready();
                await new Promise((done) => {
                    release = done;
                });
            }
            finally {
                await opened.close();
                await app.close();
            }
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
        closed.catch(failed);
    });
}, { timeout: 600_000 });
(0, node_test_1.after)(async () => {
    release();
    await closed;
});
async function startBooks() {
    const { tenantId, environmentId } = app.runtime.identity;
    await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", [tenantId, environmentId, agent_world_js_1.COMPANY]);
    await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [tenantId, environmentId, agent_world_js_1.COMPANY]);
    for (const [code, kind] of [
        ['1100', 'receivable'],
        ['4000', 'revenue'],
        ['4500', 'other_income'],
    ])
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)', [
            tenantId,
            environmentId,
            agent_world_js_1.COMPANY,
            (0, node_crypto_1.randomUUID)(),
            code,
            `northstar.ledger:role.${kind}`,
        ]);
}
const entityOf = (entityId) => storage.entities.find((e) => e.entityId === entityId);
const table = (entityId) => (0, fulfillment_js_1.fulfillmentTable)(entityOf(entityId));
const revision = async (entityId, recordId) => Number((await pool.query(`SELECT revision::text FROM ${table(entityId)} WHERE record_id=$1`, [recordId])).rows[0].revision);
const create = async (local, values, relations = {}, company = true) => {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await world.invoke(`custom_${local}_create`, {
        recordId,
        ...(company && { legalEntityId: agent_world_js_1.COMPANY }),
        values: Object.fromEntries(Object.entries(values).map(([k, v]) => [f(`${local}_${k}`), v])),
        relations,
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
};
const move = async (local, recordId, action) => {
    const moved = await world.invoke(`custom_${local}_action_${action}`, {
        recordId,
        expectedRevision: await revision(`${NS}entity.custom_${local}`, recordId),
    });
    strict_1.default.equal(moved.outcome, 'succeeded');
};
const client = (name) => create('client', { name }, {}, false);
const part = (name) => create('part', { name, price: '1' }, {}, false);
const delivery = async (who, name) => {
    const id = await create('delivery', { name, currency: 'CAD', qty: '5', rate: '100', delivered_on: day(-3) }, { [b.deliveryClient]: who });
    await move('delivery', id, 'deliver');
    return id;
};
const job = async (who, name, amount, close, fitted) => {
    const id = await create('job', { name, currency: 'CAD' }, { [JOB_CLIENT]: who });
    const line = await create('job_lines', { item: 'Work', amount, line_number: '1' }, { [JOB_PARENT]: id, ...(fitted && { [JOB_PART]: fitted }) });
    await move('job_lines', line, 'fit');
    if (close)
        await move('job', id, 'close');
    return id;
};
const press = async (local, recordId, button) => {
    const result = await world.invoke(`custom_${local}_${button}_generate`, {
        recordId,
        expectedRevision: await revision(`${NS}entity.custom_${local}`, recordId),
    });
    return result.capabilityResult;
};
const invoiceLines = async (invoiceId) => {
    const parent = storage.relations.find((r) => r.relationId === b.invoiceLinesParent).relationColumn.physicalName;
    return (await pool.query(`SELECT record_id::text AS "recordId", revision::int AS revision FROM ${table(b.invoiceLines)}
        WHERE "${parent}"=$1 AND archived_at IS NULL`, [invoiceId])).rows;
};
const issue = async (invoiceId, total) => {
    const dated = await world.invoke('custom_invoice_update', {
        recordId: invoiceId,
        expectedRevision: await revision(b.invoice, invoiceId),
        patch: { [f('invoice_document_date')]: day(0) },
    });
    strict_1.default.equal(dated.outcome, 'succeeded');
    const issued = await world.invoke('custom_invoice_action_issue', {
        recordId: invoiceId,
        expectedRevision: await revision(b.invoice, invoiceId),
        arguments: {
            total,
            postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, 'custom_invoice_action_issue', invoiceId)).postingDigest,
            lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(await invoiceLines(invoiceId)),
        },
    });
    strict_1.default.equal(issued.outcome, 'succeeded');
};
const preview = async (entityId, duplicateId, keepId) => {
    const answer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordMerges.preview(view, { entityId, duplicateId, keepId }));
    strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
    return answer;
};
/** What stands in the way: type and record, or nothing. */
const inTheWay = async (entityId, one, other) => {
    const { blockers, guards, confirmation } = await preview(entityId, one, other);
    strict_1.default.deepEqual(guards, []);
    strict_1.default.equal(confirmation === null, blockers.length > 0);
    return blockers
        .flatMap((group) => group.shown.map((s) => [group.entityId, s.recordId]))
        .sort();
};
(0, node_test_1.default)('a delivery that is delivered but not billed is named, until its invoice is issued', async () => {
    const [old, kept] = [await client('Alder'), await client('Alder Ltd')];
    const delivered = await delivery(old, 'Pump x5');
    strict_1.default.deepEqual(await inTheWay(b.client, old, kept), [[b.delivery, delivered]], '500.00 delivered and not billed was taken for finished');
    const invoice = await create('invoice', {
        name: 'June',
        currency: 'CAD',
        period_from: day(-20),
        period_to: day(-1),
    }, { [b.invoiceClient]: old });
    strict_1.default.equal((await press('invoice', invoice, 'collect')).drafted, 1);
    // On a draft it is not billed yet, and the draft can still be withdrawn.
    strict_1.default.deepEqual(await inTheWay(b.client, old, kept), [
        [b.delivery, delivered],
        [b.invoice, invoice],
    ].sort());
    await issue(invoice, '500');
    strict_1.default.deepEqual(await inTheWay(b.client, old, kept), [[b.invoice, invoice]]);
});
(0, node_test_1.default)('a closed job whose lines are not billed is named, and one with nothing to bill is not', async () => {
    const [old, kept] = [await client('Birch'), await client('Birch Ltd')];
    await job(old, 'Free visit', '0', true);
    strict_1.default.deepEqual(await inTheWay(b.client, old, kept), []);
    const owed = await job(old, 'Repair', '120', true);
    strict_1.default.deepEqual(await inTheWay(b.client, old, kept), [[JOB, owed]], 'a closed job that was never billed was taken for finished');
    const { documentId } = await press('job', owed, 'invoice');
    await issue(documentId, '120');
    strict_1.default.deepEqual(await inTheWay(b.client, old, kept), [
        [b.invoice, documentId],
    ]);
});
(0, node_test_1.default)('an open or unbilled record does not merge away with its own lines', async () => {
    const who = await client('Cedar');
    const kept = await job(who, 'Kept job', '0', true);
    const open = await job(who, 'Open job', '0', false);
    strict_1.default.deepEqual(await inTheWay(JOB, open, kept), [[JOB, open]], 'an open job merged away with its lines');
    const unbilled = await job(who, 'Unbilled job', '80', true);
    strict_1.default.deepEqual(await inTheWay(JOB, unbilled, kept), [[JOB, unbilled]], 'a job with 80.00 to bill merged away');
    await move('job', open, 'close');
    strict_1.default.deepEqual(await inTheWay(JOB, open, kept), []);
    // A clock on one of its own lines, stored as the clock stores it, counts.
    const parent = storage.relations.find((r) => r.relationId === JOB_PARENT)
        .relationColumn.physicalName;
    const clocks = await pool.connect();
    try {
        await clocks.query("SET session_replication_role='replica'");
        await clocks.query(`INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at)
     SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,'b',$1,record_id,$2,clock_timestamp()
       FROM (SELECT tenant_id,environment_id,record_id,gen_random_uuid() AS entry_id,1 AS revision,'open' AS state,gen_random_uuid() AS principal_id
         FROM ${table(JOB_LINE)} WHERE "${parent}"=$3) line`, [JOB_LINE, agent_world_js_1.COMPANY, open]);
        strict_1.default.deepEqual(await inTheWay(JOB, open, kept), [[JOB, open]], 'a clock that runs on its own line was not seen');
        await clocks.query('DELETE FROM platform.time_entry_heads');
    }
    finally {
        await clocks.query('RESET session_replication_role');
        clocks.release();
    }
    const { lines } = await preview(JOB, open, kept);
    strict_1.default.deepEqual(lines.map((one) => one.count), [1], 'the lines that stay behind are not said');
    const { confirmation } = await preview(JOB, open, kept);
    const merged = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordMerges.confirm(view, {
        entityId: JOB,
        duplicateId: open,
        keepId: kept,
        ...confirmation,
        requestKey: (0, node_crypto_1.randomUUID)(),
    }));
    strict_1.default.equal(merged.kind, 'merged', JSON.stringify(merged));
});
(0, node_test_1.default)('a line in its last stage never hides the open record it is on', async () => {
    const [old, kept] = [await part('Seal old'), await part('Seal')];
    const who = await client('Dogwood');
    const open = await job(who, 'Fitting', '0', false, old);
    strict_1.default.deepEqual(await inTheWay(b.part, old, kept), [[JOB, open]], 'the stage of a line hid its open job');
    await move('job', open, 'close');
    strict_1.default.deepEqual(await inTheWay(b.part, old, kept), []);
});
(0, node_test_1.default)('billing never drafts an invoice for a customer who is being archived at the same moment', async () => {
    const who = await client('Elm');
    const owed = await job(who, 'Late bill', '60', true);
    const other = await pool.connect();
    const drafts = async () => (await pool.query(`SELECT count(*)::int AS n FROM ${table(b.invoice)} WHERE "${storage.relations.find((r) => r.relationId === b.invoiceClient)
        .relationColumn.physicalName}"=$1`, [who])).rows[0].n;
    try {
        // What the archive of a merge does, held open on its own connection.
        await other.query('BEGIN');
        await other.query(`UPDATE ${table(b.client)} SET archived_at=clock_timestamp(), revision=revision+1 WHERE record_id=$1`, [who]);
        const { rows } = await other.query('SELECT pg_backend_pid() AS pid');
        const pressed = press('job', owed, 'invoice').then(() => 'drafted', (error) => error.message);
        await waitsFor(pool, rows[0].pid, pressed);
        await other.query('COMMIT');
        strict_1.default.match(await pressed, /archived or merged into another one, so nothing was drafted/u);
    }
    finally {
        await other.query('ROLLBACK').catch(() => undefined);
        other.release();
    }
    strict_1.default.equal(await drafts(), 0, 'a live draft names an archived customer');
});
(0, node_test_1.default)('INVOICE-WORDS-1: a merge and a press that drafts its lines again never wait for each other in a circle', async () => {
    const kept = await client('Fir Ltd');
    for (const first of ['press', 'merge']) {
        const who = await client(`Fir ${first}`);
        const { confirmation } = await preview(b.client, who, kept);
        const owed = await job(who, 'Repair', '60', true);
        const { documentId } = await press('job', owed, 'invoice');
        // Its line moved on: the press takes the old one off, with its words.
        await pool.query(`UPDATE ${table(JOB_LINE)} SET revision=revision+1 WHERE "${storage.relations.find((r) => r.relationId === JOB_PARENT)
            .relationColumn.physicalName}"=$1`, [owed]);
        const other = await pool.connect();
        const run = {
            press: () => press('job', owed, 'invoice').then(({ drafted }) => `drafted ${String(drafted)}`, (error) => error.message),
            merge: () => app.runtime.entry
                .run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordMerges.confirm(view, {
                entityId: b.client,
                duplicateId: who,
                keepId: kept,
                ...confirmation,
                requestKey: (0, node_crypto_1.randomUUID)(),
            }))
                .then(({ kind }) => kind, (error) => error.message),
        };
        /** Until this many wait, or the last one ended without waiting. */
        const waiting = async (people, last) => {
            let done = false;
            void last.then(() => {
                done = true;
            });
            for (let tries = 0; tries < 200 && !done; tries++) {
                const { rows } = await pool.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid)) > 0');
                if (rows[0].n >= people)
                    return;
                await new Promise((next) => setTimeout(next, 50));
            }
        };
        const second = first === 'press' ? 'merge' : 'press';
        try {
            // Both arrive while somebody else holds the customer.
            await other.query('BEGIN');
            await other.query(`SELECT 1 FROM ${table(b.client)} WHERE record_id=$1 FOR UPDATE`, [who]);
            const one = run[first]();
            await waiting(1, one);
            const two = run[second]();
            await waiting(2, two);
            await other.query('COMMIT');
            const answers = { [first]: await one, [second]: await two };
            strict_1.default.equal(answers.press, 'drafted 1', JSON.stringify(answers));
            strict_1.default.equal(answers.merge, 'preview', 'a customer with an open draft was merged away');
        }
        finally {
            await other.query('ROLLBACK').catch(() => undefined);
            other.release();
        }
        strict_1.default.equal((await invoiceLines(documentId)).length, 1);
        strict_1.default.deepEqual((await pool.query(`SELECT archived_at IS NOT NULL AS gone FROM ${table(b.client)} WHERE record_id=$1`, [who])).rows, [{ gone: false }]);
    }
});
/** Until somebody waits for `pid`, or the press ended without waiting. */
async function waitsFor(db, pid, ended) {
    let done = false;
    void ended.then(() => {
        done = true;
    });
    for (let tries = 0; tries < 200 && !done; tries++) {
        const { rowCount } = await db.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [pid]);
        if (rowCount)
            return;
        await new Promise((next) => setTimeout(next, 50));
    }
}
