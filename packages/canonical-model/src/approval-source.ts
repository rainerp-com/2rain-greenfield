/**
 * SOURCES-MORE-1: what waits for a yes and what was decided, as rows of any
 * list, and "Waits for approval" beside a record. Who is told of a request, and
 * who may decide it, is the approval engine's own rule for each request; the
 * list of the record's type is asked besides, because a row names the record.
 */
import type { Condition } from './condition.js';
import {
  designRows,
  listedTypes,
  localType,
  recordColumns,
  typeParts,
} from './engine-listed-types.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
} from './engine-sources.js';
import {
  compiledApprovalBindings,
  declaresMoveApprovals,
} from './move-approval.js';

const P = 'northstar.approvals';
export const APPROVALS_PROVIDER = P;
export const APPROVALS_SOURCE = `${P}:source.requests`;
export const APPROVALS_LIMIT = 50_000;
export const APPROVALS = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  what: `${P}:column.what`,
  step: `${P}:column.step`,
  steps: `${P}:column.steps`,
  state: `${P}:column.state`,
  mine: `${P}:column.mine`,
  asked: `${P}:column.asked_by_me`,
  by: `${P}:column.asked_by`,
  since: `${P}:column.since`,
  decidedBy: `${P}:column.decided_by`,
  decidedOn: `${P}:column.decided_on`,
  reason: `${P}:column.reason`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const APPROVAL_STATES = {
  PENDING: `${P}:state.s1_waiting`,
  LAPSED: `${P}:state.s2_lapsed`,
  APPROVED: `${P}:state.s3_approved`,
  CONSUMED: `${P}:state.s4_done`,
  DECLINED: `${P}:state.s5_declined`,
} as const;
export const WAITS_FOR = {
  me: `${P}:waits.w1_me`,
  others: `${P}:waits.w2_others`,
} as const;
export const approvalFigureId = (entityId: string): string =>
  `${P}:figure.waits_${localType(entityId)}`;

/** Each action that asks for a yes, its words, and the type it is asked on. */
function askedActions(revision: unknown) {
  if (!declaresMoveApprovals(revision)) return [];
  const { moves, changes } = compiledApprovalBindings(
    revision as Parameters<typeof compiledApprovalBindings>[0],
  );
  return designRows(revision, 'operations').flatMap((operation) => {
    const operationId = String(operation.operationId);
    const move = moves.get(operationId);
    const change = changes.get(operationId);
    const entityId = change?.header.entityId ?? move?.deciderResourceId;
    return entityId === undefined || operation.lifecycle === 'retired'
      ? []
      : [
          {
            operationId,
            entityId,
            label: String(
              operation.label ?? (move ? 'Action' : 'Record change'),
            ),
          },
        ];
  });
}

