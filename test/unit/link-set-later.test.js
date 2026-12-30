"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINK-SET-LATER S1 (docs/design-notes/LINK-SET-LATER.md; ADR-0052 §4
 * amended 2026-12-06; confirm2 B1-B4): the contract half. A set operation
 * compiles only humanRequired and only over one optional link of its own
 * type; its catalog entry takes exactly three inputs; a catalog that lowers
 * the confirmation is refused; a release carrying one needs reader rung
 * SET_RELATION_OPERATION_READER; the assistant always asks first; and only
 * the named doors can mint a confirmation grant.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const apply_js_1 = require("../../packages/customization/src/apply.js");
const link_set_js_1 = require("../../packages/canonical-model/src/link-set.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const risk_js_1 = require("../../packages/operations-agent/src/risk.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const link_set_fixture_js_1 = require("../helpers/link-set-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const compiled = () => (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
const compile = (authored) => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(compiled(), authored, (0, apply_js_1.customPermissionBindings)(authored));
function catalogOf(release) {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release);
    for (const artifact of application.compiled.bundle.artifacts) {
        const text = Buffer.from(artifact.canonicalBytes).toString('utf8');
        if (text.includes('"operationCatalogPayload"'))
            return (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(JSON.parse(text));
    }
    throw new Error('no operation catalog');
}
const setEntry = () => catalogOf((0, link_set_fixture_js_1.linkSetRelease)()).find((operation) => operation.operationId === link_set_fixture_js_1.setBilling);
(0, node_test_1.default)('a set operation compiles to exactly three inputs, always confirmed by a person', () => {
    const entry = setEntry();
    strict_1.default.ok(entry, 'the set operation is in the catalog');
    strict_1.default.equal(entry.confirmation, 'humanRequired');
    strict_1.default.deepEqual(entry.effect, {
        entity: entry.effect.entity,
        kind: 'setRelationEffect',
        relationId: link_set_fixture_js_1.billingLink,
        schemaVersion: entry.effect.schemaVersion,
    });
    strict_1.default.deepEqual(entry.inputContract?.closedArgumentKeys, [
        'expectedRevision',
        'recordId',
        'target',
    ]);
    strict_1.default.deepEqual(entry.inputContract?.fields, []);
    strict_1.default.deepEqual(entry.inputContract?.relationInputs, []);
});
(0, node_test_1.default)('confirmation none is refused at compile and in a pinned catalog (C18)', () => {
    strict_1.default.throws(() => compile((0, link_set_fixture_js_1.linkSetTypes)((authored) => [
        (0, link_set_fixture_js_1.setOperation)(authored, 'northstar.app:operation.custom_site_set_billing_quietly', link_set_fixture_js_1.billingLink, { confirmation: 'none' }),
    ])), /COMPILER_SET_RELATION_CONFIRMATION_REQUIRED/u, 'C18: a set operation compiled with confirmation none');
    const lowered = { ...setEntry(), confirmation: 'none' };
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(lowered), /always confirmed by a person/u, 'C18: a pinned catalog lowered the confirmation of a set operation');
    const widened = {
        ...setEntry(),
        inputContract: {
            ...setEntry().inputContract,
            closedArgumentKeys: ['expectedRevision', 'patch', 'recordId', 'target'],
        },
    };
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(widened), /exactly its three inputs/u);
});
(0, node_test_1.default)('a required link has no set operation (C5)', () => {
    const authored = (0, link_set_fixture_js_1.linkSetTypes)();
    const relation = authored.relations.find((candidate) => candidate.relationId === link_set_fixture_js_1.billingLink);
    relation.required = true;
    strict_1.default.throws(() => compile(authored), /COMPILER_SET_RELATION_UNSUPPORTED/u, 'C5: a set operation compiled for a required link');
});
(0, node_test_1.default)('a release with a set operation needs the set reader rung (C6)', () => {
    strict_1.default.ok(Object.values(reader_rungs_js_1.OPERATION_READER_RUNGS).includes(link_set_js_1.SET_RELATION_OPERATION_READER));
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, link_set_fixture_js_1.linkSetRelease)());
    strict_1.default.equal(application.compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, link_set_js_1.SET_RELATION_OPERATION_READER, 'C6: a release carrying a set operation does not require the set reader');
});
(0, node_test_1.default)('the writer reads an explicit target only; a missing one is never a clear (B3)', () => {
    const entry = setEntry();
    const recordId = '75000000-0000-4000-8000-000000000001';
    strict_1.default.equal((0, module_runtime_interpreter_js_1.parseMutationInput)(entry, { recordId, expectedRevision: 1, target: null })
        .linkSet?.target, null);
    strict_1.default.throws(() => (0, module_runtime_interpreter_js_1.parseMutationInput)(entry, { recordId, expectedRevision: 1 }), /names its target/u, 'B3: a set without a target was read as a clear');
});
(0, node_test_1.default)('the assistant always asks before a link change, whatever the catalog says (B2 i)', () => {
    const lowered = {
        ...setEntry(),
        confirmation: 'none',
    };
    strict_1.default.equal((0, risk_js_1.operationRisk)({}, lowered, [], []).riskClass, 'needsYes', 'B2: the assistant may run a link change before the person says yes');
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
(0, node_test_1.default)('only the listed doors mint a confirmation grant (B2 ii)', () => {
    const callers = (name) => (0, node_child_process_1.execFileSync)('git', [
        'grep',
        '-l',
        `${name}(`,
        '--',
        'apps',
        'packages',
        ':!*.test.ts',
        ':!*/test/*',
    ], { encoding: 'utf8' })
        .trim()
        .split('\n')
        .filter((file) => file !== 'packages/runtime/src/semantic-operation-gateway.ts')
        .sort();
    strict_1.default.deepEqual(callers('issueOrdinaryGrant'), [
        'apps/web/src/board.ts',
        'apps/web/src/document-editor.ts',
        // TAKEN-LINE-1: after the yes that named each line, the order line's own
        // Update or Remove by the same person, under their own rights.
        'apps/web/src/still-to-come.ts',
        'apps/web/src/surface-composition.ts',
        'apps/web/src/surface-runtime.ts',
        'packages/operations-agent/src/session.ts',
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
        // MADE-COST-1: the one stock document of a piece that becomes own equipment,
        // or comes back, bound to the digest of the amounts and accounts the person
        // read; resolved and asserted at their yes, in the transaction of the whole.
        'packages/postgres-provider/src/own-equipment-step.ts',
        // TICK-ACT-1: "Prepare what is due", for the Generate charges of one record
        // each, over the figures just worked out; the page it was on is deleted.
        'packages/postgres-provider/src/prepare-due-action.ts',
        // IMPORT-BOOKS-1: the type's own Edit for a row that replaces, on the
        // revision and to the values the person read before the yes.
        'packages/postgres-provider/src/record-file-import.ts',
        'packages/postgres-provider/src/record-merge.ts',
        'packages/postgres-provider/src/release-verification-service.ts',
        // TICK-ACT-1 and BUTTON-ACTS-2: one paper or one reminder, with the address,
        // words and file whose digest the person said yes to; both pages are deleted.
        'packages/postgres-provider/src/send-paper.ts',
        'packages/postgres-provider/src/serving-gateways.ts',
    ]);
    // BOOKS-IN-1: the yes to turning one posted journal back, also where its lines
    // carry marks. It is given only for the digest of every line and the day that
    // the person read, which the ledger compares before it posts.
    strict_1.default.deepEqual(callers('issueTurnBackGrant'), [
        // BOOKS-GAPS-1: the one yes to the opposite of a posted journal, over the
        // digest of the very lines that were read.
        'packages/postgres-provider/src/journal-turn-back.ts',
    ]);
    // And the same for posting one whose lines carry marks, inside a press whose
    // own yes covers it: for the digest of its lines, which the ledger compares.
    strict_1.default.deepEqual(callers('issueJournalGrant'), [
        'packages/postgres-provider/src/journal-post-step.ts',
        // Part 2: the balances of the day before the books start, and their way
        // back, for the digest of all that was read and what it was held against.
        'packages/postgres-provider/src/opening-balances-step.ts',
    ]);
    // The review of an engine hands a grant out too, for whoever shows it. Where it
    // is only looked at, the caller says so and none is made.
    strict_1.default.deepEqual(callers('prepareIssueConfirmation'), [
        'apps/web/src/surface-runtime.ts',
        'packages/operations-agent/src/session.ts',
        'packages/postgres-provider/src/bulk-jobs.ts',
        'packages/postgres-provider/src/journal-post-step.ts',
        'packages/postgres-provider/src/open-item-step-engines.ts',
        'packages/postgres-provider/src/release-verification-service.ts',
        'packages/postgres-provider/src/serving-gateways.ts',
        'packages/postgres-provider/src/settle-rows.ts',
        'packages/postgres-provider/src/tick-run.ts',
        'packages/postgres-provider/src/write-off-step.ts',
    ]);
    strict_1.default.deepEqual(callers('issueConfirmationGrant'), [
        'apps/web/src/surface-runtime.ts',
        // BOOKS-IN-1: the company's own Put account for each row of a list, with the
        // number, name and kind that were read at the one yes to all of them.
        'packages/postgres-provider/src/account-put-step.ts',
        // MADE-COST-1: the one yes to what a job's cost puts on its account, or takes
        // back, and to how a company gathers it, over what the database worked out
        // and the person read; it is compared again before anything is written.
        'packages/postgres-provider/src/gathered-cost-step.ts',
        // BOOKS-IN-1: the journal's own Post for each entry of a list, at the one
        // yes to all of them, over the day, currency and sums that were read, for
        // the lines the list holds; one that comes out otherwise is not made.
        'packages/postgres-provider/src/journal-post-step.ts',
        // BOOKS-GAPS-1: the one yes to money between two own accounts covers the
        // journal it writes, marks ready and posts, all in one transaction.
        'packages/postgres-provider/src/money-move-step.ts',
        // IMPORT-BOOKS-1: the one yes to a list of rows covers the step of each,
        // over everything its engine read, which is compared first.
        'packages/postgres-provider/src/open-item-step-engines.ts',
        // BOOKS-MONTH-1: the one yes to a run of supplier payments covers the
        // Issue and the use of each, over the figures whose digest was read.
        // TICK-ACT-1: that run is "settle" over ticked rows now; and the Issue of
        // each ticked row, compared with the review that was read before it stands.
        'packages/postgres-provider/src/release-verification-service.ts',
        'packages/postgres-provider/src/settle-rows.ts',
        'packages/postgres-provider/src/tick-run.ts',
        // CODE-FLOW-1: for the one act a workflow asked a person for: in the trial
        // that is rolled back while they read it, and in the transaction of their
        // yes, whose digest is what they read. Never for the workflow's robot.
        'packages/postgres-provider/src/workflow-answers.ts',
        // BOOKS-GAPS-1: the one yes to a write-off covers the Issue and the use of
        // its credit note; the press is compared with what was read before it stands.
        'packages/postgres-provider/src/write-off-step.ts',
    ]);
});
