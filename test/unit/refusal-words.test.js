"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** CLOSED-WORDS-1: what the list of refusals says, and where it keeps quiet. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const gateway_error_codes_js_1 = require("../../apps/web/src/gateway-error-codes.js");
const message_render_js_1 = require("../../apps/web/src/message-render.js");
const refusal_words_js_1 = require("../../apps/web/src/refusal-words.js");
const step_actions_js_1 = require("../../apps/web/src/step-actions.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const raised = (message, code = 'P0001') => Object.assign(new Error(message), { code });
(0, node_test_1.default)('closed books name the last closed day, and nothing else a refusal carries is shown', () => {
    strict_1.default.equal((0, plain_refusals_js_1.refusalSentence)(raised('ledger.closedBooks: 2026-01-31')), 'The books are closed through 31 January 2026. Use a later date, or ask who may reopen them.');
    strict_1.default.equal((0, plain_refusals_js_1.refusalSentence)(raised('ledger.closedBooks')), 'The books are closed for that day. Use a later date, or ask who may reopen them.');
    strict_1.default.equal((0, plain_refusals_js_1.refusalSentence)(raised('ledger.closeFuture')), 'A month can be closed from the day after its last day.');
    const secret = '7c0f5f0e-0000-4000-8000-000000000001';
    for (const code of ['stockOpening.moved', 'bank.outstandingRefused'])
        strict_1.default.doesNotMatch((0, plain_refusals_js_1.refusalSentence)(raised(`${code}: ${secret}`)), /7c0f5f0e/u, code);
});
(0, node_test_1.default)('a code nobody listed keeps the cautious words', () => {
    for (const unknown of [
        raised('ledger.neverHeardOf'),
        raised('ledger.closeFutureButOther'),
        raised('duplicate key value violates unique constraint', '23505'),
        new TypeError('undefined is not a function'),
        'ledger.closeFuture',
    ]) {
        strict_1.default.equal((0, refusal_words_js_1.refusalWords)(unknown), null);
        const { html } = (0, surface_runtime_js_1.renderApplicationDiagnostic)(422, { code: 'OPERATION_UNAVAILABLE' }, unknown);
        strict_1.default.match(html, /could not be completed safely/u);
    }
});
(0, node_test_1.default)('the page keeps its code and says the sentence instead of the general words', () => {
    const { html } = (0, surface_runtime_js_1.renderApplicationDiagnostic)(422, { code: 'OPERATION_UNAVAILABLE' }, raised('ledger.closeNotForward'));
    strict_1.default.match(html, /data-diagnostic-code="OPERATION_UNAVAILABLE"/u);
    strict_1.default.match(html, /<h1[^>]*>Not done<\/h1>/u);
    strict_1.default.match(html, /The books are closed through that day already\./u);
    strict_1.default.doesNotMatch(html, /could not be completed safely/u);
});
(0, node_test_1.default)('a missing right says the same whether or not the thing is there, and proves nothing about the step', () => {
    const right = (0, refusal_words_js_1.refusalWords)(raised('ledger.unavailable'));
    strict_1.default.match(right.sentence, /You may not do this here, or what it needs/u);
    strict_1.default.equal(right.certain, false);
    // The pages that have their own words for a missing right still ask first.
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(raised('ledger.unavailable')), null);
});
(0, node_test_1.default)('only a refusal the database raised by its name undid its step for certain', () => {
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(raised('ledger.closeFuture')), true);
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(raised('ledger.unavailable')), false);
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(raised('ledger.neverHeardOf')), false);
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(new Error('ledger.closeFuture')), false);
    strict_1.default.equal((0, surface_composition_js_1.typedRefusal)(raised('ledger.planBusy', '55P03')), false);
});
(0, node_test_1.default)('a refusal inside another one speaks when the outer one is not listed', () => {
    const outer = new Error('it failed', {
        cause: raised('bank.depositVoided'),
    });
    strict_1.default.equal((0, refusal_words_js_1.refusalWords)(outer)?.code, 'bank.depositVoided');
});
(0, node_test_1.default)('a step of a list says the reason', () => {
    strict_1.default.equal((0, step_actions_js_1.stepActionRefusal)(raised('ledger.closedBooks: 2026-01-31'), {
        kind: 'issueBill',
        step: 'Issue',
        typeLabel: 'Invoice',
    }), 'The books are closed through 31 January 2026. Use a later date, or ask who may reopen them.');
});
(0, node_test_1.default)('an archive names the kinds and the first three, and never a kind that may not be seen', () => {
    const link = { entityId: 'e', relationId: 'r', line: false };
    strict_1.default.deepEqual((0, plain_refusals_js_1.blockingLinks)(Object.assign(raised('x', 'MODULE_ARCHIVE_RESTRICTED'), {
        details: { dependents: JSON.stringify([link]) },
    })), [link]);
    strict_1.default.deepEqual((0, plain_refusals_js_1.blockingLinks)(new Error('x')), []);
    const found = (names, more = false, unnamed = false) => ({
        names,
        more,
        unnamed,
    });
    strict_1.default.equal((0, plain_refusals_js_1.blockedBySentence)([
        { label: 'Invoices', line: false, found: found(['IN-1', 'IN-2'], true) },
        { label: 'Orders', line: false, found: found([], false, true) },
        { label: 'Payslips', line: false, found: null },
    ]), 'This record is still used by: Invoices IN-1, IN-2 and more; Orders without a number yet. Something that you may not see is in the way too. Archive those first. If one of them has to stay, because it was issued, posted or finished, this record stays too: close or void it instead. Nothing was changed.');
    // Two links of one kind are one kind, at most three of it.
    strict_1.default.match((0, plain_refusals_js_1.blockedBySentence)([
        { label: 'Jobs', line: false, found: found(['J-1', 'J-2']) },
        { label: 'Jobs', line: false, found: found(['J-2', 'J-3', 'J-4']) },
    ]), /used by: Jobs J-1, J-2, J-3 and more\./u);
    // Lines come in no order of their own: the sentence has one.
    for (const names of [
        ['Width', 'Length', 'Bolt 10', 'Bolt 9'],
        ['Bolt 9', 'Length', 'Width', 'Bolt 10'],
    ])
        strict_1.default.match((0, plain_refusals_js_1.blockedBySentence)([
            { label: 'Results', line: true, found: found(names) },
        ]), /still has lines: Results Bolt 9, Bolt 10, Length and more\./u);
    strict_1.default.equal((0, plain_refusals_js_1.blockedBySentence)([{ label: 'Payslips', line: false, found: null }]), null);
});
(0, node_test_1.default)('a message that says itself what happened keeps its words; only general words give way', () => {
    const body = (name, code) => {
        const refusal = Object.assign(new Error(code), { name, code });
        const ref = (0, gateway_error_codes_js_1.operationMessageRef)(refusal);
        return (0, message_render_js_1.messageBody)(ref, 'Operation', 'h2', false, (0, message_render_js_1.saidForGeneral)(ref, (0, refusal_words_js_1.refusalWords)(refusal)?.sentence));
    };
    const slip = body('LineStockDraftRefusal', 'LINE_STOCK_DRAFT_REFUSED');
    strict_1.default.match(slip, />Nothing was taken from stock</u);
    strict_1.default.match(slip, /nothing is left to take/u);
    strict_1.default.match(body('InventoryPostingError', 'INVENTORY_STOCK_BOOKED'), />Not done<.*This stock is booked/u);
});
(0, node_test_1.default)('BATCH-282: a step of which it is not known whether it was done is never said to have done nothing', () => {
    const said = (0, refusal_words_js_1.refusalWords)(new Error('step.notKnown'));
    strict_1.default.equal(said?.certain, false);
    strict_1.default.match(said.sentence, /not known yet whether this was done/u);
});
