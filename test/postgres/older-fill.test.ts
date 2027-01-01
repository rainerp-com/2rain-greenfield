// postgres-suite: postgres-916 (estimate 180 s)
/** CHANGE-FILL-1. Old records predate the must. Nothing is written by the
 * count or by a refusal, even where a different company uses the same ID. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { OlderFill } from '../../packages/postgres-provider/src/older-fill.js';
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
        } finally {
          await take('NULL');
        }
      }
      assert.deepEqual(await count(), fewer);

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
