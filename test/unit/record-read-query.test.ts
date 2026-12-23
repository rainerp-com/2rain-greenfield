/**
 * READ-RIGHT-1: one function names the query that reads a record of a type,
 * and so the right "may this person read this record" asks for. A booked type
 * has a second single-record query that asks the bookings right.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { workflowStepReadState } from '../../apps/web/src/workflow-approvals.js';
import { recordApprovalForm } from '../../apps/web/src/surface-composition.js';
import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { ledgerCostObjectCatalog } from '../../packages/canonical-model/src/ledger-cost-object.js';
import {
  recordReadAmong,
  recordReadQuery,
  type RecordReadDesign,
} from '../../packages/canonical-model/src/record-read-query.js';
import {
  approversWithoutRead,
  moveApprovalProblem,
} from '../../packages/compiler/src/move-approvals.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { approvalStepRefusal } from '../../packages/runtime/src/approval-linked-step.js';
import {
  APPROVAL_READ_CHANGE_SENTENCE,
  approvalReadSentence,
  type RecordApprovalRequest,
} from '../../packages/runtime/src/record-approvals.js';
import {
  pinnedRecordReadQuery,
  recordReadState,
} from '../../packages/runtime/src/record-read-state.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import { visitId } from '../helpers/linked-move-fixture.js';
import {
  APPROVE_LINES,
  VISIT_BOOKINGS,
  VISIT_BOOKING_DETAIL,
  VISIT_GET,
  VISIT_READ,
  approveLineChanges,
  bookedLinesAuthored,
  change,
  lineUpdateOp,
  pinnedViewOf,
  readRightRelease,
} from '../helpers/read-right-fixture.js';

type Row = Record<string, unknown>;
const booked = bookedLinesAuthored();
const queriesOf = (authored: Row) => authored.queries as { queryId: string }[];

test('the query that reads a booked record is its own, wherever its bookings query stands', () => {
  assert.ok(
    queriesOf(booked).some(({ queryId }) => queryId === VISIT_BOOKING_DETAIL),
    'the calendar gave the visit no bookings query, so this proves nothing',
  );
  for (const queries of [
    queriesOf(booked),
    [...queriesOf(booked)].reverse(),
    [...queriesOf(booked)].sort((a, b) => (a.queryId < b.queryId ? -1 : 1)),
  ])
    assert.equal(
      recordReadQuery({ ...booked, queries } as never, visitId)?.['queryId'],
      VISIT_GET,
      'another query of the type was taken for its read',
    );
  // Narrowed to queries that cannot read it: none, never the next best.
  assert.equal(
    recordReadAmong(
      booked as never,
      visitId,
      queriesOf(booked).filter(({ queryId }) => queryId !== VISIT_GET),
    ),
    undefined,
  );
});

test('a type with no such query has none: no create and two queries, two creates that disagree, a retired read', () => {
  const operations = booked.operations as Row[];
  const create = operations.find(
    ({ operationId }) =>
      operationId === 'northstar.app:operation.custom_visit_create',
  )!;
  const without = operations.filter((row) => row !== create);
  const read = (change: Row) =>
    recordReadQuery({ ...booked, ...change } as never, visitId);
  assert.equal(read({ operations: without }), undefined);
  assert.equal(
    read({
      operations: [
        ...operations,
        { ...create, readBack: { targetId: VISIT_BOOKING_DETAIL } },
      ],
    }),
    undefined,
  );
  assert.equal(
    read({
      queries: queriesOf(booked).map((row) =>
        row.queryId === VISIT_GET ? { ...row, lifecycle: 'retired' } : row,
      ),
    }),
    undefined,
    'the bookings query was taken where the read is retired',
  );
});

test('every type of the application is read by the query spelled <type>_get, which the pages spell out', () => {
  // The places that spell the ID (named in the record) are right only while
  // this holds, for the platform's types and for those Customize makes.
  for (const { entityId } of booked.entities as { entityId: string }[])
    assert.equal(
      recordReadQuery(booked as RecordReadDesign, entityId)?.[
        'queryId' as never
      ],
      `${entityId.replace(':entity.', ':query.')}_get`,
    );
});

const denied = (queryId: string) =>
  new SemanticQueryPolicyDeniedError(queryId, {
    release: { releaseId: 'r', contentHash: 'h' },
  } as never);
/** A person with the bookings right alone: only the bookings query answers. */
const bookingsOnly = () => {
  const asked: string[] = [];
  const queries = {
    invoke: async (_view: unknown, request: { queryId: string }) => {
      asked.push(request.queryId);
      if (request.queryId !== VISIT_BOOKING_DETAIL)
        throw denied(request.queryId);
      return { outcome: 'exact', records: [{ recordId: 'v-1' }] };
    },
    previewEligibility: async (_view: unknown, queryId: string) => {
      asked.push(queryId);
      return queryId === VISIT_BOOKING_DETAIL ? 'eligible' : 'ineligible';
    },
  };
  return { asked, queries: queries as never };
};
const view = pinnedViewOf(readRightRelease());

test('a compiled release: the read is asked, never the bookings query, for a record and for one not written yet', async () => {
  for (const recordId of ['v-1', null]) {
    const { asked, queries } = bookingsOnly();
    assert.equal(
      await recordReadState(queries, view, {
        recordType: visitId,
        recordId,
        companyId: 'c-1',
      }),
      'policy',
      'the bookings right was taken for the right to read the visit',
    );
    assert.deepEqual(asked, [VISIT_GET]);
  }
  // A workflow step on a visit asks the same.
  const { asked, queries } = bookingsOnly();
  assert.equal(
    await workflowStepReadState(view, queries, {
      operationId: 'northstar.app:operation.custom_visit_update',
      companyId: 'c-1',
      input: { recordId: 'v-1' },
    }),
    'policy',
  );
  assert.deepEqual(asked, [VISIT_GET]);
});

