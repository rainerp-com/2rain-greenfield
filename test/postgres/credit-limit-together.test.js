"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-355 (estimate 150 s)
/**
 * CREDIT-LIMIT-2 on PostgreSQL: two at once never use the same room, the
 * built-in order keeps to the same rule, and the figures are told only to who
 * may read them. Orders and kits are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const credit_limit_js_1 = require("../../packages/canonical-model/src/credit-limit.js");
const record_fact_js_1 = require("../../packages/canonical-model/src/record-fact.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const credit_exposure_js_1 = require("../../packages/postgres-provider/src/credit-exposure.js");
const credit_limit_fact_js_1 = require("../../packages/postgres-provider/src/credit-limit-fact.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const receivables_capability_executor_js_1 = require("../../packages/postgres-provider/src/receivables-capability-executor.js");
const record_facts_js_1 = require("../../packages/postgres-provider/src/record-facts.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const credit_limit_design_js_1 = require("../helpers/credit-limit-design.js");
const credit_limit_world_js_1 = require("../helpers/credit-limit-world.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
(0, node_test_1.default)('one limit for everybody', { timeout: 900_000 }, (t) => (0, credit_limit_world_js_1.withCreditLimit)('credit-limit-together', async (company) => {
    const { buyer, draft, move, stop, stage, setLimit, world, revision } = company;
    /** A built-in order of one line, ready to be confirmed. */
    const sale = async (customer, amount) => {
        const { recordId } = await world.create('sales_order', {
            customer_party_id: customer,
            order_date: new Date().toISOString(),
            currency: 'CAD',
            ship_to_street: '1 Main Street',
            ship_to_city: 'Halifax',
            ship_to_postal_code: 'B3H 1A1',
            ship_to_country: 'Canada',
        });
        await world.create('sales_order_line', {
            item_id: company.product,
            unit_id: 'EA',
            line_number: '1',
            ordered_quantity: '1',
            unit_price: amount,
            list_price: amount,
            tax_code_id: 'NONE',
            tax_rate_percent: '0',
        }, { order: recordId });
        return recordId;
    };
    const release = async (recordId) => company.refusal(world.invoke('sales_order_release', {
        recordId,
        expectedRevision: await revision('sales_order', recordId),
    }));
    /**
     * Two presses that overlap for certain. A press that passes its check
     * writes its change document after it, in the same transaction. A third
     * connection lets nobody write there until each press has its answer or
     * stands waiting: at that table past its own check, or for the customer's
     * lock. So without that lock both have decided before either is stored.
     */
    const DECIDED = 'platform.trust_business_change_documents';
    const overlapping = async (presses) => {
        const gate = await company.pool.connect();
        const answers = [];
        try {
            await gate.query('BEGIN');
            await gate.query(`LOCK TABLE ${DECIDED} IN SHARE MODE`);
            const said = Promise.all(presses.map((press) => press().then((answer) => {
                answers.push(answer);
                return answer;
            })));
            // Its failure is read below, where it is awaited.
            said.catch(() => undefined);
            let past = 0;
            let queued = 0;
            for (let turn = 0; turn < 1500; turn += 1) {
                const { rows } = await gate.query(`SELECT count(*) FILTER (WHERE relation = $1::regclass)::int AS past,
                      count(*) FILTER (WHERE locktype = 'advisory')::int AS queued
                 FROM pg_locks WHERE NOT granted`, [DECIDED]);
                ({ past, queued } = rows[0]);
                if (answers.length + past + queued === presses.length)
                    break;
                await (0, promises_1.setTimeout)(10);
            }
            strict_1.default.ok(past > 0, `nobody is let past: ${answers.join(' | ')}`);
            strict_1.default.equal(answers.length + past + queued, presses.length, 'no overlap');
            await gate.query('COMMIT');
            return await said;
        }
        finally {
            await gate.query('ROLLBACK');
            gate.release();
        }
    };
    await t.test('two at once never use the same room', async () => {
        for (let round = 0; round < 6; round += 1) {
            const customer = await buyer('1000');
            const pair = [
                await draft(`Pair ${String(round)} a`, customer, ['600']),
                await draft(`Pair ${String(round)} b`, customer, ['600']),
            ];
            const said = await overlapping(pair.map((one) => () => move(one.id)));
            const open = (await Promise.all(pair.map((one) => stage(one.id)))).filter((one) => one === 'open');
            strict_1.default.equal(open.length, 1, said.join(' | '));
            strict_1.default.match(said.find((one) => one !== 'accepted'), /is over\. Nothing was changed\.$|Somebody is working on the same customer/u);
        }
    });
    await t.test('while somebody decides, nobody else does', async () => {
        const customer = await buyer('1000');
        const order = await draft('Held 1', customer, ['1']);
        const other = await company.pool.connect();
        try {
            await other.query('BEGIN');
            await other.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
                (0, credit_exposure_js_1.customerCreditKey)(company.scope, receivables_capability_executor_js_1.RECEIVABLES_CAPABILITY_ID, customer),
            ]);
            strict_1.default.equal(await move(order.id), 'Somebody is working on the same customer as Held 1 at this moment. Nothing was changed. Try again.');
        }
        finally {
            await other.query('ROLLBACK');
            other.release();
        }
        strict_1.default.equal(await move(order.id), 'accepted');
    });
    await t.test('the built-in order and the own one share one limit', async () => {
        const customer = await buyer('1000');
        const built = await sale(customer, '400');
        strict_1.default.equal(await release(built), 'accepted');
        const own = await draft('Shared 1', customer, ['600.01']);
        strict_1.default.match(await move(own.id), /agreed and not billed CAD 400\.00, Shared 1 CAD 600\.01.* CAD 0\.01 is over/u);
        const fits = await draft('Shared 2', customer, ['500']);
        strict_1.default.equal(await move(fits.id), 'accepted');
        const second = await sale(customer, '100.01');
        strict_1.default.match(await release(second), /exceed the customer's credit limit by 0\.01 CAD/u);
        const third = await sale(customer, '100');
        strict_1.default.equal(await release(third), 'accepted');
        // Zero is nothing on credit for the built-in order too.
        const nothing = await buyer('0');
        strict_1.default.match(await release(await sale(nothing, '1')), /credit limit by 1\.00 CAD/u);
        await setLimit(nothing, null);
        strict_1.default.equal(await release(await sale(nothing, '1')), 'accepted');
    });
    await t.test('built-in and own at once', async () => {
        for (let round = 0; round < 4; round += 1) {
            const customer = await buyer('1000');
            const own = await draft(`Mixed ${String(round)}`, customer, ['600']);
            const built = await sale(customer, '600');
            const said = await overlapping([
                () => move(own.id),
                () => release(built),
            ]);
            strict_1.default.equal(said.filter((one) => one === 'accepted').length, 1, said.join(' | '));
        }
    });
    await t.test('another customer, another tenant and archived work do not count', async () => {
        const customer = await buyer('1000');
        const stranger = await buyer('1000');
        const theirs = await draft('Other 1', stranger, ['900']);
        strict_1.default.equal(await move(theirs.id), 'accepted');
        const mine = await draft('Mine 1', customer, ['900']);
        strict_1.default.equal(await stop(mine.id), null);
        strict_1.default.equal(await move(mine.id), 'accepted');
        const { table, scope, pool, link } = company;
        // The same agreed order in another tenant, under the same customer.
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            const elsewhere = (0, node_crypto_1.randomUUID)();
            for (const name of [taken_billing_fixture_js_1.ORDER, `${taken_billing_fixture_js_1.ORDER}_lines`]) {
                const { rows } = await client.query(`SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) AS names
                   FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0
                    AND NOT attisdropped AND attgenerated='' AND attname<>'tenant_id'`, [table(name)]);
                const { names } = rows[0];
                const copied = await client.query(`INSERT INTO ${table(name)}(tenant_id, ${names})
                 SELECT $3::uuid, ${names} FROM ${table(name)}
                  WHERE tenant_id=$1 AND ${name === taken_billing_fixture_js_1.ORDER ? 'record_id' : link(`${taken_billing_fixture_js_1.ORDER}_lines_parent`)}=$2`, [scope[0], mine.id, elsewhere]);
                strict_1.default.equal(copied.rowCount, 1);
            }
            await client.query('COMMIT');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
        const rest = await draft('Mine 2', customer, ['100']);
        strict_1.default.equal(await move(rest.id), 'accepted');
    });
    await t.test('who may not read one of them, or another company counts, reads no figure', async () => {
        const customer = await buyer('100');
        const agreed = await draft('Hidden 1', customer, ['90']);
        strict_1.default.equal(await move(agreed.id), 'accepted');
        const over = await draft('Hidden 2', customer, ['20']);
        await company.runtime.entry.run(credit_limit_world_js_1.MANAGER, async (view) => {
            const storage = await (0, charge_so_far_js_1.storageOf)(company.reader, view);
            const catalogs = (0, record_facts_js_1.factCatalogs)(view);
            const condition = catalogs.operations
                .find((o) => o.operationId === `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_action_open`)
                .effect.conditions.find((one) => one.kind === 'creditLimit');
            const entityId = `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`;
            const said = (denied) => (0, request_context_js_1.withTrustedRequestTransaction)(company.reader, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => (0, credit_limit_fact_js_1.creditLimitFact)({
                client,
                storage: storage,
                given: {
                    view,
                    releaseId: view.release.releaseId,
                    principalId: view.principalId,
                    entityId,
                    recordId: over.id,
                    company: agent_world_js_1.COMPANY,
                    subject: 'Hidden 2',
                },
                condition: condition,
                names: {
                    mayRead: (queryId) => queryId !== denied,
                    onlyTheirs: () => false,
                    title: () => Promise.resolve('Account A'),
                    type: () => 'Party',
                },
            })));
            strict_1.default.match((await said(null)).sentence, /CAD 90\.00/u);
            const reads = (0, record_fact_js_1.recordFactReads)(condition, entityId, catalogs);
            strict_1.default.ok(reads.length >= 6, JSON.stringify(reads));
            // EXT-FIELDS-1: nor who may not read an agreed rate that counts.
            const asked = [...reads, { queryId: credit_limit_js_1.CREDIT_AMOUNTS }];
            const hidden = 'Hidden 2 goes over the credit limit of its customer. You cannot see the figures. Ask somebody who may.';
            for (const { queryId } of asked) {
                const answer = (await said(queryId));
                strict_1.default.equal(answer.sentence, hidden, queryId);
                strict_1.default.equal(answer.value, null);
            }
            // Nor whose figures would count another company's work.
            const writer = await company.pool.connect();
            try {
                await writer.query('BEGIN');
                await writer.query("SET LOCAL session_replication_role='replica'");
                for (const [name, key] of [
                    [taken_billing_fixture_js_1.ORDER, 'record_id'],
                    [`${taken_billing_fixture_js_1.ORDER}_lines`, company.link(`${taken_billing_fixture_js_1.ORDER}_lines_parent`)],
                ])
                    await writer.query(`UPDATE ${company.table(name)} SET legal_entity_id=$2 WHERE ${key}=$1`, [agreed.id, '00000000-0000-4000-8000-00000000abcd']);
                await writer.query('COMMIT');
            }
            finally {
                await writer.query('ROLLBACK');
                writer.release();
            }
            strict_1.default.equal((await said(null)).sentence, hidden);
        });
    });
    await t.test('an invoice in another currency is named, and only to who may read its company', async () => {
        const customer = await buyer('100');
        const billed = await sale(customer, '1');
        strict_1.default.equal(await release(billed), 'accepted');
        const { recordId: invoice } = await world.create('customer_invoice', {
            state: `${taken_billing_fixture_js_1.NS}option.customer_invoice_state_draft`,
            invoice_date: new Date().toISOString(),
        }, { order: billed });
        const { table, col, pool } = company;
        /** Issued in dollars, 77.00 still open, by `legal`. */
        const standsIn = async (legal) => {
            const writer = await pool.connect();
            try {
                await writer.query('BEGIN');
                await writer.query("SET LOCAL session_replication_role='replica'");
                const { rowCount } = await writer.query(`UPDATE ${table('customer_invoice')}
                    SET ${col('customer_invoice_state')}=$2, ${col('customer_invoice_currency')}='USD',
                        ${col('customer_invoice_balance')}=77, ${col('customer_invoice_number')}='INV-USD-1',
                        ${col('customer_invoice_customer_party_id')}=$4,
                        legal_entity_id=$3
                  WHERE record_id=$1`, [
                    invoice,
                    `${taken_billing_fixture_js_1.NS}option.customer_invoice_state_open`,
                    legal,
                    customer,
                ]);
                strict_1.default.equal(rowCount, 1);
                await writer.query('COMMIT');
            }
            finally {
                await writer.query('ROLLBACK');
                writer.release();
            }
        };
        await standsIn(agent_world_js_1.COMPANY);
        const over = await draft('Abroad 1', customer, ['500']);
        const within = await draft('Abroad 2', customer, ['1']);
        const named = /Invoice INV-USD-1, USD 77\.00\./u;
        strict_1.default.match(await move(over.id), named);
        strict_1.default.match((await company.shown(within.id)).join(' '), named);
        await standsIn((0, node_crypto_1.randomUUID)());
        const said = await move(over.id);
        strict_1.default.match(said, /Abroad 1 goes over the credit limit of its customer\. You cannot see the figures\. Ask somebody who may\./u);
        strict_1.default.doesNotMatch(said, /INV|USD|77|CAD/u);
        strict_1.default.deepEqual(await company.shown(within.id), []);
        strict_1.default.equal(await move(within.id), 'accepted');
    });
    /** The other company; it sorts before this one: found first, it is wrong. */
    const legal = '00000000-0000-4000-8000-00000000abce';
    const stateOf = (machine) => (0, storage_js_1.physicalNameFor)('column', `${taken_billing_fixture_js_1.NS}derived_state_field.machine.${machine}`);
    /** Copies rows of this company to the other one, each `set` differently. */
    const twinned = async (copies) => {
        const { table, pool } = company;
        const writer = await pool.connect();
        try {
            await writer.query('BEGIN');
            await writer.query("SET LOCAL session_replication_role='replica'");
            for (const { name, key, id, set = {} } of copies) {
                const { rows } = await writer.query(`SELECT attname AS name FROM pg_attribute
                WHERE attrelid=$1::regclass AND attnum>0
                  AND NOT attisdropped AND attgenerated=''`, [table(name)]);
                const names = rows.map((one) => one.name);
                const as = {
                    legal_entity_id: `'${legal}'::uuid`,
                    ...set,
                };
                for (const one of Object.keys(as))
                    strict_1.default.ok(names.includes(one));
                const { rowCount } = await writer.query(`INSERT INTO ${table(name)}(${names.map((one) => `"${one}"`).join(', ')})
               SELECT ${names.map((one) => as[one] ?? `"${one}"`).join(', ')}
                 FROM ${table(name)} WHERE ${key}=$1 AND legal_entity_id<>$2`, [id, legal]);
                strict_1.default.equal(rowCount, 1);
            }
            await writer.query('COMMIT');
        }
        finally {
            await writer.query('ROLLBACK');
            writer.release();
        }
    };
    await t.test('a record of another company with the same id is another record', async () => {
        const { col, link } = company;
        const customer = await buyer('100000');
        const figures = async (id) => /agreed and not billed (CAD [\d,.]+), (\w+ CAD [\d,.]+):/u
            .exec((await company.shown(id)).join(' '))
            ?.slice(1);
        // One is a draft and asks, the other is agreed work beside the next.
        const twin = await draft('Twin', customer, ['50']);
        const agreed = await draft('Agreed', customer, ['60']);
        const next = await draft('Next', customer, ['1']);
        strict_1.default.equal(await move(agreed.id), 'accepted');
        for (const { id } of [twin, agreed]) {
            const lines = {
                name: `${taken_billing_fixture_js_1.ORDER}_lines`,
                key: link(`${taken_billing_fixture_js_1.ORDER}_lines_parent`),
                id,
            };
            const charge = col(`${taken_billing_fixture_js_1.ORDER}_lines_charge`);
            // Two lines there: one under the id of the line here, which could
            // take that line's place, and one of its own, which is added.
            await twinned([
                {
                    name: taken_billing_fixture_js_1.ORDER,
                    key: 'record_id',
                    id,
                    set: { [stateOf(taken_billing_fixture_js_1.ORDER)]: `'${taken_billing_fixture_js_1.NS}state.${taken_billing_fixture_js_1.ORDER}_draft'` },
                },
                { ...lines, set: { [charge]: '9000' } },
                {
                    ...lines,
                    set: { record_id: 'gen_random_uuid()', [charge]: '7000' },
                },
            ]);
        }
        strict_1.default.deepEqual([await figures(twin.id), await figures(next.id)], [
            ['CAD 60.00', 'Twin CAD 50.00'],
            ['CAD 60.00', 'Next CAD 1.00'],
        ]);
        await setLimit(customer, '61');
        strict_1.default.equal(await move(next.id), 'accepted');
    });
    await t.test('a built-in order of another company with the same id is another order', async () => {
        const { col, link } = company;
        const figure = async (customer) => {
            const asks = await draft('Asks', customer, ['1']);
            return /agreed and not billed (CAD [\d,.]+),/u.exec((await company.shown(asks.id)).join(' '))?.[1];
        };
        // A draft there: its line is not added to the confirmed order here.
        const drafted = await buyer('100000');
        const here = await sale(drafted, '400');
        strict_1.default.equal(await release(here), 'accepted');
        await twinned([
            {
                name: 'sales_order',
                key: 'record_id',
                id: here,
                set: {
                    [stateOf('sales_order_lifecycle')]: `'${taken_billing_fixture_js_1.NS}state.sales_order_draft'`,
                },
            },
            {
                name: 'sales_order_line',
                key: link('sales_order_line_order'),
                id: here,
                set: {
                    record_id: 'gen_random_uuid()',
                    [col('sales_order_line_unit_price')]: '9000',
                },
            },
        ]);
        const lines = await figure(drafted);
        // An invoice there takes nothing off the order here.
        const billed = await buyer('100000');
        const open = await sale(billed, '300');
        strict_1.default.equal(await release(open), 'accepted');
        const { recordId: invoice } = await world.create('customer_invoice', {
            state: `${taken_billing_fixture_js_1.NS}option.customer_invoice_state_draft`,
            invoice_date: new Date().toISOString(),
        }, { order: open });
        await twinned([
            {
                name: 'customer_invoice',
                key: 'record_id',
                id: invoice,
                set: {
                    [col('customer_invoice_state')]: `'${taken_billing_fixture_js_1.NS}option.customer_invoice_state_paid'`,
                    [col('customer_invoice_total')]: '300',
                },
            },
        ]);
        strict_1.default.deepEqual({ lines, invoice: await figure(billed) }, { lines: 'CAD 400.00', invoice: 'CAD 300.00' });
    });
    await t.test('the page of a customer states what the rule adds up, own and built-in', async () => {
        const customer = await buyer('100');
        const agreed = await draft('Page 1', customer, ['90']);
        strict_1.default.equal(await move(agreed.id), 'accepted');
        strict_1.default.equal(await release(await sale(customer, '5')), 'accepted');
        strict_1.default.deepEqual(await company.customerPage(customer), {
            limit: '100.00',
            open: '0.00',
            agreed: '95.00',
            available: '5.00',
            status: 'Within limit',
        });
        // What a built-in order is worth is worked out from its lines: who
        // may not read those is not told it in a sum.
        const lines = async (revoked) => {
            const { rowCount } = await company.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked}
                WHERE permission_id=$1`, [`${taken_billing_fixture_js_1.NS}permission.sales_order_line_read`]);
            strict_1.default.ok(rowCount);
        };
        await lines('transaction_timestamp()');
        const unseen = await company.customerPage(customer);
        // Nor in the sentence that stops an action.
        const over = await draft('Page 2', customer, ['6']);
        const stopped = await move(over.id);
        await lines('NULL');
        strict_1.default.match(stopped, /goes over the credit limit of its customer\. You cannot see the figures\./u);
        strict_1.default.doesNotMatch(stopped, /CAD/u);
        strict_1.default.match(await move(over.id), /agreed and not billed CAD 95\.00/u);
        strict_1.default.deepEqual(unseen, {
            limit: '100.00',
            open: null,
            agreed: null,
            available: null,
            status: null,
        });
    });
    await t.test('who may open an order may not let one through without that right', async () => {
        const customer = await buyer('100');
        const fits = await draft('Right 1', customer, ['100']);
        strict_1.default.equal(await move(fits.id), 'accepted');
        const large = await draft('Right 2', customer, ['1']);
        await company.giveReason(large.id);
        const refused = await company.through(large.id, 'whatever');
        strict_1.default.match(refused, /denied|permission|not authorized|policy/iu);
        strict_1.default.equal(await stage(large.id), 'draft');
    });
}, [
    ...credit_limit_design_js_1.letThroughParts,
    (0, credit_limit_design_js_1.creditRule)(),
    {
        kind: 'narrowPermission',
        target: {
            kind: 'operation',
            id: `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_action_open_over_the_limit`,
        },
        roleKey: 'local-demo-manager',
    },
]));
