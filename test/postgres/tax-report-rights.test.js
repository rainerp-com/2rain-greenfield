"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-227 (estimate 70 s)
/**
 * SALES-TAX-T8, who may read the tax report: exactly a person who may open the
 * ledger reports of that company. "Close the books" and entries between
 * companies bring the same engine right and open nothing here. Rates, names
 * and numbers are invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const tax_report_world_js_1 = require("../helpers/tax-report-world.js");
const COLLECTED = {
    from: '2026-01-01',
    through: '2026-03-31',
    behind: { figure: 'collected', currency: 'CAD', tax: tax_report_world_js_1.TAX_A, account: null },
};
(0, node_test_1.default)('SALES-TAX-T8: who may read the tax report', { timeout: 900_000 }, async (t) => {
    const slug = 'tax-report-rights';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const w = await (0, tax_report_world_js_1.taxReportWorld)(pool, databaseUrl, slug);
        const { app, scope } = w;
        try {
            const made = async (name) => {
                const { id } = await w.company(name);
                await w.issue('fee_note', '2026-01-15', [{ amount: '100' }], {
                    company: id,
                });
                return id;
            };
            const [first, other] = [await made('First'), await made('Other')];
            const as = (work) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, work);
            const offered = () => as((view) => app.runtime.taxReport.offered(view));
            const read = (company, more = {}) => as((view) => app.runtime.taxReport.read(view, {
                company,
                ...COLLECTED,
                ...more,
            }));
            const kind = async (company) => (await read(company)).kind;
            /** The database asked by itself, without the reader over it. */
            const asked = (company) => as(async (view) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN READ ONLY');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...scope, view.principalId]);
                    return (await client.query('SELECT platform.tax_report_page($1,$2,$3,$4,$5,$6,$7,0,50) AS answer', [
                        company,
                        view.release.releaseId,
                        view.pointer.fence,
                        view.entryPolicyVersion,
                        COLLECTED.from,
                        COLLECTED.through,
                        JSON.stringify(COLLECTED.behind),
                    ])).rows[0].answer;
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            });
            const { holds, everything, role } = await w.secondPerson();
            await holds(first, everything);
            await t.test('without the engine right nothing opens', async () => {
                await holds(first, [tax_report_world_js_1.READS_REPORTS]);
                strict_1.default.deepEqual([await kind(first), await asked(first), await offered()], ['unavailable', null, false], 'a person without the ledger right read the tax report');
            });
            for (const name of [
                'bookkeeping_books_close',
                'bookkeeping_intercompany_post',
                'bookkeeping_intercompany_designate',
            ])
                await t.test(`${name} alone opens nothing here`, async () => {
                    const grants = await role(name);
                    strict_1.default.ok(grants.some(([permission]) => permission === tax_report_world_js_1.READS_LEDGER[0]), 'the role no longer brings the engine right: ' + name);
                    await holds(other, grants);
                    strict_1.default.equal(await asked(other), null, 'the database gave the report to who may not read the ledger reports');
                    strict_1.default.equal(await kind(other), 'unavailable');
                    strict_1.default.equal(await offered(), false, 'the menu names the report to who may not read the ledger reports');
                });
            await t.test('"Read posted books" opens the report of its company, and no other', async () => {
                const grants = await role('bookkeeping_report_read');
                await holds(other, grants);
                strict_1.default.equal(await offered(), true);
                const seen = await read(other);
                strict_1.default.ok(seen.kind === 'report', JSON.stringify(seen));
                strict_1.default.deepEqual(seen.behind.rows.map((r) => [r.amount, r.source, r.document]), [['10.00', true, null]], 'a document the reader may not open was named');
                strict_1.default.deepEqual((await asked(other)).behind.rows.map((r) => [
                    r.amount,
                    r.record,
                ]), [['1000', null]], 'the database named a document the reader may not open');
                // In the first company this person holds the report permission,
                // and the engine right only in the other one.
                strict_1.default.deepEqual([await kind(first), await asked(first)], ['unavailable', null], 'the right in one company opened the report of another');
            });
            await t.test('who may open the document reads its number', async () => {
                await holds(first, [tax_report_world_js_1.READS_LEDGER]);
                const named = await read(first);
                strict_1.default.ok(named.kind === 'report');
                strict_1.default.equal(named.behind.rows[0].document?.number, 'FN-000001');
            });
            await t.test('a right that ends while the report is read shows nothing', async (t) => {
                const { queryGateway } = app.runtime;
                const invoke = queryGateway.invoke.bind(queryGateway);
                t.mock.method(queryGateway, 'invoke', async (...input) => {
                    await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = now()
                      WHERE permission_id = $1 AND revoked_at IS NULL`, [tax_report_world_js_1.READS_REPORTS[0]]);
                    return invoke(...input);
                });
                strict_1.default.equal(await kind(first), 'unavailable', 'the report was shown to who had lost the right meanwhile');
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
