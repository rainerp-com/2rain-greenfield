"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-589 (estimate 91 s)
/**
 * UNIVERSAL-CALCULATIONS-2 fix (S3, S4) on PostgreSQL: an issued open item
 * (a fee note) and its lines carry stored formulas. While the note is a
 * draft every edit recalculates them; once issued, a write that would
 * recalculate one is refused by the platform by name
 * (MODULE_POSTED_AMOUNT_FROZEN), on the ordinary update path of the header
 * and of a line, before any owner's or compiler's guard answers. Each
 * silent-harm assertion names its control
 * (test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const posted_amounts_fixture_js_1 = require("../helpers/posted-amounts-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const pg_1 = require("pg");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
(0, node_test_1.default)("UNIVERSAL-CALCULATIONS-2: an issued document's stored formulas are never recalculated", { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('universal-calculations-2-posted', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'uc2-posted';
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ],
            compiledApplication: (0, posted_amounts_fixture_js_1.postedFormulasApplication)(),
            databaseUrl,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug);
            const codeOf = async (run) => {
                try {
                    const result = await run();
                    return result.outcome;
                }
                catch (error) {
                    return error.code ?? String(error);
                }
            };
            const stored = async (entity, recordId) => {
                const record = await world.read(entity, recordId);
                return {
                    revision: record.revision,
                    values: Object.fromEntries(Object.entries(record.values).map(([key, value]) => [
                        key,
                        canonical(value),
                    ])),
                };
            };
            const storagePlan = async () => (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                     FROM platform.active_release_pointers p
                     JOIN platform.tenants tn ON tn.id = p.tenant_id
                     JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                     JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                     JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                       AND blob.artifact_kind = 'projectionChunk'
                    WHERE tn.slug = $1
                      AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [tenantSlug])).rows[0].plan;
            const account = await world.invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { 'northstar.app:field.custom_account_name': 'Harbour' },
            });
            strict_1.default.equal(account.outcome, 'succeeded', JSON.stringify(account));
            const created = await world.invoke('custom_fee_note_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.note)('name')]: 'Visit',
                    [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                    [(0, open_item_fixture_js_1.note)('hours')]: '2',
                    [(0, open_item_fixture_js_1.note)('hour_rate')]: '10',
                },
                relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account.readBack.recordId },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const noteId = created.readBack.recordId;
            const added = await world.invoke('custom_fee_note_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                    [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                    [(0, open_item_fixture_js_1.line)('amount')]: '40',
                    [(0, open_item_fixture_js_1.line)('units')]: '3',
                },
                relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: noteId },
            });
            strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
            const lineId = added.readBack.recordId;
            await t.test('a draft recalculates its stored formulas on every edit', async () => {
                strict_1.default.equal((await stored('custom_fee_note', noteId)).values[(0, open_item_fixture_js_1.note)('labour')], '20');
                const before = await stored('custom_fee_note', noteId);
                const edited = await world.invoke('custom_fee_note_update', {
                    recordId: noteId,
                    expectedRevision: before.revision,
                    patch: { [(0, open_item_fixture_js_1.note)('hours')]: '3' },
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                strict_1.default.equal((await stored('custom_fee_note', noteId)).values[(0, open_item_fixture_js_1.note)('labour')], '30');
                strict_1.default.equal((await stored('custom_fee_note_lines', lineId)).values[(0, open_item_fixture_js_1.line)('double_units')], '6');
            });
            await t.test('once issued, a write that would recalculate a stored amount is refused by the platform, header and line', async () => {
                const lineRecord = await stored('custom_fee_note_lines', lineId);
                const issued = await world.invoke('custom_fee_note_action_issue', {
                    recordId: noteId,
                    expectedRevision: (await stored('custom_fee_note', noteId))
                        .revision,
                    arguments: {
                        total: '40.00',
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                            { recordId: lineId, revision: lineRecord.revision },
                        ]),
                    },
                });
                strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
                const header = await stored('custom_fee_note', noteId);
                const refused = await codeOf(() => world.invoke('custom_fee_note_update', {
                    recordId: noteId,
                    expectedRevision: header.revision,
                    patch: { [(0, open_item_fixture_js_1.note)('hours')]: '5' },
                }));
                strict_1.default.equal(refused, 'MODULE_POSTED_AMOUNT_FROZEN', "an issued document's stored amount was recalculated");
                const lineNow = await stored('custom_fee_note_lines', lineId);
                const lineRefused = await codeOf(() => world.invoke('custom_fee_note_lines_update', {
                    recordId: lineId,
                    expectedRevision: lineNow.revision,
                    patch: { [(0, open_item_fixture_js_1.line)('units')]: '9' },
                }));
                strict_1.default.equal(lineRefused, 'MODULE_POSTED_AMOUNT_FROZEN', 'a line of an issued document had its stored amount recalculated');
                // Nothing moved.
                strict_1.default.equal((await stored('custom_fee_note', noteId)).values[(0, open_item_fixture_js_1.note)('labour')], '30');
                strict_1.default.equal((await stored('custom_fee_note_lines', lineId)).values[(0, open_item_fixture_js_1.line)('double_units')], '6');
            });
            await t.test('once issued, a new line created under it is refused by the platform; nothing is added', async () => {
                const created = await codeOf(() => world.invoke('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.line)('line_number')]: '2',
                        [(0, open_item_fixture_js_1.line)('item')]: 'Late service',
                        [(0, open_item_fixture_js_1.line)('amount')]: '5',
                        [(0, open_item_fixture_js_1.line)('units')]: '1',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: noteId },
                }));
                strict_1.default.equal(created, 'MODULE_POSTED_AMOUNT_FROZEN', 'a line was created, with its stored amount computed, under an issued document');
            });
            await t.test('settlement still works on the issued note: an apply, an unapply and a void succeed and leave every stored formula value unchanged', async () => {
                const frozen = async () => [
                    (await stored('custom_fee_note', noteId)).values[(0, open_item_fixture_js_1.note)('labour')],
                    (await stored('custom_fee_note_lines', lineId)).values[(0, open_item_fixture_js_1.line)('double_units')],
                ];
                const before = await frozen();
                strict_1.default.deepEqual(before, ['30', '6']);
                const money = await world.invoke('custom_receipt_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.receipt)('name')]: 'Bank transfer',
                        [(0, open_item_fixture_js_1.receipt)('currency')]: 'CAD',
                        [(0, open_item_fixture_js_1.receipt)('amount')]: '5',
                    },
                    relations: { [open_item_fixture_js_1.RECEIPT_ACCOUNT]: account.readBack.recordId },
                });
                strict_1.default.equal(money.outcome, 'succeeded', JSON.stringify(money));
                const moneyId = money.readBack.recordId;
                const issuedMoney = await world.invoke('custom_receipt_action_issue', {
                    recordId: moneyId,
                    expectedRevision: (await stored('custom_receipt', moneyId))
                        .revision,
                    arguments: { total: '5.00' },
                });
                strict_1.default.equal(issuedMoney.outcome, 'succeeded', JSON.stringify(issuedMoney));
                const applicationId = (0, node_crypto_1.randomUUID)();
                const applied = await codeOf(async () => world.invoke('custom_receipt_application_create', {
                    recordId: moneyId,
                    expectedRevision: (await stored('custom_receipt', moneyId))
                        .revision,
                    arguments: {
                        lines: [{ applicationId, target: noteId, amount: '5.00' }],
                    },
                }));
                strict_1.default.equal(applied, 'succeeded', 'an apply to an issued document was refused');
                strict_1.default.deepEqual(await frozen(), before);
                const unapplied = await codeOf(async () => world.invoke('custom_receipt_application_archive', {
                    recordId: moneyId,
                    expectedRevision: (await stored('custom_receipt', moneyId))
                        .revision,
                    arguments: { applicationIds: [applicationId] },
                }));
                strict_1.default.equal(unapplied, 'succeeded', 'an unapply of an issued document was refused');
                strict_1.default.deepEqual(await frozen(), before);
                const voided = await codeOf(async () => world.invoke('custom_fee_note_action_void', {
                    recordId: noteId,
                    expectedRevision: (await stored('custom_fee_note', noteId))
                        .revision,
                    arguments: {},
                }));
                strict_1.default.equal(voided, 'succeeded', 'a void of an issued document was refused');
                strict_1.default.deepEqual(await frozen(), before, 'a settlement write recalculated a stored formula');
            });
            await t.test('a line write racing an issue waits for it under the header lock, then is refused', async () => {
                const draft = await world.invoke('custom_fee_note_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.note)('name')]: 'Race',
                        [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account.readBack.recordId },
                });
                strict_1.default.equal(draft.outcome, 'succeeded', JSON.stringify(draft));
                const raceNote = draft.readBack.recordId;
                const raceLine = await world.invoke('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                        [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                        [(0, open_item_fixture_js_1.line)('amount')]: '10',
                        [(0, open_item_fixture_js_1.line)('units')]: '1',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: raceNote },
                });
                strict_1.default.equal(raceLine.outcome, 'succeeded', JSON.stringify(raceLine));
                const lineId2 = raceLine.readBack.recordId;
                const revision = (await stored('custom_fee_note_lines', lineId2))
                    .revision;
                // The issue's commit, as the core makes it: the document row is
                // moved out of draft inside a transaction that holds its lock.
                const plan = await storagePlan();
                const entity = plan.entities.find((entry) => entry.entityId === open_item_fixture_js_1.NOTE);
                const stateColumn = entity.columns.find((entry) => entry.canonicalFieldId ===
                    'northstar.app:derived_state_field.machine.custom_fee_note').physicalName;
                const issuing = await pool.connect();
                try {
                    await issuing.query('BEGIN');
                    await issuing.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(entity.physicalTableName)}
                      SET ${(0, pg_1.escapeIdentifier)(stateColumn)} = $2
                    WHERE record_id = $1`, [raceNote, 'northstar.app:state.custom_fee_note_open']);
                    let settled = false;
                    const racing = codeOf(() => world.invoke('custom_fee_note_lines_update', {
                        recordId: lineId2,
                        expectedRevision: revision,
                        patch: { [(0, open_item_fixture_js_1.line)('units')]: '7' },
                    })).finally(() => {
                        settled = true;
                    });
                    await new Promise((resolve) => setTimeout(resolve, 1_500));
                    const waited = !settled;
                    await issuing.query('COMMIT');
                    const result = await racing;
                    strict_1.default.ok(waited && result === 'MODULE_POSTED_AMOUNT_FROZEN', `a line write read the document as draft while its issue committed (${String(result)}, waited: ${String(waited)})`);
                }
                finally {
                    issuing.release();
                }
                strict_1.default.equal((await stored('custom_fee_note_lines', lineId2)).values[(0, open_item_fixture_js_1.line)('double_units')], '2');
            });
            await t.test("a line created in one company naming another company's issued document is refused as not found, never FROZEN, and that document is never locked", async () => {
                const second = (0, node_crypto_1.randomUUID)();
                const company = await world.invoke('legal_entity_create', {
                    recordId: second,
                    values: {
                        'northstar.app:field.legal_entity_code': 'UC2P-B',
                        'northstar.app:field.legal_entity_name': 'Second company',
                        'northstar.app:field.legal_entity_is_default': false,
                        'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
                const other = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug, second);
                const foreignNote = await other.invoke('custom_fee_note_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: second,
                    values: {
                        [(0, open_item_fixture_js_1.note)('name')]: 'Foreign',
                        [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                        [(0, open_item_fixture_js_1.note)('hours')]: '1',
                        [(0, open_item_fixture_js_1.note)('hour_rate')]: '10',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account.readBack.recordId },
                });
                strict_1.default.equal(foreignNote.outcome, 'succeeded', JSON.stringify(foreignNote));
                const foreignId = foreignNote.readBack.recordId;
                const foreignLine = await other.invoke('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: second,
                    values: {
                        [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                        [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                        [(0, open_item_fixture_js_1.line)('amount')]: '10',
                        [(0, open_item_fixture_js_1.line)('units')]: '1',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: foreignId },
                });
                strict_1.default.equal(foreignLine.outcome, 'succeeded', JSON.stringify(foreignLine));
                const foreignLineId = foreignLine.readBack.recordId;
                const foreignIssued = await other.invoke('custom_fee_note_action_issue', {
                    recordId: foreignId,
                    expectedRevision: (await other.read('custom_fee_note', foreignId)).revision,
                    arguments: {
                        total: '10.00',
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                            {
                                recordId: foreignLineId,
                                revision: (await other.read('custom_fee_note_lines', foreignLineId)).revision,
                            },
                        ]),
                    },
                });
                strict_1.default.equal(foreignIssued.outcome, 'succeeded', JSON.stringify(foreignIssued));
                // Company B's document is held by another transaction for the
                // whole of company A's write: if A's write locked it, A waits.
                const holding = await pool.connect();
                try {
                    await holding.query('BEGIN');
                    const plan = await storagePlan();
                    const entity = plan.entities.find((entry) => entry.entityId === open_item_fixture_js_1.NOTE);
                    await holding.query(`SELECT 1 FROM north_star_module.${(0, pg_1.escapeIdentifier)(entity.physicalTableName)}
                    WHERE record_id = $1 FOR UPDATE`, [foreignId]);
                    let settled = false;
                    const crossing = codeOf(() => world.invoke('custom_fee_note_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [(0, open_item_fixture_js_1.line)('line_number')]: '2',
                            [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                            [(0, open_item_fixture_js_1.line)('amount')]: '10',
                            [(0, open_item_fixture_js_1.line)('units')]: '4',
                        },
                        relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: foreignId },
                    })).finally(() => {
                        settled = true;
                    });
                    await new Promise((resolve) => setTimeout(resolve, 1_500));
                    const waited = !settled;
                    await holding.query('ROLLBACK');
                    const result = await crossing;
                    strict_1.default.ok(!waited &&
                        result !== 'MODULE_POSTED_AMOUNT_FROZEN' &&
                        result !== 'succeeded' &&
                        /NOT_FOUND/u.test(String(result)), `a write in one company read or locked another company's document (${String(result)}, waited: ${String(waited)})`);
                }
                finally {
                    holding.release();
                }
            });
            await t.test("fix round 4 (C3): a line of an issued document whose record id also names another company's draft line is still refused FROZEN", async () => {
                const third = (0, node_crypto_1.randomUUID)();
                const company = await world.invoke('legal_entity_create', {
                    recordId: third,
                    values: {
                        'northstar.app:field.legal_entity_code': 'UC2P-C',
                        'northstar.app:field.legal_entity_name': 'Third company',
                        'northstar.app:field.legal_entity_is_default': false,
                        'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                    },
                });
                strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
                const other = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), databaseUrl, tenantSlug, third);
                const shared = (0, node_crypto_1.randomUUID)();
                const noteIn = async (at, legalEntityId) => {
                    const made = await at.invoke('custom_fee_note_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId,
                        values: {
                            [(0, open_item_fixture_js_1.note)('name')]: 'Collide',
                            [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                        },
                        relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account.readBack.recordId },
                    });
                    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                    const id = made.readBack.recordId;
                    const added = await at.invoke('custom_fee_note_lines_create', {
                        recordId: shared,
                        legalEntityId,
                        values: {
                            [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                            [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                            [(0, open_item_fixture_js_1.line)('amount')]: '10',
                            [(0, open_item_fixture_js_1.line)('units')]: '1',
                        },
                        relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: id },
                    });
                    strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
                    return id;
                };
                // The other company's DRAFT note holds a line with the same
                // record id, stored first, archived (one live record per id
                // answers a write; the stored row is still there to collide).
                await noteIn(other, third);
                const foreignArchived = await other.invoke('custom_fee_note_lines_archive', {
                    recordId: shared,
                    expectedRevision: (await other.read('custom_fee_note_lines', shared)).revision,
                });
                strict_1.default.equal(foreignArchived.outcome, 'succeeded', JSON.stringify(foreignArchived));
                const ownNote = await noteIn(world, agent_world_js_1.COMPANY);
                const issued = await world.invoke('custom_fee_note_action_issue', {
                    recordId: ownNote,
                    expectedRevision: (await stored('custom_fee_note', ownNote))
                        .revision,
                    arguments: {
                        total: '10.00',
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                            {
                                recordId: shared,
                                revision: (await stored('custom_fee_note_lines', shared)).revision,
                            },
                        ]),
                    },
                });
                strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
                const refused = await codeOf(async () => world.invoke('custom_fee_note_lines_update', {
                    recordId: shared,
                    expectedRevision: (await stored('custom_fee_note_lines', shared)).revision,
                    patch: { [(0, open_item_fixture_js_1.line)('units')]: '9' },
                }));
                strict_1.default.equal(refused, 'MODULE_POSTED_AMOUNT_FROZEN', "an issued document's line was recalculated: its document was looked up through another company's line");
                strict_1.default.equal((await stored('custom_fee_note_lines', shared)).values[(0, open_item_fixture_js_1.line)('double_units')], '2');
            });
        }
        finally {
            await runtime.close();
        }
    });
});
