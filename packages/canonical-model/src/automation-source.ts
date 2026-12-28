/**
 * SOURCES-MORE-1: what an automation wants a person's yes for, as rows of any
 * list. It is another engine than the approvals on records: an automation asks,
 * the plan it shows is the plan that runs, and it may be to make a record that
 * is not there yet. Who is told of a plan is the workflow engine's own rule.
 */
import {
  designRows,
  designTarget,
  listedTypes,
  recordColumns,
  typeParts,
} from './engine-listed-types.js';
import { registerEngineSourceProvider } from './engine-sources.js';

const P = 'northstar.automations';
export const AUTOMATIONS_PROVIDER = P;
export const AUTOMATIONS_SOURCE = `${P}:source.waiting`;
/** The engine tells a person of a hundred at once, those that wait longest. */
export const AUTOMATIONS_LIMIT = 100;
export const AUTOMATIONS_ELSEWHERE = {
  one: 'more plan of an automation waits for you outside this list, such as in another company; the page “Approvals” of the automations tells of it',
  many: 'more plans of automations wait for you outside this list, such as in another company; the page “Approvals” of the automations tells of them',
} as const;
export const AUTOMATIONS = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  by: `${P}:column.automation`,
  what: `${P}:column.what`,
  since: `${P}:column.since`,
} as const;

/** What the automations of a design may ask a yes for: an action on records. */
export function plannedActions(revision: unknown) {
  const granted = new Set(
    designRows(revision, 'workflows').flatMap(({ grants }) => {
      const operations = (grants as { readonly operations?: unknown } | null)
        ?.operations;
      return Array.isArray(operations) ? operations.map(String) : [];
    }),
  );
  return designRows(revision, 'operations').flatMap((operation) => {
    const effect = operation.effect as
      { readonly entity?: unknown } | undefined;
    return granted.has(String(operation.operationId)) &&
      operation.lifecycle !== 'retired' &&
      effect?.entity
      ? [
          {
            operationId: String(operation.operationId),
            label: String(operation.label ?? 'Action'),
            entityId: designTarget(effect.entity),
          },
        ]
      : [];
  });
}

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const actions = plannedActions(revision);
    const types = listedTypes(
      revision,
      actions.map(({ entityId }) => entityId),
    );
    if (types.length === 0) return [];
    const listed = new Map(
      types.map(({ entityId, label }) => [entityId, label]),
    );
    return [
      {
        sourceId: AUTOMATIONS_SOURCE,
        label: 'Automations that wait for a yes',
        row: 'One plan of an automation that waits for your yes. The hundred that wait longest are told; the next come when these are answered.',
        columns: [
          ...recordColumns(types, AUTOMATIONS),
          {
            columnId: AUTOMATIONS.by,
            label: 'Automation',
            value: {
              kind: 'choice',
              options: designRows(revision, 'workflows').map((workflow) => ({
                optionId: String(workflow.workflowId),
                label: String(workflow.label ?? workflow.workflowId),
              })),
            },
          },
          {
            columnId: AUTOMATIONS.what,
            label: 'What it wants to do',
            value: {
              kind: 'choice',
              options: actions
                .filter(({ entityId }) => listed.has(entityId))
                .map(({ operationId, label, entityId }) => ({
                  optionId: operationId,
                  label: `${label} (${listed.get(entityId)!})`,
                })),
            },
          },
          {
            columnId: AUTOMATIONS.since,
            label: 'Since',
            value: { kind: 'instant' },
          },
        ],
        standsFor: { columnId: AUTOMATIONS.record },
        parts: typeParts(P, types),
        elsewhere: AUTOMATIONS_ELSEWHERE,
        speaksOf: 'now',
        companies: 'one',
        judged: true,
        order: [{ columnId: AUTOMATIONS.since, direction: 'ascending' }],
        limits: { rows: AUTOMATIONS_LIMIT },
        ready: [
          {
            label: 'Automations that wait',
            views: [
              {
                label: 'Waiting for a yes',
                columns: [
                  AUTOMATIONS.title,
                  AUTOMATIONS.type,
                  AUTOMATIONS.what,
                  AUTOMATIONS.by,
                  AUTOMATIONS.since,
                ],
                sort: [{ column: AUTOMATIONS.since, direction: 'ascending' }],
              },
            ],
            buttons: [
              { label: 'Approve', does: 'approvePlan' },
              { label: 'Send back', does: 'sendBackPlan' },
            ],
          },
        ],
      },
    ];
  },
});
