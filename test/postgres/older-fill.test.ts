// postgres-suite: postgres-916 (estimate 180 s)
/** CHANGE-FILL-1. Old records predate the must. Nothing is written by the
 * count or by a refusal, even where a different company uses the same ID. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { digestOperationInput } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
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
