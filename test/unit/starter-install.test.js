"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STARTER-INSTALL-1: the six steps of the first starter, drafted by the
 * Builder's own functions one after another on one application, and each
 * recorded change read back as the step it is.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
// The six steps the signed-in Builder takes, as before STARTER-2.
const starter = (0, index_js_3.builderStarter)(index_js_1.DISTRIBUTION_STARTER);
const NS = 'northstar.app';
const app = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** What the Builder drafts for one form's choices. */
function draft(authored, choices) {
    const { label, charge, receipt, document } = choices;
    return charge
        ? (0, index_js_3.draftReceiptPayable)(authored, label, {
            ...charge,
            prefix: charge.prefix,
            product: charge.product,
        })
        : receipt
            ? (0, index_js_3.draftSettlement)(authored, label, receipt)
            : (0, index_js_3.draftLinkedDocument)(authored, `${NS}:entity.${starter.on}`, label, 'exactDecimal', document);
}
function installAll(names = {}) {
    let authored = app();
    const live = new Map();
    const saved = [];
    for (const step of starter.steps) {
        const chosen = names[step.id] ?? (0, index_js_3.starterNames)(step);
        const choices = (0, index_js_3.starterChoices)(NS, step, chosen, live);
        strict_1.default.ok(choices, step.id + ' is not open');
        const parsed = (0, index_js_3.parseCustomizationPatch)(draft(authored, choices));
        strict_1.default.equal(parsed.status, 'parsed', step.id + JSON.stringify(parsed));
        strict_1.default.ok(parsed.status === 'parsed');
        const applied = (0, index_js_3.applyCustomizationPatches)(authored, [parsed.patch], undefined, true);
        strict_1.default.ok(applied.status === 'applied', step.id + ': ' + JSON.stringify(applied));
        const change = (0, index_js_3.pinCompiledPostings)((0, index_js_3.preparePatchForRecording)(parsed.patch), (0, index_js_2.normalizeApplicationPackage)(applied.authored));
        strict_1.default.ok(change, step.id + ' has no recorded change');
        strict_1.default.ok((0, index_js_3.matchesLinkedDocument)(authored, change), step.id + ' is not a shape the staff worker admits');
        strict_1.default.deepEqual((0, index_js_3.savedStarterStep)(NS, step, change, live), chosen);
        saved.push({ id: step.id, base: authored, change });
        live.set(step.id, (0, index_js_3.createdRecordTypes)(NS, change).map((one) => one.entityId));
        authored = applied.authored;
    }
    return { live, saved };
}
const installed = installAll();
const change = (id, over = {}) => ({
    patchId: id,
    change: installed.saved.find((one) => one.id === id).change,
    live: true,
    ...over,
});
/** Record types active once `ids` are live. */
const activeTypes = (...ids) => new Map(ids.flatMap((id) => (0, index_js_3.createdRecordTypes)(NS, change(id).change).map((one) => [one.entityId, one.label])));
const states = (active, changes) => (0, index_js_3.starterProgress)(NS, starter, active, changes).steps.map((one) => one.state);
(0, node_test_1.default)('all six steps fit one application, in shapes the Builder clicks', () => {
    strict_1.default.equal(installed.saved.length, 6);
});
(0, node_test_1.default)('the steps are recognised under other names, and nothing else is', () => {
    const names = {
        'purchase-orders': { name: 'Buying' },
        'supplier-payments': { name: 'Paid out', second: 'Used on', prefix: 'OUT' },
        'sales-orders': { name: 'Selling', second: 'Charges', prefix: 'C1' },
    };
    // Each recorded change is read back under its names inside installAll.
    const renamed = installAll(names);
    const buying = renamed.saved[0].change;
    // The same change with one choice altered is no step of the starter.
    const altered = (edit) => JSON.parse(edit(JSON.stringify(buying)));
    const first = starter.steps[0];
    const none = new Map();
    strict_1.default.deepEqual((0, index_js_3.savedStarterStep)(NS, first, buying, none), {
        name: 'Buying',
    });
    for (const [from, to] of [
        ['"supply"', '"demand"'],
        ['"Unit price"', '"Price each"'],
        ['entity.party', 'entity.item'],
        ['"Order lines"', '"Rows"'],
    ]) {
        const other = altered((text) => text.replaceAll(from, to));
        strict_1.default.notDeepEqual(other, buying);
        strict_1.default.equal((0, index_js_3.savedStarterStep)(NS, first, other, none), null, 'a change with ' + to + ' was read as the step');
    }
    for (const [index, step] of starter.steps.entries())
        for (const [at, saved] of installed.saved.entries())
            strict_1.default.equal((0, index_js_3.savedStarterStep)(NS, step, saved.change, installed.live) !== null, index === at, `${saved.id} read as ${step.id}`);
});
(0, node_test_1.default)('a step is shown live only when its change went live and its records are there', () => {
    const first = 'purchase-orders';
    strict_1.default.deepEqual(states(new Map(), []), [
        'open',
        'closed',
        'closed',
        'closed',
        'open',
        'closed',
    ]);
    strict_1.default.deepEqual((0, index_js_3.starterProgress)(NS, starter, new Map(), []).steps.map((one) => one.reason), [
        undefined,
        'Opens once Purchase orders is live.',
        'Opens once Goods receipts and Purchase orders are live.',
        'Opens once Supplier bills is live.',
        undefined,
        'Opens once Sales orders is live.',
    ]);
    strict_1.default.deepEqual(states(activeTypes(first), [change(first)]).slice(0, 3), [
        'live',
        'open',
        'closed',
    ]);
    // Approved and sent, but not switched on: a record type of that name that
    // came another way does not make the step live, nor opens the next one.
    const sent = change(first, {
        live: false,
        request: { status: 'APPROVED', sentence: 'Approved.' },
    });
    strict_1.default.deepEqual(states(activeTypes(first), [sent]).slice(0, 2), [
        'waiting',
        'closed',
    ]);
    // Went live once, and its record type is gone since.
    strict_1.default.deepEqual(states(new Map(), [change(first)]).slice(0, 2), [
        'open',
        'closed',
    ]);
    for (const [status, state] of [
        ['REQUESTED', 'waiting'],
        ['PREPARED', 'decision'],
        ['REFUSED', 'refused'],
        ['EXPIRED', 'refused'],
        ['WITHDRAWN', 'refused'],
        ['UNATTENDED', 'refused'],
        ['NOT_LIVE', 'refused'],
    ])
        strict_1.default.equal(states(new Map(), [
            change(first, { live: false, request: { status, sentence: status } }),
        ])[0], state, status);
    strict_1.default.equal(states(new Map(), [change(first, { live: false })])[0], 'saved');
    // Every step live.
    const ids = starter.steps.map((step) => step.id);
    strict_1.default.deepEqual(states(activeTypes(...ids), ids.map((id) => change(id)).reverse()), ids.map(() => 'live'));
});
(0, node_test_1.default)('a renamed record type keeps its step live under its new name', () => {
    const active = activeTypes('purchase-orders');
    const [id] = [...active.keys()];
    active.set(id, 'Buying');
    const { steps } = (0, index_js_3.starterProgress)(NS, starter, active, [
        change('purchase-orders'),
    ]);
    strict_1.default.equal(steps[0].state, 'live');
    strict_1.default.equal(steps[0].names.name, 'Buying');
});
(0, node_test_1.default)('names a step may not take are refused in plain words', () => {
    const active = activeTypes('purchase-orders');
    const progress = (0, index_js_3.starterProgress)(NS, starter, active, [
        change('purchase-orders'),
    ]);
    const taken = new Set(active.keys());
    const ask = (step, names) => {
        const made = (0, index_js_3.requestedStarterStep)(NS, starter, progress, taken, {
            step,
            ...names,
        });
        return 'refusal' in made ? made.refusal : 'accepted';
    };
    strict_1.default.equal(ask('goods-receipts', { name: ' purchase ORDERS ' }), 'The name “purchase ORDERS” is already used in this app. Choose another name.');
    strict_1.default.equal(ask('sales-orders', { name: 'Sales', second: 'sales', prefix: 'INV' }), 'Give the two record types different names.');
    strict_1.default.match(ask('sales-orders', { name: 'Sales', second: 'Bills', prefix: 'inv' }), /starts with a capital letter/u);
    strict_1.default.match(ask('purchase-orders', { name: 'Purchase orders 2' }), /already live as Purchase orders/u);
    strict_1.default.equal(ask('goods-receipts', { name: 'Goods receipts' }), 'accepted');
});
(0, node_test_1.default)('the starters shipped beside the application are the declared ones', () => {
    strict_1.default.deepEqual(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/starters.json', 'utf8')), index_js_1.STARTERS, 'run node --import tsx apps/web/scripts/generate-starters.ts');
});
(0, node_test_1.default)('Today offers the starter to an empty application and while it is unfinished, not beside a design of one’s own', () => {
    const steps = starter.steps.map((step) => step.id);
    const own = {
        patchId: 'own',
        live: true,
        change: {
            kind: 'changeSet',
            patches: [{ kind: 'addRecordType', label: 'Site visits' }],
        },
    };
    const invites = (changes) => (0, index_js_3.starterInvites)(NS, starter, changes);
    strict_1.default.equal(invites([]), 0);
    strict_1.default.equal(invites([{ ...own, live: false }]), 0);
    strict_1.default.equal(invites([own]), null);
    strict_1.default.equal(invites([own, change(steps[0])]), 1);
    strict_1.default.equal(invites(steps.map((id) => change(id)).reverse()), null);
});
