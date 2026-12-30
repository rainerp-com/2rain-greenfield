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
exports.now = now;
exports.liveSince = liveSince;
exports.killChild = killChild;
exports.archivedOlder = archivedOlder;
exports.unarchivedVerificationWrites = unarchivedVerificationWrites;
exports.touchAsSomeoneElse = touchAsSomeoneElse;
exports.probeCompanyBetween = probeCompanyBetween;
exports.bumpRevisionWithoutChangeDocument = bumpRevisionWithoutChangeDocument;
exports.revisionAheadOfChangeDocuments = revisionAheadOfChangeDocuments;
exports.editAsSomeoneElse = editAsSomeoneElse;
exports.archivedAheadOfChangeDocuments = archivedAheadOfChangeDocuments;
exports.totalledOrderChange = totalledOrderChange;
/**
 * PUBLISH-RETRY-1 test helpers: probe records left live, and the kill child.
 */
const node_child_process_1 = require("node:child_process");
const strict_1 = __importDefault(require("node:assert/strict"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
/** A change document that archives its record. */
const ARCHIVED = `'[{"fieldId": "archiveStatus", "newState": {"state": "VALUE", "value": true}}]'::jsonb`;
async function now(pool) {
    return (await pool.query('SELECT clock_timestamp()::text AS at')).rows[0].at;
}
/**
 * Records first written (revision 1) since `from` whose last change document
 * is not their archive: probe records left live, as `recordId of type`.
 */
async function liveSince(pool, from) {
    const { rows } = await pool.query(`WITH created AS (
       SELECT DISTINCT record_type, record_id
         FROM platform.trust_business_change_documents
        WHERE revision = 1 AND recorded_at >= $1::timestamptz),
     last AS (
       SELECT DISTINCT ON (d.record_type, d.record_id) d.record_type, d.record_id, d.changes
         FROM platform.trust_business_change_documents d
         JOIN created USING (record_type, record_id)
        ORDER BY d.record_type, d.record_id, d.revision DESC, d.recorded_at DESC)
     SELECT record_id || ' of ' || record_type AS key FROM last
      WHERE NOT changes @> ${ARCHIVED} ORDER BY 1`, [from]);
    return rows.map((row) => row.key);
}
/** Runs the kill child; resolves with its exit signal and output. */
function killChild(input) {
    return new Promise((resolve, reject) => {
        const child = (0, node_child_process_1.spawn)(process.execPath, [
            '--import',
            'tsx',
            'test/helpers/verification-kill-child.ts',
            JSON.stringify(input),
        ], { stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '';
        child.stdout.on('data', (chunk) => (output += chunk.toString()));
        child.stderr.on('data', (chunk) => (output += chunk.toString()));
        child.on('error', reject);
        child.on('exit', (code, signal) => resolve({ signal, code, output }));
    });
}
/**
 * Records archived since `since` whose first change document is older than
 * `createdBefore`: records that existed before the verification under test
 * started (a person's records among them), as `recordId of type`.
 */
async function archivedOlder(pool, since, createdBefore) {
    const { rows } = await pool.query(`SELECT DISTINCT a.record_id || ' of ' || a.record_type AS key
       FROM platform.trust_business_change_documents a
       JOIN platform.trust_business_change_documents c
         ON c.tenant_id = a.tenant_id AND c.environment_id = a.environment_id
        AND c.record_type = a.record_type AND c.record_id = a.record_id
        AND c.revision = 1
      WHERE a.recorded_at >= $1::timestamptz AND a.changes @> ${ARCHIVED}
        AND c.recorded_at < $2::timestamptz
      ORDER BY 1`, [since, createdBefore]);
    return rows.map((row) => row.key);
}
/**
 * For every release with verification evidence: how many records were first
 * written under it before its evidence (by its verification: nothing else
 * writes under a release that is not admitted), and those whose last change
 * document is not their archive.
 */
async function unarchivedVerificationWrites(pool) {
    const created = `
    SELECT d.record_type, d.record_id, d.release_id
      FROM platform.trust_business_change_documents d
      JOIN platform.tenant_releases r
        ON r.tenant_id = d.tenant_id AND r.environment_id = d.environment_id
       AND r.release_id = d.release_id
      JOIN platform.release_verification_evidence e
        ON e.tenant_id = r.tenant_id AND e.environment_id = r.environment_id
       AND e.verification_evidence_id = r.verification_evidence_id
     WHERE d.revision = 1 AND d.recorded_at < e.created_at`;
    const verified = await pool.query(`SELECT release_id::text, count(*)::int AS n FROM (${created}) c GROUP BY 1 ORDER BY 1`);
    const { rows } = await pool.query(`WITH created AS (${created}),
     last AS (
       SELECT DISTINCT ON (d.record_type, d.record_id) d.record_type, d.record_id, d.changes
         FROM platform.trust_business_change_documents d
         JOIN created USING (record_type, record_id)
        ORDER BY d.record_type, d.record_id, d.revision DESC, d.recorded_at DESC)
     SELECT record_id || ' of ' || record_type AS key FROM last
      WHERE NOT changes @> ${ARCHIVED} ORDER BY 1`);
    return {
        verified: verified.rows.map((row) => ({
            releaseId: row.release_id,
            firstWrites: row.n,
        })),
        unarchived: rows.map((row) => row.key),
    };
}
/**
 * A later change by someone else, the shape only: the record gets one more
 * change document by another principal (written as an administrator would,
 * outside the application; replica role, so no trigger runs).
 */
async function touchAsSomeoneElse(pool, recordType, recordId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        const inserted = await client.query(`INSERT INTO platform.trust_business_change_documents
       SELECT tenant_id, environment_id, gen_random_uuid(), document_version,
              gen_random_uuid(), invocation_outcome, request_id, action_id,
              correlation_id, release_id, release_content_hash, record_type,
              record_id,
              (SELECT max(m.revision) + 1 FROM platform.trust_business_change_documents m
                WHERE m.record_type = $1 AND m.record_id = $2),
              changes, execution_principal_kind,
              gen_random_uuid(), subject_principal_kind, subject_principal_id,
              NULL, approving_human_id, delegation_id,
              delegating_principal_kind, delegating_principal_id,
              delegated_to_principal_kind, delegated_to_principal_id,
              gen_random_uuid(), gen_random_uuid(), clock_timestamp(), writer_xid
         FROM platform.trust_business_change_documents
        WHERE record_type = $1 AND record_id = $2 AND revision = 1`, [recordType, recordId]);
        if (inserted.rowCount !== 1)
            throw new Error('no record to touch');
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
}
/**
 * A record first written between `from` and `to` that another record first
 * written then names as its company (`legalEntityId`): a probe company.
 */
async function probeCompanyBetween(pool, from, to) {
    const { rows } = await pool.query(`SELECT c.record_type, c.record_id::text AS record_id
       FROM platform.trust_business_change_documents c
      WHERE c.revision = 1 AND c.recorded_at >= $1::timestamptz
        AND c.recorded_at < $2::timestamptz
        AND EXISTS (
          SELECT 1 FROM platform.trust_business_change_documents d,
                 jsonb_array_elements(d.changes) AS e
           WHERE d.revision = 1 AND d.recorded_at >= $1::timestamptz
             AND d.recorded_at < $2::timestamptz
             AND d.record_id <> c.record_id
             AND e->>'fieldId' = 'legalEntityId'
             AND e->'newState'->>'value' = c.record_id::text)
      ORDER BY c.recorded_at LIMIT 1`, [from, to]);
    if (!rows[0])
        throw new Error('no probe company written in that window');
    return { recordType: rows[0].record_type, recordId: rows[0].record_id };
}
/**
 * A change to a record's row with no change document (as a writer that only
 * bumps the revision does): its revision moves past the last change document.
 */
async function bumpRevisionWithoutChangeDocument(pool, recordId) {
    const { rows } = await pool.query(`SELECT c.table_name FROM information_schema.columns c
      WHERE c.table_schema = 'north_star_module' AND c.column_name = 'record_id'
        AND EXISTS (SELECT 1 FROM information_schema.columns r
                     WHERE r.table_schema = c.table_schema
                       AND r.table_name = c.table_name AND r.column_name = 'revision')`);
    for (const { table_name } of rows) {
        const updated = await pool.query(`UPDATE north_star_module."${table_name.replaceAll('"', '""')}"
          SET revision = revision + 1 WHERE record_id = $1::uuid`, [recordId]);
        if (updated.rowCount)
            return table_name;
    }
    throw new Error(`no module row for ${recordId}`);
}
/**
 * Of `keys` (`recordId of type`), those whose module row revision is ahead of
 * their last change document's revision, with both revisions: a header whose
 * stored total a line write refreshed (that write is filed in the line's
 * change document, and the header gets none of its own).
 */
async function revisionAheadOfChangeDocuments(pool, keys) {
    const ids = keys.map((key) => key.split(' of ')[0]);
    if (!ids.length)
        return [];
    const { rows: tables } = await pool.query(`SELECT c.table_name FROM information_schema.columns c
      WHERE c.table_schema = 'north_star_module' AND c.column_name = 'record_id'
        AND EXISTS (SELECT 1 FROM information_schema.columns r
                     WHERE r.table_schema = c.table_schema
                       AND r.table_name = c.table_name AND r.column_name = 'revision')`);
    const ahead = [];
    for (const { table_name } of tables) {
        const { rows } = await pool.query(`SELECT m.record_id::text AS record_id, m.revision::int AS row,
              d.revision::int AS document, d.record_type
         FROM north_star_module."${table_name.replaceAll('"', '""')}" m
         JOIN LATERAL (
           SELECT max(revision) AS revision, max(record_type) AS record_type
             FROM platform.trust_business_change_documents
            WHERE record_id = m.record_id::text) d ON true
        WHERE m.record_id = ANY($1::uuid[]) AND m.revision > d.revision`, [ids]);
        for (const row of rows)
            ahead.push({
                key: `${row.record_id} of ${row.record_type}`,
                row: row.row,
                document: row.document,
            });
    }
    return ahead.sort((a, b) => a.key.localeCompare(b.key));
}
/**
 * A person's edit, the shape only: one more change document by another
 * principal (`touchAsSomeoneElse`) and the row's revision one higher, as an
 * audited write leaves them.
 */
async function editAsSomeoneElse(pool, recordType, recordId) {
    await touchAsSomeoneElse(pool, recordType, recordId);
    await bumpRevisionWithoutChangeDocument(pool, recordId);
}
/**
 * Records first written since `createdSince` and archived since `since` whose
 * archive is more than one revision past their previous change document: the
 * archive found the row revision moved by a write that left the record no
 * change document of its own (a stored-total refresh by a line write).
 */
async function archivedAheadOfChangeDocuments(pool, since, createdSince) {
    const { rows } = await pool.query(`SELECT a.record_id || ' of ' || a.record_type AS key,
            a.revision::int AS archived, p.revision::int AS previous
       FROM platform.trust_business_change_documents a
       JOIN platform.trust_business_change_documents c
         ON c.tenant_id = a.tenant_id AND c.environment_id = a.environment_id
        AND c.record_type = a.record_type AND c.record_id = a.record_id
        AND c.revision = 1 AND c.recorded_at >= $2::timestamptz
       JOIN LATERAL (
         SELECT max(d.revision) AS revision
           FROM platform.trust_business_change_documents d
          WHERE d.tenant_id = a.tenant_id AND d.environment_id = a.environment_id
            AND d.record_type = a.record_type AND d.record_id = a.record_id
            AND d.revision < a.revision) p ON true
      WHERE a.recorded_at >= $1::timestamptz AND a.changes @> ${ARCHIVED}
        AND a.revision > p.revision + 1
      ORDER BY 1`, [since, createdSince]);
    return rows;
}
/**
 * A Customize change adding a record type with a line table, a total over its
 * lines (the sum of a required quantity) and a stored number of the header
 * computed from that total:
 * every line write refreshes the header's stored number in the line's own
 * change document (the header gets none), and the change adds a stored
 * computation (admitted only while the record type holds no live row).
 */
function totalledOrderChange() {
    const NS = 'northstar.app';
    const order = `${NS}:entity.custom_totalled_order`;
    const tally = customization.parseFormula('[Quantity total]', [
        { label: 'Quantity total', fieldId: 'total', total: true },
    ]);
    strict_1.default.equal(tally.status, 'parsed', JSON.stringify(tally));
    return {
        order,
        change: {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Totalled order',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text' },
                        { label: 'Line tally', type: 'decimal', scale: 2 },
                    ],
                },
                {
                    kind: 'addLineTable',
                    entity: order,
                    label: 'Totalled lines',
                    fields: [
                        { label: 'Part', type: 'text' },
                        { label: 'Qty', type: 'decimal', scale: 2, required: true },
                    ],
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: order,
                    value: {
                        kind: 'total',
                        label: 'Quantity total',
                        relationId: `${NS}:relation.custom_totalled_order_lines_parent`,
                        operator: 'sum',
                        aggregandFieldId: `${NS}:field.custom_totalled_order_lines_qty`,
                    },
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: order,
                    value: {
                        kind: 'derived',
                        fieldId: `${NS}:field.custom_totalled_order_line_tally`,
                        expression: tally.term,
                    },
                },
            ],
        },
    };
}
