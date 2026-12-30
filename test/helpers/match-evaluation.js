"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkMatchEvaluation = checkMatchEvaluation;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const match_evaluation_js_1 = require("../../packages/postgres-provider/src/match-evaluation.js");
async function checkEvaluationProtection(db) {
    for (const role of ['north_star_runtime', 'north_star_module_runtime']) {
        const access = await db.query(`SELECT relrowsecurity AND relforcerowsecurity AS guarded,
        has_any_column_privilege($1::name,oid,'SELECT,INSERT,UPDATE,REFERENCES')
        OR has_table_privilege($1::name,oid,'DELETE,TRUNCATE,TRIGGER') AS permitted
        FROM pg_class WHERE oid='platform.document_match_evaluations'::regclass`, [role]);
        strict_1.default.deepEqual(access.rows, [{ guarded: true, permitted: false }], 'match evaluation lost forced RLS or exposed rows to ' + role);
    }
    // Exercise the statement guards even on zero rows. Keep the disposable
    // fixture locked and empty for the entire TRUNCATE probe.
    await db.query('BEGIN');
    await db.query('LOCK TABLE platform.document_match_evaluations IN ACCESS EXCLUSIVE MODE');
    strict_1.default.equal((await db.query('SELECT 1 FROM platform.document_match_evaluations LIMIT 1')).rowCount, 0, 'match evaluation probes require an empty test table');
    for (const sql of [
        'UPDATE platform.document_match_evaluations SET outcome=outcome WHERE false',
        'DELETE FROM platform.document_match_evaluations WHERE false',
        'TRUNCATE platform.document_match_evaluations',
    ]) {
        await db.query('SAVEPOINT immutable');
        await strict_1.default.rejects(db.query(sql), { code: '55000', message: 'DOCUMENT_MATCH_EVALUATION_IMMUTABLE' }, 'match evaluation accepted ' + sql);
        await db.query('ROLLBACK TO SAVEPOINT immutable');
    }
    await db.query('ROLLBACK');
}
async function checkMatchEvaluation(pool, ids, { preview, order, orderLine }, principalId, generation) {
    const { releaseId } = generation;
    const { rule, link } = preview;
    const recordId = (0, node_crypto_1.randomUUID)();
    const lineId = (0, node_crypto_1.randomUUID)();
    const delivery = {
        deliveryId: ids.delivery,
        deliveryLineId: ids.deliveryLine,
        orderId: ids.order,
        orderLineId: ids.orderLine,
        itemId: ids.item,
    };
    const proposal = (recordRevision, quantity, unitPrice, amount) => ({
        companyId: ids.company,
        ...generation,
        recordRevision,
        charge: {
            recordId,
            entityId: rule.entityId,
            values: { [preview.currencyFieldId]: 'CAD' },
        },
        lines: [
            {
                recordId: lineId,
                entityId: link.targetLineType,
                values: {
                    [link.lineParentRelation]: recordId,
                    [rule.order.relationId]: ids.orderLine,
                    [link.sourceRelation]: ids.deliveryLine,
                    [link.unitField]: 'EA',
                    [link.quantityField]: quantity,
                    [rule.line.unitPriceFieldId]: unitPrice,
                    [preview.amountFieldId]: amount,
                },
            },
        ],
        orders: [order],
        orderLines: [orderLine],
        deliveries: [delivery],
    });
    const db = await pool.connect();
    const begin = async (principal = principalId) => {
        await db.query('BEGIN');
        await db.query(`SELECT set_config('north_star.tenant_id',$1,true),
        set_config('north_star.environment_id',$2,true),
        set_config('north_star.principal_id',$3,true)`, [ids.tenant, ids.environment, principal]);
    };
    const empty = async (reason) => {
        const rows = await db.query('SELECT 1 FROM platform.document_match_evaluations WHERE record_id=$1', [recordId]);
        strict_1.default.equal(rows.rowCount, 0, 'match evaluation wrote evidence for ' + reason);
    };
    try {
        await checkEvaluationProtection(db);
        const exact = proposal(1, '5', '4', '20');
        const refused = async (reason, patch, error, principal = principalId) => {
            await begin(principal);
            await strict_1.default.rejects((0, match_evaluation_js_1.recordMatchPreview)(db, preview, { ...exact, ...patch }), error, 'match evaluation accepted ' + reason);
            // Commit any writes before checking that refusal left no evidence.
            await db.query('COMMIT');
            await empty(reason);
        };
        await refused('a nonmember', {}, /DOCUMENT_TOLERANCE_UNREADABLE/u, (0, node_crypto_1.randomUUID)());
        await refused('another company', { companyId: (0, node_crypto_1.randomUUID)() }, /DOCUMENT_TOLERANCE_UNREADABLE|MATCH_DELIVERY_UNAVAILABLE/u);
        await refused('an inactive release', { releaseId: (0, node_crypto_1.randomUUID)() }, /MATCH_RELEASE_STALE/u);
        await refused('a stale fence', { fence: generation.fence + 1 }, /MATCH_RELEASE_STALE/u);
        await refused('a different pointer', { pointerId: (0, node_crypto_1.randomUUID)() }, /MATCH_RELEASE_STALE/u);
        await refused('another delivery', { deliveries: [{ ...delivery, deliveryId: (0, node_crypto_1.randomUUID)() }] }, /MATCH_DELIVERY_UNAVAILABLE/u);
        await refused('another item', { deliveries: [{ ...delivery, itemId: (0, node_crypto_1.randomUUID)() }] }, /MATCH_DELIVERY_UNAVAILABLE/u);
        await refused('a repeated delivery', { deliveries: [delivery, delivery] }, /MATCH_DELIVERY_SET_INVALID/u);
        await begin();
        const excess = await (0, match_evaluation_js_1.recordMatchPreview)(db, preview, proposal(1, '6', '4', '24'));
        strict_1.default.equal(!excess.ok && excess.code, 'MATCH_QUANTITY_OVER_CAP', 'match evaluation exceeded the posted quantity');
        await empty('an over-cap charge');
        const matched = await (0, match_evaluation_js_1.recordMatchPreview)(db, preview, exact);
        strict_1.default.ok(matched.ok && matched.outcome === 'within', 'match evaluation refused the exact posted price');
        // A second connection must not be able to create the first tolerance
        // revision while a preview based on the default is being committed.
        const tryLimitEdit = async (setting) => (await pool.query(`SELECT pg_try_advisory_xact_lock(hashtextextended(
          'north_star.document_tolerance:' || $1::uuid || ':' || $2::uuid ||
          ':' || $3::uuid || ':' || $4::text, 0)) AS available`, [ids.tenant, ids.environment, ids.company, setting])).rows[0].available;
        strict_1.default.equal(await tryLimitEdit(rule.toleranceSettingId), false, 'a concurrent edit could replace the tolerance used for preview');
        strict_1.default.equal(await tryLimitEdit(rule.toleranceSettingId + '_other'), true);
        const higher = proposal(2, '5', '5', '25');
        const held = await (0, match_evaluation_js_1.recordMatchPreview)(db, preview, higher);
        strict_1.default.ok(held.ok && held.outcome === 'held', 'match evaluation lost the default price hold');
        strict_1.default.notEqual(held.varianceDigest, matched.varianceDigest, 'match digest ignored the changed charge');
        await db.query('COMMIT');
        strict_1.default.equal(await tryLimitEdit(rule.toleranceSettingId), true);
        await begin();
        // Fixture only. The staff member evaluating a proposal need not hold
        // the permission to change company settings.
        await db.query(`INSERT INTO platform.document_tolerances
      (tenant_id,environment_id,company_id,setting_id,revision,price_percent,
       over_receipt_percent,hold_favourable,preset,principal_id)
      VALUES ($1,$2,$3,$4,1,25,0,true,'custom',$5)`, [
            ids.tenant,
            ids.environment,
            ids.company,
            rule.toleranceSettingId,
            principalId,
        ]);
        const allowed = await (0, match_evaluation_js_1.recordMatchPreview)(db, preview, {
            ...higher,
            recordRevision: 3,
        });
        strict_1.default.ok(allowed.ok && allowed.outcome === 'within', 'match evaluation ignored the live company tolerance');
        strict_1.default.notEqual(allowed.varianceDigest, held.varianceDigest, 'match digest ignored the tolerance revision');
        await db.query('COMMIT');
        const movement = await db.query(`SELECT movement_id FROM platform.inventory_movement_facts
       WHERE (tenant_id,environment_id,company_id,source_record_id,source_line_id)=($1,$2,$3,$4,$5)
       AND effect='receive'`, [
            ids.tenant,
            ids.environment,
            ids.company,
            ids.delivery,
            ids.deliveryLine,
        ]);
        strict_1.default.equal(movement.rowCount, 1);
        const evidence = await db.query(`SELECT tenant_id,environment_id,company_id,principal_id,release_id,entity_id,
        record_id,record_revision,match_id,match_version,setting_id,tolerance_revision,
        currency,minor_scale,charged_minor,expected_minor,total_variance_minor,
        outcome,variance_digest,lines,document_held
       FROM platform.document_match_evaluations WHERE record_id=$1 ORDER BY record_revision`, [recordId]);
        const expected = (revision, digest) => ({
            tenant_id: ids.tenant,
            environment_id: ids.environment,
            company_id: ids.company,
            principal_id: principalId,
            release_id: releaseId,
            entity_id: rule.entityId,
            record_id: recordId,
            record_revision: String(revision),
            match_id: rule.matchId,
            match_version: rule.version,
            setting_id: rule.toleranceSettingId,
            tolerance_revision: revision === 3 ? '1' : '0',
            currency: 'CAD',
            minor_scale: 2,
            charged_minor: revision === 1 ? '2000' : '2500',
            expected_minor: '2000',
            total_variance_minor: revision === 1 ? '0' : '500',
            outcome: revision === 2 ? 'held' : 'within',
            variance_digest: digest,
            lines: [
                {
                    lineId,
                    orderLineId: ids.orderLine,
                    deliveryLineId: ids.deliveryLine,
                    clearingMovementId: movement.rows[0].movement_id,
                    quantity: '5',
                    unitPrice: revision === 1 ? '4' : '5',
                    discountPercent: '0',
                    expectedUnit: '4',
                    expectedDiscountPercent: '0',
                    expectedFrom: 'delivery',
                    chargedMinor: revision === 1 ? '2000' : '2500',
                    expectedMinor: '2000',
                    varianceMinor: revision === 1 ? '0' : '500',
                    held: revision === 2 ? ['pricePercent'] : [],
                },
            ],
            document_held: [],
        });
        strict_1.default.deepEqual(evidence.rows, [
            expected(1, matched.varianceDigest),
            expected(2, held.varianceDigest),
            expected(3, allowed.varianceDigest),
        ], 'committed match evaluations lost a revision, scope, source, amount or hold');
    }
    catch (error) {
        await db.query('ROLLBACK');
        throw error;
    }
    finally {
        db.release();
    }
}
