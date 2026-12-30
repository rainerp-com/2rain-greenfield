"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-343 (estimate 338 s)
/**
 * LEDGER-ENTRIES-2: the undo of two journal entries beside whoever holds one of
 * its rows. Each lock class on its own; what the tripwire accepts and refuses;
 * and real presses beside it: a payment, a credit, Issue, a slip, a transfer.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const issue_locks_js_1 = require("../../packages/postgres-provider/src/issue-locks.js");
const stock_serializer_js_1 = require("../../packages/postgres-provider/src/stock-serializer.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const mirror_undo_world_js_1 = require("../helpers/mirror-undo-world.js");
(0, node_test_1.default)('the undo of two entries beside others', async (t) => {
    const s = await (0, mirror_undo_world_js_1.mirrorUndoWorld)('mirror-undo-locks');
    const { admin, company } = s;
    const { tenantId, environmentId } = (await admin.query('SELECT tenant_id::text AS "tenantId", environment_id::text AS "environmentId" FROM platform.active_release_pointers WHERE tenant_id=$1', [s.tenant])).rows[0];
    const scope = { tenantId, environmentId };
    const ready = async (label) => s.prepare(label, await s.sell(label));
    /** Somebody else at the database, in the company's own environment. */
    const other = async () => {
        const client = await admin.connect();
        await client.query('BEGIN');
        await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)", [tenantId, environmentId]);
        return client;
    };
    /** Whether somebody comes to wait for a lock this one holds. */
    const waitedFor = async (holder, tries = 400) => {
        const { rows } = await holder.query('SELECT pg_backend_pid() AS pid');
        for (let at = 0; at < tries; at += 1) {
            if (await s.count('SELECT count(*) AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [rows[0].pid]))
                return true;
            await new Promise((next) => setTimeout(next, 25));
        }
        return false;
    };
    const key = (client, text) => client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        text,
    ]);
    const books = (client, mode = 'SHARE') => client.query(`SELECT 1 FROM platform.ledger_companies WHERE company_id=$1 FOR ${mode}`, [company]);
    const row = async (client, from, args, mode = 'UPDATE') => {
        const { rowCount } = await client.query(`SELECT 1 FROM ${from} FOR ${mode}`, [...args]);
        strict_1.default.ok(rowCount, `nothing to hold: ${from}`);
    };
    const entry = async (undo) => (await admin.query("SELECT entry_id::text AS id FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='openItem.issue'", [undo.invoice])).rows[0].id;
    const ended = () => s.count('SELECT deadlocks AS n FROM pg_stat_database WHERE datname=current_database()');
    // ---- asked for, never waited for
    const asked = [
        {
            what: 'the customer’s key',
            holds: (client) => key(client, (0, issue_locks_js_1.counterpartyLockText)(scope, company, s.client)),
        },
        {
            what: 'the invoice',
            holds: (client, undo) => row(client, `${s.table(`${agent_world_js_1.NS}:entity.custom_invoice`)} WHERE record_id=$1`, [undo.invoice]),
        },
        {
            what: 'the lines the invoice was supplied with, as Void by hand holds them before the customer’s key',
            holds: (client, undo) => row(client, 'platform.open_item_supplied_lines WHERE item_id=$1', [
                undo.invoice,
            ]),
        },
        {
            what: 'the months over which the invoice is recognized',
            holds: async (client, undo) => {
                const seed = await admin.connect();
                try {
                    await seed.query('SET session_replication_role = replica');
                    await seed.query(`INSERT INTO platform.ledger_recognition_schedule
             SELECT (jsonb_populate_record(NULL::platform.ledger_recognition_schedule, jsonb_build_object(
               'tenant_id',tenant_id,'environment_id',environment_id,'company_id',company_id,'schedule_id',gen_random_uuid(),
               'entity_id',source_type_id,'record_id',record_id,'line_id',gen_random_uuid(),'role_id','northstar.ledger:role.revenue',
               'currency_code','CAD','issue_entry_id',entry_id,'deferred_account_id',gen_random_uuid(),'period_index',1,'period_count',1,
               'period_month',date_trunc('month',accounting_date)::date,'accounting_date',accounting_date,'amount_minor',1,
               'line_total_minor',1,'invoice_net_minor',1,'counterparty_id',gen_random_uuid(),'recorded_at',now(),'created_at',now()))).*
              FROM platform.ledger_entries WHERE entry_id=$1`, [await entry(undo)]);
                }
                finally {
                    await seed.query('RESET session_replication_role');
                    seed.release();
                }
                await row(client, 'platform.ledger_recognition_schedule WHERE record_id=$1', [undo.invoice]);
            },
        },
        {
            what: 'the place the unit goes back to',
            holds: (client) => row(client, `${s.table(`${agent_world_js_1.NS}:entity.location`)} WHERE record_id=$1`, [
                s.van,
            ]),
        },
        {
            what: 'the stock of the unit in its place',
            holds: (client) => (0, stock_serializer_js_1.acquireStockIdentityLocks)(client, [
                {
                    ...scope,
                    legalEntityId: company,
                    itemId: s.unit,
                    locationId: s.van,
                },
            ]),
        },
    ];
    for (const [at, { what, holds }] of asked.entries())
        await t.test(`K1.${String(at + 1)}: the caller did not lock ${what}, and somebody has it: “try again” at once, nothing is undone`, async () => {
            const undo = await ready(`K1-${String(at)}`);
            const held = await s.journal();
            const holder = await other();
            try {
                await holds(holder, undo);
                const said = await Promise.race([
                    s.undoBoth(undo, { locks: () => Promise.resolve() }),
                    waitedFor(holder).then((waited) => (waited ? 'it waits' : 'never')),
                ]);
                strict_1.default.match(said, /^55P03 /u, what);
            }
            finally {
                await holder.query('ROLLBACK');
                holder.release();
            }
            strict_1.default.deepEqual(await s.journal(), held);
        });
    // ---- waited for, before the books
    const waited = [
        {
            what: 'Issue by hand, which has the number series',
            holds: async (client) => {
                const { rows } = await admin.query("SELECT DISTINCT sequence_id AS id FROM platform.open_item_issued_numbers WHERE number LIKE 'FN-%'");
                strict_1.default.equal(rows.length, 1);
                await key(client, (0, issue_locks_js_1.numberLockText)(scope, company, rows[0].id));
            },
        },
        {
            what: 'another undo, which has the original entry',
            holds: async (client, undo) => row(client, 'platform.ledger_entries WHERE entry_id=$1', [
                await entry(undo),
            ]),
        },
        {
            what: 'freight or a slip, which has the unit’s own row',
            holds: (client) => row(client, `${s.table(`${agent_world_js_1.NS}:entity.item`)} WHERE record_id=$1`, [s.unit], 'NO KEY UPDATE'),
        },
        {
            what: 'a slip of another part, which has the stock period',
            holds: (client) => row(client, `${s.table(`${agent_world_js_1.NS}:entity.inventory_period_lock`)} WHERE legal_entity_id=$1`, [company], 'NO KEY UPDATE'),
        },
        {
            what: 'Close, which has the books',
            holds: (client) => books(client, 'UPDATE'),
            mode: 'UPDATE',
        },
    ];
    for (const [at, { what, holds, mode }] of waited.entries())
        await t.test(`K2.${String(at + 1)}: beside ${what}: he goes on to the books, then both entries are mirrored`, async () => {
            const undo = await ready(`K2-${String(at)}`);
            const [held, stopped] = [(await s.journal()).length, await ended()];
            const single = await other();
            let press;
            try {
                await holds(single, undo);
                press = s.undoBoth(undo);
                strict_1.default.ok(await waitedFor(single, 120), `the undo never waited for ${what}`);
                await books(single, mode);
                await single.query('COMMIT');
                strict_1.default.equal(await press, 'done');
            }
            finally {
                await single.query('ROLLBACK');
                single.release();
                await press;
            }
            strict_1.default.equal((await s.journal()).length, held + 2);
            strict_1.default.equal(await ended(), stopped);
        });
    await t.test('K3: once it has its plan the undo waits for nobody, whatever row another person can still take', async () => {
        const undo = await ready('K3');
        const [last, rest] = [await other(), await other()];
        try {
            await books(last);
            const press = s.undoBoth(undo);
            strict_1.default.ok(await waitedFor(last));
            const { rows } = await rest.query(`SELECT format('%I.%I',n.nspname,c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE c.relkind='r' AND (n.nspname='north_star_module' OR (n.nspname='platform' AND c.relname IN
              ('ledger_entries','ledger_lines','ledger_recognition_schedule','open_item_supplied_lines','open_item_post_dispositions',
               'open_item_issued_numbers','stock_accounting_outcomes'))) ORDER BY 1`);
            // Whoever writes these has the stock key of the item and place first; so has
            // every other put-back of this slip, which locks the movement it returns.
            const behindTheKey = [
                'posted_stock_balance',
                'reservation_balance',
            ].map((local) => s.table(`${agent_world_js_1.NS}:entity.${local}`).replaceAll('"', ''));
            let taken = 0;
            for (const { name } of rows)
                if (!behindTheKey.includes(name))
                    taken +=
                        (await rest.query(`SELECT 1 FROM ${name} FOR NO KEY UPDATE SKIP LOCKED`)).rowCount ?? 0;
            strict_1.default.ok(taken > 50, `only ${String(taken)} rows to take`);
            await last.query('COMMIT');
            strict_1.default.equal(await Promise.race([
                press,
                waitedFor(rest).then(async (waits) => waits
                    ? `it waits: ${(await admin.query('SELECT query FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0')).rows
                        .map(({ query }) => query)
                        .join(' | ')}`
                    : 'never'),
            ]), 'done');
        }
        finally {
            await last.query('ROLLBACK');
            await rest.query('ROLLBACK');
            last.release();
            rest.release();
        }
    });
    await t.test('K4: the books are not free for four seconds: “try again”, nothing is undone, and later it can be pressed again', async () => {
        const undo = await ready('K4');
        const held = await s.journal();
        const closing = await other();
        try {
            await books(closing, 'UPDATE');
            strict_1.default.match(await s.undoBoth(undo), /^55P03 /u);
        }
        finally {
            await closing.query('ROLLBACK');
            closing.release();
        }
        strict_1.default.deepEqual(await s.journal(), held);
        strict_1.default.equal(await s.undoBoth(undo), 'done');
    });
    await t.test('K5: the plan accepts the undos it names and nothing else: another invoice, a new invoice, another kind, one undone already, a second or a late plan', async () => {
        const [mine, his, gone] = [
            await ready('K5a'),
            await ready('K5b'),
            await ready('K5c'),
        ];
        strict_1.default.equal(await s.undoBoth(gone), 'done');
        const credited = await s.credit(his.invoice, '10');
        strict_1.default.equal(await credited.issue(), 'done');
        const back = (await admin.query("SELECT record_id::text AS id FROM platform.ledger_entries WHERE reason_code='stock.shipmentMirror' LIMIT 1")).rows[0].id;
        const releaseId = (await admin.query('SELECT release_id::text AS id FROM platform.active_release_pointers WHERE tenant_id=$1', [s.tenant])).rows[0].id;
        const client = await other();
        const plan = (invoices, slips, at = company) => client.query('SELECT * FROM platform.ledger_plan_mirrors($1,$2,$3,$4)', [releaseId, at, invoices, slips]);
        const planned = async (reasonCode, recordId, original, kind = 'posting') => (await client.query("SELECT north_star_internal.ledger_entry_planned($1,$2,'[]',$3,$4) AS planned", [
            company,
            kind,
            JSON.stringify({
                reasonCode,
                recordId,
                sourceTypeId: reasonCode.startsWith('stock')
                    ? 'northstar.stock:transaction'
                    : `${agent_world_js_1.NS}:entity.custom_invoice`,
            }),
            original,
        ])).rows[0].planned;
        const refused = async (words, what, work) => {
            await strict_1.default.rejects(work(), words, what);
            await client.query('ROLLBACK TO SAVEPOINT plan');
        };
        const one = /^error: ledger\.oneEntryPerTransaction$/u;
        try {
            await client.query('SAVEPOINT plan');
            strict_1.default.equal(await planned('openItem.void', mine.invoice, await entry(mine)), null, 'no plan is no answer: the guard of one entry');
            await plan([mine.invoice], []);
            strict_1.default.equal(await planned('openItem.void', mine.invoice, await entry(mine)), null, 'one entry has no plan');
            await plan([mine.invoice], [mine.transaction]);
            strict_1.default.equal(await planned('openItem.void', mine.invoice, await entry(mine)), true);
            for (const [what, ...asks] of [
                ['another invoice', 'openItem.void', his.invoice, await entry(his)],
                [
                    'another record under this entry',
                    'openItem.void',
                    his.invoice,
                    await entry(mine),
                ],
                [
                    'this record, another entry',
                    'openItem.void',
                    mine.invoice,
                    await entry(his),
                ],
                ['a new invoice', 'openItem.issue', his.invoice, null],
                ['a new slip', 'stock.shipment', his.transaction, null],
                [
                    'a put-back of the invoice’s entry',
                    'stock.shipmentMirror',
                    back,
                    await entry(mine),
                ],
                [
                    'a carry-in',
                    'openItem.carryInVoid',
                    mine.invoice,
                    await entry(mine),
                ],
                [
                    'a scheduled reversal',
                    'openItem.void',
                    mine.invoice,
                    await entry(mine),
                    'reversal',
                ],
            ])
                strict_1.default.equal(await planned(...asks), false, what);
            // The slip's own entry, but goods of another slip came back.
            const slipEntry = (await admin.query("SELECT entry_id::text AS id FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='stock.shipment'", [mine.transaction])).rows[0].id;
            strict_1.default.equal(await planned('stock.shipmentMirror', back, slipEntry), false, 'the goods of another slip');
            await plan([mine.invoice], [mine.transaction]);
            await refused(one, 'a wider plan', () => plan([mine.invoice, his.invoice], [mine.transaction]));
            await refused(one, 'undos after a plan of new entries', async () => {
                await client.query("SELECT platform.ledger_plan_entries($1,$2,0,'{}',2,'{x}')", [releaseId, company]);
                await plan([mine.invoice], [mine.transaction]);
            });
            await refused(one, 'new entries after a plan of undos', async () => {
                await plan([mine.invoice], [mine.transaction]);
                await client.query("SELECT platform.ledger_plan_entries($1,$2,0,'{}',2,'{x}')", [releaseId, company]);
            });
            await refused(one, 'after an entry', async () => {
                await client.query("SELECT set_config('north_star.ledger_entry_written','yes',true)");
                await plan([mine.invoice], [mine.transaction]);
            });
            await refused(one, 'after an entry whose marker was cleared', async () => {
                await client.query('ROLLBACK');
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)", [tenantId, environmentId]);
                await client.query('UPDATE platform.ledger_entry_counters SET last_number=last_number WHERE company_id=$1', [company]);
                await client.query('SAVEPOINT plan');
                await plan([mine.invoice], [mine.transaction]);
            });
            await client.query('ROLLBACK');
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)", [tenantId, environmentId]);
            await client.query('SAVEPOINT plan');
            await refused(one, 'a credit note', () => plan([credited.id, mine.invoice], []));
            // Fixture rows: a supplier's bill has the same reason and a payable.
            await client.query('SET LOCAL session_replication_role = replica');
            const bill = (0, node_crypto_1.randomUUID)();
            await client.query(`WITH made AS (INSERT INTO platform.ledger_lines
             SELECT (jsonb_populate_record(l, jsonb_build_object('entry_id',$2::uuid,'role_id',
               CASE l.side WHEN 'C' THEN 'northstar.ledger:role.payable' ELSE l.role_id END))).* FROM platform.ledger_lines l WHERE l.entry_id=$1)
           INSERT INTO platform.open_item_post_dispositions SELECT (jsonb_populate_record(d, jsonb_build_object(
             'record_id',$2::uuid,'entry_id',$2::uuid,'grant_id',$2::uuid))).* FROM platform.open_item_post_dispositions d WHERE d.entry_id=$1`, [await entry(mine), bill]);
            await client.query('SET LOCAL session_replication_role = origin');
            await client.query('SAVEPOINT plan');
            await refused(one, 'a supplier’s bill', () => plan([bill, mine.invoice], []));
            await refused(one, 'a put-back of a put-back', () => plan([mine.invoice], [back]));
            await refused(one, 'an invoice nobody issued', () => plan([mine.invoice, (0, node_crypto_1.randomUUID)()], []));
            await refused(/ledger\.planOneCompany/u, 'another company', () => plan([mine.invoice], [mine.transaction], (0, node_crypto_1.randomUUID)()));
            // One that was undone already is no reason to speak: no plan for it.
            await plan([gone.invoice], [gone.transaction]);
            strict_1.default.equal(await planned('openItem.void', gone.invoice, await entry(gone)), null);
            // Fixture row: a void of the named invoice is stored after the plan.
            await plan([mine.invoice], [mine.transaction]);
            strict_1.default.equal(await planned('openItem.void', mine.invoice, await entry(mine)), true);
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(`INSERT INTO platform.ledger_entries SELECT (jsonb_populate_record(x, jsonb_build_object('entry_id',gen_random_uuid(),
             'entry_number',x.entry_number+1000000,'source_header_revision',x.source_header_revision+1,'reason_code','openItem.void'))).* FROM platform.ledger_entries x WHERE x.entry_id=$1`, [await entry(mine)]);
            strict_1.default.equal(await planned('openItem.void', mine.invoice, await entry(mine)), false, 'an entry is mirrored twice');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    });
    await t.test('K6: what the plan holds until the end, and how firmly: nobody can post beside it, and who only reads the place can go on', async () => {
        const undo = await ready('K6');
        const releaseId = (await admin.query('SELECT release_id::text AS id FROM platform.active_release_pointers WHERE tenant_id=$1', [s.tenant])).rows[0].id;
        const [client, asks] = [await other(), await other()];
        const free = async (from, args, mode = 'SHARE') => (await asks.query(`SELECT 1 FROM ${from} FOR ${mode} SKIP LOCKED`, [
            ...args,
        ])).rowCount;
        const keyFree = async (text) => (await asks.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS free', [text])).rows[0].free;
        const { rows: series } = await admin.query('SELECT sequence_id AS id FROM platform.open_item_issued_numbers WHERE record_id=$1', [undo.invoice]);
        const place = `${s.table(`${agent_world_js_1.NS}:entity.location`)} WHERE record_id=$1`;
        try {
            const { rows } = await client.query('SELECT item_id::text AS item, location_id::text AS place FROM platform.ledger_plan_mirrors($1,$2,$3,$4)', [releaseId, company, [undo.invoice], [undo.transaction]]);
            strict_1.default.deepEqual(rows, [{ item: s.unit, place: s.van }]);
            for (const [what, from, args] of [
                [
                    'the invoice',
                    `${s.table(`${agent_world_js_1.NS}:entity.custom_invoice`)} WHERE record_id=$1`,
                    [undo.invoice],
                ],
                [
                    'the original entry',
                    'platform.ledger_entries WHERE entry_id=$1',
                    [await entry(undo)],
                ],
                [
                    'the item',
                    `${s.table(`${agent_world_js_1.NS}:entity.item`)} WHERE record_id=$1`,
                    [s.unit],
                ],
                [
                    'the stock period',
                    `${s.table(`${agent_world_js_1.NS}:entity.inventory_period_lock`)} WHERE legal_entity_id=$1`,
                    [company],
                ],
                [
                    'the books',
                    'platform.ledger_companies WHERE company_id=$1',
                    [company],
                ],
            ])
                strict_1.default.equal(await free(from, args), 0, `${what} can be shared`);
            strict_1.default.equal(await free(place, [s.van], 'NO KEY UPDATE'), 0);
            strict_1.default.equal(await free(place, [s.van]), 1, 'the place is held alone');
            strict_1.default.equal(await keyFree((0, issue_locks_js_1.counterpartyLockText)(scope, company, s.client)), false, 'the customer’s key is free');
            strict_1.default.equal(await keyFree((0, issue_locks_js_1.numberLockText)(scope, company, series[0].id)), false, 'the number series is free');
            // The part was merged into another one since: that one takes the goods,
            // so its row and its stock key are of the plan too.
            await client.query('ROLLBACK');
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)", [tenantId, environmentId]);
            await client.query(`CREATE OR REPLACE FUNCTION north_star_internal.inventory_merged_into(t uuid,e uuid,plan jsonb,entity text,record uuid) RETURNS uuid
             LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${s.item}'::uuid $$`);
            const merged = await client.query('SELECT item_id::text AS item FROM platform.ledger_plan_mirrors($1,$2,$3,$4) ORDER BY 1', [releaseId, company, [undo.invoice], [undo.transaction]]);
            strict_1.default.deepEqual(merged.rows.map(({ item }) => item), [s.unit, s.item].sort(), 'the part that stays is not in the plan');
            strict_1.default.equal(await free(`${s.table(`${agent_world_js_1.NS}:entity.item`)} WHERE record_id=$1`, [
                s.item,
            ]), 0);
        }
        finally {
            await client.query('ROLLBACK');
            await asks.query('ROLLBACK');
            client.release();
            asks.release();
        }
        strict_1.default.equal(await s.undoBoth(undo), 'done');
    });
    // ---- real presses at the same moment
    const beside = [
        {
            who: 'a payment used on this invoice',
            writes: 0,
            same: true,
            ready: async (undo) => (await s.payment(undo.invoice, '11300')).use,
        },
        {
            who: 'a credit note of this invoice',
            writes: 1,
            same: true,
            ready: async (undo) => (await s.credit(undo.invoice, '11300')).issue,
        },
        {
            who: 'Void of this invoice by hand',
            writes: 1,
            same: true,
            ready: (undo) => Promise.resolve(() => s.byHand.void(undo.invoice)),
        },
        {
            // Its Void takes the records it credited before the customer's key.
            who: 'Void of a credit note of this invoice',
            writes: 1,
            same: true,
            ready: async (undo) => {
                const { id, issue } = await s.credit(undo.invoice, '100');
                strict_1.default.equal(await issue(), 'done');
                return () => s
                    .press('credit', 'action_void', id, { arguments: {} })
                    .then(() => 'done');
            },
        },
        {
            who: 'Issue of another invoice',
            writes: 1,
            ready: async (_, label) => s.draftByHand(`${label}i`, await s.open(`${label}i`)),
        },
        {
            who: 'a slip by hand of the same unit type',
            writes: 1,
            goods: 'slip',
            ready: async (_, label) => {
                const id = await s.open(`${label}s`);
                return () => s.takeByHand(id).then(() => 'done');
            },
        },
        {
            who: 'a transfer of the same unit type',
            writes: 0,
            goods: 'transfer',
            ready: () => s.transfer(),
        },
    ];
    for (const [at, { who, writes, same, goods, ready: arrange },] of beside.entries())
        for (const first of ['he', 'the undo'])
            await t.test(`R${String(at + 1)}: beside ${who}, ${first} first: ${same || goods ? 'who comes too late is refused in words' : 'both are done'}, nothing half done, and the database ended nobody`, async () => {
                const label = `R${String(at)}${first === 'he' ? 'a' : 'b'}`;
                const undo = await ready(label);
                const go = await arrange(undo, label);
                const [held, stopped] = [(await s.journal()).length, await ended()];
                const gate = await other();
                let both = [];
                const pressed = {
                    he: () => go().catch((error) => String(error)),
                    'the undo': () => s.undoBoth(undo),
                };
                const second = first === 'he' ? 'the undo' : 'he';
                try {
                    await books(gate, 'UPDATE');
                    both = [pressed[first]()];
                    await waitedFor(gate, 60);
                    both.push(pressed[second]());
                    await new Promise((next) => setTimeout(next, 700));
                }
                finally {
                    await gate.query('ROLLBACK');
                    gate.release();
                }
                const said = await Promise.all(both);
                const [his, undone] = first === 'he' ? said : said.reverse();
                t.diagnostic(`${who}, ${first} first: ${String(his)} | ${String(undone)}`);
                const done = [his, undone].map((one) => one === 'done');
                if (who.startsWith('Void of a credit'))
                    // Voided first, the credit is no longer in the way.
                    strict_1.default.equal(done[0], true);
                else if (same || goods === 'slip')
                    strict_1.default.deepEqual([...done].sort(), [false, true]);
                else
                    strict_1.default.deepEqual(done, [true, !goods || first === 'the undo']);
                strict_1.default.equal((await s.journal()).length, held + (done[0] ? writes : 0) + (done[1] ? 2 : 0));
                strict_1.default.equal(await ended(), stopped);
                if (!goods || done[1])
                    return;
                await s.dateBack(undo.back, 0);
                strict_1.default.equal(await s.undoBoth(await s.reviewAgain(undo)), 'done');
            });
});
