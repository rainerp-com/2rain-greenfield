/**
 * G16-LINKED-READS skeleton: a validation rule reads a field THROUGH a to-one
 * link to a company-owned record type, always in the writer's company. Two
 * companies in one tenant: a Job in company A is checked against its linked
 * Account's credit limit in A; a link to company B's Account (with a larger
 * limit) never lets B's value admit the write, and an archived Account is
 * never read.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { fieldComparisonValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const job = `${NS}:entity.custom_job`;
const jobName = `${NS}:field.custom_job_name`;
const jobAmount = `${NS}:field.custom_job_amount`;
const accountName = `${NS}:field.custom_account_name`;
const creditLimit = `${NS}:field.custom_account_credit_limit`;
const message = 'The job amount is over the account credit limit.';

test(
  'a rule reads the linked record in the writer company only (G16)',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'g16-linked-reads',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'g16-linked-reads',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const types = await service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Account',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Credit limit', type: 'number' },
                  ],
                },
                {
                  kind: 'addRecordType',
                  label: 'Job',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Amount', type: 'number' },
                  ],
                },
                {
                  kind: 'addLink',
                  entity: job,
                  label: 'Account',
                  target: `${NS}:entity.custom_account`,
                  required: false,
                },
              ],
            },
            'declarativeEditor',
          );
          assert.ok(types.status === 'drafted', JSON.stringify(types));
          await service.approve(types.patchId);
          await service.activate(types.patchId);

          // Compile half: the company-owned target is now offered through
          // its company-scoped get, and the drafted rule compiles.
          const target = (await service.targets()).validationTargets?.find(
            (candidate) => candidate.entityId === job,
          );
          const related = target?.relatedFields?.find(
            ({ fieldId }) => fieldId === creditLimit,
          );
          assert.ok(target && related, JSON.stringify(target));
          const rule = await service.draft(
            fieldComparisonValidationDraft(target, {
              fieldId: jobAmount,
              operator: 'lessThanOrEqual',
              otherFieldId: creditLimit,
              relationId: related.relationId,
              message,
            }),
            'visualBuilder',
          );
          assert.ok(rule.status === 'drafted', JSON.stringify(rule));
          await service.approve(rule.patchId);
          await service.activate(rule.patchId);

          const otherCompany = randomUUID();
          const company = await world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              [`${NS}:field.legal_entity_code`]: 'G16-B',
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
          const account = async (legalEntityId: string, limit: number) => {
            const recordId = randomUUID();
            const result = await world.invoke('custom_account_create', {
              recordId,
              legalEntityId,
              values: {
                [accountName]: `Account ${limit}`,
                [creditLimit]: String(limit),
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          const createJob = (
            legalEntityId: string,
            accountId: string,
            amount: number,
            recordId = randomUUID(),
          ) =>
            world.invoke('custom_job_create', {
              recordId,
              legalEntityId,
              values: {
                [jobName]: `Job ${amount}`,
                [jobAmount]: String(amount),
              },
              relations: { [related.relationId]: accountId },
            });
          const absent = (recordId: string) =>
            assert.rejects(
              () => world.read('custom_job', recordId),
              /no custom_job/u,
            );

          const homeAccount = await account(COMPANY, 100);
          const foreignAccount = await account(otherCompany, 1000);

          // Same company: the linked limit is read and decides.
          const within = await createJob(COMPANY, homeAccount, 50);
          assert.equal(within.outcome, 'succeeded', JSON.stringify(within));
          await assert.rejects(() => createJob(COMPANY, homeAccount, 150), {
            code: 'MODULE_VALIDATION_REFUSED',
            message,
          });

          // Other company: B's larger limit must never admit A's job.
          const crossed = randomUUID();
          // Refused (foreign key or unreadable operand), never admitted.
          await assert.rejects(() =>
            createJob(COMPANY, foreignAccount, 500, crossed),
          );
          await absent(crossed);
          // And B's own job reads B's account in B.
          const inB = await createJob(otherCompany, foreignAccount, 500);
          assert.equal(inB.outcome, 'succeeded', JSON.stringify(inB));

          // Archived target: never read, never admits.
          const archivedAccount = await account(COMPANY, 10_000);
          const archived = await world.invoke('custom_account_archive', {
            recordId: archivedAccount,
            expectedRevision: 1,
          });
          assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
          const late = randomUUID();
          await assert.rejects(() =>
            createJob(COMPANY, archivedAccount, 500, late),
          );
          await absent(late);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