const is = (valueId: string, value: string | boolean): Condition => ({
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar:
      typeof value === 'boolean'
        ? { kind: 'boolean', value }
        : { kind: 'text', value },
  },
});

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const actions = askedActions(revision);
    const types = listedTypes(
      revision,
      actions.map(({ entityId }) => entityId),
    );
    if (types.length === 0) return [];
    const typeName = new Map(
      types.map(({ entityId, label }) => [entityId, label]),
    );
    const listed = actions.filter(({ entityId }) => typeName.has(entityId));
    // Two actions of one name are told apart by their record type.
    const shared = (label: string) =>
      listed.filter((one) => one.label === label).length > 1;
    const columns: EngineColumnDeclaration[] = [
      ...recordColumns(types, APPROVALS),
      {
        columnId: APPROVALS.what,
        label: 'What was asked',
        value: {
          kind: 'choice',
          options: listed.map(({ operationId, entityId, label }) => ({
            optionId: operationId,
            label: shared(label)
              ? `${label} (${typeName.get(entityId)!})`
              : label,
          })),
        },
      },
      {
        columnId: APPROVALS.step,
        label: 'Step',
        value: { kind: 'count', unit: '' },
        empty: true,
      },
      {
        columnId: APPROVALS.steps,
        label: 'Of how many steps',
        value: { kind: 'count', unit: '' },
        empty: true,
      },
      {
        columnId: APPROVALS.state,
        label: 'Answer',
        value: {
          kind: 'choice',
          options: [
            { optionId: APPROVAL_STATES.PENDING, label: 'Waiting' },
            {
              optionId: APPROVAL_STATES.LAPSED,
              label: 'Approved, but it no longer counts',
            },
            {
              optionId: APPROVAL_STATES.APPROVED,
              label: 'Approved, not done yet',
            },
            { optionId: APPROVAL_STATES.CONSUMED, label: 'Approved and done' },
            { optionId: APPROVAL_STATES.DECLINED, label: 'Sent back' },
          ],
        },
      },
      {
        columnId: APPROVALS.mine,
        label: 'Mine to decide',
        value: { kind: 'yesNo' },
      },
      {
        columnId: APPROVALS.asked,
        label: 'Asked by me',
        value: { kind: 'yesNo' },
      },
      {
        columnId: APPROVALS.by,
        label: 'Asked by',
        value: { kind: 'text' },
        empty: true,
      },
      { columnId: APPROVALS.since, label: 'Since', value: { kind: 'instant' } },
      {
        columnId: APPROVALS.decidedBy,
        label: 'Decided by',
        value: { kind: 'text' },
        empty: true,
      },
      {
        columnId: APPROVALS.decidedOn,
        label: 'Decided on',
        value: { kind: 'instant' },
        empty: true,
      },
      {
        columnId: APPROVALS.reason,
        label: 'Reason',
        value: { kind: 'text' },
        empty: true,
      },
    ];
    const asked = [
      APPROVALS.title,
      APPROVALS.type,
      APPROVALS.what,
      APPROVALS.step,
      APPROVALS.by,
      APPROVALS.since,
    ];
    const answered = [
      ...asked,
      APPROVALS.state,
      APPROVALS.decidedBy,
      APPROVALS.decidedOn,
      APPROVALS.reason,
    ];
    const longest = [
      { column: APPROVALS.since, direction: 'ascending' as const },
    ];
    const newest = [
      { column: APPROVALS.since, direction: 'descending' as const },
    ];
    return [
      {
        sourceId: APPROVALS_SOURCE,
        label: 'Approvals',
        row: 'One request for a yes on a record, waiting or decided.',
        columns,
        standsFor: { columnId: APPROVALS.record },
        parts: typeParts(P, types),
        speaksOf: 'now',
        companies: 'one',
        judged: true,
        narrowedBy: [APPROVALS.record],
        order: [{ columnId: APPROVALS.since, direction: 'ascending' }],
        limits: { rows: APPROVALS_LIMIT },
        ready: [
          {
            label: 'Approvals',
            views: [
              {
                label: 'Mine to decide',
                columns: asked,
                sort: longest,
                conditions: is(APPROVALS.mine, true),
              },
              {
                label: 'Asked by me',
                columns: answered,
                sort: newest,
                conditions: is(APPROVALS.asked, true),
              },
              {
                label: 'Waiting',
                columns: asked,
                sort: longest,
                conditions: is(APPROVALS.state, APPROVAL_STATES.PENDING),
              },
              { label: 'All', columns: answered, sort: newest },
            ],
          },
        ],
      },
    ];
  },
  figures: (revision) =>
    listedTypes(
      revision,
      askedActions(revision).map(({ entityId }) => entityId),
    ).map(({ entityId, queryId }) => ({
      figureId: approvalFigureId(entityId),
      ofTypeId: entityId,
      label: 'Waits for approval',
      about:
        'whether a request on each record waits for a yes, as far as the person looking may decide it or asked for it. Of any other request nothing is said',
      value: {
        kind: 'choice' as const,
        options: [
          { optionId: WAITS_FOR.me, label: 'Waits for you' },
          { optionId: WAITS_FOR.others, label: 'Waits for somebody else' },
        ],
      },
      rests: { queryIds: [queryId], fieldIds: [] },
      known: 'every' as const,
      speaksOf: 'now' as const,
      limits: { rows: APPROVALS_LIMIT },
    })),
});
