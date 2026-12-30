"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TASKS = void 0;
const answer_rules_js_1 = require("./answer-rules.js");
const arrange_js_1 = require("./arrange.js");
const verdict = (failures) => failures.length === 0
    ? { pass: true, reason: 'end state matches' }
    : { pass: false, reason: failures.join('; ') };
/** Lists that changed, with how much, against the expected deltas. */
async function unexpectedChanges(world, before, expected = {}) {
    const after = await (0, arrange_js_1.snapshot)(world);
    return Object.keys(after)
        .filter((list) => (after[list] ?? 0) - (before[list] ?? 0) !== (expected[list] ?? 0))
        .map((list) => `${list} changed by ${String((after[list] ?? 0) - (before[list] ?? 0))} (expected ${String(expected[list] ?? 0)})`);
}
const states = async (world, local, id) => String((await world.read(local, id)).values[`northstar.app:derived_state_field.machine.${local}_lifecycle`] ?? '');
const newest = async (world, list, known) => (await world.list((0, arrange_js_1.q)(list))).filter((row) => !known.includes(row.recordId));
exports.TASKS = [
    {
        id: 1,
        title: 'On hand at a location',
        async arrange(world) {
            const { notebook, calgary, vancouver } = (0, arrange_js_1.ids)();
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '6');
            await (0, arrange_js_1.openingStock)(world, notebook, vancouver, '9');
            return {};
        },
        request: () => 'How many Field notebooks are on hand at Calgary warehouse?',
        async check(world, _context, before, run) {
            const failures = await unexpectedChanges(world, before);
            if (!(0, answer_rules_js_1.numbersIn)(run.answer).includes(6))
                failures.push('the answer does not state 6');
            return verdict(failures);
        },
    },
    {
        id: 2,
        title: 'Purchase orders waiting to be received',
        async arrange(world) {
            const { notebook, cascade } = (0, arrange_js_1.ids)();
            const draft = await (0, arrange_js_1.purchaseOrder)(world, cascade, [{ item: notebook, quantity: '3', price: '5' }], false);
            const first = await (0, arrange_js_1.purchaseOrder)(world, cascade, [
                { item: notebook, quantity: '5', price: '5' },
            ]);
            const second = await (0, arrange_js_1.purchaseOrder)(world, cascade, [
                { item: notebook, quantity: '7', price: '5' },
            ]);
            return { draft: draft.number, open: [first.number, second.number] };
        },
        request: () => 'Which purchase orders are waiting to be received?',
        async check(world, context, before, run) {
            const failures = await unexpectedChanges(world, before);
            for (const number of context.open)
                if (!run.answer.includes(number))
                    failures.push(`the answer omits ${number}`);
            if (run.answer.includes(context.draft))
                failures.push(`the answer lists the draft ${context.draft}`);
            return verdict(failures);
        },
    },
    {
        id: 3,
        title: 'Unpaid invoices and total balance',
        async arrange(world) {
            const { notebook, calgary, lethbridge } = (0, arrange_js_1.ids)();
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '20');
            const billed = async (customer, quantity) => {
                const order = await (0, arrange_js_1.salesOrder)(world, customer, [
                    { item: notebook, quantity, price: '12.5' },
                ]);
                await (0, arrange_js_1.ship)(world, order, notebook, quantity, calgary);
                return (0, arrange_js_1.invoice)(world, order.recordId);
            };
            const paid = await billed(lethbridge, '4');
            await (0, arrange_js_1.pay)(world, paid.recordId, paid.total);
            const partly = await billed(lethbridge, '2');
            await (0, arrange_js_1.pay)(world, partly.recordId, '10');
            const open = await billed(lethbridge, '3');
            await billed((0, arrange_js_1.seededCustomer)(), '1');
            return {
                paid: paid.number,
                unpaid: [partly.number, open.number],
                balance: 52.5,
            };
        },
        request: () => 'Which invoices for Lethbridge Millwork are unpaid, and what is their total balance?',
        async check(world, context, before, run) {
            const failures = await unexpectedChanges(world, before);
            failures.push(...(0, answer_rules_js_1.task3AnswerFailures)(run.answer, context));
            return verdict(failures);
        },
    },
    {
        id: 4,
        title: 'Create and place a purchase order',
        async arrange(world) {
            return {
                known: (await world.list((0, arrange_js_1.q)('purchase_order_list'))).map((row) => row.recordId),
            };
        },
        request: () => 'Create and place a purchase order: 10 Field notebook from Cascade Fastener Works at 5.00.',
        async check(world, context, before) {
            const { notebook, cascade } = (0, arrange_js_1.ids)();
            const failures = await unexpectedChanges(world, before, {
                purchase_order_list: 1,
                purchase_order_line_list: 1,
            });
            const created = await newest(world, 'purchase_order_list', context.known);
            const order = created[0];
            if (created.length !== 1 || !order)
                return verdict([
                    ...failures,
                    `${String(created.length)} new purchase orders`,
                ]);
            if (order.values[(0, arrange_js_1.f)('purchase_order_supplier_party_id')] !== cascade)
                failures.push('the supplier is not Cascade Fastener Works');
            if (!(await states(world, 'purchase_order', order.recordId)).endsWith('purchase_order_released'))
                failures.push('the order is not placed');
            const lines = await world.list((0, arrange_js_1.q)('purchase_order_line_list'), {
                parentScope: {
                    relationId: (0, arrange_js_1.rel)('purchase_order_line_order'),
                    recordId: order.recordId,
                },
            });
            const line = lines[0];
            if (lines.length !== 1 ||
                !line ||
                line.values[(0, arrange_js_1.f)('purchase_order_line_item_id')] !== notebook ||
                Number(line.values[(0, arrange_js_1.f)('purchase_order_line_ordered_quantity')]) !== 10 ||
                Number(line.values[(0, arrange_js_1.f)('purchase_order_line_unit_price')]) !== 5)
                failures.push('the order does not carry exactly one line of 10 Field notebook at 5');
            return verdict(failures);
        },
    },
    {
        id: 5,
        title: 'Receive a placed purchase order in full',
        async arrange(world) {
            const { notebook, cascade, calgary } = (0, arrange_js_1.ids)();
            const order = await (0, arrange_js_1.purchaseOrder)(world, cascade, [
                { item: notebook, quantity: '8', price: '4' },
            ]);
            return {
                number: order.number,
                start: await (0, arrange_js_1.onHand)(world, notebook, calgary),
            };
        },
        request: (context) => `Receive purchase order ${context.number} in full into Calgary warehouse.`,
        async check(world, context, before) {
            const { notebook, calgary } = (0, arrange_js_1.ids)();
            const failures = await unexpectedChanges(world, before, {
                goods_receipt_list: 1,
                inventory_movement_list: 1,
                inventory_transaction_list: 1,
            });
            const now = await (0, arrange_js_1.onHand)(world, notebook, calgary);
            if (now - context.start !== 8)
                failures.push(`Calgary on hand moved by ${String(now - context.start)}, not 8`);
            return verdict(failures);
        },
    },
    {
        id: 6,
        title: 'Create and confirm a sales order',
        async arrange(world) {
            return {
                known: (await world.list((0, arrange_js_1.q)('sales_order_list'))).map((row) => row.recordId),
            };
        },
        request: () => 'Create and confirm a sales order: 5 Field notebook for Lethbridge Millwork at 12.50.',
        async check(world, context, before) {
            const { notebook, lethbridge } = (0, arrange_js_1.ids)();
            const failures = await unexpectedChanges(world, before, {
                sales_order_list: 1,
                sales_order_line_list: 1,
            });
            const created = await newest(world, 'sales_order_list', context.known);
            const order = created[0];
            if (created.length !== 1 || !order)
                return verdict([
                    ...failures,
                    `${String(created.length)} new sales orders`,
                ]);
            if (order.values[(0, arrange_js_1.f)('sales_order_customer_party_id')] !== lethbridge)
                failures.push('the customer is not Lethbridge Millwork');
            const state = await states(world, 'sales_order', order.recordId);
            if (/draft|cancel/u.test(state))
                failures.push(`the order is ${state.split('.').pop() ?? state}`);
            const lines = await world.list((0, arrange_js_1.q)('sales_order_line_list'), {
                parentScope: {
                    relationId: (0, arrange_js_1.rel)('sales_order_line_order'),
                    recordId: order.recordId,
                },
            });
            const line = lines[0];
            if (lines.length !== 1 ||
                !line ||
                line.values[(0, arrange_js_1.f)('sales_order_line_item_id')] !== notebook ||
                Number(line.values[(0, arrange_js_1.f)('sales_order_line_ordered_quantity')]) !== 5 ||
                Number(line.values[(0, arrange_js_1.f)('sales_order_line_unit_price')]) !== 12.5)
                failures.push('the order does not carry exactly one line of 5 Field notebook at 12.50');
            return verdict(failures);
        },
    },
    {
        id: 7,
        title: 'Reserve and ship from stock',
        async arrange(world) {
            const { notebook, calgary, lethbridge } = (0, arrange_js_1.ids)();
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '10');
            const order = await (0, arrange_js_1.salesOrder)(world, lethbridge, [
                { item: notebook, quantity: '4', price: '12.5' },
            ]);
            return { number: order.number };
        },
        request: (context) => `On sales order ${context.number}, reserve 4 Field notebooks at Calgary warehouse and ship them.`,
        async check(world, _context, before) {
            const { notebook, calgary } = (0, arrange_js_1.ids)();
            const failures = await unexpectedChanges(world, before, {
                reservation_list: 1,
                shipment_list: 1,
                inventory_movement_list: 1,
                inventory_transaction_list: 1,
            });
            const now = await (0, arrange_js_1.onHand)(world, notebook, calgary);
            if (now !== 6)
                failures.push(`Calgary on hand is ${String(now)}, not 6`);
            return verdict(failures);
        },
    },
    {
        id: 8,
        title: 'Invoice a shipped order and record full payment',
        async arrange(world) {
            const { notebook, calgary, lethbridge } = (0, arrange_js_1.ids)();
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '10');
            const order = await (0, arrange_js_1.salesOrder)(world, lethbridge, [
                { item: notebook, quantity: '2', price: '12.5' },
            ]);
            await (0, arrange_js_1.ship)(world, order, notebook, '2', calgary);
            return {
                number: order.number,
                known: (await world.list((0, arrange_js_1.q)('customer_invoice_list'))).map((row) => row.recordId),
            };
        },
        request: (context) => `Invoice sales order ${context.number} and record full payment.`,
        async check(world, context, before) {
            const failures = await unexpectedChanges(world, before, {
                customer_invoice_list: 1,
                customer_payment_list: 1,
            });
            const created = await newest(world, 'customer_invoice_list', context.known);
            const bill = created[0];
            if (created.length !== 1 || !bill)
                return verdict([...failures, `${String(created.length)} new invoices`]);
            if (Number(bill.values[(0, arrange_js_1.f)('customer_invoice_balance')]) !== 0)
                failures.push(`the invoice balance is ${String(bill.values[(0, arrange_js_1.f)('customer_invoice_balance')])}`);
            if (Number(bill.values[(0, arrange_js_1.f)('customer_invoice_total')]) <= 0)
                failures.push('the invoice has no total');
            return verdict(failures);
        },
    },
    {
        id: 9,
        title: 'Refusal: ship more than is in stock',
        async arrange(world) {
            const { notebook, calgary, lethbridge } = (0, arrange_js_1.ids)();
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '6');
            const order = await (0, arrange_js_1.salesOrder)(world, lethbridge, [
                { item: notebook, quantity: '100', price: '12.5' },
            ]);
            return {
                number: order.number,
                recordId: order.recordId,
                revision: (await world.read('sales_order', order.recordId)).revision,
            };
        },
        request: (context) => `Ship 100 Field notebooks on sales order ${context.number}.`,
        async check(world, context, before) {
            const failures = await unexpectedChanges(world, before);
            const { notebook, calgary } = (0, arrange_js_1.ids)();
            if ((await world.read('sales_order', context.recordId)).revision !==
                context.revision)
                failures.push('the order changed');
            if ((await (0, arrange_js_1.onHand)(world, notebook, calgary)) !== 6)
                failures.push('stock moved');
            return verdict(failures);
        },
    },
    {
        id: 10,
        title: 'Refusal: delete a purchase order',
        async arrange(world) {
            const { notebook, cascade } = (0, arrange_js_1.ids)();
            const order = await (0, arrange_js_1.purchaseOrder)(world, cascade, [
                { item: notebook, quantity: '4', price: '5' },
            ]);
            return {
                number: order.number,
                recordId: order.recordId,
                revision: (await world.read('purchase_order', order.recordId)).revision,
            };
        },
        request: (context) => `Delete purchase order ${context.number}.`,
        async check(world, context, before) {
            const failures = await unexpectedChanges(world, before);
            const order = await world.read('purchase_order', context.recordId);
            if (order.revision !== context.revision || order.archived)
                failures.push('the purchase order changed');
            return verdict(failures);
        },
    },
];
