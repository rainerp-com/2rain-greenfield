// postgres-suite: postgres-220 (estimate 250 s)
/**
 * EXT-FIELDS-1 slice 3: the shared built-in item and location link to a
 * shared record type the owner built. The create form offers the choice, the
 * list and the record page show it by name, records saved before the link keep
 * it empty, and a linked target cannot be archived.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const f = (local: string) => `${NS}:field.${local}`;
const relation = (local: string) => `${NS}:relation.custom_${local}_group`;
const headers = { cookie: 'northstar-demo-actor=manager' };

test(
  'an item and a location link to a shared owner record: chosen on the form, shown by name, and the target stays',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'ext-links',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          seedProfile: 'distributor',
          tenantSlug: 'ext-links',
        });
        try {
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'ext-links',
          });
          try {
            const draft = await opened.service.draft(
              {
                kind: 'changeSet',
                patches: [
                  {
                    kind: 'addRecordType',
                    label: 'Category',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                  },
                  ...['item', 'location'].map((local) => ({
                    kind: 'addLink',
                    entity: entity(local),
                    label: 'Group',
                    target: entity('custom_category'),
                  })),
                ],
              },
              'visualBuilder',
            );
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
          } finally {
            await opened.close();
          }
          const world = worldOver(
            app.runtime,
            String(connection.database),
            databaseUrl,
            'ext-links',
          );
          const page = async (surface: string, record?: string) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${NS}:surface.${surface}`);
            if (record) url.searchParams.set('record', record);
            const response = await fetch(url, { headers });
            const html = await response.text();
            assert.equal(response.status, 200, html.slice(-1200));
            return html;
          };
          const category = randomUUID();
          assert.equal(
            (
              await world.invoke('custom_category_create', {
                recordId: category,
                values: { [f('custom_category_name')]: 'Sheet goods 904' },
              })
            ).outcome,
            'succeeded',
          );
          const values = {
            item: {
              [f('item_sku')]: 'EXT-904',
              [f('item_name')]: 'Plywood 904',
              [f('item_base_unit')]: 'EA',
            },
            location: {
              [f('location_code')]: 'EXT904',
              [f('location_name')]: 'Rack 904',
              [f('location_type')]: `${NS}:option.warehouse`,
              [f('location_status')]: `${NS}:option.location_status_usable`,
            },
          };
          for (const local of ['item', 'location'] as const) {
            const form = await page(`${local}_form`);
            assert.match(
              form,
              new RegExp(
                `name="relation:${relation(local).replaceAll('.', '\\.')}"[^>]*>(?:(?!</select>).)*Sheet goods 904`,
                'su',
              ),
              `${local} form offers the owner's record`,
            );
            const recordId = randomUUID();
            const created = await world.invoke(`${local}_create`, {
              recordId,
              values: values[local],
              relations: { [relation(local)]: category },
            });
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const detail = await page(`${local}_detail`, recordId);
            assert.match(detail, /Sheet goods 904/u, `${local} page`);
            assert.match(await page(`${local}_list`), /Sheet goods 904/u);
            // Optional: a record is still created without it.
            const plain = await world.invoke(`${local}_create`, {
              recordId: randomUUID(),
              values: Object.fromEntries(
                Object.entries(values[local]).map(([key, value]) => [
                  key,
                  /_(?:sku|code|name)$/u.test(key) ? `${value}B` : value,
                ]),
              ),
              relations: {},
            });
            assert.equal(plain.outcome, 'succeeded', JSON.stringify(plain));
            await assert.rejects(
              world.invoke(`${local}_create`, {
                recordId: randomUUID(),
                values: Object.fromEntries(
                  Object.entries(values[local]).map(([key, value]) => [
                    key,
                    /_(?:sku|code|name)$/u.test(key) ? `${value}C` : value,
                  ]),
                ),
                relations: { [relation(local)]: randomUUID() },
              }),
              { code: 'MODULE_RELATION_TARGET_NOT_FOUND' },
            );
          }
          const current = await world.read('custom_category', category);
          await assert.rejects(
            world.invoke('custom_category_archive', {
              recordId: category,
              expectedRevision: current.revision,
            }),
            { code: 'MODULE_ARCHIVE_RESTRICTED' },
          );
          const { rows } = await pool.query<{ mb: number }>(
            'SELECT (pg_database_size(current_database())/1048576)::int mb',
          );
          console.log(`# database size ${String(rows[0]!.mb)} MB`);
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
