// postgres-suite: postgres-885 (estimate 180 s)
/** CHANGE-FILL-1. Old records predate the must. Nothing is written by the
 * count or by a refusal, even where a different company uses the same ID. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  commitRecordWrites,
  withRecordWriterChildRequest,
} from '../../packages/postgres-provider/src/record-writer-transaction.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  digestOperationInput,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { readersOfOlderFill } from '../../packages/postgres-provider/src/older-fill-readers.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  NoFillPerson,
  personFilling,
  requireFillPerson,
  type OlderFill,
} from '../../packages/postgres-provider/src/older-fill.js';
import type {
  OlderFillJob,
  OlderFillReview,
} from '../../packages/postgres-provider/src/older-fill-run.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { entity, id } from '../helpers/record-follows-fixture.js';
import { oneCompany } from '../helpers/taken-back-world.js';

const question: OlderFill = {
  company: COMPANY,
  operationId: id('operation', 'crates_update'),
  queryId: id('query', 'crates_list'),
  fieldId: id('field', 'crates_seal'),
  value: 'Blue',
};
const headers = { headers: { cookie: 'northstar-demo-actor=manager' } };

test(
  'one answer counts only old records the person may edit in this company',
  { timeout: 900_000 },
  (t) =>
    oneCompany('older-fill', async (a, admin) => {
      const { runtime } = a;
      const count = (more: Partial<OlderFill> = {}) =>
        runtime.entry.run(headers, (view) =>
          runtime.bulkJobs!.previewOlderFill(view, { ...question, ...more }),
        );
      const runs = runtime.bulkJobs!.olderFill;
      const review = () =>
        runtime.entry.run(headers, (view) => runs.review(view, question));
      const start = (seen: OlderFillReview) =>
        runtime.entry.run(headers, (view) => runs.start(view, seen));
      const next = (job: OlderFillJob) =>
        runtime.entry.run(headers, (view) => runs.next(view, job));
      const no = { status: 'unavailable' };
      await a.ship(
        {
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Crates',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
              kind: 'declareLifecycle',
              entity: entity('crates'),
              initial: 'Open',
              states: [
                { label: 'Open' },
                { label: 'Checking' },
                { label: 'Done', role: 'success', locked: true },
              ],
              transitions: [
                { label: 'Check', from: 'Open', to: 'Checking' },
                { label: 'Finish', from: 'Open', to: 'Done' },
                { label: 'Finish check', from: 'Checking', to: 'Done' },
              ],
            },
          ],
        },
        'the type and its locked stage',
      );

      const second = randomUUID();
      assert.equal(
        (
          await a.world.invoke('legal_entity_create', {
            recordId: second,
            values: {
              [NS + ':field.legal_entity_code']: 'EAST',
              [NS + ':field.legal_entity_name']: 'East',
              [NS + ':field.legal_entity_is_default']: false,
              [NS + ':field.legal_entity_status']:
                NS + ':option.legal_entity_status_active',
            },
          })
        ).outcome,
        'succeeded',
      );
      const blank = await a.add({ name: 'Plain' }, 'crates');
      const done = await a.add({ name: 'Done' }, 'crates');
      const gone = await a.add({ name: 'Gone' }, 'crates');
      assert.equal(
        await a.invoke('custom_crates_action_finish', {
          recordId: done,
          expectedRevision: 1,
        }),
        'saved',
      );
      assert.equal(await a.archive(gone, 'crates'), 'saved');
      // Cross the gateway's page boundary in every ordering.
      const checked = await a.add({ name: 'Checked' }, 'crates');
      for (let i = 0; i < 99; i++)
        await a.add({ name: 'Other ' + String(i) }, 'crates');
      await a.ship(
        {
          kind: 'addField',
          entity: entity('crates'),
          field: {
            label: 'Seal',
            type: 'text',
            required: true,
            olderRecords: 'whenEdited',
          },
        },
        'seal on edit',
      );
      const set = await a.add({ name: 'New', seal: 'Keep' }, 'crates');
      const twin = await a.world.invoke(
        'custom_crates_create',
        {
          recordId: blank,
          legalEntityId: second,
          values: {
            [id('field', 'crates_name')]: 'In East',
            [question.fieldId]: 'Other',
          },
          relations: {},
        },
        { recordCompanyId: second },
      );
      assert.equal(twin.outcome, 'succeeded', JSON.stringify(twin));
      assert.match(
        await a.edit(blank, { seal: 'Not reviewed' }, 'crates'),
        /MODULE_RECORD_NOT_FOUND/u,
        'a plain edit guessed an owner for a record in two companies',
      );

      // Before trial isolation the live archive includes verification rows.
      // Count the visible blanks in each company independently. They remain
      // archived in either version and must never enter the eligible set.
      const column = physicalNameFor('column', question.fieldId);
      const { rows: tables } = await admin.query<{ name: string }>(
        "SELECT table_name AS name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name=$1",
        [column],
      );
      assert.equal(tables.length, 1);
      const archiveOf = async (company: string) => {
        const { rows } = await admin.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM north_star_module."${tables[0]!.name}"
          WHERE legal_entity_id=$1 AND archived_at IS NOT NULL AND ("${column}" IS NULL OR btrim("${column}")='')`,
          [company],
        );
        return rows[0]!.n;
      };
      const here = await archiveOf(COMPANY);
      assert.ok(here >= 1);
      const before = performance.now();
      const seen = await count();
      t.diagnostic(
        '104 records plus any archived trials in ' +
          String(Math.round(performance.now() - before)) +
          ' ms',
      );
      assert.ok(seen.status === 'counted', JSON.stringify(seen));
      assert.equal(
        seen.eligible,
        101,
        'a missing value in a locked or archived record was offered',
      );
      assert.equal(seen.locked, 1, 'a finished record was counted as writable');
      assert.equal(
        seen.archived,
        here,
        'an archived record disappeared from the count',
      );
      assert.equal(seen.filled, 1, 'another company changed the count');
      assert.deepEqual(await count(), seen);
      const east = await count({ company: second });
      assert.ok(east.status === 'counted', JSON.stringify(east));
      assert.deepEqual(
        [east.eligible, east.locked, east.archived, east.filled],
        [0, 0, await archiveOf(second), 1],
        'the same ID in another company carried a missing field across',
      );
      assert.deepEqual(await count({ fieldId: id('field', 'crates_name') }), {
        status: 'unavailable',
      });
      assert.deepEqual(await count({ value: '  ' }), { status: 'invalid' });
      assert.deepEqual(await count({ queryId: id('query', 'crates_get') }), {
        status: 'unavailable',
      });
      const otherAnswer = await count({ value: 'Gold' });
      assert.ok(otherAnswer.status === 'counted');
      assert.notEqual(
        otherAnswer.review,
        seen.review,
        'a different answer reused this review',
      );
      assert.equal(
        (await a.read(set, 'crates')).values[question.fieldId],
        'Keep',
      );
      assert.equal((await a.read(done, 'crates')).revision, 2);
      assert.notEqual(await a.edit(done, { seal: 'Blue' }, 'crates'), 'saved');

      const earlier = await review();
      assert.ok(earlier.status === 'reviewed', JSON.stringify(earlier));
      assert.deepEqual(earlier.counts, seen);
      assert.deepEqual(earlier.readers, [
        'Form',
        'List',
        'Queries',
        'Record page',
      ]);
      const live = await a.design();
      const uses = (extra: Record<string, unknown>) =>
        readersOfOlderFill(
          { ...live, ...extra },
          {
            entityId: entity('crates'),
            derivedStateFields: [],
          },
          question.fieldId,
          question.operationId,
          question.queryId,
        );
      assert.deepEqual(uses({}), earlier.readers);
      assert.equal(
        uses({ stateMachines: [] }),
        null,
        'a choice with no machine passed as a stage',
      );
      // A relationship can cause work even when the patch is a single text field.
      for (const extra of [
        { workflows: [{ trigger: { recordTypeId: entity('crates') } }] },
        { postingRules: [{ amount: { fieldId: question.fieldId } }] },
        { other: [{ boundOperationIds: [question.operationId] }] },
      ])
        assert.equal(
          uses(extra),
          null,
          'an unexamined consequence was offered',
        );
      assert.deepEqual(
        await start({ ...earlier }),
        no,
        'a copied count acted as consent',
      );
      // A revision change without a change in how many still lack the field.
      const free = (await a.world.list(question.queryId)).find(
        (one) =>
          one.recordId !== blank &&
          one.recordId !== checked &&
          one.recordId !== set &&
          one.recordId !== done,
      )!;
      assert.equal(free.revision, 1, 'counting wrote a record');
      assert.equal(
        await a.invoke('custom_crates_action_check', {
          recordId: free.recordId,
          expectedRevision: 1,
        }),
        'saved',
      );
      const changed = await count();
      assert.ok(changed.status === 'counted');
      assert.equal(changed.eligible, seen.eligible);
      assert.notEqual(
        changed.review,
        seen.review,
        'a newer revision reused this review',
      );
      assert.deepEqual(
        await start(earlier),
        no,
        'the same count with a newer revision still started',
      );
      assert.equal(
        await a.edit(free.recordId, { seal: 'Own' }, 'crates'),
        'saved',
      );
      const fewer = await count();
      assert.ok(fewer.status === 'counted');
      assert.equal(fewer.eligible, 100);
      assert.equal(fewer.filled, 2);

      // Existing rights only. Revoking either right suppresses all figures
      // and does not even disclose whether the proposed answer would fit.
      const actor = await runtime.entry.run(headers, async (view) => ({
        tenant: view.tenantId,
        environment: view.environmentId,
        person: view.principalId,
      }));
      for (const right of ['update', 'read']) {
        const take = (when: string) =>
          admin.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = ${when}
          FROM platform.current_policy_memberships m
         WHERE (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
           AND (g.tenant_id,g.environment_id,m.principal_id,g.permission_id)=($1,$2,$3,$4)`,
            [
              actor.tenant,
              actor.environment,
              actor.person,
              id('permission', 'crates_' + right),
            ],
          );
        const approved = await review();
        assert.ok(approved.status === 'reviewed');
        const inProgress = await start(approved);
        assert.ok(inProgress.status === 'started');
        const waiting = await review();
        assert.ok(waiting.status === 'reviewed');
        assert.ok((await take('clock_timestamp()')).rowCount);
        try {
          assert.deepEqual(
            await count(),
            { status: 'unavailable' },
            'a count was shown without the ' + right + ' right',
          );
          assert.deepEqual(await count({ value: ' ' }), {
            status: 'unavailable',
          });
          assert.deepEqual(
            await start(waiting),
            no,
            'a review outlived the ' + right + ' right',
          );
          assert.deepEqual(
            await start(approved),
            no,
            'a second start exposed a run without the ' + right + ' right',
          );
          assert.deepEqual(
            await next(inProgress),
            no,
            'a running edit outlived the ' + right + ' right',
          );
        } finally {
          await take('NULL');
        }
        assert.deepEqual(
          await start(waiting),
          no,
          'a new grant revived the earlier review',
        );
        assert.deepEqual(
          await start(approved),
          no,
          'a new grant revived the earlier run',
        );
        assert.deepEqual(await next(inProgress), no);
      }
      assert.deepEqual(await count(), fewer);

      // CHANGE-FILL-2. One closed run, no queued job, even with two starts.
      const offered = await review();
      assert.ok(offered.status === 'reviewed');
      const [job, duplicate] = await Promise.all([
        start(offered),
        start(offered),
      ]);
      assert.ok(job.status === 'started', JSON.stringify(job));
      assert.equal(duplicate, job, 'a second start made a second run');
      // Hold the person, release and all rights constant. Only the kind of
      // caller differs, so a comparison of the principal ID alone cannot help.
      await runtime.entry.run(headers, async (view) => {
        const {
          tenantId,
          environmentId,
          principalId,
          entryPolicyVersion: policyVersion,
        } = view;
        const companyId = question.company;
        for (const other of [
          {
            agent: {
              issuanceId: randomUUID(),
              humanId: randomUUID(),
              companyId,
              approvingHumanId: null,
            },
          },
          {
            standing: {
              authorityId: randomUUID(),
              holderId: randomUUID(),
              companyId,
              work: 'occurrence:' + randomUUID(),
              leaseToken: randomUUID(),
              executor: 'robot',
            },
          },
          {
            program: {
              connectionId: randomUUID(),
              companyId,
              handle: '0'.repeat(64),
              requestDigest: '1'.repeat(64),
            },
          },
        ] as const) {
          const entry = new AuthenticatedRequestRuntimeEntryAdapter(
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
              ...other,
            })),
            { load: async () => view },
            {
              authorize: async () => ({
                decision: 'DENY',
                decisionVersion: CURRENT_POLICY_DECISION_VERSION,
                policyVersion,
              }),
              readCurrentVersion: async () => ({ policyVersion }),
            },
          );
          await entry.run({}, async (acting) => {
            assert.equal(
              personFilling(acting),
              false,
              'a non-person counted as the owner',
            );
            assert.deepEqual(await runs.review(acting, question), no);
            assert.deepEqual(await runs.start(acting, offered), no);
            assert.deepEqual(await runs.next(acting, job), no);
          });
        }
      });
      // A maintenance connection is also outside the person-only DB door.
      const otherLogin = await admin.connect();
      try {
        await assert.rejects(
          requireFillPerson(otherLogin, COMPANY),
          NoFillPerson,
          'the bulk authority accepted a maintenance connection',
        );
      } finally {
        otherLogin.release();
      }

      assert.deepEqual(
        await next({ ...job }),
        no,
        'a client-made handle started work',
      );
      assert.deepEqual(
        await runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          (view) => runs.next(view, job),
        ),
        no,
        'the job changed hands',
      );
      assert.deepEqual(
        await count(),
        fewer,
        'starting the job edited a record',
      );

      // Three now differ. One is still blank and one kept its revision.
      assert.equal(
        await a.invoke('custom_crates_action_check', {
          recordId: checked,
          expectedRevision: 1,
        }),
        'saved',
      );
      const mine = (await a.world.list(question.queryId)).find(
        (one) =>
          ![blank, checked, free.recordId, set, done].includes(one.recordId),
      )!;
      assert.equal(
        await a.edit(mine.recordId, { seal: 'Mine' }, 'crates'),
        'saved',
      );
      // A deliberately unversioned write separates the blank check under
      // lock from the ordinary writer's independent revision comparison.
      const supplied = (await a.world.list(question.queryId)).find(
        (one) =>
          ![blank, checked, free.recordId, set, done, mine.recordId].includes(
            one.recordId,
          ),
      )!.recordId;
      assert.equal(
        (
          await admin.query(
            `UPDATE north_star_module."${tables[0]!.name}" SET "${column}" = 'Already'
          WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)`,
            [actor.tenant, actor.environment, COMPANY, supplied],
          )
        ).rowCount,
        1,
      );
      const later = await a.add({ name: 'Later', seal: 'New' }, 'crates');
      const history = async () =>
        (
          await admin.query<{ n: number }>(
            `SELECT count(*)::int AS n
           FROM platform.trust_business_change_documents d
           JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
          WHERE (i.tenant_id,i.environment_id,i.execution_principal_id,i.action_id)=($1,$2,$3,$4)
            AND i.channel='UI' AND i.outcome='SUCCEEDED' AND d.revision=2
            AND d.record_type=$6
            AND EXISTS(SELECT FROM jsonb_array_elements(d.changes) c WHERE c->>'fieldId'=$5)`,
            [
              actor.tenant,
              actor.environment,
              actor.person,
              question.operationId,
              auditFieldId(question.fieldId),
              entity('crates'),
            ],
          )
        ).rows[0]!.n;
      const old = await history();
      const began = performance.now();
      for (let row = 1; row <= 100; row++) {
        const turn = await next(job);
        assert.ok(
          turn.status !== 'unavailable',
          'ordinary edit refused at row ' + String(row),
        );
        assert.equal(turn.applied + turn.skipped, row);
      }
      t.diagnostic(
        '100 reviewed records in ' +
          String(Math.round(performance.now() - began)) +
          ' ms',
      );
      assert.deepEqual(
        await next(job),
        { status: 'done', applied: 97, skipped: 3 },
        'a changed record was not left in place',
      );
      assert.equal(await start(offered), job);
      assert.equal(
        (await history()) - old,
        97,
        'ordinary edits and their histories differed',
      );
      assert.equal(
        (await a.read(checked, 'crates')).values[question.fieldId],
        null,
      );
      assert.equal(
        (await a.read(mine.recordId, 'crates')).values[question.fieldId],
        'Mine',
      );
      assert.equal(
        (await a.read(supplied, 'crates')).values[question.fieldId],
        'Already',
      );
      assert.equal(
        (await a.read(later, 'crates')).values[question.fieldId],
        'New',
      );
      assert.equal(
        (await a.read(blank, 'crates')).values[question.fieldId],
        'Blue',
      );
      assert.equal((await a.read(done, 'crates')).revision, 2);
      assert.equal(await archiveOf(COMPANY), here);
      const eastAnswer = await admin.query<{ answer: string }>(
        `SELECT "${column}" AS answer FROM north_star_module."${tables[0]!.name}"
          WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)`,
        [actor.tenant, actor.environment, second, blank],
      );
      assert.deepEqual(
        eastAnswer.rows,
        [{ answer: 'Other' }],
        'the job crossed companies',
      );
      const pin = await admin.query<{ input_digest: string }>(
        `SELECT r.input_digest FROM platform.semantic_operation_receipts r
         JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id,change_document_id)
         WHERE (r.tenant_id,r.environment_id,r.principal_id,r.action_id,d.record_id,d.revision)=($1,$2,$3,$4,$5,2)`,
        [
          actor.tenant,
          actor.environment,
          actor.person,
          question.operationId,
          blank,
        ],
      );
      assert.deepEqual(
        pin.rows,
        [
          {
            input_digest: digestOperationInput({
              input: {
                recordId: blank,
                expectedRevision: 1,
                patch: { [question.fieldId]: question.value },
              },
              recordCompanyId: COMPANY,
            }),
          },
        ],
        'the ordinary receipt lost the selected company',
      );
      const last = await review();
      assert.ok(last.status === 'reviewed');
      assert.equal(last.counts.eligible, 1);
      const remaining = await start(last);
      assert.ok(remaining.status === 'started');

      // The input still fits its text field. An additional check runs at
      // save time, so this proof can no longer promise an eligible count.
      const node = (value: Record<string, unknown>) => ({
        schemaVersion: VALIDATION_NODE_VERSION,
        ...value,
      });
      await a.ship(
        {
          kind: 'addValidation',
          rule: node({
            kind: 'validationRule',
            ruleId: id('rule', 'crates_seal_size'),
            targetId: entity('crates'),
            boundOperationIds: [
              id('operation', 'crates_create'),
              question.operationId,
            ],
            trigger: node({ kind: 'afterDefaultsOrChangedFields' }),
            absence: node({ kind: 'validationThreeValued' }),
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: 'A seal has at most three letters.',
            fieldAnchors: [question.fieldId],
            predicate: node({
              kind: 'comparison',
              operator: 'lessThanOrEqual',
              left: node({
                kind: 'field',
                fieldId: question.fieldId,
                select: 'textLength',
              }),
              right: node({
                kind: 'literal',
                scalar: { kind: 'integer', value: '3' },
              }),
            }),
          }),
        },
        'a check on the new field',
      );
      assert.deepEqual(
        await next(remaining),
        no,
        'a job crossed a release change',
      );
      assert.deepEqual(await review(), no);
      assert.match(
        await a.edit(checked, { seal: question.value }, 'crates'),
        /MODULE_VALIDATION_REFUSED|A seal has at most three letters/u,
      );
      assert.deepEqual(
        await count(),
        { status: 'unavailable' },
        'a validation refused the answer that had been counted',
      );
      assert.equal(await a.edit(checked, { seal: 'Red' }, 'crates'), 'saved');
    }),
);

// CHANGE-FILL-3. Keep the server's ticket in this test process. Nothing
// about it belongs to the public job or to an ordinary record history.
test(
  'a confirmed answer can resume only the approved edits in the same company',
  { timeout: 900_000 },
  () =>
    oneCompany('older-fill-saved', async (a, admin) => {
      const { runtime } = a;
      const runs = runtime.bulkJobs!.olderFill;
      const pool = runtime.bulkJobs!['pool'];
      const no = { status: 'unavailable' };
      const review = () =>
        runtime.entry.run(headers, (view) => runs.review(view, question));
      const resume = (ticket: Buffer, more: Partial<OlderFill> = {}) =>
        runtime.entry.run(headers, (view) =>
          runs.resume(view, { ...question, ...more }, ticket),
        );
      const next = (job: OlderFillJob) =>
        runtime.entry.run(headers, (view) => runs.next(view, job));
      const begin = async () => {
        const seen = await review();
        assert.ok(seen.status === 'reviewed');
        const secrets: Buffer[] = [];
        const confirm = () =>
          runtime.entry.run(headers, (view) =>
            runs.confirm(view, seen, async (ticket) => {
              secrets.push(ticket);
            }),
          );
        const [first, also] = await Promise.all([confirm(), confirm()]);
        assert.ok(
          first.status === 'started',
          'a real confirmation could not start',
        );
        assert.equal(first, also, 'one review started twice');
        assert.equal(
          secrets.length,
          1,
          'a repeated start issued another grant',
        );
        assert.deepEqual(first, { status: 'started' });
        assert.deepEqual(
          await runtime.entry.run(headers, (view) => runs.start(view, seen)),
          no,
          'a second kind of start reused the consent',
        );
        const ticket = secrets[0]!;
        return {
          job: first,
          ticket,
          id: ticket.toString('ascii', 0, 36),
          secret: ticket.subarray(36),
        };
      };
      await a.ship(
        {
          kind: 'addRecordType',
          label: 'Crates',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        'the older records',
      );
      const second = randomUUID();
      assert.equal(
        (
          await a.world.invoke('legal_entity_create', {
            recordId: second,
            values: {
              [NS + ':field.legal_entity_code']: 'EAST',
              [NS + ':field.legal_entity_name']: 'East',
              [NS + ':field.legal_entity_is_default']: false,
              [NS + ':field.legal_entity_status']:
                NS + ':option.legal_entity_status_active',
            },
          })
        ).outcome,
        'succeeded',
      );
      const originals: string[] = [];
      for (const name of ['Apple', 'Pear', 'Fan', 'Desk']) {
        originals.push(await a.add({ name }, 'crates'));
      }
      const first = originals.toSorted()[0]!;
      {
        assert.equal(
          (
            await a.world.invoke(
              'custom_crates_create',
              {
                recordId: first,
                legalEntityId: second,
                values: { [id('field', 'crates_name')]: 'East' },
                relations: {},
              },
              { recordCompanyId: second },
            )
          ).outcome,
          'succeeded',
        );
      }
      await a.ship(
        {
          kind: 'addField',
          entity: entity('crates'),
          field: {
            label: 'Seal',
            type: 'text',
            required: true,
            olderRecords: 'whenEdited',
          },
        },
        'the new question',
      );
      const pending = await begin();
      const run = await begin();
      const read = () =>
        admin.query<{
          record_id: string;
          revision: string;
          child_key: string;
          state: string;
          terms: string;
          grant_ref: Buffer;
        }>(
          'SELECT r.record_id,r.revision,r.child_key,r.state,j.terms,j.grant_ref FROM platform.older_fill_rows r JOIN platform.older_fill_runs j USING (tenant_id,environment_id,run_id) WHERE j.run_id=$1 ORDER BY ordinal',
          [run.id],
        );
      const { rows } = await read();
      assert.equal(rows.length, 4);
      const row = rows[0]!;
      assert.equal(row.record_id, first);
      const args = [run.secret, run.id, row.terms];
      const { rows: tables } = await admin.query<{ name: string }>(
        "SELECT table_name AS name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name=$1",
        [physicalNameFor('column', question.fieldId)],
      );
      assert.equal(tables.length, 1);
      const table = tables[0]!.name,
        column = physicalNameFor('column', question.fieldId);
      const twins = async () =>
        (
          await admin.query<{ answer: string | null; revision: string }>(
            `SELECT "${column}" AS answer,revision FROM north_star_module."${table}" WHERE record_id=$1`,
            [row.record_id],
          )
        ).rows;
      const writer = <T>(
        work: (client: PoolClient, view: RequestRuntimeView) => Promise<T>,
      ) =>
        runtime.entry.run(headers, (view) =>
          commitRecordWrites(
            pool,
            trustedContextForRequestRuntimeView(view),
            randomUUID(),
            (client) => work(client, view),
          ),
        );
      const take = 'SELECT platform.older_fill_take($1,$2,$3,$4) AS turn';
      const mark = 'SELECT platform.older_fill_mark($1,$2,$3,$4,$5)';
      const refusal = /olderFill\.unavailable/u;
      await assert.rejects(
        writer((client) =>
          client.query(take, [row.grant_ref, run.id, row.terms, 1]),
        ),
        refusal,
        'a stored digest stood in for the server ticket',
      );
      await assert.rejects(
        writer(async (client) => {
          await client.query(take, [...args, 2]);
          throw new Error('out of order take answered');
        }),
        refusal,
        'a later row jumped the approved order',
      );
      await assert.rejects(
        writer((client) => client.query(take, [...args, 1])),
        refusal,
        'a take without its mark survived commit',
      );
      await assert.rejects(
        writer((client) => client.query(mark, [...args, 1, randomUUID()])),
        refusal,
        'a mark needed no take',
      );
      await assert.rejects(
        writer(async (client) => {
          await client.query(take, [...args, 1]);
          await client.query(mark, [...args, 1, randomUUID()]);
        }),
        refusal,
        'an invented receipt advanced a row',
      );
      await assert.rejects(
        writer((client) =>
          client.query('SELECT platform.older_fill_start($1,$2,$3)', [
            run.secret,
            [
              'northstar.runtime:approval.older_fill_v1',
              run.id,
              COMPANY,
              randomUUID(),
              'northstar.current-policy/0',
              question.queryId,
              'read',
              'read',
              question.operationId,
              'edit',
              'edit',
              entity('crates'),
              question.fieldId,
              '0'.repeat(64),
              row.terms,
              '1'.repeat(64),
            ],
            [[row.record_id, row.revision, row.child_key, '0'.repeat(64)]],
          ]),
        ),
        refusal,
        'a fabricated start bypassed the issuer',
      );
      const prior = (
        await admin.query<{ invocation_id: string }>(
          'SELECT invocation_id FROM platform.trust_business_change_documents WHERE record_id=$1 AND record_type=$2 LIMIT 1',
          [row.record_id, entity('crates')],
        )
      ).rows[0]!;
      // An actual ordinary receipt for the same principal, key, type,
      // record, revision and answer but the other company must fail.
      const other = async (
        company: string,
        finish: 'wrong company' | 'wrong receipt' | 'wrong value' | 'interrupt',
      ) =>
        writer(async (client, view) => {
          await client.query(take, [...args, 1]);
          const result = await withRecordWriterChildRequest(
            view,
            (child) =>
              runs['operations'].invoke(
                child as never,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: question.operationId,
                  idempotencyKey: row.child_key,
                  input: {
                    recordId: row.record_id,
                    expectedRevision: Number(row.revision),
                    patch: { [question.fieldId]: question.value },
                  },
                  confirmationGrant: null,
                },
                runs['mediation'].issueInvocation(
                  child as never,
                  'UI',
                  company,
                ),
              ),
            'each',
            {
              company,
              operationId: question.operationId,
              recordId: row.record_id,
            },
          );
          assert.ok(
            result.outcome === 'succeeded' && result.trust,
            'an ordinary edit failed before the receipt check',
          );
          // The receipt is genuine but the stored answer no longer agrees.
          // This isolated, deliberately inconsistent turn must roll back.
          if (finish === 'wrong value')
            await withModuleRuntimeRole(client, async () => {
              const changed = await client.query(
                `UPDATE north_star_module."${table}" SET "${column}"='Other' WHERE (legal_entity_id,record_id)=($1,$2)`,
                [company, row.record_id],
              );
              assert.equal(changed.rowCount, 1);
            });
          await client.query(mark, [
            ...args,
            1,
            finish === 'wrong receipt'
              ? prior.invocation_id
              : result.trust.invocationId,
          ]);
          if (finish === 'interrupt') throw new Error('stopped before commit');
        });
      await assert.rejects(
        other(second, 'wrong company'),
        refusal,
        'the twin company supplied an ordinary receipt',
      );
      await assert.rejects(
        other(COMPANY, 'wrong value'),
        refusal,
        'an ordinary receipt stood in for the actual answer',
      );
      await assert.rejects(
        other(COMPANY, 'wrong receipt'),
        refusal,
        'an unrelated earlier receipt advanced a row',
      );
      await assert.rejects(
        other(COMPANY, 'interrupt'),
        /stopped before commit/u,
      );
      assert.deepEqual(
        await twins(),
        [
          { answer: null, revision: '1' },
          { answer: null, revision: '1' },
        ],
        'a rolled-back turn edited a record',
      );
      assert.ok((await read()).rows.every((one) => one.state === 'waiting'));
      assert.deepEqual(
        await resume(run.ticket, { value: 'Green' }),
        no,
        'a different answer could resume',
      );
      assert.deepEqual(
        await resume(run.ticket, { company: second }),
        no,
        'a different company could resume',
      );
      assert.deepEqual(
        await runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          (view) => runs.resume(view, question, run.ticket),
        ),
        no,
        'a different person could resume',
      );
      assert.deepEqual(await resume(Buffer.alloc(68, 0)), no);

      // Lose a whole record's reply. A fresh host knows only the same ticket
      // and question. A retry of that ordinal must not take its successor.
      const recovered = await resume(run.ticket);
      assert.ok(recovered.status === 'started');
      await next(run.job);
      assert.deepEqual(
        await next(recovered),
        { status: 'working', applied: 1, skipped: 0 },
        'a lost reply advanced two turns',
      );
      assert.equal(
        (await twins()).filter((x) => x.answer === 'Blue' && x.revision === '2')
          .length,
        1,
      );
      assert.equal((await twins()).filter((x) => x.answer === null).length, 1);
      assert.equal(
        await a.edit(rows[1]!.record_id, { seal: 'Mine' }, 'crates'),
        'saved',
      );
      const unversioned = async (record: string, value: string | null) =>
        assert.equal(
          (
            await admin.query(
              `UPDATE north_star_module."${table}" SET "${column}"=$1 WHERE legal_entity_id=$2 AND record_id=$3`,
              [value, COMPANY, record],
            )
          ).rowCount,
          1,
        );
      await unversioned(rows[2]!.record_id, 'Kept');
      const later = await a.add({ name: 'Later', seal: 'Once' }, 'crates');
      await unversioned(later, null);
      const again = await resume(run.ticket);
      assert.ok(again.status === 'started');
      assert.deepEqual(
        await next(again),
        { status: 'working', applied: 1, skipped: 1 },
        'a revised record was substituted',
      );
      assert.deepEqual(
        await next(again),
        { status: 'working', applied: 1, skipped: 2 },
        'an unversioned answer was replaced',
      );
      assert.deepEqual(await next(again), {
        status: 'done',
        applied: 2,
        skipped: 2,
      });
      assert.deepEqual(await next(again), {
        status: 'done',
        applied: 2,
        skipped: 2,
      });
      assert.equal(
        (await a.read(later, 'crates')).values[question.fieldId],
        null,
        'a later record entered the job',
      );
      assert.equal(
        (await a.read(rows[1]!.record_id, 'crates')).values[question.fieldId],
        'Mine',
      );
      assert.equal(
        (await a.read(rows[2]!.record_id, 'crates')).values[question.fieldId],
        'Kept',
      );
      assert.deepEqual(
        (await read()).rows.map((x) => x.state),
        ['applied', 'skipped', 'skipped', 'applied'],
      );
      const history = async () =>
        (
          await admin.query(
            `SELECT FROM platform.trust_business_change_documents d
     JOIN platform.semantic_operation_receipts r USING (tenant_id,environment_id,invocation_id,change_document_id)
     WHERE r.idempotency_key=ANY($1::uuid[]) AND d.record_type=$2
       AND EXISTS(SELECT FROM jsonb_array_elements(d.changes) c WHERE c->>'fieldId'=$3)`,
            [
              rows.map((one) => one.child_key),
              entity('crates'),
              auditFieldId(question.fieldId),
            ],
          )
        ).rowCount;
      assert.equal(await history(), 2, 'the edits and history differ');

      await admin.query(
        "UPDATE platform.confirmation_grants SET expires_at=clock_timestamp()-interval '25 hours' WHERE single_use_id=$1",
        [run.id],
      );
      assert.deepEqual(
        await resume(run.ticket),
        no,
        'an expired approval resumed',
      );
      assert.deepEqual(
        await next(again),
        no,
        'an expired approval returned counts',
      );
      const worker = rolePool(
        a.world.databaseUrl,
        'north_star_workflow_worker',
        1,
      );
      try {
        await worker.query('SELECT platform.confirmation_grant_sweep(500)');
        await assert.rejects(
          worker.query(take, [...args, 0]),
          /permission denied/u,
        );
      } finally {
        await worker.end();
      }
      assert.equal(
        (await read()).rows.length,
        0,
        'expired work survived its approval',
      );
      assert.equal(
        await history(),
        2,
        'approval cleanup removed ordinary history',
      );
      const current = await resume(pending.ticket);
      assert.ok(
        current.status === 'started',
        'cleanup affected another approval',
      );
      const actor = await runtime.entry.run(headers, async (view) => [
        view.tenantId,
        view.environmentId,
        view.principalId,
      ]);
      const rights = (when: string) =>
        admin.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at=${when}
     FROM platform.current_policy_memberships m WHERE (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
     AND (g.tenant_id,g.environment_id,m.principal_id,g.permission_id)=($1,$2,$3,$4)`,
          [...actor, id('permission', 'crates_update')],
        );
      assert.ok((await rights('clock_timestamp()')).rowCount);
      try {
        assert.deepEqual(
          await resume(pending.ticket),
          no,
          'a revoked right could resume',
        );
        assert.deepEqual(await next(current), no, 'a revoked right could work');
        await assert.rejects(
          writer((client) =>
            client.query(take, [pending.secret, pending.id, row.terms, 0]),
          ),
          refusal,
          'a changed epoch disclosed progress',
        );
      } finally {
        await rights('NULL');
      }
      assert.deepEqual(
        await resume(pending.ticket),
        no,
        'restoring rights revived a review',
      );
      assert.equal(await history(), 2);
    }),
);
