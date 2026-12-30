"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-MONTH-1: a part of the monthly books, as Customize, the assistant and
 * the approver see it; a company that did not ask for it keeps every byte.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const monthly_books_js_1 = require("../../packages/canonical-model/src/monthly-books.js");
const tick_actions_js_1 = require("../../packages/canonical-model/src/tick-actions.js");
const step_engines_js_1 = require("../../packages/postgres-provider/src/step-engines.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const declare_monthly_books_js_1 = require("../../packages/customization/src/change-kinds/declare-monthly-books.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
(0, node_test_1.default)('a part is added and taken off again, and leaves no trace', () => {
    const before = (0, monthly_books_designs_js_1.baseAuthored)();
    const on = (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.repeats)()]);
    strict_1.default.deepEqual(on.monthlyBooks, [
        { part: 'repeatingJournal', entityId: monthly_books_designs_js_1.DRAFT },
    ]);
    const rest = { ...on };
    delete rest.monthlyBooks;
    strict_1.default.deepEqual(rest, (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.repeats)(), (0, monthly_books_designs_js_1.repeats)(false)]));
    strict_1.default.deepEqual(rest.permissions, before.permissions);
    strict_1.default.deepEqual(rest.operations, before.operations);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(before)).includes(monthly_books_js_1.MONTHLY_BOOKS_OPERATION_READER));
    strict_1.default.equal(Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(on))), monthly_books_js_1.MONTHLY_BOOKS_OPERATION_READER);
});
(0, node_test_1.default)('what changes nothing, and a record type that cannot carry it, are refused in words', () => {
    const refused = (...chain) => {
        const outcome = (0, monthly_books_designs_js_1.booksChain)(chain);
        strict_1.default.equal(outcome.status, 'refused');
        return outcome;
    };
    strict_1.default.match(refused((0, monthly_books_designs_js_1.repeats)(), (0, monthly_books_designs_js_1.repeats)()).message, /has this part already/u);
    strict_1.default.match(refused((0, monthly_books_designs_js_1.repeats)(false)).message, /does not have this part/u);
    const item = 'northstar.app:entity.item';
    const { code, message } = refused({ ...(0, monthly_books_designs_js_1.repeats)(), entity: item });
    strict_1.default.equal(code, 'CUSTOMIZE_MONTHLY_BOOKS_INVALID');
    strict_1.default.match(message, /cannot stand beside that record type/u);
    // The compiler asks the same question of a design written by hand.
    const forged = {
        ...(0, monthly_books_designs_js_1.baseAuthored)(),
        monthlyBooks: [{ part: 'repeatingJournal', entityId: item }],
    };
    strict_1.default.equal((0, monthly_books_js_1.monthlyBooksProblem)(forged)?.entityId, item);
});
(0, node_test_1.default)('the approver reads what comes, that nothing posts by itself, and what stays', () => {
    const [from, to] = [(0, monthly_books_designs_js_1.baseAuthored)(), (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.repeats)()])];
    const [sentence, ...more] = (0, declare_monthly_books_js_1.monthlyBooksSentences)(from, to);
    strict_1.default.equal(more.length, 0);
    strict_1.default.match(sentence, /“Journal draft” gets “Repeat this journal”/u);
    strict_1.default.match(sentence, /Nothing is posted by itself/u);
    strict_1.default.match(sentence, /no permission is added/u);
    strict_1.default.match((0, declare_monthly_books_js_1.monthlyBooksSentences)(to, from)[0], /no longer repeats/u);
    strict_1.default.deepEqual((0, declare_monthly_books_js_1.monthlyBooksSentences)(to, to), []);
});
(0, node_test_1.default)('only the journal is offered anew: a statement and a run are blocks of their own now', () => {
    const parts = customization
        .changeKindOffers(declare_monthly_books_js_1.monthlyBooksKind, customization.customizationTargets(normal((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]))))
        .map((o) => {
        const { part, entityId } = o;
        return `${part} ${entityId}`;
    })
        .sort();
    strict_1.default.deepEqual(parts, [`repeatingJournal ${monthly_books_designs_js_1.DRAFT}`]);
});
(0, node_test_1.default)('TICK-ACT-1: a payment run published before is replayed byte for byte, does nothing and is only taken off', () => {
    const run = (show) => ({
        kind: 'declareMonthlyBooks',
        part: 'paymentRun',
        entity: monthly_books_designs_js_1.PAYMENT_TYPE,
        show,
    });
    const plain = (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]);
    const on = (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)(), run(true)]);
    // The design as it was stored before, and nothing of today's catalogue in it.
    strict_1.default.deepEqual(on, {
        ...plain,
        monthlyBooks: [{ part: 'paymentRun', entityId: monthly_books_designs_js_1.PAYMENT_TYPE }],
    });
    strict_1.default.deepEqual((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)(), run(true), run(false)]), plain);
    strict_1.default.deepEqual((0, tick_actions_js_1.bindTickActions)(normal(on)), []);
    const offered = (authored) => customization
        .changeKindOffers(declare_monthly_books_js_1.monthlyBooksKind, customization.customizationTargets(normal(authored)))
        .some((one) => one.part === 'paymentRun');
    strict_1.default.equal(offered(plain), false);
    strict_1.default.equal(offered(on), true);
});
(0, node_test_1.default)('it is closed where people sign in, by its kind and by its pages', () => {
    strict_1.default.ok(staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareMonthlyBooks'), 'the kind is open in the real sign-in');
    const pilot = (0, node_fs_1.readFileSync)('apps/api/src/pilot-composition-root.ts', 'utf8');
    for (const page of ['repeatingJournals'])
        strict_1.default.ok(!pilot.includes(page), `${page} is composed for the sign-in`);
    // TICK-ACT-1: ticked rows are there, the engine that pays is not.
    strict_1.default.match(pilot, /tickRun: tickRun\(\s*pool,\s*operationGateway,\s*operationMediation,\s*withoutEngine\(engines, 'settle'\),\s*\)/u, 'paying several bills is composed for the sign-in');
    strict_1.default.equal(pilot.match(/tickRun\(/gu)?.length, 1);
    const engines = { of: (kind) => ({ kind }) };
    strict_1.default.equal((0, step_engines_js_1.withoutEngine)(engines, 'settle').of('settle'), null);
    strict_1.default.ok((0, step_engines_js_1.withoutEngine)(engines, 'settle').of('prepareDue'));
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = customization.customizationTargets(normal((0, monthly_books_designs_js_1.baseAuthored)()));
    const offers = customization.changeKindOffers(declare_monthly_books_js_1.monthlyBooksKind, targets);
    const offer = offers.find((o) => o.part === 'repeatingJournal');
    strict_1.default.ok(offer, 'the builder offers the journal draft');
    const input = customization.changeKindFormInput(declare_monthly_books_js_1.monthlyBooksKind, offer, {});
    strict_1.default.deepEqual(input, (0, monthly_books_designs_js_1.repeats)());
    const shown = customization.changeKindOffers(declare_monthly_books_js_1.monthlyBooksKind, customization.customizationTargets(normal((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.repeats)()]))));
    strict_1.default.deepEqual(customization.changeKindFormInput(declare_monthly_books_js_1.monthlyBooksKind, shown.find((o) => o.part === 'repeatingJournal'), {}), (0, monthly_books_designs_js_1.repeats)(false));
    const [built] = customization.changeKindMembers(declare_monthly_books_js_1.monthlyBooksKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareMonthlyBooks'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-monthly-books',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Our rent is the same every month', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
