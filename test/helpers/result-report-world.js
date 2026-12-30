"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cents = exports.PERIOD = exports.STATEMENT = void 0;
exports.reportOf = reportOf;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const record_inquiry_js_1 = require("../../packages/runtime/src/record-inquiry.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
/** SHOP-RESULT-1B: the income statement of a marks world, read as a person. */
const NS = 'northstar.app:';
const LOCAL = 'bookkeeping_income_statement';
exports.STATEMENT = `${NS}query.${LOCAL}`;
exports.PERIOD = { from: '2025-01-01', asOf: '2025-12-31' };
/** A money cell as whole cents. */
const cents = (cell) => Number(cell.replace('.', ''));
exports.cents = cents;
async function reportOf(w) {
    const [tenant, environment] = w.scope;
    const role = (0, node_crypto_1.randomUUID)();
    await w.pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'reads-books')", [tenant, environment, role]);
    await w.pool.query("INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')", [tenant, environment, role]);
    await w.pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)', [tenant, environment, w.principal, role]);
    const report = async (owner, ask, actor = 'manager') => w.app.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, async (view) => {
        const result = await w.app.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: exports.STATEMENT,
            arguments: {
                recordId: owner,
                [`${NS}parameter.${LOCAL}_legal_entity_scope`]: owner,
                inquiry: ask,
            },
        });
        return result.outcome === 'exact'
            ? record_inquiry_js_1.RecordInquirySchema.parse(result.records[0].values[`${NS}metric.${LOCAL}`])
            : null;
    });
    /** Each account and each bottom line, by column. */
    const byShop = async (owner, ask = exports.PERIOD) => {
        const found = await report(owner, { ...ask, by: 'shop' });
        strict_1.default.ok(found, 'the report by shop was hidden');
        const [table] = found.tables;
        const names = table.columns.slice(4);
        return {
            found,
            table: table,
            names,
            line: (label) => {
                const row = table.rows.find((r) => [`${r.cells[1]} ${r.cells[3]}`.trim(), r.cells[2]].includes(label));
                strict_1.default.ok(row, `there is no line ${label}`);
                return Object.fromEntries(names.flatMap((name, i) => row.cells[4 + i] ? [[name, row.cells[4 + i]]] : []));
            },
        };
    };
    /**
     * The promise of the report: the whole is the income statement to the cent,
     * account by account, and every row adds up to it.
     */
    const agrees = async (owner, after, ask = exports.PERIOD) => {
        const statement = (await report(owner, ask));
        const { found, table } = await byShop(owner, ask);
        const now = statement.tables[0].rows.map(({ cells }) => [
            cells[2],
            cells[4],
        ]).filter(([, amount]) => amount !== '0.00');
        const accounts = table.rows.filter(({ cells }) => cells[2] !== '');
        strict_1.default.deepEqual(accounts
            .map(({ cells }) => [cells[2], cells.at(-1)])
            .filter(([, amount]) => amount !== '0.00'), now, `the whole is not the income statement ${after}`);
        for (const { cells } of accounts)
            strict_1.default.equal(cells.slice(4, -1).reduce((sum, cell) => sum + (0, exports.cents)(cell), 0), (0, exports.cents)(cells.at(-1)), `a row does not add up ${after}`);
        strict_1.default.equal(table.rows.at(-1)?.cells.at(-1), statement.tables[1].rows.at(-1)?.cells[2], `the result is not the income statement's ${after}`);
        return found;
    };
    /** Every amount that opens something opens lines that add up to it. */
    const opens = async (owner, found) => {
        let opened = 0;
        for (const { cells, drills = [] } of found.tables[0].rows)
            for (const { column, queryId, parameters } of drills) {
                if (queryId !== exports.STATEMENT)
                    continue;
                let page = await report(owner, parameters);
                strict_1.default.ok(page, 'an amount opens nothing');
                const rows = [...page.tables[0].rows];
                while (page.next) {
                    page = (await report(owner, { ...parameters, cursor: page.next }));
                    rows.push(...page.tables[0].rows);
                }
                const net = rows.reduce((sum, { cells: c }) => sum + (0, exports.cents)(c[5]) - (0, exports.cents)(c[6]), 0);
                strict_1.default.equal(/income$/iu.test(cells[1]) ? 0 - net : net, (0, exports.cents)(cells[column]), `the entries behind ${found.tables[0].columns[column]} are not its amount`);
                opened += 1;
            }
        return opened;
    };
    const accountOf = async (owner, code, kind, 
    /** The same ID as in another company: then only the company tells them apart. */
    id = (0, node_crypto_1.randomUUID)()) => {
        const { rows } = await w.pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
         VALUES ($1,$2,$3,$7,$4,$5,true,$6) RETURNING account_id AS id`, [
            tenant,
            environment,
            owner,
            code,
            `northstar.ledger:role.${kind}`,
            kind,
            id,
        ]);
        return rows[0].id;
    };
    /** The database's own answer to this person, before any page looks at it. */
    const direct = async (owner) => {
        const [answer] = await w.trusted([
            ["SELECT set_config('north_star.principal_id',$1,true)", [w.principal]],
            [
                `SELECT platform.ledger_result_page($3,p.release_id,p.fence,'northstar.current-policy/'||coalesce(
             (SELECT policy_version::text FROM platform.current_policy_epochs e WHERE (e.tenant_id,e.environment_id)=($1,$2)),'0'),
             'shop','2025-12-31','2025-01-01',NULL) AS page
           FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
                [tenant, environment, owner],
            ],
        ]);
        return answer.page?.kind ?? null;
    };
    let revision = 0;
    /**
     * The one writer, called with the provenance that the bank (0199) and a
     * delivery of goods (0202) give it: neither can name a shop yet.
     */
    const book = async (owner, door, debit, credit, amount, day = '2025-03-05') => {
        revision += 1;
        const [released] = await w.trusted([
            [
                'SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
                w.scope,
            ],
        ]);
        const legs = [
            [debit, 'D'],
            [credit, 'C'],
        ].map(([id, side]) => ({ accountId: id, side, amount }));
        const bank = door === 'bank.fee';
        const { rows } = await w.pool.query('SELECT account_id AS id,kind_role_id AS role FROM platform.ledger_accounts WHERE company_id=$1', [owner]);
        await w.trusted([
            [
                "SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,'CAD',$5,$6,NULL)",
                [
                    released.id,
                    owner,
                    bank ? 'manual' : 'posting',
                    JSON.stringify(bank ? { civil: day } : { instant: `${day}T18:00:00.000000Z` }),
                    JSON.stringify(bank
                        ? legs
                        : legs.map((leg) => ({
                            ...leg,
                            roleId: rows.find(({ id }) => id === leg.accountId).role,
                        }))),
                    JSON.stringify(bank
                        ? {
                            operationReceiptId: (0, node_crypto_1.randomUUID)(),
                            entryOrdinal: 1,
                            reasonCode: door,
                        }
                        : {
                            sourceTypeId: 'northstar.stock:transaction',
                            recordId: (0, node_crypto_1.randomUUID)(),
                            sourceHeaderRevision: revision,
                            sourceLineSetVersion: 1,
                            ruleId: 'stockAccounting/v1',
                            ruleVersion: 1,
                            reasonCode: door,
                        }),
                ],
            ],
        ]);
    };
    return { report, byShop, agrees, opens, accountOf, book, direct };
}
