// postgres-suite: postgres-composed-relation-install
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
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';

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
    {
      kind: 'declareLifecycle',
      entity: `${ns}:entity.custom_job`,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Active' }, { label: 'Closed' }],
      transitions: [
        { label: 'Start', from: 'Planned', to: 'Active' },
        { label: 'Close', from: 'Active', to: 'Closed' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: `${ns}:entity.custom_job_lines`,
      initial: 'Booked',
      states: [{ label: 'Booked' }, { label: 'Out' }, { label: 'Returned' }],
      transitions: [
        { label: 'Deliver', from: 'Booked', to: 'Out' },
        { label: 'Return', from: 'Out', to: 'Returned' },
      ],
    },
    {
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: {
        kind: 'tenantRecordType',
        recordTypeId: `${ns}:entity.custom_job_lines`,
      },
      fieldId: `${ns}:field.custom_job_lines_starts_at`,
      label: 'Starts at',
      required: false,
      zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    },
  ],
};

test(
  'a task line links to an asset of its own company only, moves on its own while its job is open, and the job page and editor label it',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'line-rows',
      async ({ connection, pool }) => {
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
          await seedBusinessCalendar(pool, {
            tenantId: null,
            timeZone: 'America/Edmonton',
          });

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
                  // G7: the line's own start, in its company's calendar zone.
                  [f('job_lines_starts_at')]: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: '2026-12-01T09:00',
                  },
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
          // G16 A3: South's asset is looked up in North's company, so it
          // refuses as an unknown id does, by the link's name.
          const crossed = await line('2', {
            [PARENT]: job,
            [ASSET_LINK]: southAsset,
          });
          assert.doesNotMatch(
            crossed,
            /"outcome":"succeeded"/u,
            "a North line linked to South's asset",
          );
          assert.match(
            crossed,
            new RegExp(`^MODULE_RELATION_TARGET_NOT_FOUND ${ASSET_LINK} `, 'u'),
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
          assert.match(
            JSON.stringify(rows[0]!.values[f('job_lines_starts_at')]),
            /"zone":"America\/Edmonton"/u,
            "a line date-time lost its company's zone",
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
          // The editor shows the saved line's asset as text, with no picker
          // a save would ignore. Read while the job is still Planned (its
          // editable state): a closed job's editor is locked by design.
          const editor = await page('custom_job_form');
          assert.equal(editor.status, 200, editor.html.slice(0, 600));
          assert.match(
            editor.html,
            /class="draft-line__fixed"[^>]*>North crane<\/span>/u,
          );
          // G6: each line moves on its own while its job is in a state with
          // an action -- also after the job left its editable state -- and
          // never once the job is Closed.
          const second = await line('4', {
            [PARENT]: job,
            [ASSET_LINK]: northAsset,
          });
          assert.match(second, /"outcome":"succeeded"/u, second);
          const move = async (local: string, recordId: string) => {
            const current = await world.read(
              local.startsWith('custom_job_lines')
                ? 'custom_job_lines'
                : 'custom_job',
              recordId,
            );
            return world
              .invoke(local, { recordId, expectedRevision: current.revision })
              .then(
                (result) => JSON.stringify(result),
                (error: Error & { code?: string }) =>
                  `${String(error.code)} ${error.message}`,
              );
          };
          const [lineOne, lineTwo] = (
            await world.list(`${ns}:query.custom_job_lines_list`, {
              parentScope: { recordId: job, relationId: PARENT },
            })
          ).map((row) => row.recordId);
          const delivered = await move(
            'custom_job_lines_action_deliver',
            lineOne!,
          );
          assert.match(delivered, /"outcome":"succeeded"/u, delivered);
          const started = await move('custom_job_action_start', job);
          assert.match(started, /"outcome":"succeeded"/u, started);
          // The job is Active, no longer editable: a line still moves.
          const out = await move('custom_job_lines_action_deliver', lineTwo!);
          assert.match(out, /"outcome":"succeeded"/u, out);
          const closed = await move('custom_job_action_close', job);
          assert.match(closed, /"outcome":"succeeded"/u, closed);
          // Silent-harm claim: no line moves under a closed job.
          const late = await move('custom_job_lines_action_return', lineOne!);
          assert.doesNotMatch(
            late,
            /"outcome":"succeeded"/u,
            'a line moved under a closed job',
          );
          assert.match(late, /^MODULE_OPERATION_PRECONDITION_REFUSED /u, late);

          // The job's page labels the line's asset through the asset List.
          const detail = await page('custom_job_detail');
          assert.equal(detail.status, 200, detail.html.slice(0, 600));
          assert.match(detail.html, /North crane/u);
          assert.doesNotMatch(detail.html, /South crane/u);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
