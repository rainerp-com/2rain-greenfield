/**
 * LINK-SET-LATER S1 (docs/design-notes/LINK-SET-LATER.md; ADR-0052 §4
 * amended 2026-12-06; confirm2 B1-B4): the contract half. A set operation
 * compiles only humanRequired and only over one optional link of its own
 * type; its catalog entry takes exactly three inputs; a catalog that lowers
 * the confirmation is refused; a release carrying one needs reader rung
 * SET_RELATION_OPERATION_READER; the assistant always asks first; and only
 * the named doors can mint a confirmation grant.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SET_RELATION_OPERATION_READER } from '../../packages/canonical-model/src/link-set.js';
import { OPERATION_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { operationRisk } from '../../packages/operations-agent/src/risk.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { parseMutationInput } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  assertPinnedOperationDefinition,
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
  type RegisteredRecordOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  billingLink,
  linkSetRelease,
  linkSetTypes,
  setBilling,
  setOperation,
} from '../helpers/link-set-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const compiled = () =>
  readCompiledRelease('apps/web/release/app.compiled') as Row;
const compile = (authored: Row) =>
  nextPlatformRelease(compiled(), authored, customPermissionBindings(authored));

function catalogOf(release: unknown): readonly RegisteredOperationDefinition[] {
  const { application } = parseCompiledApplication(release);
  for (const artifact of application.compiled.bundle.artifacts) {
    const text = Buffer.from(
      (artifact as { canonicalBytes: Uint8Array }).canonicalBytes,
    ).toString('utf8');
    if (text.includes('"operationCatalogPayload"'))
      return parsePinnedOperationCatalog(JSON.parse(text));
  }
  throw new Error('no operation catalog');
}

const setEntry = () =>
  catalogOf(linkSetRelease()).find(
    (operation) => operation.operationId === setBilling,
  ) as RegisteredRecordOperationDefinition;

test('a set operation compiles to exactly three inputs, always confirmed by a person', () => {
  const entry = setEntry();
  assert.ok(entry, 'the set operation is in the catalog');
  assert.equal(entry.confirmation, 'humanRequired');
  assert.deepEqual(entry.effect, {
    entity: entry.effect.entity,
    kind: 'setRelationEffect',
    relationId: billingLink,
    schemaVersion: entry.effect.schemaVersion,
  });
  assert.deepEqual(entry.inputContract?.closedArgumentKeys, [
    'expectedRevision',
    'recordId',
    'target',
  ]);
  assert.deepEqual(entry.inputContract?.fields, []);
  assert.deepEqual(entry.inputContract?.relationInputs, []);
});

test('confirmation none is refused at compile and in a pinned catalog (C18)', () => {
  assert.throws(
    () =>
      compile(
        linkSetTypes((authored) => [
          setOperation(
            authored,
            'northstar.app:operation.custom_site_set_billing_quietly',
            billingLink,
            { confirmation: 'none' },
          ),
        ]),
      ),
    /COMPILER_SET_RELATION_CONFIRMATION_REQUIRED/u,
    'C18: a set operation compiled with confirmation none',
  );
  const lowered = { ...setEntry(), confirmation: 'none' };
  assert.throws(
    () => assertPinnedOperationDefinition(lowered),
    /always confirmed by a person/u,
    'C18: a pinned catalog lowered the confirmation of a set operation',
  );
  const widened = {
    ...setEntry(),
    inputContract: {
      ...setEntry().inputContract!,
      closedArgumentKeys: ['expectedRevision', 'patch', 'recordId', 'target'],
    },
  };
  assert.throws(
    () => assertPinnedOperationDefinition(widened),
    /exactly its three inputs/u,
  );
});

test('a required link has no set operation (C5)', () => {
  const authored = linkSetTypes();
  const relation = (authored.relations as Row[]).find(
    (candidate) => candidate.relationId === billingLink,
  )!;
  relation.required = true;
  assert.throws(
    () => compile(authored),
    /COMPILER_SET_RELATION_UNSUPPORTED/u,
    'C5: a set operation compiled for a required link',
  );
});

test('a release with a set operation needs the set reader rung (C6)', () => {
  assert.ok(
    Object.values(OPERATION_READER_RUNGS).includes(
      SET_RELATION_OPERATION_READER,
    ),
  );
  const { application } = parseCompiledApplication(linkSetRelease());
  assert.equal(
    application.compiled.bundle.releaseManifest.projections.find(
      (projection) =>
        projection.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )?.requiredRuntimeCapability.minimumVersion,
    SET_RELATION_OPERATION_READER,
    'C6: a release carrying a set operation does not require the set reader',
  );
});

test('the writer reads an explicit target only; a missing one is never a clear (B3)', () => {
  const entry = setEntry();
  const recordId = '75000000-0000-4000-8000-000000000001';
  assert.equal(
    parseMutationInput(entry, { recordId, expectedRevision: 1, target: null })
      .linkSet?.target,
    null,
  );
  assert.throws(
    () => parseMutationInput(entry, { recordId, expectedRevision: 1 }),
    /names its target/u,
    'B3: a set without a target was read as a clear',
  );
});

test('the assistant always asks before a link change, whatever the catalog says (B2 i)', () => {
  const lowered = {
    ...setEntry(),
    confirmation: 'none',
  } as RegisteredOperationDefinition;
  assert.equal(
    operationRisk({} as never, lowered, [], []).riskClass,
    'needsYes',
    'B2: the assistant may run a link change before the person says yes',
  );
});

/**
 * B2 ii: every door that mints a confirmation grant, by file. A new door
 * fails here until it is read and listed; each is read in the packet record.
 * The release verifier mints with no person, but only on records it created
 * during verification, and only for operations an assertion or a formula
 * probe names (it never invokes a set operation on its own).
 * MERGE-RECORDS-1: the merge preview mints for the duplicate's own archive and,
 * when stock moves, for the existing "post stock" operation, bound to the exact
 * lines; both are spent by the person's one press of Merge.
 * NUMBER-OWN-1: "Give numbers" mints for the type's own Edit with nothing in it
 * but the record and its revision, at the person's press, spent at once.
 * MOVE-IN-1: "Open bills at the start day" mints one for each bill a person
 * reads, for its number and amount; the person's one Confirm spends them.
 * TAKEN-LINE-1: a move that ends a record may take off what is still on order:
 * one for the order line's own Update or Remove, only when the person chose it,
 * only for the lines and quantities the page showed, spent at once.
 */
