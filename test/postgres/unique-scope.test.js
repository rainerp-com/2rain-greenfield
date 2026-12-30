"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-514 (estimate 218 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app';
const entity = ns + ':entity.custom_dispatch';
const field = (suffix) => ns + ':field.custom_dispatch_' + suffix;
(0, node_test_1.default)('Customize enforces live unique fields across companies, per company, and per parent', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('unique-scope', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'unique-scope',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const activate = async (patch) => {
                const draft = await opened.service.draft(patch, 'visualBuilder');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await strict_1.default.doesNotReject(async () => {
                    await opened.service.approve(draft.patchId);
                    await opened.service.activate(draft.patchId);
                }, 'Activate ' + JSON.stringify(patch));
            };
            await activate({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Dispatch',
                        companyOwnership: 'entityOwned',
                        fields: [
                            { label: 'Name', type: 'text' },
                            { label: 'Unit code', type: 'number', unique: 'company' },
                            { label: 'Company tag', type: 'text', unique: 'company' },
                            {
                                label: 'Required code',
                                type: 'text',
                                required: true,
                                unique: 'company',
                            },
                        ],
                    },
                    {
                        kind: 'addLineTable',
                        entity,
                        label: 'Lines',
                        fields: [{ label: 'Serial', type: 'text', unique: 'parent' }],
                    },
                ],
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const south = (0, node_crypto_1.randomUUID)();
            const succeeded = async (request) => {
                const answer = await request;
                strict_1.default.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
                return answer.readBack;
            };
            const duplicate = async (request, suffix, label) => {
                await strict_1.default.rejects(request, {
                    code: 'MODULE_UNIQUE_VIOLATION',
                    subjectId: field(suffix),
                    details: { fieldId: field(suffix) },
                    message: `"${label}" already has this value on another active record.`,
                });
            };
            await succeeded(world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    [ns + ':field.legal_entity_code']: 'SOUTH',
                    [ns + ':field.legal_entity_name']: 'South',
                    [ns + ':field.legal_entity_status']: ns + ':option.legal_entity_status_active',
                    [ns + ':field.legal_entity_is_default']: false,
                },
            }));
            const create = (legalEntityId, recordId, values = {}) => world.invoke('custom_dispatch_create', {
                legalEntityId,
                recordId,
                values: {
                    [field('name')]: 'Dispatch',
                    [field('required_code')]: recordId,
                    ...values,
                },
            });
            const northHeader = (0, node_crypto_1.randomUUID)();
            const southHeader = (0, node_crypto_1.randomUUID)();
            const numbered = { [field('unit_code')]: '17' };
            await succeeded(create(agent_world_js_1.COMPANY, northHeader, numbered));
            await succeeded(create(south, southHeader, numbered));
            await duplicate(create(agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)(), numbered), 'unit_code', 'Unit code');
            await strict_1.default.rejects(create(agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)(), { [field('required_code')]: '' }), {
                code: 'MODULE_REQUIRED_FIELD_MISSING',
                subjectId: field('required_code'),
                message: 'Required field "Required code" is missing.',
            });
            // The populated table gains an empty, optional column through the approved transition.
            await activate({
                kind: 'addField',
                entity,
                field: { label: 'Global tag', type: 'text', unique: 'everywhere' },
            });
            const update = (recordId, value, expectedRevision = 1) => world.invoke('custom_dispatch_update', {
                recordId,
                expectedRevision,
                patch: { [field('global_tag')]: value },
            });
            await succeeded(update(northHeader, 'Tag-ABC'));
            await duplicate(update(southHeader, 'TAG-abc'), 'global_tag', 'Global tag');
            await duplicate(create(south, (0, node_crypto_1.randomUUID)(), { [field('global_tag')]: 'tag-abc' }), 'global_tag', 'Global tag');
            for (let i = 0; i < 2; i++) {
                const saved = await succeeded(create(agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)(), {
                    [field('global_tag')]: '',
                    [field('company_tag')]: '',
                }));
                strict_1.default.equal(saved?.values[field('global_tag')], null);
                strict_1.default.equal(saved?.values[field('company_tag')], null);
            }
            const cleared = await succeeded(update(northHeader, '', 2));
            strict_1.default.equal(cleared?.values[field('global_tag')], null);
            await succeeded(create(south, (0, node_crypto_1.randomUUID)(), { [field('global_tag')]: 'tag-abc' }));
            const otherHeader = (0, node_crypto_1.randomUUID)();
            await succeeded(create(agent_world_js_1.COMPANY, otherHeader));
            await succeeded(create(agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)()));
            const line = (parent, serial, number) => world.invoke('custom_dispatch_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                relations: {
                    [ns + ':relation.custom_dispatch_lines_parent']: parent,
                },
                values: {
                    [field('lines_line_number')]: number,
                    [field('lines_serial')]: serial,
                },
            });
            await succeeded(line(northHeader, 'Serial-A', '1'));
            await duplicate(line(northHeader, 'SERIAL-a', '2'), 'lines_serial', 'Serial');
            await succeeded(line(otherHeader, 'serial-a', '1'));
            await succeeded(line(northHeader, '', '2'));
            await succeeded(line(northHeader, '', '3'));
            // Archive a header without children to prove both partial-index reuse and restore refusal.
            const archived = (0, node_crypto_1.randomUUID)();
            await succeeded(create(south, archived, { [field('global_tag')]: 'Recyclable' }));
            await succeeded(world.invoke('custom_dispatch_archive', {
                recordId: archived,
                expectedRevision: 1,
            }));
            await succeeded(create(agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)(), {
                [field('global_tag')]: 'RECYCLABLE',
            }));
            await duplicate(world.invoke('custom_dispatch_restore', {
                recordId: archived,
                expectedRevision: 2,
            }), 'global_tag', 'Global tag');
            // Model an empty string stored before normalization was introduced.
            const legacy = (0, node_crypto_1.randomUUID)();
            await succeeded(create(agent_world_js_1.COMPANY, legacy));
            await succeeded(world.invoke('custom_dispatch_archive', {
                recordId: legacy,
                expectedRevision: 1,
            }));
            const table = (0, storage_js_1.physicalNameFor)('table', entity);
            const column = (0, storage_js_1.physicalNameFor)('column', field('global_tag'));
            const seeded = await pool.query(`UPDATE north_star_module."${table}" SET "${column}" = '' WHERE record_id = $1`, [legacy]);
            strict_1.default.equal(seeded.rowCount, 1);
            const restored = await succeeded(world.invoke('custom_dispatch_restore', {
                recordId: legacy,
                expectedRevision: 2,
            }));
            strict_1.default.equal(restored?.values[field('global_tag')], null);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
