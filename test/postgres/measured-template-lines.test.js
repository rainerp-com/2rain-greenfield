"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-554 (estimate 236 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const record_template_binding_js_1 = require("../../packages/customization/src/record-template-binding.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const measured_entry_fixture_js_1 = require("../helpers/measured-entry-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('A template create checks the measured pair on an entered line and a published member', { timeout: 900_000 }, async () => {
    const tenantSlug = 'measured-template';
    const { authored, bindings, entry: b } = (0, measured_entry_fixture_js_1.measuredTemplateFixture)();
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings);
    await (0, postgres_js_1.withEphemeralPostgres)(tenantSlug, async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, tenantSlug, 'production');
        const parsed = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)(parsed.application.normalizedDefinitionBytes, true));
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug, {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const form = 'northstar.app:surface.custom_specification_form';
            const name = 'northstar.app:field.custom_specification_lines_name';
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug,
                compiledApplication: compiledApplication,
            });
            try {
                const offers = (await opened.service.targets()).templateBindings;
                const offer = offers.find((o) => o.frame.formId === form);
                const draft = await opened.service.draft((0, record_template_binding_js_1.draftTemplateBinding)(offers, {
                    formId: form,
                    contextId: null,
                    required: false,
                    lifecycle: 'active',
                    fields: offer.columns.map((col) => ({
                        fieldId: col.fieldId,
                        copyEligible: true,
                    })),
                }), 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await opened.service.approve(draft.patchId);
                await opened.service.activate(draft.patchId);
            }
            finally {
                await opened.close();
            }
            const u = b.unit, c = b.conversion;
            const unit = async (code) => (await world.invoke('custom_measure_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [u.labelId]: code,
                    [u.codeId]: code,
                    [u.placesId]: '0',
                },
            })).readBack.recordId;
            const base = await unit('L');
            const entered = await unit('DRUM');
            await world.invoke('custom_ratio_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                relations: { [c.fromRelationId]: entered, [c.toRelationId]: base },
                values: {
                    'northstar.app:field.custom_ratio_name': 'Meter ratio',
                    [c.numeratorId]: '1',
                    [c.denominatorId]: '3',
                },
            });
            const run = (fn) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, fn);
            const lib = runtime.recordTemplates, target = { company: agent_world_js_1.COMPANY, form };
            const assign = async (partial, expected) => {
                const columns = [
                    { fieldId: name, caption: 'Reading' },
                    ...(partial
                        ? [{ fieldId: b.enteredCodeId, caption: 'Symbol' }]
                        : []),
                ];
                const reviewed = await run((v) => lib.review(v, target, null, 0, {
                    version: 1,
                    label: partial ? 'Incomplete' : 'Readings',
                    columns,
                    members: [
                        {
                            key: 'meter',
                            kind: 'row',
                            caption: 'Meter',
                            cells: {
                                [name]: 'Reading',
                                ...(partial ? { [b.enteredCodeId]: 'DRUM' } : {}),
                            },
                        },
                    ],
                }));
                const published = await run((v) => lib.publish(v, reviewed.reviewId, reviewed.digest));
                await run((v) => lib.assign(v, target, 'wholeType', expected, published.revisionId));
            };
            await assign(false, 0);
            const create = async (qty) => {
                const key = (0, node_crypto_1.randomUUID)(), line = (0, node_crypto_1.randomUUID)();
                const input = {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    relations: {},
                    values: {
                        'northstar.app:field.custom_specification_name': 'Batch',
                        [b.owner.baseCodeId]: 'L',
                    },
                    templateLines: [
                        {
                            recordId: line,
                            values: {
                                [name]: 'Meter',
                                [b.enteredFieldId]: qty,
                                [b.enteredCodeId]: 'DRUM',
                            },
                        },
                    ],
                };
                await run((v) => lib.prepareCreate(v, form, key, input));
                await world.invoke('custom_specification_create', input, {
                    idempotencyKey: key,
                });
                return line;
            };
            await strict_1.default.rejects(create('1'), { code: 'UNIT_CONVERSION_NOT_EXACT' }, 'an entered template line bypassed conversion');
            const line = await create('3');
            const read = await run((v) => runtime.queryGateway.invoke(v, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: 'northstar.app:query.custom_specification_lines_get',
                arguments: {
                    recordId: line,
                    'northstar.app:parameter.custom_specification_lines_get_legal_entity_scope': agent_world_js_1.COMPANY,
                },
            }));
            strict_1.default.equal(Number(read.records[0]?.values[b.fieldId]), 1);
            strict_1.default.equal(read.records[0]?.values[b.evidence.denominator], '3');
            // A published member can supply a symbol. Its column contract currently
            // admits no decimal; a partial pair must refuse before any line is saved.
            await assign(true, 1);
            await strict_1.default.rejects(create('3'), { code: 'UNIT_ENTRY_GROUP_INVALID' }, 'a published member bypassed group validation');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
