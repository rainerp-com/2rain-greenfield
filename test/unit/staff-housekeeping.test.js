"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_housekeeping_js_1 = require("../../apps/api/src/staff-housekeeping.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const cost_home_designs_js_1 = require("../helpers/cost-home-designs.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const reversal_words_js_1 = require("../../packages/canonical-model/src/reversal-words.js");
const journal_reversal_js_1 = require("../../apps/web/src/journal-reversal.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('no housekeeping runs unless it is named with the ruling that opened it', () => {
    const none = { jobs: [], acceptsBacklog: false, refused: [] };
    for (const absent of [undefined, '', '  '])
        strict_1.default.deepEqual((0, staff_housekeeping_js_1.staffHousekeeping)(absent), none);
    strict_1.default.deepEqual((0, staff_housekeeping_js_1.staffHousekeeping)(' reversals@2026-12-23/9, bookings@2026-12-23/8, bookingBacklog '), {
        jobs: [
            { job: 'reversals', rulingDate: '2026-12-23', answer: 9 },
            { job: 'bookings', rulingDate: '2026-12-23', answer: 8 },
        ],
        acceptsBacklog: true,
        refused: [],
    });
    // A known job without its own ruling does not start; the others do.
    for (const unruled of [
        'reversals',
        'reversals@',
        'reversals@2026-12-23',
        'reversals@2026-12-23/8',
        'reversals@2026-02-30/9',
        'reversals@soon/9',
        'reversals@2026-12-23/9@x',
    ]) {
        const asked = (0, staff_housekeeping_js_1.staffHousekeeping)('discussionNotices@2026-12-23/8,' + unruled);
        strict_1.default.deepEqual(asked.jobs.map(({ job }) => job), ['discussionNotices'], unruled + ' was opened without the ruling that opens it');
        strict_1.default.deepEqual(asked.refused.map(({ work }) => work), ['reversals']);
    }
    for (const wrong of [
        'all',
        'on',
        'reversal@2026-12-23/9',
        'reversals@2026-12-23/9,',
        'reversals@2026-12-23/9,reversals@2026-12-23/9',
        'Bookings@2026-12-23/8',
        'bookingBacklog',
        'bookings@2026-12-23/8,bookingBacklog@2026-12-23/8',
        'toString@2026-12-23/9',
    ])
        strict_1.default.throws(() => (0, staff_housekeeping_js_1.staffHousekeeping)(wrong), /STAFF_WORKER_HOUSEKEEPING/u);
});
(0, node_test_1.default)('a refused reversal is told in plain words, never by the name of the refusal', () => {
    const told = (reason) => (0, reversal_words_js_1.reversalRefusalWords)(reason);
    strict_1.default.match(told('ledger.closedBooks: 2026-01-31'), /closed through 2026-01-31\. Reopen/u);
    strict_1.default.match(told('ledger.reversalDeferred: P0001 fixedAsset.sourceCapitalized: x'), /Withdraw that asset first/u);
    // ASSET-VOID-GUARD-1: a stored reason may be cut short, so its words are fixed.
    const gone = told('ledger.reversalDeferred: P0001 fixedAsset.sourceDisposed: The cost');
    strict_1.default.match(gone, /sold or scrapped.*bookkeeper/u);
    strict_1.default.doesNotMatch(gone, /[Ww]ithdraw/u);
    strict_1.default.match(told('ledger.reversalDeferred: 40P01 deadlock'), /busy/u);
    for (const reason of [
        'ledger.closedBooks',
        'ledger.controlRoleRefused',
        'ledger.accountUnavailable',
        'ledger.calendarUnavailable',
        'ledger.reversalDeferred: XX000 relation "x" is broken',
        'anything',
    ])
        strict_1.default.doesNotMatch(told(reason), /ledger\.|XX000|relation|anything/u);
    const open = {
        state: 'open',
        operationId: 'post',
        entryNumber: 4,
        reverseOn: '2026-01-31',
        due: false,
        byItself: false,
    };
    strict_1.default.match((0, journal_reversal_js_1.journalReversalWords)(open).sentences[0], /to be reversed by hand on 2026-01-31/u);
    strict_1.default.match((0, journal_reversal_js_1.journalReversalWords)({ ...open, byItself: true }).sentences[0], /The system posts the reversal by itself on that day/u);
});
// Who can meet a due reversal: the first record type that collects costs gives
// the journal its review card, but no page offers the Reverse on date yet.
(0, node_test_1.default)('a ready form gives the journal its review card; no page offers Reverse on', () => {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([
        { name: 'Purchases', draft: (base) => (0, cost_home_designs_js_1.purchasesChange)(base) },
        { name: 'Deliveries', draft: (base) => (0, cost_home_designs_js_1.deliveriesChange)(base) },
        {
            name: 'Jobs',
            draft: (base) => (0, index_js_1.draftLinkedDocument)(base, NS + 'entity.location', 'Jobs', 'exactDecimal', {
                linesLabel: 'Parts',
                valueLabel: 'Quantity',
                stock: 'demandAndTakeWithCost',
                recordCost: true,
                reference: { label: 'Product', target: NS + 'entity.item' },
            }),
        },
    ]);
    const post = authored.operations.find(({ operationId }) => operationId === NS + 'operation.bookkeeping_draft_post');
    strict_1.default.ok(post?.documentPosting?.costObject);
    strict_1.default.doesNotMatch(JSON.stringify(authored.surfaces), /field\.bookkeeping_draft_reverse_on/u);
});
(0, node_test_1.default)('the refused close says what to do also when the journals cannot be read', async () => {
    strict_1.default.ok((0, journal_reversal_js_1.reversalStopsClose)(new Error('ledger.closeReversalDue: 2')));
    strict_1.default.ok(!(0, journal_reversal_js_1.reversalStopsClose)(new Error('ledger.closeNotForward')));
    const read = (total) => ({
        ofJournal: () => Promise.resolve(null),
        waiting: () => Promise.reject(new Error('not asked')),
        due: () => total < 0
            ? Promise.reject(new Error('ledger.readUnavailable'))
            : Promise.resolve({
                total,
                journals: [
                    {
                        entryNumber: 7,
                        reverseOn: '2026-01-31',
                        entityId: 'a',
                        recordId: 'b',
                    },
                ],
            }),
    });
    const words = (total) => (0, journal_reversal_js_1.closeStoppedWords)({}, read(total), 'company', '2026-01-31');
    const named = await words(3);
    strict_1.default.deepEqual(named.journals.map(({ name, when }) => name + when), ['Journal entry 7, to be reversed on 2026-01-31']);
    strict_1.default.equal(named.more, 'And 2 more.');
    const unread = await words(-1);
    strict_1.default.match(unread.why, /The books were not closed\. A journal was to be/u);
    strict_1.default.match(unread.wayOut, /choose Review the reversal/u);
    strict_1.default.deepEqual([unread.journals, unread.more], [[], null]);
});
