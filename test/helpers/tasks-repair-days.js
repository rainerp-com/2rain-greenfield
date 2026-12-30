"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.arranged = arranged;
exports.setUpJobs = setUpJobs;
exports.takeIn = takeIn;
exports.photoTakenOff = photoTakenOff;
exports.pumpsForAJob = pumpsForAJob;
exports.clockTheWork = clockTheWork;
exports.takeParts = takeParts;
exports.largeEstimate = largeEstimate;
exports.billTheRepair = billTheRepair;
exports.forgottenHour = forgottenHour;
exports.serviceDue = serviceDue;
exports.complaint = complaint;
exports.atTheEnd = atTheEnd;
/**
 * TASKS-REPAIR: the ten repair tasks of the forty, one after the other in one
 * company, by the operations its pages press and by the person the task names.
 * Each is done, undone and done once more, with the amounts of the text.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
const document_gateway_js_1 = require("../../packages/runtime/src/document-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const my_time_js_1 = require("./my-time.js");
const count_books_world_js_1 = require("./count-books-world.js");
const proof_world_js_1 = require("./proof-world.js");
const tasks_repair_steps_js_1 = require("./tasks-repair-steps.js");
const tasks_repair_world_js_1 = require("./tasks-repair-world.js");
const PART = `${tasks_repair_steps_js_1.JOB}_lines`;
const STOCK = (0, index_js_1.deriveLineStockIds)((0, proof_world_js_1.entity)(PART));
const local = (operationId) => operationId.split(':operation.')[1];
const SLIP = `${PART}_stock_slip`;
const TAKEN = `${tasks_repair_steps_js_1.JOB}_job_invoice_generate`;
const TIME = `${tasks_repair_steps_js_1.JOB}_job_invoice_time_generate`;
const BANK = '1010';
const DENIED = /^SEMANTIC_(?:OPERATION|QUERY)_POLICY_DENIED /u;
const cad = { currency: 'CAD' };
const same = (from, to) => strict_1.default.deepEqual(from, to, 'the books are not as before');
/** Tasks 1 to 3 the short way, and the few names the tasks speak of. */
async function arranged(s) {
    const { books } = s;
    await s.on(1, '08:00');
    const main = await books.create('location', {
        code: 'MAIN',
        name: 'Main store',
        type: `${proof_world_js_1.N}option.warehouse`,
    });
    const pump = await books.create('item', {
        sku: 'P-1',
        name: 'Fuel pump',
        base_unit: 'EA',
    });
    const account = async (code) => {
        const { rows } = await s.pool.query('SELECT account_id::text AS id, label AS name FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2', [agent_world_js_1.COMPANY, code]);
        return JSON.stringify({
            accountId: rows[0].id,
            code,
            name: rows[0].name,
        });
    };
    for (const [operation, cost] of [
        [`${tasks_repair_steps_js_1.ARRIVAL}_action_receive_stock`],
        [`${tasks_repair_steps_js_1.SENT}_action_move_goods`],
        [local(STOCK.issueOperationId), '5000'],
        [local(STOCK.returnOperationId), '5000'],
    ])
        await books.invoke('bookkeeping_stock_setup', await s.company({
            operationId: `${proof_world_js_1.N}operation.${operation}`,
            inventoryAccount: await account('1200'),
            clearingAccount: await account('2400'),
            ...(cost && { costOfSalesAccount: await account(cost) }),
            permanent: 'yes',
        }));
    const casey = await s.party('Casey Lund');
    const ruben = await s.party('Ruben Oak');
    const supplier = await s.party('Supplier A');
    const hers = await s.worker(s.ilse.principal, 'Ilse Crane');
    await books.create(tasks_repair_steps_js_1.RATE, { name: 'Ilse', rate_per_hour: '95' }, { person: hers });
    const generator = await books.create(tasks_repair_steps_js_1.MACHINE, {
        name: 'Generator',
        last_service: (0, tasks_repair_world_js_1.dayOf)(-60),
        hours_at_last_service: '1000',
    }, { customer: casey });
    return { main, pump, casey, ruben, supplier, hers, generator };
}
/** 7. */
async function setUpJobs(s, n) {
    const { ilse, nora, books } = s;
    await s.on(1, '09:00');
    const before = await s.ledger();
    strict_1.default.deepEqual(before, {}, 'an entry before the first task');
    strict_1.default.match(await s.w.page(tasks_repair_steps_js_1.JOB, await job(s, n, 'Trial')), /Jobs/u);
    const one = await job(s, n, 'Trial again');
    strict_1.default.equal(await ilse.state(tasks_repair_steps_js_1.JOB, one), 'draft');
    await ilse.move(tasks_repair_steps_js_1.JOB, one, 'open');
    strict_1.default.equal(await nora.state(tasks_repair_steps_js_1.JOB, one), 'open');
    await books.move(tasks_repair_steps_js_1.JOB, one, 'close');
    strict_1.default.equal(await nora.state(tasks_repair_steps_js_1.JOB, one), 'closed');
    // Undo: a change that was saved and not approved changes nothing.
    const draft = await s.w.service.draft({
        kind: 'addField',
        entity: (0, proof_world_js_1.entity)(tasks_repair_steps_js_1.JOB),
        field: { label: 'Not wanted', type: 'text' },
    }, 'visualBuilder');
    strict_1.default.equal(draft.status, 'drafted');
    strict_1.default.doesNotMatch(await s.w.page(tasks_repair_steps_js_1.JOB, one), /Not wanted/u);
    strict_1.default.deepEqual(await s.ledger(), {});
}
const job = (s, n, name, customer = n.casey) => s.ilse.create(tasks_repair_steps_js_1.JOB, { name, ...cad, story: 'does not start' }, {
    customer,
    location: n.main,
    ...(customer === n.casey && { unit: n.generator }),
});
const PHOTOS = (0, field_member_draft_js_1.documentFieldMembers)((0, proof_world_js_1.entity)(tasks_repair_steps_js_1.JOB), 'Photos', {
    maxCount: 4,
    accepted: 'images',
});
/** One pixel. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** 15. */
async function takeIn(s, n) {
    const { ilse, priya } = s;
    await s.on(6, '09:00');
    const before = await s.ledger();
    const documents = s.files.documents;
    const at = (recordId) => ({
        surfaceId: `${proof_world_js_1.N}surface.${tasks_repair_steps_js_1.JOB}_detail`,
        recordId,
        companyId: agent_world_js_1.COMPANY,
    });
    const photo = (recordId, name) => {
        const limit = (0, document_gateway_js_1.documentDeadline)();
        return ilse.run((view) => documents.upload(view, at(recordId), {
            retryKey: (0, node_crypto_1.randomUUID)(),
            fieldId: PHOTOS[0].fieldId,
            categoryId: PHOTOS[1].categoryId,
            fileName: name,
            contentType: 'image/png',
        }, () => Promise.resolve(PIXEL), limit.signal, limit));
    };
    const taken = async (name) => {
        const id = await job(s, n, name);
        await ilse.move(tasks_repair_steps_js_1.JOB, id, 'open');
        await photo(id, 'front.png');
        await photo(id, 'plate.png');
        // The next person sees the story and both photos.
        strict_1.default.equal(await priya.state(tasks_repair_steps_js_1.JOB, id), 'open');
        strict_1.default.equal(await priya.value(tasks_repair_steps_js_1.JOB, id, 'story'), 'does not start');
        const seen = await priya.run((view) => documents.list(view, at(id)));
        strict_1.default.deepEqual(seen.map(({ fileName }) => fileName).sort(), [
            'front.png',
            'plate.png',
        ]);
        return id;
    };
    const first = await taken('J-0');
    await ilse.move(tasks_repair_steps_js_1.JOB, first, 'cancel');
    strict_1.default.equal(await ilse.state(tasks_repair_steps_js_1.JOB, first), 'cancelled');
    const j1 = await taken('J-1');
    same(await s.ledger(), before);
    return j1;
}
/** 15, its undo: a photo is taken off by who added it, with a reason; one is
 * left and the history says it; put back, there are two (FILE-OFF-1). */
