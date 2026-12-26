/**
 * SMALL-GAPS-275: a number that an action gives, beside the one a record has
 * from its first save. A hire has a quote number and gets a contract number at
 * “Agree”; a workshop's job gets an approval number at “Approve” or “Approve
 * by phone”, also when a visit's own action makes that move. Test words only
 * (rule 17).
 */
import { randomUUID } from 'node:crypto';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { N, entity, relation } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const HIRE = 'custom_hires';
export const JOB = 'custom_jobs';
export const VISIT = 'custom_visits';
const name = { label: 'Name', type: 'text', required: true };
const stages = (
  type: string,
  states: readonly string[],
  moves: readonly (readonly [string, string, string])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
export const moveId = (authored: unknown, type: string, label: string) =>
  String(
    (
      authored as {
        stateMachines: {
          entity: { targetId: string };
          transitions: { label: string; transitionId: string }[];
        }[];
      }
    ).stateMachines
      .find((m) => m.entity.targetId === entity(type))!
      .transitions.find((t) => t.label === label)!.transitionId,
  );
export const TYPES: Step = {
  name: 'Hires, jobs and visits',
  draft: () =>
    set([
      recordType('Hires', [name]),
      stages(
        HIRE,
        ['Quote', 'Agreed', 'Closed'],
        [
          ['Agree', 'Quote', 'Agreed'],
          ['Back to quote', 'Agreed', 'Quote'],
          ['Close', 'Agreed', 'Closed'],
          // Leads to the same stage, and is no new agreement.
          ['Reopen', 'Closed', 'Agreed'],
        ],
      ),
      recordType('Jobs', [name]),
      stages(
        JOB,
        ['Draft', 'Approved'],
        [
          ['Approve', 'Draft', 'Approved'],
          ['Approve by phone', 'Draft', 'Approved'],
          ['Take back', 'Approved', 'Draft'],
        ],
      ),
      recordType('Visits', [name]),
      link(entity(VISIT), 'Job', entity(JOB), false),
      stages(VISIT, ['Planned', 'Done'], [['Finish', 'Planned', 'Done']]),
    ]),
};
export const STEP: Step = {
  name: 'Finishing a visit approves its job',
  draft: () => ({
    kind: 'addLinkedStep',
    entity: entity(VISIT),
    action: 'Finish',
    link: relation(`${VISIT}_job`),
    operation: `${N}operation.${JOB}_action_approve`,
  }),
};
export const QUOTE_NUMBER: Step = {
  name: 'A hire has a quote number',
  draft: () => ({
    kind: 'declareNumbering',
    entity: entity(HIRE),
    label: 'Quote number',
    prefix: 'Q',
    start: '1',
    earlier: 'inOrder',
    name: 'yes',
  }),
};
export const CONTRACT_NUMBER: Step = {
  name: 'Agreeing a hire gives its contract number',
  draft: (authored) => ({
    kind: 'declareNumbering',
    entity: entity(HIRE),
    label: 'Contract number',
    prefix: 'C',
    start: '1',
    onMoves: [moveId(authored, HIRE, 'Agree')],
  }),
};
export const APPROVAL_NUMBER: Step = {
  name: 'Approving a job gives its approval number',
  draft: (authored) => ({
    kind: 'declareNumbering',
    entity: entity(JOB),
    label: 'Approval number',
    prefix: 'A',
    start: '0101',
    onMoves: ['Approve', 'Approve by phone'].map((label) =>
      moveId(authored, JOB, label),
    ),
  }),
};

/** A visit's own action, reviewed with its step and then confirmed, as on the
 * page: it approves the job of the visit. */
export const finishVisit = (
  runtime: Awaited<ReturnType<typeof startComposedApplication>>['runtime'],
  company: string,
  recordId: string,
) =>
  runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const { operationGateway, operationMediation } = runtime;
      const operationId = `${N}operation.${VISIT}_action_finish`;
      const reviewed = await operationGateway.prepareMoveReview(
        view,
        operationMediation.issueInvocation(view, 'UI'),
        operationId,
        recordId,
        company,
      );
      return operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: reviewed.grant ?? null,
        },
        operationMediation.issueInvocation(view, 'UI'),
      );
    },
  );
