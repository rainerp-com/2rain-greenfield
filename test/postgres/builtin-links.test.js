"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-592 (estimate 235 s)
/**
 * BUILTIN-LINKS-1 on PostgreSQL, through the Customize service a person
 * uses. The record types, the link on the built-in sales order and both
 * buttons are drafted from the shared catalog (the choice the screen form
 * and the AI drafter submit), approved and activated, then used by a person:
 *
 * - A sales order created in a company keeps its link to an agreement of
 *   that company; a link to another company's agreement is refused by the
 *   storage foreign key and nothing is created.
 * - An agreement raises one draft sales order through the sales order's own
 *   create, linked back to it; a second press raises nothing.
 * - A Done visit raises one Scheduled visit of the same type that points
 *   back to it; a second press raises nothing; the button is not offered on
 *   a Scheduled visit (the loop guard holds at the press too).
 *
 * "Visit" and "Agreement" are test names only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const arrange_js_1 = require("../agent/arrange.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const builtin_links_fixture_js_1 = require("../helpers/builtin-links-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const c = builtin_links_fixture_js_1.LINKS.custom;
const a = builtin_links_fixture_js_1.LINKS.app;
const local = (operationId) => operationId.split(':operation.')[1];
(0, node_test_1.default)('BUILTIN-LINKS-1: a sales order links to an owner record in its own company; an agreement raises a linked sales order; a visit raises a visit', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('builtin-links', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'builtin-links',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
            seedProfile: 'distributor',
        });
        const customer = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.lethbridge);
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const activated = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(activated.status, 'activated');
            };
            await ship((0, builtin_links_fixture_js_1.linkTypes)());
            const before = await opened.service.targets();
            strict_1.default.ok(before.builtInLinkSources?.some((s) => s.entityId === builtin_links_fixture_js_1.LINKS.salesOrder), 'the live catalog offers the sales order as a link source');
            await ship((0, builtin_links_fixture_js_1.salesOrderAgreementLink)());
            const offered = (await opened.service.targets()).documentGenerations;
            strict_1.default.ok(offered?.length, 'the live catalog lists the buttons');
            await ship({
                kind: 'changeSet',
                patches: [(0, builtin_links_fixture_js_1.bookReturnVisit)(), (0, builtin_links_fixture_js_1.releaseOrder)()].map((member) => (0, index_js_1.draftDocumentGeneration)(offered, (0, builtin_links_fixture_js_1.linkChoice)(member))),
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const succeeded = (result) => {
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const raisedBy = (outcome) => {
                succeeded(outcome);
                return outcome.capabilityResult;
            };
            const companyB = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [`${NS}field.legal_entity_name`]: 'Second company',
                    [`${NS}field.legal_entity_code`]: 'BLKB',
                    [`${NS}field.legal_entity_is_default`]: false,
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
            }));
            // Storage, read as the test owner (never through the runtime).
            const plan = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId])).rows[0].plan;
            const table = (entityId) => plan.entities.find((e) => e.entityId === entityId);
            const tableName = (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)(table(entityId).physicalTableName)}`;
            const col = (entityId, fieldId) => (0, pg_1.escapeIdentifier)(table(entityId).columns.find((x) => x.canonicalFieldId === fieldId).physicalName);
            const stateCol = (entityId) => (0, pg_1.escapeIdentifier)(table(entityId).columns.find((x) => x.canonicalFieldId.startsWith(`${NS}derived_state_field.`)).physicalName);
            const rel = (relationId) => (0, pg_1.escapeIdentifier)(plan.relations.find((r) => r.relationId === relationId)
                .relationColumn.physicalName);
            const companyCol = (entityId) => (0, pg_1.escapeIdentifier)(table(entityId).legalEntity.column);
            const countOf = async (entityId) => Number((await pool.query(`SELECT count(*)::text AS n FROM ${tableName(entityId)} WHERE tenant_id = $1`, [app.runtime.identity.tenantId])).rows[0].n);
            const row = async (entityId, recordId, sql) => {
                const found = (await pool.query(`SELECT ${sql} FROM ${tableName(entityId)}
                  WHERE tenant_id = $1 AND record_id = $2`, [app.runtime.identity.tenantId, recordId])).rows[0];
                strict_1.default.ok(found, `${entityId} ${recordId} is stored`);
                return found;
            };
            const agreement = async (name, company) => succeeded(await world.invoke('custom_agreement_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [c('agreement_name')]: name,
                    [c('agreement_customer_id')]: customer,
                    [c('agreement_currency_code')]: 'CAD',
                },
                relations: {},
            }));
            const salesOrder = (agreementId) => world.invoke('sales_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [a('sales_order_customer_party_id')]: customer,
                    [a('sales_order_currency')]: 'CAD',
                    [a('sales_order_order_date')]: new Date().toISOString(),
                    [a('sales_order_notes')]: 'Linked by hand',
                },
                relations: { [builtin_links_fixture_js_1.LINKS.salesOrderAgreement]: agreementId },
            });
            await t.test("a sales order keeps its link to its own company's agreement; another company's agreement is refused and nothing is created", async () => {
                const mine = await agreement('AGR-1 mine', agent_world_js_1.COMPANY);
                const order = succeeded(await salesOrder(mine.recordId));
                const stored = await row(builtin_links_fixture_js_1.LINKS.salesOrder, order.recordId, `${rel(builtin_links_fixture_js_1.LINKS.salesOrderAgreement)}::text AS link, ${companyCol(builtin_links_fixture_js_1.LINKS.salesOrder)}::text AS company`);
                strict_1.default.deepEqual(stored, {
                    link: mine.recordId,
                    company: agent_world_js_1.COMPANY,
                });
                const theirs = await agreement('AGR-2 theirs', companyB);
                const orders = await countOf(builtin_links_fixture_js_1.LINKS.salesOrder);
                const crossed = await salesOrder(theirs.recordId).then((result) => result, (error) => ({ outcome: String(error) }));
                strict_1.default.match(crossed.outcome, /relation target was not found/u, "a link to another company's agreement is refused");
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.salesOrder), orders);
                // Behind the runtime's back, the storage foreign key carries
                // the company on both sides: pointing company A's order at
                // company B's agreement fails in the database itself.
                await strict_1.default.rejects(pool.query(`UPDATE ${tableName(builtin_links_fixture_js_1.LINKS.salesOrder)} SET ${rel(builtin_links_fixture_js_1.LINKS.salesOrderAgreement)} = $1
                    WHERE tenant_id = $2 AND record_id = $3`, [
                    theirs.recordId,
                    app.runtime.identity.tenantId,
                    order.recordId,
                ]), (error) => error.code === '23503', 'the foreign key refuses a crossed company link');
            });
            await t.test('an agreement raises one draft sales order linked back to it; a second press raises nothing', async () => {
                const agr = await agreement('AGR-3 release', agent_world_js_1.COMPANY);
                const press = () => world.invoke(local(builtin_links_fixture_js_1.LINKS.agreementOperation), { recordId: agr.recordId, expectedRevision: agr.revision }, { actor: 'buyer', idempotencyKey: (0, node_crypto_1.randomUUID)() });
                const result = raisedBy(await press());
                strict_1.default.equal(result.raised.length, 1);
                const made = await row(builtin_links_fixture_js_1.LINKS.salesOrder, result.raised[0], `${stateCol(builtin_links_fixture_js_1.LINKS.salesOrder)}::text AS state,
                 ${rel(builtin_links_fixture_js_1.LINKS.salesOrderAgreement)}::text AS link,
                 ${col(builtin_links_fixture_js_1.LINKS.salesOrder, a('sales_order_notes'))} AS notes,
                 ${companyCol(builtin_links_fixture_js_1.LINKS.salesOrder)}::text AS company`);
                strict_1.default.ok(made?.state?.endsWith('sales_order_draft'), made?.state ?? '');
                strict_1.default.deepEqual([made.link, made.notes, made.company], [agr.recordId, 'AGR-3 release', agent_world_js_1.COMPANY]);
                const orders = await countOf(builtin_links_fixture_js_1.LINKS.salesOrder);
                await strict_1.default.rejects(press(), /Release order: this record already raised one/u, 'a second press raises no second sales order');
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.salesOrder), orders);
            });
            await t.test('a Done visit raises one Scheduled visit pointing back; a second press raises nothing; a Scheduled visit cannot raise', async () => {
                let visit = succeeded(await world.invoke('custom_visit_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [c('visit_name')]: 'VIS-1 boiler',
                        [c('visit_address')]: '12 Main St',
                    },
                    relations: {},
                }));
                const press = (head) => world.invoke(local(builtin_links_fixture_js_1.LINKS.visitOperation), { recordId: head.recordId, expectedRevision: head.revision }, { actor: 'buyer', idempotencyKey: (0, node_crypto_1.randomUUID)() });
                const visits = await countOf(builtin_links_fixture_js_1.LINKS.visit);
                await strict_1.default.rejects(press(visit), /Book return visit is not available in this record's current state\./u, 'a Scheduled visit cannot raise');
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.visit), visits);
                visit = succeeded(await world.invoke('custom_visit_action_finish', {
                    recordId: visit.recordId,
                    expectedRevision: visit.revision,
                }));
                succeeded(await press(visit));
                // A tenant target names no raised record in the press result;
                // the new visit is the one whose link points back.
                const raised = (await pool.query(`SELECT record_id::text AS id FROM ${tableName(builtin_links_fixture_js_1.LINKS.visit)}
                    WHERE tenant_id = $1 AND ${rel(builtin_links_fixture_js_1.LINKS.visitReturnOf)} = $2`, [app.runtime.identity.tenantId, visit.recordId])).rows.map((x) => x.id);
                strict_1.default.equal(raised.length, 1, 'one visit points back');
                const made = await row(builtin_links_fixture_js_1.LINKS.visit, raised[0], `${stateCol(builtin_links_fixture_js_1.LINKS.visit)}::text AS state,
                 ${rel(builtin_links_fixture_js_1.LINKS.visitReturnOf)}::text AS back,
                 ${col(builtin_links_fixture_js_1.LINKS.visit, c('visit_name'))} AS name,
                 ${col(builtin_links_fixture_js_1.LINKS.visit, c('visit_address'))} AS address,
                 ${companyCol(builtin_links_fixture_js_1.LINKS.visit)}::text AS company`);
                strict_1.default.ok(made?.state?.endsWith('visit_scheduled'), made?.state ?? '');
                strict_1.default.deepEqual([made.back, made.name, made.address, made.company], [visit.recordId, 'VIS-1 boiler', '12 Main St', agent_world_js_1.COMPANY]);
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.visit), visits + 1);
                await strict_1.default.rejects(press(visit), /Book return visit: this record already raised one/u, 'a second press raises no second visit');
                strict_1.default.equal(await countOf(builtin_links_fixture_js_1.LINKS.visit), visits + 1);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
