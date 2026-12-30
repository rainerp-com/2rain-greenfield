"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OWN-NAMES-1: a sentence names another record through one place, `told` of
 * `recordNames` (module-runtime-interpreter.ts), which asks whether THIS person
 * may open it, not only its type (READ-SCOPE-1). A statement that reads a
 * record's name by itself goes round that place. This list holds every one there
 * is, and why it tells nobody too much; a new one is red until it goes through
 * the shared place, or says here why it need not.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const ROOT = 'packages/postgres-provider/src';
const NAMER = 'module-runtime-interpreter.ts';
const READS_A_NAME = /\bAS (?:title|name|label|number|host_name)\b/gu;
const ADMITTED = [
    {
        why: 'The shared namer itself, the title of the pressed record, and timelines, which a type kept to own records cannot have.',
        files: {
            'module-runtime-interpreter.ts': 6,
        },
    },
    {
        why: "It asks whose the record is, or names it by the person's own read.",
        files: {
            'approval-lines-read.ts': 2,
            // Lists over records (SOURCES-MORE-1): `typedRecords` puts whose they are
            // into every statement, and asks each type's own read before it.
            'approval-read.ts': 1,
            'due-again-read.ts': 5,
            'give-numbers.ts': 1,
            'linked-record-facts.ts': 1,
            'made-plan-read.ts': 3,
            'open-accounts.ts': 1,
            'open-documents-read.ts': 2,
            'open-item-detail.ts': 2,
            'paper-read.ts': 1,
            'pick-sheet-read.ts': 3,
            'record-changes-read.ts': 1,
            'record-follows-host.ts': 2,
            'step-due-read.ts': 1,
            'time-read.ts': 1,
        },
    },
    {
        why: 'The record the person acts on, its own lines, or a list no role can be cut from.',
        files: {
            'line-item-later.ts': 1,
            'lines-moved.ts': 1,
            'move-approval-service.ts': 1,
            'record-facts.ts': 3,
            'starting-prices.ts': 2,
        },
    },
    {
        why: 'No record of a company: columns, constraints, files, the person themself.',
        files: {
            'document-attachments.ts': 1,
            'migrations.ts': 12,
            'module-storage-materializer.ts': 13,
            'record-file-import.ts': 2,
            // What the design calls a field, for the review.
            'record-with-lines.ts': 1,
            'request-context.ts': 1,
            'source-report-sql.ts': 1,
            'work-log.ts': 1,
        },
    },
    {
        why: "Billing, stock, counting and other engines. A type with such a part cannot be kept to a role's own records (`ownRecordsProblem`), so its reads show all or nothing.",
        files: {
            'bill-rules-read.ts': 4,
            'billed-shares-read.ts': 1,
            'billed-stands.ts': 5,
            'billing-corrected.ts': 1,
            'billing-credited.ts': 2,
            'billing-members.ts': 2,
            'bills-paid-fact.ts': 1,
            'buying-orders.ts': 1,
            'credit-exposure.ts': 2,
            'direct-delivery.ts': 4,
            'docgen-bill.ts': 3,
            'docgen-capability-executor.ts': 1,
            'docgen-collect.ts': 2,
            'docgen-hand-typed.ts': 1,
            'docgen-invoiced-guard.ts': 1,
            'docgen-open-drafts.ts': 2,
            'docgen-time.ts': 1,
            'document-stock-custody.ts': 2,
            'going-out.ts': 1,
            // The lot or serial number of the goods on a count's line.
            'later-count.ts': 1,
            'line-put-back.ts': 2,
            'line-stock-draft.ts': 7,
            'line-stock-guard.ts': 1,
            'line-stock-hold.ts': 11,
            'meter-readings.ts': 1,
            'open-item-capability-executor.ts': 5,
            'ordered-for-facts.ts': 1,
            'ordered-for-read.ts': 3,
            'own-company-bills.ts': 1,
            'press-steps.ts': 2,
            'return-credit-plan.ts': 1,
            'settlement-capability-executor.ts': 1,
            // Papers and journals that are not in the books yet: only types that post.
            'standing-open-read.ts': 1,
            'stock-numbers-read.ts': 2,
            'stock-source-read.ts': 3,
            'structure-read.ts': 2,
            'supplied-line-words.ts': 3,
            'waiting-stock.ts': 1,
        },
    },
];
const HOW = 'Name a record with `names.told` (a list, asked once) or `names.title`: they ask whether this person may open that very record. A read of its own stands in ADMITTED with the reason.';
const sources = (0, node_fs_1.readdirSync)(ROOT, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => [file, (0, node_fs_1.readFileSync)((0, node_path_1.join)(ROOT, file), 'utf8')]);
const count = (text, pattern) => [...text.matchAll(pattern)].length;
(0, node_test_1.default)('OWN-NAMES-1: no new statement reads the name of a record beside the shared place', () => {
    const found = Object.fromEntries(sources.flatMap(([file, text]) => {
        const reads = count(text, READS_A_NAME);
        return reads ? [[file, reads]] : [];
    }));
    strict_1.default.deepEqual(found, Object.assign({}, ...ADMITTED.map(({ files }) => files)), HOW);
});
(0, node_test_1.default)('OWN-NAMES-1: the shared place asks whose the record is, and is the only one', () => {
    const namer = sources.find(([file]) => file === NAMER)[1];
    // The title of the pressed record, asked without this question, three times.
    strict_1.default.equal(count(namer, /\bnames\.own\(/gu), 3, HOW);
    for (const [file, text] of sources)
        if (file !== NAMER)
            strict_1.default.equal(count(text, /\bnames\.own\(/gu), 0, file);
    // A title column is found for the namer and for the pressed record alone.
    strict_1.default.equal(count(namer, /\blistTitleColumn\(/gu), 4, HOW);
    // Granted reads are copied with whose records they show, or name nothing.
    strict_1.default.equal(count(namer, /new Set\(\s*await withRecordCompanyPolicyClient/gu), 0, 'take granted reads over with `takeReads`');
});
