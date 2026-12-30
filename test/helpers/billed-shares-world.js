"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sharesWorld = sharesWorld;
/**
 * EVERY-LINKED-1: a client and projects agreed in phases, on the design of
 * `billed-shares-fixture.ts`; each command is the operation a person's page
 * uses, and what is kept with a bill is read from the database.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const bill_stage_words_js_1 = require("../../apps/web/src/bill-stage-words.js");
const billing_js_1 = require("../../apps/web/src/engine-answers/billing.js");
const record_part_pages_js_1 = require("./record-part-pages.js");
const bill_stages_js_1 = require("../../packages/runtime/src/bill-stages.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billed_shares_fixture_js_1 = require("./billed-shares-fixture.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const visible_text_js_1 = require("./visible-text.js");
const f = docgen_fixture_js_1.DOCGEN_BILL.field;
const b = docgen_fixture_js_1.DOCGEN_BILL;
const BILL = 'custom_project_invoice_generate';
const asManager = { headers: { cookie: 'northstar-demo-actor=manager' } };
async function sharesWorld(runtime, pool, database) {
    const world = (0, agent_world_js_1.worldOver)(runtime, database);
    const { tenantId: tenant } = runtime.identity;
    const plan = (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
          AND blob.artifact_kind = 'projectionChunk'
        WHERE p.tenant_id = $1
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [tenant])).rows[0].plan;
    const entity = (id) => plan.entities.find((e) => e.entityId === id);
    const table = (id) => `north_star_module.${(0, pg_1.escapeIdentifier)(entity(id).physicalTableName)}`;
    const col = (id, field) => (0, pg_1.escapeIdentifier)(entity(id).columns.find((c) => c.canonicalFieldId === field)
        .physicalName);
    const rel = (id) => (0, pg_1.escapeIdentifier)(plan.relations.find((r) => r.relationId === id).relationColumn
        .physicalName);
    const revision = async (id, recordId) => Number((await pool.query(`SELECT revision::text FROM ${table(id)} WHERE (tenant_id, record_id) = ($1,$2)`, [tenant, recordId])).rows[0].revision);
    const made = async (operation, input) => {
        const result = await world.invoke(operation, {
            recordId: (0, node_crypto_1.randomUUID)(),
            ...input,
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack.recordId;
    };
    const customer = (name) => made('custom_client_create', {
        relations: {},
        values: { [f('client_name')]: name },
    });
    const client = await customer('Acme');
    const project = async (name, phases, 
    /** Its own unless named: shares of one customer share a draft. */
    of) => {
        const id = await made('custom_project_create', {
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [f('project_name')]: name,
                [f('project_currency')]: 'CAD',
            },
            relations: { [billed_shares_fixture_js_1.CLIENT]: of ?? (await customer(`For ${name}`)) },
        });
        const lines = [];
        for (const [phase, agreed, deposit] of phases)
            lines.push(await made('custom_project_lines_create', {
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [f('project_lines_line_number')]: String(lines.length + 1),
                    [f('project_lines_phase')]: phase,
                    [f('project_lines_agreed')]: agreed,
                    ...(deposit && { [billed_shares_fixture_js_1.SHARE.deposit]: deposit }),
                },
                relations: { [billed_shares_fixture_js_1.PARENT]: id },
            }));
        return { id, lines };
    };
    const edit = async (line, patch) => {
        const result = await world.invoke('custom_project_lines_update', {
            recordId: line,
            expectedRevision: await revision(billed_shares_fixture_js_1.PHASES, line),
            patch,
        });
        strict_1.default.equal(result.outcome, 'succeeded');
    };
    /** Up to which percent each line is billed; none: the bare press. */
    const press = async ({ id, lines }, upTo = [], operation = BILL) => (await world.invoke(operation, {
        recordId: id,
        expectedRevision: await revision(billed_shares_fixture_js_1.PROJECT, id),
        ...(upTo.length && {
            shares: upTo.flatMap((percent, k) => percent === null ? [] : [{ lineId: lines[k], upTo: percent }]),
        }),
    })).capabilityResult;
    const said = (run) => run.then(() => 'done', (error) => error.message);
    const outcomeOf = (run) => run.then(({ outcome }) => outcome, (error) => error.message);
    /** What the Close and Issue pages say is not billed yet. */
    const left = (id, button = 'Bill phases') => runtime.entry.run(asManager, (view) => runtime.unbilledLines.lines(view, agent_world_js_1.COMPANY, (0, bill_stages_js_1.billButtonsOf)(view, billed_shares_fixture_js_1.PROJECT).find((one) => one.label === button), id));
    const bill = async (invoice) => (await pool.query(`SELECT record_id::text AS id, revision::int AS revision,
                ${col(b.invoiceLines, f('invoice_lines_item'))} AS says,
                ${col(b.invoiceLines, f('invoice_lines_amount'))}::text AS amount
           FROM ${table(b.invoiceLines)}
          WHERE tenant_id=$1 AND ${rel(b.invoiceLinesParent)}=$2 AND archived_at IS NULL
          ORDER BY 3`, [tenant, invoice])).rows;
    const billed = async (invoice) => (await bill(invoice)).map((l) => [l.says, l.amount]);
    const issue = async (invoice, total) => {
        const patched = await world.invoke('custom_invoice_update', {
            recordId: invoice,
            expectedRevision: await revision(b.invoice, invoice),
            patch: {
                [f('invoice_document_date')]: new Date(Date.now() - 86_400_000)
                    .toISOString()
                    .slice(0, 10),
            },
        });
        strict_1.default.equal(patched.outcome, 'succeeded');
        return outcomeOf(world.invoke('custom_invoice_action_issue', {
            recordId: invoice,
            expectedRevision: await revision(b.invoice, invoice),
            arguments: {
                total,
                lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)((await bill(invoice)).map((l) => ({
                    recordId: l.id,
                    revision: l.revision,
                }))),
            },
        }));
    };
    const cancel = async (invoice) => {
        const result = await world.invoke('custom_invoice_action_void', {
            recordId: invoice,
            expectedRevision: await revision(b.invoice, invoice),
            arguments: {},
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    /** What is kept with each live bill line of a phase. */
    const kept = async (line) => (await pool.query(`SELECT trim_scale(share_from)::text AS start, trim_scale(share_percent)::text AS percent, share_agreed_minor::text AS agreed, share_minor::text AS amount,
                share_deposit_minor::text AS deposit
           FROM platform.open_item_supplied_lines
          WHERE share_line_id = $1 AND released_at IS NULL ORDER BY supplied_at`, [line])).rows.map((r) => [r.start, r.percent, r.agreed, r.amount, r.deposit]);
    /** The record page's own panel, for whoever is signed in. */
    const page = async (id) => (0, visible_text_js_1.visibleText)(await runtime.entry.run(asManager, async (view) => {
        const answer = (0, billing_js_1.sharesAnswer)(await (0, bill_stage_words_js_1.billedSharesTold)(view, runtime.unbilledLines, { entityId: billed_shares_fixture_js_1.PROJECT, recordId: id }, agent_world_js_1.COMPANY));
        return answer ? (0, record_part_pages_js_1.drawnByDefault)([answer]) : '';
    }));
    return {
        world,
        plan,
        entity,
        table,
        col,
        rel,
        revision,
        made,
        client,
        customer,
        finish: async (id) => {
            const done = await world.invoke('custom_project_action_finish', {
                recordId: id,
                expectedRevision: await revision(billed_shares_fixture_js_1.PROJECT, id),
            });
            strict_1.default.equal(done.outcome, 'succeeded');
        },
        /** FIXTURE: what a merge of `one` into `other` leaves: its document, and
         * the record archived at the revision that wrote it. */
        pretendMerged: async (one, other) => {
            const writing = await pool.connect();
            try {
                await writing.query('BEGIN');
                await writing.query('SET LOCAL session_replication_role = replica');
                const written = await writing.query(`INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
           SELECT (jsonb_populate_record(d, jsonb_build_object(
               'change_document_id', gen_random_uuid(), 'invocation_id', gen_random_uuid(),
               'domain_event_id', gen_random_uuid(), 'outbox_id', gen_random_uuid(), 'revision', d.revision + 1,
               'changes', jsonb_build_array(jsonb_build_object('fieldId', 'mergedInto',
                 'newState', jsonb_build_object('state', 'VALUE', 'value', $2::text)))))).*
             FROM platform.trust_business_change_documents d
            WHERE d.record_id = $1 ORDER BY d.revision DESC LIMIT 1`, [one, other]);
                strict_1.default.equal(written.rowCount, 1);
                await writing.query(`UPDATE ${table(b.client)} SET archived_at = now(), revision = revision + 1 WHERE record_id = $1`, [one]);
                await writing.query('COMMIT');
            }
            finally {
                writing.release();
            }
        },
        /**
         * What the database says to one more share of this line, asked past every
         * press: the last claim of the line again, with other figures. Nothing
         * of it stays.
         */
        supplied: async (line, change) => {
            const { tenantId, environmentId } = runtime.identity;
            const asking = await pool.connect();
            try {
                await asking.query('BEGIN');
                await asking.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)`, [tenantId, environmentId]);
                await asking.query(`CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplier_invocation(operation text, request_key uuid)
             RETURNS uuid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS
             'SELECT invocation_id FROM platform.open_item_supplied_lines LIMIT 1'`);
                await asking.query(`SELECT platform.open_item_supply_lines(s.supplier, 'test', gen_random_uuid(), jsonb_build_array(jsonb_build_object(
               'legalEntityId', s.legal_entity_id, 'itemId', s.item_id, 'lineId', gen_random_uuid(),
               'lineRevision', s.line_revision, 'counterpartyId', s.counterparty_id, 'currency', s.currency,
               'supplyKey', left(s.supply_key, -1) || ',"again"]', 'sources', s.sources, 'consumeOnce', true,
               'earnedThrough', s.earned_through::text, 'shareLineId', s.share_line_id,
               'shareFrom', (SELECT sum(share_percent) FROM platform.open_item_supplied_lines
                 WHERE share_line_id = $1 AND released_at IS NULL),
               'sharePercent', 10, 'shareAgreedMinor', s.share_agreed_minor, 'shareMinor', 1,
               'shareDepositAgreedMinor', s.share_deposit_agreed_minor, 'shareDepositMinor', 0) || $2::jsonb), '{}')
             FROM platform.open_item_supplied_lines s
            WHERE s.share_line_id = $1 AND s.released_at IS NULL ORDER BY s.supplied_at DESC LIMIT 1`, [line, JSON.stringify(change)]);
                return 'supplied';
            }
            catch (error) {
                return error.message;
            }
            finally {
                await asking.query('ROLLBACK');
                asking.release();
            }
        },
        /** FIXTURE: the project's header as another door or design leaves it. */
        reheaded: async (id, to) => {
            const [column, value] = to.currency
                ? [col(billed_shares_fixture_js_1.PROJECT, f('project_currency')), to.currency]
                : [rel(billed_shares_fixture_js_1.CLIENT), to.client];
            await pool.query(`UPDATE ${table(billed_shares_fixture_js_1.PROJECT)} SET ${column} = $2, revision = revision + 1 WHERE record_id = $1`, [id, value]);
        },
        /** Which kinds of record keep `one` from being merged into `other`. */
        inTheWay: async (one, other) => {
            const answer = await runtime.entry.run(asManager, (view) => runtime.recordMerges.preview(view, {
                entityId: b.client,
                duplicateId: one,
                keepId: other,
            }));
            strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
            return answer.blockers.map((group) => group.entityId).sort();
        },
        project,
        edit,
        press,
        said,
        outcomeOf,
        left,
        bill,
        billed,
        issue,
        cancel,
        kept,
        page,
    };
}
