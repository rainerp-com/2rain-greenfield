"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-composed-relation-install
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const business_calendar_seed_js_1 = require("../helpers/business-calendar-seed.js");
// LINE-ROWS-1 G3 on a running server: a tenant job whose task lines each
// link to an asset (any record type). A line links only to an asset of its
// own company -- two companies in the SAME tenant (MIGRATION-RULE finding 2)
// -- the job's page labels each line's asset, and the editor shows a saved
// line's asset without a picker. No preceding-binary proof (rule 21(c);
// FIRST-TENANT-OWED row).
const ns = 'northstar.app';
const f = (local) => `${ns}:field.custom_${local}`;
const ASSET_LINK = `${ns}:relation.custom_job_lines_asset`;
const PARENT = `${ns}:relation.custom_job_lines_parent`;
const change = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Asset',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addRecordType',
            label: 'Job',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLineTable',
            entity: `${ns}:entity.custom_job`,
            label: 'Tasks',
            fields: [
                { label: 'Description', type: 'text' },
                { label: 'Hours', type: 'number' },
            ],
        },
        {
            kind: 'addLink',
            entity: `${ns}:entity.custom_job_lines`,
            label: 'Asset',
            target: `${ns}:entity.custom_asset`,
            required: true,
        },
        {
            kind: 'declareLifecycle',
            entity: `${ns}:entity.custom_job`,
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Active' }, { label: 'Closed' }],
            transitions: [
                { label: 'Start', from: 'Planned', to: 'Active' },
                { label: 'Close', from: 'Active', to: 'Closed' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: `${ns}:entity.custom_job_lines`,
            initial: 'Booked',
            states: [{ label: 'Booked' }, { label: 'Out' }, { label: 'Returned' }],
            transitions: [
                { label: 'Deliver', from: 'Booked', to: 'Out' },
                { label: 'Return', from: 'Out', to: 'Returned' },
            ],
        },
        {
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: {
                kind: 'tenantRecordType',
                recordTypeId: `${ns}:entity.custom_job_lines`,
            },
            fieldId: `${ns}:field.custom_job_lines_starts_at`,
            label: 'Starts at',
            required: false,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        },
    ],
};
(0, node_test_1.default)('a task line links to an asset of its own company only, moves on its own while its job is open, and the job page and editor label it', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('line-rows', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'line-rows',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
            await (0, business_calendar_seed_js_1.seedBusinessCalendar)(pool, {
                tenantId: null,
                timeZone: 'America/Edmonton',
            });
            // Two companies in the SAME tenant and environment.
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const south = (0, node_crypto_1.randomUUID)();
            const southCreated = await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    [`${ns}:field.legal_entity_code`]: 'SOUTH',
                    [`${ns}:field.legal_entity_name`]: 'South',
                    [`${ns}:field.legal_entity_status`]: `${ns}:option.legal_entity_status_active`,
                    [`${ns}:field.legal_entity_is_default`]: false,
                },
            });
            strict_1.default.equal(southCreated.outcome, 'succeeded');
            const create = async (local, company, name) => {
                const created = await world.invoke(`custom_${local}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: { [f(`${local}_name`)]: name },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return created.readBack.recordId;
            };
            const northAsset = await create('asset', agent_world_js_1.COMPANY, 'North crane');
            const southAsset = await create('asset', south, 'South crane');
            const job = await create('job', agent_world_js_1.COMPANY, 'North lift');
            const line = (number, relations, company = agent_world_js_1.COMPANY) => world
                .invoke('custom_job_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [f('job_lines_line_number')]: number,
                    [f('job_lines_description')]: `Task ${number}`,
                    // G7: the line's own start, in its company's calendar zone.
                    [f('job_lines_starts_at')]: {
                        schemaVersion: 'northstar.date-time-value/v1',
                        civil: '2026-12-01T09:00',
                    },
                },
                relations,
            })
                .then((result) => JSON.stringify(result), (error) => `${String(error.code)} ${String(error.subjectId)} ${error.message}`);
            const linked = await line('1', {
                [PARENT]: job,
                [ASSET_LINK]: northAsset,
            });
            strict_1.default.match(linked, /"outcome":"succeeded"/u, linked);
            // Silent-harm claim: a North line never points at South's asset.
            // G16 A3: South's asset is looked up in North's company, so it
            // refuses as an unknown id does, by the link's name.
            const crossed = await line('2', {
                [PARENT]: job,
                [ASSET_LINK]: southAsset,
            });
            strict_1.default.doesNotMatch(crossed, /"outcome":"succeeded"/u, "a North line linked to South's asset");
            strict_1.default.match(crossed, new RegExp(`^MODULE_RELATION_TARGET_NOT_FOUND ${ASSET_LINK} `, 'u'), crossed);
            // The link is required: a line without it is refused by name.
            const missing = await line('3', { [PARENT]: job });
            strict_1.default.match(missing, /^MODULE_REQUIRED_RELATION_MISSING /u, missing);
            const rows = await world.list(`${ns}:query.custom_job_lines_list`, {
                parentScope: { recordId: job, relationId: PARENT },
            });
            strict_1.default.deepEqual(rows.map((row) => row.values[f('job_lines_description')]), ['Task 1'], 'a refused line was written');
            strict_1.default.match(JSON.stringify(rows[0].values[f('job_lines_starts_at')]), /"zone":"America\/Edmonton"/u, "a line date-time lost its company's zone");
            const page = async (surface) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${ns}:surface.${surface}`);
                url.searchParams.set('record', job);
                url.searchParams.set(`${ns}:parameter.custom_job_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const response = await fetch(url, {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                });
                return { status: response.status, html: await response.text() };
            };
            // The editor shows the saved line's asset as text, with no picker
            // a save would ignore. Read while the job is still Planned (its
            // editable state): a closed job's editor is locked by design.
            const editor = await page('custom_job_form');
            strict_1.default.equal(editor.status, 200, editor.html.slice(0, 600));
            strict_1.default.match(editor.html, /class="draft-line__fixed"[^>]*>North crane<\/span>/u);
            // G6: each line moves on its own while its job is in a state with
            // an action -- also after the job left its editable state -- and
            // never once the job is Closed.
            const second = await line('4', {
                [PARENT]: job,
                [ASSET_LINK]: northAsset,
            });
            strict_1.default.match(second, /"outcome":"succeeded"/u, second);
            const move = async (local, recordId) => {
                const current = await world.read(local.startsWith('custom_job_lines')
                    ? 'custom_job_lines'
                    : 'custom_job', recordId);
                return world
                    .invoke(local, { recordId, expectedRevision: current.revision })
                    .then((result) => JSON.stringify(result), (error) => `${String(error.code)} ${error.message}`);
            };
            const [lineOne, lineTwo] = (await world.list(`${ns}:query.custom_job_lines_list`, {
                parentScope: { recordId: job, relationId: PARENT },
            })).map((row) => row.recordId);
            const delivered = await move('custom_job_lines_action_deliver', lineOne);
            strict_1.default.match(delivered, /"outcome":"succeeded"/u, delivered);
            const started = await move('custom_job_action_start', job);
            strict_1.default.match(started, /"outcome":"succeeded"/u, started);
            // The job is Active, no longer editable: a line still moves.
            const out = await move('custom_job_lines_action_deliver', lineTwo);
            strict_1.default.match(out, /"outcome":"succeeded"/u, out);
            const closed = await move('custom_job_action_close', job);
            strict_1.default.match(closed, /"outcome":"succeeded"/u, closed);
            // Silent-harm claim: no line moves under a closed job.
            const late = await move('custom_job_lines_action_return', lineOne);
            strict_1.default.doesNotMatch(late, /"outcome":"succeeded"/u, 'a line moved under a closed job');
            strict_1.default.match(late, /^MODULE_OPERATION_PRECONDITION_REFUSED /u, late);
            // The job's page labels the line's asset through the asset List.
            const detail = await page('custom_job_detail');
            strict_1.default.equal(detail.status, 200, detail.html.slice(0, 600));
            strict_1.default.match(detail.html, /North crane/u);
            strict_1.default.doesNotMatch(detail.html, /South crane/u);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
