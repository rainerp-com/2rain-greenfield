"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-790 (estimate 40 s)
/**
 * INTERCO-STOCK-1, shared with INTERCO-BILL-1: does sales tax stand between two
 * own companies? A registration that has not ended, in either, or a paper that
 * was assessed for tax, also at 0.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('sales tax between two own companies', { timeout: 300_000 }, async () => (0, postgres_js_1.withEphemeralPostgres)('companies-taxed', async ({ pool }) => {
    const db = await pool.connect();
    try {
        await (0, migrations_js_1.runMigrations)(db, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
        const [t, e, a, b, paper] = Array.from({ length: 5 }, () => (0, node_crypto_1.randomUUID)());
        await db.query("INSERT INTO platform.tenants(id,slug) VALUES ($1,'taxed')", [t]);
        await db.query("INSERT INTO platform.environments(id,tenant_id,slug) VALUES ($2,$1,'main')", [t, e]);
        await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [t, e]);
        // Only this function is asked: what it reads is written past the forms.
        await db.query("SET session_replication_role='replica'");
        const taxed = async (record = null) => (await db.query('SELECT north_star_internal.companies_taxed($1,$2,$3,$4) AS said', [a, b, record && 'x:entity.bill', record])).rows[0].said;
        const register = (company, from, to) => db.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
             registration_number,effective_from,effective_to,receipt_id)
           VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-1',(now()+$4::interval)::date,(now()+$5::interval)::date,gen_random_uuid())`, [t, e, company, from, to]);
        const none = () => db.query('DELETE FROM platform.tax_registrations WHERE tenant_id=$1', [
            t,
        ]);
        strict_1.default.equal(await taxed(), null);
        await register(a, '-90 days', '-2 days');
        strict_1.default.equal(await taxed(), null, 'a registration that ended still counts');
        await register(b, '-90 days', null);
        strict_1.default.equal(await taxed(), 'second');
        await register(a, '0 days', '30 days');
        strict_1.default.equal(await taxed(), 'both');
        await none();
        await register(a, '10 days', null);
        strict_1.default.equal(await taxed(), 'first', 'one that begins later is not seen');
        await none();
        await register((0, node_crypto_1.randomUUID)(), '-90 days', null);
        strict_1.default.equal(await taxed(), null, 'a third company counts');
        const assessment = (0, node_crypto_1.randomUUID)();
        await db.query(`INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
           invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
         VALUES ($1,$2,$3,$4,'x:entity.bill',$5,gen_random_uuid(),'output','charge','CAD','2026-01-05','documentDate',2,100,0,100)`, [t, e, assessment, a, paper]);
        strict_1.default.equal(await taxed(paper), 'document', 'tax of 0.00 is not seen');
        strict_1.default.equal(await taxed((0, node_crypto_1.randomUUID)()), null);
        strict_1.default.equal(await taxed(), null);
        await db.query('INSERT INTO platform.document_tax_withdrawals(tenant_id,environment_id,assessment_id,invocation_id) VALUES ($1,$2,$3,gen_random_uuid())', [t, e, assessment]);
        strict_1.default.equal(await taxed(paper), null, 'a withdrawn one still counts');
    }
    finally {
        db.release();
    }
}));