test('a type nothing reads: nothing is asked, nobody approves, and the words do not say try again', async () => {
  const operation = view.projections.operation.payload as unknown as {
    operations: { operationId: string }[];
  };
  const none = {
    ...view,
    projections: {
      ...view.projections,
      operation: {
        payload: {
          ...operation,
          operations: operation.operations.filter(
            ({ operationId }) =>
              operationId !== 'northstar.app:operation.custom_visit_create',
          ),
        },
      },
    },
  } as never;
  const { asked, queries } = bookingsOnly();
  assert.equal(
    pinnedRecordReadQuery(none, visitId)?.queryId,
    undefined,
    'another query was asked in its place',
  );
  assert.equal(
    await recordReadState(queries, none, {
      recordType: visitId,
      recordId: 'v-1',
      companyId: 'c-1',
    }),
    'undeclared',
  );
  assert.deepEqual(asked, [], 'another query was asked in its place');
  const sentence = approvalReadSentence(
    { status: 'PENDING', readRefused: 'undeclared' },
    true,
  );
  assert.match(sentence, /nobody can approve this request/u);
  assert.match(sentence, /Trying again does not help/u);
  assert.match(
    approvalStepRefusal([{ access: 'undeclared' }])!,
    /nobody can approve it/u,
  );
});

test('the approver reads who can change it, only where a right is what is missing', () => {
  const form = (
    readRefused: NonNullable<RecordApprovalRequest['readRefused']>,
    status: 'PENDING' | 'APPROVED' = 'PENDING',
  ) =>
    recordApprovalForm([], {
      approvalId: 'a',
      operationId: lineUpdateOp,
      status,
      valuesHidden: true,
      readRefused,
    } as never);
  assert.ok(form('policy').includes(APPROVAL_READ_CHANGE_SENTENCE));
  assert.match(form('policy'), /value="DECLINED"/u);
  for (const html of [
    form('unavailable'),
    form('undeclared'),
    form('policy', 'APPROVED'),
  ])
    assert.ok(!html.includes(APPROVAL_READ_CHANGE_SENTENCE));
  for (const why of ['policy', 'unavailable', 'undeclared'] as const)
    assert.doesNotMatch(form(why), /value="APPROVED"/u);
});

const LINES = 'northstar.app:permission.custom_visit_lines';
const role = (...extra: string[]) =>
  ({
    kind: 'saveStaffRole',
    role: {
      roleKey: 'dispatcher',
      label: 'Dispatcher',
      applicationPermissions: [
        APPROVE_LINES,
        `${LINES}_read`,
        `${LINES}_update`,
        ...extra,
      ],
    },
  }) as CustomizationPatch;
const normalized = (authored: Row) =>
  normalizeApplicationPackage(
    authored as Parameters<typeof normalizeApplicationPackage>[0],
  ) as VersionedNormalizedApplicationPackage;
/** The role saved while anyone may approve, then named as the approver. */
const naming = (...extra: string[]) => {
  const open = change(booked, [approveLineChanges()]);
  const saved = change(open, [role(...extra)]);
  return {
    live: normalized(saved),
    named: normalized(change(saved, [approveLineChanges('dispatcher')])),
  };
};

test('a named approver who holds the bookings right but not the read is refused when the design is saved', () => {
  const { named } = naming(VISIT_BOOKINGS);
  assert.match(
    moveApprovalProblem(named)?.rule ??
      'a role that may not read the visit was accepted as its approver',
    /^The staff role “Dispatcher” is named as the approver of “Visit” but may not “[^”]+” \(northstar\.app:permission\.custom_visit_read\), so nobody could approve\./u,
  );
});

test('a named approver who may read the record is accepted without the bookings right', () => {
  const { live, named } = naming(VISIT_READ);
  assert.equal(moveApprovalProblem(named), null);
  assert.deepEqual(approversWithoutRead(live), []);
});

test('a live design: Customize names the role that may approve but not read, and what to add', () => {
  const { live } = naming(VISIT_BOOKINGS);
  const [sentence, ...more] = approversWithoutRead(live);
  assert.deepEqual(more, []);
  assert.match(
    sentence!,
    /^The staff role “Dispatcher” holds “Approve line changes” on “Visit” but may not read a “Visit”, so people in it cannot approve: what they are asked waits\. Add “[^”]+” \(northstar\.app:permission\.custom_visit_read\) to the role, then give it again/u,
  );
});

test('the compiler picks the same read for the ledger: a visit as a cost object is read by its own right', () => {
  const costed = normalized(
    change(booked, [
      {
        kind: 'declareJournalCostObject',
        entityId: visitId,
        scope: 'line',
        relationId: 'northstar.app:relation.custom_journal_visit',
        operationId: 'northstar.app:operation.bookkeeping_draft_post',
      } as CustomizationPatch,
    ]),
  );
  const catalog = JSON.stringify(ledgerCostObjectCatalog(costed));
  assert.ok(
    !catalog.includes(VISIT_BOOKING_DETAIL) &&
      !catalog.includes(VISIT_BOOKINGS),
    'the ledger asks the bookings right for the visit',
  );
  assert.ok(catalog.includes(VISIT_GET));
});
