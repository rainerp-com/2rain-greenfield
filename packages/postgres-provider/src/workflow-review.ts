import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import type {
  WorkflowDefinition,
  WorkflowTakenOff,
} from '../../canonical-model/src/schemas.js';
import {
  standingWishWords,
  WISH_ALLOWS_NOTHING,
} from '../../canonical-model/src/standing-wish.js';
import type { PaperFill } from '../../canonical-model/src/paper-fill.js';
import type { verifyWorkflowBundle } from './workflow-bundle.js';
import type { WorkflowCall } from './workflow-sdk.js';
import { flowBranchWords } from '../../canonical-model/src/workflow-flow.js';
import { startedForPerson } from './workflow-person-run.js';

type Verification = Awaited<ReturnType<typeof verifyWorkflowBundle>>;

function duration(ms: number) {
  for (const [unit, size] of [
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
    ['second', 1000],
  ] as const)
    if (ms > 0 && ms % size === 0)
      return `${ms / size} ${unit}${ms === size ? '' : 's'}`;
  return `${ms} ms`;
}

export function renderWorkflowReview(
  workflow: WorkflowDefinition,
  source: string,
  verification: Pick<Verification, 'sites' | 'journals' | 'coverage'>,
  labels: ReadonlyMap<string, string>,
  unattended: ReadonlySet<string>,
  /** Acts it proposes that nobody may do as the rights stand. */
  nobody: readonly string[] = [],
  /** The record types whose page shows how many doubts a paper left. */
  doubtsShown: ReadonlySet<string> = new Set(),
) {
  const label = (id: string) => labels.get(id) ?? id;
  const handedIn =
    typeof workflow.trigger === 'object' && workflow.trigger.kind === 'file';
  const { sites, coverage, journals } = verification;
  if (!journals.length || coverage.length !== journals.length)
    throw new Error('Workflow review is missing a fixture');
  const seen = new Set(coverage.flat());
  const quoted = (text: string) =>
    JSON.stringify(text).replace(
      /[\u007f-\u009f\u2028\u2029]/gu,
      (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'),
    );
  function step(
    encoded: string,
    index: number,
    before: readonly { readonly request: string }[],
  ) {
    const call = JSON.parse(encoded) as WorkflowCall;
    const proposal = (ticket: number) => {
      const asked = JSON.parse(before[ticket]!.request) as WorkflowCall;
      return `the proposal ${label('act' in asked ? asked.act : '')}`;
    };
    const site = sites[index];
    const target =
      'id' in call
        ? call.id
        : 'operationId' in call
          ? call.operationId
          : 'act' in call
            ? call.act
            : null;
    if (!site || site.method !== call.kind || site.target !== target)
      throw new Error('Workflow sample disagrees with its call site');
    switch (call.kind) {
      case 'readPaper':
        return `Reads ${handedIn ? 'the file that was handed in' : `file ${String(call.file)} of the email`} into a draft ${label(call.as)} without asking.`;
      case 'now':
        return 'Reads the current time without asking.';
      case 'sleep':
        return `Waits ${duration(call.milliseconds)} without asking.`;
      case 'query':
        return `Reads ${label(call.id)} without asking.`;
      case 'operation':
        return unattended.has(call.id)
          ? `Runs ${label(call.id)} without asking.`
          : `Requests ${label(call.id)}. This action requires human approval.`;
      case 'requestApproval':
        return `Asks a person to approve ${quoted(call.summary)}${target ? ' (' + label(target) + ')' : ''}.`;
      case 'propose':
        return `Proposes ${label(call.act)} and says ${quoted(call.says)}. Nothing happens until a person who may do it says yes.`;
      case 'withdraw':
        return `Takes back ${proposal(call.ticket)}, if nobody answered it.`;
      case 'waitFor':
        return `Waits for ${call.branches
          .map((branch) => flowBranchWords(branch, label, proposal))
          .join(', or for ')}, whichever comes first.`;
      case 'waitForEvent':
        return 'Waits for a receipt event without asking.';
    }
  }
  const lines = [
    'Sample runs from the tests the drafter wrote, with made-up values. Each shows what the script does in that case, not every case.',
    ...coverage.slice(0, 5).flatMap((indices, i) => {
      const journal = journals[i]!;
      if (indices.length !== journal.length)
        throw new Error('Workflow sample is incomplete');
      return [
        `Test ${i + 1}`,
        ...(journal.length
          ? journal.map(({ request }, n) => step(request, indices[n]!, journal))
          : ['Finishes without making a call.']),
      ];
    }),
    ...nobody.map(
      (act) =>
        `Nobody here may do ${label(act)} today, so nobody could say yes to it. Give somebody that right first.`,
    ),
    ...(workflow.wishes ?? []).flatMap((wish) => [
      `Its author would like it to do ${label(wish.act)} by itself. ${standingWishWords(wish, (id) => labels.get(id))}`,
      WISH_ALLOWS_NOTHING,
    ]),
    ...paperLines(workflow.grants.papers ?? [], label, doubtsShown, handedIn),
    ...roleLines(workflow, label),
    'Calls in the script',
    ...sites.map(
      (site, i) =>
        `Line ${site.line}: ${site.method}${site.target ? ' — ' + label(site.target) : ''}${site.branch ? ' (conditional)' : ''}${site.loop ? ' (in a loop)' : ''}${site.fields.length ? ' · inputs: ' + site.fields.map(label).join(', ') : ''}${seen.has(i) ? '' : ' · not shown in any test'}`,
    ),
    ...[
      ...workflow.grants.operations,
      ...workflow.grants.queries,
      ...(workflow.grants.reads ?? []),
      ...(workflow.grants.proposes ?? []),
    ]
      .filter((id) => !sites.some((site) => site.target === id))
      .map((id) => `${label(id)} — declared but never called`),
    'Body digest ' + workflow.bodyDigest,
    'Source',
    source,
  ];
  return reviewed(workflow.bodyDigest, lines.join('\n'));
}

/** PROGRAMS-ROLE-1: what a record starts has no person whose rights it could work
 * with, so it stands still until an owner gave it a role. Told before the yes. */
function roleLines(
  { trigger, grants }: Pick<WorkflowDefinition, 'trigger' | 'grants'>,
  label: (id: string) => string,
): string[] {
  const reads = [...grants.queries, ...(grants.reads ?? [])];
  if (
    startedForPerson({
      kind: typeof trigger === 'object' ? trigger.kind : null,
    }) ||
    !(reads.length + grants.operations.length)
  )
    return [];
  const needs = [
    ...(reads.length ? [`read ${reads.map(label).join(', ')}`] : []),
    ...(grants.operations.length
      ? [`do ${grants.operations.map(label).join(', ')} by itself`]
      : []),
  ];
  return [
    `A record starts this workflow, not a person, so it needs a role of its own: one made for programs that lets it ${needs.join(', and ')}. Once it is live an owner gives it that role on the list of clocks, with “Give it a role”. Until then it stands still at the first step that needs one. A workflow that is live now keeps the role it has, also in this version; a role that one taken off the design left behind counts for nothing.`,
    'It never may more than whoever approves this version, or any later change of the design, may do themselves.',
  ];
}

/** BILL-IN-1: what whoever approves says yes to, for each type of paper. */
const paperLines = (
  papers: readonly PaperFill[],
  label: (id: string) => string,
  doubtsShown: ReadonlySet<string>,
  handedIn: boolean,
): string[] =>
  papers.flatMap((one) => [
    `${handedIn ? 'Files that are handed in' : 'Papers that come by email'} are sent to the AI service without anybody pressing a button, and become drafts of ${label(one.recordTypeId)}. Nothing is booked, paid or sent.`,
    `A paper may fill: ${one.fills.map(label).join(', ')}.`,
    ...(one.account
      ? [
          `An account number on a paper is compared with ${label(one.account.fieldId)} of ${label(one.account.relationId)}. Another one is always told, and is never written there.`,
        ]
      : [
          'An account number on a paper is always told, because nothing says what to compare it with.',
        ]),
    handedIn
      ? 'Where a file came from is not asked: whoever may add a file there can hand one in.'
      : one.sender
        ? `The address it came from is compared with ${label(one.sender.fieldId)} of ${label(one.sender.relationId)}.`
        : 'The address it came from is compared with nothing: anybody can send a paper in the name of somebody you know.',
    doubtsShown.has(one.recordTypeId)
      ? `What is doubtful on a paper stands on the page of its ${label(one.recordTypeId)}, under “Papers that were read”.`
      : `A draft of ${label(one.recordTypeId)} may hold doubts (another account number, a strange address, a wrong total), and its page does NOT show them. They stand only in the list “Papers that were read”. Once this is live, add that list to the page of ${label(one.recordTypeId)} in Customize.`,
    one.file
      ? `The paper is kept on the record, in ${label(one.file.fieldId)}.`
      : `The paper is not kept on the record; it stays with ${handedIn ? 'the record it was handed in on' : 'its email'}.`,
    `The same file is read once. Another file with a number that is there already is refused only where ${label(one.recordTypeId)} has a rule that no other one may say the same; else both become drafts.`,
    `At most ${String(one.mostADay)} papers a day, and never more than ${String(one.sharePercent)}% of the monthly limit for the assistant.`,
  ]);

/** What whoever approves reads when a workflow is taken off. */
export const renderWorkflowTakenOff = ({ workflowId }: WorkflowTakenOff) =>
  reviewed(
    workflowId,
    `Takes off the workflow ${workflowId}. Nothing starts it any more. Its open runs stand still, and what they still ask can no longer be answered. What was done stays.`,
  );

function reviewed(of: string, text: string) {
  const digest = createHash('sha256')
    .update(canonicalize(['northstar.workflow-review/v1', of, text]))
    .digest('hex');
  return { text, digest };
}

export function workflowReviewDecision(
  patchId: string,
  renderedDigest: string,
  pointer: {
    readonly releaseId: string | null;
    readonly pointerId: string;
    readonly fence: number;
  },
) {
  return createHash('sha256')
    .update(
      canonicalize([
        'northstar.workflow-review-decision/v1',
        patchId,
        renderedDigest,
        pointer.releaseId,
        pointer.pointerId,
        pointer.fence,
      ]),
    )
    .digest('hex');
}
