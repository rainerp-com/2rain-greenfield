import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app';
const entity = ns + ':entity.custom_dispatch';
const field = (suffix: string) => ns + ':field.custom_dispatch_' + suffix;

test(
  'Customize enforces live unique fields across companies, per company, and per parent',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'unique-scope',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'unique-scope',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const activate = async (patch: unknown) => {
            const draft = await opened.service.draft(patch, 'visualBuilder');
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await assert.doesNotReject(
              async () => {
                await opened.service.approve(draft.patchId);
                await opened.service.activate(draft.patchId);
              },
              'Activate ' + JSON.stringify(patch),
            );
          };
          await activate({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Dispatch',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Name', type: 'text' },
                  { label: 'Unit code', type: 'number', unique: 'company' },
                ],
              },
              {
                kind: 'addLineTable',
                entity,
                label: 'Lines',
                fields: [{ label: 'Serial', type: 'text', unique: 'parent' }],
              },
            ],
          });
          const world = worldOver(app.runtime, String(connection.database));
          const south = randomUUID();
          const succeeded = async (
            request: ReturnType<typeof world.invoke>,
          ) => {
            const answer = await request;
            assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
          };
          const duplicate = async (
            request: ReturnType<typeof world.invoke>,
            suffix: string,
            label: string,
          ) => {
            await assert.rejects(request, {
              code: 'MODULE_UNIQUE_VIOLATION',
              subjectId: field(suffix),
              details: { fieldId: field(suffix) },
              message: `"${label}" already has this value on another active record.`,
            });
          };
          await succeeded(
            world.invoke('legal_entity_create', {
              recordId: south,
              values: {
                [ns + ':field.legal_entity_code']: 'SOUTH',
                [ns + ':field.legal_entity_name']: 'South',
                [ns + ':field.legal_entity_status']:
                  ns + ':option.legal_entity_status_active',
                [ns + ':field.legal_entity_is_default']: false,
              },
            }),
          );
          const create = (
            legalEntityId: string,
            recordId: string,
            values: Record<string, string> = {},
          ) =>
            world.invoke('custom_dispatch_create', {
              legalEntityId,
              recordId,
              values: { [field('name')]: 'Dispatch', ...values },
            });
          const northHeader = randomUUID();
          const southHeader = randomUUID();
          const numbered = { [field('unit_code')]: '17' };
          await succeeded(create(COMPANY, northHeader, numbered));
          await succeeded(create(south, southHeader, numbered));
          await duplicate(
            create(COMPANY, randomUUID(), numbered),
            'unit_code',
            'Unit code',
          );
          // The populated table gains an empty, optional column through the approved transition.
          await activate({
            kind: 'addField',
            entity,
            field: { label: 'Global tag', type: 'text', unique: 'everywhere' },
          });
          const update = (recordId: string, value: string) =>
            world.invoke('custom_dispatch_update', {
              recordId,
              expectedRevision: 1,
              patch: { [field('global_tag')]: value },
            });
          await succeeded(update(northHeader, 'Tag-ABC'));
          await duplicate(
            update(southHeader, 'TAG-abc'),
            'global_tag',
            'Global tag',
          );
          await duplicate(
            create(south, randomUUID(), { [field('global_tag')]: 'tag-abc' }),
            'global_tag',
            'Global tag',
          );
          const otherHeader = randomUUID();
          await succeeded(create(COMPANY, otherHeader));
          await succeeded(create(COMPANY, randomUUID()));
          const line = (parent: string, serial: string, number: string) =>
            world.invoke('custom_dispatch_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              relations: {
                [ns + ':relation.custom_dispatch_lines_parent']: parent,
              },
              values: {
                [field('lines_line_number')]: number,
                [field('lines_serial')]: serial,
              },
            });
          await succeeded(line(northHeader, 'Serial-A', '1'));
          await duplicate(
            line(northHeader, 'SERIAL-a', '2'),
            'lines_serial',
            'Serial',
          );
          await succeeded(line(otherHeader, 'serial-a', '1'));
          // Archive a header without children to prove both partial-index reuse and restore refusal.
          const archived = randomUUID();
          await succeeded(
            create(south, archived, { [field('global_tag')]: 'Recyclable' }),
          );
          await succeeded(
            world.invoke('custom_dispatch_archive', {
              recordId: archived,
              expectedRevision: 1,
            }),
          );
          await succeeded(
            create(COMPANY, randomUUID(), {
              [field('global_tag')]: 'RECYCLABLE',
            }),
          );
          await duplicate(
            world.invoke('custom_dispatch_restore', {
              recordId: archived,
              expectedRevision: 2,
            }),
            'global_tag',
            'Global tag',
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
