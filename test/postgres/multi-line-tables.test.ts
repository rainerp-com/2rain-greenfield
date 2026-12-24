// postgres-suite: postgres-297 (estimate 171 s)
import assert from 'node:assert/strict';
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

test(
  'two line tables on a work order scope reads and restrict archive independently',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'multi-line-tables',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'multi-line-tables',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const ns = 'northstar.app';
        const header = 'custom_work_order';
        const entity = `${ns}:entity.${header}`;
        const tables = ['custom_work_order_lines', 'custom_work_order_parts'];
        try {
          const draft = await opened.service.draft(
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addRecordType',
                  label: 'Work order',
                  companyOwnership: 'entityOwned',
                  fields: [{ label: 'Name', type: 'text' }],
                },
                ...['Labour', 'Parts'].map((label) => ({
                  kind: 'addLineTable',
                  entity,
                  label,
                  fields: [{ label: 'Description', type: 'text' }],
                })),
              ],
            },
            'visualBuilder',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await opened.service.approve(draft.patchId);
          await opened.service.activate(draft.patchId);
          const world = worldOver(app.runtime, String(connection.database));
          const parent = (table: string) => `${ns}:relation.${table}_parent`;
          const first = (await world.create(header, { name: 'First' }))
            .recordId;
          const second = (await world.create(header, { name: 'Second' }))
            .recordId;
          const rows = new Map<string, string>();
          for (const table of tables) {
            for (const [record, name] of [
              [first, 'First'],
              [second, 'Second'],
            ] as const) {
              const row = await world.create(
                table,
                { line_number: '1', description: `${name} ${table}` },
                { parent: record },
              );
              rows.set(record + table, row.recordId);
            }
            for (const record of [first, second]) {
              const list = await world.list(`${ns}:query.${table}_list`, {
                parentScope: { relationId: parent(table), recordId: record },
              });
              assert.deepEqual(
                list.map((r) => r.recordId),
                [rows.get(record + table)],
              );
            }
          }
          for (const role of ['detail', 'form']) {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${ns}:surface.${header}_${role}`);
            url.searchParams.set('record', first);
            url.searchParams.set(
              `${ns}:parameter.${header}_get_legal_entity_scope`,
              COMPANY,
            );
            const response = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const html = await response.text();
            assert.equal(response.status, 200, html.slice(0, 600));
            for (const table of tables) {
              assert.ok(
                html.includes(`First ${table}`),
                `${role} missing ${table}`,
              );
              assert.ok(
                !html.includes(`Second ${table}`),
                `${role} crossed headers`,
              );
            }
          }
          const archive = (local: string, recordId: string) =>
            world.invoke(`${local}_archive`, { recordId, expectedRevision: 1 });
          // Leave just one restricting table on each header, in opposite orders.
          for (const [index, record] of [first, second].entries()) {
            const remove = tables[index]!;
            const keep = tables[1 - index]!;
            assert.equal(
              (await archive(remove, rows.get(record + remove)!)).outcome,
              'succeeded',
            );
            await assert.rejects(archive(header, record), {
              code: 'MODULE_ARCHIVE_RESTRICTED',
              subjectId: parent(keep),
            });
            assert.equal(
              (await archive(keep, rows.get(record + keep)!)).outcome,
              'succeeded',
            );
            assert.equal((await archive(header, record)).outcome, 'succeeded');
          }
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
