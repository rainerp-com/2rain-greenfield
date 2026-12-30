"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-399 (estimate 171 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const as_saved_js_1 = require("../helpers/as-saved.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const pg_1 = require("pg");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const postgres_js_1 = require("../helpers/postgres.js");
const line_fill_js_1 = require("../../packages/canonical-model/src/line-fill.js");
(0, node_test_1.default)('line fill guards its exact preview, source scope and generated lines across releases', { timeout: 900000 }, async () => {
    const slug = 'line-fill';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = 'postgresql://' +
            String(connection.user) +
            '@' +
            String(connection.host) +
            ':' +
            String(connection.port) +
            '/' +
            String(connection.database);
        const { authored, bindings } = (0, line_fill_fixture_js_1.fillFixture)();
        (0, as_saved_js_1.placeButtons)(['custom_sheet', 'fillLines'])(authored);
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings);
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, slug, {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const cookie = (actor) => ({
                headers: { cookie: 'northstar-demo-actor=' + actor },
            });
            const preview = (record, actor = 'manager') => runtime.entry.run(cookie(actor), (view) => runtime.operationGateway.previewLineFill(view, line_fill_fixture_js_1.fill.id, record));
            const who = (actor) => runtime.entry.run(cookie(actor), (view) => Promise.resolve({
                principal: view.principalId,
                release: view.release.releaseId,
            }));
            const pattern = async (company = agent_world_js_1.COMPANY) => {
                const result = await world.invoke('custom_pattern_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: {
                        [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Pattern',
                        [(0, line_fill_fixture_js_1.field)('pattern_batch')]: '4',
                    },
                });
                return result.readBack.recordId;
            };
            const sheet = async (source) => {
                const result = await world.invoke('custom_sheet_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_fill_fixture_js_1.field)('sheet_name')]: 'Sheet',
                        [(0, line_fill_fixture_js_1.field)('sheet_ordered')]: '9',
                    },
                    relations: { [line_fill_fixture_js_1.fill.sourceLink]: source },
                });
                return result.readBack.recordId;
            };
            const source = await pattern(), target = await sheet(source);
            const createSourceLine = (number) => world.invoke('custom_pattern_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: 'Strip',
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_amount')]: '2.5',
                    [(0, line_fill_fixture_js_1.field)('pattern_lines_line_number')]: String(number),
                },
                relations: { [line_fill_fixture_js_1.fill.sourceLines]: source },
            });
            const sourceLine = (await createSourceLine(1)).readBack;
            for (const number of [2, 3, 4])
                await createSourceLine(number);
            const first = await preview(target);
            strict_1.default.equal(first.rows[0]?.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')], '5.63');
            await world.invoke('custom_pattern_lines_update', {
                recordId: sourceLine.recordId,
                expectedRevision: 1,
                patch: { [(0, line_fill_fixture_js_1.field)('pattern_lines_note')]: 'Revised strip' },
            });
            await strict_1.default.rejects(world.invoke('custom_sheet_fill', first.input), { code: 'lineFill.stalePreview' }, 'changed source was committed without fresh review');
            const unchangedCells = await preview(target);
            await world.invoke('custom_pattern_update', {
                recordId: source,
                expectedRevision: 1,
                patch: { [(0, line_fill_fixture_js_1.field)('pattern_name')]: 'Renamed pattern' },
            });
            await strict_1.default.rejects(world.invoke('custom_sheet_fill', unchangedCells.input), { code: 'lineFill.stalePreview' });
            const confirmed = await preview(target);
            strict_1.default.deepEqual(confirmed.rows, unchangedCells.rows);
            const key = (0, node_crypto_1.randomUUID)();
            const receipt = await world.invoke('custom_sheet_fill', confirmed.input, { idempotencyKey: key });
            strict_1.default.equal(receipt.outcome, 'succeeded');
            strict_1.default.deepEqual((await world.invoke('custom_sheet_fill', confirmed.input, {
                idempotencyKey: key,
            })).trust, receipt.trust);
            const generated = receipt.capabilityResult
                .lines;
            strict_1.default.equal(generated.length, 4);
            const line = (await world.invoke('custom_sheet_lines_update', {
                recordId: generated[0],
                expectedRevision: 1,
                patch: { [(0, line_fill_fixture_js_1.field)('sheet_lines_note')]: 'Checked' },
            })).readBack;
            strict_1.default.equal(line.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')], '5.63');
            await world.invoke('custom_sheet_update', {
                recordId: target,
                expectedRevision: confirmed.input.expectedRevision + 1,
                patch: { [(0, line_fill_fixture_js_1.field)('sheet_ordered')]: '18' },
            });
            for (const recordId of generated)
                await world.invoke('custom_sheet_lines_archive', {
                    recordId,
                    expectedRevision: recordId === line.recordId ? line.revision : 1,
                });
            const refill = await preview(target);
            strict_1.default.equal(refill.rows[0]?.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')], '11.25');
            const second = await world.invoke('custom_sheet_fill', refill.input);
            const regenerated = second.capabilityResult
                .lines;
            strict_1.default.equal(regenerated.length, 4);
            // A second real activation retains the data and recompiles the same fill.
            const clerkA = await who('manager'), clerkB = await who('buyer');
            strict_1.default.notEqual(clerkA.principal, clerkB.principal);
            const { tenantId, environmentId } = runtime.identity;
            await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
        SELECT tenant_id,environment_id,gen_random_uuid(),$4,role_id,legal_entity_id FROM platform.current_policy_memberships m
        WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.current_policy_memberships b WHERE b.tenant_id=m.tenant_id AND b.environment_id=m.environment_id AND b.principal_id=$4 AND b.role_id=m.role_id AND b.revoked_at IS NULL)`, [tenantId, environmentId, clerkA.principal, clerkB.principal]);
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug: slug,
                compiledApplication: compiledApplication,
            });
            try {
                const drafted = await opened.service.draft(customization_fixture_js_1.equipment, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                await opened.service.activate(drafted.patchId);
            }
            finally {
                await opened.close();
            }
            strict_1.default.notEqual((await who('buyer')).release, clerkA.release);
            await strict_1.default.rejects(preview(target, 'buyer'), { code: 'lineFill.targetNotEmpty' }, 'another release and principal lost the live fill claim');
            await strict_1.default.rejects(world.invoke('custom_sheet_fill', confirmed.input, {
                actor: 'buyer',
            }), { code: 'lineFill.targetNotEmpty' });
            await strict_1.default.rejects(world.invoke('custom_sheet_lines_restore', {
                recordId: line.recordId,
                expectedRevision: line.revision + 1,
            }, { actor: 'buyer', channel: 'AGENT' }), new line_fill_js_1.LineFillRefusal('lineFill.targetNotEmpty'), 'an archived line from an earlier fill was restored beside a live generation');
            const currentLine = regenerated[0];
            await world.invoke('custom_sheet_lines_archive', {
                recordId: currentLine,
                expectedRevision: 1,
            });
            const restored = await world.invoke('custom_sheet_lines_restore', {
                recordId: currentLine,
                expectedRevision: 2,
            });
            strict_1.default.equal(restored.readBack.values[(0, line_fill_fixture_js_1.field)('sheet_lines_amount')], '11.25');
            const lineTable = await (0, line_totals_suite_js_1.tableHolding)(pool, currentLine);
            const live = await pool.query(`SELECT record_id FROM north_star_module.${(0, pg_1.escapeIdentifier)(lineTable)}
               WHERE record_id = ANY($1::uuid[]) AND archived_at IS NULL`, [[...generated, ...regenerated]]);
            strict_1.default.deepEqual(live.rows.map((r) => r.record_id).sort(), [...regenerated].sort());
            const count = await pool.query('SELECT count(*)::int AS n FROM platform.line_fill_claims WHERE target_id=$1', [target]);
            strict_1.default.equal(count.rows[0].n, 8);
            const frozen = await sheet(source);
            await world.invoke('custom_sheet_action_close', {
                recordId: frozen,
                expectedRevision: 1,
            });
            await strict_1.default.rejects(preview(frozen), {
                code: 'lineFill.stateRefused',
            });
            const uiTarget = await sheet(source);
            const pageUrl = '/?' +
                new URLSearchParams({
                    surface: (0, line_fill_fixture_js_1.id)('surface', 'sheet_detail'),
                    record: uiTarget,
                    [(0, line_fill_fixture_js_1.id)('parameter', 'sheet_get_legal_entity_scope')]: agent_world_js_1.COMPANY,
                });
            const gateways = {
                queryGateway: runtime.queryGateway,
                operationGateway: runtime.operationGateway,
                operationMediation: runtime.operationMediation,
                stepButtons: runtime.stepButtons,
            };
            const page = await runtime.entry.run(cookie('manager'), (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, pageUrl, gateways));
            strict_1.default.equal(page.statusCode, 200);
            strict_1.default.ok(page.html.includes('>Fill lines</button>'), 'draft record offers the fill');
            const post = (input) => runtime.entry.run(cookie('manager'), (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, pageUrl, input, gateways));
            const review = await post({
                stepButton: (0, engine_press_js_1.placedButton)('fillLines', 'custom_sheet', 'detail'),
                stepStage: 'review',
                'ask:from': line_fill_fixture_js_1.fill.id,
            });
            strict_1.default.equal(review.statusCode, 200);
            strict_1.default.ok(review.html.includes('>5.63</td>'));
            const confirmedForm = (0, engine_press_js_1.engineForm)(review.html, 'review');
            const added = await post(confirmedForm);
            strict_1.default.equal(added.statusCode, 200);
            strict_1.default.match(added.html, /data-step-done>\d+ lines? (?:was|were) added/u);
            // The same form again adds nothing and says so.
            strict_1.default.match((await post(confirmedForm)).html, /done already by this very form/u);
            await strict_1.default.rejects(preview(uiTarget), {
                code: 'lineFill.targetNotEmpty',
            });
            const other = (0, node_crypto_1.randomUUID)();
            await world.invoke('legal_entity_create', {
                recordId: other,
                values: {
                    'northstar.app:field.legal_entity_code': 'SOUTH',
                    'northstar.app:field.legal_entity_name': 'South',
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                    'northstar.app:field.legal_entity_is_default': false,
                },
            });
            const foreign = await pattern(other), archived = await pattern();
            await world.invoke('custom_pattern_archive', {
                recordId: archived,
                expectedRevision: 1,
            });
            const probe = await sheet(source);
            const table = await (0, line_totals_suite_js_1.tableHolding)(pool, probe);
            const column = await pool.query(`SELECT a.attname AS name FROM pg_attribute a WHERE a.attrelid=$1::regclass AND a.atttypid='uuid'::regtype AND a.attnum>0 AND NOT a.attisdropped`, ['north_star_module.' + table]);
            let link;
            for (const { name } of column.rows) {
                const row = await pool.query('SELECT ' +
                    (0, pg_1.escapeIdentifier)(name) +
                    ' AS id FROM north_star_module.' +
                    (0, pg_1.escapeIdentifier)(table) +
                    ' WHERE record_id=$1', [probe]);
                if (row.rows[0].id === source)
                    link = name;
            }
            strict_1.default.ok(link);
            const pointAt = async (sourceId) => {
                // Simulate legacy or inconsistent references, even where today's FK
                // prevents a normal caller from creating them in the first place.
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SET LOCAL session_replication_role='replica'");
                    await client.query('UPDATE north_star_module.' +
                        (0, pg_1.escapeIdentifier)(table) +
                        ' SET ' +
                        (0, pg_1.escapeIdentifier)(link) +
                        '=$1 WHERE record_id=$2', [sourceId, probe]);
                    await client.query('COMMIT');
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            const refusal = async () => {
                try {
                    await preview(probe);
                    return null;
                }
                catch (e) {
                    strict_1.default.ok(e instanceof line_fill_js_1.LineFillRefusal, String(e));
                    return JSON.stringify({
                        status: e.status,
                        code: e.code,
                        message: e.message,
                        details: e.details,
                    });
                }
            };
            await pointAt((0, node_crypto_1.randomUUID)());
            const missing = await refusal();
            strict_1.default.ok(missing?.includes('lineFill.sourceUnavailable'));
            await pointAt(foreign);
            strict_1.default.equal(await refusal(), missing, 'foreign template leaked into the review');
            await pointAt(archived);
            strict_1.default.equal(await refusal(), missing);
            await pointAt(source);
            strict_1.default.equal((await preview(probe)).rows.length, 4);
            const revoked = await pool.query('DELETE FROM platform.current_policy_permission_grants WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3', [tenantId, environmentId, (0, line_fill_fixture_js_1.id)('permission', 'pattern_read')]);
            strict_1.default.ok(revoked.rowCount);
            strict_1.default.equal(await refusal(), missing);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
