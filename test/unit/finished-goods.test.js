"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const published_posting_requirements_js_1 = require("../../packages/customization/src/published-posting-requirements.js");
const last_function_text_js_1 = require("../helpers/last-function-text.js");
const finish_designs_js_1 = require("../helpers/finish-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const base = (0, finish_designs_js_1.finishBase)();
const made = (0, finish_designs_js_1.finishDesign)();
const names = { label: 'Finished goods', undoLabel: 'Finish undone' };
const boxes = {
    finishedGoods: {
        ...names,
        makes: {
            item: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`),
            quantity: `${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.JOB}_how_many`,
        },
    },
};
const change = (0, index_js_2.draftRecordAdditions)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), boxes);
const operation = (of, id) => of.operations.find((o) => o.operationId === id);
(0, node_test_1.default)('MAKE-STOCK-1: the box adds two documents and nothing the record type had changes', () => {
    strict_1.default.ok(change);
    for (const key of ['entities', 'operations', 'fields', 'relations'])
        for (const row of base[key])
            strict_1.default.ok(made[key].some((r) => JSON.stringify(r) === JSON.stringify(row)), `${key} of the design changed: ${JSON.stringify(row).slice(0, 200)}`);
    strict_1.default.equal(made.entities.length, 
    // Two documents, each with its lines.
    base.entities.length + 4);
    strict_1.default.deepEqual((0, index_js_2.savedRecordAdditions)(base, (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(change))), { target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), boxes }, 'a saved draft does not open with the same choice');
    strict_1.default.equal((0, index_js_2.recordAdditionOffers)(made, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB))?.finishedGoods?.state, 'present');
    // It is never drafted together with another box, or for a wrong choice.
    for (const wrong of [
        { ...boxes, recordCost: true },
        { finishedGoods: { ...names, undoLabel: names.label } },
        { finishedGoods: { ...names, label: ' ' } },
        { finishedGoods: { ...names, addCost: finish_designs_js_1.IDS.finish } },
        {
            finishedGoods: {
                ...names,
                makes: { ...boxes.finishedGoods.makes, quantity: finish_designs_js_1.IDS.finish },
            },
        },
    ])
        strict_1.default.equal((0, index_js_2.draftRecordAdditions)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), wrong), null, JSON.stringify(wrong));
});
(0, node_test_1.default)('MAKE-STOCK-1: a design without it needs no newer server, one with it does', () => {
    const floor = (a) => Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(a));
    strict_1.default.ok(floor(base) < 201);
    strict_1.default.equal(floor(made), 201);
});
(0, node_test_1.default)('MAKE-STOCK-1: enabling a finish asks for no cost of sales account', () => {
    // The setup refuses that account for an action that does not issue stock, so
    // naming it here would leave the owner with an action nobody can enable.
    const { operations } = (0, index_js_1.normalizeApplicationPackage)(made);
    for (const id of [finish_designs_js_1.IDS.finish, finish_designs_js_1.IDS.undoFinish]) {
        const needed = JSON.stringify((0, published_posting_requirements_js_1.publishedPostingRoles)({ operations }, id));
        strict_1.default.match(needed, /inventoryAsset/u);
        strict_1.default.ok(!needed.includes('costOfSales'), needed);
    }
});
(0, node_test_1.default)('MAKE-STOCK-1: a forged binding is refused', () => {
    const forged = (edit) => {
        const copy = structuredClone((0, index_js_1.normalizeApplicationPackage)(made));
        const finish = operation(copy, finish_designs_js_1.IDS.finish);
        const block = finish.documentPosting;
        edit?.(block.gathers, block);
        // Only this declaration is under test.
        copy.operations = copy.operations.filter((o) => o === finish || !o.documentPosting);
        return (0, document_posting_js_1.documentPostingDeclarationProblem)(copy, {
            engines: document_posting_engines_js_1.DOCUMENT_POSTING_ENGINES,
            targetFamily: (id) => id.split(':entity.')[1] ?? null,
            storedLink: () => true,
            companyOwnedEntity: () => true,
            companyScopedRelation: () => true,
        })?.reason;
    };
    strict_1.default.equal(forged(), undefined);
    for (const [what, edit] of [
        ['another item link', (g) => (g.item = (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_customer`))],
        ['a number of another record', (g) => (g.quantity = g.usedFor)],
        ['for how many, elsewhere', (g) => (g.usedFor = g.quantity)],
        ['no right to add cost', (g) => (g.addCost = finish_designs_js_1.IDS.finish)],
    ])
        strict_1.default.equal(forged(edit), 'gathers', what);
});
(0, node_test_1.default)('MAKE-STOCK-1: no step list finishes goods beside another posting', () => {
    // One finish is one entry, confirmed by itself. A move that takes the parts
    // and finishes in one press would post two: it is not offered as a step, and
    // the compiler refuses it by rule M8 (linked-step-move.test.ts).
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(made))
        .linkedSteps ?? [];
    const jobs = targets.find((t) => t.entityId === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
    strict_1.default.ok(jobs, 'jobs list no step at all');
    for (const id of [finish_designs_js_1.IDS.finish, finish_designs_js_1.IDS.undoFinish]) {
        strict_1.default.ok(!JSON.stringify(targets).includes(id), `${id} is a step`);
        strict_1.default.throws(() => (0, index_js_2.draftLinkedStep)(targets, {
            kind: 'addLinkedStep',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            action: jobs.moves[0].action,
            operation: id,
        }), /Choose one of the listed steps of Jobs/u);
    }
});
(0, node_test_1.default)('MAKE-STOCK-1: the approver reads whose cost it is and which rights it asks', () => {
    const said = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: base,
        to: made,
        storage: [],
    }).lines.join('\n');
    strict_1.default.match(said, /Nothing else counts, and hours of own staff are not in it/u);
    strict_1.default.match(said, /It asks for two rights: this one, and "Add /u);
    strict_1.default.match(said, /the exact mirror of its entry/u);
});
(0, node_test_1.default)('MAKE-STOCK-1: the drafter proposes the form’s own change', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(base);
    let turn = 0;
    let listed = '';
    const ask = async (choice) => {
        turn = 0;
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareJournalCostObject'] },
            },
            {
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: {
                        kind: 'recordAdditions',
                        target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                        ...choice,
                    },
                },
            },
        ];
        return (await (0, index_js_2.draftPatchFromRequest)({
            modelId: 'finished-goods-scripted',
            next({ system }) {
                listed = system;
                const answer = answers[turn];
                turn += 1;
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer ? [{ id: `a${String(turn)}`, ...answer }] : [],
                });
            },
        }, 'What a job makes goes into stock at what it cost', (0, index_js_2.customizationTargets)(definition), {
            definition,
            maximumRepairs: 0,
            receiptReadable: (0, index_js_2.staffLineReferenceTargets)(base),
        }));
    };
    const result = await ask(boxes);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, index_js_2.CustomizationPatchSchema.parse(change));
    strict_1.default.ok(listed.includes('"finishedGoods":'));
    const other = await ask({
        finishedGoods: {
            ...names,
            makes: {
                ...boxes.finishedGoods.makes,
                item: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_customer`),
            },
        },
    });
    strict_1.default.equal(other.status, 'invalid');
});
const plan = (over = {}) => ({
    act: 'finish',
    digest: 'd',
    quantity: '1',
    planned: '1',
    finished: '0',
    remaining: '1',
    currency: 'CAD',
    scale: 2,
    held: '12500',
    amount: '12500',
    left: '0',
    usedFor: '1',
    short: 0,
    other: [],
    date: '2026-01-02',
    accounts: [
        { code: '5000', label: 'Cost of sales', held: '8000', share: '8000' },
        { code: '6000', label: 'Expense', held: '4500', share: '4500' },
    ],
    parts: [{ id: 'one', amount: '12500' }],
    ...over,
});
const words = { item: 'frame', place: 'Main store', record: 'Job 1' };
(0, node_test_1.default)('MAKE-STOCK-1: a person reads the amount, where it comes from and what is not in it', () => {
    strict_1.default.equal((0, index_js_1.finishSentence)(plan(), words), '1 frame into Main store at CAD 125.00. Job 1 holds CAD 125.00 of cost. Debit inventory CAD 125.00; credit Cost of sales (5000) CAD 80.00, Expense (6000) CAD 45.00, on Job 1. Hours of your own staff are not in this cost: they are not in the books.');
    const two = (0, index_js_1.finishSentence)(plan({
        quantity: '2',
        planned: '5',
        remaining: '5',
        usedFor: '5',
        amount: '5000',
        left: '7500',
        short: 1,
        other: [{ entry: 12, currency: 'CAD', scale: 2, amount: '6000' }],
    }), words);
    strict_1.default.match(two, /counts for 5 of the 5 still to finish, and these are 2 of them; CAD 75\.00 stays on Job 1/u);
    strict_1.default.match(two, /1 item of its list was taken less than the list needs/u);
    strict_1.default.match(two, /Not counted: CAD 60\.00 \(entry 12\)\./u);
    // Without the right to read journals: that there is one, and no more.
    const without = (0, index_js_1.finishSentence)(plan({ other: 'withheld' }), words);
    strict_1.default.match(without, /Something else is booked on this record/u);
    strict_1.default.ok(!/entry \d|60\.00/u.test(without), without);
    strict_1.default.match((0, index_js_1.finishUndoSentence)({
        ...plan(),
        act: 'undo',
        additions: [{ addition: 'a', movement: 'm', amount: '12500' }],
        whole: 'e',
    }, 'Job 1'), /^1 taken out of stock again, with the CAD 125\.00 they went in at\./u);
});
(0, node_test_1.default)('NUMBERS-MANY-1: what each of several takes stands in the sentence', () => {
    const said = (amounts, lots = false) => (0, index_js_1.finishSentence)(plan({
        quantity: String(amounts.length),
        planned: String(amounts.length),
        remaining: String(amounts.length),
        usedFor: String(amounts.length),
        parts: amounts.map((amount, n) => ({ id: String(n), amount })),
    }), { ...words, lots });
    strict_1.default.match(said(['2500', '2500']), /That is CAD 25\.00 each\. Job 1/u);
    strict_1.default.match(said(['3334', '3333', '3333']), /That is 1 at CAD 33\.34 and 2 at CAD 33\.33\./u);
    strict_1.default.match(said(['4000', '6000'], true), /what each lot takes of it/u);
    strict_1.default.match((0, index_js_1.finishUndoSentence)({
        ...plan(),
        act: 'undo',
        additions: [{ addition: 'a', movement: 'm', amount: '12500' }],
        whole: null,
    }, 'Job 1'), /they took of it\..* The other goods of that finish stay in stock with their own cost\.$/u);
});
(0, node_test_1.default)('MAKE-STOCK-1: a cost after the last finish is named on the record', () => {
    const standing = (finished, amount) => (0, index_js_1.finishStandingWords)({
        status: 'available',
        planned: '5',
        finished,
        held: amount ? [{ currency: 'CAD', scale: 2, amount }] : [],
        other: [],
    }).join(' ');
    strict_1.default.match(standing('2', '7500'), /CAD 75\.00 of cost stands on this record/u);
    strict_1.default.match(standing('5', '1000'), /CAD 10\.00 did not go into the finished goods/u);
    const back = standing('5', '-1400');
    strict_1.default.match(back, /^5 of 5 finished and in stock\. CAD 14\.00 of parts came back into stock after goods they were counted in were finished\./u);
    strict_1.default.ok(!/-14|No cost stands|did not go into/u.test(back), back);
    strict_1.default.match(standing('5'), /No cost stands on this record/u);
    strict_1.default.deepEqual((0, index_js_1.finishStandingWords)({ status: 'withheld' }), [
        'What its finished goods cost is not shown to you.',
    ]);
});
(0, node_test_1.default)('MAKE-STOCK-1: every refusal of the ledger has its words', () => {
    const sql = (0, last_function_text_js_1.allMigrations)();
    const codes = new Set([...sql.matchAll(/stockFinish\.([A-Za-z]+)/gu)].map((m) => m[1]));
    // TAX-IN-COST-1 took this refusal out: no live function raises it.
    strict_1.default.ok(codes.delete('taxed'));
    strict_1.default.equal((0, index_js_1.stockFinishSentence)('stockFinish.taxed'), null);
    strict_1.default.ok(codes.size > 15, String(codes.size));
    for (const code of codes)
        strict_1.default.ok((0, index_js_1.stockFinishSentence)(`x stockFinish.${code}: 1 2`), `${code} has no words`);
    strict_1.default.equal((0, index_js_1.stockFinishSentence)('something else'), null);
});
