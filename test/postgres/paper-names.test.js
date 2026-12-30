"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-684 (estimate 150 s)
/**
 * PAPER-NAMES-1 on PostgreSQL: a packing slip says for whom, where to and what
 * is in the box, though its lines hold a quantity and links only; a work order
 * says the machine's serial number and its site. By the page's own requests,
 * with the rights of the person who makes the paper: what they may not see is
 * named before it is made, stays empty, and a kept paper that shows it does
 * not open for them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const role_choices_js_1 = require("../../packages/canonical-model/src/role-choices.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const index_js_3 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const paper_names_design_js_1 = require("../helpers/paper-names-design.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const parsed = (patch) => {
    const result = (0, index_js_2.parseCustomizationPatch)(patch);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
const TYPES = [paper_names_design_js_1.SLIP_TYPES, paper_names_design_js_1.JOB_TYPES].map((patches) => parsed({ kind: 'changeSet', patches }));
const applied = (0, index_js_2.applyCustomizationPatches)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), TYPES, undefined, true);
strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
const papers = {
    slip: (0, paper_names_design_js_1.paper)(applied.authored, 'slip'),
    job: (0, paper_names_design_js_1.paper)(applied.authored, 'job'),
    plain: (0, paper_names_design_js_1.paper)(applied.authored, 'slip', {
        ...paper_names_design_js_1.SLIP_EDIT,
        label: 'Plain slip',
        fields: [(0, paper_names_design_js_1.field)('slip_name')],
        table: {
            ...paper_names_design_js_1.SLIP_EDIT.table,
            columns: [(0, paper_names_design_js_1.field)('slip_lines_quantity')],
        },
    }),
};
(0, node_test_1.default)('a paper prints the names of linked records', { timeout: 900_000 }, async (t) => (0, postgres_js_1.withEphemeralPostgres)('paper-names', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, combined_business_js_1.installableRelease)([
            ...TYPES,
            ...Object.values(papers).map(parsed),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'paper-names',
        documentDemoScanner: true,
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const { tenantId, environmentId } = app.runtime.identity;
        const request = async (local, record, more, { as = 'manager', company = agent_world_js_1.COMPANY } = {}) => {
            const url = new URL('/documents', app.baseUrl);
            url.search = new URLSearchParams({
                surface: `${NS}surface.custom_${local}_detail`,
                record,
                company,
                ...more,
            }).toString();
            return fetch(url, {
                method: more.mode === 'generate' ? 'POST' : 'GET',
                headers: {
                    origin: app.baseUrl,
                    cookie: `northstar-demo-actor=${as}`,
                },
            });
        };
        const press = (local, record, template, who, without) => request(local, record, {
            template,
            mode: 'generate',
            retryKey: (0, node_crypto_1.randomUUID)(),
            ...(without && { without }),
        }, who);
        const made = async (...args) => {
            const [local, record, template, who] = args;
            const response = await press(...args);
            strict_1.default.equal(response.status, 201, await response.clone().text());
            const kept = (await response.json());
            const open = (as = who) => request(local, record, {
                template,
                mode: 'download',
                version: kept.versionId,
                link: kept.linkId,
            }, as);
            const bytes = async () => {
                const answer = await open();
                strict_1.default.equal(answer.status, 200, await answer.clone().text());
                return Buffer.from(await answer.arrayBuffer());
            };
            return { ...kept, open, bytes, text: (0, document_pdf_text_js_1.documentPdfText)(await bytes()) };
        };
        const inOrder = (text, words) => {
            let from = 0;
            for (const word of words) {
                const at = text.indexOf(word, from);
                strict_1.default.ok(at >= 0, `${word} after ${String(from)} in:\n${text}`);
                from = at + word.length;
            }
        };
        /** A record of a type that all companies share. */
        const item = async (name, number) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke('item_create', {
                recordId,
                values: {
                    [`${NS}field.item_name`]: name,
                    [`${NS}field.item_sku`]: number,
                    [`${NS}field.item_base_unit`]: 'EA',
                    [`${NS}field.item_standard_cost_cad`]: '17.25',
                },
                relations: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        };
        const add = async (...args) => (await world.create(`custom_${args[0]}`, args[1], args[2])).recordId;
        const rename = async (local, recordId, values) => {
            const { revision } = await world.read(`custom_${local}`, recordId);
            const done = await world.invoke(`custom_${local}_update`, {
                recordId,
                expectedRevision: revision,
                patch: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                    (0, paper_names_design_js_1.field)(`${local}_${name}`),
                    value,
                ])),
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const filter = await item('Filter 10 inch', 'F-10');
        const belt = await item('Belt', 'B-2');
        const farm = await add('client', {
            name: 'Maple Farm',
            address: '12 Hill Road',
            hourly_pay: '31.5',
        });
        const order = await add('request', { name: 'Order 7' }, { client: farm });
        const askedLine = await add('request_lines', { line_number: '1', quantity: '6' }, { parent: order, part: filter });
        const slip = await add('slip', { name: 'Slip 1' }, { client: farm, request: order });
        await add('slip_lines', { line_number: '1', quantity: '3' }, { parent: slip, part: filter, asked_line: askedLine });
        let first;
        let original;
        await t.test('the slip says for whom, where to and what is in the box: 3 of 6', async () => {
            first = await made('slip', slip, papers.slip.templateId);
            original = await first.bytes();
            inOrder(first.text, [
                'Name: Slip 1',
                'Client · Name: Maple Farm',
                'Client · Address: 12 Hill Road',
                'Request · Name: Order 7',
                'Request · Client · Name: Maple Farm',
                'In the box',
                '3',
                'Filter 10 inch',
                'F-10',
                'F-10',
            ]);
            const box = first.text.slice(first.text.indexOf('In the box'));
            strict_1.default.ok(!/(^|\D)6(\D|$)/u.test(box), box);
            for (const hidden of ['17.25', '31.5'])
                strict_1.default.ok(!first.text.includes(hidden), hidden);
        });
        await t.test('the work order says the machine’s serial number and its site', async () => {
            const site = await add('site', {
                name: 'North barn',
                address: '4 Mill Lane',
            });
            const machine = await add('machine', { name: 'Loader 7', serial_number: 'SN-4471' }, { site });
            const job = await add('job', { name: 'Job 9' }, { machine });
            const use = await add('use', { name: 'Belts', quantity: '2' }, { job, part: belt });
            await add('use_lines', { line_number: '1', quantity: '1' }, { parent: use, part: filter });
            const { text } = await made('job', job, papers.job.templateId);
            inOrder(text, [
                'Machine · Name: Loader 7',
                'Machine · Serial number: SN-4471',
                'Machine · Site · Name: North barn',
                'Machine · Site · Address: 4 Mill Lane',
                'Parts used',
                '2',
                'Belt',
                '1',
                'F-10',
            ]);
        });
        await t.test('a link that names nobody leaves its place empty', async () => {
            const bare = await add('slip', { name: 'Slip 2' });
            await add('slip_lines', { line_number: '1', quantity: '4' }, { parent: bare });
            const { text, fileName } = await made('slip', bare, papers.slip.templateId);
            inOrder(text, [
                'Client · Name: -',
                'Request · Client · Name: -',
                'In the box',
                '4',
                '-',
            ]);
            strict_1.default.ok(!fileName.includes('left out'), fileName);
        });
        await t.test('renamed later, the made paper keeps its bytes and a new one says the new name', async () => {
            await rename('client', farm, { name: 'Maple Farm East' });
            strict_1.default.ok((await first.bytes()).equals(original));
            const second = await made('slip', slip, papers.slip.templateId);
            inOrder(second.text, [
                'Client · Name: Maple Farm East',
                'Request · Client · Name: Maple Farm East',
            ]);
            await rename('client', farm, { name: 'Maple Farm' });
        });
        await t.test('a record archived, as a merge leaves it, is still who the link names', async () => {
            // A page refuses to archive what a live record names; a merge does
            // it, and leaves the names of older records as they were.
            const archive = async (at) => {
                for (const [type, record] of [
                    [(0, paper_names_design_js_1.entity)('client'), farm],
                    [`${NS}entity.item`, filter],
                ])
                    strict_1.default.equal((await pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', type)} SET archived_at=${at} WHERE record_id=$1`, [record])).rowCount, 1);
            };
            await archive('clock_timestamp()');
            try {
                const later = await made('slip', slip, papers.slip.templateId);
                inOrder(later.text, [
                    'Client · Name: Maple Farm',
                    'Client · Address: 12 Hill Road',
                    'Filter 10 inch',
                    'F-10',
                ]);
                strict_1.default.ok((await first.bytes()).equals(original));
            }
            finally {
                await archive('NULL');
            }
        });
        const withdraw = async (permission) => {
            const taken = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
            strict_1.default.ok(taken.rowCount, permission);
            return () => pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [permission]);
        };
        await t.test('without the right to clients the places are named, stay empty, and the older paper is closed', async (one) => {
            const back = await withdraw(`${NS}permission.custom_client_read`);
            one.after(back);
            const count = async () => (await pool.query('SELECT count(*) AS n FROM platform.document_versions')).rows[0].n;
            const before = await count();
            const response = await press('slip', slip, papers.slip.templateId);
            const question = (await response.json());
            strict_1.default.equal(response.status, 409, question.message);
            strict_1.default.match(question.message, /^This paper leaves out what you may not see: “Client · Name”, “Client · Address”, “Request · Client · Name”\. Nothing was made\./u);
            strict_1.default.ok(!question.message.includes('Maple'), question.message);
            strict_1.default.equal(await count(), before, 'made before the yes');
            const without = await made('slip', slip, papers.slip.templateId, undefined, question.without);
            inOrder(without.text, [
                'Client · Name: -',
                'Client · Address: -',
                'Request · Name: Order 7',
                'Request · Client · Name: -',
                '3',
                'Filter 10 inch',
            ]);
            strict_1.default.match(without.fileName, /parts left out/u);
            const closed = await first.open();
            strict_1.default.equal(closed.status, 404);
            strict_1.default.match((await closed.json()).message, /shows something you may not see/u);
            await back();
            strict_1.default.ok((await first.bytes()).equals(original));
        });
        await t.test('a field kept from the person closes the older paper that shows it', async (one) => {
            const hides = one.mock.method(app.runtime.queryGateway, 'previewWithheldFields', () => Promise.resolve(new Set([(0, paper_names_design_js_1.field)('client_address')])));
            const closed = await first.open();
            hides.mock.restore();
            strict_1.default.equal(closed.status, 404, 'a paper with a withheld field');
            strict_1.default.equal((await first.open()).status, 200);
        });
        await t.test('the database refuses a paper that hides what it leaves out', async () => {
            const { rows } = await pool.query('SELECT generated_source AS source FROM platform.document_versions WHERE version_id=$1', [first.versionId]);
            const source = rows[0].source;
            const places = (changed, at, block) => pool.query('SELECT platform.document_names_place($1,$2,$3,$4,$5) AS ok', [
                changed,
                at,
                (0, paper_names_design_js_1.query)('slip_get'),
                papers.slip.layout[block],
                String(block),
            ]);
            const ok = async (changed, block = 2) => (await places(changed, 'header', block)).rows[0].ok;
            strict_1.default.equal(await ok(source), true);
            strict_1.default.equal(await ok(source, 5), true, 'two links');
            strict_1.default.equal(await ok({ ...source, linkedNames: [] }), false);
            strict_1.default.equal(await ok({
                ...source,
                linkedNames: source.linkedNames.map((one) => ({
                    ...one,
                    fields: [],
                })),
            }), false, 'a field nobody would ask for');
            strict_1.default.equal(await ok({
                ...source,
                linkedNames: source.linkedNames.filter(({ path }) => path.length === 2),
            }, 5), false, 'the record between');
        });
        await t.test('two companies: each reads its own records', async () => {
            const otherId = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke('legal_entity_create', {
                recordId: otherId,
                values: {
                    [`${NS}field.legal_entity_code`]: 'EAST',
                    [`${NS}field.legal_entity_name`]: 'East company',
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                    [`${NS}field.legal_entity_is_default`]: false,
                },
                relations: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const east = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), '', 'paper-names', otherId);
            const theirs = await east.create('custom_client', {
                name: 'Birch Mill',
                address: '9 Quay',
            });
            const theirSlip = await east.create('custom_slip', { name: 'Slip E' }, { client: theirs.recordId });
            const { text } = await made('slip', theirSlip.recordId, papers.slip.templateId, { company: otherId });
            inOrder(text, ['Client · Name: Birch Mill', '9 Quay']);
            // A slip of one company naming the other's client is no slip.
            await strict_1.default.rejects(world.create('custom_slip', { name: 'Crossed' }, { client: theirs.recordId }));
            // Asked for by its ID, in the wrong company, it is not there.
            const asks = (company) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: (0, paper_names_design_js_1.query)('client_list'),
                arguments: {
                    includeArchived: true,
                    [`${NS}parameter.custom_client_list_legal_entity_scope`]: company,
                    list: {
                        schemaVersion: index_js_3.SHARED_LIST_QUERY_VERSION,
                        cursor: null,
                        pageSize: 2,
                        search: '',
                        matchMode: 'prefix',
                        sort: [],
                        relationLabels: [],
                        recordIds: [theirs.recordId, farm],
                    },
                },
            }));
            const ids = async (company) => (await asks(company)).records.map(({ recordId }) => recordId);
            strict_1.default.deepEqual(await ids(agent_world_js_1.COMPANY), [farm]);
            strict_1.default.deepEqual(await ids(otherId), [theirs.recordId]);
        });
        await t.test('two hundred lines with two hundred parts are read in a few reads', async () => {
            const job = await add('job', { name: 'Overhaul' });
            const parts = await Promise.all([0, 1, 2, 3].map(async (lane) => {
                const own = [];
                for (let n = lane; n < 200; n += 4)
                    own[n] = await item(`Bolt ${String(n)}`, `BOLT-${String(n)}`);
                return own;
            }));
            await Promise.all([0, 1, 2, 3].map(async (lane) => {
                for (let n = lane; n < 100; n += 4) {
                    const use = await add('use', { name: `Use ${String(n)}`, quantity: '1' }, { job, part: belt });
                    for (const half of [0, 1])
                        await add('use_lines', { line_number: String(half + 1), quantity: '1' }, {
                            parent: use,
                            part: parts[(n * 2 + half) % 4][n * 2 + half],
                        });
                }
            }));
            const reads = new Map();
            const { invoke } = semantic_query_gateway_js_1.SemanticQueryGateway.prototype;
            semantic_query_gateway_js_1.SemanticQueryGateway.prototype.invoke = function (view, ask, more) {
                const { queryId, arguments: args } = ask;
                if (args.list?.recordIds)
                    reads.set(queryId, (reads.get(queryId) ?? 0) + 1);
                return invoke.call(this, view, ask, more);
            };
            let text;
            const from = performance.now();
            try {
                const response = await press('job', job, papers.job.templateId);
                strict_1.default.equal(response.status, 201, await response.clone().text());
                const seconds = (performance.now() - from) / 1000;
                t.diagnostic(`200 lines: ${seconds.toFixed(1)} s`);
                strict_1.default.ok(seconds < 20, `${seconds.toFixed(1)} s`);
                const { versionId } = (await response.json());
                const { rows } = await pool.query(`SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                   USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`, [versionId]);
                text = (0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes);
            }
            finally {
                semantic_query_gateway_js_1.SemanticQueryGateway.prototype.invoke = invoke;
            }
            for (let n = 0; n < 200; n++)
                strict_1.default.ok(new RegExp(`BOLT-${String(n)}(?!\\d)`, 'u').test(text), `BOLT-${String(n)}`);
            t.diagnostic(JSON.stringify([...reads]));
            // The links of 200 lines, their 200 parts, and the one belt.
            strict_1.default.equal(reads.get((0, paper_names_design_js_1.query)('use_lines_list')), 2);
            strict_1.default.equal(reads.get(`${NS}query.item_list`), 3);
            strict_1.default.ok([...reads.values()].reduce((a, b) => a + b, 0) <= 7);
        });
        await t.test('a role of one company prints a shared part only by the tick that shows names', async (one) => {
            const buyer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => view.principalId);
            const at = [tenantId, environmentId, buyer];
            const { rows } = await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id=$4
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL
                RETURNING role_id::text AS role`, [...at, agent_world_js_1.COMPANY]);
            strict_1.default.ok(rows.length);
            const roles = rows.map(({ role }) => role);
            // Every paper carries the company's name: a right of its own.
            await pool.query(`WITH made AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
                 VALUES($1,$2,gen_random_uuid(),'demo-company-names') RETURNING role_id),
               given AS (INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT $1,$2,role_id,'northstar.app:permission.legal_entity_read','northstar.app:entity.legal_entity' FROM made)
               INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
                 SELECT $1,$2,gen_random_uuid(),$3,role_id FROM made`, at);
            const response = await press('slip', slip, papers.slip.templateId, {
                as: 'buyer',
            });
            const question = (await response.json());
            strict_1.default.equal(response.status, 409, question.message);
            strict_1.default.match(question.message, /may not see: “Part · Item name” in “In the box”, “Part · SKU” in “In the box”, “Asked line · Part · SKU” in “In the box”\./u);
            strict_1.default.equal((await first.open({ as: 'buyer' })).status, 404);
            const database = async () => (await pool.query(`WITH who AS MATERIALIZED (SELECT set_config('north_star.tenant_id',$1,true) AS t, set_config('north_star.environment_id',$2,true) AS e,
                      set_config('north_star.principal_id',$3,true) AS p)
                   SELECT platform.document_names_right(platform.document_app(who.t::uuid,who.e::uuid,NULL),'northstar.app:query.item_list',$4) AS ok
                     FROM who WHERE who.p IS NOT NULL`, [...at, agent_world_js_1.COMPANY])).rows[0].ok;
            strict_1.default.equal(await database(), false, 'the database for a right held in one company');
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,id,$4,$5 FROM unnest($3::uuid[]) id`, [
                tenantId,
                environmentId,
                roles,
                index_js_1.SHARED_NAMES_PERMISSION_ID,
                index_js_1.SHARED_NAMES_RESOURCE_ID,
            ]);
            one.after(() => pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1', [index_js_1.SHARED_NAMES_PERMISSION_ID]));
            const named = await made('slip', slip, papers.slip.templateId, {
                as: 'buyer',
            });
            strict_1.default.equal(await database(), true, 'with the mark for names');
            inOrder(named.text, ['3', 'Filter 10 inch', 'F-10', 'F-10']);
            strict_1.default.equal((await first.open({ as: 'buyer' })).status, 200);
        });
        const buyerId = () => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => view.principalId);
        const asked = async (...args) => {
            const response = await press(...args);
            const answer = (await response.json());
            return { status: response.status, ...answer };
        };
        await t.test('a tick of the role that shows items serves too, without the right to read them', async (one) => {
            const at = [tenantId, environmentId, await buyerId()];
            const roles = (await pool.query(`SELECT role_id::text AS role FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NOT NULL AND revoked_at IS NULL`, at)).rows.map(({ role }) => role);
            const taken = (when) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${when} WHERE role_id=ANY($1::uuid[]) AND permission_id=$2`, [roles, `${NS}permission.item_read`]);
            strict_1.default.ok((await taken('clock_timestamp()')).rowCount);
            one.after(() => taken('NULL'));
            const mark = (0, role_choices_js_1.sharedRecordPermissionId)(`${NS}entity.item`);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,id,$4,$5 FROM unnest($3::uuid[]) id`, [tenantId, environmentId, roles, mark, `${NS}entity.item`]);
            const { text } = await made('slip', slip, papers.slip.templateId, {
                as: 'buyer',
            });
            inOrder(text, ['3', 'Filter 10 inch', 'F-10', 'F-10']);
            strict_1.default.equal((await first.open({ as: 'buyer' })).status, 200);
            await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1', [mark]);
            strict_1.default.equal((await first.open({ as: 'buyer' })).status, 404);
        });
        await t.test('the record between may not be read: what stands behind it is not told', async (one) => {
            const back = await withdraw(`${NS}permission.custom_request_read`);
            one.after(back);
            const question = await asked('slip', slip, papers.slip.templateId);
            strict_1.default.equal(question.status, 409, question.message);
            strict_1.default.match(question.message, /may not see: “Request · Name”, “Request · Client · Name”/u);
            // Another right goes before the second press: it is asked anew.
            const items = await withdraw(`${NS}permission.item_read`);
            one.after(items);
            const second = await press('slip', slip, papers.slip.templateId, undefined, question.without);
            strict_1.default.equal(second.status, 409, 'a yes to a shorter list');
        });
        await t.test('a letter the paper cannot show is named by its place', async () => {
            const client = await add('client', { name: 'Łukasz' });
            const record = await add('slip', { name: 'Slip L' }, { client });
            const refused = await asked('slip', record, papers.slip.templateId);
            strict_1.default.equal(refused.status, 422);
            strict_1.default.equal(refused.message, '“Client · Name” holds the character “Ł”, which the printed document cannot show. Nothing was made.');
            await rename('client', client, { name: 'Lukas' });
            await add('slip_lines', { line_number: '1', quantity: '1' }, { parent: record, part: await item('Ωμέγα', 'O-1') });
            const again = await asked('slip', record, papers.slip.templateId);
            strict_1.default.equal(again.status, 422);
            strict_1.default.match(again.message, /^“Part · Item name” in “In the box”, line 1, holds the character “Ω”/u);
        });
        await t.test('an old paper opens after the list of linked records was taken away', async () => {
            const { rows } = await pool.query(`WITH who AS MATERIALIZED (SELECT set_config('north_star.tenant_id',$1,true) AS t, set_config('north_star.environment_id',$2,true) AS e,
                  set_config('north_star.principal_id',$3,true) AS p),
                kept AS MATERIALIZED (SELECT platform.document_app(who.t::uuid,who.e::uuid,v.release_id) AS made, one FROM who,
                  platform.document_versions v, jsonb_array_elements(v.generated_source->'linkedNames') one
                  WHERE who.p IS NOT NULL AND v.version_id=$4 AND one->>'queryId'=$5 LIMIT 1),
                gone AS (SELECT made, one, jsonb_set(made,'{queries}',(SELECT jsonb_agg(q) FROM jsonb_array_elements(made->'queries') q
                  WHERE q->>'queryId'<>$5)) AS today FROM kept)
              SELECT ARRAY[platform.document_names_allowed(today,made,one,$6,false),
                platform.document_names_allowed(today,made,one,$6,true),
                platform.document_names_allowed(today,made || jsonb_build_object('roleReads',jsonb_build_array(jsonb_build_object('entityId',one->'entityId'))),one,$6,false),
                platform.document_names_allowed(made,made,one,$6,true),
                platform.document_names_allowed(made,made,jsonb_set(one,'{companyId}',to_jsonb($1::text)),$6,false)] AS ok FROM gone`, [
                tenantId,
                environmentId,
                await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => view.principalId),
                first.versionId,
                (0, paper_names_design_js_1.query)('client_list'),
                agent_world_js_1.COMPANY,
            ]);
            strict_1.default.deepEqual(rows[0].ok, 
            // Opened later, yes; made anew, no; not where some role saw only a
            // part of those records, which nothing tells apart any more; made
            // with the list, yes; a record of another company, never.
            [true, false, false, true, false], 'who opens a paper by the design it was made with');
        });
        await t.test('two hundred lines of its own are printed, three hundred and one are refused', async () => {
            const record = await add('slip', { name: 'Slip 200' });
            const lines = (from, to) => Promise.all([0, 1, 2, 3].map(async (lane) => {
                for (let n = from + lane; n < to; n += 4)
                    await add('slip_lines', { line_number: String(n + 1), quantity: String(n + 1) }, { parent: record, part: n % 2 ? belt : filter });
            }));
            await lines(0, 200);
            const whole = await made('slip', record, papers.slip.templateId);
            const box = whole.text.slice(whole.text.indexOf('In the box'));
            strict_1.default.equal(box.split('B-2').length - 1, 100);
            strict_1.default.equal(box.split('Filter 10 inch').length - 1, 100);
            for (const n of [1, 100, 101, 200])
                strict_1.default.match(box, new RegExp(`(^|\\D)${String(n)}(\\D|$)`, 'u'));
            await lines(200, 301);
            const refused = await asked('slip', record, papers.slip.templateId);
            strict_1.default.equal(refused.status, 422);
            strict_1.default.match(refused.message, /has 301 lines and a paper prints at most 300/u);
        });
        await t.test('a paper without the new choice is stored as before', async () => {
            const sheet = await made('slip', slip, papers.plain.templateId);
            const { rows } = await pool.query(`SELECT array(SELECT jsonb_object_keys(generated_source) ORDER BY 1) AS keys
               FROM platform.document_versions WHERE version_id=$1`, [sheet.versionId]);
            strict_1.default.ok(!rows[0].keys.includes('linkedNames'));
            strict_1.default.ok(!rows[0].keys.includes('leftOut'));
        });
    }
    finally {
        await app.close();
    }
}));
