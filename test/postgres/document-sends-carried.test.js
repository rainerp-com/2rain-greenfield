"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-264 (estimate 94 s)
/**
 * MARK-SENT-1, review round 1, over the posted fee note (test cases only):
 * documents taken over from an old system beside ones issued here, the
 * document's own date, and a company without a business calendar. The
 * carry-in is the kernel's (0155), written by hand as in
 * `open-item-carry-in.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const as_saved_js_1 = require("../helpers/as-saved.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const document_send_js_1 = require("../../packages/canonical-model/src/document-send.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const issued_papers_js_1 = require("../helpers/issued-papers.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';
const SENT = ISSUE + document_send_js_1.DOCUMENT_SEND_SUFFIX.sent;
const LIST_SCOPE = `${NS}parameter.custom_fee_note_list_legal_entity_scope`;
const GET_SCOPE = `${NS}parameter.custom_fee_note_get_legal_entity_scope`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const CARRIED = 'Taken over from your old system; sending is not recorded here';
const FACT = { sentOn: '2026-01-10', way: 'post', sentTo: 'Accounts' };
const MARK = (0, engine_press_js_1.placedButton)('markSent', 'custom_fee_note', 'detail');
(0, node_test_1.default)('MARK-SENT-1: documents taken over, the document’s own date, and no calendar', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('document-sends-carried', async ({ connection, pool }) => {
        const tenantSlug = 'document-sends-carried';
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, issued_papers_js_1.issuedPapersApplication)({ posting: true, carryIn: 'originalGross' }, (0, as_saved_js_1.placeButtons)(['custom_fee_note', 'markSent'], ['custom_fee_note', 'takeBackSent'])),
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug,
            port: 0,
        });
        const { runtime } = app;
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const ok = async (local, input) => {
                const result = await world.invoke(local, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const { tenant, environment, release } = (await pool.query('SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [tenantSlug])).rows[0];
            const scope = [tenant, environment];
            const account = (await ok('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
            })).recordId;
            const read = (recordId) => runtime.entry.run(MANAGER, async (view) => {
                const found = await runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}query.custom_fee_note_get`,
                    arguments: { recordId, [GET_SCOPE]: agent_world_js_1.COMPANY },
                });
                return found.records[0];
            });
            const draft = async (name, day) => (await ok('custom_fee_note_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.note)('name')]: name,
                    [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                    [(0, open_item_fixture_js_1.note)('document_date')]: day,
                },
                relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account },
            })).recordId;
            const issued = async (name, day) => {
                const recordId = await draft(name, day);
                const row = await ok('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                        [(0, open_item_fixture_js_1.line)('item')]: 'northstar.ledger:role.revenue',
                        [(0, open_item_fixture_js_1.line)('amount')]: '40',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: recordId },
                });
                await ok(ISSUE, {
                    recordId,
                    expectedRevision: (await read(recordId)).revision,
                    arguments: {
                        total: '40.00',
                        postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, ISSUE, recordId)).postingDigest,
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([row]),
                    },
                });
                return recordId;
            };
            const mark = async (recordId, sentOn) => world
                .invoke(SENT, {
                recordId,
                expectedRevision: (await read(recordId)).revision,
                arguments: { ...FACT, sentOn },
            })
                .then((result) => String(result.outcome), (error) => error.message);
            const page = async (path, form) => (await fetch(app.baseUrl + path, {
                headers: {
                    cookie: MANAGER.headers.cookie,
                    origin: app.baseUrl,
                    'sec-fetch-site': 'same-origin',
                },
                redirect: 'manual',
                ...(form
                    ? { method: 'POST', body: new URLSearchParams(form) }
                    : {}),
            })).text();
            const recordPath = (recordId) => `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_detail`, record: recordId, [GET_SCOPE]: agent_world_js_1.COMPANY }).toString()}`;
            const listPath = (view) => `/?${new URLSearchParams({ surface: `${NS}surface.custom_fee_note_list`, [LIST_SCOPE]: agent_world_js_1.COMPANY, view }).toString()}`;
            const notSent = () => runtime.entry.run(MANAGER, (view) => (0, issued_papers_js_1.papersNotSent)(runtime, view, agent_world_js_1.COMPANY));
            /** The executor's carry-in transaction, by hand (0155). */
            const carry = async (recordId, mode) => {
                const projection = async (family) => (await pool.query("SELECT set_config('north_star.tenant_id',$3,false),set_config('north_star.environment_id',$4,false),north_star_internal.ledger_release_projection($1,$2) AS p", [
                    release,
                    `northstar.compiler:projection-family.${family}`,
                    ...scope,
                ])).rows[0].p;
                const entity = (await projection('storage-target')).entities.find(({ entityId }) => entityId === open_item_fixture_js_1.NOTE);
                const { item } = (await projection('operation-catalog')).operations.find(({ operationId }) => operationId === open_item_fixture_js_1.CARRY_IN_NOTE).openItem;
                const column = (fieldId) => (0, pg_1.escapeIdentifier)(entity.columns.find(({ canonicalFieldId }) => canonicalFieldId === fieldId).physicalName);
                const facts = mode === 'create'
                    ? `,${column(item.stateFieldId)}='${item.states.open}',${column(item.numberFieldId)}='OLD-1',${[item.totalFieldId, item.subtotalFieldId, item.balanceFieldId].map((id) => `${column(id)}=40`).join()},${column(item.appliedFieldId)}=0`
                    : '';
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    const principal = (0, node_crypto_1.randomUUID)();
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...scope, principal]);
                    const { revision } = (await client.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)(entity.physicalTableName)} SET revision=revision+1${facts}
                    WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 RETURNING revision::text`, [...scope, recordId])).rows[0];
                    const grant = (0, node_crypto_1.randomUUID)();
                    await client.query(`INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,
                     human_id,release_id,fence,operation_id,request_key,input,channel)
                   VALUES ($1,$2,$3,'northstar.openitem:capability.open_item_carry_in',$4,$4,$5,1,$6,gen_random_uuid(),$7,'UI')`, [
                        ...scope,
                        grant,
                        principal,
                        release,
                        open_item_fixture_js_1.CARRY_IN_NOTE,
                        JSON.stringify({
                            recordId,
                            expectedRevision: Number(revision) - 1,
                            arguments: { mode, outstanding: '40.00' },
                        }),
                    ]);
                    await client.query('UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=gen_random_uuid(),consumed_xact=pg_current_xact_id() WHERE grant_id=$1', [grant]);
                    await client.query('SELECT platform.open_item_carry_in($1,$2,$3,$4)', [grant, release, open_item_fixture_js_1.CARRY_IN_NOTE, recordId]);
                    await client.query('COMMIT');
                }
                catch (error) {
                    await client.query('ROLLBACK').catch(() => undefined);
                    throw error;
                }
                finally {
                    client.release();
                }
            };
            // Three documents of one company: issued here before the books
            // started and later adopted, issued here, and taken over.
            const adopted = await issued('Adopted', '2025-12-01');
            const ordinary = await issued('Ordinary', '2026-01-05');
            const carried = await draft('Carried', '2025-11-20');
            // The receipt row is the gateway's; this carry-in has none.
            await pool.query('ALTER TABLE platform.open_item_approval_grants DISABLE TRIGGER open_item_approval_grants_receipt');
            await pool.query(`INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2026-01-15')
               ON CONFLICT (tenant_id,environment_id,company_id) DO UPDATE SET books_start='2026-01-15'`, [...scope, agent_world_js_1.COMPANY]);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [...scope, agent_world_js_1.COMPANY]);
            for (const [code, kind] of [
                ['1100', 'receivable'],
                ['3900', 'opening_balance'],
                ['4000', 'revenue'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, agent_world_js_1.COMPANY, code, `northstar.ledger:role.${kind}`]);
            await carry(carried, 'create');
            await carry(adopted, 'adopt');
            await t.test('a document taken over is not waiting; one adopted and one issued here are', async () => {
                const waiting = await notSent();
                strict_1.default.equal(waiting.length, 2, 'a document taken over from the old system counts as not sent');
                strict_1.default.ok((await page(listPath(issued_papers_js_1.NOTES_WITH_SENDING))).includes(CARRIED));
                for (const [id, waits] of [
                    [adopted, true],
                    [ordinary, true],
                    [carried, false],
                ]) {
                    strict_1.default.equal(waiting.includes(id), waits, id);
                    const own = await page(recordPath(id));
                    strict_1.default.equal(own.includes('Not sent yet.'), waits);
                    strict_1.default.equal(own.includes(CARRIED), !waits);
                    strict_1.default.ok(own.includes(MARK));
                }
            });
            await t.test('the day it was sent is not before the document’s own date', async () => {
                strict_1.default.match(await mark(ordinary, '2026-01-04'), /openItem\.sendBeforeDocument/u, 'a document was recorded as sent before its own date');
                const { html: refused } = await (0, engine_press_js_1.engineHttp)(app.baseUrl, MANAGER.headers).review(recordPath(ordinary), MARK, {
                    sentOn: '2026-01-04',
                    way: 'post',
                    sentTo: 'Accounts',
                });
                strict_1.default.match(refused, /cannot be before the document’s own date/u);
                strict_1.default.equal(await mark(ordinary, '2026-01-05'), 'succeeded');
            });
            await t.test('a document taken over can still be marked by hand', async () => {
                strict_1.default.equal(await mark(carried, FACT.sentOn), 'succeeded');
                const own = await page(recordPath(carried));
                strict_1.default.match(own, /Sent on 2026-01-10, by post, to Accounts\./u);
                strict_1.default.ok(!own.includes(CARRIED));
                strict_1.default.deepEqual(await notSent(), [adopted]);
            });
            await t.test('without a business calendar no day is offered as the company’s', async () => {
                const asked = async () => (await (0, engine_press_js_1.engineHttp)(app.baseUrl, MANAGER.headers).open(recordPath(adopted), MARK)).html;
                strict_1.default.match(await asked(), /name="ask:sentOn" required value="\d{4}-\d{2}-\d{2}"/u);
                // Test only: no released path removes a calendar.
                await pool.query('ALTER TABLE platform.business_calendars DISABLE TRIGGER USER');
                await pool.query(`UPDATE platform.business_calendars SET environment_id=$2,company_id=gen_random_uuid() WHERE tenant_id=$1 AND company_id IS NULL`, scope);
                const own = await asked();
                strict_1.default.match(own, /name="ask:sentOn" required value=""/u);
                strict_1.default.match(own, /By UTC it is \d{4}-\d{2}-\d{2} now/u);
                strict_1.default.equal(await mark(adopted, '2026-01-10'), 'succeeded');
                strict_1.default.match(await page(recordPath(adopted)), /on \d{4}-\d{2}-\d{2} \(UTC\)\./u);
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
