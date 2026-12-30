"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const ordered_for_js_1 = require("../../packages/canonical-model/src/ordered-for.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const ordered_for_asked_js_1 = require("../../packages/postgres-provider/src/ordered-for-asked.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const ordered_for_js_2 = require("../../apps/web/src/ordered-for.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const base = (0, part_for_record_designs_js_1.withoutOrderingFor)();
const boxes = {
    orderedOn: { recordType: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER), expected: true },
};
const change = (0, index_js_2.draftRecordAdditions)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), boxes);
const ordering = (0, part_for_record_designs_js_1.changed)(base, change);
const hostOf = (authored) => authored.operations.find((o) => o.lineStock?.host?.entity === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).lineStock.host;
const rows = (authored, key) => authored[key];
const refused = (authored, patch) => {
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [(0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(patch))], undefined, true);
    return result.status === 'applied' ? 'applied' : JSON.stringify(result);
};
(0, node_test_1.default)('PART-FOR-JOB-1: the box adds one optional link and one date, and nothing else changes', () => {
    strict_1.default.ok(!('orderedOn' in hostOf(base)), 'a design got it by itself');
    const state = (name) => `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_${name}`;
    const move = (name) => `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_${name}`;
    strict_1.default.deepEqual(hostOf(ordering).orderedOn, {
        relation: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_for_jobs`),
        expected: `${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_expected_on`,
        arrivalStates: [state('draft'), state('open')],
        releaseMoves: [move('cancel'), move('close')],
    });
    const added = (key, id) => rows(ordering, key)
        .map((r) => r[id])
        .filter((r) => !rows(base, key).some((b) => b[id] === r));
    strict_1.default.deepEqual({
        relations: added('relations', 'relationId'),
        fields: added('fields', 'fieldId'),
        operations: added('operations', 'operationId'),
        permissions: added('permissions', 'permissionId'),
        entities: added('entities', 'entityId'),
    }, {
        relations: [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_for_jobs`)],
        fields: [`${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.ORDER}_expected_on`],
        operations: [],
        permissions: [],
        entities: [],
    }, 'the box gives more than a link and a date');
    const link = rows(ordering, 'relations').find((r) => r.relationId === (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_for_jobs`));
    strict_1.default.equal(link.required, false);
    // A saved draft opens with the same choice; the offer is then "present".
    strict_1.default.deepEqual((0, index_js_2.savedRecordAdditions)(base, (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(change))), { target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), boxes });
    strict_1.default.equal((0, index_js_2.recordAdditionOffers)(ordering, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB))?.orderedOn?.state, 'present');
});
(0, node_test_1.default)('PART-FOR-JOB-1: only a listed order type is accepted, once', () => {
    const offers = (0, index_js_2.recordAdditionOffers)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
    strict_1.default.deepEqual(offers.orderedOn?.choices.map((c) => c.recordType), [(0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)]);
    for (const recordType of [(0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), (0, part_for_record_designs_js_1.entity)('item'), (0, part_for_record_designs_js_1.entity)('custom_no')])
        strict_1.default.equal((0, index_js_2.draftRecordAdditions)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), { orderedOn: { recordType } }), null);
    strict_1.default.match(refused(ordering, change), /can already be ordered for it/u);
    // Orders take no stock from their lines, so nothing is offered there.
    strict_1.default.equal((0, index_js_2.recordAdditionOffers)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER))?.orderedOn, undefined);
});
(0, node_test_1.default)('PART-FOR-JOB-1: a later change of the lifecycle derives the holding steps again', () => {
    const later = (0, part_for_record_designs_js_1.changed)(ordering, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [{ label: 'Waiting for parts' }, { label: 'Lost' }],
        transitions: [
            { label: 'Wait', from: 'Open', to: 'Waiting for parts' },
            { label: 'Resume', from: 'Waiting for parts', to: 'Open' },
            { label: 'Write off', from: 'Waiting for parts', to: 'Lost' },
        ],
    });
    const on = hostOf(later).orderedOn;
    strict_1.default.deepEqual(on.arrivalStates.map((s) => s.split(`${part_for_record_designs_js_1.JOB}_`)[1]), ['draft', 'open', 'waiting_for_parts']);
    strict_1.default.deepEqual(on.releaseMoves.map((s) => s.split('_action_')[1]), ['cancel', 'close', 'write_off'], 'a move that ends the record keeps what arrived for it');
    // Told that Wait cancels, it lets go, and nothing is held at its step.
    const said = (0, part_for_record_designs_js_1.changed)(later, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [],
        transitions: [],
        meanings: [{ action: 'Wait', cancels: true }],
    });
    const after = hostOf(said).orderedOn;
    strict_1.default.ok(after.releaseMoves.some((m) => m.endsWith('_action_wait')));
    strict_1.default.ok(!after.arrivalStates.some((s) => s.endsWith('for_parts')));
});
(0, node_test_1.default)('PART-FOR-JOB-1: a way back does not stop the move that ended the record from letting go', () => {
    const short = (ids) => (ids ?? []).map((id) => id.replace(/^.*(?:_action_|_jobs_)/u, ''));
    const back = (0, part_for_record_designs_js_1.changed)(ordering, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [],
        transitions: [{ label: 'Bring back', from: 'Cancelled', to: 'Open' }],
    });
    const on = hostOf(back).orderedOn;
    strict_1.default.deepEqual([short(on.releaseMoves), short(on.keptReleases), short(on.arrivalStates)], [['cancel', 'close'], ['cancel'], ['draft', 'open']], 'Cancel keeps what arrived once a way back was added');
    // The approver reads it, and an unrelated change later keeps it.
    const said = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: ordering,
        to: back,
        storage: [],
    }).lines.join('\n');
    strict_1.default.match(said, /A record can come back after Cancel; Cancel still lets it go, and nothing is held again until more arrives\./u);
    const later = (0, part_for_record_designs_js_1.changed)(back, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [{ label: 'Checked' }],
        transitions: [
            { label: 'Check', from: 'Open', to: 'Checked' },
            { label: 'Finish', from: 'Checked', to: 'Closed' },
        ],
    });
    strict_1.default.deepEqual(short(hostOf(later).orderedOn.keptReleases), [
        'cancel',
    ]);
    const machines = new Set(rows(back, 'stateMachines').map((m) => String(m.machineId)));
    for (const forged of [
        [],
        [`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_close`],
        undefined,
    ]) {
        const copy = structuredClone(back);
        hostOf(copy).orderedOn.keptReleases = forged;
        if (forged === undefined)
            delete hostOf(copy).orderedOn.keptReleases;
        strict_1.default.ok((0, line_stock_js_1.lineStockDeclarationProblem)(copy, machines), `a forged list is admitted: ${String(forged)}`);
    }
});
(0, node_test_1.default)('PART-FOR-JOB-1: the derivation holds nowhere a record has ended or was let go', () => {
    const ref = (targetId) => ({ targetId });
    const machine = {
        initialState: ref('new'),
        transitions: [
            ['go', 'new', 'open'],
            ['ship', 'open', 'shipped'],
            ['settle', 'shipped', 'done'],
            ['undo', 'done2', 'new'],
            ['drop', 'open', 'done2'],
        ].map(([id, from, to]) => ({
            transitionId: id,
            fromState: ref(from),
            toState: ref(to),
        })),
    };
    const operations = machine.transitions.map((t) => ({
        operationId: 'op.' + t.transitionId,
        effect: {
            kind: 'transitionStateEffect',
            transition: ref(t.transitionId),
        },
    }));
    strict_1.default.deepEqual((0, line_stock_js_1.lineStockArrivals)(machine, operations), {
        arrivalStates: ['done2', 'new', 'open', 'shipped'],
        releaseMoves: ['op.settle'],
    });
    // The owner said Ship and Drop release: neither step holds any more.
    strict_1.default.deepEqual((0, line_stock_js_1.lineStockArrivals)(machine, operations, ['op.ship', 'op.drop']), {
        arrivalStates: ['new', 'open'],
        releaseMoves: ['op.drop', 'op.settle', 'op.ship'],
    });
});
(0, node_test_1.default)('PART-FOR-JOB-1: a forged binding is refused, and older servers refuse the release', () => {
    const machines = new Set(rows(ordering, 'stateMachines').map((m) => String(m.machineId)));
    const forged = (edit) => {
        const copy = structuredClone(ordering);
        edit(hostOf(copy).orderedOn);
        return (0, line_stock_js_1.lineStockDeclarationProblem)(copy, machines)?.reason ?? null;
    };
    strict_1.default.equal(forged(() => undefined), null);
    for (const [what, edit] of [
        ['a kept release', (on) => (on.releaseMoves = [])],
        [
            'an ended step',
            (on) => on.arrivalStates.push(`${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_cancelled`),
        ],
        [
            'another link',
            (on) => (on.relation = (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_product`)),
        ],
        [
            'a date of another record',
            (on) => (on.expected = `${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.JOB}_name`),
        ],
    ])
        strict_1.default.equal(forged(edit), 'lineStock.orderedOn', what);
    const floor = (a) => Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(a));
    strict_1.default.ok(floor(base) < 174, 'a design without it needs a newer server');
    strict_1.default.equal(floor(ordering), 174);
});
(0, node_test_1.default)('PART-FOR-JOB-1: the approver reads what the author read, once', () => {
    const offers = (0, index_js_2.recordAdditionOffers)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
    const { sentence } = offers.orderedOn.choices[0];
    strict_1.default.match(sentence, /While the Jobs record is Draft or Open/u);
    strict_1.default.match(sentence, /nobody gets a new right/u);
    const said = (from, to) => (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: from,
        to: to,
        storage: [],
    }).lines.join('\n');
    strict_1.default.ok(said(base, ordering).includes(sentence));
    const renamed = (0, part_for_record_designs_js_1.changed)(ordering, {
        kind: 'addField',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        field: { label: 'Remark', type: 'text' },
    });
    strict_1.default.ok(!said(ordering, renamed).includes(sentence));
});
(0, node_test_1.default)('PART-FOR-JOB-1: the drafter proposes the form’s own change, over types its author can read', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(base);
    const targets = (0, index_js_2.customizationTargets)(definition);
    const readable = (0, index_js_2.staffLineReferenceTargets)(base);
    const ask = async (list = readable) => {
        let turn = 0;
        let listed = '';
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
                        ...boxes,
                    },
                },
            },
        ];
        const result = (await (0, index_js_2.draftPatchFromRequest)({
            modelId: 'part-for-record-scripted',
            next({ system }) {
                listed = system;
                const answer = answers[turn];
                turn += 1;
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer ? [{ id: `a${String(turn)}`, ...answer }] : [],
                });
            },
        }, 'Let us order parts for a job', targets, { definition, maximumRepairs: 0, receiptReadable: list }));
        return { result, listed };
    };
    const { result, listed } = await ask();
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, index_js_2.CustomizationPatchSchema.parse(change));
    strict_1.default.ok(listed.includes(`"orderedOn":[{"recordType":"${(0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)}"`));
    const unread = await ask(readable.filter((r) => r.target !== (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)));
    strict_1.default.equal(unread.result.status, 'invalid');
    strict_1.default.ok(!unread.listed.includes('"orderedOn":['));
});
const order = (over = {}) => ({
    orderId: 'o',
    order: 'Order 1',
    status: 'open',
    ordered: '4',
    received: '1',
    misfit: null,
    expected: null,
    ...over,
});
(0, node_test_1.default)('PART-FOR-JOB-1: still to order never counts one thing twice', () => {
    const line = (over) => ({
        fromStock: true,
        owed: '10',
        held: '0',
        orders: [],
        shelf: 'A',
        ...over,
    });
    const free = (quantity) => new Map([['A', quantity]]);
    const cases = [
        [line({}), '0', '10'],
        [line({ held: '4' }), '0', '6'],
        [line({ orders: [order()] }), '0', '7'],
        [line({ orders: [order({ status: 'draft' })] }), '0', '7'],
        [line({ orders: [order({ status: 'closed' })] }), '0', '10'],
        [line({ orders: [order({ received: '6' })] }), '0', '10'],
        [line({ held: '1', orders: [order()] }), '2.5', '3.5'],
        [line({ held: '20' }), '0', '0'],
        [line({ owed: '-3' }), '0', '0'],
        // Not kept in stock: no shelf covers it, and nobody said yet that it is
        // bought at all; an order that names it says so.
        [line({ fromStock: false }), '4', '0'],
        [line({ fromStock: false, orders: [order()] }), '4', '7'],
        [
            line({ fromStock: false, orders: [order({ status: 'closed' })] }),
            '4',
            '10',
        ],
        // More is held than there is: nothing is free, and never less than that.
        [line({}), '-5', '10'],
    ];
    for (const [given, shelf, expected] of cases)
        strict_1.default.deepEqual((0, ordered_for_js_1.stillToOrder)([given], free(shelf)), [expected], JSON.stringify([given, shelf]));
    strict_1.default.deepEqual((0, ordered_for_js_1.stillToOrder)([line({ owed: '3' }), line({ owed: '3' })], free('4')), ['0', '2'], 'the same free stock covers two lines');
});
(0, node_test_1.default)('PART-FOR-JOB-1: what of an order is held never depends on who comes first by more than is said', () => {
    // Every way three orders of 0 to 4 can come for a line that needs 0 to 5.
    for (let needs = 0; needs <= 5; needs += 1)
        for (let code = 0; code < 125; code += 1) {
            const orders = [
                code % 5,
                Math.floor(code / 5) % 5,
                Math.floor(code / 25),
            ];
            const [mine] = orders;
            const { least, most } = (0, ordered_for_js_1.heldOnArrival)(BigInt(needs), BigInt(mine), BigInt(orders[1] + orders[2]));
            const seen = new Set();
            for (const way of [
                [0, 1, 2],
                [1, 0, 2],
                [1, 2, 0],
                [2, 1, 0],
                [2, 0, 1],
                [0, 2, 1],
            ]) {
                let left = needs;
                for (const k of way) {
                    const held = Math.min(left, orders[k]);
                    if (k === 0)
                        seen.add(held);
                    left -= held;
                }
            }
            strict_1.default.deepEqual([Number(least), Number(most)], [Math.min(...seen), Math.max(...seen)], JSON.stringify({ needs, orders }));
        }
});
(0, node_test_1.default)('PART-FOR-JOB-1: a person is asked only when something covers the line, and once', () => {
    const line = (needed, owed, held) => ({
        needed,
        owed,
        held,
    });
    const extra = (given, quantity, others) => {
        const found = (0, ordered_for_js_1.orderedBeyond)(given, quantity, (0, line_stock_js_1.decimalUnits)(others));
        return found && [(0, line_stock_js_1.unitsDecimal)(found.needs), (0, line_stock_js_1.unitsDecimal)(found.extra)];
    };
    strict_1.default.equal(extra(line('3', '3', '0'), '3', '0'), null);
    // Nothing covers it: ordering more is the person's own choice.
    strict_1.default.equal(extra(line('3', '3', '0'), '5', '0'), null);
    strict_1.default.deepEqual(extra(line('3', '3', '0'), '3', '3'), ['3', '3']);
    strict_1.default.deepEqual(extra(line('3', '3', '0'), '2.5', '1'), ['3', '0.5']);
    strict_1.default.deepEqual(extra(line('3', '3', '3'), '3', '0'), ['0', '3']);
    // Taken from the shelf meanwhile.
    strict_1.default.deepEqual(extra(line('3', '0', '0'), '3', '0'), ['0', '3']);
    strict_1.default.equal(extra(line('3', '1', '0'), '1', '0'), null);
    // 3 of its own came and are held; raised to 5 for a line that needs 5.
    strict_1.default.equal((0, ordered_for_js_1.orderedBeyond)(line('5', '5', '3'), '5', 0n, '3'), null);
    strict_1.default.equal((0, ordered_for_js_1.orderedBeyond)(line('5', '5', '3'), '6', 0n, '3')?.extra, (0, line_stock_js_1.decimalUnits)('1'));
    let now = 0;
    const asked = new ordered_for_asked_js_1.ExtraAsked(() => now);
    const key = (quantity, who = 'ann') => (0, ordered_for_asked_js_1.extraKey)(who, 'c', 'l', (0, line_stock_js_1.decimalUnits)('3'), (0, line_stock_js_1.decimalUnits)('3'), quantity);
    strict_1.default.equal(asked.was(key('3')), false);
    asked.remember(key('3'));
    strict_1.default.equal(asked.was(key('3')), true);
    strict_1.default.equal(asked.was(key('2')), false, 'a yes to 3 is a yes to 2');
    strict_1.default.equal(asked.was(key('3', 'bob')), false, 'Ann said yes for Bob');
    now = 15 * 60 * 1000 + 1;
    strict_1.default.equal(asked.was(key('3')), false, 'a yes stands for ever');
});
(0, node_test_1.default)('PART-FOR-JOB-1: a form is asked about by the order as it will be saved, and saved after one yes', () => {
    const stored = (orderLineId, ordered, over = {}) => ({
        ...order({ status: 'draft', ordered, received: '0', ...over }),
        orderLineId,
    });
    const need = (needed, orders, held = '0') => ({
        needed,
        owed: needed,
        held,
        orders,
    });
    const row = (lineId, ordered) => ({
        lineId,
        ordered,
        fits: true,
    });
    const key = (needs, others, quantity) => (0, ordered_for_asked_js_1.extraKey)('ann', 'c', 'l', needs, others, quantity);
    /** What the form asks, and what the writes after the yes refuse. */
    const save = (line, form) => {
        const { asks, steps } = (0, ordered_for_js_1.orderedByForm)(line, form);
        const said = new ordered_for_asked_js_1.ExtraAsked(() => 0);
        for (const { needs, others, index } of steps)
            said.remember(key(needs, others, form[index].ordered));
        // The writes, one after the other, as `asksOrderedBeyond` judges them.
        const rows = new Map(line.orders.map((o) => [o.orderLineId, o]));
        let refused = 0;
        form.forEach((f, k) => {
            const id = f.lineId ?? `new ${String(k)}`;
            const was = rows.get(id);
            if (f.ordered === null)
                return void rows.delete(id);
            rows.set(id, {
                ...(was ?? stored(id, f.ordered)),
                ordered: f.ordered,
                misfit: f.fits ? null : 'item',
            });
            if (!f.fits || (was && Number(was.ordered) >= Number(f.ordered)))
                return;
            const others = [...rows.values()].reduce((sum, o) => o.orderLineId === id || o.misfit !== null
                ? sum
                : sum +
                    (0, line_stock_js_1.decimalUnits)(String(Math.max(0, Number(o.ordered) - Number(o.received)))), 0n);
            const beyond = (0, ordered_for_js_1.orderedBeyond)(line, f.ordered, others, was?.received);
            if (beyond && !said.was(key(beyond.needs, others, f.ordered)))
                refused += 1;
        });
        return {
            asks: asks.map((a) => [
                a.index,
                ...[a.needs, a.others, a.extra].map(line_stock_js_1.unitsDecimal),
            ]),
            refused,
        };
    };
    const one = need('3', [stored('1', '3')]);
    for (const [what, line, form, asks] of [
        ['3 replaced by a new 3', one, [row('1', null), row(null, '3')], []],
        [
            '3 and 2 become one line of 5',
            need('5', [stored('1', '3'), stored('2', '2')]),
            [row('1', '5'), row('2', null)],
            [],
        ],
        [
            'the line that stays is written before the one that goes',
            need('5', [stored('2', '2'), stored('1', '3')]),
            [row('2', '5'), row('1', null)],
            [],
        ],
        [
            '1 raised to 2 and a new 2: 2 coming, 1 extra',
            need('3', [stored('1', '1')]),
            [row('1', '2'), row(null, '2')],
            [[1, '3', '2', '1']],
        ],
        [
            'lowered for a new one',
            one,
            [row('1', '1'), row(null, '3')],
            [[1, '3', '1', '1']],
        ],
        [
            'another order brings 3, the line is replaced',
            need('3', [stored('7', '3', { status: 'open' }), stored('1', '3')]),
            [row('1', null), row(null, '3')],
            [[1, '3', '3', '3']],
        ],
        ['nothing changed', one, [row('1', '3')], []],
    ])
        strict_1.default.deepEqual(save(line, form), { asks, refused: 0 }, `${what}: the form counts what the order will not have`);
    // Random forms against a plain count, one piece at a time.
    let seed = 20_261_223;
    const random = (below) => {
        seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
        return Math.floor((seed / 2 ** 32) * below);
    };
    let questions = 0;
    for (let run = 0; run < 20_000; run += 1) {
        const needed = random(7);
        const orders = [];
        const form = [];
        let came = 0;
        let pieces = 0;
        if (random(3) === 0) {
            const n = random(4);
            orders.push(stored('other', String(n), { status: 'open' }));
            pieces += n;
        }
        for (let k = random(4); k > 0; k -= 1) {
            const n = 1 + random(4);
            // What came on a line is held: a form cannot order less than that.
            const got = random(4) === 0 ? random(n + 1) : 0;
            came += got;
            const id = `s${String(k)}`;
            orders.push(stored(id, String(n), { received: String(got) }));
            const now = got === 0 && random(4) === 0 ? null : got + random(5);
            form.push({
                lineId: id,
                ordered: now === null ? null : String(now),
                fits: random(8) !== 0,
            });
        }
        for (let k = random(3); k > 0; k -= 1)
            form.push({
                lineId: null,
                ordered: String(1 + random(4)),
                fits: random(8) !== 0,
            });
        const held = Math.min(came, needed);
        const line = need(String(needed), orders, String(held));
        const more = (f) => {
            const was = orders.find((o) => o.orderLineId === f.lineId);
            return !was || Number(was.ordered) < Number(f.ordered);
        };
        const comes = (f) => {
            if (f.ordered === null || !f.fits)
                return 0;
            const was = orders.find((o) => o.orderLineId === f.lineId);
            return Math.max(0, Number(f.ordered) - Number(was?.received ?? 0));
        };
        // First what stays as it was, then every line that brings more.
        for (const f of form)
            if (f.ordered === null || !more(f))
                pieces += comes(f);
        const expected = [];
        form.forEach((f, index) => {
            if (f.ordered === null || !f.fits || !more(f))
                return;
            let over = 0;
            const before = pieces;
            for (let n = comes(f); n > 0; n -= 1) {
                pieces += 1;
                if (held + pieces > needed)
                    over += 1;
            }
            // Nothing covers the line yet: ordering more is the person's choice.
            if (over > 0 && (before > 0 || held > 0))
                expected.push([index, over]);
        });
        const found = save(line, form);
        const what = JSON.stringify({ needed, held, orders, form });
        strict_1.default.deepEqual(found.asks.map(([index, , , extra]) => [index, Number(extra)]), expected, `the form counts what the order will not have: ${what}`);
        strict_1.default.equal(found.refused, 0, `a second yes is needed: ${what}`);
        questions += found.asks.length;
    }
    strict_1.default.ok(questions > 1_000, `only ${String(questions)} questions`);
});
(0, node_test_1.default)('PART-FOR-JOB-1: a line that is not kept in stock is never called free stock or covered by itself', () => {
    const line = (over) => ({
        lineId: 'l',
        lineNumber: 1,
        item: 'Welding',
        unit: 'EA',
        fromStock: false,
        owed: '3',
        held: '0',
        toOrder: '0',
        followed: false,
        letGo: [],
        orders: [order({ ordered: '3', received: '0' })],
        ...over,
    });
    const notes = (over = {}) => (0, ordered_for_js_2.supplyWords)({
        status: 'ready',
        orderEntityId: 'e',
        offered: false,
        shelfRead: false,
        drafts: [],
        lines: [line(over)],
    }).notes;
    const onOrder = 'Line 1 · Welding is not kept in stock, so nothing is held. 3 EA on order: what comes is received for this line.';
    strict_1.default.deepEqual(notes(), [onOrder]);
    strict_1.default.deepEqual(notes({ owed: '1' }), [
        `${onOrder} It still needs 1 EA, so more is ordered than it needs.`,
    ]);
    strict_1.default.deepEqual(notes({ toOrder: '3', orders: [order({ status: 'closed' })] }), ['Line 1 · Welding: 3 EA still to order.']);
    const says = (kind) => (0, ordered_for_js_2.purposeWords)({
        says: kind,
        lineNumber: 1,
        item: null,
        stocked: false,
    });
    for (const kind of [
        { kind: 'notStocked', needs: '3', coming: '3' },
        { kind: 'notStocked', needs: '3', coming: '6' },
        { kind: 'notStocked', needs: null, coming: null },
        { kind: 'over', state: 'Cancelled' },
        { kind: 'otherItem' },
        { kind: 'otherUnit' },
        { kind: 'otherPlace' },
        { kind: 'two' },
    ]) {
        strict_1.default.doesNotMatch(says(kind), /free stock/u);
        strict_1.default.match(says(kind), /not kept in stock/u);
    }
    strict_1.default.match(says({ kind: 'notStocked', needs: '3', coming: '6' }), /It still needs 3, and 6 are coming for it on all orders: more than it needs\.$/u);
    const [asked] = (0, ordered_for_js_2.extraSentences)([
        {
            record: 'Job 1',
            lineNumber: 1,
            item: 'Welding',
            fromStock: false,
            needs: '3',
            held: '0',
            others: '5',
            orders: ['PO-7'],
            onThisOrder: true,
            quantity: '3',
            extra: '3',
        },
    ]);
    strict_1.default.equal(asked, 'Job 1, line 1 · Welding: still needs 3, with 5 already coming on PO-7, this order. 3 of the 3 on this line would be more than it needs; this item is not kept in stock.');
    strict_1.default.doesNotMatch(ordered_for_asked_js_1.ORDERED_FOR_EXTRA_SENTENCE, /free stock|Nothing was saved/u);
    strict_1.default.equal((0, ordered_for_js_2.partlySavedWords)(['Order details', 'Line 1'], ['Line 2'], 'Save draft'), 'Saved: Order details, Line 1. Not saved: Line 2. To order all the same, press “Save draft” again; or lower or remove the line first.');
    strict_1.default.match((0, ordered_for_js_2.partlySavedWords)([], ['Line 1'], 'Save draft'), /^Nothing was/u);
});
(0, node_test_1.default)('PART-FOR-JOB-1: the words say what is hidden, late, free or gone', () => {
    const words = (0, ordered_for_js_2.supplyWords)({
        status: 'ready',
        orderEntityId: 'e',
        offered: true,
        shelfRead: false,
        drafts: [],
        lines: [
            {
                lineId: 'l',
                lineNumber: 1,
                item: 'Pump',
                unit: 'EA',
                fromStock: true,
                owed: '5',
                held: null,
                toOrder: '2',
                followed: false,
                letGo: [],
                orders: [order({ status: 'draft', expected: '2031-05-06' })],
            },
        ],
    });
    strict_1.default.deepEqual(words.rows[0].cells, [
        '4 EA (draft, not sent yet)',
        '2031-05-06',
        '1 EA',
    ]);
    strict_1.default.deepEqual(words.notes, [
        'Line 1 · Pump: 2 EA still to order at most; what is free in stock is not shown to you.',
    ]);
    strict_1.default.deepEqual((0, ordered_for_js_2.supplyWords)({ status: 'withheld', orderEntityId: 'e', offered: false }), { rows: [], notes: ['Not shown to you.'] });
    // BATCH-260: the returns to the supplier alone are hidden.
    strict_1.default.deepEqual((0, ordered_for_js_2.supplyWords)({
        status: 'inPart',
        orderEntityId: 'e',
        offered: false,
        lines: [
            {
                lineId: 'l',
                lineNumber: 1,
                item: 'Pump',
                unit: 'EA',
                held: '2',
                letGo: [],
                orders: [order({ status: 'open' })],
            },
        ],
    }), {
        rows: [
            {
                line: 'Line 1 · Pump',
                order: { name: order({}).order, recordId: order({}).orderId },
                cells: ['4 EA', '—', 'Not shown to you'],
            },
        ],
        notes: [
            'Line 1 · Pump: 2 EA here and held for this record. Nobody else can take it.',
            'What came and what is still to order is not shown to you, because you may not see what went back to the supplier.',
        ],
    });
    const says = (kind) => (0, ordered_for_js_2.purposeWords)({
        says: kind,
        lineNumber: 1,
        item: null,
        stocked: true,
    });
    strict_1.default.match(says({ kind: 'over', state: 'Cancelled' }), /is Cancelled\. What arrives is free stock\./u);
    strict_1.default.match(says({ kind: 'less', needs: '2' }), /needs 2 now/u);
    strict_1.default.match(says({ kind: 'less', needs: '0' }), /^It needs no more\./u);
    strict_1.default.equal(says({ kind: 'shared', needs: '3', coming: '6', least: '0', most: '3' }), 'It still needs 3, and 6 are coming for it, on other orders too. What comes first is held: at most 3 of this line; the rest is free stock.');
    strict_1.default.match(says({ kind: 'shared', needs: '3', coming: '4', least: '1', most: '2' }), /between 1 and 2 of this line/u);
    strict_1.default.match(says({ kind: 'followed' }), /nothing is held by itself/u);
    strict_1.default.match(says({ kind: 'hidden' }), /cannot open/u);
    // The refusal of the write names no record and no figure.
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(Object.assign(new Error(ordered_for_asked_js_1.ORDERED_FOR_EXTRA_SENTENCE), {
        name: 'ModuleRuntimeInterpreterError',
        code: ordered_for_asked_js_1.ORDERED_FOR_EXTRA,
    })), ordered_for_asked_js_1.ORDERED_FOR_EXTRA_SENTENCE);
    strict_1.default.match((0, ordered_for_js_2.offerNotice)({ record: 'Job 1', lines: [], header: {} }), /^Nothing of Job 1 is short now/u);
    strict_1.default.equal((0, ordered_for_js_2.readOrderFor)('x~not-a-record'), null);
    strict_1.default.equal((0, ordered_for_js_2.readOrderFor)(null), null);
    // Taking what is held is refused in words, a full shelf otherwise is not.
    const held = (message) => (0, plain_refusals_js_1.plainRefusalSentence)(new inventory_posting_error_js_1.InventoryPostingError('FULFILLMENT_RESERVATION_SHORTAGE', message));
    strict_1.default.equal(held('Stock-reducing posting would consume inventory held by live reservations'), plain_refusals_js_1.STOCK_HELD);
    strict_1.default.equal(held('Number 7 is held by a live reservation'), null);
});
(0, node_test_1.default)('SECTIONS-ONE-BILL-1: what a supplier still has to deliver or bill, as an amount', () => {
    const open = (over) => (0, ordered_for_js_1.stillToPay)({
        status: 'open',
        ordered: '10',
        received: '0',
        amount: '102.00',
        price: null,
        billed: [],
        ...over,
    });
    const bill = (quantity, amount) => ({
        quantity,
        amount,
    });
    strict_1.default.equal(open({}), '102.00');
    strict_1.default.equal(open({ billed: [bill('4', '40.80')] }), '61.20', '4 of 10 billed');
    strict_1.default.equal(open({ billed: [bill('10', '98.00')] }), '0.00', 'billed at another price');
    strict_1.default.equal(open({ received: '10' }), '102.00', 'here and not billed');
    // Closed with 6 of 10 here: the other 4 never come.
    strict_1.default.equal(open({ status: 'closed', received: '6' }), '61.20');
    strict_1.default.equal(open({ status: 'closed', received: '6', billed: [bill('6', '61.20')] }), '0.00');
    strict_1.default.equal(open({ status: 'closed' }), '0.00');
    strict_1.default.equal(open({ received: '12' }), '122.40', 'more came than was ordered');
    strict_1.default.equal(open({ billed: [bill(null, '30.00')] }), '72.00', 'a bill without a quantity');
    strict_1.default.equal(open({ amount: null, price: '3.3333' }), '33.33');
    strict_1.default.equal(open({ amount: null }), null);
    for (const status of ['draft', 'waiting'])
        strict_1.default.equal(open({ status }), null, 'nobody has ordered it yet');
});
(0, node_test_1.default)('SECTIONS-ONE-BILL-1: each currency has its own sum, and a hidden amount leaves none', () => {
    const order = (open, status = 'open') => ({
        orderId: 'o',
        order: 'PO',
        status,
        misfit: null,
        ordered: '1',
        received: '0',
        expected: null,
        open,
    });
    const words = (orders) => (0, ordered_for_js_2.supplyWords)({
        status: 'ready',
        orderEntityId: 'e',
        offered: false,
        shelfRead: true,
        drafts: [],
        lines: [
            {
                lineId: 'l',
                lineNumber: 1,
                item: 'Coating',
                unit: 'EA',
                fromStock: false,
                owed: '0',
                held: null,
                toOrder: '0',
                followed: false,
                letGo: [],
                orders,
            },
        ],
    });
    const two = words([
        order({ currency: 'CAD', amount: '1200.50' }),
        order({ currency: 'USD', amount: '30.00' }),
        order({ currency: 'CAD', amount: '0.50' }),
        order(null, 'draft'),
    ]);
    strict_1.default.deepEqual(two.rows.map(({ cells }) => cells.at(-1)), ['CAD 1,200.50', 'USD 30.00', 'CAD 0.50', '—']);
    strict_1.default.match(two.notes[0], /still have to deliver or bill CAD 1,201\.00 and USD 30\.00 for this record/u);
    const other = words([
        order({ currency: 'CAD', amount: '7.00' }),
        { ...order('otherCurrency'), order: 'PO-9' },
    ]);
    strict_1.default.equal(other.rows[1].cells.at(-1), 'Billed in another currency');
    strict_1.default.match(other.notes.join(' '), /deliver or bill CAD 7\.00 for this record.*PO-9 is left out of that: a bill of it is in another currency/u, 'the sum does not say which order is left out');
    strict_1.default.doesNotMatch(words([
        order({ currency: 'CAD', amount: '7.00' }),
        order('withheld'),
    ]).notes.join(' '), /still have to deliver or bill/u, 'a sum leaves a hidden amount out');
});
