/**
 * BATCH-250A fix (review M2-a, M2-b, M2-c, M2-d; rulings): only a policy
 * denial of the record's read is "may not read"; any other read failure
 * refuses Approve with its own sentence and never names the owner; the owner
 * is named only where the owner can approve this request; a waiting
 * workflow step hides its summary and inputs and refuses the yes, before the
 * database is asked, where the read gateway refuses.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPROVAL_READ_REQUIRED_SENTENCE,
  approvalReadSentence,
} from '../../packages/runtime/src/record-approvals.js';
import { readStateOf } from '../../packages/runtime/src/record-read-state.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  createAsked,
  type AskedHost,
  type AskedRow,
} from '../../packages/postgres-provider/src/workflow-asked.js';

const GET = 'northstar.app:query.custom_pay_note_get';
const TYPE = 'northstar.app:entity.custom_pay_note';
const query = { queryId: GET };
const scoped = {
  queryId: GET,
  legalEntityScope: { operand: { parameterId: 'company' } },
} as never;
const target = (companyId: string | null = null) => ({
  recordType: TYPE,
  recordId: 'rec-1',
  companyId,
});
type Queries = Parameters<typeof readStateOf>[0];
const gateway = (invoke: () => Promise<unknown>) =>
  ({ invoke }) as unknown as Queries;

test('review M2-c: only a policy denial of the read is "may not read"', async () => {
  const denied = gateway(async () => {
    throw new SemanticQueryPolicyDeniedError(GET, {
      release: { releaseId: 'r', contentHash: 'h' },
    } as never);
  });
  const notFound = gateway(async () => ({ outcome: 'not-found', records: [] }));
  const other = gateway(async () => ({
    outcome: 'exact',
    records: [{ recordId: 'rec-2' }],
  }));
  const exact = gateway(async () => ({
    outcome: 'exact',
    records: [{ recordId: 'rec-1' }],
  }));
  const view = {} as never;
  assert.equal(await readStateOf(exact, view, query, target()), 'read');
  assert.equal(await readStateOf(denied, view, query, target()), 'policy');
  for (const [queries, q, at, what] of [
    [notFound, query, target(), 'a record that was not returned'],
    [other, query, target(), 'another record returned'],
    [undefined, query, target(), 'a view of another person'],
    [exact, scoped, target(null), 'a company-scoped read with no company'],
    [exact, undefined, target(), 'a record type with no get query'],
  ] as const)
    assert.equal(
      await readStateOf(queries, view, q, at),
      'unavailable',
      `${what} was taken for a policy denial`,
    );
  // A record not written yet asks the type's read: refused is policy.
  const eligibility = (answer: 'eligible' | 'ineligible') =>
    ({
      invoke: exact!.invoke,
      previewEligibility: async () => answer,
    }) as unknown as Queries;
  const create = { ...target(), recordId: null };
  assert.equal(
    await readStateOf(eligibility('eligible'), view, query, create),
    'read',
  );
  assert.equal(
    await readStateOf(eligibility('ineligible'), view, query, create),
    'policy',
  );
  assert.equal(await readStateOf(exact, view, query, create), 'unavailable');
});

test('review M2-a, M2-c: the sentence names the owner only where the owner can approve, and a failed read never does', () => {
  const pending = { status: 'PENDING' as const };
  const approved = { status: 'APPROVED' as const };
  assert.equal(
    approvalReadSentence({ ...pending, readRefused: 'policy' }, true),
    APPROVAL_READ_REQUIRED_SENTENCE,
  );
  const selfBarred = approvalReadSentence(
    { ...pending, readRefused: 'policy' },
    false,
  );
  assert.doesNotMatch(
    selfBarred,
    /owner/u,
    'the page says the owner can approve a request the owner may have made and may not decide',
  );
  assert.match(selfBarred, /Another person who may read the record/u);
  for (const mayDecide of [true, false]) {
    const failed = approvalReadSentence(
      { ...pending, readRefused: 'unavailable' },
      mayDecide,
    );
    assert.match(failed, /could not be read just now/u);
    assert.match(failed, /Try again/u);
    assert.doesNotMatch(
      failed,
      /owner|may not read/u,
      'a read that failed for another reason was called "may not read" or sent to the owner',
    );
    // SOURCES-MORE-1: nobody declines what they may not read either, so no
    // Decline is mentioned, whatever the request's state.
    for (const readRefused of ['policy', 'unavailable'] as const)
      for (const state of [pending, approved])
        assert.doesNotMatch(
          approvalReadSentence({ ...state, readRefused }, mayDecide),
          /decline/iu,
          'a request was offered a Decline it does not have',
        );
  }
  assert.doesNotMatch(
    approvalReadSentence({ ...approved, readRefused: 'policy' }, false),
    /owner/u,
  );
});

/** One waiting step, and how a person may read it (`written`, `asRead`). */
const waiting: AskedRow = {
  run_id: '00000000-0000-4000-8000-000000000001',
  release_id: '00000000-0000-4000-8000-000000000004',
  cursor: 0,
  fence: '7',
  digest: 'a'.repeat(64),
  workflow_id: 'raise-pay',
  company_id: '00000000-0000-4000-8000-000000000002',
  act: 'northstar.app:operation.custom_pay_note_update',
  record_type: TYPE,
  record_id: '00000000-0000-4000-8000-000000000003',
  input: {
    recordId: 'rec-1',
    patch: {
      'northstar.app:field.custom_pay_note_rate': '42',
      'northstar.app:field.custom_pay_note_note': 'New',
    },
  },
  says: 'Raise Ben to 42/h',
  status: 'open',
  asked_at: new Date('2026-12-01T10:00:00Z'),
  reads: [],
};
const KEY = `${waiting.run_id}.0`;
const askedAs = (decided: string[], reads: Partial<AskedHost<null>>) =>
  createAsked<null>({
    rows: () => Promise.resolve([waiting]),
    decide: (_view, _row, decision) => {
      decided.push(decision);
      return Promise.resolve(true);
    },
    writes: () => TYPE,
    mayRead: () => Promise.resolve(true),
    readStep: (_view, { input }) => Promise.resolve({ input }),
    written: () => Promise.resolve('read'),
    mayReadRests: () => Promise.resolve(true),
    ...reads,
  });

