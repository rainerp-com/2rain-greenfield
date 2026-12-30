"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-444 (estimate 296 s)
/**
 * PAIRS-FIX-1: parts that refused one another before, on one order. Lines took
 * stock before there were stages, edits of an agreed order need an approval,
 * bill lines choose their account and deliveries count each line; then the
 * order is billed, booked, charged, clocked and logged. The figures are what
 * each does alone, to the cent and the piece, and all of it is taken back.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const part_pairs_world_js_1 = require("../helpers/part-pairs-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const LINES = `${part_pairs_company_js_1.ORDER}_lines`;
const DELIVERY = 'custom_deliveries';
/** In the order an owner adds them: each was refused after one before it. */
const PARTS = [
    'cost.order',
    'stock.cost',
    'calc.amount',
    'calc.total',
    'stage.plain',
    'approval.edits',
    'books.lineAccount',
    'raise.bill',
    'price.once',
    'booking.tracked',
    'booking.stock',
    'count.delivered',
    'time.order',
    'time.log',
];
const said = (error) => {
    const one = error;
    return `${one.code ?? ''} ${one.message ?? ''} ${String(one.cause?.message ?? '')}`;
};
const outcome = (work) => work.then(() => 'done', said);
(0, node_test_1.default)('one order counted, booked, billed, charged, clocked and logged', async (t) => {
    const { authored, release } = (0, part_pairs_world_js_1.releaseOf)(PARTS);
    const time = await (0, time_clock_world_js_1.timeWorld)('pairs-fix', release);
    const w = await (0, part_pairs_world_js_1.worldOn)(authored, time);
    const { world, admin } = w;
    const at = [time.tenant, time.environment, agent_world_js_1.COMPANY];
    // The bill lines are posted to other income, not to the default account.
    await admin.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
     VALUES ($1,$2,$3,$4,'4900','northstar.ledger:role.other_income',true,'4900') ON CONFLICT DO NOTHING`, [...at, (0, node_crypto_1.randomUUID)()]);
    const action = (id) => w.actions.find((one) => one.id === id);
    const onOther = (amount) => ({
        receivable: amount,
        other_income: -amount,
        'open on bills': amount,
    });
    /** The line of two pieces. */
    const firstLine = async (on) => {
        const { rows } = await admin.query(`SELECT record_id::text AS id FROM ${w.table(LINES)} AS line WHERE to_jsonb(line)::text LIKE '%' || $1 || '%'`, [on.order]);
        for (const { id } of rows) {
            const { values } = await world.read(LINES, id);
            if (Number(values[`${agent_world_js_1.NS}:field.${LINES}_quantity`]) === 2)
                return id;
        }
        throw new Error('no line of two');
    };
    const revision = async (local, id) => (await world.read(local, id)).revision;
    const deliver = async (on, line, quantity) => {
        const { recordId } = await world.create(DELIVERY, { name: `D-${(0, node_crypto_1.randomUUID)().slice(0, 6)}` }, { order: on.order });
        await world.create(`${DELIVERY}_lines`, { line_number: '1', delivered: quantity, unit: 'EA' }, { parent: recordId, ordered: line });
        return recordId;
    };
    const move = async (local, verb, recordId) => world.invoke(`${local}_action_${verb}`, {
        recordId,
        expectedRevision: await revision(local, recordId),
    });
    const logged = async (on, key) => world.invoke(`${part_pairs_company_js_1.ORDER}_log_add`, {
        recordId: on.order,
        arguments: { body: 'Loaded' },
    }, { idempotencyKey: key });
    await t.test('all of it on one order adds up, and is taken back', async () => {
        const on = await w.start();
        const first = await firstLine(on);
        const before = await w.figures(on);
        const delivery = await deliver(on, first, '2');
        await move(DELIVERY, 'confirm', delivery);
        strict_1.default.deepEqual(await w.figures(on), before, 'a count moves no figure');
        await action('take').press(on);
        let sum = (0, part_pairs_world_js_1.plus)(before, action('take').adds);
        strict_1.default.deepEqual(await w.figures(on), sum);
        await move(part_pairs_company_js_1.ORDER, 'agree', on.order);
        sum = (0, part_pairs_world_js_1.plus)(sum, { 'orders agreed': 1 });
        await action('handOver').press(on);
        sum = (0, part_pairs_world_js_1.plus)(sum, action('handOver').adds);
        strict_1.default.deepEqual(await w.figures(on), sum);
        await action('bill').press(on);
        sum = (0, part_pairs_world_js_1.plus)(sum, onOther(21.53));
        strict_1.default.deepEqual(await w.figures(on), sum, 'the lines are billed to the cent, on the account that was chosen');
        await action('fee').press(on);
        sum = (0, part_pairs_world_js_1.plus)(sum, onOther(25));
        strict_1.default.deepEqual(await w.figures(on), sum);
        // The clock and the log write rows of their own.
        const key = (0, node_crypto_1.randomUUID)();
        strict_1.default.equal((await logged(on, key)).outcome, 'succeeded');
        strict_1.default.equal((await logged(on, key)).outcome, 'succeeded');
        const clock = await time.clockIn(time.ana, part_pairs_company_js_1.ORDER, on.order);
        await time.clockOut(time.ana, part_pairs_company_js_1.ORDER, on.order, String(clock.entryId), Number(clock.entryRevision ?? 1));
        strict_1.default.deepEqual(await w.figures(on), sum);
        const { rows } = await admin.query('SELECT count(*)::text AS n FROM platform.work_log_entries WHERE record_id=$1', [on.order]);
        strict_1.default.equal(rows[0].n, '1', 'the same press twice is one entry');
        // Agreed: an edit needs its approval, and the buttons do not take it over.
        strict_1.default.notEqual(await outcome(world.invoke(`${part_pairs_company_js_1.ORDER}_update`, {
            recordId: on.order,
            expectedRevision: await revision(part_pairs_company_js_1.ORDER, on.order),
            patch: { [`${agent_world_js_1.NS}:field.${part_pairs_company_js_1.ORDER}_note`]: 'later' },
        })), 'done', 'an agreed order was edited without its approval');
        await action('fee').undo(on);
        await action('bill').undo(on);
        await action('handOver').undo(on);
        await action('take').undo(on);
        await move(part_pairs_company_js_1.ORDER, 'reopen', on.order);
        await move(DELIVERY, 'take_back', delivery);
        strict_1.default.deepEqual(await w.figures(on), before, 'something is left behind');
    });
    await t.test('the same bill pressed twice, by two at once, is one bill', async () => {
        const on = await w.start();
        const before = await w.figures(on);
        const { entry, operationGateway, operationMediation } = world.runtime;
        const expectedRevision = await revision(part_pairs_company_js_1.ORDER, on.order);
        const press = () => entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => {
            const operationId = `${agent_world_js_1.NS}:operation.${part_pairs_company_js_1.ORDER}_bills_generate`;
            const input = { recordId: on.order, expectedRevision };
            return operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
            }, operationMediation.issueInvocation(view, 'UI'));
        });
        const answers = await Promise.all([outcome(press()), outcome(press())]);
        strict_1.default.ok(answers.includes('done'), answers.join(' | '));
        await strict_1.default.rejects(action('bill').press(on), /Nothing new to bill/u);
        await w.issueDraft(on.customer);
        strict_1.default.deepEqual(await w.figures(on), (0, part_pairs_world_js_1.plus)(before, onOther(21.53)), 'two presses are one bill, on the account that was chosen');
    });
    await t.test('the ordered quantity still never goes below what was delivered', async () => {
        const on = await w.start();
        const first = await firstLine(on);
        // Everything that stands beside the count is on the order as well.
        await action('handOver').press(on);
        await action('bill').press(on);
        const held = await w.figures(on);
        const two = [
            await deliver(on, first, '2'),
            await deliver(on, first, '1'),
        ];
        const answers = await Promise.all(two.map((id) => outcome(move(DELIVERY, 'confirm', id))));
        strict_1.default.equal(answers.filter((one) => one === 'done').length, 1, answers.join(' | '));
        strict_1.default.match(answers.find((one) => one !== 'done'), /PROGRESS_QUANTITY_EXCEEDED/u);
        // Whichever came first, the rest of the two may still come, and no more.
        const counted = answers[0] === 'done' ? 2 : 1;
        const change = async (line, quantity) => outcome(world.invoke(`${LINES}_update`, {
            recordId: line,
            expectedRevision: await revision(LINES, line),
            patch: { [`${agent_world_js_1.NS}:field.${LINES}_quantity`]: quantity },
        }));
        // This line is on an issued bill, which answers first and names it.
        strict_1.default.match(await change(first, counted === 2 ? '1' : '0.5'), /DOCGEN_LINE_INVOICED .*it is on issued bills? /u);
        strict_1.default.deepEqual(await w.figures(on), held);
        // A line that is delivered and not billed: only the count refuses.
        const unbilled = await w.start();
        const line = await firstLine(unbilled);
        await move(DELIVERY, 'confirm', await deliver(unbilled, line, '1'));
        strict_1.default.match(await change(line, '0.5'), /PROGRESS/u);
        strict_1.default.equal(await change(line, '1'), 'done');
    });
    await t.test('another company counts, bills and books nothing of this order', async () => {
        const on = await w.start();
        const first = await firstLine(on);
        const theirs = (0, node_crypto_1.randomUUID)();
        const made = await outcome(world.invoke(`${DELIVERY}_create`, {
            recordId: theirs,
            legalEntityId: time.companyB,
            values: { [`${agent_world_js_1.NS}:field.${DELIVERY}_name`]: 'Theirs' },
            relations: { [`${agent_world_js_1.NS}:relation.${DELIVERY}_order`]: on.order },
        }));
        strict_1.default.notEqual(made, 'done', 'a delivery of another company took it');
        const own = await deliver(on, first, '1');
        const { rows } = await admin.query(`SELECT DISTINCT legal_entity_id::text AS company FROM ${w.table(DELIVERY)} WHERE record_id=$1`, [own]);
        strict_1.default.deepEqual(rows, [{ company: agent_world_js_1.COMPANY }]);
    });
    const size = await admin.query('SELECT pg_database_size(current_database())::text AS size');
    t.diagnostic(`database bytes at the end: ${size.rows[0].size}`);
    strict_1.default.ok(part_pairs_company_js_1.JOB);
});
