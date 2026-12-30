"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-730 (estimate 70 s)
/**
 * INTERCO-REPORT-1, who may read several companies together: exactly a person
 * who may open the statements of EVERY one of them. Names are invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const companies_together_js_1 = require("../../packages/postgres-provider/src/companies-together.js");
const companies_together_world_js_1 = require("../helpers/companies-together-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ENGINE = [
    'northstar.ledger:permission.journal_read',
    'northstar.ledger:capability.journal',
];
const REPORTS = [
    'northstar.app:permission.bookkeeping_report_read',
    'northstar.app:entity.legal_entity',
];
const SEES = [
    'northstar.app:permission.legal_entity_read',
    'northstar.app:entity.legal_entity',
];
/** Every read of the application passes this door; it opens nothing by itself. */
const ASKS = [
    'northstar.runtime:permission.semantic-query-boundary',
    'northstar.runtime:gateway.semantic-query',
];
const STEPS = [
    'northstar.ledger:permission.intercompany_post',
    'northstar.ledger:capability.journal',
];
(0, node_test_1.default)('INTERCO-REPORT-1: rights', { timeout: 900_000 }, async (t) => {
    const slug = 'companies-together-rights';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const w = await (0, companies_together_world_js_1.companiesTogetherWorld)(pool, databaseUrl, slug);
        const { app } = w;
        try {
            const accounts = [
                ['1000', 'cash', 'Bank'],
                ['4000', 'revenue', 'Sales'],
            ];
            const [north, south, east] = [
                await w.company('North Hire', accounts),
                await w.company('South Works', accounts),
                await w.company('Hidden East', accounts),
            ];
            for (const company of [north, south, east])
                await w.entry(company, '2026-02-01', [
                    ['1000', 'D', 4321],
                    ['4000', 'C', 4321],
                ]);
            const ids = [north.id, south.id, east.id];
            const offered = () => w.as((view) => app.runtime.companiesTogether.offered(view, ids), 'buyer');
            const kind = async (...companies) => (await w.read(companies, undefined, 'buyer')).kind;
            const inTwo = [
                [north.id, [ENGINE, REPORTS]],
                [south.id, [ENGINE, REPORTS]],
                [null, [SEES, ASKS]],
            ];
            await t.test('who reads the statements of two companies puts these two together', async () => {
                await w.holdsOnly(inTwo);
                strict_1.default.deepEqual(await offered(), [north.id, south.id]);
                const answer = await w.read([north, south], undefined, 'buyer');
                strict_1.default.ok(answer.kind === 'together', JSON.stringify(answer));
                strict_1.default.equal(answer.income.income.together, '86.42');
            });
            await t.test('a company they may not read is not offered, not named, and refuses the whole', async () => {
                strict_1.default.equal(await kind(north, south, east), 'unavailable');
                strict_1.default.equal(await w.asked(ids, 'buyer'), null, 'the database gave figures of a company this person may not read');
                // A company that is not there is refused in the same way.
                strict_1.default.equal(await w.asked([north.id, (0, node_crypto_1.randomUUID)()], 'buyer'), null);
            });
            for (const [name, grants] of [
                ['the engine right alone', [ENGINE]],
                ['steps between companies alone', [ENGINE, STEPS]],
                ['"Read posted books" without the engine right', [REPORTS]],
            ])
                await t.test(`${name}, in one of the two, opens nothing`, async () => {
                    await w.holdsOnly([
                        [north.id, [ENGINE, REPORTS]],
                        [south.id, grants],
                        [null, [SEES, ASKS]],
                    ]);
                    strict_1.default.deepEqual(await offered(), [north.id]);
                    strict_1.default.equal(await kind(north, south), 'unavailable');
                    strict_1.default.equal(await w.asked([north.id, south.id], 'buyer'), null, 'half of the right opened a company');
                });
            await t.test('an archived company is one that is not there', async () => {
                await w.holdsOnly(inTwo);
                strict_1.default.equal(await kind(north, south), 'together');
                const done = await w.world.invoke('legal_entity_archive', {
                    recordId: south.id,
                    expectedRevision: 1,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                strict_1.default.equal(await kind(north, south), 'unavailable');
            });
            await t.test('an older release or policy is refused by the database', async () => {
                await w.holdsOnly([[null, [ENGINE, REPORTS, SEES, ASKS]]]);
                strict_1.default.equal((await w.asked([north.id, east.id], 'buyer'))?.kind, 'together');
                const old = await w.as(async (view) => {
                    const client = await pool.connect();
                    try {
                        await client.query('BEGIN READ ONLY');
                        await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...w.scope, view.principalId]);
                        const ask = async (fence, epoch) => (await client.query("SELECT platform.ledger_companies_together($1::uuid[],$2,$3,$4,'2026-01-01','2026-12-31') AS a", [
                            [north.id, east.id],
                            view.release.releaseId,
                            fence,
                            epoch,
                        ])).rows[0].a;
                        const fence = String(view.pointer.fence);
                        return [
                            await ask(String(Number(fence) + 1), view.entryPolicyVersion),
                            await ask(fence, 'northstar.current-policy/0'),
                        ];
                    }
                    finally {
                        await client.query('ROLLBACK');
                        client.release();
                    }
                }, 'buyer');
                strict_1.default.deepEqual(old, [null, null]);
            });
            await t.test('a right that ends while it is read shows nothing', async () => {
                const runtime = new pg_1.default.Pool({
                    ...c,
                    user: 'north_star_runtime',
                    max: 2,
                });
                let turns = 0;
                // The first connection reads the figures; before the second one
                // asks again, the right has ended.
                const watched = Object.create(runtime);
                watched.connect = (async () => {
                    turns += 1;
                    if (turns === 2)
                        await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = now()
                    WHERE permission_id = $1 AND revoked_at IS NULL`, [REPORTS[0]]);
                    return runtime.connect();
                });
                try {
                    const answer = await w.as((view) => (0, companies_together_js_1.createCompaniesTogetherGateway)({
                        pool: watched,
                        linkedOwed: () => Promise.resolve([]),
                    }).read(view, {
                        companies: [north.id, east.id],
                        from: '2026-01-01',
                        through: '2026-12-31',
                    }), 'buyer');
                    strict_1.default.equal(answer.kind, 'unavailable', 'figures were shown to who had lost the right meanwhile');
                    strict_1.default.equal(turns, 2);
                }
                finally {
                    await runtime.end();
                }
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
