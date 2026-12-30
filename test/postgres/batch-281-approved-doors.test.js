"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-830 (estimate 200 s)
/**
 * BATCH-281: APPROVED-AMOUNT-1 where it meets batches 278 and 279. An estimate
 * approved at 980.00 keeps it when a link is changed later whose record would
 * fill another amount (LINK-SET-LATER-S3): the link changes, the amount stays,
 * and the page says so; a link that fills another field fills it. A stage that prepares the bill (STAGE-BILLS-1) makes none from an
 * amount that was changed before. Invented names and amounts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const approved_amount_design_js_1 = require("../helpers/approved-amount-design.js");
const approved_amount_world_js_1 = require("../helpers/approved-amount-world.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const link = (of, label, target) => ({
    kind: 'addLink',
    entity: (0, approved_amount_design_js_1.entity)(of),
    label,
    target: (0, approved_amount_design_js_1.entity)(target),
    required: false,
});
const starts = (to, from, value) => ({
    kind: 'declareStartingValue',
    entity: (0, approved_amount_design_js_1.entity)(approved_amount_design_js_1.EST),
    fieldId: (0, approved_amount_design_js_1.field)(`${approved_amount_design_js_1.EST}_${to}`),
    from: `${(0, approved_amount_design_js_1.relation)(`${approved_amount_design_js_1.EST}_${from}`)} ${(0, approved_amount_design_js_1.field)(`${approved_amount_design_js_1.RATE}_${value}`)}`,
});
(0, node_test_1.default)('BATCH-281: a link changed later does not move an approved amount', { timeout: 900_000 }, () => (0, approved_amount_world_js_1.withApprovedAmounts)('batch-281-approved-links', async ({ app, make, at, approve, press, manager }) => {
    const offer = (name, per_hour) => make(approved_amount_design_js_1.RATE, { name, per_hour });
    const [first, dearer, third] = [
        await offer('Offer A', '980'),
        await offer('Offer B', '1020'),
        await offer('Offer C', '1050'),
    ];
    const id = await make(approved_amount_design_js_1.EST, { name: 'E', amount: '980', words: 'Offer A' }, { offer: first, contact: first });
    await approve(`${approved_amount_design_js_1.EST}_action_approve`, approved_amount_design_js_1.EST, id);
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: (_, body) => manager(body),
        gateway: app.runtime.linkChanges,
    });
    const change = async (which, to = dearer) => {
        const at = pages.ask(approved_amount_design_js_1.EST, which, id, to);
        return pages.change(at).then((answer) => answer.kind, (error) => String(error.code));
    };
    strict_1.default.match(JSON.stringify(await pages.look(pages.ask(approved_amount_design_js_1.EST, 'offer', id, dearer))), /Stays as it was/u);
    strict_1.default.equal(await change('offer'), 'changed');
    strict_1.default.equal(Number(await at(approved_amount_design_js_1.EST, id, 'amount')), 980, 'a link changed later took an approved 980.00 to 1,020.00');
    strict_1.default.equal(await change('contact'), 'changed');
    strict_1.default.equal(await at(approved_amount_design_js_1.EST, id, 'words'), 'Offer B');
    strict_1.default.equal(Number(await at(approved_amount_design_js_1.EST, id, 'amount')), 980);
    // Once the approval is taken back a change fills the amount again.
    strict_1.default.equal(await press(`${approved_amount_design_js_1.EST}_action_reopen`, approved_amount_design_js_1.EST, id), 'succeeded');
    strict_1.default.equal(await change('offer', third), 'changed');
    strict_1.default.equal(Number(await at(approved_amount_design_js_1.EST, id, 'amount')), 1050);
}, [
    ...approved_amount_design_js_1.design,
    [link(approved_amount_design_js_1.EST, 'Offer', approved_amount_design_js_1.RATE), link(approved_amount_design_js_1.EST, 'Contact', approved_amount_design_js_1.RATE)],
    [
        starts('amount', 'offer', 'per_hour'),
        starts('words', 'contact', 'name'),
    ],
    [(0, link_later_change_js_1.mayChange)(approved_amount_design_js_1.EST, ['offer', 'contact'])],
]));
(0, node_test_1.default)('BATCH-281: a stage prepares no bill from an amount that was changed since the approval', { timeout: 900_000 }, () => (0, approved_amount_world_js_1.withApprovedAmounts)('batch-281-approved-stage', async ({ make, approve, before, confirm, world }) => {
    const client = (0, node_crypto_1.randomUUID)();
    const made = await world.invoke('custom_client_create', {
        recordId: client,
        values: { [(0, approved_amount_design_js_1.field)('custom_client_name')]: 'Ruben Oak' },
        relations: {},
    });
    strict_1.default.equal(made.outcome, 'succeeded');
    const job = async () => {
        const id = await make(approved_amount_design_js_1.JOB, { name: 'J', currency: 'CAD' }, { client });
        const line = await make(approved_amount_design_js_1.LINE, { line_number: '1', item: 'Weld', price: '980' }, { parent: id });
        await approve(`${approved_amount_design_js_1.JOB}_action_approve`, approved_amount_design_js_1.JOB, id);
        return { id, line };
    };
    const bills = async () => (await world.list('northstar.app:query.custom_invoice_list')).length;
    const send = `${approved_amount_design_js_1.JOB}_action_send`;
    const good = await job();
    strict_1.default.equal(await confirm(send, good.id), 'succeeded');
    strict_1.default.equal(await bills(), 1);
    const { id, line } = await job();
    await before(approved_amount_design_js_1.LINE, line, 'price', '1020');
    const told = await confirm(send, id).catch((error) => String(error));
    strict_1.default.match(told, new RegExp(`${approved_amount_design_js_1.KEPT}|Approved at 980\\.00`, 'u'), 'a stage billed 1,020.00 on an approval of 980.00');
    strict_1.default.equal(await bills(), 1);
}, [
    ...approved_amount_design_js_1.billing,
    [
        {
            kind: 'addLinkedStep',
            entity: (0, approved_amount_design_js_1.entity)(approved_amount_design_js_1.JOB),
            action: 'Send',
            operation: `northstar.app:operation.${approved_amount_design_js_1.JOB}_invoice_generate`,
        },
    ],
]));
