"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.YEAR = void 0;
exports.companiesTogetherWorld = companiesTogetherWorld;
exports.rentalAndShop = rentalAndShop;
/**
 * INTERCO-REPORT-1: companies the owner builds through the product, with their
 * accounts, the pair's accounts and the steps between them, all through the
 * company page's own confirmed Tasks. Ordinary entries go through the ledger's
 * one writer. Every name and amount is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const NS = 'northstar.app:';
exports.YEAR = { from: '2026-01-01', through: '2026-12-31' };
const PAIR = [
    ['1910', 'other_current_asset', 'Owed by partner'],
    ['2510', 'other_current_liability', 'Owed to partner'],
];
async function companiesTogetherWorld(pool, databaseUrl, slug) {
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl,
        port: 0,
        tenantSlug: slug,
    });
    const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
    const as = (work, actor = 'manager') => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, work);
    const scope = await as((view) => Promise.resolve([view.tenantId, view.environmentId]));
    const master = (await pool.query(`SELECT v->>'physicalTableName' AS tab, v#>>'{optimisticRevision,column}' AS col
         FROM platform.active_release_pointers p
         CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') v
        WHERE (p.tenant_id,p.environment_id)=($1,$2) AND v ? 'legalEntityMaster'`, [...scope])).rows[0];
    const revisionOf = async (company) => Number((await pool.query(`SELECT "${master.col}"::text AS r FROM north_star_module."${master.tab}" WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`, [...scope, company])).rows[0].r);
    /** A Task of the company page, confirmed by the owner; it must succeed. */
    const task = async (local, company, args) => {
        const done = await world.invoke(`bookkeeping_${local}`, {
            recordId: company,
            expectedRevision: await revisionOf(company),
            arguments: args,
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const account = (company, [code, kind, label]) => task('account_put', company, {
        code,
        kind,
        label,
        active: 'yes',
        expectedLabel: '',
        expectedActive: '',
    });
    const company = async (name, accounts, { books = true } = {}) => {
        const id = (0, node_crypto_1.randomUUID)();
        const code = name.replace(/\W/gu, '').toUpperCase().slice(0, 12);
        const made = await world.invoke('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
                [NS + 'field.legal_entity_name']: name,
                [NS + 'field.legal_entity_code']: code,
                [NS + 'field.legal_entity_is_default']: false,
                [NS + 'field.legal_entity_status']: NS + 'option.legal_entity_status_active',
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        if (!books)
            return { id, code, at: {} };
        await task('books_start_set', id, {
            date: '2025-01-01',
            expectedPrior: '',
        });
        for (const row of [...accounts, ...PAIR])
            await account(id, row);
        const at = Object.fromEntries((await pool.query(`SELECT account_code AS code, account_id::text AS id FROM platform.ledger_accounts
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, [...scope, id])).rows.map((row) => [row.code, row.id]));
        return { id, code, at };
    };
    /** Each sets the pair's accounts for the other. */
    const pair = async (one, other, codes = ['1910', '2510']) => {
        for (const [mine, theirs] of [
            [one, other],
            [other, one],
        ])
            await task('intercompany_designate', mine.id, {
                counterpartyCode: theirs.code,
                dueFromCode: codes[0],
                dueToCode: codes[1],
            });
    };
    /** An ordinary entry of one company. */
    const entry = async ({ id, at }, date, lines, currency = 'CAD') => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [...scope]);
            await client.query(`SELECT north_star_internal.ledger_write_entry((SELECT release_id FROM platform.active_release_pointers
           WHERE (tenant_id,environment_id)=($1,$2)),$3,'manual',$4,$5,$6,$7,NULL)`, [
                ...scope,
                id,
                JSON.stringify({ civil: date }),
                currency,
                JSON.stringify(lines.map(([code, side, amount]) => ({
                    accountId: at[code],
                    side,
                    amount,
                }))),
                { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            ]);
            await client.query('COMMIT');
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /** One step between two companies: previewed, confirmed, posted; its ID. */
    const step = async (from, to, amount, date, [fromAccountCode, toAccountCode]) => {
        const args = {
            counterpartyCode: to.code,
            currency: 'CAD',
            amount,
            date,
            fromAccountCode,
            toAccountCode,
        };
        const previewDigest = await as(async (view) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...scope, view.principalId]);
                return (await client.query("SELECT platform.ledger_intercompany_review($1,$2,$3,$4,$5)->>'previewDigest' AS digest", [
                    view.release.releaseId,
                    view.pointer.fence,
                    view.entryPolicyVersion,
                    from.id,
                    JSON.stringify(args),
                ])).rows[0].digest;
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        });
        await task('intercompany_post', from.id, { ...args, previewDigest });
        return (await pool.query('SELECT transaction_id::text AS id FROM platform.ledger_intercompany_transactions WHERE (tenant_id,environment_id)=($1,$2) ORDER BY recorded_at DESC LIMIT 1', [...scope])).rows[0].id;
    };
    const undo = (from, transactionId, date) => task('intercompany_reverse', from.id, { transactionId, date });
    const read = (companies, days = exports.YEAR, actor = 'manager') => as((view) => app.runtime.companiesTogether.read(view, {
        companies: companies.map(({ id }) => id),
        ...days,
    }), actor);
    /** The figures, or the test fails with what was said instead. */
    const figures = async (...input) => {
        const answer = await read(...input);
        strict_1.default.ok(answer.kind === 'together', JSON.stringify(answer));
        return answer;
    };
    /** The database asked by itself, without the reader over it. */
    const asked = (companies, actor = 'manager', days = exports.YEAR) => as(async (view) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN READ ONLY');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...scope, view.principalId]);
            return (await client.query('SELECT platform.ledger_companies_together($1::uuid[],$2,$3,$4,$5,$6) AS answer', [
                companies,
                view.release.releaseId,
                view.pointer.fence,
                view.entryPolicyVersion,
                days.from,
                days.through,
            ])).rows[0].answer;
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    }, actor);
    /** The demo's second person, who then holds exactly these grants. */
    const buyer = await as((view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId), 'buyer');
    const holdsOnly = async (grants) => {
        await pool.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL', [...scope, buyer]);
        for (const [companyId, list] of grants) {
            const role = (0, node_crypto_1.randomUUID)();
            await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [...scope, role, `together-${role.slice(0, 8)}`]);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT $1,$2,$3,g->>0,g->>1 FROM jsonb_array_elements($4::jsonb) g`, [...scope, role, JSON.stringify(list)]);
            await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [...scope, buyer, role, companyId]);
        }
    };
    return {
        app,
        world,
        scope,
        as,
        task,
        account,
        company,
        pair,
        entry,
        step,
        undo,
        read,
        figures,
        asked,
        holdsOnly,
    };
}
/** The rental company and the repair shop of the brief, 500.00 owed. */
async function rentalAndShop(w) {
    const rental = await w.company('Rental North', [
        ['1000', 'cash', 'Bank'],
        ['4000', 'revenue', 'Rent'],
        ['4900', 'other_income', 'Management fees'],
        ['6000', 'expense', 'Running costs'],
    ]);
    const shop = await w.company('Repair South', [
        ['1000', 'cash', 'Bank'],
        ['4000', 'revenue', 'Repairs'],
        ['6000', 'expense', 'Running costs'],
        ['6100', 'expense', 'Rent of the shop'],
        ['6900', 'expense', 'Management fees'],
    ]);
    await w.pair(rental, shop);
    await w.entry(rental, '2026-02-10', [
        ['1000', 'D', 500000],
        ['4000', 'C', 500000],
    ]);
    await w.entry(rental, '2026-02-11', [
        ['6000', 'D', 120000],
        ['1000', 'C', 120000],
    ]);
    await w.entry(shop, '2026-02-10', [
        ['1000', 'D', 300000],
        ['4000', 'C', 300000],
    ]);
    await w.entry(shop, '2026-02-11', [
        ['6000', 'D', 90000],
        ['1000', 'C', 90000],
    ]);
    await w.step(rental, shop, '500.00', '2026-02-15', ['1000', '6100']);
    return { rental, shop };
}