test('review M2-b, M2-d: a waiting workflow step hides its summary and inputs and refuses the yes where the read gateway refuses', async () => {
  const decided: string[] = [];
  for (const state of ['policy', 'unavailable', 'undeclared'] as const) {
    const asked = askedAs(decided, { written: () => Promise.resolve(state) });
    const said = await asked.decide(null, KEY, 'APPROVED', waiting.digest);
    assert.deepEqual(
      decided,
      [],
      `Approve reached the worker on a ${state} read`,
    );
    assert.equal(said?.status, 'withheld');
    assert.equal(
      (await asked.open(null, {}))[0]?.says,
      null,
      'the step summary was shown',
    );
    const read = await asked.read(null, KEY);
    assert.equal(read?.status, 'withheld');
    assert.doesNotMatch(
      JSON.stringify(read),
      /42/u,
      'the step inputs were shown',
    );
  }
  const readable = askedAs(decided, {});
  assert.equal((await readable.open(null, {}))[0]!.says, waiting.says);
  // What was read is what is agreed to: no other digest, and none left out.
  for (const digest of ['b'.repeat(64), undefined])
    assert.equal(
      (await readable.decide(null, KEY, 'APPROVED', digest))?.status,
      'changed',
    );
  assert.deepEqual(decided, []);
  await readable.decide(null, KEY, 'APPROVED', waiting.digest);
  assert.deepEqual(decided, ['APPROVED']);
  // A no is never refused for want of the read.
  await askedAs(decided, { written: () => Promise.resolve('policy') }).decide(
    null,
    KEY,
    'DECLINED',
  );
  assert.deepEqual(decided, ['APPROVED', 'DECLINED']);
});

test('READ-SCOPE-1: a waiting step with a value this person may not see has neither that value, a summary nor a yes; somebody else’s is not there', async () => {
  const decided: string[] = [];
  const unseen = askedAs(decided, {
    readStep: () =>
      Promise.resolve({
        input: { recordId: 'rec-1', patch: { note: 'New' } },
        withheldFieldIds: ['rate'],
      }),
  });
  await unseen.decide(null, KEY, 'APPROVED', waiting.digest);
  assert.deepEqual(decided, [], 'an unseen value was approved');
  assert.doesNotMatch(
    JSON.stringify([await unseen.open(null, {}), await unseen.read(null, KEY)]),
    /42/u,
  );
  await unseen.decide(null, KEY, 'DECLINED');
  assert.deepEqual(decided, ['DECLINED']);
  // Neither the step nor the record that started it may be somebody else's.
  for (const reads of [
    { readStep: () => Promise.resolve(null) },
    { mayRead: () => Promise.resolve(false) },
  ]) {
    const none = askedAs(decided, reads);
    for (const decision of ['APPROVED', 'DECLINED'] as const)
      assert.equal(
        await none.decide(null, KEY, decision, waiting.digest),
        null,
      );
    assert.deepEqual(await none.open(null, {}), []);
    assert.equal(await none.told(null, KEY), null);
  }
  assert.deepEqual(decided, ['DECLINED'], 'somebody else’s was decided');
});

test('CODE-FLOW-1: a step whose run read what this person may not see has no words and no yes', async () => {
  const decided: string[] = [];
  const asked = askedAs(decided, {
    mayReadRests: () => Promise.resolve(false),
  });
  assert.equal((await asked.open(null, {}))[0]?.says, null);
  assert.equal(
    (await asked.decide(null, KEY, 'APPROVED', waiting.digest))?.status,
    'withheld',
  );
  assert.deepEqual(decided, []);
});
