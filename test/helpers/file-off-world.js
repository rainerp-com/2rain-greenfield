"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refusedWith = exports.COMPANY = exports.photosOf = exports.localOf = exports.TRADES = exports.PIXEL = exports.NS = void 0;
exports.fileOffWorld = fileOffWorld;
/**
 * FILE-OFF-1: records of two trades with photos and an action that needs one,
 * invoices, the owner (Ana), and Ben, whose role holds only what a test gives it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
Object.defineProperty(exports, "COMPANY", { enumerable: true, get: function () { return agent_world_js_1.COMPANY; } });
const count_books_world_js_1 = require("./count-books-world.js");
const invoice_words_fixture_js_1 = require("./invoice-words-fixture.js");
const job_gaps_276_setup_js_1 = require("./job-gaps-276-setup.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const role_reads_world_js_1 = require("./role-reads-world.js");
exports.NS = 'northstar.app:';
exports.PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** A workshop and a haulier. */
exports.TRADES = ['Repairs', 'Loads'];
const localOf = (trade) => `custom_${trade.toLowerCase()}`;
exports.localOf = localOf;
/** The one place for photos of a record, by the IDs its design gave it. */
const photosOf = ({ surfaceId }) => (0, field_member_draft_js_1.documentFieldMembers)(surfaceId.replace(':surface.', ':entity.').slice(0, -'_detail'.length), 'Photos', { accepted: 'images' }).at(-1);
exports.photosOf = photosOf;
const set = (patches) => ({ kind: 'changeSet', patches });
let made;
const release = () => (made ??= (0, role_reads_fixture_js_1.roleReadsRelease)(...exports.TRADES.map((trade) => set((0, job_gaps_276_setup_js_1.extraPatches)(trade))), ...exports.TRADES.map((trade) => (0, job_gaps_276_setup_js_1.rulesOn)(trade)[2]), 
// Invoices with lines; what they post is proved elsewhere.
set((0, invoice_words_fixture_js_1.invoiceWordsTypes)().filter(({ kind }) => kind !== 'declareOpenItemPosting')), (0, invoice_words_fixture_js_1.invoiceTemplate)()));
async function fileOffWorld(name) {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)(name, release());
    const pool = w.admin;
    const tenantId = w.tenant;
    const environmentId = w.environment;
    await pool.query(`ALTER DATABASE "${w.world.databaseName}" SET north_star.isolated_document_demo='on'`);
    // A second process over the same release, which takes files.
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: release(),
        documentDemoScanner: true,
        port: 0,
    });
    const openTakeOff = (opened = true) => (0, count_books_world_js_1.openStockDifferences)(pool, opened, 'takeOffFiles');
    const documents = app.runtime.documents;
    const runAs = (cookie) => (work) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${cookie}` } }, work);
    const personOf = async (cookie) => {
        const run = runAs(cookie);
        const id = await run((view) => Promise.resolve(view.principalId));
        const target = (at) => ({
            list: async () => (await run((view) => documents.list(view, at)))
                .map(({ fileName }) => fileName)
                .sort(),
            files: () => run((view) => documents.list(view, at)),
            changes: () => run((view) => documents.fileChanges(view, at)),
            add: (fileName, field = true) => {
                const limit = (0, document_gateway_js_1.documentDeadline)();
                const place = field ? (0, exports.photosOf)(at) : null;
                return run((view) => documents.upload(view, at, {
                    retryKey: (0, node_crypto_1.randomUUID)(),
                    fieldId: place?.fieldId ?? null,
                    categoryId: place?.categoryId ?? null,
                    fileName,
                    contentType: 'image/png',
                }, () => Promise.resolve(exports.PIXEL), limit.signal, limit));
            },
            open: async (file) => {
                let bytes = 0;
                await run((view) => documents.read(view, at, file.linkId, file.versionId, (_, body) => {
                    bytes = body.length;
                }));
                return bytes;
            },
            off: (linkId, reason = 'wrong machine', seen = 0) => run((view) => documents.turnFile(view, at, { linkId, off: true, reason, seen })),
            back: (linkId, seen = 1) => run((view) => documents.turnFile(view, at, {
                linkId,
                off: false,
                reason: '',
                seen,
            })),
        });
        return { id, run, at: target };
    };
    const owner = await personOf(w.ana.actor);
    const ilse = await personOf(w.ben.actor);
    strict_1.default.notEqual(owner.id, ilse.id);
    const design = async () => (await pool.query('SELECT platform.document_app($1,$2) AS app', [tenantId, environmentId])).rows[0].app;
    /** Ilse holds one role, in `at`, that reads both trades and has these ticks. */
    const hold = async (choices, at = agent_world_js_1.COMPANY, alone = true) => {
        const live = await design();
        if (alone)
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = now()
          WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [tenantId, environmentId, ilse.id]);
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [tenantId, environmentId, role, `staff-business:files:${role}`]);
        const permissions = [
            ...exports.TRADES.map((trade) => `${exports.NS}permission.${(0, exports.localOf)(trade)}_read`),
            // The pages of the demo sign-in ask for the companies of the person.
            `${exports.NS}permission.legal_entity_read`,
        ];
        const pairs = [
            ...[
                ['semantic-query-boundary', 'gateway.semantic-query'],
                ['semantic-operation-boundary', 'gateway.semantic-operation'],
                ['legal-entity-read-scope', 'scope.legal-entity'],
            ].map(([permission, resource]) => [
                `northstar.runtime:permission.${permission}`,
                `northstar.runtime:${resource}`,
            ]),
            ...live.permissions
                .filter((one) => permissions.includes(one.permissionId))
                .map((one) => [one.permissionId, one.resource.targetId]),
            ...(0, index_js_1.roleChoiceGrants)(live, {
                applicationPermissions: permissions,
                choices,
            }),
        ];
        for (const [permission, resource] of pairs)
            await pool.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)', [tenantId, environmentId, role, permission, resource]);
        await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [tenantId, environmentId, ilse.id, role, at]);
    };
    const at = (local, recordId) => ({
        surfaceId: `${exports.NS}surface.${local}_detail`,
        recordId,
        companyId: agent_world_js_1.COMPANY,
    });
    const record = async (trade, title = 'J-1') => at((0, exports.localOf)(trade), await w.made((0, exports.localOf)(trade), { name: title }));
    /** The action that needs a photo; its words when it is refused. */
    const putInOrder = (trade, recordId) => w.act(w.ana, (0, exports.localOf)(trade), 'action_in_order', recordId).then(({ outcome }) => outcome, (error) => error.message);
    const stage = async (trade, recordId) => (await w.get(w.ana, (0, exports.localOf)(trade), recordId)).values[`${exports.NS}derived_state_field.machine.${(0, exports.localOf)(trade)}`];
    /** An invoice of one line, and the press that issues it. */
    const invoice = async () => {
        const client = (0, node_crypto_1.randomUUID)();
        const added = await w.invokeAs(w.ana, 'custom_client_create', {
            recordId: client,
            values: { [`${exports.NS}field.custom_client_name`]: 'Ruben Oak' },
        });
        strict_1.default.equal(added.outcome, 'succeeded');
        const recordId = await w.made('custom_invoice', { name: 'Repair', currency: 'CAD' }, { client });
        const line = await w.made('custom_invoice_lines', { line_number: '1', item: 'Pump fitted', amount: '45' }, { parent: recordId });
        return {
            at: at('custom_invoice', recordId),
            issue: async () => {
                const done = await w.act(w.ana, 'custom_invoice', 'action_issue', recordId, {
                    arguments: {
                        total: '45',
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                            { recordId: line, revision: 1 },
                        ]),
                    },
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                return (await pool.query('SELECT number FROM platform.open_item_issued_numbers WHERE record_id=$1', [recordId])).rows[0].number;
            },
        };
    };
    /** The PDF of an invoice, made here. */
    const paper = (target) => owner.run((view) => documents.generate(view, target, invoice_words_fixture_js_1.TEMPLATE, (0, node_crypto_1.randomUUID)(), new AbortController().signal));
    /** As a database session of this person, rolled back afterwards. */
    const session = async (work, who = owner.id, tenant = tenantId) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)", [tenant, environmentId, who]);
            return await work(client);
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    return {
        pool,
        tenantId,
        environmentId,
        app,
        openTakeOff,
        owner,
        ilse,
        hold,
        record,
        putInOrder,
        stage,
        invoice,
        paper,
        session,
        entityOf: (trade) => (0, invoice_words_fixture_js_1.entity)(trade.toLowerCase()),
        close: () => app.close(),
    };
}
/** Refused with this status and exactly these words. */
const refusedWith = (work, status, words, message) => strict_1.default.rejects(work, (error) => {
    strict_1.default.ok(error instanceof document_gateway_js_1.DocumentRequestError, String(error));
    strict_1.default.equal(error.status, status, error.message);
    if (typeof words === 'string')
        strict_1.default.equal(error.message, words);
    else
        strict_1.default.match(error.message, words);
    return true;
}, message);
exports.refusedWith = refusedWith;
