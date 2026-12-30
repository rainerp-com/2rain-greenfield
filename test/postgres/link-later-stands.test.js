"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-661 (estimate 200 s)
/**
 * LINK-SET-LATER S3: what stands on an order when its customer changes. One
 * company of every engine (PAIRS-1): each action pressed on an order keeps the
 * customer in place and is named; taken back, it no longer does. A link that
 * nothing goes by changes beside all of it.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const part_pairs_world_js_1 = require("../helpers/part-pairs-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
/** What refuses the change while the action stands, and once it is undone. */
const STANDS = {
    bill: ['billed', 'preview'],
    take: ['taken', 'preview'],
    // Whoever had it owes for it, also once it is back (B2).
    handOver: ['out', 'used'],
    makeJob: ['made', 'preview'],
    fee: ['billed', 'preview'],
};
const DELIVERY = 'custom_deliveries';
const BACK = 'custom_goods_backs';
/** Goods come back on a document of their own, which gives back what the
 * deliveries counted. */
const GOODS_BACK = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Goods backs',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLineTable',
            entity: `${agent_world_js_1.NS}:entity.${BACK}`,
            label: 'Lines',
            fields: [
                {
                    label: 'Back',
                    type: 'exactDecimal',
                    precision: 29,
                    scale: 9,
                    required: true,
                },
                { label: 'Unit', type: 'text', required: true },
            ],
        },
        {
            kind: 'addLink',
            entity: `${agent_world_js_1.NS}:entity.${BACK}_lines`,
            target: `${agent_world_js_1.NS}:entity.${part_pairs_company_js_1.ORDER}_lines`,
            label: 'Ordered',
            required: true,
        },
        {
            kind: 'declareLifecycle',
            entity: `${agent_world_js_1.NS}:entity.${BACK}`,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'In' }],
            transitions: [
                { label: 'Take in', from: 'Draft', to: 'In' },
                { label: 'Undo', from: 'In', to: 'Draft' },
            ],
            progress: {
                sourceLink: `${agent_world_js_1.NS}:relation.${BACK}_lines_ordered`,
                quantity: `${agent_world_js_1.NS}:field.${BACK}_lines_back`,
                unit: `${agent_world_js_1.NS}:field.${BACK}_lines_unit`,
                apply: 'Take in',
                undo: 'Undo',
                cap: { kind: 'reduce', of: `${agent_world_js_1.NS}:entity.${DELIVERY}` },
            },
        },
    ],
};
(0, node_test_1.default)('what stands on an order keeps its customer', async (t) => {
    const { authored, release } = (0, part_pairs_world_js_1.pairsReleaseWith)([
        (0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.ORDER, ['customer']),
        (0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.JOB, ['customer', 'worker']),
        GOODS_BACK,
    ], ['count.delivered']);
    const w = await (0, part_pairs_world_js_1.worldOn)(authored, await (0, time_clock_world_js_1.timeWorld)('link-later', release));
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: w.time.run,
        gateway: w.world.runtime.linkChanges,
    });
    const party = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await w.world.invoke('party_create', {
            recordId,
            values: {
                [`${agent_world_js_1.NS}:field.party_name`]: name,
                [`${agent_world_js_1.NS}:field.party_number`]: name,
            },
            relations: {},
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return recordId;
    };
    const oak = await party('Oak Hill');
    const customerOf = async (order) => (await w.admin.query(`SELECT ${w.relation(`${part_pairs_company_js_1.ORDER}_customer`)}::text AS id FROM ${w.table(part_pairs_company_js_1.ORDER)} WHERE record_id=$1`, [order])).rows[0].id;
    await t.test('nothing stands: it changes, and once only', async () => {
        const on = await w.start();
        const at = pages.ask(part_pairs_company_js_1.ORDER, 'customer', on.order, oak);
        const seen = await pages.look(at);
        strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
        strict_1.default.equal(await customerOf(on.order), on.customer, 'a look wrote it');
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(at)), 'changed');
        strict_1.default.equal(await customerOf(on.order), oak);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(at)), 'already');
        const { rows } = await w.admin.query(`SELECT changes FROM platform.trust_business_change_documents
        WHERE record_id=$1 AND action_id=$2`, [on.order, `${agent_world_js_1.NS}:operation.${part_pairs_company_js_1.ORDER}_set_customer`]);
        strict_1.default.equal(rows.length, 1, 'one line in the history');
        strict_1.default.match(JSON.stringify(rows[0].changes), new RegExp(oak, 'u'));
    });
    for (const action of w.actions) {
        const said = STANDS[action.id];
        if (!said)
            continue;
        await t.test(`${action.id} stands, then is taken back`, async () => {
            const on = await w.start();
            const at = pages.ask(part_pairs_company_js_1.ORDER, 'customer', on.order, oak);
            await action.press(on);
            strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), said[0]);
            strict_1.default.equal(await customerOf(on.order), on.customer);
            await action.undo(on);
            strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.look(at)), said[1]);
        });
    }
    /** What another engine left, as the owner of the database writes it. */
    const asOwner = async (sql, args) => {
        const client = await w.admin.connect();
        try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            await client.query(sql, [...args]);
            await client.query('COMMIT');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    const leaves = (table, row) => {
        const whole = {
            tenant_id: w.time.tenant,
            environment_id: w.time.environment,
            ...row,
        };
        const names = Object.keys(whole);
        const places = names.map((_name, at) => `$${String(at + 1)}`);
        return asOwner(`INSERT INTO platform.${table}(${names.join(',')}) VALUES (${places.join(',')})`, Object.values(whole));
    };
    const HEX = 'a'.repeat(64);
    const entity = `${agent_world_js_1.NS}:entity.${part_pairs_company_js_1.ORDER}`;
    const look = (order) => pages.look(pages.ask(part_pairs_company_js_1.ORDER, 'customer', order, oak));
    await t.test('an email that went or may have gone', async () => {
        const on = await w.start();
        const message = (0, node_crypto_1.randomUUID)();
        await leaves('document_emails', {
            message_id: message,
            entity_id: entity,
            record_id: on.order,
            email_no: 1,
            company_id: agent_world_js_1.COMPANY,
            operation_id: `${agent_world_js_1.NS}:operation.x`,
            record_revision: 1,
            counterparty_entity_id: `${agent_world_js_1.NS}:entity.party`,
            counterparty_id: on.customer,
            to_address: 'office@maple.example',
            subject: 'Quote',
            words: 'Here it is.',
            version_id: (0, node_crypto_1.randomUUID)(),
            digest: HEX,
            file_name: 'quote.pdf',
            sender: 'test',
            earlier_gone: 0,
            marks_sent: false,
            principal_id: (0, node_crypto_1.randomUUID)(),
            approved_by: (0, node_crypto_1.randomUUID)(),
            approved_on: '2026-07-02',
            own_day: true,
            invocation_id: (0, node_crypto_1.randomUUID)(),
        });
        strict_1.default.equal((await look(on.order)).kind, 'preview', 'not handed over yet');
        await leaves('document_email_events', {
            message_id: message,
            event_no: 2,
            state: 'unknown',
            reason: 'noAnswer',
        });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'sent');
    });
    await t.test('what is posted, until it is taken back', async () => {
        const on = await w.start();
        const entry = (over) => leaves('ledger_entries', {
            company_id: agent_world_js_1.COMPANY,
            currency_code: 'CAD',
            accounting_date: '2026-07-02',
            recorded_at: new Date(),
            entry_kind: 'posting',
            source_type_id: entity,
            record_id: on.order,
            source_header_revision: 1,
            source_line_set_version: 1,
            rule_id: `${agent_world_js_1.NS}:rule.x`,
            rule_version: 1,
            inputs_digest: HEX,
            ...over,
        });
        const entry_id = (0, node_crypto_1.randomUUID)();
        await entry({ entry_id, entry_number: 900_001 });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'posted');
        await entry({
            entry_id: (0, node_crypto_1.randomUUID)(),
            entry_number: 900_002,
            entry_kind: 'reversal',
            reverses_entry_id: entry_id,
        });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'preview');
    });
    await t.test('what is held for it, until it is let go', async () => {
        const on = await w.start();
        await leaves('record_holds', {
            company_id: agent_world_js_1.COMPANY,
            holder_entity: entity,
            holder_id: on.order,
            relation_id: `${agent_world_js_1.NS}:relation.x`,
            held_entity: `${agent_world_js_1.NS}:entity.${part_pairs_company_js_1.UNIT}`,
            held_id: on.unit,
            source: 'step',
            taken_by: `${agent_world_js_1.NS}:operation.x`,
        });
        const said = await look(on.order);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(said), 'held');
        strict_1.default.ok(said.kind === 'refused');
        strict_1.default.equal(said.rests[0].record?.recordId, on.unit);
        await asOwner(`UPDATE platform.record_holds SET let_go_at=now(), let_go_by='x' WHERE holder_id=$1`, [on.order]);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'preview');
    });
    await t.test('C2: a delivery typed by hand that counts its lines', async () => {
        const on = await w.start();
        const { rows } = await w.admin.query(`SELECT record_id::text AS id FROM ${w.table(`${part_pairs_company_js_1.ORDER}_lines`)}
          WHERE ${w.relation(`${part_pairs_company_js_1.ORDER}_lines_parent`)}=$1 ORDER BY record_id`, [on.order]);
        const { recordId: slip } = await w.world.create(DELIVERY, { name: 'Truck 1' }, { order: on.order });
        const delivered = async (line, quantity) => w.world.create(`${DELIVERY}_lines`, { line_number: '1', delivered: quantity, unit: 'EA' }, { parent: slip, ordered: line });
        await delivered(rows[0].id, '1');
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'preview', 'only a draft');
        await w.press(DELIVERY, 'action_confirm', slip);
        const said = await look(on.order);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(said), 'counted', 'goods that were delivered would be billed to somebody else');
        strict_1.default.ok(said.kind === 'refused');
        strict_1.default.equal(said.rests[0].record?.recordId, slip);
        await w.press(DELIVERY, 'action_take_back', slip);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'preview');
    });
    await t.test('C2: what a document gives back', async () => {
        const on = await w.start();
        // The item and the shelf of its first line.
        const { rows } = await w.admin.query(`SELECT ${w.relation(`${part_pairs_company_js_1.ORDER}_lines_product`)}::text AS product, ${w.relation(`${part_pairs_company_js_1.ORDER}_lines_take_from`)}::text AS shelf
         FROM ${w.table(`${part_pairs_company_js_1.ORDER}_lines`)} WHERE ${w.relation(`${part_pairs_company_js_1.ORDER}_lines_parent`)}=$1 LIMIT 1`, [on.order]);
        const { recordId: line } = await w.world.create(`${part_pairs_company_js_1.ORDER}_lines`, {
            line_number: '3',
            description: 'Bolts',
            quantity: '12',
            unit: 'EA',
            price: '8.5',
        }, {
            parent: on.order,
            product: rows[0].product,
            take_from: rows[0].shelf,
        });
        /** A document of these lines, all of the one order line, and its press. */
        const moved = async (type, cell, quantities) => {
            const { recordId } = await w.world.create(type, { name: type }, {});
            for (const [k, quantity] of quantities.entries())
                await w.world.create(`${type}_lines`, { line_number: String(k + 1), [cell]: quantity, unit: 'EA' }, { parent: recordId, ordered: line });
            await w.press(type, type === DELIVERY ? 'action_confirm' : 'action_take_in', recordId);
            return recordId;
        };
        const stands = async () => (0, link_later_world_js_1.reasonOf)(await look(on.order));
        // Twice 6 on one delivery are 12, and 6 of them come back.
        const truck = await moved(DELIVERY, 'delivered', ['6', '6']);
        strict_1.default.equal(await stands(), 'counted');
        const half = await moved(BACK, 'back', ['6']);
        const said = await look(on.order);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(said), 'counted', '6 pieces that are still out would be billed to somebody else');
        strict_1.default.ok(said.kind === 'refused');
        strict_1.default.equal(said.rests[0].record?.recordId, truck);
        // 12 out and 12 back: nothing is left of it.
        await moved(BACK, 'back', ['6']);
        strict_1.default.equal(await stands(), 'preview', '12 and 12 back is not free');
        await w.press(BACK, 'action_undo', half);
        strict_1.default.equal(await stands(), 'counted');
    });
    await t.test('what the customer signed', async () => {
        const on = await w.start();
        await leaves('signature_obligations', {
            company_id: agent_world_js_1.COMPANY,
            definition_id: `${agent_world_js_1.NS}:customer_link.x`,
            entity_id: entity,
            record_id: on.order,
            field_id: `${agent_world_js_1.NS}:field.x`,
            version_id: (0, node_crypto_1.randomUUID)(),
            digest: HEX,
            consent_digest: HEX,
            pointer_revision: 1,
            status: 'complete',
            release_id: (0, node_crypto_1.randomUUID)(),
            fence: 1,
        });
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'signed');
    });
    await t.test('an approval not used yet falls away, and it is told', async () => {
        const on = await w.start();
        await leaves('record_move_approvals', {
            approval_id: (0, node_crypto_1.randomUUID)(),
            approval_kind: 'move',
            record_type: entity,
            record_id: on.order,
            legal_entity_id: agent_world_js_1.COMPANY,
            operation_id: `${agent_world_js_1.NS}:operation.${part_pairs_company_js_1.ORDER}_action_agree`,
            transition_id: `${agent_world_js_1.NS}:transition.${part_pairs_company_js_1.ORDER}_agree`,
            arguments_digest: HEX,
            release_id: (0, node_crypto_1.randomUUID)(),
            pointer_fence: 1,
            decider_permission_id: `${agent_world_js_1.NS}:permission.x`,
            decider_resource_id: `${agent_world_js_1.NS}:operation.x`,
            requester_may_decide: false,
            image_digest: HEX,
            requested_by: (0, node_crypto_1.randomUUID)(),
        });
        const seen = await look(on.order);
        strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
        strict_1.default.deepEqual([seen.waits, seen.agreed], [1, false]);
    });
    await t.test('a booking that is only held, until its deadline', async () => {
        const on = await w.start();
        const day = new Date(Date.now() + 2 * 86_400_000).toISOString();
        const made = await w.press(part_pairs_company_js_1.ORDER, 'unit_hold', on.order, {
            arguments: {
                resourceId: on.unit,
                quantity: '1',
                interval: { kind: 'now', end: `${day.slice(0, 10)}T09:00` },
            },
        });
        const { bookingId } = made.capabilityResult;
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'booked');
        await asOwner(`UPDATE platform.booking_commitments SET deadline=now()-interval '1 minute' WHERE booking_id=$1`, [bookingId]);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await look(on.order)), 'preview');
    });
    const jobsOf = async (order) => (await w.admin.query(`SELECT record_id::text AS id, ${w.relation(`${part_pairs_company_js_1.JOB}_customer`)}::text AS customer
           FROM ${w.table(part_pairs_company_js_1.JOB)} WHERE ${w.relation(`${part_pairs_company_js_1.JOB}_order`)}=$1 AND archived_at IS NULL`, [order])).rows;
    const action = (id) => w.actions.find((one) => one.id === id);
    await t.test('B4: a job that a button made keeps its customer; one typed by hand may change', async () => {
        const on = await w.start();
        await action('makeJob').press(on);
        const [made] = await jobsOf(on.order);
        const kept = await pages.look(pages.ask(part_pairs_company_js_1.JOB, 'customer', made.id, oak));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(kept), 'from', JSON.stringify(kept));
        strict_1.default.ok(kept.kind === 'refused');
        strict_1.default.equal(kept.rests[0].record?.recordId, on.order);
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(await pages.change(pages.ask(part_pairs_company_js_1.JOB, 'customer', on.job, oak))), 'changed');
    });
    /** Runs while a table is closed for new rows, then lets both go on. */
    const whileClosed = async (lock, args, run) => {
        const client = await w.admin.connect();
        try {
            await client.query('BEGIN');
            await client.query(lock, [...args]);
            const waiting = async (many) => {
                for (let tries = 0; tries < 400; tries++) {
                    const { rows } = await client.query(`SELECT count(*)::integer AS n FROM pg_locks WHERE NOT granted`);
                    if (rows[0].n >= many)
                        return;
                    await new Promise((done) => setTimeout(done, 25));
                }
                throw new Error(`fewer than ${String(many)} wait`);
            };
            return await run(waiting);
        }
        finally {
            await client.query('ROLLBACK').catch(() => undefined);
            client.release();
        }
    };
    const settled = (run) => run.then((value) => ({ ok: true, value }), (error) => ({ ok: false, value: String(error) }));
    await t.test('B3: the button is first: the change finds what it made', async () => {
        const on = await w.start();
        const at = pages.ask(part_pairs_company_js_1.ORDER, 'customer', on.order, oak);
        const seen = await pages.look(at);
        strict_1.default.ok(seen.kind === 'preview');
        const [raise, change] = await whileClosed(`LOCK TABLE ${w.table(part_pairs_company_js_1.JOB)} IN EXCLUSIVE MODE`, [], async (waiting) => {
            const pressed = settled(action('makeJob').press(on));
            await waiting(1);
            const changed = pages.yes(at, seen);
            await Promise.race([changed, waiting(2)]);
            return [pressed, changed];
        }).then(([one, other]) => Promise.all([one, other]));
        strict_1.default.equal(raise.ok, true, JSON.stringify(raise));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(change), 'made', JSON.stringify(change));
        strict_1.default.deepEqual((await jobsOf(on.order)).map(({ customer }) => customer), [on.customer]);
        strict_1.default.equal(await customerOf(on.order), on.customer);
    });
    await t.test('B3: the change is first: the button makes nothing for the old customer', async () => {
        const on = await w.start();
        const elm = await party(`Elm ${(0, node_crypto_1.randomUUID)().slice(0, 6)}`);
        const at = pages.ask(part_pairs_company_js_1.ORDER, 'customer', on.order, elm);
        const seen = await pages.look(at);
        strict_1.default.ok(seen.kind === 'preview');
        const [raise, change] = await whileClosed(`SELECT FROM ${w.table('party')} WHERE record_id=$1 FOR UPDATE`, [elm], async (waiting) => {
            const changed = pages.yes(at, seen);
            await waiting(1);
            const pressed = settled(action('makeJob').press(on));
            await Promise.race([pressed, waiting(2)]);
            return [pressed, changed];
        }).then(([one, other]) => Promise.all([one, other]));
        strict_1.default.equal((0, link_later_world_js_1.reasonOf)(change), 'changed', JSON.stringify(change));
        strict_1.default.equal(raise.ok, false, 'a job was made for the old customer');
        strict_1.default.deepEqual(await jobsOf(on.order), []);
        strict_1.default.equal(await customerOf(on.order), elm);
    });
    await t.test('a bill and a change at once: one of them wins', async () => {
        const bills = async (customer) => (await w.admin.query(`SELECT FROM ${w.table(part_pairs_company_js_1.BILL)} WHERE ${w.relation(`${part_pairs_company_js_1.BILL}_customer`)}=$1`, [customer])).rowCount;
        const on = await w.start();
        const at = pages.ask(part_pairs_company_js_1.ORDER, 'customer', on.order, oak);
        const seen = await pages.look(at);
        strict_1.default.ok(seen.kind === 'preview');
        const [bill, change] = await Promise.all([
            settled(w.press(part_pairs_company_js_1.ORDER, 'bills_generate', on.order)),
            pages.yes(at, seen),
        ]);
        const won = (0, link_later_world_js_1.reasonOf)(change) === 'changed';
        strict_1.default.notEqual(won, bill.ok, JSON.stringify([bill, change]));
        strict_1.default.equal(await bills(on.customer), won ? 0 : 1);
        strict_1.default.equal(await customerOf(on.order), won ? oak : on.customer);
    });
});
