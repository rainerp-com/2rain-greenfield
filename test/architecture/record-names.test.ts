/**
 * OWN-NAMES-1: a sentence names another record through one place, `told` of
 * `recordNames` (module-runtime-interpreter.ts), which asks whether THIS person
 * may open it, not only its type (READ-SCOPE-1). A statement that reads a
 * record's name by itself goes round that place. This list holds every one there
 * is, and why it tells nobody too much; a new one is red until it goes through
 * the shared place, or says here why it need not.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = 'packages/postgres-provider/src';
const NAMER = 'module-runtime-interpreter.ts';
const READS_A_NAME = /\bAS (?:title|name|label|number|host_name)\b/gu;

const ADMITTED: readonly {
  readonly why: string;
  readonly files: Readonly<Record<string, number>>;
}[] = [
  {
    why: 'The shared namer itself, the title of the pressed record, the record a limit is about, which asks the total, the names and whose the record is before it (TOTALS-RULE-1), and timelines, which a type kept to own records cannot have.',
    files: {
      // FIRST-GUESS-1: the eighth is the list a guess is made from: whose each
      // record is stands in the statement, after the read of its type and of
      // its title was asked (`guessListOf`; control first-guess-records-of-others).
      'module-runtime-interpreter.ts': 8,
    },
  },
  {
    why: "It asks whose the record is, or names it by the person's own read.",
    files: {
      'approval-lines-read.ts': 2,
      // Lists over records (SOURCES-MORE-1): `typedRecords` puts whose they are
      // into every statement, and asks each type's own read before it.
      'approval-read.ts': 1,
      // The record it was asked on, the same way (ASKED-SHORT-1).
      'asked-short-read.ts': 1,
      // The accounts this program proposes; no record of anybody.
      'books-start-read.ts': 1,
      'currency-read.ts': 1,
      'due-again-read.ts': 5,
      // Expected numbers are for who may read all of them and what they are of;
      // a design keeps nobody to their own records of these types.
      'expected-read.ts': 1,
      'erasing-read.ts': 1,
      'give-numbers.ts': 1,
      'linked-record-facts.ts': 1,
      'made-plan-read.ts': 3,
      // `typedRecords`, as above: the emails, and the papers that were read.
      'mail-read.ts': 5,
      // Many at once only for who may read the whole list, not only their own.
      'many-record-labels.ts': 1,
      // Its papers, and the names of all parties of the type, are read only for who may
      // read every one of them (`readsPapers`).
      'match-papers.ts': 2,
      // Payments online: each joined with its paper through `typedRecords`.
      'online-payment-read.ts': 2,
      'open-accounts.ts': 1,
      'open-documents-read.ts': 2,
      // EXPLAIN-1: what an odd entry is called, told to who may read its whole
      // list; and who said that it is right, by the function of the history.
      'odd-source-read.ts': 2,
      'open-item-detail.ts': 2,
      'paper-read.ts': 1,
      // PARTS-1: which records keep a part there, told to who may read every one of
      // the type in every company and all of it (`readsEvery`); else not one name.
      'part-away-count.ts': 1,
      'pick-sheet-read.ts': 3,
      // Who went past an open list: the same, and the company that was asked for.
      'ready-before-read.ts': 2,
      // The other is the name of an app that did it, which is no record.
      'record-changes-read.ts': 2,
      'record-follows-host.ts': 2,
      'step-due-read.ts': 1,
      'time-read.ts': 1,
    },
  },
  {
    why: 'The record the person acts on, its own lines, or a list no role can be cut from.',
    files: {
      // GOODS-ODD-1: only that the record itself is cancelled, once it was opened.
      'goods-odd-action.ts': 1,
      'line-item-later.ts': 1,
      'lines-moved.ts': 1,
      // The payment that is taken back, and the papers it comes off: told only to
      // who may do both.
      'paper-payment.ts': 2,
      'move-approval-service.ts': 1,
      'record-facts.ts': 3,
      'starting-prices.ts': 2,
    },
  },
  {
    why: 'What is expected asks every list it reads, whole: who is kept from one, or to their own records, is told nothing of it (`restsOfNoBillYet`). One asks only which of its own journal drafts are archived; one the name of the supplier that others were merged into, whose list is asked whole as well; one a bill that names no work, whose list and whose supplier are asked too (ACCRUE-2).',
    files: { 'no-bill-yet-read.ts': 4 },
  },
  {
    why: 'No record of a company: columns, constraints, files, the person themself.',
    files: {
      // The accounts this program proposes for a place, the same for everybody.
      'books-start-read.ts': 1,
      'document-attachments.ts': 1,
      'mail-files.ts': 1,
      // The names of the person's own companies, told only where they passed.
      'grouped-report.ts': 1,
      'migrations.ts': 12,
      'module-storage-materializer.ts': 13,
      'record-file-import.ts': 2,
      // The names of fields, as the design has them.
      // What the design calls a field, for the review.
      'record-with-lines.ts': 1,
      'request-context.ts': 1,
      // The answers of two reports, each read as that report by itself.
      'source-beside-sql.ts': 1,
      'send-step.ts': 1,
      'source-report-sql.ts': 1,
      'work-log.ts': 1,
    },
  },
  {
    why: "Billing, stock, counting and other engines. A type with such a part cannot be kept to a role's own records (`ownRecordsProblem`), so its reads show all or nothing.",
    files: {
      'bill-rules-read.ts': 4,
      // BILL-TWICE-CURE: the number of an older bill, kept for the history, which
      // names it only to who may open that bill (`olderBillsWords`).
      'billed-arrivals.ts': 1,
      'billed-shares-read.ts': 1,
      'billed-stands.ts': 5,
      'billing-corrected.ts': 1,
      'billing-credited.ts': 2,
      'billing-members.ts': 2,
      'bills-paid-fact.ts': 1,
      'buying-orders.ts': 1,
      'credit-exposure.ts': 2,
      'direct-delivery.ts': 4,
      // One of them: the lines a press cannot bill, told only to who reads them.
      'docgen-bill.ts': 4,
      'docgen-capability-executor.ts': 1,
      // COLLECT-SAYS-1: of types that Collect bills, for who may read them.
      'docgen-collect-blank.ts': 1,
      'docgen-collect.ts': 2,
      'docgen-hand-typed.ts': 1,
      'docgen-invoiced-guard.ts': 1,
      'docgen-open-drafts.ts': 2,
      'docgen-time.ts': 1,
      // PARTS-2: the third is the number a piece comes back under, as the second.
      'document-stock-custody.ts': 3,
      'going-out.ts': 1,
      // LOT-TRACE-1: the lot or serial number of goods, never what a record is
      // called; those names go through `readManyRecordLabels`.
      'held-needed.ts': 1,
      'held-words.ts': 2,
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
      // Parts lists and items, named only to who may read those (SETS-1).
      'set-parts.ts': 4,
      'settlement-capability-executor.ts': 1,
      // Papers and journals that are not in the books yet: only types that post.
      'standing-open-read.ts': 1,
      'stock-numbers-read.ts': 2,
      'stock-source-read.ts': 6,
      'stock-trace.ts': 4,
      'structure-read.ts': 2,
      'supplied-line-words.ts': 3,
      'waiting-stock.ts': 1,
    },
  },
];

const HOW =
  'Name a record with `names.told` (a list, asked once) or `names.title`: they ask whether this person may open that very record. A read of its own stands in ADMITTED with the reason.';

const sources = readdirSync(ROOT, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts'))
  .map((file) => [file, readFileSync(join(ROOT, file), 'utf8')] as const);
const count = (text: string, pattern: RegExp) =>
  [...text.matchAll(pattern)].length;

test('OWN-NAMES-1: no new statement reads the name of a record beside the shared place', () => {
  const found = Object.fromEntries(
    sources.flatMap(([file, text]) => {
      const reads = count(text, READS_A_NAME);
      return reads ? [[file, reads]] : [];
    }),
  );
  assert.deepEqual(
    found,
    Object.assign({}, ...ADMITTED.map(({ files }) => files)),
    HOW,
  );
});

test('OWN-NAMES-1: the shared place asks whose the record is, and is the only one', () => {
  const namer = sources.find(([file]) => file === NAMER)![1];
  // The title of the pressed record, asked without this question, three times.
  assert.equal(count(namer, /\bnames\.own\(/gu), 3, HOW);
  for (const [file, text] of sources)
    if (file !== NAMER) assert.equal(count(text, /\bnames\.own\(/gu), 0, file);
  // A title column is found for the namer, for the pressed record, and for the
  // record a limit is about, which asks whose it is first (TOTALS-RULE-1); and
  // once for the ID of the column alone: whether it is kept from the person is
  // asked before anything is told, and no name is read there (OUTSIDE-1-A2).
  assert.equal(count(namer, /\blistTitleColumn\(/gu), 6, HOW);
  // Granted reads are copied with whose records they show, or name nothing.
  assert.equal(
    count(namer, /new Set\(\s*await withRecordCompanyPolicyClient/gu),
    0,
    'take granted reads over with `takeReads`',
  );
});
