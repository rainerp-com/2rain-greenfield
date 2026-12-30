"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-635 (estimate 95 s)
/**
 * ROLE-SHARED-1, tick A: a role of one company adds a customer or supplier and
 * corrects the plain fields of one that no other company uses. Everything else
 * on a shared record stays the owner's.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const role_choices_js_1 = require("../../packages/canonical-model/src/role-choices.js");
const role_shared_world_js_1 = require("../helpers/role-shared-world.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const DENIED = 'SEMANTIC_OPERATION_POLICY_DENIED';
const RIGHTS = [
    'legal_entity_read',
    // Ticked by name too: such a right names no company and opens nothing.
    'party_create',
    'party_update',
    'party_archive',
    'party_role_create',
    'party_role_update',
    'party_address_create',
    'item_create',
    'location_create',
    'sales_order_create',
    'sales_order_read',
    'sales_order_update',
];
(0, node_test_1.default)('a role adds customers and suppliers for its own company', async (t) => {
    await (0, role_shared_world_js_1.withRoleSharedWorld)('role-shared-parties', async (w) => {
        const north = await w.company('North Yard');
        const south = await w.company('South Yard');
        const party = (number, name) => ({
            recordId: (0, node_crypto_1.randomUUID)(),
            values: { [(0, role_shared_world_js_1.field)('party_number')]: number, [(0, role_shared_world_js_1.field)('party_name')]: name },
            relations: {},
        });
        const live = async (name) => (await w.app.entry.run(role_shared_world_js_1.NORA, (view) => w.app.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${role_shared_world_js_1.NS}query.party_list`,
            arguments: {
                includeArchived: false,
                list: {
                    schemaVersion: 'northstar.shared-list-query/v1',
                    cursor: null,
                    pageSize: 50,
                    search: name,
                    matchMode: 'substring',
                    sort: [],
                    relationLabels: [],
                },
            },
        }))).records;
        const order = async (company, customer) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await w.ok('sales_order_create', {
                recordId,
                legalEntityId: company,
                values: {
                    [(0, role_shared_world_js_1.field)('sales_order_customer_party_id')]: customer,
                    [(0, role_shared_world_js_1.field)('sales_order_currency')]: 'CAD',
                    [(0, role_shared_world_js_1.field)('sales_order_order_date')]: '2026-01-15T12:00:00.000Z',
                },
                relations: {},
            });
            return recordId;
        };
        await t.test('without the tick the right itself opens nothing, named company or not', async () => {
            await w.giveRole(north, RIGHTS, ['customers']);
            for (const options of [{}, { company: north }, { tick: north }])
                strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_create', party('C-0', 'Nobody'), options)), DENIED);
            strict_1.default.equal((await live('Nobody')).length, 0);
        });
        let ruben = '';
        let address = '';
        let role = await w.giveRole(north, RIGHTS, ['addParties', 'customers']);
        const inNorth = { tick: north };
        const child = (type, of, values) => ({
            recordId: (0, node_crypto_1.randomUUID)(),
            values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                (0, role_shared_world_js_1.field)(`${type}_${name}`),
                value,
            ])),
            relations: { [`${role_shared_world_js_1.NS}relation.${type}_party`]: of },
        });
        await t.test('Priya adds Ruben Oak for her company', async () => {
            const added = party('C-101', 'Ruben Oak');
            ruben = added.recordId;
            await w.press(role_shared_world_js_1.PRIYA, 'party_create', {
                ...added,
                values: {
                    ...added.values,
                    [(0, role_shared_world_js_1.field)('party_contact_summary')]: '555 0142, ask for Ruben',
                },
            }, inNorth);
            await w.press(role_shared_world_js_1.PRIYA, 'party_role_create', child('party_role', ruben, {
                kind: `${role_shared_world_js_1.NS}option.customer`,
                status: `${role_shared_world_js_1.NS}option.active`,
            }), inNorth);
            const yard = child('party_address', ruben, {
                label: 'Yard',
                street: '4 Mill Road',
                city: 'Calder',
                postal_code: 'A1A 1A1',
                country: 'Canada',
            });
            address = yard.recordId;
            await w.press(role_shared_world_js_1.PRIYA, 'party_address_create', yard, inNorth);
            const [record, ...more] = await live('Ruben Oak');
            strict_1.default.ok(record && !more.length);
            strict_1.default.equal(record.values[(0, role_shared_world_js_1.field)('party_number')], 'C-101');
            // The company stands with the press.
            const { rows } = await w.pool.query(`SELECT DISTINCT i.policy_inputs#>>'{legalEntityId,value}' AS company
           FROM platform.trust_business_change_documents d
           JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
          WHERE (d.tenant_id,d.environment_id,d.record_id)=($1,$2,$3)`, [...w.scope, ruben]);
            strict_1.default.deepEqual(rows, [{ company: north }]);
        });
        await t.test('the wall: only the doors of the tick', async () => {
            const revision = async (type, id) => (await w.read(role_shared_world_js_1.NORA, type, id)).records[0].revision;
            const patch = (values, revisionNow) => ({
                recordId: ruben,
                expectedRevision: revisionNow,
                patch: values,
            });
            const now = await revision('party', ruben);
            // No company named, or another company's: refused.
            strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_create', party('C-1', 'A'))), DENIED);
            strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_create', party('C-1', 'A'), { tick: south })), DENIED);
            // Named in what is posted, it is no company of the press.
            strict_1.default.notEqual(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_create', { ...party('C-1', 'A'), legalEntityId: north }, inNorth)), 'done');
            // Only a page's own press: an import, the assistant, a program and a
            // step inside another press have an invocation without the tick.
            for (const channel of ['UI', 'IMPORT', 'AGENT', 'API'])
                strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_create', party('C-1', 'A'), {
                    company: north,
                    channel,
                })), DENIED, channel);
            strict_1.default.equal((await live('A')).filter((one) => one.values[(0, role_shared_world_js_1.field)('party_number')] === 'C-1').length, 0);
            // Never the limit, the hold, the terms, the tax code, the number.
            for (const [name, value] of [
                ['party_credit_limit', '5000'],
                ['party_credit_hold', true],
                ['party_payment_terms', `${role_shared_world_js_1.NS}option.party_payment_terms_net_30`],
                ['party_default_tax_code_id', (0, node_crypto_1.randomUUID)()],
                ['party_number', 'C-9'],
            ])
                strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_update', patch({ [(0, role_shared_world_js_1.field)(name)]: value }, now), inNorth)), DENIED, name);
            strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_create', {
                ...party('C-1', 'A'),
                values: {
                    [(0, role_shared_world_js_1.field)('party_number')]: 'C-1',
                    [(0, role_shared_world_js_1.field)('party_name')]: 'A',
                    [(0, role_shared_world_js_1.field)('party_credit_limit')]: '5000',
                },
            }, inNorth)), DENIED);
            // Never a worker: a sign-in can be linked to one.
            for (const [kind, outcome] of [
                ['worker', DENIED],
                ['salesperson', DENIED],
                ['supplier', 'done'],
            ])
                strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_role_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [(0, role_shared_world_js_1.field)('party_role_kind')]: `${role_shared_world_js_1.NS}option.${kind}`,
                        [(0, role_shared_world_js_1.field)('party_role_status')]: `${role_shared_world_js_1.NS}option.active`,
                    },
                    relations: { [`${role_shared_world_js_1.NS}relation.party_role_party`]: ruben },
                }, inNorth)), outcome, kind);
            // No archive, no item, no location: a right that is ticked does nothing.
            strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_archive', { recordId: ruben, expectedRevision: now }, inNorth)), DENIED);
            strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'location_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [(0, role_shared_world_js_1.field)('location_code')]: 'X',
                    [(0, role_shared_world_js_1.field)('location_name')]: 'X',
                },
                relations: {},
            }, inNorth)), DENIED);
            strict_1.default.deepEqual((await w.read(role_shared_world_js_1.NORA, 'party', ruben)).records[0].values[(0, role_shared_world_js_1.field)('party_credit_limit')] ?? null, null);
        });
        /** What a correction by the tick answers, on the revision that stands. */
        const correct = async (recordId, name, options = {}) => {
            const type = options.type ?? 'party';
            const { records } = await w.read(role_shared_world_js_1.NORA, type, recordId);
            return w.said(w.press(role_shared_world_js_1.PRIYA, `${type}_update`, {
                recordId,
                expectedRevision: options.revision ?? records[0].revision,
                patch: { [(0, role_shared_world_js_1.field)(options.field ?? 'party_name')]: name },
            }, inNorth));
        };
        await t.test('a contact only its own company uses is corrected', async () => {
            await order(north, ruben);
            strict_1.default.equal(await correct(ruben, 'Ruben Oakes'), 'done');
            strict_1.default.equal(await correct(ruben, '555 0199', { field: 'party_contact_summary' }), 'done');
            strict_1.default.equal(await correct(address, '6 Mill Road', {
                type: 'party_address',
                field: 'party_address_street',
            }), 'done');
            const { values } = (await w.read(role_shared_world_js_1.NORA, 'party', ruben)).records[0];
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_name')], 'Ruben Oakes');
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_contact_summary')], '555 0199');
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_number')], 'C-101');
            // What was read before somebody changed it writes nothing over it.
            strict_1.default.notEqual(await correct(ruben, 'Late', { revision: 1 }), 'done');
        });
        await t.test('as soon as the other company uses it, it stays as it is', async () => {
            await order(south, ruben);
            strict_1.default.equal(await correct(ruben, 'Changed for both'), 'MODULE_ROLE_PRESS_REFUSED');
            strict_1.default.equal(await correct(address, '8 Mill Road', {
                type: 'party_address',
                field: 'party_address_street',
            }), 'MODULE_ROLE_PRESS_REFUSED');
            strict_1.default.equal((await w.read(role_shared_world_js_1.NORA, 'party', ruben)).records[0].values[(0, role_shared_world_js_1.field)('party_name')], 'Ruben Oakes');
        });
        await t.test('one added for the other company is theirs to correct, not used or used', async () => {
            await w.giveRole(south, RIGHTS, ['addParties', 'customers']);
            const added = party('C-300', 'Southern Tile');
            await w.press(role_shared_world_js_1.PRIYA, 'party_create', added, { tick: south });
            role = await w.giveRole(north, RIGHTS, ['addParties', 'customers']);
            const REFUSED = 'MODULE_ROLE_PRESS_REFUSED';
            strict_1.default.equal(await correct(added.recordId, 'Not Hers'), REFUSED);
            // Nor one the owner added and nobody uses yet: it may be meant for
            // anybody. As soon as only this company's papers name it, it is theirs.
            const owners = party('C-301', 'Owner Added');
            await w.ok('party_create', owners);
            strict_1.default.equal(await correct(owners.recordId, 'Too Early'), REFUSED);
            await order(north, owners.recordId);
            strict_1.default.equal(await correct(owners.recordId, 'Hers Now'), 'done');
        });
        await t.test('the database holds the same list, and one lock with the other company', async () => {
            const ask = (operation, values, options = {}) => w.trusted((client) => client.query('SELECT platform.role_shared_press($1,$2,$3,$4,$5)', [
                options.company ?? north,
                `${role_shared_world_js_1.NS}operation.${operation}`,
                options.record ?? (0, node_crypto_1.randomUUID)(),
                JSON.stringify(Object.fromEntries(Object.entries(values).map(([name, value]) => [
                    (0, role_shared_world_js_1.field)(name),
                    value,
                ]))),
                JSON.stringify(options.party
                    ? {
                        [`${role_shared_world_js_1.NS}relation.${operation.replace('_create', '')}_party`]: options.party,
                    }
                    : {}),
            ]), w.priyaId);
            const { rows: lists } = await w.pool.query('SELECT north_star_internal.role_press_list() AS list');
            strict_1.default.deepEqual(lists[0].list, role_choices_js_1.CONTACT_PRESS_LIST);
            await ask('party_create', { party_number: 'C-1', party_name: 'A' });
            await strict_1.default.rejects(ask('party_create', { party_name: 'A' }, { company: south }), /rolePress\.denied/u);
            for (const operation of ['party_archive', 'item_create'])
                await strict_1.default.rejects(ask(operation, {}), /rolePress\.denied/u);
            for (const [operation, name] of [
                ['party_create', 'party_credit_limit'],
                ['party_update', 'party_credit_hold'],
                ['party_update', 'party_number'],
                ['party_create', 'custom_bank_account'],
                ['party_create', 'party_default_salesperson_party_id'],
                ['party_update', 'party_default_ship_to_address_id'],
            ])
                await strict_1.default.rejects(ask(operation, { [name]: 'x' }), /rolePress\.field/u);
            for (const values of [
                { party_role_kind: `${role_shared_world_js_1.NS}option.worker` },
                { party_role_kind: `${role_shared_world_js_1.NS}option.salesperson` },
                {
                    party_role_kind: `${role_shared_world_js_1.NS}option.customer`,
                    party_role_status: `${role_shared_world_js_1.NS}option.inactive`,
                },
                {},
            ])
                await strict_1.default.rejects(ask('party_role_create', values, { party: ruben }), /rolePress\.kind/u);
            // An address on a contact the other company uses is a correction too.
            await strict_1.default.rejects(ask('party_address_create', { party_address_street: '1 Hill' }, { party: ruben }), /rolePress\.usedElsewhere/u);
            // Two at once: the other company's first order for her contact is being
            // written while she corrects it. She waits, then sees it.
            const shared = party('C-302', 'Both At Once');
            await w.press(role_shared_world_js_1.PRIYA, 'party_create', shared, { tick: north });
            const other = await w.pool.connect();
            try {
                await other.query('BEGIN');
                await other.query(`SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`, w.scope);
                await other.query(`SELECT pg_advisory_xact_lock_shared(hashtextextended('northstar.record.merge:'||$1::text||':'||$2::text||':'||$3::text,0))`, [...w.scope, shared.recordId]);
                const correcting = ask('party_update', { party_name: 'B' }, { record: shared.recordId }).then(() => 'done', (error) => error.message);
                const first = await Promise.race([
                    correcting,
                    new Promise((resolve) => setTimeout(() => resolve('waits'), 1500)),
                ]);
                strict_1.default.equal(first, 'waits');
                await other.query('COMMIT');
                strict_1.default.equal(await correcting, 'done');
            }
            finally {
                other.release();
            }
            // The other company says it is one of our own companies: its use too.
            const partner = party('C-305', 'Named As Partner');
            await w.press(role_shared_world_js_1.PRIYA, 'party_create', partner, { tick: north });
            const partnerNow = () => ask('party_update', { party_name: 'B' }, { record: partner.recordId });
            await partnerNow();
            await w.pool.query(`INSERT INTO platform.intercompany_parties (tenant_id,environment_id,company_id,counterparty_company_id,side,party_entity_id,party_record_id,named_by,named_request)
             VALUES ($1,$2,$3,$4,'customer','northstar.app:entity.party',$5,gen_random_uuid(),gen_random_uuid())`, [...w.scope, south, north, partner.recordId]);
            await strict_1.default.rejects(partnerNow(), /rolePress\.usedElsewhere/u);
            // A workflow of the other company asks a person to do something with
            // it: its use as well. The run it belongs to is left out of this test.
            const asked = party('C-306', 'Asked About');
            await w.press(role_shared_world_js_1.PRIYA, 'party_create', asked, { tick: north });
            const askedNow = () => ask('party_update', { party_name: 'B' }, { record: asked.recordId });
            await askedNow();
            const writer = await w.pool.connect();
            try {
                await writer.query('BEGIN');
                await writer.query('SET LOCAL session_replication_role = replica');
                await writer.query(`INSERT INTO platform.workflow_proposals (tenant_id,environment_id,run_id,cursor,proposal_id,workflow_id,company_id,act,record_type,record_id,plan,plan_digest,fence)
               VALUES ($1,$2,gen_random_uuid(),0,gen_random_uuid(),'call-back',$3,'act','northstar.app:entity.party',$4,'{}',encode(sha256('{}'),'hex'),1)`, [...w.scope, south, asked.recordId]);
                await writer.query('COMMIT');
            }
            finally {
                writer.release();
            }
            await strict_1.default.rejects(askedNow(), /rolePress\.usedElsewhere/u);
            await order(south, shared.recordId);
            await strict_1.default.rejects(ask('party_update', { party_name: 'B' }, { record: shared.recordId }), /rolePress\.usedElsewhere/u);
        });
        await t.test('where the design sends emails to the contact text, it is filled once', async () => {
            // BATCH-281: also for who sends papers by the tick of ROLE-SEND-1.
            role = await w.giveRole(north, RIGHTS, [
                'addParties',
                'customers',
                'makePapers',
                'sendPapers',
            ]);
            const mailed = party('C-303', 'Mailed Contact');
            await w.press(role_shared_world_js_1.PRIYA, 'party_create', {
                ...mailed,
                values: {
                    ...mailed.values,
                    [(0, role_shared_world_js_1.field)('party_contact_summary')]: 'pat@example.test',
                },
            }, { tick: north });
            // The design of this release names no such field; one that does is
            // stood in for, in a transaction that is taken back.
            const inDesign = (fields) => w
                .trusted(async (client) => {
                await client.query('ALTER FUNCTION platform.document_app(uuid,uuid,uuid) RENAME TO document_app_was');
                await client.query(`CREATE FUNCTION platform.document_app(t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS
                  $$ SELECT platform.document_app_was(t,e,release_key)||'{"documentEmails":[{"addressFieldId":"northstar.app:field.party_contact_summary"}]}'::jsonb $$`);
                const write = (operation, record, names) => client.query("SELECT platform.role_shared_press($1,$2,$3,$4,'{}')", [
                    north,
                    `${role_shared_world_js_1.NS}operation.${operation}`,
                    record,
                    JSON.stringify(Object.fromEntries(names.map((name) => [(0, role_shared_world_js_1.field)(name), 'x']))),
                ]);
                await write('party_create', (0, node_crypto_1.randomUUID)(), [
                    'party_name',
                    'party_contact_summary',
                ]);
                await write('party_update', mailed.recordId, fields);
                throw new Error('allowed');
            }, w.priyaId)
                .catch((error) => error.message);
            strict_1.default.equal(await inDesign(['party_name']), 'allowed');
            strict_1.default.equal(await inDesign(['party_contact_summary']), 'rolePress.email');
        });
        await t.test('a shared type the code never names goes by the same wall, once it is listed', async () => {
            const insurer = async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await w.ok('custom_account_create', {
                    recordId,
                    values: { [(0, role_shared_world_js_1.field)('custom_account_name')]: 'Harbour Insurance' },
                    relations: {},
                });
                return recordId;
            };
            const billed = (company, account) => w.ok('custom_fee_note_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [(0, role_shared_world_js_1.field)('custom_fee_note_name')]: 'Insurance',
                    [(0, role_shared_world_js_1.field)('custom_fee_note_currency')]: 'CAD',
                    [(0, role_shared_world_js_1.field)('custom_fee_note_document_date')]: '2026-01-02',
                },
                relations: { [`${role_shared_world_js_1.NS}relation.custom_fee_note_account`]: account },
            });
            /** The list with one type more, or one field more, for one question. */
            const ask = (more, operation, record, name) => w
                .trusted(async (client) => {
                await client.query('ALTER FUNCTION north_star_internal.role_press_list() RENAME TO role_press_list_was');
                await client.query(`CREATE FUNCTION north_star_internal.role_press_list() RETURNS jsonb LANGUAGE sql AS
                   $$ SELECT north_star_internal.role_press_list_was()||'${JSON.stringify(more)}'::jsonb $$`);
                await client.query("SELECT platform.role_shared_press($1,$2,$3,$4,'{}')", [
                    north,
                    `${role_shared_world_js_1.NS}operation.${operation}`,
                    record,
                    JSON.stringify({ [(0, role_shared_world_js_1.field)(name)]: 'x' }),
                ]);
                throw new Error('done');
            }, w.priyaId)
                .catch((error) => error.message);
            const may = { custom_account_name: true };
            const listed = { custom_account: { create: may, update: may } };
            const name = 'custom_account_name';
            const one = await insurer();
            const [adds, changes] = [
                'custom_account_create',
                'custom_account_update',
            ];
            strict_1.default.equal(await ask({}, adds, (0, node_crypto_1.randomUUID)(), name), 'rolePress.denied');
            strict_1.default.equal(await ask(listed, adds, (0, node_crypto_1.randomUUID)(), name), 'done');
            strict_1.default.equal(await ask(listed, adds, (0, node_crypto_1.randomUUID)(), 'custom_account_note'), 'rolePress.field');
            // Added by the owner and used by nobody yet; then by this company.
            strict_1.default.equal(await ask(listed, changes, one, name), 'rolePress.usedElsewhere');
            await billed(north, one);
            strict_1.default.equal(await ask(listed, changes, one, name), 'done');
            await billed(south, one);
            strict_1.default.equal(await ask(listed, changes, one, name), 'rolePress.usedElsewhere');
            // What a field means is refused though somebody lists it.
            for (const local of [
                'party_credit_limit',
                'party_default_salesperson_party_id',
            ])
                strict_1.default.equal(await ask({ party: { create: { [local]: true } } }, 'party_create', (0, node_crypto_1.randomUUID)(), local), 'rolePress.field');
            strict_1.default.equal(await ask({
                party_role: {
                    within: 'party_role_party',
                    create: { party_role_kind: true },
                },
            }, 'party_role_create', (0, node_crypto_1.randomUUID)(), 'party_role_status'), 'rolePress.field');
        });
        await t.test('both ticks on one role, and what neither opens', async () => {
            role = await w.giveRole(north, ['legal_entity_read'], ['addParties', 'customers', 'prepareMonth']);
            const both = party('C-304', 'Both Ticks');
            await w.press(role_shared_world_js_1.PRIYA, 'party_create', both, { tick: north });
            const company = await w.page(role_shared_world_js_1.PRIYA, {
                surface: `${role_shared_world_js_1.NS}surface.legal_entity_detail`,
                record: north,
            });
            strict_1.default.match((0, visible_text_js_1.pageText)(company.html), /Match statement lines/u);
            // The list has the way in, and nothing of the owner's.
            const eligible = (operation, companyId) => w.app.entry.run(role_shared_world_js_1.PRIYA, (view) => w.app.operationGateway.previewTaskEligibility(view, [`${role_shared_world_js_1.NS}operation.${operation}`], companyId));
            // What an import page, the assistant and every other page ask before
            // they offer anything: the tick is no right to them.
            for (const companyId of [null, north])
                for (const operation of [
                    'party_create',
                    'party_update',
                    'party_role_create',
                    'bookkeeping_recognition_run',
                    'bookkeeping_bank_match',
                ])
                    strict_1.default.equal(await eligible(operation, companyId), 'ineligible', operation);
        });
        await t.test('taken off: the next press is refused', async () => {
            await w.untick(role, 'adds_parties');
            strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_create', party('C-400', 'Too Late'), {
                tick: north,
            })), DENIED);
            strict_1.default.equal((await live('Too Late')).length, 0);
            // The database says the same without the gateway.
            await strict_1.default.rejects(w.trusted((client) => client.query("SELECT platform.role_shared_press($1,$2,$3,$4,'{}')", [
                north,
                `${role_shared_world_js_1.NS}operation.party_create`,
                (0, node_crypto_1.randomUUID)(),
                JSON.stringify({ [(0, role_shared_world_js_1.field)('party_name')]: 'A' }),
            ]), w.priyaId), /rolePress\.denied/u);
        });
        await t.test('where people sign in, the database keeps each tick closed by its own name', async () => {
            // What was opened is stood in for, in a transaction that is taken back.
            const waits = async (choices, opened) => w
                .trusted(async (client) => {
                await client.query(`CREATE OR REPLACE FUNCTION north_star_internal.staff_open_change_kinds(t uuid,e uuid) RETURNS text[]
                   LANGUAGE sql STABLE AS $$ SELECT ARRAY[${opened.map((one) => `'${one}'`).join(',')}]::text[] $$`);
                const { rows } = await client.query('SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits', [...w.scope, JSON.stringify({ role: { choices } })]);
                throw new Error(rows[0].waits ? 'waits' : 'open');
            })
                .catch((error) => error.message);
            const add = ['addParties', 'customers'];
            strict_1.default.equal(await waits(add, ['roleChoices']), 'waits');
            strict_1.default.equal(await waits(add, ['roleChoices', 'roleMonthPrepare']), 'waits');
            strict_1.default.equal(await waits(add, ['roleChoices', 'rolePartiesAdd']), 'open');
            strict_1.default.equal(await waits(['prepareMonth'], ['roleChoices']), 'waits');
            strict_1.default.equal(await waits(['prepareMonth'], ['roleChoices', 'roleMonthPrepare']), 'open');
            strict_1.default.equal(await waits(['customers'], ['roleChoices']), 'open');
        });
        await t.test('the tick without seeing contacts brings nothing', async () => {
            const only = await w.giveRole(north, RIGHTS, ['addParties']);
            const { rows } = await w.pool.query("SELECT FROM platform.current_policy_permission_grants WHERE role_id=$1 AND permission_id LIKE 'northstar.roles:%'", [only]);
            strict_1.default.equal(rows.length, 0);
        });
    });
});
