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

// LINE-ROWS-1 G3 on a running server: a tenant job whose task lines each
// link to an asset (any record type). A line links only to an asset of its
// own company -- two companies in the SAME tenant (MIGRATION-RULE finding 2)
// -- the job's page labels each line's asset, and the editor shows a saved
// line's asset without a picker. No preceding-binary proof (rule 21(c);
// FIRST-TENANT-OWED row).

const ns = 'northstar.app';
const f = (local: string) => `${ns}:field.custom_${local}`;
const ASSET_LINK = `${ns}:relation.custom_job_lines_asset`;
const PARENT = `${ns}:relation.custom_job_lines_parent`;

const change = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Asset',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addRecordType',
      label: 'Job',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: `${ns}:entity.custom_job`,
      label: 'Tasks',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Hours', type: 'number' },
      ],
    },
    {
      kind: 'addLink',
      entity: `${ns}:entity.custom_job_lines`,
      label: 'Asset',
      target: `${ns}:entity.custom_asset`,
      required: true,
    },
  ],
};

test(
  'a task line links to an asset of its own company only, and the job page and editor label it',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'line-rows',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'line-rows',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const drafted = await opened.service.draft(change, 'visualBuilder');
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          await opened.service.activate(drafted.patchId);

          // Two companies in the SAME tenant and environment.
          const world = worldOver(app.runtime, String(connection.database));
          const south = randomUUID();
          const southCreated = await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
              [`${ns}:field.legal_entity_code`]: 'SOUTH',
              [`${ns}:field.legal_entity_name`]: 'South',
              [`${ns}:field.legal_entity_status`]: `${ns}:option.legal_entity_status_active`,
              [`${ns}:field.legal_entity_is_default`]: false,
            },
          });
          assert.equal(southCreated.outcome, 'succeeded');
          const create = async (
            local: string,
            company: string,
            name: string,
          ) => {
            const created = await world.invoke(`custom_${local}_create`, {
              recordId: randomUUID(),
              legalEntityId: company,
              values: { [f(`${local}_name`)]: name },
            });
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return created.readBack!.recordId;
          };
          const northAsset = await create('asset', COMPANY, 'North crane');
          const southAsset = await create('asset', south, 'South crane');
          const job = await create('job', COMPANY, 'North lift');
          const line = (
            number: string,
            relations: Record<string, string>,
            company = COMPANY,
          ) =>
            world
              .invoke('custom_job_lines_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: {
                  [f('job_lines_line_number')]: number,
                  [f('job_lines_description')]: `Task ${number}`,
                },
                relations,
              })
              .then(
                (result) => JSON.stringify(result),
                (error: Error & { code?: string; subjectId?: string }) =>
                  `${String(error.code)} ${String(error.subjectId)} ${error.message}`,
              );

          const linked = await line('1', {
            [PARENT]: job,
            [ASSET_LINK]: northAsset,
          });
          assert.match(linked, /"outcome":"succeeded"/u, linked);
          // Silent-harm claim: a North line never points at South's asset.
          // The company-carrying foreign key refuses it by the link's name.
          const crossed = await line('2', {
            [PARENT]: job,
            [ASSET_LINK]: southAsset,
          });
          assert.doesNotMatch(crossed, /"outcome":"succeeded"/u, crossed);
          assert.match(
            crossed,
            new RegExp(`^MODULE_RELATION_VIOLATION ${ASSET_LINK} `, 'u'),
            crossed,
          );
          // The link is required: a line without it is refused by name.
          const missing = await line('3', { [PARENT]: job });
          assert.match(missing, /^MODULE_REQUIRED_RELATION_MISSING /u, missing);
          const rows = await world.list(`${ns}:query.custom_job_lines_list`, {
            parentScope: { recordId: job, relationId: PARENT },
          });
          assert.deepEqual(
            rows.map((row) => row.values[f('job_lines_description')]),
            ['Task 1'],
            'a refused line was written',
          );

          const page = async (surface: string) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${ns}:surface.${surface}`);
            url.searchParams.set('record', job);
            url.searchParams.set(
              `${ns}:parameter.custom_job_get_legal_entity_scope`,
              COMPANY,
            );
            const response = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            return { status: response.status, html: await response.text() };
          };
          // The job's page labels the line's asset through the asset List.
          const detail = await page('custom_job_detail');
          assert.equal(detail.status, 200, detail.html.slice(0, 600));
          assert.match(detail.html, /North crane/u);
          assert.doesNotMatch(detail.html, /South crane/u);
          // The editor shows the saved line's asset as text, with no picker
          // a save would ignore.
          const editor = await page('custom_job_form');
          assert.equal(editor.status, 200, editor.html.slice(0, 600));
          assert.match(
            editor.html,
            /class="draft-line__fixed"[^>]*>North crane<\/span>/u,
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