test('only the listed doors mint a confirmation grant (B2 ii)', () => {
  const callers = (name: string) =>
    execFileSync(
      'git',
      [
        'grep',
        '-l',
        `${name}(`,
        '--',
        'apps',
        'packages',
        ':!*.test.ts',
        ':!*/test/*',
      ],
      { encoding: 'utf8' },
    )
      .trim()
      .split('\n')
      .filter(
        (file) => file !== 'packages/runtime/src/semantic-operation-gateway.ts',
      )
      .sort();
  assert.deepEqual(callers('issueOrdinaryGrant'), [
    'apps/web/src/board.ts',
    'apps/web/src/document-editor.ts',
    // TAKEN-LINE-1: after the yes that named each line, the order line's own
    // Update or Remove by the same person, under their own rights.
    'apps/web/src/still-to-come.ts',
    'apps/web/src/surface-composition.ts',
    'apps/web/src/surface-runtime.ts',
    'packages/operations-agent/src/session.ts',
    // BOOKS-PROOF-1: for the one step that takes an act of the assistant back,
    // on the version the act left, with the old values the person read; spent
    // at their own yes, under their own right to that step.
    'packages/postgres-provider/src/agent-trail-action.ts',
    // BULK-1: for one record of a job at its turn, on the revision the person
    // (or their AI, where no limit asks) said the one yes to. An operation with
    // a review of its own never gets one here: its review mints it.
    'packages/postgres-provider/src/bulk-jobs.ts',
    // INTERCO-STOCK-1: for the one move whose goods, cost and two entries were
    // shown, spent at the person's own yes.
    'packages/postgres-provider/src/company-moves.ts',
    // BUTTON-ACTS-2: that a paper was sent, or not after all, in the words the
    // person read, at their own yes; its page is deleted.
    'packages/postgres-provider/src/document-mark-action.ts',
    // EXCEL-IN-1: at the one yes to all rows of a file: bringing back the
    // archived record of a row, and putting back what a row changed, by the
    // type’s own Restore and Edit.
    'packages/postgres-provider/src/file-import-jobs.ts',
    // IMPORT-FILE-1: "Take this import back" archives each record of one file
    // by its own Archive, at the person's press and under their own right.
    'packages/postgres-provider/src/file-import-return.ts',
    'packages/postgres-provider/src/give-numbers.ts',
    // PARTS-BY-SECTION-1: for the one move of a saved line whose two records,
    // day and cost the page showed, spent at the person's press.
    'packages/postgres-provider/src/line-cost-move.ts',
    // BUTTON-ACTS-2: the lines that were read, and the place of a booked record,
    // each at the person's own yes; their pages are deleted.
    'packages/postgres-provider/src/line-fill-action.ts',
    'packages/postgres-provider/src/link-change-action.ts',
    // LINK-SET-LATER S3: for the one change of a link whose effects the page
    // showed, and the suggested one that goes with it, by the person's press.
    'packages/postgres-provider/src/link-change-gateway.ts',
    // EXPLAIN-1: "It is right" makes the one record the company chose for it, by
    // that type's own create step and right, with the mark and the reason the
    // person read, spent at their own yes.
    'packages/postgres-provider/src/odd-right-action.ts',
    // MADE-COST-1: the one stock document of a piece that becomes own equipment,
    // or comes back, bound to the digest of the amounts and accounts the person
    // read; resolved and asserted at their yes, in the transaction of the whole.
    'packages/postgres-provider/src/own-equipment-step.ts',
    // TICK-ACT-1: "Prepare what is due", for the Generate charges of one record
    // each, over the figures just worked out; the page it was on is deleted.
    'packages/postgres-provider/src/prepare-due-action.ts',
    // DOOR-2: Undo of what an app did, by the ordinary Update or Archive of its
    // record, at the person's press and under their own right.
    'packages/postgres-provider/src/program-app-did.ts',
    // IMPORT-BOOKS-1: the type's own Edit for a row that replaces, on the
    // revision and to the values the person read before the yes.
    'packages/postgres-provider/src/record-file-import.ts',
    'packages/postgres-provider/src/record-merge.ts',
    'packages/postgres-provider/src/release-verification-service.ts',
    // TICK-ACT-1 and BUTTON-ACTS-2: one paper or one reminder, with the address,
    // words and file whose digest the person said yes to; both pages are deleted.
    'packages/postgres-provider/src/send-paper.ts',
    'packages/postgres-provider/src/serving-gateways.ts',
    // STOCK-ADD-1: for the Post of the one stock document it has just made, in the
    // same transaction, at the person's own yes and under their own right to post.
    'packages/postgres-provider/src/stock-correct-step.ts',
  ]);
  // BOOKS-IN-1: the yes to turning one posted journal back, also where its lines
  // carry marks. It is given only for the digest of every line and the day that
  // the person read, which the ledger compares before it posts.
  assert.deepEqual(callers('issueTurnBackGrant'), [
    // BOOKS-GAPS-1: the one yes to the opposite of a posted journal, over the
    // digest of the very lines that were read.
    'packages/postgres-provider/src/journal-turn-back.ts',
  ]);
  // And the same for posting one whose lines carry marks, inside a press whose
  // own yes covers it: for the digest of its lines, which the ledger compares.
  assert.deepEqual(callers('issueJournalGrant'), [
    'packages/postgres-provider/src/journal-post-step.ts',
    // Part 2: the balances of the day before the books start, and their way
    // back, for the digest of all that was read and what it was held against.
    'packages/postgres-provider/src/opening-balances-step.ts',
    // BATCH-301: and the one entry between two own accounts, by its own act or a match.
    'packages/postgres-provider/src/own-money-journal.ts',
  ]);
  // The review of an engine hands a grant out too, for whoever shows it. Where it
  // is only looked at, the caller says so and none is made.
  assert.deepEqual(callers('prepareIssueConfirmation'), [
    'apps/web/src/surface-runtime.ts',
    'packages/operations-agent/src/session.ts',
    'packages/postgres-provider/src/bulk-jobs.ts',
    // CURRENCY-1: only looked at, here and in a match: what the ledger proposes
    // for an act of the books, and what a payment made by a match is worth.
    'packages/postgres-provider/src/company-act-step.ts',
    'packages/postgres-provider/src/journal-post-step.ts',
    'packages/postgres-provider/src/open-item-step-engines.ts',
    // PAY-ONLINE-1: what a match makes, and what came online, by one runner.
    'packages/postgres-provider/src/paper-payment.ts',
    'packages/postgres-provider/src/release-verification-service.ts',
    // BANK-RULES-1: the Post of a journal that a rule made, for the digest of it.
    'packages/postgres-provider/src/row-make.ts',
    'packages/postgres-provider/src/serving-gateways.ts',
    'packages/postgres-provider/src/settle-rows.ts',
    // STANDING-YES-1: the review that a person would read, read by the program first:
    // a warning in it stops the program, and its proof is for that one use.
    'packages/postgres-provider/src/standing-yes.ts',
    // STOCK-ADD-1: for the Post of the stock document it has just made.
    'packages/postgres-provider/src/stock-correct-step.ts',
    'packages/postgres-provider/src/tick-run.ts',
    // STANDING-YES-1: an act that a workflow or an app prepared. It is shown by a
    // run that is undone, and done inside the person's own yes, for the digest
    // of all they read; the database takes that yes from a person alone.
    'packages/postgres-provider/src/workflow-answers.ts',
    'packages/postgres-provider/src/write-off-step.ts',
  ]);
  assert.deepEqual(callers('issueConfirmationGrant'), [
    'apps/web/src/surface-runtime.ts',
    // BOOKS-IN-1: the company's own Put account for each row of a list, with the
    // number, name and kind that were read at the one yes to all of them.
    'packages/postgres-provider/src/account-put-step.ts',
    // BOOKS-PARTS-1: an act of the books by its button: for exactly what the
    // review showed, inside the run of the person's own yes, spent at once.
    'packages/postgres-provider/src/company-act-step.ts',
    // DEMAND-1: the one plan that comes true is archived with the press that takes
    // its numbers over: its revision and the figures are those the person read.
    'packages/postgres-provider/src/expected-plans.ts',
    // MADE-COST-1: the one yes to what a job's cost puts on its account, or takes
    // back, and to how a company gathers it, over what the database worked out
    // and the person read; it is compared again before anything is written.
    'packages/postgres-provider/src/gathered-cost-step.ts',
    // BOOKS-IN-1: the journal's own Post for each entry of a list, at the one
    // yes to all of them, over the day, currency and sums that were read, for
    // the lines the list holds; one that comes out otherwise is not made.
    'packages/postgres-provider/src/journal-post-step.ts',
    // IMPORT-BOOKS-1: the one yes to a list of rows covers the step of each,
    // over everything its engine read, which is compared first.
    'packages/postgres-provider/src/open-item-step-engines.ts',
    // BOOKS-GAPS-1: the one yes to money between two own accounts covers the
    // journal it writes, marks ready and posts, all in one transaction; so does
    // the yes to a match of the two lines that are that money (BANK-MATCH-1).
    'packages/postgres-provider/src/own-money-journal.ts',
    // The one yes to a match (BANK-MATCH-1) covers the Issue and the use of the
    // payments it makes, and to its undo what takes them back, over the figures
    // that were read. By itself (closed, nothing calls it) nobody reads them: it
    // stands on the owner's list, and the database asks for the run and the rule.
    // PAY-ONLINE-1: the same runner, one file for both: the one yes to booking what
    // came online, to taking back what went back, and to bringing a payout to the bank.
    'packages/postgres-provider/src/paper-payment.ts',
    // ROUTES-3B: the one yes to a place in a trip, or to new times for what it
    // has booked, covers the booking's own act and the order of each stop, over
    // everything that was read, which is compared under the locks first.
    'packages/postgres-provider/src/place-plan-engines.ts',
    // BOOKS-MONTH-1: the one yes to a run of supplier payments covers the
    // Issue and the use of each, over the figures whose digest was read.
    // TICK-ACT-1: that run is "settle" over ticked rows now; and the Issue of
    // each ticked row, compared with the review that was read before it stands.
    'packages/postgres-provider/src/release-verification-service.ts',
    // BANK-RULES-1: the match alone, or its undo, of a line that is booked in the
    // same press; spent inside that one transaction, on what the line still has.
    'packages/postgres-provider/src/row-hosts.ts',
    // BANK-RULES-1: the one yes to what is made of a row, or taken back, covers the
    // record, its lines and its steps; the figures that were read are worked out
    // again behind the locks and compared before anything is written.
    'packages/postgres-provider/src/row-make.ts',
    'packages/postgres-provider/src/settle-rows.ts',
    // STANDING-YES-1: no person's yes: the proof of one use of a yes that an owner
    // signed beforehand, for the very act, record and input that the database took
    // under it; it is for no page, and the posting names that use at the commit.
    'packages/postgres-provider/src/standing-yes.ts',
    // BANK-LINES-1: the one yes to a statement that comes in or is taken back, to
    // an account that has statements, and to a reconciliation started on its
    // lines; it posts nothing. What comes in is bound to the plan that was read,
    // which the ledger works out again under the lock of the account.
    'packages/postgres-provider/src/statement-steps.ts',
    // TAX-BOXES-1: the one yes to a tax return, filed or taken back, over the
    // digest of the boxes and rows that were read; the database works them out
    // again under its lock and compares before anything is written.
    'packages/postgres-provider/src/tax-return-step.ts',
    'packages/postgres-provider/src/tick-run.ts',
    // WEAR-1: how one asset wears, or what is new on an account: for the months
    // the register worked out and the person read, at their own yes.
    'packages/postgres-provider/src/wear-step.ts',
    // CODE-FLOW-1: for the one act a workflow asked a person for: in the trial
    // that is rolled back while they read it, and in the transaction of their
    // yes, whose digest is what they read. Never for the workflow's robot.
    'packages/postgres-provider/src/workflow-answers.ts',
    // BOOKS-GAPS-1: the one yes to a write-off covers the Issue and the use of
    // its credit note; the press is compared with what was read before it stands.
    'packages/postgres-provider/src/write-off-step.ts',
  ]);
});