async function photoTakenOff(s, j1) {
    const { ilse, priya } = s;
    await (0, count_books_world_js_1.openStockDifferences)(s.pool, true, 'takeOffFiles');
    const documents = s.files.documents;
    const at = {
        surfaceId: `${proof_world_js_1.N}surface.${tasks_repair_steps_js_1.JOB}_detail`,
        recordId: j1,
        companyId: agent_world_js_1.COMPANY,
    };
    const names = async (who) => (await who.run((view) => documents.list(view, at)))
        .map(({ fileName }) => fileName)
        .sort();
    const plate = (await ilse.run((view) => documents.list(view, at))).find(({ fileName }) => fileName === 'plate.png');
    const turn = (off, seen) => ilse.run((view) => documents.turnFile(view, at, {
        linkId: plate.linkId,
        off,
        reason: off ? 'wrong machine' : '',
        seen,
    }));
    await turn(true, 0);
    strict_1.default.deepEqual(await names(priya), ['front.png']);
    const told = await ilse.run((view) => documents.fileChanges(view, at));
    strict_1.default.deepEqual(told.files.map(({ fileName, off, turns }) => [
        fileName,
        off,
        turns.at(-1).reason,
    ]), [['plate.png', true, 'wrong machine']]);
    await turn(false, 1);
    strict_1.default.deepEqual(await names(priya), ['front.png', 'plate.png']);
}
/** 17. */
async function pumpsForAJob(s, n, j1, 
/** The hour of the first arrival; stock is written down in its order. */
hour = 10) {
    const { priya } = s;
    const at = (later) => ({
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${(0, tasks_repair_world_js_1.dayOf)(8)}T${String(hour + later)}:00:00.000`,
    });
    await s.on(8);
    const part = await priya.create(PART, {
        line_number: '1',
        description: 'Fuel pump',
        needed: '2',
        price: '88',
        charge: '176',
    }, { parent: j1, product: n.pump });
    const bought = async (later) => {
        const order = await priya.create(tasks_repair_steps_js_1.ORDER, { name: 'Pumps for J-1', ...cad }, { supplier: n.supplier, location: n.main });
        const line = await priya.create(`${tasks_repair_steps_js_1.ORDER}_lines`, {
            line_number: '1',
            description: 'Fuel pump',
            ordered: '2',
            unit: 'EA',
            unit_price: '52',
            amount: '104',
        }, { parent: order, product: n.pump, for_jobs: part });
        await priya.move(tasks_repair_steps_js_1.ORDER, order, 'open');
        const arrival = await priya.create(tasks_repair_steps_js_1.ARRIVAL, {
            name: 'Pumps',
            ...cad,
            received_at: at(later),
        }, { purchase_order: order, location: n.main });
        // The office writes what arrived: the tick “Items” of its role lets the
        // rule on the line read the unit of the pump (ROLE-LINE-1).
        const came = await priya.create(`${tasks_repair_steps_js_1.ARRIVAL}_lines`, {
            line_number: '1',
            description: 'Fuel pump',
            received: '2',
            unit: 'EA',
            unit_cost: '52',
        }, {
            parent: arrival,
            product: n.pump,
            origin: line,
            stock_location: n.main,
        });
        await priya.move(tasks_repair_steps_js_1.ARRIVAL, arrival, 'mark_ready');
        await priya.post(`${tasks_repair_steps_js_1.ARRIVAL}_action_receive_stock`, arrival);
        strict_1.default.equal(await s.shelf(n.pump), '2 / 104.00');
        // The order names the job.
        strict_1.default.match(await s.w.page(tasks_repair_steps_js_1.ORDER, order), /J-1/u);
        const bill = await priya.create(tasks_repair_steps_js_1.SUPPLIER_BILL, { name: 'Pumps', ...cad, document_date: (0, tasks_repair_world_js_1.dayOf)(8) }, { supplier: n.supplier });
        await priya.create(`${tasks_repair_steps_js_1.SUPPLIER_BILL}_lines`, {
            line_number: '1',
            billed: '2',
            unit: 'EA',
            price: '52',
            amount: '104',
        }, { parent: bill, request: line, delivery: came, product: n.pump });
        await priya.post(`${tasks_repair_steps_js_1.SUPPLIER_BILL}_action_issue`, bill);
        const paid = await priya.create(tasks_repair_steps_js_1.SUPPLIER_PAYMENT, {
            name: 'Pumps paid',
            ...cad,
            amount: '104',
            document_date: (0, tasks_repair_world_js_1.dayOf)(8),
        }, { supplier: n.supplier });
        await priya.post(`${tasks_repair_steps_js_1.SUPPLIER_PAYMENT}_action_issue`, paid);
        const used = await priya.use('custom_supplier_payment_uses', tasks_repair_steps_js_1.SUPPLIER_PAYMENT, paid, bill, '104');
        return { order, arrival, came, line, bill, paid, used };
    };
    const paidFor = { [BANK]: '-104.00', 1200: '104.00' };
    const before = await s.ledger();
    let one;
    strict_1.default.deepEqual(await s.booked(async () => (one = await bought(0))), paidFor);
    // Undo: payment, bill, and the goods of the arrival go back.
    await priya.release('custom_supplier_payment_uses', tasks_repair_steps_js_1.SUPPLIER_PAYMENT, one.paid, one.used);
    await priya.voided(tasks_repair_steps_js_1.SUPPLIER_PAYMENT, one.paid);
    await priya.voided(tasks_repair_steps_js_1.SUPPLIER_BILL, one.bill);
    const sent = await priya.create(tasks_repair_steps_js_1.SENT, {
        name: 'Pumps back',
        sent_back_at: at(1),
    }, { arrival: one.arrival });
    await priya.create(`${tasks_repair_steps_js_1.SENT}_lines`, { line_number: '1', description: 'Fuel pump', quantity: '2', unit: 'EA' }, { parent: sent, arrival_line: one.came, order_line: one.line });
    await priya.move(tasks_repair_steps_js_1.SENT, sent, 'mark_ready');
    await priya.post(`${tasks_repair_steps_js_1.SENT}_action_move_goods`, sent);
    strict_1.default.equal(await s.shelf(n.pump), '0 / 0.00');
    same(await s.ledger(), before);
    // The order still counts for the job until it is closed.
    await priya.move(tasks_repair_steps_js_1.ORDER, one.order, 'close');
    strict_1.default.deepEqual(await s.booked(() => bought(2)), paidFor);
    strict_1.default.equal(await s.shelf(n.pump), '2 / 104.00');
}
const entries = async (s, id) => (await s.pool.query(`SELECT entry_id::text AS id, revision::int AS revision, state,
              (extract(epoch FROM ended_at-started_at)/3600)::numeric(8,2)::text AS hours
         FROM platform.time_entry_heads WHERE record_id=$1 ORDER BY started_at`, [id])).rows.filter(({ state }) => state === 'closed');
/** 19. */
async function clockTheWork(s, j1) {
    const { ilse, priya } = s;
    const before = await s.ledger();
    const clocked = async (from, to) => {
        await s.on(9, from);
        const { entryId, revision } = (await ilse.invoke(`${tasks_repair_steps_js_1.JOB}_clock_in`, { recordId: j1 })).capabilityResult;
        await s.on(9, to);
        await ilse.invoke(`${tasks_repair_steps_js_1.JOB}_clock_out`, {
            recordId: j1,
            arguments: {
                entryId,
                entryRevision: revision,
                note: 'Pump and filter checked',
            },
        });
        const [one, ...more] = await entries(s, j1);
        strict_1.default.equal(more.length, 0);
        strict_1.default.equal(one.hours, '3.00');
        // In her own list, and on the job, with her name and her note.
        const mine = await ilse.run((view) => (0, my_time_js_1.myTime)(s.w.app.runtime, view, { days: false }));
        strict_1.default.match(JSON.stringify(mine.rows[0]), /Pump and filter checked/u);
        const page = await s.w.page(tasks_repair_steps_js_1.JOB, j1);
        strict_1.default.match(page, /Ilse Crane/u);
        strict_1.default.match(page, /Pump and filter checked/u);
        return one;
    };
    const one = await clocked('09:00', '12:00');
    // Undo, since time can be corrected: the entry is taken off, with a reason.
    await priya.invoke(`${tasks_repair_steps_js_1.JOB}_correct_time`, {
        recordId: j1,
        arguments: {
            act: 'remove',
            entryId: one.id,
            entryRevision: one.revision,
            reason: 'On the wrong job',
        },
    });
    strict_1.default.deepEqual(await entries(s, j1), []);
    await clocked('13:00', '16:00');
    same(await s.ledger(), before);
}
/** What the job page says the parts cost. */
const partsCost = async (s, id) => /Currency Revenue Parts .*?CAD [\d,.]+ ([\d,.]+)/u.exec(await s.w.page(tasks_repair_steps_js_1.JOB, id))?.[1] ?? '0.00';
/** 20. */
async function takeParts(s, n, j1) {
    const { ilse } = s;
    await s.on(10);
    const before = await s.ledger();
    const take = async () => {
        const slip = (await ilse.invoke(local(STOCK.takeOperationId), { recordId: j1 })).readBack.recordId;
        await ilse.post(local(STOCK.issueOperationId), slip);
        return slip;
    };
    const putBack = async (slip, quantity, again) => {
        const [line] = await ilse.list(`${SLIP}_lines`, slip);
        const back = await ilse.invoke(local(STOCK.putBackOperationId), {
            recordId: slip,
            quantities: [{ lineId: line.recordId, quantity }],
            sendAgain: again,
        });
        await ilse.post(local(STOCK.returnOperationId), back.readBack.recordId);
    };
    const round = async (again) => {
        const slip = await take();
        strict_1.default.equal(await s.shelf(n.pump), '0 / 0.00');
        strict_1.default.equal(await partsCost(s, j1), '104.00');
        await putBack(slip, '1', again);
        strict_1.default.equal(await s.shelf(n.pump), '1 / 52.00');
        strict_1.default.equal(await partsCost(s, j1), '52.00');
        const now = await s.ledger();
        strict_1.default.deepEqual([now['1200'], now['5000']], ['52.00', '52.00']);
        return slip;
    };
    const slip = await round(true);
    // Undo: the other one too.
    await putBack(slip, '1', true);
    strict_1.default.equal(await s.shelf(n.pump), '2 / 104.00');
    strict_1.default.equal(await partsCost(s, j1), '0.00');
    same(await s.ledger(), before);
    await round(false);
}
/** 21. */
async function largeEstimate(s, n) {
    const { nora, priya, w } = s;
    await s.on(10, '13:00');
    const before = await s.ledger();
    const approvals = w.app.runtime.recordApprovals;
    const operation = `${tasks_repair_steps_js_1.ESTIMATE}_action_approve`;
    const estimate = async (name, amount) => {
        const id = await priya.create(tasks_repair_steps_js_1.ESTIMATE, { name }, { customer: n.casey });
        await priya.create(`${tasks_repair_steps_js_1.ESTIMATE}_lines`, { line_number: '1', work: 'Repair', amount }, { parent: id });
        return id;
    };
    const amend = async (id, amount) => {
        const [line] = await priya.list(`${tasks_repair_steps_js_1.ESTIMATE}_lines`, id);
        await priya.edit(`${tasks_repair_steps_js_1.ESTIMATE}_lines`, line.recordId, { amount });
    };
    const press = (id) => (0, tasks_repair_world_js_1.refusal)(priya.move(tasks_repair_steps_js_1.ESTIMATE, id, 'approve'));
    const ask = async (id) => {
        const input = await priya.onRecord(tasks_repair_steps_js_1.ESTIMATE, id);
        return priya.run((view) => approvals.submit(view, `${proof_world_js_1.N}operation.${operation}`, input, agent_world_js_1.COMPANY));
    };
    /** Whether this person is offered the yes for this estimate. */
    const offered = async (who, id) => (await who.run((view) => approvals.worklist(view))).filter((one) => one.recordId === id && one.viewerMayDecide);
    const yes = async (id) => {
        await ask(id);
        strict_1.default.equal((await offered(priya, id)).length, 0, 'Priya is offered it');
        const [one] = await offered(nora, id);
        strict_1.default.ok(one, 'Nora is not offered it');
        await nora.run((view) => approvals.decide(view, one.approvalId, 'APPROVED', 'Checked'));
    };
    const NEEDED = /^MODULE_MOVE_APPROVAL_REQUIRED /u;
    const small = await estimate('Small', '980');
    strict_1.default.equal(await press(small), 'done');
    strict_1.default.equal(await priya.state(tasks_repair_steps_js_1.ESTIMATE, small), 'approved');
    const large = await estimate('Large', '1450');
    strict_1.default.match(await press(large), NEEDED);
    await yes(large);
    strict_1.default.equal(await press(large), 'done');
    strict_1.default.equal(await priya.state(tasks_repair_steps_js_1.ESTIMATE, large), 'approved');
    // The limit itself needs her; a cent below does not.
    strict_1.default.match(await press(await estimate('Limit', '1000')), NEEDED);
    strict_1.default.equal(await press(await estimate('Below', '999.99')), 'done');
    // An approved estimate keeps its amount; taken back, 1,020.00 asks Nora.
    strict_1.default.match(await (0, tasks_repair_world_js_1.refusal)(amend(small, '1020')), /^MODULE_OPERATION_PRECONDITION_REFUSED /u);
    await priya.move(tasks_repair_steps_js_1.ESTIMATE, small, 'take_back');
    strict_1.default.equal(await priya.state(tasks_repair_steps_js_1.ESTIMATE, small), 'draft');
    await amend(small, '1020');
    strict_1.default.match(await press(small), NEEDED);
    // A yes to 1,020.00 is none to 1,120.00.
    await yes(small);
    await amend(small, '1120');
    strict_1.default.match(await press(small), NEEDED);
    // Undo, and once more.
    await priya.move(tasks_repair_steps_js_1.ESTIMATE, large, 'take_back');
    strict_1.default.equal(await priya.state(tasks_repair_steps_js_1.ESTIMATE, large), 'draft');
    strict_1.default.match(await press(large), NEEDED, 'the old yes still counts');
    await yes(large);
    strict_1.default.equal(await press(large), 'done');
    same(await s.ledger(), before);
}
const lineAmounts = async (s, type, id) => (await s.priya.list(`${type}_lines`, id))
    .map(({ values }) => Number(values[(0, proof_world_js_1.field)(`${type}_lines_amount`)]).toFixed(2))
    .sort();
const drafted = async (s, operation, id) => (await s.priya.invoke(operation, await s.priya.onRecord(tasks_repair_steps_js_1.JOB, id)))
    .capabilityResult;
const issue = async (s, type, id, day) => {
    await s.priya.edit(type, id, { document_date: (0, tasks_repair_world_js_1.dayOf)(day) });
    await s.priya.post(`${type}_action_issue`, id);
};
/** 24. */
async function billTheRepair(s, n, j1) {
    const { ilse, priya } = s;
    await s.on(12);
    const before = await s.ledger();
    const done = async () => {
        const { documentId } = await drafted(s, TAKEN, j1);
        const time = await drafted(s, TIME, j1);
        strict_1.default.ok(documentId);
        strict_1.default.equal(time.documentId, documentId, 'two invoices');
        strict_1.default.deepEqual(await lineAmounts(s, tasks_repair_steps_js_1.BILL, documentId), [
            '285.00',
            '88.00',
        ]);
        strict_1.default.deepEqual(await s.booked(() => issue(s, tasks_repair_steps_js_1.BILL, documentId, 12)), {
            1100: '373.00',
            4000: '-373.00',
        });
        const paid = await priya.create(tasks_repair_steps_js_1.PAYMENT, { name: 'Paid', ...cad, amount: '373', document_date: (0, tasks_repair_world_js_1.dayOf)(12) }, { customer: n.casey });
        await priya.post(`${tasks_repair_steps_js_1.PAYMENT}_action_issue`, paid);
        const used = await priya.use('custom_job_payment_uses', tasks_repair_steps_js_1.PAYMENT, paid, documentId, '373');
        return { bill: documentId, paid, used };
    };
    let one;
    const paid = await s.booked(async () => (one = await done()));
    // Casey owes 0.00: nothing is left on 1100.
    strict_1.default.deepEqual(paid, { 1050: '373.00', 4000: '-373.00' });
    strict_1.default.equal(await partsCost(s, j1), '52.00');
    strict_1.default.match(await (0, tasks_repair_world_js_1.refusal)(ilse.read(tasks_repair_steps_js_1.BILL, one.bill)), DENIED);
    strict_1.default.match(await (0, tasks_repair_world_js_1.refusal)(ilse.list(tasks_repair_steps_js_1.BILL)), DENIED);
    // Undo: the payment and the invoice void; the job can be billed again.
    await priya.release('custom_job_payment_uses', tasks_repair_steps_js_1.PAYMENT, one.paid, one.used);
    await priya.voided(tasks_repair_steps_js_1.PAYMENT, one.paid);
    await priya.voided(tasks_repair_steps_js_1.BILL, one.bill);
    same(await s.ledger(), before);
    strict_1.default.deepEqual(await s.booked(async () => (one = await done())), paid);
    return one.bill;
}
/** 26. */
async function forgottenHour(s, n) {
    const { ilse, priya } = s;
    await s.on(15);
    const j2 = await job(s, n, 'J-2', n.ruben);
    await ilse.move(tasks_repair_steps_js_1.JOB, j2, 'open');
    const add = {
        recordId: j2,
        arguments: {
            act: 'add',
            workerRecordId: n.hers,
            startedAt: `${(0, tasks_repair_world_js_1.dayOf)(14)}T13:00`,
            endedAt: `${(0, tasks_repair_world_js_1.dayOf)(14)}T15:00`,
            reason: 'Forgot to clock in',
        },
    };
    // The right to correct time is one for everybody's: the office has it.
    strict_1.default.match(await (0, tasks_repair_world_js_1.refusal)(ilse.invoke(`${tasks_repair_steps_js_1.JOB}_correct_time`, add)), DENIED);
    await priya.invoke(`${tasks_repair_steps_js_1.JOB}_correct_time`, add);
    const lasts = async (to, reason) => {
        const [entry] = await entries(s, j2);
        await priya.invoke(`${tasks_repair_steps_js_1.JOB}_correct_time`, {
            recordId: j2,
            arguments: {
                act: 'correct',
                entryId: entry.id,
                entryRevision: entry.revision,
                startedAt: `${(0, tasks_repair_world_js_1.dayOf)(14)}T13:00`,
                endedAt: `${(0, tasks_repair_world_js_1.dayOf)(14)}T${to}`,
                reason,
            },
        });
    };
    const hours = async () => (await entries(s, j2)).map((one) => one.hours);
    strict_1.default.deepEqual(await hours(), ['2.00']);
    const page = await s.w.page(tasks_repair_steps_js_1.JOB, j2);
    strict_1.default.match(page, /Forgot to clock in/u);
    strict_1.default.match(page, /Priya Holt/u);
    const { documentId } = await drafted(s, TIME, j2);
    strict_1.default.deepEqual(await lineAmounts(s, tasks_repair_steps_js_1.BILL, documentId), ['190.00']);
    // A second press adds nothing.
    await (0, tasks_repair_world_js_1.refusal)(drafted(s, TIME, j2));
    strict_1.default.deepEqual(await lineAmounts(s, tasks_repair_steps_js_1.BILL, documentId), ['190.00']);
    // Undo before issue.
    await lasts('14:30', 'Left earlier');
    strict_1.default.deepEqual(await hours(), ['1.50']);
    await drafted(s, TIME, j2);
    strict_1.default.deepEqual(await lineAmounts(s, tasks_repair_steps_js_1.BILL, documentId), ['142.50']);
    await lasts('15:00', 'Two hours after all');
    await drafted(s, TIME, j2);
    strict_1.default.deepEqual(await s.booked(() => issue(s, tasks_repair_steps_js_1.BILL, documentId, 15)), {
        1100: '190.00',
        4000: '-190.00',
    });
    const owed = await s.ledger();
    strict_1.default.match(await (0, tasks_repair_world_js_1.refusal)(drafted(s, TIME, j2)), /No new time to bill/u);
    // After issue only by a credit, and that is taken back too.
    await lasts('14:30', 'Left earlier');
    strict_1.default.match(await (0, tasks_repair_world_js_1.refusal)(drafted(s, TIME, j2)), /2 h was billed, it is now 1 h 30 min\..* CAD 47\.50 was billed too much/u);
    const { drafted: credits } = await drafted(s, `${tasks_repair_steps_js_1.JOB}_time_back_generate`, j2);
    strict_1.default.equal(credits.length, 1);
    strict_1.default.deepEqual(await s.booked(() => issue(s, tasks_repair_steps_js_1.CREDIT, credits[0], 15)), {
        1100: '-47.50',
        4000: '47.50',
    });
    await priya.voided(tasks_repair_steps_js_1.CREDIT, credits[0]);
    await lasts('15:00', 'Two hours after all');
    strict_1.default.match(await (0, tasks_repair_world_js_1.refusal)(drafted(s, TIME, j2)), /No new time to bill/u);
    same(await s.ledger(), owed);
}
/** 27. */
async function serviceDue(s, n) {
    const { ilse, w } = s;
    await s.on(16);
    const before = await s.ledger();
    const due = async () => {
        const answer = (await ilse.run((view) => w.app.runtime.dueAgain.read(view, { company: agent_world_js_1.COMPANY })));
        const row = answer.rows.find(({ record }) => record.id === n.generator);
        return [row.status, row.use?.reading, row.use?.dueAt, row.use?.left];
    };
    const reading = await ilse.create(tasks_repair_steps_js_1.READING, { name: 'Meter', read_on: (0, tasks_repair_world_js_1.dayOf)(tasks_repair_world_js_1.DAY_OF_STOCK), hours: '1262' }, { machine: n.generator });
    const over = ['overdue', '1262', '1250', '-12'];
    strict_1.default.deepEqual(await due(), over);
    // Undo: it was 1,226.
    await ilse.edit(tasks_repair_steps_js_1.READING, reading, { hours: '1226' });
    strict_1.default.deepEqual(await due(), ['later', '1226', '1250', '24']);
    await ilse.edit(tasks_repair_steps_js_1.READING, reading, { hours: '1262' });
    strict_1.default.deepEqual(await due(), over);
    const service = await ilse.create(tasks_repair_steps_js_1.SERVICE, { name: 'Service', done_on: (0, tasks_repair_world_js_1.dayOf)(tasks_repair_world_js_1.DAY_OF_STOCK), hours: '1262' }, { machine: n.generator });
    await ilse.move(tasks_repair_steps_js_1.SERVICE, service, 'finish');
    strict_1.default.deepEqual(await due(), ['later', '1262', '1512', '250']);
    same(await s.ledger(), before);
}
/** 29. */
async function complaint(s, n, kept) {
    const { nora, priya } = s;
    await s.on(18);
    const before = await s.ledger();
    const story = 'J-1 took too long';
    const c1 = await priya.create(tasks_repair_steps_js_1.CASE, { name: 'C-1', story }, { customer: n.casey, job: kept.j1 });
    strict_1.default.equal(await priya.state(tasks_repair_steps_js_1.CASE, c1), 'open');
    const labour = (await priya.list(`${tasks_repair_steps_js_1.BILL}_lines`, kept.bill)).find(({ values }) => Number(values[(0, proof_world_js_1.field)(`${tasks_repair_steps_js_1.BILL}_lines_amount`)]) === 285);
    const done = async () => {
        const credit = await priya.create(tasks_repair_steps_js_1.CREDIT, { name: 'Took too long', ...cad }, { customer: n.casey, invoice: kept.bill });
        await priya.create(`${tasks_repair_steps_js_1.CREDIT}_lines`, { line_number: '1', amount: '45' }, { parent: credit, invoice_line: labour.recordId });
        await issue(s, tasks_repair_steps_js_1.CREDIT, credit, 18);
        const refund = await priya.create(tasks_repair_steps_js_1.BACK, { name: 'Paid back', ...cad, amount: '45', document_date: (0, tasks_repair_world_js_1.dayOf)(18) }, { customer: n.casey });
        const applicationId = (0, node_crypto_1.randomUUID)();
        await priya.post(`${tasks_repair_steps_js_1.BACK}_action_issue`, refund, {
            applicationId,
            source: credit,
        });
        await priya.move(tasks_repair_steps_js_1.CASE, c1, 'close');
        strict_1.default.equal(await nora.state(tasks_repair_steps_js_1.CASE, c1), 'closed');
        return { credit, refund, applicationId };
    };
    const change = { [BANK]: '-45.00', 4000: '45.00' };
    let one;
    strict_1.default.deepEqual(await s.booked(async () => (one = await done())), change);
    strict_1.default.equal(await revenue(s, kept.j1), '328.00');
    // Undo: the refund, then the credit; the case is opened again.
    await priya.release('custom_credit_refund_uses', tasks_repair_steps_js_1.CREDIT, one.credit, one.applicationId);
    await priya.voided(tasks_repair_steps_js_1.BACK, one.refund);
    await priya.voided(tasks_repair_steps_js_1.CREDIT, one.credit);
    same(await s.ledger(), before);
    strict_1.default.equal(await revenue(s, kept.j1), '373.00');
    await priya.move(tasks_repair_steps_js_1.CASE, c1, 'open_again');
    strict_1.default.equal(await priya.state(tasks_repair_steps_js_1.CASE, c1), 'open');
    strict_1.default.deepEqual(await s.booked(done), change);
}
/** What the page of a job says was billed, less what was credited. */
const revenue = async (s, id) => /Billed Posted cost All cost Margin CAD ([\d,.]+)/u.exec(await s.w.page(tasks_repair_steps_js_1.JOB, id))?.[1] ?? '0.00';
/** What all ten left: Ruben owes 190.00, and one pump lies on the shelf. */
async function atTheEnd(s, n) {
    strict_1.default.deepEqual(await s.ledger(), {
        1010: '-149.00',
        1050: '373.00',
        1100: '190.00',
        1200: '52.00',
        4000: '-518.00',
        5000: '52.00',
    });
    strict_1.default.equal(await s.shelf(n.pump), '1 / 52.00');
}
