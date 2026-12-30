"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NUMBERS = void 0;
exports.partOfProject = partOfProject;
exports.framesIntoStock = framesIntoStock;
exports.shippedInTwo = shippedInTwo;
exports.oneForOurselves = oneForOurselves;
/**
 * TASKS-MAKING: tasks 32 to 35 of the forty: a project billed in part, the
 * frames into stock with their numbers, shipped in two parts, and one of them
 * for ourselves. Each with the text's own amounts, taken back and done again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_names_js_1 = require("./proof-names.js");
const tasks_making_shop_js_1 = require("./tasks-making-shop.js");
const tasks_making_goods_js_1 = require("./tasks-making-goods.js");
const tasks_making_world_js_1 = require("./tasks-making-world.js");
const amountsOf = async (s, type, id) => (await s.lines(type, id))
    .map(({ values }) => Number(values[(0, proof_names_js_1.field)(`${type}_lines_amount`)]).toFixed(2))
    .sort();
const sum = (all) => all.reduce((one, more) => one + Number(more), 0).toFixed(2);
const balance = async (s, type, id) => Number(await s.value(type, id, 'balance')).toFixed(2);
/** 32: 30 % of a project of 5,000.00 in two phases. */
async function partOfProject(s) {
    await s.day(20);
    const { nora } = s;
    const elm = await s.party('Elm Yard');
    const project = await nora.create(tasks_making_shop_js_1.PROJECT, { name: 'Canopy', currency: 'CAD' }, { customer: elm });
    const phases = [];
    for (const [n, phase, agreed] of [
        ['1', 'Design', '1000'],
        ['2', 'Build', '4000'],
    ])
        phases.push(await nora.create(tasks_making_shop_js_1.PHASE, { line_number: n, phase, agreed }, { parent: project }));
    strict_1.default.equal(Number(await s.value(tasks_making_shop_js_1.PROJECT, project, 'agreed_price')), 5000);
    const upTo = async (percent) => (await nora.press(`${tasks_making_shop_js_1.PROJECT}_customer_invoices_generate`, {
        ...(await nora.onRecord(tasks_making_shop_js_1.PROJECT, project)),
        shares: phases.map((lineId) => ({ lineId, upTo: percent })),
    })).capabilityResult;
    /** "Billed so far" of each phase, and the project's two totals. */
    const shown = async () => {
        const page = await nora.page(tasks_making_shop_js_1.PROJECT, project);
        const total = (label) => new RegExp(`${label} ([\\d,.]+) CAD`, 'u')
            .exec(page)?.[1]
            ?.replaceAll(',', '');
        return {
            percents: [...page.matchAll(/Billed so far (\d+) %/gu)].map(([, one]) => one),
            billed: total('Billed in all'),
            toGo: total('To go'),
        };
    };
    const before = await s.books();
    const once = async () => {
        const { documentId } = await upTo('30');
        await nora.edit(tasks_making_shop_js_1.INVOICE, documentId, { document_date: s.date() });
        await nora.post(`${tasks_making_shop_js_1.INVOICE}_action_issue`, documentId);
        return documentId;
    };
    const first = await once();
    const billed = await s.books();
    const amounts = await amountsOf(s, tasks_making_shop_js_1.INVOICE, first);
    const at30 = await shown();
    // 80 % more than the 30 % that are billed.
    const tooMuch = await (0, tasks_making_world_js_1.said)(upTo('110'));
    await nora.voided(tasks_making_shop_js_1.INVOICE, first);
    const undone = await s.books();
    const at0 = await shown();
    const again = await once();
    return {
        before,
        billed,
        amounts,
        at30,
        tooMuch,
        undone,
        at0,
        owed: await balance(s, tasks_making_shop_js_1.INVOICE, again),
        after: await s.books(),
    };
}
exports.NUMBERS = ['F-001', 'F-002', 'F-003', 'F-004', 'F-005'];
/** 33: 75.00 of galvanising, and five frames with their numbers. */
async function framesIntoStock(s, of, work) {
    await s.day(24);
    await s.works(tasks_making_goods_js_1.FLOOR);
    const omar = s.other;
    const zinc = await s.party('Galvaniser');
    const stands = async () => ({
        frames: await s.shelf(of.frame),
        books: await s.books(),
        cost: await (0, tasks_making_goods_js_1.costOn)(s, work),
    });
    const before = await stands();
    const bill = await omar.create(tasks_making_shop_js_1.OTHER, { name: 'Galvanising', currency: 'CAD', document_date: s.date() }, { supplier: zinc });
    await omar.create(`${tasks_making_shop_js_1.OTHER}_lines`, { line_number: '1', item: 'Galvanising', amount: '75' }, { parent: bill, work_order: work });
    await omar.post(`${tasks_making_shop_js_1.OTHER}_action_issue`, bill);
    const billed = await stands();
    /** "Finish" and "Put into stock": the five frames with their numbers, typed
     * by Omar and put into stock with one yes (NUMBERS-MANY-1, ROLE-LINE-1). */
    const finish = async () => {
        const made = await omar.create(tasks_making_shop_js_1.FINISHED, { name: 'Finished frames', finished_at: s.moment() }, { made_on: work });
        for (const [k, number] of exports.NUMBERS.entries())
            await omar.create(`${tasks_making_shop_js_1.FINISHED}_lines`, {
                line_number: String(k + 1),
                quantity: '1',
                unit: 'EA',
                lot_or_serial_number: number,
            }, { parent: made, item: of.frame, stock_location: s.place });
        await omar.move(tasks_making_shop_js_1.FINISHED, made, 'mark_ready');
        await omar.post((0, tasks_making_world_js_1.local)(tasks_making_shop_js_1.FINISH.finish), made);
        return made;
    };
    const made = await finish();
    const finished = await stands();
    /** Some of them out of stock again, with one yes. */
    const takeOut = async (lines) => {
        const undo = await omar.create(tasks_making_shop_js_1.UNDONE, { name: 'Taken out again', taken_out_at: s.moment() }, { finish: made });
        for (const [k, line] of lines.entries())
            await omar.create(`${tasks_making_shop_js_1.UNDONE}_lines`, { line_number: String(k + 1), quantity: '1', unit: 'EA' }, { parent: undo, finished_line: line.recordId });
        await omar.move(tasks_making_shop_js_1.UNDONE, undo, 'mark_ready');
        await omar.post((0, tasks_making_world_js_1.local)(tasks_making_shop_js_1.FINISH.undoFinish), undo);
    };
    const [last, ...others] = [...(await s.lines(tasks_making_shop_js_1.FINISHED, made))].reverse();
    await takeOut([last]);
    const four = await s.shelf(of.frame);
    await takeOut(others);
    const undone = await stands();
    await finish();
    return {
        before,
        billed,
        four,
        finished,
        undone,
        again: await stands(),
    };
}
const SOLD = (0, index_js_1.deriveLineStockIds)((0, proof_names_js_1.entity)(`${tasks_making_shop_js_1.SALE}_lines`));
/** 34: three frames on day 25 and one on day 27, billed, and one back. */
async function shippedInTwo(s, of, sale) {
    await s.day(25);
    await s.works(tasks_making_goods_js_1.FLOOR);
    const omar = s.other;
    const [line] = await s.lines(tasks_making_shop_js_1.SALE, sale);
    const ship = async (numbers) => {
        const slip = (await omar.press((0, tasks_making_world_js_1.local)(SOLD.takeOperationId), {
            recordId: sale,
            quantities: numbers.map((trackingNumber) => ({
                lineId: line.recordId,
                quantity: '1',
                trackingNumber,
            })),
        })).readBack.recordId;
        await omar.post((0, tasks_making_world_js_1.local)(SOLD.issueOperationId), slip);
        return slip;
    };
    const owed = async (who) => {
        const page = await who.page(tasks_making_shop_js_1.SALE, sale);
        return page.slice(page.indexOf('Order lines taken and still owed'));
    };
    const stands = async () => ({
        frames: await s.shelf(of.frame),
        books: await s.books(),
        // Line, unit, ordered, taken, put back, still owed.
        owed: /Frame EA \d+ \d+ \d+ (\d+) /u.exec(await owed(s.nora))?.[1],
    });
    const before = await stands();
    await ship(['F-001', 'F-002', 'F-003']);
    const day25 = await stands();
    await s.day(27);
    const last = await ship(['F-004']);
    const { documentId: invoice } = (await omar.press(`${tasks_making_shop_js_1.SALE}_customer_invoices_generate`, await omar.onRecord(tasks_making_shop_js_1.SALE, sale))).capabilityResult;
    await omar.edit(tasks_making_shop_js_1.INVOICE, invoice, { document_date: s.date() });
    await omar.post(`${tasks_making_shop_js_1.INVOICE}_action_issue`, invoice);
    const day27 = await stands();
    const told = await owed(omar);
    const total = sum(await amountsOf(s, tasks_making_shop_js_1.INVOICE, invoice));
    const owes = await balance(s, tasks_making_shop_js_1.INVOICE, invoice);
    // One comes back, and its 310.00 is credited.
    const slipLines = await s.lines(`${tasks_making_shop_js_1.SALE}_lines_stock_slip`, last);
    const back = async (sendAgain) => {
        const made = await omar.press((0, tasks_making_world_js_1.local)(SOLD.putBackOperationId), {
            recordId: last,
            quantities: slipLines.map(({ recordId }) => ({
                lineId: recordId,
                quantity: '1',
            })),
            sendAgain,
        });
        await omar.post((0, tasks_making_world_js_1.local)(SOLD.returnOperationId), made.readBack.recordId);
    };
    await back(true);
    const older = new Set((await s.all(tasks_making_shop_js_1.CREDIT)).map(({ recordId }) => recordId));
    await omar.press(`${tasks_making_shop_js_1.SALE}_credit_notes_generate`, await omar.onRecord(tasks_making_shop_js_1.SALE, sale));
    const credit = (await s.all(tasks_making_shop_js_1.CREDIT)).find(({ recordId }) => !older.has(recordId)).recordId;
    await omar.edit(tasks_making_shop_js_1.CREDIT, credit, { document_date: s.date() });
    await omar.post(`${tasks_making_shop_js_1.CREDIT}_action_issue`, credit);
    const returned = await stands();
    const credited = sum(await amountsOf(s, tasks_making_shop_js_1.CREDIT, credit));
    // Once more: the credit taken back, and the frame shipped again.
    await omar.voided(tasks_making_shop_js_1.CREDIT, credit);
    await ship(['F-004']);
    return {
        before,
        day25,
        day27,
        total,
        owes,
        returned,
        credited,
        again: await stands(),
        told,
        owesAgain: await balance(s, tasks_making_shop_js_1.INVOICE, invoice),
    };
}
/** 35: how far a frame of our own goes today. */
async function oneForOurselves(s, of) {
    await s.day(29);
    const { nora } = s;
    const task = async (step, args) => nora.press(`bookkeeping_fixed_asset_${step}`, await nora.onRecord('legal_entity', s.company, args));
    const stands = async () => ({
        frames: await s.shelf(of.frame),
        books: await s.books(),
    });
    const nextMonth = (() => {
        const d = new Date(`${(0, tasks_making_world_js_1.dayOf)(1)}T00:00:00Z`);
        d.setUTCMonth(d.getUTCMonth() + 1);
        return d.toISOString().slice(0, 10);
    })();
    await task('accounts', {
        accumulatedAccountCode: '1590',
        expenseAccountCode: '6200',
        disposalAccountCode: '6000',
    });
    const register = (entryNumber, lineNumber) => task('register', {
        description: 'Frame F-005',
        entryNumber,
        lineNumber,
        inService: nextMonth,
        lifeMonths: '24',
        residual: '0',
    });
    const line = async (sql, given) => (await s.pool.query(`SELECT x.entry_number::text AS entry, l.line_number::text AS line
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE l.side='D' AND ${sql} ORDER BY x.entry_number DESC LIMIT 1`, given)).rows[0];
    const before = await stands();
    // The frame as it stands: the entry that brought it into stock.
    const stock = await line("a.account_code='1200' AND x.reason_code='stock.finished'", []);
    const direct = await (0, tasks_making_world_js_1.said)(register(stock.entry, stock.line));
    // By hand: taken out of stock by an order to ourselves that is never billed
    // (a work order holds its parts, and cannot hold numbered goods), moved to
    // Equipment by a journal, and that journal put in service.
    const own = await nora.create(tasks_making_shop_js_1.SALE, { name: 'For ourselves', currency: 'CAD' }, { customer: await s.party('Our own shop'), location: s.place });
    const part = await nora.create(`${tasks_making_shop_js_1.SALE}_lines`, {
        line_number: '1',
        description: 'Frame',
        ordered: '1',
        unit_price: '0',
        amount: '0',
    }, { parent: own, product: of.frame });
    await nora.move(tasks_making_shop_js_1.SALE, own, 'open');
    const take = async () => {
        const slip = (await nora.press((0, tasks_making_world_js_1.local)(SOLD.takeOperationId), {
            recordId: own,
            quantities: [{ lineId: part, quantity: '1', trackingNumber: 'F-005' }],
        })).readBack.recordId;
        await nora.post((0, tasks_making_world_js_1.local)(SOLD.issueOperationId), slip);
        return slip;
    };
    const journal = async (debit, credit) => {
        const draft = (0, node_crypto_1.randomUUID)();
        const f = (name) => (0, proof_names_js_1.field)(`bookkeeping_draft_${name}`);
        await nora.press('bookkeeping_draft_create', {
            recordId: draft,
            legalEntityId: s.company,
            relations: {},
            values: {
                [f('kind')]: `${proof_names_js_1.N}option.bookkeeping_draft_kind_manual`,
                [f('currency')]: 'CAD',
                [f('date')]: s.date(),
                [f('memo')]: 'Frame F-005 for ourselves',
            },
        });
        for (const [k, [account, side]] of [
            [debit, 'debit'],
            [credit, 'credit'],
        ].entries())
            await nora.press('bookkeeping_draft_line_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: s.company,
                relations: { [(0, proof_names_js_1.relation)('bookkeeping_draft_line_draft')]: draft },
                values: {
                    [f('line_number')]: String(k + 1),
                    [f('line_account_code')]: account,
                    [f('line_side')]: `${proof_names_js_1.N}option.bookkeeping_draft_line_side_${side}`,
                    [f('line_amount')]: '96.9',
                },
            });
        await nora.press('bookkeeping_draft_ready', await nora.onRecord('bookkeeping_draft', draft));
        await nora.post('bookkeeping_draft_post', draft);
    };
    const assets = async () => (await s.pool.query(`SELECT '#'||n.asset_number||' '||to_char(a.cost/100.0,'FM990.00')||
                CASE WHEN a.withdrawn_at IS NULL THEN '' ELSE ' taken back' END AS asset
           FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id,environment_id,company_id,asset_id) ORDER BY n.asset_number`)).rows.map(({ asset }) => asset);
    /** What a run of a month would post, as its review shows it. */
    const depreciation = async (month) => {
        const [row] = await s.scoped('SELECT north_star_internal.fixed_asset_run_plan($1,$2) AS plan', [
            s.company,
            month.slice(0, 7),
        ]);
        return row.plan.rows.map(({ shown }) => shown ?? '0.00');
    };
    const once = async () => {
        const slip = await take();
        const taken = await stands();
        await journal('1500', '5000');
        const cost = await line("a.account_code='1500'", []);
        await register(cost.entry, cost.line);
        return {
            slip,
            taken,
            after: await stands(),
            assets: await assets(),
            thisMonth: await depreciation((0, tasks_making_world_js_1.dayOf)(1)),
            nextMonth: await depreciation(nextMonth),
        };
    };
    const first = await once();
    // Undo, before the first depreciation: out of the register, the journal the
    // other way round, and the frame back on the shelf.
    await task('register', {
        description: null,
        entryNumber: null,
        lineNumber: null,
        inService: null,
        lifeMonths: null,
        residual: null,
        withdrawAssetNumber: '1',
    });
    await journal('5000', '1500');
    const [taken] = await s.lines(`${tasks_making_shop_js_1.SALE}_lines_stock_slip`, first.slip);
    const back = await nora.press((0, tasks_making_world_js_1.local)(SOLD.putBackOperationId), {
        recordId: first.slip,
        quantities: [{ lineId: taken.recordId, quantity: '1' }],
        sendAgain: true,
    });
    await nora.post((0, tasks_making_world_js_1.local)(SOLD.returnOperationId), back.readBack.recordId);
    const undone = await stands();
    return { before, direct, first, undone, again: await once() };
}
